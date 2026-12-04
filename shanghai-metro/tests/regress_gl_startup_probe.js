'use strict';

// Low-perturbation root-cause reproducer. It serves the existing miniapp/dist without rebuilding it.
// No diagnostic render wrapper, pre-draw error drain, pixel readback or rAF isolation is installed.
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');

const SM = path.resolve(__dirname, '..');
const DIST = path.resolve(SM, '..', 'miniapp', 'dist');
const OUTPUT = path.join(SM, 'shots', 'ignored', 'gl-startup-probe');
const VIEWPORT = { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true };
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const DEFAULTS = { route: 'full16', runs: 5, delayMs: 500, sampleMs: 1500, ring: false, contextPolicy: 'default', assetOrder: ['sign_exit'] };

function normalizeOptions(input = {}) {
  const options = { ...DEFAULTS, ...input };
  options.assetOrder = typeof options.assetOrder === 'string' ? options.assetOrder.split(',') : options.assetOrder.slice();
  options.assetOrder = options.assetOrder.map(id => String(id).trim());
  assert(typeof options.route === 'string' && options.route.length > 0, '--route must be nonempty');
  assert(Number.isInteger(options.runs) && options.runs >= 1 && options.runs <= 100, '--runs must be an integer from 1 to 100');
  assert(Number.isInteger(options.delayMs) && options.delayMs >= 0 && options.delayMs <= 600000, '--delay-ms must be an integer from 0 to 600000');
  assert(Number.isInteger(options.sampleMs) && options.sampleMs >= 1 && options.sampleMs <= 600000, '--sample-ms must be an integer from 1 to 600000');
  assert(options.assetOrder.length > 0 && options.assetOrder.every(id => /^[a-zA-Z0-9_-]+$/.test(id)), '--asset-order must contain comma-separated asset IDs');
  assert(typeof options.ring === 'boolean', 'ring must be boolean');
  assert(['default', 'no-msaa', 'cpu-canvas'].includes(options.contextPolicy), 'Invalid context policy');
  return options;
}

function parseArgs(argv) {
  const options = {};
  for (const arg of argv) {
    if (arg === '--ring') options.ring = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('--context-policy=')) options.contextPolicy = arg.slice('--context-policy='.length);
    else if (arg.startsWith('--route=')) options.route = arg.slice('--route='.length);
    else if (arg.startsWith('--runs=')) options.runs = Number(arg.slice('--runs='.length));
    else if (arg.startsWith('--delay-ms=')) options.delayMs = Number(arg.slice('--delay-ms='.length));
    else if (arg.startsWith('--sample-ms=')) options.sampleMs = Number(arg.slice('--sample-ms='.length));
    else if (arg.startsWith('--asset-order=')) options.assetOrder = arg.slice('--asset-order='.length);
    else if (arg.startsWith('--assetOrder=')) options.assetOrder = arg.slice('--assetOrder='.length);
    else throw new Error('Unknown option: ' + arg + '; use --help. The existing launch helper fixes headless=new.');
  }
  return normalizeOptions(options);
}

function previewHtml(html) {
  html = html.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '');
  html = html.replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '');
  return html.replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/, (_, src) => '<script type="module" src="' + src + '"></script>');
}

function createServer(dist = DIST) {
  const root = path.resolve(dist), entry = path.join(root, 'index.html');
  return http.createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404); res.end('not found'); return;
      }
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      // Only the HTTP response changes; no dist file is ever opened for writing.
      if (file === entry) res.end(previewHtml(fs.readFileSync(file, 'utf8')));
      else fs.createReadStream(file).on('error', error => res.destroy(error)).pipe(res);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(error));
    }
  });
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    const onError = error => { server.off('listening', onListening); reject(error); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError); server.once('listening', onListening); server.listen(0, '127.0.0.1');
  });
  return 'http://127.0.0.1:' + server.address().port + '/';
}

async function closeServer(server) {
  if (!server || !server.listening) return;
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  });
}

// Explicit experiment only: default cold starts never replace context attributes.
function installContextPolicy(policy) {
  const prototype = HTMLCanvasElement.prototype, native = prototype.getContext;
  prototype.getContext = function (kind, attributes, ...rest) {
    if (policy === 'cpu-canvas' && kind === '2d') attributes = { ...attributes, willReadFrequently: true };
    if (policy === 'no-msaa' && (kind === 'webgl2' || kind === 'webgl' || kind === 'experimental-webgl')) attributes = { ...attributes, antialias: false };
    return Reflect.apply(native, this, [kind, attributes, ...rest]);
  };
}

// Serialized before navigation. The wrappers ONLY forward the caller's original native call.
// In particular they never add getError/getParameter/finish/readPixels or inspect buffer contents.
function installNativeRing() {
  if (window.__glStartupProbeRing) return;
  const capacity = 256, buffer = new Array(capacity), ids = new WeakMap(), seen = new WeakSet();
  const patches = [], patchFailures = [], observedErrors = [], blits = [];
  const framebufferBindings = new WeakMap(), methodCounts = {};
  let sequence = 0, nextId = 0, count = 0, cursor = 0, getErrorCalls = 0;
  const id = object => {
    if (!ids.has(object)) ids.set(object, ++nextId);
    return ids.get(object);
  };
  const argument = value => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : { nonFinite: String(value) };
    if (value && (typeof value === 'object' || typeof value === 'function')) return { objectId: id(value) };
    if (typeof value === 'boolean') return value;
    // Shader source, texture bytes, extension strings and arbitrary object properties are not copied.
    return null;
  };
  function wrap(target, prefix) {
    for (let proto = target; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
      if (seen.has(proto)) continue;
      seen.add(proto);
      for (const name of Object.getOwnPropertyNames(proto)) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, name);
        if (name === 'constructor' || !descriptor || typeof descriptor.value !== 'function') continue;
        const native = descriptor.value, method = prefix + name;
        const wrapped = function (...args) {
          const entry = { sequence: ++sequence, receiverId: id(this), method, args: args.map(argument) };
          buffer[cursor] = entry; cursor = (cursor + 1) % capacity; count = Math.min(count + 1, capacity);
          methodCounts[method] = (methodCounts[method] || 0) + 1;
          if (name === 'bindFramebuffer') {
            const binding = framebufferBindings.get(this) || { read: null, draw: null };
            const framebuffer = args[1] ? id(args[1]) : null;
            if (args[0] === 36160 || args[0] === 36008) binding.read = framebuffer;
            if (args[0] === 36160 || args[0] === 36009) binding.draw = framebuffer;
            framebufferBindings.set(this, binding);
          }
          if (name === 'blitFramebuffer' && blits.length < 40) {
            blits.push({ ...entry, bindings: { ...(framebufferBindings.get(this) || {}) }, stack: new Error().stack });
          }
          const result = Reflect.apply(native, this, args);
          if (result && (typeof result === 'object' || typeof result === 'function')) entry.resultObjectId = id(result);
          if (name === 'getError') {
            getErrorCalls++; entry.resultCode = result;
            if (result !== 0) observedErrors.push({ sequence: entry.sequence, receiverId: entry.receiverId, code: result });
          }
          // Capture extension calls only when the application itself requests that extension.
          if (name === 'getExtension' && result) wrap(result, String(args[0]) + '.');
          return result;
        };
        try {
          Object.defineProperty(proto, name, { ...descriptor, value: wrapped });
          patches.push({ target: proto, name, descriptor, wrapped, method });
        } catch (error) { patchFailures.push({ method, error: String(error) }); }
      }
    }
  }
  for (const Constructor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (Constructor && Constructor.prototype) wrap(Constructor.prototype, '');
  }
  window.__glStartupProbeRing = {
    snapshot() {
      const calls = count === capacity ? buffer.slice(cursor).concat(buffer.slice(0, cursor)) : buffer.slice(0, count);
      return { capacity, totalCalls: sequence, objectCount: nextId, getErrorCalls, methodCounts: { ...methodCounts }, blits: blits.slice(), observedErrors: observedErrors.slice(), patchedMethods: patches.map(p => p.method), patchFailures: patchFailures.slice(), calls };
    },
    restore() {
      const failures = [];
      for (let i = patches.length - 1; i >= 0; i--) {
        const patch = patches[i];
        try {
          const current = Object.getOwnPropertyDescriptor(patch.target, patch.name);
          if (current && current.value === patch.wrapped) Object.defineProperty(patch.target, patch.name, patch.descriptor);
          else failures.push('Method replaced by another owner: ' + patch.method);
        } catch (error) { failures.push(patch.method + ': ' + error); }
      }
      return failures;
    }
  };
}

// Serialized into the actual miniapp page; preserve old lib staging and texture-settle timing.
async function probeAssets({ assetOrder }) {
  const S = window.__sim, worldApi = S && S.shmetro, ring = window.__glStartupProbeRing;
  // Old artifacts have a cold singleton; P2 worlds retain live station assets.
  const api = worldApi && typeof worldApi.createLibrary === 'function'
    ? { ...worldApi, ...worldApi.createLibrary(), data:worldApi.data } : worldApi;
  const result = { complete: false, assets: [], failures: [], cleanupErrors: [], phases: [], firstErrorRead: null };
  window.__glStartupProbeResult = result; // Recover partial evidence if a later browser evaluation fails.
  const stage = name => { result.phase = name; result.phases.push({ name, atMs: performance.now() }); };
  const failure = (scope, error) => result.failures.push({ scope, error: error && error.stack || String(error) });
  let scene, originalChildren, originalBackground, originalFog, originalMode, originalPaused, originalTarget;
  const lights = [], owned = new Set();
  let statusBefore, mayClearCache = false, stagedScene = false;
  try {
    stage('p1:entry');
    if (window.__metroGlDiagnostics || S.renderer.__metroGlObserved) throw new Error('A synchronizing GL diagnostic/render wrapper is already installed');
    if (!api || !['assemble', 'release', 'getStatus', 'clearCache'].every(key => typeof api[key] === 'function')) throw new Error('Actual window.__sim.shmetro API unavailable');
    statusBefore = api.getStatus(); result.statusBefore = statusBefore;
    if (statusBefore.activeGroups !== 0 || statusBefore.decodedAssetIds.length !== 0) throw new Error('P1 must start without previous assemblies or decoded assets');
    mayClearCache = true;
    const assets = api.data && api.data.assets;
    for (const id of assetOrder) {
      const asset = assets && assets[id];
      if (!asset || asset.status === 'excluded' || !Array.isArray(asset.batches) || !asset.batches.length) throw new Error('Ineligible actual asset: ' + id);
    }
    scene = S.scene;
    originalChildren = scene.children.map(object => ({ object, visible: object.visible }));
    originalBackground = scene.background; originalFog = scene.fog;
    originalMode = S.G.mode; originalPaused = S.G.paused;
    originalTarget = S.renderer.getRenderTarget(); // Three.js JS state, no native GL query.
    scene.traverse(object => {
      if (object.isHemisphereLight || object.isAmbientLight || object.isDirectionalLight) {
        const light = object.clone(false); light.visible = true; light.intensity = Math.max(1, object.intensity || 0); light.castShadow = false; lights.push(light);
      }
    });
    const Group = S.train.group.constructor, Vec = S.camera.position.constructor;
    const fallback = () => new Group();
    stagedScene = true;
    originalChildren.forEach(item => { item.object.visible = false; });
    scene.background = null; scene.fog = null; lights.forEach(light => scene.add(light));
    if (!lights.length) throw new Error('No actual scene lighting to clone');
    // Deliberately leave G.mode and the game rAF unchanged. Paused physics still renders.
    for (const id of assetOrder) {
      const assetResult = { id, complete: false, errors: [], drawn: false };
      result.assets.push(assetResult);
      let group; const hooks = [];
      try {
        stage('p1:' + id + ':assemble');
        group = api.assemble(id, [{}], { enabled: true, fallback }); owned.add(group); scene.add(group);
        const started = performance.now(); let status = api.getStatus();
        while (status.pendingTextures && performance.now() - started < 30000) {
          await new Promise(resolve => setTimeout(resolve, 25)); status = api.getStatus();
        }
        assetResult.settled = status;
        if (status.pendingTextures || status.errors.length) throw new Error('Texture settle failed: ' + JSON.stringify(status));
        const meta = group.userData && group.userData.shmetro; assetResult.meta = meta && { ...meta };
        if (!meta || meta.status !== 'assembled') throw new Error('Actual assembly fell back: ' + JSON.stringify(meta));
        const meshes = []; group.traverse(object => { if (object.isMesh) meshes.push(object); });
        let renders = 0;
        meshes.forEach(mesh => {
          const previous = mesh.onBeforeRender; hooks.push({ mesh, previous });
          mesh.onBeforeRender = function (...args) { renders++; if (previous) return previous.apply(this, args); };
        });
        const asset = assets[id];
        const center = new Vec(...asset.bounds.min).add(new Vec(...asset.bounds.max)).multiplyScalar(.5);
        const size = new Vec(...asset.bounds.max).sub(new Vec(...asset.bounds.min));
        const span = Math.max(size.x, size.y, size.z, .1), camera = S.camera.clone();
        camera.fov = 42; camera.near = .005; camera.far = Math.max(100, span * 30);
        camera.position.copy(center).add(new Vec(span * 1.2, span * .7, span * 1.9));
        camera.lookAt(center); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
        lights.filter(light => light.isDirectionalLight).forEach(light => { light.position.copy(center).add(new Vec(span * 2, span * 4, span * 3)); });
        stage('p1:' + id + ':draw');
        scene.updateMatrixWorld(true); S.renderer.setRenderTarget(null); S.renderer.render(scene, camera);
        assetResult.drawn = true; assetResult.onBeforeRender = renders;
        assetResult.meshCount = meshes.length; assetResult.batches = asset.batches.length; assetResult.triangles = asset.triangles;
        // The FIRST probe getError is here, after the original first representative draw.
        // Snapshot the CPU-only ring first so the drain does not displace the draw's last calls.
        assetResult.ringBeforeDrain = ring ? ring.snapshot() : null;
        const gl = S.renderer.getContext();
        if (!result.firstErrorRead) result.firstErrorRead = { afterAsset: id, phase: result.phase, atMs: performance.now(), ringSequence: assetResult.ringBeforeDrain ? assetResult.ringBeforeDrain.totalCalls : null };
        for (;;) {
          const code = gl.getError();
          if (code === 0) break;
          assetResult.errors.push(code);
          if (!Number.isFinite(code)) throw new Error('getError returned a nonnumeric code');
        }
        stage('p1:' + id + ':after-draw');
        if (assetResult.errors.length) failure(id + ':GL', 'GL errors: ' + assetResult.errors.join(','));
        if (renders < 1 || meshes.length !== asset.batches.length) throw new Error('Actual imported meshes did not reach the original staged draw');
        assetResult.complete = true;
      } catch (error) { failure(id, error); }
      finally {
        for (const hook of hooks) hook.mesh.onBeforeRender = hook.previous;
        if (group) {
          try { api.release(group); owned.delete(group); }
          catch (error) { result.cleanupErrors.push({ scope: id + ':release', error: error.stack || String(error) }); }
          finally { scene.remove(group); }
        }
      }
    }
    result.complete = result.assets.length === assetOrder.length && result.assets.every(asset => asset.complete);
  } catch (error) { failure('staging', error); }
  finally {
    stage('p1:restore');
    // Every cleanup attempt is independent: release failure must not skip visibility/background/fog restoration.
    for (const group of owned) {
      try { api.release(group); } catch (error) { result.cleanupErrors.push({ scope: 'final-release', error: error.stack || String(error) }); }
      finally { if (scene) scene.remove(group); }
    }
    if (stagedScene) {
      for (const light of lights) { try { scene.remove(light); } catch (error) { result.cleanupErrors.push({ scope: 'light', error: String(error) }); } }
      scene.background = originalBackground; scene.fog = originalFog;
      for (const item of originalChildren) item.object.visible = item.visible;
      S.G.mode = originalMode; S.G.paused = originalPaused;
      try { S.renderer.setRenderTarget(originalTarget); } catch (error) { result.cleanupErrors.push({ scope: 'render-target', error: String(error) }); }
      result.restored = scene.background === originalBackground && scene.fog === originalFog && originalChildren.every(item => item.object.visible === item.visible && item.object.parent === scene) && S.G.mode === originalMode && S.G.paused === originalPaused && lights.every(light => light.parent !== scene);
      if (!result.restored) failure('restore', 'Original scene state was not restored');
    }
    if (mayClearCache) {
      try {
        result.cacheClear = api.clearCache(); result.statusAfter = api.getStatus();
        if (!result.cacheClear.cleared || result.statusAfter.activeGroups || result.statusAfter.instances || result.statusAfter.dynamicFaces || result.statusAfter.pendingTextures || result.statusAfter.errors.length) failure('cleanup', 'SHMETRO API did not become idle: ' + JSON.stringify(result.statusAfter));
      } catch (error) { result.cleanupErrors.push({ scope: 'cache-clear', error: error.stack || String(error) }); }
    }
    if (ring) result.ringAfterRestore = ring.snapshot();
    result.passed = result.complete && result.restored === true && result.failures.length === 0 && result.cleanupErrors.length === 0;
  }
  return result;
}

function compactTree(tree) { return { root: tree.root, fileCount: tree.fileCount, bytes: tree.bytes, sha256: tree.sha256 }; }
function writeJson(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' }); }
function newOutputDirectory(prefix, parent = OUTPUT) {
  const resolved = path.resolve(parent);
  assert(resolved === OUTPUT || resolved.startsWith(OUTPUT + path.sep), 'Reports must stay under shots/ignored/gl-startup-probe');
  fs.mkdirSync(resolved, { recursive: true });
  return fs.mkdtempSync(path.join(resolved, prefix));
}

async function runOne(input = {}) {
  const options = normalizeOptions(input);
  // Lazy import keeps requiring this module from launching a browser or running the CLI.
  const { launch, loadRoute, sampleMetrics, sleep, sha256File, hashTree } = require('./lib/shmetro-browser');
  const dist = path.resolve(options.dist || DIST), entry = path.join(dist, 'index.html');
  assert(fs.existsSync(entry), 'Existing miniapp/dist/index.html is required; this probe never builds it');
  const directory = newOutputDirectory('run-' + String(options.index || 1).padStart(3, '0') + '-', options.reportParent || OUTPUT);
  const report = { index: options.index || 1, passed: false, complete: false, startedAt: new Date().toISOString(), route: options.route, seed: 161602, quality: 'low', viewport: VIEWPORT, assetOrder: options.assetOrder, ringEnabled: options.ring, contextPolicy: options.contextPolicy, delayMs: options.delayMs, sampleMs: options.sampleMs, phases: [], console: [], logEntries: [], pageErrors: [], badResponses: [], requestFailures: [], failures: [], directory };
  report.artifact = { entry, entrySha256Before: sha256File(entry), distBefore: compactTree(hashTree(dist)) };
  let browser, page, cdp, ownServer;
  const mark = phase => { report.phase = phase; report.phases.push({ phase, at: new Date().toISOString() }); };
  const fail = (scope, error) => report.failures.push({ scope, error: error && error.stack || String(error) });
  try {
    let url = options.url;
    if (!url) { ownServer = createServer(dist); url = await listen(ownServer); }
    report.url = url;
    mark('launch'); browser = await launch(VIEWPORT); page = await browser.newPage();
    await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.setUserAgent(USER_AGENT);
    page.on('console', message => {
      const type = message.type(); if (type !== 'warn' && type !== 'warning' && type !== 'error') return;
      report.console.push({ type, text: message.text(), location: message.location(), phase: report.phase, at: new Date().toISOString() });
    });
    page.on('pageerror', error => report.pageErrors.push({ message: error.message, stack: error.stack, phase: report.phase }));
    page.on('response', response => { if (response.status() >= 400) report.badResponses.push({ status: response.status(), url: response.url(), phase: report.phase }); });
    page.on('requestfailed', request => report.requestFailures.push({ url: request.url(), failure: request.failure(), phase: report.phase }));
    cdp = await page.target().createCDPSession();
    cdp.on('Log.entryAdded', ({ entry: log }) => report.logEntries.push({ ...log, probePhase: report.phase }));
    await cdp.send('Log.enable');
    if (options.contextPolicy !== 'default') await page.evaluateOnNewDocument(installContextPolicy, options.contextPolicy);
    if (options.ring) await page.evaluateOnNewDocument(installNativeRing);
    mark('navigate'); await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    // Do not use waitForRuntime: it owns the legacy per-render diagnostic wrapper.
    await page.waitForFunction(() => window.__sim && window.__sim.renderer && window.__sim.camera && typeof window.__sim.buildService === 'function', { timeout: 60000 });
    mark('runtime-ready');
    report.environment = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mobile: !!window.__sim.isMobileGpu, userAgent: navigator.userAgent, diagnosticsInstalled: !!window.__metroGlDiagnostics, renderWrapped: !!window.__sim.renderer.__metroGlObserved }));
    assert.equal(report.environment.width, 844); assert.equal(report.environment.height, 390); assert.equal(report.environment.dpr, 2); assert.equal(report.environment.mobile, true);
    assert.equal(report.environment.diagnosticsInstalled, false); assert.equal(report.environment.renderWrapped, false);
    mark('route-build'); report.load = await loadRoute(page, options.route, { seed: 161602, quality: 'low' });
    mark('delay'); await sleep(options.delayMs);
    // Retain the existing sampleMetrics verbatim, including its renderer/vendor getParameter calls.
    mark('sample'); report.metrics = await sampleMetrics(page, { durationMs: options.sampleMs });
    mark('p1'); report.probe = await page.evaluate(probeAssets, { assetOrder: options.assetOrder });
    report.complete = !!report.probe.complete;
    if (!report.probe.passed) fail('p1', JSON.stringify({ failures: report.probe.failures, cleanupErrors: report.probe.cleanupErrors }));
  } catch (error) { fail(report.phase || 'setup', error); }
  finally {
    mark('collect');
    if (page && !page.isClosed()) {
      try {
        const evidence = await page.evaluate(() => ({ partial: window.__glStartupProbeResult || null, ring: window.__glStartupProbeRing ? window.__glStartupProbeRing.snapshot() : null }));
        if (!report.probe && evidence.partial) report.probe = evidence.partial;
        report.ring = evidence.ring;
        if (options.ring && (!report.ring || !report.ring.totalCalls || report.ring.patchFailures.length)) fail('native-ring', 'Native prototype ring absent, empty or incompletely installed: ' + JSON.stringify(report.ring && report.ring.patchFailures));
        if (report.ring && report.ring.observedErrors.length) fail('native-getError', JSON.stringify(report.ring.observedErrors));
        if (options.ring) {
          const restoreErrors = await page.evaluate(() => window.__glStartupProbeRing ? window.__glStartupProbeRing.restore() : []);
          if (restoreErrors.length) fail('prototype-restore', JSON.stringify(restoreErrors));
        }
      } catch (error) { fail('evidence', error); }
    }
    // The browser/context must be fresh next round, even when cleanup or evidence retrieval failed.
    if (browser) { try { await browser.close(); } catch (error) { fail('browser-close', error); } }
    if (cdp) { try { await cdp.detach(); } catch (error) { report.cdpDetachNote = error.message || String(error); } }
    try { await closeServer(ownServer); } catch (error) { fail('server-close', error); }
    try {
      report.artifact.entrySha256After = sha256File(entry); report.artifact.distAfter = compactTree(hashTree(dist));
      report.artifact.unchanged = report.artifact.entrySha256Before === report.artifact.entrySha256After && report.artifact.distBefore.sha256 === report.artifact.distAfter.sha256;
      if (!report.artifact.unchanged) fail('artifact', 'Existing miniapp/dist changed while this run was executing');
    } catch (error) { fail('artifact', error); }
    const errorMessages = report.console.filter(message => message.type === 'error');
    const errorLogs = report.logEntries.filter(message => message.level === 'error');
    const glWarnings = report.console.concat(report.logEntries).filter(message => /(?:GL_INVALID_|INVALID_OPERATION|INVALID_ENUM|INVALID_VALUE|INVALID_FRAMEBUFFER_OPERATION|CONTEXT_LOST_WEBGL|OUT_OF_MEMORY|GL128[0-9])/.test(message.text || ''));
    if (report.pageErrors.length || errorMessages.length || errorLogs.length || glWarnings.length || report.badResponses.length || report.requestFailures.length) fail('browser-errors', JSON.stringify({ pageErrors: report.pageErrors.length, consoleErrors: errorMessages.length, logErrors: errorLogs.length, glWarnings: glWarnings.length, badResponses: report.badResponses.length, requestFailures: report.requestFailures.length }));
    mark('finished'); report.finishedAt = new Date().toISOString();
    report.passed = report.complete && !!report.probe && report.probe.passed && report.failures.length === 0 && report.artifact.unchanged === true;
    report.reportPath = path.join(directory, 'report.json');
    // Independent, create-only files preserve the first failure across runs and CLI invocations.
    writeJson(path.join(directory, 'console.json'), { console: report.console, logEntries: report.logEntries, pageErrors: report.pageErrors, badResponses: report.badResponses, requestFailures: report.requestFailures });
    writeJson(path.join(directory, 'ring.json'), { enabled: options.ring, final: report.ring || null, beforeDrains: report.probe ? report.probe.assets.map(asset => ({ id: asset.id, ring: asset.ringBeforeDrain || null })) : [] });
    writeJson(report.reportPath, report);
  }
  return report;
}

async function main(argv = process.argv.slice(2)) {
  const options = Array.isArray(argv) ? parseArgs(argv) : normalizeOptions(argv);
  if (options.help) {
    console.log('node tests/regress_gl_startup_probe.js [--route=full16] [--runs=5] [--delay-ms=500] [--sample-ms=1500] [--ring] [--context-policy=default|no-msaa|cpu-canvas] [--asset-order=sign_exit,tvm_line1]');
    return { passed: true, help: true };
  }
  const directory = newOutputDirectory('session-');
  const summary = { passed: false, complete: false, startedAt: new Date().toISOString(), options: { route: options.route, runs: options.runs, delayMs: options.delayMs, sampleMs: options.sampleMs, ring: options.ring, contextPolicy: options.contextPolicy, assetOrder: options.assetOrder }, directory, runs: [], failures: [], limitations: ['First drain includes any menu/PMREM/route residual flags; its first asset is not established as their cause.', 'The existing launch helper uses Chromium headless=new and SwiftShader; headful/hardware/Heybox device claims are not made.', 'The retained sampleMetrics performs its original renderer/vendor getParameter calls; the optional ring adds no native queries.', 'The game rAF remains active during staging and asynchronous texture waits; passing repetitions do not establish a GL1282 root-cause fix.'] };
  let server;
  try {
    server = createServer(options.dist || DIST); const url = await listen(server);
    for (let index = 1; index <= options.runs; index++) {
      const run = await runOne({ ...options, index, url, reportParent: directory });
      const codes = (run.probe && run.probe.assets || []).flatMap(asset => asset.errors || []);
      const warnings = run.console.concat(run.logEntries).filter(message => ['warn', 'warning'].includes(message.type || message.level));
      summary.runs.push({ index, passed: run.passed, complete: run.complete, report: run.reportPath, glCodes: codes, warningCount: warnings.length });
      if (!run.passed) summary.failures.push({ run: index, report: run.reportPath, failures: run.failures });
      console.log(JSON.stringify({ run: index, passed: run.passed, phases: run.phases.map(item => item.phase), drawPhases: run.probe && run.probe.phases.map(item => item.name), glCodes: codes, warnings: warnings.slice(0, 5).map(message => ({ text: message.text, location: message.location || { url: message.url, lineNumber: message.lineNumber } })), warningCount: warnings.length, failureCount: run.failures.length, report: run.reportPath }));
    }
  } catch (error) { summary.failures.push({ scope: 'fatal', error: error.stack || String(error) }); }
  finally { try { await closeServer(server); } catch (error) { summary.failures.push({ scope: 'server-close', error: String(error) }); } }
  summary.complete = summary.runs.length === options.runs && summary.runs.every(run => run.complete);
  summary.passed = summary.complete && summary.failures.length === 0 && summary.runs.every(run => run.passed);
  summary.finishedAt = new Date().toISOString(); summary.report = path.join(directory, 'summary.json');
  writeJson(summary.report, summary);
  console.log(JSON.stringify({ passed: summary.passed, complete: summary.complete, runs: summary.runs.length, failedRuns: summary.runs.filter(run => !run.passed).map(run => run.index), report: summary.report }));
  return summary;
}

module.exports = { main, runOne, parseArgs, normalizeOptions, installContextPolicy, installNativeRing, probeAssets, previewHtml, createServer };
if (require.main === module) main().then(result => { if (!result.passed) process.exitCode = 1; }).catch(error => { console.error(error.stack || String(error)); process.exitCode = 1; });

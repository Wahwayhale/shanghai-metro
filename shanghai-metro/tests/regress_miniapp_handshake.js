'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const { artifactBaseline } = require('./lib/shmetro-browser');

const DIST = path.resolve(T.ROOT, 'miniapp', 'dist');
const ASSETS_DIR = path.join(DIST, 'assets');
const DELAY_ENGINE_MS = 2500;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

function inspectStaticDist() {
  const entryHtmlPath = path.join(DIST, 'index.html');
  assert(fs.existsSync(entryHtmlPath), 'Missing miniapp/dist/index.html; run miniapp build first');
  const html = fs.readFileSync(entryHtmlPath, 'utf8');
  assert(html.includes('data-heybox-runtime-gate-bootstrap'), 'dist/index.html must retain runtime gate bootstrap');
  assert(html.includes('data-heybox-runtime-gate-style'), 'dist/index.html must retain runtime gate style');
  assert(html.includes('data-heybox-runtime-gate-script'), 'dist/index.html must retain runtime gate script');
  assert(html.includes("connect-src 'none'"), "dist/index.html must keep production CSP connect-src 'none'");
  assert(!/<link\b[^>]*modulepreload/i.test(html), 'dist/index.html must not emit <link ... modulepreload> tags');

  const files = fs.readdirSync(ASSETS_DIR);
  const entryMatches = files.filter(f => /^index-[^.]+\.js$/.test(f));
  assert.equal(entryMatches.length, 1, 'Expected exactly one entry index-*.js in dist/assets: ' + JSON.stringify(entryMatches));
  const entryFile = entryMatches[0];
  const entryPath = path.join(ASSETS_DIR, entryFile);
  const entryBytes = fs.statSync(entryPath).size;
  const entrySrc = fs.readFileSync(entryPath, 'utf8');
  assert(entryBytes < 300 * 1024, `Entry ${entryFile} too large (${entryBytes} B >= 300 KB); engine likely inlined`);
  assert(!entrySrc.includes('WebGLRenderer'), `Entry ${entryFile} must not bundle Three.js`);
  assert(!entrySrc.includes('__METRO_DATA_RX__'), `Entry ${entryFile} must not bundle parts.bundle runtime`);
  assert(!entrySrc.includes('rel="modulepreload"'), `Entry ${entryFile} must not include Vite modulepreload fetch polyfill`);

  const engineMatches = files.filter(f =>
    /\.js$/.test(f)
    && f !== entryFile
    && !/^data-/.test(f)
    && !/^pa\d/.test(f)
    && f !== 'opus-dec.js'
  );
  assert(engineMatches.length >= 1, 'Missing async engine chunk (parts.bundle-*.js) in dist/assets');
  const engineFile = engineMatches.find(f => /^parts\.bundle-/.test(f)) || engineMatches[0];
  const engineBytes = fs.statSync(path.join(ASSETS_DIR, engineFile)).size;
  assert(engineBytes > 500 * 1024, `Unexpected tiny engine chunk ${engineFile}: ${engineBytes} B`);

  return { entryFile, entryBytes, engineFile, engineBytes };
}

function createHostPageHtml(nonce) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>Mock Heybox Host</title></head>
<body style="margin:0;background:#111">
<iframe id="miniFrame" src="/?hb_mini_bridge_nonce=${encodeURIComponent(nonce)}" style="width:844px;height:390px;border:0"></iframe>
<script>
(() => {
  const N = 'heybox:miniprogram', V = 2, EXPECTED_NONCE = ${JSON.stringify(nonce)};
  const frame = document.getElementById('miniFrame');
  const t0 = performance.now();
  const log = window.__hostBridgeLog = {
    t0,
    gateProbeAt: null,
    handshakeAt: null,
    viewportInfoAt: null,
    setDisplayAt: null,
    storageGetAt: null,
    methods: [],
  };
  const winInfo = { windowWidth: 844, windowHeight: 390, safeArea: { top: 0, left: 44, right: 800, bottom: 390 } };
  const envInfo = {
    operatingSystem: { name: 'android', version: '14' },
    runtime: { mode: 'release' },
    host: { appVersion: '1.3.400' },
  };
  window.addEventListener('message', ev => {
    const d = ev.data;
    if (!d || d.namespace !== N || d.nonce !== EXPECTED_NONCE) return;
    if (d.type === 'request' && d.method === 'runtime.gate.probe') {
      if (log.gateProbeAt == null) log.gateProbeAt = performance.now();
      ev.source.postMessage({ namespace: N, version: V, nonce: d.nonce, type: 'response', id: d.id, method: d.method, payload: { ready: true } }, '*');
      return;
    }
    if (d.type === 'handshake' && d.method === 'sdk.handshake') {
      if (log.handshakeAt == null) log.handshakeAt = performance.now();
      ev.source.postMessage({ namespace: N, version: V, nonce: d.nonce, type: 'response', id: d.id, method: d.method, payload: { environment: envInfo } }, '*');
      ev.source.postMessage({ namespace: N, version: V, nonce: d.nonce, type: 'event', method: 'ready', payload: { timestamp: Date.now() } }, '*');
      return;
    }
    if (d.type === 'request') {
      log.methods.push({ method: d.method, at: performance.now() });
      let payload = {};
      if (d.method === 'environment.getInfo') payload = envInfo;
      else if (d.method === 'viewport.getWindowInfo') {
        if (log.viewportInfoAt == null) log.viewportInfoAt = performance.now();
        payload = winInfo;
      } else if (d.method === 'viewport.setDisplay') {
        if (log.setDisplayAt == null) log.setDisplayAt = performance.now();
        payload = { supported: true };
      } else if (d.method === 'storage.getStorage') {
        if (log.storageGetAt == null) log.storageGetAt = performance.now();
        payload = { data: null };
      } else if (d.method === 'cloud.storage.getStorage') {
        payload = '';
      }
      ev.source.postMessage({ namespace: N, version: V, nonce: d.nonce, type: 'response', id: d.id, method: d.method, payload }, '*');
    }
  });
})();
</script>
</body>
</html>`;
}

async function main() {
  const artifactsBefore = artifactBaseline();
  const staticCheck = inspectStaticDist();
  const nonce = 'test_nonce_hs';
  const net = {
    startedAt: Date.now(),
    partsStartedMs: null,
    partsCompletedMs: null,
    dataRequests: [],
    badResponses: [],
  };

  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(req.url.split('?')[0]);
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (pathname === '/__host__') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(createHostPageHtml(nonce));
      return;
    }
    const rel = pathname === '/' ? '/index.html' : pathname;
    const file = path.resolve(DIST, '.' + rel);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(file);
    const isDataChunk = /^\/assets\/data-.*\.js$/.test(pathname);
    if (isDataChunk) net.dataRequests.push(pathname);
    const isEngineChunk = pathname === '/assets/' + staticCheck.engineFile;
    const send = () => {
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      const stream = fs.createReadStream(file);
      if (isEngineChunk) {
        stream.on('end', () => { net.partsCompletedMs = Date.now() - net.startedAt; });
      }
      stream.pipe(res);
    };
    if (isEngineChunk) {
      net.partsStartedMs = Date.now() - net.startedAt;
      setTimeout(send, DELAY_ENGINE_MS);
    } else {
      send();
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  let browser;
  const pageErrors = [];
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/__host__';
    browser = await puppeteer.launch({
      executablePath: T.CHROME,
      headless: 'new',
      args: T.launchArgs(),
      protocolTimeout: 120000,
      defaultViewport: { width: 844, height: 390, deviceScaleFactor: 1 },
    });
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__cspViolations = [];
      window.addEventListener('securitypolicyviolation', e => {
        window.__cspViolations.push({ directive: e.violatedDirective, blocked: e.blockedURI });
      });
    });
    page.on('pageerror', e => pageErrors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });
    page.on('response', r => { if (r.status() >= 400) net.badResponses.push({ status: r.status(), url: r.url() }); });

    net.startedAt = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // 确认在 parts.bundle 延迟窗口内就完成 gate -> sdk.handshake -> ready -> initHostViewport
    await page.waitForFunction(() => {
      const l = window.__hostBridgeLog;
      return l && l.handshakeAt != null && l.viewportInfoAt != null;
    }, { timeout: 15000 });
    const preEngineHost = await page.evaluate(() => {
      const l = window.__hostBridgeLog;
      const frame = document.getElementById('miniFrame');
      const w = frame && frame.contentWindow;
      return {
        gateProbeMs: l.gateProbeAt - l.t0,
        handshakeMs: l.handshakeAt - l.t0,
        viewportInfoMs: l.viewportInfoAt - l.t0,
        hasSimYet: !!(w && w.__sim),
        hbReady: !!(w && w.__HB_READY__),
        handshakeState: w && w.__HB_SDK__ ? w.__HB_SDK__.getHandshakeState().status : null,
        partsCompletedBeforeViewportInfo: netPartsCompletedSnapshot(),
      };
      function netPartsCompletedSnapshot() { return false; }
    });
    const partsCompletedAtCheck = net.partsCompletedMs;
    assert(preEngineHost.handshakeMs < 1500, 'sdk.handshake took too long: ' + preEngineHost.handshakeMs + ' ms');
    assert.equal(partsCompletedAtCheck, null, 'Handshake + viewportInfo must settle BEFORE delayed parts.bundle completes');
    assert.equal(preEngineHost.hasSimYet, false, 'Heavy game engine must NOT block before handshake settles');
    assert.equal(preEngineHost.hbReady, true, 'window.__HB_READY__ must be true before engine bundle arrives');
    assert.equal(preEngineHost.handshakeState, 'ready', 'hbSDK handshake status must be ready before engine bundle arrives');

    const childFrame = page.frames().find(f => f !== page.mainFrame());
    assert(childFrame, 'Missing miniapp iframe');

    await childFrame.waitForFunction(() => !!(window.__sim && window.__sim.renderer && !document.getElementById('bootSplash')), { timeout: 60000 });
    await page.waitForFunction(() => !!(window.__hostBridgeLog && window.__hostBridgeLog.storageGetAt != null), { timeout: 15000 });

    const childState = await childFrame.evaluate(() => ({
      rendererReady: !!(window.__sim && window.__sim.renderer),
      bootSplashGone: !document.getElementById('bootSplash'),
      touchMode: document.body.classList.contains('touch-mode'),
      hbReady: !!window.__HB_READY__,
      handshakeStatus: window.__HB_SDK__ ? window.__HB_SDK__.getHandshakeState().status : null,
      cspViolations: window.__cspViolations || [],
      routeCount: document.querySelectorAll('.route-card').length,
    }));
    const finalHost = await page.evaluate(() => {
      const l = window.__hostBridgeLog;
      return {
        storageGetMs: l.storageGetAt - l.t0,
        viewportInfoMs: l.viewportInfoAt - l.t0,
        setDisplayMs: l.setDisplayAt != null ? l.setDisplayAt - l.t0 : null,
        methods: l.methods.map(m => m.method),
      };
    });

    assert.equal(childState.rendererReady, true, 'Engine renderer did not become ready');
    assert.equal(childState.bootSplashGone, true, '#bootSplash not dismissed');
    assert.equal(childState.touchMode, true, 'Android host touch-mode must sync after dynamic engine load');
    assert.equal(childState.hbReady, true);
    assert.equal(childState.handshakeStatus, 'ready');
    assert.deepEqual(childState.cspViolations, [], 'Unexpected CSP violations');
    assert(childState.routeCount >= 20, 'Menu route cards did not render');
    assert.deepEqual(net.dataRequests, [], 'Cold boot must not fetch data-*.js chunks');
    assert.deepEqual(net.badResponses, [], 'Unexpected HTTP >= 400 responses');
    assert.deepEqual(pageErrors, [], 'Page errors detected');
    assert(net.partsCompletedMs != null && finalHost.storageGetMs >= finalHost.viewportInfoMs, 'storage hydration must run after handshake & engine boot');

    const artifactsAfter = artifactBaseline();
    const artifactsUnchanged = artifactsBefore.miniappDist.sha256 === artifactsAfter.miniappDist.sha256;
    assert(artifactsUnchanged, 'miniapp/dist mutated during test');

    console.log(JSON.stringify({
      passed: true,
      staticCheck,
      preEngineHost: {
        gateProbeMs: Math.round(preEngineHost.gateProbeMs),
        handshakeMs: Math.round(preEngineHost.handshakeMs),
        viewportInfoMs: Math.round(preEngineHost.viewportInfoMs),
        hasSimYet: preEngineHost.hasSimYet,
        handshakeState: preEngineHost.handshakeState,
      },
      net: {
        partsStartedMs: net.partsStartedMs,
        partsCompletedMs: net.partsCompletedMs,
        dataRequests: net.dataRequests,
      },
      finalHost,
      childState,
      artifactsUnchanged,
    }, null, 2));
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error(err.stack || String(err));
  process.exit(1);
});

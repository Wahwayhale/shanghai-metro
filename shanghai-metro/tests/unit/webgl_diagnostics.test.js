'use strict';
const assert = require('assert/strict');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const THREE = require('three');
const { createShmetroAssetLibrary } = require('../../parts/34_shmetro_assets');
const { EventEmitter } = require('events');
const { installWebglDiagnostics, attachGlDiagnostics } = require('../lib/webgl-diagnostics');
const plain = value => JSON.parse(JSON.stringify(value));

function fixture(trace = false, install = true) {
  const context = vm.createContext({});
  vm.runInContext(    'const states = new WeakMap();' +
    'class FakeGL {' +
    ' constructor(){states.set(this,{queue:[],reads:0,args:null,result:{native:true},failure:new Error("native failure")});this.NO_ERROR=0;this.INVALID_ENUM=1280;this.INVALID_OPERATION=1282;}' +
    ' getError(){const s=states.get(this);if(!s)throw new TypeError("Illegal invocation");s.reads++;return s.queue.length?s.queue.shift():0;}' +
    ' drawElements(...args){const s=states.get(this);if(!s)throw new TypeError("Illegal invocation");s.args=args;if(args[0]===999)s.queue.push(1282);return s.result;}' +
    ' fail(){const s=states.get(this);s.queue.push(1282);throw s.failure;}' +
    ' getExtension(name){const gl=this;if(name==="WEBGL_lose_context")return {loseContext(){states.get(gl).queue.push(37442);}};return {drawInstanced(){states.get(gl).queue.push(1280);return 17;}};}' +
    '}' +
    'class FakeCanvas {' +
    ' constructor(gl){this.gl=gl===undefined?new FakeGL():gl;this.dataset={};this.id="";}' +
    ' getContext(kind){return ["webgl","experimental-webgl","webgl2"].includes(kind)?this.gl:null;}' +
    '}' +
    'globalThis.window=globalThis;globalThis.HTMLCanvasElement=FakeCanvas;' +
    'globalThis.fixtureApi={' +
    ' canvas:(gl)=>new FakeCanvas(gl),state:gl=>states.get(gl),' +
    ' inject:(gl,...codes)=>states.get(gl).queue.push(...codes),' +
    ' freezeDraw:gl=>Object.defineProperty(gl,"drawElements",{value:FakeGL.prototype.drawElements,writable:false,configurable:false})' +
    '};', context);
  if (install) vm.runInContext('(' + installWebglDiagnostics.toString() + ')(' + JSON.stringify({ trace }) + ')', context);
  return { context, api: context.fixtureApi, get diagnostics() { return context.__metroGlDiagnostics; } };
}

class FakePage extends EventEmitter {
  async evaluateOnNewDocument(fn, options) { this.injection = { fn, options }; }
  navigate() {
    this.environment = fixture(false, false);
    vm.runInContext('(' + this.injection.fn.toString() + ')(' + JSON.stringify(this.injection.options) + ')', this.environment.context);
  }
  async evaluate(fn) { return vm.runInContext('(' + fn.toString() + ')()', this.environment.context); }
}

function p1Fixture() {
  const ids = ['sign_exit', 'tvm_line1', 'ticket_barrier_closed', 'security_machine', 'psd_glass_railmap', 'security_pole_bbmodel'];
  const triangle = { material:'panel', positions:[0,0,0,1,0,0,0,1,0], normals:[0,0,1,0,0,1,0,0,1], uvs:[0,0,1,0,0,1] };
  const data = { schema:1, units:'metres', axis:'Y_UP', materials:{ panel:{ color:0xffffff } }, textures:{}, coverage:{ fixture:true }, assets:{} };
  for (const id of ids) data.assets[id] = { status:'adapted', triangles:1, bounds:{ min:[0,0,0], max:[1,1,0] }, batches:[triangle] };
  const api = createShmetroAssetLibrary(data, THREE);
  // This fixture already owns a dedicated cold staging library.
  api.createLibrary = () => api;
  api.data = data;
  api.resolveStationAssets = () => ({ schema:1, phase:'P1', assets:{ fixture:{ status:'retained-existing', sourceAssetId:null, fallbackReason:'disabled' } } });
  const scene = new THREE.Scene();
  const visible = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial());
  const hidden = new THREE.Group(); hidden.visible = false;
  scene.add(visible, hidden, new THREE.HemisphereLight(), new THREE.AmbientLight(), new THREE.DirectionalLight());
  scene.background = new THREE.Color(0x123456); scene.fog = new THREE.Fog(0x789abc, 1, 20);
  const original = { children:scene.children.map(object => ({ object, visible:object.visible })), background:scene.background, fog:scene.fog };
  const G = { mode:'driving', paused:true, s:0, doorT:0 }, renders = [];
  const gl = { NO_ERROR:0, RGBA:6408, UNSIGNED_BYTE:5121, drawingBufferWidth:1, drawingBufferHeight:1, getError:()=>0, readPixels:(x,y,w,h,format,type,pixels)=>pixels.fill(0) };
  const renderer = {
    getContext:()=>gl, setRenderTarget:()=>{},
    render(target, camera) {
      const staged = target.children.filter(object => object.userData.shmetro);
      if (staged.length) renders.push({ ids:staged.map(object => object.userData.shmetro.assetId), mode:G.mode });
      target.traverseVisible(object => { if (object.isMesh) object.onBeforeRender(renderer, target, camera, object.geometry, object.material, null); });
    }
  };
  const S = { G, shmetro:api, scene, renderer, camera:new THREE.PerspectiveCamera(60,1,.1,100), train:{ group:new THREE.Group() }, line:{ id:'fixture-line' }, path:{ stations:[{ zh:'Fixture' }] }, routeDef:{ id:'fixture-route' } };
  const browser = vm.createContext({ window:{ __sim:S }, performance, setTimeout, clearTimeout,
    document:{ createElement:tag => {
      assert.equal(tag, 'canvas');
      return { width:0, height:0, getContext:()=>({ fillRect(){}, createImageData:(w,h)=>({ data:new Uint8ClampedArray(w*h*4) }), putImageData(){} }), toDataURL:()=> 'data:image/png;base64,AA==' };
    } }
  });
  const module = { exports:{} };
  const source = fs.readFileSync(path.resolve(__dirname, '../lib/shmetro-browser.js'), 'utf8');
  vm.runInNewContext(source, { module, exports:module.exports, console, Buffer, setTimeout,
    require: name => name === 'puppeteer-core' || name === '../testenv' ? {} : require(name)
  }, { filename:'shmetro-browser.js' });
  const page = { evaluate:async (fn,args) => {
    browser.__evaluateArgs = args;
    return vm.runInContext('(' + fn.toString() + ')(__evaluateArgs)', browser);
  } };
  return { api, S, ids, renders, original, run:options=>module.exports.runShmetroApiChecks(page, options) };
}

function assertP1Restored(fixture) {
  const { S, original } = fixture;
  assert.equal(S.G.mode, 'driving'); assert.equal(S.G.paused, true);
  assert.strictEqual(S.scene.background, original.background); assert.strictEqual(S.scene.fog, original.fog);
  assert.deepEqual(S.scene.children.map(object => object.uuid), original.children.map(item => item.object.uuid));
  for (const item of original.children) assert.equal(item.object.visible, item.visible);
}

let passed = 0;
async function test(name, run) {
  await run(); passed++; console.log('PASS ' + name);
}

(async () => {
  for (const trace of [false, true]) {
    await test('explicit tagged probe retirement is separate from live errors trace=' + trace, () => {
      const f=fixture(trace), canvas=f.api.canvas(); canvas.dataset.metroGlRole='capability-probe'; const gl=canvas.getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();
      assert.deepEqual(plain(f.diagnostics.checkpoint('after-retire')),[]);
      const s=f.diagnostics.snapshot();assert.equal(s.errorCount,0);assert.equal(s.retirements.length,1);assert.equal(s.contextCount,1);assert.equal(s.activeContextCount,0);
      assert.equal(s.retirements[0].role,'capability-probe');
    });
    await test('probe errors before retirement remain failures trace=' + trace, () => {
      const f=fixture(trace), canvas=f.api.canvas();canvas.dataset.metroGlRole='capability-probe';const gl=canvas.getContext('webgl2');f.api.inject(gl,1282);
      gl.getExtension('WEBGL_lose_context').loseContext();assert.equal(f.diagnostics.snapshot().errorCount,1);assert.deepEqual(plain(f.diagnostics.checkpoint('after-retire')),[1282]);
    });
    await test('spontaneous probe loss cannot be classified as successful retirement trace=' + trace, () => {
      const f=fixture(trace),canvas=f.api.canvas();canvas.dataset.metroGlRole='capability-probe';const gl=canvas.getContext('webgl2');f.api.inject(gl,37442);
      gl.getExtension('WEBGL_lose_context').loseContext();assert.equal(f.diagnostics.snapshot().errorCount,1);assert.deepEqual(plain(f.diagnostics.checkpoint('unexpected')),[37442]);
    });
    await test('non-loss errors on a retired probe remain fatal trace=' + trace, () => {
      const f=fixture(trace),canvas=f.api.canvas();canvas.dataset.metroGlRole='capability-probe';const gl=canvas.getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();f.api.inject(gl,1282);assert.deepEqual(plain(f.diagnostics.checkpoint('retired-error')),[1282]);assert.equal(f.diagnostics.snapshot().errorCount,1);
    });
    await test('explicit probe close preserves the native loss flag for callers trace=' + trace, () => {
      const f=fixture(trace),canvas=f.api.canvas();canvas.dataset.metroGlRole='capability-probe';const gl=canvas.getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();assert.equal(gl.getError(),37442);assert.equal(gl.getError(),0);assert.deepEqual(plain(f.diagnostics.checkpoint('retired-clean')),[]);assert.equal(f.diagnostics.snapshot().errorCount,0);
    });
    for(const tagged of [false,true])await test('live scene context loss stays fatal tagged=' + tagged + ' trace=' + trace, () => {
      const f=fixture(trace),canvas=f.api.canvas();canvas.id='scene';if(tagged)canvas.dataset.metroGlRole='capability-probe';const gl=canvas.getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();assert.deepEqual(plain(f.diagnostics.checkpoint('scene-loss')),[37442]);assert.equal(f.diagnostics.snapshot().errorCount,1);assert.equal(f.diagnostics.snapshot().retirements.length,0);
    });
  }
  await test('serialized browser function works without CommonJS or outer closures', () => {
    const f = fixture();
    assert.equal(typeof f.diagnostics.checkpoint, 'function');
    assert.equal(f.diagnostics.snapshot().stage, 'boot');
    assert.equal(f.diagnostics.snapshot().trace, false);
  });
  await test('default mode reads only at checkpoints and collects multiple startup errors', () => {
    const f = fixture(), canvas = f.api.canvas(), gl = canvas.getContext('webgl2');
    f.api.inject(gl, 1280, 1282);
    assert.equal(f.api.state(gl).reads, 0);
    assert.deepEqual(plain(f.diagnostics.checkpoint('menu')), [1280, 1282]);
    const s = f.diagnostics.snapshot();
    assert.equal(s.errorCount, 2); assert.equal(s.contextCount, 1); assert.equal(s.callCount, 0);
    assert.deepEqual(plain(s.errors.map(e => e.code)), [1280, 1282]);
  });
  await test('later zero samples and external reads cannot clear accumulated failures', () => {
    const f = fixture(), gl = f.api.canvas().getContext('webgl');
    f.api.inject(gl, 1282); f.diagnostics.checkpoint('first');
    assert.equal(gl.getError(), 0);
    assert.deepEqual(plain(f.diagnostics.checkpoint('later')), []);
    assert.equal(f.diagnostics.snapshot().errorCount, 1);
  });
  await test('all supported context names deduplicate the same context', () => {
    const f = fixture(), canvas = f.api.canvas();
    const gl = canvas.getContext('webgl');
    assert.strictEqual(canvas.getContext('experimental-webgl'), gl);
    assert.strictEqual(canvas.getContext('webgl2'), gl);
    assert.equal(canvas.getContext('2d'), null);
    assert.equal(f.api.canvas(null).getContext('webgl'), null);
    assert.equal(f.diagnostics.snapshot().contextCount, 1);
  });
  await test('stage is explicit and checkpoint labels do not replace p1 stage', () => {
    const f = fixture(), gl = f.api.canvas().getContext('webgl');
    f.diagnostics.setStage('p1:sign_exit'); f.api.inject(gl, 1282);
    f.diagnostics.checkpoint('render:before');
    const s = f.diagnostics.snapshot();
    assert.equal(s.stage, 'p1:sign_exit'); assert.equal(s.errors[0].stage, s.stage);
    assert.equal(s.checkpoints[0].label, 'render:before'); assert.equal(s.checkpoints[0].stage, s.stage);
  });
  await test('checkpoint read cap retains every nonzero read and leaves excess for next sample', () => {
    const f = fixture(), gl = f.api.canvas().getContext('webgl');
    const codes = Array.from({ length: 20 }, (_, i) => 9000 + i);
    f.api.inject(gl, ...codes);
    assert.deepEqual(plain(f.diagnostics.checkpoint('cap')), codes.slice(0, 16));
    assert.equal(f.api.state(gl).reads, 16);
    assert.equal(f.diagnostics.snapshot().checkpoints[0].limitReached, true);
    assert.deepEqual(plain(f.diagnostics.checkpoint('rest')), codes.slice(16));
    assert.equal(f.diagnostics.snapshot().errorCount, 20);
  });
  await test('trace records the generating method and replays error to public getError', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl2');
    f.diagnostics.setStage('p1:draw'); gl.drawElements(999, 6, 5123, 0);
    let s = f.diagnostics.snapshot();
    assert.equal(s.errorCount, 1); assert.equal(s.errors[0].method, 'drawElements');
    assert.deepEqual(plain(s.errors[0].args), [999, 6, 5123, 0]);
    assert.equal(s.errors[0].stage, 'p1:draw'); assert.match(s.errors[0].stack, /drawElements|wrapped/);
    assert.equal(gl.getError(), 1282); assert.equal(gl.getError(), 0);
    s = f.diagnostics.snapshot(); assert.equal(s.errorCount, 1); assert.equal(s.callCount, 3);
  });
  await test('trace checkpoint consumes pending errors without double counting', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    gl.drawElements(999); assert.deepEqual(plain(f.diagnostics.checkpoint('after')), [1282]);
    assert.equal(gl.getError(), 0); assert.equal(f.diagnostics.snapshot().errorCount, 1);
    assert.deepEqual(plain(f.diagnostics.checkpoint('again')), []);
  });
  await test('trace coalesces unread flags and keeps both distinct error types', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    gl.drawElements(999); gl.drawElements(999); f.api.inject(gl, 1280);
    const codes = [gl.getError(), gl.getError()].sort();
    assert.deepEqual(codes, [1280, 1282]); assert.equal(gl.getError(), 0);
    assert.equal(f.diagnostics.snapshot().errorCount, 3);
  });
  await test('trace captures native residual errors even without a wrapped generating call', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    f.api.inject(gl, 1282); assert.equal(gl.getError(), 1282);
    assert.equal(f.diagnostics.snapshot().errors[0].method, 'getError');
    assert.equal(f.diagnostics.snapshot().errorCount, 1);
  });
  await test('contexts keep independent pending errors and stable context IDs', () => {
    const f = fixture(true), a = f.api.canvas().getContext('webgl'), b = f.api.canvas().getContext('webgl2');
    a.drawElements(999); assert.equal(b.getError(), 0); assert.equal(a.getError(), 1282);
    assert.equal(f.diagnostics.snapshot().contextCount, 2);
    assert.equal(f.diagnostics.snapshot().errors[0].contextId, 1);
  });
  await test('native return identity arguments and thrown exceptions are preserved', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    assert.strictEqual(gl.drawElements(4, 6, 5123, 0), f.api.state(gl).result);
    assert.deepEqual(plain(f.api.state(gl).args), [4, 6, 5123, 0]);
    assert.throws(() => gl.fail(), error => error === f.api.state(gl).failure);
    assert.equal(gl.getError(), 1282); assert.equal(f.diagnostics.snapshot().errorCount, 1);
    assert.throws(() => gl.getError.call({}), /Illegal invocation/);
  });
  await test('trace extension methods keep errors visible and record the extension name', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    assert.equal(gl.getExtension('ANGLE_instanced_arrays').drawInstanced(), 17);
    assert.equal(gl.getError(), 1280);
    assert.equal(f.diagnostics.snapshot().errors[0].method, 'ANGLE_instanced_arrays.drawInstanced');
  });
  await test('repeat installation and getContext do not stack wrappers', () => {
    const f = fixture(true), canvas = f.api.canvas(), gl = canvas.getContext('webgl');
    const api = f.diagnostics, draw = gl.drawElements;
    vm.runInContext('(' + installWebglDiagnostics.toString() + ')({trace:true})', f.context);
    canvas.getContext('webgl2'); assert.strictEqual(f.diagnostics, api); assert.strictEqual(gl.drawElements, draw);
    gl.drawElements(999); assert.equal(f.diagnostics.snapshot().callCount, 1);
    assert.equal(f.diagnostics.snapshot().errorCount, 1);
  });
  await test('bounded snapshots cannot hide the cumulative error count or expose mutable state', () => {
    const f = fixture(true), gl = f.api.canvas().getContext('webgl');
    for (let i = 0; i < 230; i++) gl.drawElements(999, 'x'.repeat(1000));
    for (let i = 0; i < 120; i++) f.diagnostics.checkpoint('point-' + i);
    const s = f.diagnostics.snapshot();
    assert.equal(s.errorCount, 230); assert.equal(s.errors.length, 200); assert.equal(s.checkpoints.length, 100);
    assert(s.errors[0].args[1].length <= 240); assert(s.errors[0].stack.length <= 3000);
    s.errors[0].code = 0; s.checkpoints.length = 0;
    assert.equal(f.diagnostics.snapshot().errors[0].code, 1282);
    assert.equal(f.diagnostics.snapshot().checkpoints.length, 100);
    assert.equal(f.diagnostics.snapshot().errorCount, 230);
  });
  await test('trace setup failures are visible instead of appearing as clean coverage', () => {
    const f = fixture(true), canvas = f.api.canvas(), gl = canvas.gl;
    f.api.freezeDraw(gl); canvas.getContext('webgl');
    const s = f.diagnostics.snapshot(); assert(s.errorCount > 0);
    assert(s.errors.some(error => /Cannot trace method/.test(error.reason || '')));
  });
  await test('attach injects before navigation and combines console locations with browser state', async () => {
    const page = new FakePage(), attached = await attachGlDiagnostics(page, { trace: true });
    assert.equal(page.environment, undefined); assert.equal(page.injection.options.trace, true);
    page.emit('console', { type: () => 'warn', text: () => 'GL warning', location: () => ({ url: 'scene.js', lineNumber: 0, columnNumber: 7 }) });
    page.emit('console', { type: () => 'log', text: () => 'ignored' });
    page.navigate(); const f = page.environment, gl = f.api.canvas().getContext('webgl'); gl.drawElements(999);
    const s = await attached.snapshot(); assert.equal(s.trace, true); assert.equal(s.errorCount, 1);
    assert.equal(s.stage, 'boot'); assert.equal(s.messages.length, 1);
    assert.deepEqual(s.messages[0], { type: 'warn', text: 'GL warning', location: { url: 'scene.js', lineNumber: 0, columnNumber: 7 } });
    s.messages[0].location.url = 'changed'; assert.equal((await attached.snapshot()).messages[0].location.url, 'scene.js');
  });
  await test('console collection is bounded and warnings alone do not fabricate GL errors', async () => {
    const page = new FakePage(), attached = await attachGlDiagnostics(page); page.navigate();
    for (let i = 0; i < 110; i++) page.emit('console', { type: () => 'error', text: () => 'm'.repeat(2500), location: () => ({ url: 'u'.repeat(1200) }) });
    const s = await attached.snapshot(); assert.equal(s.messages.length, 100); assert.equal(s.errorCount, 0);
    assert.equal(s.messages[0].text.length, 2000); assert.equal(s.messages[0].location.url.length, 1000);
  });
  await test('captured blit feedback warning fails even when native error was already read', async () => {
    const page = new FakePage(), attached = await attachGlDiagnostics(page); page.navigate();
    page.emit('console', { type: () => 'warn', text: () => 'GL_INVALID_OPERATION: glBlitFramebuffer: Blit feedback loop: the read and draw framebuffers are the same.', location: () => ({ url: 'game' }) });
    const s = await attached.snapshot();
    assert.equal(s.errorCount, 0); assert.equal(s.hasErrors, true); assert.equal(s.driverErrorCount, 1);
    assert.equal(s.driverErrors.length, 1);
    s.driverErrors[0].text = 'changed'; assert((await attached.snapshot()).driverErrors[0].text.includes('glBlitFramebuffer'));
  });
  await test('benign readback performance warning does not fail GL validation', async () => {
    const page = new FakePage(), attached = await attachGlDiagnostics(page); page.navigate();
    page.emit('console', { type: () => 'warn', text: () => 'GL Driver Message: GPU stall due to ReadPixels', location: () => ({}) });
    const s = await attached.snapshot();
    assert.equal(s.hasErrors, false); assert.equal(s.driverErrorCount, 0); assert.equal(s.messages.length, 1);
  });
  await test('later console messages cannot overwrite the first driver failure', async () => {
    const page = new FakePage(), attached = await attachGlDiagnostics(page); page.navigate();
    page.emit('console', { type: () => 'warn', text: () => 'GL_INVALID_OPERATION: glBlitFramebuffer feedback', location: () => ({}) });
    for (let i = 0; i < 150; i++) page.emit('console', { type: () => 'warn', text: () => 'ordinary warning', location: () => ({}) });
    const s = await attached.snapshot();
    assert.equal(s.messages.length, 100); assert(s.messages.every(m => !m.text.includes('feedback')));
    assert.equal(s.hasErrors, true); assert.equal(s.driverErrorCount, 1); assert.equal(s.driverErrors.length, 1);
  });
  await test('failed pre-navigation injection rejects and removes its listener', async () => {
    const page = new FakePage(); page.evaluateOnNewDocument = async () => { throw new Error('injection denied'); };
    await assert.rejects(attachGlDiagnostics(page), /injection denied/);
    assert.equal(page.listenerCount('console'), 0);
  });
  await test('actual P1 default preserves driving mode during every explicit asset render', async () => {
    const f = p1Fixture(), result = await f.run();
    assert.equal(result.passed, true, JSON.stringify(result.failures));
    assert.deepEqual(f.renders.flatMap(render => render.ids), f.ids);
    assert(f.renders.every(render => render.mode === 'driving'));
    assertP1Restored(f);
  });
  await test('actual isolated P1 renders in loading mode and completely restores its scene', async () => {
    const f = p1Fixture(), result = await f.run({ isolateRender:true });
    assert.equal(result.passed, true, JSON.stringify(result.failures));
    assert.deepEqual(f.renders.flatMap(render => render.ids), f.ids);
    assert(f.renders.every(render => render.mode === 'loading'));
    assertP1Restored(f);
  });
  await test('actual P1 restores scene and mode even when release throws and rejects', async () => {
    const f = p1Fixture(), failure = new Error('forced release failure');
    f.api.release = () => { throw failure; };
    await assert.rejects(f.run({ isolateRender:true }), error => error === failure);
    assert(f.renders.length > 0); assert(f.renders.every(render => render.mode === 'loading'));
    assertP1Restored(f);
  });
  console.log(JSON.stringify({ pass:passed, fail:0 }));
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const THREE = require('three');
const { accelFromTraction } = require('../../parts/58_dynamics.js');
const session = require('../../parts/65_session.js');
const { disposeSceneResources, disposeComposerResources } = require('../../parts/69_resources.js');
const { syncAudio, validateAudio, audioFiles } = require('../../scripts/audio-assets.js');
const parts = path.resolve(__dirname, '../../parts');
const sandbox = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(parts, '56_bodies.js'), 'utf8') + '\nglobalThis.Body = BodyChain;', sandbox);
const config = { n: 6, pitch: 23.15, mass: 38000, k: 1.5e6, c: 1.2e5, slack: 0.03,
  cSlack: 4.5e4, motor: [1.5, 1.5, 0, 0, 1.5, 1.5], brakeBias: 0.06 };
let passed = 0;
function test(name, run) { run(); passed++; console.log('PASS ' + name); }

test('平坡、上下坡及牵引/制动组合保持质量加权合力', () => {
  for (const grade of [-0.02, 0, 0.02]) {
    for (const command of [{ traction: 0, brake: 0 }, { traction: 1, brake: 0 }, { traction: 0, brake: 1 }]) {
      const chain = new sandbox.Body(config);
      chain.m[2] = 50000;
      chain.reset(1000, 10);
      const mass = chain.m.reduce((sum, value) => sum + value, 0);
      const dynamics = accelFromTraction({ ...command, grade, v: 10, mass });
      chain.step(dynamics.a, 0.001, { components: dynamics.components });
      const mean = chain.v.reduce((sum, speed, index) => sum + speed * chain.m[index], 0) / mass;
      assert.ok(Math.abs((mean - 10) / 0.001 - dynamics.a) < 1e-8);
      if (command.brake) assert.ok(chain.v.every(speed => speed < 10));
    }
  }
});
test('非六节编组不产生 NaN', () => {
  const chain = new sandbox.Body({ ...config, n: 8 });
  chain.reset(1000, 10);
  chain.step(1, 1 / 120);
  assert.ok(chain.v.every(Number.isFinite));
});
test('首段反向、小交路和停站方案存档往返', () => {
  const plan = session.buildSessionPlan({ initialDirection: -1, legCount: 3 });
  assert.deepEqual(plan.legs.map(leg => leg.dir), [-1, 1, -1]);
  const saved = session.sessionToSave({ routeId: 'full2', variantId: 'short_gl', initialDirection: -1,
    stopPlan: [0, 2, 4], diff: 'normal', legIndex: 0, legCount: 3, pendingStart: 30000, plan });
  const parsed = session.sessionFromSave(JSON.stringify(saved));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.variantId, 'short_gl');
  assert.equal(parsed.data.initialDirection, -1);
  assert.deepEqual(parsed.data.stopPlan, [0, 2, 4]);
  assert.equal(session.sessionFromSave({ ...saved, legIndex: 99 }).ok, false);
  assert.equal(session.sessionFromSave({ ...saved, initialDirection: 0 }).ok, false);
  const legacy = session.sessionFromSave({ ...saved, v: 1, snap: { s: 100, clock: 30000, targetIdx: 0, energy: 100 } });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.data.variantId, 'std');
  assert.equal(legacy.data.snap.energyTraction, 100);
  assert.equal(legacy.data.snap.energyRegen, 0);
  assert.equal(session.sessionFromSave({ ...saved, snap: { ...legacy.data.snap, targetIdx: -1 } }).ok, false);
  assert.equal(session.sessionFromSave({ ...saved, plan: { ...plan, events: [{ kind: 'fault', legIndex: 99, atSec: 1 }] } }).ok, false);
});
test('恢复累计能耗后下一次重算不归零', () => {
  const state = { session: { plan: { events: [] }, legIndex: 0 }, s: 0 };
  const context = vm.createContext({ G: state, SESSION_SCHEMA: session.SESSION_SCHEMA,
    sessionToSave: session.sessionToSave, localStorage: { setItem() {} }, console,
    train: { carLag: [], chain: { reset() {} }, update() {}, setDoorT() {} },
    stationObjFor: () => null, updateTimetable() {}, updateHUD() {}, toast() {} });
  vm.runInContext(fs.readFileSync(path.join(parts, '66_session_game.js'), 'utf8'), context);
  context.sessionRestoreSnap({ clock: 30000, s: 100, targetIdx: 0,
    energy: 100, energyTraction: 120, energyRegen: 20, atpViol: 2, ebCount: 1 });
  assert.equal(state.energy, 100);
  state.energyTraction += 0.5;
  state.regen += 0.1;
  state.energy = Math.max(0, state.energyTraction - state.regen);
  assert.equal(state.energy, 100.4);
  assert.equal(state.atpViol, 2);
  assert.equal(state.ebCount, 1);
});
test('场景专有资源释放一次，共享缓存和菜单资源保留', () => {
  const target = new THREE.Scene();
  const sharedGeometry = new THREE.BoxGeometry();
  const texture = new THREE.Texture();
  const sharedMaterial = new THREE.MeshBasicMaterial({ map: texture });
  const ownedGeometry = new THREE.BoxGeometry();
  const ownedMaterial = new THREE.MeshBasicMaterial();
  target.add(new THREE.Mesh(sharedGeometry, sharedMaterial));
  target.add(new THREE.Mesh(ownedGeometry, ownedMaterial));
  target.add(new THREE.Mesh(ownedGeometry, ownedMaterial));
  const disposed = [];
  for (const resource of [sharedGeometry, texture, sharedMaterial, ownedGeometry, ownedMaterial]) {
    resource.addEventListener('dispose', () => disposed.push(resource));
  }
  const result = disposeSceneResources(target, [new Map([['geo', sharedGeometry]]), { sharedMaterial }]);
  assert.equal(result.disposed, 2);
  assert.equal(disposed.length, 2);
  assert.ok(disposed.includes(ownedGeometry) && disposed.includes(ownedMaterial));
  assert.equal(target.children.length, 0);
});
test('后期链释放业务 Pass，替换链保留 RenderPass', () => {
  let disposed = 0;
  const target = { passes: [{ dispose() { disposed++; } }, { dispose() { disposed++; } }], dispose() { disposed++; } };
  disposeComposerResources(target, true);
  assert.equal(disposed, 1);
  assert.equal(target.passes.length, 1);
  disposeComposerResources(target);
  assert.equal(disposed, 3);
});
test('200ms 实际帧间隔显示5FPS，物理仍限制60ms', () => {
  const source = fs.readFileSync(path.join(parts, '70_core.js'), 'utf8');
  const frameFunction = source.slice(source.indexOf('function sampleFrame('), source.indexOf('function updatePerfBadge('));
  const loopFunction = source.slice(source.indexOf('function loop()'), source.indexOf('const keys ='));
  const state = { mode: 'driving', autoQuality: false, autoDRS: false };
  const context = vm.createContext({ G: state, FPS_SAMPLE: 60, FPS_TARGET_MS: 1000 / 60,
    DRS_MIN: 0.65, document: { hidden: false }, requestAnimationFrame() {},
    clock: { getDelta: () => 0.2 }, updatePerfBadge() {}, tuneDRS() {},
    updateGame(dt) { assert.equal(dt, 0.06); }, composer: null,
    renderer: { render() {} }, scene: {}, camera: {} });
  vm.runInContext(frameFunction + '\n' + loopFunction, context);
  for (let index = 0; index < 12; index++) context.loop();
  assert.equal(state.fps, 5);
  context.document.hidden = true;
  context.loop();
  assert.equal(state._fpsBuf, null);
});
test('实体音频目录同步旧文件、补新文件，缺失资源拒绝发布', () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-audio-'));
  try {
    const source = path.join(temporary, 'source');
    const destination = path.join(temporary, 'destination');
    fs.mkdirSync(source); fs.mkdirSync(destination);
    fs.writeFileSync(path.join(source, 'test.mp3'), 'new');
    fs.writeFileSync(path.join(destination, 'test.mp3'), 'old');
    const manifest = { test: { station: { next: [['test.mp3', 1]], arr: [] } } };
    assert.equal(syncAudio(source, destination, { manifest, link: false }), 1);
    assert.equal(fs.readFileSync(path.join(destination, 'test.mp3'), 'utf8'), 'new');
    fs.writeFileSync(path.join(source, 'test.mp3'), 'changed');
    syncAudio(source, destination, { manifest, link: false });
    assert.equal(fs.readFileSync(path.join(destination, 'test.mp3'), 'utf8'), 'changed');
    assert.throws(() => validateAudio(destination, ['missing.mp3']), /缺少/);
    assert.throws(() => audioFiles({ test: { station: { next: [['../escape.mp3']] } } }), /非法/);
    const linked = path.join(temporary, 'linked');
    syncAudio(source, linked, { manifest });
    syncAudio(source, linked, { manifest });
    assert.equal(fs.readFileSync(path.join(linked, 'test.mp3'), 'utf8'), 'changed');
    if (fs.lstatSync(linked).isSymbolicLink()) fs.unlinkSync(linked);
  } finally {
    assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
console.log(JSON.stringify({ passed: true, pass: passed, fail: 0 }));

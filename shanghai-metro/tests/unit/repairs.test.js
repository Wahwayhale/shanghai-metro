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
  let healthyFrames = 0;
  const context = vm.createContext({ G: state, FPS_SAMPLE: 60, FPS_TARGET_MS: 1000 / 60,
    DRS_MIN: 0.65, document: { hidden: false }, requestAnimationFrame() {},
    clock: { getDelta: () => 0.2 }, updatePerfBadge() {}, tuneDRS() {},
    updateGame(dt) { assert.equal(dt, 0.06); }, composer: null,
    renderer: { render() {}, getContext: () => ({ isContextLost: () => false }) },
    STARTUP_RECOVERY: { rendered() { healthyFrames++; } }, performance: { now: () => 100 }, scene: {}, camera: {} });
  vm.runInContext(frameFunction + '\n' + loopFunction, context);
  for (let index = 0; index < 12; index++) context.loop();
  assert.equal(state.fps, 5);
  assert.equal(healthyFrames, 12);
  context.document.hidden = true;
  context.loop();
  assert.equal(state._fpsBuf, null);
  assert.equal(healthyFrames, 12);
  context.document.hidden = false; state._glLost = true; context.loop();
  assert.equal(healthyFrames, 12);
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
test('侧墙广告与出口牌图面位于站台侧，合批前后不被自身背板遮挡', () => {
  const src = fs.readFileSync(path.join(parts, '42_stations.js'), 'utf8');
  const { mergeGeometries } = require('three/examples/jsm/utils/BufferGeometryUtils.js');
  const helpers = src.slice(0, src.indexOf('/* 共享造型几何'));
  const ads = src.slice(src.indexOf('  // 侧墙广告灯箱'), src.indexOf('  // 高架站：雨棚'));
  const exits = src.slice(src.indexOf('  // 出口牌'), src.indexOf('  addPlatformDetails(g,'));
  assert.ok(ads.includes('texAd') && exits.includes('texExitSign'), '必须执行实际车站标牌源码');
  const group = new THREE.Group();
  const adTex = new THREE.Texture(), exitTex = new THREE.Texture();
  const back = new THREE.MeshStandardMaterial({ color: 0x262d32 });
  const cache = new Map();
  const ctx = vm.createContext({ THREE, PI: Math.PI, g: group, idx: 0, SIDE: 11.7,
    MAT: { darkMetal: back }, texAd: () => adTex, texExitSign: () => exitTex,
    sharedMat(key, create) { if (!cache.has(key)) cache.set(key, create()); return cache.get(key); },
    shmetroSurfaceOriginal: () => null,
    shmetroRebindSurfaceMeshes: () => { throw new Error('This no-surface fixture must not rebind surface ownership'); },
    BufferGeometryUtils: { mergeGeometries } });
  vm.runInContext(helpers + '\n' + ads + '\n' + exits + '\n' + src.slice(src.indexOf('function normStationGeo(')), ctx);
  const ray = new THREE.Raycaster();
  for (const merged of [false, true]) {
    if (merged) ctx.mergeStationBoxes(group, false);
    group.position.set(-2711, 0.8, 13764); group.rotation.y = 0.197;
    group.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      for (const [z, y, texture] of [...[-62, -30, 30, 62].map(z => [z, 3.05, adTex]),
        ...[-18, 20].map(z => [z, 3.15, exitTex])]) {
        const origin = group.localToWorld(new THREE.Vector3(side * 10.76, y, z));
        const direction = new THREE.Vector3(side, 0, 0).transformDirection(group.matrixWorld);
        ray.set(origin, direction);
        const hit = ray.intersectObject(group, true)[0];
        assert.equal(hit && hit.object.material.map, texture, `side=${side}, z=${z}, merged=${merged}: 图面被背板挡住`);
        assert.ok(hit.distance > 0.18, '正常步行边界应保留近裁剪净空');
      }
    }
    group.position.set(0, 0, 0); group.rotation.set(0, 0, 0);
    group.updateMatrixWorld(true);
  }
});

test('天空球半径严格小于移动端与桌面端相机 far，避免宽屏中央裁黑', () => {
  const matSrc = fs.readFileSync(path.join(parts, '30_materials.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(parts, '70_core.js'), 'utf8');
  const camMatch = coreSrc.match(/new THREE\.PerspectiveCamera\([^,]+,[^,]+,[^,]+,\s*IS_MOBILE_GPU\s*\?\s*(\d+)\s*:\s*(\d+)\s*\)/);
  assert.ok(camMatch, '应能在 70_core.js 中找到移动端/桌面端 camera.far');
  const mobileFar = Number(camMatch[1]);
  const desktopFar = Number(camMatch[2]);
  const skyStart = matSrc.indexOf('const THEMES =');
  const skyEnd = matSrc.indexOf('function texDoorLeaf(');
  const ctx = vm.createContext({ THREE });
  vm.runInContext(matSrc.slice(skyStart, skyEnd) + '\nglobalThis.__THEMES = THEMES; globalThis.__createSky = createSky;', ctx);
  const sky = ctx.__createSky(ctx.__THEMES.day);
  const radius = sky.geometry.parameters.radius;
  assert.ok(radius > 100 && radius < mobileFar && radius < desktopFar,
    `天空球半径 ${radius} 必须小于移动端 far=${mobileFar} 与桌面端 far=${desktopFar}`);
  assert.equal(sky.material.depthTest, false);
  assert.equal(sky.material.depthWrite, false);
});

test('移动端 cv2dScaled 按半分辨率降采样，切线 evictRouteCaches 释放旧线贴图并保留共享资源', () => {
  const matSrc = fs.readFileSync(path.join(parts, '30_materials.js'), 'utf8');
  const head = matSrc.slice(0, matSrc.indexOf('function texNormalMap('));
  const scales = [];
  const makeDoc = () => ({
    createElement() {
      const c = { width: 0, height: 0, tagName: 'CANVAS', getContext: () => ({ scale(sx, sy) { scales.push([sx, sy]); } }) };
      return c;
    }
  });
  const subMap = new Map();
  const ctx = vm.createContext({
    THREE, IS_MOBILE_GPU: true, document: makeDoc(),
    MAT: { _sub: subMap }, MAT_CACHE: new Map([['dusk', { _sub: subMap }]]),
    collectRenderResources: require('../../parts/69_resources.js').collectRenderResources
  });
  vm.runInContext(head + '\nglobalThis.__cv2dScaled = cv2dScaled; globalThis.__evict = evictRouteCaches; globalThis.__TEX = TEX_CACHE;', ctx);
  const [cMob] = ctx.__cv2dScaled(1024, 256);
  assert.equal(cMob.width, 512);
  assert.equal(cMob.height, 128);
  assert.deepEqual(scales.at(-1), [0.5, 0.5]);
  ctx.IS_MOBILE_GPU = false;
  const [cDesk] = ctx.__cv2dScaled(1024, 256);
  assert.equal(cDesk.width, 1024);
  assert.equal(cDesk.height, 256);

  const heroTex = new THREE.Texture();
  heroTex.image = { tagName: 'CANVAS', width: 576, height: 144 };
  const oldSignTex = new THREE.Texture();
  oldSignTex.image = { tagName: 'CANVAS', width: 576, height: 144 };
  const baseTex = new THREE.Texture();
  baseTex.image = { tagName: 'CANVAS', width: 512, height: 512 };
  ctx.__TEX.set('sign_1_莘庄_富锦路', heroTex);
  ctx.__TEX.set('psdcap_2_广兰路_淞虹路', oldSignTex);
  ctx.__TEX.set('concrete_base', baseTex);
  const oldMat = new THREE.MeshBasicMaterial({ map: oldSignTex });
  subMap.set('psd_cap_2_广兰路_淞虹路', oldMat);
  const res = ctx.__evict([{ heroTex }]);
  assert.equal(res.texEvicted, 1);
  assert.equal(res.matsEvicted, 1);
  assert.equal(ctx.__TEX.has('sign_1_莘庄_富锦路'), true);
  assert.equal(ctx.__TEX.has('concrete_base'), true);
  assert.equal(ctx.__TEX.has('psdcap_2_广兰路_淞虹路'), false);
  assert.equal(subMap.has('psd_cap_2_广兰路_淞虹路'), false);
  assert.equal(oldSignTex.image.width, 0);
});

test('车站/世界/车厢合批保留 InstancedMesh、索引几何与共享单实例，不产生非索引顶点膨胀', () => {
  const { mergeGeometries } = require('three/examples/jsm/utils/BufferGeometryUtils.js');
  const stSrc = fs.readFileSync(path.join(parts, '42_stations.js'), 'utf8');
  const wSrc = fs.readFileSync(path.join(parts, '40_world.js'), 'utf8');
  const tSrc = fs.readFileSync(path.join(parts, '50_train.js'), 'utf8');
  const stFn = stSrc.slice(stSrc.indexOf('function normStationGeo('));
  const wFn = wSrc.slice(wSrc.indexOf('function mergeWorldStatics('), wSrc.indexOf('function buildCity('));
  const tFn = tSrc.slice(tSrc.indexOf('function normLocalGeo('), tSrc.indexOf('function carSideMats('));
  const ctx = vm.createContext({ THREE, BufferGeometryUtils: { mergeGeometries },
    shmetroSurfaceOriginal: () => null,
    shmetroRebindSurfaceMeshes: () => { throw new Error('This ordinary merge fixture must not rebind surface ownership'); } });
  vm.runInContext(stFn + '\n' + wFn + '\n' + tFn + '\nglobalThis.__mergeStation = mergeStationBoxes; globalThis.__mergeWorld = mergeWorldStatics; globalThis.__mergeLocal = mergeLocalBoxes;', ctx);

  // 1) 车站合批：InstancedMesh 保持实例化不展开，普通双盒保持索引合并，单盒不克隆共享几何
  const stGroup = new THREE.Group();
  const sharedBox = new THREE.BoxGeometry(1, 1, 1);
  const matA = new THREE.MeshStandardMaterial({ color: 0x262d32 });
  const matB = new THREE.MeshStandardMaterial({ color: 0x99aabb });
  const inst = new THREE.InstancedMesh(sharedBox, matA, 40);
  const d = new THREE.Object3D();
  for (let i = 0; i < 40; i++) { d.position.set(i, 0, 0); d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
  inst.instanceMatrix.needsUpdate = true;
  const b1 = new THREE.Mesh(sharedBox, matA); b1.position.set(1, 2, 3);
  const b2 = new THREE.Mesh(sharedBox, matA); b2.position.set(4, 2, 3);
  const solo = new THREE.Mesh(sharedBox, matB); solo.position.set(0, 5, 0);
  stGroup.add(inst, b1, b2, solo);
  ctx.__mergeStation(stGroup, false);
  assert.ok(stGroup.children.includes(inst), 'InstancedMesh 必须保留硬件实例化，不得展开成顶点副本');
  assert.equal(solo.geometry, sharedBox, '单网格桶应直接保留共享几何，不得克隆');
  const mergedSt = stGroup.children.find(c => c !== inst && c !== solo);
  assert.ok(mergedSt && mergedSt.geometry.index, '车站合并后的普通盒必须保持索引几何');
  assert.equal(mergedSt.geometry.attributes.position.count, 48);

  // 2) 世界合批：保持索引几何不退化为非索引
  const wGroup = new THREE.Group();
  const w1 = new THREE.Mesh(sharedBox, matA); w1.position.set(10, 0, 0);
  const w2 = new THREE.Mesh(sharedBox, matA); w2.position.set(20, 0, 0);
  wGroup.add(w1, w2);
  assert.equal(ctx.__mergeWorld(wGroup), 2);
  assert.equal(wGroup.children.length, 1);
  assert.ok(wGroup.children[0].geometry.index, 'mergeWorldStatics 必须保留索引几何');
  assert.equal(wGroup.children[0].geometry.attributes.position.count, 48);

  // 3) 车厢合批：单网格不克隆共享几何，多网格保持索引合并
  const cGroup = new THREE.Group();
  const cSolo = new THREE.Mesh(sharedBox, matB);
  const c1 = new THREE.Mesh(sharedBox, matA); c1.position.set(0, 1, 0);
  const c2 = new THREE.Mesh(sharedBox, matA); c2.position.set(0, 2, 0);
  cGroup.add(cSolo, c1, c2);
  ctx.__mergeLocal(cGroup);
  assert.equal(cSolo.geometry, sharedBox, '车厢单网格桶不得克隆共享 SHAPE_CACHE 几何');
  const mergedCar = cGroup.children.find(c => c !== cSolo);
  assert.ok(mergedCar && mergedCar.geometry.index, '车厢合批必须保留索引几何');

  // 4) 车站混合 I/N 几何与 SURF/REG 隔离分桶合批（不产生 I/N 碎片或混合桶放弃）
  const mixGroup = new THREE.Group();
  const nonIdxBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const surfMat = new THREE.MeshStandardMaterial({ color: 0xcccccc });
  const surfM1 = new THREE.Mesh(sharedBox, surfMat);
  const surfM2 = new THREE.Mesh(sharedBox, surfMat); surfM2.position.set(10, 0, 0);
  const regM1 = new THREE.Mesh(sharedBox, surfMat); regM1.position.set(0, 5, 0);
  const regM2 = new THREE.Mesh(nonIdxBox, surfMat); regM2.position.set(10, 5, 0);
  const origMarker = new THREE.BoxGeometry(1, 1, 1);
  const surfMap = new Map([[surfM1, origMarker], [surfM2, origMarker]]);
  const rebinds = [];
  const ctxMix = vm.createContext({
    THREE, BufferGeometryUtils: { mergeGeometries },
    shmetroSurfaceOriginal: m => surfMap.get(m) || null,
    shmetroRebindSurfaceMeshes: (items, mesh) => { rebinds.push([items.length, mesh]); return true; }
  });
  vm.runInContext(stFn + '\nglobalThis.__mergeStation = mergeStationBoxes;', ctxMix);
  mixGroup.add(surfM1, surfM2, regM1, regM2);
  ctxMix.__mergeStation(mixGroup, false);
  assert.equal(mixGroup.children.length, 2, 'SURF 与 REG(含 I+N) 应分别合并成 2 个索引网格');
  assert.ok(mixGroup.children.every(c => c.geometry && c.geometry.index), 'I/N 混合合并产物必须保留索引');
  assert.equal(rebinds.length, 1);
  assert.equal(rebinds[0][0], 2);
});

test('WebGL 上下文丢失期间主循环暂停渲染不抛错', () => {
  const coreSrc = fs.readFileSync(path.join(parts, '70_core.js'), 'utf8');
  const loopFn = coreSrc.slice(coreSrc.indexOf('function loop()'), coreSrc.indexOf('const keys ='));
  let rendered = 0;
  const state = { mode: 'driving', _glLost: true };
  const ctx = vm.createContext({
    G: state, document: { hidden: false }, requestAnimationFrame() {},
    clock: { getDelta: () => 0.016 }, sampleFrame() {}, updateGame() { rendered++; },
    composer: null, renderer: { render() { rendered++; } }, scene: {}, camera: {}
  });
  vm.runInContext(loopFn, ctx);
  ctx.loop();
  assert.equal(rendered, 0);
});

test('构建HTML统一LF且保留原模板字符串与转义文本语义', () => {
  const source = fs.readFileSync(path.resolve(parts, '../build2.js'), 'utf8');
  const start = source.indexOf('const out = '), end = source.indexOf('const target = READABLE', start);
  assert.ok(start >= 0 && end > start, '必须执行真实构建器输出表达式');
  const crlf = String.fromCharCode(13, 10);
  const code = 'globalThis.value={raw:String.raw' + String.fromCharCode(96) + 'A' + crlf + 'B' + String.fromCharCode(96) + ',escaped:' + JSON.stringify('\\r\\n') + '};';
  const context = vm.createContext({ head:'<!doctype html>' + crlf + String.fromCharCode(13), bundle:code });
  vm.runInContext(source.slice(start, end) + '\nglobalThis.html=out;', context);
  assert.equal(context.html.includes(String.fromCharCode(13)), false);
  const original = vm.createContext({}), emitted = vm.createContext({});
  vm.runInContext(code, original);
  vm.runInContext(context.html.split('<script>\n')[1].split('\n</script>')[0], emitted);
  assert.deepEqual(JSON.parse(JSON.stringify(emitted.value)), JSON.parse(JSON.stringify(original.value)));
});

console.log(JSON.stringify({ passed: true, pass: passed, fail: 0 }));

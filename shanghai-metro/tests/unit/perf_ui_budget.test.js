'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('three');
const { mergeGeometries } = require('three/examples/jsm/utils/BufferGeometryUtils.js');

const ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(ROOT, '..');

let pass = 0, fail = 0;
const failed = [];
function test(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    failed.push({ name, error: e && e.stack ? e.stack : String(e) });
    console.error('[FAIL]', name, e && e.message ? e.message : e);
  }
}

/* 1. paxMats low-poly geometry & shared headSpot/buildHeadlight budget (50_train.js) */
test('paxMats builds low-poly passenger geometry within vertex budget', () => {
  const trainSrc = fs.readFileSync(path.join(ROOT, 'parts', '50_train.js'), 'utf8');
  const shapesSrc = fs.readFileSync(path.join(ROOT, 'parts', '31_shapes.js'), 'utf8');
  const ctx = vm.createContext({
    THREE,
    BufferGeometryUtils: { mergeGeometries },
    PI: Math.PI,
    TAU: Math.PI * 2,
    CAR_LEN: 23,
    CAR_W: 3,
    CAR_PITCH: 23.15,
    TONG: {},
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    mix: (a, b, t) => a + (b - a) * t,
    console
  });
  vm.runInContext(shapesSrc + '\n' + trainSrc + '\nglobalThis.paxMats = paxMats; globalThis.Train = Train;', ctx);
  const mats = ctx.paxMats();
  assert(mats && mats.geo && mats.geo.torso && mats.geo.head && mats.geo.hair, 'paxMats geo created');
  const torsoVerts = mats.geo.torso.attributes.position.count;
  const headVerts = mats.geo.head.attributes.position.count;
  const hairVerts = mats.geo.hair.attributes.position.count;
  assert(torsoVerts <= 90, 'torso verts <= 90, got ' + torsoVerts);
  assert(headVerts <= 90, 'head verts <= 90, got ' + headVerts);
  assert(hairVerts <= 80, 'hair verts <= 80, got ' + hairVerts);

  const fakeTrain = Object.assign(Object.create(ctx.Train.prototype), {
    spec: { carLen: 23, carW: 3 },
    _useL16: false
  });
  const car = { group: new THREE.Group() };
  const rig = fakeTrain.buildHeadlight(car);
  let spots = 0;
  rig.traverse(o => { if (o.isSpotLight) spots++; });
  assert.equal(spots, 1, 'buildHeadlight creates exactly 1 SpotLight');
  assert(fakeTrain.headSpot && fakeTrain.headSpot.isSpotLight, 'headSpot is active SpotLight');
  assert(fakeTrain.headSpotHigh && fakeTrain.headSpotHigh.isMergedStub === true && fakeTrain.headSpotHigh.intensity === 0,
    'headSpotHigh is zero-intensity merged stub');
});

/* 2. L3 car builder: mobile interior lights restricted to i===0 (desktop keeps all 13), merged doors, no carShell on interior (51_l3.js) */
test('l3BuildCar restricts mobile interior PointLights to car 0, preserves desktop lights, and merges doors', () => {
  const dataSrc = fs.readFileSync(path.join(ROOT, 'parts', '51_l3_data.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(ROOT, 'parts', '51_l3.js'), 'utf8');
  const D = new Function('return ' + dataSrc.slice(dataSrc.indexOf('const L3_DATA = ') + 'const L3_DATA = '.length).trim().replace(/;$/, ''))();
  const ctx = vm.createContext({ THREE, L3_DATA: D, IS_MOBILE_GPU: true, Image: class {} });
  vm.runInContext(rtSrc + '\nglobalThis.l3BuildCar = l3BuildCar; globalThis.l3CarGeos = l3CarGeos;', ctx);

  const g0 = new THREE.Group();
  const g1 = new THREE.Group();
  const res0 = ctx.l3BuildCar(g0, 0, 6, true);
  ctx.l3BuildCar(g1, 1, 6, true);
  let lights0 = 0, lights1 = 0, shellMeshes = 0;
  g0.traverse(o => {
    if (o.isPointLight) lights0++;
    if (o.isMesh && o.userData && o.userData.carShell) {
      shellMeshes++;
      assert(!(o.userData.isInterior), 'interior mesh excluded from carShell');
    }
  });
  g1.traverse(o => { if (o.isPointLight) lights1++; });
  const expectedShells = ctx.l3CarGeos(0, false).shells.filter(s => !s.isInt).length;
  assert.equal(lights0, 3, 'mobile head car 0 retains 3 interior PointLights');
  assert.equal(lights1, 0, 'mobile intermediate car adds 0 interior PointLights');
  assert(res0.leaves.length <= 72, 'merged L3 door meshes <= 72, got ' + res0.leaves.length);
  assert.equal(shellMeshes, expectedShells, 'carShell count matches non-interior shells only');

  ctx.IS_MOBILE_GPU = false;
  const g1Desk = new THREE.Group();
  ctx.l3BuildCar(g1Desk, 1, 6, true);
  let deskLights = 0;
  g1Desk.traverse(o => { if (o.isPointLight) deskLights++; });
  assert.equal(deskLights, 2, 'desktop intermediate car preserves 2 interior PointLights for regress_l3');
});

/* 3. L11 door builder: cached materials & 4 merged door leaf meshes per car (51_l11.js) */
test('l11BuildDoors merges 5 door leaves per side+direction and caches materials', () => {
  const dataSrc = fs.readFileSync(path.join(ROOT, 'parts', '51_l11_data.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(ROOT, 'parts', '51_l11.js'), 'utf8');
  const ctx = vm.createContext({ THREE, Image: class {}, L11_DOOR_Y0: 0.1, L11_DOOR_H: 1.9, L11_DOOR_HALF: 0.68, L11_DOOR_Z: [-7.8, -3.9, 0, 3.9, 7.8] });
  vm.runInContext(dataSrc + '\n' + rtSrc + '\nglobalThis.l11BuildDoors = l11BuildDoors; globalThis.L11 = L11;', ctx);
  const gA = new THREE.Group();
  const gB = new THREE.Group();
  const resA = ctx.l11BuildDoors({ carCount: 6, doorSide: 1 }, gA, 1);
  const resB = ctx.l11BuildDoors({ carCount: 6, doorSide: 1 }, gB, 1);
  assert.equal(resA.leaves.length, 4, '4 merged door batches per car (2 sides x 2 directions)');
  assert.equal(resB.leaves.length, 4);
  assert.equal(resA.leaves[0].mesh.geometry.attributes.position.count, 20, '5 quads merged -> 20 vertices');
  assert.strictEqual(resA.leaves[0].mesh.material, resB.leaves[0].mesh.material, 'shared door material cached in L11.mats');
});

/* 4. miniapp applyWindowInfo safeArea clamping & --app-h host mismatch handling (miniapp/src/main.js) */
test('applyWindowInfo clamps extreme safeAreas and tracks shorter host WebView height', () => {
  const mainSrc = fs.readFileSync(path.join(REPO_ROOT, 'miniapp', 'src', 'main.js'), 'utf8');
  const start = mainSrc.indexOf('function applyWindowInfo(info)');
  assert(start >= 0, 'applyWindowInfo exists');
  const braceStart = mainSrc.indexOf('{', start);
  let depth = 0, end = -1;
  for (let i = braceStart; i < mainSrc.length; i++) {
    if (mainSrc[i] === '{') depth++;
    else if (mainSrc[i] === '}') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert(end > start, 'applyWindowInfo body parsed');
  const fnSrc = mainSrc.slice(start, end);
  const props = new Map();
  let resized = 0;
  const ctx = vm.createContext({
    window: {
      innerWidth: 390,
      innerHeight: 844,
      visualViewport: { width: 390, height: 844 },
      dispatchEvent: () => { resized++; }
    },
    document: {
      documentElement: {
        style: { setProperty: (k, v) => props.set(k, v) }
      }
    },
    dispatchResizeSettled: () => { resized++; },
    Math, Number, Date
  });
  vm.runInContext(fnSrc + '\nglobalThis.applyWindowInfo = applyWindowInfo;', ctx);

  // Portrait native bar shrinks host windowHeight to 756 and passes corrupted huge safeArea
  ctx.applyWindowInfo({
    windowWidth: 390,
    windowHeight: 756,
    safeArea: { top: 280, left: 0, right: 390, bottom: 450 }
  });
  assert.equal(props.get('--app-h'), '756px', '--app-h shrinks to match visible host height 756px');
  assert.equal(props.get('--hb-safe-top'), Math.round(756 * 0.16) + 'px', 'top inset clamped <= 16%');
  assert.equal(props.get('--hb-safe-bottom'), Math.round(756 * 0.14) + 'px', 'bottom inset clamped <= 14%');
  assert(resized > 0, 'dispatchResizeSettled triggered');

  // Landscape orientation where stale host window still reports portrait dimensions
  ctx.window.innerWidth = 844;
  ctx.window.innerHeight = 390;
  ctx.window.visualViewport = { width: 844, height: 390 };
  ctx.applyWindowInfo({
    windowWidth: 390,
    windowHeight: 844,
    safeArea: { top: 0, left: 44, right: 390, bottom: 844 }
  });
  assert.equal(props.get('--app-h'), '390px', 'stale portrait host height ignored when window is landscape');
});

/* 5. mergeStationBoxes respects ancestor userData.noMerge on concourse groups (42_stations.js) */
test('mergeStationBoxes leaves meshes inside ancestor noMerge group unmerged', () => {
  const stSrc = fs.readFileSync(path.join(ROOT, 'parts', '42_stations.js'), 'utf8');
  const normStart = stSrc.indexOf('function normStationGeo(');
  const fnStart = stSrc.indexOf('function mergeStationBoxes(');
  const fnEnd = stSrc.indexOf('\nfunction ', fnStart + 10);
  const slice = stSrc.slice(normStart, fnEnd > 0 ? fnEnd : stSrc.length);
  const ctx = vm.createContext({
    THREE,
    BufferGeometryUtils: { mergeGeometries },
    shmetroSurfaceOriginal: null
  });
  vm.runInContext(slice + '\nglobalThis.mergeStationBoxes = mergeStationBoxes;', ctx);

  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const concourse = new THREE.Group();
  concourse.userData.noMerge = true;
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), mat);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), mat);
  c2.position.set(5, 0, 0);
  concourse.add(c1, c2);
  const plat1 = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), mat);
  const plat2 = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), mat);
  plat2.position.set(10, 0, 0);
  root.add(concourse, plat1, plat2);

  ctx.mergeStationBoxes(root, true);
  assert.equal(concourse.children.length, 2, 'concourse ancestor noMerge children left untouched');
  assert(root.children.some(ch => ch.isMesh && ch.geometry.attributes.position.count === 48),
    'platform meshes outside noMerge were merged into a single mesh');
});

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }));
if (fail > 0) process.exit(1);

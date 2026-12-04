'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('three');

const ROOT = path.resolve(__dirname, '../..');
let pass = 0;
let fail = 0;
const failed = [];

function test(name, fn) {
  try {
    fn();
    pass++;
    console.log('[PASS] ' + name);
  } catch (e) {
    fail++;
    failed.push({ name, error: e.stack || String(e) });
    console.error('[FAIL] ' + name + ': ' + (e.stack || e));
  }
}

/* 1. computeTunnelLightPlan from 70_core.js */
const coreSrc = fs.readFileSync(path.join(ROOT, 'parts', '70_core.js'), 'utf8');
const fnStart = coreSrc.indexOf('function computeTunnelLightPlan(');
const fnEnd = coreSrc.indexOf('\nlet hero = null;', fnStart);
assert(fnStart >= 0 && fnEnd > fnStart, 'computeTunnelLightPlan must exist in 70_core.js');
const planCtx = vm.createContext({ clamp: (x, a, b) => Math.max(a, Math.min(b, x)) });
vm.runInContext(coreSrc.slice(fnStart, fnEnd) + '\nglobalThis.computeTunnelLightPlan = computeTunnelLightPlan;', planCtx);
const computeTunnelLightPlan = planCtx.computeTunnelLightPlan;

test('computeTunnelLightPlan keeps cab lights strictly ahead (>=18m) in both directions', () => {
  const fwd = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  assert.equal(fwd.length, 2);
  assert(fwd[0].s >= 1018 && fwd[1].s >= 1042, 'Forward cab lights must be ahead');
  assert(fwd[0].intensity > 0 && fwd[1].intensity > 0);

  const rev = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: -1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  assert(rev[0].s <= 982 && rev[1].s <= 958, 'Reverse cab lights must be ahead in -dir');
  assert(rev[0].intensity > 0 && rev[1].intensity > 0);
});

test('computeTunnelLightPlan dims near stations, fades at tunnel termini, and turns off above ground', () => {
  const ext = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: 1, pathLength: 5000, camMode: 1, walking: false, stationNear: 0, count: 2 });
  assert.equal(ext[0].s, 1018);
  assert.equal(ext[1].s, 982);

  const nearSt = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 1, count: 2 });
  const openTun = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  assert(nearSt[0].intensity < openTun[0].intensity * 0.3, 'Station overlap must attenuate tunnel lights');

  const endClamp = computeTunnelLightPlan({ inTunnel: true, obsS: 4998, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  assert.equal(endClamp[0].intensity, 0, 'Clamped terminus light within 8m of cab must fade to 0');
  assert.equal(endClamp[1].intensity, 0);

  const above = computeTunnelLightPlan({ inTunnel: false, obsS: 1000, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  assert.equal(above[0].intensity, 0);
  assert.equal(above[1].intensity, 0);
});

test('computeTunnelLightPlan advances smoothly at 120 km/h without 10 Hz teleport', () => {
  const stepS = (120 / 3.6) / 60;
  let prev = computeTunnelLightPlan({ inTunnel: true, obsS: 1000, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
  for (let f = 1; f <= 30; f++) {
    const cur = computeTunnelLightPlan({ inTunnel: true, obsS: 1000 + f * stepS, dir: 1, pathLength: 5000, camMode: 0, walking: false, stationNear: 0, count: 2 });
    assert(Math.abs((cur[0].s - prev[0].s) - stepS) < 1e-6);
    assert(Math.abs((cur[1].s - prev[1].s) - stepS) < 1e-6);
    prev = cur;
  }
});

/* 2. RoutePath frameAtInto / poseAtInto parity */
test('RoutePath frameAtInto and poseAtInto match frameAt and poseAt across straight/curve/cant/crossover/siding', () => {
  const ctx = vm.createContext({ console, THREE, Math, Number, Array, Object, Map, Set, Uint8Array, Float32Array, Float64Array });
  for (const file of ['10_data.js', '12_network.js', '15_official.js', '20_route.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'parts', file), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, ctx);
  }
  vm.runInContext('this.LINES=LINES;this.ROUTES=ROUTES;this.RoutePath=RoutePath;', ctx);
  const f16Def = ctx.ROUTES.find(r => r.id === 'full16');
  const route = new ctx.RoutePath(f16Def, ctx.LINES[f16Def.line]);
  route.addCrossover(500, 620, -3.6);
  const out = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), cant: 0 };
  for (const s of [-5, 0, 125.4, 555.2, 1234.5, route.length * 0.45, route.length * 0.78, route.length]) {
    const fRef = route.frameAt(s);
    route.frameAtInto(s, out);
    assert(fRef.pos.distanceTo(out.pos) < 1e-12);
    assert(fRef.tan.distanceTo(out.tan) < 1e-12);
    assert(fRef.right.distanceTo(out.right) < 1e-12);
    assert(fRef.up.distanceTo(out.up) < 1e-12);
    assert.equal(fRef.cant, out.cant);

    for (const useSiding of [false, true]) {
      for (const lat of [-1.8, 1.8]) {
        const pRef = route.poseAt(s, lat, useSiding);
        route.poseAtInto(s, lat, useSiding, out, false);
        assert(pRef.pos.distanceTo(out.pos) < 1e-12, `poseAtInto pos mismatch at s=${s}`);
        assert(pRef.tan.distanceTo(out.tan) < 1e-12, `poseAtInto tan mismatch at s=${s}`);

        route.poseAtInto(s, lat, useSiding, out, true);
        assert(pRef.pos.distanceTo(out.pos) < 1e-12);
        assert(pRef.tan.distanceTo(out.tan) < 1e-12);
        assert(pRef.right.distanceTo(out.right) < 1e-12);
        assert(pRef.up.distanceTo(out.up) < 1e-12);
        assert.equal(pRef.cant, out.cant);
      }
    }
  }
});

/* 3. RTM & L3 steady-state door caches */
test('rtmShanghaiUpdateDoors and l3UpdateDoors cache exact poses without skipping changes', () => {
  const ctx = vm.createContext({
    THREE, Math, atob: s => Buffer.from(s, 'base64').toString('binary'), Image: class {}, performance, PI: Math.PI,
    L3: { DOOR_SLIDE: 0.62, DOOR_IN: 0.03 }
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'parts', '51_rtm.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'parts', '51_l3.js'), 'utf8'), ctx);

  let rtmWrites = 0;
  const rtmSet = {
    leaves: [1, -1].map(side => {
      const mesh = new THREE.Object3D();
      const orig = mesh.updateMatrix.bind(mesh);
      mesh.updateMatrix = () => { rtmWrites++; return orig(); };
      return { mesh, side, delta: [0, 0, 0.7] };
    })
  };
  ctx.rtmShanghaiUpdateDoors(rtmSet, 0.5, 1);
  assert.equal(rtmWrites, 2);
  rtmWrites = 0;
  for (let i = 0; i < 40; i++) ctx.rtmShanghaiUpdateDoors(rtmSet, 0.5, 1);
  assert.equal(rtmWrites, 0, 'Unchanged RTM doors must do zero matrix updates');
  ctx.rtmShanghaiUpdateDoors(rtmSet, 0.500001, 1);
  assert.equal(rtmWrites, 2, 'Tiny animation delta must still update RTM doors');
  ctx.rtmShanghaiUpdateDoors(rtmSet, 0.500001, -1);
  assert.equal(rtmWrites, 4, 'Door side change must update RTM doors');

  const l3Set = {
    leaves: [1, -1].map(side => ({ mesh: new THREE.Object3D(), side, k: 1 }))
  };
  ctx.l3UpdateDoors(l3Set, 0.4, 1);
  assert(Math.abs(l3Set.leaves[0].mesh.position.z - 0.74 * 0.4) < 1e-12);
  let posSets = 0;
  const origPos = l3Set.leaves[0].mesh.position;
  Object.defineProperty(l3Set.leaves[0].mesh, 'position', {
    get() { posSets++; return origPos; }
  });
  for (let i = 0; i < 30; i++) ctx.l3UpdateDoors(l3Set, 0.4, 1);
  assert.equal(posSets, 0, 'Unchanged L3 doors must skip position writes');
  ctx.l3UpdateDoors(l3Set, 0.6, 1);
  assert(posSets > 0, 'Changed L3 doors must write new position');
});

/* 4. Train stationary pose cache, bellow defer/resume, and anti-glare cab glass */
test('Train stationary pose cache, bellow defer/resume, and anti-glare cab glass', () => {
  const texStub = () => new THREE.Texture();
  const matStub = new THREE.MeshStandardMaterial();
  const noop = () => {};
  let frameCalls = 0;
  const route = {
    length: 5000,
    frameAt(s) {
      frameCalls++;
      return { pos: new THREE.Vector3(0, -10, s), tan: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), cant: 0 };
    },
    curvatureAt: () => 0
  };
  const ctx = vm.createContext({
    THREE, performance, Math, CAR_LEN: 22.8, CAR_W: 3.0, CAR_GAP: 0.35, CAR_PITCH: 23.15, PI: Math.PI, TAU: Math.PI * 2,
    TEX_CACHE: new Map(),
    WORLD_UP: new THREE.Vector3(0, 1, 0),
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    lerp: (a, b, t) => a + (b - a) * t,
    sharedMat: (_k, fn) => fn(),
    shapeNum: Number.isFinite,
    shapeCached: (_k, fn) => fn(),
    RBOX: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    BufferGeometryUtils: { mergeGeometries: geos => geos[0] },
    pbox: (g, w, h, d, m, x, y, z) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); g.add(mesh); return mesh; },
    pplane: (g, w, h, m, x, y, z, ry) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.set(x, y, z); mesh.rotation.y = ry || 0; g.add(mesh); return mesh; },
    CYL: (r, h) => new THREE.CylinderGeometry(r, r, h, 8),
    MAT: { darkMetal: matStub, metal: matStub, psdGlass: matStub, lampWarm: matStub },
    CAB_CFG: { AC02: { wall: 0x333333, desk: 0x222222, seat: 0x444444, screens: 3, speedo: 0.8, lever: -0.9 } },
    cv2d: (w, h) => [{ width: w, height: h }, new Proxy({}, { get: () => noop })],
    toTex: texStub,
    texRainGlass: texStub,
    texButtonPanel: texStub,
    texClipboard: texStub,
    texCarAcGrille: texStub,
    texCarInterior: texStub,
    texCarFloor: texStub,
    texWindscreenFrost: texStub,
    texCarDoorLcd: texStub,
    texCarEndLed: texStub,
    doorOffsetsOf: () => [-6.5, -2.2, 2.2, 6.5]
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'parts', '50_train.js'), 'utf8') + '\nglobalThis.Train = Train;', ctx);
  const Train = ctx.Train;

  const cars = Array.from({ length: 3 }, () => ({ group: new THREE.Group() }));
  const root = new THREE.Group();
  cars.forEach(c => root.add(c.group));
  const train = Object.assign(Object.create(Train.prototype), {
    route, cars, group: root, spec: { carLen: 22.8, carW: 3.0, pitch: 23.15 },
    line: { id: 'L2', color: '#8CC63F', model: 'AC02', stations: [{ zh: 'A' }] },
    cabDisplay: { t1: texStub(), t2: texStub(), t3: texStub(), speedTex: texStub() },
    dir: 1, lateral: -1.8, carLag: [0, 0, 0], wheels: [], _lastV: 0,
    eyePos: new THREE.Vector3(0, 2.3, 9), bogieHalf: 7.4
  });
  train.buildBellowBridge();
  let normalBuilds = 0;
  const origNorm = train.bellowGeo.computeVertexNormals.bind(train.bellowGeo);
  train.bellowGeo.computeVertexNormals = () => { normalBuilds++; return origNorm(); };

  train.update(500, 0, 1 / 60);
  const firstCalls = frameCalls;
  assert(firstCalls > 0 && normalBuilds === 1);

  root.position.x = 4;
  train.update(500, 0, 1 / 60);
  assert.equal(frameCalls, firstCalls, 'Stationary train with unchanged s/lag must reuse pose cache');
  assert.equal(normalBuilds, 1, 'Stationary train must not rebuild bellow normals');
  root.updateMatrixWorld(true);
  assert.equal(cars[0].group.matrixWorld.elements[12], 4 + cars[0].group.position.x, 'matrixWorld must stay fresh after parent move');

  root.visible = false;
  train.update(512, 10, 1 / 60);
  assert.equal(normalBuilds, 1, 'Hidden train must defer bellow bridge rebuild');
  assert.equal(train._bellowDirty, true);

  root.visible = true;
  train.update(512, 10, 1 / 60);
  assert.equal(normalBuilds, 2, 'Restoring visibility must flush deferred bellow rebuild');
  assert.equal(train._bellowDirty, false);

  const cab = train.buildCab(cars[0]);
  assert(train.cabGlass, 'buildCab must expose cabGlass');
  assert.equal(train.cabGlass.material.type, 'MeshStandardMaterial');
  assert.equal(train.cabGlass.material.depthWrite, false);
  assert(train.cabGlass.material.envMapIntensity <= 0.4, 'cabGlass envMapIntensity must be attenuated');
  let physicalCount = 0;
  cab.group.traverse(o => {
    if (o.isMesh && o.material && o.material.isMeshPhysicalMaterial) physicalCount++;
  });
  assert.equal(physicalCount, 0, 'Cab must not use MeshPhysicalMaterial for anti-glare & GPU savings');
});

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }));
if (fail) process.exitCode = 1;

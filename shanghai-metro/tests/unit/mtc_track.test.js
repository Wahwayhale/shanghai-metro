/* Source fidelity, bounded detail, actual world integration and ownership. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('three');
const C = require('../../scripts/convert-mtc-track');
const { MTC_TRACK_DATA: D } = require('../../parts/39_mtc_track_data');
const R = require('../../parts/39_mtc_track_detail');
const { collectRenderResources, disposeSceneResources } = require('../../parts/69_resources');
let pass = 0;
function check(name, fn) { fn(); pass++; }
function approx(a, b, tolerance = 2e-5) { assert(Math.abs(a - b) <= tolerance, `${a} != ${b}`); }
const SM = path.resolve(__dirname, '../..');
check('regeneration uses only archived source', () => assert.equal(C.generatedText(C.buildData()), fs.readFileSync(path.join(SM, 'parts/39_mtc_track_data.js'), 'utf8')));
check('the actual source import remains hash verified', () => { const { raw, manifest } = C.readSource(); assert.equal(manifest.archiveSha256, C.ARCHIVE_SHA); for (const [name, bytes] of raw) assert.equal(C.sha256(bytes), D.sourceFiles[name]); });
check('one repeated source cell is proven, not assumed', () => { assert.equal(D.repeatedCells, 32); const { raw } = C.readSource(); const source = JSON.parse(raw.get(C.MODEL)); source['minecraft:geometry'][0].bones.find(b => b.name === 'pc63').cubes[0].size[0] += 0.1; assert.throws(() => C.extractCell(source), /not equivalent/); });
check('desktop and mobile budgets', () => assert.deepEqual(Object.fromEntries(Object.entries(D.meshes).map(([n, m]) => [n, m.triangles])), { sleeper: 108, fasteners: 432, mobileSleeper: 36, mobileFasteners: 48 }));
check('source texture uses logical UV dimensions', () => { assert.deepEqual(D.adaptation.logicalTextureSize, [16, 16]); assert.deepEqual(D.adaptation.pngSize, [500, 500]); });
for (const [name, mesh] of Object.entries(D.meshes)) {
  check(name + ': valid mesh and unit normals', () => {
    assert.equal(mesh.positions.length, mesh.triangles * 9);
    assert.equal(mesh.normals.length, mesh.positions.length);
    assert.equal(mesh.uvs.length, mesh.positions.length * 2 / 3);
    assert([...mesh.positions, ...mesh.normals, ...mesh.uvs].every(Number.isFinite));
    for (let i = 0; i < mesh.normals.length; i += 3) approx(Math.hypot(...mesh.normals.slice(i, i + 3)), 1);
    assert(mesh.uvs.every(v => v >= 0 && v <= 1));
  });
}
check('sleeper fits the existing envelope exactly', () => {
  for (let axis = 0; axis < 3; axis++) {
    const values = D.meshes.sleeper.positions.filter((_, i) => i % 3 === axis);
    approx(Math.max(...values) - Math.min(...values), [2.5, 0.16, 0.26][axis]);
    approx(Math.max(...values) + Math.min(...values), 0);
  }
});
check('fastening pads align to each existing rail center', () => {
  const p = D.meshes.mobileFasteners.positions;
  for (let rail = 0; rail < 2; rail++) {
    const x = p.slice(rail * 216, (rail + 1) * 216).filter((_, i) => i % 3 === 0);
    approx((Math.min(...x) + Math.max(...x)) / 2, rail === 0 ? -0.7175 : 0.7175);
  }
  assert(p.filter((_, i) => i % 3 === 1).every(v => v >= 0.07999 && v < 0.14));
});
check('Bedrock pivot/handedness is preserved', () => {
  const uv = Object.fromEntries(['east', 'west', 'up', 'down', 'north', 'south'].map(k => [k, { uv: [8, 4], uv_size: [-4, 2] }]));
  const g = C.cubeMesh({ origin: [1, 2, 3], size: [2, 4, 6], pivot: [0, 0, 0], rotation: [0, 0, 90], uv }, [16, 16]);
  g.computeBoundingBox(); assert.deepEqual(g.boundingBox.min.toArray().map(Math.round), [-6, -3, 3]); assert.deepEqual(g.boundingBox.max.toArray().map(Math.round), [-2, -1, 9]);
  const u = g.getAttribute('uv'); approx(u.getX(30), 0.5); approx(u.getY(30), 0.75); approx(u.getX(12), 0.25); approx(u.getY(12), 0.625); g.dispose();
});
check('unsupported/invalid source cubes fail closed', () => { assert.throws(() => C.cubeMesh({ origin: [0, 0, 0], size: [0, 1, 1] }, [16, 16]), /Invalid/); });
check('policy adapts immediately to quality and mobile', () => { assert.equal(R.mtcTrackPolicy('low', false).distance, 0); assert(R.mtcTrackPolicy('high', true).distance < R.mtcTrackPolicy('medium', false).distance); });
check('chunk seams preserve a 1.75m sampling lattice', () => {
  const samples = []; for (let s0 = 0; s0 < 400; s0 += 96) for (let s = R.mtcTrackFirstSample(s0); s < Math.min(400, s0 + 96); s += 1.75) samples.push(s);
  for (let i = 1; i < samples.length; i++) approx(samples[i] - samples[i - 1], 1.75);
  assert.equal(new Set(samples).size, samples.length); assert.equal(R.mtcTrackFirstSample(NaN), Infinity); assert.equal(R.mtcTrackFirstSample(0, 0.5, 0), Infinity);
});
check('invalid generated data or gauge retains existing fallback', () => {
  assert.equal(R.createMtcTrackDetailFactory(THREE, null), null);
  assert.equal(R.createMtcTrackDetailFactory(THREE, D, { railHalf: 1 }), null);
  const bad = { ...D, meshes: { ...D.meshes, sleeper: { ...D.meshes.sleeper, positions: [NaN] } } };
  assert.equal(R.createMtcTrackDetailFactory(THREE, bad, { railHalf: 0.7175 }), null);
});
function world(y = 0.8, { mobile = false, siding = false, apm = false, maglev = false } = {}) {
  const state = { quality: 'medium' }, root = new THREE.Group(), mats = {};
  for (const key of ['rail', 'sleeper', 'concrete', 'concreteDark', 'ballast', 'ballastDust', 'maglevGuide']) mats[key] = new THREE.MeshStandardMaterial();
  let loads = 0;
  const context = { THREE, MTC_TRACK_DATA: D, IS_MOBILE_GPU: mobile, G: state, MAT: mats, TRACK_LAT: 5.72, RAIL_HALF: 0.7175, line: { apm, maglev }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), mtcTrackFirstSample: R.mtcTrackFirstSample,
    createMtcTrackDetailFactory: (three, data, options) => R.createMtcTrackDetailFactory(three, data, { ...options, loadTexture() { loads++; return new THREE.Texture(); } }) };
  vm.createContext(context); vm.runInContext(fs.readFileSync(path.join(SM, 'parts/40_world.js'), 'utf8'), context);
  for (const name of ['extrudeAlong', 'extrudeTrackAligned', 'buildCatenary', 'buildThirdRail', 'buildAtGradeCorridors']) context[name] = () => new THREE.Group();
  const route = { N: 150, ds: 2, length: 300, S: Array.from({ length: 151 }, (_, i) => i * 2), P: Array.from({ length: 151 }, () => new THREE.Vector3(0, y, 0)), sidingRanges: siding ? [{ sEnter0: 0, sExit1: 200 }] : [],
    frameAt(s) { const angle = s / 500; return { pos: new THREE.Vector3(500 * (1 - Math.cos(angle)), y, 500 * Math.sin(angle)), right: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)), up: new THREE.Vector3(0, 1, 0), tan: new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)), cant: 0.04 }; },
    lateralAt() { return 12.92; },
    poseAt(s, lat) { const f = this.frameAt(s); f.pos.addScaledVector(f.right, lat < 0 ? -12.92 : 12.92); return f; }
  };
  context.buildTrack(route, root, state.quality); root.updateMatrixWorld(true);
  const lods = []; root.traverse(o => { if (o.name === 'mtc-track-lod') lods.push(o); });
  return { root, route, state, lods, loads, mats };
}
check('actual buildTrack produces lazy near detail on at-grade track', () => { const w = world(); assert.equal(w.lods.length, 4); assert.equal(w.loads, 1); assert(w.lods.every(l => l.userData.mtcTrack.nearTrianglesPerInstance === 540)); disposeSceneResources(w.root); });
check('slab/elevated/APM/maglev do not create MTC detail or textures', () => { for (const [y, opts] of [[-14, {}], [10, {}], [0.8, { apm: true }], [0.8, { maglev: true }]]) { const w = world(y, opts); assert.equal(w.lods.length, 0); assert.equal(w.loads, 0); disposeSceneResources(w.root); } });
check('mobile actual world uses 84 triangles per near instance', () => { const w = world(0.8, { mobile: true }); assert(w.lods.every(l => l.userData.mtcTrack.mobile && l.userData.mtcTrack.nearTrianglesPerInstance === 84)); disposeSceneResources(w.root); });
check('curved/canted instance poses survive LOD centering', () => {
  const w = world(), lod = w.lods[0], near = lod.levels[0].object.children[0], far = lod.levels[1].object;
  const a = new THREE.Matrix4(), b = new THREE.Matrix4(); near.getMatrixAt(0, a); far.getMatrixAt(0, b);
  a.premultiply(near.matrixWorld); b.premultiply(far.matrixWorld);
  for (let i = 0; i < 16; i++) approx(a.elements[i], b.elements[i]);
  const f = w.route.frameAt(0.5), up = f.up.clone().multiplyScalar(Math.cos(0.04)).addScaledVector(f.right, Math.sin(0.04));
  const expected = f.pos.clone().addScaledVector(f.right, -5.72).addScaledVector(up, -0.25), actual = new THREE.Vector3().setFromMatrixPosition(a);
  assert(actual.distanceTo(expected) < 1e-5); approx(new THREE.Vector3().setFromMatrixColumn(a, 1).distanceTo(up), 0); disposeSceneResources(w.root);
});
check('LOD responds to camera distance and live quality without rebuild', () => {
  const w = world(), lod = w.lods[0], camera = new THREE.PerspectiveCamera();
  camera.position.copy(lod.position); camera.updateMatrixWorld(true); lod.update(camera); assert(lod.levels[0].object.visible && !lod.levels[1].object.visible);
  w.state.quality = 'low'; lod.update(camera); assert(!lod.levels[0].object.visible && lod.levels[1].object.visible);
  w.state.quality = 'high'; lod.update(camera); assert(lod.levels[0].object.visible);
  camera.position.addScalar(1000); camera.updateMatrixWorld(true); lod.update(camera); assert(!lod.levels[0].object.visible && lod.levels[1].object.visible); disposeSceneResources(w.root);
});
check('passing-loop sidings use bounded chunks and existing poses', () => { const w = world(0.8, { siding: true }); assert.equal(w.lods.length, 10); assert(w.lods.every(l => l.userData.mtcTrack.instances <= 110)); disposeSceneResources(w.root); });
check('scene disposal releases each shared-within-scene resource once over five cycles', () => {
  for (let round = 0; round < 5; round++) {
    const w = world(), resources = collectRenderResources(w.root), counts = new Map();
    for (const resource of resources) { counts.set(resource, 0); resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1)); }
    const instances = []; w.root.traverse(o => { if (o.isInstancedMesh) { instances.push(o); o.addEventListener('dispose', () => { o.userData.disposed = (o.userData.disposed || 0) + 1; }); } });
    const result = disposeSceneResources(w.root);
    assert.equal(result.disposed, resources.size); assert.equal(w.root.children.length, 0); assert([...counts.values()].every(n => n === 1)); assert(instances.every(o => o.userData.disposed === 1));
  }
});
console.log(JSON.stringify({ pass, fail: 0, passed: true }));

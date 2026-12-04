'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('three');
const calls = [];
const custom = name => (...args) => calls.push({ name, args });
const ctx = vm.createContext({
  THREE, performance, CAR_LEN: 23, CAR_W: 3, CAR_PITCH: 23.15, PI: Math.PI,
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  l16UpdateDoors: custom('l16'), crh3aUpdateDoors: custom('crh3a'),
  sh15UpdateDoors: custom('sh15'), l11UpdateDoorLeaves: custom('l11'), l3UpdateDoors: custom('l3')
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../parts/50_train.js'), 'utf8') + '\nglobalThis.Train = Train;', ctx);
const Train = ctx.Train;
let pass = 0;
function test(name, run) { run(); pass++; console.log('[PASS] ' + name); }
function batch(count) { return new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), count); }
function fixture(glass = true) {
  const list = [-1, 1].flatMap(side => [-6, 0, 6].flatMap(off => [-1, 1].map(k => ({ side, off, k }))));
  const set = { list, mesh: batch(list.length), panel: batch(list.length), glass: glass ? batch(list.length) : null };
  const train = Object.assign(Object.create(Train.prototype), { spec: { carW: 3 }, doorSide: 1, doorSets: [set] });
  return { train, set };
}
function poseCheck(train, set, amount) {
  const half = train.spec.carW / 2;
  for (const [key, xOff, y] of [['mesh', .018, 2.105], ['panel', -.011, 2.105], ['glass', .003, 2.198]]) {
    if (!set[key]) continue;
    const a = set[key].instanceMatrix.array;
    set.list.forEach((leaf, i) => {
      const x = leaf.side * (half + xOff);
      const z = leaf.off + leaf.k * (.36 + .705 * (leaf.side === train.doorSide ? amount : 0));
      const expected = new Float32Array(new THREE.Matrix4().makeTranslation(x, y, z).elements);
      assert.deepEqual(Array.from(a.slice(i * 16, i * 16 + 16)), Array.from(expected));
    });
  }
}
function versions(set) { return [set.mesh, set.panel, set.glass].filter(Boolean).map(m => m.instanceMatrix.version); }
for (const glass of [false, true]) {
  test('generic doors keep exact geometry, side and every animation sample; glass=' + glass, () => {
    const { train, set } = fixture(glass);
    for (const width of [2.6, 3, 3.4]) for (const side of [-1, 1]) for (const amount of [0, .000001, .25, .5, .5000000001, .75, 1, .5, 0]) {
      train.spec.carW = width; train.doorSide = side; train.setDoorT(amount); poseCheck(train, set, amount);
    }
  });
  test('unchanged doors cause zero matrix writes and buffer uploads; glass=' + glass, () => {
    const { train, set } = fixture(glass); train.setDoorT(.5);
    const initial = versions(set); let writes = 0;
    for (const m of [set.mesh, set.panel, set.glass].filter(Boolean)) {
      const method = m.setMatrixAt; m.setMatrixAt = function(...args) { writes++; return method.apply(this, args); };
    }
    for (let i = 0; i < 200; i++) train.setDoorT(.5);
    assert.equal(writes, 0); assert.deepEqual(versions(set), initial); poseCheck(train, set, .5);
    train.setDoorT(.5000000001); assert(writes > 0, 'Small real animation changes are never quantized away');
  });
}
test('late-added glass, replacement buffers and new sets initialize at unchanged opening', () => {
  const { train, set } = fixture(false); train.setDoorT(.7);
  set.glass = batch(set.list.length); train.setDoorT(.7); poseCheck(train, set, .7);
  for (const key of ['mesh', 'panel', 'glass']) {
    set[key].instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(set.list.length * 16), 16);
    train.setDoorT(.7); poseCheck(train, set, .7);
  }
  const later = fixture().set; train.doorSets.push(later); train.setDoorT(.7); poseCheck(train, later, .7);
});
test('outside dirty writes invalidate the cached pose', () => {
  const { train, set } = fixture(); train.setDoorT(.4);
  set.mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(999, 999, 999));
  set.mesh.instanceMatrix.needsUpdate = true;
  train.setDoorT(.4); poseCheck(train, set, .4);
});
test('failed batch update cannot reuse either the old or partially applied pose', () => {
  const { train, set } = fixture(); train.setDoorT(.3);
  const method = set.panel.setMatrixAt; set.panel.setMatrixAt = () => { throw new Error('test buffer failure'); };
  assert.throws(() => train.setDoorT(.6), /test buffer failure/);
  set.panel.setMatrixAt = method; train.setDoorT(.3); poseCheck(train, set, .3);
  train.setDoorT(.6); poseCheck(train, set, .6);
});
test('custom and late-loaded door models always receive current state', () => {
  for (const [field, name] of [['l16', 'l16'], ['crh3a', 'crh3a'], ['sh15', 'sh15'], ['l11Doors', 'l11'], ['l3Doors', 'l3']]) {
    const { train, set } = fixture(); train.setDoorT(.6);
    set[field] = {}; const before = calls.length;
    train.setDoorT(.6); train.setDoorT(.6); train.doorSide = -1; train.setDoorT(.6);
    assert.equal(calls.length - before, 3); assert(calls.slice(before).every(c => c.name === name));
  }
});
for (const dir of [-1, 1]) test('car pose, camera, boarding and child animation remain current; direction=' + dir, () => {
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  root.position.set(3, 1, 4); root.rotation.y = .2;
  const cars = Array.from({ length: 3 }, () => {
    const group = new THREE.Group(), wheel = new THREE.Group(), door = new THREE.Group();
    door.position.set(1.5, 2, 3); wheel.position.set(1, .4, 4); group.add(wheel, door); root.add(group);
    return { group, wheel, door };
  });
  const route = { length: 10000, frameAt(s) {
    return { pos: new THREE.Vector3(Math.sin(s / 1000) * 40, 2, s), tan: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) };
  } };
  const train = Object.assign(Object.create(Train.prototype), { route, cars, group: root, spec: { carLen: 23, carW: 3, pitch: 23.15 },
    dir, lateral: -5.5, carLag: [0, 0, 0], wheels: cars.map(c => c.wheel), _lastV: 0, eyePos: new THREE.Vector3(.4, 2.5, 10) });
  let childrenUpdated = 0;
  for (const car of cars) for (const child of [car.wheel, car.door]) {
    const method = child.updateMatrixWorld; child.updateMatrixWorld = function(...args) { childrenUpdated++; return method.apply(this, args); };
  }
  train.update(500, 12, 1 / 60);
  assert.equal(childrenUpdated, 0, 'Simulation must not traverse render-only children');
  for (const car of cars) {
    const expected = root.matrixWorld.clone().multiply(car.group.matrix);
    assert.deepEqual(car.group.matrixWorld.elements, expected.elements);
    const local = new THREE.Vector3(.5, 2, 4);
    assert(car.group.worldToLocal(car.group.localToWorld(local.clone())).distanceTo(local) < 1e-10);
  }
  assert(train.getCabWorld().distanceTo(train.eyePos.clone().applyMatrix4(cars[0].group.matrixWorld)) < 1e-10);
  cars[1].door.position.z += .7;
  root.position.x += 2;
  scene.updateMatrixWorld();
  for (const car of cars) for (const child of [car.wheel, car.door]) {
    assert.deepEqual(child.matrixWorld.elements, car.group.matrixWorld.clone().multiply(child.matrix).elements);
  }
  assert(cars.every(car => car.wheel.rotation.x !== 0));
});
console.log(JSON.stringify({ passed: true, pass, fail: 0 }));

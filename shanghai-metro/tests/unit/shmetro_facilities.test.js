'use strict';

const rawAssert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { SHMETRO_DATA: DATA } = require('../../parts/33_shmetro_data');
const Profiles = require('../../parts/35_shmetro_profiles');
const Facilities = require('../../parts/37_shmetro_facilities');
const { createShmetroAssetLibrary } = require('../../parts/34_shmetro_assets');
const P3 = require('../lib/shmetro-p3');

let assertions = 0;
const assert = new Proxy(rawAssert, {
  apply(target, self, args) { const result = Reflect.apply(target, self, args); assertions++; return result; },
  get(target, key) { const value = target[key]; return typeof value === 'function' ? (...args) => { const result = value(...args); assertions++; return result; } : value; }
});
const clone = value => JSON.parse(JSON.stringify(value));
const near = (a, b, eps = 2e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < eps;

(async () => {
  const THREE = await import('three');
  const failures = []; let groups = 0;
  const test = async (name, run) => { try { await run(); groups++; } catch (error) { failures.push({ name, error: error.stack || String(error) }); } };
  const source42 = fs.readFileSync(path.resolve(__dirname, '../../parts/42_stations.js'), 'utf8');
  const start = source42.indexOf('function addConcourseFacilities('), end = source42.indexOf('function addPlatformDetails(', start);
  assert(start >= 0 && end > start, 'Actual legacy concourse constructor must be available');

  // Execute the actual legacy constructor/returned callback. Rounded geometry is
  // a dimension-preserving fixture here; browser regression checks real meshes.
  function legacy() {
    const mats = { metal: new THREE.MeshStandardMaterial(), darkMetal: new THREE.MeshStandardMaterial(), white: new THREE.MeshStandardMaterial(), psdGlass: new THREE.MeshStandardMaterial() };
    const context = { THREE, MAT: mats, PI: Math.PI, RBOX: (x, y, z) => new THREE.BoxGeometry(x, y, z), UNIT_PLANE: new THREE.PlaneGeometry(1, 1),
      facilitySignMaterial: () => mats.white, pbox: () => null,
      addFacilityInstances(group, geometry, material, placements) {
        const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
        placements.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.rotationY || 0, 0)), new THREE.Vector3(p.scaleX || 1, p.scaleY || 1, p.scaleZ || 1))));
        group.add(mesh); return mesh;
      }
    };
    vm.runInNewContext(source42.slice(start, end), context);
    const result = context.addConcourseFacilities(new THREE.Group(), 7.6);
    return { ...result, mats, shared: new Set(Object.values(mats)) };
  }
  function fixture(extra = {}) {
    const old = legacy(), floorY = 7.6;
    const nav = { platformY: 1.06, areas: [{ y: floorY, xMin: -12.6, xMax: 12.6, zMin: -53, zMax: 53 }],
      escalators: [{ x: 0, z: -41, kind: 'escalator', to: { x: 0, y: floorY, z: -52 } }, { x: 0, z: 41, kind: 'escalator', to: { x: 0, y: floorY, z: 52 } }],
      lift: { x: 0, z: 1.9, to: { x: 0, y: floorY, z: 0 } }, tvms: [], solids: [] };
    const trackZones = [-5.72, 5.72].map(x => ({ min: [x - 1.75, -.5, -70], max: [x + 1.75, 5.2, 70] }));
    return { line: { id: 'L1', lineNo: '1' }, station: { zh: 'P3测试站', y: -12 }, templateId: 'underground_colonnade', concourseKind: 'hall',
      platformY: 1.06, nav, gateAnchors: clone(old.anchors), group: new THREE.Group(), THREE, data: DATA,
      trackZones, buildLegacyGates: old.buildLegacyGates, _legacy: old, ...extra };
  }
  function library(mode, shared = new Set()) {
    const callbacks = new Map(), fallbackDisposals = [];
    const lib = createShmetroAssetLibrary(DATA, THREE, {
      loadTexture(source, ok, fail) {
        const id = Object.keys(DATA.textures).find(k => DATA.textures[k] === source), texture = new THREE.Texture({ width: source.width, height: source.height });
        callbacks.set(id, { ok: () => ok(texture), fail });
        if (mode === 'sync-fail') fail(new Error('unit-sync-texture-failure'));
        return texture;
      },
      disposeFallback(root) {
        const resources = new Set();
        root.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) resources.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) resources.add(m); });
        for (const r of resources) if (!shared.has(r)) { r.dispose(); fallbackDisposals.push(r); }
        root.clear(); // Production disposeSceneResources also clears the fallback root.
      }
    });
    return { lib, callbacks, fallbackDisposals, loaded() { for (const cb of callbacks.values()) cb.ok(); } };
  }
  function assemble(options = {}, mode) {
    const context = fixture(), holder = library(mode, context._legacy.shared);
    context.library = holder.lib; context.options = options;
    const out = Facilities.createShmetroStationP3(context); if (mode !== 'sync-fail') holder.loaded();
    return { context, ...holder, ...out };
  }
  function release(out) { out.assemblies.forEach(group => out.lib.release(group)); }
  function actualBounds(root, index) {
    const box = new THREE.Box3(), point = new THREE.Vector3(); root.updateMatrixWorld(true);
    root.traverse(mesh => { if (!mesh.isMesh) return; const matrix = mesh.matrixWorld.clone(); if (mesh.isInstancedMesh) { const instance = new THREE.Matrix4(); mesh.getMatrixAt(index, instance); matrix.multiply(instance); }
      const pos = mesh.geometry.getAttribute('position'); for (let i = 0; i < pos.count; i++) box.expandByPoint(point.fromBufferAttribute(pos, i).applyMatrix4(matrix)); });
    return { min: box.min.toArray(), max: box.max.toArray() };
  }

  function verifyFallbackRelease(out) {
    const shared = new Set([...out.context._legacy.shared, ...out.lib.sharedResources().flatMap(map => [...map.values()])]), records = new Map();
    const watch = r => { if (!r || records.has(r)) return; const item = { count: 0, expected: shared.has(r) ? 0 : 1 }; item.listener = () => item.count++; records.set(r, item); r.addEventListener('dispose', item.listener); };
    shared.forEach(watch);
    out.context.group.traverse(o => { if (o.isInstancedMesh) watch(o); if (o.geometry) watch(o.geometry); for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) { watch(m); watch(m.map); } });
    release(out); release(out);
    for (const [resource, item] of records) { assert.equal(item.count, item.expected, 'Fallback resources release once, shared caches/MAT survive'); resource.removeEventListener('dispose', item.listener); }
  }

  await test('P3 does not implicitly change P1/P2 category enablement', () => {
    const input = { line: '1', station: '测试站' };
    for (const p of [Profiles.resolveStationAssets(input, { data: DATA }), Profiles.resolveP2StationAssets(input, { data: DATA })]) for (const key of ['gate', 'security', 'psd']) assert.equal(p.assets[key].status, 'retained-existing');
    assert.equal(Profiles.resolveP2StationAssets(input, { data: DATA }).phase, 'P2');
  });
  await test('all 532 configurations have candidate or retained reason without fabricated layout', () => {
    const baseline = require('../../scripts/shmetro-network').buildNetworkBaseline(); assert.equal(baseline.stations.length, 532);
    for (const pair of baseline.stations) {
      const p = Profiles.resolveP3StationAssets({ line: { lineNo: pair.lineNo }, station: pair.name }, { data: DATA });
      assert.equal(p.stationKey, pair.lineNo + ':' + pair.name); assert.equal(p.phase, 'P3'); assert.equal(p.status, 'configuration-only');
      assert.equal(p.applicability, 'actual-nav-floor-and-original-anchors');
      for (const key of P3.CATEGORIES) { assert.equal(p.assets[key].status, 'candidate'); assert(DATA.assets[p.assets[key].sourceAssetId]); assert.equal(p.assets[key].provenance, 'project-art'); }
    }
  });
  await test('three static gate side sources and auxiliary source models are present', () => {
    for (const id of [...P3.GATE_ASSETS, 'security_machine', 'platform_monitor_shell', 'aed']) {
      const a = DATA.assets[id]; assert(a && a.batches.length > 0, id); assert(a.sourcePaths && a.sourcePaths.length > 0, id);
      for (const b of a.batches) { assert(b.positions.every(Number.isFinite)); assert(b.normals.every(Number.isFinite)); assert(b.uvs.every(Number.isFinite)); }
    }
    for (const id of P3.GATE_ASSETS) { const a = DATA.assets[id]; assert.equal(a.mount.geometryRole, 'side-only'); assert.equal(a.mount.supportsAnimation, false); assert.equal(a.mount.staticState, 'open'); assert.equal(a.mount.passageAxis, 'Z'); }
    const monitor = DATA.assets.platform_monitor_shell;
    assert(monitor.batches.some(b => !DATA.materials[b.material].texture), 'Project blank monitor screen must not advertise real-time footage');
  });
  await test('default 2020 is an explicit art decision, never line-age inference', () => {
    for (const no of ['1', '2', '4', '9', '16', '41', '51', 'CF']) {
      const p = Profiles.resolveP3StationAssets({ line: { lineNo: no, openingYear: 1900 }, station: { zh: '测试站', openingYear: 2026 } }, { data: DATA });
      assert.equal(p.assets.gate.sourceAssetId, 'gate_2020_side'); assert.equal(p.artRule, 'project-art');
    }
  });
  await test('station/line-template/template/line/default precedence and shared service identity', () => {
    const input = { line: { id: 'L34', lineNo: '3', badge: '3/4' }, station: '共线站', templateId: 'vault', service: { routeId: 'l34', lineNo: '4', variantId: 'std', direction: -1 } };
    const rules = { defaults: { gate: 'gate_2000_side' }, lines: { '3/4': { gate: 'gate_2010_side' } }, templates: { vault: { gate: 'gate_2000_side' } }, lineTemplates: { '3/4:vault': { gate: 'gate_2010_side' } }, stations: { '3/4:共线站': { gate: 'gate_2020_side' } } };
    const p = Profiles.resolveP3StationAssets(input, { data: DATA, rules });
    assert.equal(p.assets.gate.selectedBy, 'station'); assert.equal(p.assets.gate.sourceAssetId, 'gate_2020_side'); assert.deepEqual(p.lineNos, ['3', '4']); assert.deepEqual(p.service, input.service);
    delete rules.stations; assert.equal(Profiles.resolveP3StationAssets(input, { data: DATA, rules }).assets.gate.selectedBy, 'line-template');
  });
  await test('unsupported closed/leaf gate selections and missing resources retain reasons', () => {
    const input = { line: '1', station: '测试站' };
    for (const id of ['ticket_barrier_closed', 'gate_2020_open', '__missing__']) {
      const p = Profiles.resolveP3StationAssets(input, { data: DATA, rules: { defaults: { gate: id } } });
      assert.equal(p.assets.gate.sourceAssetId, null); assert(p.assets.gate.fallbackReason); assert.equal(p.assets.gate.status, 'retained-existing');
    }
    const p = Profiles.resolveP3StationAssets(input, { data: DATA, disabledCategories: P3.CATEGORIES }); for (const k of P3.CATEGORIES) assert.equal(p.assets[k].fallbackReason, 'phase-disabled');
  });
  await test('independent options are defensive copies and cannot mutate P2', () => {
    const P2 = require('../../parts/36_shmetro_station'), before = P2.getShmetroP2Options(), original = Facilities.getShmetroP3Options();
    try { const supplied = { enabled: true, disabledCategories: ['gate', 'tvm'], rules: { defaults: { gate: 'gate_2000_side' } } }; Facilities.setShmetroP3Options(supplied); supplied.rules.defaults.gate = '__bad__';
      const returned = Facilities.getShmetroP3Options(); assert.deepEqual(returned.disabledCategories, ['gate']); assert.equal(returned.rules.defaults.gate, 'gate_2000_side'); returned.rules.defaults.gate = '__bad__'; assert.equal(Facilities.getShmetroP3Options().rules.defaults.gate, 'gate_2000_side'); assert.deepEqual(P2.getShmetroP2Options(), before);
    } finally { Facilities.setShmetroP3Options(original); }
  });
  await test('bound transform agrees with independent Three.js corner transformation', () => {
    const bounds = { min: [-1, -.1, -2], max: [2, 1.3, 3] };
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(12, 7, -4), new THREE.Quaternion().setFromEuler(new THREE.Euler(.2, -.7, .1)), new THREE.Vector3(.7, 1.8, .3));
    const expected = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max)).applyMatrix4(matrix), actual = Facilities.shmetroP3Bounds(matrix.toArray(), bounds);
    actual.min.forEach((v, i) => assert(near(v, expected.min.toArray()[i], 1e-10))); actual.max.forEach((v, i) => assert(near(v, expected.max.toArray()[i], 1e-10)));
    assert.throws(() => Facilities.shmetroP3Bounds([NaN], bounds)); assert.throws(() => Facilities.shmetroP3Bounds(matrix.toArray(), { min: [NaN, 0, 0], max: [1, 1, 1] }));
  });
  await test('three-dimensional track test allows overhead hall but rejects track-volume penetration', () => {
    const zones = [{ min: [4, -.5, -70], max: [7.5, 5.2, 70] }];
    assert.equal(Facilities.shmetroP3TrackClear({ min: [5, 7.6, -47], max: [6, 9, -46] }, zones), true);
    assert.equal(Facilities.shmetroP3TrackClear({ min: [5, 1, -47], max: [6, 2, -46] }, zones), false);
    assert.equal(Facilities.shmetroP3TrackClear({ min: [5, -2, -47], max: [6, -1, -46] }, zones), true);
    assert.equal(Facilities.shmetroP3TrackClear({ min: [5, 5.2, -47], max: [6, 6, -46] }, zones), true);
  });
  await test('pure hall layout keeps all twelve original anchors and never mutates input navigation', () => {
    const c = fixture(), before = JSON.stringify({ nav: c.nav, anchors: c.gateAnchors }), p = Facilities.planShmetroFacilities(c, { data: DATA });
    assert.equal(p.placements.length, 18); assert.equal(p.placements.filter(p => p.category === 'gate').length, 12); assert.equal(p.animations, false); assert.equal(p.gateMode, 'static-open'); assert.equal(p.fareSemantics, 'existing-unchanged');
    p.placements.filter(p => p.category === 'gate').forEach((p, i) => { for (const k of ['x', 'y', 'z']) assert.equal(p.anchor[k], c.gateAnchors[i][k]); });
    for (const item of p.placements) { assert(Facilities.shmetroP3FitsArea(item.bounds, c.nav.areas[0])); assert(Facilities.shmetroP3TrackClear(item.bounds, c.trackZones)); assert.equal(item.collisions.length, 1); assert.equal(item.collisions[0].y, c.nav.areas[0].y); }
    assert.equal(JSON.stringify({ nav: c.nav, anchors: c.gateAnchors }), before);
  });
  await test('no station hall, pavilion or cross-platform bridge is forced to host equipment', () => {
    for (const kind of ['none', 'pavilion', 'bridge']) {
      const c = fixture({ concourseKind: kind }); if (kind === 'none') c.nav.areas = [];
      const p = Facilities.planShmetroFacilities(c, { data: DATA }); assert.equal(p.applicable, false); assert.equal(p.placements.length, 0); assert(p.reason); assert.equal(p.skipped.length, 4); assert(p.skipped.every(s => s.reason));
      const holder = library(); c.library = holder.lib; const out = Facilities.createShmetroStationP3(c); assert.equal(out.assemblies.length, 0); assert.equal(Facilities.inspectShmetroFacilities(c.group).phase, 'P3'); assert.equal(holder.lib.getStatus().activeGroups, 0);
    }
  });
  await test('missing original gate anchors cannot be inferred from a hall template', () => {
    const c = fixture({ gateAnchors: [] }), p = Facilities.planShmetroFacilities(c, { data: DATA });
    assert(!p.placements.some(p => p.category === 'gate')); assert(p.skipped.some(s => s.category === 'gate' && s.reason === 'no-original-concourse-gate-anchor'));
  });
  await test('out-of-area, occupied and vertical-transport slots retain explicit skip reasons', () => {
    const c = fixture(), area = c.nav.areas[0]; c.nav.solids.push({ x0: area.xMax - 1.5, x1: area.xMax, z0: -31, z1: -26, y: area.y });
    c.nav.escalators.push({ x: 0, z: 0, to: { x: area.xMax - .45, y: area.y, z: 22 } });
    c.gateAnchors.push({ x: area.xMax + 2, y: area.y + .075, z: 0 });
    const p = Facilities.planShmetroFacilities(c, { data: DATA });
    for (const reason of ['outside-existing-concourse', 'existing-facility-clearance', 'vertical-transport-clearance']) assert(p.skipped.some(s => s.reason === reason), reason);
  });
  await test('low overlapping hall device is rejected but same XZ overhead device is accepted', () => {
    const c = fixture(), high = Facilities.planShmetroFacilities(c, { data: DATA }); assert.equal(high.placements.filter(p => p.category === 'gate').length, 12);
    c.nav.areas[0].y = 1.06; c.gateAnchors.forEach(p => { p.y = 1.135; });
    const low = Facilities.planShmetroFacilities(c, { data: DATA }); assert(low.skipped.some(s => s.category === 'gate' && s.reason === 'track-clearance'));
  });
  await test('all three generations actually assemble original source vertices at original anchor matrices', () => {
    for (const assetId of P3.GATE_ASSETS) {
      const out = assemble({ rules: { defaults: { gate: assetId } } }), p = Facilities.inspectShmetroFacilities(out.context.group);
      assert.equal(p.status, 'assembled'); assert.equal(p.placements.length, 18); assert.equal(out.assemblies.length, 4);
      const gates = p.placements.filter(p => p.category === 'gate'); assert.equal(new Set(gates.map(p => p.rootId)).size, 1);
      for (const item of p.placements) {
        const root = out.context.group.getObjectByProperty('uuid', item.rootId); assert(root); assert(root.userData.shmetroP3.placementIds.includes(item.id));
        if (DATA.assets[item.assetId].mount && DATA.assets[item.assetId].mount.front === '-Z') { const front = new THREE.Vector3(0, 0, -1).transformDirection(new THREE.Matrix4().fromArray(item.matrix)); assert(front.distanceTo(new THREE.Vector3(...item.frontAxis)) < 1e-7); if (['monitor', 'aed'].includes(item.category)) assert(front.x < -.99999); }
        const box = actualBounds(root, item.instanceIndex); for (const k of ['min', 'max']) box[k].forEach((v, i) => assert(near(v, item.bounds[k][i])));
        root.traverse(mesh => { if (!mesh.isMesh) return; assert(mesh.isInstancedMesh); assert.equal(mesh.userData.shmetroAssetId, item.assetId); const position = mesh.geometry.getAttribute('position'); assert(DATA.assets[item.assetId].batches.some(b => b.positions.length === position.array.length && b.positions.every((v, i) => near(v, position.array[i]))));
          const matrix = new THREE.Matrix4(); mesh.getMatrixAt(item.instanceIndex, matrix); assert(matrix.elements.every((v, i) => near(v, item.matrix[i])));
        });
        const c = out.context.nav.solids.find(c => c.facilityId === item.id); assert(c); assert(c.x0 <= box.min[0] + 2e-6 && c.x1 >= box.max[0] - 2e-6 && c.z0 <= box.min[2] + 2e-6 && c.z1 >= box.max[2] - 2e-6);
      }
      assert.equal(out.lib.clearCache().cleared, false); release(out); assert.equal(out.lib.getStatus().activeGroups, 0); assert.equal(out.lib.clearCache().cleared, true);
    }
  });
  await test('disabled categories restore actual four-batch static open legacy cabinets', () => {
    const out = assemble({ disabledCategories: P3.CATEGORIES }), p = Facilities.inspectShmetroFacilities(out.context.group), gates = p.placements.filter(p => p.category === 'gate');
    assert.equal(gates.length, 12); assert(gates.every(p => p.status === 'fallback' && p.reason));
    const root = out.context.group.getObjectByProperty('uuid', gates[0].rootId), meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
    assert.equal(meshes.length, 4); assert(meshes.every(m => m.isInstancedMesh && m.count === 12 && !m.userData.shmetroAssetId));
    for (const item of gates) { const b = actualBounds(root, item.instanceIndex), c = item.collisions[0]; assert(c.x0 <= b.min[0] + 2e-6 && c.x1 >= b.max[0] - 2e-6 && c.z0 <= b.min[2] + 2e-6 && c.z1 >= b.max[2] - 2e-6); }
    for (const category of ['security', 'monitor', 'aed']) assert(p.skipped.some(s => s.category === category && s.reason));
    assert.equal(out.context.nav.solids.length, 12); verifyFallbackRelease(out); assert(out.fallbackDisposals.length > 0);
  });
  await test('missing gate and accessories fall back without inventing devices or losing original anchors', () => {
    const out = assemble({ rules: { defaults: Object.fromEntries(P3.CATEGORIES.map(k => [k, '__missing_' + k])) } }), p = Facilities.inspectShmetroFacilities(out.context.group);
    assert.equal(p.placements.length, 12); assert(p.placements.every(p => p.category === 'gate' && p.status === 'fallback' && p.reason));
    assert.equal(p.skipped.length, 6); assert(p.skipped.every(s => s.reason));
    p.placements.forEach((p, i) => assert.deepEqual({ x: p.anchor.x, y: p.anchor.y, z: p.anchor.z }, out.context.gateAnchors[i])); verifyFallbackRelease(out);
  });
  await test('synchronous texture failure produces a single inspectable static fallback and no phantom accessories', () => {
    const out = assemble({}, 'sync-fail'), p = Facilities.inspectShmetroFacilities(out.context.group);
    assert(p.placements.filter(p => p.category === 'gate').every(p => p.status === 'fallback' && p.reason));
    assert.equal(out.context.nav.solids.filter(c => c.tag !== 'shmetro-p3-gate').length, 0);
    assert.equal(out.context.group.getObjectsByProperty('name', 'shmetro-p3-legacy-open-gates').length, 1); verifyFallbackRelease(out); assert.equal(out.lib.getStatus().activeGroups, 0);
  });
  await test('asynchronous texture failures remove accessory solids and instantiate legacy gates only once', () => {
    const out = assemble(); assert.equal(out.context.nav.solids.length, 18);
    for (const cb of out.callbacks.values()) { cb.fail(new Error('unit-async-texture-failure')); cb.fail(new Error('unit-repeat-failure')); }
    const p = Facilities.inspectShmetroFacilities(out.context.group); assert.equal(p.status, 'fallback'); assert.equal(out.context.nav.solids.length, 12);
    assert.equal(out.context.group.getObjectsByProperty('name', 'shmetro-p3-legacy-open-gates').length, 1);
    assert(p.placements.every(p => p.reason && p.status === 'fallback')); verifyFallbackRelease(out); assert.equal(out.lib.getStatus().activeGroups, 0); assert(out.fallbackDisposals.length > 0);
  });
  await test('all five gate lanes (four 0.55m standard + one 0.90m wide) pass native clamp while all six cabinets remain solid', () => {
    const flow = fs.readFileSync(path.resolve(__dirname, '../../parts/73_flow.js'), 'utf8');
    const start = flow.indexOf('function clampConcourseWalk('), end = flow.indexOf('function walkFacilityInteract(', start), ctx = { clamp: (x, min, max) => Math.max(min, Math.min(max, x)) };
    assert(start >= 0 && end > start); vm.runInNewContext(flow.slice(start, end), ctx);
    for (const options of [{}, { rules: { defaults: { gate: 'gate_2000_side' } } }, { rules: { defaults: { gate: 'gate_2010_side' } } }, { disabledCategories: P3.CATEGORIES }, { rules: { defaults: { gate: '__missing__' } } }]) {
      const out = assemble(options), nav = out.context.nav;
      for (const z of [-47, 47]) {
        const bank = out.record.placements.filter(p => p.category === 'gate' && Math.abs(p.anchor.z - z) < 1e-7).sort((a, b) => a.anchor.x - b.anchor.x);
        assert.equal(bank.length, 6);
        const originalXs = [-7.45, -6.64, -5.83, -5.02, -4.21, -3.05]; bank.forEach((p, i) => assert(near(p.anchor.x, originalXs[i])));
        const wideX = (bank[4].anchor.x + bank[5].anchor.x) / 2;
        for (let i = 0; i <= 84; i++) { const before = { x: wideX, y: nav.areas[0].y + 1.7, z: z - 2.1 + i * .05 }, actual = { ...before }; ctx.clampConcourseWalk({}, actual, nav); assert(Math.hypot(actual.x - before.x, actual.z - before.z) < .00001); }
        for (let i = 0; i < 4; i++) {
          const nx = (bank[i].anchor.x + bank[i + 1].anchor.x) / 2;
          for (let j = 0; j <= 84; j++) { const before = { x: nx, y: nav.areas[0].y + 1.7, z: z - 2.1 + j * .05 }, actual = { ...before }; ctx.clampConcourseWalk({}, actual, nav); assert(Math.hypot(actual.x - before.x, actual.z - before.z) < .00001, '0.55m standard gate lane must admit player through gate-specific clearance'); }
        }
        for (let i = 0; i < 6; i++) {
          const cx = bank[i].anchor.x, p = { x: cx, y: nav.areas[0].y + 1.7, z };
          ctx.clampConcourseWalk({}, p, nav);
          assert(Math.abs(p.x - cx) > .05 || Math.abs(p.z - z) > .05, 'gate cabinet body must remain solid');
        }
      }
      release(out);
    }
  });
  await test('ten warm rebuilds release instance buffers once while shared caches plateau', () => {
    const c = fixture(), holder = library(undefined, c._legacy.shared); let plateau;
    for (let round = 0; round < 10; round++) {
      const next = fixture({ library: holder.lib }); const out = Facilities.createShmetroStationP3(next); holder.loaded();
      const shared = holder.lib.sharedResources().flatMap(map => [...map.values()]), counts = new Map();
      const watch = (r, expected) => { const item = { n: 0, expected }; item.listener = () => item.n++; r.addEventListener('dispose', item.listener); counts.set(r, item); };
      shared.forEach(r => watch(r, 0)); next.group.traverse(o => { if (o.isInstancedMesh) watch(o, 1); });
      const status = holder.lib.getStatus(), now = { cache: status.cache, instances: status.instances, activeGroups: status.activeGroups, dynamicFaces: status.dynamicFaces };
      if (plateau) assert.deepEqual(now, plateau); else plateau = now;
      assert.equal(holder.lib.clearCache().cleared, false); out.assemblies.forEach(g => holder.lib.release(g)); out.assemblies.forEach(g => holder.lib.release(g));
      counts.forEach((item, resource) => { assert.equal(item.n, item.expected); resource.removeEventListener('dispose', item.listener); }); assert.equal(holder.lib.getStatus().activeGroups, 0);
    }
    assert.equal(holder.lib.clearCache().cleared, true); assert.deepEqual(holder.lib.getStatus().cache, { geometries: 0, materials: 0, textures: 0 });
  });
  await test('outer transfer probe follows original NPC lanes around center columns and rejects full barriers', () => {
    const crowd = fs.readFileSync(path.resolve(__dirname, '../../parts/44_crowd.js'), 'utf8');
    const flow = fs.readFileSync(path.resolve(__dirname, '../../parts/73_flow.js'), 'utf8');
    const helper = P3.inspectP3RouteInPage.toString();
    const first = helper.indexOf('  function transferApproach('), last = helper.indexOf('\n  try {', first);
    assert(first >= 0 && last > first); const approach = helper.slice(first, last);
    const xsLine = approach.split('\n').find(line => line.includes('const xs = pass.outerPlat ?'));
    assert(xsLine);
    const outMatch = crowd.match(/laneOut = outerTrX [+] ([0-9.]+);/), backMatch = crowd.match(/laneBack = outerTrX - ([0-9.]+);/);
    assert(outMatch && backMatch); const laneOut = Number(outMatch[1]), laneBack = Number(backMatch[1]);
    assert.equal(laneOut, .86); assert.equal(laneBack, .86);
    const colMatch = source42.match(/const obsColZs = ph > 75 [+?] (\[[^\n]+?\]) :/);
    assert(colMatch); const columnZs = JSON.parse(colMatch[1]);
    const crowdStart = crowd.indexOf('function crowdWalkableXBounds('), crowdEnd = crowd.indexOf('\nlet CROWD_SHARED', crowdStart);
    const doorStart = flow.indexOf('function walkNearestDoor('), doorEnd = flow.indexOf('function walkDoorHit(', doorStart);
    assert(crowdStart >= 0 && crowdEnd > crowdStart && doorStart >= 0 && doorEnd > doorStart);
    function run({ forceXs, obstacles = [], unreachable = false } = {}) {
      const G = { walk: {} }, attempts = [], context = { G, Math, near: (a, b, eps) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps };
      vm.runInNewContext(crowd.slice(crowdStart, crowdEnd) + flow.slice(doorStart, doorEnd), context);
      const pass = { outerPlat: true, xOff: -9.32, zA: 76, zM: 90, zB: 100, corrHalfW: 1.78 };
      const door = { line: '11号线', routeIdx: 10, x: -9.32, z: 99.45, dir: 'N' };
      const all = columnZs.flatMap(cz => [-9.32, 9.32].map(cx => ({ kind: 'circle', cx, cz, r: .48 }))).concat(obstacles);
      const so = { platHalf: 76, nav: { platformY: 1.06 }, trPass: pass, obstacles: all };
      const cfg = { topology: 'double_island', zPlat: 76, zMid: 90, zEnd: 100, sidePsdX: 7.38, outerCx: 9.32, hasTransfer: true, trPass: pass, obstacles: all };
      // Preserve the original crowd clamp and nearest-door functions. The real
      // P2 grid is separately byte-compared and exercised by the browser test.
      context.prepareWalk = (index, requested) => { const actual = context.crowdResolvePoint({ ...requested }, cfg, -1, true, false, .24); G.walk.nearDoor = context.walkNearestDoor([door], actual, 2.5); return actual; };
      const selected = forceXs ? approach.replace(xsLine, '    const xs = ' + forceXs + ';') : approach;
      vm.runInNewContext(selected, context);
      const result = context.transferApproach(0, so, door, p => { attempts.push({ ...p }); return unreachable ? null : 1; });
      return { result, attempts };
    }
    assert.equal(run({ forceXs: '[pass.xOff]' }).result, null, 'Centerline must remain red at the existing z86 column');
    for (const offset of [laneOut, -laneBack]) { const value = run({ forceXs: '[pass.xOff + (' + offset + ')]' }); assert(value.result); assert(near(value.result.start.x, -9.32 + offset)); assert(value.result.samples >= 480); }
    const current = run(); assert(current.result, 'Current helper must try original NPC lanes, not just the blocked center');
    assert(near(current.result.start.x, -9.32 + laneOut) || near(current.result.start.x, -9.32 - laneBack));
    assert.equal(current.result.line, '11号线'); assert(near(current.result.target.z, 98.05));
    const onlyBack = run({ obstacles: [{ kind: 'box', x0: -8.8, x1: -7.5, z0: 90, z1: 91 }] }); assert(onlyBack.result); assert(near(onlyBack.result.start.x, -9.32 - laneBack));
    assert.equal(run({ obstacles: [{ kind: 'box', x0: -11.1, x1: -7.54, z0: 90, z1: 91 }] }).result, null, 'A full corridor barrier must remain red');
    assert.equal(run({ unreachable: true }).result, null, 'An unreachable P2 entry must never be bypassed');
  });
  await test('P3 reuses byte-identical P2 BFS helpers and preserves conservative constants', () => {
    const text = P3.p2NavigationSource(), original = require('../lib/shmetro-p2').inspectP2RouteInPage.toString(); assert(original.includes(text));
    const assembled = P3.inspectP3RouteInPage.toString(); assert(assembled.includes(text));
    for (const token of ['const step = .30', "const r = level === 'concourse' ? .30 : .24", 'Math.ceil(distance / .05)', 'distance < .46']) assert(text.includes(token), token);
  });
  await test('both standard production bridges discover P3 CommonJS public symbols', () => {
    const root = path.resolve(__dirname, '../../..');
    for (const [script, name] of [['shanghai-metro/build2.js', 'extractExportedKeyNames'], ['miniapp/scripts/sync-parts.mjs', 'exportedKeyNames']]) {
      const code = fs.readFileSync(path.join(root, script), 'utf8'), start = code.indexOf('function ' + name + '('), end = code.indexOf('\n}', start) + 2, ctx = {};
      assert(start >= 0 && end > start); vm.runInNewContext(code.slice(start, end), ctx);
      for (const [file, symbols] of [['35_shmetro_profiles.js', ['resolveP3StationAssets', 'resolveP4StationAssets']], ['37_shmetro_facilities.js', ['getShmetroP3Options', 'setShmetroP3Options', 'planShmetroFacilities', 'createShmetroStationP3', 'inspectShmetroFacilities']], ['38_shmetro_psd.js', ['getShmetroP4Options', 'setShmetroP4Options', 'shmetroP4PanelMatrices', 'createShmetroP4DoorPanels', 'inspectShmetroP4Doors']]]) {
        const exported = ctx[name](fs.readFileSync(path.join(root, 'shanghai-metro/parts', file), 'utf8')); for (const symbol of symbols) assert(exported.includes(symbol), script + ': ' + symbol);
      }
    }
  });
  failures.forEach(f => console.error(f.name + '\n' + f.error));
  console.log('SHMETRO P3 facilities: ' + groups + ' groups passed, ' + failures.length + ' groups failed');
  console.log(JSON.stringify({ suite: 'shmetro_facilities', pass: assertions, fail: failures.length, passed: failures.length === 0, groups }));
  if (failures.length) process.exitCode = 1;
})().catch(error => { console.error(error.stack || String(error)); console.log(JSON.stringify({ suite: 'shmetro_facilities', pass: assertions, fail: 1, passed: false })); process.exitCode = 1; });

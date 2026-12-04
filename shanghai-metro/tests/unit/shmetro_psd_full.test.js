'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildEffectiveRouteDef } = require('../../parts/62_services');
const FULL = require('../../parts/38_shmetro_psd_full');
const SOURCE = require('../../parts/38_shmetro_psd_canvas');
const { resolveP4StationAssets } = require('../../parts/35_shmetro_profiles');

const start = { zh: '起点站', en: 'Origin', transfer: [] };
const current = { zh: '当前站', en: 'Current', transfer: [] };
const next = { zh: '下一站', en: 'Next', transfer: [] };
const synthetic = { zh: '合成站', en: 'Synthetic', synthetic: true };
const line = { id: 'L1', lineNo: '1', name: '1号线', en: 'Line 1', color: '#334455' };
const route = { id: 'route-middle', serviceVariantId: 'destination', stations: [start, current, next, synthetic] };

function fixedSegmentsFromOpenings(openings, zMin, zMax, halfOpen = .86) {
  const segments = []; let cursor = zMin;
  for (const opening of openings.slice().sort((a, b) => a - b)) {
    const a = opening - halfOpen, b = opening + halfOpen;
    if (a - cursor > .25) segments.push({ c: (cursor + a) / 2, w: a - cursor });
    cursor = b;
  }
  if (zMax - cursor > .25) segments.push({ c: (cursor + zMax) / 2, w: zMax - cursor });
  return segments;
}
function leavesFromOpenings(openings, leafW = .84) {
  return openings.slice().sort((a, b) => a - b).flatMap(z => [
    { z: z - leafW / 2, dir: -1 }, { z: z + leafW / 2, dir: 1 }
  ]);
}
function sourceData() {
  const assets = {}, assetIds = [];
  const add = (id, widthAxis = 'Z', front = '+X', fullSource = true) => {
    assets[id] = { status: 'adapted', bounds: { min: [0, 0, 0], max: [1, 1, 1] }, mount: { widthAxis, front }, batches: [{ triangleCount: 12 }] };
    if (fullSource) assetIds.push(id);
    return id;
  };
  add('psd_glass_bottom_single', 'Z', '+X', false);
  add('psd_glass_top_single', 'Z', '+X', false);
  const moving = { bottom: {}, top: {}, end: { bottom: {}, top: {} } };
  const fixed = { bottom: {}, top: {} }, end = { bottom: {}, top: {} };
  const fixedSides = ['left', 'middle', 'right', 'single'];
  const endSides = ['left', 'middle', 'right', 'single', 'both', 'left_air', 'right_air', 'left_door', 'right_door'];
  for (const half of ['bottom', 'top']) {
    for (const side of ['left', 'right']) moving[half][side] = add('test-moving-' + half + '-' + side);
    for (const side of fixedSides) fixed[half][side] = add('test-fixed-' + half + '-' + side);
    for (const side of endSides) end[half][side] = add('test-end-fixed-' + half + '-' + side, 'X', '+Z');
    moving.end[half] = {};
    for (const side of ['left', 'right']) moving.end[half][side] = {
      layer1: add('test-end-moving-' + half + '-' + side + '-layer1', 'X', '+Z'),
      layer2: add('test-end-moving-' + half + '-' + side + '-layer2', 'X', '+Z')
    };
  }
  const header = add('test-header');
  const headerLeft = add('test-header-left');
  const headerRight = add('test-header-right');
  const psd = { renderer: 'synthetic-full-source', source: 'synthetic-java-renderer-provenance', assetIds,
    moving, fixed, end, header: { assetId: header, variants: { leftEnd: headerLeft, rightEnd: headerRight, body: header } },
    displays: { destination: 'test-fixed-bottom-middle', railmap: 'test-fixed-bottom-middle' },
    lights: { available: false, baseFallback: 'keep original PSD light object' },
    renderAdaptation: { lamps: 'external source unavailable' } };
  const textures = Object.fromEntries(SOURCE.SHMETRO_P4_SOURCE_RMG_SPEC.images.map((id, i) => ['p4-rmg-' + i, { sourcePath: id.replace('shmetro:', 'assets/shmetro/'), dataUri: 'data:image/png;base64,AA==' }]));
  return { schema: 1, units: 'metres', axis: 'Y_UP', assets, psd, textures };
}

function recordingCanvas() {
  const calls = [], canvas = { width: 0, height: 0, calls };
  const gradient = { addColorStop(...args) { calls.push({ name: 'addColorStop', args }); } };
  const pixel = (width, height) => ({ width, height, data: new Uint8ClampedArray(Math.max(4, width * height * 4)) });
  const target = {
    canvas,
    measureText(value) { return { width: String(value ?? '').length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }; },
    getImageData(_x, _y, width, height) { return pixel(width, height); },
    createImageData(width, height) { return pixel(width, height); },
    createLinearGradient(...args) { calls.push({ name: 'createLinearGradient', args }); return gradient; },
    createRadialGradient(...args) { calls.push({ name: 'createRadialGradient', args }); return gradient; },
    createPattern(...args) { calls.push({ name: 'createPattern', args }); return {}; }
  };
  const context = new Proxy(target, { get(object, key) {
    if (key in object) return object[key];
    if (key === 'fillText') return (...args) => { calls.push({ name: String(key), args, fillStyle: object.fillStyle }); };
    return (...args) => { calls.push({ name: String(key), args }); };
  } });
  canvas.getContext = kind => { calls.push({ name: 'getContext', args: [kind] }); return kind === '2d' ? context : null; };
  return canvas;
}
function fixedImages() {
  return Object.fromEntries(SOURCE.SHMETRO_P4_SOURCE_RMG_SPEC.images.map(id => [id,
    { complete: true, width: 64, height: 64, naturalWidth: 64, naturalHeight: 64, sourceId: id }]));
}
function makeContext(THREE, data, extra = {}) {
  const parent = new THREE.Group();
  const legacyLeaf = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const legacyFixed = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const originallyHidden = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const legacyHeader = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const legacyLight = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  originallyHidden.visible = false;
  parent.add(legacyLeaf, legacyFixed, originallyHidden, legacyHeader, legacyLight);
  const profile = resolveP4StationAssets({ line, station: current, templateId: 'underground_vault' }, { data });
  const openings = extra.openings || [-4, 0, 4], zMin = extra.zMin ?? -6, zMax = extra.zMax ?? 6, halfOpen = extra.halfOpen ?? .86;
  const context = { THREE, data, parent, profile, line, route, station: current, templateId: 'underground_vault',
    travelDirection: 1, openings, fixedSegments: fixedSegmentsFromOpenings(openings, zMin, zMax, halfOpen), leaves: leavesFromOpenings(openings),
    zMin, zMax, halfOpen, baseY: 1.06, height: 2, leafX: 7.38, leafW: .84, leafDepth: .065, inward: 1,
    openDist: .72, headH: .56, ceilY: 4.3, options: { enabled: true, disabledCategories: [] },
    legacyObjects: [legacyLeaf, legacyFixed, originallyHidden, legacyHeader, legacyLight],
    legacyHeaderObjects: [legacyHeader], legacyLightObjects: [legacyLight], displayImages: fixedImages(),
    createCanvas: recordingCanvas, displayEvents: [], failDisplay: false, failAsset: null };
  context.assemble = (assetId, placements) => {
    if (context.failAsset === assetId) throw new Error('synthetic-assembly-failure');
    const asset = data.assets[assetId], root = new THREE.Group();
    root.userData.shmetro = { status: 'assembled', fallbackReason: null };
    for (let batch = 0; batch < asset.batches.length; batch++) {
      const geometry = new THREE.BoxGeometry(1, 1, 1); geometry.translate(.5, .5, .5);
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), placements.length);
      mesh.userData.shmetroAssetId = assetId; mesh.userData.matrixWrites = 0;
      const originalSet = mesh.setMatrixAt.bind(mesh);
      mesh.setMatrixAt = (index, matrix) => { mesh.userData.matrixWrites++; return originalSet(index, matrix); };
      placements.forEach((placement, index) => mesh.setMatrixAt(index, new THREE.Matrix4().fromArray(placement.matrix)));
      root.add(mesh);
    }
    return root;
  };
  context.setDynamicFace = (_owner, key, canvas, options) => {
    if (context.failDisplay) throw new Error('synthetic-display-failure');
    context.displayEvents.push({ key, kind: canvas.shmetroP4SourceRecord.kind, record: canvas.shmetroP4SourceRecord,
      calls: canvas.calls.slice(), contentKey: options.contentKey, placements: options.placements.length });
    return { key };
  };
  return Object.assign(context, extra);
}
function realRoutePathFixtures(THREE) {
  const root = path.resolve(__dirname, '../..'), native = { console, THREE, Math, Number, Array, Object, Map, Set, Uint8Array, Float32Array, Float64Array };
  vm.createContext(native);
  for (const file of ['10_data.js', '12_network.js', '15_official.js', '20_route.js']) {
    const code = fs.readFileSync(path.join(root, 'parts', file), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, native);
  }
  vm.runInContext('this.LINES=LINES;this.ROUTES=ROUTES;this.RoutePath=RoutePath;', native);
  const def = native.ROUTES.find(item => item.id === 'full16'), baseLine = native.LINES[def.line];
  const make = (variant, reverse = false) => {
    const effective = buildEffectiveRouteDef(def, baseLine, variant, reverse, native.LINES);
    return { path: new native.RoutePath(effective.def, effective.line), line: effective.line, definition: effective.def };
  };
  return { std: make('std'), express: make('express'), reverse: make('std', true) };
}
function test(name, run) { try { run(); return { name, passed: true }; } catch (error) { return { name, passed: false, error: error.stack || String(error) }; } }

(async () => {
  const THREE = await import('three');
  const results = [];
  const data = sourceData();
  const identityInput = { line, station: current, templateId: 'underground_vault' };

  results.push(test('display content preserves source order, travel order, live bilingual destination and four source arrow states', () => {
    const content = FULL.shmetroP4DisplayContent({ ...identityInput, route, travelDirection: 1, inward: 1, platformName: '站台内侧' },
      { line, route, direction: 1, destination: { zh: '终到站', en: 'Terminal' }, arrowDirection: 3, platformName: '站台外侧' });
    assert.equal(content.station, '当前站'); assert.equal(content.stationEn, 'Current'); assert.equal(content.routeId, 'route-middle');
    assert.equal(content.variantId, 'destination'); assert.equal(content.lineNo, '1'); assert.equal(content.destination, '终到站');
    assert.equal(content.destinationEn, 'Terminal'); assert.equal(content.next, '下一站'); assert.equal(content.nextEn, 'Next');
    assert.equal(content.platformName, '站台外侧'); assert.equal(content.arrowDirection, 3);
    assert.deepEqual(content.sourceStations.map(item => item.zh), ['起点站', '当前站', '下一站']);
    assert.deepEqual(content.stations.map(item => [item.zh, item.passed, item.current]), [['起点站', true, false], ['当前站', false, true], ['下一站', false, false]]);
    const states = [];
    for (const inward of [1, -1]) for (const direction of [1, -1]) states.push(FULL.shmetroP4DisplayContent({ ...identityInput, route, inward, travelDirection: direction }).arrowDirection);
    assert.deepEqual(states.sort(), [0, 1, 2, 3]);
    assert.equal(FULL.shmetroP4DisplayContent({ ...identityInput, route, station: start, travelDirection: -1 }).next, '');
  }));

  let nativeRoutes;
  const getNativeRoutes = () => nativeRoutes || (nativeRoutes = realRoutePathFixtures(THREE));
  results.push(test('real RoutePath native def carries std express reverse and AI service identity without changing station order', () => {
    const fixtures = getNativeRoutes();
    for (const [key, direction] of [['std', 1], ['express', 1], ['reverse', 1], ['std', -1]]) {
      const live = fixtures[key], routePath = live.path, station = routePath.stations[2], stationRef = routePath.stations;
      const before = JSON.stringify(Array.from(stationRef, item => [item.zh, item.served, item.stopS]));
      assert.equal(routePath.def, live.definition); assert.equal(routePath.id, undefined); assert.equal(routePath.serviceVariantId, undefined);
      const content = FULL.shmetroP4DisplayContent({ route: fixtures.std.path, line, station, inward: 1 }, { route: routePath, line: live.line, direction });
      assert.equal(content.routeId, 'full16', key + ': RoutePath.def.id is authoritative');
      assert.equal(content.variantId, key === 'express' ? 'express' : 'std', key + ': RoutePath.def.serviceVariantId is authoritative');
      const names = Array.from(stationRef).filter(item => !item.synthetic).map(item => item.zh);
      assert.deepEqual(Array.from(content.sourceStations, item => item.zh), names);
      assert.deepEqual(Array.from(content.stations, item => item.zh), direction < 0 ? names.slice().reverse() : names);
      assert.equal(routePath.stations, stationRef); assert.equal(JSON.stringify(Array.from(stationRef, item => [item.zh, item.served, item.stopS])), before);
    }
    const native = { ...fixtures.express.path, id: 'stale-wrapper', serviceVariantId: 'stale-wrapper' };
    const content = FULL.shmetroP4DisplayContent({ station: native.stations[0] }, { route: native });
    assert.equal(content.routeId, 'full16'); assert.equal(content.variantId, 'express', 'native def wins over stale wrapper aliases');
    const plain = FULL.shmetroP4DisplayContent({ station: current }, { route: { routeId: 'plain-alias', serviceVariantId: 'plain-variant', stations: [start, current, next] } });
    assert.equal(plain.routeId, 'plain-alias'); assert.equal(plain.variantId, 'plain-variant');
  }));
  results.push(test('express next and live runin follow served stops while the source railmap preserves every route station', () => {
    const { express } = getNativeRoutes(), routePath = express.path, first = routePath.stations[0], middle = routePath.stations[2];
    assert.equal(routePath.stations[1].served, false); assert.equal(routePath.stations[2].served, true);
    const firstContent = FULL.shmetroP4DisplayContent({ station: first }, { route: routePath, line: express.line, direction: 1 });
    assert.equal(firstContent.next, routePath.stations[2].zh, 'Longyang Road express must not announce the first skipped station');
    const content = FULL.shmetroP4DisplayContent({ station: middle, inward: 1 }, { route: routePath, line: express.line, direction: 1 });
    assert.equal(content.next, routePath.stations[6].zh);
    assert.equal(content.sourceStations.length, routePath.stations.length, 'source railmap keeps skipped stops and native order');
    const runin = FULL.shmetroP4DrawDisplay('runin', content, recordingCanvas, { images: fixedImages() });
    assert.equal(runin.shmetroP4SourceRecord.serviceStopAdaptation, 'project-live-served-stops-runin-only');
    const text = runin.calls.filter(call => call.name === 'fillText').map(call => call.args[0]);
    assert(text.includes(routePath.stations[6].zh), 'actual runin canvas must paint the next served stop');
    assert(!text.includes(routePath.stations[3].zh), 'actual runin canvas must not label the adjacent skipped stop as Next stop');
    const railmap = FULL.shmetroP4DrawDisplay('railmap', content, recordingCanvas, { images: fixedImages(), nativeWidth: 3000 });
    const mapText = railmap.calls.filter(call => call.name === 'fillText').map(call => call.args[0]);
    assert(mapText.includes(routePath.stations[3].zh), 'source all-station railmap remains intact');
    const backward = FULL.shmetroP4DisplayContent({ station: middle }, { route: routePath, line: express.line, direction: -1 });
    assert.equal(backward.next, first.zh, 'opposite AI uses its own direction and skips unserved stops');
    const absentServed = routePath.stations.map(item => { const copy = { ...item }; delete copy.served; return copy; });
    const empty = FULL.shmetroP4DisplayContent({ station: absentServed[0] }, { route: { def: { id: 'empty-plan', stopPlan: [] }, stations: absentServed } });
    assert.equal(empty.next, '', 'an explicitly empty stop plan is not all-stops');
    const planned = FULL.shmetroP4DisplayContent({ station: absentServed[0] }, { route: { def: { stopPlan: [0, 2] }, stations: absentServed } });
    assert.equal(planned.next, absentServed[2].zh, 'def.stopPlan supplies served status only when native served is absent');
    const explicit = [{ ...start, served: true }, { ...current, served: false }, { ...next, served: true }];
    assert.equal(FULL.shmetroP4DisplayContent({ station: explicit[0] }, { route: { def: { stopPlan: [0, 1, 2] }, stations: explicit } }).next, next.zh, 'explicit served=false wins over a plan fallback');
  }));
  results.push(test('full-source service cache invalidates native def and plain identity changes and isolates reverse AI without matrix writes', () => {
    const fixtures = getNativeRoutes(), routePath = { def: { id: 'cached-route', serviceVariantId: 'std' }, stations: [start, current, next] };
    const context = makeContext(THREE, data, { route: routePath }), manager = FULL.createShmetroP4FullHeight(context);
    const service = { route: routePath, line, direction: 1 };
    assert.equal(manager.record.dynamic.routeId, 'cached-route'); assert.equal(manager.record.dynamic.variantId, 'std');
    manager.setOpen(.5);
    const meshes = []; manager.assemblies.forEach(root => root.traverse(mesh => { if (mesh.isInstancedMesh) meshes.push({ mesh, writes: mesh.userData.matrixWrites, version: mesh.instanceMatrix.version }); }));
    let draws = context.displayEvents.length;
    for (let i = 0; i < 50; i++) { assert.equal(manager.setService(service), true); manager.setOpen(.5); }
    assert.equal(context.displayEvents.length, draws, 'unchanged native service is cached');
    routePath.def.serviceVariantId = 'express'; assert.equal(manager.setService(service), true);
    assert.equal(manager.record.dynamic.variantId, 'express', 'mutating variant on the same def invalidates cache'); assert(context.displayEvents.length > draws);
    draws = context.displayEvents.length; routePath.def.id = 'renamed-native-route'; manager.setService(service);
    assert.equal(manager.record.dynamic.routeId, 'renamed-native-route'); assert(context.displayEvents.length > draws);
    routePath.def = { routeId: 'replacement-def', serviceVariantId: 'short' }; manager.setService(service);
    assert.equal(manager.record.dynamic.routeId, 'replacement-def'); assert.equal(manager.record.dynamic.variantId, 'short');
    const plain = { id: 'plain-cached', serviceVariantId: 'std', stations: [start, current, next] };
    manager.setService({ ...service, route: plain }); plain.id = 'plain-renamed'; manager.setService({ ...service, route: plain });
    assert.equal(manager.record.dynamic.routeId, 'plain-renamed', 'plain route id mutations invalidate the same cache');
    delete plain.id; plain.routeId = 'plain-alias-cached'; manager.setService({ ...service, route: plain });
    assert.equal(manager.record.dynamic.routeId, 'plain-alias-cached'); plain.serviceVariantId = 'plain-express'; manager.setService({ ...service, route: plain });
    assert.equal(manager.record.dynamic.variantId, 'plain-express');
    const aiPath = fixtures.reverse.path, aiService = { route: aiPath, line: fixtures.reverse.line, direction: -1, destination: aiPath.stations[0] };
    manager.setService(aiService); assert.equal(manager.record.dynamic.routeId, aiPath.def.id); assert.equal(manager.record.dynamic.variantId, aiPath.def.serviceVariantId);
    assert.equal(manager.record.dynamic.direction, -1); assert.deepEqual(Array.from(manager.record.dynamic.sourceStations, item => item.zh), Array.from(aiPath.stations).filter(item => !item.synthetic).map(item => item.zh));
    manager.setService(service); assert.equal(manager.record.dynamic.routeId, 'replacement-def'); assert.equal(manager.record.dynamic.variantId, 'short');
    draws = context.displayEvents.length; for (let i = 0; i < 50; i++) { manager.setService(service); manager.setOpen(.5); }
    assert.equal(context.displayEvents.length, draws, 'returning player service reaches a steady cache again');
    const planned = { def: { id: 'plan-cache', serviceVariantId: 'express', stopPlan: [0, 1, 2] }, stations: [start, current, next] };
    const plannedService = { ...service, route: planned }; manager.setService(plannedService); assert.equal(manager.record.dynamic.next, next.zh);
    const planRef = planned.def.stopPlan; planRef.pop(); manager.setService(plannedService);
    assert.equal(planned.def.stopPlan, planRef); assert.equal(manager.record.dynamic.next, '', 'in-place stopPlan changes invalidate cached next stop');
    planned.def.stopPlan = []; manager.setService(plannedService);
    assert(manager.record.dynamic.sourceStations.every(item => item.served === false), 'replacing the plan with empty[] never falls back to all-stops');
    for (const item of meshes) { assert.equal(item.mesh.userData.matrixWrites, item.writes); assert.equal(item.mesh.instanceMatrix.version, item.version); }
  }));

  results.push(test('real source cap main vertices lie on the physical outer half of both terminal unit cells for either inward side', () => {
    const actual = require('../../parts/33_shmetro_data').SHMETRO_DATA, violations = [];
    const unit = { min: [0, 0, 0], max: [1, 1, 1] };
    assert.deepEqual(actual.psd.header.referenceBounds, unit);
    let checked = 0;
    for (const inward of [1, -1]) {
      const layout = FULL.shmetroP4FullLayout(makeContext(THREE, actual, { inward }), actual);
      const cells = layout.entries.filter(entry => entry.role === 'header').flatMap(entry => entry.placements.map(placement => {
        const matrix = new THREE.Matrix4().fromArray(placement.matrix);
        return { asset: actual.assets[entry.assetId], matrix, center: new THREE.Vector3(.5, .5, .5).applyMatrix4(matrix) };
      })).sort((a, b) => a.center.z - b.center.z);
      assert(cells.length > 2);
      for (const [end, cell, outward] of [['minZ', cells[0], -1], ['maxZ', cells[cells.length - 1], 1]]) {
        assert.deepEqual(cell.asset.mount.referenceBounds, unit);
        const capPaths = cell.asset.sourcePaths.filter(name => /models\/block\/psd_top_(left|right)_end\.json$/.test(name));
        assert.equal(capPaths.length, 1, 'terminal placement must contain exactly one real source cap');
        const rawCap = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assets/shmetro-source/raw', capPaths[0]), 'utf8'));
        const main = rawCap.elements.filter(element => element.name === 'Main particle');
        assert.equal(main.length, 2, 'use both original half-width cap main blocks, not the shared body asset bounds');
        const offsets = [];
        for (const element of main) {
          assert.equal(element.rotation.angle, 0);
          for (const x of [element.from[0], element.to[0]]) for (const y of [element.from[1], element.to[1]]) for (const z of [element.from[2], element.to[2]]) {
            const world = new THREE.Vector3(x / 16, y / 16, z / 16).applyMatrix4(cell.matrix);
            offsets.push(world.z - cell.center.z);
          }
        }
        checked++;
        if (!offsets.every(offset => outward * offset > 1e-7)) violations.push({ inward, end, source: capPaths[0], capWorldOffsets: [Math.min(...offsets), Math.max(...offsets)] });
      }
    }
    assert.equal(checked, 4, 'both physical ends and both platform-facing directions must be measured');
    assert.deepEqual(violations, [], 'source cap main vertices point inward: ' + JSON.stringify(violations));
  }));

  results.push(test('end source-state selector covers both, left/right door/air and no-contact fallback', () => {
    const cases = [
      [{ touchingLeft: 'air', touchingRight: 'air', side: 'left' }, 'both'],
      [{ touchingLeft: 'door', touchingRight: 'none', side: 'left' }, 'left_door'],
      [{ touchingLeft: 'air', touchingRight: 'none', side: 'left' }, 'left_air'],
      [{ touchingLeft: 'none', touchingRight: 'door', side: 'right' }, 'right_door'],
      [{ touchingLeft: 'none', touchingRight: 'air', side: 'right' }, 'right_air'],
      [{ touchingLeft: 'door', touchingRight: 'air', side: 'right' }, 'right_door'],
      [{ touchingLeft: 'air', touchingRight: 'door', side: 'left' }, 'left_door'],
      [{ touchingLeft: 'none', touchingRight: 'none', side: 'middle' }, 'middle'],
      [{ touchingLeft: 'door', touchingRight: 'door', side: 'single' }, null]
    ];
    for (const [input, expected] of cases) assert.equal(FULL.shmetroP4EndVariant(input), expected);
  }));

  results.push(test('profile reports full-height eligibility without changing legacy candidate family', () => {
    const profile = resolveP4StationAssets(identityInput, { data });
    assert.equal(profile.fullHeight.status, 'adapted'); assert.equal(profile.fullHeight.renderer, data.psd.renderer);
    assert.deepEqual(profile.fullHeight.sourceAssetIds, data.psd.assetIds);
    assert.equal(profile.assets.bottomPanel.status, 'candidate'); assert.equal(profile.assets.topPanel.status, 'candidate');
    const missing = { ...data, assets: { ...data.assets, [data.psd.assetIds[0]]: { ...data.assets[data.psd.assetIds[0]], status: 'excluded' } } };
    const retained = resolveP4StationAssets(identityInput, { data: missing });
    assert.equal(retained.fullHeight.status, 'retained-existing'); assert.equal(retained.fullHeight.fallbackReason, 'full-height-source-unavailable');
    assert.equal(retained.assets.bottomPanel.status, 'candidate', 'legacy panel candidates remain independently testable');
  }));

  results.push(test('fixed geometry is derived from actual PSD openings and excludes every door aperture', () => {
    const openings = [-4, 0, 4], segments = fixedSegmentsFromOpenings(openings, -6, 6, .86);
    assert.deepEqual(segments.map(item => Number(item.w.toFixed(2))), [1.14, 2.28, 2.28, 1.14]);
    for (const segment of segments) for (const opening of openings) {
      const a = segment.c - segment.w / 2, b = segment.c + segment.w / 2;
      assert(b <= opening - .86 + 1e-9 || a >= opening + .86 - 1e-9, 'fixed source must not intrude into a door aperture');
    }
    assert.deepEqual(leavesFromOpenings(openings), [{ z: -4.42, dir: -1 }, { z: -3.58, dir: 1 }, { z: -.42, dir: -1 }, { z: .42, dir: 1 }, { z: 3.58, dir: -1 }, { z: 4.42, dir: 1 }]);
  }));

  results.push(test('synthetic full layout selects layered moving and contact-specific static sources, groups original top quads', () => {
    const context = makeContext(THREE, data), layout = FULL.shmetroP4FullLayout(context, data);
    assert.equal(layout.source, data.psd.renderer); assert.equal(layout.retainedHeader, false); assert.equal(layout.retainedLights, true);
    assert.deepEqual(layout.variants, { middle: 10, end: 6, destination: 2, railmap: 2, runin: 3 });
    assert.equal(layout.entries.reduce((sum, entry) => sum + entry.placements.length, 0), 62, 'synthetic 12-triangle source batches cap the assembled budget at 744 triangles');
    assert.equal(layout.entries.reduce((sum, entry) => sum + entry.placements.length * data.assets[entry.assetId].batches[0].triangleCount, 0), 744);
    const ids = new Set(layout.entries.map(entry => entry.assetId));
    for (const half of ['bottom', 'top']) for (const side of ['left', 'right']) for (const layer of ['layer1', 'layer2']) assert(ids.has(data.psd.moving.end[half][side][layer]));
    assert(layout.entries.some(entry => entry.role === 'end-fixed-bottom-left_air' && entry.assetId === data.psd.end.bottom.left_air));
    assert(layout.entries.some(entry => entry.role === 'end-fixed-bottom-right_air' && entry.assetId === data.psd.end.bottom.right_air));
    assert(layout.entries.some(entry => entry.role === 'middle-fixed-bottom-middle' && entry.assetId === data.psd.fixed.bottom.middle));
    for (const entry of layout.entries) for (const placement of entry.placements) assert.equal(placement.matrix.length, 16);
    for (const entry of layout.entries.filter(entry => entry.role.includes('end-moving'))) {
      const expected = entry.role.endsWith('layer1') ? 1 : .5;
      assert(entry.placements.every(placement => placement.travelFactor === expected));
    }
    for (const inward of [1, -1]) {
      const oriented = inward === context.inward ? layout : FULL.shmetroP4FullLayout(makeContext(THREE, data, { inward }), data);
      for (const half of ['bottom', 'top']) for (const side of ['left', 'right']) {
        const pair = data.psd.moving.end[half][side];
        const layer1 = oriented.entries.find(entry => entry.assetId === pair.layer1);
        const layer2 = oriented.entries.find(entry => entry.assetId === pair.layer2);
        assert(layer1 && layer2, `${half}/${side}: both original end layers are assembled`);
        const layer2ByLeaf = new Map(layer2.placements.map(placement => [placement.leafIndex, placement]));
        const centerX = (asset, placement) => new THREE.Vector3(...asset.bounds.min).add(new THREE.Vector3(...asset.bounds.max))
          .multiplyScalar(.5).applyMatrix4(new THREE.Matrix4().fromArray(placement.matrix)).x;
        for (const placement of layer1.placements) {
          const mate = layer2ByLeaf.get(placement.leafIndex);
          const layer1X = centerX(data.assets[pair.layer1], placement), layer2X = mate && centerX(data.assets[pair.layer2], mate);
          assert(mate && inward * (layer1X - layer2X) < -1e-5, `${half}/${side} leaf ${placement.leafIndex}: source layer1 center stays on the -inward side of layer2 center`);
        }
      }
    }
    assert.equal(layout.displays.length, 5, 'one UV source quad per same-kind run, not per block/face');
    assert.equal(layout.displays.reduce((sum, display) => sum + display.placements.length, 0), 7);
    assert(layout.displays.every(display => display.nativeWidth > 0 && display.sourceSpan.height === .4375));
    const span = FULL.shmetroP4TopFaceSpan(2, 3);
    assert.equal(span.width, 5.984375); assert.equal(span.height, .4375); assert.equal(span.topPadding, .46875);
    assert.equal(span.bottomPadding, .09375); assert.equal(span.sidePadding, .0078125); assert.equal(span.sourcePlaneX, .378125); assert.equal(span.sourceCenterY, .3125);
  }));

  results.push(test('single-segment fixed source is exercised by a separate physically valid opening layout', () => {
    const openings = [0, 2.7], context = makeContext(THREE, data, { openings, zMin: -2, zMax: 4.7 });
    const segments = fixedSegmentsFromOpenings(openings, -2, 4.7, .86);
    assert.equal(Number(segments[1].w.toFixed(2)), .98);
    context.fixedSegments = segments;
    const layout = FULL.shmetroP4FullLayout(context, data);
    assert(layout.entries.some(entry => entry.role === 'middle-fixed-bottom-single' && entry.assetId === data.psd.fixed.bottom.single), JSON.stringify({ segments, fixedEntries: layout.entries.filter(entry => entry.role.includes('fixed')).map(entry => [entry.role, entry.assetId, entry.placements.length]) }));
  }));

  results.push(test('inside/outside fitting reverses end source facing without crossing left/right source identity', () => {
    const inside = FULL.shmetroP4FullLayout(makeContext(THREE, data, { inward: 1 }), data);
    const outside = FULL.shmetroP4FullLayout(makeContext(THREE, data, { inward: -1 }), data);
    const id = data.psd.moving.end.bottom.left.layer1;
    const a = inside.entries.find(entry => entry.assetId === id).placements[0].matrix;
    const b = outside.entries.find(entry => entry.assetId === id).placements[0].matrix;
    assert(Math.sign(a[2]) !== Math.sign(b[2]), 'source face must reverse with actual platform side');
    for (const [layout, inward] of [[inside, 1], [outside, -1]]) for (const entry of layout.entries.filter(row => row.role.includes('end-moving'))) {
      const placement = entry.placements[0], side = placement.dir * inward > 0 ? 'left' : 'right';
      const half = entry.role.includes('-bottom-') ? 'bottom' : 'top', layer = entry.role.endsWith('layer1') ? 'layer1' : 'layer2';
      assert.equal(entry.assetId, data.psd.moving.end[half][side][layer], JSON.stringify({ inward, dir: placement.dir, half, side, layer, assetId: entry.assetId }));
    }
  }));

  results.push(test('source RMG canvas uses transparent ARGB, source station order, exact image sources and bounded aspect-preserving resolution', () => {
    const content = FULL.shmetroP4DisplayContent({ ...identityInput, route, travelDirection: -1, inward: 1 },
      { line, route, direction: -1, destination: '返程终点', arrowDirection: 3, platformName: '站台外侧' });
    const images = fixedImages(), canvas = SOURCE.shmetroP4SourceCanvas('destination', content, recordingCanvas,
      { nativeWidth: 1816, maxWidth: 1536, images, arrowDirection: 3 });
    const record = canvas.shmetroP4SourceRecord;
    assert.equal(canvas.width, 1536); assert.equal(canvas.height, Math.ceil(400 * 1536 / 1816));
    assert.equal(record.nativeWidth, 1816); assert.equal(record.nativeHeight, 400); assert.equal(record.background, 'transparent');
    assert.equal(record.resolutionAdaptation, 'uniform-downsample-native-coordinates'); assert.equal(record.nativeWidthFallback, false);
    assert.equal(record.sourceOrder, 'sourceStations'); assert.equal(record.direction.property, 3);
    assert.deepEqual(record.missingImages, []); assert.deepEqual(record.failedImages, []);
    assert(canvas.calls.some(call => call.name === 'clearRect')); assert(canvas.calls.some(call => call.name === 'scale'));
    assert(canvas.calls.some(call => call.name === 'drawImage')); assert(canvas.calls.some(call => call.name === 'fillText' && String(call.args[0]).includes('返程终点')));
    const native = SOURCE.shmetroP4SourceCanvas('railmap', content, recordingCanvas, { nativeWidth: 800, images, arrowDirection: 1 });
    assert.equal(native.width, 800); assert.equal(native.height, 400); assert.equal(native.shmetroP4SourceRecord.background, 'transparent');
  }));

  results.push(test('four-stop closed route highlights each live station for all source property states', () => {
    const A = { zh: '环线甲站', en: 'Ring A', transfer: [] }, B = { zh: '环线乙站', en: 'Ring B', transfer: [] };
    const C = { zh: '环线丙站', en: 'Ring C', transfer: [] }, D = { zh: '环线丁站', en: 'Ring D', transfer: [] };
    const loop = { id: 'four-stop-loop', loop: true, serviceVariantId: 'std', stations: [A, B, C, D, A] };
    for (let stationIndex = 0; stationIndex < 4; stationIndex++) for (let property = 0; property < 4; property++) {
      const station = loop.stations[stationIndex];
      const content = FULL.shmetroP4DisplayContent({ line, route: loop, station, stationIndex, travelDirection: 1, inward: 1 },
        { line, route: loop, direction: 1, destination: '环线终点', arrowDirection: property });
      const canvas = SOURCE.shmetroP4SourceCanvas('railmap', content, recordingCanvas,
        { nativeWidth: 1200, maxWidth: 1536, images: fixedImages(), arrowDirection: property });
      const record = canvas.shmetroP4SourceRecord, visual = content.sourceStations.slice();
      if (property <= 1) visual.reverse(); visual.pop();
      const expectedLive = visual.findIndex(stop => stop.current);
      assert.equal(record.liveLoopHighlightIndex, expectedLive, station.zh + '/property=' + property);
      assert(canvas.calls.some(call => call.name === 'fillText' && call.args[0] === station.zh && call.fillStyle === '#ff0000'), station.zh + ' must be the red current stop/property=' + property);
      assert.equal(content.sourceStations.map(stop => stop.zh).join('/'), '环线甲站/环线乙站/环线丙站/环线丁站/环线甲站');
      assert.equal(record.direction.property, property);
      if (record.sourceLoopHighlightIndex !== record.liveLoopHighlightIndex) assert.equal(record.loopHighlightAdaptation, 'live-current-identity-after-loop-closure');
    }
  }));

  results.push(test('full-source manager animates intermediate states, preserves lock close, updates live text and reaches zero-write plateau', () => {
    const context = makeContext(THREE, data), layout = FULL.shmetroP4FullLayout(context, data), manager = FULL.createShmetroP4FullHeight(context);
    assert.equal(manager.record.status, 'assembled'); assert.equal(manager.record.schema, 3); assert.equal(manager.record.panelMode, 'full-source');
    assert.equal(manager.record.renderer, data.psd.renderer); assert.equal(context.legacyObjects[0].visible, false);
    assert(context.legacyHeaderObjects.every(object => context.legacyObjects.includes(object)), 'header fallback objects are owned by the same legacy set');
    assert.equal(context.legacyHeaderObjects[0].visible, false); assert.equal(context.legacyLightObjects[0].visible, true);
    assert.equal(context.legacyObjects[2].visible, false); assert.equal(manager.record.renderAdaptation.lights.available, false);
    assert.equal(manager.record.layout.reduce((sum, row) => sum + row.count, 0), 62);
    assert.equal(manager.record.displays.length, layout.displays.length);
    assert.equal(manager.record.displayImages.pending, 0); assert.deepEqual(manager.record.displayImages.errors, []);
    assert.equal(Object.keys(manager.record.displayAdaptations).length, layout.displays.length);
    assert(manager.record.layout.every(row => !('matrix' in row) && !('placements' in row)), 'inspect record must not duplicate matrices');
    assert.equal(manager.record.dynamic.station, '当前站');
    const endEntry = layout.entries.find(entry => entry.role === 'end-moving-bottom-layer2' && entry.assetId === data.psd.moving.end.bottom.left.layer2);
    assert(endEntry);
    const root = manager.assemblies.find(item => item.userData.shmetroP4.panel === endEntry.role && item.userData.shmetroP4.sourceAssetId === endEntry.assetId);
    const mesh = root.children.find(item => item.isInstancedMesh), matrixAt = t => { const m = new THREE.Matrix4(); mesh.getMatrixAt(0, m); return m.elements[14] - endEntry.placements[0].matrix[14]; };
    const assertSphereCoverage = t => {
      for (const instanceRoot of manager.assemblies) instanceRoot.traverse(mesh => {
        if (!mesh.isInstancedMesh) return;
        assert.equal(mesh.frustumCulled, true, 'full-source assemblies keep real conservative culling');
        assert(mesh.boundingSphere && Number.isFinite(mesh.boundingSphere.radius));
        const position = mesh.geometry.getAttribute('position'), matrix = new THREE.Matrix4();
        for (let instance = 0; instance < mesh.count; instance++) {
          mesh.getMatrixAt(instance, matrix);
          for (let vertex = 0; vertex < position.count; vertex++) {
            const point = new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(matrix);
            assert(point.distanceTo(mesh.boundingSphere.center) <= mesh.boundingSphere.radius + 1e-5, JSON.stringify({ t, instance, vertex, point: point.toArray(), sphere: { center: mesh.boundingSphere.center.toArray(), radius: mesh.boundingSphere.radius } }));
          }
        }
      });
    };
    for (const t of [0, .25, .5, .75, 1]) { manager.setOpen(t); const actual = matrixAt(t), expected = endEntry.placements[0].dir * .72 * .5 * t; assert(Math.abs(actual - expected) < 1e-6, JSON.stringify({ t, actual, expected, placement: endEntry.placements[0] })); assertSphereCoverage(t); }
    const openHalf = matrixAt(.5), routeLive = { id: 'live-route-destination', serviceVariantId: 'destination', stations: [start, current, next] };
    manager.setService({ line, route: routeLive, direction: -1, destination: '返程终点', arrowDirection: 3, platformName: '站台外侧' });
    assert.equal(manager.record.dynamic.destination, '返程终点'); assert.equal(manager.record.dynamic.direction, -1);
    assert.equal(manager.record.dynamic.platformName, '站台外侧'); assert.equal(manager.record.dynamic.arrowDirection, 3);
    assert(context.displayEvents.some(event => event.kind === 'destination' && event.calls.some(call => call.name === 'fillText' && String(call.args[0]).includes('返程终点'))));
    assert(context.displayEvents.some(event => event.kind === 'railmap' && event.calls.some(call => call.name === 'fillText' && String(call.args[0]).includes('当前站'))));
    assert(context.displayEvents.every(event => event.record.background === 'transparent' && event.record.missingImages.length === 0));
    manager.setOpen(.5); const half = matrixAt(.5); assert(Math.abs(half - endEntry.placements[0].dir * .72 * .5 * .5) < 1e-6);
    manager.setLocked(true, 'train-moving'); manager.setOpen(1); assert(Math.abs(matrixAt(1) - half) < 1e-6);
    manager.setOpen(0); assert(Math.abs(matrixAt(0)) < 1e-6, 'closing remains possible while locked');
    manager.setOpen(.3); assert(Math.abs(matrixAt(.3)) < 1e-6, 'lock refuses reopening');
    manager.setLocked(false); manager.setOpen(1); assert(Math.abs(matrixAt(1) - endEntry.placements[0].dir * .72 * .5) < 1e-6);
    const meshes = []; for (const instanceRoot of manager.assemblies) instanceRoot.traverse(item => { if (item.isInstancedMesh) meshes.push({ mesh: item, writes: item.userData.matrixWrites, version: item.instanceMatrix.version }); });
    for (let i = 0; i < 50; i++) manager.setOpen(1);
    for (const item of meshes) { assert.equal(item.mesh.userData.matrixWrites, item.writes); assert.equal(item.mesh.instanceMatrix.version, item.version); }
  }));

  results.push(test('removed full-source groups unsubscribe pending image redraw callbacks and failed decodes restore legacy PSD', () => {
    const pendingData = sourceData();
    const images = [];
    const context = makeContext(THREE, pendingData, { displayImages: undefined, createImage: () => { const image = { complete: false, width: 0, height: 0, naturalWidth: 0, naturalHeight: 0 }; images.push(image); return image; } });
    const manager = FULL.createShmetroP4FullHeight(context);
    assert.equal(images.length, SOURCE.SHMETRO_P4_SOURCE_RMG_SPEC.images.length); assert.equal(manager.record.displayImages.pending, images.length);
    const draws = context.displayEvents.length;
    for (const root of manager.assemblies) root.removeFromParent();
    for (const image of images) { image.complete = true; image.width = image.height = image.naturalWidth = image.naturalHeight = 64; image.onload(); }
    assert.equal(manager.record.displayImages.pending, 0); assert.equal(manager.record.displayImages.version, images.length);
    assert.equal(context.displayEvents.length, draws, 'late image completion after teardown must not redraw a dead station');
    FULL.clearShmetroP4DisplayImages(pendingData);

    const brokenData = sourceData(), failedImages = [];
    const broken = makeContext(THREE, brokenData, { displayImages: undefined, createImage: () => { const image = { complete: false, width: 0, height: 0, naturalWidth: 0, naturalHeight: 0 }; failedImages.push(image); return image; } });
    const fallback = FULL.createShmetroP4FullHeight(broken);
    failedImages[0].onerror();
    for (const image of failedImages.slice(1)) { image.complete = true; image.width = image.height = image.naturalWidth = image.naturalHeight = 64; image.onload(); }
    assert.equal(fallback.record.status, 'fallback'); assert.match(fallback.record.fallbackReason, /source-image-decode-failed/);
    assert(broken.legacyObjects[0].visible); assert(fallback.assemblies.every(root => !root.visible));
    FULL.clearShmetroP4DisplayImages(brokenData);
  }));

  results.push(test('real full-height lamps use static source matrices and switch only the active state by door openness', () => {
    const lampData = { ...data, assets: { ...data.assets }, psd: { ...data.psd, assetIds: data.psd.assetIds.slice(), lights: { available: true, assets: { left: {}, right: {} } } } };
    for (const side of ['left', 'right']) for (const state of ['off', 'on']) {
      const id = 'test-light-' + side + '-' + state, base = data.assets.psd_glass_bottom_single;
      lampData.assets[id] = { ...base, status: 'adapted', mount: { ...base.mount, referenceBounds: base.bounds } };
      lampData.psd.assetIds.push(id); lampData.psd.lights.assets[side][state] = id;
    }
    const context = makeContext(THREE, lampData), layout = FULL.shmetroP4FullLayout(context, lampData);
    const lightEntries = layout.entries.filter(entry => entry.role.startsWith('light-'));
    assert.equal(lightEntries.length, 4); assert(lightEntries.every(entry => !entry.moving));
    const manager = FULL.createShmetroP4FullHeight(context);
    const rootState = state => manager.assemblies.find(root => root.userData.shmetroP4.panel === state);
    const off = rootState('light-off-left'), on = rootState('light-on-left');
    assert(off && on); assert.equal(manager.record.lightState, 'off'); assert.equal(off.visible, true); assert.equal(on.visible, false);
    const matrices = root => { const out = []; root.traverse(mesh => { if (mesh.isInstancedMesh) for (let i = 0; i < mesh.count; i++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); out.push(m.toArray()); } }); return out; };
    const offBase = matrices(off), onBase = matrices(on);
    manager.setOpen(.4); assert.equal(manager.record.lightState, 'on'); assert.equal(off.visible, false); assert.equal(on.visible, true);
    assert.deepEqual(matrices(off), offBase, 'light transform follows the copied fixed base, not door travel');
    assert.deepEqual(matrices(on), onBase, 'on/off source lamp matrices remain static');
    manager.setOpen(0); assert.equal(manager.record.lightState, 'off'); assert.equal(off.visible, true); assert.equal(on.visible, false);
  }));

  results.push(test('missing top asset keeps only owned legacy header/light and records the limitation', () => {
    const noHeader = { ...data, assets: { ...data.assets, [data.psd.header.assetId]: undefined }, psd: { ...data.psd, header: { assetId: 'missing-header' }, assetIds: data.psd.assetIds.filter(id => id !== data.psd.header.assetId) } };
    const context = makeContext(THREE, noHeader), layout = FULL.shmetroP4FullLayout(context, noHeader);
    assert.equal(layout.retainedHeader, true); assert.equal(layout.retainedLights, true);
    const manager = FULL.createShmetroP4FullHeight(context);
    assert.equal(manager.record.status, 'assembled'); assert.equal(context.legacyHeaderObjects[0].visible, true);
    assert.equal(context.legacyLightObjects[0].visible, true); assert.equal(context.legacyObjects[0].visible, false);
    assert.equal(manager.record.renderAdaptation.header, 'existing-header-base: external-MTR-model-unavailable');
    assert.equal(manager.record.renderAdaptation.lights.available, false);
  }));

  results.push(test('layout/assembly/display failures restore all legacy geometry and its previous visibility', () => {
    const noHeader = { ...data, assets: { ...data.assets, [data.psd.header.assetId]: undefined }, psd: { ...data.psd, header: { assetId: 'missing-header' }, assetIds: data.psd.assetIds.filter(id => id !== data.psd.header.assetId) } };
    const noFallback = makeContext(THREE, noHeader, { legacyHeaderObjects: [], legacyLightObjects: [] });
    const retained = FULL.createShmetroP4FullHeight(noFallback);
    assert.equal(retained.record.status, 'retained-existing'); assert(noFallback.legacyObjects[0].visible); assert.equal(noFallback.legacyObjects[2].visible, false);
    const assembly = makeContext(THREE, data); assembly.failAsset = data.psd.assetIds[1];
    const fallback = FULL.createShmetroP4FullHeight(assembly);
    assert.equal(fallback.record.status, 'fallback'); assert(assembly.legacyObjects[0].visible); assert(assembly.legacyObjects[1].visible);
    assert.equal(assembly.legacyObjects[2].visible, false); assert(fallback.assemblies.every(root => !root.visible));
    const display = makeContext(THREE, data, { failDisplay: true });
    const drawFallback = FULL.createShmetroP4FullHeight(display);
    assert.equal(drawFallback.record.status, 'fallback'); assert.match(drawFallback.record.fallbackReason, /full-height-display-failed/);
    assert(display.legacyObjects[0].visible); assert(drawFallback.assemblies.every(root => !root.visible));
    display.failDisplay = false;
    assert.equal(drawFallback.setService({ line, route, direction: -1, destination: '恢复终点' }), true, 'a later successful live service redraw recovers without another door-state change');
    assert.equal(drawFallback.record.status, 'assembled'); assert.equal(drawFallback.record.fallbackReason, null);
    assert(drawFallback.assemblies.some(root => root.visible), 'source roots are made visible immediately on successful recovery');
    assert.equal(display.legacyObjects[0].visible, false); assert.equal(display.legacyObjects[1].visible, false);
    assert.equal(display.legacyObjects[4].visible, true, 'the separately retained legacy signal remains owned and visible');
  }));

  results.push(test('retained full-height profile cannot override eligible legacy candidates', () => {
    const context = makeContext(THREE, data);
    context.profile.fullHeight = { status: 'retained-existing', fallbackReason: 'full-height-source-unavailable' };
    const manager = FULL.createShmetroP4FullHeight(context);
    assert.equal(manager.record.status, 'retained-existing'); assert.equal(manager.record.fallbackReason, 'full-height-source-unavailable');
    assert(context.legacyObjects[0].visible); assert.equal(manager.assemblies.length, 0);
  }));

  const failed = results.filter(row => !row.passed);
  console.log(JSON.stringify({ passed: failed.length === 0, tests: results.length, passedTests: results.length - failed.length, failures: failed }, null, 2));
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });

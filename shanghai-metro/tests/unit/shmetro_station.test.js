'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { SHMETRO_DATA } = require('../../parts/33_shmetro_data');
const { createShmetroAssetLibrary } = require('../../parts/34_shmetro_assets');
const { resolveStationAssets, resolveP2StationAssets, resolveP4StationAssets, SHMETRO_P4_CATEGORIES } = require('../../parts/35_shmetro_profiles');
const P4 = require('../../parts/38_shmetro_psd');
const { fitShmetroAsset } = require('../../parts/36_shmetro_station');

(async () => {
  const THREE = await import('three');
  const BufferGeometryUtils = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
  let pass = 0;
  const test = (name, run) => { run(); pass++; };
  const profile = (line, extra = {}) => resolveP2StationAssets({ line: { lineNo: line, id: 'L' + line }, station: '样本站', ...extra }, { data: SHMETRO_DATA });
  test('P1 defaults remain opt-in while P2 explicitly enables its three categories', () => {
    assert(Object.values(resolveStationAssets({ line: '1', station: '样本站' }).assets).every(item => item.status === 'retained-existing'));
    const p = profile('1'); assert.equal(p.phase, 'P2');
    for (const category of ['tvm', 'signage', 'surfaces']) assert.equal(p.assets[category].status, 'imported');
    for (const category of ['gate', 'security', 'psd']) assert.equal(p.assets[category].status, 'retained-existing');
  });
  test('all 532 real line-station identities receive valid P2 configurations', () => {
    const { buildNetworkBaseline } = require('../../scripts/shmetro-network');
    const baseline = buildNetworkBaseline(), types = new Map(baseline.stationTypes.map(item => [item.id, item]));
    let visited = 0;
    for (const pair of baseline.stations) {
      const type = types.get(pair.stationTypeIds[0]);
      const line = pair.lineNo === '3/4' ? { id: 'L34', lineNo: '3', badge: '3/4' } : { lineNo: pair.lineNo };
      const p = resolveP2StationAssets({ line, station: { zh: pair.name, halfPsd: type.halfPsd }, templateId: type.templateId }, { data: SHMETRO_DATA });
      assert.equal(p.stationKey, pair.lineNo + ':' + pair.name);
      for (const category of ['tvm', 'signage', 'surfaces']) { assert.equal(p.assets[category].status, 'imported'); assert(SHMETRO_DATA.assets[p.assets[category].sourceAssetId]); }
      visited++;
    }
    assert.equal(visited, 532);
  });
  test('five source line styles and project generic style are explicit', () => {
    for (const line of ['1', '2', '3', '4', '9']) assert.equal(profile(line).assets.tvm.sourceAssetId, 'tvm_line' + line);
    for (const line of ['5', '16', '41', '51', 'CF']) { const p = profile(line); assert.equal(p.assets.tvm.sourceAssetId, 'tvm_line2'); assert.equal(p.artRule, 'project-generic-line2-shell'); assert.equal(p.lineNo, line); }
  });
  test('shared 3/4 platform retains per-service identity and source style', () => {
    for (const lineNo of ['3', '4']) {
      const service = { routeId: 'shared-' + lineNo, lineNo, variantId: 'std', direction: -1 };
      const p = profile('3', { line: { id: 'L34', lineNo: '3', badge: '3/4' }, service });
      assert.deepEqual(p.lineNos, ['3', '4']); assert.deepEqual(p.service, service); assert.equal(p.assets.tvm.sourceAssetId, 'tvm_line' + lineNo);
    }
  });
  test('overrides and category disable retain inspectable reasons', () => {
    const input = { line: '1', station: '样本站' };
    const missing = resolveP2StationAssets(input, { data: SHMETRO_DATA, rules: { defaults: { tvm: '__missing__' } } });
    assert.equal(missing.assets.tvm.candidateAssetId, '__missing__'); assert.equal(missing.assets.tvm.fallbackReason, 'asset-unavailable');
    const disabled = resolveP2StationAssets(input, { data: SHMETRO_DATA, disabledCategories: ['tvm', 'signage', 'surfaces'] });
    for (const category of ['tvm', 'signage', 'surfaces']) assert.equal(disabled.assets[category].fallbackReason, 'phase-disabled');
  });
  test('every real TVM vertex stays inside original collision envelope at every facing', () => {
    for (const line of ['1', '2', '3', '4', '9']) for (const rotY of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const asset = SHMETRO_DATA.assets['tvm_line' + line], anchor = { x: 2.1, y: 1.06, z: -34.2 };
      const fitted = fitShmetroAsset(asset, anchor, [.42, 1.84, .72], rotY + Math.PI / 2, true);
      const matrix = new THREE.Matrix4().fromArray(fitted.matrix);
      const forward = new THREE.Vector3(-1, 0, 0).transformDirection(matrix);
      assert(forward.distanceTo(new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY))) < 1e-10);
      const worldBox = new THREE.Box3();
      for (const batch of asset.batches) for (let i = 0; i < batch.positions.length; i += 3) worldBox.expandByPoint(new THREE.Vector3(...batch.positions.slice(i, i + 3)).applyMatrix4(matrix));
      const hx = Math.abs(Math.cos(rotY)) * .38 + Math.abs(Math.sin(rotY)) * .24;
      const hz = Math.abs(Math.sin(rotY)) * .38 + Math.abs(Math.cos(rotY)) * .24;
      assert(worldBox.min.x >= anchor.x - hx - 1e-7 && worldBox.max.x <= anchor.x + hx + 1e-7);
      assert(worldBox.min.z >= anchor.z - hz - 1e-7 && worldBox.max.z <= anchor.z + hz + 1e-7);
      assert(Math.abs(worldBox.min.y - anchor.y) < 1e-7 && worldBox.max.y <= anchor.y + 1.84 + 1e-7);
    }
  });
  test('fit rejects bad dimensions or missing source bounds', () => {
    assert.throws(() => fitShmetroAsset({}, { x: 0, y: 0, z: 0 }, [1, 1, 1]));
    assert.throws(() => fitShmetroAsset(SHMETRO_DATA.assets.tvm_line1, { x: 0, y: 0, z: 0 }, [0, 1, 1]));
  });
  const makeLibrary = () => {
    const callbacks = new Map();
    const lib = createShmetroAssetLibrary(SHMETRO_DATA, THREE, { loadTexture: (source, ok, fail) => {
      const id = Object.keys(SHMETRO_DATA.textures).find(key => SHMETRO_DATA.textures[key] === source);
      callbacks.set(id, { ok, fail }); return new THREE.Texture({ width: source.width, height: source.height });
    } });
    return { lib, callbacks };
  };
  test('complete affine matrices preserve sheared dynamic face instances and dispose once', () => {
    const { lib } = makeLibrary(); const asset = SHMETRO_DATA.assets.sign_shell;
    const fit = fitShmetroAsset(asset, { x: 0, y: 4.65, z: -60 }, [4.12, 1.06, .14]);
    const m = asset.mount.dynamicFaces.front;
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...m.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...m.rotation)), new THREE.Vector3(m.width, m.height, 1));
    const full = new THREE.Matrix4().fromArray(fit.matrix).multiply(local);
    const group = lib.assemble('sign_shell', [{ matrix: fit.matrix }]);
    const face = lib.setDynamicFace(group, 'station', { width: 512, height: 128 }, { placements: [{ matrix: full.toArray() }, { matrix: full.toArray() }], contentKey: 'current-data' });
    assert(face.isInstancedMesh && face.count === 2 && face.userData.noMerge === true);
    const actual = new THREE.Matrix4(); face.getMatrixAt(0, actual);
    full.elements.forEach((n, i) => assert(Math.abs(actual.elements[i] - n) < 1e-5));
    let disposed = 0; for (const resource of [face, face.geometry, face.material, face.material.map]) resource.addEventListener('dispose', () => disposed++);
    lib.release(group); lib.release(group); assert.equal(disposed, 4); assert.equal(lib.getStatus().dynamicFaces, 0); lib.clearCache();
  });
  test('matrix input rejects NaN, projective and reflected placements before decode', () => {
    const { lib } = makeLibrary();
    for (const change of [[3, .1], [7, 1], [11, .01], [15, 2], [0, NaN], [0, -1]]) {
      const matrix = new THREE.Matrix4().toArray(); matrix[change[0]] = change[1];
      const group = lib.assemble('sign_shell', [{ matrix }]); assert.equal(group.userData.shmetro.status, 'fallback'); lib.release(group);
    }
    assert.equal(lib.getStatus().decodeCount, 0); lib.clearCache();
  });
  test('wall/floor UV follows metres and shares tinted static materials', () => {
    const { lib } = makeLibrary(); const old = new THREE.MeshStandardMaterial({ color: '#9ea3a5' });
    const original = new THREE.BoxGeometry(1, 1, 1), mesh = new THREE.Mesh(original, old), second = new THREE.Mesh(original, old);
    const a = lib.applySurface('floor', [{ mesh, size: [7.6, 1.52, 200] }]);
    const b = lib.applySurface('floor', [{ mesh: second, size: [7.6, 1.52, 200] }]);
    assert.equal(a.userData.shmetro.status, 'assembled'); assert.equal(mesh.material, second.material);
    assert.notEqual(mesh.geometry, original); assert.equal(mesh.material.map.wrapS, THREE.RepeatWrapping);
    const uv = mesh.geometry.attributes.uv; assert(Math.max(...Array.from(uv.array).map(Math.abs)) >= 100);
    assert.equal(mesh.material.name, 'shmetro:' + SHMETRO_DATA.surfaces.floor.materialId);
    assert.equal(lib.clearCache().reason, 'active-assemblies'); lib.release(a); lib.release(b);
    assert.equal(mesh.material, old); assert.equal(mesh.geometry, original); assert.equal(lib.clearCache().cleared, true);
    original.dispose(); old.dispose();
  });
  test('asynchronous texture failure restores actual old geometry and material exactly once', () => {
    const { lib, callbacks } = makeLibrary();
    const geometry = new THREE.PlaneGeometry(1, 1), material = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(geometry, material);
    const group = lib.applySurface('wall', [{ mesh, size: [200, 8, 1] }]); let disposed = 0;
    mesh.geometry.addEventListener('dispose', () => disposed++);
    const callback = callbacks.get(SHMETRO_DATA.surfaces.wall.textureId); callback.fail(); callback.fail();
    assert.equal(group.userData.shmetro.status, 'fallback'); assert.equal(mesh.geometry, geometry); assert.equal(mesh.material, material);
    assert.equal(disposed, 1); lib.release(group); assert.equal(disposed, 1); lib.clearCache(); geometry.dispose(); material.dispose();
  });
  test('synchronous texture failure never installs a surface after fallback', () => {
    const lib = createShmetroAssetLibrary(SHMETRO_DATA, THREE, { loadTexture: (_source, _ok, fail) => { fail(); return new THREE.Texture(); } });
    const geometry = new THREE.BoxGeometry(1, 1, 1), material = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(geometry, material);
    const group = lib.applySurface('floor', [{ mesh, size: [8, 1, 180] }]);
    assert.equal(group.userData.shmetro.status, 'fallback'); assert.equal(mesh.geometry, geometry); assert.equal(mesh.material, material);
    lib.release(group); lib.clearCache(); geometry.dispose(); material.dispose();
  });
  test('merged surfaces transfer original UV/material ownership and retain fallback', () => {
    const { lib, callbacks } = makeLibrary(), root = new THREE.Group();
    const original = new THREE.BoxGeometry(1, 1, 1), material = new THREE.MeshStandardMaterial({ color: '#dddddd' });
    const meshes = [new THREE.Mesh(original, material), new THREE.Mesh(original, material)];
    meshes[0].scale.set(10, 1, 80); meshes[1].scale.set(10, 1, 80); meshes[1].position.z = 90; root.add(...meshes);
    const assembly = lib.applySurface('floor', meshes.map(mesh => ({ mesh, size: [10, 1, 80] }))); root.add(assembly);
    const source = fs.readFileSync(path.resolve(__dirname, '../../parts/42_stations.js'), 'utf8');
    const context = { THREE, BufferGeometryUtils, shmetroSurfaceOriginal: mesh => lib.surfaceOriginal(mesh), shmetroRebindSurfaceMeshes: (...args) => lib.rebindSurfaceMeshes(...args) };
    vm.runInNewContext(source.slice(source.indexOf('function normStationGeo(')), context);
    context.mergeStationBoxes(root, false);
    const merged = root.children.find(mesh => mesh.isMesh); assert(merged && !meshes.includes(merged)); assert.equal(root.children.filter(mesh => mesh.isMesh).length, 1);
    assert(merged.userData.shmetroSurface); const meterGeometry = merged.geometry; let disposed = 0; meterGeometry.addEventListener('dispose', () => disposed++);
    callbacks.get(SHMETRO_DATA.surfaces.floor.textureId).fail();
    assert.equal(merged.material, material); assert.notEqual(merged.geometry, meterGeometry);
    assert(Math.max(...merged.geometry.attributes.uv.array) <= 1); assert.equal(disposed, 1);
    assert.equal(lib.clearCache().cleared, false); lib.release(assembly); assert.equal(disposed, 1); lib.clearCache();
    merged.geometry.dispose(); original.dispose(); material.dispose();
  });
  test('adjacent fractional floor segments and rotated walls use continuous station-local UV', () => {
    for (const kind of ['floor', 'wall']) {
      const { lib } = makeLibrary(), root = new THREE.Group(); root.position.set(157, 8, -283); root.rotation.y = .71;
      const original = kind === 'floor' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.PlaneGeometry(1, 1);
      const material = new THREE.MeshStandardMaterial(), meshes = [new THREE.Mesh(original, material), new THREE.Mesh(original, material)];
      const size = kind === 'floor' ? [1.3, .14, 4.7] : [1.3, 3, 1];
      for (let j = 0; j < meshes.length; j++) {
        const mesh = meshes[j]; mesh.scale.set(...size);
        if (kind === 'floor') mesh.position.set(j * 1.3, 1.06, .7);
        else { mesh.position.set(9.9, 2.5, j * 1.3); mesh.rotation.y = Math.PI / 2; }
      }
      root.add(...meshes); const assembly = lib.applySurface(kind, meshes.map(mesh => ({ mesh, size })), { root }); root.add(assembly);
      let sharedEdges = 0; const coordinates = new Map();
      for (const mesh of meshes) {
        mesh.updateMatrix(); const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, uv = mesh.geometry.attributes.uv;
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
        for (let i = 0; i < p.count; i++) {
          const point = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
          const normal = new THREE.Vector3().fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix);
          const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
          const u = ax > ay && ax > az ? point.z : point.x, v = ay > ax && ay > az ? point.z : point.y;
          assert(Math.abs(uv.getX(i) - u) < 1e-5 && Math.abs(uv.getY(i) - v) < 1e-5);
          const key = [...point.toArray(), ...normal.toArray()].map(value => value.toFixed(5)).join(':');
          if (coordinates.has(key)) { const previous = coordinates.get(key); assert(Math.abs(previous[0] - uv.getX(i)) < 1e-5); assert(Math.abs(previous[1] - uv.getY(i)) < 1e-5); sharedEdges++; }
          coordinates.set(key, [uv.getX(i), uv.getY(i)]);
        }
      }
      assert(sharedEdges >= 2, kind + ' must include real common edge vertices');
      lib.release(assembly); lib.clearCache(); original.dispose(); material.dispose();
    }
  });
  test('station-owned source materials and textures release once after success, async fallback and disable', () => {
    for (const mode of ['assembled', 'async-fallback', 'disabled']) {
      const { lib, callbacks } = makeLibrary(), root = new THREE.Group(), cache = new Map();
      const shared = new THREE.MeshStandardMaterial();
      const context = {
        THREE, SHMETRO_DATA, TEX_CACHE: cache, module: { exports: {} }, Map, Set, ArrayBuffer,
        resolveP2StationAssets: (input, options) => resolveP2StationAssets(input, { ...options, data: SHMETRO_DATA }),
        shmetroAssemble: (...args) => lib.assemble(...args), shmetroRelease: value => lib.release(value),
        shmetroSetDynamicFace: (...args) => lib.setDynamicFace(...args), shmetroApplySurface: (...args) => lib.applySurface(...args),
        releaseShmetroAssemblies: target => lib.releaseUnder(target),
        sharedRenderRoots: () => [cache, shared, lib.sharedResources()],
        mergeStationBoxes: () => {},
        MAT: { darkMetal: shared }, RBOX: (w, h, d) => new THREE.BoxGeometry(w, h, d),
        pmesh: (parent, geometry, material, x, y, z) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); parent.add(mesh); return mesh; },
        pplane: (parent, w, h, material, x, y, z, rotationY) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); mesh.position.set(x, y, z); mesh.rotation.y = rotationY; parent.add(mesh); return mesh; }
      };
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../parts/69_resources.js'), 'utf8'), context);
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../parts/36_shmetro_station.js'), 'utf8'), context);
      if (mode === 'disabled') context.setShmetroP2Options({ disabledCategories: ['signage'] });
      const line = { id: 'L1', lineNo: '1', badge: '1', name: '1号线' }, station = { zh: '样本站', en: 'Sample' };
      const p2 = context.createShmetroStationP2({ group: root, route: { id: 'stable-route', stations: [station, { zh: '终点' }] }, line, station, index: 0, templateId: 'underground_colonnade', direction: '终点', service: { routeId: 'stable-route', variantId: 'std', direction: 1 } });
      const texture = kind => p2.privateTexture(kind, displayLine => { const tex = new THREE.CanvasTexture({ width: 512, height: 128 }); cache.set(kind + ':' + displayLine.id, tex); return tex; });
      const signTexture = texture('station'), diagramTexture = texture('diagram');
      const signMaterial = new THREE.MeshStandardMaterial({ map: signTexture }), diagramMaterial = new THREE.MeshStandardMaterial({ map: diagramTexture });
      p2.addSign({ kind: 'station', x: 0, y: 4.65, z: 28, width: 4, height: .96, bodyW: 4.12, bodyH: 1.06, depth: .14, material: signMaterial });
      p2.addSign({ kind: 'diagram', x: 0, y: 4.08, z: -6, width: 5.4, height: .84, bodyW: 5.54, bodyH: .94, depth: .14, material: diagramMaterial });
      root.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), signMaterial)); // exterior also owns the same station source
      const original = new THREE.BoxGeometry(1, 1, 1), floor = new THREE.Mesh(original, shared), wall = new THREE.Mesh(original, shared); root.add(floor, wall);
      p2.captureSurface('floor', floor, [8, 1, 180]); p2.captureSurface('wall', wall, [1, 8, 188]);
      const counts = [0, 0, 0, 0], watched = [signMaterial, diagramMaterial, signTexture, diagramTexture];
      watched.forEach((resource, i) => resource.addEventListener('dispose', () => counts[i]++));
      p2.finish(); assert.equal(p2.record.signage.status, mode === 'disabled' ? 'fallback' : 'assembled');
      if (mode === 'async-fallback') {
        const textureId = SHMETRO_DATA.assets.sign_shell.batches.map(batch => SHMETRO_DATA.materials[batch.material].texture).find(Boolean);
        callbacks.get(textureId).fail(); callbacks.get(textureId).fail(); assert.equal(p2.record.signage.status, 'fallback'); assert.deepEqual(counts, [0, 0, 0, 0]);
      }
      const snapshot = context.inspectShmetroStation({ group: root }); assert.equal(snapshot.identity.service.routeId, 'stable-route'); assert.equal(snapshot.signage.dynamic[0].direction, '终点');
      context.disposeSceneResources(root, context.sharedRenderRoots());
      assert.deepEqual(counts, mode === 'disabled' ? [1, 1, 0, 0] : [1, 1, 1, 1]);
      assert.equal(lib.getStatus().activeGroups, 0); assert.equal(lib.getStatus().dynamicFaces, 0); assert.equal(lib.clearCache().cleared, true);
      for (const tex of cache.values()) tex.dispose(); shared.dispose();
    }
  });
  test('pavilion stair arrivals use the native level classifier and floor clamp', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../parts/73_flow.js'), 'utf8');
    const levelStart = source.indexOf('function walkLevelAt('), levelEnd = source.indexOf('function walkLocalOf(', levelStart);
    const clampStart = source.indexOf('function clampConcourseWalk('), clampEnd = source.indexOf('function walkFacilityInteract(', clampStart);
    assert(levelStart >= 0 && levelEnd > levelStart && clampStart >= 0 && clampEnd > clampStart);
    const context = { clamp: (value, min, max) => Math.max(min, Math.min(max, value)) };
    vm.runInNewContext(source.slice(levelStart, levelEnd) + source.slice(clampStart, clampEnd), context);
    const nav = { areas: [{ y: 2.24, xMin: -2.35, xMax: 2.35, zMin: 4, zMax: 12 }], solids: [] };
    const arrival = { x: 2, y: 3.76, z: 8 };
    assert.equal(context.walkLevelAt(nav, arrival), 'concourse');
    assert.equal(context.walkLevelAt(nav, { ...arrival, y: nav.areas[0].y + 2.01 }), 'platform');
    assert.equal(context.walkLevelAt(nav, { ...arrival, x: 3 }), 'platform');
    const eye = { ...arrival, y: arrival.y + 1.7 };
    context.clampConcourseWalk({}, eye, nav);
    assert(Math.abs(eye.y - (nav.areas[0].y + 1.7)) < 1e-10);
    assert.equal(eye.x, arrival.x); assert.equal(eye.z, arrival.z);
  });
  test('platform reachability starts at native enterWalk even without vertical transport', () => {
    const flow = fs.readFileSync(path.resolve(__dirname, '../../parts/73_flow.js'), 'utf8');
    const start = flow.indexOf('function walkPlatformSpawnLocal('), end = flow.indexOf('function toggleWalk(', start);
    assert(start >= 0 && end > start);
    const inspector = require('../lib/shmetro-p2').inspectP2RouteInPage.toString();
    const helpersStart = inspector.indexOf('  function onPlatform('), helpersEnd = inspector.indexOf('\n  try {\n    for (let index', helpersStart);
    assert(helpersStart >= 0 && helpersEnd > helpersStart);
    for (const topology of ['island', 'side', 'double_island']) for (const direction of [1, -1]) {
      const frame = { pos: new THREE.Vector3(12, 3, -8), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), tan: new THREE.Vector3(0, 0, 1) };
      const station = { topology, frame }, G = {};
      const so = { station, topology, platHalf: 35, platHalfW: 4, sidePsdX: 7.38, outerCx: 9.32,
        nav: { platformY: 1.06, areas: [], escalators: [], lift: null, solids: [] }, obstacles: [] };
      const clamp = () => {
        const p = G.walk.pos.clone().sub(frame.pos);
        p.z = Math.max(-34, Math.min(34, p.z)); p.y = so.nav.platformY + 1.7;
        G.walk.pos.copy(frame.pos).add(p);
      };
      const noop = () => {};
      const S = { stationObjs: [so], playerDirection: () => direction, playerStopPos: () => 0, clampWalk: clamp };
      const context = { THREE, S, G, routeStations: [station], path: { stations: [station] }, PLAT_HALF: 4,
        playerDirection: S.playerDirection, stationObjFor: () => so, setManualLever: noop, train: {},
        hideTransferPanel: noop, hideTakeoverPanel: noop, refreshPassengerConnection: () => true,
        updatePisDisplays: noop, updateCamera: noop, updateStationCulling: noop, updateHUD: noop };
      vm.createContext(context);
      vm.runInContext(flow.slice(start, end) + inspector.slice(helpersStart, helpersEnd), context);
      S.walkPlatformSpawnLocal = context.walkPlatformSpawnLocal;
      for (const zLand of [undefined, 0, -12]) {
        const p = context.walkPlatformSpawnLocal(station, so, direction, zLand);
        assert.equal(p.x, -(topology === 'island' ? 3 : 9.32) * direction);
        assert.equal(p.y, 2.76); assert.equal(p.z, zLand ?? 60 * direction);
      }
      assert.equal(context.walkPlatformSpawnLocal(station, { platHalfW: 2, outerCx: 8 }, direction).x, -(topology === 'island' ? 1.25 : 8) * direction);
      context.enterWalk(0); clamp();
      const expected = G.walk.pos.clone().sub(frame.pos); expected.y -= 1.7;
      const roots = context.roots(so, 'platform', 1.06);
      assert.equal(roots.length, 1, topology + '/' + direction + ': facility-free station needs its real walk entry');
      assert(Math.hypot(roots[0].x - expected.x, roots[0].y - expected.y, roots[0].z - expected.z) < 1e-9);
      const reachable = context.reachable(so, 'platform', 1.06);
      assert(Number.isFinite(reachable({ x: expected.x, z: 10 * direction })), 'Open native route must remain reachable');
      so.obstacles = [{ x0: -12, x1: 12, z0: -1, z1: 1 }];
      assert.equal(context.reachable(so, 'platform', 1.06)({ x: expected.x, z: -10 * direction }), null, 'Native seed must not bypass a complete collision barrier');
      assert.equal(context.roots(so, 'platform', 9).length, 0, 'Native seed must not leak onto a different floor');
      const wallZ = expected.z - direction;
      so.obstacles = [{ x0: -12, x1: 12, z0: wallZ - .1, z1: wallZ + .1 }];
      assert.equal(context.reachable(so, 'platform', 1.06)({ x: expected.x, z: 10 * direction }), null, 'Native entry must not jump across a nearby collision barrier');
      so.obstacles = [{ x0: expected.x - 2, x1: expected.x + 2, z0: expected.z - 2, z1: expected.z + 2 }];
      assert.equal(context.roots(so, 'platform', 1.06).length, 0, 'Blocked native entry must not become an arbitrary empty-space seed');
      assert.equal(context.reachable(so, 'platform', 1.06)({ x: expected.x, z: 10 * direction }), null);
    }
  });
  test('P4 resolver covers all 532 configurations and classifies full/half/APM/double-island doors', () => {
    const { buildNetworkBaseline } = require('../../scripts/shmetro-network');
    const baseline = buildNetworkBaseline(); let visited = 0, full = 0, retained = 0;
    for (const pair of baseline.stations) {
      const type = new Map(baseline.stationTypes.map(item => [item.id, item])).get(pair.stationTypeIds[0]);
      const line = pair.lineNo === '3/4' ? { id: 'L34', lineNo: '3', badge: '3/4' } : { lineNo: pair.lineNo };
      const p = resolveP4StationAssets({ line, station: { zh: pair.name, halfPsd: !!type.halfPsd }, templateId: type.templateId }, { data: SHMETRO_DATA });
      const isApm = pair.lineNo === '41';
      if (isApm) {
        for (const key of SHMETRO_P4_CATEGORIES) assert.equal(p.assets[key].status, 'retained-existing');
        retained++;
      } else if (type.halfPsd) {
        /* Half-height doors now take the erailing lower panel; they never get an upper panel. */
        assert.equal(p.assets.bottomPanel.status, 'candidate');
        assert.equal(p.assets.bottomPanel.panelMode, 'half-single');
        assert.equal(p.assets.topPanel.status, 'retained-existing');
        assert.equal(p.assets.topPanel.fallbackReason, 'half-height-source-has-no-upper-panel');
        retained++;
      } else {
        for (const key of SHMETRO_P4_CATEGORIES) assert.equal(p.assets[key].status, 'candidate');
        full++;
      }
      visited++;
    }
    assert.equal(visited, 532); assert(full > 0 && retained > 0);
  });
  test('P4 panel resolver covers APM, half-height, maglev, suburban, double-island and explicit disable', () => {
    assert.deepEqual(SHMETRO_P4_CATEGORIES, ['bottomPanel', 'topPanel']);
    for (const input of [
      { line: { lineNo: '41', apm: true }, station: { zh: 'APM站', halfPsd: true }, templateId: 'side' },
      { line: { lineNo: 'CF', maglev: true }, station: { zh: '磁浮站' }, templateId: 'elevated_cantilever' },
      { line: { lineNo: '51' }, station: { zh: '市域站' }, templateId: 'island' },
      { line: { lineNo: '1' }, station: { zh: '双岛站' }, templateId: 'double_island_passing' }
    ]) {
      const p = resolveP4StationAssets(input, { data: SHMETRO_DATA });
      assert.equal(p.phase, 'P4'); assert.equal(p.specialVehicle || null, input.line.apm ? 'apm' : input.line.maglev ? 'maglev' : input.line.lineNo === '51' ? 'suburban' : null);
      if (input.line.apm) {
        for (const key of SHMETRO_P4_CATEGORIES) {
          assert.equal(p.assets[key].status, 'retained-existing');
          assert.equal(p.assets[key].fallbackReason, 'apm-source-not-adapted');
        }
      } else if (input.station.halfPsd) {
        assert.equal(p.assets.bottomPanel.status, 'candidate');
        assert(SHMETRO_DATA.assets[p.assets.bottomPanel.sourceAssetId]);
        assert.equal(p.assets.bottomPanel.panelMode, 'half-single');
        assert.equal(p.assets.topPanel.status, 'retained-existing');
        assert.equal(p.assets.topPanel.fallbackReason, 'half-height-source-has-no-upper-panel');
      } else {
        for (const key of SHMETRO_P4_CATEGORIES) {
          assert.equal(p.assets[key].status, 'candidate');
          assert(SHMETRO_DATA.assets[p.assets[key].sourceAssetId]);
        }
      }
    }
    const disabled = resolveP4StationAssets({ line: '1', station: { zh: '禁用站', halfPsd: true } }, { data: SHMETRO_DATA, disabledCategories: ['topPanel'] });
    assert.equal(disabled.assets.bottomPanel.status, 'candidate');
    assert.equal(disabled.assets.topPanel.status, 'retained-existing');
    assert.equal(disabled.assets.topPanel.fallbackReason, 'half-height-source-has-no-upper-panel');
    const disabledBottom = resolveP4StationAssets({ line: '1', station: { zh: '禁用站', halfPsd: true } }, { data: SHMETRO_DATA, disabledCategories: ['bottomPanel'] });
    assert.equal(disabledBottom.assets.bottomPanel.status, 'retained-existing');
    assert.equal(disabledBottom.assets.bottomPanel.fallbackReason, 'phase-disabled');
    /* Half-height keeps its own source pair and never borrows the full-height panels. */
    assert.deepEqual(disabledBottom.assets.bottomPanel.candidateAssetId, 'psd_erailing_bottom_left');
    assert.deepEqual(resolveP4StationAssets({ line: '1', station: { zh: '全高站' } }, { data: SHMETRO_DATA }).assets.bottomPanel.candidateAssetId, 'psd_glass_bottom_single');
    const unsupported = resolveP4StationAssets({ line: '1', station: '回退站' }, { data: SHMETRO_DATA, rules: { defaults: { bottomPanel: '__missing__' } } });
    assert.equal(unsupported.assets.bottomPanel.status, 'retained-existing'); assert.equal(unsupported.assets.bottomPanel.fallbackReason, 'unsupported-panel-source');
  });
  test('P4 source panel transforms match each PSD half, inward side and open-leaf direction', () => {
    for (const [height, leafW, inward] of [[1.48, .84, 1], [1.48, .94, -1], [2, .84, -1], [2, .94, 1]]) {
      for (const panel of SHMETRO_P4_CATEGORIES) {
        const asset = SHMETRO_DATA.assets[panel === 'topPanel' ? 'psd_glass_top_single' : 'psd_glass_bottom_single'];
        const settings = { leafX: inward * 7.38, baseY: 1.06, height, leafW, leafDepth: .065, openDist: .82, inward };
        const leaves = [{ z: -4, dir: -1 }, { z: 4, dir: 1 }];
        const closed = P4.shmetroP4PanelMatrices(asset, leaves, settings, panel, 0);
        const opened = P4.shmetroP4PanelMatrices(asset, leaves, settings, panel, 1);
        assert.equal(closed.length, 2); assert.equal(opened.length, 2);
        for (let i = 0; i < 2; i++) {
          const a = new THREE.Matrix4().fromArray(closed[i]), b = new THREE.Matrix4().fromArray(opened[i]);
          assert(Math.abs((b.elements[14] - a.elements[14]) - leaves[i].dir * .82) < 1e-6);
          const front = new THREE.Vector3(1, 0, 0).transformDirection(a);
          assert(front.distanceTo(new THREE.Vector3(inward, 0, 0)) < 1e-6, 'source face must face the platform side');
          const box = new THREE.Box3();
          for (const batch of asset.batches) for (let k = 0; k < batch.positions.length; k += 3) box.expandByPoint(new THREE.Vector3(...batch.positions.slice(k, k + 3)).applyMatrix4(a));
          assert(Math.abs((box.max.y - box.min.y) - (height - .08) / 2) < 1e-6);
          assert(Math.abs((box.max.z - box.min.z) - leafW) < 1e-6);
        }
      }
    }
  });
  test('P4 source panels follow the original door controller and restore legacy geometry on texture failure', () => {
    const { lib, callbacks } = makeLibrary(), parent = new THREE.Group();
    const legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy);
    const input = { THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
      line: { id: 'L1', lineNo: '1' }, station: { zh: '样本站' }, templateId: 'underground_vault', platformSide: 'island',
      leaves: [{ z: -0.42, dir: -1 }, { z: 0.42, dir: 1 }], leafX: 3.7, leafW: .84, leafDepth: .065, height: 2, baseY: 1.06, openDist: .72, inward: 1 };
    const door = P4.createShmetroP4DoorPanels(input);
    assert.equal(door.record.status, 'assembled'); assert.equal(legacy.visible, false); assert.equal(door.assemblies.length, 2);
    for (const root of door.assemblies) {
      const mesh = root.children.find(item => item.isInstancedMesh); assert(mesh && mesh.count === input.leaves.length);
      const before = [0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; });
      door.setOpen(1);
      const after = [0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; });
      assert(Math.abs(after[0] - before[0] + .72) < 1e-6); assert(Math.abs(after[1] - before[1] - .72) < 1e-6);
      door.setOpen(0);
    }
    assert.equal(legacy.visible, false);
    const topAsset = SHMETRO_DATA.assets.psd_glass_top_single;
    const textureId = topAsset.batches.map(batch => SHMETRO_DATA.materials[batch.material].texture).find(Boolean);
    assert(callbacks.has(textureId), 'Source texture must be owned by the shared library'); callbacks.get(textureId).fail();
    assert.equal(door.record.status, 'fallback'); assert.equal(legacy.visible, true); assert(door.assemblies.every(root => !root.visible));
    for (const root of door.assemblies) lib.release(root);
    lib.clearCache();
  });
  test('P4 half-height assembly uses the erailing left/right pair per moving leaf', () => {
    const { lib } = makeLibrary(), parent = new THREE.Group();
    const legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy);
    const input = { THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
      line: { id: 'L1', lineNo: '1' }, station: { zh: '半高站', halfPsd: true }, templateId: 'elevated_canopy', platformSide: 'side',
      leaves: [{ z: -0.42, dir: -1 }, { z: 0.42, dir: 1 }], leafX: 3.7, leafW: .84, leafDepth: .065, height: 1.48, baseY: 1.06, openDist: .72, inward: 1 };
    const door = P4.createShmetroP4DoorPanels(input);
    assert.equal(door.record.status, 'assembled');
    assert.equal(door.record.panelMode, 'half-single');
    assert.equal(door.assemblies.length, 2, 'one assembly per mirrored source leaf');
    assert.equal(door.assemblies[0].userData.shmetroP4.side, 'left');
    assert.equal(door.assemblies[1].userData.shmetroP4.side, 'right');
    assert.deepEqual(door.assemblies.map(root => root.userData.shmetroP4.sourceAssetId), ['psd_erailing_bottom_left', 'psd_erailing_bottom_right']);
    for (const root of door.assemblies) {
      const mesh = root.children.find(item => item.isInstancedMesh);
      assert.equal(mesh.count, 1, 'each mirrored panel batch owns exactly one moving leaf');
      const before = new THREE.Matrix4(); mesh.getMatrixAt(0, before);
      door.setOpen(1);
      const opened = new THREE.Matrix4(); mesh.getMatrixAt(0, opened);
      assert(Math.abs(Math.abs(opened.elements[14] - before.elements[14]) - .72) < 1e-6);
      const box = new THREE.Box3();
      for (const batch of (root.userData.shmetroP4.side === 'left' ? SHMETRO_DATA.assets.psd_erailing_bottom_left : SHMETRO_DATA.assets.psd_erailing_bottom_right).batches) {
        for (let k = 0; k < batch.positions.length; k += 3) box.expandByPoint(new THREE.Vector3(...batch.positions.slice(k, k + 3)).applyMatrix4(opened));
      }
      assert(Math.abs((box.max.y - box.min.y) - 1.42) < 1e-6, 'half-height panel spans the whole 1.48 m leaf');
      door.setOpen(0);
    }
    assert.equal(legacy.visible, false);
    for (const root of door.assemblies) lib.release(root);
    lib.clearCache();
  });
  test('P4 half-height never resolves the full-height upper panel or a vertical split', () => {
    const half = resolveP4StationAssets({ line: '1', station: { zh: '半高站', halfPsd: true }, templateId: 'elevated_canopy' }, { data: SHMETRO_DATA });
    assert.equal(half.assets.bottomPanel.panelMode, 'half-single');
    assert.deepEqual(half.assets.bottomPanel.pair, { left: 'psd_erailing_bottom_left', right: 'psd_erailing_bottom_right' });
    assert.equal(half.assets.topPanel.status, 'retained-existing');
    assert.equal(half.assets.bottomPanel.candidateAssetId, 'psd_erailing_bottom_left');
    assert.equal(half.assets.topPanel.candidateAssetId, null);
    assert.throws(() => P4.shmetroP4PanelMatrices(SHMETRO_DATA.assets.psd_erailing_bottom_left, [{ z: 0, dir: 1 }],
      { leafX: 3.7, baseY: 1.06, height: 1.48, leafW: .84, leafDepth: .065, openDist: .72, inward: 1, panelMode: 'half-single' }, 'topPanel', 0), /half-single-has-no-upper-panel/);
  });
  test('P4 door lock blocks opening, still allows closing and never moves the door positions', () => {
    const { lib } = makeLibrary(), parent = new THREE.Group();
    const legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy);
    const leaves = [{ z: -0.42, dir: -1 }, { z: 0.42, dir: 1 }];
    const door = P4.createShmetroP4DoorPanels({ THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
      line: { id: 'L1', lineNo: '1' }, station: { zh: '样本站' }, templateId: 'underground_vault', platformSide: 'island',
      leaves, leafX: 3.7, leafW: .84, leafDepth: .065, height: 2, baseY: 1.06, openDist: .72, inward: 1 });
    const mesh = door.assemblies[0].children.find(item => item.isInstancedMesh);
    const closedZ = [0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; });
    assert.equal(door.setLocked(true, 'interlock-occupied'), true);
    assert.equal(door.record.status, 'locked'); assert.equal(door.record.locked, true); assert.equal(door.record.lockReason, 'interlock-occupied');
    door.setOpen(1);
    const lockedZ = [0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; });
    assert.deepEqual(lockedZ, closedZ, 'a locked door must not slide open');
    door.setOpen(0); assert.deepEqual([0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; }), closedZ);
    assert.equal(door.setLocked(false), false);
    door.setOpen(1);
    const openedZ = [0, 1].map(index => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m.elements[14]; });
    assert(Math.abs(openedZ[0] - closedZ[0] + .72) < 1e-6 && Math.abs(openedZ[1] - closedZ[1] - .72) < 1e-6, 'unlock restores the original door travel');
    assert.deepEqual(leaves, [{ z: -0.42, dir: -1 }, { z: 0.42, dir: 1 }], 'lock never rewrites doorOffsetsOf openings');
    for (const root of door.assemblies) lib.release(root);
    lib.clearCache();
  });
  test('P4 door overrides only retarget the fit and reject out-of-range values', () => {
    const input = { line: { lineNo: '1' }, station: { zh: '覆盖站' }, templateId: 'underground_vault' };
    const base = P4.shmetroP4DoorOverride(input, { doorOverrides: {} });
    assert.equal(base.selectedBy, 'none'); assert.deepEqual(base.values, {});
    const scoped = P4.shmetroP4DoorOverride(input, { doorOverrides: { defaults: { default: { leafW: .9 } }, lines: { 1: { leafW: .95, openDist: .8 } }, stations: { '1:覆盖站': { openDist: .9 } } } });
    assert.equal(scoped.selectedBy, 'station');
    assert.deepEqual(scoped.values, { leafW: .95, openDist: .9 }, 'last matching layer wins per field');
    assert.throws(() => P4.setShmetroP4Options({ doorOverrides: { lines: { 1: { leafW: 5 } } } }), /invalid-p4-door-override:leafW/);
    assert.throws(() => P4.setShmetroP4Options({ doorOverrides: { lines: { 1: { panelMode: 'stretch' } } } }), /invalid-p4-door-override:panelMode/);
    P4.setShmetroP4Options({ enabled: true, disabledCategories: [], rules: {}, doorOverrides: {}, locked: false });
    assert.equal(P4.getShmetroP4Options().locked, false);
  });
  test('P4 dynamic interlock follows live door authorization and locks every PSD side', () => {
    assert.deepEqual(P4.shmetroP4InterlockState({ doorEnable: true, speed: 0, stopStatus: 'aligned' }), { locked: false, moving: false, reason: null });
    assert.deepEqual(P4.shmetroP4InterlockState({ doorEnable: false, speed: 0, stopStatus: 'short' }), { locked: true, moving: false, reason: 'short' });
    assert.deepEqual(P4.shmetroP4InterlockState({ doorEnable: true, speed: 0.21, stopStatus: 'run' }), { locked: true, moving: true, reason: 'train-moving' });
    const calls = [], station = { psdL: { setLocked: (...args) => calls.push(['L', ...args]) }, psdR: { setLocked: (...args) => calls.push(['R', ...args]) }, psdLOuter: null, psdROuter: { setLocked: (...args) => calls.push(['OR', ...args]) } };
    assert.deepEqual(P4.setShmetroP4DoorLock(station, true, 'short'), { changed: 3, locked: true, reason: 'short' });
    assert.deepEqual(calls, [['L', true, 'short'], ['R', true, 'short'], ['OR', true, 'short']]);
    P4.setShmetroP4DoorLock(station, false);
    assert.deepEqual(calls.slice(3), [['L', false, undefined], ['R', false, undefined], ['OR', false, undefined]]);
  });
  test('P4 covers every authoritative doorOffsetsOf opening and preserves both slide directions', () => {
    const root = path.resolve(__dirname, '../../..');
    const materialSource = fs.readFileSync(path.resolve(__dirname, '../../parts/30_materials.js'), 'utf8');
    const start = materialSource.indexOf('function doorOffsetsOf('), end = materialSource.indexOf('/* 车窗沿车长的排布', start);
    assert(start >= 0 && end > start, 'extract the production doorOffsetsOf implementation');
    const context = { lineConsistSpec: line => line.spec || null };
    vm.createContext(context); vm.runInContext(materialSource.slice(start, end) + '\nthis.__doorOffsetsOf = doorOffsetsOf;', context);
    const doorOffsetsOf = context.__doorOffsetsOf;
    const cases = [
      [{ id: 'L41', spec: { apm: true, carLen: 12.6 } }, [-3.1, 3.1]],
      [{ id: 'L3', spec: { carLen: 19.4 } }, [-6.5, -2.2, 2.2, 6.5]],
      [{ id: 'L16', model: 'L16' }, [-8.125, 0, 8.125]],
      [{ id: 'F51', model: 'CRH3A' }, [-8.08, 0, 8.08]],
      [{ id: 'CF', spec: { carLen: 24.5 } }, [-6.8, 6.8]],
      [{ id: 'L11', model: 'L11' }, [-9.3, -4.65, 0, 4.65, 9.3]],
      [{ id: 'L15', doors: 5 }, [-9.5, -4.75, 0, 4.75, 9.5]],
      [{ id: 'L1', doors: 3 }, [-7.6, 0, 7.6]],
      [{ id: 'L2', doors: 4 }, [-7.6, -2.6, 2.6, 7.6]]
    ];
    const full = SHMETRO_DATA.assets.psd_glass_bottom_single;
    const left = SHMETRO_DATA.assets.psd_erailing_bottom_left, right = SHMETRO_DATA.assets.psd_erailing_bottom_right;
    for (const [line, expected] of cases) {
      const openings = Array.from(doorOffsetsOf(line)); assert.deepEqual(openings, expected, line.id + ' door offset source');
      const leaves = openings.flatMap(z => [{ z: z - .42, dir: -1 }, { z: z + .42, dir: 1 }]);
      const common = { leafX: 3.7, baseY: 1.06, height: 2, leafW: .84, leafDepth: .065, openDist: .72, inward: 1 };
      const closed = P4.shmetroP4PanelMatrices(full, leaves, common, 'bottomPanel', 0);
      const opened = P4.shmetroP4PanelMatrices(full, leaves, common, 'bottomPanel', 1);
      assert.equal(closed.length, openings.length * 2, line.id + ' full-height panel coverage');
      for (let i = 0; i < leaves.length; i++) assert(Math.abs(opened[i][14] - closed[i][14] - leaves[i].dir * .72) < 1e-6, line.id + ' full-height slide direction');
      const halfSettings = { ...common, height: 1.48, panelMode: 'half-single' };
      const leftLeaves = leaves.filter(leaf => leaf.dir < 0), rightLeaves = leaves.filter(leaf => leaf.dir > 0);
      const halfLeftClosed = P4.shmetroP4PanelMatrices(left, leftLeaves, halfSettings, 'bottomPanel', 0);
      const halfRightClosed = P4.shmetroP4PanelMatrices(right, rightLeaves, halfSettings, 'bottomPanel', 0);
      const halfLeft = P4.shmetroP4PanelMatrices(left, leftLeaves, halfSettings, 'bottomPanel', 1);
      const halfRight = P4.shmetroP4PanelMatrices(right, rightLeaves, halfSettings, 'bottomPanel', 1);
      assert.equal(halfLeft.length + halfRight.length, openings.length * 2, line.id + ' half-height mirrored-source coverage');
      for (let i = 0; i < leftLeaves.length; i++) assert(Math.abs(halfLeft[i][14] - halfLeftClosed[i][14] + .72) < 1e-6, line.id + ' left source moves toward negative Z');
      for (let i = 0; i < rightLeaves.length; i++) assert(Math.abs(halfRight[i][14] - halfRightClosed[i][14] - .72) < 1e-6, line.id + ' right source moves toward positive Z');
    }
  });
  test('P4 stable poses skip matrix writes while retaining lock, batch and texture failure checks', () => {
    for (const half of [false, true]) for (const inward of [-1, 1]) {
      const { lib, callbacks } = makeLibrary(), parent = new THREE.Group();
      const legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy);
      const door = P4.createShmetroP4DoorPanels({ THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
        line: { lineNo: '1' }, station: { zh: '稳定开度站', halfPsd: half }, templateId: half ? 'elevated_canopy' : 'underground_vault',
        leaves: [{ z: -.42, dir: -1 }, { z: .42, dir: 1 }], leafX: 3.7, leafW: .84, leafDepth: .065, height: half ? 1.48 : 2, baseY: 1.06, openDist: .72, inward });
      const meshes = []; for (const root of door.assemblies) root.traverse(mesh => { if (mesh.isInstancedMesh) meshes.push(mesh); });
      const originals = meshes.map(mesh => mesh.setMatrixAt), expected = meshes.reduce((n, mesh) => n + mesh.count, 0);
      let writes = 0;
      meshes.forEach((mesh, i) => { mesh.setMatrixAt = function(...args) { writes++; return originals[i].apply(this, args); }; });
      try {
        const versions = meshes.map(mesh => mesh.instanceMatrix.version);
        for (let i = 0; i < 200; i++) assert.equal(door.setOpen(0), true);
        assert.equal(writes, 0, 'unchanged closed poses must not rebuild or rewrite any source instance matrix');
        assert.deepEqual(meshes.map(mesh => mesh.instanceMatrix.version), versions, 'stable source buffers must not request uploads');
        door.setLocked(true, 'stable-pose-test');
        for (let i = 0; i < 200; i++) assert.equal(door.setOpen(1), true);
        assert.equal(writes, 0, 'rejected opening requests must keep the same cached locked pose');
        assert.equal(door.record.status, 'locked');
        door.setLocked(false); assert.equal(door.setOpen(.5), true); assert.equal(writes, expected);
        for (let i = 0; i < 200; i++) assert.equal(door.setOpen(.5), true);
        assert.equal(writes, expected, 'a moving pose is applied once and then remains stable');
        const count = meshes[0].count; meshes[0].count = count + 1;
        assert.equal(door.setOpen(.5), false, 'same-pose caching must still reject a damaged instance batch');
        assert.equal(legacy.visible, true); meshes[0].count = count;
        assert.equal(door.setOpen(.5), true); assert.equal(writes, expected * 2, 'recovery must refresh matrices after a failed update');
        assert.equal(door.setOpen(NaN), false); assert.equal(legacy.visible, true);
        assert.equal(door.setOpen(.5), true); assert.equal(writes, expected * 3, 'invalid-state recovery must not reuse invalidated buffers');
        const asset = SHMETRO_DATA.assets[half ? 'psd_erailing_bottom_left' : 'psd_glass_top_single'];
        const textureId = asset.batches.map(batch => SHMETRO_DATA.materials[batch.material].texture).find(Boolean);
        assert(callbacks.has(textureId)); callbacks.get(textureId).fail();
        const beforeFailureCall = writes;
        assert.equal(door.setOpen(.5), false, 'asynchronous texture failure is checked even at the cached opening');
        assert.equal(door.record.status, 'fallback'); assert.equal(legacy.visible, true); assert(door.assemblies.every(root => !root.visible));
        assert.equal(writes, beforeFailureCall);
      } finally {
        meshes.forEach((mesh, i) => { mesh.setMatrixAt = originals[i]; });
        for (const root of door.assemblies) lib.release(root); lib.clearCache();
      }
    }
  });
  test('production player interlock leaves opposite AI doors free and releases previous target', () => {
    const { lib } = makeLibrary(), parents = [], doors = [];
    const makeDoor = () => {
      const parent = new THREE.Group(), legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy); parents.push(parent);
      const door = P4.createShmetroP4DoorPanels({ THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
        line: { lineNo: '1' }, station: { zh: '联锁站' }, templateId: 'underground_vault',
        leaves: [{ z: -.42, dir: -1 }, { z: .42, dir: 1 }], leafX: 3.7, leafW: .84, leafDepth: .065, height: 2, baseY: 1.06, openDist: .72, inward: 1 });
      const psd = { leafMesh: legacy, p4Panels: door, setLocked: (...args) => door.setLocked(...args), setOpen: t => door.setOpen(t) };
      doors.push(psd); return psd;
    };
    const first = { psdL: makeDoor(), psdR: makeDoor(), s: 100, station: {} }, second = { psdL: makeDoor(), psdR: makeDoor(), s: 300, station: {} };
    for (const so of [first, second]) so.psdFor = lat => lat > 0 ? so.psdR : so.psdL;
    const G = { targetIdx: 0, v: .4, doorEnable: false, stopState: 'stop', stopStatus: 'short', doorsOpen: false, doorT: 0 };
    const ai = { state: 'dwell', s: 100, dir: 1, doorT: 1, train: { lateral: 5.72 }, len: 138.55 };
    const context = { G, train: { setDoorT: t => { G.observedTrainDoorT = t; } }, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
      stationObjs: [first, second], aiTrains: [ai], stationObjFor: i => [first, second][i],
      playerPlatformPsd: () => [first, second][G.targetIdx].psdL, trainEffectiveLat: tr => tr.lateral,
      shmetroP4InterlockState: P4.shmetroP4InterlockState, setShmetroP4DoorLock: P4.setShmetroP4DoorLock,
      syncShmetroP4PlayerDoorLock: P4.syncShmetroP4PlayerDoorLock };
    const physicsSource = fs.readFileSync(path.resolve(__dirname, '../../parts/72_physics.js'), 'utf8');
    const begin = physicsSource.indexOf('function stepPhysicsDoorsAndDriveHud('), end = physicsSource.indexOf('  G._crowdStatusT = (G._crowdStatusT || 0) + dt;', begin);
    assert(begin >= 0 && end > begin); vm.runInNewContext(physicsSource.slice(begin, end) + '\n}', context);
    const hudSource = fs.readFileSync(path.resolve(__dirname, '../../parts/74_hud.js'), 'utf8');
    const aiBegin = hudSource.indexOf('function updateAiPsd()'), aiEnd = hudSource.indexOf('function drawSpeedDial(', aiBegin);
    assert(aiBegin >= 0 && aiEnd > aiBegin); vm.runInNewContext(hudSource.slice(aiBegin, aiEnd), context);
    try {
      const start = new THREE.Matrix4(), closed = {};
      for (const key of ['psdL', 'psdR']) { first[key].p4Panels.assemblies[0].children.find(o => o.isInstancedMesh).getMatrixAt(0, start); closed[key] = start.elements[14]; }
      context.stepPhysicsDoorsAndDriveHud(); context.updateAiPsd();
      assert.equal(first.psdL.p4Panels.record.locked, true, 'unauthorized player side remains locked');
      assert.equal(first.psdR.p4Panels.record.locked, false, 'player authorization must not lock the opposite AI platform');
      assert.equal(first.psdR.p4Panels.record.status, 'assembled');
      const mesh = first.psdR.p4Panels.assemblies[0].children.find(o => o.isInstancedMesh), open = new THREE.Matrix4(); mesh.getMatrixAt(0, open);
      assert(Math.abs(open.elements[14] - closed.psdR + .72) < 1e-6, 'actual AI writer opens the opposite source leaf by its original travel');
      G.targetIdx = 1; context.stepPhysicsDoorsAndDriveHud();
      assert.equal(first.psdL.p4Panels.record.locked, false, 'changing target releases the previous player lock');
      assert.equal(second.psdL.p4Panels.record.locked, true); assert.equal(second.psdR.p4Panels.record.locked, false);
      ai.train.lateral = -5.72; context.updateAiPsd();
      const previous = first.psdL.p4Panels.assemblies[0].children.find(o => o.isInstancedMesh); previous.getMatrixAt(0, open);
      assert(Math.abs(open.elements[14] - closed.psdL + .72) < 1e-6, 'AI can later open the former player platform by its original travel');
      G.targetIdx = 0; G.stopState = 'run'; G.v = 8; G.doorT = .5; first.psdL.setOpen(0);
      context.stepPhysicsDoorsAndDriveHud(.1);
      previous.getMatrixAt(0, open);
      assert(Math.abs(open.elements[14] - closed.psdL) < 1e-6, 'finishing train-door animation must not write the future target PSD');
      assert(G.observedTrainDoorT > 0 && G.observedTrainDoorT < .5, 'the train door itself continues its original closing animation');
      context.updateAiPsd();
      assert.equal(G.targetIdx, 0, 'approach retains the same future target');
      assert.equal(first.psdL.p4Panels.record.locked, false, 'a future target is not an occupied player platform');
      previous.getMatrixAt(0, open);
      assert(Math.abs(open.elements[14] - closed.psdL + .72) < 1e-6, 'same-track leading AI opens at the unchanged future player target');
      G.targetIdx = 1; G.stopState = 'dwell'; G.v = 0; G.doorT = 0; context.stepPhysicsDoorsAndDriveHud();
      const resourcesSource = fs.readFileSync(path.resolve(__dirname, '../../parts/69_resources.js'), 'utf8');
      const disposeContext = { releaseShmetroP4PlayerDoorLock: P4.releaseShmetroP4PlayerDoorLock };
      vm.runInNewContext(resourcesSource, disposeContext);
      disposeContext.disposeSceneResources(new THREE.Group());
      assert.equal(second.psdL.p4Panels.record.locked, true, 'unrelated disposal must not release a live player lock');
      disposeContext.disposeSceneResources(second.psdL.leafMesh.parent, [second.psdL.leafMesh.geometry, second.psdL.leafMesh.material, ...lib.sharedResources()]);
      assert.equal(second.psdL.p4Panels.record.locked, false, 'scene teardown releases the owned lock and its group reference');
    } finally {
      if (P4.releaseShmetroP4PlayerDoorLock) P4.releaseShmetroP4PlayerDoorLock();
      for (const psd of doors) for (const root of psd.p4Panels.assemblies) lib.release(root);
      lib.clearCache();
    }
  });
  test('production 72/74 service writers follow actual occupied side and track without future-target broadcasts', () => {
    const { lib } = makeLibrary(), doors = [], serviceWrites = [];
    let bridge = null;
    const makeDoor = name => {
      const parent = new THREE.Group(), legacy = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); parent.add(legacy);
      const manager = P4.createShmetroP4DoorPanels({ THREE, data: SHMETRO_DATA, library: lib, parent, baseMesh: legacy,
        line: { lineNo: '1' }, station: { zh: '服务桥站' }, templateId: 'underground_vault',
        leaves: [{ z: -.42, dir: -1 }, { z: .42, dir: 1 }], leafX: 3.7, leafW: .84, leafDepth: .065, height: 2, baseY: 1.06, openDist: .72, inward: 1 });
      // Record the full-height service port at the manager boundary; use real P4 locks and leaf matrices.
      // Only the extracted production bridges below may call this port, never the test body itself.
      manager.setService = service => { serviceWrites.push({ name, bridge, service }); return true; };
      const psd = { leafMesh: legacy, p4Panels: manager, setLocked: (...args) => manager.setLocked(...args),
        setOpen: t => manager.setOpen(t), setService: service => manager.setService(service) };
      doors.push(psd); return psd;
    };
    const makeStation = (name, s) => {
      const so = { s, station: { zh: name } };
      for (const key of ['psdL', 'psdR', 'psdLOuter', 'psdROuter']) so[key] = makeDoor(name + ':' + key);
      so.psdFor = lat => lat < -8 ? so.psdLOuter : lat > 8 ? so.psdROuter : lat > 0 ? so.psdR : so.psdL;
      return so;
    };
    const first = makeStation('first', 100), second = makeStation('second', 300), stations = [first, second];
    const playerLine = { lineNo: '1' }, playerDest = { zh: '玩家终点', en: 'Player terminal' };
    const playerRoute = { id: 'player-route', serviceVariantId: 'player-variant', stations: [{ zh: '服务桥站', stopS: 100 }, { zh: '服务桥次站', stopS: 300 }] };
    const aiLine = { lineNo: '9' }, aiRoute = { id: 'opposite-ai-route', serviceVariantId: 'opposite-variant' }, aiDest = { zh: '反向AI终点' };
    const sameLine = { lineNo: '16' }, sameRoute = { id: 'same-track-ai-route', serviceVariantId: 'same-variant' }, sameDest = { zh: '同轨AI终点' };
    const oppositeAi = { state: 'dwell', s: 100 - 138.55, dir: -1, len: 138.55, doorT: 1, train: { lateral: 5.72 }, line: aiLine, path: aiRoute, dest: aiDest };
    const sameAi = { state: 'dwell', s: 100, dir: 1, len: 138.55, doorT: 1, train: { lateral: -5.72 }, line: sameLine, path: sameRoute, dest: sameDest };
    const G = { targetIdx: 0, dir: 1, stopState: 'run', v: 8, doorEnable: false, stopStatus: 'short', doorsOpen: false, doorT: .5 };
    const context = { G, line: playerLine, path: playerRoute,
      train: { lateral: -5.72, destination: playerDest, setDoorT: t => { G.observedTrainDoorT = t; } },
      clamp: (value, lo, hi) => Math.max(lo, Math.min(hi, value)), stationObjs: stations, stationObjFor: i => stations[i],
      aiTrains: [oppositeAi, sameAi], trainEffectiveLat: tr => tr.lateral,
      shmetroP4InterlockState: P4.shmetroP4InterlockState, syncShmetroP4PlayerDoorLock: P4.syncShmetroP4PlayerDoorLock };
    const physics = fs.readFileSync(path.resolve(__dirname, '../../parts/72_physics.js'), 'utf8');
    const selectBegin = physics.indexOf('function playerPlatformPsd('), selectEnd = physics.indexOf('function refreshCrowdStatus(', selectBegin);
    const playerBegin = physics.indexOf('function stepPhysicsDoorsAndDriveHud('), playerEnd = physics.indexOf('  G._crowdStatusT = (G._crowdStatusT || 0) + dt;', playerBegin);
    assert(selectBegin >= 0 && selectEnd > selectBegin && playerBegin >= 0 && playerEnd > playerBegin);
    vm.runInNewContext(physics.slice(selectBegin, selectEnd) + physics.slice(playerBegin, playerEnd) + '\n}', context);
    const hud = fs.readFileSync(path.resolve(__dirname, '../../parts/74_hud.js'), 'utf8');
    const aiBegin = hud.indexOf('function updateAiPsd()'), aiEnd = hud.indexOf('function drawSpeedDial(', aiBegin);
    assert(aiBegin >= 0 && aiEnd > aiBegin); vm.runInNewContext(hud.slice(aiBegin, aiEnd), context);
    const playerStep = () => { bridge = '72-player'; try { context.stepPhysicsDoorsAndDriveHud(.1); } finally { bridge = null; } };
    const aiStep = () => { bridge = '74-ai'; try { context.updateAiPsd(); } finally { bridge = null; } };
    const assertService = (write, name, writer, line, route, direction, destination) => {
      assert(write, writer + ' must reach manager.setService instead of skipping typeof');
      assert.equal(write.name, name); assert.equal(write.bridge, writer);
      assert.equal(write.service.line, line); assert.equal(write.service.route, route);
      assert.equal(write.service.direction, direction); assert.equal(write.service.destination, destination);
    };
    const assertLockedOnly = owned => {
      for (const psd of doors) assert.equal(psd.p4Panels.record.locked, psd === owned, 'only the actual player group may keep its lock');
    };
    try {
      P4.releaseShmetroP4PlayerDoorLock();
      playerStep();
      assert.equal(serviceWrites.length, 0, 'run with the same future target must not write any PSD service');
      assert(G.observedTrainDoorT > 0 && G.observedTrainDoorT < .5, 'run still advances real train-door closing'); assertLockedOnly(null);
      aiStep();
      assert.equal(serviceWrites.length, 2, 'both dwelling AIs execute the real 74 writer once on their own group');
      assertService(serviceWrites[0], 'first:psdR', '74-ai', aiLine, aiRoute, -1, aiDest);
      assertService(serviceWrites[1], 'first:psdL', '74-ai', sameLine, sameRoute, 1, sameDest);
      assert.equal(first.psdL.p4Panels.record.locked, false, 'same-track leading AI is not locked by the future player target');
      oppositeAi.state = sameAi.state = 'run'; aiStep();
      assert.equal(serviceWrites.length, 2, 'departing AIs close/release their existing PSD without writing another service');
      assert.equal(oppositeAi._psd, null); assert.equal(sameAi._psd, null);
      for (const stopState of ['stop', 'dwell']) for (const [lat, key] of [[-5.72, 'psdL'], [5.72, 'psdR'], [-12, 'psdLOuter'], [12, 'psdROuter']]) {
        serviceWrites.length = 0; Object.assign(G, { targetIdx: 0, stopState, v: .4, dir: lat < 0 ? 1 : -1 }); context.train.lateral = lat;
        playerStep();
        assert.equal(serviceWrites.length, 1, stopState + '/' + key + ': player must not broadcast across sides or tracks');
        assertService(serviceWrites[0], 'first:' + key, '72-player', playerLine, playerRoute, G.dir, playerDest);
        assertLockedOnly(first[key]);
      }
      serviceWrites.length = 0; Object.assign(G, { targetIdx: 0, stopState: 'dwell', dir: 1 }); context.train.lateral = -5.72;
      oppositeAi.state = 'dwell'; playerStep(); aiStep();
      assert.equal(serviceWrites.length, 2, 'player and opposite AI retain independent live service identities at one station');
      assertService(serviceWrites[0], 'first:psdL', '72-player', playerLine, playerRoute, 1, playerDest);
      assertService(serviceWrites[1], 'first:psdR', '74-ai', aiLine, aiRoute, -1, aiDest); assertLockedOnly(first.psdL);
      serviceWrites.length = 0; G.targetIdx = 1; playerStep();
      assert.equal(serviceWrites.length, 1, 'changing target must not refresh the old station service');
      assertService(serviceWrites[0], 'second:psdL', '72-player', playerLine, playerRoute, 1, playerDest); assertLockedOnly(second.psdL);
      serviceWrites.length = 0; context.train.lateral = -12; playerStep();
      assertService(serviceWrites[0], 'second:psdLOuter', '72-player', playerLine, playerRoute, 1, playerDest);
      assert.equal(serviceWrites.length, 1); assertLockedOnly(second.psdLOuter);
      serviceWrites.length = 0; Object.assign(G, { targetIdx: 0, stopState: 'run', v: 8 }); context.train.lateral = -5.72;
      sameAi.state = 'dwell'; playerStep(); assert.equal(serviceWrites.length, 0, 'leaving ownership never writes future target service'); assertLockedOnly(null);
      aiStep(); assert.equal(serviceWrites.length, 2);
      assertService(serviceWrites[0], 'first:psdR', '74-ai', aiLine, aiRoute, -1, aiDest);
      assertService(serviceWrites[1], 'first:psdL', '74-ai', sameLine, sameRoute, 1, sameDest);
    } finally {
      P4.releaseShmetroP4PlayerDoorLock();
      for (const psd of doors) for (const root of psd.p4Panels.assemblies) lib.release(root);
      lib.clearCache();
    }
  });
  test('both production bridges extract the P4 API and module without executing a build', () => {
    const profileSymbols = ['resolveP2StationAssets', 'resolveP4StationAssets'], stationSymbols = ['createShmetroStationP2', 'inspectShmetroStation', 'getShmetroP2Options', 'setShmetroP2Options'];
    const p4Symbols = ['shmetroP4InterlockState', 'setShmetroP4DoorLock', 'syncShmetroP4PlayerDoorLock', 'releaseShmetroP4PlayerDoorLock', 'createShmetroP4DoorPanels', 'inspectShmetroP4Doors'];
    const root = path.resolve(__dirname, '../../..');
    for (const [scriptPath, functionName] of [['shanghai-metro/build2.js', 'extractExportedKeyNames'], ['miniapp/scripts/sync-parts.mjs', 'exportedKeyNames']]) {
      const code = fs.readFileSync(path.join(root, scriptPath), 'utf8'); const start = code.indexOf('function ' + functionName + '(');
      const end = code.indexOf('\n}', start) + 2; const context = {};
      vm.runInNewContext(code.slice(start, end), context);
      for (const [file, symbols] of [['35_shmetro_profiles.js', profileSymbols], ['36_shmetro_station.js', stationSymbols], ['38_shmetro_psd.js', p4Symbols]]) {
        const exported = context[functionName](fs.readFileSync(path.resolve(__dirname, '../../parts', file), 'utf8'));
        for (const symbol of symbols) assert(exported.includes(symbol), scriptPath + ' misses ' + symbol);
      }
    }
  });
  console.log('SHMETRO P2 station: ' + pass + '/' + pass + ' passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

/* P2 station appearance. Anchors, ticketing, door control and P3 facilities remain owned by their existing systems. */
'use strict';

let shmetroP2Options = { enabled: true, disabledCategories: [], rules: {} };
let shmetroP2TextureSerial = 0;
const shmetroP2Stations = new WeakMap();

function getShmetroP2Options() { return JSON.parse(JSON.stringify(shmetroP2Options)); }
function setShmetroP2Options(options = {}) {
  shmetroP2Options = {
    enabled: options.enabled !== false,
    disabledCategories: Array.isArray(options.disabledCategories) ? options.disabledCategories.filter(key => ['tvm', 'signage', 'surfaces'].includes(key)) : [],
    rules: options.rules && typeof options.rules === 'object' ? JSON.parse(JSON.stringify(options.rules)) : {}
  };
  return getShmetroP2Options();
}

/* The fit is about the existing anchor. Source X depth/Z width is intentionally
   not confused with the collision X width/Z depth. No anchor is adjusted. */
function fitShmetroAsset(asset, anchor, targetSize, rotationY = 0, baseAligned = false) {
  const bounds = asset && asset.bounds;
  if (!bounds || !Array.isArray(bounds.min) || !Array.isArray(bounds.max) || bounds.min.length !== 3 || bounds.max.length !== 3) throw new Error('asset-bounds-unavailable');
  const size = bounds.max.map((value, i) => value - bounds.min[i]);
  if (![...bounds.min, ...bounds.max, ...targetSize, anchor.x, anchor.y, anchor.z, rotationY].every(Number.isFinite) || size.some(n => n <= 0) || targetSize.some(n => n <= 0)) throw new Error('invalid-asset-fit');
  const scale = size.map((n, i) => targetSize[i] / n);
  const center = bounds.min.map((n, i) => (n + bounds.max[i]) / 2);
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  const x = anchor.x - c * scale[0] * center[0] - s * scale[2] * center[2];
  const y = anchor.y - scale[1] * (baseAligned ? bounds.min[1] : center[1]);
  const z = anchor.z + s * scale[0] * center[0] - c * scale[2] * center[2];
  const transform = { x, y, z, rotationY, scaleX: scale[0], scaleY: scale[1], scaleZ: scale[2] };
  const matrix = [c * scale[0], 0, -s * scale[0], 0, 0, scale[1], 0, 0, s * scale[2], 0, c * scale[2], 0, x, y, z, 1];
  return { transform, matrix };
}

function shmetroP2ServiceIdentity(route, line) {
  const definition = typeof routeDef !== 'undefined' && routeDef ? routeDef : {};
  const game = typeof G !== 'undefined' && G ? G : {};
  return {
    routeId: route.id || route.routeId || definition.id || null,
    variantId: route.serviceVariantId || definition.serviceVariantId || game.serviceVariantId || 'std',
    lineNo: String(line.lineNo || line.id || '').replace(/^L/, ''),
    reverse: game.reverse === true,
    direction: game.reverse === true ? -1 : 1,
    destination: route.stations.length ? route.stations[route.stations.length - 1].zh : ''
  };
}

function createShmetroStationP2(context) {
  const { group, route, line, station, index, templateId, platformSide, direction } = context;
  const service = context.service || shmetroP2ServiceIdentity(route, line);
  const profile = resolveP2StationAssets({ line, station, templateId, platformSide, service }, getShmetroP2Options());
  const source = SHMETRO_DATA;
  const surfaceEntries = { wall: [], floor: [] }, signEntries = [];
  const state = { group, profile, tvmGroup: null, signGroup: null, surfaces: {}, pis: null, textureImages: new Map() };
  const record = {
    schema: 2, phase: 'P2', profile, identity: profile.identity,
    tvm: { count: 0, placements: [], sourceFrontAxis: [-1, 0, 0], sourceBounds: null, fitSize: [.72, 1.84, .42] },
    signage: { count: 0, placements: [], direction },
    surfaces: {}, budget: { target: 8, addedDrawCalls: 0, estimated: true, method: 'static batch upper bound; browser renderer delta is measured separately' }
  };
  const statusFrom = (target, selected, assembly) => {
    Object.defineProperties(target, {
      candidateAssetId: { enumerable: true, get: () => selected.candidateAssetId },
      sourceAssetId: { enumerable: true, get: () => assembly() && assembly().userData.shmetro.status === 'assembled' ? selected.sourceAssetId : null },
      status: { enumerable: true, get: () => assembly() ? assembly().userData.shmetro.status : 'retained-existing' },
      fallbackReason: { enumerable: true, get: () => {
        const info = assembly() && assembly().userData.shmetro;
        return info && info.fallbackReason && info.fallbackReason !== 'category-disabled' ? info.fallbackReason : selected.fallbackReason;
      } }
    });
  };
  statusFrom(record.tvm, profile.assets.tvm, () => state.tvmGroup);
  statusFrom(record.signage, profile.assets.signage, () => state.signGroup);
  Object.defineProperty(record.signage, 'dynamic', { enumerable: true, get: () => {
    const common = { station: station.zh, stationEn: station.en || station.zh, lineNos: profile.lineNos.slice(), service, direction };
    return [
      { kind: 'station', ...common, text: station.zh + ' · ' + (station.en || station.zh) + ' → ' + direction },
      { kind: 'diagram', ...common, stations: route.stations.map(item => ({ zh: item.zh, en: item.en || item.zh })), text: route.stations.map(item => item.zh).join(' — '), currentStationHighlight: false },
      { kind: 'pis', ...common, text: state.pis && state.pis.info ? state.pis.info.dir : '开往 ' + direction, info: state.pis && state.pis.info ? { ...state.pis.info } : null }
    ];
  } });
  Object.defineProperties(record.surfaces, {
    status: { enumerable: true, get: () => {
      const values = Object.values(state.surfaces);
      return values.length && values.every(value => value.userData.shmetro.status === 'released') ? 'released' : values.length && values.every(value => value.userData.shmetro.status === 'assembled') ? 'assembled' : values.some(value => value.userData.shmetro.status === 'fallback') ? 'fallback' : 'retained-existing';
    } },
    fallbackReason: { enumerable: true, get: () => {
      const failed = Object.values(state.surfaces).find(value => value.userData.shmetro.status === 'fallback');
      return failed ? (profile.assets.surfaces.fallbackReason || failed.userData.shmetro.fallbackReason) : null;
    } }
  });
  group.userData.shmetro = record; shmetroP2Stations.set(group, state);

  function legacyGroup(build) {
    const legacy = new THREE.Group(); build(legacy);
    mergeStationBoxes(legacy, false);
    legacy.traverse(mesh => { if (mesh.isMesh) mesh.userData.noMerge = true; });
    return legacy;
  }
  function surfaceMeshes(kind) {
    const meshes = [];
    group.traverse(mesh => {
      if (!mesh.isMesh || !mesh.userData.shmetroSurface || mesh.userData.shmetroSurface.surfaceId !== kind) return;
      const uv = mesh.geometry.attributes.uv;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let i = 0; uv && i < uv.count; i++) { minU = Math.min(minU, uv.getX(i)); maxU = Math.max(maxU, uv.getX(i)); minV = Math.min(minV, uv.getY(i)); maxV = Math.max(maxV, uv.getY(i)); }
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(mesh.scale);
      meshes.push({ uuid: mesh.uuid, name: mesh.name, materialUuid: mesh.material.uuid, geometryUuid: mesh.geometry.uuid, size: size.toArray(), uvRepeat: [maxU - minU, maxV - minV], materialId: mesh.material.userData.shmetroSurface.materialId });
    });
    return meshes;
  }
  return {
    record,
    privateTexture(kind, draw) {
      if (profile.assets.signage.status !== 'imported') return draw(line);
      const token = '__shmetro_p2_' + (++shmetroP2TextureSerial);
      const texture = draw({ ...line, id: token, stations: route.stations });
      for (const [key, value] of TEX_CACHE) if (value === texture && String(key).includes(token)) TEX_CACHE.delete(key);
      texture.name = 'shmetro-dynamic:' + kind + ':' + profile.stationKey;
      state.textureImages.set(kind, texture.image); return texture;
    },
    captureSurface(kind, mesh, size) { surfaceEntries[kind].push({ mesh, size }); return mesh; },
    addSign(entry) { signEntries.push(entry); },
    attachPis(pis) { state.pis = pis; },
    addTvms(placements, anchors) {
      const selected = profile.assets.tvm, asset = source.assets[selected.candidateAssetId];
      record.tvm.sourceBounds = asset && asset.bounds ? JSON.parse(JSON.stringify(asset.bounds)) : null;
      const fits = placements.map(placement => asset && asset.bounds ? fitShmetroAsset(asset, placement, [.42, 1.84, .72], placement.rotY + Math.PI / 2, true) : null);
      record.tvm.count = placements.length;
      record.tvm.placements = placements.map((placement, i) => {
        const c = Math.abs(Math.cos(placement.rotY)), s = Math.abs(Math.sin(placement.rotY));
        const hx = c * .38 + s * .24, hz = s * .38 + c * .24;
        return { ...placement, level: anchors[i].level, label: anchors[i].label, transform: fits[i] && fits[i].transform, matrix: fits[i] && fits[i].matrix,
          envelope: { x0: placement.x - hx, x1: placement.x + hx, z0: placement.z - hz, z1: placement.z + hz } };
      });
      state.tvmGroup = shmetroAssemble(selected.candidateAssetId, fits.map(fit => fit ? { matrix: fit.matrix } : {}), {
        enabled: selected.status === 'imported',
        fallback: () => legacyGroup(legacy => addTvmUnits(legacy, placements))
      });
      state.tvmGroup.userData.shmetro.category = 'tvm'; group.add(state.tvmGroup);
    },
    finish() {
      const selected = profile.assets.signage, asset = source.assets[selected.candidateAssetId];
      const fitted = signEntries.map(entry => asset && asset.bounds ? fitShmetroAsset(asset, entry, [entry.bodyW, entry.bodyH, entry.depth], entry.rotationY || 0) : null);
      record.signage.count = signEntries.length;
      record.signage.placements = signEntries.map((entry, i) => ({ kind: entry.kind, x: entry.x, y: entry.y, z: entry.z, width: entry.width, height: entry.height, transform: fitted[i] && fitted[i].transform, matrix: fitted[i] && fitted[i].matrix }));
      // Resource-only Object3D participates in 69 ownership without rendering a second appearance.
      const dynamicOwner = new THREE.Object3D(); dynamicOwner.name = 'shmetro-dynamic-owner';
      dynamicOwner.material = [...new Set(signEntries.map(entry => entry.material))]; group.add(dynamicOwner);
      const disposeLegacySigns = legacy => disposeSceneResources(legacy, [...sharedRenderRoots(), ...dynamicOwner.material]);
      const makeLegacySigns = legacy => {
        for (const entry of signEntries) {
          const shell = pmesh(legacy, RBOX(entry.bodyW, entry.bodyH, entry.depth, .05), MAT.darkMetal, entry.x, entry.y, entry.z);
          shell.rotation.y = entry.rotationY || 0;
          for (const ry of [0, Math.PI]) pplane(legacy, entry.width, entry.height, entry.material, entry.x, entry.y, entry.z + (ry === 0 ? .075 : -.075), ry);
        }
      };
      state.signGroup = shmetroAssemble(selected.candidateAssetId, fitted.map(fit => fit ? { matrix: fit.matrix } : {}), {
        enabled: selected.status === 'imported', fallback: () => legacyGroup(makeLegacySigns), disposeFallback: disposeLegacySigns
      });
      state.signGroup.userData.shmetro.category = 'signage'; group.add(state.signGroup);
      if (state.signGroup.userData.shmetro.status === 'assembled') {
        const mounts = asset.mount && asset.mount.dynamicFaces;
        if (!mounts || !mounts.front || !mounts.back) {
          shmetroRelease(state.signGroup);
          state.signGroup = shmetroAssemble('__missing-sign-mount__', [{}], { fallback: () => legacyGroup(makeLegacySigns), disposeFallback: disposeLegacySigns });
          state.signGroup.userData.shmetro.fallbackReason = 'dynamic-face-mount-unavailable'; group.add(state.signGroup);
        } else for (const kind of ['station', 'diagram']) {
          const dynamic = [];
          signEntries.forEach((entry, i) => {
            if (entry.kind !== kind) return;
            for (const mount of [mounts.front, mounts.back]) {
              const local = new THREE.Matrix4().compose(new THREE.Vector3(...mount.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...mount.rotation)), new THREE.Vector3(mount.width, mount.height, 1));
              const matrix = new THREE.Matrix4().fromArray(fitted[i].matrix).multiply(local);
              dynamic.push({ matrix: matrix.toArray() });
            }
          });
          if (dynamic.length) shmetroSetDynamicFace(state.signGroup, kind, state.textureImages.get(kind), { width: 1, height: 1, placements: dynamic, contentKey: JSON.stringify(record.signage.dynamic.find(item => item.kind === kind)) });
        }
      }
      for (const kind of ['wall', 'floor']) {
        const selectedSurface = profile.assets.surfaces[kind], surface = source.surfaces && source.surfaces[kind];
        const assembly = shmetroApplySurface(kind, surfaceEntries[kind], { root: group, assetId: selectedSurface.candidateAssetId, enabled: profile.assets.surfaces.status === 'imported' });
        state.surfaces[kind] = assembly; group.add(assembly);
        const value = { candidateAssetId: selectedSurface.candidateAssetId, materialId: surface && surface.materialId, tileMeters: surface && surface.tileSizeMetres, calibration: 'project-metres-not-site-survey' };
        statusFrom(value, { ...profile.assets.surfaces, ...selectedSurface }, () => state.surfaces[kind]);
        Object.defineProperty(value, 'meshes', { enumerable: true, get: () => surfaceMeshes(kind) });
        record.surfaces[kind] = value;
      }
      const batches = id => source.assets[id] && source.assets[id].batches ? source.assets[id].batches.length : 0;
      record.budget.addedDrawCalls = Math.max(0, batches(profile.assets.tvm.sourceAssetId) - 8) + batches(profile.assets.signage.sourceAssetId) + 4;
      return record;
    }
  };
}

function inspectShmetroStation(station) {
  const group = station && station.group ? station.group : station && station.isObject3D ? station : null;
  const record = group && group.userData.shmetro || station && station.shmetro;
  return record && record.phase === 'P2' ? JSON.parse(JSON.stringify(record)) : null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getShmetroP2Options, setShmetroP2Options, fitShmetroAsset, shmetroP2ServiceIdentity, createShmetroStationP2, inspectShmetroStation };
}

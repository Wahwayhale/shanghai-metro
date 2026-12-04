/* P3 facilities: static open gate appearances and concourse-only additions.
   P2 configuration, fare timing and native navigation anchors are not modified. */
'use strict';

let shmetroP3Options = { enabled: true, disabledCategories: [], rules: {} };
function getShmetroP3Options() { return JSON.parse(JSON.stringify(shmetroP3Options)); }
function setShmetroP3Options(options = {}) {
  shmetroP3Options = {
    enabled: options.enabled !== false,
    disabledCategories: Array.isArray(options.disabledCategories) ? options.disabledCategories.filter(key => ['gate', 'security', 'monitor', 'aed'].includes(key)) : [],
    rules: options.rules && typeof options.rules === 'object' ? JSON.parse(JSON.stringify(options.rules)) : {}
  };
  return getShmetroP3Options();
}

function shmetroP3Bounds(matrix, bounds) {
  if (!Array.isArray(matrix) || matrix.length !== 16 || !matrix.every(Number.isFinite) || !bounds || !Array.isArray(bounds.min) || !Array.isArray(bounds.max) || bounds.min.length !== 3 || bounds.max.length !== 3 || ![...bounds.min, ...bounds.max].every(Number.isFinite)) throw new Error('invalid-facility-bounds');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let mask = 0; mask < 8; mask++) {
    const v = bounds.min.map((n, i) => mask & (1 << i) ? bounds.max[i] : n);
    for (let axis = 0; axis < 3; axis++) {
      const n = matrix[axis] * v[0] + matrix[4 + axis] * v[1] + matrix[8 + axis] * v[2] + matrix[12 + axis];
      min[axis] = Math.min(min[axis], n); max[axis] = Math.max(max[axis], n);
    }
  }
  return { min, max };
}
function shmetroP3FitsArea(bounds, area) {
  return !!(bounds && area && [...bounds.min, ...bounds.max, area.y, area.xMin, area.xMax, area.zMin, area.zMax].every(Number.isFinite)
    && bounds.min[0] >= area.xMin - 1e-7 && bounds.max[0] <= area.xMax + 1e-7
    && bounds.min[2] >= area.zMin - 1e-7 && bounds.max[2] <= area.zMax + 1e-7
    && bounds.min[1] >= area.y - .01 && bounds.min[1] <= area.y + 2.5);
}
function shmetroP3Intersects(a, b, clearance = 0) {
  return a.x0 < b.x1 + clearance && a.x1 > b.x0 - clearance && a.z0 < b.z1 + clearance && a.z1 > b.z0 - clearance;
}
function shmetroP3TrackClear(bounds, zones) {
  return !(zones || []).some(zone => bounds.min[0] < zone.max[0] && bounds.max[0] > zone.min[0]
    && bounds.min[1] < zone.max[1] && bounds.max[1] > zone.min[1]
    && bounds.min[2] < zone.max[2] && bounds.max[2] > zone.min[2]);
}

/* All coordinates are station-local metres. This pure pass accepts actual nav,
   never invents a concourse from a template, and never writes navigation data. */
function planShmetroFacilities(context, options = {}) {
  const data = options.data || context.data || (typeof SHMETRO_DATA !== 'undefined' && SHMETRO_DATA ? SHMETRO_DATA : {});
  const resolve = typeof resolveP3StationAssets === 'function' ? resolveP3StationAssets : require('./35_shmetro_profiles').resolveP3StationAssets;
  const fit = typeof fitShmetroAsset === 'function' ? fitShmetroAsset : require('./36_shmetro_station').fitShmetroAsset;
  const profile = options.profile || resolve(context, { ...options, data });
  const nav = context.nav || {}, areas = (nav.areas || []).map(area => ({ ...area }));
  const kind = context.concourseKind || 'none';
  const record = { schema: 1, phase: 'P3', stationId: profile.stationKey, stationKey: profile.stationKey, lineNo: profile.lineNo,
    identity: profile.identity, profile, concourseKind: kind, applicable: false, status: 'retained-existing', reason: null,
    areas, placements: [], skipped: [], gateMode: 'static-open', fareSemantics: 'existing-unchanged', animations: false };
  const skip = (category, reason, extra = {}) => record.skipped.push({ category, status: 'retained-existing', reason, ...extra });
  const noHall = !areas.length ? 'no-existing-concourse' : kind === 'bridge' ? 'bridge-preserve-cross-platform-circulation' : kind === 'pavilion' ? 'pavilion-preserve-stair-landing-clearance' : 'no-approved-concourse-layout';
  if (kind !== 'hall' || !areas.length) {
    for (const category of ['gate', 'security', 'monitor', 'aed']) skip(category, noHall);
    record.reason = noHall; return record;
  }
  const floor = areas[0], gateAnchors = Array.isArray(context.gateAnchors) ? context.gateAnchors : [];
  const existing = (nav.solids || []).map(value => ({ ...value }));
  const blocked = (nav.escalators || []).map(item => item.to).filter(Boolean);
  if (nav.lift && nav.lift.to) blocked.push(nav.lift.to);
  const trackLat = Number.isFinite(context.trackLat) ? context.trackLat : 5.72; // current TRACK_LAT, overridden by the scene
  const halfLength = context.platHalf || 1000, halfWidth = ((context.spec && context.spec.carW) || 3) / 2 + .25;
  const trackZones = context.trackZones || [-trackLat, trackLat].map(x => ({ min: [x - halfWidth, -.5, -halfLength], max: [x + halfWidth, 5.2, halfLength] }));
  const add = (category, anchor, size, rotationY, collisionSize, baseOffset = 0) => {
    const selected = profile.assets[category], assetId = selected.candidateAssetId;
    const asset = data.assets && Object.prototype.hasOwnProperty.call(data.assets, assetId) ? data.assets[assetId] : null;
    const base = { ...anchor, y: anchor.y + baseOffset };
    let fitted = null;
    try { if (asset) fitted = fit(asset, base, size, rotationY, true); } catch (_) { /* explicit fit failure below */ }
    const c = Math.abs(Math.cos(rotationY)), s = Math.abs(Math.sin(rotationY));
    const hx = (c * size[0] + s * size[2]) / 2, hz = (s * size[0] + c * size[2]) / 2;
    const bounds = fitted ? shmetroP3Bounds(fitted.matrix, asset.bounds) : { min: [base.x - hx, base.y, base.z - hz], max: [base.x + hx, base.y + size[1], base.z + hz] };
    const collision = { x0: anchor.x - collisionSize[0] / 2, x1: anchor.x + collisionSize[0] / 2,
      z0: anchor.z - collisionSize[1] / 2, z1: anchor.z + collisionSize[1] / 2, y: floor.y, y0: bounds.min[1], y1: bounds.max[1], tag: 'shmetro-p3-' + category };
    const collisionBounds = { min: [collision.x0, Math.max(floor.y, anchor.y), collision.z0], max: [collision.x1, bounds.max[1], collision.z1] };
    let reason = !shmetroP3FitsArea(bounds, floor) || !shmetroP3FitsArea(collisionBounds, floor) ? 'outside-existing-concourse' : !shmetroP3TrackClear(bounds, trackZones) ? 'track-clearance' : null;
    if (!reason && category !== 'gate') {
      if (existing.some(value => (value.y == null || Math.abs(value.y - floor.y) < 1.2) && shmetroP3Intersects(collision, value, .65))) reason = 'existing-facility-clearance';
      if (blocked.some(point => Math.abs(point.y - floor.y) < 2 && shmetroP3Intersects(collision, { x0: point.x, x1: point.x, z0: point.z, z1: point.z }, 1.8))) reason = 'vertical-transport-clearance';
    }
    if (reason) { skip(category, reason, { anchor: { ...anchor }, assetId }); return; }
    if (category !== 'gate' && (selected.status !== 'candidate' || !fitted)) { skip(category, selected.fallbackReason || 'asset-fit-unavailable', { assetId }); return; }
    const id = profile.stationKey + ':' + category + ':' + record.placements.filter(item => item.category === category).length;
    collision.facilityId = id; collision.placementId = id;
    const item = { id, placementId: id, category, assetId, sourceAssetId: selected.sourceAssetId,
      status: selected.status === 'candidate' && fitted ? 'planned' : 'fallback', reason: selected.fallbackReason || (!fitted ? 'asset-fit-unavailable' : null),
      rootId: null, instanceIndex: null, matrix: fitted ? fitted.matrix : null,
      anchor: { ...anchor, level: 'concourse', role: category === 'gate' ? 'original-gate-cabinet' : 'project-art-safe-slot' },
      bounds, collisions: [collision], provenance: selected.provenance, staticOpen: category === 'gate',
      frontAxis: asset && asset.mount && asset.mount.front === '-Z' ? [-Math.sin(rotationY), 0, -Math.cos(rotationY)] : null };
    record.placements.push(item); existing.push(collision);
  };
  if (!gateAnchors.length) skip('gate', 'no-original-concourse-gate-anchor');
  for (const anchor of gateAnchors) add('gate', anchor, [.26, 1.08, 1.46], 0, [.30, 1.50]);
  /* Wall-side equipment slots are outside stair/lift/TVM operating corridors.
     The entrance at +X/Z47 and the central lift remain completely untouched. */
  for (const dir of [-1, 1]) {
    add('security', { x: floor.xMax - .70, y: floor.y + .075, z: dir * 28.5 }, [2.4, 1.55, .95], Math.PI / 2, [1.05, 2.50]);
    // The source monitor includes its pole: keep the complete shell grounded.
    // Source fronts are -Z. +Y quarter-turn faces -X, into the right-wall aisle.
    add('monitor', { x: floor.xMax - .45, y: floor.y + .075, z: dir * 22 }, [1.0, 1.56, .595], Math.PI / 2, [.64, 1.08]);
    add('aed', { x: floor.xMax - .17, y: floor.y + .075, z: dir * 16 }, [.65, .40, .15], Math.PI / 2, [.20, .70], .90);
  }
  record.applicable = record.placements.length > 0;
  record.status = record.applicable ? 'planned' : 'retained-existing';
  record.reason = record.applicable ? null : 'no-safe-applicable-facilities';
  return record;
}

function createShmetroStationP3(context) {
  const three = context.THREE || THREE;
  const data = context.data || SHMETRO_DATA;
  const options = context.options || getShmetroP3Options();
  const record = planShmetroFacilities(context, { ...options, data });
  const group = context.group, nav = context.nav;
  if (!group || !nav) throw new Error('P3 requires station group and navigation');
  const assemble = context.library ? (...args) => context.library.assemble(...args) : shmetroAssemble;
  const batches = new Map();
  for (const item of record.placements) {
    const key = item.category + ':' + item.assetId;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(item);
  }
  const assemblies = [];
  const snapshot = () => {
    const states = assemblies.map(assembly => assembly.userData.shmetro.status);
    return states.includes('fallback') ? 'fallback' : states.length && states.every(status => status === 'released') ? 'released'
      : states.length && states.every(status => status === 'assembled') ? 'assembled' : 'retained-existing';
  };
  Object.defineProperty(record, 'status', { enumerable: true, get: snapshot });
  for (const items of batches.values()) {
    const first = items[0], selected = record.profile.assets[first.category];
    // Install before assemble: synchronous load failures use the same callback.
    for (const item of items) nav.solids.push(...item.collisions);
    const fallback = () => {
      if (first.category === 'gate') {
        const legacy = new three.Group(); legacy.name = 'shmetro-p3-legacy-open-gates';
        if (context.buildLegacyGates) context.buildLegacyGates(legacy);
        legacy.traverse(mesh => { if (mesh.isMesh) mesh.userData.noMerge = true; });
        return legacy;
      }
      for (const item of items) {
        for (const solid of item.collisions) { const i = nav.solids.indexOf(solid); if (i >= 0) nav.solids.splice(i, 1); }
        item.collisions.length = 0;
      }
      return null; // Before P3 these wall-side accessories did not exist.
    };
    const assembly = assemble(first.assetId, items.map(item => item.matrix ? { matrix: item.matrix } : {}), {
      enabled: selected.status === 'candidate' && items.every(item => item.matrix), fallback
    });
    assemblies.push(assembly); group.add(assembly);
    assembly.userData.shmetro.category = first.category;
    assembly.userData.shmetroP3 = { category: first.category, assetId: first.assetId,
      placementId: first.id, placementIds: items.map(item => item.id), staticOpen: first.category === 'gate' };
    assembly.traverse(mesh => { if (mesh.isMesh) mesh.userData.noMerge = true; });
    items.forEach((item, index) => {
      item.rootId = assembly.uuid; item.instanceIndex = index;
      Object.defineProperties(item, {
        status: { enumerable: true, get: () => assembly.userData.shmetro.status },
        reason: { enumerable: true, get: () => assembly.userData.shmetro.fallbackReason || selected.fallbackReason || null },
        sourceAssetId: { enumerable: true, get: () => assembly.userData.shmetro.status === 'assembled' ? item.assetId : null }
      });
    });
  }
  group.userData.shmetroP3 = record;
  return { record, assemblies };
}
function inspectShmetroFacilities(station) {
  const group = station && station.group ? station.group : station && station.isObject3D ? station : null;
  const record = group && group.userData.shmetroP3 || station && station.shmetroP3;
  return record && record.phase === 'P3' ? JSON.parse(JSON.stringify(record)) : null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getShmetroP3Options, setShmetroP3Options, shmetroP3Bounds, shmetroP3FitsArea, shmetroP3Intersects, shmetroP3TrackClear, planShmetroFacilities, createShmetroStationP3, inspectShmetroFacilities };
}

/* P4 source PSD leaf panels. The original PSDGroup remains the sole door-state controller. */
'use strict';
const P4_PANEL_CATEGORIES = Object.freeze(['bottomPanel', 'topPanel']);
/* full-split: the full-height glass is two stacked panels (bottom/top).
   half-single: the erailing half-height source has one lower panel per moving leaf. */
const P4_PANEL_MODES = Object.freeze(['full-split', 'half-single']);
const P4_OVERRIDE_FIELDS = Object.freeze(['leafW', 'leafDepth', 'openDist', 'panelGap']);
const P4_OVERRIDE_LIMITS = Object.freeze({ leafW: [0.4, 1.4], leafDepth: [0.02, 0.2], openDist: [0.2, 1.6], panelGap: [0, 0.4] });
let shmetroP4Options = { enabled: true, disabledCategories: [], rules: {}, doorOverrides: {}, locked: false };

/* Door-position overrides only retarget the panel fit inside the existing openings.
   They never move doorOffsetsOf, the leaf anchors or the PSDGroup opening contract. */
function shmetroP4SanitizeOverrides(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const scope of ['defaults', 'lines', 'templates', 'lineTemplates', 'stations']) {
    const layer = input[scope];
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)) continue;
    const clean = {};
    for (const [key, value] of Object.entries(layer)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const entry = {};
      for (const field of P4_OVERRIDE_FIELDS) {
        const raw = value[field];
        if (raw == null) continue;
        const [lo, hi] = P4_OVERRIDE_LIMITS[field];
        if (!Number.isFinite(raw) || raw < lo || raw > hi) throw new Error('invalid-p4-door-override:' + field);
        entry[field] = raw;
      }
      if (value.panelMode != null) {
        if (!P4_PANEL_MODES.includes(value.panelMode)) throw new Error('invalid-p4-door-override:panelMode');
        entry.panelMode = value.panelMode;
      }
      if (Object.keys(entry).length) clean[key] = entry;
    }
    if (Object.keys(clean).length) out[scope] = clean;
  }
  return out;
}
function getShmetroP4Options() { return JSON.parse(JSON.stringify(shmetroP4Options)); }
function setShmetroP4Options(options = {}) {
  shmetroP4Options = { enabled: options.enabled !== false,
    disabledCategories: Array.isArray(options.disabledCategories) ? options.disabledCategories.filter(key => P4_PANEL_CATEGORIES.includes(key)) : [],
    rules: options.rules && typeof options.rules === 'object' ? JSON.parse(JSON.stringify(options.rules)) : {},
    doorOverrides: shmetroP4SanitizeOverrides(options.doorOverrides),
    locked: options.locked === true };
  return getShmetroP4Options();
}

/* Resolve the per-station panel override. Scopes follow the P4 asset selector order
   (defaults -> line -> template -> line-template -> station); the last matching layer wins. */
function shmetroP4DoorOverride(input, options = {}) {
  const identity = typeof shmetroStationIdentity === 'function' ? shmetroStationIdentity(input) : require('./35_shmetro_profiles').shmetroStationIdentity(input);
  const overrides = options.doorOverrides || (typeof getShmetroP4Options === 'function' ? getShmetroP4Options().doorOverrides : {}) || {};
  const layers = [
    ['default', (overrides.defaults || {})[identity.stationKey] || (overrides.defaults || {}).default || {}],
    ['line', (overrides.lines || {})[identity.lineNo] || {}],
    ['template', (overrides.templates || {})[identity.templateId] || {}],
    ['line-template', (overrides.lineTemplates || {})[identity.lineNo + ':' + identity.templateId] || {}],
    ['station', (overrides.stations || {})[identity.stationKey] || {}]
  ];
  const values = {}; let selectedBy = 'none';
  for (const [scope, layer] of layers) {
    if (!layer || typeof layer !== 'object') continue;
    const keys = P4_OVERRIDE_FIELDS.concat(['panelMode']).filter(key => Object.prototype.hasOwnProperty.call(layer, key));
    if (!keys.length) continue;
    selectedBy = scope;
    for (const key of keys) values[key] = layer[key];
  }
  const locked = options.locked === true;
  return { schema: 1, phase: 'P4', stationKey: identity.stationKey, lineNo: identity.lineNo, templateId: identity.templateId,
    selectedBy, values, panelMode: values.panelMode || null, locked,
    contract: 'fit-only: doorOffsetsOf, leaf anchors and PSDGroup.setOpen stay authoritative' };
}

function shmetroP4PanelMatrices(asset, leaves, settings, panel, openT = 0) {
  const fit = typeof fitShmetroAsset === 'function' ? fitShmetroAsset : require('./36_shmetro_station').fitShmetroAsset;
  if (!asset || !asset.bounds || !Array.isArray(asset.bounds.min) || !Array.isArray(asset.bounds.max) || !Array.isArray(leaves) || !settings) throw new Error('invalid-p4-panel-input');
  const height = settings.height, leafW = settings.leafW, depth = settings.leafDepth ?? .065, baseY = settings.baseY, leafX = settings.leafX;
  const openDist = settings.openDist ?? .72, inward = settings.inward == null ? 1 : settings.inward;
  const mode = settings.panelMode === 'half-single' ? 'half-single' : 'full-split';
  const gap = Number.isFinite(settings.panelGap) ? settings.panelGap : .04;
  if (![height, leafW, depth, baseY, leafX, openDist, inward, openT, gap].every(Number.isFinite) || height <= .2 || leafW <= 0 || depth <= 0 || openDist < 0 || gap < 0 || !['bottomPanel', 'topPanel'].includes(panel)) throw new Error('invalid-p4-panel-fit');
  if (mode === 'half-single' && panel !== 'bottomPanel') throw new Error('half-single-has-no-upper-panel');
  const t = Math.max(0, Math.min(1, openT));
  /* Full-height: two stacked halves of the moving leaf. Half-height: one lower panel that
     covers the whole moving leaf, exactly like the erailing source models it. */
  const panelH = mode === 'half-single' ? Math.max(.1, height - .06) : Math.max(.1, (height - .04 - gap) / 2);
  const panelY = mode === 'half-single' ? baseY + .03 + panelH / 2
    : (panel === 'topPanel' ? baseY + height - .02 - panelH / 2 : baseY + .02 + panelH / 2);
  const rotationY = inward < 0 ? Math.PI : 0;
  return leaves.map(leaf => {
    if (!leaf || !Number.isFinite(leaf.z) || ![-1, 1].includes(leaf.dir)) throw new Error('invalid-p4-leaf');
    const anchor = { x: leafX, y: panelY, z: leaf.z + leaf.dir * openDist * t };
    return fit(asset, anchor, [depth, panelH, leafW], rotationY, false).matrix;
  });
}

function createShmetroP4DoorPanels(context) {
  const three = context.THREE || THREE, data = context.data || SHMETRO_DATA, options = context.options || getShmetroP4Options();
  const resolve = typeof resolveP4StationAssets === 'function' ? resolveP4StationAssets : require('./35_shmetro_profiles').resolveP4StationAssets;
  const profile = context.profile || resolve(context, { ...options, data });
  if (context.fullSource === true && context.height > 1.6 && profile.specialVehicle !== 'apm') {
    const createFull = typeof createShmetroP4FullHeight === 'function' ? createShmetroP4FullHeight : require('./38_shmetro_psd_full').createShmetroP4FullHeight;
    return createFull({ ...context, data, options, profile });
  }
  const parent = context.parent, leaves = Array.isArray(context.leaves) ? context.leaves : [], baseMesh = context.baseMesh;
  if (!parent || !parent.isObject3D || !baseMesh || !baseMesh.isInstancedMesh) throw new Error('P4 requires the existing PSDGroup leaf mesh');
  const mode = profile.assets.bottomPanel && profile.assets.bottomPanel.panelMode === 'half-single' ? 'half-single' : 'full-split';
  const override = context.override || shmetroP4DoorOverride(context, { ...options, doorOverrides: options.doorOverrides || (options.getOptions ? options.getOptions().doorOverrides : undefined) });
  const effectiveMode = override.panelMode || mode;
  const roots = []; let statusValue = 'retained-existing', fallbackReason = 'phase-disabled', locked = override.locked === true, lockReason = locked ? 'locked-before-assembly' : null;
  const record = { schema: 2, phase: 'P4', stationKey: profile.stationKey, lineNo: profile.lineNo,
    specialVehicle: profile.specialVehicle, halfPsd: profile.halfPsd, templateId: profile.templateId,
    doorLeaves: leaves.length, inward: context.inward, height: context.height, panelMode: effectiveMode,
    override: override.selectedBy, doorPositions: 'existing-openings-only',
    panels: Object.fromEntries(P4_PANEL_CATEGORIES.map(category => [category, profile.assets[category].sourceAssetId])) };
  Object.defineProperty(record, 'status', { enumerable: true, get: () => statusValue });
  Object.defineProperty(record, 'fallbackReason', { enumerable: true, get: () => fallbackReason });
  Object.defineProperty(record, 'locked', { enumerable: true, get: () => locked });
  Object.defineProperty(record, 'lockReason', { enumerable: true, get: () => lockReason });
  if (!Array.isArray(parent.userData.shmetroP4Doors)) parent.userData.shmetroP4Doors = [];
  parent.userData.shmetroP4Doors.push(record);
  let selection;
  if (effectiveMode === 'half-single') {
    const bottom = profile.assets.bottomPanel, pair = bottom.pair || {};
    selection = [{ category: 'bottomPanel', profile: bottom, assets: { '-1': data.assets && data.assets[pair.left], '1': data.assets && data.assets[pair.right] } }];
  } else {
    selection = P4_PANEL_CATEGORIES.map(category => ({ category, profile: profile.assets[category], asset: data.assets && data.assets[profile.assets[category].candidateAssetId] }));
  }
  const incomplete = selection.some(item => item.profile.status !== 'candidate' || (item.assets ? !item.assets['-1'] || !item.assets['1'] : !item.asset));
  const retained = () => { baseMesh.visible = true; return { record, assemblies: roots, setOpen() { baseMesh.visible = true; return false; }, setLocked(value, reason) { locked = value === true; lockReason = locked ? reason || 'locked' : null; } }; };
  if (!options.enabled || !leaves.length || incomplete) {
    fallbackReason = !options.enabled ? 'phase-disabled' : !leaves.length ? 'no-door-leaves' : selection.find(item => item.profile.fallbackReason)?.profile.fallbackReason || 'asset-unavailable';
    return retained();
  }
  const common = { height: context.height, leafW: override.values.leafW ?? context.leafW, leafDepth: override.values.leafDepth ?? context.leafDepth,
    leafX: context.leafX, baseY: context.baseY, openDist: override.values.openDist ?? context.openDist, inward: context.inward,
    panelMode: effectiveMode, panelGap: override.values.panelGap };
  let appliedOpen = 0, matricesApplied = false;
  const subsets = effectiveMode === 'half-single'
    ? [{ side: 'left', asset: selection[0].assets['-1'], leaves: leaves.filter(leaf => leaf.dir < 0) }, { side: 'right', asset: selection[0].assets['1'], leaves: leaves.filter(leaf => leaf.dir > 0) }]
    : selection.map(item => ({ side: null, asset: item.asset, leaves, category: item.category }));
  if (subsets.some(subset => !subset.leaves.length)) { fallbackReason = 'no-door-leaves'; return retained(); }
  try { for (const subset of subsets) subset.matrices = shmetroP4PanelMatrices(subset.asset, subset.leaves, common, subset.category || 'bottomPanel', 0); }
  catch (error) { fallbackReason = 'panel-fit-failed:' + (error.message || String(error)); return retained(); }
  const library = context.library || null;
  const assemble = context.assemble || (library ? (...args) => library.assemble(...args) : shmetroAssemble);
  const restoreExisting = meta => {
    matricesApplied = false;
    statusValue = 'fallback'; fallbackReason = meta && meta.reason || 'asset-assembly-failed';
    baseMesh.visible = true; for (const root of roots) root.visible = false; return null;
  };
  for (const subset of subsets) {
    const assetId = effectiveMode === 'half-single' ? (subset.side === 'left' ? profile.assets.bottomPanel.pair.left : profile.assets.bottomPanel.pair.right) : selection.find(item => item.category === subset.category).profile.candidateAssetId;
    const root = assemble(assetId, subset.matrices.map(matrix => ({ matrix })), { enabled: true, fallback: restoreExisting });
    root.userData.shmetro.category = 'psd';
    root.userData.shmetroP4 = { panel: subset.category || 'bottomPanel', side: subset.side, stationKey: profile.stationKey, sourceAssetId: assetId };
    parent.add(root); roots.push(root); subset.root = root;
    root.traverse(mesh => { if (mesh.isInstancedMesh) { mesh.userData.noMerge = true; mesh.frustumCulled = false; } });
  }
  const applyClosed = () => { baseMesh.visible = false; roots.forEach(root => { root.visible = true; }); };
  const setOpen = openT => {
    const assembled = roots.length === subsets.length && roots.every(root => root.userData.shmetro.status === 'assembled');
    if (!assembled || !Number.isFinite(openT)) {
      matricesApplied = false;
      if (statusValue !== 'fallback') { statusValue = 'fallback'; fallbackReason = !Number.isFinite(openT) ? 'invalid-door-state' : roots.map(root => root.userData.shmetro.fallbackReason).find(Boolean) || 'asset-assembly-failed'; }
      baseMesh.visible = true; roots.forEach(root => { root.visible = false; }); return false;
    }
    if (locked && openT > appliedOpen) {
      /* Dynamic interlock rejects only an increase in opening. A close command remains valid,
         and a lock does not teleport a leaf that is already moving. */
      openT = appliedOpen;
      statusValue = 'locked'; fallbackReason = lockReason || 'locked';
    }
    const t = Math.max(0, Math.min(1, openT));
    try {
      for (const subset of subsets) {
        // Door anchors/source fits are fixed for this assembly. Reuse an applied pose,
        // but keep every lock, assembly, batch-count and failure check on each call.
        const matrices = !matricesApplied || t !== appliedOpen
          ? shmetroP4PanelMatrices(subset.asset, subset.leaves, common, subset.category || 'bottomPanel', t) : null;
        if (matrices && matrices.length !== subset.leaves.length) throw new Error('door-instance-count-mismatch');
        let meshes = 0;
        subset.root.traverse(mesh => {
          if (!mesh.isInstancedMesh) return;
          if (mesh.count !== subset.leaves.length) throw new Error('panel-batch-instance-count-mismatch');
          if (matrices) {
            matrices.forEach((matrix, index) => mesh.setMatrixAt(index, new three.Matrix4().fromArray(matrix)));
            mesh.instanceMatrix.needsUpdate = true;
          }
          mesh.frustumCulled = false; meshes++;
        });
        if (!meshes) throw new Error('panel-batch-missing'); subset.root.visible = true;
      }
      appliedOpen = t; matricesApplied = true;
      if (!locked) { statusValue = 'assembled'; fallbackReason = null; }
      baseMesh.visible = false; return true;
    } catch (error) {
      matricesApplied = false;
      statusValue = 'fallback'; fallbackReason = 'panel-update-failed:' + (error.message || String(error));
      baseMesh.visible = true; roots.forEach(root => { root.visible = false; }); return false;
    }
  };
  const setLocked = (value, reason) => {
    locked = value === true; lockReason = locked ? reason || 'locked' : null;
    if (locked) { statusValue = 'locked'; fallbackReason = lockReason; }
    else if (statusValue === 'locked') { statusValue = 'assembled'; fallbackReason = null; }
    return locked;
  };
  setOpen(0); return { record, assemblies: roots, setOpen, setLocked, isLocked: () => locked };
}

function shmetroP4InterlockState(state = {}) {
  const speed = Number.isFinite(state.speed) ? Math.abs(state.speed) : 0;
  const moving = speed > 0.2;
  const locked = state.doorEnable !== true || moving;
  return { locked, moving, reason: locked ? (moving ? 'train-moving' : state.stopStatus || 'door-not-authorized') : null };
}
function setShmetroP4DoorLock(station, locked, reason) {
  if (!station) return { changed: 0, locked: locked === true };
  const groups = [station.psdL, station.psdR, station.psdLOuter, station.psdROuter].filter(Boolean);
  let changed = 0;
  for (const group of groups) if (typeof group.setLocked === 'function') { group.setLocked(locked === true, reason); changed++; }
  return { changed, locked: locked === true, reason: locked ? (reason || 'locked') : null };
}
/* Player authorization belongs to one platform/track group. Other sides are owned by
   their own train controllers; retaining the previous group would block later AI stops. */
let shmetroP4PlayerDoorGroup = null;
function syncShmetroP4PlayerDoorLock(group, state = {}) {
  const next = group && typeof group.setLocked === 'function' ? group : null;
  const previous = shmetroP4PlayerDoorGroup;
  const released = !!previous && previous !== next;
  if (released) previous.setLocked(false);
  shmetroP4PlayerDoorGroup = next;
  if (next) next.setLocked(state.locked === true, state.reason);
  return { changed: next ? 1 : 0, released, locked: !!next && state.locked === true };
}
function releaseShmetroP4PlayerDoorLock(target) {
  if (!shmetroP4PlayerDoorGroup) return false;
  if (target) {
    let object = shmetroP4PlayerDoorGroup.leafMesh;
    while (object && object !== target) object = object.parent;
    if (!object) return false;
  }
  syncShmetroP4PlayerDoorLock(null);
  return true;
}
function inspectShmetroP4Doors(station) {
  const group = station && station.group ? station.group : station && station.isObject3D ? station : null;
  const rows = group && Array.isArray(group.userData.shmetroP4Doors) ? group.userData.shmetroP4Doors : [];
  return rows.length ? { schema: 2, phase: 'P4', stationKey: rows[0].stationKey, groups: rows.map(row => JSON.parse(JSON.stringify(row))) } : null;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { P4_PANEL_CATEGORIES, P4_PANEL_MODES, P4_OVERRIDE_FIELDS, getShmetroP4Options, setShmetroP4Options, shmetroP4DoorOverride, shmetroP4PanelMatrices, createShmetroP4DoorPanels, shmetroP4InterlockState, setShmetroP4DoorLock, syncShmetroP4PlayerDoorLock, releaseShmetroP4PlayerDoorLock, inspectShmetroP4Doors };

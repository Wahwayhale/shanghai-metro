/* Pure station profiles. The P1 selector remains opt-in; P2 has explicit runtime defaults. */
'use strict';

const SHMETRO_ASSET_CATEGORIES = Object.freeze(['signage', 'tvm', 'gate', 'security', 'surfaces', 'psd']);

function shmetroStationIdentity(input) {
  if (!input || !input.line || !input.station) throw new Error('SHMETRO requires a line and station');
  const line = typeof input.line === 'object' ? input.line : { lineNo: String(input.line) };
  const station = typeof input.station === 'object' ? input.station : { zh: String(input.station) };
  const name = station.zh || station.name;
  if (typeof name !== 'string' || !name.trim()) throw new Error('SHMETRO station name is missing');
  let lineNo = String(line.lineNo || line.id || '').replace(/^L/, '');
  if (!lineNo) throw new Error('SHMETRO stable line identity is missing');
  const legacyShared = line.id === 'L34' || line.name === '3/4号线' || lineNo === '34';
  const shared = !!line.shared || legacyShared;
  const lineNos = shared ? [...new Set(String(line.badge || (legacyShared ? '3/4' : '')).split('/').map(n => n.trim()).filter(Boolean))] : [lineNo];
  if (shared && (lineNos.length < 2 || !lineNos.includes(lineNo) && !legacyShared)) throw new Error('SHMETRO shared service identities are missing');
  if (shared) lineNo = lineNos.join('/');
  return {
    stationKey: lineNo + ':' + name, lineNo, lineNos, station: name,
    templateId: input.templateId || 'unspecified',
    platformSide: input.platformSide == null ? null : input.platformSide,
    // Dynamic identity is separate from the static asset key, including shared services.
    service: input.service == null ? null : JSON.parse(JSON.stringify(input.service)),
    halfPsd: station.halfPsd === true,
    specialVehicle: line.apm || lineNo === '41' ? 'apm' : line.maglev || lineNo === 'CF' ? 'maglev' : lineNo === '51' ? 'suburban' : null
  };
}

function resolveStationAssets(input, options = {}) {
  const identity = shmetroStationIdentity(input);
  const rules = options.rules || {};
  const catalog = options.catalog || {};
  const layers = [
    ['default', rules.defaults || {}],
    ['line', (rules.lines || {})[identity.lineNo] || {}],
    ['template', (rules.templates || {})[identity.templateId] || {}],
    ['line-template', (rules.lineTemplates || {})[identity.lineNo + ':' + identity.templateId] || {}],
    ['station', (rules.stations || {})[identity.stationKey] || {}]
  ];
  const assets = {};
  for (const category of SHMETRO_ASSET_CATEGORIES) {
    let sourceAssetId = null, selectedBy = 'default', enabled = options.enabled === true;
    for (const [scope, layer] of layers) {
      if (!Object.prototype.hasOwnProperty.call(layer, category)) continue;
      const value = layer[category]; selectedBy = scope;
      if (value === false || value == null) { sourceAssetId = null; enabled = false; }
      else if (typeof value === 'string') { sourceAssetId = value; enabled = options.enabled === true; }
      else { sourceAssetId = value.sourceAssetId || null; enabled = options.enabled === true && value.enabled !== false; }
    }
    if (Array.isArray(options.disabledCategories) && options.disabledCategories.includes(category)) enabled = false;
    const specialPsd = category === 'psd' && (identity.specialVehicle || identity.halfPsd || identity.templateId === 'double_island_passing');
    const available = sourceAssetId != null && Object.prototype.hasOwnProperty.call(catalog, sourceAssetId) && catalog[sourceAssetId] && !['excluded', 'fallback'].includes(catalog[sourceAssetId].status);
    const imported = enabled && available && !specialPsd;
    assets[category] = {
      sourceAssetId: imported ? sourceAssetId : null,
      candidateAssetId: sourceAssetId,
      status: imported ? 'imported' : 'retained-existing',
      selectedBy,
      fallbackReason: imported ? null : specialPsd ? 'existing-door-layout-contract' : !enabled ? 'phase-disabled' : sourceAssetId == null ? 'no-approved-profile' : 'asset-unavailable',
      placement: category === 'gate' || category === 'security' ? 'concourse-only' : 'existing-anchor-only'
    };
  }
  return { schema: 1, phase: 'P1', ...identity, assets };
}

const SHMETRO_P2_TVM_LINES = Object.freeze({ '1': 'tvm_line1', '2': 'tvm_line2', '3': 'tvm_line3', '4': 'tvm_line4', '9': 'tvm_line9' });

function resolveP2StationAssets(input, options = {}) {
  const identity = shmetroStationIdentity(input);
  const data = options.data || (typeof SHMETRO_DATA !== 'undefined' && SHMETRO_DATA ? SHMETRO_DATA : {});
  const catalog = options.catalog || data.assets || {};
  const serviceLine = identity.service && String(identity.service.lineNo || identity.service.line || '').replace(/^L/, '');
  const visualLine = identity.lineNos.length > 1 ? (identity.lineNos.includes(serviceLine) ? serviceLine : '3') : identity.lineNo;
  const defaults = {
    signage: 'sign_shell', tvm: SHMETRO_P2_TVM_LINES[visualLine] || 'tvm_line2',
    surfaces: 'surface_wall', gate: false, security: false, psd: false
  };
  const supplied = options.rules || {};
  const rules = { ...supplied, defaults: { ...defaults, ...(supplied.defaults || {}) } };
  const profile = resolveStationAssets(input, { ...options, catalog, rules, enabled: options.enabled !== false });
  profile.phase = 'P2'; profile.identity = identity;
  profile.artRule = SHMETRO_P2_TVM_LINES[visualLine] ? 'source-line-style' : 'project-generic-line2-shell';
  profile.artRuleReason = SHMETRO_P2_TVM_LINES[visualLine] ? 'Source TVM style for the service line' : 'Project art rule; not a surveyed station-specific machine';
  profile.assets.tvm.styleLineNo = SHMETRO_P2_TVM_LINES[visualLine] ? visualLine : '2';
  profile.assets.tvm.sourceFrontAxis = [-1, 0, 0];
  const surfaces = profile.assets.surfaces;
  surfaces.wall = { sourceAssetId: surfaces.sourceAssetId, surfaceId: 'wall', candidateAssetId: surfaces.candidateAssetId };
  surfaces.floor = { sourceAssetId: surfaces.status === 'imported' && catalog.surface_floor ? 'surface_floor' : null, surfaceId: 'floor', candidateAssetId: 'surface_floor' };
  for (const category of ['gate', 'security', 'psd']) profile.assets[category] = {
    sourceAssetId: null, candidateAssetId: null, status: 'retained-existing', selectedBy: 'phase-boundary',
    fallbackReason: category === 'psd' ? 'existing-door-layout-contract' : 'P3-not-enabled',
    placement: category === 'psd' ? 'existing-anchor-only' : 'concourse-only'
  };
  return profile;
}

const SHMETRO_P3_CATEGORIES = Object.freeze(['gate', 'security', 'monitor', 'aed']);
const SHMETRO_P3_GATE_STYLES = Object.freeze(['gate_2000_side', 'gate_2010_side', 'gate_2020_side']);

/* Configuration only: the actual nav floor and original gate anchors decide
   applicability in P3's layout pass. No line opening date is consulted. */
function resolveP3StationAssets(input, options = {}) {
  const identity = shmetroStationIdentity(input);
  const data = options.data || (typeof SHMETRO_DATA !== 'undefined' && SHMETRO_DATA ? SHMETRO_DATA : {});
  const catalog = options.catalog || data.assets || {};
  const rules = options.rules || {};
  const defaults = { gate: 'gate_2020_side', security: 'security_machine', monitor: 'platform_monitor_shell', aed: 'aed' };
  const layers = [
    ['default', { ...defaults, ...(rules.defaults || {}) }],
    ['line', (rules.lines || {})[identity.lineNo] || {}],
    ['template', (rules.templates || {})[identity.templateId] || {}],
    ['line-template', (rules.lineTemplates || {})[identity.lineNo + ':' + identity.templateId] || {}],
    ['station', (rules.stations || {})[identity.stationKey] || {}]
  ];
  const assets = {};
  for (const category of SHMETRO_P3_CATEGORIES) {
    let candidateAssetId = null, selectedBy = 'default', enabled = options.enabled !== false, provenance = 'project-art';
    for (const [scope, layer] of layers) {
      if (!Object.prototype.hasOwnProperty.call(layer, category)) continue;
      const value = layer[category]; selectedBy = scope;
      candidateAssetId = typeof value === 'string' ? value : value && value.sourceAssetId || null;
      enabled = options.enabled !== false && value !== false && value != null && !(typeof value === 'object' && value.enabled === false);
      provenance = typeof value === 'object' && value.provenance ? String(value.provenance) : 'project-art';
    }
    if ((options.disabledCategories || []).includes(category)) enabled = false;
    const source = Object.prototype.hasOwnProperty.call(catalog, candidateAssetId) && catalog[candidateAssetId];
    const available = source && !['excluded', 'fallback'].includes(source.status);
    const safeGate = category !== 'gate' || SHMETRO_P3_GATE_STYLES.includes(candidateAssetId);
    const reason = !enabled ? 'phase-disabled' : !candidateAssetId ? 'no-approved-profile' : !safeGate ? 'static-open-side-required' : !available ? 'asset-unavailable' : 'layout-validation-required';
    assets[category] = { candidateAssetId, sourceAssetId: enabled && available && safeGate ? candidateAssetId : null,
      status: enabled && available && safeGate ? 'candidate' : 'retained-existing', selectedBy, provenance,
      reason, fallbackReason: reason === 'layout-validation-required' ? null : reason,
      placement: category === 'gate' ? 'original-concourse-gate-anchor-only' : 'concourse-safe-slot-only' };
  }
  return { schema: 1, phase: 'P3', ...identity, stationId: identity.stationKey, identity,
    artRule: 'project-art', artRuleReason: 'Explicit project art configuration; not a surveyed station generation or a line-opening-year inference',
    applicability: 'actual-nav-floor-and-original-anchors', status: 'configuration-only', assets };
}

const SHMETRO_P4_CATEGORIES = Object.freeze(['bottomPanel', 'topPanel']);
const SHMETRO_P4_SOURCE_ASSETS = Object.freeze({ bottomPanel: 'psd_glass_bottom_single', topPanel: 'psd_glass_top_single' });
// Half-height safety doors are a different source family: erailing_glass_1 only models the
// lower metre of the opening and ships separate left/right leaves. It is not a vertical
// slice of the full-height glass, so half-height stations never take the full-height panels.
const SHMETRO_P4_HALF_SOURCE_ASSETS = Object.freeze({ left: 'psd_erailing_bottom_left', right: 'psd_erailing_bottom_right' });
function resolveP4StationAssets(input, options = {}) {
  const identity = shmetroStationIdentity(input);
  const halfHeight = identity.halfPsd === true && identity.specialVehicle !== 'apm';
  const sourceCompatible = halfHeight || (identity.halfPsd !== true && identity.specialVehicle !== 'apm');
  const data = options.data || (typeof SHMETRO_DATA !== 'undefined' && SHMETRO_DATA ? SHMETRO_DATA : {});
  const catalog = options.catalog || data.assets || {};
  const rules = options.rules || {};
  const layers = [
    ['default', { ...SHMETRO_P4_SOURCE_ASSETS, ...(rules.defaults || {}) }],
    ['line', (rules.lines || {})[identity.lineNo] || {}],
    ['template', (rules.templates || {})[identity.templateId] || {}],
    ['line-template', (rules.lineTemplates || {})[identity.lineNo + ':' + identity.templateId] || {}],
    ['station', (rules.stations || {})[identity.stationKey] || {}]
  ];
  const assets = {};
  for (const category of SHMETRO_P4_CATEGORIES) {
    let candidateAssetId = null, selectedBy = 'default', enabled = options.enabled !== false;
    for (const [scope, layer] of layers) {
      if (!Object.prototype.hasOwnProperty.call(layer, category)) continue;
      const value = layer[category]; selectedBy = scope;
      candidateAssetId = typeof value === 'string' ? value : value && value.sourceAssetId || null;
      enabled = options.enabled !== false && value !== false && value != null && !(typeof value === 'object' && value.enabled === false);
    }
    if ((options.disabledCategories || []).includes(category)) enabled = false;
    const source = candidateAssetId && Object.prototype.hasOwnProperty.call(catalog, candidateAssetId) ? catalog[candidateAssetId] : null;
    const available = !!(source && !['excluded', 'fallback'].includes(source.status));
    // The half-height source has no upper half at all; it must not be stretched into one.
    const halfNoUpper = halfHeight && category === 'topPanel';
    const allowed = candidateAssetId === SHMETRO_P4_SOURCE_ASSETS[category];
    const reason = !sourceCompatible ? (identity.specialVehicle === 'apm' ? 'apm-source-not-adapted' : 'half-height-source-not-adapted')
      : halfNoUpper ? 'half-height-source-has-no-upper-panel'
        : !enabled ? 'phase-disabled' : !candidateAssetId ? 'no-approved-profile' : !allowed ? 'unsupported-panel-source' : !available ? 'asset-unavailable' : null;
    const canImport = sourceCompatible && enabled && allowed && available && !halfNoUpper;
    assets[category] = { candidateAssetId: halfNoUpper ? null : candidateAssetId, sourceAssetId: canImport ? candidateAssetId : null,
      status: canImport ? 'candidate' : 'retained-existing', selectedBy,
      fallbackReason: reason, placement: 'existing-PSDGroup-moving-leaf-only' };
  }
  if (halfHeight) {
    // One opening, two mirrored source leaves; the runtime picks by moving-leaf direction.
    const left = SHMETRO_P4_HALF_SOURCE_ASSETS.left, right = SHMETRO_P4_HALF_SOURCE_ASSETS.right;
    const enabled = options.enabled !== false && !(options.disabledCategories || []).includes('bottomPanel');
    const available = [left, right].every(id => catalog[id] && !['excluded', 'fallback'].includes(catalog[id].status));
    const canImport = enabled && available;
    assets.bottomPanel = { candidateAssetId: left, sourceAssetId: canImport ? left : null, pair: { left, right },
      panelMode: 'half-single', status: canImport ? 'candidate' : 'retained-existing', selectedBy: 'half-height-source',
      fallbackReason: canImport ? null : !enabled ? 'phase-disabled' : 'asset-unavailable',
      placement: 'existing-PSDGroup-moving-leaf-only' };
  }
  const fullApplicable = identity.halfPsd !== true && identity.specialVehicle !== 'apm';
  const fullEnabled = fullApplicable && options.enabled !== false && !(options.disabledCategories || []).some(category => SHMETRO_P4_CATEGORIES.includes(category));
  const fullIds = data.psd && Array.isArray(data.psd.assetIds) ? data.psd.assetIds : [];
  const fullAvailable = fullIds.length > 0 && fullIds.every(id => catalog[id] && catalog[id].status === 'adapted');
  const fullHeight = { status: fullEnabled && fullAvailable ? 'adapted' : 'retained-existing',
    fallbackReason: !fullApplicable ? identity.specialVehicle === 'apm' ? 'apm-source-not-adapted' : 'half-height-separate-source'
      : !fullEnabled ? 'phase-disabled' : !fullAvailable ? 'full-height-source-unavailable' : null,
    renderer: data.psd && (data.psd.renderer || data.psd.source) || null, sourceAssetIds: fullIds };
  return { schema: 1, phase: 'P4', ...identity, stationId: identity.stationKey, identity,
    applicability: 'existing-door-leaves-and-door-state-only', status: 'configuration-only', fullHeight, assets };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SHMETRO_ASSET_CATEGORIES, shmetroStationIdentity, resolveStationAssets, SHMETRO_P2_TVM_LINES, resolveP2StationAssets, SHMETRO_P3_CATEGORIES, SHMETRO_P3_GATE_STYLES, resolveP3StationAssets, SHMETRO_P4_CATEGORIES, SHMETRO_P4_SOURCE_ASSETS, SHMETRO_P4_HALF_SOURCE_ASSETS, resolveP4StationAssets };
}

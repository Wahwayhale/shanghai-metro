/* Full-height SHMETRO PSD renderer adapter. Source geometry is generated offline; live service text stays project-owned. */
'use strict';

const shmetroP4DisplayImageCache = new WeakMap();
function shmetroP4DisplayImages(data, createImage) {
  if (shmetroP4DisplayImageCache.has(data)) return shmetroP4DisplayImageCache.get(data);
  const cache = { images: {}, version: 0, pending: 0, errors: [], subscribers: new Set() };
  shmetroP4DisplayImageCache.set(data, cache);
  const changed = () => { cache.version++; if (!cache.pending) { const callbacks = [...cache.subscribers]; cache.subscribers.clear(); callbacks.forEach(callback => callback()); } };
  const sources = Object.entries(data.textures || {}).filter(([, source]) => /^assets\/shmetro\/textures\/rendering\/(arrow|loopline)_(left|right)\.png$/.test(source.sourcePath || ''));
  cache.pending = sources.length;
  for (const [id, source] of sources) {
    const key = source.sourcePath.replace('assets/shmetro/', 'shmetro:');
    let image;
    try { image = createImage ? createImage() : typeof Image !== 'undefined' ? new Image() : null; }
    catch (_) { cache.errors.push(key); cache.pending--; changed(); continue; }
    if (!image || typeof image !== 'object') { cache.errors.push(key); cache.pending--; changed(); continue; }
    image.onload = () => { cache.images[key] = image; cache.images[id] = image; cache.pending--; changed(); };
    image.onerror = () => { cache.errors.push(key); cache.pending--; changed(); };
    image.src = source.dataUri;
  }
  return cache;
}

function clearShmetroP4DisplayImages(data) { return !!data && shmetroP4DisplayImageCache.delete(data); }

function shmetroP4DisplayContent(context, service = {}) {
  const route = service.route || context.route || {}, line = service.line || context.line || {};
  const definition = route.def && typeof route.def === 'object' ? route.def : route;
  const station = context.station || {}, source = Array.isArray(route.stations) ? route.stations : [];
  const plan = Array.isArray(definition.stopPlan) ? definition.stopPlan : Array.isArray(route.stopPlan) ? route.stopPlan : null;
  const stopPlan = plan === null ? null : new Set(plan);
  const isServed = item => typeof item.served === 'boolean' ? item.served : !stopPlan || stopPlan.has(source.indexOf(item));
  const direction = service.direction === -1 ? -1 : service.direction === 1 ? 1 : context.travelDirection === -1 ? -1 : 1;
  let index = source.indexOf(station);
  if (index < 0) index = source.findIndex(item => item && item.zh === station.zh);
  const ordered = (direction < 0 ? source.slice().reverse() : source.slice()).filter(item => item && !item.synthetic);
  const current = ordered.findIndex(item => item === station || item.zh === station.zh);
  const destinationValue = service.destination || (route.loop ? null : ordered[ordered.length - 1]);
  const destination = typeof destinationValue === 'string' ? destinationValue : destinationValue && destinationValue.zh || (route.loop ? (direction < 0 ? '外环' : '内环') : '');
  const destinationEn = typeof destinationValue === 'object' && destinationValue ? destinationValue.en || destinationValue.zh : route.loop ? (direction < 0 ? 'OUTER CIRCLE' : 'INNER CIRCLE') : destination;
  const following = current < 0 ? [] : ordered.slice(current + 1).concat(route.loop ? ordered.slice(0, current) : []);
  const nextStation = following.find(isServed) || null;
  const no = String(line.lineNo || line.id || '').replace(/^L/, '');
  const transferLines = {};
  const transferCatalog = service.transferLines || context.transferLines || [];
  for (const item of Array.isArray(transferCatalog) ? transferCatalog : Object.values(transferCatalog)) {
    if (!item || !item.color) continue;
    const id = String(item.lineNo || item.id || '').replace(/^L/, '');
    const value = { name: item.name || (id ? id + '号线' : ''), lineNo: id, color: item.color };
    for (const key of [item.id, id, item.name, id ? id + '号线' : null]) if (key) transferLines[key] = value;
  }
  const a = direction * (context.inward === -1 ? -1 : 1) > 0;
  const arrowDirection = Number.isInteger(service.arrowDirection) && service.arrowDirection >= 0 && service.arrowDirection <= 3 ? service.arrowDirection
    : Number.isInteger(context.arrowDirection) && context.arrowDirection >= 0 && context.arrowDirection <= 3 ? context.arrowDirection
      : (a ? 1 : 0) + ((direction > 0 ? !a : a) ? 2 : 0);
  return { schema: 1, station: station.zh || '', stationEn: station.en || station.zh || '',
    lineNo: no, lineName: line.name || (no ? no + '号线' : ''), color: line.color || '#263d4b',
    routeId: definition.id || definition.routeId || route.id || route.routeId || null, variantId: definition.serviceVariantId || route.serviceVariantId || 'std', direction,
    destination, destinationEn: destinationEn || destination, next: nextStation ? nextStation.zh : '', nextEn: nextStation ? nextStation.en || nextStation.zh : '',
    loop: route.loop === true, stationIndex: index, arrowDirection, arrowLeft: (arrowDirection & 1) > 0, arrowStateSelection: 'project-track-facing-adaptation',
    platformName: service.platformName || context.platformName || '', lineNameEn: line.en || line.nameEn || '', transferLines,
    sourceStations: source.filter(item => item && !item.synthetic).map(item => ({ zh: item.zh || '', en: item.en || item.zh || '', current: item === station || item.zh === station.zh, served: isServed(item), transfer: item.transfer || item.tr || [] })),
    stations: ordered.map((item, i) => ({ zh: item.zh || '', en: item.en || item.zh || '', current: i === current, served: isServed(item), passed: current >= 0 && i < current,
      transfer: Array.isArray(item.transfer) ? item.transfer.slice() : item.transfer || null })) };
}
function shmetroP4DrawDisplay(kind, content, createCanvas, options = {}) {
  const draw = typeof shmetroP4SourceCanvas === 'function' ? shmetroP4SourceCanvas : require('./38_shmetro_psd_canvas').shmetroP4SourceCanvas;
  // Original RMG consumes adjacent service stops. Keep the all-station map intact;
  // only its runin input copy omits unserved stops while retaining the current station.
  const serviceStops = kind === 'runin' && Array.isArray(content.sourceStations) && content.sourceStations.some(item => item && item.served === false);
  const displayContent = serviceStops ? { ...content, sourceStations: content.sourceStations.filter(item => item && (item.current || item.served !== false)) } : content;
  const canvas = draw(kind, displayContent, createCanvas, options);
  if (serviceStops && canvas.shmetroP4SourceRecord) Object.assign(canvas.shmetroP4SourceRecord, {
    serviceStopAdaptation: 'project-live-served-stops-runin-only', sourceStationCount: content.sourceStations.length, serviceStationCount: displayContent.sourceStations.length });
  return canvas;
}
/* RenderShanghaiPSDTop.render/lambda$render$2: one continuous same-kind group, 400px source height. */
function shmetroP4TopFaceSpan(left, right) {
  if (![left, right].every(value => Number.isInteger(value) && value >= 0)) throw new Error('invalid-top-neighbour-count');
  const sidePadding = .0078125, width = left + right + 1 - sidePadding * 2;
  return { left, right, width, height: .4375, topPadding: .46875, bottomPadding: .09375, sidePadding,
    x0: left === 0 ? sidePadding : 0, x1: 1 - (right === 0 ? sidePadding : 0),
    u0: (left - (left === 0 ? 0 : sidePadding)) / width,
    u1: (width - right + (right === 0 ? 0 : sidePadding)) / width,
    sourcePlaneX: .378125, sourceCenterY: .3125, nativeWidth: Math.floor(width / .4375 * 400) };
}

function shmetroP4EndVariant(state = {}) {
  const left = state.touchingLeft || 'none', right = state.touchingRight || 'none', side = state.side || 'single';
  if (!['none', 'air', 'door'].includes(left) || !['none', 'air', 'door'].includes(right) || !['single', 'left', 'right', 'middle'].includes(side)) throw new Error('invalid-source-end-state');
  if (left === 'none' && right === 'none') return side;
  return { 'door:none': 'left_door', 'air:none': 'left_air', 'none:door': 'right_door', 'none:air': 'right_air',
    'door:air': 'right_door', 'air:door': 'left_door', 'air:air': 'both' }[left + ':' + right] || null;
}
function shmetroP4FullLayout(context, data) {
  const source = data && data.psd;
  if (!source || !source.moving || !source.fixed || !source.end) throw new Error('full-height-source-unavailable');
  const fit = typeof fitShmetroAsset === 'function' ? fitShmetroAsset : require('./36_shmetro_station').fitShmetroAsset;
  const leaves = context.leaves || [], openings = context.openings || [], segments = context.fixedSegments || [];
  const { height, baseY, leafX, leafW, inward, zMin, zMax } = context;
  if (![height, baseY, leafX, leafW, inward, zMin, zMax, context.openDist].every(Number.isFinite) || height <= 1.6 || leafW <= 0 || ![-1, 1].includes(inward) || context.openDist < 0 || zMax <= zMin
    || !leaves.length || !openings.length || leaves.length !== openings.length * 2 || !openings.every(Number.isFinite)) throw new Error('invalid-full-height-context');
  const entries = [], variants = { middle: 0, end: 0, destination: 0, railmap: 0, runin: 0 };
  const groups = new Map();
  const choose = (family, half, side) => {
    const table = source[family] || {};
    const value = table[half] && table[half][side] || table[side] && table[side][half];
    const id = typeof value === 'string' ? value : value && value.assetId;
    if (!id || !data.assets[id] || data.assets[id].status !== 'adapted') throw new Error('full-height-variant-unavailable:' + family + ':' + half + ':' + side);
    return id;
  };
  const place = (assetId, role, anchor, size, moving = false, leafIndex = null, dir = 0, travelFactor = 1) => {
    const asset = data.assets[assetId], mount = asset.mount || {};
    const widthX = mount.widthAxis === 'X';
    const rotation = widthX ? (mount.front === '+Z' ? inward * Math.PI / 2 : -inward * Math.PI / 2) : mount.front === '-X' ? inward > 0 ? Math.PI : 0 : inward < 0 ? Math.PI : 0;
    const target = widthX ? [size[2], size[1], size[0]] : size;
    const reference = role === 'header' ? (source.header && source.header.referenceBounds || { min: [0, 0, 0], max: [1, 1, 1] }) : mount.referenceBounds;
    const matrix = fit(reference ? { bounds: reference } : asset, anchor, target, rotation, false).matrix;
    const key = role + ':' + assetId;
    if (!groups.has(key)) { const entry = { assetId, role, moving, placements: [] }; groups.set(key, entry); entries.push(entry); }
    groups.get(key).placements.push({ matrix, leafIndex, dir, travelFactor });
  };
  const panelH = (height - .06) / 2, depth = context.leafDepth || .065;
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i]; if (!leaf || !Number.isFinite(leaf.z) || ![-1, 1].includes(leaf.dir)) throw new Error('invalid-full-height-leaf');
    const door = Math.floor(i / 2), atEnd = door === 0 || door === openings.length - 1;
    /* Source LEFT translates +local-X, RIGHT -local-X before Ry(-facing)/Rx(180).
       Fit front -Z toward the platform, so the source side follows dir * inward. */
    const side = leaf.dir * inward > 0 ? 'left' : 'right';
    for (const [half, y] of [['bottom', baseY + .03 + panelH / 2], ['top', baseY + height - .03 - panelH / 2]]) {
      if (atEnd && source.moving.end) {
        const pair = source.moving.end[half] && source.moving.end[half][side];
        for (const [layer, travelFactor, widthOffset, depthOffset] of [['layer1', 1, -1, -1], ['layer2', .5, 1, 1]]) {
          const id = pair && pair[layer];
          if (!id || !data.assets[id] || data.assets[id].status !== 'adapted') throw new Error('full-height-end-layer-unavailable:' + half + ':' + side + ':' + layer);
          place(id, 'end-moving-' + half + '-' + layer, { x: leafX + inward * depthOffset * depth / 4, y, z: leaf.z + leaf.dir * widthOffset * leafW / 4 },
            [depth / 2, panelH, leafW / 2], true, i, leaf.dir, travelFactor);
        }
      } else {
        const id = choose('moving', half, side);
        place(id, (atEnd ? 'end' : 'middle') + '-moving-' + half, { x: leafX, y, z: leaf.z }, [depth, panelH, leafW], true, i, leaf.dir);
      }
    }
    variants[atEnd ? 'end' : 'middle']++;
  }
  if (source.lights && source.lights.available) {
    for (const leaf of leaves) {
      const side = leaf.dir * inward > 0 ? 'left' : 'right';
      for (const state of ['off', 'on']) {
        const assetId = source.lights.assets && source.lights.assets[side] && source.lights.assets[side][state];
        const asset = assetId && data.assets[assetId];
        if (!asset || asset.status !== 'adapted' || !asset.mount || !asset.mount.referenceBounds) throw new Error('full-height-light-source-unavailable:' + side + ':' + state);
        // The source renderer schedules lights from its copied CLOSED base matrix before adding door travel.
        place(assetId, 'light-' + state + '-' + side, { x: leafX, y: baseY + height - .03 - panelH / 2, z: leaf.z }, [depth, panelH, leafW]);
        groups.get('light-' + state + '-' + side + ':' + assetId).lightState = state;
      }
    }
  }
  const fixedX = leafX - inward * .08;
  for (let s = 0; s < segments.length; s++) {
    const segment = segments[s];
    if (!segment || !Number.isFinite(segment.c) || !Number.isFinite(segment.w) || segment.w <= 0) throw new Error('invalid-full-height-fixed-segment');
    const count = Math.max(1, Math.ceil(segment.w)), width = segment.w / count;
    for (let i = 0; i < count; i++) {
      const end = s === 0 && i === 0 || s === segments.length - 1 && i === count - 1;
      const side = count === 1 ? 'single' : i === 0 ? 'left' : i === count - 1 ? 'right' : 'middle';
      const endVariant = end ? shmetroP4EndVariant({ side,
        touchingLeft: s === 0 && i === 0 ? 'air' : i === 0 ? 'door' : 'none',
        touchingRight: s === segments.length - 1 && i === count - 1 ? 'air' : i === count - 1 ? 'door' : 'none' }) : side;
      if (!endVariant) throw new Error('unsupported-source-end-state');
      for (const [half, y] of [['bottom', baseY + .03 + panelH / 2], ['top', baseY + height - .03 - panelH / 2]]) {
        place(choose(end ? 'end' : 'fixed', half, endVariant), (end ? 'end' : 'middle') + '-fixed-' + half + '-' + endVariant,
          { x: fixedX, y, z: segment.c - segment.w / 2 + width * (i + .5) }, [.13, panelH, width]);
      }
      variants[end ? 'end' : 'middle']++;
    }
  }
  const headH = Number.isFinite(context.headH) && context.headH > 0 ? context.headH : .56;
  const headerTable = source.header || source.top || {};
  const headerId = typeof headerTable === 'string' ? headerTable : headerTable.assetId || headerTable.single;
  const retainedHeader = !headerId || !data.assets[headerId] || data.assets[headerId].status !== 'adapted';
  if (retainedHeader && !(context.legacyHeaderObjects || []).length) throw new Error('full-height-header-source-unavailable');
  const headerCells = [];
  segments.forEach((segment, section) => {
    const count = Math.max(1, Math.ceil(segment.w)), width = segment.w / count;
    const kind = count === 1 ? 'blank' : section % 2 ? 'railmap' : 'destination';
    for (let i = 0; i < count; i++) headerCells.push({ kind, z: segment.c - segment.w / 2 + width * (i + .5), width });
  });
  const halfOpen = context.halfOpen || .86;
  openings.forEach(z => { for (const dir of [-1, 1]) headerCells.push({ kind: 'runin', z: z + dir * halfOpen / 2, width: halfOpen }); });
  headerCells.sort((a, b) => a.z - b.z);
  if (!retainedHeader) headerCells.forEach((cell, i) => {
    // Source left/right are facing-relative: +X-facing left caps occupy +Z.
    const variant = headerTable.variants && (i === 0 ? (inward > 0 ? headerTable.variants.rightEnd : headerTable.variants.leftEnd)
      : i === headerCells.length - 1 ? (inward > 0 ? headerTable.variants.leftEnd : headerTable.variants.rightEnd) : headerTable.variants.body);
    place(variant || headerId, 'header', { x: fixedX, y: baseY + height + headH / 2, z: cell.z }, [.19, headH, cell.width]);
  });
  const topBase = baseY + height + headH, topHeight = context.ceilY - topBase;
  if (!retainedHeader && Number.isFinite(topHeight) && topHeight > .1) {
    const count = Math.max(1, Math.ceil((zMax - zMin) / 2)), width = (zMax - zMin) / count;
    for (let i = 0; i < count; i++) place(choose('fixed', 'top', 'middle'), 'upper-infill', { x: fixedX, y: topBase + topHeight / 2, z: zMin + width * (i + .5) }, [.06, topHeight, width]);
  }
  // Mirrors getTextureNumber: a same-kind contiguous run is one texture, with padding only at its ends.
  const runs = [];
  for (const cell of headerCells) {
    const previous = runs[runs.length - 1], start = cell.z - cell.width / 2, end = cell.z + cell.width / 2;
    if (previous && previous.kind === cell.kind && Math.abs(previous.end - start) < 1e-6) { previous.end = end; previous.cells++; }
    else runs.push({ kind: cell.kind, start, end, cells: 1 });
  }
  const displays = [], displayGroups = new Map();
  const multiply = (a, b) => { const out = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return out; };
  for (const run of runs) {
    if (run.kind === 'blank' || run.cells < 2) continue;
    const span = shmetroP4TopFaceSpan(0, run.cells - 1), width = run.end - run.start;
    const nativeWidth = run.kind === 'runin' ? 1816 : span.nativeWidth;
    const key = run.kind + ':' + run.cells;
    if (!displayGroups.has(key)) { const entry = { key, kind: run.kind, nativeWidth, sourceSpan: span, placements: [] }; displays.push(entry); displayGroups.set(key, entry); }
    const baseAsset = { bounds: !retainedHeader ? (headerTable.referenceBounds || { min: [0, 0, 0], max: [1, 1, 1] }) : { min: [0, 0, 0], max: [.375, 1, 1] } };
    const virtualAsset = { bounds: { min: [baseAsset.bounds.min[0], baseAsset.bounds.min[1], 0], max: [baseAsset.bounds.max[0], baseAsset.bounds.max[1], run.cells] } };
    const matrix = fit(virtualAsset, { x: fixedX, y: baseY + height + headH / 2, z: (run.start + run.end) / 2 }, [.19, headH, width], inward < 0 ? Math.PI : 0, false).matrix;
    const face = [0,0,-span.width,0,0,span.height,0,0,1,0,0,0,span.sourcePlaneX,span.sourceCenterY,run.cells / 2,1];
    displayGroups.get(key).placements.push({ matrix: multiply(matrix, face) }); variants[run.kind]++;
  }
  return { entries, variants, displays, retainedHeader, retainedLights: !(source.lights && source.lights.available), source: source.renderer || source.source || null, renderAdaptation: source.renderAdaptation || null };
}

function createShmetroP4FullHeight(context) {
  const three = context.THREE || THREE, data = context.data || SHMETRO_DATA, options = context.options || {};
  const profile = context.profile || {}, parent = context.parent, roots = [], legacy = (context.legacyObjects || [context.baseMesh]).filter(Boolean);
  const previousVisibility = new Map(legacy.map(object => [object, object.visible]));
  let status = 'retained-existing', reason = 'full-height-source-unavailable', locked = options.locked === true, lockReason = locked ? 'locked-before-assembly' : null;
  let appliedOpen = 0, matricesApplied = false, layout = null, dynamicKey = null;
  let lastService = null;
  const record = { schema: 3, phase: 'P4', panelMode: 'full-source', stationKey: profile.stationKey || '', lineNo: profile.lineNo || '',
    templateId: profile.templateId || context.templateId, halfPsd: false, specialVehicle: profile.specialVehicle || null,
    height: context.height, inward: context.inward, doorLeaves: (context.leaves || []).length, doorPositions: 'existing-openings-only',
    renderer: data.psd && data.psd.renderer || null, variants: {}, layout: [], dynamic: null, panels: {} };
  Object.defineProperties(record, { status: { enumerable: true, get: () => status }, fallbackReason: { enumerable: true, get: () => reason },
    locked: { enumerable: true, get: () => locked }, lockReason: { enumerable: true, get: () => lockReason } });
  if (!Array.isArray(parent.userData.shmetroP4Doors)) parent.userData.shmetroP4Doors = [];
  parent.userData.shmetroP4Doors.push(record);
  const showLegacy = fallbackReason => {
    matricesApplied = false; dynamicKey = null; lastService = null; status = roots.length ? 'fallback' : 'retained-existing'; reason = fallbackReason;
    legacy.forEach(object => { object.visible = previousVisibility.get(object); }); roots.forEach(root => { root.visible = false; }); return false;
  };
  const retainedHeader = new Set(context.legacyHeaderObjects || []), retainedLights = new Set(context.legacyLightObjects || []);
  const hideLegacy = () => { legacy.forEach(object => { object.visible = !!(layout && (layout.retainedHeader && retainedHeader.has(object) || layout.retainedLights && retainedLights.has(object))) && previousVisibility.get(object); });
    if (layout) layout.entries.forEach(entry => { entry.root.visible = !entry.lightState || entry.lightState === record.lightState; }); };
  const retained = () => ({ record, assemblies: roots, setOpen() { return false; }, setLocked(value, why) { locked = value === true; lockReason = locked ? why || 'locked' : null; }, setService() { return false; }, isLocked: () => locked });
  if (options.enabled === false || (options.disabledCategories || []).some(key => ['bottomPanel', 'topPanel'].includes(key))) { showLegacy('phase-disabled'); return retained(); }
  if (profile.fullHeight && profile.fullHeight.status !== 'adapted') { showLegacy(profile.fullHeight.fallbackReason || 'full-height-source-unavailable'); return retained(); }
  if (profile.assets && Object.values(profile.assets).some(asset => asset.status !== 'candidate')) { showLegacy(Object.values(profile.assets).find(asset => asset.status !== 'candidate').fallbackReason || 'asset-unavailable'); return retained(); }
  const library = context.library || null;
  const assemble = context.assemble || (library ? (...args) => library.assemble(...args) : shmetroAssemble);
  const setFace = context.setDynamicFace || (library ? (...args) => library.setDynamicFace(...args) : shmetroSetDynamicFace);
  const override = context.override && context.override.values || {};
  const common = { ...context, ...override };
  try { layout = shmetroP4FullLayout(common, data); }
  catch (error) { showLegacy(error.message || String(error)); return retained(); }
  legacy.forEach(object => object.traverse(node => { if (node.isMesh) node.userData.noMerge = true; }));
  record.variants = { ...layout.variants }; record.renderer = layout.source;
  // Keep only the scalar/segment inputs required to rebuild this exact read-only layout oracle.
  record.layoutInputs = { zMin: Number.isFinite(common.zMin) ? common.zMin : null, zMax: Number.isFinite(common.zMax) ? common.zMax : null,
    halfOpen: common.halfOpen || .86, headH: Number.isFinite(common.headH) && common.headH > 0 ? common.headH : .56,
    ceilY: Number.isFinite(common.ceilY) ? common.ceilY : null,
    fixedSegments: Array.isArray(common.fixedSegments) ? common.fixedSegments.map(segment => ({ c: segment.c, w: segment.w })) : [] };
  record.renderAdaptation = { ...(layout.renderAdaptation || {}), header: layout.retainedHeader ? 'existing-header-base: external-MTR-model-unavailable' : 'source', lights: data.psd.lights || null };
  record.layout = layout.entries.map(entry => ({ role: entry.role, assetId: entry.assetId, moving: entry.moving, lightState: entry.lightState || null, count: entry.placements.length }));
  record.panels = Object.fromEntries(layout.entries.map((entry, i) => [entry.role + ':' + i, entry.assetId]));
  record.displayRule = 'project-role-placement: door=runin; multi-cell fixed spans=destination/railmap; single=blank';
  record.displays = layout.displays.map(display => ({ key: display.key, kind: display.kind, nativeWidth: display.nativeWidth, sourceSpan: display.sourceSpan, count: display.placements.length }));
  record.displayAdaptations = {};
  const displayMeshes = [];
  const imageCache = context.displayImages ? { images: context.displayImages, version: 0, pending: 0, errors: [] } : shmetroP4DisplayImages(data, context.createImage);
  Object.defineProperty(record, 'displayImages', { enumerable: true, get: () => ({ pending: imageCache.pending, errors: imageCache.errors.slice(), version: imageCache.version }) });
  let lastImageVersion = -1, serviceInput = {};
  const setService = (service = {}) => {
    const serviceLine = service.line || common.line || {}, serviceRoute = service.route || common.route || {}, destination = service.destination || null;
    const definition = serviceRoute.def && typeof serviceRoute.def === 'object' ? serviceRoute.def : serviceRoute;
    const plan = Array.isArray(definition.stopPlan) ? definition.stopPlan : Array.isArray(serviceRoute.stopPlan) ? serviceRoute.stopPlan : null;
    const nextRefs = [serviceLine, serviceLine.color, serviceLine.name, serviceLine.en, serviceRoute, serviceRoute.stations,
      serviceRoute.id, serviceRoute.routeId, serviceRoute.serviceVariantId, serviceRoute.def, definition.id, definition.routeId, definition.serviceVariantId, plan, plan && plan.join(','),
      service.direction || common.travelDirection, destination, destination && destination.zh, destination && destination.en, service.arrowDirection, service.platformName];
    if (dynamicKey && lastService && imageCache.version === lastImageVersion && nextRefs.every((value, i) => value === lastService[i])) return true;
    if (imageCache.errors.length) return showLegacy('full-height-source-image-decode-failed:' + imageCache.errors.join(','));
    serviceInput = service;
    const content = shmetroP4DisplayContent(common, service), key = JSON.stringify(content) + ':images:' + imageCache.version;
    if (key !== dynamicKey) {
      try {
        const owner = roots.find(root => root.userData.shmetro.status === 'assembled');
        if (!owner) return false;
        for (const display of layout.displays) {
          const canvas = shmetroP4DrawDisplay(display.kind, content, context.createCanvas, { nativeWidth: display.nativeWidth, maxWidth: 1536, images: imageCache.images, arrowDirection: content.arrowDirection });
          const mesh = setFace(owner, display.key, canvas, { placements: display.placements, contentKey: display.key + ':' + key, lit: true, side: three.FrontSide, color: 0xbfbfbf });
          record.displayAdaptation = canvas.shmetroP4SourceRecord || null;
          record.displayAdaptations[display.key] = canvas.shmetroP4SourceRecord || null;
          if (!displayMeshes.includes(mesh)) displayMeshes.push(mesh);
        }
        record.dynamic = content; dynamicKey = key;
      } catch (error) { showLegacy('full-height-display-failed:' + (error.message || String(error))); return false; }
    }
    lastService = nextRefs; lastImageVersion = imageCache.version;
    // If a transient Canvas failure exposed the legacy PSD, a successful service redraw
    // immediately restores source roots at their last healthy opening without recursion.
    return status === 'fallback' ? setOpen(appliedOpen) : true;
  };
  try {
    for (const entry of layout.entries) {
      const root = assemble(entry.assetId, entry.placements.map(value => ({ matrix: value.matrix })), { enabled: true, fallback: meta => showLegacy(meta && meta.reason || 'asset-assembly-failed') });
      root.userData.shmetroP4 = { stationKey: record.stationKey, sourceAssetId: entry.assetId, panel: entry.role, moving: entry.moving };
      parent.add(root); roots.push(root); entry.root = root;
      root.traverse(mesh => { if (mesh.isInstancedMesh) {
        mesh.userData.noMerge = true;
        if (!mesh.boundingSphere) mesh.computeBoundingSphere();
        // Unlike a one-block tile-entity box, this sphere includes every fitted instance.
        // A one-time full-travel expansion contains all sliding poses, including telescopic t/2.
        if (entry.moving && mesh.boundingSphere) mesh.boundingSphere.radius += common.openDist;
        mesh.frustumCulled = true;
      } });
    }
  } catch (error) { showLegacy('full-height-assembly-failed:' + (error.message || String(error))); return retained(); }
  const setOpen = value => {
    if (!Number.isFinite(value)) return showLegacy('invalid-door-state');
    if (roots.length !== layout.entries.length || roots.some(root => root.userData.shmetro.status !== 'assembled')) return showLegacy('asset-assembly-failed');
    const t = locked && value > appliedOpen ? appliedOpen : Math.max(0, Math.min(1, value));
    const changed = !matricesApplied || t !== appliedOpen;
    try {
      for (const entry of layout.entries) {
        const meshes = []; entry.root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.userData.shmetroAssetId === entry.assetId) meshes.push(mesh); });
        if (meshes.length !== data.assets[entry.assetId].batches.length || meshes.some(mesh => mesh.count !== entry.placements.length)) throw new Error('panel-batch-instance-count-mismatch');
        if (changed && entry.moving) for (const mesh of meshes) {
          entry.placements.forEach((placement, index) => {
            const matrix = placement.matrix.slice(); matrix[14] += placement.dir * common.openDist * placement.travelFactor * t;
            mesh.setMatrixAt(index, new three.Matrix4().fromArray(matrix));
          }); mesh.instanceMatrix.needsUpdate = true;
        }
      }
      if (!dynamicKey && !setService()) return false;
      appliedOpen = t; matricesApplied = true; status = locked ? 'locked' : 'assembled'; reason = locked ? lockReason || 'locked' : null;
      record.lightState = t > 0 ? 'on' : 'off'; hideLegacy(); return true;
    } catch (error) { return showLegacy('panel-update-failed:' + (error.message || String(error))); }
  };
  const setLocked = (value, why) => { locked = value === true; lockReason = locked ? why || 'locked' : null; if (status === 'assembled' || status === 'locked') { status = locked ? 'locked' : 'assembled'; reason = locked ? lockReason : null; } return locked; };
  setOpen(0);
  if (imageCache.subscribers && imageCache.pending) {
    const ready = () => { if (roots.length && roots.every(root => root.userData.shmetro.status === 'assembled')) { lastService = null; setService(serviceInput); } };
    imageCache.subscribers.add(ready);
    const owner = roots[0]; if (owner) owner.addEventListener('removed', () => imageCache.subscribers.delete(ready));
  }
  return { record, assemblies: roots, setOpen, setLocked, setService, isLocked: () => locked };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { clearShmetroP4DisplayImages, shmetroP4DisplayContent, shmetroP4DrawDisplay, shmetroP4TopFaceSpan, shmetroP4EndVariant, shmetroP4FullLayout, createShmetroP4FullHeight };

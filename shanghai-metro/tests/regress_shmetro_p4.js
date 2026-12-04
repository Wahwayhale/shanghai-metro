'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
// P3 validates its own CLI arguments at import time; keep only the P4-only flag
// out of that dependency while preserving P4's strict argument validation below.
const { fixedStationRender } = (() => { const argv = process.argv; try { process.argv = argv.filter(arg => arg !== '--visual-only'); return require('./regress_shmetro_p3'); } finally { process.argv = argv; } })();
const { createServer } = require('./regress_gl_startup_probe');
const { T, launch, waitForRuntime, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const P2 = require('./lib/shmetro-p2');
const P3 = require('./lib/shmetro-p3');
const { DEFAULT_SHMETRO_BUDGETS } = require('../scripts/shmetro-validation');
const MOBILE = process.argv.includes('--miniapp'), PLAN_ONLY = process.argv.includes('--plan-only'), VISUAL_ONLY = process.argv.includes('--visual-only');
assert.deepEqual(process.argv.slice(2).filter(arg => !['--miniapp', '--plan-only', '--visual-only'].includes(arg)), [], 'Unknown P4 arguments');
const VIEWPORT = MOBILE ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };
const RUN_SUFFIX = process.env.P4_RUN_SUFFIX ? '-' + String(process.env.P4_RUN_SUFFIX).replace(/[^a-zA-Z0-9_-]/g, '') : '';
const IMAGE_DIR = path.join(T.SHOTS, 'ignored', 'shmetro-p4' + (MOBILE ? '-miniapp' : '-ordinary') + RUN_SUFFIX);
const REPORT = path.join(IMAGE_DIR, VISUAL_ONLY ? 'report-visual.json' : 'report.json');
const ENABLED = { enabled: true, disabledCategories: [], rules: {}, doorOverrides: {}, locked: false };
const SOURCES = ['psd_glass_bottom_single', 'psd_glass_top_single', 'psd_erailing_bottom_left', 'psd_erailing_bottom_right'];
function saveReport(report) { fs.mkdirSync(IMAGE_DIR, { recursive: true }); fs.writeFileSync(REPORT + '.tmp', JSON.stringify(report, null, 2) + '\n'); fs.renameSync(REPORT + '.tmp', REPORT); }
async function options(page, value) { return page.evaluate(value => window.__sim.shmetro.p4.setOptions(value), value); }
async function waitForP4DisplayImages(page, timeoutMs = 120000, requireActive = false) {
  const state = await page.evaluate(async ({ timeout, requireActive }) => {
    const until = Date.now() + timeout; let full = [], active = [];
    while (Date.now() < until) {
      const S = window.__sim;
      full = S.stationObjs.filter(Boolean).flatMap(so => ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].map(key => so[key] && so[key].p4Panels && so[key].p4Panels.record).filter(Boolean)).filter(record => record.panelMode === 'full-source');
      active = full.filter(record => ['assembled', 'locked'].includes(record.status));
      const waiting = active.filter(record => !record.displayImages || record.displayImages.pending !== 0);
      if ((!requireActive && !active.length) || (active.length && !waiting.length)) return { ready: true, full: full.length, active: active.length, pending: 0, errors: active.flatMap(record => record.displayImages ? record.displayImages.errors : []) };
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const waiting = active.filter(record => !record.displayImages || record.displayImages.pending !== 0);
    return { ready: false, full: full.length, active: active.length, waiting: waiting.map(record => ({ stationKey: record.stationKey, displayImages: record.displayImages })), errors: active.flatMap(record => record.displayImages ? record.displayImages.errors : []) };
  }, { timeout: timeoutMs, requireActive });
  if (requireActive) assert(state.active > 0, 'A real assembled full-source PSD is required for this source audit');
  assert(state.ready, 'Wait until each active full-source RMG image request settles: ' + JSON.stringify(state.waiting));
  assert.deepEqual(state.errors, [], 'P4 source RMG image decode errors must remain visible');
  return state;
}
async function contracts(page) {
  return page.evaluate(() => window.__sim.stationObjs.filter(Boolean).map(so => ({ station: so.station.zh, stopZ: so.stopZ, platHalf: so.platHalf,
    nav: { platformY: so.nav.platformY, areas: so.nav.areas, escalators: so.nav.escalators, lift: so.nav.lift && { x: so.nav.lift.x, z: so.nav.lift.z, to: so.nav.lift.to }, tvms: so.nav.tvms, solids: so.nav.solids },
    obstacles: so.obstacles, transfer: so.trPass,
    psd: ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].map(key => so[key] && { x: so[key].x, height: so[key].height, baseY: so[key].baseY, leafX: so[key].leafX, leafW: so[key].leafW, openDist: so[key].openDist, inward: so[key].inward, openings: so[key].openings, leaves: so[key].leaves }) })));
}
async function configurationCoverage(page, expected) {
  const result = await page.evaluate(async () => {
    if (typeof window.__METRO_ENSURE_DATA__ === 'function') await window.__METRO_ENSURE_DATA__(['SHMETRO_DATA']);
    const S = window.__sim, entries = new Map(), failures = [];
    const add = (line, stations) => { for (const station of stations) for (const no of line.shared ? String(line.badge).split('/').map(n => n.trim()) : [String(line.lineNo)]) {
      const key = 'station:' + encodeURIComponent(no) + ':' + encodeURIComponent(station.zh);
      const p = S.shmetro.p4.resolve({ line, station, templateId: station.__template || 'unspecified' });
      const a = p.assets || {}, f = p.fullHeight || {}, apm = p.specialVehicle === 'apm', half = !apm && station.halfPsd === true;
      const valid = p.phase === 'P4' && p.status === 'configuration-only' && (apm
        ? ['bottomPanel', 'topPanel'].every(k => a[k] && a[k].status === 'retained-existing' && a[k].fallbackReason === 'apm-source-not-adapted') && f.status === 'retained-existing' && f.fallbackReason === 'apm-source-not-adapted'
        : half ? a.bottomPanel && a.bottomPanel.status === 'candidate' && a.bottomPanel.panelMode === 'half-single' && a.bottomPanel.pair.left === 'psd_erailing_bottom_left' && a.bottomPanel.pair.right === 'psd_erailing_bottom_right' && a.topPanel.status === 'retained-existing' && a.topPanel.sourceAssetId === null && a.topPanel.fallbackReason === 'half-height-source-has-no-upper-panel' && f.status === 'retained-existing' && f.fallbackReason === 'half-height-separate-source'
          : ['bottomPanel', 'topPanel'].every((k, i) => a[k] && a[k].status === 'candidate' && a[k].sourceAssetId === ['psd_glass_bottom_single', 'psd_glass_top_single'][i]) && f.status === 'adapted' && f.sourceAssetIds.length > 0);
      if (!valid) failures.push({ key, profile: p });
      entries.set(key, { key, kind: apm ? 'apm-retained' : half ? 'half-height' : 'full-height', status: p.status, assets: a });
    } };
    for (const line of S.lines) add(line, line.stations);
    for (const route of S.routes) if (route.stations) add(S.lines[route.line], route.stations);
    return { entries: [...entries.values()].sort((a, b) => a.key.localeCompare(b.key)), failures };
  });
  result.missing = expected.filter(key => !result.entries.some(e => e.key === key));
  result.unexpected = result.entries.map(e => e.key).filter(key => !expected.includes(key));
  result.passed = !result.failures.length && !result.missing.length && !result.unexpected.length;
  return result;
}
// Every actual PSD side, source batch and moving instance is checked; two roots alone
// cannot distinguish two full-height panels from the erailing left/right source pair.
async function panelSnapshot(page, input, fallbackReason = null) { await waitForP4DisplayImages(page); return page.evaluate(({ input, fallbackReason }) => {
  const S = window.__sim, M = S.camera.matrix.constructor, V = S.camera.position.constructor;
  const routeId = typeof input === 'string' ? input : input.routeId, failures = [], stations = [];
  let checks = 0;
  const expect = (ok, label, detail) => { checks++; if (!ok) failures.push({ label, detail: detail == null ? null : detail }); };
  const near = (a, b, eps = .0005) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
  for (let index = 0; index < S.stationObjs.length; index++) {
    const so = S.stationObjs[index]; if (!so || so.station.synthetic) continue;
    const before = failures.length, inspect = S.shmetro.p4.inspect(so), groups = [], apm = !!S.train.spec.apm;
    const keys = ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].filter(key => so[key]);
    expect(!!inspect && inspect.groups.length === keys.length && keys.length === (so.topology === 'double_island' ? 4 : 2), so.station.zh + ': every actual inner/outer side inspected');
    for (const key of keys) {
      const p = so[key], manager = p.p4Panels, r = manager && manager.record, roots = manager && manager.assemblies || [];
      const label = so.station.zh + ':' + key;
      if (!r) { expect(false, label + ': missing live P4 manager'); continue; }
      const half = p.height < 1.6, full = r.panelMode === 'full-source';
      const kind = apm ? 'apm-retained' : half ? 'half-height' : 'full-height';
      const byKind = fallbackReason && typeof fallbackReason === 'object' ? fallbackReason : null;
      const requestedReason = byKind ? byKind[kind] : fallbackReason;
      if (byKind && !apm) expect(typeof requestedReason === 'string' && requestedReason.length > 0, label + ': explicit native fallback reason for actual source kind ' + kind);
      const retainedReason = apm ? 'apm-source-not-adapted' : requestedReason || null;
      const original = { t: p.t, locked: p.locked === true, reason: p.lockReason };
      const anchors = JSON.stringify({ x: p.x, openings: p.openings, leaves: p.leaves });
      const state = () => [p.leafMesh, ...roots.flatMap(root => { const out = []; root.traverse(o => { if (o.isInstancedMesh) out.push(o); }); return out; })].map(mesh => Array.from(mesh.instanceMatrix.array));
      const same = (a, b) => a.length === b.length && a.every((v, i) => v.length === b[i].length && v.every((n, j) => Math.abs(n - b[i][j]) < 1e-6));
      try {
        p.setLocked(false); p.setOpen(0);
        expect(r.doorLeaves === p.leaves.length && p.leaves.length === p.openings.length * 2 && r.inward === p.inward && r.height === p.height, label + ': live original leaf contract');
        expect(r.panelMode === (apm ? 'full-split' : half ? 'half-single' : 'full-source'), label + ': source family follows real door height/full-source profile', r);
        if (retainedReason) {
          expect(['retained-existing', 'fallback'].includes(r.status) && r.fallbackReason === retainedReason && p.leafMesh.visible === true && roots.every(root => !root.visible), label + ': explicit legacy retention/fallback with reason', r);
          if (byKind && !apm) expect(r.status === 'retained-existing' && roots.length === 0, label + ': missing actual source must reject assembly before creating roots', { status: r.status, roots: roots.length, reason: r.fallbackReason });
        } else if (full) {
          expect(r.status === 'assembled' && r.fallbackReason === null && p.leafMesh.visible === false, label + ': full-source assemblies replace legacy PSD objects', r);
          const lineNo = String(r.lineNo || ''), line = lineNo.includes('/') ? { id: 'L34', lineNo: lineNo.split('/')[0], badge: lineNo, shared: true } : { id: 'L' + lineNo, lineNo, badge: lineNo };
          const profile = S.shmetro.p4.resolve({ line, station: so.station, templateId: r.templateId || so.template, platformSide: so.topology });
          expect(profile.fullHeight && profile.fullHeight.status === 'adapted' && profile.fullHeight.sourceAssetIds.length > 0, label + ': asset profile authorizes full-source render', profile.fullHeight);
          expect(r.renderer === profile.fullHeight.renderer && r.variants && r.variants.end > 0 && (r.variants.middle > 0 || r.variants.end > 0), label + ': record provenance and end/middle coverage', { renderer: r.renderer, variants: r.variants });
          expect(r.layout.length === roots.length && r.layout.every(row => row.assetId && row.role && Number.isInteger(row.count) && row.count > 0), label + ': bounded full layout summary', r.layout);
          expect(r.displayImages && r.displayImages.pending === 0 && r.displayImages.errors.length === 0, label + ': RMG source image loading settled without errors', r.displayImages);
          expect(r.displays.length === Object.keys(r.displayAdaptations || {}).length && r.displays.every(display => { const canvas = r.displayAdaptations[display.key]; return canvas && canvas.background === 'transparent' && canvas.nativeHeight === 400 && canvas.width <= 1536 && !canvas.nativeWidthFallback && canvas.missingImages.length === 0 && canvas.failedImages.length === 0; }), label + ': transparent bounded source RMG adaptations for every display run', { displays: r.displays, adaptations: r.displayAdaptations });
          expect(r.dynamic && r.dynamic.station === so.station.zh && Number.isInteger(r.dynamic.arrowDirection) && r.dynamic.arrowDirection >= 0 && r.dynamic.arrowDirection <= 3 && r.dynamic.stations.some(stop => stop.current && stop.zh === so.station.zh), label + ': live service content identifies the current station and source arrow state', r.dynamic);
          expect(r.dynamic && r.dynamic.sourceStations && r.dynamic.sourceStations.some(stop => stop.zh === so.station.zh), label + ': original source-order station list retained', r.dynamic && r.dynamic.sourceStations);
          const expected = r.layout.map(row => row.assetId);
          expect(JSON.stringify(roots.map(root => root.userData.shmetroP4 && root.userData.shmetroP4.sourceAssetId).sort()) === JSON.stringify(expected.slice().sort()), label + ': actual full-source root family matches its public layout', { expected, actual: roots.map(root => root.userData.shmetroP4 && root.userData.shmetroP4.sourceAssetId) });
        } else {
          expect(r.status === 'assembled' && r.fallbackReason === null && p.leafMesh.visible === false, label + ': legacy-compatible source assembly replaces only legacy moving leaf', r);
          const expected = half ? ['psd_erailing_bottom_left', 'psd_erailing_bottom_right'] : ['psd_glass_bottom_single', 'psd_glass_top_single'];
          expect(JSON.stringify(roots.map(root => root.userData.shmetroP4 && root.userData.shmetroP4.sourceAssetId).sort()) === JSON.stringify(expected.slice().sort()), label + ': exact source roots, no upper panel at half height');
          so.group.updateMatrixWorld(true);
          const inverse = so.group.matrixWorld.clone().invert(), batches = [];
          for (const root of roots) {
            if (full) continue;
            const meta = root.userData.shmetroP4, asset = meta && S.shmetro.data.assets[meta.sourceAssetId];
            const leaves = half ? p.leaves.filter(leaf => leaf.dir === (meta.side === 'left' ? -1 : 1)) : p.leaves;
            const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
            expect(asset && root.parent === so.group && root.visible && root.userData.shmetro.status === 'assembled' && meshes.length === asset.batches.length && meshes.length > 0, label + ': actual owned source batches', meta);
            if (!asset) continue;
            expect(meta.panel === (half ? 'bottomPanel' : meta.sourceAssetId === 'psd_glass_top_single' ? 'topPanel' : 'bottomPanel') && (half ? ['left', 'right'].includes(meta.side) : meta.side === null), label + ': source panel and handedness metadata', meta);
            for (const mesh of meshes) {
              const attr = mesh.geometry.getAttribute('position'), uv = mesh.geometry.getAttribute('uv');
              expect(mesh.isInstancedMesh && mesh.count === leaves.length && mesh.visible && mesh.userData.noMerge === true && mesh.frustumCulled === false && mesh.userData.shmetroAssetId === meta.sourceAssetId, label + ': all live material batches retain moving-instance ownership');
              const batch = asset.batches.find(b => b.positions.length === attr.array.length && b.positions.every((v, i) => near(v, attr.array[i], .000002)) && b.uvs.length === uv.array.length && b.uvs.every((v, i) => near(v, uv.array[i], .000002)) && mesh.material.name === 'shmetro:' + b.material);
              expect(!!batch, label + ': actual geometry, UV and material equal converted source');
              const material = batch && S.shmetro.data.materials[batch.material];
              expect(!!material && (material.texture ? mesh.material.map && mesh.material.map.image && mesh.material.map.image.width > 0 && mesh.material.map.name === 'shmetro:' + material.texture
                : batch.material.startsWith('project:') && !!material.mappingReason && !mesh.material.map), label + ': decoded original texture or declared project material mapping');
              for (let i = 0; i < mesh.count; i++) {
                const local = new M(); mesh.getMatrixAt(i, local);
                const matrix = new M().multiplyMatrices(inverse, mesh.matrixWorld).multiply(local);
                const center = new V(...asset.bounds.min).add(new V(...asset.bounds.max)).multiplyScalar(.5).applyMatrix4(matrix);
                const front = new V(1, 0, 0).transformDirection(matrix), leaf = leaves[i];
                expect(!!leaf && near(center.x, p.leafX) && near(center.z, leaf.z) && front.dot(new V(p.inward, 0, 0)) > .99999, label + ': closed anchors and platform-facing source axis', { source: meta.sourceAssetId, instance: i });
                const lo = new V(Infinity, Infinity, Infinity), hi = new V(-Infinity, -Infinity, -Infinity);
                for (const x of [asset.bounds.min[0], asset.bounds.max[0]]) for (const y of [asset.bounds.min[1], asset.bounds.max[1]]) for (const z of [asset.bounds.min[2], asset.bounds.max[2]]) { const pt = new V(x, y, z).applyMatrix4(matrix); lo.min(pt); hi.max(pt); }
                const panelHeight = half ? p.height - .06 : (p.height - .08) / 2;
                expect(near(hi.y - lo.y, panelHeight) && near(hi.z - lo.z, p.leafW) && lo.y >= p.baseY && hi.y <= p.baseY + p.height, label + ': source bounds fit original leaf envelope');
                batches.push({ mesh, i, local: local.elements.slice(), dir: leaf && leaf.dir, lo: lo.z, hi: hi.z, opening: leaf && leaf.z - leaf.dir * p.leafW / 2 });
              }
            }
          }
          p.setOpen(1);
          for (const b of batches) {
            const open = new M(); b.mesh.getMatrixAt(b.i, open); const dz = open.elements[14] - b.local[14];
            expect(Math.abs(dz) > .01 && near(dz, b.dir * p.openDist) && open.elements.every((v, k) => k === 14 || Math.abs(v - b.local[k]) < 1e-6), label + ': every left/right instance slides outward on Z only');
            expect(b.hi + dz < b.opening - .01 || b.lo + dz > b.opening + .01, label + ': source leaf no longer covers its open door center');
          }
          p.setOpen(0);
          for (const b of batches) { const closed = new M(); b.mesh.getMatrixAt(b.i, closed); expect(closed.elements.every((v, k) => Math.abs(v - b.local[k]) < 1e-6), label + ': every batch restores closed matrix'); }
        }
        // Same hook on real legacy and source leaves: reject opening, allow closing,
        // preserve an in-flight position, then recover without rebuilding the station.
        const closed = state(); p.setLocked(true, 'p4-browser-interlock'); p.setOpen(1);
        expect(p.t === 0 && r.locked === true && r.lockReason === 'p4-browser-interlock' && same(state(), closed), label + ': locked opening blocked');
        p.setLocked(false); p.setOpen(.5); const midway = state();
        p.setLocked(true, 'p4-browser-interlock'); p.setOpen(1);
        expect(p.t === .5 && same(state(), midway), label + ': dynamic lock does not teleport or open an in-flight leaf');
        p.setOpen(0); expect(p.t === 0 && same(state(), closed), label + ': closing remains possible while locked');
        p.setLocked(false); p.setOpen(1); expect(p.t === 1 && !r.locked, label + ': unlocking restores original full travel');
        p.setOpen(0); expect(same(state(), closed), label + ': stable closed recovery');
        expect(anchors === JSON.stringify({ x: p.x, openings: p.openings, leaves: p.leaves }), label + ': animation/lock never rewrites original openings');
        groups.push({ key, x: p.x, inward: p.inward, kind: apm ? 'apm-retained' : half ? 'half-height' : 'full-height', panelMode: r.panelMode, status: r.status, reason: r.fallbackReason, sources: roots.map(root => root.userData.shmetroP4.sourceAssetId), variants: r.variants || null, displays: r.displays || [], leaves: p.leaves.length });
      } finally { p.setLocked(false); p.setOpen(original.t); p.setLocked(original.locked, original.reason); }
    }
    stations.push({ index, station: so.station.zh, template: so.template, topology: so.topology, groups, passed: before === failures.length });
  }
  return { routeId, records: stations.length, selected: stations[0] && { index: stations[0].index, template: stations[0].template, topology: stations[0].topology }, stations, checks, failures, passed: stations.length > 0 && failures.length === 0 };
}, { input, fallbackReason }); }
async function fullSourceAudit(page, index, item) {
  await waitForP4DisplayImages(page, 120000, true);
  return page.evaluate(({ index, item, budgetCaps }) => {
    const S = window.__sim, so = S.stationObjs[index], failures = [], groups = [];
    const expect = (ok, label, detail) => { if (!ok) failures.push({ label, detail: detail == null ? null : detail }); };
    const M = S.camera.matrix.constructor, V = S.camera.position.constructor;
    if (!so) return { routeId: item.routeId, passed: false, failures: [{ label: 'missing selected station' }] };
    const keys = ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].filter(key => so[key]);
    const axis = { '+X': [1, 0, 0], '-X': [-1, 0, 0], '+Z': [0, 0, 1], '-Z': [0, 0, -1] };
    const compactRows = rows => rows.map(row => ({ role: row.role, assetId: row.assetId, moving: row.moving === true, lightState: row.lightState || null, count: row.count == null ? row.placements.length : row.count }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const sourceSide = (lineNo) => String(lineNo).includes('/')
      ? { id: 'L34', lineNo: String(lineNo).split('/')[0], badge: String(lineNo), shared: true }
      : { id: 'L' + lineNo, lineNo: String(lineNo), badge: String(lineNo) };
    for (const key of keys) {
      const p = so[key], manager = p.p4Panels, record = manager && manager.record;
      if (!record || record.panelMode !== 'full-source') continue;
      const label = so.station.zh + ':' + key;
      expect(record.status === 'assembled' && manager.assemblies.length === record.layout.length, label + ': full-source manager and bounded layout assembled', { status: record.status, assemblies: manager.assemblies.length, layout: record.layout.length });
      if (record.status !== 'assembled') continue;
      const line = sourceSide(record.lineNo), route = S.path || S.routeDef || {}, inputs = record.layoutInputs || {};
      const zMin = Number.isFinite(inputs.zMin) ? inputs.zMin : -so.platHalf, zMax = Number.isFinite(inputs.zMax) ? inputs.zMax : so.platHalf;
      const halfOpen = Number.isFinite(inputs.halfOpen) ? inputs.halfOpen : .86;
      const segments = Array.isArray(inputs.fixedSegments) ? inputs.fixedSegments.map(segment => ({ c: segment.c, w: segment.w })) : [];
      const headH = Number.isFinite(inputs.headH) ? inputs.headH : .56;
      const ceilY = Object.prototype.hasOwnProperty.call(inputs, 'ceilY') ? (inputs.ceilY === null ? NaN : inputs.ceilY) : p.baseY + p.height + headH;
      const context = { line, route, station: so.station, stationIndex: index, templateId: record.templateId, platformSide: so.topology,
        direction: S.G.dir, destination: S.train.destination, travelDirection: S.G.dir, height: p.height, baseY: p.baseY,
        leafX: p.leafX, leafW: p.leafW, leafDepth: .065, openDist: p.openDist, inward: p.inward,
        leaves: p.leaves, openings: p.openings, fixedSegments: segments, zMin, zMax, halfOpen, headH, ceilY,
        legacyHeaderObjects: record.renderAdaptation && record.renderAdaptation.header !== 'source' ? [{}] : [],
        legacyLightObjects: record.renderAdaptation && record.renderAdaptation.lights && record.renderAdaptation.lights.available === false ? [{}] : [] };
      let oracle;
      try { oracle = S.shmetro.p4.fullLayout(context); }
      catch (error) { failures.push({ label: label + ': read-only fullLayout oracle', detail: error.stack || String(error) }); continue; }
      expect(JSON.stringify(compactRows(oracle.entries)) === JSON.stringify(compactRows(record.layout)), label + ': live manager layout matches native fullLayout oracle', { expected: compactRows(oracle.entries), actual: compactRows(record.layout) });
      expect(JSON.stringify(oracle.variants) === JSON.stringify(record.variants), label + ': end/middle/destination/railmap counts match layout oracle', { expected: oracle.variants, actual: record.variants });
      expect(oracle.retainedHeader === (record.renderAdaptation.header !== 'source'), label + ': original header fallback state is explicit');
      expect(record.displayImages && record.displayImages.pending === 0 && record.displayImages.errors.length === 0, label + ': RMG image cache is settled', record.displayImages);
      const displayKinds = [...new Set((record.displays || []).map(display => display.kind))];
      expect(displayKinds.some(kind => kind === 'destination') && displayKinds.some(kind => kind === 'railmap'), label + ': destination and railmap runs are both present', displayKinds);
      for (const display of record.displays || []) {
        const adaptation = record.displayAdaptations && record.displayAdaptations[display.key];
        expect(!!adaptation && adaptation.background === 'transparent' && adaptation.nativeHeight === 400 && adaptation.width <= 1536 && !adaptation.nativeWidthFallback && !adaptation.missingImages.length && !adaptation.failedImages.length,
          label + ': exact source RMG display record ' + display.key, adaptation);
      }
      const liveLine = (S.lines || []).find(value => String(value.lineNo || '') === String(record.lineNo) || String(value.badge || '') === String(record.lineNo)) || line;
      const liveRoute = S.path || S.routeDef || route, nativeRoute = liveRoute.def || liveRoute, service = { line: liveLine, route: liveRoute, direction: S.G.dir, destination: S.train.destination };
      expect(manager.setService(service) === true, label + ': real player route service accepted');
      const dynamic = record.dynamic, expectedRouteId = nativeRoute.id || nativeRoute.routeId || null;
      const expectedVariant = nativeRoute.serviceVariantId || S.G.serviceVariantId || null;
      const destination = typeof service.destination === 'string' ? service.destination : service.destination && service.destination.zh;
      expect(typeof expectedRouteId === 'string' && expectedRouteId.length > 0 && dynamic && dynamic.routeId === expectedRouteId && (!expectedVariant || dynamic.variantId === expectedVariant), label + ': live route/variant identity follows the native RoutePath definition', dynamic && { routeId: dynamic.routeId, variantId: dynamic.variantId, expectedRouteId, expectedVariant });
      expect(dynamic && dynamic.direction === S.G.dir && (!destination || dynamic.destination === destination), label + ': authoritative direction/destination is reflected in live text', dynamic && { direction: dynamic.direction, destination: dynamic.destination, expected: destination });
      expect(dynamic && dynamic.station === so.station.zh && dynamic.sourceStations.some(stop => stop.current && stop.zh === so.station.zh) && dynamic.stations.some(stop => stop.current && stop.zh === so.station.zh), label + ': active station identity appears in source/travel-order content');
      expect(Number.isInteger(dynamic && dynamic.arrowDirection) && dynamic.arrowDirection >= 0 && dynamic.arrowDirection <= 3, label + ': source arrow state remains a four-state value');
      const uniqueAssets = [...new Set(record.layout.map(row => row.assetId))], budgets = budgetCaps;
      let uniqueTriangles = 0, maxAssetTriangles = 0;
      const triangleCount = asset => (asset.batches || []).reduce((total, batch) => total + (batch.indices ? batch.indices.length / 3 : Math.floor((batch.positions || []).length / 9)), 0);
      for (const id of uniqueAssets) { const asset = S.shmetro.data.assets[id], triangles = asset ? triangleCount(asset) : Infinity; uniqueTriangles += triangles; maxAssetTriangles = Math.max(maxAssetTriangles, triangles); expect(!!asset && asset.status === 'adapted', label + ': adapted source asset ' + id); }
      expect(Number.isFinite(budgets.maxTrianglesPerAsset) && maxAssetTriangles <= budgets.maxTrianglesPerAsset, label + ': source triangle/asset budget', { maxAssetTriangles, budget: budgets.maxTrianglesPerAsset });
      expect(Number.isFinite(budgets.maxTrianglesTotal) && uniqueTriangles <= budgets.maxTrianglesTotal, label + ': unique source triangle total budget', { uniqueTriangles, budget: budgets.maxTrianglesTotal });
      const endLayers = S.shmetro.data.psd.moving.end || {};
      for (const half of ['bottom', 'top']) for (const side of ['left', 'right']) {
        const pair = endLayers[half] && endLayers[half][side]; if (!pair) continue;
        const layer1 = oracle.entries.find(entry => entry.assetId === pair.layer1), layer2 = oracle.entries.find(entry => entry.assetId === pair.layer2);
        expect(!!layer1 && !!layer2, label + ': source end-layer pair ' + half + '/' + side);
        if (!layer1 || !layer2) continue;
        const layer2ByLeaf = new Map(layer2.placements.map(placement => [placement.leafIndex, placement]));
        const centerX = (asset, placement) => new V(...asset.bounds.min).add(new V(...asset.bounds.max)).multiplyScalar(.5).applyMatrix4(new M().fromArray(placement.matrix)).x;
        for (const placement of layer1.placements) {
          const mate = layer2ByLeaf.get(placement.leafIndex);
          const layer1X = centerX(S.shmetro.data.assets[pair.layer1], placement), layer2X = mate && centerX(S.shmetro.data.assets[pair.layer2], mate);
          expect(!!mate && p.inward * (layer1X - layer2X) < -.01, label + ': source layer1 bounds center must sit on the -inward side of layer2 center ' + half + '/' + side, { leafIndex: placement.leafIndex, inward: p.inward, layer1X, layer2X });
        }
      }
      const original = { t: p.t, locked: p.locked === true, reason: p.lockReason };
      const failuresBeforePose = failures.length;
      try {
        p.setLocked(false); p.setOpen(0);
        for (const t of [0, .25, .5, .75, 1]) {
          p.setOpen(t); record.layout.forEach(summary => {
            const entry = oracle.entries.find(row => row.role === summary.role && row.assetId === summary.assetId), root = manager.assemblies.find(row => row.userData.shmetroP4 && row.userData.shmetroP4.panel === summary.role && row.userData.shmetroP4.sourceAssetId === summary.assetId);
            expect(!!entry && !!root && root.userData.shmetro.status === 'assembled', label + ': source root exists for ' + summary.role);
            if (!entry || !root) return;
            if (summary.lightState) expect(root.visible === (summary.lightState === (t > 0 ? 'on' : 'off')), label + ': exactly one source light state is visible', { role: summary.role, lightState: summary.lightState, visible: root.visible, t });
            const meshes = []; root.traverse(node => { if (node.isInstancedMesh && node.userData.shmetroAssetId === summary.assetId) meshes.push(node); });
            const asset = S.shmetro.data.assets[summary.assetId];
            expect(meshes.length === asset.batches.length && meshes.every(mesh => mesh.count === entry.placements.length && mesh.frustumCulled === true), label + ': source batches retain instance/culling budget', { role: summary.role, meshCount: meshes.length, batchCount: asset.batches.length, placements: entry.placements.length });
            if (meshes.length !== asset.batches.length) return;
            meshes.forEach((mesh, batchIndex) => {
              const batch = asset.batches[batchIndex], position = mesh.geometry.getAttribute('position'), uv = mesh.geometry.getAttribute('uv'), normal = mesh.geometry.getAttribute('normal');
              expect(position && position.array.length === batch.positions.length && batch.positions.every((v, i) => Math.abs(v - position.array[i]) < .000002), label + ': source vertex array ' + summary.assetId);
              expect(uv && uv.array.length === batch.uvs.length && batch.uvs.every((v, i) => Math.abs(v - uv.array[i]) < .000002), label + ': source UV array ' + summary.assetId);
              if (batch.normals) expect(normal && normal.array.length === batch.normals.length && batch.normals.every((v, i) => Math.abs(v - normal.array[i]) < .000002), label + ': source normal array ' + summary.assetId);
              const mount = asset.mount || {}, faceAxis = ({ '+X': [1, 0, 0], '-X': [-1, 0, 0], '+Z': [0, 0, 1], '-Z': [0, 0, -1] })[mount.front];
              if (summary.role.startsWith('middle-fixed') || summary.role === 'upper-infill') expect(mount.widthAxis === 'Z' && mount.front === '+X', label + ': converted middle fixed source mount is +X/Z before runtime fit', mount);
              if (summary.role.startsWith('end-fixed')) expect(mount.widthAxis === 'X' && mount.front === '+Z', label + ': converted static end source mount is +Z/X before runtime fit', mount);
              if (summary.role === 'header') expect(mount.widthAxis === 'Z' && mount.front === '+X', label + ': original header source mount', mount);
              if (summary.role.startsWith('end-moving')) expect(mount.widthAxis === 'X' && mount.front === '-Z', label + ': converted ModelSingleCube end source mount is -Z/X before runtime fit', mount);
              if (faceAxis) {
                const worldPlatform = new V(p.inward, 0, 0), sphere = mesh.boundingSphere;
                expect(!!sphere && mesh.frustumCulled === true, label + ': conservative source-instance frustum sphere');
                for (let i = 0; i < entry.placements.length; i++) {
                  const placement = entry.placements[i], expected = placement.matrix.slice();
                  if (entry.moving) expected[14] += placement.dir * p.openDist * placement.travelFactor * t;
                  const actual = new M(); mesh.getMatrixAt(i, actual);
                  expect(actual.elements.every((value, j) => Math.abs(value - expected[j]) < .00002), label + ': actual matrix matches source layout at t=' + t, { role: summary.role, instance: i });
                  const facing = new V(...faceAxis).transformDirection(actual);
                  expect(facing.dot(worldPlatform) > .9999, label + ': rendered source main face toward platform side', { role: summary.role, front: mount.front, inward: p.inward });
                  if (sphere) for (let v = 0; v < batch.positions.length; v += 3) {
                    const point = new V(batch.positions[v], batch.positions[v + 1], batch.positions[v + 2]).applyMatrix4(actual);
                    expect(point.distanceTo(sphere.center) <= sphere.radius + .00002, label + ': source vertex inside conservative sphere at t=' + t, { role: summary.role, instance: i, vertex: v / 3 });
                  }
                }
              }
            });
          });
        }
      } finally { p.setLocked(false); p.setOpen(original.t); p.setLocked(original.locked, original.reason); }
      groups.push({ key, panelMode: record.panelMode, variants: record.variants, displayKinds, uniqueAssets: uniqueAssets.length, uniqueTriangles, matrixFrames: [0, .25, .5, .75, 1], checks: failures.length - failuresBeforePose, passed: failures.length === 0 });
    }
    const passed = groups.length > 0 && failures.length === 0;
    return { routeId: item.routeId, variantId: item.variantId, reverse: item.reverse, station: so.station.zh, index, groups, failures, passed };
  }, { index, item, budgetCaps: DEFAULT_SHMETRO_BUDGETS });
  return result;
}
async function liveInterlock(page, index) {
  return page.evaluate(index => {
    const S = window.__sim, G = S.G, so = S.stationObjs[index], failures = [], samples = [], aiIsolation = [], intervalIsolation = [];
    const keys = ['psdL', 'psdR', 'psdLOuter', 'psdROuter'], watched = new Set([so]);
    const groupsOf = station => keys.filter(key => station[key]).map(key => station[key]);
    const groups = groupsOf(so), savedTrack = { lateral: S.train.lateral, passing: S.train.usesPassingLoop };
    const expect = (ok, label) => { if (!ok) failures.push(label); };
    const M = S.camera.matrix.constructor, V = S.camera.position.constructor;
    const locate = group => { for (let i = 0; i < S.stationObjs.length; i++) { const station = S.stationObjs[i]; if (!station) continue; const key = keys.find(key => station[key] === group); if (key) return { index: i, station: station.station.zh, key }; } return null; };
    const fullOracle = p => {
      const record = p.p4Panels.record, station = S.stationObjs.find(value => value && keys.some(key => value[key] === p));
      if (!record || !station || typeof S.shmetro.p4.fullLayout !== 'function') return null;
      const lineNo = String(record.lineNo || ''), line = lineNo.includes('/')
        ? { id: 'L34', lineNo: lineNo.split('/')[0], badge: lineNo, shared: true }
        : { id: 'L' + lineNo, lineNo, badge: lineNo };
      const route = S.path || S.routeDef || {}, inputs = record.layoutInputs || {};
      const zMin = Number.isFinite(inputs.zMin) ? inputs.zMin : -station.platHalf, zMax = Number.isFinite(inputs.zMax) ? inputs.zMax : station.platHalf;
      const halfOpen = Number.isFinite(inputs.halfOpen) ? inputs.halfOpen : .86;
      const segments = Array.isArray(inputs.fixedSegments) ? inputs.fixedSegments.map(segment => ({ c: segment.c, w: segment.w })) : [];
      const headH = Number.isFinite(inputs.headH) ? inputs.headH : .56;
      const ceilY = Object.prototype.hasOwnProperty.call(inputs, 'ceilY') ? (inputs.ceilY === null ? NaN : inputs.ceilY) : p.baseY + p.height + headH;
      const context = { line, route, station: station.station, stationIndex: S.stationObjs.indexOf(station), templateId: record.templateId, platformSide: station.topology,
        direction: S.G.dir, destination: S.train.destination, travelDirection: S.G.dir, height: p.height, baseY: p.baseY, leafX: p.leafX, leafW: p.leafW, leafDepth: .065,
        openDist: p.openDist, inward: p.inward, leaves: p.leaves, openings: p.openings, fixedSegments: segments, zMin, zMax, halfOpen, headH, ceilY,
        legacyHeaderObjects: record.renderAdaptation && record.renderAdaptation.header !== 'source' ? [{}] : [],
        legacyLightObjects: record.renderAdaptation && record.renderAdaptation.lights && record.renderAdaptation.lights.available === false ? [{}] : [] };
      try { return S.shmetro.p4.fullLayout(context); } catch (_) { return null; }
    };
    const synchronized = p => {
      const baseMeshes = [{ mesh: p.leafMesh, leaves: p.leaves, center: new V() }];
      if (p.p4Panels.record.panelMode === 'full-source') {
        const oracle = fullOracle(p), record = p.p4Panels.record;
        if (!oracle || (record.status !== 'assembled' && record.status !== 'locked') || oracle.entries.length !== record.layout.length) return false;
        for (const summary of record.layout) {
          const entry = oracle.entries.find(row => row.role === summary.role && row.assetId === summary.assetId);
          const root = p.p4Panels.assemblies.find(row => row.userData.shmetroP4 && row.userData.shmetroP4.panel === summary.role && row.userData.shmetroP4.sourceAssetId === summary.assetId);
          if (!entry || !root || root.userData.shmetro.status !== 'assembled') return false;
          const meshes = []; root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.userData.shmetroAssetId === summary.assetId) meshes.push(mesh); });
          const asset = S.shmetro.data.assets[summary.assetId];
          if (!asset || meshes.length !== asset.batches.length || meshes.some(mesh => mesh.count !== entry.placements.length)) return false;
          for (const mesh of meshes) for (let i = 0; i < entry.placements.length; i++) {
            const placement = entry.placements[i], expected = placement.matrix.slice();
            if (entry.moving) expected[14] += placement.dir * p.openDist * placement.travelFactor * p.t;
            const actual = new M(); mesh.getMatrixAt(i, actual);
            if (!actual.elements.every((value, j) => Math.abs(value - expected[j]) < .0005)) return false;
          }
        }
      } else {
        for (const root of p.p4Panels.assemblies) {
          const meta = root.userData.shmetroP4, asset = S.shmetro.data.assets[meta.sourceAssetId];
          if (!asset) return false;
          const leaves = meta.side ? p.leaves.filter(leaf => leaf.dir === (meta.side === 'left' ? -1 : 1)) : p.leaves;
          root.traverse(mesh => { if (mesh.isInstancedMesh) baseMeshes.push({ mesh, leaves, center: new V(...asset.bounds.min).add(new V(...asset.bounds.max)).multiplyScalar(.5) }); });
        }
      }
      return baseMeshes.every(({ mesh, leaves, center }) => mesh.count === leaves.length && leaves.every((leaf, i) => { const matrix = new M(); mesh.getMatrixAt(i, matrix); return Math.abs(center.clone().applyMatrix4(matrix).z - leaf.z - leaf.dir * p.openDist * p.t) < .0005; }));
    };
    const sample = label => {
      const owner = S.playerPlatformPsd(), station = S.stationObjs[G.targetIdx]; if (station) watched.add(station);
      const all = [...watched].flatMap(groupsOf);
      const row = { label, targetIdx: G.targetIdx, stopState: G.stopState, stopStatus: G.stopStatus, stationDist: S.stationDist(), s: G.s, v: G.v,
        lateral: S.train.lateral, passing: S.train.usesPassingLoop, selected: locate(owner), playerOwnsTarget: G.stopState === 'stop' || G.stopState === 'dwell', doorEnable: G.doorEnable, doorT: G.doorT, psdT: owner && owner.t,
        synchronized: all.every(synchronized), locks: all.map(p => ({ ...locate(p), t: p.t, selected: p === owner, locked: p.locked === true, recordLocked: p.p4Panels.record.locked, reason: p.lockReason })) };
      samples.push(row); expect(row.synchronized, label + ': actual source and legacy instance matrices must match live PSD state'); return row;
    };
    const ownership = (locked, label, reason) => {
      const occupiesPlatform = G.stopState === 'stop' || G.stopState === 'dwell';
      const owner = occupiesPlatform ? S.playerPlatformPsd() : null;
      expect(owner ? owner.locked === locked && owner.p4Panels.record.locked === locked && (!reason || owner.lockReason === reason) : locked === false, label + ': player authorization belongs only to an actually occupied stop/dwell platform');
      for (const station of watched) for (const p of groupsOf(station)) if (p !== owner) expect(p.locked !== true && p.p4Panels.record.locked !== true, label + ': opposite/outer/old-target group stays outside player lock ownership');
    };
    const fixture = (targetIdx, aligned) => {
      G.targetIdx = targetIdx; G.s = S.playerStopPos(S.path.stations[targetIdx]) - (aligned ? 0 : 4 * S.playerDirection());
      Object.assign(G, { v: 0, stopState: 'stop', stopStatus: aligned ? 'aligned' : 'short', respotNeeded: false, reverseAuth: false, doorsOpen: false, doorT: 0, finishTimer: -1 });
      S.train.setDoorT(0); const owner = S.playerPlatformPsd(); if (owner) owner.setOpen(0);
      S.snapTrain(); S.advance(.02);
    };
    for (const ai of S.aiTrains) ai.dead = true;
    Object.assign(G, { mode: 'driving', paused: false, ato: false, aiTakeover: false, lever: -1, notch: -7, fault: null, eb: false });
    if (G.walk) G.walk.active = false;
    for (const p of groups) { p.setLocked(false); p.setOpen(0); }
    try {
      fixture(index, false); S.openDoors(); const initialOwner = S.playerPlatformPsd();
      const blocked = sample('off-mark-public-open'); ownership(true, blocked.label);
      expect(!G.doorsOpen && !blocked.doorEnable && blocked.targetIdx === index, 'Public openDoors rejects the actual off-mark target');
      initialOwner.setOpen(1); expect(initialOwner.t === 0, 'Selected unauthorized PSD rejects direct opening');
      // Reuse a real AI/controller/train and native lane resolver. Its public simulation
      // update must open each non-player side, including both outer tracks at double islands.
      const ai = S.aiTrains.find(a => a && a.train);
      expect(!!ai, 'A real AI train is required for player/opposite/outer ownership evidence');
      if (ai) {
        // Keep the very same target and track, but place the player in the preceding
        // interval. A future target must not give it ownership of the leading AI's PSD.
        Object.assign(G, { stopState: 'run', stopStatus: 'run', s: S.playerStopPos(S.path.stations[index]) - 200 * S.playerDirection(), v: 0, doorsOpen: false, doorT: 0 });
        S.snapTrain(); S.advance(.02); const interval = sample('same-target-interval-run'); ownership(false, interval.label);
        expect(interval.targetIdx === index && interval.stopState === 'run' && Math.abs(interval.stationDist) > 15 && initialOwner.locked !== true && initialOwner.p4Panels.record.locked !== true, 'Running player stays in the interval with unchanged future target and releases its former same-side lock');
        const dir = S.playerDirection();
        Object.assign(ai, { dead: false, retire: false, managed: false, dir, lateral: savedTrack.lateral, usesPassingLoop: savedTrack.passing,
          s: S.path.stations[index].stopS - (dir < 0 ? ai.len : 0), v: 0, idx: index, state: 'dwell', service: null, entryGap: null,
          dwellT: 0, dwellNeed: 26, holdT: 60, doorT: 0, doorPhase: 'opening', doorPhaseT: 0, _psd: null, skip: false });
        ai.train.dir = ai.dir; ai.train.lateral = ai.lateral; ai.train.usesPassingLoop = savedTrack.passing;
        // Observe each actual writer, not just the final matrix after updateAiPsd
        // could conceal an earlier erroneous player-close write to this future PSD.
        const ownSetOpen = Object.prototype.hasOwnProperty.call(initialOwner, 'setOpen'), setOpen = initialOwner.setOpen, writes = [];
        initialOwner.setOpen = function(t) { const row = { requested: t, aiDoorT: ai.doorT, playerDoorT: G.doorT, targetIdx: G.targetIdx, stopState: G.stopState, matchesAi: !ai.dead && t === ai.doorT }; writes.push(row); return setOpen.call(this, t); };
        G.doorT = .5; G.doorsOpen = false; S.train.setDoorT(.5);
        try { S.advance(3.2); } finally { if (ownSetOpen) initialOwner.setOpen = setOpen; else delete initialOwner.setOpen; }
        const row = { ...locate(initialOwner), targetIdx: G.targetIdx, stopState: G.stopState, stationDist: S.stationDist(), direction: dir, aiDirection: ai.dir,
          playerLateral: S.train.lateral, aiLateral: ai.lateral, state: ai.state, phase: ai.doorPhase, trainDoorT: ai.train.doorT, aiDoorT: ai.doorT,
          psdT: initialOwner.t, selectedActualSide: !!ai._psd && ai._psd.psd === initialOwner, synchronized: synchronized(initialOwner), locked: initialOwner.locked === true,
          playerDoorStart: .5, playerDoorEnd: G.doorT, playerDoorsOpen: G.doorsOpen, writes: { total: writes.length, nonAi: writes.filter(write => !write.matchesAi).length, invalidExamples: writes.filter(write => !write.matchesAi).slice(0, 8) } };
        intervalIsolation.push(row); sample('same-target-same-direction-ai-open'); ownership(false, 'Interval leading AI');
        expect(row.playerDoorEnd === 0 && row.playerDoorsOpen === false && row.writes.total > 0 && row.writes.nonAi === 0, 'Run-phase player half-open doors close normally without any player write to the future same-side AI platform; every observed PSD write equals the live AI opening state');
        expect(row.targetIdx === index && row.stopState === 'run' && Math.abs(row.stationDist) > 15 && row.direction === row.aiDirection && row.playerLateral === row.aiLateral && row.selectedActualSide && !row.locked && row.state === 'dwell' && row.phase === 'boarding' && Math.abs(row.trainDoorT - 1) < 1e-9 && Math.abs(row.aiDoorT - 1) < 1e-9 && Math.abs(row.psdT - 1) < 1e-9 && row.synchronized, 'Real same-direction AI fully opens the same target and same-side source leaves while the player remains in the interval without ownership');
        ai.dead = true; ai._psd = null; initialOwner.setOpen(0);
        fixture(index, false); sample('stop-platform-ownership-reacquire'); ownership(true, 'Stop platform reacquire');
      }
      if (ai) for (const other of groups.filter(p => p !== initialOwner)) {
        let lane = null;
        for (const lateral of [-5.72, 5.72, -10, 10]) for (const passing of [false, true]) {
          const dir = lateral > 0 ? -1 : 1, s = S.path.stations[index].stopS - (dir < 0 ? ai.len : 0);
          const effective = ai.train.route && typeof ai.train.route.lateralAt === 'function' ? ai.train.route.lateralAt(s, lateral, passing) : lateral;
          if (!lane && so.psdFor(effective) === other) lane = { lateral, passing, dir, s };
        }
        expect(!!lane, 'Every non-player PSD side must map to an original AI lane'); if (!lane) continue;
        Object.assign(ai, { dead: false, retire: false, managed: false, dir: lane.dir, lateral: lane.lateral, usesPassingLoop: lane.passing, s: lane.s, v: 0, idx: index,
          state: 'dwell', service: null, entryGap: null, dwellT: 0, dwellNeed: 26, holdT: 60, doorT: 0, doorPhase: 'opening', doorPhaseT: 0, _psd: null, skip: false });
        ai.train.dir = ai.dir; ai.train.lateral = ai.lateral; ai.train.usesPassingLoop = lane.passing;
        S.advance(3.2);
        const row = { ...locate(other), lane, state: ai.state, phase: ai.doorPhase, trainDoorT: ai.train.doorT, aiDoorT: ai.doorT, psdT: other.t,
          selectedActualSide: !!ai._psd && ai._psd.psd === other, synchronized: synchronized(other), playerStillLocked: initialOwner.locked === true };
        aiIsolation.push(row); sample('ai-opposite-or-outer-open:' + row.key); ownership(true, 'AI isolation');
        expect(row.selectedActualSide && row.state === 'dwell' && row.phase === 'boarding' && Math.abs(row.trainDoorT - 1) < 1e-9 && Math.abs(row.aiDoorT - 1) < 1e-9 && Math.abs(row.psdT - 1) < 1e-9 && row.synchronized && row.playerStillLocked && initialOwner.t === 0, 'Real opposite/outer AI opens its own leaves while off-mark player side remains locked and closed');
        // Cleanup only after the observed real opening; this is not an AI departure probe.
        ai.dead = true; ai._psd = null; other.setOpen(0);
      }
      S.train.lateral = -(savedTrack.lateral || -5.72); S.snapTrain(); S.advance(.02);
      const switchedOwner = S.playerPlatformPsd(); sample('same-target-track-switch'); ownership(true, 'Track switch');
      expect(switchedOwner !== initialOwner && initialOwner.locked !== true && initialOwner.p4Panels.record.locked !== true, 'Switching actual player track releases the previous PSD lock');
      S.train.lateral = savedTrack.lateral; S.train.usesPassingLoop = savedTrack.passing; S.snapTrain(); S.advance(.02);
      sample('original-track-reacquire'); ownership(true, 'Original track'); expect(switchedOwner.locked !== true, 'Switching back releases the alternate track lock');
      const alternateIndex = S.stationObjs.findIndex((station, i) => station && i !== index && !station.station.synthetic);
      expect(alternateIndex >= 0, 'Another actual station is required for target-lock release');
      if (alternateIndex >= 0) {
        fixture(alternateIndex, false); const alternateOwner = S.playerPlatformPsd(); sample('explicit-target-switch'); ownership(true, 'Target switch');
        expect(initialOwner.locked !== true && initialOwner.p4Panels.record.locked !== true, 'Changing target releases a previously locked old station side');
        fixture(index, false); sample('original-target-reacquire'); ownership(true, 'Original target');
        expect(alternateOwner.locked !== true && alternateOwner.p4Panels.record.locked !== true, 'Returning target releases the alternate station lock');
      }
      fixture(index, true); S.openDoors(); S.advance(3.2); const open = sample('aligned-public-open'); ownership(false, open.label);
      expect(G.doorsOpen && G.doorEnable && G.targetIdx === index && Math.abs(open.doorT - 1) < 1e-9 && Math.abs(open.psdT - 1) < 1e-9, 'Aligned train and selected platform source leaves fully open together');
      // Exercise the unchanged moving threshold while still in the stop phase:
      // 0.4 m/s is above 0.2 authorization speed and below 0.5 departure speed.
      G.v = .4; G.stopState = 'stop'; S.snapTrain(); S.advance(1 / 120);
      const platformMoving = sample('occupied-platform-moving-lock'); ownership(true, platformMoving.label, 'train-moving');
      expect(platformMoving.v > .2 && platformMoving.v < .5 && platformMoving.targetIdx === index && platformMoving.stopState === 'stop' && !platformMoving.doorEnable && Math.abs(platformMoving.psdT - 1) < 1e-9, 'Actual occupied-platform motion locks the selected source leaf without departure or teleporting');
      G.v = 0; G.s = S.playerStopPos(S.path.stations[index]); S.snapTrain(); S.advance(.02);
      const platformRestored = sample('occupied-platform-motion-recovered'); ownership(false, platformRestored.label);
      expect(platformRestored.targetIdx === index && platformRestored.stopState === 'stop' && platformRestored.doorEnable && Math.abs(platformRestored.psdT - 1) < 1e-9, 'Stopping and realigning restores the same occupied platform authorization');
      // Preserve the original 1 m/s injection and normal onDeparture semantics.

      // stopState=stop and speed>0.5 legitimately advance targetIdx; never assert on the old station.
      G.v = 1; G.stopState = 'stop'; S.snapTrain(); S.advance(1 / 120);
      const moving = sample('moving-normal-departure'); ownership(false, moving.label);
      expect(moving.v > .2 && moving.targetIdx !== index && moving.stopState === 'run' && moving.locks.every(lock => !lock.locked && !lock.recordLocked), 'Normal departure advances the target and releases all player PSD ownership in run phase');
      expect(initialOwner.locked !== true && Math.abs(initialOwner.t) < 1e-9, 'Actual departure closes and releases the old player platform');
      const closingIndex = G.targetIdx;
      expect(!!S.stationObjs[closingIndex], 'Departure target must have an actual station for subsequent close/reauthorize evidence');
      fixture(closingIndex, true); S.openDoors(); S.advance(3.2); const nextOpen = sample('new-target-aligned-open'); ownership(false, nextOpen.label);
      expect(G.doorsOpen && Math.abs(nextOpen.psdT - 1) < 1e-9, 'The new target is genuinely open before testing locked closing');
      G.s = S.playerStopPos(S.path.stations[closingIndex]) - 4 * S.playerDirection(); S.snapTrain(); S.advance(.02);
      const relocked = sample('new-target-off-mark-lock'); ownership(true, relocked.label);
      expect(G.targetIdx === closingIndex && Math.abs(relocked.psdT - 1) < 1e-9, 'Loss of authorization locks an open source leaf without teleporting or advancing its target');
      S.closeDoors(); S.advance(3.2); const closed = sample('unauthorized-close'); ownership(true, closed.label);
      expect(G.targetIdx === closingIndex && !G.doorsOpen && closed.doorT === 0 && Math.abs(closed.psdT) < 1e-9, 'Live selected-side lock still permits actual open-to-closed train/PSD travel');
      S.advance(1.1); const stable = sample('closed-stable'); ownership(true, stable.label);
      expect(stable.targetIdx === closingIndex && stable.doorT === 0 && Math.abs(stable.psdT) < 1e-9, 'Closed state remains stable under real simulation substeps');
      fixture(closingIndex, true); S.openDoors(); S.advance(3.2); const recovered = sample('realigned-reopen'); ownership(false, recovered.label);
      expect(G.doorsOpen && recovered.targetIdx === closingIndex && Math.abs(recovered.psdT - 1) < 1e-9, 'Live reauthorization restores full opening at the recorded current target');
      S.closeDoors(); S.advance(3.2); S.advance(1.1); const final = sample('recovered-stable-closed');
      expect(final.targetIdx === closingIndex && final.doorT === 0 && Math.abs(final.psdT) < 1e-9, 'Recovered train/PSD leaves close and remain closed at the same target');
    } finally { G.paused = true; S.train.lateral = savedTrack.lateral; S.train.usesPassingLoop = savedTrack.passing; }
    expect(aiIsolation.length === groups.length - 1, 'Every real non-player side requires its own actual AI opening sample');
    expect(intervalIsolation.length === 1, 'Same-target interval run must include actual same-direction same-side AI opening evidence');
    return { index, station: so.station.zh, topology: so.topology, groups: groups.length, samples, aiIsolation, intervalIsolation, failures, passed: !failures.length };
  }, index);
}
async function p4DisposalSnapshot(page) {
  return page.evaluate(() => {
    const S = window.__sim, watched = window.__p2DisposalWatch, failures = [], groups = [], roots = [], buffers = [], seen = new Set();
    const expect = (ok, label) => { if (!ok) failures.push(label); };
    expect(Array.isArray(watched) && watched.length > 0, 'Existing private/shared disposal watcher must be active');
    const byResource = new Map((watched || []).map((record, index) => [record.resource, { record, index }]));
    expect(byResource.size === (watched || []).length, 'Watcher resource identities must be unique');
    for (let index = 0; index < S.stationObjs.length; index++) {
      const so = S.stationObjs[index]; if (!so) continue;
      for (const key of ['psdL', 'psdR', 'psdLOuter', 'psdROuter']) {
        const p = so[key]; if (!p) continue;
        const manager = p.p4Panels, r = manager && manager.record, label = index + ':' + so.station.zh + ':' + key;
        expect(!!r && ['full-source', 'half-single'].includes(r.panelMode), label + ': actual full-source or half-source lifecycle manager required');
        if (!r || !['full-source', 'half-single'].includes(r.panelMode)) continue;
        expect(['assembled', 'locked'].includes(r.status), label + ': source manager must be healthy before rebuild');
        const full = r.panelMode === 'full-source', live = manager.assemblies || [];
        const expected = full ? r.layout || [] : ['left', 'right'].map(side => ({ role: 'bottomPanel', side, assetId: 'psd_erailing_bottom_' + side, count: p.leaves.filter(leaf => leaf.dir === (side === 'left' ? -1 : 1)).length, moving: true }));
        expect(expected.length > 0 && live.length === expected.length, label + ': every live layout/source root must be accounted for');
        if (full) {
          expect(expected.some(row => row.moving), label + ': real moving-leaf layout required');
          if (S.shmetro.data.psd.moving.end && p.openings.length) expect(expected.some(row => row.role.startsWith('end-moving-')), label + ': real end-layer layout required');
          if ((r.layoutInputs.fixedSegments || []).length) expect(expected.some(row => row.role.includes('-fixed')), label + ': real fixed-segment layout required');
          if (r.renderAdaptation.header === 'source') expect(expected.some(row => row.role === 'header'), label + ': source header layout required');
          if (r.renderAdaptation.lights && r.renderAdaptation.lights.available) for (const state of ['on', 'off']) for (const side of ['left', 'right']) expect(expected.some(row => row.role === 'light-' + state + '-' + side), label + ': both actual source light states/sides required');
        }
        groups.push({ index, station: so.station.zh, key, panelMode: r.panelMode, layoutRoots: expected.length,
          header: full ? r.renderAdaptation.header : null, sourceLights: full && !!(r.renderAdaptation.lights && r.renderAdaptation.lights.available) });
        for (const entry of expected) {
          const matches = live.filter(root => { const meta = root.userData.shmetroP4; return meta && meta.sourceAssetId === entry.assetId && meta.panel === entry.role && (!entry.side || meta.side === entry.side); });
          const root = matches[0], asset = S.shmetro.data.assets[entry.assetId], evidence = { index, station: so.station.zh, key, panelMode: r.panelMode,
            role: entry.role, side: entry.side || null, sourceAssetId: entry.assetId, moving: entry.moving === true, rootUuid: root && root.uuid || null, expectedInstances: entry.count, sourceBatches: 0, buffers: 0, covered: false };
          roots.push(evidence);
          expect(matches.length === 1 && !!root && root.parent === so.group && root.userData.shmetro.status === 'assembled', label + ': exact owned source root ' + entry.role + ':' + entry.assetId);
          expect(!!asset && Array.isArray(asset.batches) && asset.batches.length > 0 && Number.isInteger(entry.count) && entry.count > 0, label + ': real source batches/placements ' + entry.assetId);
          if (!root || !asset || !Array.isArray(asset.batches)) continue;
          let allWatched = true;
          root.traverse(mesh => {
            if (!mesh.isInstancedMesh) return;
            const sourceBatch = mesh.userData.shmetroAssetId === entry.assetId;
            expect(sourceBatch || mesh.name.startsWith('shmetro-dynamic:'), label + ': every owned instance buffer has known source/dynamic provenance');
            if (sourceBatch) { evidence.sourceBatches++; expect(mesh.count === entry.count, label + ': actual source instance count ' + mesh.uuid); }
            const watchedMesh = byResource.get(mesh), ownedOnce = !seen.has(mesh); seen.add(mesh);
            const valid = ownedOnce && !!watchedMesh && watchedMesh.record.expected === 1 && watchedMesh.record.count === 0 && watchedMesh.record.name === 'instance-buffer:' + mesh.name;
            expect(valid, label + ': exact initially undisposed P4 instance-buffer identity ' + mesh.uuid); allWatched = allWatched && valid;
            buffers.push({ watchIndex: watchedMesh ? watchedMesh.index : -1, name: watchedMesh ? watchedMesh.record.name : 'instance-buffer:' + mesh.name,
              meshUuid: mesh.uuid, rootUuid: root.uuid, index, key, panelMode: r.panelMode, role: entry.role, side: entry.side || null, sourceAssetId: entry.assetId,
              kind: sourceBatch ? 'source-batch' : 'dynamic-display', instances: mesh.count }); evidence.buffers++;
          });
          expect(evidence.sourceBatches === asset.batches.length && evidence.buffers >= evidence.sourceBatches && allWatched, label + ': every real material batch and private dynamic instance buffer is watched ' + entry.assetId);
          evidence.covered = matches.length === 1 && evidence.sourceBatches === asset.batches.length && evidence.buffers > 0 && allWatched;
        }
      }
    }
    const families = { 'full-moving': row => row.panelMode === 'full-source' && row.moving,
      'full-end': row => row.panelMode === 'full-source' && row.role.startsWith('end-'),
      'full-fixed': row => row.panelMode === 'full-source' && row.role.includes('-fixed'),
      'full-header': row => row.panelMode === 'full-source' && row.role === 'header',
      'full-light': row => row.panelMode === 'full-source' && row.role.startsWith('light-'),
      'half-left': row => row.panelMode === 'half-single' && row.side === 'left',
      'half-right': row => row.panelMode === 'half-single' && row.side === 'right' };
    const familyCoverage = Object.entries(families).map(([family, test]) => { const selected = roots.filter(test); return { family, applicable: selected.length > 0,
      expectedRoots: selected.length, watchedRoots: selected.filter(row => row.covered).length, buffers: selected.reduce((n, row) => n + row.buffers, 0),
      reason: selected.length ? 'actual-live-layout/source-roots' : 'not-present-in-actual-live-layout' }; });
    expect(groups.some(row => row.panelMode === 'full-source') && groups.some(row => row.panelMode === 'half-single'), 'Lifecycle route must actually contain both full-source and half-source families');
    for (const family of familyCoverage) expect(!family.applicable || family.expectedRoots === family.watchedRoots && family.buffers > 0, 'Complete applicable live family evidence: ' + family.family);
    expect(buffers.length > 0 && new Set(buffers.map(row => row.watchIndex)).size === buffers.length, 'Each real P4 instance buffer must map to exactly one watcher record');
    return { groups, roots, buffers, familyCoverage, failures, passed: failures.length === 0 };
  });
}
async function lifecycleAndFallback(page, report, checkpoint, item) {
  const original = await page.evaluate(() => window.__sim.shmetro.p4.getOptions());
  try {
    await options(page, ENABLED); await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
    const contract = await contracts(page), fare = await P3.fareSnapshot(page);
    let plateau;
    for (let round = 0; round < 10; round++) {
      const ownerWatch = await page.evaluate(() => {
        const S = window.__sim, G = S.G, target = S.stationObjs.findIndex(Boolean);
        Object.assign(G, { targetIdx: target, s: S.playerStopPos(S.path.stations[target]) - 4 * S.playerDirection(), v: 0, stopState: 'stop', doorsOpen: false, doorT: 0, ato: false, lever: -1, notch: -7 });
        S.snapTrain(); S.advance(.02); const owner = S.playerPlatformPsd(); window.__p4OwnerBeforeRebuild = owner;
        return { targetIdx: target, locked: owner.locked === true, recordLocked: owner.p4Panels.record.locked === true };
      });
      assert(ownerWatch.locked && ownerWatch.recordLocked, 'Real physics must own a locked side before lifecycle teardown');
      await waitForP4DisplayImages(page, 120000, true);
      const watched = await P2.watchPrivateDisposal(page);
      assert(watched.privateResources > 0 && watched.sharedResources > 0, 'Real private/shared ownership evidence required');
      const p4Watched = await p4DisposalSnapshot(page);
      assert(p4Watched.passed, 'Every actual P4 source/dynamic buffer must be watched before rebuild: ' + JSON.stringify(p4Watched.failures.slice(0, 12)));
      await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
      const ownerRelease = await page.evaluate(() => { const owner = window.__p4OwnerBeforeRebuild; delete window.__p4OwnerBeforeRebuild; return { present: !!owner, unlocked: !!owner && owner.locked === false, recordUnlocked: !!owner && owner.p4Panels.record.locked === false }; });
      assert(ownerRelease.present && ownerRelease.unlocked && ownerRelease.recordUnlocked, 'Scene destruction releases the actual old player-owned lock before discarding its meshes');
      const disposal = await P2.collectPrivateDisposal(page);
      assert(disposal.passed, 'Private buffers/textures dispose once and shared assets survive: ' + JSON.stringify(disposal.records.filter(r => r.count !== r.expected)));
      const p4Disposed = p4Watched.buffers.map(buffer => {
        const actual = disposal.records[buffer.watchIndex];
        assert(actual && actual.name === buffer.name && actual.expected === 1 && actual.count === 1, 'Each exact real P4 instance-buffer identity must dispose once: ' + JSON.stringify({ buffer, actual }));
        return { ...buffer, expected: actual.expected, count: actual.count };
      });
      assert.equal(p4Disposed.length, p4Watched.buffers.length, 'All pre-rebuild P4 instance buffers require individual disposal evidence');
      const row = await panelSnapshot(page, item); assert(row.passed, JSON.stringify(row.failures.slice(0, 8)));
      await fixedStationRender(page, row.selected.index);
      const counts = await page.evaluate(() => { const S = window.__sim, s = S.shmetro.getStatus(); return { cache: s.cache, decodeCount: s.decodeCount, activeGroups: s.activeGroups, instances: s.instances, dynamicFaces: s.dynamicFaces, pendingTextures: s.pendingTextures, memory: { ...S.renderer.info.memory } }; });
      if (plateau) assert.deepEqual(counts, plateau, 'Ten warm route rebuilds must plateau without clearing active shared caches'); else plateau = counts;
      assert.deepEqual(await contracts(page), contract, 'P4 rebuild moved original parking/door/navigation anchors');
      assert.deepEqual(await P3.fareSnapshot(page), fare, 'P4 lifecycle changed wallet/trip');
      const protectedCache = await page.evaluate(() => window.__sim.shmetro.clearCache());
      assert.equal(protectedCache.cleared, false); assert.equal(protectedCache.reason, 'active-assemblies');
      report.lifecycle.push({ round: round + 1, ownerWatch, ownerRelease, watched, disposal: { passed: disposal.passed, resources: disposal.records.length, p4Buffers: p4Disposed.length,
        p4Groups: p4Watched.groups, p4Roots: p4Watched.roots, familyCoverage: p4Watched.familyCoverage, p4Records: p4Disposed }, counts });
      await checkpoint('p4:lifecycle:' + (round + 1)); saveReport(report);
    }
    const missingSelection = await page.evaluate(() => {
      const S = window.__sim, selected = {};
      for (let index = 0; index < S.stationObjs.length; index++) {
        const so = S.stationObjs[index]; if (!so || so.station.synthetic) continue;
        for (const key of ['psdL', 'psdR', 'psdLOuter', 'psdROuter']) {
          const p = so[key], manager = p && p.p4Panels, r = manager && manager.record;
          if (!r || !['assembled', 'locked'].includes(r.status)) continue;
          if (!selected.full && r.panelMode === 'full-source') {
            const entry = r.layout.find(row => row.moving === true && row.count > 0);
            const root = entry && manager.assemblies.find(root => root.userData.shmetroP4.panel === entry.role && root.userData.shmetroP4.sourceAssetId === entry.assetId);
            const meshes = []; if (root) root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.userData.shmetroAssetId === entry.assetId) meshes.push(mesh); });
            if (entry && root && S.shmetro.data.psd.assetIds.includes(entry.assetId) && meshes.length > 0 && meshes.every(mesh => mesh.count === entry.count)) selected.full = { index, station: so.station.zh, key, kind: 'full-height', panelMode: r.panelMode, role: entry.role, assetId: entry.assetId, rootUuid: root.uuid, instances: entry.count };
          }
          if (!selected.halfRight && r.panelMode === 'half-single') {
            const root = manager.assemblies.find(root => root.userData.shmetroP4.side === 'right');
            if (!root) continue; const meta = root.userData.shmetroP4, meshes = [];
            root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.userData.shmetroAssetId === meta.sourceAssetId) meshes.push(mesh); });
            if (meshes.length > 0 && meshes.every(mesh => mesh.count === p.leaves.filter(leaf => leaf.dir > 0).length)) selected.halfRight = { index, station: so.station.zh, key, kind: 'half-height', panelMode: r.panelMode, role: meta.panel, side: meta.side, assetId: meta.sourceAssetId, rootUuid: root.uuid, instances: meshes[0].count };
          }
        }
      }
      return selected;
    });
    assert.equal(item.routeId, 'full1', 'Missing-resource fixture must select sources from the actual full1 lifecycle route');
    assert(missingSelection.full && missingSelection.halfRight, 'Actual full1 moving layout and half-height right source must both supply missing-resource evidence');
    const missingIds = [missingSelection.full.assetId, missingSelection.halfRight.assetId];
    assert.equal(new Set(missingIds).size, 2, 'Delete one genuinely referenced full moving asset and the separate half-right asset');
    const fallbacks = [{ id: 'phase-disabled', value: { ...ENABLED, enabled: false }, reason: 'phase-disabled' },
      { id: 'bottom-category-disabled', value: { ...ENABLED, disabledCategories: ['bottomPanel'] }, reason: 'phase-disabled' },
      { id: 'missing-live-full-moving-and-half-right', value: ENABLED, reason: { 'full-height': 'full-height-source-unavailable', 'half-height': 'asset-unavailable' }, missing: missingIds, selection: missingSelection }];
    for (const test of fallbacks) {
      await options(page, test.value);
      const missingEvidence = test.missing ? { selection: test.selection, removed: null, restored: null } : null;
      try {
        if (test.missing) {
          missingEvidence.removed = await page.evaluate(ids => {
            const data = window.__sim.shmetro.data;
            if (window.__p4MissingSources) throw new Error('Unrestored prior missing-resource fixture');
            const originals = ids.map(id => [id, data.assets[id]]);
            if (originals.some(([, asset]) => !asset)) throw new Error('Every selected real source must exist before deletion');
            window.__p4MissingSources = originals; for (const [id] of originals) delete data.assets[id];
            return { ids, originals: originals.length, allAbsent: ids.every(id => !Object.prototype.hasOwnProperty.call(data.assets, id)) };
          }, test.missing);
          assert(missingEvidence.removed.allAbsent && missingEvidence.removed.originals === 2, 'Both actual referenced source objects must be absent before rebuilding');
        }
        await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
        const row = await panelSnapshot(page, item, test.reason);
        assert(row.passed, 'Actual legacy fallback failed: ' + JSON.stringify(row.failures.slice(0, 8)));
        assert.deepEqual(await contracts(page), contract, 'P4 enabled/disabled/missing-source path changed original anchors');
        assert.deepEqual(await P3.fareSnapshot(page), fare, 'P4 fallback changed wallet/trip');
        report.fallback.push({ kind: test.id, passed: true, stations: row.records, checks: row.checks, reason: test.reason, missingEvidence });
        await checkpoint('p4:fallback:' + test.id); saveReport(report);
      } finally {
        if (test.missing) {
          missingEvidence.restored = await page.evaluate(() => {
            const data = window.__sim.shmetro.data, originals = window.__p4MissingSources || [];
            for (const [id, asset] of originals) data.assets[id] = asset;
            const result = { ids: originals.map(([id]) => id), originals: originals.length, sameOriginalObjects: originals.length === 2 && originals.every(([id, asset]) => data.assets[id] === asset) };
            delete window.__p4MissingSources; return result;
          });
          assert(missingEvidence.restored.sameOriginalObjects, 'Restore both exact original source objects, not clones or replacements');
          assert.deepEqual(missingEvidence.restored.ids, test.missing, 'Every deliberately missing source must be restored'); saveReport(report);
        }
      }
    }
    await options(page, ENABLED); await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
    const recovered = await panelSnapshot(page, item); assert(recovered.passed, 'Fallback recovery must reassemble both source families');
    assert.deepEqual(await contracts(page), contract, 'Fallback recovery moved original anchors');
    report.fallbackRecovery = { passed: true, checks: recovered.checks };
  } finally { await options(page, original); }
}
// P4 visual evidence uses the actual platform leaf/opening coordinates. The P3
// whole-station camera remains untouched for the separate lifecycle plateau check.
const P4_SEQUENCE_POSITIONS = ['first', 'middle', 'last'], P4_SEQUENCE_FRAMES = [0, .25, .5, .75, 1];
async function renderP4DoorState(page, index, groupKey, openT, view = {}) {
  await waitForP4DisplayImages(page, 120000, !!view.openingPosition);
  return page.evaluate(({ index, groupKey, openT, view }) => {
    const S = window.__sim, so = S.stationObjs[index], p = so && so[groupKey];
    if (!p || !p.openings.length || !p.p4Panels) throw new Error('Actual P4 door group required for close-up rendering');
    const V = S.camera.position.constructor, M = S.camera.matrix.constructor, parent = so.group.parent, at = parent.children.indexOf(so.group), visible = so.group.visible;
    const saved = { t: p.t, locked: p.locked === true, reason: p.lockReason }, order = parent.children.map(o => o.uuid), oldTarget = S.renderer.getRenderTarget();
    const crowd = so.crowd && so.crowd.group, crowdVisible = crowd && crowd.visible;
    const scene = new S.scene.constructor(); scene.environment = S.scene.environment; scene.background = S.scene.background;
    S.scene.traverse(o => { if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) { const light = o.clone(false); light.visible = true; light.castShadow = false; scene.add(light); } });
    const record = p.p4Panels.record, fullSource = record.panelMode === 'full-source', inputs = record.layoutInputs || {};
    const physicalOpenings = p.openings.map((z, index) => ({ z, index })).sort((a, b) => a.z - b.z || a.index - b.index);
    const requestedRank = view.openingPosition ? ({ first: 0, middle: Math.floor(p.openings.length / 2), last: p.openings.length - 1 })[view.openingPosition] : null;
    const openingIndex = view.openingPosition ? physicalOpenings[requestedRank]?.index
      : p.openings.indexOf(p.openings.slice().sort((a, b) => Math.abs(a) - Math.abs(b))[0]);
    const openingRank = physicalOpenings.findIndex(row => row.index === openingIndex);
    if (!Number.isInteger(openingIndex) || openingIndex < 0 || openingIndex >= p.openings.length) throw new Error('Actual opening index required');
    if (view.openingPosition && (!fullSource || p.height < 1.6 || p.openings.length < 3 || !['assembled', 'locked'].includes(record.status))) throw new Error('Sequence requires a real full-height full-source group with distinct first/middle/last doors');
    const headH = view.includeHeader ? inputs.headH : 0;
    if (view.includeHeader && (!Number.isFinite(headH) || headH <= 0)) throw new Error('Actual full-source layoutInputs.headH required');
    const opening = p.openings[openingIndex], aspect = S.renderer.domElement.width / S.renderer.domElement.height, fov = 46;
    const span = p.leafW * 2 + p.openDist * 2 + .6, framedHeight = p.height + headH;
    const distance = Math.max(2.8, framedHeight * 1.25 / (2 * Math.tan(fov * Math.PI / 360)), span * 1.15 / (2 * Math.tan(fov * Math.PI / 360) * aspect));
    const eye = new V(p.leafX + p.inward * distance, p.baseY + framedHeight * .5, opening), aim = new V(p.leafX, p.baseY + framedHeight * .5, opening);
    const camera = S.camera.clone(), roots = p.p4Panels.assemblies, targetMeshes = new Set([p.leafMesh, p.frameMesh]);
    for (const root of roots) root.traverse(mesh => { if (mesh.isMesh) targetMeshes.add(mesh); });
    const activeLightState = openT > 0 ? 'on' : 'off';
    const openingLeafIndices = p.leaves.flatMap((leaf, i) => Math.abs(leaf.z - opening) <= p.leafW ? [i] : []);
    const openingLeaves = openingLeafIndices.map(i => p.leaves[i]);
    const selectedOpening = { originalIndex: openingIndex, physicalRank: openingRank, z: opening, leafWidth: p.leafW, leafIndices: openingLeafIndices,
      order: 'ascending-station-local-Z', orderedOpenings: physicalOpenings.map(row => ({ openingIndex: row.index, z: row.z })),
      previousZ: physicalOpenings[openingRank - 1]?.z ?? null, nextZ: physicalOpenings[openingRank + 1]?.z ?? null };
    const targetSides = new Set(openingLeaves.map(leaf => leaf.dir * p.inward > 0 ? 'left' : 'right'));
    const lightRole = root => /^light-(on|off)-(left|right)$/.exec(root.userData.shmetroP4.panel || '');
    const activeLightSourceIds = roots.filter(root => { const m = lightRole(root); return m && m[1] === activeLightState && targetSides.has(m[2]); }).map(root => root.userData.shmetroP4.sourceAssetId).sort();
    const inactiveLightSourceIds = roots.filter(root => { const m = lightRole(root); return m && m[1] !== activeLightState && targetSides.has(m[2]); }).map(root => root.userData.shmetroP4.sourceAssetId).sort();
    let oracle = null;
    if (view.openingPosition) {
      const lineNo = String(record.lineNo || ''), line = lineNo.includes('/') ? { id: 'L34', lineNo: lineNo.split('/')[0], badge: lineNo, shared: true } : { id: 'L' + lineNo, lineNo, badge: lineNo };
      oracle = S.shmetro.p4.fullLayout({ ...inputs, line, route: S.path || S.routeDef || {}, station: so.station, stationIndex: index,
        templateId: record.templateId, platformSide: so.topology, direction: S.G.dir, destination: S.train.destination, travelDirection: S.G.dir,
        height: p.height, baseY: p.baseY, leafX: p.leafX, leafW: p.leafW, leafDepth: .065, openDist: p.openDist, inward: p.inward,
        leaves: p.leaves, openings: p.openings,
        legacyHeaderObjects: record.renderAdaptation && record.renderAdaptation.header !== 'source' ? [{}] : [],
        legacyLightObjects: record.renderAdaptation && record.renderAdaptation.lights && record.renderAdaptation.lights.available === false ? [{}] : [] });
    }
    const selectedMovingEntries = oracle ? oracle.entries.filter(entry => entry.moving && entry.placements.some(placement => openingLeafIndices.includes(placement.leafIndex))) : [];
    const sourceLeafTypes = [...new Set(selectedMovingEntries.map(entry => entry.role.startsWith('end-moving-') ? 'end' : entry.role.startsWith('middle-moving-') ? 'middle' : null))];
    if (oracle && (sourceLeafTypes.length !== 1 || !sourceLeafTypes[0])) throw new Error('Selected physical opening must have one actual fullLayout moving-leaf family');
    const doorMovingSourceIds = [], doorLeafType = fullSource ? oracle ? sourceLeafTypes[0] : openingLeafIndices.every(i => i < 2 || i >= p.leaves.length - 2) ? 'end' : 'middle' : record.panelMode;
    selectedOpening.sourceRoles = [...new Set(selectedMovingEntries.map(entry => entry.role))].sort();
    if (fullSource) {
      if (oracle) doorMovingSourceIds.push(...selectedMovingEntries.map(entry => entry.assetId));
      else {
        const moving = S.shmetro.data.psd.moving;
        for (const leaf of openingLeaves) {
          const leafIndex = p.leaves.indexOf(leaf), doorIndex = Math.floor(leafIndex / 2), atEnd = doorIndex === 0 || doorIndex === p.openings.length - 1;
          const side = leaf.dir * p.inward > 0 ? 'left' : 'right';
          for (const half of ['bottom', 'top']) {
            const pair = moving.end && moving.end[half] && moving.end[half][side];
            if (atEnd && pair) doorMovingSourceIds.push(pair.layer1, pair.layer2);
            else doorMovingSourceIds.push(moving[half] && moving[half][side]);
          }
        }
      }
      if (!doorMovingSourceIds.filter(Boolean).length) throw new Error('Full-source camera has no door-local moving source ids');
      if (targetSides.size && !activeLightSourceIds.length) throw new Error('Full-source camera has no active target-door light source ids');
    }
    const expectedSourceIds = fullSource
      ? [...new Set([...doorMovingSourceIds.filter(Boolean), ...activeLightSourceIds])].sort()
      : roots.filter(root => { const m = lightRole(root); return !m || (m[1] === activeLightState && targetSides.has(m[2])); }).map(root => root.userData.shmetroP4.sourceAssetId).sort(),
      hooks = [], drawn = [], drawnP4 = [], legacy = [], drawnRoots = new Set(), rootByMesh = new Map();
    const relevantIds = new Set([...expectedSourceIds, ...inactiveLightSourceIds]);
    const sourceRoots = roots.filter(root => relevantIds.has(root.userData.shmetroP4.sourceAssetId) || view.includeHeader && root.userData.shmetroP4.panel === 'header');
    for (const root of sourceRoots) root.traverse(mesh => { if (mesh.isMesh) rootByMesh.set(mesh, root); });
    const rootVisibility = roots.map(root => [root, root.visible]);
    const poseMeshes = [p.leafMesh, ...targetMeshes].filter((mesh, i, all) => mesh && mesh.isInstancedMesh && all.indexOf(mesh) === i);
    const savedPose = view.openingPosition ? poseMeshes.map(mesh => [mesh, Array.from(mesh.instanceMatrix.array)]) : [];
    so.group.traverse(mesh => {
      if (!mesh.isMesh || !mesh.userData.shmetroAssetId && !targetMeshes.has(mesh)) return;
      const fn = mesh.onBeforeRender; hooks.push([mesh, fn]);
      mesh.onBeforeRender = function(...args) {
        if (this.userData.shmetroAssetId) { drawn.push(this.userData.shmetroAssetId); if (targetMeshes.has(this)) drawnP4.push(this.userData.shmetroAssetId); }
        if (rootByMesh.has(this)) drawnRoots.add(rootByMesh.get(this));
        if (this === p.leafMesh) legacy.push('leaf'); if (this === p.frameMesh) legacy.push('frame');
        if (fn) fn.apply(this, args);
      };
    });
    const cameraContract = { method: 'actual-platform-side-perpendicular-door-close-up', isolation: 'station-crowd-hidden-only-for-unobstructed-door-inspection', crowdHidden: !!crowd, groupKey, eye: eye.toArray(), aim: aim.toArray(), fov, aspect,
      leafX: p.leafX, baseY: p.baseY, height: p.height, inward: p.inward, opening, openingIndex,
      ...(view.includeHeader ? { headH, framedHeight, frameBottom: p.baseY, frameTop: p.baseY + p.height + headH, openingPosition: view.openingPosition, openingRank, selectedOpening, includesFullHeader: true } : {}),
      doorLeaves: p.leaves.map((leaf, i) => ({ index: i, z: leaf.z, dir: leaf.dir })).filter(leaf => Math.abs(leaf.z - opening) <= p.leafW),
      stationPosition: so.group.position.toArray(), stationQuaternion: so.group.quaternion.toArray(), width: S.renderer.domElement.width, heightPixels: S.renderer.domElement.height, quality: S.G.quality };
    let pngDataUri, calls, triangles, restored, renderedState, restoration, rootEvidence, sourceInstances, framing;
    const stateBefore = { ...saved, reason: saved.reason || null, status: record.status };
    try {
      p.setLocked(false); p.setOpen(openT); if (crowd) crowd.visible = false;
      scene.add(so.group); so.group.visible = true; scene.updateMatrixWorld(true);
      camera.position.copy(so.group.localToWorld(eye)); camera.up.copy(so.station.frame.up); camera.lookAt(so.group.localToWorld(aim));
      camera.fov = fov; camera.aspect = aspect; camera.near = .02; camera.far = Math.max(35, distance * 5); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      S.renderer.setRenderTarget(null); S.renderer.info.reset(); S.renderer.render(scene, camera);
      calls = S.renderer.info.render.calls; triangles = S.renderer.info.render.triangles; pngDataUri = S.renderer.domElement.toDataURL('image/png');
      renderedState = { t: p.t, locked: p.locked === true, reason: p.lockReason || null, status: record.status, activeLightState };
      rootEvidence = sourceRoots.map(root => ({ uuid: root.uuid, role: root.userData.shmetroP4.panel, sourceAssetId: root.userData.shmetroP4.sourceAssetId,
        visible: root.visible, assembled: root.userData.shmetro.status === 'assembled', drawn: drawnRoots.has(root),
        instances: record.layout && record.layout.find(row => row.role === root.userData.shmetroP4.panel && row.assetId === root.userData.shmetroP4.sourceAssetId)?.count || 0 }));
      sourceInstances = oracle ? oracle.entries.filter(entry => entry.moving).flatMap(entry => {
        const root = sourceRoots.find(root => root.userData.shmetroP4.panel === entry.role && root.userData.shmetroP4.sourceAssetId === entry.assetId);
        const meshes = []; if (root) root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.userData.shmetroAssetId === entry.assetId) meshes.push(mesh); });
        return entry.placements.flatMap((placement, instanceIndex) => {
          if (!openingLeafIndices.includes(placement.leafIndex)) return [];
          const expected = placement.matrix.slice(); expected[14] += placement.dir * p.openDist * placement.travelFactor * openT;
          const matricesMatch = meshes.length === S.shmetro.data.assets[entry.assetId].batches.length && meshes.length > 0 && meshes.every(mesh => {
            if (instanceIndex >= mesh.count) return false; const actual = new M(); mesh.getMatrixAt(instanceIndex, actual);
            return actual.elements.every((value, j) => Math.abs(value - expected[j]) < .00002);
          });
          return [{ leafIndex: placement.leafIndex, instanceIndex, role: entry.role, sourceAssetId: entry.assetId, rootUuid: root && root.uuid || null, travelFactor: placement.travelFactor, matricesMatch }];
        });
      }) : [];
      framing = view.includeHeader ? [p.baseY, p.baseY + framedHeight].flatMap(y => [-span / 2, span / 2].map(dz => {
        const point = so.group.localToWorld(new V(p.leafX, y, opening + dz)).project(camera); return { x: point.x, y: point.y, z: point.z };
      })) : [];
    } finally {
      for (const [mesh, fn] of hooks) mesh.onBeforeRender = fn;
      p.setLocked(false); p.setOpen(saved.t); p.setLocked(saved.locked, saved.reason); if (crowd) crowd.visible = crowdVisible;
      so.group.removeFromParent(); parent.add(so.group); const now = parent.children.indexOf(so.group); parent.children.splice(now, 1); parent.children.splice(at, 0, so.group);
      so.group.visible = visible; so.group.updateMatrixWorld(true); S.renderer.setRenderTarget(oldTarget); scene.clear();
      restored = (!crowd || crowd.visible === crowdVisible) && p.t === saved.t && (p.locked === true) === saved.locked && (!saved.locked || p.lockReason === saved.reason) && so.group.parent === parent && so.group.visible === visible && JSON.stringify(parent.children.map(o => o.uuid)) === JSON.stringify(order);
      restoration = { stateBefore, stateAfter: { t: p.t, locked: p.locked === true, reason: p.lockReason || null, status: record.status },
        rootsVisible: rootVisibility.every(([root, wasVisible]) => root.visible === wasVisible),
        instanceMatrices: savedPose.every(([mesh, values]) => values.length === mesh.instanceMatrix.array.length && values.every((value, i) => value === mesh.instanceMatrix.array[i])),
        renderTarget: S.renderer.getRenderTarget() === oldTarget, crowd: !crowd || crowd.visible === crowdVisible, originalContract: restored };
      if (view.openingPosition) restored = restored && restoration.rootsVisible && restoration.instanceMatrices && restoration.renderTarget;
    }
    return { station: so.station.zh, index, groupKey, topology: so.topology, template: so.template, state: openT === 0 ? 'closed' : openT === 1 ? 'open' : 'partial-' + String(openT).replace('.', 'p'), openT,
      openingIndex, openingRank, selectedOpening, openingCount: p.openings.length, openingPosition: view.openingPosition || null, doorLeafType, panelMode: record.panelMode,
      renderedState, restoration, rootEvidence, sourceInstances, framing, displayImages: record.displayImages || null,
      displayAdaptations: view.openingPosition ? record.displayAdaptations : null,
      renderEvidence: { kind: 'source-root-batch-callbacks-only', selectedInstanceVisibilityProven: false, visualInspectionRequired: true,
        reason: 'A shared end-layer/light/header root can contain other doors; callbacks and matching matrices are numerical evidence, not an occlusion or visual pass' },
      cameraContract, expectedSourceIds, activeLightSourceIds, inactiveLightSourceIds, drawnSourceIds: [...new Set(drawn)].sort(), drawnP4SourceIds: [...new Set(drawnP4)].sort(), drawnLegacy: [...new Set(legacy)].sort(), calls, triangles, restored, pngDataUri };
  }, { index, groupKey, openT, view });
}
function assertP4DoorCapture(image) {
  assert(/^data:image\/png;base64,/.test(image.pngDataUri), 'Actual P4 door PNG required');
  assert(image.restored, 'Door state/lock, station parent order and visibility must restore after each visual capture');
  assert(image.calls > 0 && image.cameraContract.doorLeaves.length === 2, 'Actual target opening and both original leaf anchors must be framed');
  if (image.expectedSourceIds.length) assert(image.expectedSourceIds.every(id => image.drawnP4SourceIds.includes(id)), 'Every selected visible source panel and the active door-local signal state must reach the door camera renderer');
  else assert(image.drawnLegacy.includes('leaf'), 'Explicitly retained APM must draw the actual legacy moving leaf');
  assert(image.activeLightSourceIds.every(id => image.drawnP4SourceIds.includes(id)), 'The target opening must render its active source light state');
  assert(image.inactiveLightSourceIds.every(id => !image.drawnP4SourceIds.includes(id)), 'The mutually exclusive source light state must remain hidden');
}
async function captureP4DoorPair(page, index, groupKey, prefix, meta = {}) {
  const captures = [];
  for (const openT of [0, 1]) {
    const image = await renderP4DoorState(page, index, groupKey, openT);
    assertP4DoorCapture(image);
    const file = path.join(IMAGE_DIR, prefix + '-' + groupKey + '-' + image.state + '.png');
    fs.writeFileSync(file, Buffer.from(image.pngDataUri.split(',')[1], 'base64'));
    const { pngDataUri, ...details } = image; captures.push({ ...meta, ...details, file });
  }
  assert.deepEqual(captures[0].cameraContract, captures[1].cameraContract, 'Closed/open door evidence must use exactly the same camera');
  return captures;
}
async function captureP4DoorSequence(page, index, groupKey, prefix, meta = {}) {
  const captures = [];
  for (const openingPosition of P4_SEQUENCE_POSITIONS) {
    const frames = [];
    for (const openT of P4_SEQUENCE_FRAMES) {
      const image = await renderP4DoorState(page, index, groupKey, openT, { openingPosition, includeHeader: true });
      assertP4DoorCapture(image);
      assert.equal(image.panelMode, 'full-source'); assert.equal(image.renderedState.status, 'assembled'); assert.equal(image.renderedState.t, openT);
      const expectedRank = openingPosition === 'first' ? 0 : openingPosition === 'last' ? image.openingCount - 1 : Math.floor(image.openingCount / 2);
      const selected = image.selectedOpening, leafIndices = image.cameraContract.doorLeaves.map(leaf => leaf.index);
      assert.equal(image.openingRank, expectedRank, 'Sequence selects first/middle/last by actual ascending opening Z');
      assert.equal(selected.physicalRank, expectedRank); assert.equal(selected.originalIndex, image.openingIndex);
      assert.equal(selected.order, 'ascending-station-local-Z'); assert.equal(selected.orderedOpenings.length, image.openingCount);
      assert(selected.orderedOpenings.every((row, i, rows) => Number.isFinite(row.z) && (i === 0 || rows[i - 1].z < row.z)), 'Physical opening order must strictly follow actual Z without rewriting original indices');
      assert.deepEqual(selected.orderedOpenings[expectedRank], { openingIndex: image.openingIndex, z: selected.z }, 'Record the original opening index at the chosen physical rank');
      assert.equal(image.cameraContract.opening, selected.z, 'The camera must aim at the actual selected opening position');
      assert.equal(image.doorLeafType, openingPosition === 'middle' ? 'middle' : 'end', 'First/last must use real end leaves; middle must use ordinary leaves');
      assert.deepEqual(leafIndices, selected.leafIndices, 'Framed original anchors must be the actual leaf indices matching the selected opening');
      assert.equal(new Set(leafIndices).size, 2, 'Two distinct actual leaf anchors are required');
      assert(image.cameraContract.doorLeaves.every(leaf => Math.abs(leaf.z - selected.z) <= selected.leafWidth), 'Both selected original leaf positions must match this physical opening');
      assert(image.sourceInstances.length > 0 && image.sourceInstances.every(row => row.matricesMatch && row.rootUuid && leafIndices.includes(row.leafIndex) && selected.sourceRoles.includes(row.role) && row.role.startsWith(image.doorLeafType + '-moving-')), 'Every selected source instance must match its real end/middle layout and requested opening');
      for (const leafIndex of leafIndices) for (const half of ['bottom', 'top']) {
        const rows = image.sourceInstances.filter(row => row.leafIndex === leafIndex && row.role.startsWith(image.doorLeafType + '-moving-' + half));
        assert.equal(rows.length, image.doorLeafType === 'end' ? 2 : 1, 'Both source halves and all actual end layers must be present');
        assert.deepEqual(rows.map(row => row.travelFactor).sort(), image.doorLeafType === 'end' ? [.5, 1] : [1], 'Original end full/half travel and ordinary full travel remain unchanged');
      }
      assert.equal(image.renderedState.activeLightState, openT > 0 ? 'on' : 'off');
      assert(image.activeLightSourceIds.length >= 2 && image.activeLightSourceIds.every(id => image.rootEvidence.some(root => root.sourceAssetId === id && root.visible && root.drawn && root.assembled)), 'Both handed source lights must reach the renderer in the selected state');
      assert(image.inactiveLightSourceIds.every(id => image.rootEvidence.some(root => root.sourceAssetId === id && !root.visible && !root.drawn)), 'Opposite source light roots must stay hidden in every frame');
      assert(image.displayImages && image.displayImages.pending === 0 && image.displayImages.errors.length === 0, 'Actual RMG image requests must finish before each sequence frame');
      const adaptations = Object.values(image.displayAdaptations || {});
      assert(adaptations.length > 0 && adaptations.every(row => row.missingImages.length === 0 && row.failedImages.length === 0), 'Settled RMG images must also have reached the actual header canvases');
      assert(image.cameraContract.includesFullHeader && image.cameraContract.headH > 0 && image.cameraContract.frameTop === image.cameraContract.baseY + image.cameraContract.height + image.cameraContract.headH, 'Frame the complete real layoutInputs.headH header');
      assert(image.framing.length === 4 && image.framing.every(point => [point.x, point.y, point.z].every(Number.isFinite) && Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1), 'Original door and complete header envelope must fit inside the same camera frustum');
      assert(image.rootEvidence.some(root => root.role === 'header' && root.visible && root.drawn), 'Record real source header draw evidence without claiming an occlusion pass');
      assert.deepEqual(image.restoration.stateAfter, image.restoration.stateBefore, 'Each frame must restore the original door, lock and manager state');
      if (frames.length) assert.deepEqual(image.cameraContract, frames[0].cameraContract, 'All five openings of one selected door must use exactly the same camera');
      const file = path.join(IMAGE_DIR, prefix + '-' + groupKey + '-' + openingPosition + '-opening-' + image.openingIndex + '-rank-' + image.openingRank + '-t' + Math.round(openT * 100).toString().padStart(3, '0') + '-' + image.state + '.png');
      assert(!captures.some(row => row.file === file), 'Each sequence frame needs a unique filename');
      fs.writeFileSync(file, Buffer.from(image.pngDataUri.split(',')[1], 'base64'));
      const { pngDataUri, ...details } = image; frames.push({ ...meta, ...details, file });
    }
    assert.deepEqual(frames.map(row => row.openT), P4_SEQUENCE_FRAMES, 'Every selected opening requires the complete five-frame sequence');
    captures.push(...frames);
  }
  return captures;
}
function p4VisualCapturePlan(cases) {
  const base = cases.flatMap(item => item.kinds.flatMap(kind => (kind === 'double-island' ? ['psdL', 'psdR', 'psdLOuter', 'psdROuter'] : ['psdL', 'psdR']).map(groupKey => ({ routeId: item.routeId, kind, groupKey, frames: [0, 1] }))));
  const sequence = ['psdL', 'psdR'].flatMap(groupKey => P4_SEQUENCE_POSITIONS.map(openingPosition => ({ routeId: 'full11', kind: 'full-height', groupKey, openingPosition, frames: P4_SEQUENCE_FRAMES })));
  const expectedBase = base.reduce((n, group) => n + group.frames.length, 0), expectedSequence = sequence.reduce((n, group) => n + group.frames.length, 0);
  return { base, sequence, expectedBase, expectedSequence, expectedCaptures: expectedBase + expectedSequence,
    sequenceSelection: 'first/middle/last by actual ascending opening Z; record original openingIndex, physicalRank, selected Z and matched leaf indices',
    sequenceCamera: 'same platform-side camera per opening; full actual layoutInputs.headH header; only original NPC isolation',
    completion: 'Every planned base pair and each of six selected five-frame sequences must be complete, with unique files; callbacks are numerical evidence only' };
}
function p4VisualCaptureCoverage(captures, plan) {
  const check = (groups, captureKind) => groups.map(group => {
    const rows = captures.filter(row => row.captureKind === captureKind && row.routeId === group.routeId && row.kind === group.kind && row.groupKey === group.groupKey && (!group.openingPosition || row.openingPosition === group.openingPosition));
    const actualFrames = rows.map(row => row.openT), indices = [...new Set(rows.map(row => row.openingIndex))], ranks = [...new Set(rows.map(row => row.openingRank))];
    return { ...group, actualFrames, openingIndices: indices, physicalRanks: ranks, selectedOpening: rows[0]?.selectedOpening || null, complete: JSON.stringify(actualFrames) === JSON.stringify(group.frames) && indices.length === 1 && ranks.length === 1 && rows.every(row => row.restored && JSON.stringify(row.cameraContract) === JSON.stringify(rows[0].cameraContract)) };
  });
  const base = check(plan.base, 'base'), sequence = check(plan.sequence, 'sequence');
  const baseCount = captures.filter(row => row.captureKind === 'base').length, sequenceCount = captures.filter(row => row.captureKind === 'sequence').length;
  const uniqueFiles = new Set(captures.map(row => row.file)).size === captures.length;
  return { base, sequence, baseCount, sequenceCount, uniqueFiles,
    complete: base.every(group => group.complete) && sequence.every(group => group.complete) && baseCount === plan.expectedBase && sequenceCount === plan.expectedSequence && captures.length === plan.expectedCaptures && uniqueFiles };
}
async function visualMain() {
  const cases = [{ routeId: 'full11', kinds: ['full-height', 'half-height'] }, { routeId: 'full41', kinds: ['apm-retained'] }, { routeId: 'full16', kinds: ['double-island'] }];
  const capturePlan = p4VisualCapturePlan(cases);
  if (PLAN_ONLY) { console.log(JSON.stringify({ visualOnly: true, mobile: MOBILE, viewport: VIEWPORT, cases, capturePlan, numericalP4Complete: false }, null, 2)); return; }
  const report = { schema: 2, phase: 'P4-visual-evidence', visualOnly: true, passed: false, complete: false, numericalP4Complete: false, mobile: MOBILE, viewport: VIEWPORT,
    scope: 'Original 20 close/open platform-side captures plus 30 full11 full-height first/middle/last five-frame captures on psdL/psdR, including the full source header; no 532-station or lifecycle execution',
    capturePlan,
    visualReview: { performed: false, reason: 'Actual images still require human inspection; render callbacks alone do not prove visibility or P4 completion' },
    routes: [], captures: [], stages: [], failures: [], errors: [], badResponses: [], artifactsBefore: artifactBaseline() };
  let browser, server, page, diagnostics;
  saveReport(report);
  try {
    let url = T.PAGE_URL;
    if (MOBILE) { assert(report.artifactsBefore.miniappDist.fileCount > 0, 'Actual miniapp dist required'); server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(VIEWPORT); page = await browser.newPage();
    if (MOBILE) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message)); page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) report.badResponses.push({ status: r.status(), url: r.url() }); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 }); await waitForRuntime(page, 120000);
    report.environment = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mobile: window.__sim.isMobileGpu }));
    assert.deepEqual(report.environment, { width: VIEWPORT.width, height: VIEWPORT.height, dpr: VIEWPORT.dpr, mobile: MOBILE });
    await options(page, ENABLED);
    for (const item of cases) {
      const route = { routeId: item.routeId, passed: false, selections: [] };
      try {
        route.load = await loadRoute(page, item.routeId, { quality: 'low', seed: 161602 }); await P2.waitP2Assets(page);
        route.selections = await page.evaluate(kinds => {
          const S = window.__sim, keys = ['psdL', 'psdR', 'psdLOuter', 'psdROuter'];
          return kinds.map(kind => {
            const index = S.stationObjs.findIndex(so => so && !so.station.synthetic && (kind === 'double-island' ? so.topology === 'double_island' : kind === 'apm-retained' ? !!S.train.spec.apm : !S.train.spec.apm && (so.psdL.height < 1.6) === (kind === 'half-height')));
            if (index < 0) throw new Error('Missing actual visual representative: ' + kind);
            const so = S.stationObjs[index]; return { kind, index, station: so.station.zh, template: so.template, topology: so.topology, groupKeys: keys.filter(key => so[key]) };
          });
        }, item.kinds);
        for (const selection of route.selections) for (const key of selection.groupKeys) {
          const prefix = 'visual-clear-' + item.routeId + '-' + selection.kind + '-' + selection.template;
          report.captures.push(...await captureP4DoorPair(page, selection.index, key, prefix, { captureKind: 'base', routeId: item.routeId, kind: selection.kind }));
          if (item.routeId === 'full11' && selection.kind === 'full-height' && ['psdL', 'psdR'].includes(key)) {
            report.captures.push(...await captureP4DoorSequence(page, selection.index, key, 'visual-sequence-' + item.routeId + '-' + selection.kind + '-' + selection.template, { captureKind: 'sequence', routeId: item.routeId, kind: selection.kind }));
          }
          const label = 'p4:visual:' + item.routeId + ':' + selection.kind + ':' + key;
          const stage = await page.evaluate(label => { const D = window.__metroGlDiagnostics; D.setStage(label); return { label, codes: D.checkpoint(label), contextLost: window.__sim.renderer.getContext().isContextLost() }; }, label);
          const aggregate = await diagnostics.snapshot();
          assert(Number.isInteger(aggregate.driverErrorCount) && aggregate.contextCount >= 1 && typeof aggregate.hasErrors === 'boolean', 'Complete native/driver GL diagnostics required');
          Object.assign(stage, { errorCount: aggregate.errorCount, driverErrorCount: aggregate.driverErrorCount, hasErrors: aggregate.hasErrors }); report.stages.push(stage);
          assert.deepEqual(stage.codes, [], label + ': GL codes'); assert.equal(stage.hasErrors, false, label + ': cumulative GL errors'); assert.equal(stage.contextLost, false, label + ': context lost'); saveReport(report);
        }
        route.passed = true;
      } catch (e) { route.error = e.stack || String(e); report.failures.push({ routeId: item.routeId, error: route.error }); }
      report.routes.push(route); saveReport(report);
    }
    report.captureCoverage = p4VisualCaptureCoverage(report.captures, capturePlan);
    report.complete = report.routes.length === cases.length && report.routes.every(route => route.passed) && report.captureCoverage.complete;
  } catch (e) { report.failures.push({ scope: 'fatal', error: e.stack || String(e) }); }
  finally {
    if (diagnostics) { try { report.gl = await diagnostics.snapshot(); } catch (e) { report.failures.push({ scope: 'diagnostics', error: String(e) }); } }
    if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve));
    report.artifactsAfter = artifactBaseline(); report.artifactsUnchanged = report.artifactsBefore.ordinaryHtml.sha256 === report.artifactsAfter.ordinaryHtml.sha256 && report.artifactsBefore.miniappDist.sha256 === report.artifactsAfter.miniappDist.sha256;
    if (!report.artifactsUnchanged) report.failures.push({ scope: 'artifacts', error: 'Ordinary HTML or real miniapp dist changed during visual capture' });
    report.passed = !!report.complete && !report.failures.length && !report.errors.length && !report.badResponses.length && !!report.gl && report.gl.hasErrors === false && report.artifactsUnchanged; saveReport(report);
  }
  console.log(JSON.stringify({ visualEvidenceCollected: report.passed, numericalP4Complete: false, visualReview: report.visualReview, mobile: MOBILE, routes: report.routes.length, captures: report.captures.length, expectedCaptures: capturePlan.expectedCaptures, captureCoverage: report.captureCoverage || null, report: REPORT, errors: report.errors, failures: report.failures, artifactsUnchanged: report.artifactsUnchanged }, null, 2));
  if (!report.passed) process.exitCode = 1;
}

async function main() {
  const plan = P2.planP2Coverage(); assert.equal(plan.expected.length, 532, 'Review changed network coverage explicitly');
  if (PLAN_ONLY) { console.log(JSON.stringify({ expected: plan.expected.length, cases: plan.cases.map(c => ({ key: c.key, purpose: c.purpose })), p5MatrixEntries: plan.p5MatrixEntries, sources: SOURCES }, null, 2)); return; }
  const report = { schema: 3, phase: 'P4', passed: false, complete: false, mobile: MOBILE, viewport: VIEWPORT,
    scope: 'All 532 configurations and real station builds; full-height source renderer plus half-height source adaptation and explicit APM retention; selected services/directions, not complete P5',
    expected: plan.expected, configuration: null, routes: [], visited: [], passedStationIds: [], missing: plan.expected.slice(), actual: {}, fullSourceAudits: [], lifecycle: [], fallback: [], liveInterlocks: [], ownership: [], captures: [], stages: [], failures: [], errors: [], badResponses: [], artifactsBefore: artifactBaseline(),
    p5: { complete: false, expectedMatrixEntries: plan.p5MatrixEntries },
    limitations: ['RMG canvas text and route data are project-owned live-service adaptations; source fonts are excluded and pixel-identical Java rendering is not claimed', 'APM source adaptation explicitly retained', 'No injected async texture-decode failure in this real-scene suite; full-source unit failure fixtures remain separate', 'Chromium/SwiftShader and mobile emulation are not real GPU/Heybox or sufficient p95 acceptance', 'P5 complete 124-entry service-direction matrix remains outside this P4 regression'] };
  const visited = new Set(), passed = new Set(), templates = new Set(), kinds = new Set();
  let browser, server, page, diagnostics;
  saveReport(report);
  try {
    let url = T.PAGE_URL;
    if (MOBILE) { assert(report.artifactsBefore.miniappDist.fileCount > 0, 'Actual miniapp dist required'); server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(VIEWPORT); page = await browser.newPage();
    if (MOBILE) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message)); page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) report.badResponses.push({ status: r.status(), url: r.url() }); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 }); await waitForRuntime(page, 120000);
    report.environment = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mobile: window.__sim.isMobileGpu }));
    assert.deepEqual(report.environment, { width: VIEWPORT.width, height: VIEWPORT.height, dpr: VIEWPORT.dpr, mobile: MOBILE });
    assert(await page.evaluate(() => { const p = window.__sim.shmetro.p4; return p && ['resolve', 'inspect', 'setLocked', 'getOptions', 'setOptions'].every(k => typeof p[k] === 'function'); }), 'Current P4 public API required; rebuild both targets');
    const checkpoint = async label => {
      const stage = await page.evaluate(label => { const D = window.__metroGlDiagnostics; D.setStage(label); const codes = D.checkpoint(label); return { label, codes, contextLost: window.__sim.renderer.getContext().isContextLost() }; }, label);
      const aggregate = await diagnostics.snapshot();
      assert(Number.isInteger(aggregate.driverErrorCount) && aggregate.contextCount >= 1 && typeof aggregate.hasErrors === 'boolean', 'Complete native/driver GL diagnostics required');
      Object.assign(stage, { errorCount: aggregate.errorCount, driverErrorCount: aggregate.driverErrorCount, hasErrors: aggregate.hasErrors }); report.stages.push(stage);
      assert.deepEqual(stage.codes, [], label + ': GL codes'); assert.equal(stage.hasErrors, false, label + ': cumulative GL errors'); assert.equal(stage.contextLost, false, label + ': context lost');
    };
    await options(page, ENABLED); report.configuration = await configurationCoverage(page, plan.expected);
    assert(report.configuration.passed, 'All 532 configuration-only profiles require correct source family or explicit APM reason');
    await checkpoint('p4:configuration'); saveReport(report);
    for (const item of plan.cases) {
      const route = { key: item.key, purpose: item.purpose, passed: false };
      try {
        route.load = await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse, quality: 'low', seed: 161602 });
        // Preserve the reviewed full P2/P3 parking, independent door-position,
        // native collision/navigation, transfer and fare assertions verbatim.
        const original = await P3.inspectP3Route(page, item);
        assert(original.passed, 'Existing P2/P3 regression: ' + JSON.stringify([...original.failures, ...original.p2.failures].slice(0, 12)));
        const checked = await panelSnapshot(page, item); route.checks = checked;
        for (const id of original.visited) visited.add(id);
        for (const station of checked.stations) {
          const ids = original.stations.find(s => s.index === station.index).stationKeys;
          if (station.passed) ids.forEach(id => passed.add(id)); templates.add(station.template);
          for (const group of station.groups) {
            kinds.add(group.kind); const bucket = report.actual[group.kind] || (report.actual[group.kind] = { groups: 0, leaves: 0, stationIds: [] }); bucket.groups++; bucket.leaves += group.leaves;
            bucket.stationIds = [...new Set([...bucket.stationIds, ...ids])].sort();
          }
        }
        assert(checked.passed, 'P4 source/animation/lock assertions: ' + JSON.stringify(checked.failures.slice(0, 12)));
        const fullStation = checked.stations.find(station => station.groups.some(group => group.kind === 'full-height'));
        if (fullStation) {
          const sourceAudit = await fullSourceAudit(page, fullStation.index, item);
          const row = { key: item.key, station: fullStation.station, index: fullStation.index, groups: sourceAudit.groups, failures: sourceAudit.failures, passed: sourceAudit.passed };
          route.fullSourceAudit = row; report.fullSourceAudits.push(row);
          assert(sourceAudit.passed, 'Live full-source oracle/matrix/UV/display audit: ' + JSON.stringify(sourceAudit.failures.slice(0, 12)));
        } else {
          const routeKinds = [...new Set(checked.stations.flatMap(station => station.groups.map(group => group.kind)))];
          const skipped = routeKinds.includes('apm-retained') ? 'apm-retained-only' : routeKinds.includes('half-height') ? 'half-height-only' : null;
          assert(skipped, 'A route without full-source must have an explicit APM or half-height profile');
          route.fullSourceAudit = { skipped, routeKinds };
        }
        for (const kind of ['full-height', 'half-height', 'apm-retained']) if (!report.liveInterlocks.some(row => row.kind === kind)) {
          const station = checked.stations.find(s => s.groups.some(g => g.kind === kind) && s.index < checked.stations.length - 2);
          if (!station) continue;
          const groupKey = station.groups.find(group => group.kind === kind).key;
          report.captures.push(...await captureP4DoorPair(page, station.index, groupKey, item.routeId + '-' + kind + '-' + station.template + '-door', { kind, routeId: item.routeId }));
          const live = await liveInterlock(page, station.index); report.liveInterlocks.push({ kind, key: item.key, ...live });
          assert(live.passed, 'Live public advance/door interlock: ' + JSON.stringify(live.failures));
        }
        if (!report.ownership.length) {
          const station = checked.stations.find(s => s.topology === 'double_island' && s.index < checked.stations.length - 2);
          if (station) {
            const isolation = await liveInterlock(page, station.index); report.ownership.push({ key: item.key, ...isolation });
            assert(isolation.passed && isolation.groups === 4 && isolation.aiIsolation.some(row => /Outer$/.test(row.key)), 'Real double-island opposite/outer AI and old-target/track ownership: ' + JSON.stringify(isolation.failures));
          }
        }
        await checkpoint('p4:route:' + item.key); route.passed = true;
      } catch (e) { route.error = e.stack || String(e); report.failures.push({ scope: 'route', key: item.key, error: route.error }); }
      report.routes.push(route); report.visited = [...visited].sort(); report.passedStationIds = [...passed].sort(); report.missing = plan.expected.filter(id => !visited.has(id)); saveReport(report);
      console.log(JSON.stringify({ progress: report.routes.length + '/' + plan.cases.length, route: item.key, passed: route.passed, visited: visited.size, stationPassed: passed.size, failures: report.failures.length }));
    }
    assert.deepEqual([...visited].sort(), plan.expected, 'Every expected station must be actually built'); assert.deepEqual([...passed].sort(), plan.expected, 'Every actual station must pass');
    assert.deepEqual([...templates].sort(), plan.templates, 'All current station templates must be built'); assert.deepEqual([...kinds].sort(), ['apm-retained', 'full-height', 'half-height']);
    assert.equal(report.liveInterlocks.length, 3, 'Real full-height, half-height and APM interlock probes required');
    assert.equal(report.ownership.length, 1, 'A real four-side double-island AI ownership probe is required');
    const lifecycleCase = plan.cases.find(c => c.routeId === 'full1' && !c.reverse) || plan.cases.find(c => c.routeId === 'full1');
    assert(lifecycleCase, 'full1 with both actual door-source families required for ten-round lifecycle');
    await lifecycleAndFallback(page, report, checkpoint, lifecycleCase); await checkpoint('p4:complete');
    report.complete = report.routes.every(r => r.passed) && visited.size === plan.expected.length && passed.size === plan.expected.length && report.fullSourceAudits.length > 0 && report.fullSourceAudits.every(row => row.passed) && report.routes.every(route => route.fullSourceAudit && (route.fullSourceAudit.passed || ['apm-retained-only', 'half-height-only'].includes(route.fullSourceAudit.skipped))) && report.lifecycle.length === 10 && report.fallback.length === 3 && report.fallbackRecovery.passed && report.ownership.length === 1 && report.ownership[0].passed;
  } catch (e) { report.failures.push({ scope: 'fatal', error: e.stack || String(e) }); }
  finally {
    if (diagnostics) { try { report.gl = await diagnostics.snapshot(); } catch (e) { report.failures.push({ scope: 'diagnostics', error: String(e) }); } }
    if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve));
    report.artifactsAfter = artifactBaseline(); report.artifactsUnchanged = report.artifactsBefore.ordinaryHtml.sha256 === report.artifactsAfter.ordinaryHtml.sha256 && report.artifactsBefore.miniappDist.sha256 === report.artifactsAfter.miniappDist.sha256;
    if (!report.artifactsUnchanged) report.failures.push({ scope: 'artifacts', error: 'Ordinary HTML or real miniapp dist changed during regression' });
    report.passed = !!report.complete && !report.failures.length && !report.errors.length && !report.badResponses.length && !!report.gl && report.gl.hasErrors === false && report.artifactsUnchanged; saveReport(report);
  }
  console.log(JSON.stringify({ passed: report.passed, complete: report.complete, mobile: MOBILE, expected: plan.expected.length, visited: visited.size, stationPassed: passed.size, routes: report.routes.length, liveInterlocks: report.liveInterlocks.length, ownership: report.ownership.length, lifecycle: report.lifecycle.length, fallbacks: report.fallback.length, errors: report.errors, gl: report.gl, artifactsUnchanged: report.artifactsUnchanged, report: REPORT, failures: report.failures }, null, 2));
  if (!report.passed) process.exitCode = 1;
}
if (require.main === module) (VISUAL_ONLY ? visualMain : main)().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
module.exports = { main, panelSnapshot, configurationCoverage, fullSourceAudit, liveInterlock, p4DisposalSnapshot, lifecycleAndFallback, renderP4DoorState, captureP4DoorPair, visualMain };


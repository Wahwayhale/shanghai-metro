'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, waitForRuntime, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');
const P2 = require('./lib/shmetro-p2');
const P3 = require('./lib/shmetro-p3');

const MOBILE = process.argv.includes('--miniapp'), PLAN_ONLY = process.argv.includes('--plan-only');
const unknown = process.argv.slice(2).filter(a => !['--miniapp', '--plan-only'].includes(a));
assert.equal(unknown.length, 0, 'Unknown arguments: ' + unknown.join(', '));
const DIR = path.join(T.SHOTS, 'ignored', 'shmetro-p3' + (MOBILE ? '-miniapp' : '-ordinary'));
const REPORT = path.join(DIR, 'report.json');
const VIEWPORT = MOBILE ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };
const ENABLED = { enabled: true, disabledCategories: [], rules: {} };
function saveReport(r) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(REPORT + '.tmp', JSON.stringify(r, null, 2) + '\n'); fs.renameSync(REPORT + '.tmp', REPORT); }
function capture(result, name) {
  assert(/^data:image\/png;base64,/.test(result.pngDataUri), 'Actual PNG required');
  const file = path.join(DIR, name + '.png'); fs.writeFileSync(file, Buffer.from(result.pngDataUri.split(',')[1], 'base64'));
  const { pngDataUri, ...rest } = result; return { ...rest, file };
}
async function fixedStationRender(page, index) {
  return page.evaluate(index => {
    const S = window.__sim, so = S.stationObjs[index], area = so.nav.areas[0], V = S.camera.position.constructor;
    const parent = so.group.parent, at = parent.children.indexOf(so.group), visible = so.group.visible;
    const scene = new S.scene.constructor(); scene.environment = S.scene.environment;
    S.scene.traverse(o => { if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) { const light = o.clone(false); light.visible = true; light.castShadow = false; scene.add(light); } });
    const lighting = scene.children.filter(o => o.isLight).map(o => ({ type: o.type, intensity: o.intensity, color: o.color.getHex(), position: o.position.toArray() }));
    const camera = S.camera.clone(), eye = new V(0, area.y + 2.2, 50), aim = new V(0, area.y + 1.0, -12);
    const cameraContract = { eye: eye.toArray(), aim: aim.toArray(), fov: 100, quality: S.G.quality,
      stationPosition: so.group.position.toArray(), stationQuaternion: so.group.quaternion.toArray(),
      width: S.renderer.domElement.width, height: S.renderer.domElement.height };
    const hooks = [], drawn = [];
    so.group.traverse(o => { if (o.isMesh && o.userData.shmetroAssetId) { const fn = o.onBeforeRender; hooks.push([o, fn]); o.onBeforeRender = function(...args) { drawn.push(this.userData.shmetroAssetId); if (fn) fn.apply(this, args); }; } });
    let calls, triangles, pngDataUri;
    try {
      scene.add(so.group); so.group.visible = true; scene.updateMatrixWorld(true);
      camera.position.copy(so.group.localToWorld(eye)); camera.up.copy(so.station.frame.up); camera.lookAt(so.group.localToWorld(aim));
      camera.fov = 100; camera.aspect = S.renderer.domElement.width / S.renderer.domElement.height; camera.near = .02; camera.far = 1200; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      S.renderer.info.reset(); S.renderer.render(scene, camera); calls = S.renderer.info.render.calls; triangles = S.renderer.info.render.triangles;
      pngDataUri = S.renderer.domElement.toDataURL('image/png');
    } finally {
      for (const [o, fn] of hooks) o.onBeforeRender = fn;
      so.group.removeFromParent(); parent.add(so.group); const now = parent.children.indexOf(so.group); parent.children.splice(now, 1); parent.children.splice(at, 0, so.group);
      so.group.visible = visible; so.group.updateMatrixWorld(true); scene.clear();
    }
    return { station: so.station.zh, calls, triangles, cameraContract, lighting, drawn: [...new Set(drawn)].sort(), pngDataUri };
  }, index);
}

async function lifecycleAndFallback(page, report, checkpoint, item) {
  const original = await page.evaluate(() => window.__sim.shmetro.p3.getOptions());
  try {
    await P3.options(page, ENABLED); await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
    const contract = await P3.contracts(page), fare = await P3.fareSnapshot(page);
    const index = await page.evaluate(() => { const S = window.__sim; return S.stationObjs.findIndex(so => so && ['gate', 'security', 'monitor', 'aed'].every(k => S.shmetro.p3.inspect(so).placements.some(p => p.category === k && p.status === 'assembled'))); });
    assert(index >= 0, 'Lifecycle route must contain a real hall with every default P3 category assembled');
    const enabled = capture(await fixedStationRender(page, index), 'budget-enabled-station');
    for (const asset of ['gate_2020_side', 'security_machine', 'platform_monitor_shell', 'aed']) assert(enabled.drawn.includes(asset), 'Budget camera must draw actual default facility: ' + asset);
    let plateau;
    for (let round = 0; round < 10; round++) {
      const watched = await P2.watchPrivateDisposal(page);
      assert(watched.privateResources > 0 && watched.sharedResources > 0, 'Real disposal ownership evidence required');
      await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
      const disposal = await P2.collectPrivateDisposal(page);
      assert(disposal.passed, 'Private resources must dispose exactly once and shared caches survive: ' + JSON.stringify(disposal.records.filter(r => r.count !== r.expected)));
      const counts = await page.evaluate(() => { const S = window.__sim, c = S.shmetro.getStatus(); return { cache: c.cache, activeGroups: c.activeGroups, dynamicFaces: c.dynamicFaces, instances: c.instances,
        facilities: S.stationObjs.filter(Boolean).map(so => { const p = S.shmetro.p3.inspect(so); return { status: p.status, count: p.placements.length, collisions: so.nav.solids.filter(c => c.facilityId || c.placementId).length }; }) }; });
      if (plateau) assert.deepEqual(counts, plateau, 'Ten warm rebuilds must plateau without clearing caches'); else plateau = counts;
      assert.deepEqual(await P3.contracts(page), contract, 'Rebuild moved original gameplay anchors');
      assert.deepEqual(await P3.fareSnapshot(page), fare, 'Rebuild charged wallet or created fareTrip');
      report.lifecycle.push({ round: round + 1, watched, disposal: { passed: disposal.passed, resources: disposal.records.length }, counts });
      await checkpoint('p3:lifecycle:' + (round + 1)); saveReport(report);
    }
    for (const assetId of P3.GATE_ASSETS) {
      await P3.options(page, { ...ENABLED, rules: { defaults: { gate: assetId } } });
      await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
      const checked = await page.evaluate(P3.inspectP3RouteInPage, item);
      assert(checked.passed, 'Forced gate generation failed real assembly/path checks: ' + JSON.stringify(checked.failures.slice(0, 12)));
      const gate = checked.stations[index].placements.find(p => p.category === 'gate');
      assert(gate && gate.assetId === assetId && gate.status === 'assembled', 'Requested generation must be assembled in the actual hall');
      assert.deepEqual(await P3.contracts(page), contract, 'Gate style changed original anchors/doors');
      assert.deepEqual(await P3.fareSnapshot(page), fare, 'Gate style charged wallet or started trip');
      const image = capture(await P3.renderP3Representative(page, index, gate.id), assetId);
      report.gateGenerations.push({ assetId, passed: true, checks: checked.checks, capture: image });
      await checkpoint('p3:generation:' + assetId); saveReport(report);
    }
    for (const fallback of [
      { id: 'categories-disabled', options: { enabled: true, disabledCategories: P3.CATEGORIES, rules: {} } },
      { id: 'missing-resources', options: { ...ENABLED, rules: { defaults: Object.fromEntries(P3.CATEGORIES.map(k => [k, '__missing_p3_' + k + '__'])) } } }
    ]) {
      await P3.options(page, fallback.options); await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse }); await P2.waitP2Assets(page);
      assert.deepEqual(await P3.contracts(page), contract, 'Fallback changed original navigation/door/transfer contract');
      assert.deepEqual(await P3.fareSnapshot(page), fare, 'Fallback charged wallet or started fareTrip');
      if (fallback.id === 'categories-disabled') {
        const disabled = capture(await fixedStationRender(page, index), 'budget-disabled-station');
        assert.deepEqual(enabled.cameraContract, disabled.cameraContract, 'Budget camera/quality/transforms changed');
        assert.deepEqual(enabled.lighting, disabled.lighting, 'Budget lighting changed');
        const delta = enabled.calls - disabled.calls;
        assert(enabled.calls > 0 && disabled.calls > 0 && delta <= 8, 'Measured fixed-camera station draw-call increase exceeds 8: ' + JSON.stringify({ enabled: enabled.calls, disabled: disabled.calls, delta }));
        report.budget = { passed: true, target: 8, delta, enabled, disabled, method: 'Actual entire station group, identical camera/lights/quality; default2020/security/monitor/AED all reached renderer',
          performanceP95: { verified: false, reason: 'Functional software-renderer counters are not sufficient p95 or hardware GPU acceptance' } };
      }
      const checked = await P3.inspectP3Route(page, item);
      assert(checked.passed, 'Fallback blocked real player/TVM/vertical/transfer path: ' + JSON.stringify([...checked.failures, ...checked.p2.failures].slice(0, 12)));
      const records = await page.evaluate(() => window.__sim.stationObjs.filter(Boolean).map(so => window.__sim.shmetro.p3.inspect(so)));
      const halls = records.filter(r => r.concourseKind === 'hall'); assert(halls.length > 0);
      for (const r of halls) {
        assert(r.placements.some(p => p.category === 'gate' && p.status === 'fallback' && p.reason), 'Legacy open gates require explicit actual fallback');
        for (const category of ['security', 'monitor', 'aed']) assert(!r.placements.some(p => p.category === category && p.status === 'assembled') && r.skipped.some(s => s.category === category && s.reason), 'Unavailable accessory must retain pre-P3 absence with a reason');
      }
      const interaction = await P2.realInteraction(page, checked.p2, MOBILE);
      assert.deepEqual(await P3.fareSnapshot(page), fare, 'Fallback TVM modal prematurely changed tickets');
      report.fallback.push({ kind: fallback.id, passed: true, records, interaction });
      await checkpoint('p3:fallback:' + fallback.id); saveReport(report);
    }
  } finally { await P3.options(page, original); }
}

async function main() {
  const plan = P3.planP3Coverage();
  if (PLAN_ONLY) { console.log(JSON.stringify({ expected: plan.expected.length, cases: plan.cases.map(c => ({ key: c.key, purpose: c.purpose })), gateAssets: plan.gateAssets, scope: plan.scope }, null, 2)); return; }
  const report = { schema: 1, phase: 'P3', passed: false, complete: false, generatedAt: new Date().toISOString(), mobile: MOBILE, viewport: VIEWPORT,
    scope: plan.scope, expected: plan.expected, visited: [], passedStationIds: [], missing: plan.expected.slice(), configuration: null,
    applicability: { applicableStationIds: [], skippedStationIds: [], reasons: {}, categories: {} },
    routes: [], nativeInputs: [], lifecycle: [], fallback: [], gateGenerations: [], captures: [], stages: [], failures: [], browserErrors: [], badResponses: [],
    artifactsBefore: artifactBaseline(), p5: { complete: false, expectedMatrixEntries: plan.p5MatrixEntries },
    limitations: ['Actual miniapp dist in Chromium mobile emulation, not the Heybox host', 'SwiftShader is not hardware-GPU acceptance', 'No sufficient p95 performance claim', 'Static open source gate side bodies; no new gate animation or security/ticket gameplay', 'Monitor uses project blank screen; not real-time video'] };
  saveReport(report);
  let browser, server, page, diagnostics;
  const visited = new Set(), passed = new Set(), inputLines = new Set(), templates = new Set(), applicable = new Set(), skipped = new Set();
  try {
    let url = T.PAGE_URL;
    if (MOBILE) { server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(VIEWPORT); page = await browser.newPage();
    if (MOBILE) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.browserErrors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.browserErrors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) report.badResponses.push({ status: r.status(), url: r.url() }); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 }); await waitForRuntime(page, 120000);
    report.environment = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mobile: window.__sim.isMobileGpu }));
    assert.deepEqual(report.environment, { width: VIEWPORT.width, height: VIEWPORT.height, dpr: VIEWPORT.dpr, mobile: MOBILE });
    const api = await page.evaluate(() => { const p = window.__sim.shmetro.p3; return p ? ['resolve', 'inspect', 'getOptions', 'setOptions'].every(k => typeof p[k] === 'function') : false; });
    assert(api, 'P3 independent public API missing; rebuild both targets from current source');
    const checkpoint = async label => {
      const stage = await page.evaluate(label => { const D = window.__metroGlDiagnostics; D.setStage(label); const codes = D.checkpoint(label), state = D.snapshot(); return { label, codes, nativeSampleErrorCount: state.errorCount, contextLost: window.__sim.renderer.getContext().isContextLost() }; }, label);
      const aggregate = await diagnostics.snapshot();
      assert(Number.isInteger(aggregate.driverErrorCount) && aggregate.driverErrorCount >= 0 && aggregate.contextCount >= 1 && typeof aggregate.hasErrors === 'boolean', label + ': complete diagnostic schema required');
      Object.assign(stage, { errorCount: aggregate.errorCount, driverErrorCount: aggregate.driverErrorCount, hasErrors: aggregate.hasErrors }); report.stages.push(stage);
      assert.deepEqual(stage.codes, [], label + ': GL codes'); assert.equal(stage.hasErrors, false, label + ': cumulative native/driver GL errors'); assert.equal(stage.contextLost, false, label + ': lost context');
    };
    await P3.options(page, ENABLED);
    report.configuration = await P3.configurationCoverage(page, plan.expected);
    assert(report.configuration.passed, 'P3 configuration union must cover every current 532 identity with explicit source/reason');
    await checkpoint('p3:configuration'); saveReport(report);
    for (const item of plan.cases) {
      const route = { key: item.key, purpose: item.purpose, passed: false };
      try {
        route.load = await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse, quality: 'low' });
        const checked = await P3.inspectP3Route(page, item); route.checks = checked;
        for (const id of checked.visited) visited.add(id);
        for (const station of checked.stations) {
          if (station.passed && checked.p2.stations.some(s => s.index === station.index && s.passed)) station.stationKeys.forEach(id => passed.add(id));
          station.stationKeys.forEach(id => (station.applicable ? applicable : skipped).add(id)); templates.add(station.template);
          for (const skip of station.skipped) report.applicability.reasons[skip.reason] = (report.applicability.reasons[skip.reason] || 0) + 1;
          for (const p of station.placements) { const bucket = report.applicability.categories[p.category] || (report.applicability.categories[p.category] = { assembled: 0, fallback: 0 }); bucket[p.status === 'assembled' ? 'assembled' : 'fallback']++; }
        }
        assert(checked.passed, 'P3/P2 actual-station assertion failures: ' + JSON.stringify([...checked.failures, ...checked.p2.failures].slice(0, 15)));
        const lines = [...new Set(item.rows.map(r => r.lineNo))];
        if (lines.some(no => !inputLines.has(no))) { const before = await P3.fareSnapshot(page); const interaction = await P2.realInteraction(page, checked.p2, MOBILE); assert.deepEqual(await P3.fareSnapshot(page), before, 'Native TVM input must not charge early'); lines.forEach(no => inputLines.add(no)); report.nativeInputs.push({ route: item.key, lineNos: lines, ...interaction }); }
        for (const category of P3.CATEGORIES) if (!report.captures.some(c => c.category === category)) {
          const station = checked.stations.find(s => s.placements.some(p => p.category === category && p.status === 'assembled'));
          if (station) { const p = station.placements.find(p => p.category === category && p.status === 'assembled'); report.captures.push(capture(await P3.renderP3Representative(page, station.index, p.id), item.routeId + '-' + category)); }
        }
        await checkpoint('p3:route:' + item.key); route.passed = true;
      } catch (e) { route.error = e.stack || String(e); report.failures.push({ scope: 'route', key: item.key, error: route.error }); }
      report.routes.push(route); report.visited = [...visited].sort(); report.passedStationIds = [...passed].sort(); report.missing = plan.expected.filter(id => !visited.has(id));
      report.applicability.applicableStationIds = [...applicable].sort(); report.applicability.skippedStationIds = [...skipped].sort();
      saveReport(report); console.log(JSON.stringify({ progress: report.routes.length + '/' + plan.cases.length, route: item.key, passed: route.passed, visited: visited.size, stationPassed: passed.size, applicable: applicable.size, skipped: skipped.size, failures: report.failures.length }));
    }
    assert.deepEqual([...visited].sort(), plan.expected, 'Expected stations never built'); assert.deepEqual([...passed].sort(), plan.expected, 'Built stations did not all pass');
    assert.deepEqual([...inputLines].sort(), plan.expectedLineNos, 'Every line requires real keyboard/touch input'); assert.deepEqual([...templates].sort(), plan.templates, 'All actual templates required');
    assert.deepEqual([...new Set([...applicable, ...skipped])].sort(), plan.expected, 'Every station needs an actual applicability decision');
    const candidates = report.routes.filter(r => r.passed && r.checks.stations.some(s => P3.CATEGORIES.every(k => s.placements.some(p => p.category === k && p.status === 'assembled')))).sort((a, b) => a.checks.stations.length - b.checks.stations.length);
    assert(candidates.length > 0, 'No real fully applicable P3 hall for lifecycle/budget');
    await lifecycleAndFallback(page, report, checkpoint, plan.cases.find(c => c.key === candidates[0].key));
    await checkpoint('p3:complete');
    report.complete = report.routes.length === plan.cases.length && !report.missing.length && passed.size === plan.expected.length && report.lifecycle.length === 10 && report.gateGenerations.length === 3 && report.fallback.length === 2 && report.budget.passed;
  } catch (e) { report.failures.push({ scope: 'fatal', error: e.stack || String(e) }); }
  finally {
    if (diagnostics) { try { report.gl = await diagnostics.snapshot(); } catch (e) { report.failures.push({ scope: 'diagnostics', error: String(e) }); } }
    if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve));
    report.artifactsAfter = artifactBaseline(); report.artifactsUnchanged = report.artifactsBefore.ordinaryHtml.sha256 === report.artifactsAfter.ordinaryHtml.sha256 && report.artifactsBefore.miniappDist.sha256 === report.artifactsAfter.miniappDist.sha256;
    if (!report.artifactsUnchanged) report.failures.push({ scope: 'artifacts', error: 'Ordinary HTML or actual miniapp dist changed during regression' });
    report.passed = !!report.complete && !report.failures.length && !report.browserErrors.length && !report.badResponses.length && report.gl && report.gl.hasErrors === false && report.artifactsUnchanged;
    saveReport(report);
  }
  console.log(JSON.stringify({ passed: report.passed, complete: report.complete, expected: plan.expected.length, visited: visited.size, stationPassed: passed.size, applicable: applicable.size, skipped: skipped.size, routes: report.routes.length, lifecycle: report.lifecycle.length, gateGenerations: report.gateGenerations.length, fallbacks: report.fallback.length, report: REPORT, failures: report.failures }, null, 2));
  if (!report.passed) process.exitCode = 1;
}
if (require.main === module) main().catch(e => { console.error(e.stack || String(e)); process.exitCode = 1; });
module.exports = { main, lifecycleAndFallback, fixedStationRender };

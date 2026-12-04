'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, waitForRuntime, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');
const { planP2Coverage, waitP2Assets, inspectP2Route, configurationCoverage, realInteraction,
  watchPrivateDisposal, collectPrivateDisposal, renderP2Representative } = require('./lib/shmetro-p2');

const MOBILE = process.argv.includes('--miniapp');
const PLAN_ONLY = process.argv.includes('--plan-only');
const unknown = process.argv.slice(2).filter(arg => !['--miniapp', '--plan-only'].includes(arg));
assert.equal(unknown.length, 0, 'Unknown arguments: ' + unknown.join(', '));
const DIR = path.join(T.SHOTS, 'ignored', 'shmetro-p2' + (MOBILE ? '-miniapp' : '-ordinary'));
const REPORT = path.join(DIR, 'report.json');
const VIEWPORT = MOBILE ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };

function saveReport(report) {
  fs.mkdirSync(DIR, { recursive: true });
  const next = REPORT + '.tmp';
  fs.writeFileSync(next, JSON.stringify(report, null, 2) + '\n');
  fs.renameSync(next, REPORT);
}
function saveCapture(result, filename) {
  assert(/^data:image\/png;base64,/.test(result.pngDataUri), 'Actual rendered PNG missing');
  const file = path.join(DIR, filename + '.png');
  fs.writeFileSync(file, Buffer.from(result.pngDataUri.split(',')[1], 'base64'));
  const { pngDataUri, ...evidence } = result;
  return { ...evidence, file };
}
async function options(page, value) {
  return page.evaluate(value => { const api = window.__sim.shmetro; api.setOptions(value); return api.getOptions(); }, value);
}
async function contracts(page) {
  return page.evaluate(() => window.__sim.stationObjs.filter(Boolean).map(so => ({
    station: so.station.zh, stopZ: so.stopZ, template: so.template,
    nav: { areas: so.nav.areas, escalators: so.nav.escalators, tvms: so.nav.tvms, solids: so.nav.solids,
      lift: so.nav.lift && { x: so.nav.lift.x, z: so.nav.lift.z, to: so.nav.lift.to } },
    obstacles: so.obstacles,
    psd: ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].map(key => so[key] && { x: so[key].x, height: so[key].height, openings: so[key].openings })
  })));
}
async function probePis(page) {
  return page.evaluate(() => {
    const S = window.__sim, G = S.G, all = S.stationObjs.filter(Boolean);
    if (new Set(all.map(so => so.pis.tex.uuid)).size !== all.length) throw new Error('Different station PIS textures must be private');
    const saved = { walk: G.walk, targetIdx: G.targetIdx, clock: G.clock };
    const index = S.stationObjs.findIndex(Boolean), pis = S.stationObjs[index].pis;
    try {
      G.walk = null; G.targetIdx = index;
      S.refreshPis(); const first = { ...pis.info }, version = pis.tex.version;
      G.clock += 2; S.refreshPis(); const second = { ...pis.info };
      if (!first.dir || !second.dir || first.clock === second.clock || pis.tex.version <= version) throw new Error('PIS no longer consumes dynamic service/clock');
      const destination = G.destZh || S.path.stations[S.playerDirection() > 0 ? S.path.stations.length - 1 : 0].zh;
      if (!second.dir.includes(destination)) throw new Error('PIS destination differs from current service: ' + JSON.stringify({ second, destination }));
      return { passed: true, station: S.path.stations[index].zh, first, second, privateStations: all.length };
    } finally { Object.assign(G, saved); S.refreshPis(); }
  });
}

async function lifecycleAndFallback(page, report, checkpoint) {
  const originalOptions = await page.evaluate(() => window.__sim.shmetro.getOptions());
  const route = 'fullCF';
  const allEnabled = { enabled: true, disabledCategories: [], rules: {} };
  const baselineCounts = [];
  try {
    await options(page, allEnabled); await loadRoute(page, route); await waitP2Assets(page);
    const enabledContracts = await contracts(page);
    const enabled = {};
    for (const kind of ['tvm', 'station']) enabled[kind] = saveCapture(await renderP2Representative(page, 0, kind), 'budget-enabled-' + kind);
    for (let round = 0; round < 10; round++) {
      const watched = await watchPrivateDisposal(page);
      assert(watched.privateResources > 0 && watched.sharedResources > 0, 'Disposal watch must observe real private and shared resources');
      await loadRoute(page, route); await waitP2Assets(page);
      const disposal = await collectPrivateDisposal(page);
      assert(disposal.passed, 'Private PIS/Canvas geometry/material/texture must dispose once; shared resources must survive: ' + JSON.stringify(disposal.records.filter(r => r.count !== r.expected)));
      const status = await page.evaluate(() => window.__sim.shmetro.getStatus());
      const counts = { cache: status.cache, activeGroups: status.activeGroups, dynamicFaces: status.dynamicFaces, instances: status.instances };
      if (baselineCounts.length) assert.deepEqual(counts, baselineCounts[0], 'Warm route/cache counts must plateau without clearing cache');
      baselineCounts.push(counts);
      report.lifecycle.push({ round: round + 1, watched, disposal: { passed: disposal.passed, resources: disposal.records.length }, counts });
      await checkpoint('p2:lifecycle:' + (round + 1)); saveReport(report);
    }
    assert.deepEqual(await contracts(page), enabledContracts, 'Ten real rebuilds changed gameplay contracts');
    await options(page, { enabled: true, disabledCategories: ['tvm', 'signage', 'surfaces'], rules: {} });
    await loadRoute(page, route); await waitP2Assets(page);
    assert.deepEqual(await contracts(page), enabledContracts, 'Category opt-out changed navigation/doors/stopZ');
    const disabledRecords = await page.evaluate(() => {
      const S = window.__sim;
      return S.stationObjs.filter(Boolean).map(so => {
        const record = S.shmetro.inspect(so); let legacyTvmBatches = 0;
        so.group.traverse(o => { if (o.isInstancedMesh && o.userData.facility === 'tvm' && !o.userData.shmetroAssetId) legacyTvmBatches++; });
        return { station: so.station.zh, categories: ['tvm', 'signage', 'surfaces'].map(key => ({ key, status: record[key].status, reason: record[key].fallbackReason })), legacyTvmBatches };
      });
    });
    for (const record of disabledRecords) {
      assert(record.legacyTvmBatches > 0, 'Disabled TVM must restore actual legacy meshes');
      assert(record.categories.every(c => c.status !== 'assembled' && c.reason), 'Disabled category needs explicit real fallback');
    }
    const disabled = {};
    for (const kind of ['tvm', 'station']) disabled[kind] = saveCapture(await renderP2Representative(page, 0, kind), 'budget-disabled-' + kind);
    const budget = ['tvm', 'station'].map(kind => ({ kind, enabledCalls: enabled[kind].calls, disabledCalls: disabled[kind].calls,
      delta: enabled[kind].calls - disabled[kind].calls, enabled: enabled[kind], disabled: disabled[kind] }));
    for (const result of budget) {
      assert.deepEqual(result.enabled.cameraContract, result.disabled.cameraContract, 'Budget cameras and station transforms must be identical');
      assert.deepEqual(result.enabled.lighting, result.disabled.lighting, 'Budget illumination must be identical');
      assert(result.enabledCalls > 0 && result.disabledCalls > 0, 'Budget must use real station renderer counters');
      assert(result.delta <= 8, 'Actual fixed-camera station draw-call increase exceeds 8: ' + JSON.stringify(result));
    }
    report.budget = { target: 8, method: 'Same real station group, camera, quality, environment and cloned lights; original city/train excluded', cases: budget,
      performanceP95: { verified: false, reason: 'No statistically sufficient hardware-GPU frame-time experiment is performed by this functional regression' } };
    report.fallback.push({ kind: 'categories-disabled', passed: true, records: disabledRecords });
    await checkpoint('p2:disabled-fallback'); saveReport(report);
    await options(page, { enabled: true, disabledCategories: [], rules: { defaults: { tvm: '__missing_p2_regression_asset__' } } });
    await loadRoute(page, route); await waitP2Assets(page);
    assert.deepEqual(await contracts(page), enabledContracts, 'Missing-resource fallback changed gameplay contracts');
    const missing = await page.evaluate(() => window.__sim.stationObjs.filter(Boolean).map(so => {
      const p = window.__sim.shmetro.inspect(so); let legacy = 0;
      so.group.traverse(o => { if (o.isInstancedMesh && o.userData.facility === 'tvm' && !o.userData.shmetroAssetId) legacy++; });
      return { station: so.station.zh, status: p.tvm.status, reason: p.tvm.fallbackReason, legacy, nav: so.nav.tvms.length };
    }));
    assert(missing.every(r => r.status !== 'assembled' && r.reason && r.legacy > 0 && r.nav > 0), 'Missing resource must retain interactive legacy TVM');
    // Exercise the same public gameplay endpoint on a fallback station, not a
    // direct openFareModal call or a selector-only assertion.
    const fallbackInteraction = await page.evaluate(() => {
      const S = window.__sim, so = S.stationObjs.find(Boolean), index = S.stationObjs.indexOf(so), f = so.station.frame;
      const t = so.nav.tvms.find(t => t.level === 'platform'), p = { x: t.x + .35, y: t.y + 1.7, z: t.z + Math.sign(t.z || 1) * 2.15 };
      S.G.mode = 'driving'; S.G.paused = true; S.G.s = S.playerStopPos(so.station);
      S.G.walk = { active: true, station: index, direction: 1, inTrain: null, level: 'platform', ride: null, tip: false,
        pos: f.pos.clone().addScaledVector(f.right, p.x).addScaledVector(f.up, p.y).addScaledVector(f.tan, p.z), yaw: 0, pitch: 0 };
      S.clampWalk(); S.fare.closeFareModal(); const handled = S.walkInteractE();
      const result = { handled, opened: !document.getElementById('fareModal').classList.contains('hidden'), from: document.getElementById('fareFrom').value, expected: so.station.zh };
      S.fare.closeFareModal(); S.G.walk = null; return result;
    });
    assert(fallbackInteraction.handled && fallbackInteraction.opened && fallbackInteraction.from === fallbackInteraction.expected, 'Missing-resource TVM lost public interaction');
    report.fallback.push({ kind: 'missing-resource', passed: true, records: missing, interaction: fallbackInteraction });
    await checkpoint('p2:missing-fallback'); saveReport(report);
  } finally { await options(page, originalOptions); }
}

async function main() {
  const plan = planP2Coverage();
  if (PLAN_ONLY) { console.log(JSON.stringify({ expected: plan.expected.length, cases: plan.cases.map(item => ({ key: item.key, purpose: item.purpose })), scope: plan.scope }, null, 2)); return; }
  const report = { schema: 2, phase: 'P2', passed: false, complete: false, generatedAt: new Date().toISOString(),
    mobile: MOBILE, viewport: VIEWPORT, scope: plan.scope, expected: plan.expected, visited: [], passedStationIds: [],
    fallback: [], skipped: [], missing: plan.expected.slice(), routes: [], nativeInputs: [], lifecycle: [], captures: [], stages: [], failures: [],
    browserErrors: [], badResponses: [], artifactsBefore: artifactBaseline(),
    p5: { complete: false, expectedMatrixEntries: plan.p5MatrixEntries, note: 'Selected P2 direction/variant representatives are not the complete P5 traversal' },
    limitations: ['Chromium SwiftShader software rendering; not real hardware-GPU/Heybox-host acceptance', 'Whole-line route diagrams preserve current project data; current-station highlighting is not implemented', 'No sufficient p95 frame-time claim'] };
  let browser, server, diagnostics, page;
  const visited = new Set(), passed = new Set(), inputLines = new Set(), templates = new Set();
  saveReport(report);
  try {
    let url = T.PAGE_URL;
    if (MOBILE) { server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(VIEWPORT); page = await browser.newPage();
    if (MOBILE) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', error => report.browserErrors.push(error.stack || error.message));
    page.on('console', message => { if (message.type() === 'error') report.browserErrors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) report.badResponses.push({ status: response.status(), url: response.url() }); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 }); await waitForRuntime(page, 120000);
    const environment = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mobile: window.__sim.isMobileGpu }));
    assert.deepEqual(environment, { width: VIEWPORT.width, height: VIEWPORT.height, dpr: VIEWPORT.dpr, mobile: MOBILE });
    report.environment = environment;
    const checkpoint = async label => {
      const stage = await page.evaluate(label => {
        const D = window.__metroGlDiagnostics, S = window.__sim;
        D.setStage(label); const codes = D.checkpoint(label), state = D.snapshot();
        return { label, codes, errorCount: state.errorCount, contextLost: S.renderer.getContext().isContextLost() };
      }, label);
      // Driver warning aggregation lives in the Node attachment, not in-page.
      const aggregate = await diagnostics.snapshot();
      assert(Number.isInteger(aggregate.driverErrorCount) && aggregate.driverErrorCount >= 0 && aggregate.contextCount >= 1 && typeof aggregate.hasErrors === 'boolean', label + ': complete native/driver diagnostic schema');
      stage.nativeSampleErrorCount = stage.errorCount; stage.errorCount = aggregate.errorCount;
      stage.driverErrorCount = aggregate.driverErrorCount; stage.hasErrors = aggregate.hasErrors;
      report.stages.push(stage);
      assert.deepEqual(stage.codes, [], label + ': GL codes'); assert.equal(stage.hasErrors, false, label + ': accumulated native/driver GL errors'); assert.equal(stage.contextLost, false, label + ': context lost');
    };
    const api = await page.evaluate(() => { const a = window.__sim.shmetro; return ['inspect', 'resolveP2StationAssets', 'setOptions', 'getOptions', 'createLibrary'].map(name => ({ name, exists: typeof a[name] === 'function' })); });
    assert(api.every(item => item.exists), 'P2 public API missing: ' + JSON.stringify(api));
    await options(page, { enabled: true, disabledCategories: [], rules: {} });
    report.configuration = await configurationCoverage(page, plan.expected);
    assert(report.configuration.passed, 'Current runtime 532 configuration union is incomplete');
    await checkpoint('p2:configuration'); saveReport(report);
    for (const item of plan.cases) {
      const route = { key: item.key, purpose: item.purpose, passed: false };
      try {
        route.load = await loadRoute(page, item.routeId, { variant: item.variantId, reverse: item.reverse, quality: 'low' });
        const checked = await inspectP2Route(page, item);
        route.checks = checked;
        checked.visited.forEach(id => visited.add(id));
        checked.stations.filter(st => st.passed).flatMap(st => st.stationKeys).forEach(id => passed.add(id));
        checked.templates.forEach(id => templates.add(id));
        assert(checked.passed, 'Station assertions failed: ' + JSON.stringify(checked.failures.slice(0, 12)));
        route.pis = await probePis(page);
        const lines = [...new Set(item.rows.map(row => row.lineNo))];
        if (lines.some(no => !inputLines.has(no))) {
          const input = await realInteraction(page, checked, MOBILE);
          lines.forEach(no => inputLines.add(no)); report.nativeInputs.push({ route: item.key, lineNos: lines, ...input });
        }
        const newTemplate = checked.stations.find(st => !report.captures.some(capture => capture.template === st.template));
        if (newTemplate) for (const kind of ['tvm', 'station']) {
          const captured = await renderP2Representative(page, newTemplate.index, kind);
          report.captures.push({ template: newTemplate.template, route: item.key, ...saveCapture(captured, item.routeId + '-' + item.variantId + '-' + (item.reverse ? 'reverse' : 'forward') + '-' + newTemplate.template + '-' + kind) });
        }
        await checkpoint('p2:route:' + item.key); route.passed = true;
      } catch (error) { route.error = error.stack || String(error); report.failures.push({ scope: 'route', key: item.key, error: route.error }); }
      report.routes.push(route);
      report.visited = [...visited].sort(); report.passedStationIds = [...passed].sort(); report.missing = plan.expected.filter(id => !visited.has(id));
      saveReport(report);
      console.log(JSON.stringify({ progress: report.routes.length + '/' + plan.cases.length, route: item.key, passed: route.passed, visited: visited.size, stationPassed: passed.size, missing: report.missing.length, failures: report.failures.length }));
    }
    assert.deepEqual([...visited].sort(), plan.expected, 'Some expected current line-stations were never built and inspected');
    assert.deepEqual([...passed].sort(), plan.expected, 'Some built current line-stations did not pass');
    assert.deepEqual([...inputLines].sort(), plan.expectedLineNos, 'Every line needs actual keyboard/touch input evidence');
    assert.deepEqual([...templates].sort(), plan.templates, 'Seven actual station templates were not all visited');
    await lifecycleAndFallback(page, report, checkpoint);
    await checkpoint('p2:complete');
    report.complete = report.routes.length === plan.cases.length && report.missing.length === 0 && report.passedStationIds.length === plan.expected.length && report.lifecycle.length === 10 && report.fallback.length === 2;
  } catch (error) { report.failures.push({ scope: 'fatal', error: error.stack || String(error) }); }
  finally {
    if (diagnostics) { try { report.gl = await diagnostics.snapshot(); } catch (error) { report.failures.push({ scope: 'diagnostics', error: String(error) }); } }
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    report.artifactsAfter = artifactBaseline();
    report.artifactsUnchanged = report.artifactsBefore.ordinaryHtml.sha256 === report.artifactsAfter.ordinaryHtml.sha256 && report.artifactsBefore.miniappDist.sha256 === report.artifactsAfter.miniappDist.sha256;
    if (!report.artifactsUnchanged) report.failures.push({ scope: 'artifact', error: 'Ordinary HTML or miniapp/dist changed during regression' });
    report.passed = report.complete && report.failures.length === 0 && report.browserErrors.length === 0 && report.badResponses.length === 0 && !!report.gl && report.gl.hasErrors === false && report.artifactsUnchanged;
    saveReport(report);
  }
  console.log(JSON.stringify({ passed: report.passed, complete: report.complete, expected: report.expected.length, visited: report.visited.length, stationPassed: report.passedStationIds.length, missingCount: report.missing.length, missingSample: report.missing.slice(0, 12),
    configurations: report.configuration && report.configuration.visited, routes: report.routes.length, nativeInputLines: [...inputLines].sort(), lifecycle: report.lifecycle.length, fallbacks: report.fallback.length, report: REPORT, failures: report.failures }, null, 2));
  if (!report.passed) process.exitCode = 1;
}

if (require.main === module) main().catch(error => { console.error(error.stack || String(error)); process.exitCode = 1; });
module.exports = { main };

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const N = require('../../scripts/shmetro-network.js');
const root = path.resolve(__dirname, '..', '..');
let pass = 0, fail = 0;
const failed = [];
function test(name, fn) {
  try { fn(); pass++; }
  catch (error) { fail++; failed.push({ name, error: error.message }); }
}
const equal = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
const namesOf = (baseline, row) => row.stationIds.map(id => baseline.stations.find(st => st.id === id).name);
const runtime = N.loadRuntimeData(root);
const original = JSON.stringify({ lines: runtime.lines, routes: runtime.routes });
const baseline = N.buildNetworkBaseline(runtime);
const text = N.serializeBaseline(baseline);
const stations = new Map(baseline.stations.map(st => [st.id, st]));
const types = new Map(baseline.stationTypes.map(type => [type.id, type]));
const matrix = new Map(baseline.matrix.map(row => [row.id, row]));
const rowOf = (routeId, variantId = 'std', lineNo, direction = 'forward') => baseline.matrix.find(row =>
  row.routeId === routeId && row.variantId === variantId && (!lineNo || row.lineNo === lineNo) && row.direction === direction);

/* Counts are reviewed assertions, never generator filters. Inventory is derived
 * independently from every line record AND every route-owned station array. */
test('reviewed P0 counts and runtime-only scope', () => {
  equal([baseline.summary.lineCount, baseline.summary.lineRecordCount, baseline.summary.routeCount,
    baseline.summary.stationNameCount, baseline.summary.lineStationCount], [21, 27, 39, 416, 532]);
  assert.strictEqual(baseline.schemaVersion, 1);
  assert.strictEqual(baseline.coverageScope, 'runtime-data-only');
  assert.strictEqual(baseline.summary.serviceVariantCount, 64);
  assert.strictEqual(baseline.summary.matrixEntryCount, 126);
});

test('exact LINES and ROUTES.stations union, including shared service lines', () => {
  const union = new Map();
  const add = (line, list) => {
    const nos = line.shared ? line.badge.split('/').map(x => x.trim()) : [String(line.lineNo)];
    for (const no of nos) for (const st of list) union.set(JSON.stringify([no, st.zh]), N.stationId(no, st.zh));
  };
  runtime.lines.forEach(line => add(line, line.stations));
  runtime.routes.forEach(route => { if (route.stations) add(runtime.lines[route.line], route.stations); });
  equal(Array.from(union.values()).sort(), baseline.stations.map(st => st.id).sort());
  assert.strictEqual(union.size, 532);
  assert.strictEqual(new Set(baseline.stations.map(st => st.name)).size, 416);
});

test('all 532 line-stations and every actual station type have matrix representation', () => {
  const visited = new Set(baseline.matrix.flatMap(row => row.stationIds));
  const visitedTypes = new Set(baseline.matrix.flatMap(row => row.stationTypeIds));
  equal(Array.from(visited).sort(), baseline.stations.map(st => st.id).sort());
  equal(Array.from(visitedTypes).sort(), baseline.stationTypes.map(type => type.id).sort());
  equal(baseline.coverage, { unrepresentedStationIds: [], unrepresentedStationTypeIds: [] });
});

test('all eight br-prefixed routes and every route-owned station survive', () => {
  const branches = runtime.routes.filter(route => route.id.startsWith('br'));
  assert.strictEqual(branches.length, 8);
  for (const route of branches) {
    const row = rowOf(route.id);
    assert(row, route.id);
    equal(namesOf(baseline, row), Array.from(route.stations, st => st.zh));
    assert(rowOf(route.id, 'std', null, 'reverse'), 'reverse ' + route.id);
  }
});

test('Line 10 branch-only stations cannot be lost by scanning only LINES', () => {
  for (const name of ['航中路', '紫藤路', '龙柏新村']) {
    const st = stations.get(N.stationId('10', name));
    assert(st && st.branchOnly, name);
    equal(st.sourceRouteIds, ['br10a', 'br10b']);
    equal(st.sourceLineRecordIds, []);
    assert(rowOf('br10a').stationIds.includes(st.id));
    assert(rowOf('br10b', 'std', '10', 'reverse').stationIds.includes(st.id));
  }
  assert.strictEqual(baseline.summary.branchOnlyStationCount, 3);
});

test('L34 preserves composite identity and separate line 3/4 matrix and station IDs', () => {
  const record = baseline.lineRecords.find(line => line.id === 'L34');
  assert.strictEqual(record.serviceIdentity, '3/4');
  equal(record.lineNos, ['3', '4']);
  const rows = baseline.matrix.filter(row => row.routeId === 'l34');
  assert.strictEqual(rows.length, 4);
  for (const direction of ['forward', 'reverse']) {
    const a = rowOf('l34', 'std', '3', direction), b = rowOf('l34', 'std', '4', direction);
    assert(a && b);
    assert.strictEqual(a.serviceIdentity, '3/4');
    equal(a.lineNos, ['3', '4']);
    equal(namesOf(baseline, a), namesOf(baseline, b));
    assert(a.stationIds.every((id, i) => id !== b.stationIds[i]));
  }
});

test('same-name interchanges keep independent line IDs and station shapes', () => {
  const l3 = stations.get(N.stationId('3', '上海火车站'));
  const l1 = stations.get(N.stationId('1', '上海火车站'));
  const l4 = stations.get(N.stationId('4', '上海火车站'));
  assert(l1 && l3 && l4 && new Set([l1.id, l3.id, l4.id]).size === 3);
  assert(l1.stationTypeIds.some(id => types.get(id).templateId === 'underground_colonnade'));
  assert(l3.stationTypeIds.some(id => types.get(id).templateId === 'elevated_cantilever'));
});

for (const route of runtime.routes) test('enumerates actual variants/directions: ' + route.id, () => {
  const line = runtime.lines[route.line];
  const variants = runtime.routeVariantsFor(route);
  const actual = baseline.services.filter(service => service.routeId === route.id);
  equal(actual.map(service => service.variantId).sort(), Array.from(variants, variant => variant.id).sort());
  for (const variant of variants) {
    const forward = runtime.buildEffectiveRouteDef(route, line, variant.id, false, runtime.lines);
    const backward = runtime.buildEffectiveRouteDef(route, line, variant.id, true, runtime.lines);
    const service = actual.find(item => item.variantId === variant.id);
    assert.strictEqual(service.reverseAllowed, backward.reverse === true);
    equal(service.directions, backward.reverse ? [forward.def.loop ? 'loop' : 'forward', 'reverse'] :
      [forward.def.loop ? 'loop' : 'forward']);
    assert.strictEqual(service.matrixIds.length, service.lineNos.length * (backward.reverse ? 2 : 1));
    for (const id of service.matrixIds) assert(matrix.has(id), id);
  }
});

for (const row of baseline.matrix) test('matches effective runtime service: ' + row.id, () => {
  const def = runtime.routes.find(route => route.id === row.routeId);
  const effective = runtime.buildEffectiveRouteDef(def, runtime.lines[def.line], row.variantId, row.reverse, runtime.lines);
  equal(row.stationIds, Array.from(effective.def.stations, st => N.stationId(row.lineNo, st.zh)));
  assert.strictEqual(row.initialDirection, effective.reverse ? -1 : 1);
  assert.strictEqual(row.loop, !!effective.def.loop);
  equal(row.stopPlan, effective.def.stopPlan == null ? null : Array.from(effective.def.stopPlan));
  equal(row.servedIndices, row.stopPlan === null ? row.stationIds.map((_, i) => i) : row.stopPlan);
  assert.strictEqual(row.stationTypeIds.length, row.stationIds.length);
  row.stationTypeIds.forEach((id, i) => {
    const type = types.get(id), st = effective.def.stations[i];
    assert(type && stations.get(row.stationIds[i]).stationTypeIds.includes(id));
    assert.strictEqual(type.templateId, runtime.stationTemplateOf(st, effective.line,
      runtime.lineConsistSpec(effective.line)).id);
    assert.strictEqual(type.topology, st.topology || 'island');
  });
  if (row.loop) {
    equal(row.loopClosure, { stationId: row.stationIds[0], stationIndex: row.stationIds.length, synthetic: true });
    assert.strictEqual(row.toStationId, row.fromStationId);
    assert.strictEqual(new Set(row.stationIds).size, row.stationIds.length);
  } else {
    assert.strictEqual(row.loopClosure, null);
    assert.strictEqual(row.toStationId, row.stationIds[row.stationIds.length - 1]);
  }
});

test('ring services keep closure and prohibit unsupported outer/inner reversal', () => {
  for (const id of ['full4', 'l4full']) {
    const service = baseline.services.find(item => item.routeId === id && item.variantId === 'std');
    equal(service.directions, ['loop']);
    assert.strictEqual(service.reverseUnavailableReason, 'loop-not-reversible');
    const loop = rowOf(id, 'std', '4', 'loop');
    assert.strictEqual(loop.stationIds.length, 26);
    assert.strictEqual(loop.loopClosure.stationIndex, 26);
    assert.strictEqual(baseline.matrix.filter(row => row.routeId === id && row.variantId === 'std').length, 1);
    assert(rowOf(id, 'short_ys', '4', 'reverse'));
  }
  equal(namesOf(baseline, rowOf('full4', 'short_ys')).filter((_, i, a) => i === 0 || i === a.length - 1),
    ['上海体育馆', '宜山路']);
});

test('16 express variants retain passed stations and do not invent reverse services', () => {
  for (const [id, variant] of [['full16', 'express'], ['l16e', 'std']]) {
    const row = rowOf(id, variant), service = baseline.services.find(item => item.id === row.serviceId);
    assert.strictEqual(service.reverseUnavailableReason, 'stop-plan-not-reversible');
    assert.strictEqual(service.reverseAllowed, false);
    assert.strictEqual(row.servedIndices.length, 6);
    assert(row.stationIds.length > row.servedIndices.length);
    assert.strictEqual(baseline.matrix.filter(item => item.serviceId === row.serviceId).length, 1);
  }
  assert.strictEqual(rowOf('full16', 'express').stationIds.length, 13);
  assert.strictEqual(rowOf('l16e').stationIds.length, 8);
  assert(rowOf('full16', 'short_hn', '16', 'reverse'));
});

test('Line 11 Jiading splices and Line 5 branch/main service shapes remain distinct', () => {
  const jd = rowOf('full11', 'main_jd');
  equal(namesOf(baseline, jd).slice(-3), ['白银路', '嘉定西', '嘉定北']);
  assert.strictEqual(namesOf(baseline, rowOf('full11', 'short_sl'))[0], '三林');
  assert.strictEqual(namesOf(baseline, rowOf('full11', 'short_ls')).length, 4);
  assert.notStrictEqual(rowOf('full5', 'main_fx').stationIds.length, rowOf('full5', 'branch_mh').stationIds.length);
  assert.strictEqual(rowOf('full5', 'branch_mh').stationIds.length, 5);
  assert.strictEqual(rowOf('full5', 'main_fx').stationIds.length, 15);
});

test('representatives cover all seven real templates and actual shape combinations', () => {
  assert.strictEqual(baseline.summary.templateCount, 7);
  assert.strictEqual(baseline.representatives.length, baseline.stationTypes.length);
  equal(baseline.representatives.map(item => item.stationTypeId).sort(), Array.from(types.keys()).sort());
  for (const sample of [...baseline.representatives, ...baseline.representativeCases]) {
    const row = matrix.get(sample.matrixId);
    assert(row && row.stationIds[sample.stationIndex] === sample.stationId);
    assert.strictEqual(row.stationTypeIds[sample.stationIndex], sample.stationTypeId);
  }
  for (const family of ['maglev', 'apm', 'wideBody']) assert(baseline.stationTypes.some(type => type[family]));
  for (const model of ['L3', 'L11', 'L16', 'SH15', 'CRH3A']) assert(baseline.stationTypes.some(type => type.model === model));
  for (const topo of ['side', 'island', 'double_island']) assert(baseline.stationTypes.some(type => type.topology === topo));
  for (const doors of [2, 3, 4, 5]) assert(baseline.stationTypes.some(type => type.doors === doors));
  for (const kind of ['half-height', 'full-height']) assert(baseline.stationTypes.some(type => type.psdType === kind));
});

test('representative edge cases are derived from real matrix rows', () => {
  const cases = new Map(baseline.representativeCases.map(item => [item.id, item]));
  for (const id of ['branch-only', 'interchange', 'longest-station-name', 'shared-service:3',
    'shared-service:4', 'reverse-terminal', 'express-stop', 'express-pass', 'loop-closure']) assert(cases.has(id), id);
  assert(stations.get(cases.get('branch-only').stationId).branchOnly);
  const cut = baseline.representatives.find(sample => types.get(sample.stationTypeId).templateId === 'open_cut_sunken');
  assert.strictEqual(stations.get(cut.stationId).name, '上海赛车场');
  const longest = stations.get(cases.get('longest-station-name').stationId).name;
  assert.strictEqual(Array.from(longest).length, Math.max(...baseline.stations.map(st => Array.from(st.name).length)));
});

test('byte-deterministic regeneration, source hashes and immutable source inputs', () => {
  assert.strictEqual(N.serializeBaseline(N.buildNetworkBaseline(N.loadRuntimeData(root))), text);
  assert.strictEqual(JSON.stringify({ lines: runtime.lines, routes: runtime.routes }), original);
  assert(!text.includes(root) && !text.includes('generatedAt'));
  assert.strictEqual(baseline.sources.length, 5);
  for (const source of baseline.sources) {
    const hash = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(root, source.path))).digest('hex');
    assert.strictEqual(source.sha256, hash);
  }
});

test('IDs and JSON are invariant to line-record and menu reorder with remapped references', () => {
  const lines = Array.from(runtime.lines).reverse();
  const routes = Array.from(runtime.routes, route => ({ ...route,
    line: lines.findIndex(line => line.id === runtime.lines[route.line].id) })).reverse();
  assert.strictEqual(N.serializeBaseline(N.buildNetworkBaseline({ ...runtime, lines, routes })), text);
  assert.notStrictEqual(N.stationId('3', 'A:B'), N.stationId('3:A', 'B'));
  assert.notStrictEqual(N.stationId('3', '中山公园'), N.stationId('4', '中山公园'));
});

test('new lines and route-only stations enter coverage without a whitelist', () => {
  const st = name => ({ zh: name, en: name, lat: 31.1, lon: 121.1, y: -13, elevType: 'underground_shallow', topology: 'island', tr: [] });
  const extraLine = { ...runtime.lines[0], id: 'future-line', lineNo: '99', badge: '99', name: '未来线', stations: [st('未来甲'), st('未来乙')] };
  const extraRoute = { id: 'future-route', line: runtime.lines.length, stations: [...extraLine.stations, st('未来支线专有站')], title: 'future', seg: '支线' };
  const expanded = N.buildNetworkBaseline({ ...runtime, lines: [...runtime.lines, extraLine], routes: [...runtime.routes, extraRoute] });
  assert.strictEqual(expanded.summary.lineStationCount, 535);
  assert.strictEqual(expanded.summary.lineCount, 22);
  assert(expanded.stations.find(item => item.name === '未来支线专有站').branchOnly);
  assert(expanded.matrix.some(row => row.routeId === 'future-route' && row.reverse));
  equal(expanded.coverage.unrepresentedStationIds, []);
});

test('new runtime service variants are enumerated without hardcoded variant IDs', () => {
  const extended = N.buildNetworkBaseline({ ...runtime,
    routeVariantsFor(def) { return def.id === 'br5' ? [...runtime.routeVariantsFor(def), { id: 'future-service' }] : runtime.routeVariantsFor(def); },
    buildEffectiveRouteDef(def, line, variant, reverse, lines) {
      const result = runtime.buildEffectiveRouteDef(def, line, variant === 'future-service' ? 'std' : variant, reverse, lines);
      if (variant === 'future-service') result.def.serviceVariantId = variant;
      return result;
    }
  });
  assert.strictEqual(extended.summary.serviceVariantCount, baseline.summary.serviceVariantCount + 1);
  assert.strictEqual(extended.summary.matrixEntryCount, baseline.summary.matrixEntryCount + 2);
  assert(extended.services.some(service => service.routeId === 'br5' && service.variantId === 'future-service'));
});

test('incomplete matrix coverage cannot pass merely by matching its own JSON', () => {
  const extra = { ...runtime.lines[0], id: 'unserved-line', lineNo: '99', badge: '99', name: '未服务线' };
  const incomplete = N.buildNetworkBaseline({ ...runtime, lines: [...runtime.lines, extra] });
  assert(incomplete.coverage.unrepresentedStationIds.length > 0);
  const checked = N.compareBaselineText(N.serializeBaseline(incomplete), incomplete);
  assert.strictEqual(checked.ok, false);
  assert.strictEqual(checked.reason, 'unrepresented-stations');
  assert.strictEqual(checked.difference, null);
});

test('malformed inputs fail closed', () => {
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, lines: [] }), /nonempty/);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, lines: [...runtime.lines, runtime.lines[0]] }), /duplicate line/);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, routes: [...runtime.routes, runtime.routes[0]] }), /duplicate route/);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, routes: [{ id: 'broken', line: -1 }] }), /unknown route line/);
  assert.throws(() => N.serviceIdentityOf({ id: 'shared', lineNo: '3', shared: true, badge: '3' }), /shared line/);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, routeVariantsFor: () => [] }), /no service variants/);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, routeVariantsFor: () => [{ id: 'std' }, { id: 'std' }] }), /duplicate variant/);
  const badLines = runtime.lines.map((line, i) => i === 0 ? { ...line, stations: [{ ...line.stations[0], y: NaN }, ...line.stations.slice(1)] } : line);
  assert.throws(() => N.buildNetworkBaseline({ ...runtime, lines: badLines }), /nonfinite/);
});

test('drift, stale schema and invalid JSON produce actionable check failures', () => {
  assert.strictEqual(N.compareBaselineText(text, baseline).ok, true);
  const changed = JSON.parse(text);
  changed.stations.pop();
  const drift = N.compareBaselineText(N.serializeBaseline(changed), baseline);
  assert.strictEqual(drift.reason, 'baseline-drift');
  assert(drift.difference && drift.difference.line > 0);
  assert.notStrictEqual(drift.actualSha256, drift.expectedSha256);
  assert.strictEqual(N.compareBaselineText('{', baseline).reason, 'invalid-json');
  changed.schemaVersion = 0;
  assert.strictEqual(N.compareBaselineText(N.serializeBaseline(changed), baseline).reason, 'unsupported-schema');
});

test('committed baseline matches fresh generation without refreshing it in tests', () => {
  const actual = fs.readFileSync(path.join(root, N.BASELINE_PATH), 'utf8');
  assert.strictEqual(actual, text);
  assert.strictEqual(N.checkBaseline({ rootDir: root }).ok, true);
});

test('CLI supports check, stdout generation and useful exit codes without writes', () => {
  const cli = args => {
    let stdout = '', stderr = '';
    const code = N.runCli(args, { rootDir: root, stdout: value => { stdout += value; }, stderr: value => { stderr += value; } });
    return { code, stdout, stderr };
  };
  const before = fs.readFileSync(path.join(root, N.BASELINE_PATH), 'utf8');
  assert.strictEqual(cli(['--help']).code, 0);
  assert.strictEqual(cli([]).code, 2);
  assert.strictEqual(cli(['generate', '--output']).code, 2);
  assert.strictEqual(cli(['generate', '--stdout', '--output', 'unused']).code, 2);
  assert.strictEqual(cli(['check', '--stdout']).code, 2);
  const generated = cli(['generate', '--stdout']);
  assert.strictEqual(generated.code, 0);
  assert.strictEqual(generated.stdout, text);
  assert.strictEqual(cli(['check']).code, 0);
  assert.strictEqual(cli(['check', '--output', 'assets/shmetro-source/nonexistent-test-baseline.json']).code, 1);
  assert.strictEqual(before, fs.readFileSync(path.join(root, N.BASELINE_PATH), 'utf8'));
  const processResult = spawnSync(process.execPath, [path.join(root, 'scripts/shmetro-network.js'), 'check'], {
    cwd: path.dirname(root), encoding: 'utf8', maxBuffer: 2 * 1024 * 1024
  });
  assert.strictEqual(processResult.status, 0, processResult.stderr);
  assert.strictEqual(JSON.parse(processResult.stdout).ok, true);
});

console.log(JSON.stringify({ suite: 'shmetro_network', pass, fail, failed, passed: fail === 0 }, null, 2));
if (fail) process.exitCode = 1;

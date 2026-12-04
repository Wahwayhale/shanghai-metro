'use strict';

/* P0 inventory only: execute data/service helpers in an isolated VM, never build
 * RoutePath, THREE, DOM or a station scene. Source station order is authoritative.
 * IDs use runtime IDs plus exact lineNo/name, never menu/array indices. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SCHEMA_VERSION = 1;
const ROOT_DIR = path.resolve(__dirname, '..');
const BASELINE_PATH = 'assets/shmetro-source/network-baseline.json';
const DATA_PARTS = ['10_data.js', '12_network.js', '15_official.js', '62_services.js'];
const TEMPLATE_PART = '42_stations.js';
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const sorted = values => Array.from(new Set(values)).sort(cmp);
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const encode = value => encodeURIComponent(String(value));
const lineId = lineNo => 'line:' + encode(lineNo);
const stationId = (lineNo, name) => 'station:' + encode(lineNo) + ':' + encode(name);
const serviceId = (routeId, variantId) => 'service:' + encode(routeId) + ':' + encode(variantId);
const matrixId = (routeId, variantId, lineNo, direction) =>
  serviceId(routeId, variantId) + ':' + encode(lineNo) + ':' + direction;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function loadRuntimeData(rootDir = ROOT_DIR) {
  const root = path.resolve(rootDir);
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }
  });
  const sources = [];
  for (const file of DATA_PARTS) {
    const relative = 'parts/' + file;
    const raw = fs.readFileSync(path.join(root, relative), 'utf8');
    sources.push({ path: relative, sha256: sha256(raw) });
    const code = raw.replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, context, { filename: relative, timeout: 3000 });
  }
  const templatePath = 'parts/' + TEMPLATE_PART;
  const templateSource = fs.readFileSync(path.join(root, templatePath), 'utf8');
  // Same bounded pure-helper extraction used by routes.test.js. Fail closed if
  // its boundaries change; evaluating the whole file allocates THREE geometry.
  const begin = templateSource.indexOf('function stationTemplateOf(');
  const end = templateSource.indexOf('function buildStation(', begin);
  requireValue(begin >= 0 && end > begin, 'stationTemplateOf helper boundaries not found');
  vm.runInContext(templateSource.slice(begin, end), context, {
    filename: templatePath + '#stationTemplateOf', timeout: 3000
  });
  sources.push({ path: templatePath, sha256: sha256(templateSource) });
  const runtime = vm.runInContext('({ lines: LINES, routes: ROUTES, routeVariantsFor, ' +
    'buildEffectiveRouteDef, lineConsistSpec, stationTemplateOf })', context, { timeout: 3000 });
  return Object.assign(runtime, { sources: sources.sort((a, b) => cmp(a.path, b.path)) });
}

function serviceIdentityOf(line) {
  requireValue(line && typeof line.lineNo !== 'undefined', 'lineNo is required');
  const primary = String(line.lineNo);
  requireValue(primary.length > 0, 'lineNo must not be empty');
  const identity = line.shared ? String(line.badge || '') : primary;
  const lineNos = line.shared ? sorted(identity.split('/').map(x => x.trim()).filter(Boolean)) : [primary];
  requireValue(lineNos.includes(primary) && (!line.shared || lineNos.length > 1),
    'shared line must declare all service identities in badge: ' + line.id);
  return { identity, lineNos };
}

function buildNetworkBaseline(runtime = loadRuntimeData()) {
  const { lines, routes, routeVariantsFor, buildEffectiveRouteDef,
    lineConsistSpec, stationTemplateOf } = runtime;
  requireValue(Array.isArray(lines) && lines.length > 0, 'lines must be a nonempty array');
  requireValue(Array.isArray(routes) && routes.length > 0, 'routes must be a nonempty array');
  for (const [name, fn] of Object.entries({ routeVariantsFor, buildEffectiveRouteDef,
    lineConsistSpec, stationTemplateOf })) requireValue(typeof fn === 'function', name + ' is required');
  const lineById = new Map();
  const routeById = new Map();
  const groups = new Map();
  const stations = new Map();
  const types = new Map();
  const records = [];
  const routeRecords = [];
  const services = [];
  const matrix = [];

  function group(no) {
    if (!groups.has(no)) groups.set(no, {
      id: lineId(no), lineNo: no, names: new Set(), lineRecordIds: new Set(),
      routeIds: new Set(), stationIds: new Set()
    });
    return groups.get(no);
  }
  function typeOf(st, line) {
    requireValue(st && typeof st.zh === 'string' && st.zh.trim().length > 0, 'station.zh is required');
    for (const key of ['y', 'lat', 'lon']) requireValue(Number.isFinite(st[key]),
      'nonfinite station ' + key + ': ' + st.zh);
    const spec = lineConsistSpec(line);
    const template = stationTemplateOf(st, line, spec);
    requireValue(template && typeof template.id === 'string' && template.id.length > 0,
      'invalid station template: ' + st.zh);
    const openCut = st.elevType === 'at_grade' && st.y < -0.5;
    const shape = {
      templateId: template.id, templateLabel: template.label,
      elevType: st.elevType || null, topology: st.topology || 'island',
      psdType: !(st.y < -2 && !openCut) && st.halfPsd ? 'half-height' : 'full-height',
      consistFamily: spec.family, model: line.model || null,
      cars: spec.cars, carLen: spec.carLen, carW: spec.carW, doors: spec.doors,
      apm: !!spec.apm, maglev: !!spec.maglev, wideBody: spec.carW > 3
    };
    for (const key of ['cars', 'carLen', 'carW', 'doors']) requireValue(
      Number.isFinite(shape[key]) && shape[key] > 0, 'invalid consist ' + key + ': ' + line.id);
    const id = 'station-type:' + sha256(JSON.stringify(shape)).slice(0, 20);
    if (types.has(id)) requireValue(JSON.stringify(types.get(id)) === JSON.stringify({ id, ...shape }),
      'station type ID collision: ' + id);
    else types.set(id, { id, ...shape });
    return id;
  }
  function addStation(st, line, no, ownRouteId = null) {
    const typeId = typeOf(st, line);
    const id = stationId(no, st.zh);
    if (!stations.has(id)) stations.set(id, {
      id, lineNo: no, name: st.zh, englishNames: new Set(), transferNames: new Set(),
      sourceLineRecordIds: new Set(), sourceRouteIds: new Set(),
      routeIds: new Set(), stationTypeIds: new Set()
    });
    const entry = stations.get(id);
    if (st.en) entry.englishNames.add(st.en);
    for (const transfer of st.tr || []) entry.transferNames.add(String(transfer));
    entry.stationTypeIds.add(typeId);
    if (ownRouteId === null) entry.sourceLineRecordIds.add(line.id);
    else entry.sourceRouteIds.add(ownRouteId);
    group(no).stationIds.add(id);
    return id;
  }

  for (const line of lines) {
    requireValue(typeof line.id === 'string' && line.id.length > 0 && !lineById.has(line.id),
      'missing or duplicate line ID: ' + line.id);
    requireValue(Array.isArray(line.stations) && line.stations.length >= 2, 'invalid line stations: ' + line.id);
    const identity = serviceIdentityOf(line);
    lineById.set(line.id, line);
    for (const no of identity.lineNos) {
      group(no).lineRecordIds.add(line.id);
      if (!line.shared && line.name) group(no).names.add(line.name);
      for (const st of line.stations) addStation(st, line, no);
    }
    records.push({ id: line.id, lineNo: String(line.lineNo), name: line.name,
      serviceIdentity: identity.identity, lineNos: identity.lineNos, shared: !!line.shared,
      stationIds: line.stations.map(st => stationId(String(line.lineNo), st.zh)) });
  }
  for (const def of routes) {
    requireValue(typeof def.id === 'string' && def.id.length > 0 && !routeById.has(def.id),
      'missing or duplicate route ID: ' + def.id);
    requireValue(Number.isInteger(def.line) && !!lines[def.line], 'unknown route line: ' + def.id);
    const line = lines[def.line];
    const identity = serviceIdentityOf(line);
    const sourceStations = def.stations || line.stations;
    requireValue(Array.isArray(sourceStations) && sourceStations.length >= 2, 'invalid route stations: ' + def.id);
    routeById.set(def.id, def);
    for (const no of identity.lineNos) {
      group(no).routeIds.add(def.id);
      if (def.stations) for (const st of def.stations) addStation(st, line, no, def.id);
    }
    routeRecords.push({ id: def.id, lineRecordId: line.id, lineNo: String(line.lineNo),
      serviceIdentity: identity.identity, lineNos: identity.lineNos,
      source: def.stations ? 'route.stations' : 'line.stations', loop: !!def.loop,
      stationIds: sourceStations.map(st => stationId(String(line.lineNo), st.zh)), serviceIds: [] });
  }

  for (const route of routeRecords.sort((a, b) => cmp(a.id, b.id))) {
    const def = routeById.get(route.id);
    const line = lineById.get(route.lineRecordId);
    const variants = routeVariantsFor(def);
    requireValue(Array.isArray(variants) && variants.length > 0, 'no service variants: ' + def.id);
    const variantIds = new Set();
    for (const variant of Array.from(variants).sort((a, b) => cmp(a.id, b.id))) {
      requireValue(typeof variant.id === 'string' && variant.id.length > 0 && !variantIds.has(variant.id),
        'missing or duplicate variant ID: ' + def.id + '/' + variant.id);
      variantIds.add(variant.id);
      const forward = buildEffectiveRouteDef(def, line, variant.id, false, lines);
      const backward = buildEffectiveRouteDef(def, line, variant.id, true, lines);
      requireValue(forward && forward.def && forward.reverse === false && backward && backward.def,
        'invalid effective service: ' + def.id + '/' + variant.id);
      requireValue(forward.def.serviceVariantId === variant.id && backward.def.serviceVariantId === variant.id,
        'runtime did not resolve requested variant: ' + def.id + '/' + variant.id);
      const reverseAllowed = backward.reverse === true;
      const forwardDirection = forward.def.loop ? 'loop' : 'forward';
      const service = {
        id: serviceId(def.id, variant.id), routeId: def.id, variantId: variant.id,
        kind: forward.serviceKind, loop: !!forward.def.loop,
        reverseAllowed, reverseUnavailableReason: reverseAllowed ? null :
          forward.def.loop ? 'loop-not-reversible' : forward.def.stopPlan ? 'stop-plan-not-reversible' : 'runtime-disabled',
        directions: reverseAllowed ? [forwardDirection, 'reverse'] : [forwardDirection],
        lineNos: route.lineNos.slice(), matrixIds: []
      };
      route.serviceIds.push(service.id);
      services.push(service);
      const directions = [{ effective: forward, direction: forwardDirection }];
      if (reverseAllowed) directions.push({ effective: backward, direction: 'reverse' });
      for (const { effective, direction } of directions) {
        const sts = effective.def.stations;
        requireValue(Array.isArray(sts) && sts.length >= 2, 'invalid effective stations: ' + service.id);
        const stopPlan = effective.def.stopPlan == null ? null : Array.from(effective.def.stopPlan);
        requireValue(stopPlan === null || (new Set(stopPlan).size === stopPlan.length &&
          stopPlan.every(i => Number.isInteger(i) && i >= 0 && i < sts.length)), 'invalid stopPlan: ' + service.id);
        const servedIndices = stopPlan === null ? sts.map((_, i) => i) : stopPlan.slice();
        const typeIds = sts.map(st => typeOf(st, effective.line || line));
        for (const no of route.lineNos) {
          const ids = sts.map(st => stationId(no, st.zh));
          ids.forEach((id, i) => {
            requireValue(stations.has(id), 'variant station outside LINES/ROUTES union: ' + id);
            stations.get(id).routeIds.add(def.id);
            stations.get(id).stationTypeIds.add(typeIds[i]);
          });
          const id = matrixId(def.id, variant.id, no, direction);
          service.matrixIds.push(id);
          matrix.push({ id, serviceId: service.id, routeId: def.id, variantId: variant.id,
            lineRecordId: line.id, lineNo: no, serviceIdentity: route.serviceIdentity,
            lineNos: route.lineNos.slice(), direction, reverse: !!effective.reverse,
            initialDirection: effective.reverse ? -1 : 1, loop: !!effective.def.loop,
            serviceKind: effective.serviceKind, title: effective.def.title,
            fromStationId: ids[0], toStationId: effective.def.loop ? ids[0] : ids[ids.length - 1],
            stationIds: ids, stationTypeIds: typeIds, stopPlan, servedIndices,
            // RoutePath appends this arrival; it is not a new station identity.
            loopClosure: effective.def.loop ? { stationId: ids[0], stationIndex: ids.length, synthetic: true } : null });
        }
      }
      service.matrixIds.sort(cmp);
    }
    route.serviceIds.sort(cmp);
  }
  matrix.sort((a, b) => cmp(a.id, b.id));
  services.sort((a, b) => cmp(a.id, b.id));
  const stationEntries = Array.from(stations.values()).sort((a, b) => cmp(a.id, b.id)).map(st => ({
    id: st.id, lineNo: st.lineNo, name: st.name, englishNames: sorted(st.englishNames),
    transferNames: sorted(st.transferNames), sourceLineRecordIds: sorted(st.sourceLineRecordIds),
    sourceRouteIds: sorted(st.sourceRouteIds), routeIds: sorted(st.routeIds),
    stationTypeIds: sorted(st.stationTypeIds), branchOnly: st.sourceLineRecordIds.size === 0
  }));
  const stationById = new Map(stationEntries.map(st => [st.id, st]));
  const firstByType = new Map();
  const visited = new Set();
  const cases = new Map();
  const maxNameLength = Math.max(...stationEntries.map(st => Array.from(st.name).length));
  function sample(row, i) {
    return { matrixId: row.id, routeId: row.routeId, variantId: row.variantId,
      direction: row.direction, lineNo: row.lineNo, stationId: row.stationIds[i],
      stationIndex: i, stationTypeId: row.stationTypeIds[i] };
  }
  function addCase(key, row, i) { if (!cases.has(key)) cases.set(key, { id: key, ...sample(row, i) }); }
  for (const row of matrix) row.stationIds.forEach((id, i) => {
    visited.add(id);
    if (!firstByType.has(row.stationTypeIds[i])) firstByType.set(row.stationTypeIds[i], sample(row, i));
    const st = stationById.get(id);
    if (st.branchOnly) addCase('branch-only', row, i);
    if (st.transferNames.length) addCase('interchange', row, i);
    if (Array.from(st.name).length === maxNameLength) addCase('longest-station-name', row, i);
    if (row.lineNos.length > 1) addCase('shared-service:' + row.lineNo, row, i);
    if (row.reverse && i === row.stationIds.length - 1) addCase('reverse-terminal', row, i);
    if (row.stopPlan !== null) addCase(row.servedIndices.includes(i) ? 'express-stop' : 'express-pass', row, i);
    if (row.loop && i === 0) addCase('loop-closure', row, i);
  });
  const stationTypes = Array.from(types.values()).sort((a, b) => cmp(a.id, b.id));
  const lineGroups = Array.from(groups.values()).map(g => ({
    id: g.id, lineNo: g.lineNo, names: sorted(g.names), lineRecordIds: sorted(g.lineRecordIds),
    routeIds: sorted(g.routeIds), stationIds: sorted(g.stationIds), stationCount: g.stationIds.size
  })).sort((a, b) => {
    const x = Number(a.lineNo), y = Number(b.lineNo);
    return Number.isFinite(x) && Number.isFinite(y) ? x - y : cmp(a.lineNo, b.lineNo);
  });
  return {
    schemaVersion: SCHEMA_VERSION, kind: 'shmetro-network-baseline', coverageScope: 'runtime-data-only',
    sources: Array.from(runtime.sources || []).map(s => ({ path: s.path, sha256: s.sha256 }))
      .sort((a, b) => cmp(a.path, b.path)),
    summary: {
      lineCount: lineGroups.length, lineRecordCount: records.length, routeCount: routeRecords.length,
      stationNameCount: new Set(stationEntries.map(st => st.name)).size, lineStationCount: stationEntries.length,
      serviceVariantCount: services.length, matrixEntryCount: matrix.length,
      templateCount: new Set(stationTypes.map(t => t.templateId)).size, stationTypeCount: stationTypes.length,
      branchOnlyStationCount: stationEntries.filter(st => st.branchOnly).length,
      representedLineStationCount: visited.size
    },
    lineGroups, lineRecords: records.sort((a, b) => cmp(a.id, b.id)),
    stations: stationEntries, routes: routeRecords, services, matrix, stationTypes,
    representatives: Array.from(firstByType.values()).sort((a, b) => cmp(a.stationTypeId, b.stationTypeId)),
    representativeCases: Array.from(cases.values()).sort((a, b) => cmp(a.id, b.id)),
    coverage: {
      unrepresentedStationIds: stationEntries.filter(st => !visited.has(st.id)).map(st => st.id),
      unrepresentedStationTypeIds: stationTypes.filter(t => !firstByType.has(t.id)).map(t => t.id)
    }
  };
}

function serializeBaseline(baseline) { return JSON.stringify(baseline, null, 2) + '\n'; }

function compareBaselineText(actual, baseline) {
  const expected = serializeBaseline(baseline);
  let reason = null;
  try {
    const parsed = JSON.parse(actual);
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION) reason = 'unsupported-schema';
  } catch (_) { reason = 'invalid-json'; }
  if (!reason && actual !== expected) reason = 'baseline-drift';
  if (!reason && baseline.coverage.unrepresentedStationIds.length) reason = 'unrepresented-stations';
  if (!reason && baseline.coverage.unrepresentedStationTypeIds.length) reason = 'unrepresented-station-types';
  let difference = null;
  if (actual !== expected) {
    const a = actual.split(/\r?\n/), e = expected.split('\n');
    let i = 0;
    while (i < Math.min(a.length, e.length) && a[i] === e[i]) i++;
    difference = { line: i + 1, expected: e[i] === undefined ? null : e[i], actual: a[i] === undefined ? null : a[i] };
  }
  return { ok: reason === null, reason, expectedSha256: sha256(expected), actualSha256: sha256(actual), difference };
}

function resolveOptions(options) {
  const rootDir = path.resolve(options.rootDir || ROOT_DIR);
  return { rootDir, outputPath: path.resolve(rootDir, options.outputPath || BASELINE_PATH),
    baseline: options.baseline || buildNetworkBaseline(options.runtime || loadRuntimeData(rootDir)) };
}

function generateBaseline(options = {}) {
  const { baseline, outputPath } = resolveOptions(options);
  const text = serializeBaseline(baseline);
  const changed = !fs.existsSync(outputPath) || fs.readFileSync(outputPath, 'utf8') !== text;
  if (changed) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, text, 'utf8');
  }
  const coverage = baseline.coverage;
  const ok = coverage.unrepresentedStationIds.length === 0 && coverage.unrepresentedStationTypeIds.length === 0;
  return { ok, outputPath, changed, sha256: sha256(text), summary: baseline.summary, coverage };
}

function checkBaseline(options = {}) {
  const { baseline, outputPath } = resolveOptions(options);
  if (!fs.existsSync(outputPath)) return { ok: false, outputPath, reason: 'missing-baseline', summary: baseline.summary };
  return { ...compareBaselineText(fs.readFileSync(outputPath, 'utf8'), baseline),
    outputPath, summary: baseline.summary, coverage: baseline.coverage };
}

function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout || (text => process.stdout.write(text));
  const stderr = io.stderr || (text => process.stderr.write(text));
  const usage = 'Usage: node scripts/shmetro-network.js generate|check [--output PATH] [--stdout]\n';
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) { stdout(usage); return 0; }
  const command = argv[0];
  if (!['generate', 'check'].includes(command)) { stderr(usage); return 2; }
  let outputPath, toStdout = false;
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--output' && argv[i + 1] && !argv[i + 1].startsWith('--')) outputPath = argv[++i];
    else if (argv[i] === '--stdout' && command === 'generate') toStdout = true;
    else { stderr('Unknown or incomplete argument: ' + argv[i] + '\n' + usage); return 2; }
  }
  if (toStdout && outputPath) { stderr('--stdout and --output are mutually exclusive\n'); return 2; }
  try {
    const options = { rootDir: io.rootDir || ROOT_DIR, outputPath };
    if (toStdout) { stdout(serializeBaseline(buildNetworkBaseline(loadRuntimeData(options.rootDir)))); return 0; }
    const result = command === 'generate' ? generateBaseline(options) : checkBaseline(options);
    (result.ok ? stdout : stderr)(JSON.stringify(result, null, 2) + '\n');
    return result.ok ? 0 : 1;
  } catch (error) { stderr(JSON.stringify({ ok: false, error: error.message }) + '\n'); return 1; }
}

module.exports = { SCHEMA_VERSION, ROOT_DIR, BASELINE_PATH, loadRuntimeData, serviceIdentityOf,
  lineId, stationId, serviceId, matrixId, buildNetworkBaseline, serializeBaseline,
  compareBaselineText, generateBaseline, checkBaseline, runCli };
if (require.main === module) process.exitCode = runCli();

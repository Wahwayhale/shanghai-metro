/* Line catalog identity and supplied timetable contract; no DOM or renderer. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { checkOperations } = require('../../official/build_operations');
const root = path.resolve(__dirname, '../..');
const ctx = vm.createContext({});
for (const name of ['10_data.js', '12_network.js', '13_operations.js', '14_operations.js', '15_official.js', '62_services.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'parts', name), 'utf8').replace(/^import .*$/mg, ''), ctx);
}
const run = code => vm.runInContext(code, ctx);
const plain = value => JSON.parse(JSON.stringify(value));
let pass = 0;
function test(name, fn) { fn(); pass++; console.log('PASS ' + name); }
const groups = plain(run('linePickerGroups(ROUTES, LINES)'));
const routes = plain(run('ROUTES'));
const lines = plain(run('LINES'));
const original = run('JSON.stringify({ routes: ROUTES, lines: LINES })');
test('First level contains exactly 21 canonical lines, in numeric order', () => {
  assert.deepEqual(groups.map(g => g.key), Array.from({ length: 18 }, (_, i) => String(i + 1)).concat(['41', '51', 'CF']));
  assert.equal(new Set(groups.map(g => g.routeIdx)).size, 21);
  for (const g of groups) assert.equal(routes[g.routeIdx].id, 'full' + g.key);
});
test('Every existing route is retained once in the secondary page, including shared-track practice', () => {
  const indices = groups.flatMap(g => g.routeIndices);
  assert.equal(routes.length, 39);
  assert.equal(indices.length, 39);
  assert.deepEqual(indices.slice().sort((a, b) => a - b), routes.map((_, i) => i));
  assert(groups.find(g => g.key === '3').routeIndices.some(i => routes[i].id === 'l34'));
  assert(groups.find(g => g.key === '5').routeIndices.some(i => routes[i].id === 'br5'));
});
test('All21 numeric operation profiles match speeds and contain no reference-image payload', () => {
  const data = plain(run('OPERATION_TIMES'));
  assert.equal(Object.keys(data).length, 21);
  assert(!fs.readFileSync(path.join(root, 'parts/13_operations.js'), 'utf8').includes('base64'));
  for (const g of groups) {
    const wanted = g.key === 'CF' ? 431 : g.key === '51' ? 160 : g.key === '16' ? 120 : ['11', '17'].includes(g.key) ? 100 : 80;
    assert.equal(data[g.key].vmax, wanted);
    assert.equal(lines[routes[g.routeIdx].line].vmax, wanted);
    const eff = plain(run("(() => { const d = ROUTES.find(r => r.id === 'full" + g.key + "'); return buildEffectiveRouteDef(d, LINES[d.line], 'std', false, LINES); })()"));
    assert(eff.def.operating && eff.def.operating.first < eff.def.operating.last);
    assert(eff.def.operating.headways.periods.every(p => p.days.length > 0));
  }
  assert.equal(run('CONSIST_FAMILIES.Maglev.vmax'), 431);
});
for (const variant of ['std', 'main_fx']) for (const reverse of [false, true]) {
  test(`Line 5 ${variant}/${reverse ? 'reverse' : 'forward'} follows the main line without a branch detour`, () => {
    const eff = plain(run(`(() => { const d = ROUTES.find(r => r.id === 'full5'); return buildEffectiveRouteDef(d, LINES[d.line], '${variant}', ${reverse}, LINES); })()`));
    const names = eff.line.stations.map(s => s.zh);
    assert.equal(names.length, 15);
    assert.equal(names[0], reverse ? '莘庄' : '奉贤新城');
    assert.equal(names.at(-1), reverse ? '奉贤新城' : '莘庄');
    for (const station of ['金平路', '华宁路', '文井路', '闵行开发区']) assert(!names.includes(station));
    assert.equal(eff.def.officialRunTimes.length, 14);
    assert(eff.def.officialRunTimes.every(t => Number.isFinite(t) && t >= 30 && t <= 600));
  });
}
test('Main-line run times follow the supplied source station pairs in both directions', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'official/fltime_5.json'), 'utf8'));
  const a = raw.filter(r => r.description === '往莘庄' && !['闵行开发区', '文井路', '华宁路', '金平路'].includes(r.name)).reverse();
  const sec = text => { const p = text.split(':').map(Number); return p[0] * 3600 + p[1] * 60; };
  const expected = a.slice(1).map((r, i) => sec(r.last_time) - sec(a[i].last_time) - 28);
  assert.deepEqual(plain(run("OPERATION_RUN_TIMES['full5:std']")), expected);
  const reverseRows = raw.filter(r => r.description === '往奉贤新城');
  const reverseExpected = reverseRows.slice(1).map((r, i) => sec(r.last_time) - sec(reverseRows[i].last_time) - 28);
  assert.deepEqual(plain(run("OPERATION_RUN_TIMES['full5:std:reverse']")), reverseExpected);
  const effective = plain(run("(() => { const d = ROUTES.find(r => r.id === 'full5'); return buildEffectiveRouteDef(d, LINES[d.line], 'std', true, LINES); })()"));
  assert.deepEqual(effective.def.officialRunTimes, reverseExpected);
});
test('Branch, short-turn, express and reverse identities still resolve without modifying source data', () => {
  for (const d of routes) {
    const variants = plain(run(`routeVariantsFor(ROUTES.find(r => r.id === '${d.id}'))`));
    for (const v of variants) for (const reverse of [false, true]) {
      const result = plain(run(`(() => { const d = ROUTES.find(r => r.id === '${d.id}'); return buildEffectiveRouteDef(d, LINES[d.line], '${v.id}', ${reverse}, LINES); })()`));
      assert(result.line.stations.length >= 2);
      assert.equal(result.def.serviceVariantId, v.id);
      if (v.stopPlan) assert.deepEqual(result.def.stopPlan, v.stopPlan);
    }
  }
  assert.equal(run('JSON.stringify({ routes: ROUTES, lines: LINES })'), original);
});
test('Reference hashes and numeric generated data reproduce', () => assert.equal(checkOperations(), true));

const opFor = (id, reverse = false, weekday = 1, variant = 'std') => plain(run("(() => { const d = Object.assign({}, ROUTES.find(r => r.id === '" + id + "'), {operationWeekday:" + weekday + "}); return buildEffectiveRouteDef(d, LINES[d.line], '" + variant + "', " + reverse + ", LINES).def.operating; })()"));
const O = require('../../parts/14_operations');
const TT = require('../../parts/57_timetable');
test('First and last departures are direction-specific, rather than terminal arrival times', () => {
  assert.deepEqual([opFor('full2').first,opFor('full2').last], [19500,79020]);
  assert.deepEqual([opFor('full2',true).first,opFor('full2',true).last], [21600,81000]);
  assert.deepEqual([opFor('full51').first,opFor('full51').last], [21600,80100]);
  assert.deepEqual([opFor('full51',true).first,opFor('full51',true).last], [20700,79200]);
  assert.deepEqual([opFor('fullCF').first,opFor('fullCF').last], [24300,78000]);
  assert.deepEqual([opFor('fullCF',true).first,opFor('fullCF',true).last], [25320,78120]);
});
test('Weekday, Friday, weekend, direction and branch headways follow the given time bands', () => {
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full1')),150);
  assert.equal(O.operatingHeadwayAt(16*3600,opFor('full1')),300);
  assert.equal(O.operatingHeadwayAt(16*3600,opFor('full1',false,5)),180);
  assert.equal(O.operatingHeadwayAt(12*3600,opFor('full1',false,6)),240);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full3')),400);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full3',true)),240);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full5')),225);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('br5')),450);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full17')),360);
  assert.equal(O.operatingHeadwayAt(8*3600,opFor('full51')),900);
  assert.equal(O.operatingHeadwayAt(6*3600+45*60,opFor('fullCF')),900);
  assert.equal(O.operatingHeadwayAt(7*3600,opFor('fullCF')),1200);
});
test('Friday extension crosses midnight correctly and out-of-hours starts wait for first service', () => {
  const friday=opFor('full1',false,5);
  assert.equal(friday.last,86400);
  assert.equal(O.operatingNextStart(4*3600,opFor('full51')),21600);
  assert.equal(O.operatingNextStart(23*3600,opFor('full51')),86400+21600);
  assert.deepEqual(O.operatingWindowAt(86400,friday),{first:19800,last:86400});
});
test('The timetable uses actual headways and cannot generate origin departures outside the window', () => {
  const op=opFor('full51'),stations=[{stopS:0},{stopS:1000}];
  const table=TT.ttBuildTimetable(stations,{fromSec:0,toSec:86400,serviceWindow:{first:op.first,last:op.last},headwayResolver:t=>O.operatingHeadwayAt(t,op)});
  assert(table.services.length>50);
  assert(table.services.every(s=>s.startSec>=21600 && s.startSec<=80100));
  assert(table.services.slice(1).every((s,i)=>s.startSec-table.services[i].startSec===900));
});
test('Line11 standard follows Disney to Jiading North; Huaqiao service starts at Luoshan Road', () => {
  for(const [variant,first,last] of [['std','迪士尼','嘉定北'],['huaqiao','罗山路','花桥']]) {
    const eff=plain(run("(() => {const d=ROUTES.find(r=>r.id==='full11');return buildEffectiveRouteDef(d,LINES[d.line],'"+variant+"',false,LINES);})()"));
    assert.equal(eff.line.stations[0].zh,first);assert.equal(eff.line.stations.at(-1).zh,last);
  }
});
test('Line16 express uses only listed six-stop departures and arrives at07:46 after07:00', () => {
  const eff=plain(run("(() => {const d=ROUTES.find(r=>r.id==='full16');return buildEffectiveRouteDef(d,LINES[d.line],'express',false,LINES);})()"));
  const op=eff.def.operating;
  assert.equal(O.operatingNextStart(8*3600,op),10*3600);
  assert(!op.departures.includes(7*3600+30*60));
  const stations=eff.line.stations.map((s,i)=>({stopS:i*1000,served:eff.def.stopPlan.includes(i)}));
  const service=TT.ttComputeService(stations,{startSec:7*3600,dwell:26,runTimes:eff.def.officialRunTimes});
  assert.deepEqual(service.stops.map(s=>s.idx),[0,2,6,8,11,12]);
  assert.equal(service.stops.at(-1).arr,7*3600+46*60);
  const table=TT.ttBuildTimetable(stations,{fromSec:6*3600,toSec:22*3600,departures:op.departures});
  assert.deepEqual(table.services.map(s=>s.startSec),op.departures);
});
console.log(JSON.stringify({ passed: true, pass, fail: 0, lineCount: groups.length, retainedRoutes: routes.length }));


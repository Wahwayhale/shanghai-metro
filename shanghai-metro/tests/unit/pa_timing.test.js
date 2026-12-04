/* Arrival timing uses the real driver/passenger state machines and L9 manifest. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { paPickClip } = require('../../parts/61_pa_manifest.js');
const { paArrivalLeadDistance } = require('../../parts/59_audio_synth.js');
const source = name => fs.readFileSync(path.resolve(__dirname, '../../parts', name), 'utf8');
const driverSource = source('72_physics.js'), passengerSource = source('73_flow.js');
let pass = 0;
const failed = [];
function test(name, run) {
  try { run(); pass++; } catch (error) { failed.push({ name, error: error.message }); }
}
function fixture(dir = 1, targetIdx = 2) {
  const calls = [];
  const stations = ['上海松江站', '醉白池', '松江体育中心', '曹路'].map((zh, index) =>
    ({ zh, index, stopS: index * 1000, schArr: 30000, schDep: 30030 }));
  const G = { s: 0, v: 0, targetIdx, stopState: 'run', announced: {}, depFromS: -5000 * dir,
    doorAt: {}, results: [], clock: 30000, penalties: 0, hudMinimal: true,
    walk: { active: false }, destZh: stations[dir > 0 ? 3 : 0].zh };
  const context = vm.createContext({ G, path: { stations }, train: { dir }, line: { badge: '9' },
    routeDef: {}, playerTrainLen: () => 140, paPickClip, paArrivalLeadDistance,
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    isLastServed: i => i === (dir > 0 ? 3 : 0),
    toast: () => {}, playerCabToast: () => {},
    AUDIO: { playStationPA: (kind, st, opts) => calls.push({ kind, station: st.zh, opts }),
      windGust() {}, chime() {}, hiss() {}, beep() {} } });
  vm.runInContext(driverSource + '\n' + passengerSource, context);
  const stopS = stations[targetIdx].stopS - (dir < 0 ? 140 : 0);
  const position = (distance, speed) => { G.s = stopS - distance * dir; G.v = speed; };
  const ai = { dir, idx: targetIdx, s: stopS, v: 0, state: 'run', destZh: G.destZh,
    gapToStop: () => (stopS - ai.s) * dir };
  const pa = { announced: {}, depS: -5000 * dir, lastDoorPhase: null, lastDir: dir, boardedAtIdx: null };
  return { G, ai, pa, calls, context, position,
    driver(distance, speed, audible = true) {
      position(distance, speed);
      context.stepPhysicsStationAndPa(stations[targetIdx], dir, audible);
    },
    passenger(distance, speed) {
      ai.s = stopS - distance * dir; ai.v = speed;
      G.walk = { active: true, inTrain: { aiRef: ai, pa } };
      context.updateRiddenAiPa();
    },
    arrivals: () => calls.filter(call => call.kind === 'arr') };
}
for (const dir of [1, -1]) {
  for (const mode of ['driver', 'passenger']) {
    const prefix = `${mode} dir=${dir}`;
    for (const speed of [0, 0.1, 1, 3, 10, 22]) {
      test(`${prefix} no arrival 160m away at ${speed}m/s`, () => {
        const f = fixture(dir); f[mode](160, speed);
        assert.equal(f.arrivals().length, 0);
      });
    }
    test(`${prefix} signal wait and crawl do not consume arrival`, () => {
      const f = fixture(dir);
      f[mode](160, 0); f[mode](140, 1); f[mode](100, 2); f[mode](80, 1);
      assert.equal(f.arrivals().length, 0);
      f[mode](20, 6); f[mode](18, 5);
      assert.equal(f.arrivals().length, 1);
      assert.equal(f.arrivals()[0].station, '松江体育中心');
    });
    test(`${prefix} recomputes after slowing inside approach`, () => {
      const f = fixture(dir); f[mode](180, 20); f[mode](90, 1);
      assert.equal(f.arrivals().length, 0);
      f[mode](4, 1); assert.equal(f.arrivals().length, 1);
    });
    test(`${prefix} real stop fallback announces once`, () => {
      const f = fixture(dir); f[mode](40, 0);
      assert.equal(f.arrivals().length, 0);
      if (mode === 'driver') { f.driver(0, 0); f.driver(0, 0); }
      else { f.ai.state = 'dwell'; f.passenger(0, 0); f.passenger(0, 0); }
      assert.equal(f.arrivals().length, 1);
    });
    test(`${prefix} terminal and old cached lead stay near station`, () => {
      const idx = dir > 0 ? 3 : 0, f = fixture(dir, idx);
      f.G.announced['arrLead' + idx] = 260;
      f.pa.announced['arrLead:' + dir + ':' + idx] = 260;
      f[mode](120, 1); assert.equal(f.arrivals().length, 0);
      f[mode](15, 5); assert.equal(f.arrivals().length, 1);
      assert.equal(f.arrivals()[0].opts.isTerm, true);
    });
  }
  test(`driver dir=${dir} reversing away does not announce arrival`, () => {
    const f = fixture(dir); f.driver(60, -2); assert.equal(f.arrivals().length, 0);
  });
  test(`driver dir=${dir} background train remains silent`, () => {
    const f = fixture(dir); f.G.walk = { active: true }; f.driver(20, 6, false);
    assert.equal(f.calls.length, 0);
  });
  test(`passenger dir=${dir} skipped stop stays silent`, () => {
    const f = fixture(dir); f.ai.skip = true; f.passenger(20, 6);
    assert.equal(f.arrivals().length, 0);
  });
}
test('pure timing invalid inputs, speed scaling, clip duration and 100m cap', () => {
  assert.equal(typeof paArrivalLeadDistance, 'function');
  for (const speed of [NaN, Infinity, -Infinity, -1, 0, 0.5]) assert.equal(paArrivalLeadDistance(speed, 18), 0);
  assert.equal(paArrivalLeadDistance(1, 18), 8);
  assert.equal(paArrivalLeadDistance(10, 5), 40);
  assert.equal(paArrivalLeadDistance(10, 18), 80);
  assert.equal(paArrivalLeadDistance(30, 60), 100);
  for (const duration of [undefined, NaN, Infinity, 0, -2]) assert.equal(paArrivalLeadDistance(10, duration), 80);
});
console.log(JSON.stringify({ passed: failed.length === 0, pass, fail: failed.length, failed }, null, 2));
process.exitCode = failed.length ? 1 : 0;

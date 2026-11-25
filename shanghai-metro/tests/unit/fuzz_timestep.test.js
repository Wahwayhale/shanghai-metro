/* ------------------------------------------------------------------
   变步长数值收敛与门控联锁 Fuzz 单测（Phase 7.3）
   验证 1/120 基线与 16.67ms / 6.94ms / 33.3ms 及 5..58ms 抖动下：
   1. 按引擎固定子步细分规则推进后，到站时刻误差 < 0.05 s
   2. 停车标对位误差 < 0.01 m，全程无 NaN
   3. AI 停站开/关/锁门全流程 0 死锁
   ------------------------------------------------------------------ */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { driveResponse, accelFromTraction, integrateSpeed } = require(path.resolve(__dirname, '..', '..', 'parts', '58_dynamics.js'));
const { computeAtpEnvelope } = require(path.resolve(__dirname, '..', '..', 'parts', '49_cbtc.js'));
const { aiUpdate } = require(path.resolve(__dirname, '..', '..', 'parts', '54_aibody.js'));

// 核对 70_core.js advanceSimulation 保持至少 120Hz 子步细分上限
const coreSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'parts', '70_core.js'), 'utf8');
assert(/Math\.ceil\(Math\.max\(0,\s*seconds\)\s*\*\s*120\)/.test(coreSrc), 'advanceSimulation 应保持 120Hz 固定子步细分上限');

const ROUTE = {
  vmax: 80,
  N: 300,
  ds: 10,
  LIM: new Float32Array(301).fill(80),
  stations: [{ stopS: 0 }, { stopS: 1200 }, { stopS: 2500 }],
  speedLimit: () => 80,
  atpLimit: () => 80,
  gradeAt: s => (s > 300 && s < 700 ? 0.015 : 0),
  tunnelAt: s => s > 600 && s < 1000,
  curveAt: () => 0
};

function runPlayerRun(frameDtGen) {
  let t = 0, s = 0, v = 0, traction = 0, brake = 0, frame = 0;
  const targetStop = 1200;
  while (t < 180) {
    const frameDt = frameDtGen(frame++);
    const steps = Math.max(1, Math.ceil(frameDt * 120));
    const dt = frameDt / steps;
    for (let k = 0; k < steps; k++) {
      const rem = Math.max(0, targetStop - s);
      const vPerm = Math.min(80 / 3.6, Math.sqrt(2 * 0.85 * rem));
      const dv = vPerm - v;
      const cmd = dv > 0.12 && rem > 1.5
        ? { traction: Math.min(1, dv * 0.45), brake: 0 }
        : dv < -0.05 || rem <= 1.5
          ? { traction: 0, brake: Math.min(1, Math.max(0.25, (-dv) * 0.75)) }
          : { traction: 0, brake: 0 };
      const sm = driveResponse({ traction, brake }, cmd, dt, {});
      traction = sm.traction; brake = sm.brake;
      const env = computeAtpEnvelope({ s, v, dir: 1, trainLen: 138, route: ROUTE, sigMode: 'cbtc', controlMode: 'SM', nextSignalDist: 900, nextSignalAspect: 2 });
      const res = accelFromTraction({ v, traction, brake: env.atpBrake ? 1 : brake, inTunnel: ROUTE.tunnelAt(s), grade: ROUTE.gradeAt(s) });
      v = integrateSpeed({ v, a: res.a, dt, brake, holdingBrake: rem < 1.5 && v < 0.3, dir: 1 });
      assert(Number.isFinite(v) && Number.isFinite(s) && Number.isFinite(res.a), 'Physics NaN');
      s += v * dt;
      t += dt;
      if (rem < 1.5 && v === 0) return { arrivalT: t, stopS: s };
    }
  }
  throw new Error('Did not arrive within horizon: s=' + s + ', v=' + v);
}

function lcg(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

const baseline = runPlayerRun(() => 1 / 120);
const profiles = [
  ['16.67ms', () => 0.01667],
  ['6.94ms', () => 0.00694],
  ['33.3ms', () => 0.0333],
  ['jitter_5_58ms', (() => { const r = lcg(20261124); return () => 0.005 + r() * 0.053; })()]
];

const results = { baseline: { arrivalT: +baseline.arrivalT.toFixed(4), stopS: +baseline.stopS.toFixed(5) } };
for (const [label, gen] of profiles) {
  const cur = runPlayerRun(gen);
  const dtArr = Math.abs(cur.arrivalT - baseline.arrivalT);
  const dsStop = Math.abs(cur.stopS - baseline.stopS);
  results[label] = { arrivalT: +cur.arrivalT.toFixed(4), stopS: +cur.stopS.toFixed(5), dtArr: +dtArr.toFixed(5), dsStop: +dsStop.toFixed(5) };
  assert(dtArr < 0.05, `${label} 到站时间偏差 ${dtArr.toFixed(4)}s 超过 0.05s`);
  assert(dsStop < 0.01, `${label} 停车位置偏差 ${dsStop.toFixed(4)}m 超过 0.01m`);
}

// 验证 AI 列车在 33.3ms 与抖动步长下的发车/停站/开关门状态机零死锁
function runAiDoorCycle(dtGen) {
  const ai = {
    path: {
      length: 3000, vmax: 80, stations: ROUTE.stations,
      speedLimit: () => 80,
      atpLimit: () => 80,
      signalAspect: () => ({ sig: 2, dist: 900 }),
      blockStopFor: () => null,
      blockSignalBefore: () => null
    },
    dir: 1, s: 1196, v: 2, idx: 1, len: 138, state: 'run',
    dwellT: 0, dwellNeed: 12, doorT: 0, doorPhase: null, doorPhaseT: 0,
    stops: true, skip: false, dead: false, clockSec: 3600, service: null,
    phase: 0, seed: 3, vmax: 80, vmaxMs: 80 / 3.6, lateral: 5.72, carNo: '0214', cars: 6, holdT: 0,
    nearestStationIdx() {
      let bi = 0, bd = Infinity;
      this.path.stations.forEach((st, i) => {
        const d = Math.abs(st.stopS - this.s);
        if (d < bd) { bd = d; bi = i; }
      });
      return bi;
    },
    gapToStop(idx) {
      const st = this.path.stations[idx];
      if (!st) return 0;
      return this.dir > 0 ? st.stopS - this.s : this.s - st.stopS;
    }
  };
  ai.stopPosOf = st => st.stopS;
  ai.nextServedIdx = from => from;
  ai.usesSidingAt = () => false;
  let arrived = false, departed = false, closes = 0, locks = 0, frame = 0, t = 0;
  while (t < 180) {
    const dt = dtGen(frame++);
    const steps = Math.max(1, Math.ceil(dt * 120));
    const sub = dt / steps;
    for (let k = 0; k < steps; k++) {
      ai.clockSec += sub;
      t += sub;
      const r = aiUpdate(ai, sub, null, { departureAllowed: true });
      if (r.events.includes('station:dwell')) arrived = true;
      if (r.events.includes('doors:closing')) closes++;
      if (r.events.includes('doors:locked')) locks++;
      if (r.events.includes('station:depart')) { departed = true; break; }
    }
    if (departed) break;
  }
  assert(arrived && departed && closes >= 1 && locks >= 1, 'AI门控状态机死锁: ' + JSON.stringify({ arrived, departed, closes, locks }));
  return { arrived, departed, closes, locks, idx: ai.idx };
}

const aiJitter = lcg(998877);
const door120 = runAiDoorCycle(() => 1 / 120);
const doorJitter = runAiDoorCycle(() => 0.005 + aiJitter() * 0.053);

console.log(JSON.stringify({ passed: true, convergence: results, door120, doorJitter }, null, 1));

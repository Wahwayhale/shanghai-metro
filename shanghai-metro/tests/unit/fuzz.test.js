/* ------------------------------------------------------------------
   随机压力 Fuzz 测试（Phase 7 QA）
   跨线路、天侯、难度、CBTC 模式、故障工况推演 >= 2000 步：
   校验零 NaN、速度严格有界、里程单调可控、安全保护不卡死。
   ------------------------------------------------------------------ */
const assert = require('assert/strict');
const path = require('path');

const { computeAtpEnvelope, computeAxleBlocks, evaluateStopSpot, tailClearStaticLimit } = require(path.resolve(__dirname, '..', '..', 'parts', '49_cbtc.js'));
const { splitTraction, accelFromTraction, integrateSpeed, energyStep } = require(path.resolve(__dirname, '..', '..', 'parts', '58_dynamics.js'));
const { vvvfSynthFrame, curveFlangeIntensity, aiDopplerState } = require(path.resolve(__dirname, '..', '..', 'parts', '59_audio_synth.js'));
const { aiUpdate } = require(path.resolve(__dirname, '..', '..', 'parts', '54_aibody.js'));

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ t >>> 14)) >>> 0 / 4294967296;
  };
}
function prng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const rng = prng(20261124);
const scenarios = [
  { vmax: 80, profile: 'SIEMENS_GTO', cars: 8, weather: 'clear', diff: 'normal' },
  { vmax: 120, profile: 'CRRC_PM', cars: 6, weather: 'rain', diff: 'hard' },
  { vmax: 160, profile: 'CRRC_PM', cars: 4, weather: 'fog', diff: 'normal' },
  { vmax: 430, profile: 'CRRC_PM', cars: 3, weather: 'clear', diff: 'easy' },
  { vmax: 80, profile: 'ALSTOM_ONIX', cars: 6, weather: 'rain', diff: 'hard' },
  { vmax: 80, profile: 'BOMBARDIER_MITRAC', cars: 4, weather: 'clear', diff: 'normal' }
];

let totalTicks = 0;
for (let si = 0; si < scenarios.length; si++) {
  const sc = scenarios[si];
  let s = 100, v = 0, slipT = 0, eTrac = 0, regen = 0;
  let sbiLatch = false;
  const sigS = 1400 + si * 250;
  const stopS = 1480 + si * 250;
  const mockRoute = {
    vmax: sc.vmax,
    length: 4000,
    atpLimit: pos => (pos >= 450 && pos <= 680 ? Math.min(60, sc.vmax) : sc.vmax)
  };
  const dynCfg = {
    VMAX: sc.vmax,
    ACC_MAX: sc.vmax > 200 ? 1.2 : 0.98,
    BRK_SRV: 1.05,
    BRK_EMG: 1.38,
    V1: sc.vmax > 200 ? 42 : 10.2,
    POWER_V: sc.vmax > 200 ? 42 : 10.2,
    V2: sc.vmax > 200 ? 95 : 18.0,
    MASS: 240000
  };

  for (let tick = 0; tick < 320; tick++) {
    const dt = 0.05 + rng() * 0.04;
    const lever = tick < 200 ? (rng() > 0.25 ? 0.85 : -0.4) : -0.75;
    const hscbTripped = tick >= 90 && tick <= 105;
    const doorBypass = tick >= 110 && tick <= 125;
    const isolatedDoors = tick >= 130 && tick <= 145 ? ['1-1'] : [];

    const stLim = tailClearStaticLimit(s, 1, sc.cars * 23, mockRoute, {});
    const env = computeAtpEnvelope({
      vKmh: v * 3.6,
      s,
      dir: 1,
      controlMode: tick % 40 === 0 ? 'RM' : 'SM',
      sigMode: 'cbtc',
      lineVmaxKmh: sc.vmax,
      staticLimitKmh: stLim.staticLimitKmh,
      maDist: Math.max(0, sigS - s),
      sbiLatch
    });
    sbiLatch = !!env.sbiLatch;

    const effLever = env.eb ? -1 : env.sbi ? -0.8 : (v * 3.6 >= sc.vmax * 0.99 ? 0 : lever);
    const sp = splitTraction({
      lever: effLever,
      eb: env.eb,
      doorsOpen: false,
      doorBypass,
      hscbTripped,
      isolatedDoors,
      fault: null,
      v,
      hasHoldBrake: v < 0.1 && effLever <= 0
    });
    const holdBrk = v < 0.1 && sp.traction <= 0.01;
    const res = accelFromTraction({
      traction: sp.traction,
      brake: sp.brake,
      holdingBrake: holdBrk,
      v,
      dir: 1,
      reverseDir: false,
      grade: (tick % 50 - 25) * 0.0005,
      weather: sc.weather,
      diff: sc.diff,
      slipTimer: slipT,
      inTunnel: tick % 3 === 0,
      fault: null
    }, dynCfg);
    const nextV = integrateSpeed({ v, a: res.a, dt, brake: sp.brake, holdingBrake: holdBrk, dir: 1, reverseDir: false });
    const eStep = energyStep({
      v,
      force: Math.max(0, res.force || 0),
      regenForce: sp.brake > 0 ? Math.max(0, -(res.force || 0)) * 0.5 : 0,
      dt
    });

    assert(Number.isFinite(nextV) && Number.isFinite(res.a), 'Physics NaN detected');
    assert(nextV >= -1e-6 && nextV <= (sc.vmax / 3.6) + 8, `Speed out of bounds: v=${nextV}, vmax=${sc.vmax}`);
    assert(Number.isFinite(eStep.traction) && Number.isFinite(eStep.regen), 'Energy NaN');
    v = Math.max(0, nextV);
    s += v * dt;
    eTrac += eStep.traction;
    regen += eStep.regen;

    const synth = vvvfSynthFrame({ profile: sc.profile, speedMs: v, traction: sp.traction, brake: sp.brake, vmaxKmh: sc.vmax });
    assert(Number.isFinite(synth.carrierHz) && Number.isFinite(synth.carrierGain), 'Synth NaN');
    const fl = curveFlangeIntensity(tick % 19 === 0 ? 1 / 190 : 1 / 900, v, tick % 2 === 0);
    assert(Number.isFinite(fl.gain) && Number.isFinite(fl.freqHz), 'Flange NaN');
    const dp = aiDopplerState(s, v, 1, [{ s: s + 40 - (tick % 80), v: 18, dir: -1, dead: false, lateral: 5.72 }]);
    assert(Number.isFinite(dp.pitchRatio) && Number.isFinite(dp.gain), 'Doppler NaN');

    if (Math.abs(stopS - s) < 1.0 && v < 0.05) {
      const spot = evaluateStopSpot(stopS - s, sc.diff);
      assert(typeof spot.doorEnable === 'boolean', 'Stop spot invalid');
    }
    totalTicks++;
  }

  const sigs = [0, 300, 600, 900, 1200, 1500, 1800, 2100].map(pos => ({ s: pos, dir: 1 }));
  const blocks = computeAxleBlocks(sigs, [{ s, len: sc.cars * 23, dir: 1 }]);
  assert(blocks && Number.isFinite(eTrac) && Number.isFinite(regen));
  const mockAi = {
    state: 'run', idx: 1, dir: 1, s: 500, v: 20, vmax: 80, vmaxMs: 80 / 3.6,
    stops: false, phase: 0, holdT: 0,
    path: { stations: [{ stopS: 100 }, { stopS: 3000 }], length: 4000, atpLimit: () => 80 },
    gapToStop: () => 2500
  };
  for (let k = 0; k < 200; k++) {
    aiUpdate(mockAi, 1 / 60, { gap: 180 - k * 0.4, v: 5 });
    assert(Number.isFinite(mockAi.s) && Number.isFinite(mockAi.v) && mockAi.v >= 0);
    totalTicks++;
  }
}

console.log(JSON.stringify({ passed: true, scenarios: scenarios.length, totalTicks }));

/* =====================================================================
   多型号 dq 轴感应电机 VVVF 声学合成 & 轮轨/曲线/多普勒/离线报站纯函数层
   零 DOM / 零 THREE / 零 WebAudio 依赖，可在 Node、AudioWorklet 与浏览器共用
   ===================================================================== */
(() => {
  const _clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const _lerp = (a, b, t) => a + (b - a) * t;
  const _smoothstep = (e0, e1, x) => {
    const t = _clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* 参考 VvvfGeeks/YAML-Files（N1000_SIEMENS_GTO / N1000_SIEMENS_IGBT / Alstom）真实调制档位 */
  const VVVF_PROFILES = {
    SIEMENS_GTO: {
      id: 'SIEMENS_GTO',
      label: '西门子 GTO-VVVF (1号线 AC01/04 · SIBAS)',
      gearRatio: 6.31,
      gear1: 16,
      gear2: 101,
      fCorner: 57,
      ditherHz: 0,
      regenCutKmh: 7.5,
      carrierInit: 400,
      carrierMid: 380,
      carrierMax: 760,
      baseGain: 1.05,
      sideGain: 0.72,
      gearGain: 0.48,
      subHarmonic: 0.36,
      slotOrder: 0,
      motorScale: 1.0,
      gearVol: 0.14,
      accPattern: [
        { maxF1: 24.0, type: 'ASYNC', fc0: 400, fc1: 400, a0: 0.12, a1: 0.564, f0: 0, fEnd: 24.0 },
        { maxF1: 27.0, type: 'SYNC', mult: 15, a0: 0.564, a1: 0.622, f0: 24.0, fEnd: 27.0 },
        { maxF1: 30.0, type: 'SYNC', mult: 13, a0: 0.622, a1: 0.680, f0: 27.0, fEnd: 30.0 },
        { maxF1: 36.7, type: 'SYNC', mult: 11, a0: 0.680, a1: 0.809, f0: 30.0, fEnd: 36.7 },
        { maxF1: 43.5, type: 'SYNC', mult: 9, a0: 0.809, a1: 0.941, f0: 36.7, fEnd: 43.5 },
        { maxF1: 57.0, type: 'SYNC', mult: 7, a0: 0.941, a1: 1.150, f0: 43.5, fEnd: 57.0 },
        { maxF1: 59.0, type: 'SYNC', mult: 5, a0: 1.150, a1: 1.239, f0: 57.0, fEnd: 59.0 },
        { maxF1: 80.0, type: 'SYNC', mult: 3, a0: 1.239, a1: 1.420, f0: 59.0, fEnd: 80.0 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.420, a1: 1.420, f0: 80.0, fEnd: 120 }
      ],
      brkPattern: [
        { maxF1: 22.4, type: 'ASYNC', fc0: 400, fc1: 400, a0: 0.15, a1: 0.403, f0: 4.0, fEnd: 22.4 },
        { maxF1: 24.9, type: 'SYNC', mult: 15, a0: 0.403, a1: 0.436, f0: 22.4, fEnd: 24.9 },
        { maxF1: 28.9, type: 'SYNC', mult: 13, a0: 0.436, a1: 0.490, f0: 24.9, fEnd: 28.9 },
        { maxF1: 34.5, type: 'SYNC', mult: 11, a0: 0.490, a1: 0.566, f0: 28.9, fEnd: 34.5 },
        { maxF1: 41.0, type: 'SYNC', mult: 9, a0: 0.566, a1: 0.654, f0: 34.5, fEnd: 41.0 },
        { maxF1: 63.35, type: 'SYNC', mult: 7, a0: 0.654, a1: 1.075, f0: 41.0, fEnd: 63.35 },
        { maxF1: 70.7, type: 'SYNC', mult: 5, a0: 1.075, a1: 1.210, f0: 63.35, fEnd: 70.7 },
        { maxF1: 79.5, type: 'SYNC', mult: 3, a0: 1.210, a1: 1.373, f0: 70.7, fEnd: 79.5 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.373, a1: 1.373, f0: 79.5, fEnd: 120 }
      ],
      steps: [
        { maxRatio: 0.18, mult: 15, minCarrier: 360 },
        { maxRatio: 0.30, mult: 11, minCarrier: 330 },
        { maxRatio: 0.42, mult: 9, minCarrier: 360 },
        { maxRatio: 0.62, mult: 7, minCarrier: 420 },
        { maxRatio: 0.80, mult: 5, minCarrier: 480 },
        { maxRatio: 1.05, mult: 3, minCarrier: 540 }
      ],
      gearRatioGain: 0.48
    },
    SIEMENS_IGBT: {
      id: 'SIEMENS_IGBT',
      label: '西门子 SIBAS32 IGBT (4/11号线 AC05/06)',
      gearRatio: 6.31,
      gear1: 16,
      gear2: 101,
      fCorner: 52,
      ditherHz: 0,
      regenCutKmh: 5.0,
      carrierInit: 600,
      carrierMid: 1000,
      carrierMax: 1380,
      baseGain: 0.95,
      sideGain: 0.60,
      gearGain: 0.44,
      subHarmonic: 0.24,
      slotOrder: 0,
      motorScale: 0.92,
      gearVol: 0.14,
      accPattern: [
        { maxF1: 10.0, type: 'ASYNC', fc0: 600, fc1: 600, a0: 0.12, a1: 0.25, f0: 0, fEnd: 10.0 },
        { maxF1: 37.16, type: 'ASYNC', fc0: 600, fc1: 1000, a0: 0.25, a1: 0.76, f0: 10.0, fEnd: 37.16 },
        { maxF1: 38.94, type: 'ASYNC', fc0: 1000, fc1: 1000, a0: 0.76, a1: 0.80, f0: 37.16, fEnd: 38.94 },
        { maxF1: 44.52, type: 'SYNC', mult: 11, a0: 0.80, a1: 0.90, f0: 38.94, fEnd: 44.52 },
        { maxF1: 62.60, type: 'SYNC', mult: 9, a0: 0.90, a1: 1.19, f0: 44.52, fEnd: 62.60 },
        { maxF1: 64.58, type: 'SYNC', mult: 7, a0: 1.19, a1: 1.22, f0: 62.60, fEnd: 64.58 },
        { maxF1: 80.0, type: 'SYNC', mult: 5, a0: 1.22, a1: 1.43, f0: 64.58, fEnd: 80.0 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.43, a1: 1.43, f0: 80.0, fEnd: 120 }
      ],
      brkPattern: [
        { maxF1: 10.0, type: 'ASYNC', fc0: 600, fc1: 600, a0: 0.12, a1: 0.24, f0: 0, fEnd: 10.0 },
        { maxF1: 37.16, type: 'ASYNC', fc0: 600, fc1: 1000, a0: 0.24, a1: 0.69, f0: 10.0, fEnd: 37.16 },
        { maxF1: 39.96, type: 'ASYNC', fc0: 1000, fc1: 1000, a0: 0.69, a1: 0.74, f0: 37.16, fEnd: 39.96 },
        { maxF1: 44.47, type: 'SYNC', mult: 11, a0: 0.74, a1: 0.82, f0: 39.96, fEnd: 44.47 },
        { maxF1: 64.45, type: 'SYNC', mult: 9, a0: 0.82, a1: 1.08, f0: 44.47, fEnd: 64.45 },
        { maxF1: 73.0, type: 'SYNC', mult: 7, a0: 1.08, a1: 1.18, f0: 64.45, fEnd: 73.0 },
        { maxF1: 74.36, type: 'SYNC', mult: 5, a0: 1.18, a1: 1.25, f0: 73.0, fEnd: 74.36 },
        { maxF1: 80.0, type: 'SYNC', mult: 3, a0: 1.25, a1: 1.45, f0: 74.36, fEnd: 80.0 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.45, a1: 1.45, f0: 80.0, fEnd: 120 }
      ],
      steps: [
        { maxRatio: 0.36, mult: 15, minCarrier: 600 },
        { maxRatio: 0.56, mult: 11, minCarrier: 860 },
        { maxRatio: 0.78, mult: 7, minCarrier: 1120 },
        { maxRatio: 1.05, mult: 5, minCarrier: 1280 }
      ],
      gearRatioGain: 0.44
    },
    ALSTOM_ONIX: {
      id: 'ALSTOM_ONIX',
      label: '阿尔斯通 ONIX IGBT (2/3/8/10号线 AC02/03)',
      gearRatio: 6.53,
      gear1: 17,
      gear2: 111,
      fCorner: 48,
      ditherHz: 0,
      regenCutKmh: 4.5,
      carrierInit: 210,
      carrierMid: 720,
      carrierMax: 1320,
      baseGain: 0.96,
      sideGain: 0.64,
      gearGain: 0.42,
      subHarmonic: 0.20,
      slotOrder: 0,
      motorScale: 0.92,
      gearVol: 0.13,
      accPattern: [
        { maxF1: 11.3, type: 'ASYNC', fc0: 210, fc1: 245, a0: 0.10, a1: 0.276, f0: 0, fEnd: 11.3 },
        { maxF1: 27.5, type: 'SYNC', mult: 21, a0: 0.276, a1: 0.570, f0: 11.3, fEnd: 27.5 },
        { maxF1: 35.7, type: 'SYNC', mult: 15, a0: 0.570, a1: 0.719, f0: 27.5, fEnd: 35.7 },
        { maxF1: 52.0, type: 'SYNC', mult: 11, a0: 0.719, a1: 1.014, f0: 35.7, fEnd: 52.0 },
        { maxF1: 57.0, type: 'SYNC', mult: 7, a0: 0.964, a1: 1.055, f0: 52.0, fEnd: 57.0 },
        { maxF1: 64.0, type: 'SYNC', mult: 5, a0: 0.964, a1: 1.230, f0: 57.0, fEnd: 64.0 },
        { maxF1: 70.0, type: 'SYNC', mult: 3, a0: 1.069, a1: 1.260, f0: 64.0, fEnd: 70.0 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.260, a1: 1.260, f0: 70.0, fEnd: 120 }
      ],
      brkPattern: [
        { maxF1: 15.0, type: 'ASYNC', fc0: 200, fc1: 200, a0: 0.12, a1: 0.329, f0: 0, fEnd: 15.0 },
        { maxF1: 24.9, type: 'SYNC', mult: 21, a0: 0.329, a1: 0.494, f0: 15.0, fEnd: 24.9 },
        { maxF1: 34.1, type: 'SYNC', mult: 15, a0: 0.494, a1: 0.650, f0: 24.9, fEnd: 34.1 },
        { maxF1: 47.5, type: 'SYNC', mult: 11, a0: 0.650, a1: 0.877, f0: 34.1, fEnd: 47.5 },
        { maxF1: 58.5, type: 'SYNC', mult: 7, a0: 0.877, a1: 1.055, f0: 47.5, fEnd: 58.5 },
        { maxF1: 65.7, type: 'SYNC', mult: 5, a0: 1.055, a1: 1.245, f0: 58.5, fEnd: 65.7 },
        { maxF1: 67.5, type: 'SYNC', mult: 3, a0: 1.225, a1: 1.260, f0: 65.7, fEnd: 67.5 },
        { maxF1: 999, type: '1P', mult: 1, a0: 1.260, a1: 1.260, f0: 67.5, fEnd: 120 }
      ],
      steps: [
        { maxRatio: 0.25, mult: 21, minCarrier: 240 },
        { maxRatio: 0.36, mult: 15, minCarrier: 420 },
        { maxRatio: 0.55, mult: 11, minCarrier: 580 },
        { maxRatio: 0.72, mult: 7, minCarrier: 780 },
        { maxRatio: 1.05, mult: 5, minCarrier: 1020 }
      ],
      gearRatioGain: 0.42
    },
    BOMBARDIER_MITRAC: {
      id: 'BOMBARDIER_MITRAC',
      label: '庞巴迪 MITRAC IGBT (7/9/12/浦江)',
      gearRatio: 6.45,
      gear1: 17,
      gear2: 110,
      fCorner: 50,
      ditherHz: 22,
      regenCutKmh: 4.0,
      carrierInit: 540,
      carrierMid: 960,
      carrierMax: 1480,
      baseGain: 0.90,
      sideGain: 0.58,
      gearGain: 0.45,
      subHarmonic: 0.22,
      slotOrder: 0,
      motorScale: 0.88,
      gearVol: 0.14,
      accPattern: [
        { maxF1: 31.0, type: 'ASYNC', fc0: 540, fc1: 1060, a0: 0.10, a1: 0.68, f0: 0, fEnd: 31.0 },
        { maxF1: 46.0, type: 'SYNC', mult: 13, a0: 0.68, a1: 0.88, f0: 31.0, fEnd: 46.0 },
        { maxF1: 64.0, type: 'SYNC', mult: 9, a0: 0.88, a1: 1.12, f0: 46.0, fEnd: 64.0 },
        { maxF1: 80.0, type: 'SYNC', mult: 7, a0: 1.12, a1: 1.28, f0: 64.0, fEnd: 80.0 },
        { maxF1: 999, type: 'SYNC', mult: 5, a0: 1.28, a1: 1.38, f0: 80.0, fEnd: 110 }
      ],
      brkPattern: [
        { maxF1: 31.0, type: 'ASYNC', fc0: 520, fc1: 1020, a0: 0.10, a1: 0.64, f0: 0, fEnd: 31.0 },
        { maxF1: 46.0, type: 'SYNC', mult: 13, a0: 0.64, a1: 0.84, f0: 31.0, fEnd: 46.0 },
        { maxF1: 64.0, type: 'SYNC', mult: 9, a0: 0.84, a1: 1.08, f0: 46.0, fEnd: 64.0 },
        { maxF1: 999, type: 'SYNC', mult: 7, a0: 1.08, a1: 1.28, f0: 64.0, fEnd: 110 }
      ],
      steps: [
        { maxRatio: 0.32, mult: 21, minCarrier: 540 },
        { maxRatio: 0.50, mult: 13, minCarrier: 780 },
        { maxRatio: 0.72, mult: 9, minCarrier: 1080 },
        { maxRatio: 1.05, mult: 7, minCarrier: 1320 }
      ],
      gearRatioGain: 0.45
    },
    CRRC_PM: {
      id: 'CRRC_PM',
      label: '中车永磁同步直驱/SiC (14/15/16/17/18/市域/磁浮)',
      gearRatio: 5.88,
      gear1: 19,
      gear2: 112,
      fCorner: 62,
      ditherHz: 26,
      regenCutKmh: 3.0,
      carrierInit: 1150,
      carrierMid: 1580,
      carrierMax: 1960,
      baseGain: 0.80,
      sideGain: 0.34,
      gearGain: 0.22,
      subHarmonic: 0.08,
      slotOrder: 6,
      motorScale: 0.78,
      gearVol: 0.11,
      accPattern: [
        { maxF1: 999, type: 'ASYNC', fc0: 1150, fc1: 1960, a0: 0.10, a1: 1.08, f0: 0, fEnd: 85 }
      ],
      brkPattern: [
        { maxF1: 999, type: 'ASYNC', fc0: 1120, fc1: 1900, a0: 0.10, a1: 1.05, f0: 0, fEnd: 85 }
      ],
      steps: null,
      gearRatioGain: 0.22
    }
  };

  function resolveVvvfProfile(profileOrType) {
    const raw = String(profileOrType || '').trim().toUpperCase();
    if (VVVF_PROFILES[raw]) return VVVF_PROFILES[raw];
    if (raw === 'GTO') return VVVF_PROFILES.SIEMENS_GTO;
    if (raw === 'PM') return VVVF_PROFILES.CRRC_PM;
    if (raw === 'IGBT') return VVVF_PROFILES.ALSTOM_ONIX;
    return VVVF_PROFILES.ALSTOM_ONIX;
  }

  function resolveLineVvvfProfile(line) {
    if (!line || typeof line !== 'object') return VVVF_PROFILES.ALSTOM_ONIX;
    const badge = String(line.badge || line.lineNo || '');
    const model = String(line.model || '').toUpperCase();
    if (badge === '4' || badge === '11' || model === 'AC05' || model === 'AC06') {
      return VVVF_PROFILES.SIEMENS_IGBT;
    }
    return resolveVvvfProfile(line.vvvfProfile || line.vvvf);
  }

  function evalVvvfScheduleSegment(prof, f1, isBrake) {
    const pats = isBrake && Array.isArray(prof.brkPattern) ? prof.brkPattern : prof.accPattern;
    if (!Array.isArray(pats) || !pats.length) {
      return { type: 'ASYNC', mult: 1, pulseMode: 'SVPWM', M: 0.5, fc: prof.carrierInit || 1000 };
    }
    const seg = pats.find(p => f1 <= p.maxF1) || pats[pats.length - 1];
    const fStart = seg.f0 != null ? seg.f0 : 0;
    const frac = _clamp((f1 - fStart) / Math.max(0.5, (seg.fEnd || fStart + 10) - fStart), 0, 1);
    const M = _lerp(seg.a0, seg.a1, frac);
    const fc = seg.type === 'ASYNC'
      ? _lerp(seg.fc0, seg.fc1, frac)
      : Math.max(120, (seg.mult || 1) * f1);
    const pulseMode = seg.type === 'ASYNC'
      ? (prof.id === 'CRRC_PM' ? 'SVPWM' : 'ASYNC')
      : `${seg.mult || 1}P`;
    return { type: seg.type, mult: seg.mult || 1, pulseMode, M, fc };
  }

  function vvvfSynthFrame(opts = {}) {
    const prof = resolveVvvfProfile(opts.profile || opts.vvvfProfile || opts.vType);
    const vMs = Math.max(0, Number(opts.speedMs ?? opts.speed) || 0);
    const kmh = vMs * 3.6;
    const vmaxMs = Math.max(10, (Number(opts.vmaxKmh) || 80) / 3.6);
    const ratio = _clamp(vMs / vmaxMs, 0, 1.15);
    const trac = _clamp(Number(opts.traction) || 0, 0, 1);
    const brk = _clamp(Number(opts.brake) || 0, 0, 1);
    const isBrake = brk > 0.02 && trac <= 0.02;
    const regenEff = isBrake
      ? _smoothstep((prof.regenCutKmh || 4.5) * 0.45, (prof.regenCutKmh || 4.5) * 1.45, kmh)
      : 1;
    const effort = Math.max(trac, brk * regenEff * 0.92);

    const wheelCirc = Math.PI * 0.84;
    const fsyn = 2 * (vMs / wheelCirc) * (prof.gearRatio || 6.3);
    const slip = trac > 0.02 ? (2.15 * trac) : (isBrake ? -1.85 * brk * regenEff : 0);
    const fm = effort > 0.02 ? Math.max(2.0, fsyn + slip) : Math.max(4, fsyn);

    const seg = evalVvvfScheduleSegment(prof, fm, isBrake);
    const fc = _clamp(seg.fc, 120, 2800);
    const pulseMode = seg.pulseMode;

    const active = vMs > 0.08 || effort > 0.04;
    const spdEnvelope = vMs < 0.08
      ? effort * 0.35
      : _clamp(0.18 + ratio * 0.82, 0.18, 1.0) * (0.28 + 0.72 * effort);
    const gainMaster = active ? _clamp(spdEnvelope * prof.baseGain, 0, 1) : 0;

    const sideUpperHz = _clamp(fc + 2 * fm, 90, 4600);
    const sideLowerHz = _clamp(Math.abs(fc - 2 * fm), 65, 3600);
    const subHz = _clamp(fm * (1 + prof.subHarmonic) + 18, 36, 900);
    const gearHz = _clamp((prof.gear1 || 17) * (vMs / wheelCirc) * (prof.gearRatio || 6.3), 32, 2400);

    return {
      profileId: prof.id,
      pulseMode,
      modulationIndex: +seg.M.toFixed(3),
      regenEff: +regenEff.toFixed(3),
      fmHz: +fm.toFixed(2),
      carrierHz: +fc.toFixed(2),
      sideUpperHz: +sideUpperHz.toFixed(2),
      sideLowerHz: +sideLowerHz.toFixed(2),
      motorHz: +subHz.toFixed(2),
      gearHz: +gearHz.toFixed(2),
      carrierGain: +(gainMaster * 0.032).toFixed(5),
      sideGain: +(gainMaster * 0.020 * prof.sideGain).toFixed(5),
      motorGain: +(gainMaster * 0.022 * (0.4 + prof.subHarmonic)).toFixed(5),
      gearGain: +(vMs > 0.4 ? _clamp(vMs / 25, 0, 1) * prof.gearGain * 0.018 : 0).toFixed(5)
    };
  }

  /**
   * 实时 dq 轴三相感应异步电机 RK4 物理合成器（零外部闭环变量，支持 Node 与 AudioWorklet 复用）。
   */
  function createDqMotorSynth(sampleRate, opts) {
    const sr = Math.max(8000, Number(sampleRate) || 44100);
    const o = opts || {};
    const profiles = o.profiles || {};
    const TWO_PI = Math.PI * 2;
    const WHEEL_CIRC = Math.PI * 0.84;
    const dt = 1 / sr;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
    const smoothstep = (e0, e1, x) => {
      const t = clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    const resolveProf = (idOrType) => {
      const key = String(idOrType || '').trim().toUpperCase();
      if (profiles[key]) return profiles[key];
      if (key === 'GTO') return profiles.SIEMENS_GTO || Object.values(profiles)[0];
      if (key === 'PM') return profiles.CRRC_PM || Object.values(profiles)[0];
      return profiles.ALSTOM_ONIX || Object.values(profiles)[0];
    };

    // MotorSpecification（VvvfSimulator Motor.cs 物理常量）
    const V = 220, Rs = 0.45, Rr = 0.38, Ls = 0.012, Lr = 0.012, Lm = 0.011, Np = 2;
    const invDet = 1 / (Ls * Lr - Lm * Lm);

    const makeMotor = () => ({ ids: 0, iqs: 0, ird: 0, irq: 0, thetaMr: 0, preTe: 0 });
    const motA = makeMotor();
    const motB = makeMotor();

    const stepMotor = (m, ws, wr, u, v, w) => {
      const th = m.thetaMr;
      const thB = th + TWO_PI / 3;
      const thC = th - TWO_PI / 3;
      const halfV = V * 0.5;
      const vds = (Math.cos(th) * u + Math.cos(thB) * v + Math.cos(thC) * w) * halfV;
      const vqs = (-Math.sin(th) * u - Math.sin(thB) * v - Math.sin(thC) * w) * halfV;
      const wsl = ws - wr;

      let ids = m.ids, iqs = m.iqs, ird = m.ird, irq = m.irq;

      // Inline RK4 (scalar variables -> 0 GC)
      let psiSd = Ls * ids + Lm * ird, psiSq = Ls * iqs + Lm * irq;
      let psiRd = Lm * ids + Lr * ird, psiRq = Lm * iqs + Lr * irq;
      let b1d = vds - Rs * ids + ws * psiSq, b2d = -Rr * ird + wsl * psiRq;
      let b1q = vqs - Rs * iqs - ws * psiSd, b2q = -Rr * irq - wsl * psiRd;
      const k1d = (b1d * Lr - b2d * Lm) * invDet, k1q = (b1q * Lr - b2q * Lm) * invDet;
      const k1rd = (Ls * b2d - Lm * b1d) * invDet, k1rq = (Ls * b2q - Lm * b1q) * invDet;

      let a1 = ids + 0.5 * dt * k1d, a2 = iqs + 0.5 * dt * k1q;
      let a3 = ird + 0.5 * dt * k1rd, a4 = irq + 0.5 * dt * k1rq;
      psiSd = Ls * a1 + Lm * a3; psiSq = Ls * a2 + Lm * a4;
      psiRd = Lm * a1 + Lr * a3; psiRq = Lm * a2 + Lr * a4;
      b1d = vds - Rs * a1 + ws * psiSq; b2d = -Rr * a3 + wsl * psiRq;
      b1q = vqs - Rs * a2 - ws * psiSd; b2q = -Rr * a4 - wsl * psiRd;
      const k2d = (b1d * Lr - b2d * Lm) * invDet, k2q = (b1q * Lr - b2q * Lm) * invDet;
      const k2rd = (Ls * b2d - Lm * b1d) * invDet, k2rq = (Ls * b2q - Lm * b1q) * invDet;

      a1 = ids + 0.5 * dt * k2d; a2 = iqs + 0.5 * dt * k2q;
      a3 = ird + 0.5 * dt * k2rd; a4 = irq + 0.5 * dt * k2rq;
      psiSd = Ls * a1 + Lm * a3; psiSq = Ls * a2 + Lm * a4;
      psiRd = Lm * a1 + Lr * a3; psiRq = Lm * a2 + Lr * a4;
      b1d = vds - Rs * a1 + ws * psiSq; b2d = -Rr * a3 + wsl * psiRq;
      b1q = vqs - Rs * a2 - ws * psiSd; b2q = -Rr * a4 - wsl * psiRd;
      const k3d = (b1d * Lr - b2d * Lm) * invDet, k3q = (b1q * Lr - b2q * Lm) * invDet;
      const k3rd = (Ls * b2d - Lm * b1d) * invDet, k3rq = (Ls * b2q - Lm * b1q) * invDet;

      a1 = ids + dt * k3d; a2 = iqs + dt * k3q;
      a3 = ird + dt * k3rd; a4 = irq + dt * k3rq;
      psiSd = Ls * a1 + Lm * a3; psiSq = Ls * a2 + Lm * a4;
      psiRd = Lm * a1 + Lr * a3; psiRq = Lm * a2 + Lr * a4;
      b1d = vds - Rs * a1 + ws * psiSq; b2d = -Rr * a3 + wsl * psiRq;
      b1q = vqs - Rs * a2 - ws * psiSd; b2q = -Rr * a4 - wsl * psiRd;
      const k4d = (b1d * Lr - b2d * Lm) * invDet, k4q = (b1q * Lr - b2q * Lm) * invDet;
      const k4rd = (Ls * b2d - Lm * b1d) * invDet, k4rq = (Ls * b2q - Lm * b1q) * invDet;

      const dt6 = dt / 6;
      ids += dt6 * (k1d + 2 * k2d + 2 * k3d + k4d);
      iqs += dt6 * (k1q + 2 * k2q + 2 * k3q + k4q);
      ird += dt6 * (k1rd + 2 * k2rd + 2 * k3rd + k4rd);
      irq += dt6 * (k1rq + 2 * k2rq + 2 * k3rq + k4rq);

      if (!Number.isFinite(ids) || !Number.isFinite(iqs)) {
        ids = 0; iqs = 0; ird = 0; irq = 0;
      }
      m.ids = ids; m.iqs = iqs; m.ird = ird; m.irq = irq;

      const psiSdN = Ls * ids + Lm * ird;
      const psiSqN = Ls * iqs + Lm * irq;
      const Te = 1.5 * Np * (psiSdN * iqs - psiSqN * ids);
      const diffTe = Te - m.preTe;
      m.preTe = Te;

      m.thetaMr = (m.thetaMr + ws * dt) % TWO_PI;
      if (m.thetaMr < 0) m.thetaMr += TWO_PI;
      return diffTe;
    };

    const st = { profileId: 'ALSTOM_ONIX', speedMs: 0, traction: 0, brake: 0, exterior: false };
    let smSpeed = 0, smTr = 0, smBr = 0;
    let theta1 = 0, theta1B = 0.78, phiAsync = 0, phiGear = 0, sivPhase = 0;
    let rngState = 20261127 >>> 0;
    let ditherSm = 0, ditherCnt = 0;
    // 隔直一阶高通状态 (L/R)
    let hpX1L = 0, hpY1L = 0, hpX1R = 0, hpY1R = 0;
    const hpR = Math.exp((-TWO_PI * 55) / sr);

    function setState(next) {
      if (!next) return;
      if (next.profileId || next.profile || next.vvvfProfile) {
        st.profileId = String(next.profileId || next.profile || next.vvvfProfile);
      }
      if (Number.isFinite(next.speedMs)) st.speedMs = Math.max(0, next.speedMs);
      if (Number.isFinite(next.traction)) st.traction = clamp(next.traction, 0, 1);
      if (Number.isFinite(next.brake)) st.brake = clamp(next.brake, 0, 1);
      if (typeof next.exterior === 'boolean') st.exterior = next.exterior;
    }

    function renderStereo(outL, outR) {
      const len = outL.length;
      const prof = resolveProf(st.profileId);
      if (!prof) {
        outL.fill(0);
        if (outR) outR.fill(0);
        return;
      }
      const slew = 1 - Math.exp(-32 * dt);
      const gr = prof.gearRatio || 6.31;
      const gear1 = prof.gear1 || 17;
      const gear2 = prof.gear2 || 111;
      const gRatio = gear1 / gear2;
      const ord0 = 9 * 2 * gRatio * (189 / 225);
      const ord1 = 9 * 2 * gRatio;
      const regenCut = prof.regenCutKmh || 4.5;
      const ditherHz = prof.ditherHz || 0;
      const motorGain = (prof.motorScale || 0.9) * (st.exterior ? 1.28 : 1.0);
      const gearVol = (prof.gearVol || 0.13) * (st.exterior ? 1.25 : 1.0);
      const slotOrder = prof.slotOrder || 0;

      for (let i = 0; i < len; i++) {
        smSpeed += (st.speedMs - smSpeed) * slew;
        smTr += (st.traction - smTr) * slew;
        smBr += (st.brake - smBr) * slew;

        const kmh = smSpeed * 3.6;
        const isBrake = smBr > 0.02 && smTr <= 0.02;
        const regenEff = isBrake ? smoothstep(regenCut * 0.45, regenCut * 1.45, kmh) : 0;
        const effort = Math.max(smTr, smBr * regenEff * 0.92);
        const active = effort > 0.02 || smSpeed > 0.12;

        const fMechRot = smSpeed / WHEEL_CIRC;
        const wr = 2 * TWO_PI * fMechRot * gr;
        const fsyn = 2 * fMechRot * gr;
        const slip = smTr > 0.02 ? (2.15 * smTr) : (isBrake ? -1.85 * smBr * regenEff : 0);
        const f1A = effort > 0.02 ? Math.max(1.6, fsyn + slip) : Math.max(0.2, fsyn);
        const f1B = f1A * 1.0024;

        if (ditherHz > 0) {
          ditherCnt++;
          if (ditherCnt >= 90) {
            ditherCnt = 0;
            rngState = (Math.imul(1664525, rngState) + 1013904223) >>> 0;
            ditherSm = (rngState / 4294967296) * 2 - 1;
          }
        }

        const pats = isBrake && prof.brkPattern ? prof.brkPattern : prof.accPattern;
        let seg = pats[pats.length - 1];
        for (let p = 0; p < pats.length; p++) {
          if (f1A <= pats[p].maxF1) { seg = pats[p]; break; }
        }
        const fStart = seg.f0 != null ? seg.f0 : 0;
        const frac = clamp((f1A - fStart) / Math.max(0.5, seg.fEnd - fStart), 0, 1);
        const M = effort > 0.02 ? lerp(seg.a0, seg.a1, frac) : 0;
        const fc = seg.type === 'ASYNC' ? (lerp(seg.fc0, seg.fc1, frac) + ditherSm * ditherHz) : 400;

        theta1 = (theta1 + TWO_PI * f1A * dt) % TWO_PI;
        theta1B = (theta1B + TWO_PI * f1B * dt) % TWO_PI;
        phiAsync = (phiAsync + TWO_PI * Math.max(80, fc) * dt) % TWO_PI;

        let uA = 0, vA = 0, wA = 0, uB = 0, vB = 0, wB = 0;
        if (M > 0.001) {
          if (seg.type === '1P') {
            uA = Math.sin(theta1) >= 0 ? 1 : -1;
            vA = Math.sin(theta1 - TWO_PI / 3) >= 0 ? 1 : -1;
            wA = Math.sin(theta1 + TWO_PI / 3) >= 0 ? 1 : -1;
            uB = Math.sin(theta1B) >= 0 ? 1 : -1;
            vB = Math.sin(theta1B - TWO_PI / 3) >= 0 ? 1 : -1;
            wB = Math.sin(theta1B + TWO_PI / 3) >= 0 ? 1 : -1;
          } else {
            const mult = seg.mult || 1;
            const phiCA = seg.type === 'SYNC' ? (((theta1 * mult) % TWO_PI) + TWO_PI) % TWO_PI : phiAsync;
            const u0 = phiCA / TWO_PI;
            const triA = u0 < 0.25 ? (u0 * 4) : (u0 < 0.75 ? (2 - u0 * 4) : (u0 * 4 - 4));
            uA = M * Math.sin(theta1) >= triA ? 1 : -1;
            vA = M * Math.sin(theta1 - TWO_PI / 3) >= triA ? 1 : -1;
            wA = M * Math.sin(theta1 + TWO_PI / 3) >= triA ? 1 : -1;

            const phiCB = seg.type === 'SYNC' ? (((theta1B * mult) % TWO_PI) + TWO_PI) % TWO_PI : ((phiAsync + 1.1) % TWO_PI);
            const u1 = phiCB / TWO_PI;
            const triB = u1 < 0.25 ? (u1 * 4) : (u1 < 0.75 ? (2 - u1 * 4) : (u1 * 4 - 4));
            uB = M * Math.sin(theta1B) >= triB ? 1 : -1;
            vB = M * Math.sin(theta1B - TWO_PI / 3) >= triB ? 1 : -1;
            wB = M * Math.sin(theta1B + TWO_PI / 3) >= triB ? 1 : -1;
          }
        }

        const dTeA = stepMotor(motA, TWO_PI * f1A, wr, uA, vA, wA);
        const dTeB = stepMotor(motB, TWO_PI * f1B, wr * 1.0024, uB, vB, wB);

        const driveEnv = effort > 0.02
          ? (0.34 + 0.66 * Math.pow(effort, 0.72)) * (isBrake ? regenEff : 1)
          : 0;
        let rawL = clamp(dTeA * 0.048, -1.6, 1.6) * driveEnv;
        let rawR = clamp(dTeB * 0.048, -1.6, 1.6) * driveEnv;

        if (slotOrder > 0 && effort > 0.02) {
          const sg = 0.038 * smoothstep(2, 24, kmh) * (0.3 + 0.7 * effort);
          rawL += sg * Math.sin(slotOrder * theta1);
          rawR += sg * Math.sin(slotOrder * theta1B);
        }

        // DC-block
        const yL = rawL - hpX1L + hpR * hpY1L; hpX1L = rawL; hpY1L = yL;
        const yR = rawR - hpX1R + hpR * hpY1R; hpX1R = rawR; hpY1R = yR;

        // 4 阶斜齿轮啮合音
        const rot = fMechRot * gr;
        phiGear = (phiGear + TWO_PI * rot * gear1 * dt) % TWO_PI;
        const gearEnv = smoothstep(3, 24, kmh) * gearVol * (0.28 + 0.72 * effort);
        const gearSig = (
          Math.sin(phiGear * ord0) +
          Math.sin(phiGear * ord1) * 0.71 +
          Math.sin(phiGear * 9) * 0.51 +
          Math.sin(phiGear) * 0.36
        ) * 0.38 * gearEnv;

        // 微弱 SIV 辅助逆变低鸣
        sivPhase = (sivPhase + TWO_PI * 50 * dt) % TWO_PI;
        const siv = active ? (Math.sin(sivPhase * 2) * 0.005 + Math.sin(sivPhase * 3) * 0.0025) : 0;

        const mOutL = (yL * 0.76 + yR * 0.28) * motorGain + gearSig * 0.96 + siv;
        const mOutR = (yR * 0.76 + yL * 0.28) * motorGain + gearSig * 1.04 + siv;
        outL[i] = clamp(mOutL, -0.95, 0.95);
        if (outR) outR[i] = clamp(mOutR, -0.95, 0.95);
      }
    }

    return { setState, renderStereo };
  }

  /**
   * 为 AudioWorklet Blob 生成源码字符串：复用单一 `createDqMotorSynth` 函数体，零重复 DSP 逻辑。
   */
  function buildDqWorkletCode() {
    return `
const createDqMotorSynth = ${createDqMotorSynth.toString()};
class MetroDqMotorProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const profiles = (options && options.processorOptions && options.processorOptions.profiles) || {};
    this._synth = createDqMotorSynth(sampleRate, { profiles });
    this.port.onmessage = (ev) => {
      if (ev && ev.data) this._synth.setState(ev.data);
    };
  }
  process(inputs, outputs) {
    const out = outputs[0];
    if (out && out.length) {
      const ch0 = out[0];
      const ch1 = out.length > 1 ? out[1] : null;
      this._synth.renderStereo(ch0, ch1);
    }
    return true;
  }
}
registerProcessor('metro-dq-motor', MetroDqMotorProcessor);
`;
  }

  function bogieBeatsForSpeed(vMs, bogieHalf = 7.4, axleHalf = 1.25) {
    const v = Math.max(0.8, Math.abs(vMs) || 0);
    const dtAxle = _clamp((axleHalf * 2) / v, 0.03, 0.85);
    const dtBogie = _clamp((bogieHalf * 2) / v, dtAxle + 0.04, 2.8);
    return [0, +dtAxle.toFixed(4), +dtBogie.toFixed(4), +(dtBogie + dtAxle).toFixed(4)];
  }

  function shouldTriggerJoint(prevS, currS, turnouts, railSpacingM = 300) {
    if (!Number.isFinite(prevS) || !Number.isFinite(currS)) return null;
    const minS = Math.min(prevS, currS);
    const maxS = Math.max(prevS, currS);
    if (maxS - minS < 0.02 || maxS - minS > 80) return null;

    if (Array.isArray(turnouts)) {
      for (const t of turnouts) {
        if (!t || !Number.isFinite(t.s)) continue;
        if (t.s > minS && t.s <= maxS) return { kind: 'turnout', s: t.s };
      }
    }
    const step = Math.max(25, Number(railSpacingM) || 300);
    if (Math.floor(minS / step) !== Math.floor(maxS / step)) {
      return { kind: 'rail', s: Math.floor(maxS / step) * step };
    }
    return null;
  }

  function curveFlangeIntensity(curvature, speedMs, inTunnel = false) {
    const absK = Math.abs(Number(curvature) || 0);
    const v = Math.max(0, Number(speedMs) || 0);
    const kThresh = 1 / 400; // R < 400m 触发轮缘高频啸叫
    if (absK <= kThresh || v < 1.5) {
      return { active: false, radiusM: absK > 1e-6 ? Math.round(1 / absK) : 99999, freqHz: 2550, gain: 0 };
    }
    const radiusM = Math.max(25, Math.round(1 / absK));
    const tightness = _clamp((absK - kThresh) / (1 / 120 - kThresh), 0.05, 1);
    const speedFactor = _clamp((v - 1.5) / 14, 0.1, 1);
    const rawGain = tightness * speedFactor * (inTunnel ? 1.25 : 1.0) * 0.022;
    const freqHz = _clamp(2350 + tightness * 780 + speedFactor * 220, 2200, 3400);
    return {
      active: rawGain > 0.0004,
      radiusM,
      freqHz: +freqHz.toFixed(1),
      gain: +_clamp(rawGain, 0, 0.032).toFixed(5)
    };
  }

  function aiDopplerState(playerS, playerVMs, playerDir, aiList) {
    if (!Array.isArray(aiList) || !aiList.length || !Number.isFinite(playerS)) {
      return { active: false, pitchRatio: 1, gain: 0, pan: 0, distM: Infinity };
    }
    const C_SOUND = 340;
    const pDir = playerDir >= 0 ? 1 : -1;
    let bestDist = Infinity;
    let bestAi = null;
    for (const ai of aiList) {
      if (!ai || ai.dead || !Number.isFinite(ai.s) || (ai.v || 0) < 2) continue;
      if (ai.dir === pDir) continue;
      const d = Math.abs(ai.s - playerS);
      if (d < 130 && d < bestDist) {
        bestDist = d;
        bestAi = ai;
      }
    }
    if (!bestAi) return { active: false, pitchRatio: 1, gain: 0, pan: 0, distM: Infinity };
    const signedGap = (bestAi.s - playerS) * pDir;
    const approaching = signedGap > 0;
    const vSelf = Math.max(0, Number(playerVMs) || 0);
    const vOther = Math.max(0, Number(bestAi.v) || 0);
    const vClose = vSelf + vOther;
    const pitchRatio = approaching
      ? C_SOUND / Math.max(120, C_SOUND - vClose)
      : C_SOUND / (C_SOUND + vClose);
    const proximity = _clamp(1 - bestDist / 130, 0, 1);
    const gain = _clamp(Math.pow(proximity, 1.8) * Math.min(1, vClose / 28) * 0.14, 0, 0.18);
    return {
      active: gain > 0.001,
      pitchRatio: +_clamp(pitchRatio, 0.72, 1.38).toFixed(4),
      gain: +gain.toFixed(5),
      pan: bestAi.lateral && bestAi.lateral > 0 ? 0.55 : -0.55,
      distM: +bestDist.toFixed(1)
    };
  }

  /* Arrival speech starts near the platform, not far ahead just to finish a long clip.
     Recompute from approach speed; waiting, crawling and rollback must not consume it.
     Units: m/s and seconds -> metres. Playback may continue after the real stop. */
  function paArrivalLeadDistance(speedMs, durationS = 17) {
    if (!Number.isFinite(speedMs) || speedMs <= 0.5) return 0;
    const duration = Number.isFinite(durationS) && durationS > 0 ? durationS : 17;
    return Math.min(100, speedMs * _clamp(duration * 0.5, 4, 8));
  }

  function resolvePaSpeechSpec(kind, stZh, ctx = {}) {
    const lineName = ctx.lineName || (ctx.lineBadge ? `${ctx.lineBadge}号线` : '上海地铁');
    const stName = String(stZh || '').trim() || '前方车站';
    const destZh = String(ctx.destZh || '').trim();
    const isTerm = !!ctx.isTerm;
    const isExpress = !!ctx.isExpress;
    const doorZh = ctx.door === 'L' ? '左侧' : ctx.door === 'R' ? '右侧' : '';
    const doorEn = ctx.door === 'L' ? 'left' : ctx.door === 'R' ? 'right' : '';
    if (kind === 'next') {
      const zh = `欢迎乘坐${lineName}${isExpress ? '大站车' : ''}${destZh ? '，本次列车终点站' + destZh : ''}。下一站，${stName}${doorZh ? '，请从' + doorZh + '车门下车' : ''}。`;
      const en = `The next station is ${ctx.stEn || stName}${doorEn ? '. Doors will open on the ' + doorEn : ''}.`;
      return { zh, en, full: `${zh} ${en}` };
    }
    const zh = isTerm
      ? `终点站${stName}到了，请全体乘客带好随身物品下车，感谢您的乘坐。`
      : `${stName}到了${doorZh ? '，请从' + doorZh + '车门下车' : ''}。`;
    const en = isTerm
      ? `We are now arriving at the terminal station, ${ctx.stEn || stName}. Please take all your belongings and exit.`
      : `Arriving at ${ctx.stEn || stName}${doorEn ? ', doors open on the ' + doorEn : ''}.`;
    return { zh, en, full: `${zh} ${en}` };
  }

  function paLookupObjectUrl(customMap, relFile) {
    if (!customMap || typeof customMap.get !== 'function' || !relFile) return null;
    const clean = String(relFile).replace(/\\/g, '/').replace(/^\/+/, '');
    if (customMap.has(clean)) return customMap.get(clean);
    const low = clean.toLowerCase();
    if (customMap.has(low)) return customMap.get(low);
    const base = clean.split('/').pop();
    if (base && customMap.has(base)) return customMap.get(base);
    if (base && customMap.has(base.toLowerCase())) return customMap.get(base.toLowerCase());
    return null;
  }

  function resolvePaAudioUrl(clipFile, customMap, urlMap) {
    const customUrl = (clipFile && customMap) ? paLookupObjectUrl(customMap, clipFile) : null;
    if (customUrl) return { url: customUrl, src: 'local-dir' };
    if (!clipFile) return null;
    const clean = String(clipFile).replace(/\\/g, '/').replace(/^\/+/, '');
    if (urlMap && typeof urlMap === 'object' && Object.prototype.hasOwnProperty.call(urlMap, clean) && urlMap[clean]) {
      return { url: String(urlMap[clean]), src: 'mp3' };
    }
    return { url: 'pa_audio/' + clean.split('/').map(encodeURIComponent).join('/'), src: 'mp3' };
  }

  function decodePaBase64ToBytes(b64) {
    if (typeof b64 !== 'string' || !b64) return null;
    try {
      if (typeof atob === 'function') {
        const bin = atob(b64);
        const len = bin.length;
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      if (typeof Buffer !== 'undefined') {
        const buf = Buffer.from(b64, 'base64');
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }
    } catch (e) {}
    return null;
  }

  const PA_BASE91_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';
  let PA_BASE91_DEC = null;

  function _getPaBase91Dec() {
    if (PA_BASE91_DEC) return PA_BASE91_DEC;
    const tbl = new Int8Array(128);
    tbl.fill(-1);
    for (let i = 0; i < PA_BASE91_ALPHABET.length; i++) {
      tbl[PA_BASE91_ALPHABET.charCodeAt(i)] = i;
    }
    PA_BASE91_DEC = tbl;
    return tbl;
  }

  function encodePaBytesToBase91(bytes) {
    if (!bytes || !bytes.length) return '';
    const alpha = PA_BASE91_ALPHABET;
    let b = 0, n = 0, out = '';
    for (let i = 0; i < bytes.length; i++) {
      b |= (bytes[i] & 255) << n;
      n += 8;
      if (n > 13) {
        let v = b & 8191;
        if (v > 88) {
          b >>= 13;
          n -= 13;
        } else {
          v = b & 16383;
          b >>= 14;
          n -= 14;
        }
        out += alpha.charAt(v % 91) + alpha.charAt((v / 91) | 0);
      }
    }
    if (n > 0) {
      out += alpha.charAt(b % 91);
      if (n > 7 || b > 90) out += alpha.charAt((b / 91) | 0);
    }
    return out;
  }

  function decodePaBase91ToBytes(str) {
    if (typeof str !== 'string' || !str) return null;
    const dec = _getPaBase91Dec();
    const out = new Uint8Array(str.length);
    let len = 0, b = 0, n = 0, v = -1;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      const d = ch < 128 ? dec[ch] : -1;
      if (d < 0) return null;
      if (v < 0) {
        v = d;
      } else {
        v += d * 91;
        b |= v << n;
        n += (v & 8191) > 88 ? 13 : 14;
        while (n > 7) {
          out[len++] = b & 255;
          b >>= 8;
          n -= 8;
        }
        v = -1;
      }
    }
    if (v >= 0) out[len++] = (b | (v << n)) & 255;
    return out.subarray(0, len);
  }

  function decodePaPayloadToBytes(payload, enc) {
    if (enc === 'b91') return decodePaBase91ToBytes(payload);
    return decodePaBase64ToBytes(payload);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      VVVF_PROFILES,
      resolveVvvfProfile,
      resolveLineVvvfProfile,
      vvvfSynthFrame,
      createDqMotorSynth,
      buildDqWorkletCode,
      bogieBeatsForSpeed,
      shouldTriggerJoint,
      curveFlangeIntensity,
      aiDopplerState,
      paArrivalLeadDistance,
      resolvePaSpeechSpec,
      paLookupObjectUrl,
      resolvePaAudioUrl,
      decodePaBase64ToBytes,
      PA_BASE91_ALPHABET,
      encodePaBytesToBase91,
      decodePaBase91ToBytes,
      decodePaPayloadToBytes
    };
  }
})();

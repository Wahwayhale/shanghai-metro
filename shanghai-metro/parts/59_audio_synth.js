/* =====================================================================
   多型号 PWM VVVF 谐波声学合成 & 轮轨/曲线/多普勒/离线报站纯函数层
   零 DOM / 零 THREE / 零 WebAudio 依赖，可在 Node 与浏览器共用
   ===================================================================== */
(() => {
  const _clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const _lerp = (a, b, t) => a + (b - a) * t;

  const VVVF_PROFILES = {
    SIEMENS_GTO: {
      id: 'SIEMENS_GTO',
      label: '西门子 GTO-VVVF (AC01/AC04/05/06)',
      carrierInit: 190,
      carrierMid: 380,
      carrierMax: 760,
      steps: [
        { maxRatio: 0.14, mult: 15, minCarrier: 195 },
        { maxRatio: 0.28, mult: 9, minCarrier: 255 },
        { maxRatio: 0.45, mult: 7, minCarrier: 330 },
        { maxRatio: 0.65, mult: 5, minCarrier: 430 },
        { maxRatio: 0.84, mult: 3, minCarrier: 520 },
        { maxRatio: 1.05, mult: 1, minCarrier: 580 }
      ],
      baseGain: 1.05,
      sideGain: 0.72,
      gearRatio: 0.48,
      subHarmonic: 0.36
    },
    ALSTOM_ONIX: {
      id: 'ALSTOM_ONIX',
      label: '阿尔斯通 ONIX IGBT (AC02/AC03/08)',
      carrierInit: 240,
      carrierMid: 720,
      carrierMax: 1320,
      steps: [
        { maxRatio: 0.12, mult: 18, minCarrier: 240 },
        { maxRatio: 0.26, mult: 13, minCarrier: 380 },
        { maxRatio: 0.44, mult: 9, minCarrier: 620 },
        { maxRatio: 0.66, mult: 7, minCarrier: 880 },
        { maxRatio: 0.88, mult: 5, minCarrier: 1120 },
        { maxRatio: 1.05, mult: 3, minCarrier: 1260 }
      ],
      baseGain: 0.96,
      sideGain: 0.64,
      gearRatio: 0.42,
      subHarmonic: 0.20
    },
    BOMBARDIER_MITRAC: {
      id: 'BOMBARDIER_MITRAC',
      label: '庞巴迪 MITRAC IGBT (07/09/12/浦江)',
      carrierInit: 310,
      carrierMid: 920,
      carrierMax: 1480,
      steps: [
        { maxRatio: 0.15, mult: 21, minCarrier: 310 },
        { maxRatio: 0.34, mult: 15, minCarrier: 580 },
        { maxRatio: 0.56, mult: 11, minCarrier: 860 },
        { maxRatio: 0.78, mult: 7, minCarrier: 1180 },
        { maxRatio: 1.05, mult: 5, minCarrier: 1360 }
      ],
      baseGain: 0.90,
      sideGain: 0.58,
      gearRatio: 0.45,
      subHarmonic: 0.22
    },
    CRRC_PM: {
      id: 'CRRC_PM',
      label: '中车永磁同步直驱/SiC (14/15/16/17/市域/磁浮)',
      carrierInit: 520,
      carrierMid: 1280,
      carrierMax: 1880,
      steps: null,
      baseGain: 0.80,
      sideGain: 0.34,
      gearRatio: 0.22,
      subHarmonic: 0.08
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

  function vvvfSynthFrame(opts = {}) {
    const prof = resolveVvvfProfile(opts.profile || opts.vvvfProfile || opts.vType);
    const vMs = Math.max(0, Number(opts.speedMs ?? opts.speed) || 0);
    const vmaxMs = Math.max(10, (Number(opts.vmaxKmh) || 80) / 3.6);
    const ratio = _clamp(vMs / vmaxMs, 0, 1.15);
    const trac = _clamp(Number(opts.traction) || 0, 0, 1);
    const brk = _clamp(Number(opts.brake) || 0, 0, 1);
    const effort = Math.max(trac, brk * 0.92);

    // 电机基波频率 fm（含牵引正转差 / 再生制动负转差）
    const slip = (trac - brk * 0.7) * 2.8;
    const baseStatorHz = _clamp(vMs * 4.4 + (vMs > 0.1 ? 3.5 + slip : effort * 4.2), 0, 420);
    const fm = Math.max(4, baseStatorHz);

    let fc = prof.carrierInit;
    let pulseMode = 'ASYNC';
    if (Array.isArray(prof.steps) && prof.steps.length) {
      const band = prof.steps.find(s => ratio <= s.maxRatio) || prof.steps[prof.steps.length - 1];
      const syncF = Math.max(band.minCarrier, fm * band.mult);
      fc = _clamp(_lerp(band.minCarrier, syncF, _clamp(ratio * 1.4, 0, 1)), 120, 2600);
      pulseMode = `${band.mult}P`;
    } else {
      // 永磁/SiC：连续高载波滑频，无台阶突变
      fc = _clamp(_lerp(prof.carrierInit, prof.carrierMax, Math.pow(_clamp(ratio, 0, 1), 0.78)), 220, 2800);
      pulseMode = 'SVPWM';
    }

    const active = vMs > 0.08 || effort > 0.04;
    const spdEnvelope = vMs < 0.08
      ? effort * 0.35
      : _clamp(0.18 + ratio * 0.82, 0.18, 1.0) * (0.28 + 0.72 * effort);
    const gainMaster = active ? _clamp(spdEnvelope * prof.baseGain, 0, 1) : 0;

    // PWM 上下边带：fc ± 2*fm 与 2*fc - fm
    const sideUpperHz = _clamp(fc + 2 * fm, 90, 4600);
    const sideLowerHz = _clamp(Math.abs(fc - 2 * fm), 65, 3600);
    const subHz = _clamp(baseStatorHz * (1 + prof.subHarmonic) + 18, 36, 900);
    const gearHz = _clamp(vMs * 17.5 + 32, 32, 1600);

    return {
      profileId: prof.id,
      pulseMode,
      fmHz: +fm.toFixed(2),
      carrierHz: +fc.toFixed(2),
      sideUpperHz: +sideUpperHz.toFixed(2),
      sideLowerHz: +sideLowerHz.toFixed(2),
      motorHz: +subHz.toFixed(2),
      gearHz: +gearHz.toFixed(2),
      carrierGain: +(gainMaster * 0.032).toFixed(5),
      sideGain: +(gainMaster * 0.020 * prof.sideGain).toFixed(5),
      motorGain: +(gainMaster * 0.022 * (0.4 + prof.subHarmonic)).toFixed(5),
      gearGain: +(vMs > 0.4 ? _clamp(vMs / 25, 0, 1) * prof.gearRatio * 0.018 : 0).toFixed(5)
    };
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
    const signedGap = (bestAi.s - playerS) * pDir; // >0 为迎面接近，<0 为擦肩远离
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

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      VVVF_PROFILES,
      resolveVvvfProfile,
      vvvfSynthFrame,
      bogieBeatsForSpeed,
      shouldTriggerJoint,
      curveFlangeIntensity,
      aiDopplerState,
      resolvePaSpeechSpec,
      paLookupObjectUrl
    };
  }
})();

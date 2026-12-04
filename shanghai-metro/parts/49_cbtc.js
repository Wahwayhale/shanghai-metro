/* =====================================================================
   CBTC 移动闭塞 / 后备固定闭塞连续 ATP 监督核心（49_cbtc.js）
   —— 纯逻辑零 DOM / THREE 依赖：车尾出清限速、计轴区段占用、四包络曲线与门控对标
   ===================================================================== */
const CBTC_MODES = Object.freeze(['OFF', 'RM', 'SM', 'AM', 'NRM']);

const CBTC_DEFAULTS = Object.freeze({
  T_REACT: 0.65,
  A_SAFE_BASE: 0.88,
  A_SAFE_MIN: 0.45,
  G_ACC: 9.81,
  WARN_OFFSET_KMH: 0.8,
  SBI_OFFSET_KMH: 2.0,
  SBI_RELEASE_MARGIN_KMH: 3.0,
  EBI_OFFSET_KMH: 5.0,
  RM_LIMIT_KMH: 25,
  RM_REVERSE_LIMIT_KMH: 5,
  LEADER_SAFE_MARGIN_M: 24,
  SIGNAL_OVERLAP_M: 12,
  STATION_WALL_MARGIN_M: 12,
  LOOKAHEAD_M: 900,
  LOG_BAR_MAX_M: 1000,
  DOOR_TOL_DEFAULT_M: 0.50,
  DOOR_TOL_HARD_M: 0.30,
  RESPOT_MAX_M: 15.0,
  OVERSHOOT_REV_MAX_M: 5.0
});

function cbtcClamp(x, a, b) {
  return x < a ? a : x > b ? b : x;
}

/**
 * 计算驾驶模式徽章：
 * AM-C / AM-I / SM-C / SM-I / RM / NRM / OFF
 */
function cbtcBadgeOf(controlMode, sigMode, ato) {
  const mode = controlMode === 'OFF' ? 'OFF'
    : controlMode === 'NRM' ? 'NRM'
    : controlMode === 'RM' ? 'RM'
    : (ato || controlMode === 'AM') ? 'AM'
    : 'SM';
  if (mode === 'OFF' || mode === 'RM' || mode === 'NRM') return mode;
  const infra = sigMode === 'fixed' ? 'I' : 'C';
  return `${mode}-${infra}`;
}

/**
 * 上海地铁标准 0–1000m 对数目标距离柱比例（0..1）
 */
function logTargetBarRatio(distM, maxM) {
  const cap = maxM > 0 ? maxM : CBTC_DEFAULTS.LOG_BAR_MAX_M;
  const d = cbtcClamp(Number.isFinite(distM) ? distM : cap, 0, cap);
  return cbtcClamp(Math.log10(1 + d) / Math.log10(1 + cap), 0, 1);
}

// 活动临时限速的同源时间曲线；调用方负责有效期，保留2.5s预告与3km/h/s下降率。
function slowzoneSpeedAt(zone, clock) {
  if (!zone) return Infinity;
  if (clock == null || zone.startClock == null || zone.startKmh == null) return zone.limit;
  const elapsed = Math.max(0, clock - zone.startClock - 2.5);
  return Math.max(zone.limit, zone.startKmh - elapsed * 3.0);
}

/**
 * 静态限速含整列车尾出清：占用区间 [s - dir * trainLen, s]，车尾未出清不得提速。
 */
function tailClearStaticLimit(s, dir, trainLen, route, opts) {
  const d = dir < 0 ? -1 : 1;
  const L = Math.max(0, Number.isFinite(trainLen) ? trainLen : 0);
  const o = opts || {};
  const vmax = (route && route.vmax) ? route.vmax : (o.vmax || 80);
  let lim = vmax;

  if (route && route.LIM && route.N > 0 && route.ds > 0) {
    const step = L > 0 ? Math.min(8, Math.max(2, L / 8)) : 1;
    for (let off = 0; off <= L + 1e-6; off += step) {
      const sampleS = s - d * Math.min(L, off);
      const idx = cbtcClamp(Math.round(sampleS / route.ds), 0, route.N);
      const vAt = route.LIM[idx];
      if (vAt < lim) lim = vAt;
      if (L === 0) break;
    }
  }

  /* 道岔反位侧向限速（同样按车体头尾与道岔区段 ±35m / 进近 ±70m 重叠判定） */
  const turnouts = o.turnouts;
  const activeRoute = o.activeRoute;
  if (turnouts && turnouts.length) {
    const sA = Math.min(s, s - d * L);
    const sB = Math.max(s, s - d * L);
    for (let i = 0; i < turnouts.length; i++) {
      const t = turnouts[i];
      const diverged = (activeRoute && activeRoute !== 'main') || (t.target > 0.05) || (t.t > 0.05);
      if (!diverged) continue;
      const zoneMin = t.s - 35;
      const zoneMax = t.s + 35;
      const overlapsBody = sB >= zoneMin && sA <= zoneMax;
      const nearHead = Math.abs(s - t.s) < 70;
      if (overlapsBody || nearHead) lim = Math.min(lim, 45);
    }
  }

  if (o.slowzone && (o.clock == null || o.clock < o.slowzone.until)) {
    lim = Math.min(lim, slowzoneSpeedAt(o.slowzone, o.clock));
  }
  if (o.fault && o.fault.type === 'traction') {
    lim = Math.min(lim, 40);
  }
  return lim;
}

/**
 * 计轴区段占用计算：
 * 依据各信号机里程划分物理区段，使用列车头部至尾部真实包络判断是否占用区段。
 * returns { occupiedIndices, blocksByDir, signalAspects }
 */
function computeAxleBlocks(signals, trains, overlapMarginM) {
  const margin = overlapMarginM != null ? overlapMarginM : 10;
  const byDir = { 1: [], '-1': [] };
  if (signals && signals.length) {
    for (let i = 0; i < signals.length; i++) {
      const sg = signals[i];
      const d = sg.dir < 0 ? -1 : 1;
      byDir[d].push({ idx: i, sg });
    }
  }
  byDir[1].sort((a, b) => a.sg.s - b.sg.s);
  byDir[-1].sort((a, b) => b.sg.s - a.sg.s);

  const signalAspects = new Int8Array(signals ? signals.length : 0);
  const occupiedIndices = [];
  const blocksByDir = { 1: [], '-1': [] };

  for (const d of [1, -1]) {
    const list = byDir[d];
    const dirTrains = (trains || []).filter(t => t && !t.dead && (t.dir < 0 ? -1 : 1) === d);
    const n = list.length;
    const occFlags = new Uint8Array(n);

    for (let k = 0; k < n; k++) {
      const curS = list[k].sg.s;
      const nextS = k + 1 < n ? list[k + 1].sg.s : (d > 0 ? curS + 4000 : curS - 4000);
      const bMin = Math.min(curS, nextS);
      const bMax = Math.max(curS, nextS);
      let occ = false;
      for (let m = 0; m < dirTrains.length; m++) {
        const tr = dirTrains[m];
        const len = Math.max(0, tr.len || 0);
        const hS = tr.s;
        const tS = hS - d * len;
        const tMin = Math.min(hS, tS) - margin;
        const tMax = Math.max(hS, tS) + margin;
        if (tMax >= bMin && tMin <= bMax) {
          occ = true;
          break;
        }
      }
      occFlags[k] = occ ? 1 : 0;
      if (occ) occupiedIndices.push(list[k].idx);
      blocksByDir[d].push({ sigIdx: list[k].idx, s: curS, nextS, occupied: occ });
    }

    for (let k = 0; k < n; k++) {
      let aspect = 2; // GREEN
      if (occFlags[k]) aspect = 0; // RED: 当前防护区段有车占用
      else if (k + 1 < n && occFlags[k + 1]) aspect = 1; // YELLOW: 前方第一闭塞分区占用
      signalAspects[list[k].idx] = aspect;
    }
  }

  return { occupiedIndices, blocksByDir, signalAspects };
}

/**
 * 保证减速度抛物线反解：
 * v² / (2*a) + v * tReact = d + targetV² / (2*a)
 * 当 distance = 0 时精确衔接 targetKmh。
 */
function parabolicSpeedAt(distM, targetKmh, aSafe, tReact) {
  const d = Math.max(0, distM);
  const vTgt = Math.max(0, targetKmh) / 3.6;
  if (d <= 1e-6) return vTgt * 3.6;
  const a = Math.max(0.2, aSafe);
  const tr = Math.max(0, tReact);
  const b = a * tr;
  const vAllow = -b + Math.sqrt(b * b + vTgt * vTgt + 2 * a * d);
  return Math.max(vTgt, vAllow) * 3.6;
}

/**
 * 计算当前瞬时 CBTC / 固定闭塞连续 ATP 包络
 */
function computeAtpEnvelope(opts) {
  const o = opts || {};
  const C = CBTC_DEFAULTS;
  const dir = o.dir < 0 ? -1 : 1;
  const s = Number.isFinite(o.s) ? o.s : 0;
  const vAbs = Math.abs(o.v || 0);
  const vKmh = vAbs * 3.6;
  const route = o.route || null;
  const vmax = (route && route.vmax) ? route.vmax : (o.vmax || 80);
  const sigMode = o.sigMode === 'fixed' ? 'fixed' : 'cbtc';
  const rawMode = o.controlMode || (o.ato ? 'AM' : 'SM');
  const effMode = rawMode === 'OFF' ? 'OFF'
    : rawMode === 'NRM' ? 'NRM'
    : rawMode === 'RM' ? 'RM'
    : (o.ato || rawMode === 'AM') ? 'AM'
    : 'SM';
  const badge = cbtcBadgeOf(effMode, sigMode, !!o.ato);

  const curStatic = tailClearStaticLimit(s, dir, o.trainLen || 0, route, {
    vmax,
    turnouts: o.turnouts,
    activeRoute: o.activeRoute,
    slowzone: o.slowzone,
    clock: o.clock,
    fault: o.fault
  });

  const grade = Number.isFinite(o.grade) ? o.grade : 0;
  const downGrade = Math.min(0, grade);
  const aSafe = Math.max(C.A_SAFE_MIN, C.A_SAFE_BASE + C.G_ACC * downGrade);
  const tReact = o.tReact != null ? o.tReact : C.T_REACT;
  // 900m只是最低预告距离。高速/下坡按实际制动距离预告，并给监督与控制各留一次反应时间。
  const previewStep = 15;
  const previewV = Number.isFinite(vAbs) ? vAbs : Math.max(0, vmax) / 3.6;
  const lookAhead = Math.max(C.LOOKAHEAD_M, previewV * previewV / (2 * aSafe)
    + previewV * Math.max(0, tReact) * 2 + C.LEADER_SAFE_MARGIN_M + previewStep);

  let vPerm = curStatic;
  let limitReason = 'static';
  let maDist = C.LOG_BAR_MAX_M;
  let vTarget = curStatic;

  const applyTarget = (distM, targetKmh, reason) => {
    const allow = parabolicSpeedAt(distM, targetKmh, aSafe, tReact);
    if (allow < vPerm) {
      vPerm = allow;
      limitReason = reason;
      vTarget = targetKmh;
    }
    if (distM >= 0 && distM < maDist && (targetKmh <= 0.1 || targetKmh < curStatic - 2)) {
      maDist = distM;
      if (allow <= vPerm + 0.5) vTarget = targetKmh;
    }
  };

  /* 1. 静态曲线/坡度前方限速变化点 */
  if (route && route.LIM && route.N > 0 && route.ds > 0) {
    const step = previewStep;
    // 只扫描线路实际前方，避免高速预告在端点外反复钳制同一采样点。
    const remaining = Math.max(0, dir > 0 ? route.N * route.ds - s : s);
    const scanDist = Math.min(lookAhead, remaining + step);
    for (let d = step; d <= scanDist; d += step) {
      const idx = cbtcClamp(Math.round((s + dir * d) / route.ds), 0, route.N);
      const vl = route.LIM[idx];
      if (vl < curStatic) {
        applyTarget(d, vl, 'curve');
      }
    }
  }

  /* 2. 前方反位侧向道岔预览 */
  if (o.turnouts && o.turnouts.length) {
    for (let i = 0; i < o.turnouts.length; i++) {
      const t = o.turnouts[i];
      const diverged = (o.activeRoute && o.activeRoute !== 'main') || (t.target > 0.05) || (t.t > 0.05);
      if (!diverged) continue;
      const gap = (t.s - s) * dir;
      if (gap > 35 && gap <= lookAhead) {
        applyTarget(gap - 35, 45, 'turnout');
      }
    }
  }

  /* 3. 前车跟踪 MA（移动闭塞）或物理安全追踪间距 */
  if (o.leaderGap != null && Number.isFinite(o.leaderGap) && o.leaderGap < lookAhead) {
    const dLead = Math.max(0, o.leaderGap - C.LEADER_SAFE_MARGIN_M);
    applyTarget(dLead, 0, 'leader');
  }

  /* 4. 固定闭塞地面信号机 + Overlap 防护 */
  if (sigMode === 'fixed' && o.nextSignal && o.nextSignal.gap < lookAhead) {
    const sg = o.nextSignal;
    const dSig = Math.max(0, sg.gap - C.SIGNAL_OVERLAP_M);
    if (sg.state === 0) applyTarget(dSig, 0, 'signal');
    else if (sg.state === 1) applyTarget(dSig, 45, 'signal');
  }

  /* 5. 计划停靠站站端防冲撞靶点（正向 stopS + 12m，反向车头须停在 stopS - trainLen，故靶点为 stopS - trainLen - 12m） */
  const st = o.targetStation;
  if (st && st.served !== false && !o.doorAtTarget && o.stopState === 'run') {
    const stopPos = dir < 0 ? (st.stopS - (o.trainLen || 0)) : st.stopS;
    const distToStop = (stopPos - s) * dir;
    if (distToStop > -C.STATION_WALL_MARGIN_M && distToStop < lookAhead) {
      const dWall = Math.max(0, distToStop + C.STATION_WALL_MARGIN_M);
      applyTarget(dWall, 0, 'station');
    }
  }

  /* 6. 模式最高限速封顶 */
  if (effMode === 'RM') {
    const rmLim = o.reverseAuth ? C.RM_REVERSE_LIMIT_KMH : C.RM_LIMIT_KMH;
    if (rmLim <= vPerm) {
      vPerm = rmLim;
      limitReason = o.reverseAuth ? 'rm_rev' : 'rm';
    }
  } else if (effMode === 'OFF') {
    vPerm = 0;
    limitReason = 'off';
    maDist = 0;
  }

  vPerm = cbtcClamp(vPerm, 0, vmax);
  const vWarn = effMode === 'NRM' ? Infinity : vPerm + C.WARN_OFFSET_KMH;
  const vSbi = effMode === 'NRM' ? Infinity : vPerm + C.SBI_OFFSET_KMH;
  const vEbi = effMode === 'NRM' ? Infinity : vPerm + C.EBI_OFFSET_KMH;

  let atpWarn = false;
  let atpSbiLatch = !!o.sbiLatched;
  let atpEbi = !!o.ebiLatched;

  if (effMode === 'NRM') {
    atpWarn = false;
    atpSbiLatch = false;
    atpEbi = false;
  } else if (effMode === 'OFF') {
    atpWarn = vKmh > 0.2;
    atpSbiLatch = vKmh > 0.2;
    if (vKmh > 2.0) atpEbi = true;
  } else {
    atpWarn = vKmh > vWarn;
    if (vKmh > vEbi) {
      atpEbi = true;
      atpSbiLatch = true;
    } else if (vKmh > vSbi) {
      atpSbiLatch = true;
    } else if (atpSbiLatch && vKmh <= Math.max(0, vPerm - C.SBI_RELEASE_MARGIN_KMH)) {
      atpSbiLatch = false;
    }
    if (atpEbi && vAbs <= 0.05 && o.ebCleared) {
      atpEbi = false;
    }
  }

  const maDistClamped = cbtcClamp(maDist, 0, C.LOG_BAR_MAX_M);
  return {
    mode: effMode,
    badge,
    vPerm,
    vTarget,
    vWarn,
    vSbi,
    vEbi,
    aSafe,
    maDist: maDistClamped,
    logTargetBar: logTargetBarRatio(maDistClamped, C.LOG_BAR_MAX_M),
    atpWarn,
    atpSbi: atpSbiLatch,
    atpSbiLatch,
    atpEbi,
    atpBrake: atpSbiLatch || atpEbi,
    limitReason
  };
}

/**
 * 停站对标精度与车门/屏蔽门联锁判定：
 * - |dist| <= tol (0.50m 默认 / 0.30m 硬核): 导通，可开门
 * - tol < dist < 15m: 欠标，doorEnable=false，需二次对标
 * - -5m < dist < -tol: 轻度冲标，doorEnable=false，需行调退行授权 (5 km/h RM)
 * - dist <= -5m: 冲出站台飞站事故
 */
function evaluateStopSpot(distM, diff) {
  const tol = diff === 'hard' ? CBTC_DEFAULTS.DOOR_TOL_HARD_M : CBTC_DEFAULTS.DOOR_TOL_DEFAULT_M;
  const d = Number.isFinite(distM) ? distM : 999;
  if (Math.abs(d) <= tol) {
    return {
      status: 'aligned',
      tol,
      doorEnable: true,
      respotNeeded: false,
      reverseAuthEligible: false,
      overrun: false
    };
  }
  if (d > tol && d < CBTC_DEFAULTS.RESPOT_MAX_M) {
    return {
      status: 'short',
      tol,
      doorEnable: false,
      respotNeeded: true,
      reverseAuthEligible: false,
      overrun: false
    };
  }
  if (d > -CBTC_DEFAULTS.OVERSHOOT_REV_MAX_M && d < -tol) {
    return {
      status: 'overshoot_auth',
      tol,
      doorEnable: false,
      respotNeeded: false,
      reverseAuthEligible: true,
      overrun: false
    };
  }
  return {
    status: d <= -CBTC_DEFAULTS.OVERSHOOT_REV_MAX_M ? 'overshoot_fail' : 'out_of_band',
    tol,
    doorEnable: false,
    respotNeeded: false,
    reverseAuthEligible: false,
    overrun: d <= -CBTC_DEFAULTS.OVERSHOOT_REV_MAX_M
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CBTC_MODES,
    CBTC_DEFAULTS,
    cbtcBadgeOf,
    logTargetBarRatio,
    tailClearStaticLimit,
    slowzoneSpeedAt,
    computeAxleBlocks,
    parabolicSpeedAt,
    computeAtpEnvelope,
    evaluateStopSpot
  };
}

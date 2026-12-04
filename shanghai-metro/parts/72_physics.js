/* ================================================================
   动力学 / 停站判定 / ATO / 车门 / 故障演练
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */
/* ---------------------------------------------------------------- 时刻 */
/* 本务在某站的计划到发：优先取运行图里「这趟车」的计划，
   取不到就回退到车站对象上的旧字段（兼容没生成运行图的加载路径）。
   HUD / 司机室 HMI / 结算记录都走这一个入口，避免三处口径不一致。 */
function planStopOf(idx) {
  const service = (typeof G !== 'undefined' && G.activeService) || (typeof path !== 'undefined' && path && path.playerService);
  if (service && typeof ttStopOf === 'function') {
    const sp = ttStopOf(service, idx);
    if (sp) return sp;
  }
  const st = (typeof path !== 'undefined' && path && path.stations[idx]) || {};
  return { arr: st.schArr, dep: st.schDep };
}

/* 当前正晚点（秒，正为晚点）。
   停稳/停站时用「现在 - 计划到达」；运行中用「预计到达 - 计划到达」。 */
function currentDelay() {
  if (typeof path === 'undefined' || !path || !path.stations[G.targetIdx]) return 0;
  const st = path.stations[G.targetIdx];
  const plan = planStopOf(G.targetIdx);
  if (G.stopState === 'stop' || G.stopState === 'dwell' || G.doorsOpen) {
    return Math.round(G.clock - plan.arr);
  }
  /* 运行中：和 AI 一样用「此刻计划应在的里程」和实际里程比。
     原来用 estimateRunTime(剩余距离, 当前速度)，列车刚起步时速度很低，
     会把 4 km 的区间估成 300 s，HUD 瞬间跳到「晚点 303 s」。 */
  const service = G.activeService || path.playerService;
  if (service && typeof ttServicePosition === 'function') {
    const schedPos = ttServicePosition(service, G.clock);
    const behind = (schedPos - G.s) * playerDirection();
    return Math.round(behind / Math.max(6, G.v));
  }
  const dd = Math.max(0, stationDist());
  const eta = G.clock + (G.v > 1 ? estimateRunTime(dd, Math.max(25, G.v * 3.6)) : 0);
  return Math.round(eta - plan.arr);
}

/* ---------------------------------------------------------------- 物理 */
/* 路线构建朝向 G.reverse 与同一线路上的本务运行方向分开。 */
function playerDirection() {
  return typeof train !== 'undefined' && train && train.dir < 0 ? -1 : 1;
}
function playerStopPos(st) {
  return st ? st.stopS - (playerDirection() < 0 ? playerTrainLen() : 0) : 0;
}
function stationDist(idx = G.targetIdx) {
  const st = path.stations[idx];
  return st ? (playerStopPos(st) - G.s) * playerDirection() : 0;
}

/* 环线终到站是合成站，没有独立站台对象，复用起点站台 */
function stationObjFor(idx) {
  const so = stationObjs[idx];
  if (so) return so;
  const st = path.stations[idx];
  return (st && st.synthetic) ? stationObjs[0] : null;
}
/* 乘降状态快照：physics 每 0.25 s 刷新一次，HUD 与关门判定都读这份数据。
   乘降未进行（未开门/已关门）时置空，消费方判空跳过。 */
function doorSideForStation(st, usesSiding = false) {
  if (!st || !st.topology || st.topology === 'island') return 1;
  if (st.topology === 'side') return -1;
  if (st.topology === 'double_island') return usesSiding ? 1 : -1;
  return 1;
}
function trainEffectiveLat(tr, s) {
  if (!tr) return -TRACK_LAT;
  const lat = tr.lateral || 0;
  if (tr.route && typeof tr.route.lateralAt === 'function') {
    return tr.route.lateralAt(s, lat, !!tr.usesPassingLoop);
  }
  return lat;
}
function playerPlatformPsd(idx = G.targetIdx) {
  const so = stationObjFor(idx);
  if (!so) return null;
  const st = path && path.stations ? path.stations[idx] : null;
  const lat = (typeof train !== 'undefined' && train) ? trainEffectiveLat(train, st ? st.stopS : G.s) : -TRACK_LAT;
  if (typeof so.psdFor === 'function') return so.psdFor(lat);
  return lat > 0 ? so.psdR : so.psdL;
}
function refreshCrowdStatus() {
  G._crowdStatusT = 0;
  const idx = G.targetIdx;
  const so = stationObjFor(idx);
  const crowd = so && so.crowd;
  const st = (crowd && typeof crowd.exchangeStatus === 'function') ? crowd.exchangeStatus() : null;
  if (!st || !st.active) { G.crowdStatus = null; return null; }
  const prev = G.crowdStatus;
  G.crowdStatus = {
    stationIndex: idx,
    remaining: st.remaining,
    total: st.total,
    done: st.done,
    penalized: !!(prev && prev.penalized)
  };
  return G.crowdStatus;
}
function playerAudioActive() {
  const ride = typeof activeRideTrain === 'function' ? activeRideTrain() : { isPlayerStock: true };
  return !!(ride && ride.isPlayerStock);
}
function playerCabToast(msg, kind, dur) {
  if (!G.walk?.active) toast(msg, kind, dur);
}
const _nativeMathRandom = Math.random;

function aiAutoClearFault() {
  if (!G.fault) return;
  const ty = G.fault.type;
  G.fault = null;
  G.hscbClosed = true;
  G.pantoUp = true;
  G.catenaryV = 1500;
  G.doorBypass = false;
  G.doorBypassCoverOpen = false;
  if (ty === 'signal') {
    G.sigMode = 'cbtc';
    if (typeof cbtcBadgeOf === 'function') G.cbtcBadge = cbtcBadgeOf(G.controlMode || (G.ato ? 'AM' : 'SM'), 'cbtc', !!G.ato);
  }
  updateHUD(true);
}

function stepPhysicsAtp(st, dir, v, speedKmh, inCab) {
  const ldr = playerLeader();
  G.leaderGap = ldr ? ldr.gap : null;
  G.leaderNo = ldr ? ldr.carNo : '';
  const pLen = typeof playerTrainLen === 'function' ? playerTrainLen() : 140;
  const sigAhead = typeof nextSignalAhead === 'function' ? nextSignalAhead() : null;
  const curGrade = path.gradeAt(G.s) * dir;
  let limit = path.atpLimit(G.s, v, dir);
  if (typeof computeAtpEnvelope === 'function') {
    const wasSbi = !!G.atpSbi;
    const env = computeAtpEnvelope({
      s: G.s, v, dir, trainLen: pLen, route: path,
      sigMode: G.sigMode,
      controlMode: G.controlMode,
      ato: !!G.ato,
      reverseAuth: !!G.reverseAuth,
      slowzone: G.slowzone,
      clock: G.clock,
      fault: G.fault,
      turnouts: (typeof IX !== 'undefined' && IX.turnouts) ? IX.turnouts : null,
      activeRoute: typeof IX !== 'undefined' ? IX.active : 'main',
      leaderGap: G.leaderGap,
      nextSignal: sigAhead,
      targetStation: st,
      stopState: G.stopState,
      doorAtTarget: !!(st && G.doorAt[G.targetIdx]),
      grade: curGrade,
      ebiLatched: !!G.atpEbi,
      sbiLatched: !!G.atpSbiLatch,
      ebCleared: !G.eb,
      diff: G.diff
    });
    limit = env.vPerm;
    G.controlMode = env.mode;
    G.cbtcBadge = env.badge;
    G.vPermitted = env.vPerm;
    G.vTarget = env.vTarget;
    G.vWarn = env.vWarn;
    G.vSbi = env.vSbi;
    G.vEbi = env.vEbi;
    G.maDist = env.maDist;
    G.logTargetBar = env.logTargetBar;
    G.limitReason = env.limitReason;
    G.atpWarn = env.atpWarn;
    G.atpSbi = env.atpSbi;
    G.atpSbiLatch = env.atpSbiLatch;
    G.atpEbi = env.atpEbi;
    G.atpBrake = env.atpBrake;
    if (env.atpSbi && !wasSbi) {
      G.atpViol++;
      playerCabToast(`ATP 常用制动干预 · 超速 > +2 km/h，降至 ${Math.max(0, Math.round(env.vPerm - 3))} km/h 后缓解`, 'bad', 3800);
      if (inCab) AUDIO.beep(true);
    }
    if (env.atpEbi && !G.eb) {
      G.atpViol++;
      triggerEB('ATP 超速干预');
    }
    if (env.atpWarn && !G.eb && inCab && (!G.atpBeepT || G.clock - G.atpBeepT >= 0.75)) {
      G.atpBeepT = G.clock;
      AUDIO.beep(true);
    }
  } else {
    if (ldr && ldr.gap < 700) {
      const track = Math.sqrt(2 * 0.85 * Math.max(0, ldr.gap - 24)) * 3.6;
      limit = Math.min(limit, track);
    }
    if (G.sigMode === 'fixed') limit = Math.min(limit, fixedBlockLimit());
    if (G.fault && G.fault.type === 'traction') limit = Math.min(limit, 40);
    if (G.slowzone && G.clock < G.slowzone.until) limit = Math.min(limit, G.slowzone.limit);
    if (typeof interlockSpeedLimit === 'function') limit = interlockSpeedLimit(G.s, limit);
    G.atpWarn = G.controlMode === 'NRM' ? false : speedKmh > limit + 3.0;
    G.atpBrake = false;
  }
  G.limit = limit;
  return limit;
}

function stepPhysicsMotion(dt, dir, v, indoor, inTunnel, sp, dynCfg, diffProf, inCab) {
  if (G.ato) { atoStep(dt); G.lever = atoCommand(); }
  else if (G.notchMode !== 'smooth') G.lever = notchToLever(G.notch);

  // 手柄 + 故障 + 车门联锁 → 牵引/制动分档（纯函数，见 58_dynamics.js）
  const split = splitTraction({
    lever: G.lever, eb: G.eb, atpBrake: G.atpBrake,
    doorsOpen: G.doorsOpen, doorT: G.doorT,
    doorBypass: !!G.doorBypass,
    hscbTripped: G.hscbClosed === false || G.pantoUp === false || (G.catenaryV != null && G.catenaryV < 750),
    isolatedDoors: G.isolatedDoors || [],
    fault: G.fault, doorWarned: G.doorWarned
  });
  const response = driveResponse(
    G._driveResponse || { traction: 0, brake: 0 },
    { traction: split.traction, brake: split.brake },
    dt,
    { eb: G.eb, tractionTauScale: diffProf.tractionTauScale, brakeTauScale: diffProf.brakeTauScale }
  );
  G._driveResponse = response;
  const traction = response.traction;
  const brake = response.brake;
  /* 纯函数只报告「哪些事件发生了」，提示与音效仍在这里做，保持行为不变 */
  for (const ev of split.events) {
    if (ev === 'fault:pantograph') {
      G.fault.warned = true;
      playerCabToast('受电弓无电流 · 牵引锁定，按 L 重启', 'bad', 5200);
      if (inCab) AUDIO.beep(true);
    } else if (ev === 'fault:door') {
      G.fault.warned = true;
      playerCabToast(`${G.fault.name}未关闭 · 牵引被锁定，按 L 切除`, 'bad', 5200);
      if (inCab) AUDIO.beep(true);
    } else if (ev === 'interlock:door') {
      playerCabToast('车门未关闭，牵引被锁定', 'warn');
      if (inCab) AUDIO.beep();
      G.doorWarned = true;
    }
  }
  if (!G.doorsOpen && G.doorT < 0.02) G.doorWarned = false;

  // 保持制动状态机（|v| < 0.15 且 B1–B7 / ATO 停站 / 开门 / EB 时投入；推牵引至 P1 起步平滑释放；否则真坡道无保持制动时允许顺坡倒溜）
  const stoppedBrake = Math.abs(v) < 0.15 && ((G.lever || 0) < -0.05 || (G.ato && G.stopState !== 'run') || G.doorsOpen || G.eb);
  if (stoppedBrake) G.holdingBrake = true;
  if (G.holdingBrake && !G.eb && !G.doorsOpen && (G.lever || 0) >= 0.15 && traction >= 0.12) {
    G.holdingBrake = false;
  }

  // 牵引/制动 + 阻力 + 坡道 + 实载客重 + 隧道阻塞 → 加速度（纯函数）
  // 硬核难度在地下段同样生效：模拟潮湿隧道轨面黏着裕度缩减与制动距离拉长（标准/新手保持标定基线）
  const rawMu = indoor ? (dynCfg?.MU_DRY || 0.33) : weatherMu();
  const isHardRail = G.diff === 'hard' && !(sp && sp.maglev);
  const muNow = indoor
    ? rawMu * (isHardRail ? 0.80 : 1.0)
    : Math.max(diffProf.minMu, rawMu * diffProf.muScale);
  const gripNow = indoor ? (isHardRail ? 0.90 : 1.0) : weatherGrip();
  let massNow = (train && train.chain) ? train.chain.m.reduce((sum, mass) => sum + mass, 0) : DYN_DEFAULTS.MASS;
  if (train && typeof train.totalMassKg === 'function') {
    massNow = train.totalMassKg();
    G.paxCount = train.totalPaxCount();
    G.totalMassKg = massNow;
    if (sp) G.loadAw = clamp(Math.round(((massNow - sp.tareKg) / Math.max(1, sp.aw2MassKg - sp.tareKg)) * 20) / 10, 0, 3);
    if (train.chain && train.chain.n > 0) {
      const mPerCar = massNow / train.chain.n;
      for (let ci = 0; ci < train.chain.n; ci++) train.chain.m[ci] = mPerCar;
    }
  }
  const gradeNow = path.gradeAt(G.s) * dir;
  const dyn = accelFromTraction({
    traction, brake, v, eb: G.eb, mass: massNow,
    tareMass: dynCfg ? dynCfg.TARE_MASS : undefined,
    aw2Mass: dynCfg ? dynCfg.AW2_MASS : undefined,
    mu: muNow,
    grip: gripNow,
    grade: gradeNow,
    inTunnel: inTunnel && !(sp && sp.maglev),
    blockageFactor: dynCfg ? dynCfg.BLOCKAGE : undefined,
    davisA: dynCfg ? dynCfg.DAVIS_A : undefined,
    davisB: dynCfg ? dynCfg.DAVIS_B : undefined,
    davisC: dynCfg ? dynCfg.DAVIS_C : undefined,
    motorRatio: dynCfg ? dynCfg.MOTOR_RATIO : undefined,
    holdingBrake: !!G.holdingBrake,
    reverseDir: !!G.reverseAuth
  }, dynCfg || undefined);
  const a = dyn.a;
  const force = dyn.force;

  /* 空转提示：只在进入空转的那一帧报一次，避免每帧刷屏 */
  G.slipping = !!dyn.slip;
  if (dyn.slip && !G._slipWarned) {
    G._slipWarned = true;
    playerCabToast(`轮对空转 · 黏着系数 ${muNow.toFixed(2)}，牵引力受限`, 'warn', 4200);
    if (inCab) AUDIO.beep(true);
  } else if (!dyn.slip) {
    G._slipWarned = false;
  }

  /* ---- 多质点车钩 + 双向速度积分（解除“焊轨”钳位，允许坡道真实溜逸） ---- */
  let aHead = a;
  const brkActive = brake > 0.01 || !!G.holdingBrake;
  if (train && train.chain && train.chain.n > 1) {
    const ch = train.chain;
    if (!ch.inited || ch.dir !== dir || Math.abs(ch.s[0] - G.s) > 2.0) {
      ch.reset(G.s, G.v, dir);
    } else {
      ch.s[0] = G.s;
      ch.v[0] = G.v;
    }
    const vNew = ch.step(a, dt, { components: dyn.components, dir, holdingBrake: !!G.holdingBrake });
    aHead = dt > 1e-6 ? (vNew - v) / dt : a;
    train.chainOffsets = ch.offsets();
    train.chainCoupler = ch.summary();
    G.coupler = train.chainCoupler;
    if (!G.couplerPeak) G.couplerPeak = { tension: 0, compression: 0 };
    if (G.coupler.tension > G.couplerPeak.tension) G.couplerPeak.tension = G.coupler.tension;
    if (G.coupler.compression < G.couplerPeak.compression) G.couplerPeak.compression = G.coupler.compression;
    if (brkActive && (v * vNew <= 0 || Math.abs(vNew) < 0.02)) {
      G.v = 0;
      for (let ci = 0; ci < ch.n; ci++) ch.v[ci] = 0;
    } else {
      G.v = vNew;
    }
  } else {
    G.v = integrateSpeed({ v, a, brake, traction, holdingBrake: !!G.holdingBrake, dt });
  }

  // 仅在平缓区段 (< 3‰) 且无坡道重力的低速轴承阻力区间消除数值蠕动；真坡道无制动必须溜逸
  if (Math.abs(G.v) < 0.02 && traction < 0.01 && !brkActive && Math.abs(gradeNow) < 0.003) G.v = 0;

  G.s += dir * G.v * dt;
  const minS = dir < 0 ? Math.min(0, playerStopPos(path.stations[0]) - 12) : 0;
  G.s = clamp(G.s, minS, path.length - 12);

  // 坡道后溜检测：非授权退行时向后位移 > 0.5m 立即触发 ATP 防溜紧急制动
  if (!G.reverseAuth && G.v < -0.01) {
    if (G.rollbackRefS == null) G.rollbackRefS = G.s;
    const rollbackM = (G.rollbackRefS - G.s) * dir;
    if (rollbackM > 0.5 && !G.eb && !G.rollbackTriggered) {
      G.rollbackTriggered = true;
      triggerEB('坡道溜逸 > 0.5m');
    }
  } else {
    G.rollbackRefS = null;
    if (Math.abs(G.v) < 0.02 && !G.eb) G.rollbackTriggered = false;
  }

  // 能耗（P3-2 & ED+EP 混合）：直接取用 blend 后的再生电制动力
  const regenForce = dyn.regenForce != null ? dyn.regenForce : 0;
  const es = energyStep({ force, regenForce, v: Math.abs(G.v), dt });
  G.energyTraction += es.traction;
  G.regen += es.regen;
  G.energy = Math.max(0, G.energyTraction - G.regen);
  G.regenOn = regenForce > 0;

  return { traction, brake, aHead };
}

function stepPhysicsStationAndPa(st, dir, onPlayerStock) {
  if (!st) return;
  const dist = stationDist();
  const tol = G.diff === 'hard' ? 0.30 : 0.50;
  G.doorEnable = G.stopState !== 'run' && Math.abs(G.v) <= 0.2 && Math.abs(dist) <= tol;
  if (G.stopState === 'run') {
    /* ATO 进站时禁止在 1~2 m 处因制动滞后提前判停；压进 ±0.42 m 再停稳对门 */
    const atoPrecision = G.ato && !G.eb && G.atoState === 'run';
    const inStopBand = atoPrecision ? (Math.abs(dist) <= 0.42 || dist < -0.1) : (dist > -5.0 && dist < 15.0);
    if (Math.abs(G.v) < 0.05 && !G.rollbackTriggered && inStopBand) {
      onStopped(st, dist);
    } else if (dist <= -5.0 && (G.v > 0.4 || (!G.doorAt[st.index] && Math.abs(G.v) < 0.05))) {
      missedStation(st);
    }
  } else if (G.stopState === 'stop') {
    if ((G.respotNeeded || G.reverseAuth) && Math.abs(G.v) > 0.12 && dist > -5.0 && dist < 15.0) {
      // 欠标二次对标前移或授权 5km/h 退行回标期间不提前离开本站
      G.stopState = 'run';
      G.doorEnable = false;
    } else if (!G.respotNeeded && !G.reverseAuth && G.v > 0.5) {
      onDeparture(st);
    }
  }
  if (G.stopState === 'dwell' && Math.abs(G.v) > 0.5) {
    // 门未关强行牵引（已被联锁阻止，这里兜底）
    G.v = 0;
  }
  // 活塞风：高速通过或进入隧道时
  if (G.v > 9 && G.targetIdx >= 0 && !G.announced['w' + G.targetIdx] && dist < 260 && dist > 200) {
    G.announced['w' + G.targetIdx] = true;
    if (onPlayerStock) {
      const tunnel = path.frameAt(G.s).pos.y < -2;
      AUDIO.windGust(tunnel ? 1.15 : 0.7);
    }
  }
  // 下一站完整报站：出站滑行离开站台区段后立即播报，留足 14~57 秒整段播完不截断
  if (G.stopState === 'run' && (G.targetIdx > 0 || dir < 0) && !G.announced['next' + G.targetIdx]) {
    const movedSinceDep = (G.s - (G.depFromS || 0)) * dir;
    if ((movedSinceDep >= 16 || G.v >= 4.2) && dist > 150) {
      G.announced['next' + G.targetIdx] = true;
      const isTermNext = isLastServed(G.targetIdx);
      if (onPlayerStock) {
        const destZh = G.destZh || (path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0] && path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0].zh) || '';
        AUDIO.playStationPA('next', st, {
          lineBadge: line.badge,
          destZh,
          isTerm: isTermNext,
          isLoop: !!(routeDef && routeDef.loop),
          isExpress: !!G.stopPlan,
          serviceKind: G.serviceKind
        });
      }
    }
  }
  // 到站广播只在近站且实际接近时触发；按当前速度重算，慢行/候信号不提前报到。
  if (G.stopState === 'run' && (G.targetIdx > 0 || dir < 0) && !G.announced['arr' + G.targetIdx]
      && G.v > 0.5 && dist > 0 && dist <= 100) {
    let estDur = 17;
    if (typeof paPickClip === 'function') {
      const destZh = G.destZh || (path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0] && path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0].zh) || '';
      const probe = paPickClip(line.badge, st.zh, 'arr', {
        destZh, isTerm: isLastServed(G.targetIdx), isLoop: !!(routeDef && routeDef.loop)
      });
      if (probe && probe.clip && probe.clip.dur) estDur = probe.clip.dur;
    }
    if (dist <= paArrivalLeadDistance(G.v, estDur)) {
      G.announced['arr' + G.targetIdx] = true;
      const isTermArr = isLastServed(G.targetIdx);
      if (onPlayerStock) {
        const destZh = G.destZh || (path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0] && path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0].zh) || '';
        AUDIO.playStationPA('arr', st, {
          lineBadge: line.badge,
          destZh,
          isTerm: isTermArr,
          isLoop: !!(routeDef && routeDef.loop),
          isExpress: !!G.stopPlan,
          serviceKind: G.serviceKind
        });
      }
      if (!G.hudMinimal) playerCabToast(`准备对标停车 · ${st.zh}`, 'info', 3400);
    }
  }
}

function stepPhysicsDoorsAndDriveHud(dt, st, limit, dynCfg, diffProf, traction, brake, aHead) {
  /* Keep P4 leaf animation on the same live door-authorization circuit as the existing PSD.
     The lock blocks opening only; the ordinary door controller still owns opening/closing. */
  /* A future target is not platform occupancy: a leading AI may still be boarding there.
     onStopped/onDeparture already own the stop/dwell/run phase transitions. */
  const ownsPlatform = G.stopState === 'stop' || G.stopState === 'dwell';
  const activePsd = ownsPlatform && typeof playerPlatformPsd === 'function' ? playerPlatformPsd() : null;
  const p4Interlock = typeof shmetroP4InterlockState === 'function'
    ? shmetroP4InterlockState({ doorEnable: G.doorEnable, speed: G.v, stopStatus: G.stopStatus })
    : { locked: G.doorEnable !== true || Math.abs(G.v) > 0.2, reason: G.stopStatus || 'door-not-authorized' };
  if (typeof syncShmetroP4PlayerDoorLock === 'function') syncShmetroP4PlayerDoorLock(activePsd, p4Interlock);
  if (activePsd && typeof activePsd.setService === 'function') activePsd.setService({ line, route: path, direction: G.dir, destination: train.destination });
  const target = G.doorsOpen ? 1 : 0;
  if (G.doorT !== target) {
    G.doorT += Math.sign(target - G.doorT) * dt * 0.33;
    G.doorT = clamp(G.doorT, 0, 1);
    train.setDoorT(G.doorT);
    if (activePsd) activePsd.setOpen(G.doorT);
  }

  G._crowdStatusT = (G._crowdStatusT || 0) + dt;
  if (G._crowdStatusT >= 0.25) refreshCrowdStatus();

  const comfortNow = comfortStep(
    G._drivePrevA,
    aHead,
    dt,
    G._driveComfort || { jerk: 0, comfort: 100 },
    { jerkLimit: diffProf.jerkLimit }
  );
  G._drivePrevA = aHead;
  G._driveComfort = comfortNow;
  const mode = G.notchMode === 'smooth' ? 'smooth' : 'notch';
  const driveNotch = G.ato || mode === 'smooth'
    ? nearestNotch(G.lever)
    : clamp(Number.isFinite(G.notch) ? Math.round(G.notch) : 0, -7, 4);
  const brkSrv = (dynCfg && dynCfg.BRK_SRV) || BRK_SRV;
  const stopDist = stationDist();
  const recKmh = st
    ? Math.min(limit, Math.sqrt(2 * (0.85 * brkSrv) * Math.max(0, stopDist - 8)) * 3.6)
    : limit;
  G.drive = {
    notch: driveNotch,
    label: notchLabel(driveNotch, G.eb),
    traction,
    brake,
    a: aHead,
    jerk: comfortNow.jerk,
    comfort: comfortNow.comfort,
    recKmh,
    stopDist,
    mode
  };
}

function physics(dt) {
  if (typeof updateWalkTimer === 'function') updateWalkTimer(dt);
  if (G.aiTakeover && G.fault) aiAutoClearFault();
  if (G.fault && G.fault.caseId === 'hscb_trip' && G.fault.transientUntil != null && G.clock >= G.fault.transientUntil && G.catenaryV < 1500) {
    G.catenaryV = 1500;
    if (!G.walk?.active && !G.fault.vRestoredNotified) {
      G.fault.vRestoredNotified = true;
      playerCabToast('接触网网压恢复 DC 1500V · 主手柄回零后请闭合 HSCB 按钮', 'info', 4200);
    }
  }
  if (G.mode === 'driving' && !G.walk?.active && (G.v > 0.4 || Math.abs(G.lever) > 0.01)) {
    G.driveTime = (G.driveTime || 0) + dt;
    if (G.ato && !G.aiTakeover) G.atoTime = (G.atoTime || 0) + dt;
  }
  const onPlayerStock = playerAudioActive();
  const inCab = !G.walk?.active;
  const st = path.stations[G.targetIdx];
  const dir = playerDirection();
  const v = G.v;
  const speedKmh = v * 3.6;
  const indoor = path.frameAt(G.s).pos.y < -2;
  const sp = (typeof train !== 'undefined' && train && train.spec)
    ? train.spec
    : (typeof lineConsistSpec === 'function' && typeof line !== 'undefined' && line ? lineConsistSpec(line) : null);
  const dynCfg = sp ? sp.dynCfg : null;
  const platHalfNow = (typeof path !== 'undefined' && path && path.platHalf) || 70;
  const inTunnel = indoor && !(path.stations && path.stations.some(s2 => s2.y < -2 && Math.abs(G.s - s2.s) < platHalfNow + 4));
  const diffProf = typeof difficultyProfile === 'function'
    ? difficultyProfile(G.diff)
    : { muScale: 1, minMu: 0, tractionTauScale: 1, brakeTauScale: 1, stopFullTol: 0.35, stopSlope: 26, jerkLimit: 0.75 };

  const limit = stepPhysicsAtp(st, dir, v, speedKmh, inCab);
  const motion = stepPhysicsMotion(dt, dir, v, indoor, inTunnel, sp, dynCfg, diffProf, inCab);
  stepPhysicsStationAndPa(st, dir, onPlayerStock);
  stepPhysicsDoorsAndDriveHud(dt, st, limit, dynCfg, diffProf, motion.traction, motion.brake, motion.aHead);
}
function triggerEB(reason) {
  if (G.eb) return;
  G.eb = true;
  G.ebCount++;
  G.penalties += 15;
  G.lever = 0;
  G.notch = 0;
  if (G.exam) {
    examEvent('eb', false);
    if (/ATP/i.test(reason)) examEvent('atp', false);
  }
  if (!G.walk?.active) {
    AUDIO.beep(true);
    toast('紧急制动 · ' + reason, 'bad', 4200);
  }
}

function releaseEB() {
  if (!G.eb) return false;
  if (Math.abs(G.v) > 0.3) {
    playerCabToast('列车尚未停稳，不能缓解紧急制动', 'warn', 2600);
    if (!G.walk?.active) AUDIO.beep();
    return false;
  }
  G.eb = false;
  G.atpEbi = false;
  G.atpSbiLatch = false;
  G.atpSbi = false;
  G.atpBrake = false;
  G.lever = 0;
  G.notch = 0;
  if (playerAudioActive()) AUDIO.hiss(0.45, 0.05);
  playerCabToast('紧急制动已缓解 · 可重新牵引（W）', 'good', 3600);
  updateHUD(true);
  return true;
}

function setControlMode(mode) {
  if (G.mode !== 'driving') return false;
  const target = String(mode || '').toUpperCase();
  if (!['OFF', 'RM', 'SM', 'AM', 'NRM'].includes(target)) return false;
  if (target !== 'AM' && G.ato) G.ato = false;
  if (target === 'AM') {
    toggleATO(true);
    return true;
  }
  if (target !== 'RM' && G.reverseAuth) G.reverseAuth = false;
  G.controlMode = target;
  G.cbtcBadge = typeof cbtcBadgeOf === 'function' ? cbtcBadgeOf(target, G.sigMode, false) : target;
  if (target === 'RM') {
    const rLim = G.reverseAuth ? 5 : 25;
    G.vPermitted = Math.min(G.vPermitted || rLim, rLim);
    G.limit = G.vPermitted;
  } else if (target === 'OFF') {
    G.vPermitted = 0;
    G.limit = 0;
  } else if (target === 'NRM') {
    G.atpWarn = false; G.atpSbi = false; G.atpSbiLatch = false; G.atpEbi = false; G.atpBrake = false;
  }
  const labels = {
    OFF: '驾驶模式 OFF · 车载控车已隔离',
    RM: 'RM 限制人工模式 · ATP 限速 25 km/h',
    SM: 'SM ATP 监督人工模式 · 连续速度保护',
    NRM: 'NRM 非限制人工模式 · ATP 监督已切除（谨慎驾驶）'
  };
  playerCabToast(labels[target] || target, target === 'NRM' || target === 'OFF' ? 'warn' : 'info', 3600);
  if (!G.walk?.active) AUDIO.beep();
  updateHUD(true);
  return true;
}

function authorizeReverseSpot() {
  if (G.mode !== 'driving' || G.paused) return false;
  if (G.doorsOpen) { playerCabToast('请先确认车门关闭后再申请退行', 'warn'); return false; }
  if (Math.abs(G.v) > 0.1) { playerCabToast('列车尚未停稳，不能授权退行', 'warn'); return false; }
  const st = path && path.stations ? path.stations[G.targetIdx] : null;
  if (!st) return false;
  const dist = stationDist();
  const tol = G.diff === 'hard' ? 0.30 : 0.50;
  if (!(dist > -5.0 && dist < -tol)) {
    playerCabToast('仅允许轻度冲标（-5.0m ~ 标外）申请 5 km/h 授权退行', 'warn', 3600);
    if (!G.walk?.active) AUDIO.beep();
    return false;
  }
  if (G.ato) G.ato = false;
  G.reverseAuth = true;
  G.respotNeeded = false;
  G.rollbackRefS = null;
  G.controlMode = 'RM';
  G.stopStatus = 'overshoot_auth';
  G.cbtcBadge = 'RM';
  G.vPermitted = 5;
  G.limit = 5;
  G.vWarn = 5.8;
  G.vSbi = 7;
  G.vEbi = 10;
  playerCabToast(
    G.touchMode
      ? '已获行调退行授权 · RM 限速 5 km/h，点【+】或右拖滑条慢速倒回标内，停稳后即可开门'
      : '已获行调退行授权 · RM 限速 5 km/h，按 W 慢速倒回标内后制动停稳',
    'good', 5200
  );
  if (!G.walk?.active) AUDIO.beep();
  updateHUD(true);
  return true;
}

/* ---------------- ATO 自动运行 ---------------- */
function toggleATO(force) {
  if (G.mode !== 'driving') return;
  const on = force === undefined ? !G.ato : !!force;
  if (on && G.dutyTrackExplicit === 'manual_master') {
    playerCabToast('手动大师赛锁定 SM 控车 · 禁止启用 ATO', 'warn', 3200);
    if (!G.walk?.active) AUDIO.beep();
    return;
  }
  if (on === G.ato) return;
  G.ato = on;
  G.reverseAuth = false;
  if (on) {
    G.controlMode = 'AM';
    G.cbtcBadge = typeof cbtcBadgeOf === 'function' ? cbtcBadgeOf('AM', G.sigMode, true) : 'AM-C';
    G.atoState = G.doorsOpen ? 'dwell' : (G.stopState === 'run' ? 'run' : 'stopped');
    G.atoTimer = G.doorsOpen ? Math.max(0, (routeDef.dwell || 30) - 7) : 0;
    if (G.stopState === 'stop') G.atoState = 'stopped';
    playerCabToast('ATO 自动运行已启用 · 按 A 退出自动运行', 'good', 4200);
    if (!G.walk?.active) AUDIO.beep();
  } else {
    if (G.controlMode === 'AM') G.controlMode = 'SM';
    G.cbtcBadge = typeof cbtcBadgeOf === 'function' ? cbtcBadgeOf(G.controlMode, G.sigMode, false) : 'SM-C';
    playerCabToast('ATO 已退出 · 手动驾驶（SM ATP 监督）', 'info', 2600);
  }
  updateHUD(true);
}

function atoStep(dt) {
  const st = path.stations[G.targetIdx];
  switch (G.atoState) {
    case 'run':
      if (G.eb) {
        G.atoTimer += dt;
        if (G.v < 0.1 && G.atoTimer > 2.2) { releaseEB(); G.atoTimer = 0; }
      } else if (G.stopState === 'stop' && G.v < 0.05) {
        G.atoState = 'stopped'; G.atoTimer = 0;
      }
      break;
    case 'stopped':
      G.atoTimer += dt;
      if (G.atoTimer > 1.2) {
        openDoors();
        if (G.doorsOpen) { G.atoState = 'dwell'; G.atoTimer = 0; }
        else if (G.atoTimer > 7) {
          G.ato = false;
          playerCabToast('ATO 未能对准站台，已切换人工驾驶', 'bad', 4200);
        }
      }
      break;
    case 'dwell': {
      G.atoTimer += dt;
      /* 停站时长按运行图计划发车时刻：早到多等，晚点只停最短办客时间。
         提前 5 s 关门（关门动画约 3 s + 出发确认 1.5 s）。 */
      const plan = planStopOf(G.targetIdx);
      const closeAt = plan && plan.dep != null ? plan.dep - 5 : null;
      const wantClose = G.aiTakeover
        ? (G.atoTimer > (isLastServed(G.targetIdx) ? 40 : 9))
        : (closeAt != null ? (G.atoTimer > 8 && G.clock >= closeAt) : G.atoTimer > (routeDef.dwell || 30));
      if (!G.doorsOpen && G.doorT < 0.02) { G.atoState = 'waitdepart'; G.atoTimer = 0; }
      else if (wantClose) { closeDoors(); G.atoTimer = 0; }
      break;
    }
    case 'waitdepart':
      G.atoTimer += dt;
      if (G.atoTimer > 1.5) {
        if (G.aiTakeover && isLastServed(G.targetIdx)) { G.atoState = 'terminal'; break; }
        if (G.aiTakeover && G.autoEntryGap != null
          && !aiEntryReady(playerDirection(), { entryGap: G.autoEntryGap }, true)) break;
        G.autoEntryGap = null;
        G.atoState = 'depart'; G.atoTimer = 0;
      }
      break;
    case 'depart':
      if (G.stopState === 'run') { G.atoState = 'run'; G.atoTimer = 0; }
      break;
  }
}

function atoCommand() {
  const st = path.stations[G.targetIdx];
  if (!st || G.eb || G.atpBrake) return 0;
  if (G.doorsOpen || G.doorT > 0.03) return 0;
  const v = G.v;
  if (G.atoState === 'depart') {
    if (G.aiTakeover && G.leaderGap != null && G.leaderGap < AI_DEFAULTS.AI_MIN_GAP) return 0;
    return v < 3.2 ? 0.55 : 0;
  }
  if (G.atoState !== 'run') return 0;

  const d = stationDist();
  if (d <= 0.14) return v > 0.04 ? -0.9 : 0;

  const vPermKmh = Number.isFinite(G.vPermitted) ? G.vPermitted : path.atpLimit(G.s, v, playerDirection());
  let vLim = Math.min(path.vmax - 1, Math.max(0, vPermKmh - 2.0)) * KMH;
  if (G.aiTakeover && G.leaderGap != null && G.leaderGap < 700) {
    const safeV = aiSafeSpeed(G.leaderGap, 0.95, AI_DEFAULTS.AI_REACTION, AI_DEFAULTS.AI_MIN_GAP);
    vLim = Math.min(vLim, safeV);
    if (safeV < 0.06) return v > 0.02 ? -0.95 : 0;
  }

  /* ATO 也按图运行（P1-2 的延伸）：用剩余距离与计划到达剩余时间反解巡航速度。
     否则 ATO 会以线路限速一路追上前车，被压住后逐站累积晚点。
     手动驾驶不受影响——司机本来就可以选择跑到限速。 */
  const plan = planStopOf(G.targetIdx);
  if (path.vmax <= 120 && plan && plan.arr != null && typeof ttSolveCruiseFrom === 'function') {
    const tLeft = plan.arr - G.clock;
    if (tLeft > 0 && d > 1) {
      const vC = ttSolveCruiseFrom(d, tLeft, v, path.vmax, 1.3, 0.95);
      vLim = Math.min(vLim, Math.max(vC, d > 30 ? 3 : 0));
    }
  }

  // 临时限速按时间持续下降：预测同一0.65s时域内的目标，不能只预测车速。
  const trackedLimit = vLim;
  let timedLimitDecel = 0;
  if (G.slowzone && G.clock < G.slowzone.until) {
    const currentCap = Math.max(0, slowzoneSpeedAt(G.slowzone, G.clock) - 2.0) * KMH;
    const futureCap = Math.max(0, slowzoneSpeedAt(G.slowzone, Math.min(G.clock + 0.65, G.slowzone.until)) - 2.0) * KMH;
    if (futureCap < Math.min(currentCap, vLim)) {
      timedLimitDecel = (Math.min(currentCap, vLim) - futureCap) / 0.65;
      vLim = Math.min(vLim, futureCap);
    }
  }

  /* 速度平方沿里程积分：末段先柔和降到0.32m/s²，20→80m之间连续过渡。
     相同包络同时决定目标速度和前馈减速度，避免刚松制动又跳回大牵引。 */
  const x = Math.max(0, d - 0.08);
  const farDecel = path.vmax > 120 ? 0.72 : 0.65;
  const nearDecel = 0.32;
  const ramp = clamp((x - 20) / 60, 0, 1);
  const curveDecel = nearDecel + (farDecel - nearDecel) * ramp;
  const brakeArea = nearDecel * x + (farDecel - nearDecel)
    * (30 * ramp * ramp + Math.max(0, x - 80));
  const reserve = nearDecel * 0.65;
  const vStop = Math.sqrt(2 * brakeArea + reserve * reserve) - reserve;
  const vT = Math.min(vLim, vStop);

  const sp = typeof train !== 'undefined' && train && train.spec;
  const cfg = sp && sp.dynCfg;
  const grade = path.gradeAt(G.s) * playerDirection();
  const indoor = path.frameAt(G.s).pos.y < -2;
  const diff = difficultyProfile(G.diff);
  const rawMu = indoor ? ((cfg && cfg.MU_DRY) || 0.33) : weatherMu();
  const hardRail = G.diff === 'hard' && !(sp && sp.maglev);
  const grip = indoor ? (hardRail ? 0.90 : 1) : weatherGrip();
  const mu = indoor ? rawMu * (hardRail ? 0.80 : 1) : Math.max(diff.minMu, rawMu * diff.muScale);
  const mass = G.totalMassKg || (cfg && cfg.MASS) || DYN_DEFAULTS.MASS;
  const model = { v: Math.max(0.05, v), grade, mass, mu, grip, inTunnel: indoor && !(sp && sp.maglev) };
  const coast = accelFromTraction({ ...model, traction: 0, brake: 0 }, cfg || undefined).a;
  const power = accelFromTraction({ ...model, traction: 1, brake: 0 }, cfg || undefined).a - coast;
  const brake = coast - accelFromTraction({ ...model, traction: 0, brake: 1 }, cfg || undefined).a;
  const response = G._driveResponse || { traction: 0, brake: 0 };
  const appliedA = coast + power * response.traction - brake * response.brake;
  const predictedV = v + appliedA * 0.65;
  const approaching = vStop <= vLim + 0.05;
  let feedForward = approaching ? -curveDecel * (vStop / Math.max(0.05, vStop + reserve)) : 0;
  if (timedLimitDecel > 0 && vLim <= vStop + 0.05) feedForward = Math.min(feedForward, -timedLimitDecel);
  /* ATP下行包络本身也在减速，不能只等速度误差积累后才制动。 */
  const fallingLimit = ['curve', 'leader', 'signal', 'turnout', 'station'].includes(G.limitReason)
    && vPermKmh > (G.vTarget || 0) + 0.5 && trackedLimit >= Math.max(0, vPermKmh - 2.0) * KMH - 0.01;
  if (!approaching && fallingLimit) {
    const safeDecel = Math.max(0.45, 0.88 + 9.81 * Math.min(0, grade));
    feedForward = Math.min(feedForward, -safeDecel * Math.max(0, v) / Math.max(0.1, v + safeDecel * 0.65));
  }
  const wantedA = feedForward + (vT - predictedV) * 0.85;
  const effort = wantedA - coast;
  if (effort < -0.02) return -clamp(-effort / Math.max(0.1, brake), 0, 1);
  /* 常用制动尚未缓解时先惰行；安全减速指令不受这个牵引等待限制。 */
  if (response.brake > 0.04) return 0;
  if (effort > 0.02 && vLim > 0.02) return clamp(effort / Math.max(0.1, power), 0, 1);
  return 0;
}
function onStopped(st, dist) {
  const prevStatus = G.stopStatus;
  G.reverseAuth = false;
  G.rollbackRefS = null;
  if (G.controlMode === 'RM' && prevStatus === 'overshoot_auth') {
    G.controlMode = G.ato ? 'AM' : 'SM';
    G.cbtcBadge = typeof cbtcBadgeOf === 'function' ? cbtcBadgeOf(G.controlMode, G.sigMode, !!G.ato) : G.controlMode;
  }
  const spot = typeof evaluateStopSpot === 'function'
    ? evaluateStopSpot(dist, G.diff)
    : { status: Math.abs(dist) <= 0.5 ? 'aligned' : (dist > 0 ? 'short' : 'overshoot_auth'), tol: 0.5, doorEnable: Math.abs(dist) <= 0.5, respotNeeded: dist > 0.5 && dist < 15 };

  G.stopState = 'stop';
  G.stopErr = (G.s - playerStopPos(st)) * playerDirection();
  G.doorEnable = !!spot.doorEnable;
  G.respotNeeded = !!spot.respotNeeded;
  G.stopStatus = spot.status;

  if (spot.status === 'short') {
    if (!G.announced['respot_' + G.targetIdx]) {
      G.announced['respot_' + G.targetIdx] = true;
      G.penalties += 4;
    }
    playerCabToast(`欠标 ${dist.toFixed(2)}m（需 ≤ ±${spot.tol.toFixed(2)}m）· 车门联锁封锁，请推小牵引二次对标（-4 分）`, 'warn', 5200);
    if (!G.walk?.active) AUDIO.beep();
    return;
  }
  if (spot.status === 'overshoot_auth') {
    if (!G.announced['over_' + G.targetIdx]) {
      G.announced['over_' + G.targetIdx] = true;
      G.penalties += 6;
    }
    playerCabToast(
      G.touchMode
        ? `冲标 ${Math.abs(dist).toFixed(2)}m · 禁开站台门！请点右下方【授权退行】倒回标内，或向前直接越站`
        : `冲标 ${Math.abs(dist).toFixed(2)}m · 禁开站台门！按 B 或点击屏幕【授权退行】申请退行（5 km/h）`,
      'bad', 5800
    );
    if (!G.walk?.active) AUDIO.beep(true);
    return;
  }
  if (spot.status === 'overshoot_fail') {
    missedStation(st);
    return;
  }

  if (G.exam) examEvent('stop', Math.abs(dist));
  const e = Math.abs(G.stopErr);
  const diffProf = typeof difficultyProfile === 'function'
    ? difficultyProfile(G.diff)
    : { stopFullTol: 0.35, stopSlope: 26 };
  const base = typeof stopPrecisionScore === 'function'
    ? stopPrecisionScore(G.stopErr, G.diff)
    : (e <= 0.35 ? 100 : clamp(100 - 26 * e, 0, 100));
  G.stopScore = base;
  if (e <= diffProf.stopFullTol) {
    playerCabToast(`停车精准 · 偏差 ${(G.stopErr >= 0 ? '+' : '')}${G.stopErr.toFixed(2)} m  ·  +100（车门回路导通）`, 'good', 5000);
    if (!G.walk?.active) AUDIO.chime('info');
  } else {
    playerCabToast(`停稳对标 · 偏差 ${(G.stopErr >= 0 ? '+' : '')}${G.stopErr.toFixed(2)} m  ·  +${Math.round(base)}（允许开门）`, 'good', 4600);
  }
  if (G.targetIdx > 0 || playerDirection() < 0) {
    const plan = planStopOf(G.targetIdx);
    const prevRec = G.results.find(r => r.idx === G.targetIdx);
    if (prevRec) {
      prevRec.err = G.stopErr; prevRec.stopScore = base;
      prevRec.arrClock = G.clock; prevRec.arrDelay = Math.round(G.clock - plan.arr);
    } else {
      G.results.push({
        idx: G.targetIdx, zh: st.zh, err: G.stopErr, stopScore: base,
        arrClock: G.clock, schArr: plan.arr, arrDelay: Math.round(G.clock - plan.arr), depDelay: 0, punc: 0
      });
    }
  }
  if ((G.targetIdx > 0 || playerDirection() < 0) && !G.announced['arr' + G.targetIdx]) {
    G.announced['arr' + G.targetIdx] = true;
    if (playerAudioActive()) {
      const isTermArr = isLastServed(G.targetIdx);
      const destZh = G.destZh || (path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0] && path.stations[playerDirection() > 0 ? path.stations.length - 1 : 0].zh) || '';
      AUDIO.playStationPA('arr', st, {
        lineBadge: line.badge,
        destZh,
        isTerm: isTermArr,
        isLoop: !!(routeDef && routeDef.loop),
        isExpress: !!G.stopPlan,
        serviceKind: G.serviceKind
      });
    }
  }
}

function onDeparture(st) {
  if (G.exam && st.index === 0) examEvent('depart', G.clock - st.schDep);
  if (G.exam && st.index > 0 && !G.doorAt[st.index]) examEvent('door', false);
  G.stopState = 'run';
  G.doorEnable = false;
  G.respotNeeded = false;
  G.reverseAuth = false;
  G.stopStatus = 'run';
  G.depFromS = G.s;
  const rec = G.results.find(r => r.idx === G.targetIdx);
  const delay = G.clock - planStopOf(G.targetIdx).dep;
  if (rec) {
    rec.depClock = G.clock; rec.depDelay = delay;
    rec.punc = clamp(100 - 1.5 * Math.abs(delay), 0, 100);
  }
  const prevIdx = G.targetIdx;
  G.announced['a' + prevIdx] = false;
  const nxIdx = nextServedIdx(prevIdx);
  if (nxIdx < path.stations.length) {
    G.targetIdx = nxIdx;
    G.announced['next' + nxIdx] = false;
    G.announced['arr' + nxIdx] = false;
    const nx = path.stations[nxIdx];
    if (!G.hudMinimal) playerCabToast(`准点离站 · 前往 ${nx.zh}`, 'info', 2400);
    // 关闭已离开车站的屏蔽门
    const prevPsd = playerPlatformPsd(prevIdx);
    if (prevPsd) prevPsd.setOpen(0);
  }
  updateTimetable();
}

function missedStation(st) {
  playerCabToast(`冲出站台未停妥 · ${st.zh} 飞站越站（-30 分）`, 'bad', 5000);
  if (G.exam) { examEvent('door', false); examEvent('stop', 99); }
  G.penalties += 30;
  G.doorEnable = false;
  G.respotNeeded = false;
  G.reverseAuth = false;
  G.stopStatus = 'run';
  const prevIdx = G.targetIdx;
  const prevRec = G.results.find(r => r.idx === prevIdx);
  if (!prevRec) {
    G.results.push({ idx: prevIdx, zh: st.zh, err: 99, stopScore: 0, arrClock: G.clock, schArr: planStopOf(prevIdx).arr, arrDelay: 99, punc: 0 });
  }
  G.stopState = 'run';
  const prevPsd = playerPlatformPsd(prevIdx);
  if (prevPsd) prevPsd.setOpen(0);
  const nxIdx = nextServedIdx(prevIdx);
  if (nxIdx < path.stations.length) {
    G.targetIdx = nxIdx;
    G.depFromS = G.s;
    G.announced['next' + nxIdx] = false;
    G.announced['arr' + nxIdx] = false;
    updateTimetable();
  } else {
    finishService();
  }
}
/* ---------------------------------------------------------------- 门控 */
function openDoors(sideReq) {
  if (G.mode !== 'driving' || G.paused) return;
  if (G.doorsOpen) return;
  const st = path.stations[G.targetIdx];
  const inCab = !G.walk?.active;
  if (Math.abs(G.v) > 0.2) { playerCabToast('列车未停稳，车门不能开启', 'warn'); if (inCab) AUDIO.beep(); return; }
  if (!st) return;
  const dist = stationDist();
  const spot = typeof evaluateStopSpot === 'function'
    ? evaluateStopSpot(dist, G.diff)
    : { status: Math.abs(dist) <= 0.5 ? 'aligned' : (dist > 0 ? 'short' : 'overshoot_auth'), tol: 0.5, doorEnable: Math.abs(dist) <= 0.5 };
  if (!spot.doorEnable) {
    G.doorEnable = false;
    const hint = spot.status === 'short'
      ? `欠标 ${dist.toFixed(2)}m（需 ≤ ±${spot.tol.toFixed(2)}m），请推小牵引二次对标`
      : spot.status === 'overshoot_auth'
        ? `冲标 ${Math.abs(dist).toFixed(2)}m，禁开站台门，请先按 B 授权退行`
        : '未对准停车标，安全回路未导通';
    playerCabToast(`车门联锁拒绝 · ${hint}`, 'bad', 4200);
    if (inCab) AUDIO.beep(true);
    return;
  }
  if (G.stopState !== 'stop' && G.stopState !== 'dwell') { playerCabToast('当前不在停站状态', 'warn'); return; }
  const expectedSide = doorSideForStation(st, !!(typeof train !== 'undefined' && train && train.usesPassingLoop));
  if (sideReq === 'L' || sideReq === 'R') {
    const reqNum = sideReq === 'R' ? -1 : 1;
    if (reqNum !== expectedSide && !G.ato) {
      if (G.dutyTrackExplicit === 'standard_duty' || G.dutyTrackExplicit === 'manual_master' || G.dutyLocked) {
        G.wrongDoorSideCount = (G.wrongDoorSideCount || 0) + 1;
        G.penalties += 25;
        const recW = G.results.find(r => r.idx === G.targetIdx);
        if (recW) recW.stopScore = 0;
        playerCabToast(`⚠ 站台侧向开错车门！站台在${expectedSide > 0 ? '左' : '右'}侧，本站零分红牌 (-25 分)`, 'bad', 5400);
      } else {
        playerCabToast(`本站在${expectedSide > 0 ? '左' : '右'}侧开门 · 请点击${expectedSide > 0 ? '左(O)' : '右(Shift+O)'}开门按钮`, 'warn', 3600);
      }
      if (inCab) AUDIO.beep(true);
      return;
    }
  }
  G.doorEnable = true;
  if (typeof train !== 'undefined' && train) {
    train.doorSide = expectedSide;
  }
  G.doorsOpen = true;
  G._doorOpenClock = G.clock;
  G.stopState = 'dwell';
  G.doorAt[G.targetIdx] = true;
  /* 运营日：大客流站点办客即记为已服务（P2-2/P2-4 满意度） */
  if (typeof sessionCrowdServed === 'function') sessionCrowdServed(G.targetIdx);
  if (playerAudioActive()) {
    AUDIO.hiss(1.1, 0.05);
    setTimeout(() => { if (playerAudioActive()) AUDIO.thud(); }, 340);
    AUDIO.chime('open');
  }
  playerCabToast('车门开启 · 请确认站台安全', 'good', 3000);
  if (!G.aiTakeover && !G.walk?.active) maybeFault();
  const rec = G.results.find(r => r.idx === G.targetIdx);
  if (rec) {
    rec.arrDelay = Math.round(G.clock - planStopOf(G.targetIdx).arr);
  }
  if (isLastServed(G.targetIdx)) {
    const ridingPlayerStock = !!(G.walk?.active && G.walk.inTrain && !G.walk.inTrain.aiRef && G.walk.inTrain.trainRef === train);
    const shouldFinish = !G.walk?.active || ridingPlayerStock;
    G.finishTimer = shouldFinish ? 6 : -1;
    const plan = planStopOf(G.targetIdx);
    const rec2 = G.results.find(r => r.idx === G.targetIdx);
    if (rec2) {
      rec2.punc = clamp(100 - 1.5 * Math.abs(G.clock - plan.arr), 0, 100);
      rec2.depDelay = G.clock - plan.arr;
    }
    if (!G.walk?.active) toast('终到站 · 本次值乘即将结束', 'good', 5000);
    else if (ridingPlayerStock) toast('本务已终到 · 即将进入值乘结算', 'good', 5000);
  }
}
/* ---------------- 故障演练（真实多步因果排故状态机） ---------------- */
const FAULT_TYPES = [
  { type: 'door', w: 0.28, make: (rng = Math.random) => {
      const car = 2 + Math.floor(rng() * 3);
      const doorIdx = 1 + Math.floor(rng() * 3);
      const doorId = `${car}-${doorIdx}`;
      return {
        caseId: 'door_jam', car, doorId, step: 0, reopenTried: false,
        name: `${car}车${doorIdx}门防夹死锁`,
        brief: `${doorId} 车门异物防夹三次死锁`,
        hint: '先按【再开闭】，无效后在 TCMS【车门空调】页隔离该门（或按 L）'
      };
    } },
  { type: 'pantograph', w: 0.22, make: () => ({
      caseId: 'hscb_trip', step: 0,
      name: 'HSCB 高速断路器跳闸',
      brief: '接触网瞬断导致 HSCB 跳闸',
      hint: '手柄回零 N，待 TCMS 网压恢复 1500V 后点击台面【HSCB 闭合】'
    }) },
  { type: 'signal', w: 0.18, make: (rng = Math.random) => ({
      caseId: 'vobc_freeze', step: 0, orderNo: 'D-' + (200 + Math.floor(rng() * 700)),
      name: '车载 VOBC 通信死机',
      brief: '车载 VOBC 死机触发紧制',
      hint: '停稳缓解 EB → 无线电呼叫领令 → 切 RM 进站停稳后在 TCMS 重启 VOBC'
    }) },
  { type: 'traction', w: 0.20, make: () => ({ name: '牵引逆变器', brief: '牵引逆变器故障', hint: '限速 40 km/h，手柄回零后按 L 复位' }) },
  { type: 'brake', w: 0.12, make: () => ({ name: '制动系统', brief: '制动缓解不良', hint: '制动力下降，回零后按 L 复位' }) }
];

function applyFaultStateSideEffects(fault) {
  if (!fault) return;
  if (fault.caseId === 'hscb_trip') {
    G.hscbClosed = false;
    G.catenaryV = 0;
    fault.transientUntil = (G.clock || 0) + 2.2;
  } else if (fault.caseId === 'vobc_freeze') {
    G.sigMode = 'fixed';
    triggerEB('车载 VOBC 通信死机');
  } else if (fault.type === 'signal') {
    G.sigMode = 'fixed';
  }
}

function triggerFaultCase(caseId) {
  const rng = (Math.random === _nativeMathRandom && G._faultRng) ? G._faultRng : Math.random;
  let pick = FAULT_TYPES.find(f => (f.make(rng).caseId === caseId) || f.type === caseId) || FAULT_TYPES[0];
  const info = pick.make(rng);
  G.fault = Object.assign({ type: pick.type, warned: false }, info);
  G.faultCount++;
  applyFaultStateSideEffects(G.fault);
  playerCabToast(`⚠ ${info.brief} · ${info.hint}`, 'bad', 6800);
  if (!G.walk?.active) AUDIO.beep(true);
  updateHUD(true);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  return G.fault;
}

function maybeFault() {
  /* 运营日的故障由种子时间轴触发（66_session_game.js），不再走随机 */
  if (G.session) return;
  const chance = G.diff === 'hard' ? 0.24 : G.diff === 'easy' ? 0.05 : 0.13;
  if (G.fault || G.targetIdx === 0) return;
  if (Math.random !== _nativeMathRandom && Math.random() > chance) return;
  const rng = (Math.random === _nativeMathRandom && G._faultRng) ? G._faultRng : Math.random;
  if (rng() > chance) return;
  let r = rng(), pick = FAULT_TYPES[0];
  for (const f of FAULT_TYPES) { r -= f.w; if (r <= 0) { pick = f; break; } }
  const info = pick.make(rng);
  G.fault = Object.assign({ type: pick.type, warned: false }, info);
  G.faultCount++;
  applyFaultStateSideEffects(G.fault);
  playerCabToast(`⚠ ${info.brief} · ${info.hint}`, 'bad', 6800);
  if (!G.walk?.active) AUDIO.beep(true);
  updateHUD(true);
}

function finalizeFaultResolution(msg) {
  G.fault = null;
  if (G.session) G.session.legFaultsFixed++;
  if (!G.walk?.active) { AUDIO.beep(); AUDIO.hiss(0.3, 0.04); }
  playerCabToast(msg, 'good', 4000);
  if (G.exam) examEvent('faultFixed');
  updateHUD(true);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function stepFaultAction(action) {
  const inCab = !G.walk?.active;
  const f = G.fault;
  if (action === 'reopen') {
    if (playerAudioActive()) { AUDIO.chime('open'); AUDIO.hiss(0.4, 0.04); }
    if (f && f.caseId === 'door_jam') {
      f.reopenTried = true;
      f.step = 1;
      playerCabToast(`再开闭试验后 ${f.doorId} 仍卡阻 · 请打开 TCMS【车门空调】隔离该门（或掀盖投入旁路）`, 'warn', 5200);
      if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
      return true;
    }
    playerCabToast('执行车门再开闭防夹检测', 'info', 2200);
    return true;
  }
  if (action === 'isolate_door') {
    if (Math.abs(G.v) > 0.25) {
      playerCabToast('请先停稳列车再行隔离故障车门', 'warn', 3200);
      if (inCab) AUDIO.beep();
      return false;
    }
    if (f && f.caseId === 'door_jam') {
      if (!f.reopenTried) {
        playerCabToast('按规章请先按【再开闭】尝试弹开异物，无效后再行隔离', 'warn', 3800);
        if (inCab) AUDIO.beep();
        return false;
      }
      const list = Array.isArray(G.isolatedDoors) ? G.isolatedDoors.slice() : [];
      if (f.doorId && !list.includes(f.doorId)) list.push(f.doorId);
      G.isolatedDoors = list;
      finalizeFaultResolution(`${f.doorId} 车门已手动隔离 · 门安全回路闭锁，可牵引发车`);
      return true;
    }
    if (f && f.type === 'door') {
      finalizeFaultResolution(`${f.name}已切除 · 牵引锁定解除`);
      return true;
    }
    return false;
  }
  if (action === 'hscb_close') {
    if (Math.abs(G.lever) > 0.05) {
      playerCabToast('主控手柄未回零 (N) · 禁止闭合 HSCB', 'warn', 3400);
      if (inCab) AUDIO.beep();
      return false;
    }
    if (!G.pantoUp) {
      playerCabToast('请先升起受电弓 / 投入受流器后再闭合 HSCB', 'warn', 3400);
      if (inCab) AUDIO.beep();
      return false;
    }
    if ((G.catenaryV != null ? G.catenaryV : 1500) < 750) {
      playerCabToast(`当前网压仅 ${Math.round(G.catenaryV || 0)}V，等待电网恢复 1500V 后方可闭合 HSCB`, 'warn', 3400);
      if (inCab) AUDIO.beep(true);
      return false;
    }
    G.hscbClosed = true;
    if (f && (f.caseId === 'hscb_trip' || f.type === 'pantograph')) {
      finalizeFaultResolution('HSCB 高速断路器已闭合 · 1500V 牵引供电恢复');
    } else {
      playerCabToast('HSCB 已闭合就绪', 'good', 2600);
      if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
    }
    return true;
  }
  if (action === 'radio_call') {
    const orderNo = (f && f.orderNo) || ('D-' + (300 + (Math.round(G.clock) % 500)));
    G.radioLog = { orderNo, authKind: f && f.caseId === 'vobc_freeze' ? 'RM 25km/h 进站重启VOBC' : '调度通话正常', at: G.clock };
    if (inCab) AUDIO.beep();
    if (f && f.caseId === 'vobc_freeze') {
      f.step = Math.max(f.step || 0, 1);
      playerCabToast(`行调台回复 [命令号 ${orderNo}]：切入 RM 模式（≤25km/h）进站，停稳后在 TCMS 重启 VOBC`, 'good', 6000);
    } else {
      playerCabToast(`无线电台通联正常 · 行调命令号 ${orderNo}`, 'info', 3400);
    }
    if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
    return true;
  }
  if (action === 'vobc_reset') {
    if (Math.abs(G.v) > 0.25 || Math.abs(G.lever) > 0.05) {
      playerCabToast('重启车载 VOBC 前须停车并将手柄回零 (N)', 'warn', 3600);
      if (inCab) AUDIO.beep();
      return false;
    }
    if (f && f.caseId === 'vobc_freeze' && !G.radioLog) {
      playerCabToast('请先呼叫行调台领取调度命令号后再重启 VOBC', 'warn', 3600);
      if (inCab) AUDIO.beep();
      return false;
    }
    G.sigMode = 'cbtc';
    if (G.controlMode === 'RM' || G.controlMode === 'OFF') G.controlMode = G.ato ? 'AM' : 'SM';
    G.cbtcBadge = typeof cbtcBadgeOf === 'function' ? cbtcBadgeOf(G.controlMode, 'cbtc', !!G.ato) : 'SM-C';
    if (f && (f.caseId === 'vobc_freeze' || f.type === 'signal')) {
      finalizeFaultResolution('车载 VOBC 重启自检通过 · 已恢复 CBTC 移动闭塞');
    } else {
      playerCabToast('VOBC 自检正常', 'good', 2600);
    }
    return true;
  }
  return false;
}

function clearFault(fromUserKey = false) {
  if (!G.fault) return;
  const inCab = !G.walk?.active;
  if (fromUserKey && !inCab) return;
  const n = G.fault.name, ty = G.fault.type, cid = G.fault.caseId;
  if (fromUserKey && !G.ato) {
    if (cid === 'door_jam') {
      if (!G.fault.reopenTried) { stepFaultAction('reopen'); return; }
      stepFaultAction('isolate_door'); return;
    }
    if (cid === 'hscb_trip') {
      if (G.clock >= (G.fault.transientUntil || 0)) G.catenaryV = 1500;
      stepFaultAction('hscb_close'); return;
    }
    if (cid === 'vobc_freeze') {
      if (!G.radioLog) { stepFaultAction('radio_call'); return; }
      stepFaultAction('vobc_reset'); return;
    }
    if (ty === 'door' && Math.abs(G.v) > 0.2) {
      playerCabToast('请先停稳列车（v = 0）后再按 L 旁路切除车门', 'warn', 3400);
      if (inCab) AUDIO.beep();
      return;
    }
    if (ty !== 'door' && Math.abs(G.lever) > 0.05) {
      playerCabToast('请先将主控手柄回零 (N) 后再按 L 复位', 'warn', 3400);
      if (inCab) AUDIO.beep();
      return;
    }
  }
  G.hscbClosed = true;
  G.pantoUp = true;
  G.catenaryV = 1500;
  if (ty === 'signal') {
    G.sigMode = 'cbtc';
    if (typeof cbtcBadgeOf === 'function') G.cbtcBadge = cbtcBadgeOf(G.controlMode || (G.ato ? 'AM' : 'SM'), 'cbtc', !!G.ato);
  }
  const msg = ty === 'door' ? `${n}已切除 · 牵引锁定解除`
    : ty === 'traction' ? '牵引逆变器已复位 · 限速解除'
      : ty === 'signal' ? 'ATP 已重启 · 恢复移动闭塞'
        : ty === 'pantograph' ? '受电弓已重启 · 牵引恢复'
          : '制动系统已复位';
  finalizeFaultResolution(msg);
}

/* ---------------- 3D 驾驶台交互与 TCMS 触摸屏响应 ---------------- */
function setTcmsTab(tabIdx) {
  G.tcmsTab = clamp(tabIdx | 0, 0, 3);
  if (!G.walk?.active) AUDIO.beep();
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function toggleDoorBypassCover() {
  G.doorBypassCoverOpen = !G.doorBypassCoverOpen;
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(G.doorBypassCoverOpen ? '旁路铅封盖已掀开 · 再次点击旋钮投入旁路（仅限紧急动车）' : '旁路保护盖已合上', 'info', 3000);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function toggleDoorBypass() {
  if (!G.doorBypassCoverOpen) {
    toggleDoorBypassCover();
    return;
  }
  G.doorBypass = !G.doorBypass;
  if (!G.walk?.active) AUDIO.beep(G.doorBypass);
  if (G.doorBypass) {
    G.penalties += 8;
    playerCabToast('⚠ 车门关好旁路已投入（-8 分）· 允许应急动车，进站请手动确认客室安全', 'warn', 4500);
  } else {
    playerCabToast('车门关好旁路已切除恢复正常联锁', 'good', 2800);
  }
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function togglePantograph() {
  G.pantoUp = !G.pantoUp;
  if (!G.pantoUp) {
    G.hscbClosed = false;
    G.catenaryV = 0;
  } else {
    G.catenaryV = 1500;
  }
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(G.pantoUp ? '受电弓已升起 · 网压 DC 1500V（请闭合 HSCB）' : '受电弓已降下 · 高压断开', G.pantoUp ? 'info' : 'warn', 3200);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function closeHscb() {
  return stepFaultAction('hscb_close');
}

function callDispatcherRadio() {
  return stepFaultAction('radio_call');
}

function cycleReverser() {
  if (Math.abs(G.v) > 0.25) {
    playerCabToast('运行中禁止操作方向手柄', 'warn', 2600);
    return false;
  }
  const order = [1, 0, -1];
  const next = order[(order.indexOf(G.reverser ?? 1) + 1) % order.length];
  G.reverser = next;
  if (next === -1 && !G.reverseAuth) authorizeReverseSpot();
  else if (next === 1 && G.reverseAuth) G.reverseAuth = false;
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(`方向手柄：${next > 0 ? '向前 (FWD)' : next < 0 ? '向后 (REV)' : '零位 (N)'}`, 'info', 2200);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  return true;
}

function cycleWiperMode() {
  G.wiperMode = ((G.wiperMode | 0) + 1) % 3;
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(`刮雨器档位：${['停止 (OFF)', '间歇 (INT)', '高速 (HIGH)'][G.wiperMode]}`, 'info', 2000);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function toggleHeadlight() {
  G.headlightOn = G.headlightOn === false;
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(`头灯开关：${G.headlightOn ? '开启远/近光' : '关闭'}`, 'info', 2000);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function toggleCabLamp() {
  G.cabLampOn = !G.cabLampOn;
  if (!G.walk?.active) AUDIO.beep();
  playerCabToast(`司机室阅读顶灯：${G.cabLampOn ? '明亮' : '正常'}`, 'info', 2000);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
}

function confirmCabDispatch() {
  G.cabCheckConfirmed = true;
  if (!G.walk?.active) AUDIO.chime('info');
  playerCabToast('✓ 手指口呼确认完毕（信号开放 · 车门关闭 · 站台空隙安全）', 'good', 3200);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  return true;
}

function handleTcmsCanvasClick(cx, cy) {
  if (cy >= 298) {
    const idx = clamp(Math.floor((cx - 10) / 135), 0, 3);
    setTcmsTab(idx);
    return true;
  }
  const tab = G.tcmsTab | 0;
  if (cx >= 330 && cx <= 544 && cy >= 244 && cy <= 292) {
    if (tab === 1) return stepFaultAction('isolate_door');
    if (tab === 2) return stepFaultAction('hscb_close');
    if (tab === 3) {
      const f = G.fault;
      if (f && f.caseId === 'door_jam') return stepFaultAction(f.reopenTried ? 'isolate_door' : 'reopen');
      if (f && f.caseId === 'hscb_trip') return stepFaultAction('hscb_close');
      if (f && f.caseId === 'vobc_freeze') return stepFaultAction('vobc_reset');
      clearFault(true);
      return true;
    }
  }
  return false;
}

function handleCabControlClick(ctrlId, uv) {
  if (G.mode !== 'driving' || G.paused) return false;
  switch (ctrlId) {
    case 'TCMS_SCREEN':
      if (uv) return handleTcmsCanvasClick(uv.x * 560, (1 - uv.y) * 350);
      setTcmsTab(((G.tcmsTab | 0) + 1) % 4);
      return true;
    case 'REVERSER': return cycleReverser();
    case 'MODE_KNOB': {
      const order = ['OFF', 'RM', 'SM', 'AM', 'NRM'];
      const cur = order.indexOf(G.controlMode || (G.ato ? 'AM' : 'SM'));
      return setControlMode(order[(cur + 1) % order.length]);
    }
    case 'ATO_BTN_L':
    case 'ATO_BTN_R':
      toggleATO(); return true;
    case 'DOOR_OPEN_L':
      if (G.ato) toggleATO(false);
      openDoors('L'); return true;
    case 'DOOR_OPEN_R':
      if (G.ato) toggleATO(false);
      openDoors('R'); return true;
    case 'DOOR_CLOSE':
      if (G.ato) toggleATO(false);
      closeDoors(); return true;
    case 'DOOR_REOPEN':
      return stepFaultAction('reopen');
    case 'EB_BTN':
      if (G.eb) return releaseEB();
      triggerEB('拍下驾驶台紧制蘑菇钮'); return true;
    case 'PANTO_BTN':
      togglePantograph(); return true;
    case 'HSCB_BTN':
      return closeHscb();
    case 'BYPASS_COVER':
      toggleDoorBypassCover(); return true;
    case 'DOOR_BYPASS':
      toggleDoorBypass(); return true;
    case 'WIPER_KNOB':
      cycleWiperMode(); return true;
    case 'HEADLIGHT_SW':
      toggleHeadlight(); return true;
    case 'CABLAMP_SW':
      toggleCabLamp(); return true;
    case 'RADIO_CALL':
      return callDispatcherRadio();
    case 'DISPATCH_CONFIRM':
      return confirmCabDispatch();
    default:
      return false;
  }
}

function describeCabControlState(ctrlId) {
  switch (ctrlId) {
    case 'TCMS_SCREEN': return `页签 ${['运行总览', '车门空调', '牵引辅助', '故障诊断'][G.tcmsTab | 0]}`;
    case 'REVERSER': return (G.reverser ?? 1) > 0 ? 'FWD 前向' : (G.reverser ?? 1) < 0 ? 'REV 退行' : 'N 零位';
    case 'MODE_KNOB': return G.controlMode || (G.ato ? 'AM' : 'SM');
    case 'ATO_BTN_L':
    case 'ATO_BTN_R': return G.ato ? '运行中' : '待机';
    case 'EB_BTN': return G.eb ? '已拍下自锁' : '正常复位';
    case 'PANTO_BTN': return G.pantoUp !== false ? '升弓供电' : '降弓断开';
    case 'HSCB_BTN': return G.hscbClosed !== false ? '闭合' : '跳闸断开！';
    case 'BYPASS_COVER': return G.doorBypassCoverOpen ? '铅封盖已掀开' : '已铅封盖合';
    case 'DOOR_BYPASS': return G.doorBypass ? '旁路已投入！' : '正常切除';
    case 'WIPER_KNOB': return ['关', '间歇', '高速'][G.wiperMode | 0];
    case 'HEADLIGHT_SW': return G.headlightOn !== false ? '亮' : '灭';
    case 'CABLAMP_SW': return G.cabLampOn ? '强光' : '柔光';
    case 'DISPATCH_CONFIRM': return G.cabCheckConfirmed ? '已确认' : '待指差确认！';
    case 'RADIO_CALL': return G.radioLog ? G.radioLog.orderNo : '待机呼叫';
    default: return '';
  }
}

function closeDoors() {
  if (G.mode !== 'driving' || G.paused) return;
  if (!G.doorsOpen) return;
  /* 玩家手动关门且乘降未完成：仅在早于计划发车窗口且开门不足 12s 时记录不当操作（ATO / AI 接管不扣分） */
  const cs = refreshCrowdStatus();
  const plan = planStopOf(G.targetIdx);
  const pastSchedClose = !!(plan && plan.dep != null && G.clock >= plan.dep - 6);
  const openDur = Math.max(0, G.clock - (G._doorOpenClock || 0));
  if (cs && !cs.done && !pastSchedClose && openDur < 12 && !G.ato && !G.aiTakeover && !cs.penalized) {
    cs.penalized = true;
    G.penalties += 2;
    playerCabToast(`乘降未完成（剩余 ${Math.max(1, Math.round(cs.remaining))} 人）· 已记录`, 'warn', 3200);
  }
  G.doorsOpen = false;
  G.stopState = 'stop';
  G.cabCheckConfirmed = !!G.ato;
  if (playerAudioActive()) {
    AUDIO.chime('close');
    AUDIO.hiss(0.9, 0.042);
    setTimeout(() => { if (playerAudioActive()) AUDIO.thud(); }, 2750);
  }
  playerCabToast(G.ato ? '车门关闭 · 可以发车' : '车门关闭 · 请点击【指差确认】或按 Y 确认发车条件', 'good', 3200);
}

/* =====================================================================
   运营日运行时（P2）
   ---------------------------------------------------------------------
   纯逻辑在 65_session.js；本文件负责把它接进游戏：
   - 开局建时段、逐段值乘、段间交接
   - 事件时间轴的实际触发（故障/大客流/临时限速/调度指令）
   - 运营结算与逐段对账
   - 中途存档 / 继续运营日（localStorage: sm_session）
   ===================================================================== */

const SESSION_KEY = 'sm_session';
const SESSION_DIR_NAME = '运营日';

function sessionActive() {
  return !!(G.session && G.session.plan);
}

function sessionLegLabel() {
  const s = G.session;
  if (!s) return '';
  return `${SESSION_DIR_NAME} ${Math.min(s.legIndex + 1, s.legCount)}/${s.legCount}`;
}

/* ---------------------------------------------------------------- 开局 */
/* 在 buildService 之后、beginDriving 之前调用：用本务车次的全程时长
   估算一局能跑几段，并生成事件时间轴。 */
function sessionStart(routeIdx) {
  if (typeof buildSessionPlan !== 'function') return null;
  const svc = path && path.playerService;
  const legSeconds = svc ? Math.max(180, Math.round(svc.endSec - svc.startSec)) : 900;
  const reverseAllowed = !(routeDef.loop || routeDef.stopPlan);
  const seed = (G.sessionSeed != null)
    ? (G.sessionSeed >>> 0)
    : ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  const plan = buildSessionPlan({
    seed, diff: G.diff, legSeconds, reverseAllowed, initialDirection: G.reverse ? -1 : 1,
    targetSec: (G.sessionMinutes || 120) * 60,
    legCount: G.sessionLegs || undefined
  });
  G.session = {
    schema: SESSION_SCHEMA,
    routeId: routeDef.id,
    variantId: G.serviceVariantId || 'std',
    initialDirection: G.reverse ? -1 : 1,
    stopPlan: routeDef.stopPlan ? routeDef.stopPlan.slice() : null,
    routeIdx,
    seed,
    diff: G.diff,
    plan,
    legIndex: 0,
    legCount: plan.legCount,
    legStart: path.startSec,
    pendingStart: path.startSec,
    events: [],
    cursor: 0,
    log: [],
    dispatch: [],
    legFaults: 0, legFaultsFixed: 0,
    legCrowds: 0, legCrowdsServed: 0, crowdStation: -1,
    phase: 'driving',
    snap: null
  };
  sessionBeginLeg(0);
  return G.session;
}

/* 进入某一段：把该段事件换算成绝对时刻，清段内计数 */
function sessionBeginLeg(i) {
  const s = G.session;
  if (!s) return;
  s.legIndex = i;
  s.legStart = path.startSec;
  s.pendingStart = path.startSec;
  s.events = s.plan.events
    .filter(e => e.legIndex === i)
    .map(e => Object.assign({}, e, { at: s.legStart + e.atSec }));
  s.cursor = 0;
  s.legFaults = 0; s.legFaultsFixed = 0;
  s.legCrowds = 0; s.legCrowdsServed = 0; s.crowdStation = -1;
  s.phase = 'driving';
  sessionSave(false);
  sessionUpdateHud();
}

function sessionUpdateHud() {
  const el = $('hudDuty');
  if (!el) return;
  if (!sessionActive()) { el.textContent = ''; el.classList.add('hidden'); return; }
  const s = G.session;
  el.classList.remove('hidden');
  el.textContent = `${SESSION_DIR_NAME} ${s.legIndex + 1}/${s.legCount} · ${(SESSION_DIFF[s.diff] || {}).label || s.diff}`;
}

/* ---------------------------------------------------------------- 事件 */
function sessionFaultText(type) {
  if (type === 'door') return { brief: '车门未关闭', hint: '按 L 切除该车门' };
  if (type === 'traction') return { brief: '牵引逆变器故障', hint: '限速 40 km/h，按 L 复位' };
  if (type === 'signal') return { brief: '车载 ATP 故障', hint: '已转入固定闭塞，按 L 复位' };
  if (type === 'pantograph') return { brief: '受电弓检测异常', hint: '牵引锁定，按 L 重启' };
  return { brief: '制动缓解不良', hint: '制动力下降，按 L 复位' };
}

function sessionFire(e) {
  const s = G.session;
  if (!s || !e) return;
  const inCab = !G.walk?.active;
  const ridingSelf = !!(G.walk?.active && G.walk.inTrain && !G.walk.inTrain.aiRef && G.walk.inTrain.trainRef === train);
  if (e.kind === 'fault') {
    if (G.fault) return;                      // 同一时间只处理一条故障
    const tx = sessionFaultText(e.faultType);
    G.fault = { type: e.faultType, name: e.faultName || tx.brief, warned: false };
    G.faultCount++;
    s.legFaults++;
    if (e.faultType === 'signal') G.sigMode = 'fixed';
    if (inCab) {
      toast(`⚠ ${e.faultName || tx.brief} · ${tx.hint}`, 'bad', 6800);
      AUDIO.beep(true);
    } else if (ridingSelf) {
      toast(`⚠ 本务发生${e.faultName || tx.brief}（按 F 进司机室可处置）`, 'warn', 5200);
    }
    updateHUD(true);
    return;
  }
  if (e.kind === 'crowd') {
    const idx = G.targetIdx;
    const so = stationObjFor(idx);
    if (so && so.crowd) {
      so.crowd.waitingCount = Math.min(so.crowd.N - 2, so.crowd.waitingCount + (e.surge || 12));
      so.crowd.reset();
    }
    if (typeof refreshTrainPassengerLoads === 'function') refreshTrainPassengerLoads(true);
    s.legCrowds++;
    s.crowdStation = idx;
    const zh = path.stations[idx] ? path.stations[idx].zh : '下一站';
    if (inCab) toast(`大客流预警 · ${zh}，请关注乘降安全`, 'warn', 6800);
    return;
  }
  if (e.kind === 'slowzone') {
    const baseLim = (typeof path !== 'undefined' && path && path.vmax > 120)
      ? Math.round(path.vmax * 0.45)
      : 40;
    const lim = e.limit || baseLim;
    G.slowzone = {
      until: G.clock + (e.duration || 120),
      limit: lim,
      startClock: G.clock,
      startKmh: Math.max(lim, Math.abs(G.v || 0) * 3.6 + 6)
    };
    if (inCab) toast(`临时限速 ${G.slowzone.limit} km/h · 持续 ${Math.round(e.duration || 120)} 秒`, 'warn', 6000);
    return;
  }
  if (e.kind === 'dispatch') {
    s.dispatch.push({ at: Math.round(G.clock), text: e.text || '按图行车' });
    if (inCab) toast(`调度指令 · ${e.text || '按图行车'}`, 'info', 7000);
  }
}

/* 每帧推进事件时间轴；不依赖 Math.random，种子固定则序列固定 */
function sessionTick() {
  if (!sessionActive() || G.mode !== 'driving') return;
  const s = G.session;
  while (s.cursor < s.events.length && G.clock + 1e-6 >= s.events[s.cursor].at) {
    const e = s.events[s.cursor];
    /* 故障未处置完时先挂起后续事件，避免「第二条故障被静默丢弃」 */
    if (e.kind === 'fault' && G.fault) return;
    s.cursor++;
    sessionFire(e);
  }
  if (G.slowzone && G.clock >= G.slowzone.until) {
    G.slowzone = null;
    if (!G.walk?.active) toast('临时限速已解除', 'good', 3000);
  }
}

/* 大客流站点办客（开门）时记为已服务 */
function sessionCrowdServed(idx) {
  const s = G.session;
  if (!s || s.crowdStation !== idx) return;
  s.legCrowdsServed++;
  s.crowdStation = -1;
}

/* ---------------------------------------------------------------- 结算 */
function sessionDistanceKm() {
  if (!path || !path.stations.length) return 0;
  const a = path.stations[0].stopS;
  const b = path.stations[path.stations.length - 1].stopS;
  return Math.abs(b - a) / 1000;
}

function sessionCommitLeg(legScore, legGrade) {
  const s = G.session;
  if (!s || s.phase !== 'driving') return null;
  const localDir = (typeof playerDirection === 'function') ? playerDirection() : 1;
  const netDir = (G.reverse ? -1 : 1) * localDir;
  const served = G.activeService && Array.isArray(G.activeService.served) && G.activeService.served.length
    ? G.activeService.served : null;
  const originIdx = served ? served[0] : (localDir < 0 ? path.stations.length - 1 : 0);
  const termIdx = served ? served[served.length - 1] : (localDir < 0 ? 0 : path.stations.length - 1);
  const fromSt = path.stations[originIdx] || path.stations[0];
  const toSt = path.stations[termIdx] || path.stations[path.stations.length - 1];
  const stops = G.results.filter(r => r.idx !== originIdx);
  const punc = stops.length ? stops.reduce((a, r) => a + (r.punc || 0), 0) / stops.length : 0;
  const missedStops = stops.filter(r => r.err === 99).length;
  /* 飞站越站属于严重行车事故：按 12 m 重罚折算停站误差并计入 missedStops 扣减满意度 */
  const errs = stops.map(r => (r.err === 99 ? 12 : Math.abs(r.err || 0)));
  const stopErr = errs.length ? errs.reduce((a, v) => a + v, 0) / errs.length : 0;
  const distKm = (fromSt && toSt) ? Math.abs(toSt.stopS - fromSt.stopS) / 1000 : sessionDistanceKm();
  const atoRatio = (G.driveTime || 0) > 1
    ? Math.min(1, Math.max(0, (G.atoTime || 0) / G.driveTime))
    : (G.ato ? 1 : 0);
  const unfixed = G.fault ? 1 : 0;
  const penTotal = (G.penalties || 0) + unfixed * 8;
  const servedStops = stops.filter(r => r.err !== 99).length;
  const fallbackGrade = missedStops === 0 && punc >= 88 ? 'A' : (punc >= 72 ? 'B' : 'C');
  const earning = (typeof calcDriverEarnings === 'function')
    ? calcDriverEarnings({
        stops: servedStops,
        missedStops,
        km: distKm,
        score: Number.isFinite(legScore) ? legScore : Math.round(punc),
        grade: legGrade || fallbackGrade,
        atoShare: atoRatio,
        playMode: 'day',
        dutyTrack: G.dutyTrackExplicit || 'standard_duty',
        penalties: penTotal,
        unfixedFaults: unfixed
      })
    : null;
  let legDebtOffset = 0;
  if (earning && earning.eligible && earning.total > 0 && typeof creditDriverPay === 'function') {
    const cr = creditDriverPay(earning, {
      label: `${(typeof line !== 'undefined' && line ? line.name : '地铁')} 运营日第${s.legIndex + 1}段`,
      detail: `${servedStops}站 · ${distKm.toFixed(1)}km · ${legGrade || fallbackGrade}级`
    });
    legDebtOffset = cr.debtOffset || 0;
  }
  const rec = {
    leg: s.legIndex + 1,
    dir: netDir,
    from: fromSt ? fromSt.zh : '',
    to: (G.destZh && localDir < 0 && !served) ? G.destZh : (toSt ? toSt.zh : ''),
    startClock: Math.round(s.legStart),
    endClock: Math.round(G.clock),
    punc: Math.round(punc),
    stopErr: Math.round(stopErr * 100) / 100,
    missedStops,
    energy: Math.round(G.energy * 10) / 10,
    energyTraction: Math.round((G.energyTraction || 0) * 10) / 10,
    regen: Math.round((G.regen || 0) * 10) / 10,
    distanceKm: Math.round(distKm * 10) / 10,
    penalties: penTotal,
    atoRatio: Math.round(atoRatio * 100) / 100,
    faults: s.legFaults,
    faultsFixed: s.legFaultsFixed,
    crowds: s.legCrowds,
    crowdsServed: s.legCrowdsServed,
    pay: (earning && earning.eligible) ? earning.total : 0,
    debtOffset: legDebtOffset,
    payBreakdown: (earning && earning.breakdown) || null
  };
  s.log.push(rec);
  s.phase = 'intermission';
  return rec;
}

function sessionFmtClock(sec) {
  if (typeof fmtClock === 'function') return fmtClock(sec);
  const s = ((Math.round(sec) % 86400) + 86400) % 86400;
  const p = n => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

function sessionFmtDuration(sec) {
  const m = Math.max(0, Math.round(sec / 60));
  if (m < 60) return `${m} 分`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

function sessionResultHtml(score, final) {
  const s = G.session;
  if (!s) return '';
  const t0 = s.log.length ? s.log[0].startClock : s.legStart;
  const t1 = s.log.length ? s.log[s.log.length - 1].endClock : G.clock;
  const parts = final ? `
    <div class="sess-parts">
      <div><i>准点</i><b>${score.parts.punc}</b></div>
      <div><i>停站</i><b>${score.parts.stop}</b></div>
      <div><i>能耗</i><b>${score.parts.energy}</b></div>
      <div><i>故障处置</i><b>${score.parts.fault}</b></div>
      <div><i>满意度</i><b>${score.parts.satisfaction}</b></div>
    </div>` : '';
  const rows = s.log.map(r => `<div class="sess-leg">
      <span>${r.leg}</span>
      <span class="seg">${r.from} → ${r.to}</span>
      <span>${r.punc}%</span>
      <span>${r.stopErr.toFixed(2)} m</span>
      <span>${r.energy.toFixed(0)} kWh</span>
      <span>${r.faults ? `${r.faultsFixed}/${r.faults}` : '—'}</span>
    </div>`).join('');
  const next = (!final && s.phase === 'intermission' && s.log.length < s.legCount)
    ? `<div class="sess-next">下一段 ${sessionFmtClock(s.pendingStart)} 发车 · 交班余量 ${sessionFmtDuration(s.pendingStart - G.clock)}</div>`
    : '';
  const penNote = score.totals && score.totals.penalties > 0
    ? ` · 扣分 -${score.totals.penaltyDeduction || 0}（累计 -${score.totals.penalties}）` : '';
  const atoNote = score.totals && score.totals.atoCapped
    ? ` · ATO 辅助封顶 ${score.totals.maxCap} 分` : '';
  return `<div class="sess-head"><b>${SESSION_DIR_NAME}</b><span>${(LINES[routeDef.line] || {}).name || ''} · ${s.legCount} 段 · ${sessionFmtClock(t0)}–${sessionFmtClock(t1)}</span></div>
    ${parts}${next}
    <div class="sess-legs">
      <div class="sess-leg head"><span>段</span><span class="seg">区间</span><span>准点</span><span>停站</span><span>能耗</span><span>故障</span></div>
      ${rows}
    </div>
    <div class="sess-foot">调度指令 ${s.dispatch.length} 条${penNote}${atoNote} · 种子 ${s.seed}</div>`;
}

function sessionShowIntermission(legScore, legGrade) {
  const s = G.session;
  if (!s) return;
  const next = s.plan.legs[s.legIndex + 1];
  s.pendingStart = Math.round(G.clock + (s.plan.legs[s.legIndex].slack || 300));
  sessionSave(false);
  $('resTitle').textContent = `第 ${s.legIndex + 1} 段完成 · 准备交班`;
  $('resScoreLabel').textContent = '本段评分';
  $('resGrade').textContent = legGrade;
  $('resScore').textContent = legScore;
  $('resSession').style.display = '';
  $('resSession').innerHTML = sessionResultHtml(scoreSession(s.log, { vmax: path.vmax, dutyTrack: G.dutyTrackExplicit || 'standard_duty' }), false);
  $('resAgain').classList.add('hidden');
  const rv = $('resReverse');
  rv.classList.remove('hidden');
  rv.textContent = next ? `开始下一段（第 ${s.legIndex + 2} 段）` : '开始下一段';
  $('resMenu').textContent = '结束运营日并结算';
  const legPay = s.log.length ? (s.log[s.log.length - 1].pay || 0) : 0;
  const legOffset = s.log.length ? (s.log[s.log.length - 1].debtOffset || 0) : 0;
  const totalPay = s.log.reduce((a, r) => a + (r.pay || 0), 0);
  if (typeof renderDutyPayBox === 'function') {
    renderDutyPayBox(null, typeof loadFareWallet === 'function' ? loadFareWallet() : null, {
      title: '运营日累计薪酬',
      legPay,
      debtOffset: legOffset,
      sessionTotal: totalPay
    });
  }
  if (typeof refreshWalletUi === 'function') refreshWalletUi();
  sessionUpdateHud();
}

function sessionShowFinal(early) {
  const s = G.session;
  if (!s) return;
  if (early && s.phase === 'driving' && !s.log.length) sessionCommitLeg();
  if (!s.log.length) { sessionClearSave(); return; }
  const score = scoreSession(s.log, { vmax: path.vmax, dutyTrack: G.dutyTrackExplicit || 'standard_duty' });
  $('resTitle').textContent = early ? '运营日提前结束 · 结算' : '运营日结算';
  $('resScoreLabel').textContent = score.totals.atoCapped ? '运营总分（ATO封顶）' : '运营总分';
  $('resGrade').textContent = score.grade;
  $('resScore').textContent = score.score;
  $('resStop').innerHTML = score.totals.avgStopErr.toFixed(2) + '<small>m</small>';
  $('resPunc').innerHTML = score.parts.punc + '<small>%</small>';
  $('resKwh').innerHTML = Math.round(score.totals.energy) + '<small>kWh</small>';
  const kwhNote = score.totals && score.totals.refKwhPerKm
    ? ` · 百公里折合 ${score.totals.kwhPerKm.toFixed(1)} kWh/km（基准 ≤${score.totals.refKwhPerKm.toFixed(1)}）` : '';
  $('resEnergy').innerHTML = `牵引 ${Math.round(score.totals.energyTraction)} kWh · 回馈 ${Math.round(score.totals.regen)} kWh · 净 ${Math.round(score.totals.energy)} kWh${kwhNote}`;
  const pen = s.log.reduce((a, r) => a + (r.penalties || 0), 0);
  $('resPenalty').innerHTML = (pen > 0 ? '-' + pen : '0') + '<small>分</small>';
  $('resSession').style.display = '';
  $('resSession').innerHTML = sessionResultHtml(score, true);
  const totalPay = s.log.reduce((a, r) => a + (r.pay || 0), 0);
  const totalOffset = s.log.reduce((a, r) => a + (r.debtOffset || 0), 0);
  if (typeof renderDutyPayBox === 'function') {
    renderDutyPayBox(null, typeof loadFareWallet === 'function' ? loadFareWallet() : null, {
      title: '运营日驾驶薪酬总计',
      debtOffset: totalOffset,
      sessionTotal: totalPay
    });
  }
  if (typeof refreshWalletUi === 'function') refreshWalletUi();
  $('resAgain').classList.add('hidden');
  $('resReverse').classList.add('hidden');
  $('resMenu').textContent = '返回线路选择';
  if (typeof saveCareer === 'function' && routeDef) saveCareer(routeDef.id + ':day', score.score, score.grade);
  s.phase = 'done';
  sessionClearSave();
  sessionUpdateHud();
}

/* 段间交接：重建下一方向交路，按下一段计划发车时刻开始 */
async function sessionNextLeg() {
  const s = G.session;
  if (!s || s.phase !== 'intermission') return;
  const next = s.plan.legs[s.legIndex + 1];
  if (!next) { sessionShowFinal(false); return; }
  s.pendingStart = Math.round(G.clock + (s.plan.legs[s.legIndex].slack || 300));
  const dir = next.dir;
  $('results').classList.add('hidden');
  $('hud').classList.remove('on');
  $('loading').classList.remove('hidden');
  $('loadStep').textContent = `第 ${next.i + 1} 段 · 正在准备${dir < 0 ? '反向' : '正向'}交路…`;
  $('loadPct').textContent = '';
  $('loadFill').style.width = '0%';
  G.mode = 'loading';
  try {
    await buildService(s.routeIdx, dir < 0, { variantId: s.variantId, expectedStopPlan: s.stopPlan });
    $('loading').classList.add('hidden');
    G.turnback = null;
    beginDriving();
    sessionBeginLeg(next.i);
    toast(`第 ${next.i + 1} 段开始 · ${sessionFmtClock(path.startSec)} 发车`, 'good', 4600);
  } catch (err) {
    console.error(err);
    $('loadStep').textContent = '交班失败：' + (err && err.message ? err.message : err);
    $('loadPct').textContent = '请刷新页面重试';
  }
}

function sessionFinishEarly() {
  const s = G.session;
  if (!s) return;
  if (s.phase === 'driving') {
    if (typeof hideTakeoverPanel === 'function') hideTakeoverPanel();
    if (typeof hideTransferPanel === 'function') hideTransferPanel();
    G.walk = null;
    G.mode = 'results';
    sessionCommitLeg();
    if (typeof drawSpeedChart === 'function') drawSpeedChart();
    if (typeof drawDelayChart === 'function') drawDelayChart();
    $('resTable') && ($('resTable').innerHTML = '');
    $('resExam') && ($('resExam').style.display = 'none');
    $('results') && $('results').classList.remove('hidden');
    $('hud') && $('hud').classList.remove('on');
    $('walkHudBar') && $('walkHudBar').classList.remove('on');
  }
  sessionShowFinal(true);
}

/* ---------------------------------------------------------------- 存档 */
function sessionSnapshot() {
  const snap = {
    clock: G.clock,
    s: G.s,
    targetIdx: G.targetIdx,
    results: G.results.map(r => Object.assign({}, r)),
    energy: G.energy,
    energyTraction: G.energyTraction,
    energyRegen: G.regen,
    atoTime: G.atoTime || 0,
    driveTime: G.driveTime || 0,
    runSeed: G.runSeed || null,
    atpViol: G.atpViol, ebCount: G.ebCount, couplerPeak: Object.assign({}, G.couplerPeak),
    speedLog: G.speedLog.slice(), announced: Object.assign({}, G.announced),
    depFromS: G.depFromS, slowzone: G.slowzone, stopErr: G.stopErr, stopScore: G.stopScore,
    penalties: G.penalties,
    doorsOpen: G.doorsOpen,
    stopState: G.stopState,
    fault: G.fault ? Object.assign({}, G.fault) : null,
    faultCount: G.faultCount,
    legStart: G.session.legStart,
    cursor: G.session.cursor,
    legFaults: G.session.legFaults,
    legFaultsFixed: G.session.legFaultsFixed,
    legCrowds: G.session.legCrowds,
    legCrowdsServed: G.session.legCrowdsServed,
    crowdStation: G.session.crowdStation
  };
  // 普通本务没有独立接管身份，缺省保持旧快照形状。
  if (train && G.activeService && path) {
    const service = ttShiftService(G.activeService, 0, G.activeService.no);
    if (service) {
      const stock = snap.stock = {
        carNo: String(G.carNo || ''), dir: train.dir === -1 ? -1 : 1,
        lateral: Number(train.lateral), serviceKind: G.serviceKind || routeDef.seg || '大交路',
        destZh: G.destZh || '', service
      };
      // Optional six-car physical-load snapshot; old v2 saves omit it and rebuild from the legacy policy.
      if (train.line && train.line.model === 'L16' && train.cars.length === 6
        && train.cars.every(car => Number.isSafeInteger(car.operationalPaxCount) && car.operationalPaxCount >= 0)) {
        stock.paxLoadCounts = train.cars.map(car => car.operationalPaxCount);
      }
      if (['stop', 'dwell'].includes(G.stopState) && path.stations[G.targetIdx]) {
        const berthOffset = G.s - playerStopPos(path.stations[G.targetIdx]);
        if (Number.isFinite(berthOffset) && Math.abs(berthOffset) <= 8) stock.berthOffset = berthOffset;
      }
    }
  }
  return snap;
}

function sessionSave(withSnap) {
  const s = G.session;
  if (!s) return;
  s.snap = withSnap ? sessionSnapshot() : null;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionToSave(s)));
    if (typeof notifyHostSaveDirty === 'function') notifyHostSaveDirty('session');
  } catch (e) {
    console.warn('[session] 存档写入失败', e);
  }
}

function sessionClearSave() {
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('sm_session_v1');
    if (typeof notifyHostSaveDirty === 'function') notifyHostSaveDirty('session_clear');
  } catch (e) { /* 忽略 */ }
}

function sessionReadSave() {
  let txt = null;
  try {
    txt = localStorage.getItem(SESSION_KEY);
    if (!txt) {
      const legacy = localStorage.getItem('sm_session_v1');
      if (legacy && sessionFromSave(legacy).ok) {
        txt = legacy;
        localStorage.setItem(SESSION_KEY, legacy);
        localStorage.removeItem('sm_session_v1');
      }
    }
  } catch (e) { if (!txt) return null; }
  if (!txt) return null;
  const r = sessionFromSave(txt);
  return r.ok ? r.data : null;
}

/* 继续运营日：phase=intermission 时直接开下一段；driving 时恢复快照 */
async function sessionResume() {
  const data = sessionReadSave();
  if (!data) { toast('没有可继续的运营日存档', 'warn', 3000); return false; }
  const plan = data.plan;
  let legIndex = data.legIndex;
  let pendingStart = data.pendingStart;
  if (data.phase === 'intermission') {
    legIndex = data.legIndex + 1;
    if (legIndex >= plan.legCount) { toast('这段运营日已经结束', 'warn', 3000); return false; }
    pendingStart = data.pendingStart;
  }
  const leg = plan.legs[legIndex];
  if (!leg) { toast('运营日存档已损坏', 'bad', 4000); return false; }
  /* 用 routeId 反查交路：路线表顺序可能因版本变化，不能依赖存下来的下标 */
  const routeIdx = ROUTES.findIndex(r => r.id === data.routeId);
  if (routeIdx < 0) { toast('存档对应的交路已不存在', 'bad', 4000); return false; }

  G.session = {
    schema: SESSION_SCHEMA,
    routeId: data.routeId, routeIdx,
    variantId: data.variantId, initialDirection: data.initialDirection, stopPlan: data.stopPlan,
    seed: data.seed, diff: data.diff, plan,
    legIndex, legCount: plan.legCount,
    legStart: pendingStart, pendingStart,
    events: [], cursor: 0, log: data.log || [], dispatch: data.dispatch || [],
    legFaults: 0, legFaultsFixed: 0, legCrowds: 0, legCrowdsServed: 0, crowdStation: -1,
    phase: 'driving', snap: data.snap || null
  };
  G.diff = data.diff;
  G.sessionSeed = data.seed;
  G.routeIdx = routeIdx;
  G.playMode = 'day';
  G.exam = false;

  $('menu').classList.add('hidden');
  $('hud').classList.remove('on');
  $('loading').classList.remove('hidden');
  $('loadStep').textContent = '正在恢复运营日…';
  $('loadPct').textContent = '';
  $('loadFill').style.width = '0%';
  G.mode = 'loading';
  try {
    await buildService(routeIdx, leg.dir < 0, { variantId: data.variantId, expectedStopPlan: data.stopPlan });
    const snap = data.phase === 'intermission' ? null : data.snap;
    const resumeS = snap ? sessionSnapPosition(snap) : null;
    $('loading').classList.add('hidden');
    beginDriving();
    if (snap) {
      sessionRestoreSnap(snap, resumeS);
    } else {
      sessionBeginLeg(legIndex);
      toast(`继续运营日 · 第 ${legIndex + 1}/${plan.legCount} 段`, 'good', 4200);
    }
    if (data.migratedFrom === 1) toast('旧存档已迁移：采用标准交路；历史净能耗保留，再生明细无法还原', 'warn', 7000);
    return true;
  } catch (err) {
    console.error(err);
    $('loadStep').textContent = '恢复失败：' + (err && err.message ? err.message : err);
    $('loadPct').textContent = '请刷新页面重试';
    return false;
  }
}

function sessionSnapPosition(snap) {
  if (!snap || !Number.isFinite(snap.s) || !Number.isInteger(snap.targetIdx)
    || !path.stations[snap.targetIdx]) throw new Error('存档目标站或位置无效');
  const stock = snap.stock;
  let position = snap.s;
  if (stock) {
    if (Math.abs(stock.lateral - aiTrackFor(stock.dir)) > 1e-6
      || !stock.service.served.every(i => path.stations[i])
      || (!(path.loop && stock.destZh === '环线') && !path.stations.some(st => st.zh === stock.destZh))) {
      throw new Error('接管列车的股道、停站或终点与当前交路不一致');
    }
    if (stock.berthOffset !== undefined) {
      const stopOffset = stock.dir < 0 ? playerTrainLen() : 0;
      position = path.stations[snap.targetIdx].stopS - stopOffset + stock.berthOffset;
    }
  }
  const minS = stock && stock.dir < 0
    ? Math.min(0, path.stations[0].stopS - playerTrainLen() - 12) : 0;
  if (position < minS || position > path.length) throw new Error('存档位置超出交路范围');
  return position;
}

function sessionRestoreStock(stock) {
  train.dir = stock.dir;
  train.lateral = stock.lateral;
  G.carNo = stock.carNo;
  G.serviceKind = stock.serviceKind;
  G.destZh = stock.destZh;
  G.activeService = Object.assign({}, stock.service, {
    stops: stock.service.stops.map(stop => Object.assign({}, stop, {
      s: path.stations[stop.idx].stopS - (stock.dir < 0 ? playerTrainLen() : 0)
    }))
  });
  const terminal = path.stations[stock.service.served[stock.service.served.length - 1]];
  train.setDestination(path.stations.find(st => st.zh === stock.destZh) || terminal);
  if (train.line && train.line.model === 'L16' && Array.isArray(stock.paxLoadCounts)
    && stock.paxLoadCounts.length === train.cars.length) {
    for (let i = 0; i < train.cars.length; i++) train.cars[i].operationalPaxCount = stock.paxLoadCounts[i];
  }

  // 重新布置的车队让出同号车辆及本务所在股道的安全净空。
  const separation = (a, aLen, aDir, b, bLen, bDir) => {
    const a0 = Math.min(a, a - aDir * aLen), a1 = Math.max(a, a - aDir * aLen);
    const b0 = Math.min(b, b - bDir * bLen), b1 = Math.max(b, b - bDir * bLen);
    return Math.max(b0 - a1, a0 - b1);
  };
  for (let i = aiTrains.length - 1; i >= 0; i--) {
    const ai = aiTrains[i];
    if (ai.carNo !== stock.carNo && (Math.abs(ai.lateral - stock.lateral) >= 0.05
      || separation(G.s, playerTrainLen(), stock.dir, ai.s, ai.len, ai.dir) >= AI_DEFAULTS.AI_MIN_GAP)) continue;
    ai.dispose(ai.train.group.parent);
    aiTrains.splice(i, 1);
  }
  G.aiSched = { bound: aiTrains.filter(ai => ai.service).length, total: aiTrains.length };
  const prefix = String(line.badge).padStart(2, '0');
  if (stock.carNo.startsWith(prefix)) {
    const serial = Number(stock.carNo.slice(prefix.length));
    if (Number.isSafeInteger(serial) && serial < 1e9) path.aiNextNo = Math.max(path.aiNextNo || 0, serial);
  }
}

function sessionRestoreSnap(snap, resumeS) {
  const s = G.session;
  if (!s || !snap) return;
  G.clock = snap.clock;
  G.s = resumeS == null ? snap.s : resumeS;
  G.v = 0;
  G.lever = 0;
  G.targetIdx = snap.targetIdx;
  G.results = snap.results || [];
  G.energyTraction = snap.energyTraction == null ? Math.max(0, snap.energy || 0) : snap.energyTraction;
  G.regen = snap.energyRegen || 0;
  G.energy = Math.max(0, G.energyTraction - G.regen);
  G.atoTime = snap.atoTime || 0;
  G.driveTime = snap.driveTime || 0;
  if (snap.runSeed != null) G.runSeed = snap.runSeed;
  G.atpViol = snap.atpViol || 0;
  G.ebCount = snap.ebCount || 0;
  G.couplerPeak = snap.couplerPeak || { tension: 0, compression: 0 };
  G.speedLog = snap.speedLog || [];
  G.announced = snap.announced || {};
  G.depFromS = snap.depFromS == null ? G.s : snap.depFromS;
  G.slowzone = snap.slowzone || null;
  G.stopErr = snap.stopErr || 0;
  G.stopScore = snap.stopScore || 0;
  G.penalties = snap.penalties || 0;
  G.fault = snap.fault || null;
  G.faultCount = snap.faultCount || 0;
  G.doorsOpen = !!snap.doorsOpen;
  G.stopState = snap.stopState || 'dwell';
  G.doorT = G.doorsOpen ? 1 : 0;
  G.ato = false;
  if (G.fault && G.fault.type === 'signal') G.sigMode = 'fixed';
  if (snap.stock) {
    sessionRestoreStock(snap.stock);
    G.limit = path.atpLimit(G.s, 0, snap.stock.dir);
  }
  train.carLag.fill(0);
  if (train.chain) train.chain.reset(G.s, 0, snap.stock?.dir ?? 1);
  train._lastV = 0;
  train.update(G.s, 0, 0);
  train.setDoorT(G.doorT);
  if (snap.stock) {
    const psd = playerPlatformPsd();
    const originPsd = stationObjFor(0)?.psdL;
    if (originPsd !== psd) originPsd?.setOpen(0);
    psd?.setOpen(G.doorT);
  } else {
    const so = stationObjFor(G.targetIdx);
    if (so) so.psdL.setOpen(G.doorsOpen ? 1 : 0);
  }
  /* 事件时刻以存档里的 legStart 为准，已触发过的事件跳过 */
  s.legStart = snap.legStart == null ? s.legStart : snap.legStart;
  s.events = s.plan.events.filter(e => e.legIndex === s.legIndex)
    .map(e => Object.assign({}, e, { at: s.legStart + e.atSec }));
  s.cursor = snap.cursor || 0;
  s.legFaults = snap.legFaults || 0;
  s.legFaultsFixed = snap.legFaultsFixed || 0;
  s.legCrowds = snap.legCrowds || 0;
  s.legCrowdsServed = snap.legCrowdsServed || 0;
  s.crowdStation = snap.crowdStation == null ? -1 : snap.crowdStation;
  s.phase = 'driving';
  if (snap.stock) {
    buildTimetable();
    updateCamera(0, true);
  }
  updateTimetable();
  updateHUD(true);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  sessionSave(true);
  toast('运营日已恢复 · 继续驾驶', 'good', 3800);
}

/* 菜单里的「继续运营日」入口 */
function sessionResumePrompt() {
  const btn = $('resumeDay');
  if (!btn) return;
  const data = sessionReadSave();
  const routeIdx = data ? ROUTES.findIndex(r => r.id === data.routeId) : -1;
  const route = routeIdx >= 0 ? ROUTES[routeIdx] : null;
  if (!data || !route) { btn.classList.add('hidden'); return; }
  const legIndex = data.phase === 'intermission' ? data.legIndex + 1 : data.legIndex;
  if (legIndex >= data.plan.legCount) { btn.classList.add('hidden'); return; }
  const lineName = (LINES[route.line] || {}).name || '';
  btn.innerHTML = `继续运营日 <span>${lineName} · 第 ${legIndex + 1}/${data.plan.legCount} 段 · ${sessionFmtClock(data.pendingStart)}</span>`;
  btn.classList.remove('hidden');
  btn.disabled = false;
  btn.onclick = async () => {
    btn.disabled = true;
    if (typeof AUDIO !== 'undefined') {
      AUDIO.init();
      if (typeof AUDIO.unlockPA === 'function') AUDIO.unlockPA();
      AUDIO.voiceOn = G.voice === 'on';
    }
    const ok = await sessionResume();
    if (!ok) btn.disabled = false;
  };
}

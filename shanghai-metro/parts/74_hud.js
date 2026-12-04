/* ================================================================
   HUD / 时刻表 / 执照考试 / PIS / AI 屏蔽门
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */
/* ---------------------------------------------------------------- HUD */
function toast(text, kind = 'info', ms = 3400) {
  const area = $('toastArea');
  if (typeof text === 'string' && text.startsWith('准点离站')) {
    [...area.children].forEach(c => {
      if ((c.textContent || '').includes('指差确认') || (c.textContent || '').includes('乘降未完成')) c.remove();
    });
  }
  const d = document.createElement('div');
  d.className = 'toast ' + (kind === 'info' ? '' : kind);
  d.textContent = text;
  area.appendChild(d);
  while (area.children.length > 2) area.removeChild(area.firstChild);
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms);
}
function showBanner(zh, en) {
  const b = $('stationBanner');
  b.querySelector('.zh').textContent = zh;
  b.querySelector('.en').textContent = en;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

let ttRows = [];
function buildTimetable() {
  const box = $('hudTT');
  box.innerHTML = '';
  ttRows = [];
  const ordered = G.activeService?.served || path.stations.map((st, i) => i).filter(playerServes);
  ordered.forEach(i => {
    const st = path.stations[i], plan = planStopOf(i);
    const row = document.createElement('div');
    row.className = 'tt-row' + (i === G.targetIdx ? ' now' : '');
    row.innerHTML = `<span class="st"></span><span>${st.zh}</span><span class="t1">${fmtClockShort(plan.arr)}</span><span class="t2">${fmtClockShort(plan.dep)}</span>`;
    box.appendChild(row);
    ttRows.push({ row, idx: i });
  });
  $('hudLine').textContent = line.name;
  $('hudSeg').textContent = routeDef.seg;
  $('hudService').textContent = (G.serviceKind || routeDef.seg) + ((!!G.reverse !== (playerDirection() < 0)) ? '·返' : '');
  document.documentElement.style.setProperty('--line', line.color);
  document.documentElement.style.setProperty('--line-ink', typeof contrastInk === 'function' ? contrastInk(line.color) : '#0a1206');
  document.documentElement.style.setProperty('--line-glow', line.color + '59');
  const keysEl = $('hudKeysHint');
  if (keysEl) {
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(line) : { goa4: false };
    keysEl.innerHTML = sp.goa4
      ? '<span><b>GoA4</b> 全自动无人值守（可人工干预）</span><span><b>C</b> 切换视角</span><span><b>Tab</b> 调度</span>'
      : '<span><b>W/S</b> 牵引制动</span><span><b>O/P</b> 开关门</span><span><b>A</b> ATO</span><span><b>N/B</b> 模式/退行</span><span><b>Y/L</b> 指差/处置</span><span><b>Tab</b> 调度</span>';
  }
}
function updateTimetable() {
  if (G.touchMode || G.hudMinimal) return;
  ttRows.forEach((item, k) => {
    const isNow = item.idx === G.targetIdx;
    item.row.classList.toggle('now', isNow);
    item.row.classList.toggle('done', (item.idx - G.targetIdx) * playerDirection() < 0);
    if (isNow && item.row.scrollIntoView) item.row.scrollIntoView({ block: 'nearest' });
  });
}
/* ---------------- 执照考试 ---------------- */
function examInit() {
  G.examTasks = [
    { id: 'depart', label: '首站正点发车（±20 秒）', ok: null },
    { id: 'stop', label: '连续 3 站停车误差 ≤ 0.3 m', ok: null, prog: 0 },
    { id: 'eb', label: '全程未施加紧急制动', ok: true },
    { id: 'atp', label: '全程未触发 ATP 制动', ok: true },
    { id: 'door', label: '站站开门办理乘降', ok: true }
  ];
  G.examDone = 0;
  examRender();
}

function examEvent(id, val) {
  if (!G.exam || !G.examTasks.length) return;
  const t = G.examTasks.find(x => x.id === id);
  if (!t) return;
  if (id === 'stop') {
    if (val <= 0.3) {
      t.prog = (t.prog || 0) + 1;
      if (t.prog >= 3) t.ok = true;
    } else {
      t.prog = 0;
    }
  } else if (id === 'depart') {
    t.ok = Math.abs(val) <= 20;
  } else {
    t.ok = !!val;
  }
  examRender();
}

function examRender() {
  const box = $('examPanel');
  if (!box) return;
  const on = G.exam && G.mode === 'driving';
  box.classList.toggle('on', !!on);
  if (!on) return;
  const done = G.examTasks.filter(t => t.ok === true).length;
  box.innerHTML = `<h6>执照考试 · ${done}/${G.examTasks.length}</h6>` +
    G.examTasks.map(t => {
      const cls = t.ok === true ? 'ok' : t.ok === false ? 'bad' : '';
      const mark = t.ok === true ? '✓' : t.ok === false ? '✕' : '·';
      const extra = t.id === 'stop' && t.ok !== true ? `（${t.prog || 0}/3）` : '';
      return `<div class="exam-item ${cls}"><i>${mark}</i><span>${t.label}${extra}</span></div>`;
    }).join('');
}

function examPassed() {
  return G.examTasks.length > 0 && G.examTasks.every(t => t.ok === true);
}
/* 站台 PIS：显示下一列车到站时间 */
function formatPisCountdown(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}
function updatePisDisplays() {
  const ride = typeof activeRideTrain === 'function' ? activeRideTrain() : null;
  const rideAi = ride && ride.aiRef && !ride.aiRef.dead ? ride.aiRef : null;
  const activeDir = rideAi ? rideAi.dir : playerDirection();
  const term = path.stations[activeDir > 0 ? path.stations.length - 1 : 0];
  const activeTargetIdx = rideAi ? rideAi.idx : G.targetIdx;
  const activeDestZh = rideAi ? (rideAi.destZh || term.zh) : (G.destZh || term.zh);
  const activeSvcKind = rideAi ? rideAi.serviceKind : G.serviceKind;
  const svcPrefix = activeSvcKind && activeSvcKind !== '大交路' && activeSvcKind !== '环线' ? '[' + activeSvcKind + '] ' : '';
  const connection = refreshPassengerConnection();
  const show = (idx, so) => {
    if (!so || !so.pis) return;
    const st = path.stations[idx];
    if (!st) return;
    const d = rideAi ? rideAi.gapToStop(idx) : stationDist(idx);
    let eta = '—', label = '暂无列车', etaCaption = '', soon = false;
    let pisDir = `${svcPrefix}开往 ${activeDestZh}`;
    const walkPlat = G.walk && G.walk.active && !G.walk.inTrain && G.walk.station === idx;
    if (walkPlat) {
      const next = connection;
      if (next) {
        const k = next.serviceKind && next.serviceKind !== '大交路' ? '[' + next.serviceKind + '] ' : '';
        pisDir = k + '开往 ' + next.destZh;
        const seconds = G.nextTrainEta;
        const arrived = seconds === 0;
        eta = arrived ? '已到站' : formatPisCountdown(seconds);
        etaCaption = arrived ? '' : '距到站 (分:秒)';
        label = next.carNo + (arrived ? '' : ' · 约' + fmtClockShort(G.clock + seconds) + '到');
        soon = seconds < 45;
      } else {
        label = '调度中';
        pisDir = '本站候车';
      }
    } else if (activeTargetIdx === idx) {
      if (rideAi ? (rideAi.state === 'dwell' && rideAi.idx === idx) : (d < 0)) { eta = '已到站'; label = ''; }
      else if (d < 30) { eta = '即将'; label = '进站'; soon = true; }
      else {
        const tt = estimateRunTime(Math.max(30, d), 60);
        eta = Math.ceil(tt / 60) + "'";
        label = `${Math.round(d)} m`;
        soon = tt < 100;
      }
    } else if ((activeTargetIdx - idx) * activeDir > 0) {
      eta = '已过'; label = '';
    } else {
      const tt = estimateRunTime(Math.max(30, d), 60) + 60;
      eta = Math.ceil(tt / 60) + "'";
      label = '预计';
    }
    drawPis(so.pis, {
      color: line.color, line: line.name,
      dir: pisDir,
      eta, etaLabel: label, etaCaption, soon,
      clock: fmtClock(G.clock),
      tip: st.tr && st.tr.length ? `可换乘 ${st.tr.join('、')}` : '请站在安全线内候车'
    });
  };
  const shown = new Set();
  const showOnce = idx => { if (idx != null && !shown.has(idx)) { shown.add(idx); show(idx, stationObjFor(idx)); } };
  showOnce(activeTargetIdx - activeDir);
  showOnce(activeTargetIdx);
  const nx = rideAi
    ? (typeof aiNextServedIdx === 'function' ? aiNextServedIdx(rideAi, rideAi.idx + activeDir) : -1)
    : nextServedIdx(G.targetIdx);
  if (nx >= 0 && nx < stationObjs.length) showOnce(nx);
  if (G.walk && G.walk.active && !G.walk.inTrain) showOnce(G.walk.station);
}
/* AI 停站时联动对应侧屏蔽门 */
function updateAiPsd() {
  for (const ai of aiTrains) {
    if (ai.dead) continue;
    if (ai.state === 'dwell') {
      let so = null, bd = 1e9;
      for (const s of stationObjs) {
        if (!s) continue;
        /* stationObjs.s 已是停车标里程 st.stopS（勿再叠加 stopZ）；反向车身位于 [s, s+len] */
        const stopS = ai.dir > 0 ? (s.s || 0) : ((s.s || 0) - (ai.len || 138.55));
        const d = Math.abs(ai.s - stopS);
        if (d < bd) { bd = d; so = s; }
      }
      if (so && bd < 18) {
        const effLat = typeof trainEffectiveLat === 'function' ? trainEffectiveLat(ai.train, ai.s) : ai.lateral;
        if (ai.train && so.station && typeof doorSideForStation === 'function') {
          ai.train.doorSide = doorSideForStation(so.station, !!ai.usesPassingLoop);
        }
        const psd = typeof so.psdFor === 'function' ? so.psdFor(effLat) : (effLat > 0 ? so.psdR : so.psdL);
        if (psd) {
          if (typeof psd.setService === 'function') psd.setService({ line: ai.line, route: ai.path, direction: ai.dir, destination: ai.dest });
          psd.setOpen(ai.doorT); ai._psd = { psd, so };
        }
      }
    } else if (ai._psd) {
      if (ai._psd.psd !== playerPlatformPsd() || (G.stopState !== 'stop' && G.stopState !== 'dwell')) ai._psd.psd.setOpen(0);
      ai._psd = null;
    }
  }
}
function drawSpeedDial(speedKmh, limitKmh) {
  if (typeof G !== 'undefined' && G && G.touchMode) return;
  const canvas = $('speedDial');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const speed = Number.isFinite(speedKmh) ? speedKmh : 0;
  const limit = Number.isFinite(limitKmh) ? limitKmh : 80;
  const curLine = (typeof line !== 'undefined' && line) ? line : null;
  const curSpec = (typeof lineConsistSpec === 'function' && curLine) ? lineConsistSpec(curLine) : { vmax: curLine ? curLine.vmax : 80 };
  const refV = Math.max(curSpec.vmax || 80, limit, speed);
  const maxScale = refV >= 340 ? 440 : refV >= 200 ? 320 : refV >= 140 ? 180 : 120;
  const step = maxScale >= 320 ? 20 : 10;
  const majorStep = maxScale >= 360 ? 80 : maxScale >= 240 ? 40 : maxScale >= 160 ? 30 : 20;
  const centerX = 100, centerY = 100, radius = 78;
  const startAngle = Math.PI * 0.75, sweep = Math.PI * 1.5;
  const angleFor = value => startAngle + clamp(value, 0, maxScale) / maxScale * sweep;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, startAngle, startAngle + sweep);
  ctx.strokeStyle = 'rgba(255,255,255,.12)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, angleFor(limit), startAngle + sweep);
  ctx.strokeStyle = '#ff4d4f';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 9.5px -apple-system,"Segoe UI",sans-serif';
  for (let kmh = 0; kmh <= maxScale; kmh += step) {
    const angle = angleFor(kmh);
    const major = kmh % majorStep === 0;
    const innerRadius = major ? 61 : 66;
    const outerRadius = 72;
    ctx.beginPath();
    ctx.moveTo(centerX + Math.cos(angle) * innerRadius, centerY + Math.sin(angle) * innerRadius);
    ctx.lineTo(centerX + Math.cos(angle) * outerRadius, centerY + Math.sin(angle) * outerRadius);
    ctx.strokeStyle = major ? 'rgba(234,241,246,.82)' : 'rgba(133,152,166,.52)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#9fb0bb';
      ctx.fillText(String(kmh), centerX + Math.cos(angle) * 47, centerY + Math.sin(angle) * 47);
    }
  }
  const pointerAngle = angleFor(speed);
  ctx.beginPath();
  ctx.moveTo(centerX - Math.cos(pointerAngle) * 10, centerY - Math.sin(pointerAngle) * 10);
  ctx.lineTo(centerX + Math.cos(pointerAngle) * 58, centerY + Math.sin(pointerAngle) * 58);
  ctx.strokeStyle = speed > limit ? '#ff6b5a' : '#c9f07a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(centerX, centerY, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#eaf1f6';
  ctx.fill();
  // 数字车速底板，避免与零位指针/刻度视觉冲突
  ctx.fillStyle = 'rgba(8,12,16,.88)';
  ctx.beginPath();
  ctx.roundRect(centerX - 24, 114, 48, 28, 7);
  ctx.fill();
  ctx.fillStyle = '#eaf1f6';
  ctx.font = '700 24px -apple-system,"Segoe UI",sans-serif';
  ctx.fillText(String(Math.round(speed)), centerX, 129);
  ctx.restore();
}

const _hudCache = Object.create(null);
function hudSetText(id, val) {
  const s = String(val);
  if (_hudCache['t:' + id] === s) return;
  const el = $(id);
  if (!el) return;
  _hudCache['t:' + id] = s;
  el.textContent = s;
}
function hudSetClass(id, cls) {
  const s = String(cls);
  if (_hudCache['c:' + id] === s) return;
  const el = $(id);
  if (!el) return;
  _hudCache['c:' + id] = s;
  el.className = s;
}
function hudSetStyle(id, prop, val) {
  const s = String(val);
  const k = 's:' + id + ':' + prop;
  if (_hudCache[k] === s) return;
  const el = $(id);
  if (!el) return;
  _hudCache[k] = s;
  el.style[prop] = s;
}
function hudToggle(id, cls, on) {
  const b = !!on;
  const k = 'g:' + id + ':' + cls;
  if (_hudCache[k] === b) return;
  const el = $(id);
  if (!el) return;
  _hudCache[k] = b;
  el.classList.toggle(cls, b);
}

function passengerRideStatusText(it, w) {
  const prefix = it.seated ? '已就座 · ' : '站立 · ';
  const ai = it.aiRef && !it.aiRef.dead ? it.aiRef : null;
  if (ai) {
    const curZh = path.stations[ai.idx]?.zh || '';
    if (ai.state === 'turnback') {
      const remTb = Math.max(0, Math.ceil((ai._C?.turnbackTime ?? AI_DEFAULTS.AI_TURNBACK) - (ai.dwellT || 0)));
      return prefix + (remTb > 0 ? `终点折返中（约 ${remTb}s）` : '终点折返 · 等待反向发车泊位');
    }
    if (ai.state === 'originQueue') return prefix + '站外待发 · 等待始发泊位';
    if (ai.state === 'dwell') {
      if (ai.entryGap != null && !aiEntryReady(ai.dir, ai)) {
        const estWait = typeof estimateOriginReleaseWait === 'function' ? estimateOriginReleaseWait(ai) : 0;
        const waitTxt = estWait > 0 ? '约 ' + formatPisCountdown(estWait) : '队列出清中';
        return prefix + `${curZh} 始发待发 · 等前车出清（${waitTxt}）`;
      }
      if (ai.doorPhase === 'closing' || ai.doorPhase === 'locked' || ai.doorPhase === 'warning') {
        return prefix + `${curZh} 正在关门 · 即将发车`;
      }
      const rem = Math.max(1, Math.ceil((ai.dwellNeed || 0) - (ai.dwellT || 0)));
      return prefix + `${curZh} 停站办客 · 约 ${rem}s 后发车`;
    }
    const nxIdx = typeof aiNextServedIdx === 'function' ? aiNextServedIdx(ai) : ai.idx;
    const nxZh = path.stations[nxIdx]?.zh || curZh;
    const kmh = Math.round((ai.v || 0) * 3.6);
    return prefix + (kmh < 2 ? `区间临时停车 · 下一站 ${nxZh}` : `下一站 ${nxZh} · ${kmh} km/h`);
  }
  if (!G.aiTakeover) {
    const leftTk = Math.max(0, Math.ceil((G.aiTakeoverDelay ?? 60) - (w.awayTimer || 0)));
    return prefix + `停站待发 · ${leftTk}s 后 AI 接管`;
  }
  if (G.atoState === 'terminal') return prefix + '终点折返 · 等待反向发车泊位';
  const stZh = path.stations[G.targetIdx]?.zh || '';
  if (G.stopState !== 'run') {
    if (G.autoEntryGap != null && !aiEntryReady(playerDirection(), { entryGap: G.autoEntryGap }, true)) {
      return prefix + `${stZh} 始发待发 · 等前车出清`;
    }
    if (!G.doorsOpen || G.doorT < 0.98) return prefix + `${stZh} 正在关门 · 即将发车`;
    return prefix + `${stZh} 停站办客`;
  }
  const kmh = Math.round((G.v || 0) * 3.6);
  return prefix + (kmh < 2 ? `区间临时停车 · 下一站 ${stZh}` : `下一站 ${stZh} · ${kmh} km/h`);
}

let _wbFareBound = false;
const _wbFareCache = { at: -1, key: '', isDebt: false, fareText: '', fareHidden: false, seatTxt: '进入车厢' };
const _wbUiCache = {};
function updatePassengerHud(walking, force = false) {
  if (!G._wbBound) {
    G._wbBound = true;
    $('wbActSeat').addEventListener('click', walkInteractE);
    $('wbActTakeover').addEventListener('click', toggleTakeoverPanel);
    $('wbActCab').addEventListener('click', toggleWalk);
    $('takeoverBack').addEventListener('click', hideTakeoverPanel);
    $('wbActTransfer').addEventListener('click', showTransferPanel);
    $('wbActAlight').addEventListener('click', () => alightPassengerTrain());
    const endSess = $('wbEndSession');
    if (endSess) endSess.addEventListener('click', () => {
      if (typeof sessionFinishEarly === 'function') sessionFinishEarly();
    });
  }
  if (!_wbFareBound) {
    _wbFareBound = true;
    const wbFareBtn = $('wbFare');
    if (wbFareBtn) wbFareBtn.addEventListener('click', () => {
      if (!G.walk) return;
      const curIdx = G.walk.inTrain?.aiRef?.idx ?? (G.walk.inTrain ? G.targetIdx : G.walk.station);
      const curZh = (typeof path !== 'undefined' && path && path.stations && path.stations[curIdx]?.zh) || '';
      const fromZh = (G.fareTrip && G.fareTrip.originZh) || curZh;
      const toZh = (curZh && curZh !== fromZh) ? curZh : undefined;
      if (typeof openFareModal === 'function') {
        openFareModal({ from: fromZh, to: toZh, tab: 'single' });
      } else if (G.fareTrip && typeof queryNetworkFare === 'function') {
        const res = queryNetworkFare(getFareGraph(), G.fareTrip.originZh, curZh, {
          avoidMaglev: !(G.fareTrip.usedLines || []).some(n => /磁浮/.test(n))
        });
        if (res.ok && typeof toast === 'function') {
          const wal = loadFareWallet();
          toast(`乘车票价预览 · ${formatFareSummary(res)} · 余额 ¥${wal.balance}`, 'info', 4200);
        }
      }
    });
    const wbSpdBtn = $('wbSpeedToggle');
    if (wbSpdBtn) wbSpdBtn.addEventListener('click', () => {
      if (typeof cycleTimeScale === 'function') cycleTimeScale();
    });
  }
  const w = walking ? G.walk : null;
  const prompt = w?.prompt;
  hudToggle('hudAction', 'on', !!prompt);
  if (prompt) {
    hudSetText('hudActionKey', prompt.key || 'E');
    hudSetText('hudActionText', prompt.text || '');
  }
  if (!w) return;
  const it = w.inTrain;
  const station = path.stations[w.station];
  const local = it ? null : passengerOpenTrain();
  if (force) {
    for (const k of Object.keys(_wbUiCache)) delete _wbUiCache[k];
  }
  const cabDisabled = !it && !local;
  if (_wbUiCache.cabDisabled !== cabDisabled) {
    _wbUiCache.cabDisabled = cabDisabled;
    $('wbActCab').disabled = cabDisabled;
  }
  const alightHidden = !it;
  if (_wbUiCache.alightHidden !== alightHidden) {
    _wbUiCache.alightHidden = alightHidden;
    $('wbActAlight').hidden = alightHidden;
  }
  const transferHidden = !!it || !station?.tr?.length;
  if (_wbUiCache.transferHidden !== transferHidden) {
    _wbUiCache.transferHidden = transferHidden;
    $('wbActTransfer').hidden = transferHidden;
  }
  const wbSpd = $('wbSpeedToggle');
  if (wbSpd) {
    const ts = G.timeScale === 2 || G.timeScale === 4 ? G.timeScale : 1;
    const spdHidden = !it;
    if (_wbUiCache.spdHidden !== spdHidden) {
      _wbUiCache.spdHidden = spdHidden;
      wbSpd.hidden = spdHidden;
    }
    if (_wbUiCache.spdScale !== ts) {
      _wbUiCache.spdScale = ts;
      wbSpd.textContent = `倍速 ${ts}×`;
      wbSpd.classList.toggle('fast', ts > 1);
    }
  }
  const wbFare = $('wbFare');
  const curIdx = it ? (it.aiRef ? it.aiRef.idx : G.targetIdx) : w.station;
  const curZh = path.stations[curIdx]?.zh || '';
  const tripOrigin = (G.fareTrip && G.fareTrip.originZh) || '';
  const tripLines = (G.fareTrip && G.fareTrip.usedLines) ? G.fareTrip.usedLines.length : 0;
  const tripSeated = (it && it.seated) ? 1 : 0;
  const fareCacheKey = `${curZh}|${tripOrigin}|${tripLines}|${it ? 1 : 0}|${tripSeated}|${w.level || ''}|${w.concourseZone || ''}`;
  const nowPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  if (force || _wbFareCache.key !== fareCacheKey || (nowPerf - _wbFareCache.at) >= 250) {
    _wbFareCache.at = nowPerf;
    _wbFareCache.key = fareCacheKey;
    const wal = typeof loadFareWallet === 'function' ? loadFareWallet() : null;
    const activePasses = (wal && typeof getActivePasses === 'function') ? getActivePasses(wal) : [];
    const isDebt = !!(wal && wal.balance < 0);
    let fareText = '';
    let fareHidden = true;
    if (G.fareTrip && tripOrigin && typeof queryNetworkFare === 'function' && typeof getFareGraph === 'function') {
      const destZh = curZh || tripOrigin;
      const prevRes = queryNetworkFare(getFareGraph(), tripOrigin, destZh, {
        avoidMaglev: !(G.fareTrip.usedLines || []).some(n => /磁浮/.test(n))
      });
      fareHidden = false;
      if (prevRes.ok) {
        const hasTk = wal && typeof findMatchingTicket === 'function' && findMatchingTicket(wal, tripOrigin, destZh) >= 0;
        const passOk = activePasses.find(p => p.kind === 'unlimited' && (!prevRes.suburbanFare || p.covers.includes('suburban')) && !prevRes.maglevFare);
        const tag = passOk ? `${passOk.shortName}¥0` : (hasTk ? '单程票¥0' : `¥${prevRes.actualFare}${prevRes.discounted ? '(9折)' : ''}`);
        fareText = `${tripOrigin}→${destZh} ${tag}`;
      } else {
        fareText = isDebt ? `欠款 -¥${Math.abs(wal.balance).toFixed(0)}·购票` : `购票 · ¥${wal ? wal.balance.toFixed(0) : 0}`;
      }
    } else if (wal) {
      fareHidden = false;
      const topPass = activePasses[0];
      if (topPass && topPass.kind === 'unlimited') fareText = `购票 · ${topPass.shortName}`;
      else if (topPass && topPass.kind === 'count') fareText = `购票 · 余${topPass.remainingRides}次`;
      else if (wal.tickets && wal.tickets.length) fareText = `购票 · 票×${wal.tickets.length}`;
      else if (isDebt) fareText = `欠款 -¥${Math.abs(wal.balance).toFixed(0)}·购票`;
      else fareText = `购票 · ¥${wal.balance.toFixed(0)}`;
    }
    let seatTxt = it ? (it.seated ? '站起' : '就座') : '进入车厢';
    if (!it && wal && typeof canBoardTrainWithTicket === 'function') {
      const gRes = canBoardTrainWithTicket(wal, station?.zh || '', line, { inTrip: !!G.fareTrip });
      if (!gRes.allowed) seatTxt = gRes.reason === 'overdraft_limit' ? '欠费满额·禁上' : '先购票上车';
      else if (gRes.waived) seatTxt = '免票上车(赊账)';
    }
    _wbFareCache.isDebt = isDebt;
    _wbFareCache.fareText = fareText;
    _wbFareCache.fareHidden = fareHidden;
    _wbFareCache.seatTxt = seatTxt;
  }
  if (wbFare) {
    hudToggle('wbFare', 'debt', _wbFareCache.isDebt);
    if (_wbFareCache.lastHidden !== _wbFareCache.fareHidden) {
      _wbFareCache.lastHidden = _wbFareCache.fareHidden;
      wbFare.hidden = _wbFareCache.fareHidden;
    }
    if (!_wbFareCache.fareHidden) hudSetText('wbFare', _wbFareCache.fareText);
  }
  const endBtn = $('wbEndSession');
  if (endBtn) {
    const endHidden = !(typeof sessionActive === 'function' && sessionActive());
    if (_wbUiCache.endHidden !== endHidden) {
      _wbUiCache.endHidden = endHidden;
      endBtn.hidden = endHidden;
    }
  }
  hudSetText('wbClock', fmtClock(G.clock));
  hudSetText('wbCabTxt', it ? '驾驶本列' : '驾驶到站列车');
  const concTag = w.level === 'concourse'
    ? (w.concourseZone === 'unpaid' ? '站厅 · 非付费区' : '站厅 · 付费区')
    : w.level === 'ramp'
      ? '楼扶梯'
      : '站台';
  hudSetText('wbLoc', it ? ((it.aiRef?.carNo || G.carNo) + ' 次 · ' + (it.carIdx + 1) + ' 号车厢')
    : (station?.zh || '') + ' · ' + concTag);
  hudSetText('wbSeatTxt', _wbFareCache.seatTxt);
  if (it) hudSetText('wbTimer', passengerRideStatusText(it, w));
  else if (G.nextTrainNo && Number.isFinite(G.nextTrainEta)) {
    const next = G.nextTrainRef;
    const ready = !!local?.aiRef && local.aiRef === next;
    const eta = G.nextTrainEta;
    hudSetText('wbTimer', '下一班 ' + G.nextTrainNo + ' · ' + (ready ? '已开门' : eta <= 0 ? '已到站' : '距到站 ' + formatPisCountdown(eta) + '（约' + fmtClockShort(G.clock + eta) + '）'));
  } else hudSetText('wbTimer', '候车 · 调度中');
  hudToggle('wbTimer', 'ai', !!it?.aiRef || !!G.aiTakeover);
}

let _lastTtTargetIdx = -1;
function updateHUD(force = false) {
  if (!path || !train) return;
  if (_lastTtTargetIdx !== G.targetIdx) {
    _lastTtTargetIdx = G.targetIdx;
    updateTimetable();
  }
  if (force) {
    _hudCache.dialKey = '';
    delete _hudCache['g:hudDoorL:open'];
    delete _hudCache['g:hudDoorR:open'];
  }
  const walking = !!G.walk?.active;
  hudToggle('hud', 'passenger', walking);
  hudToggle('hud', 'riding', !!(walking && G.walk?.inTrain));
  hudToggle('hud', 'seated', !!(walking && G.walk?.inTrain?.seated));
  hudToggle('walkHudBar', 'on', walking);
  hudSetText('hudTrainNo', walking ? '' : (G.carNo || ''));
  updatePassengerHud(walking, force);
  if (walking) {
    if (G.touchMode && typeof updateTouchUI === 'function') updateTouchUI();
    return;
  }
  const st = path.stations[G.targetIdx];
  /* 正晚点（P1-2）：司机室 HMI 之外，主 HUD 也给一个读数。
     口径与 HMI 一致（currentDelay），±5 s 内按正点处理。 */
  const dv = currentDelay();
  G.puncDelay = dv;
  hudSetText('hudPunc', Math.abs(dv) <= 5 ? '正点' : (dv > 0 ? `晚点 ${dv} s` : `早点 ${-dv} s`));
  hudSetClass('hudPunc', Math.abs(dv) > 60 ? 'bad' : Math.abs(dv) > 15 ? 'late' : dv < -5 ? 'early' : '');
  const dist = Math.max(0, stationDist());
  hudSetText('hudNextZh', st.zh);
  hudSetText('hudNextEn', st.en);
  hudSetText('hudDist', Math.round(dist));
  hudSetText('hudTime', fmtClock(G.clock));
  const spdRound = Math.round(G.v * 3.6);
  hudSetText('hudSpeed', spdRound);
  const lim = Math.round(G.vPermitted != null ? G.vPermitted : (G.limit || 80));
  hudSetText('hudLimit', lim);
  hudSetClass('hudLimit', (G.eb || G.atpSbi) ? 'eb' : (lim < 70 || G.atpWarn ? 'warn' : ''));
  const badge = G.cbtcBadge || (G.sigMode === 'fixed' ? (G.ato ? 'AM-I' : 'SM-I') : (G.ato ? 'AM-C' : 'SM-C'));
  hudSetText('hudCbtcMode', badge);
  hudSetClass('hudCbtcMode', 'cbtc-badge' + ((badge === 'NRM' || badge === 'OFF') ? ' nrm' : (badge.endsWith('-I') || badge === 'RM') ? ' warn' : ''));
  const maD = Math.max(0, Math.round(G.maDist != null ? G.maDist : dist));
  const maBarPct = ((G.logTargetBar != null ? G.logTargetBar : 1) * 100).toFixed(1) + '%';
  hudSetStyle('hudMaFill', 'width', maBarPct);
  hudSetStyle('hudMaFill', 'background', maD < 50 ? '#ff5a4a' : maD < 220 ? '#ffb020' : 'var(--line)');
  hudSetText('hudMaDist', maD + ' m');
  const overshootNeed = G.stopStatus === 'overshoot_auth' && !G.reverseAuth;
  hudSetText('hudDoorEnable', G.doorsOpen ? '已开启' : G.doorEnable ? '允许开门' : G.respotNeeded ? '欠标二停' : G.reverseAuth ? '退行 5km/h' : overshootNeed ? '冲标·需退行(B)' : '联锁封锁');
  hudSetStyle('hudDoorEnable', 'color', G.doorsOpen ? '#ffb020' : G.doorEnable ? '#3ddc97' : overshootNeed ? '#ff6b5a' : '#ff9f43');
  const revBtn = $('hudReverseBtn');
  if (revBtn) {
    if (!revBtn.dataset.bound) {
      revBtn.dataset.bound = '1';
      revBtn.addEventListener('click', () => {
        if (G.reverseAuth) {
          playerCabToast('授权退行激活中 · 轻推 W 倒回停车标内后按 S 停稳即可开门', 'info', 3400);
        } else if (typeof authorizeReverseSpot === 'function') {
          authorizeReverseSpot();
        }
      });
    }
    const showRevBtn = !G.touchMode && ((overshootNeed && Math.abs(G.v) <= 0.15 && !G.doorsOpen) || !!G.reverseAuth);
    hudToggle('hudReverseBtn', 'hidden', !showRevBtn);
    hudToggle('hudReverseBtn', 'active', !!G.reverseAuth);
    if (showRevBtn) {
      hudSetText('hudReverseBtn', G.reverseAuth ? '授权退行中 RM ≤5km/h · 按 W 倒回停车标' : '冲标 · 点击申请授权退行 (B)');
    }
  }
  const drive = G.drive || null;
  const driveValue = key => drive && Number.isFinite(drive[key]) ? drive[key] : 0;
  hudSetText('hudNotch', drive && typeof drive.label === 'string' && drive.label ? drive.label : '—');
  const jerk = driveValue('jerk');
  const jerkLim = typeof difficultyProfile === 'function' ? difficultyProfile(G.diff).jerkLimit : 0.75;
  hudSetText('hudJerk', drive ? jerk.toFixed(2) + ' m/s³' : '—');
  hudToggle('hudJerk', 'warm', !!drive && jerk > jerkLim);
  hudSetText('hudStopDist', Math.round(drive ? driveValue('stopDist') : stationDist()) + ' m');
  hudSetText('hudRec', Math.round(drive ? driveValue('recKmh') : lim) + ' km/h');
  hudSetText('hudComfort', drive ? Math.round(driveValue('comfort')) + ' / 100' : '—');
  const dialNow = Date.now();
  const dialKey = spdRound + '|' + lim;
  if (force || (dialKey !== _hudCache.dialKey && (!G._dialT || dialNow - G._dialT >= 50))) {
    G._dialT = dialNow;
    _hudCache.dialKey = dialKey;
    drawSpeedDial(G.v * 3.6, lim);
  }
  const hudRoot = $('hud');
  if (hudRoot) hudToggle('hud', 'minimal', !!G.hudMinimal);
  const minimalToggle = $('hudMinimalToggle');
  if (minimalToggle) {
    hudSetText('hudMinimalToggle', G.hudMinimal ? '完整' : '精简');
    if (force || _hudCache.minAria !== !!G.hudMinimal) {
      _hudCache.minAria = !!G.hudMinimal;
      minimalToggle.setAttribute('aria-pressed', String(!!G.hudMinimal));
    }
    if (!G._hudMinimalBound) {
      G._hudMinimalBound = true;
      minimalToggle.addEventListener('click', () => {
        G.hudMinimal = !G.hudMinimal;
        if (typeof saveSettings === 'function') saveSettings({ hudMinimal: G.hudMinimal });
        hudToggle('hud', 'minimal', !!G.hudMinimal);
        hudSetText('hudMinimalToggle', G.hudMinimal ? '完整' : '精简');
        _hudCache.minAria = !!G.hudMinimal;
        minimalToggle.setAttribute('aria-pressed', String(!!G.hudMinimal));
      });
    }
  }
  const spdBtn = $('hudSpeedToggle');
  if (spdBtn) {
    const ts = G.timeScale === 2 || G.timeScale === 4 ? G.timeScale : 1;
    hudSetText('hudSpeedToggle', `${ts}×`);
    hudToggle('hudSpeedToggle', 'fast', ts > 1);
    if (force || _hudCache.spdAria !== (ts > 1)) {
      _hudCache.spdAria = ts > 1;
      spdBtn.setAttribute('aria-pressed', String(ts > 1));
    }
    if (!spdBtn.dataset.bound) {
      spdBtn.dataset.bound = '1';
      spdBtn.addEventListener('click', () => {
        if (typeof cycleTimeScale === 'function') cycleTimeScale();
      });
    }
  }
  const lv = clamp(Number.isFinite(G.lever) ? G.lever : 0, -1, 1);
  hudSetStyle('hudTraction', 'width', (lv > 0 ? (lv * 50).toFixed(2) : 0) + '%');
  hudSetStyle('hudBrake', 'width', (lv < 0 ? (-lv * 50).toFixed(2) : 0) + '%');
  hudSetText('hudLeverTxt', G.eb ? '紧急制动' : lv > 0.005 ? `牵引 ${Math.round(lv * 100)}%` : lv < -0.005 ? `制动 ${Math.round(-lv * 100)}%` : '0%');
  if (G.leaderGap != null && G.leaderGap < 1200) {
    hudSetText('hudLeader', `${G.leaderNo}  ${Math.round(Math.max(0, G.leaderGap))} m`);
    hudSetStyle('hudLeader', 'color', G.leaderGap < 220 ? '#ff9f43' : '');
  } else {
    hudSetText('hudLeader', '—');
    hudSetStyle('hudLeader', 'color', '');
  }
  const dSide = (typeof train !== 'undefined' && train && train.doorSide) ? train.doorSide : 1;
  hudToggle('hudDoorL', 'open', G.doorT > 0.1 && dSide > 0);
  hudToggle('hudDoorR', 'open', G.doorT > 0.1 && dSide < 0);
  const ht = $('cabHoverTip');
  if (ht) {
    const ch = G.cabHover;
    const showHover = !!(ch && G.mode === 'driving' && G.camMode === 0 && !(G.walk && G.walk.active));
    const hoverTxt = showHover ? `${ch.label}${ch.state ? ' · ' + ch.state : ''}` : '';
    const hoverKey = (showHover ? '1:' : '0:') + hoverTxt;
    if (force || _hudCache.cabHoverKey !== hoverKey) {
      _hudCache.cabHoverKey = hoverKey;
      if (showHover) {
        ht.textContent = hoverTxt;
        ht.classList.add('on');
      } else {
        ht.classList.remove('on');
      }
    }
  }
  /* 车钩力：多质点动力学的外部可观测指标。
     拉伸为正（起动时后车拖曳），压缩为负（制动时后车顶上来）。 */
  if (G.coupler && (Math.abs(G.coupler.tension) > 2 || Math.abs(G.coupler.compression) > 2)) {
    const v = Math.abs(G.coupler.compression) > G.coupler.tension ? G.coupler.compression : G.coupler.tension;
    hudSetText('hudCoupler', `${v > 0 ? '拉' : '压'} ${Math.abs(Math.round(v))} kN`);
    hudSetStyle('hudCoupler', 'color', Math.abs(v) > 120 ? '#ff6b5a' : Math.abs(v) > 60 ? '#ffb020' : '#7f939f');
  } else {
    hudSetText('hudCoupler', '—');
    hudSetStyle('hudCoupler', 'color', '');
  }
  /* 乘降状态（C-CROWD@1）：G.crowdStatus 可能为 null，判空后跳过渲染 */
  const cs = G.crowdStatus;
  hudToggle('hudCrowd', 'on', !!cs);
  hudToggle('hudCrowd', 'done', !!(cs && cs.done));
  if (cs) {
    hudSetText('hudCrowdVal', cs.done ? '乘降完成' : `剩余 ${Math.max(0, Math.round(cs.remaining))} 人`);
  }
  hudToggle('ebBanner', 'on', G.eb);
  hudToggle('atoBtn', 'on', G.ato);
  const prev = path.stations[G.targetIdx - playerDirection()];
  const progress = clamp(1 - dist / Math.max(1, prev ? Math.abs(st.stopS - prev.stopS) : 1), 0, 1);
  hudSetStyle('hudStopFill', 'width', (G.stopState === 'dwell' || G.stopState === 'stop' ? 100 : (progress * 100).toFixed(2)) + '%');
  let status = '区间运行';
  if (G.sigMode === 'fixed') status = '固定闭塞 · 按地面信号行车';
  if (G.fault) {
    status = G.fault.type === 'door' ? '车门故障 · 按 L 切除'
      : G.fault.type === 'traction' ? '牵引故障 · 限速 40'
        : G.fault.type === 'signal' ? 'ATP 故障 · 固定闭塞'
          : G.fault.type === 'pantograph' ? '受电弓故障 · 牵引锁定'
            : '制动故障 · 制动力下降';
  }
  else if (G.eb) status = '紧急制动';
  else if (G.atpSbi) status = 'ATP 常用干预 · 减速至 Vperm - 3';
  else if (G.reverseAuth) status = '授权退行 · RM 限速 5 km/h';
  else if (G.respotNeeded) status = '欠标未对准 · 请推牵引二次对标';
  else if (G.slipping) status = '轮对空转 · 黏着受限';
  else if (G.slowzone && G.clock < G.slowzone.until) status = `临时限速 ${G.slowzone.limit} km/h`;
  else if (G.regenOn && G.v > 1) status = '再生制动 · 能量回馈';
  else if (G.ato) status = G.atoState === 'dwell' ? 'ATO 停站' : 'ATO 自动运行';
  else if (G.stopState === 'dwell') status = '停站作业';
  else if (G.stopState === 'stop') status = '停稳';
  else if (G.atpWarn) status = '超速警告';
  else if (isLastServed(G.targetIdx) && G.stopState === 'dwell') status = '终到';
  hudSetText('hudStatus', status);
  hudSetClass('hudStatus', (G.eb || G.atpSbi || G.atpWarn) ? 'late' : '');
  // 停车误差
  if (G.stopState === 'stop' || G.stopState === 'dwell') {
    const e = -stationDist();
    hudSetText('hudStopDelta', (e >= 0 ? '+' : '') + e.toFixed(2) + ' m');
    hudSetStyle('hudStopDelta', 'color', Math.abs(e) < 0.35 ? '#3ddc97' : Math.abs(e) < 1.5 ? '#ffb020' : '#ff6b5a');
  } else {
    hudSetText('hudStopDelta', dist > 0 ? `${Math.round(dist)} m` : '—');
    hudSetStyle('hudStopDelta', 'color', '');
  }
  // 停站倒计时
  if (G.stopState === 'dwell') {
    const dwell = G.clock - (planStopOf(G.targetIdx).arr ?? G.clock);
    hudSetText('hudDwell', `停站 ${Math.max(0, Math.round(dwell))}s`);
  } else if (G.doorsOpen) {
    hudSetText('hudDwell', '开门');
  } else if (G.stopState === 'run' && G.v > 0.5 && !G.ato) {
    const d = stationDist();
    const need = d > 1 ? (G.v * G.v) / (2 * d) / BRK_SRV : 0;
    if (need > 0.12) {
      hudSetText('hudDwell', `建议制动 ${Math.min(100, Math.round(need * 100))}%`);
      hudSetStyle('hudDwell', 'color', need > 0.85 ? '#ff6b5a' : need > 0.5 ? '#ffb020' : '#8b9daa');
    } else {
      hudSetText('hudDwell', '区间运行');
      hudSetStyle('hudDwell', 'color', '');
    }
  } else {
    hudSetText('hudDwell', G.v > 0.1 ? '运行中' : '待发车');
    hudSetStyle('hudDwell', 'color', '');
  }
  if (G.touchMode && typeof updateTouchUI === 'function') updateTouchUI();
}

/* =====================================================================
   AI 列车：本务之外的其它列车
   —— 对向车（另一条正线）、同向车（本务前方，可被追踪）
   —— 按站停站、按曲线限速、跟车保持间隔、终端折返

   决策逻辑已抽到 54_aibody.js（aiUpdate，纯函数、零 Three.js 依赖）。
   本文件只负责：构造 Three.js 车辆、把决策结果同步到车体、布置场景。
   ===================================================================== */
const AI_BRK = 0.95;        // AI 常用制动
const AI_ACC = 1.0;         // AI 牵引
const AI_VMAX = 22.2;       // 80 km/h

class AiTrain {
  constructor(path, line, opts = {}) {
    this.path = path;
    this.line = line;
    this.dir = opts.dir || 1;
    this.lateral = opts.lateral ?? aiTrackFor(this.dir);
    this.carNo = opts.carNo || '0000';
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(line) : null;
    this.cars = opts.train?.cars.length || opts.cars || (sp ? sp.cars : 6);
    this.carLen = sp ? sp.carLen : CAR_LEN;
    this.carGap = sp ? sp.carGap : CAR_GAP;
    this.vmax = line.vmax || (sp ? sp.vmax : AI_VMAX * 3.6);
    this.vmaxMs = this.vmax * KMH;
    this.len = this.cars * this.carLen + (this.cars - 1) * this.carGap;
    this.seed = (parseInt(this.carNo, 10) || 7) % 13;
    this.dest = opts.dest || path.stations[this.dir > 0 ? path.stations.length - 1 : 0];
    this.serviceKind = opts.serviceKind || (path.loop ? '环线' : '大交路');
    this.destZh = opts.destZh || this.dest.zh;
    this.managed = !!opts.managed;
    this.stops = opts.stops !== false;
    this.usesPassingLoop = opts.usesPassingLoop !== undefined
      ? !!opts.usesPassingLoop
      : !!(this.serviceKind !== '大站车' && path && path.sidingRanges && path.sidingRanges.length);
    this.train = opts.train || new Train(line, path, {
      cars: this.cars, player: false, lateral: this.lateral, dir: this.dir, dest: this.dest, liteInterior: true,
      usesPassingLoop: this.usesPassingLoop, serviceKind: this.serviceKind
    });
    this.train.usesPassingLoop = this.usesPassingLoop;
    this.train.ai = this;
    this._C = Object.assign({ AI_BRK, AI_ACC, AI_VMAX, KMH, clock: null }, opts.operationPolicy || {});
    this._C.turnbackTime = this._C.AI_TURNBACK ?? AI_DEFAULTS.AI_TURNBACK;
    this.initial = {
      s: opts.s ?? 0, v: opts.v ?? 0, idx: opts.idx ?? 1, dir: this.dir, lateral: this.lateral,
      state: opts.state || 'run', dwellT: opts.dwellT || 0, dwellNeed: opts.dwellNeed || 0,
      doorT: opts.doorT || 0, doorPhase: opts.doorPhase || null, doorPhaseT: opts.doorPhaseT || 0,
      service: opts.service || null, entryGap: opts.entryGap ?? null
    };
    this.resetState();
  }

  resetState() {
    Object.assign(this, this.initial, { holdT: 0, skip: false, dead: false, phase: 0,
      _visualDt: 0, _audioAcc: 0, retire: false, delay: 0, lastArrDelay: null, arrLog: [], _events: [], _psd: null });
    this.planArr = ttStopOf(this.service, this.idx)?.arr ?? null;
  }

  reset() {
    this.resetState();
    this.train.carLag.fill(0);
    this.syncVisual();
  }

  /* 列车在该站停准屏蔽门时，this.s 应落的位置（反向运行车身朝 +s 延伸，故车头停在 stopS - len） */
  stopPosOf(idx) {
    const st = typeof idx === 'object' ? idx : this.path.stations[idx];
    if (!st) return 0;
    return this.dir > 0 ? st.stopS : st.stopS - (this.len || 138.55);
  }

  /* 车头到下一停车标的距离（带符号，正为尚未到达） */
  gapToStop(idx) {
    const st = this.path.stations[idx];
    if (!st) return 0;
    const tgtS = this.stopPosOf(st);
    return this.dir > 0 ? tgtS - this.s : this.s - tgtS;
  }

  /* 前方同向、同股道的最近列车（含本务） */
  leader() {
    let best = null, bd = Infinity;
    for (const o of aiTrains) {
      if (o === this || o.dead) continue;
      if (o.dir !== this.dir) continue;
      if (Math.abs(o.lateral - this.lateral) > 0.05) continue;
      const ahead = (o.s - this.s) * this.dir;
      if (ahead <= 0) continue;
      const gap = ahead - o.len;
      /* 允许负 gap：车长量级内的接近也必须看得见前车，否则进站时会穿过本务车 */
      if (gap > -(o.len + 30) && gap < bd) { bd = gap; best = { gap, v: o.v }; }
    }
    if (G.mode === 'driving' && train && this.dir === train.dir && Math.abs(this.lateral - train.lateral) < 0.05
      && (G.s - this.s) * this.dir > 0) {
      const playerLength = playerTrainLen();
      const gap = (G.s - this.s) * this.dir - playerLength;
      if (gap > -220 && gap < bd) { bd = gap; best = { gap, v: G.v }; }
    }
    return best;
  }

  update(dt, render = true) {
    if (this.dead) { this._audioAcc = 0; return; }
    /* 决策逻辑在 54_aibody.js（纯函数，可脱离浏览器测试）；
       这里只负责把结果同步到 Three.js 车辆上。
       时钟走 _C 传进去，是为了让 aiUpdate 保持零全局依赖、可在 node 里单测。 */
    this._C.clock = G.clock;
    const prevV = this.v;
    if (this.state === 'originQueue') {
      const riddenAi = G.walk?.inTrain?.aiRef;
      const yieldTurnback = riddenAi && !riddenAi.dead && riddenAi !== this
        && riddenAi.dir === -this.dir && riddenAi.state === 'turnback';
      if (dt <= 0 || yieldTurnback || !aiBerthClear(this.path, this.dir, this.len, this)) {
        this._audioAcc = 0;
        return;
      }
      // 保留始发站为目标，让备车按停车曲线进站办客。
      this.state = 'run';
    }
    const leader = this.leader();
    const originOperation = this.entryGap != null && this.path.aiOperations && this.path.aiOperations[this.dir];
    const originWindow = originOperation ? operatingWindowAt(G.clock, originOperation) : null;
    const inOperation = !originWindow || (G.clock >= originWindow.first && G.clock <= originWindow.last);
    if (originWindow && G.clock > originWindow.last && G.walk?.inTrain?.aiRef !== this) { this.retire = true; return; }
    this._C.departureAllowed = inOperation && (!originOperation || G.clock >= (this.path.aiNextDeparture[this.dir] || 0))
      && (this.doorPhase !== 'locked' || !this._psd || this._psd.psd.t <= 0.001)
      && (this.entryGap == null || this.state !== 'dwell' || aiEntryReady(this.dir, this));
    if (this.managed && this.state === 'turnback' && this.dwellT + dt > this._C.turnbackTime
      && G.walk?.inTrain?.aiRef !== this) {
      this._audioAcc = 0;
      this.retire = true;
      return;
    }
    if (this.managed && this.state === 'turnback' && this.dwellT + dt > this._C.turnbackTime
      && !aiBerthClear(this.path, -this.dir, this.len, this)) {
      this._audioAcc = 0;
      return;
    }
    // 发车同时受 PSD、前车距离及终点调度约束。
    const r = aiUpdate(this, dt, leader, this._C);
    this._audioAcc = dt > 1e-4 ? (this.v - prevV) / dt : 0;
    this._events = r.events;
    if (r.events.includes('station:depart')) {
      if (this.entryGap != null && originOperation) this.path.aiNextDeparture[this.dir] = originOperation.departures ? operatingNextStart(G.clock + 1, originOperation) : G.clock + Math.max(60, operatingHeadwayAt(G.clock, originOperation) || 300);
      // 若 AI 在始发站因 entryGap 排队等待出清，实际发车时刻晚于排表，须按实发时刻平移本趟运行图
      if (this.entryGap != null && this.service && this.service.stops && this.service.stops.length) {
        const dep0 = this.service.stops[0].dep;
        if (Number.isFinite(dep0) && G.clock > dep0 + 0.5 && typeof ttShiftService === 'function') {
          this.service = ttShiftService(this.service, Math.round(G.clock - dep0), this.service.no);
        }
      }
      this.entryGap = null;
    }
    if (r.events.includes('turnback:done')) {
      const idx = aiOriginIndex(this.path, this.dir);
      this.s = this.stopPosOf(idx);
      this.idx = idx;
      this.dest = this.path.stations[this.dir > 0 ? this.path.stations.length - 1 : 0];
      this.destZh = this.dest.zh;
      this.train.setDestination(this.dest);
      this.train.carLag.fill(0);
      this.entryGap = ttAiStationGapAt(G.clock, this.path.aiNextNo);
      this.service = aiServiceFor(this.path, this.dir, this.len, this.idx, G.clock, this.carNo, true, this.serviceKind === '大站车');
      this.state = 'dwell';
      this.doorPhase = 'opening'; this.doorPhaseT = 0;
      this.dwellNeed = AI_DEFAULTS.AI_TERMINAL_DWELL;
    }
    this._visualDt += dt;
    if (render) this.syncVisual();
  }

  syncVisual(force = false) {
    if (!this.dead && this.train) {
      if (!force && this.train.group && !this.train.group.visible) {
        this._visualDirty = true;
        return;
      }
      this._visualDirty = false;
      this.train.lateral = this.lateral;
      this.train.dir = this.dir;
      this.train.setDoorT(this.doorT);
      this.train.update(this.s, this.v, this._visualDt);
      this._visualDt = 0;
    }
  }

  nearestStationIdx() {
    let bi = 0, bd = Infinity;
    this.path.stations.forEach((st, i) => {
      const d = Math.abs(this.stopPosOf(st) - this.s);
      if (d < bd) { bd = d; bi = i; }
    });
    return bi;
  }

  /* 调度命令 */
  command(kind, arg) {
    if (kind === 'hold') { this.holdT = Math.max(this.holdT, arg || 60); this.dwellNeed = Math.max(this.dwellNeed, 2); return true; }
    if (kind === 'skip' && this.idx > 0 && this.idx < this.path.stations.length - 1) { this.skip = true; return true; }
    if (kind === 'go') { this.holdT = 0; return true; }
    return false;
  }

  dispose(root) {
    this.dead = true;
    if (this.train.line && this.train.line.model === 'L16') { l16DisposeDisplays(this.train); l16DisposeDestination(this.train); }
    root?.remove(this.train.group);
    disposeSceneResources(this.train.group, sharedRenderRoots());
  }
}

/* ------------------------------------------------------------------ 双向正线调度 */
function aiTrackFor(dir) { return dir > 0 ? -TRACK_LAT : TRACK_LAT; }
function aiOriginIndex(route, dir) { return dir > 0 ? 0 : route.stations.length - 1; }

/* 用实际站位插值，不将站数换成固定米数或分钟。 */
function aiStationProgress(route, s, dir, len) {
  const stops = route.stations;
  const position = s + (dir < 0 ? len : 0);
  let lo = 0, hi = stops.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (stops[mid].stopS <= position) lo = mid;
    else hi = mid;
  }
  const fraction = (position - stops[lo].stopS) / Math.max(1, stops[hi].stopS - stops[lo].stopS);
  const progress = lo + fraction;
  return dir > 0 ? progress : stops.length - 1 - progress;
}

/* 结合真实曲线限速与车尾出清计算 AI 区间可达成运行时分，避免弯道与车尾限速下排表过紧导致固定正偏晚点 */
function aiEstimateLegTime(route, sFrom, sTo, dir, len, vmaxKmh) {
  const dist = Math.abs(sTo - sFrom);
  const baseRun = ttEstimateRun(Math.max(60, dist), vmaxKmh) + 6;
  if (!route || !route.LIM || !route.N || !(route.ds > 0) || dist < 40) return baseRun;
  const nSteps = Math.max(2, Math.ceil(dist / 20));
  const step = dist / nSteps;
  const d = dir < 0 ? -1 : 1;
  const aAcc = AI_DEFAULTS.AI_ACC_PLAN || 1.45;
  const aBrk = AI_DEFAULTS.AI_STOP_PLAN || 1.0;
  const vCap = vmaxKmh || 80;
  const vMaxMs = vCap * KMH;
  const lim = new Float64Array(nSteps + 1);
  for (let i = 0; i <= nSteps; i++) {
    const s = sFrom + d * i * step;
    const idx = Math.max(0, Math.min(route.N, Math.round(s / route.ds)));
    let vKmh = Math.min(vCap, route.LIM[idx] || vCap);
    if (typeof tailClearStaticLimit === 'function') {
      vKmh = Math.min(vKmh, tailClearStaticLimit(s, d, len, route, { vmax: vCap }));
    }
    lim[i] = Math.min(vMaxMs, vKmh * KMH);
  }
  const vf = new Float64Array(nSteps + 1);
  vf[0] = 0;
  for (let i = 1; i <= nSteps; i++) {
    vf[i] = Math.min(lim[i], Math.sqrt(vf[i - 1] * vf[i - 1] + 2 * aAcc * step));
  }
  vf[nSteps] = 0;
  for (let i = nSteps - 1; i >= 0; i--) {
    vf[i] = Math.min(vf[i], Math.sqrt(vf[i + 1] * vf[i + 1] + 2 * aBrk * step));
  }
  let sec = 0;
  for (let i = 0; i < nSteps; i++) {
    const vm = Math.max(1.5, 0.5 * (vf[i] + vf[i + 1]));
    sec += step / vm;
  }
  return Math.max(baseRun, Math.floor(sec - 2));
}

function aiServiceFor(route, dir, len, idx, at, no, stopped = false, express = false) {
  // 普通 AI 停靠每个实站；显式选中的大站车交路同时保留少量真实跳停车。
  const key = dir + ':' + len + ':' + express;
  const bases = route.aiServiceBases || (route.aiServiceBases = new Map());
  if (!bases.has(key)) {
    const stations = route.stations.map(st => ({ stopS: st.stopS - (dir < 0 ? len : 0), served: !express || st.served !== false }));
    const runTimes = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const s0 = dir > 0 ? stations[i].stopS : stations[i + 1].stopS;
      const s1 = dir > 0 ? stations[i + 1].stopS : stations[i].stopS;
      runTimes.push(aiEstimateLegTime(route, s0, s1, dir, len, route.vmax));
    }
    bases.set(key, ttComputeService(stations, { dir, dwell: 40, vmax: route.vmax, runTimes }));
  }
  const base = bases.get(key);
  const stop = ttStopOf(base, idx);
  return ttShiftService(base, at - (stopped ? stop.arr : stop.dep), no);
}

function aiCarNumber(route) {
  route.aiNextNo = (route.aiNextNo || 0) + 1;
  return String(route.line.badge).padStart(2, '0') + String(route.aiNextNo).padStart(3, '0');
}

function spawnAiTrains(route, stockLine, root) {
  aiTrains = [];
  route.aiNextNo = 100;
  route.aiDispatchSecond = null;
  route.aiServiceBases = new Map();
  route.aiNextDeparture = { 1: 0, '-1': 0 };
  route.aiOperations = {};
  if (typeof operatingOptionsFor === 'function' && typeof OPERATION_TIMES !== 'undefined') {
    const source = route.def.stations || stockLine.stations;
    for (const dir of [1, -1]) route.aiOperations[dir] = operatingOptionsFor(
      Object.assign({}, route.def, { stations: dir > 0 ? source : source.slice().reverse() }), stockLine, OPERATION_TIMES, route.def.operationWeekday == null ? 1 : route.def.operationWeekday);
  }
  const stations = route.stations;
  const clockSec = route.startSec;
  for (const dir of [1, -1]) {
    const operation = route.aiOperations[dir];
    if (operation) route.aiNextDeparture[dir] = operatingNextStart(clockSec, operation);
  }
  const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(stockLine) : null;
  const len = sp ? sp.len : (6 * CAR_LEN + 5 * CAR_GAP);
  const range = ttAiStationGapRangeAt(clockSec);
  for (const dir of [1, -1]) {
    const operation = route.aiOperations[dir];
    const window = operation ? operatingWindowAt(clockSec, operation) : null;
    if (window && (clockSec < window.first || clockSec > window.last)) continue;
    let order = ttAiStationGapAt(clockSec, 0), slot = 0;
    while (order < stations.length - 1) {
      const idx = dir > 0 ? order : stations.length - 1 - order;
      const gap = ttAiStationGapAt(clockSec, ++slot);
      const carNo = aiCarNumber(route);
      const express = !!route.def.stopPlan && stations[idx].served !== false;
      const ai = new AiTrain(route, stockLine, {
        serviceKind: express ? '大站车' : undefined,
        dir, s: stations[idx].stopS - (dir < 0 ? len : 0), idx, carNo,
        managed: true, state: 'dwell', doorT: 1, doorPhase: 'boarding', dwellNeed: 40,
        service: aiServiceFor(route, dir, len, idx, clockSec - 30, carNo, true, express)
      });
      ai.dispatchDirection = dir;
      ai.dispatchStationIdx = idx;
      ai.dispatchGapStations = gap;
      ai.dispatchGapRange = range;
      ai.reset();
      root.add(ai.train.group);
      aiTrains.push(ai);
      order += gap;
    }
  }
  return aiTrains;
}

function aiEntryReady(dir, entry, excludePlayer = false) {
  const [minimum, maximum] = ttAiStationGapRangeAt(G.clock);
  // 极短交路没有 3–4 个完整区间，等前车跑完整个可用区间再放行。
  const limit = Math.min(path.stations.length - 1, Math.max(minimum, Math.min(entry.entryGap ?? minimum, maximum)));
  for (const ai of aiTrains) {
    if (ai === entry || ai.dead || ai.dir !== dir || ai.state === 'turnback' || ai.state === 'originQueue') continue;
    const progress = aiStationProgress(path, ai.s, dir, ai.len);
    if (progress >= -0.1 && progress < limit) return false;
  }
  if (!excludePlayer && train && train.dir === dir && Math.abs(train.lateral - aiTrackFor(dir)) < 0.05) {
    const progress = aiStationProgress(path, G.s, dir, playerTrainLen());
    if (progress >= -0.1 && progress < limit) return false;
  }
  return true;
}

function aiBerthClear(route, dir, len, except, entry = false, ignorePlayer = false) {
  const stop = route.stations[aiOriginIndex(route, dir)].stopS - (dir < 0 ? len : 0);
  const front = entry ? stop - dir * (len + AI_DEFAULTS.AI_MIN_GAP + 12) : stop;
  const isClear = (s, size, direction, lateral) => {
    if (Math.abs(lateral - aiTrackFor(dir)) > 0.05) return true;
    const tail = s - size * direction;
    const ownTail = front - len * dir;
    return Math.min(s, tail) - Math.max(front, ownTail) >= AI_DEFAULTS.AI_MIN_GAP
      || Math.min(front, ownTail) - Math.max(s, tail) >= AI_DEFAULTS.AI_MIN_GAP;
  };
  return (ignorePlayer || !train || isClear(G.s, playerTrainLen(), train.dir, train.lateral))
    && aiTrains.every(ai => ai === except || ai.dead || isClear(ai.s, ai.len, ai.dir, ai.lateral));
}

function dispatchAiAtOrigin(dir) {
  const operation = path.aiOperations && path.aiOperations[dir];
  if (operation) {
    const window = operatingWindowAt(G.clock, operation);
    // Reserve one real waiting service before its slot; the update gate controls departure.
    if (G.clock < window.first - AI_DEFAULTS.AI_TERMINAL_DWELL || G.clock > window.last
      || (path.aiNextDeparture[dir] || 0) > window.last) return null;
  }
  const stations = path.stations;
  if (stations.length < 2 || aiTrains.some(ai => !ai.dead && ai.dir === dir && ai.entryGap != null)) return null;
  const idx = aiOriginIndex(path, dir);
  if (G.aiTakeover && train.dir === -dir && G.targetIdx === idx && G.stopState !== 'run'
    && Math.abs(stationDist()) < 8) return null;
  const riddenAi = G.walk?.inTrain?.aiRef;
  if (riddenAi && !riddenAi.dead && riddenAi.dir === -dir
    && (riddenAi.state === 'turnback' || (riddenAi.state === 'dwell' && riddenAi.idx === idx))) return null;
  const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(line) : null;
  const len = sp ? sp.len : (6 * CAR_LEN + 5 * CAR_GAP);
  const held = !aiBerthClear(path, dir, len, null);
  if (held && (path.loop || !aiBerthClear(path, dir, len, null, true))) return null;
  const carNo = aiCarNumber(path);
  const stop = stations[idx].stopS - (dir < 0 ? len : 0);
  const s = held ? stop - dir * (len + AI_DEFAULTS.AI_MIN_GAP + 12) : stop;
  const ai = new AiTrain(path, line, {
    dir, s, idx, carNo, managed: true, entryGap: ttAiStationGapAt(G.clock, path.aiNextNo),
    dwellNeed: AI_DEFAULTS.AI_TERMINAL_DWELL, state: held ? 'originQueue' : 'dwell',
    doorPhase: held ? null : 'opening',
    service: aiServiceFor(path, dir, len, idx, operation
      ? Math.max(G.clock, (path.aiNextDeparture[dir] || 0) - AI_DEFAULTS.AI_TERMINAL_DWELL) : G.clock, carNo, true)
  });
  (worldGroup || scene).add(ai.train.group);
  ai.syncVisual();
  aiTrains.push(ai);
  // Advance the slot only on station:depart, so this reservation cannot move its own gate.
  return ai;
}

function updateAiDispatch() {
  if (G.mode !== 'driving' || path.aiDispatchSecond === Math.floor(G.clock)) return;
  path.aiDispatchSecond = Math.floor(G.clock);
  for (let i = aiTrains.length - 1; i >= 0; i--) {
    const ai = aiTrains[i];
    if (!ai.retire) continue;
    ai.dispose(ai.train.group.parent);
    aiTrains.splice(i, 1);
  }
  for (const dir of [1, -1]) dispatchAiAtOrigin(dir);
}

/* ------------------------------------------------------------------ 本务的前车 */
function playerLeader() {
  let best = null, bd = Infinity;
  for (const o of aiTrains) {
    if (o.dead || !train || o.dir !== train.dir) continue;
    if (Math.abs(o.lateral - train.lateral) > 0.05) continue;
    const gap = (o.s - G.s) * train.dir - o.len;
    if (gap > -2 && gap < bd) { bd = gap; best = { gap, v: o.v, carNo: o.carNo, s: o.s }; }
  }
  return best;
}

/* 车身长度常量（供追踪距离计算） */
function playerTrainLen() {
  if (train && train.spec) return train.spec.len;
  const sp = (typeof lineConsistSpec === 'function' && typeof line !== 'undefined' && line) ? lineConsistSpec(line) : null;
  const cars = train ? train.cars.length : (sp ? sp.cars : 6);
  const cl = sp ? sp.carLen : CAR_LEN;
  const cg = sp ? sp.carGap : CAR_GAP;
  return cars * cl + (cars - 1) * cg;
}

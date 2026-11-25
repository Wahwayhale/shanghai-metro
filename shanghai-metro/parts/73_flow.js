/* ================================================================
   值乘流程 / 站内步行 / 换乘 / 终端折返 / 结算
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */
/* ---------------------------------------------------------------- 开始 / 重置 */
function resetService() {
  if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  const st = path.stations;
  if (path.stockStarted) {
    train.group.removeFromParent();
    disposeSceneResources(train.group, sharedRenderRoots());
    for (const ai of aiTrains) ai.dispose(ai.train.group.parent);
    createPlayerStock(worldGroup);
    spawnAiTrains(path, line, worldGroup);
  }
  path.stockStarted = true;
  G.serviceKind = routeDef.serviceKind || routeDef.seg;
  G.destZh = path.loop ? '环线' : st.at(-1).zh;
  G.autoEntryGap = null;
  G.s = st[0].stopS;
  G.depFromS = G.s;
  G.v = 0; G.lever = 0; G.notch = 0; G.eb = false;
  G.drive = null; G._driveResponse = null; G._drivePrevA = 0; G._driveComfort = null;
  G.doorsOpen = true; G.doorT = 1;
  G.clock = path.startSec - 30;
  if (typeof refreshTrainPassengerLoads === 'function') refreshTrainPassengerLoads(false);
  G.targetIdx = 0;
  G.stopState = 'dwell';
  G.stopErr = 0; G.stopScore = 0;
  G.results = []; G.penalties = 0; G.atpViol = 0; G.ebCount = 0;
  G.energy = 0; G.energyTraction = 0; G.regen = 0; G.regenOn = false;
  G.atoTime = 0; G.driveTime = 0;
  G.runSeed = (G.singleSeed != null)
    ? (G.singleSeed >>> 0)
    : ((Date.now() ^ Math.floor((typeof _nativeMathRandom === 'function' ? _nativeMathRandom : Math.random)() * 0x7fffffff)) >>> 0);
  G._faultRng = mulberry32(G.runSeed ^ 0x517cc1b7);
  G.slipping = false; G._slipWarned = false;
  G.couplerPeak = { tension: 0, compression: 0 }; G.finishTimer = -1;
  G.announced = {};
  G.camMode = 0; G.yaw = 0; G.pitch = -0.02;
  G.ato = false; G.atoState = 'run'; G.atoTimer = 0; G.atpBrake = false; G.doorWarned = false;
  if (typeof IX !== 'undefined' && IX.routes.length) IX.applyRoute('main', true);
  G.fault = null; G.faultCount = 0; G.speedLog = [];
  G.reverser = 1; G.pantoUp = true; G.hscbClosed = true; G.catenaryV = 1500;
  G.doorBypass = false; G.doorBypassCoverOpen = false; G.wiperMode = 0;
  G.headlightOn = true; G.cabLampOn = false; G.tcmsTab = 0;
  G.isolatedDoors = []; G.radioLog = null;
  G.cabCheckConfirmed = true; G.wrongDoorSideCount = 0; G.cabHover = null;
  G.sigMode = 'cbtc'; G.controlMode = 'SM'; G.cbtcBadge = 'SM-C';
  G.atpSbi = false; G.atpEbi = false; G.atpSbiLatch = false; G.atpWarn = false;
  G.doorEnable = true; G.respotNeeded = false; G.reverseAuth = false; G.stopStatus = 'dwell';
  G.maDist = 1000; G.logTargetBar = 1;
  G.vPermitted = path.vmax || 80; G.vWarn = G.vPermitted + 0.8; G.vSbi = G.vPermitted + 2; G.vEbi = G.vPermitted + 5;
  G.limit = G.vPermitted;
  G.examTasks = []; G.examDone = 0; G.doorAt = {};
  G.crowdStatus = null; G._crowdStatusT = 0;
  G.walk = null; G.turnback = null; G.slowzone = null;
  G.aiTakeover = false; G.carNo = line.badge + '014'; G.activeService = null;
  G.nextTrainRef = null; G.nextTrainNo = null; G.nextTrainEta = null;
  hideTransferPanel();
  if (typeof hideTakeoverPanel === 'function') hideTakeoverPanel();
  if (G.exam) examInit();

  train.carLag.fill(0);
  train._lastV = 0;
  if (typeof doorSideForStation === 'function' && st[0]) {
    train.doorSide = doorSideForStation(st[0], !!train.usesPassingLoop);
  }
  train.update(G.s, 0, 0);
  train.setDoorT(1);
  const openPsd0 = typeof playerPlatformPsd === 'function' ? playerPlatformPsd(0) : null;
  stationObjs.forEach((so, i) => {
    if (!so) return;
    if (so.psdL) so.psdL.setOpen(i === 0 && so.psdL === openPsd0 ? 1 : 0);
    if (so.psdR) so.psdR.setOpen(0);
    if (so.psdLOuter) so.psdLOuter.setOpen(i === 0 && so.psdLOuter === openPsd0 ? 1 : 0);
    if (so.psdROuter) so.psdROuter.setOpen(0);
    if (so.crowd) so.crowd.reset();
  });
  for (const ai of aiTrains) ai.reset();
  path.aiDispatchSecond = null;
  G.leaderGap = null; G.leaderNo = '';
  buildTimetable();
  updateHUD(true);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  if (typeof sessionUpdateHud === 'function') sessionUpdateHud();
  showBanner(st[0].zh, st[0].en);
  toast(`值乘开始 · ${st[0].zh} 站，请关闭车门`, 'good', 5200);
}

function beginDriving() {
  $('briefing').classList.add('hidden');
  $('hud').classList.add('on');
  G.mode = 'driving';
  G.paused = false;
  clock.getDelta();
  resetService();
  if (G.playMode === 'sandbox') {
    enterWalk(0);
    G.aiTakeover = true;
    toast('全网漫游 & ATS 沙盒模式：按 F/E 乘车换乘 · 按 Tab 打开调度台 · 随时接管任意列车练习（不影响生涯记录）', 'good', 5600);
  } else {
    updateCamera(0, true);
    if (typeof maybeShowOnboard === 'function') maybeShowOnboard(false);
  }
}
/* ---------------- 站内步行 / 自由进出车厢 / 就座与乘车 / AI 接管 ---------------- */
/* 落点位于所乘方向的一侧，换乘可指定站台纵向落点。 */
function enterWalk(idx, zLand) {
  if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  if (G.onboardOpen) {
    G.onboardOpen = false;
    $('onboard') && $('onboard').classList.add('hidden');
  }
  const st = path.stations[idx], f = st.frame, dir = playerDirection();
  const so = stationObjFor(idx);
  const outer = st && (st.topology === 'side' || st.topology === 'double_island');
  const outerX = (so && so.outerCx) || 9.32;
  const islandX = Math.min(3.0, ((so && so.platHalfW) || PLAT_HALF) - 0.75);
  const walkX = outer ? -outerX * dir : -islandX * dir;
  G.walk = {
    active: true, station: idx, direction: dir,
    pos: f.pos.clone().addScaledVector(f.right, walkX).addScaledVector(f.up, 2.76)
      .addScaledVector(f.tan, zLand ?? 60 * dir),
    yaw: Math.atan2(-f.tan.x * dir, -f.tan.z * dir), pitch: 0,
    tip: false, tpHidden: false, awayTimer: 0,
    inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null
  };
  G.aiTakeover = false;
  G.finishTimer = -1;
  setManualLever(0);
  if (train.noseGlass) train.noseGlass.visible = true;
  hideTransferPanel();
  hideTakeoverPanel();
  if (!refreshPassengerConnection()) {
    dispatchAiAtOrigin(passengerDirection());
    refreshPassengerConnection();
  }
  updatePisDisplays();
  updateCamera(0, true);
  if (typeof updateStationCulling === 'function') updateStationCulling();
  updateHUD(true);
}

function toggleWalk() {
  if (G.mode !== 'driving' || G.paused) return;
  if (G.walk?.active) {
    const it = G.walk.inTrain;
    const local = it ? null : passengerOpenTrain();
    const target = it ? (it.aiRef || 'self') : local && (local.aiRef || 'self');
    if (target) takeOverTrain(target);
    else toast('当前方向没有停稳开门的列车', 'warn', 2800);
    return;
  }
  if (G.stopState !== 'dwell' || !G.doorsOpen || G.doorT <= 0.45 || G.v > 0.15) {
    toast('停稳开门后才能下车', 'warn', 2800);
    return;
  }
  if (G.ato) toggleATO(false);
  enterWalk(G.targetIdx);
}

function canBoardOrAlightTrain(tr, ai) {
  if (!tr) return false;
  if (ai) {
    if (ai.dead || ai.state !== 'dwell' || ai.v > 0.15 || ai.doorT <= 0.45) return false;
    return !ai.doorPhase || ai.doorPhase === 'opening' || ai.doorPhase === 'boarding';
  }
  return G.stopState === 'dwell' && G.doorsOpen && G.doorT > 0.45 && G.v <= 0.15;
}

function isDoorClosingAtStation(tr, ai) {
  if (!tr) return false;
  if (ai) {
    return !ai.dead && ai.state === 'dwell' && ai.v <= 0.15 && ai.doorT > 0.12
      && (ai.doorPhase === 'warning' || ai.doorPhase === 'closing');
  }
  return G.stopState !== 'run' && !G.doorsOpen && G.doorT > 0.12 && G.v <= 0.15;
}

function findOpenTrainsAtStation(idx) {
  if (!path.stations[idx]) return [];
  const so = stationObjFor(idx);
  const atPlatform = stopIdx => stopIdx === idx || (so && stationObjFor(stopIdx) === so);
  const out = [];
  if (train && canBoardOrAlightTrain(train, null) && atPlatform(G.targetIdx) && Math.abs(stationDist()) <= 8) {
    out.push({ trainRef: train, aiRef: null, s: G.s, side: Math.sign(train.lateral) });
  }
  for (const ai of aiTrains) {
    if (canBoardOrAlightTrain(ai.train, ai) && atPlatform(ai.idx) && Math.abs(ai.gapToStop(ai.idx)) <= 8) {
      out.push({ trainRef: ai.train, aiRef: ai, s: ai.s, side: Math.sign(ai.lateral) });
    }
  }
  return out;
}

function findClosingTrainAtStation(idx, sideWanted = null) {
  if (!path.stations[idx]) return null;
  const so = stationObjFor(idx);
  const atPlatform = stopIdx => stopIdx === idx || (so && stationObjFor(stopIdx) === so);
  if (train && isDoorClosingAtStation(train, null) && atPlatform(G.targetIdx) && Math.abs(stationDist()) <= 8
    && (sideWanted == null || Math.sign(train.lateral) === sideWanted)) {
    return { trainRef: train, aiRef: null };
  }
  for (const ai of aiTrains) {
    if (isDoorClosingAtStation(ai.train, ai) && atPlatform(ai.idx) && Math.abs(ai.gapToStop(ai.idx)) <= 8
      && (sideWanted == null || Math.sign(ai.lateral) === sideWanted)) {
      return { trainRef: ai.train, aiRef: ai };
    }
  }
  return null;
}

function passengerOpenTrain() {
  const w = G.walk;
  if (!w?.active || w.inTrain || w.ride || w.level !== 'platform') return null;
  const open = findOpenTrainsAtStation(w.station).filter(item => item.trainRef.dir === passengerDirection());
  return open.find(item => item.aiRef && item.aiRef === G.nextTrainRef) || open[0] || null;
}

function stepWalkBoard(w, dt) {
  const it = w && w.inTrain;
  if (!it || !(it.enterT > 0)) return;
  it.enterT = Math.max(0, it.enterT - dt);
  const k = 1 - it.enterT / (it.enterDur || 0.32);
  const e = k * k * (3 - 2 * k);
  it.lx = lerp(it.enterFromLx, it.enterToLx, e);
}

/* 进入指定列车的某节车厢 */
function enterTrainCar(trainObj, carIdx = 0, lzOpt = 0, lxOpt = null) {
  if (!G.walk || !G.walk.active || !trainObj || !trainObj.cars || !trainObj.cars.length) return false;
  if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  const idx = clamp(carIdx | 0, 0, trainObj.cars.length - 1);
  if (typeof trainObj.ensureFullInterior === 'function') {
    trainObj.ensureFullInterior({ clock: G.clock, surge: !!(G.session && G.session.crowdStation >= 0) });
  }
  const car = trainObj.cars[idx];
  const zMax = idx === 0 ? 6.65 : 10.9;
  const lz = clamp(lzOpt || 0, -10.9, zMax);
  const dSide = trainObj.doorSide || 1;
  const smoothEntry = lxOpt == null;
  const lx = clamp(smoothEntry ? dSide * 0.92 : lxOpt, -0.82, 0.82);
  const carFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
  const ai = trainObj.ai || null;
  G.walk.inTrain = {
    trainRef: trainObj,
    aiRef: ai,
    carIdx: idx,
    lx,
    lz,
    enterT: smoothEntry ? 0.32 : 0,
    enterDur: 0.32,
    enterFromLx: lx,
    enterToLx: dSide * 0.42,
    seated: false,
    seatSide: 0,
    _lastCarYaw: Math.atan2(carFwd.x, carFwd.z),
    pa: {
      depS: ai ? ai.s : G.s,
      announced: {},
      lastDoorPhase: ai ? ai.doorPhase : null,
      lastDir: trainObj.dir,
      boardedAtIdx: ai ? ai.idx : G.targetIdx
    }
  };
  if (smoothEntry) {
    const inward = new THREE.Vector3(-dSide, 0, 0).applyQuaternion(car.group.quaternion);
    G.walk.yaw = Math.atan2(-inward.x, -inward.z);
    G.walk.pitch = -0.02;
  }
  const eyeY = 1.15 + 1.66;
  G.walk.pos.copy(car.group.localToWorld(new THREE.Vector3(lx, eyeY, lz)));
  hideTransferPanel();
  updateCamera(0, true);
  if (typeof updateStationCulling === 'function') updateStationCulling();
  updatePisDisplays();
  updateHUD(true);
  const label = ai ? `${ai.carNo} 次列车` : '本务列车';
  toast(`已进入${label} ${idx + 1} 号车厢 · 按 E 就座/站立，可穿过贯通道前往其它车厢`, 'good', 3600);
  return true;
}

/* 在车厢内切换就座 / 站立，或在站台上按键快速进入最近车厢 */
function walkInteractE() {
  if (!G.walk || !G.walk.active) return false;
  const w = G.walk;
  if (w.ride) return true;
  if (!w.inTrain && walkFacilityInteract(w)) return true;
  if (w.inTrain) {
    const it = w.inTrain;
    const tr = it.trainRef || train;
    const car = tr.cars[clamp(it.carIdx, 0, tr.cars.length - 1)];
    if (it.seated) {
      it.seated = false;
      it.lx = (it.seatSide || -1) * 0.36;
      const p = car.group.localToWorld(new THREE.Vector3(it.lx, 1.15 + 1.66, it.lz));
      w.pos.copy(p);
      toast(`已在 ${it.carIdx + 1} 号车厢站起 · 可在车厢及贯通道内自由走动`, 'info', 2600);
      return true;
    } else {
      // 寻找当前车厢内最近的空余座位点（严禁坐进 NPC 已占位置）
      let bestSpot = null, bd = 1e9;
      if (car && car.seatSpots && car.seatSpots.length) {
        for (const sp of car.seatSpots) {
          const d = Math.hypot(sp.x - it.lx, sp.z - it.lz);
          if (d < bd) { bd = d; bestSpot = sp; }
        }
      }
      if (!bestSpot) {
        if (car && car.passengerCount && car.passengerCount.seated > 0) {
          toast(`${it.carIdx + 1} 号车厢已无空座 · 可穿过贯通道前往相邻车厢或站立乘车`, 'warn', 3200);
          return false;
        }
        const sSide = it.lx < 0 ? -1 : 1;
        bestSpot = { x: sSide * 1.02, z: clamp(it.lz, -6.2, 6.2), side: sSide };
      }
      it.enterT = 0;
      it.seated = true;
      it.seatSide = bestSpot.side;
      it.lx = bestSpot.x;
      it.lz = bestSpot.z;
      // 朝向车厢过道对面（与同排坐姿乘客一致）
      const across = new THREE.Vector3(-bestSpot.side, 0, 0).applyQuaternion(car.group.quaternion);
      w.yaw = Math.atan2(-across.x, -across.z);
      w.pitch = -0.03;
      const p = car.group.localToWorld(new THREE.Vector3(it.lx, 1.15 + 1.16, it.lz));
      w.pos.copy(p);
      toast(`已在 ${it.carIdx + 1} 号车厢就座 · 按 E 可站起，列车开行时可乘车观景`, 'good', 3400);
      return true;
    }
  }
  // 在站厅层没有车门可进：乘梯交互失败即结束
  if (w.level === 'concourse') return false;
  // 在站台上按 E：直接步入当前停站开门列车的最近车厢
  const selected = passengerOpenTrain();
  if (!selected) {
    const closing = findClosingTrainAtStation(w.station);
    toast(closing ? '车门即将关闭，请勿抢上 · 请候下一班' : '当前方向没有停稳开门的列车', 'warn', 2800);
    return false;
  }
  const bestTr = selected.trainRef;
  let bestCar = 0, bestZ = 0, bestD = Infinity;
  bestTr.cars.forEach((car, idx) => {
    const loc = car.group.worldToLocal(w.pos.clone());
    const d = Math.hypot(loc.x, loc.z);
    if (d < bestD) { bestD = d; bestCar = idx; bestZ = loc.z; }
  });
  const dList = doorOffsetsOf(bestTr.line);
  let nearDoorZ = dList[0];
  for (const dz of dList) if (Math.abs(dz - bestZ) < Math.abs(nearDoorZ - bestZ)) nearDoorZ = dz;
  return enterTrainCar(bestTr, bestCar, nearDoorZ);
}

/* ---------------- 站内垂直交通（C-NAV@1）与换乘门（C-TRDOOR@1） ---------------- */
function walkFacilities(nav) {
  if (!nav) return [];
  const out = [];
  if (nav.escalators) for (const e of nav.escalators) out.push(e);
  if (nav.lift) out.push(nav.lift);
  return out;
}

function walkFacilityVerb(kind) {
  if (kind === 'lift') return '乘无障碍电梯';
  if (kind === 'stairs') return '沿楼梯';
  return '乘坐扶梯';
}

/* 落点是否位于可达上层平台，决定 level 归属（高架站楼梯顶端与亭内地坪高度差约 1.5 m，留 2 m 容差） */
function walkLevelAt(nav, p) {
  if (!nav || !nav.areas) return 'platform';
  for (const a of nav.areas) {
    if (Math.abs(p.y - a.y) > 2.0) continue;
    if (p.x >= a.xMin && p.x <= a.xMax && p.z >= a.zMin && p.z <= a.zMax) return 'concourse';
  }
  return 'platform';
}

function walkLocalOf(w) {
  const st = path.stations[w.station];
  if (!st) return null;
  const f = st.frame;
  return w.pos.clone().sub(f.pos).applyMatrix4(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan).invert());
}

function walkNearestFacility(nav, local, radius) {
  let best = null, bd = radius;
  for (const fc of walkFacilities(nav)) {
    const d = Math.hypot(local.x - fc.x, local.z - fc.z);
    if (d < bd) { bd = d; best = fc; }
  }
  return best;
}

function walkNearestConcourseFacility(nav, local, radius) {
  let best = null, bd = radius;
  for (const fc of walkFacilities(nav)) {
    if (!fc.to) continue;
    const d = Math.hypot(local.x - fc.to.x, local.z - fc.to.z);
    if (d < bd) { bd = d; best = fc; }
  }
  return best;
}

function walkNearestDoor(doors, local, radius) {
  let best = null, bd = radius;
  for (const d of doors) {
    const dist = Math.hypot(local.x - d.x, local.z - d.z);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

function walkDoorHit(doors, local) {
  let best = null, bd = 1e9;
  for (const d of doors) {
    const dx = Math.abs(local.x - d.x), dz = Math.abs(local.z - d.z);
    if (dx >= 1.3 || dz >= 1.2) continue;
    const dist = Math.hypot(dx, dz);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

function startWalkRide(w, from, to, kind) {
  w.ride = { t: 0, dur: 2.2, from: { x: from.x, y: from.y, z: from.z }, to: { x: to.x, y: to.y, z: to.z }, kind: kind || 'escalator' };
  w.level = 'moving';
  w.prompt = null;
  w.nearDoor = null;
}

/* C-LIFTCAR@1：乘梯时轿厢随 ride 缓动升降、轿门自动开合（k>=1 时复位关门）。
   只按 ride.t 计算，同帧重复调用幂等；nav.lift 或 car 缺失时整体跳过。 */
function liftCarTick(w, r, k, e) {
  const so = stationObjFor(w.station);
  const lift = so && so.nav && so.nav.lift;
  if (!lift || !lift.car) return;
  const up = r.to.y >= r.from.y;
  const fromY = up ? lift.baseY : lift.topY;
  const toY = up ? lift.topY : lift.baseY;
  lift.car.position.y = fromY + (toY - fromY) * e;
  const open = k >= 1 ? 0 : clamp(1 - k * 3, 0, 1);
  if (lift.doorL) lift.doorL.position.x = -0.42 - 0.44 * open;
  if (lift.doorR) lift.doorR.position.x = 0.42 + 0.44 * open;
}

/* from/to 均为站台局部坐标的地面点（y 为楼层高度，不含视高） */
function walkRideTick(w, dt) {
  const r = w.ride;
  r.t = (r.t || 0) + dt;
  const k = clamp(r.t / (r.dur || 2.2), 0, 1);
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const st = path.stations[w.station];
  if (!st) { w.ride = null; return; }
  const f = st.frame;
  w.pos.copy(f.pos)
    .addScaledVector(f.right, r.from.x + (r.to.x - r.from.x) * e)
    .addScaledVector(f.up, r.from.y + (r.to.y - r.from.y) * e + 1.7)
    .addScaledVector(f.tan, r.from.z + (r.to.z - r.from.z) * e);
  if (r.kind === 'lift') liftCarTick(w, r, k, e);
  if (k >= 1) {
    const so = stationObjFor(w.station);
    w.level = walkLevelAt(so && so.nav, r.to);
    w.ride = null;
  }
}

/* 站厅层行走只允许在 nav.areas 矩形内，超出即夹紧（不模拟跌落） */
function clampConcourseWalk(w, local, nav) {
  let area = null, bd = 1e9;
  for (const a of nav.areas) {
    const dx = Math.max(a.xMin - local.x, 0, local.x - a.xMax);
    const dz = Math.max(a.zMin - local.z, 0, local.z - a.zMax);
    const d = Math.hypot(dx, dz);
    if (d < bd) { bd = d; area = a; }
  }
  local.x = clamp(local.x, area.xMin, area.xMax);
  local.z = clamp(local.z, area.zMin, area.zMax);
  local.y = area.y + 1.7;
}

/* 在乘梯入口 1.6 m 内按 E：上到站厅，或在站厅层回到站台 */
function walkFacilityInteract(w) {
  const so = stationObjFor(w.station);
  const nav = so && so.nav;
  if (!nav || !walkFacilities(nav).length) return false;
  const local = walkLocalOf(w);
  if (!local) return false;
  const onConcourse = w.level === 'concourse';
  let best = null, bd = 1e9;
  for (const fc of walkFacilities(nav)) {
    const t = onConcourse ? fc.to : fc;
    if (!t) continue;
    const d = Math.hypot(local.x - t.x, local.z - t.z);
    if (d < 1.6 && d < bd) { bd = d; best = fc; }
  }
  if (!best) return false;
  const floorY = nav.platformY != null ? nav.platformY : 1.06;
  const dest = onConcourse
    ? { x: best.x, y: floorY, z: best.z }
    : { x: best.to.x, y: best.to.y, z: best.to.z };
  startWalkRide(w, { x: local.x, y: local.y - 1.7, z: local.z }, dest, best.kind);
  return true;
}

function clampWalk() {
  if (!G.walk || !G.walk.active) return;
  const w = G.walk;
  const stNow = (typeof path !== 'undefined' && path && path.stations) ? path.stations[w.station] : null;
  if (!w.inTrain && (!stNow || !stNow.frame)) return;
  if (!w.pos) {
    w.pos = (stNow && stNow.frame) ? stNow.frame.pos.clone().addScaledVector(stNow.frame.up, 2.76) : new THREE.Vector3();
  }
  w.prompt = null;
  w.nearDoor = null;

  // 0. 乘梯过渡：位移由 advanceSimulation 的模拟时钟独占驱动，此处仅屏蔽步行输入
  if (!w.inTrain && w.ride) return;

  // 1. 若玩家当前在车厢内（支持站立走动、跨车厢贯通道穿行、就座乘车、开门时走出车门回站台）
  if (w.inTrain) {
    const it = w.inTrain;
    const tr = it.trainRef || train;
    if (!tr || !tr.cars || !tr.cars.length) { w.inTrain = null; return; }
    if (it.aiRef && !it.aiRef.dead) {
      w.station = it.aiRef.nearestStationIdx();
      w.direction = it.aiRef.dir;
    } else if (path && path.stations && path.stations.length) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < path.stations.length; i++) {
        const d = Math.abs(playerStopPos(path.stations[i]) - G.s);
        if (d < bd) { bd = d; bi = i; }
      }
      w.station = bi;
      w.direction = playerDirection();
    }
    it.carIdx = clamp(it.carIdx | 0, 0, tr.cars.length - 1);
    let car = tr.cars[it.carIdx];
    const carFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
    const curCarYaw = Math.atan2(carFwd.x, carFwd.z);
    if (it._lastCarYaw != null) {
      let dy = curCarYaw - it._lastCarYaw;
      while (dy > PI) dy -= TAU;
      while (dy < -PI) dy += TAU;
      w.yaw += dy;
    }
    it._lastCarYaw = curCarYaw;

    const trSpec = tr.spec || (typeof lineConsistSpec === 'function' ? lineConsistSpec(tr.line) : { carLen: CAR_LEN, carW: CAR_W, goa4: false });
    const halfLen = trSpec.carLen * 0.5;
    const halfWalkX = Math.max(0.66, trSpec.carW * 0.5 - 0.64);
    const doorStepZ = halfLen - 0.08;
    const doorResetZ = halfLen - 0.22;

    if (it.seated) {
      it.lx = (it.seatSide || -1) * Math.max(0.80, trSpec.carW * 0.5 - 0.48);
      const eyeY = 1.15 + 1.16;
      w.pos.copy(car.group.localToWorld(new THREE.Vector3(it.lx, eyeY, it.lz)));
      return;
    }

    // 站立在车厢内：检查是否穿过前后贯通道进入相邻车厢
    if (it.lz < -doorStepZ && it.carIdx < tr.cars.length - 1 && Math.abs(it.lx) < 0.72) {
      it.carIdx++;
      it.lz = doorResetZ;
      car = tr.cars[it.carIdx];
      const f2 = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
      it._lastCarYaw = Math.atan2(f2.x, f2.z);
      toast(`已穿过贯通道进入 ${it.carIdx + 1} 号车厢`, 'info', 2000);
    } else if (it.lz > doorStepZ && it.carIdx > 0 && Math.abs(it.lx) < 0.72) {
      it.carIdx--;
      it.lz = -doorResetZ;
      car = tr.cars[it.carIdx];
      const f2 = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
      it._lastCarYaw = Math.atan2(f2.x, f2.z);
      toast(`已穿过贯通道进入 ${it.carIdx + 1} 号车厢`, 'info', 2000);
    }

    const zMin = it.carIdx < tr.cars.length - 1 ? -(halfLen - 0.04) : -(halfLen - 0.55);
    const zMax = (it.carIdx === 0 && !trSpec.goa4) ? (halfLen - 4.68) : (halfLen - 0.65);
    it.lz = clamp(it.lz, zMin, zMax);

    // 检查是否从开启的车门走出车厢回到站台（关门警示/关门阶段禁出）
    const dSide = tr.doorSide || 1;
    const dList = doorOffsetsOf(tr.line);
    const doorOpenable = canBoardOrAlightTrain(tr, it.aiRef && !it.aiRef.dead ? it.aiRef : null);
    const atDoor = doorOpenable && tr.doorT > 0.55 && dList.some(dz => Math.abs(it.lz - dz) < 0.88);
    if (atDoor) {
      const doorOutX = trSpec.carW * 0.5 + 0.22;
      if (dSide > 0) it.lx = clamp(it.lx, -halfWalkX, doorOutX);
      else it.lx = clamp(it.lx, -doorOutX, halfWalkX);
      if (it.lx * dSide > trSpec.carW * 0.5 - 0.02) {
        if (alightPassengerTrain(true)) return;
        it.lx = dSide * (trSpec.carW * 0.5 - 0.07);
      }
    } else {
      it.lx = clamp(it.lx, -halfWalkX, halfWalkX);
    }

    const eyeY = 1.15 + 1.66;
    w.pos.copy(car.group.localToWorld(new THREE.Vector3(it.lx, eyeY, it.lz)));
    return;
  }

  // 2. 站台 / 站厅 / 换乘通道内步行（若走向开启的屏蔽门/车门，则自然步入车厢！）
  const st = path.stations[w.station], f = st.frame;
  const inv = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan).invert();
  const local = w.pos.clone().sub(f.pos).applyMatrix4(inv);
  const so = stationObjFor(w.station);
  const nav = (so && so.nav) || null;
  const trPass = (so && so.trPass) || null;
  const doors = (trPass && trPass.doors) || [];

  // 2a. 站厅层：限制在 nav.areas 矩形内，按 E 乘梯回站台
  if (w.level === 'concourse' && nav && nav.areas && nav.areas.length) {
    clampConcourseWalk(w, local, nav);
    const fc = walkNearestConcourseFacility(nav, local, 1.6);
    if (fc) w.prompt = { key: 'E', text: `${walkFacilityVerb(fc.kind)}返回站台` };
    w.pos.copy(f.pos)
      .addScaledVector(f.right, local.x)
      .addScaledVector(f.up, local.y)
      .addScaledVector(f.tan, local.z);
    return;
  }

  const ph = (so && so.platHalf) || (typeof path !== 'undefined' && path && path.platHalf) || PLATFORM_HALF;
  const outerPlat = st && (st.topology === 'side' || st.topology === 'double_island');
  const nearEdge = outerPlat
    ? ((Math.abs(local.x) < 7.82 || Math.abs(local.x) > 10.75) && local.z >= -(ph - 2) && local.z <= ph - 1)
    : (Math.abs(local.x) > 3.68 && local.z >= -(ph - 2) && local.z <= ph - 1);
  if (nearEdge) {
    const sideWanted = local.x < 0 ? -1 : 1;
    const openList = findOpenTrainsAtStation(w.station).filter(o => o.side === sideWanted);
    for (const item of openList) {
      const tr = item.trainRef;
      const trSpec = tr.spec || { carLen: CAR_LEN };
      const trLat = typeof trainEffectiveLat === 'function' ? trainEffectiveLat(tr, st.stopS) : tr.lateral;
      const dList = doorOffsetsOf(tr.line);
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const cLoc = tr.cars[ci].group.worldToLocal(w.pos.clone());
        if (Math.abs(cLoc.z) > trSpec.carLen / 2 + 0.3) continue;
        const nearDoor = dList.find(dz => Math.abs(cLoc.z - dz) < 1.15);
        if (nearDoor !== undefined) {
          if (Math.abs(local.x - trLat) < 1.56) {
            enterTrainCar(tr, ci, nearDoor, (tr.doorSide || 1) * 0.72);
            return;
          }
          local.z = lerp(local.z, local.z + (nearDoor - cLoc.z) * 0.35, 0.5);
          local.y = 1.06 + 1.7;
          w.pos.copy(f.pos)
            .addScaledVector(f.right, local.x)
            .addScaledVector(f.up, local.y)
            .addScaledVector(f.tan, local.z);
          return;
        }
      }
    }
  }

  const sideMinX = ((so && so.sidePsdX) || 7.38) + 0.34;
  const sideMaxX = ((so && so.outerCx) || 9.32) + 1.50;
  const islandMaxX = ((so && so.platHalfW) || PLAT_HALF) - 0.28;
  const platSide = local.x < 0 ? -1 : 1;
  if (outerPlat) {
    if (local.x < 0) local.x = clamp(local.x, -sideMaxX, -sideMinX);
    else local.x = clamp(local.x, sideMinX, sideMaxX);
  } else {
    local.x = clamp(local.x, -islandMaxX, islandMaxX);
  }
  local.z = Math.max(local.z, -(ph - 1));
  const hasTr = !!(st.tr && st.tr.length);
  const canEnterTr = hasTr && (outerPlat ? (trPass && trPass.outerPlat && platSide < 0) : (!trPass || !trPass.outerPlat));
  if (canEnterTr) {
    if (local.z > ph - 1) {
      if (outerPlat) {
        const cx = trPass.xOff != null ? trPass.xOff : -((so && so.outerCx) || 9.32);
        const hw = Math.max(0.85, (trPass.corrHalfW || 1.78) - 0.34);
        local.x = clamp(local.x, cx - hw, cx + hw);
      } else {
        const zM = (trPass && trPass.zM) || (ph + 21);
        const maxX = local.z > zM
          ? Math.max(1.4, ((trPass && trPass.hallHalfW) || 3.6) - 0.36)
          : Math.max(1.2, ((trPass && trPass.corrHalfW) || 3.2) - 0.30);
        local.x = clamp(local.x, -maxX, maxX);
      }
      local.z = Math.min(local.z, trPass && trPass.zB ? trPass.zB - 1.0 : ph + 31);
      if (!w.tip) {
        w.tip = true;
        toast('换乘通道 · 有乘客正在双向换乘，走到线路门洞即可换乘其它线路', 'info', 4200);
      }
      const zTrigger = trPass && trPass.zM ? (trPass.zM - 2) : (ph + 19);
      if (local.z >= zTrigger && !w._tpAutoShown) {
        w._tpAutoShown = true;
        showTransferPanel();
      }
    } else if (local.z < ph - 2 && w._tpAutoShown) {
      w._tpAutoShown = false;
      hideTransferPanel();
    }
  } else {
    local.z = Math.min(local.z, ph - 1);
  }
  // 站台步行防穿实体构件（电梯/立柱/长椅/扶梯墙），保留电梯门前与扶梯口交互区
  if (so && so.obstacles && typeof crowdResolvePoint === 'function') {
    const walkCfg = {
      topology: (st && st.topology) || 'island',
      zPlat: ph,
      zMid: (trPass && trPass.zM) || (ph + 21),
      zEnd: (trPass && trPass.zB) || (ph + 33),
      platHalfW: (so && so.platHalfW) || PLAT_HALF,
      sidePsdX: (so && so.sidePsdX) || 7.38,
      outerCx: (so && so.outerCx) || 9.32,
      hasTransfer: canEnterTr,
      trPass,
      obstacles: so.obstacles
    };
    crowdResolvePoint(local, walkCfg, platSide, canEnterTr, false, 0.24);
  }
  local.y = (nav && nav.platformY != null ? nav.platformY : 1.06) + 1.7;

  // 2b. prompt：换乘门 > 乘梯入口 > 空；走进线路门洞即自动换乘
  const nearDoor = walkNearestDoor(doors, local, 2.5);
  w.nearDoor = nearDoor ? { line: nearDoor.line, routeIdx: nearDoor.routeIdx } : null;
  if (nearDoor) {
    w.prompt = { key: 'E', text: `进入 ${nearDoor.line} 换乘通道` };
  } else {
    const fc = walkNearestFacility(nav, local, 1.6);
    if (fc) w.prompt = { key: 'E', text: `${walkFacilityVerb(fc.kind)}至${fc.label || '站厅'}` };
  }

  const doorHit = walkDoorHit(doors, local);
  if (doorHit) {
    /* _doorGate 让同一扇门只触发一次：换乘被拒（运营日/无交路）时须先走出门洞再重新触发 */
    if (w._doorGate !== doorHit.line) {
      w._doorGate = doorHit.line;
      performTransfer(doorHit.line, { fromDoor: true });
      return;
    }
  } else {
    w._doorGate = null;
  }

  w.pos.copy(f.pos)
    .addScaledVector(f.right, local.x)
    .addScaledVector(f.up, local.y)
    .addScaledVector(f.tan, local.z);
}

function alightPassengerTrain(atDoor = false) {
  const w = G.walk, it = w?.inTrain;
  if (!w?.active || !it || G.mode !== 'driving' || G.paused) return false;
  const tr = it.trainRef, idx = it.aiRef?.idx ?? G.targetIdx;
  const st = path.stations[idx];
  if (!st || !findOpenTrainsAtStation(idx).some(item => item.trainRef === tr)) {
    if (!atDoor) {
      const closing = findClosingTrainAtStation(idx);
      toast(closing && closing.trainRef === tr ? '车门正在关闭，请留在车厢内' : '停稳开门后才能下车', 'warn', 2400);
    }
    return false;
  }
  if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  const landedStation = st.synthetic ? 0 : idx;
  const so = stationObjFor(idx);
  const f = st.frame, car = tr.cars[it.carIdx];
  const zDoor = doorOffsetsOf(tr.line).reduce((best, z) => Math.abs(z - it.lz) < Math.abs(best - it.lz) ? z : best);
  const door = car.group.localToWorld(new THREE.Vector3((tr.doorSide || 1) * 1.95, 2.81, atDoor ? it.lz : zDoor));
  const ph = (so && so.platHalf) || (typeof path !== 'undefined' && path && path.platHalf) || PLATFORM_HALF;
  const z = clamp(door.sub(f.pos).dot(f.tan), -(ph - 2), ph - 2);
  Object.assign(w, { station: landedStation, direction: tr.dir, inTrain: null, level: 'platform', prompt: null, nearDoor: null });
  const outerLand = st && (st.topology === 'side' || st.topology === 'double_island');
  const landX = outerLand ? (Math.sign(tr.lateral) * 9.1) : (Math.sign(tr.lateral) * 3.52);
  w.pos.copy(f.pos).addScaledVector(f.right, landX)
    .addScaledVector(f.up, 2.76).addScaledVector(f.tan, z);
  refreshPassengerConnection();
  updatePisDisplays();
  updateCamera(0, true);
  if (typeof updateStationCulling === 'function') updateStationCulling();
  updateHUD(true);
  return true;
}

function triggerAiTakeover() {
  if (G.aiTakeover) return;
  G.aiTakeover = true;
  G.ato = true;
  G.atoState = G.doorsOpen ? 'dwell' : (G.stopState === 'run' ? 'run' : 'waitdepart');
  G.atoTimer = G.doorsOpen && !isLastServed(G.targetIdx) ? 99 : 0;
  if (G.eb) releaseEB();
  AUDIO.beep();
  toast('AI 已接手原列车', 'good', 3200);
}

function passengerDirection() {
  const w = G.walk;
  const dir = w?.direction || playerDirection();
  if (w?.active && !w.inTrain && w.level === 'platform') {
    const f = path.stations[w.station]?.frame;
    const side = f ? (w.pos.x - f.pos.x) * f.right.x + (w.pos.y - f.pos.y) * f.right.y
      + (w.pos.z - f.pos.z) * f.right.z : 0;
    if (Math.abs(side) > 1.2) return side < 0 ? 1 : -1;
  }
  return dir;
}

function findApproachingAiForStation(idx) {
  if (!path.stations[idx]) return null;
  const dir = passengerDirection(), lateral = aiTrackFor(dir);
  let best = null, bestDist = Infinity;
  for (const ai of aiTrains) {
    if (ai.dead || ai.dir !== dir || Math.abs(ai.lateral - lateral) > 0.05 || !ai.stops || ai.state === 'turnback') continue;
    if ((ai.idx - idx) * dir > 0 || (ai.skip && ai.idx === idx)) continue;
    if (ai.service && !ttStopOf(ai.service, idx)) continue;
    const gap = ai.gapToStop(idx);
    if (ai.state === 'dwell' && ai.idx === idx && Math.abs(gap) < 8) return ai;
    if (gap >= -6 && gap < bestDist) { bestDist = gap; best = ai; }
  }
  return best;
}

function estimateOriginReleaseWait(ai) {
  if (!ai || ai.entryGap == null || (ai.state !== 'dwell' && ai.state !== 'originQueue')) return 0;
  const [minimum, maximum] = ttAiStationGapRangeAt(G.clock);
  const limit = Math.min(path.stations.length - 1, Math.max(minimum, Math.min(ai.entryGap, maximum)));
  const clearIdx = ai.dir > 0 ? limit : path.stations.length - 1 - limit;
  const clearSt = path.stations[clearIdx];
  if (!clearSt) return 0;
  const clearTargetS = clearSt.stopS - (ai.dir < 0 ? (ai.len || 138.55) : 0);
  let maxWait = 0;

  for (const other of aiTrains) {
    if (other === ai || other.dead || other.dir !== ai.dir || other.state === 'turnback' || other.state === 'originQueue') continue;
    const progress = aiStationProgress(path, other.s, ai.dir, other.len);
    if (progress < -0.1 || progress >= limit) continue;
    let wait = Math.max(0, other.holdT || 0);
    if (other.state === 'dwell') wait += Math.max(0, other.dwellNeed - other.dwellT);
    const speed = Math.max(5, Math.min(other.vmaxMs || path.vmax * KMH, other.v + 7));
    const remDist = Math.max(0, (clearTargetS - other.s) * ai.dir);
    const curSt = ttStopOf(other.service, other.idx);
    const tgtSt = ttStopOf(other.service, clearIdx);
    if (other.idx === clearIdx) {
      wait += Math.max(0, other.gapToStop(clearIdx)) / speed;
    } else if ((clearIdx - other.idx) * ai.dir > 0) {
      if (curSt && tgtSt) {
        wait += Math.max(0, other.gapToStop(other.idx)) / speed
          + Math.max(0, tgtSt.arr - (other.state === 'dwell' ? curSt.dep : curSt.arr));
      } else {
        wait += estimateRunTime(remDist, other.vmax || path.vmax);
      }
    } else {
      wait += remDist / speed;
    }
    if (wait > maxWait) maxWait = wait;
  }

  if (train && train.dir === ai.dir && Math.abs(train.lateral - aiTrackFor(ai.dir)) < 0.05) {
    const pLen = playerTrainLen();
    const progress = aiStationProgress(path, G.s, ai.dir, pLen);
    if (progress >= -0.1 && progress < limit) {
      let wait = 0;
      if (!G.aiTakeover) {
        wait += Math.max(0, (G.aiTakeoverDelay ?? 60) - (G.walk?.awayTimer || 0));
        wait += G.doorsOpen ? 5 : (G.stopState !== 'run' ? 1.5 : 0);
      } else if (G.stopState !== 'run') {
        wait += G.doorsOpen
          ? Math.max(0, (G.atoTimer < 9 ? 9 - G.atoTimer : 0) + 3.03 * G.doorT + 1.5)
          : (G.atoState === 'waitdepart' ? Math.max(0, 1.5 - (G.atoTimer || 0)) : 0);
      }
      const clearPlayerS = clearSt.stopS - (ai.dir < 0 ? pLen : 0);
      const remDist = Math.max(0, (clearPlayerS - G.s) * ai.dir);
      const pService = G.activeService || path.playerService;
      const curSt = ttStopOf(pService, G.targetIdx);
      const tgtSt = ttStopOf(pService, clearIdx);
      const speed = Math.max(6, Math.min(path.vmax * KMH, G.v + 7));
      if (G.targetIdx === clearIdx) {
        wait += Math.max(0, stationDist()) / speed;
      } else if ((clearIdx - G.targetIdx) * ai.dir > 0) {
        if (curSt && tgtSt) {
          wait += Math.max(0, stationDist()) / speed
            + Math.max(0, tgtSt.arr - (G.stopState !== 'run' ? curSt.dep : curSt.arr));
        } else {
          wait += estimateRunTime(remDist, path.vmax);
        }
      } else {
        wait += remDist / speed;
      }
      if (wait > maxWait) maxWait = wait;
    }
  }

  if (maxWait > 0 && ai.state === 'dwell' && (ai.doorPhase === 'opening' || ai.doorPhase === 'boarding')) {
    maxWait += AI_DEFAULTS.AI_DOOR_WARNING + AI_DEFAULTS.AI_DOOR_CLOSE + AI_DEFAULTS.AI_DOOR_LOCK;
  }
  return maxWait;
}

function estimatePassengerTrainEta(idx, ai) {
  if (ai.state === 'dwell' && ai.idx === idx) return 0;
  const speed = Math.max(5, Math.min(ai.vmaxMs, ai.v + 7));
  let eta = Math.max(0, ai.gapToStop(ai.idx)) / speed + Math.max(0, ai.holdT);
  const next = ttStopOf(ai.service, ai.idx), stop = ttStopOf(ai.service, idx);
  const originWait = ai.idx !== idx ? estimateOriginReleaseWait(ai) : 0;
  if (ai.state === 'dwell') {
    eta += Math.max(Math.max(0, ai.dwellNeed - ai.dwellT), originWait);
    if (stop && next && ai.idx !== idx) eta += Math.max(0, stop.arr - next.dep);
  } else if (ai.state === 'originQueue') {
    if (stop && next && ai.idx !== idx) {
      eta += Math.max(Math.max(0, next.dep - next.arr), originWait) + Math.max(0, stop.arr - next.dep);
    }
  } else if (stop && next && ai.idx !== idx) {
    eta += Math.max(0, stop.arr - next.arr);
  }
  if (G.walk?.active && !G.walk.inTrain && train.dir === ai.dir && Math.abs(train.lateral - ai.lateral) < 0.05) {
    const clear = playerTrainLen() + AI_DEFAULTS.AI_MIN_GAP + 12 - (G.s - playerStopPos(path.stations[idx])) * ai.dir;
    if (clear > 0 && clear < 2 * playerTrainLen() + AI_DEFAULTS.AI_MIN_GAP + 12) {
      const wait = G.aiTakeover ? (G.doorsOpen ? 4 : 0) : Math.max(0, (G.aiTakeoverDelay ?? 60) - G.walk.awayTimer);
      eta = Math.max(eta, wait + estimateRunTime(clear, Math.max(20, G.v * 3.6)));
    }
  }
  return Math.max(1, eta);
}

function refreshPassengerConnection() {
  const w = G.walk;
  const next = w?.active && !w.inTrain ? findApproachingAiForStation(w.station) : null;
  G.nextTrainRef = next;
  G.nextTrainNo = next?.carNo ?? null;
  G.nextTrainEta = next ? estimatePassengerTrainEta(w.station, next) : null;
  return next;
}

function turnPassengerStockAtTerminal() {
  const dir = -playerDirection(), idx = G.targetIdx;
  if (idx !== aiOriginIndex(path, dir) || !aiBerthClear(path, dir, playerTrainLen(), null, false, true)) return false;
  train.dir = dir;
  train.lateral = aiTrackFor(dir);
  G.s = playerStopPos(path.stations[idx]);
  G.v = 0;
  G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 0;
  G.atoState = 'dwell'; G.atoTimer = 0;
  G.autoEntryGap = ttAiStationGapAt(G.clock, path.aiNextNo);
  const dest = path.stations[dir > 0 ? path.stations.length - 1 : 0];
  G.destZh = path.loop ? '环线' : dest.zh;
  train.setDestination(dest);
  G.activeService = aiServiceFor(path, dir, playerTrainLen(), idx, G.clock, G.carNo, true, G.serviceKind === '大站车' && !!path.def.stopPlan);
  G.depFromS = G.s; G.announced = {}; G.doorAt = {};
  train.chain.reset(G.s, 0, dir); train.chainOffsets = null;
  buildTimetable();
  return true;
}

function updateWalkTimer(dt) {
  if (!G.walk?.active) return;
  G.walk.awayTimer += dt;
  if (!G.aiTakeover && G.walk.awayTimer >= (G.aiTakeoverDelay ?? 60)) triggerAiTakeover();
  const ridingSelfTerminal = !!(G.walk.inTrain && !G.walk.inTrain.aiRef && G.walk.inTrain.trainRef === train && isLastServed(G.targetIdx));
  if (G.aiTakeover && G.atoState === 'terminal' && dt > 0 && G.finishTimer <= 0 && !ridingSelfTerminal) {
    turnPassengerStockAtTerminal();
  }
}

function takeOverTrain(target) {
  if (!path || !train || G.mode !== 'driving' || G.paused) return false;
  if (target == null) {
    if (!G.walk?.active) target = 'self';
    else if (G.walk.inTrain) target = G.walk.inTrain.aiRef || 'self';
    else {
      const local = passengerOpenTrain();
      if (!local) return false;
      target = local.aiRef || 'self';
    }
  }
  const self = target === 'self' || target === train || target === 0;
  if (!self && G.dutyLocked) {
    toast('执勤模式锁定本务值乘 · 请在「漫游·ATS沙盒」模式下接管它车', 'warn', 3600);
    return false;
  }
  const ai = self ? null : typeof target === 'string' ? aiTrains.find(item => String(item.carNo) === target)
    : typeof target === 'number' ? aiTrains[target - 1] : target;
  if (!self && (!ai || ai.dead || ai.state === 'turnback' || !aiTrains.includes(ai))) {
    toast('该列车暂不可接管', 'warn', 2600);
    return false;
  }
  if (ai) {
    const previous = train, dir = playerDirection();
    const oldDest = path.stations[dir > 0 ? path.stations.length - 1 : 0];
    const stopped = G.stopState === 'dwell' || G.stopState === 'stop';
    const outgoing = new AiTrain(path, line, {
      train: previous, dir, lateral: previous.lateral, s: G.s, v: G.v, idx: G.targetIdx,
      carNo: G.carNo, managed: true, dest: oldDest, destZh: G.destZh, serviceKind: G.serviceKind,
      usesPassingLoop: !!previous.usesPassingLoop,
      state: stopped ? 'dwell' : 'run', doorT: G.doorT,
      doorPhase: !stopped ? null : G.doorsOpen ? (G.doorT >= 1 ? 'boarding' : 'opening') : (G.doorT > 0 ? 'closing' : 'locked'),
      dwellT: G.doorsOpen ? 0 : AI_DEFAULTS.AI_MIN_DWELL, dwellNeed: AI_DEFAULTS.AI_MIN_DWELL,
      service: G.activeService || path.playerService
    });
    previous.releasePlayerControl();
    aiTrains.splice(aiTrains.indexOf(ai), 1, outgoing);
    const selected = ai.train;
    ai.dead = true;
    selected.ai = null;
    selected.dir = ai.dir;
    selected.lateral = ai.lateral;
    selected.usesPassingLoop = !!ai.usesPassingLoop;
    selected.promoteToPlayer();
    train = selected;
    train.setLever(0);
    G.s = ai.s; G.v = ai.v; G.targetIdx = ai.idx;
    G.doorT = ai.doorT;
    G.doorsOpen = ai.state === 'dwell' && !['closing', 'locked'].includes(ai.doorPhase);
    G.stopState = ai.state === 'dwell' ? (G.doorsOpen ? 'dwell' : 'stop') : 'run';
    G.carNo = ai.carNo;
    G.activeService = ai.service || aiServiceFor(path, ai.dir, ai.len, ai.idx, G.clock, ai.carNo, ai.state === 'dwell');
    G.serviceKind = ai.serviceKind;
    G.destZh = ai.destZh;
    G.depFromS = G.s;
    G.announced = {}; G.doorAt = {};
    G.fault = null; G.sigMode = 'cbtc'; G.controlMode = 'SM'; G.cbtcBadge = 'SM-C';
    G.hscbClosed = true; G.pantoUp = true; G.catenaryV = 1500; G.doorBypass = false; G.doorBypassCoverOpen = false;
    G.isolatedDoors = []; G.radioLog = null; G.reverser = 1; G.tcmsTab = 0; G.cabHover = null;
    G.atpBrake = false; G.atpWarn = false; G.atpSbi = false; G.atpEbi = false; G.atpSbiLatch = false;
    G.respotNeeded = false; G.reverseAuth = false;
    G.doorEnable = ai.state === 'dwell' || G.stopState === 'stop';
    G.stopStatus = ai.state === 'dwell' ? 'aligned' : 'run';
    G.leaderGap = null; G.leaderNo = ''; G.coupler = null; G.crowdStatus = null;
    G.drive = null; G._driveResponse = null; G._drivePrevA = 0; G._driveComfort = null;
    G.stopErr = 0; G.stopScore = 0; G.slipping = false; G.regenOn = false; G.doorWarned = false;
    G.limit = path.atpLimit(G.s, G.v, ai.dir);
    train.chain.reset(G.s, G.v, ai.dir);
    if (ai.state === 'dwell') playerPlatformPsd()?.setOpen(G.doorT);
    AUDIO.stopPA();
    buildTimetable();
  }
  G.walk = null;
  G.aiTakeover = false;
  G.ato = false; G.atoState = 'run'; G.atoTimer = 0; G.autoEntryGap = null;
  G.eb = false; G.lever = 0; G.notch = 0;
  G.finishTimer = G.doorsOpen && isLastServed(G.targetIdx) ? 6 : -1;
  G.camMode = 0; G.yaw = 0; G.pitch = -0.02; G.freeCam = null;
  refreshPassengerConnection();
  hideTakeoverPanel(); hideTransferPanel();
  updateCamera(0, true);
  if (typeof updateStationCulling === 'function') updateStationCulling();
  updateHUD(true);
  if (typeof syncCabDisplay === 'function') syncCabDisplay(true);
  toast('已接管 ' + G.carNo + ' 次列车', 'good', 3200);
  return true;
}

function aiServes(ai, idx) {
  if (!ai || !path || !path.stations || !path.stations[idx]) return false;
  if (ai.stops === false) return false;
  if (ai.skip && idx === ai.idx) return false;
  if (ai.service && typeof ttStopOf === 'function') return !!ttStopOf(ai.service, idx);
  return true;
}

function aiNextServedIdx(ai, fromIdx = null) {
  if (!ai || !path || !path.stations) return -1;
  const n = path.stations.length;
  const start = fromIdx == null ? ai.idx : fromIdx;
  for (let i = start; i >= 0 && i < n; i += ai.dir) {
    if (aiServes(ai, i)) return i;
  }
  return -1;
}

function aiIsLastServed(ai, idx) {
  return aiNextServedIdx(ai, idx + ai.dir) < 0;
}

function playAiStationPa(ai, kind, st, targetIdx) {
  const destZh = ai.destZh || (path.stations[ai.dir > 0 ? path.stations.length - 1 : 0] && path.stations[ai.dir > 0 ? path.stations.length - 1 : 0].zh) || '';
  AUDIO.playStationPA(kind, st, {
    lineBadge: line.badge,
    destZh,
    isTerm: aiIsLastServed(ai, targetIdx),
    isLoop: !!(routeDef && routeDef.loop),
    isExpress: ai.serviceKind === '大站车',
    serviceKind: ai.serviceKind
  });
}

function estimateAiArrLead(ai, st, targetIdx) {
  let estDur = 17;
  if (typeof paPickClip === 'function') {
    const destZh = ai.destZh || (path.stations[ai.dir > 0 ? path.stations.length - 1 : 0] && path.stations[ai.dir > 0 ? path.stations.length - 1 : 0].zh) || '';
    const probe = paPickClip(line.badge, st.zh, 'arr', {
      destZh,
      isTerm: aiIsLastServed(ai, targetIdx),
      isLoop: !!(routeDef && routeDef.loop)
    });
    if (probe && probe.clip && probe.clip.dur) estDur = probe.clip.dur;
  }
  return clamp(estDur * 7.5 + 32, 130, 260);
}

function updateRiddenAiPa() {
  const it = G.walk && G.walk.active ? G.walk.inTrain : null;
  const ai = it && it.aiRef && !it.aiRef.dead ? it.aiRef : null;
  if (!ai) return;
  if (!it.pa) {
    it.pa = {
      depS: ai.s,
      announced: {},
      lastDoorPhase: ai.doorPhase || null,
      lastDir: ai.dir,
      boardedAtIdx: ai.idx
    };
  }
  const pa = it.pa;

  const curPhase = ai.state === 'dwell' ? (ai.doorPhase || null) : null;
  const prevPhase = pa.lastDoorPhase;
  if (curPhase !== prevPhase) {
    if (curPhase === 'opening') {
      AUDIO.hiss(1.1, 0.05);
      AUDIO.chime('open');
    } else if (curPhase === 'warning') {
      AUDIO.chime('close');
    } else if (curPhase === 'closing') {
      if (prevPhase !== 'warning') AUDIO.chime('close');
      AUDIO.hiss(0.9, 0.042);
    }
    pa.lastDoorPhase = curPhase;
  }

  if (ai.dir !== pa.lastDir) {
    pa.lastDir = ai.dir;
    pa.announced = {};
    pa.depS = ai.s;
    pa.boardedAtIdx = ai.state === 'dwell' ? ai.idx : null;
  }
  if (ai.state === 'turnback') {
    pa.announced = {};
    pa.depS = ai.s;
    pa.boardedAtIdx = null;
    return;
  }

  if (ai.state !== 'run') {
    pa.depS = ai.s;
    if (ai.state === 'dwell' && ai.idx !== pa.boardedAtIdx && aiServes(ai, ai.idx)) {
      const stHere = path.stations[ai.idx];
      const arrKey = 'arr:' + ai.dir + ':' + ai.idx;
      if (stHere && !pa.announced[arrKey]) {
        pa.announced[arrKey] = true;
        playAiStationPa(ai, 'arr', stHere, ai.idx);
      }
    }
    return;
  }

  pa.boardedAtIdx = null;
  const targetIdx = aiNextServedIdx(ai);
  if (targetIdx < 0) return;
  const st = path.stations[targetIdx];
  if (!st) return;
  const key = ai.dir + ':' + targetIdx;
  const dist = ai.gapToStop(targetIdx);
  const moved = (ai.s - pa.depS) * ai.dir;

  if (!pa.announced['next:' + key] && ai.v >= 3.5 && moved >= 16 && dist > 150) {
    pa.announced['next:' + key] = true;
    playAiStationPa(ai, 'next', st, targetIdx);
  }
  if (ai.idx === targetIdx && !pa.announced['arr:' + key] && ai.v > 0.5) {
    let arrLead = pa.announced['arrLead:' + key];
    if (!arrLead) {
      arrLead = estimateAiArrLead(ai, st, targetIdx);
      pa.announced['arrLead:' + key] = arrLead;
    }
    if (dist < arrLead && dist > 12) {
      pa.announced['arr:' + key] = true;
      playAiStationPa(ai, 'arr', st, targetIdx);
    }
  }
}

function showTakeoverPanel() {
  const box = $('takeoverPanel'), list = $('takeoverList');
  if (!box || !list || !path || !train) return;
  const items = [];
  const nearStOf = (sVal) => {
    let best = path.stations[0], bd = 1e9;
    for (const st of path.stations) {
      const d = Math.abs(st.stopS - sVal);
      if (d < bd) { bd = d; best = st; }
    }
    return best ? best.zh : '区间';
  };
  const selfNo = G.carNo || (line.badge + '014');
  const selfFrontS = playerDirection() < 0 ? G.s + playerTrainLen() : G.s;
  items.push({
    id: 'self',
    title: `${selfNo} 次（本务列车${G.aiTakeover ? ' · AI 托管中' : ''}）`,
    sub: `位置：${nearStOf(selfFrontS)} 附近 · 速度 ${Math.round(G.v * 3.6)} km/h · ${G.doorsOpen ? '停站开门' : '运行/待发'}`,
    tag: '接管本务'
  });
  if (typeof aiTrains !== 'undefined') {
    aiTrains.forEach((ai, idx) => {
      if (!ai || ai.dead) return;
      const dirTxt = ai.dir === playerDirection() ? '同向' : '对向';
      const svcTxt = ai.serviceKind ? `·${ai.serviceKind}` : '';
      const destTxt = ai.destZh ? ` · 往 ${ai.destZh}` : '';
      const aiFrontS = ai.dir < 0 ? ai.s + ai.len : ai.s;
      const aiStateTxt = ai.state === 'originQueue' ? '站外待发'
        : ai.state === 'turnback' ? '折返中'
        : ai.state === 'dwell' ? (ai.doorT > 0.45 ? '停站开门' : '停站待发')
        : '区间运行';
      items.push({
        id: String(ai.carNo),
        idx,
        title: `${ai.carNo} 次（${dirTxt}${svcTxt}）`,
        sub: `位置：${nearStOf(aiFrontS)} 附近${destTxt} · 速度 ${Math.round(ai.v * 3.6)} km/h · ${aiStateTxt}`,
        tag: '立即接管'
      });
    });
  }
  list.innerHTML = items.map(it => `
    <button type="button" class="tk-item" data-tk="${it.id}">
      <div><b>${it.title}</b><small>${it.sub}</small></div>
      <span class="tk-tag">${it.tag}</span>
    </button>`).join('');
  list.querySelectorAll('.tk-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const tk = btn.dataset.tk;
      takeOverTrain(tk === 'self' ? 'self' : tk);
    });
  });
  box.classList.remove('hidden');
}

function hideTakeoverPanel() {
  const box = $('takeoverPanel');
  if (box) box.classList.add('hidden');
}

function toggleTakeoverPanel() {
  const box = $('takeoverPanel');
  if (!box) return;
  if (!box.classList.contains('hidden')) {
    hideTakeoverPanel();
  } else {
    showTakeoverPanel();
  }
}

function transferRouteFor(name) {
  let fallback = -1;
  for (let i = 0; i < ROUTES.length; i++) {
    const r = ROUTES[i], l = LINES[r.line];
    if (!l || l.name !== name) continue;
    if (r.id.startsWith('full')) return i;
    if (fallback < 0) fallback = i;
  }
  return fallback;
}

function showTransferPanel() {
  if (!G.walk || !G.walk.active) return;
  const st = path.stations[G.walk.station];
  const box = $('transferPanel'), list = $('transferList');
  if (!st || !st.tr || !st.tr.length) { hideTransferPanel(); return; }
  const names = [...new Set(st.tr)].filter(n => n !== line.name && transferRouteFor(n) >= 0);
  if (!names.length) { hideTransferPanel(); return; }
  const key = G.walk.station + '|' + line.name + '|' + names.join(',');
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    list.innerHTML = names.map(n => {
      const ri = transferRouteFor(n), l = LINES[ROUTES[ri].line];
      const cInk = typeof contrastInk === 'function' ? contrastInk(l.color) : '#08110a';
      return `<button class="tp-line" data-line="${n}" style="--c:${l.color};--c-ink:${cInk}"><b>${l.badge}</b><span>${l.name}</span><i>换乘</i></button>`;
    }).join('');
  }
  box.classList.remove('hidden');
}

function hideTransferPanel() {
  const box = $('transferPanel');
  if (box) box.classList.add('hidden');
}
async function performTransfer(lineName, opts) {
  if (!G.walk || !G.walk.active) return;
  const fromDoor = !!(opts && opts.fromDoor);
  /* 执勤与运营日是一整段交路，中途换线仅在漫游沙盒/自由探索模式下开放 */
  if ((typeof sessionActive === 'function' && sessionActive()) || G.dutyLocked) {
    toast('执勤与运营日模式锁定本务值乘 · 请完成交路或在漫游沙盒模式跨线换乘', 'warn', 3800);
    return;
  }
  const from = path.stations[G.walk.station];
  const ri = transferRouteFor(lineName);
  if (ri < 0) { toast(`${lineName} 暂无可用交路`, 'warn', 3000); return; }
  const wasSandbox = G.playMode === 'sandbox';
  hideTransferPanel();
  if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  /* G.walk 置空即幂等哨兵：后续帧不再重复触发门洞换乘 */
  G.walk = null;
  G.mode = 'loading';
  $('hud').classList.remove('on');
  $('loading').classList.remove('hidden');
  $('loadStep').textContent = `正在跨线换乘至 ${lineName}（卸载旧线区段…）`;
  $('loadPct').textContent = '';
  $('loadFill').style.width = '0%';
  try {
    await buildService(ri);
    let ti = path.stations.findIndex(s => s.zh === from.zh);
    if (ti < 0) ti = 0;
    const st = path.stations[ti];
    // 换乘落点已占用目标站泊位，只撤销尚未运行的同向初始车。
    for (let i = aiTrains.length - 1; i >= 0; i--) {
      const ai = aiTrains[i];
      if (ai.dir > 0 && Math.abs(ai.s - st.stopS) < ai.len + AI_DEFAULTS.AI_MIN_GAP) {
        ai.dispose(ai.train.group.parent);
        aiTrains.splice(i, 1);
      }
    }
    path.stockStarted = true;
    G.targetIdx = ti;
    G.s = st.stopS;
    G.depFromS = G.s;
    G.v = 0; G.lever = 0; G.notch = 0; G.eb = false;
    G.doorsOpen = true; G.doorT = 1;
    G.stopState = 'dwell';
    G.clock = st.schArr;
    G.doorAt = {}; G.announced = {};
    G.results = []; G.penalties = 0; G.atpViol = 0; G.ebCount = 0;
    G.energy = 0; G.energyTraction = 0; G.regen = 0; G.regenOn = false; G.speedLog = [];
    G.slipping = false; G._slipWarned = false;
    G.couplerPeak = { tension: 0, compression: 0 };
    G.finishTimer = -1; G.ato = false; G.atoState = 'run';
    G.exam = false; G.examTasks = []; G.fault = null; G.faultCount = 0;
    G.sigMode = 'cbtc'; G.controlMode = 'SM'; G.cbtcBadge = 'SM-C';
    G.hscbClosed = true; G.pantoUp = true; G.catenaryV = 1500;
    G.doorBypass = false; G.doorBypassCoverOpen = false; G.wiperMode = 0;
    G.isolatedDoors = []; G.radioLog = null; G.reverser = 1; G.tcmsTab = 0; G.cabHover = null;
    G.atpBrake = false; G.atpWarn = false; G.atpSbi = false; G.atpEbi = false; G.atpSbiLatch = false;
    G.doorEnable = true; G.respotNeeded = false; G.reverseAuth = false; G.stopStatus = 'dwell';
    G.walk = null; G.turnback = null;
    train.carLag.fill(0); train._lastV = 0;
    train.update(G.s, 0, 0);
    train.setDoorT(1);
    const so = stationObjFor(ti);
    if (so) so.psdL.setOpen(1);
    buildTimetable();
    updateTimetable();
    updateHUD(true);
    $('loading').classList.add('hidden');
    $('results').classList.add('hidden');
    $('examPanel').classList.remove('on');
    $('hud').classList.add('on');
    G.mode = 'driving';
    clock.getDelta();
    const zPortal = Math.max(44, ((path && path.platHalf) || 70) - 8);
    enterWalk(ti, zPortal);
    if (wasSandbox) G.aiTakeover = true;
    toast(fromDoor
      ? `已通过换乘通道进入 ${line.name} ${st.zh} 站台`
      : `换乘成功 · ${line.name} ${st.zh} 站台`, 'good', 4600);
    updateCamera(0, true);
  } catch (err) {
    console.error(err);
    $('loadStep').textContent = '换乘失败：' + (err && err.message ? err.message : err);
    $('loadPct').textContent = '请刷新页面重试';
  }
}
/* 终端折返：先锁闭 B 进路，列车动车至折返线，再重建反向交路 */
function startTurnback() {
  if (!path || !train || G.mode !== 'results') return;
  if (routeDef.loop || routeDef.stopPlan) return;
  const last = path.stations[path.stations.length - 1];
  if (G.targetIdx !== last.index) { toast('只能在终到站折返', 'warn', 3000); return; }
  if (typeof IX !== 'undefined' && IX.occupied()) {
    toast('折返进路区段有车占用 · 进路锁闭', 'warn', 3600);
    return;
  }
  if (typeof IX !== 'undefined') IX.applyRoute('revB');
  G.doorsOpen = false; G.doorT = 0;
  train.setDoorT(0);
  const so = stationObjFor(G.targetIdx);
  if (so) so.psdL.setOpen(0);
  $('results').classList.add('hidden');
  $('hud').classList.add('on');
  G.mode = 'turnback';
  G.finishTimer = -1;
  G.ato = false; G.lever = 0; G.eb = false;

  /* B 渡线反位 → 列车在渡线区间从本线横移到对向线。
     IX.buildCrossover 里渡线几何从 a1 = -TRACK_LAT 连到 b1 = +TRACK_LAT，
     本务线横向偏移也是 -TRACK_LAT，所以顺着 s 增加方向横移量取 +2·TRACK_LAT。
     列车动车的终点必须越过 B 渡线，否则不会真正换线。 */
  const tB = (typeof IX !== 'undefined' && IX.turnouts) ? IX.turnouts.find(t => t.key === 'B') : null;
  const xoEnd = tB ? tB.s + 30 : null;
  const moveTarget = Math.min(path.length - 20, (tB ? Math.max(last.stopS + 80, xoEnd + 45) : last.stopS + 80));
  path.clearCrossovers();
  if (tB) path.addCrossover(tB.s - 30, tB.s + 30, 2 * TRACK_LAT);

  G.turnback = {
    phase: 'move', t: 0, v: 0, s: G.s,
    target: moveTarget,
    crossover: tB ? { s0: tB.s - 30, s1: tB.s + 30, ok: moveTarget > xoEnd } : null
  };
  toast('终端折返 · B 进路已锁闭，列车动车经渡线至折返线', 'info', 4600);
  updateHUD(true);
}

function updateTurnback(dt) {
  const tb = G.turnback;
  if (!tb) return;
  if (typeof IX !== 'undefined') IX.update(dt);
  if (typeof updateSignals === 'function') updateSignals(dt);
  for (const ai of aiTrains) ai.update(dt);
  if (tb.phase === 'move') {
    tb.t += dt;
    const d = tb.target - tb.s;
    const vT = d > 16 ? 6 : Math.max(0, d * 0.6);
    tb.v += clamp(vT - tb.v, -1.1 * dt, 0.9 * dt);
    tb.s = Math.min(tb.target, tb.s + tb.v * dt);
    G.s = tb.s; G.v = tb.v;
    train.setDoorT(0);
    train.update(G.s, G.v, dt);
    updateCamera(dt);
    if (tb.target - tb.s < 0.15 && tb.v < 0.08) {
      tb.s = tb.target; tb.v = 0; tb.phase = 'wait'; tb.t = 0;
    }
  } else if (tb.phase === 'wait') {
    tb.t += dt;
    if (tb.t > 2.4) {
      tb.phase = 'reload';
      finishTurnback();
    }
  }
}

async function finishTurnback() {
  G.mode = 'loading';
  $('hud').classList.remove('on');
  $('loading').classList.remove('hidden');
  $('loadStep').textContent = '折返完成，正在准备下一方向交路…';
  $('loadPct').textContent = '';
  $('loadFill').style.width = '0%';
  try {
    await buildService(G.routeIdx, !G.reverse, { variantId: G.serviceVariantId || 'std' });
    $('loading').classList.add('hidden');
    G.turnback = null;
    beginDriving();
    toast(`折返完成 · ${G.reverse ? '反向' : '正向'}值乘开始`, 'good', 4200);
  } catch (err) {
    console.error(err);
    $('loadStep').textContent = '折返失败：' + (err && err.message ? err.message : err);
    $('loadPct').textContent = '请刷新页面重试';
  }
}

function playerServes(idx) {
  return G.activeService ? !!ttStopOf(G.activeService, idx) : !G.stopPlan || G.stopPlan.has(idx);
}

function nextServedIdx(idx) {
  const dir = playerDirection();
  for (let i = idx + dir; i >= 0 && i < path.stations.length; i += dir) {
    if (playerServes(i)) return i;
  }
  return path.stations.length;
}

function isLastServed(idx) {
  return nextServedIdx(idx) >= path.stations.length;
}
/* ---------------------------------------------------------------- 结算 */
function finishService() {
  if (G.mode === 'results') return;
  G.mode = 'results';
  G.walk = null;
  if (typeof hideTakeoverPanel === 'function') hideTakeoverPanel();
  if (typeof hideTransferPanel === 'function') hideTransferPanel();
  $('walkHudBar') && $('walkHudBar').classList.remove('on');
  const isSession = (typeof sessionActive === 'function') && sessionActive();
  const origin = G.activeService?.served[0] ?? 0;
  const stops = G.results.filter(r => r.idx !== origin);
  const avgStop = stops.length ? stops.reduce((a, r) => a + r.stopScore, 0) / stops.length : 0;
  const avgPunc = stops.length ? stops.reduce((a, r) => a + r.punc, 0) / stops.length : 0;
  const examOK = G.exam && G.examTasks.length > 0 && examPassed();
  const atoShare = (G.driveTime || 0) > 1
    ? clamp((G.atoTime || 0) / G.driveTime, 0, 1)
    : (G.ato ? 1 : 0);
  const unfixedFaults = G.fault ? 1 : 0;
  const track = G.dutyTrackExplicit || (G.playMode === 'day' ? 'standard_duty' : '');
  const avgComfort = G._driveComfort && Number.isFinite(G._driveComfort.comfort) ? G._driveComfort.comfort : 92;
  const regenShare = (G.energyTraction || 0) > 0.5 ? Math.max(0, Math.min(1, (G.regen || 0) / G.energyTraction)) : 0.4;
  const scoreRes = typeof calcSingleRunScore === 'function'
    ? calcSingleRunScore({
        avgStop, avgPunc, penalties: G.penalties, atoShare, examPassed: examOK, unfixedFaults,
        dutyTrack: track, avgComfort, regenShare, wrongSideCount: G.wrongDoorSideCount || 0
      })
    : { score: clamp(Math.round(0.62 * avgStop + 0.38 * avgPunc - (examOK ? 0 : G.penalties)), 0, 100), grade: 'B', atoCapped: false, maxCap: 100, faultDeduct: 0 };
  const score = scoreRes.score;
  const grade = scoreRes.grade;
  const diffLabel = (typeof difficultyProfile === 'function') ? difficultyProfile(G.diff).label : '标准';
  $('resGrade').textContent = grade;
  $('resScore').textContent = score;
  const missedN = stops.filter(r => r.err === 99).length;
  const spottedStops = stops.filter(r => r.err !== 99);
  $('resStop').innerHTML = missedN > 0
    ? (spottedStops.length ? (spottedStops.reduce((a, r) => a + Math.abs(r.err), 0) / spottedStops.length).toFixed(2) + '<small>m · 越站' + missedN + '</small>' : '越站<small>' + missedN + '站</small>')
    : ((stops.length ? (stops.reduce((a, r) => a + Math.abs(r.err), 0) / stops.length).toFixed(2) : '—') + '<small>m</small>');
  $('resPunc').innerHTML = Math.round(avgPunc) + '<small>%</small>';
  $('resKwh').innerHTML = Math.round(G.energy) + '<small>kWh</small>';
  const cpk = G.couplerPeak || { tension: 0, compression: 0 };
  const ruleTxt = scoreRes.ruleSummary || '经典单趟';
  const driveModeTxt = track === 'standard_duty'
    ? `${ruleTxt} · ATO ${Math.round(atoShare * 100)}%`
    : track === 'manual_master'
      ? `${ruleTxt} · 舒适度 ${Math.round(avgComfort)} / 回馈 ${Math.round(regenShare * 100)}%`
      : `${ruleTxt} · ${atoShare > 0.25
        ? `ATO 辅助 ${Math.round(atoShare * 100)}%${scoreRes.atoCapped ? `（封顶 ${scoreRes.maxCap} 分）` : ''}`
        : '全手动驾驶'}`;
  const totalDeduct = (examOK ? 0 : (G.penalties || 0)) + (scoreRes.faultDeduct || 0);
  const faultNote = unfixedFaults ? ` · 未处置故障 -${scoreRes.faultDeduct} 分` : '';
  const seedNote = G.runSeed != null ? ` · 种子 ${G.runSeed}` : '';
  const distKmRun = Math.max(0.1, ((typeof path !== 'undefined' && path && path.length) || 1000) / 1000);
  const vmaxRun = (typeof path !== 'undefined' && path && path.vmax) || 80;
  const refKwhRun = vmaxRun <= 120 ? (5.5 + 0.03 * vmaxRun) : (9.1 + 0.02 * (vmaxRun - 120));
  const netKwh = Math.max(0, G.energy || 0);
  const regenKwh = Math.max(0, G.regen || 0);
  const tracKwh = Math.max(G.energyTraction || 0, netKwh + regenKwh);
  const kwhPerKmRun = netKwh / distKmRun;
  $('resEnergy').innerHTML = `牵引 ${Math.round(tracKwh)} kWh · 回馈 ${Math.round(regenKwh)} kWh · 净 ${Math.round(netKwh)} kWh（${kwhPerKmRun.toFixed(1)} kWh/km · 参考 ≤${refKwhRun.toFixed(1)}）`
    + `<br>车钩峰值 拉 ${Math.round(cpk.tension)} kN / 压 ${Math.abs(Math.round(cpk.compression))} kN · 难度 ${diffLabel} · ${driveModeTxt}${faultNote}${seedNote}`;
  const pen = $('resPenalty');
  if (pen) pen.innerHTML = (totalDeduct > 0 ? '-' + totalDeduct : '0') + '<small>分</small>';
  let rows = `<div class="stop-line head"><span>车站</span><span>停车偏差</span><span>发车偏差</span><span>得分</span></div>`;
  for (const r of stops) {
    const s = clamp(Math.round(0.62 * r.stopScore + 0.38 * r.punc), 0, 100);
    rows += `<div class="stop-line"><b>${r.zh}</b><span>${r.err === 99 ? '越站' : ((r.err >= 0 ? '+' : '') + r.err.toFixed(2) + ' m')}</span>
      <span>${r.depDelay === undefined ? '—' : ((r.depDelay >= 0 ? '+' : '') + Math.round(r.depDelay) + ' s')}</span><b>${s}</b></div>`;
  }
  $('resTable').innerHTML = rows;
  const exBox = $('resExam');
  if (exBox) {
    if (G.exam && G.examTasks.length) {
      const pass = examPassed();
      exBox.style.display = '';
      exBox.innerHTML = `<div class="er-head"><span>执照考试</span><span class="${pass ? 'pass' : 'fail'}">${pass ? '通过' : '未通过'}</span></div>` +
        G.examTasks.map(t => `<div class="er-item ${t.ok === true ? 'ok' : 'bad'}"><b>${t.ok === true ? '✓' : '✕'}</b>${t.label}</div>`).join('');
      if (pass) {
        G.penalties = 0;
        $('resTitle').textContent = '执照考试通过';
      } else {
        $('resTitle').textContent = '执照考试未通过';
      }
    } else {
      exBox.style.display = 'none';
      $('resTitle').textContent = '值乘结束';
    }
  }
  if (!G.speedLog) G.speedLog = [];
  if (!G.speedLog.length || Math.abs(G.speedLog[G.speedLog.length - 1][0] - G.s) > 1) {
    G.speedLog.push([G.s, Math.abs(G.v) * 3.6]);
  }
  drawSpeedChart();
  drawDelayChart();

  /* ---- 运营日（P2）：提交本段成绩，进入段间交接或最终结算 ---- */
  if (isSession) {
    sessionCommitLeg();
    const sess = G.session;
    const more = sess && sess.legIndex < sess.legCount - 1;
    $('resAgain').classList.add('hidden');
    $('resReverse').classList.remove('hidden');
    $('resReverse').style.display = '';
    if (more) {
      sessionShowIntermission(score, grade);
    } else {
      sessionShowFinal(false);
    }
    $('resReplaySeed') && $('resReplaySeed').classList.add('hidden');
    $('results').classList.remove('hidden');
    $('hud').classList.remove('on');
    return;
  }

  if (G.playMode !== 'sandbox' && typeof routeDef !== 'undefined' && routeDef) {
    saveCareer(routeDef.id + (G.reverse ? ':rev' : ''), score, grade);
  }
  const rvBtn = $('resReverse');
  if (rvBtn) rvBtn.style.display = (routeDef && (routeDef.loop || routeDef.stopPlan)) ? 'none' : '';
  $('resSession') && ($('resSession').style.display = 'none');
  $('resScoreLabel') && ($('resScoreLabel').textContent = G.playMode === 'sandbox'
    ? '沙盒练习分（不计生涯）'
    : (scoreRes.atoCapped ? '总评分（ATO封顶）' : '总评分'));
  $('resAgain').classList.remove('hidden');
  $('resReplaySeed') && $('resReplaySeed').classList.toggle('hidden', !!G.exam);
  $('resMenu').textContent = '返回线路选择';
  $('results').classList.remove('hidden');
  $('hud').classList.remove('on');
}
/* ---------------------------------------------------------------- 结算曲线 */
function drawSpeedChart() {
  const cv = $('resChart');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  const log = G.speedLog || [];
  const x0 = 44, x1 = W - 14, y0 = 14, y1 = H - 22;
  // 网格
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const y = y0 + (y1 - y0) * k / 4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  }
  ctx.fillStyle = '#6b8290'; ctx.font = '500 13px ui-monospace,monospace';
  const vTop = (typeof path !== 'undefined' && path && path.vmax) ? path.vmax : 80;
  ctx.fillText(String(Math.round(vTop)), 8, y0 + 5);
  ctx.fillText('0', 20, y1 + 4);
  ctx.fillText('速度 km/h', 8, H - 4);
  if (log.length < 2) {
    ctx.fillStyle = '#5f7280';
    ctx.fillText('暂无足够速度采样', x0 + 10, (y0 + y1) / 2);
    return;
  }
  let sMin = Infinity, sMax = -Infinity;
  for (let i = 0; i < log.length; i++) {
    const sv = log[i][0];
    if (sv < sMin) sMin = sv;
    if (sv > sMax) sMax = sv;
  }
  const span = Math.max(1, sMax - sMin);
  const reversed = log[log.length - 1][0] < log[0][0];
  ctx.beginPath();
  log.forEach(([s, v], i) => {
    const frac = reversed ? ((sMax - s) / span) : ((s - sMin) / span);
    const x = x0 + frac * (x1 - x0);
    const y = y1 - clamp(Math.abs(v) / vTop, 0, 1) * (y1 - y0);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  const grd = ctx.createLinearGradient(0, y0, 0, y1);
  grd.addColorStop(0, 'rgba(140,198,63,.85)');
  grd.addColorStop(1, 'rgba(140,198,63,.12)');
  ctx.strokeStyle = grd; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.lineTo(x1, y1); ctx.lineTo(x0, y1); ctx.closePath();
  ctx.fillStyle = 'rgba(140,198,63,.10)'; ctx.fill();
  ctx.fillStyle = '#7f939f'; ctx.font = '500 12px "Microsoft YaHei",sans-serif';
  ctx.fillText('全程速度曲线', x0 + 4, y0 + 14);
}

/* ---------------------------------------------------------------- 晚点曲线（P1-5）
   逐站发车正晚点。数据直接取结算表同源的 G.results[].depDelay，
   保证「曲线与逐站数据一致」；±60 s 画告警线，与 HMI/ATS 同口径。 */
function drawDelayChart() {
  const cv = $('resDelay');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  const rows = (G.results || []).filter(r =>
    r.idx > 0 && (r.depDelay != null || r.arrDelay != null));
  const x0 = 46, x1 = W - 14, y0 = 18, y1 = H - 24;
  ctx.fillStyle = '#7f939f'; ctx.font = '500 12px "Microsoft YaHei",sans-serif';
  ctx.fillText('逐站发车正晚点  s', x0, 13);
  if (!rows.length) {
    ctx.fillStyle = '#5f7280'; ctx.fillText('无正晚点数据', x0 + 10, (y0 + y1) / 2);
    return;
  }
  const vals = rows.map(r => (r.depDelay != null ? r.depDelay : r.arrDelay) || 0);
  const maxAbs = Math.max(30, ...vals.map(v => Math.abs(v)));
  const span = Math.max(30, Math.ceil(maxAbs / 30) * 30);
  const Y = v => (y0 + y1) / 2 - (v / span) * ((y1 - y0) / 2 - 4);
  const X = i => rows.length === 1 ? (x0 + x1) / 2 : x0 + (i / (rows.length - 1)) * (x1 - x0);

  /* ±60 s 告警带（若量程够） */
  if (span >= 60) {
    for (const s of [-60, 60]) {
      ctx.strokeStyle = 'rgba(255,107,90,.28)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, Y(s)); ctx.lineTo(x1, Y(s)); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  /* 零线与刻度 */
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x0, Y(0)); ctx.lineTo(x1, Y(0)); ctx.stroke();
  ctx.fillStyle = '#6b8290'; ctx.font = '500 11px ui-monospace,monospace';
  ctx.textAlign = 'right';
  ctx.fillText('0', x0 - 6, Y(0) + 4);
  ctx.fillText('+' + span, x0 - 6, Y(span) + 4);
  ctx.fillText('-' + span, x0 - 6, Y(-span) + 4);
  ctx.textAlign = 'left';

  /* 晚点为正（琥珀），早点为负（蓝） */
  ctx.beginPath();
  vals.forEach((v, i) => { i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)); });
  ctx.strokeStyle = 'rgba(140,198,63,.85)'; ctx.lineWidth = 2.2; ctx.stroke();
  vals.forEach((v, i) => {
    const bad = Math.abs(v) > 60;
    ctx.fillStyle = bad ? '#ff6b5a' : v > 5 ? '#ffb020' : v < -5 ? '#6fd3ff' : '#3ddc97';
    ctx.beginPath(); ctx.arc(X(i), Y(v), 3.2, 0, Math.PI * 2); ctx.fill();
    if (rows.length <= 14) {
      ctx.fillStyle = '#93a9b6'; ctx.font = '500 10px ui-monospace,monospace';
      ctx.textAlign = 'center';
      ctx.fillText((v > 0 ? '+' : '') + Math.round(v), X(i), Y(v) - 7);
      ctx.textAlign = 'left';
    }
  });
  /* 站名刻度：只标首末与中间，避免拥挤 */
  ctx.fillStyle = '#6b8290'; ctx.font = '500 11px "Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  const step = Math.max(1, Math.ceil(rows.length / 8));
  rows.forEach((r, i) => {
    if (i % step && i !== rows.length - 1) return;
    ctx.fillText(r.zh, X(i), y1 + 16);
  });
  ctx.textAlign = 'left';
}

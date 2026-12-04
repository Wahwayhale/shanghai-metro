/* 乘客调度回归：真实后车停站、步行HUD、F/E接管身份及反向手动驾驶。
   只需现有普通版产物，不触发构建；由 testenv 统一解析浏览器与页面路径。 */
const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');
const { ttAiStationGapRangeAt } = require('../parts/57_timetable.js');

(async () => {
  for (const [start, end] of [[7, 9], [17, 19]]) {
    const startSec = start * 3600, endSec = end * 3600;
    for (const [sec, range] of [[startSec - 1, [3, 4]], [startSec, [1, 2]],
      [endSec - 1, [1, 2]], [endSec, [3, 4]]]) {
      assert.deepEqual(ttAiStationGapRangeAt(sec), range, 'AI station spacing at service clock ' + sec);
    }
  }

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: launchArgs(), protocolTimeout: 240000, defaultViewport: { width: 1280, height: 720 } });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.evaluateOnNewDocument(() => {
      let seed = 20261120;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    });
    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__sim && window.__sim.routes);
    await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      G.quality = 'low'; G.autoQuality = false; G.autoDRS = false;
      G.mode = 'loading';
      const route = S.routes.findIndex(item => item.id === 'full1');
      if (route < 0) throw new Error('Missing full1 regression fixture');
      await S.buildService(route, false);
      // 先停掉 rAF 调度，再进入驾驶；让公共 advance 成为唯一时钟。
      window.requestAnimationFrame = () => 0;
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      G.shakeOn = false; G.notchMode = 'notch';
      S.setTouchMode(false);
    });

    const result = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      const report = { route: S.routeDef.id, reverse: G.reverse, seed: 20261120, step: 1 };
      const expect = (ok, label, detail) => {
        if (!ok) throw new Error(label + (detail === undefined ? '' : ': ' + JSON.stringify(detail)));
      };
      const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-6;
      const live = () => S.aiTrains.filter(ai => ai && !ai.dead && ai.train);
      const key = code => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
        S.advance(0);
      };
      const snapshot = () => live().map(ai => ({ ai, train: ai.train, s: ai.s, v: ai.v, dir: ai.dir,
        idx: ai.idx, lateral: ai.lateral, no: String(ai.carNo) }));
      const continuousFleet = (before, seconds, label) => {
        const previous = new Map(before.map(item => [item.ai, item]));
        for (const ai of live()) {
          const old = previous.get(ai);
          const vmax = Math.max(ai.vmaxMs || 0, (ai.vmax || 80) / 3.6, ai.v || 0, old ? old.v : 0);
          if (old) {
            expect(ai.train === old.train, label + ' replaces an existing Train object', ai.carNo);
            // 换端时车头坐标可按一个车长平移；未换端的车辆只能连续行驶。
            if (ai.dir === old.dir) {
              expect(Math.abs(ai.s - old.s) <= vmax * seconds + 1e-5,
                label + ' teleports an existing AI', { no: ai.carNo, from: old.s, to: ai.s, seconds });
              expect(close(ai.lateral, old.lateral), label + ' moves an AI between tracks', ai.carNo);
            }
            if (seconds === 0) {
              expect(ai.dir === old.dir && ai.idx === old.idx && close(ai.v, old.v),
                label + ' rewrites an existing AI to manufacture a following train', ai.carNo);
            }
          } else {
            const first = ai.stopPosOf(0), last = ai.stopPosOf(S.path.stations.length - 1);
            const margin = ai.len + 55 + 12 + vmax * seconds + 1e-5; // 端点备车仍须留一个编组和净空
            expect(ai.s <= Math.min(first, last) + margin || ai.s >= Math.max(first, last) - margin,
              label + ' spawns a train mid-line', { no: ai.carNo, s: ai.s });
          }
        }
      };
      const hud = passenger => {
        const root = document.getElementById('hud');
        const bottom = document.querySelector('#hud .hud-bottom');
        const walk = document.getElementById('walkHudBar');
        expect(root && bottom && walk, 'Required driving/walking HUD elements exist');
        const state = { passenger: root.classList.contains('passenger'), on: root.classList.contains('on'),
          bottom: getComputedStyle(bottom).display, walk: getComputedStyle(walk).display,
          walkOn: walk.classList.contains('on'), trainNo: document.getElementById('hudTrainNo')?.textContent.trim() };
        expect(state.on && state.passenger === passenger, 'HUD follows passenger state', state);
        expect(passenger ? state.bottom === 'none' : state.bottom !== 'none',
          'Driver controls hide while away and return after takeover', state);
        expect(state.walkOn === passenger && (passenger ? state.walk !== 'none' : state.walk === 'none'),
          'Walking interaction bar remains available on platform and aboard', state);
        if (!passenger) expect(state.trainNo === String(G.carNo), 'HUD identifies exactly the selected train', state);
        else expect(state.trainNo === '', 'No driver train number leaks into the passenger overlay', state);
        return state;
      };
      const cameraInCab = () => {
        S.snapCam();
        const eye = S.train.cars[0].group.localToWorld(S.train.eyePos.clone());
        expect(S.camera.position.distanceTo(eye) < 1e-6, 'Camera follows the selected train cab');
      };
      const remember = ai => {
        const train = ai.train;
        /* L078：离屏 AI 的车体与车门镜像按 _visualDirty 延迟同步；记录接管前基准前按可见补刷路径强制同步一次。 */
        ai.syncVisual(true);
        train.group.updateMatrixWorld(true);
        return { ai, train, cars: train.cars.slice(), no: String(ai.carNo), s: ai.s, v: ai.v,
          dir: ai.dir, lateral: ai.lateral, head: train.cars[0].group.getWorldPosition(S.camera.position.clone()) };
      };
      const checkTakeover = (saved, label) => {
        expect(S.train === saved.train, label + ' promotes the selected AI Train object itself');
        expect(S.train.cars.length === saved.cars.length && S.train.cars.every((car, i) => car === saved.cars[i]),
          label + ' preserves the actual formation');
        expect(close(G.s, saved.s) && close(G.v, saved.v), label + ' preserves position and speed',
          { expected: { s: saved.s, v: saved.v }, actual: { s: G.s, v: G.v } });
        expect(S.train.dir === saved.dir && close(S.train.lateral, saved.lateral),
          label + ' preserves direction and track');
        expect(String(G.carNo) === saved.no && !G.walk?.active && !G.ato && !G.aiTakeover,
          label + ' transfers only selected train to manual control');
        expect(!live().some(ai => ai === saved.ai || ai.train === S.train),
          label + ' removes the selected object from AI control');
        S.train.group.updateMatrixWorld(true);
        expect(S.train.cars[0].group.getWorldPosition(S.camera.position.clone()).distanceTo(saved.head) < 1e-6,
          label + ' keeps the train physically in place');
        cameraInCab();
        return { no: G.carNo, s: G.s, v: G.v, dir: S.train.dir, lateral: S.train.lateral,
          cars: S.train.cars.length, hud: hud(false) };
      };

      // 只设置玩家夹具；AI 的位置、速度、目标站及运行图始终由正式调度负责。
      const stations = S.path.stations;
      const candidates = stations.map((st, idx) => ({ st, idx })).filter(({ st, idx }) =>
        idx > 0 && idx < stations.length - 1 && st.served !== false && !st.synthetic && S.stationObjs[idx]?.pis);
      expect(candidates.length > 0, 'A real intermediate station with PIS exists');
      const station = candidates[0].idx, st = stations[station];
      report.station = { idx: station, name: st.zh, stopS: st.stopS };
      const seedFleet = snapshot();
      expect(new Set(seedFleet.map(item => item.no)).size === seedFleet.length, 'Seeded fleet train numbers are unique');
      report.seeded = seedFleet.map(item => ({ no: item.no, dir: item.dir, s: item.s, stops: item.ai.stops }));

      // 初始停站列车按各自运行方向排序；站索引差才是站数，不是运行图的发车秒差。
      const startHour = S.path.startSec / 3600;
      const peak = (startHour >= 7 && startHour < 9) || (startHour >= 17 && startHour < 19);
      const expectedRange = peak ? [1, 2] : [3, 4];
      const eligibleStations = stations.filter((item, idx) => idx > 0 && idx < stations.length - 1
        && !item.synthetic && item.served !== false).length;
      const drivingDir = S.train.dir;
      report.stationSpacing = { startSec: S.path.startSec, range: expectedRange, directions: {} };
      for (const dir of [drivingDir, -drivingDir]) {
        const stopped = seedFleet.filter(item => item.ai.dispatchStationIdx != null && item.dir === dir && item.ai.stops);
        const minTrains = dir === drivingDir ? 2 : 1;
        if (eligibleStations >= minTrains * expectedRange[1]) {
          expect(stopped.length >= minTrains, 'Enough real stations for initial stopping services',
            { dir, eligibleStations, expected: minTrains, actual: stopped.length });
        }
        for (const { ai, no } of stopped) {
          const idx = ai.dispatchStationIdx, range = ai.dispatchGapRange ?? expectedRange;
          expect(Number.isInteger(idx) && stations[idx] && !stations[idx].synthetic && stations[idx].served !== false,
            'AI dispatch starts at a real stopping station', { no, dir, idx });
          expect(ai.dispatchDirection === dir, 'AI dispatch direction matches its train', { no, dir, dispatch: ai.dispatchDirection });
          expect(Array.isArray(range) && range.length === 2 && range.every((value, i) => value === expectedRange[i]),
            'AI dispatch range matches the build clock', { no, dir, range, expectedRange });
        }
        stopped.sort((a, b) => dir * (a.ai.dispatchStationIdx - b.ai.dispatchStationIdx));
        const gaps = [];
        for (let i = 1; i < stopped.length; i++) {
          const from = stopped[i - 1].ai, to = stopped[i].ai;
          const gap = dir * (to.dispatchStationIdx - from.dispatchStationIdx);
          const [low, high] = from.dispatchGapRange ?? expectedRange;
          const detail = { dir, from: from.dispatchStationIdx, to: to.dispatchStationIdx, gap,
            planned: from.dispatchGapStations, range: [low, high] };
          expect(gap >= low && gap <= high, 'Adjacent stopping trains are spaced by real station count', detail);
          expect(Number.isInteger(detail.planned) && detail.planned >= low && detail.planned <= high,
            'Planned AI spacing is in the same station range', detail);
          gaps.push(detail);
        }
        report.stationSpacing.directions[dir] = { count: stopped.length, gaps };
      }

      G.targetIdx = station; G.s = st.stopS; G.v = 0; G.clock = st.schArr;
      G.doorsOpen = true; G.doorT = 1; G.stopState = 'dwell';
      G.ato = false; G.aiTakeover = false; G.aiTakeoverDelay = 1;
      G.lever = 0; G.notch = 0; G.eb = false; G.fault = null; G.finishTimer = -1;
      S.snapTrain(); S.advance(0);
      const original = S.train, originalNo = String(G.carNo), originalS = G.s;
      report.initialHud = hud(false);
      const walkOut = label => {
        const before = snapshot();
        key('KeyF');
        expect(G.walk?.active && !G.walk.inTrain && G.walk.station === station, label + ' reaches the real platform');
        continuousFleet(before, 0, label);
        S.snapCam();
        expect(S.camera.position.distanceTo(G.walk.pos) < 1e-6, label + ' uses the walking camera');
        return hud(true);
      };
      report.platformHud = walkOut('First F');
      key('KeyF');
      expect(!G.walk?.active && S.train === original && close(G.s, originalS) && String(G.carNo) === originalNo,
        'Platform F may return to former train only while it is physically open at this berth');
      report.formerOpenHud = hud(false);
      walkOut('Second departure from cab');

      key('KeyG');
      const panel = document.getElementById('takeoverPanel');
      const entries = [...panel.querySelectorAll('.tk-item')].map(item => item.dataset.tk);
      expect(!panel.classList.contains('hidden') && entries.includes('self')
        && live().every(ai => entries.includes(String(ai.carNo))) && entries.length === live().length + 1,
        'G opens the full fleet panel rather than a platform-only shortlist', entries);
      expect(S.train === original && G.walk.active, 'Opening fleet panel does not transfer control');
      report.fleetPanel = { count: entries.length, trainNumbers: entries };
      key('KeyG');
      expect(panel.classList.contains('hidden'), 'G closes the full fleet panel');

      const waitForFollowing = (label, checkClosedF) => {
        const ai = live().find(item => String(item.carNo) === String(G.nextTrainNo));
        expect(ai && ai.train !== S.train && ai.stops && !ai.skip && ai.dir === S.train.dir,
          label + ' identifies an actual stopping following train', { next: G.nextTrainNo });
        expect(!ai.service || ai.service.stops.some(stop => stop.idx === station), label + ' serves this station');
        const starting = { s: ai.s, gap: ai.gapToStop(station), no: String(ai.carNo) };
        expect(starting.gap > 18, label + ' starts as a genuine approach', starting);
        let closedF = false, arrived = false, elapsed = 0, wasMoving = ai.v > 0.1, maxStep = 0;
        for (; elapsed < 720; elapsed++) {
          const before = snapshot(), oldS = ai.s;
          S.advance(1);
          continuousFleet(before, 1, label);
          maxStep = Math.max(maxStep, Math.abs(ai.s - oldS));
          expect(!ai.dead && live().includes(ai), label + ' retains the scheduled physical AI object');
          expect(G.walk?.active && !G.walk.inTrain, label + ' stays on platform while waiting');
          wasMoving = wasMoving || ai.v > 0.1;
          const open = S.findOpenTrainsAtStation(station);
          if (checkClosedF && !closedF && !G.doorsOpen && G.doorT < 0.1 && !open.length) {
            const oldTrain = S.train, oldPos = G.s, oldNo = G.carNo;
            key('KeyF');
            expect(G.walk?.active && !G.walk.inTrain && S.train === oldTrain && close(G.s, oldPos) && G.carNo === oldNo,
              'F cannot teleport back to a departed or closed former train');
            hud(true); closedF = true;
          }
          if (ai.state === 'dwell' && ai.idx === station && ai.v < 0.05 && ai.doorT > 0.99
            && Math.abs(ai.gapToStop(station)) < 0.5 && open.some(item => item.aiRef === ai)) {
            arrived = true; elapsed++;
            break;
          }
        }
        expect(arrived, label + ' physically stops and opens within bounded simulation time',
          { elapsed, station, no: ai.carNo, s: ai.s, v: ai.v, idx: ai.idx, state: ai.state, doorT: ai.doorT,
            entryGap: ai.entryGap, clock: G.clock, player: { s: G.s, v: G.v, idx: G.targetIdx, mode: G.mode,
              paused: G.paused, state: G.stopState, doors: G.doorT, ato: G.ato, atoState: G.atoState, ai: G.aiTakeover },
            leaders: live().filter(a => a.dir === ai.dir).slice(0, 6).map(a => [a.carNo, a.s, a.v, a.idx, a.state]) });
        expect(wasMoving && Math.abs(ai.s - starting.s) > 18, label + ' actually travels to the platform');
        if (checkClosedF) expect(closedF, 'Test exercised F after former train closed/departed and before next arrival');
        S.refreshPis();
        const pis = S.stationObjs[station].pis.info;
        expect(pis && pis.eta === '已到站' && pis.etaLabel.includes(String(ai.carNo)),
          label + ' PIS names the train that really stopped', pis);
        expect(String(G.nextTrainNo) === String(ai.carNo), label + ' passenger selection agrees with actual arrival');
        return { ai, evidence: { no: ai.carNo, elapsed, startS: starting.s, stopS: ai.s, maxStep,
          doorT: ai.doorT, state: ai.state, closedF, pis: { eta: pis.eta, label: pis.etaLabel } } };
      };

      // 第一班：E 必须进入真正停靠开门的AI，车内F接管所乘车，不能跳回旧车。
      const first = waitForFollowing('First following train', true);
      report.firstArrival = first.evidence;
      key('KeyE');
      expect(G.walk?.active && G.walk.inTrain?.aiRef === first.ai
        && G.walk.inTrain.trainRef === first.ai.train, 'E boards the actual open following train');
      report.onboardHud = hud(true);
      key('KeyX');
      expect(G.walk?.active && !G.walk.inTrain && G.walk.station === station, 'X alights from the real opened AI train');
      hud(true);
      key('KeyE');
      expect(G.walk.inTrain?.trainRef === first.ai.train, 'Reboarding selects the same arrived train');
      const ridden = remember(first.ai);
      key('KeyF');
      expect(live().some(ai => ai.train === original && String(ai.carNo) === originalNo), 'Former formation returns to AI without replacing its model');
      report.onboardTakeover = checkTakeover(ridden, 'Onboard F');
      expect(String(G.carNo) !== originalNo, 'Onboard F selects ridden service rather than former train');

      // 第二班：平台上F直接接管开门后车，检验持续接续而非一次性的伪造进站。
      walkOut('Leave the newly selected train');
      const second = waitForFollowing('Second following train', false);
      report.secondArrival = second.evidence;
      const arriving = remember(second.ai);
      key('KeyF');
      report.platformTakeover = checkTakeover(arriving, 'Platform F');
      expect(arriving.no !== ridden.no, 'Successive arrivals are distinct physical services');

      // 公开车队接管仍支持对向列车；保留实际速度/编组，验证输入到负里程运动。
      const reverse = live().find(ai => ai.dir === -1 && ai.v > 0.5 && ai.state === 'run'
        && ai.doorT < 0.1 && ai.gapToStop(ai.idx) > 500);
      expect(reverse, 'A genuine moving reverse-direction train is available');
      const reverseSaved = remember(reverse);
      expect(S.takeOverTrain(reverse), 'Public fleet takeover accepts a reverse train');
      S.advance(0);
      report.reverseTakeover = checkTakeover(reverseSaved, 'Reverse takeover');
      key('KeyP');
      for (let i = 0; i < 4; i++) key('KeyW');
      expect(G.notch === 4 && G.lever > 0 && !G.ato, 'W drives the selected reverse train manually');
      const start = { s: G.s, v: G.v };
      S.advance(2);
      const powered = { s: G.s, v: G.v };
      expect(G.s < start.s - 0.1 && G.v > start.v && S.train === reverseSaved.train && S.train.dir === -1,
        'Reverse traction actually decreases route distance while increasing speed', { start, powered });
      for (let i = 0; i < 11; i++) key('KeyS');
      expect(G.notch === -7 && G.lever < 0, 'S applies service braking through real input');
      S.advance(2);
      const braked = { s: G.s, v: G.v };
      expect(braked.s <= powered.s && braked.v < powered.v, 'Service braking slows the same reverse-direction train',
        { powered, braked });
      cameraInCab();
      report.reverseControls = { start, powered, braked, hud: hud(false) };

      // 本务从未移动，站外备车必须等泊位释放，随后以始发站为停车目标。
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      G.aiTakeoverDelay = 10;
      key('KeyF');
      const queued = G.nextTrainRef;
      expect(G.walk?.station === 0 && queued && queued.idx === 0 && queued.doorT === 0 && queued.gapToStop(0) > 18,
        'Origin platform advertises the actual reserve train outside the station');
      const queuedS = queued.s;
      S.advance(4);
      expect(close(queued.s, queuedS) && queued.v === 0 && queued.doorT === 0,
        'The occupied origin berth keeps the reserve train stopped with doors closed');
      let boardedAt = null;
      for (let elapsed = 5; elapsed <= 180; elapsed++) {
        const before = snapshot();
        S.advance(1);
        continuousFleet(before, 1, 'Origin service');
        expect(queued.idx === 0, 'The first following service must stop at its origin before heading to station two');
        if (S.findOpenTrainsAtStation(0).some(item => item.aiRef === queued)) {
          boardedAt = elapsed;
          break;
        }
      }
      expect(boardedAt != null && Math.abs(queued.gapToStop(0)) < 0.5 && queued.v < 0.05,
        'The reserve travels to the origin, stops, and opens its doors');
      key('KeyE');
      expect(G.walk?.inTrain?.trainRef === queued.train, 'A passenger can board that exact train at the origin');
      report.origin = { no: queued.carNo, boardingAfter: boardedAt, heldS: queuedS, arrivedS: queued.s, hud: hud(true) };
      expect(document.getElementById('hud').classList.contains('riding'), 'Passenger riding HUD enables PA subtitle class');
      const gap = queued.entryGap;
      expect(gap >= 3 && gap <= 4, 'The origin service keeps its off-peak release requirement while boarding', gap);
      S.audio.lastPa = null;
      S.advance(10);
      expect(queued.idx === 0 && queued.v === 0, 'The origin service waits when the leader is still too close');
      const waitTimer = document.getElementById('wbTimer')?.textContent.trim() || '';
      expect(waitTimer.includes('始发待发'), 'Passenger HUD explains origin release wait while stationary', waitTimer);
      expect(S.audio.lastPa === null, 'Remote former train does not announce onto a waiting passenger train', S.audio.lastPa);
      let departSec = 0;
      for (let elapsed = 0; queued.idx === 0 && elapsed < 720; elapsed++) {
        S.advance(1);
        departSec = elapsed + 1;
        if (queued.idx === 0 && queued.v === 0) {
          expect(S.audio.lastPa === null, 'Waiting origin passenger train stays silent while leader advances', { elapsed, lastPa: S.audio.lastPa });
        }
      }
      expect(queued.idx === 1 && queued.doorT === 0 && queued.entryGap == null, 'The origin service departs after doors lock and the station gap clears');
      expect(S.audio.lastPa === null, 'Ridden AI stays silent in first second after doors unlock before gaining speed', S.audio.lastPa);
      const sameTrackAhead = live().filter(ai => ai !== queued && ai.dir === 1 && ai.state !== 'turnback' && ai.s > queued.s);
      const closestHead = Math.min(G.s, ...sameTrackAhead.map(ai => ai.s));
      const actualGap = stations.findLastIndex(station => station.stopS <= closestHead + 0.05);
      expect(actualGap >= gap && actualGap <= 4, 'An actual departure respects the off-peak station spacing', { actualGap, gap });
      report.origin.departureGap = actualGap;

      // 乘车出站后再触发本列报站；驶离旧车 >420m 进站时车站模型不能被剔除。
      let sawNextPa = null, sawArrPa = null, st1Visible = null, st1DeltaOld = null;
      for (let elapsed = 0; elapsed < 240; elapsed++) {
        S.advance(1);
        const curPa = S.audio.lastPa;
        const moved0 = queued.s - stations[0].stopS;
        if (!sawNextPa && curPa && curPa.kind === 'next' && curPa.station === stations[1].zh) {
          sawNextPa = Object.assign({ atV: queued.v, atMoved: moved0 }, curPa);
          expect(sawNextPa.atV >= 3.5 && sawNextPa.atMoved >= 16,
            'Ridden AI triggers next-station PA only after leaving platform at speed', sawNextPa);
        }
        if (curPa && curPa.kind === 'arr' && curPa.station === stations[1].zh) sawArrPa = Object.assign({}, curPa);
        if (queued.state === 'dwell' && queued.idx === 1 && queued.doorT > 0.45) {
          S.clampWalk();
          S.snapCam();
          S.updateStationCulling();
          st1Visible = !!S.stationObjs[1]?.group?.visible;
          st1DeltaOld = Math.abs((S.stationObjs[1]?.s || 0) - G.s);
          break;
        }
      }
      expect(sawNextPa && sawArrPa, 'Ridden AI triggers its own next & arrival PA in sequence', { sawNextPa, sawArrPa });
      expect(st1Visible === true && st1DeltaOld > 420, 'Station entered aboard an AI train remains visible far from the old train',
        { st1Visible, st1DeltaOld, walkStation: G.walk?.station });
      report.ride = { departSec, sawNextPa, sawArrPa, st1Visible, st1DeltaOld };

      // 站内下车后不接收远程旧车报站，且 riding 类名清除。
      key('KeyX');
      expect(G.walk?.active && !G.walk.inTrain && !document.getElementById('hud').classList.contains('riding'),
        'Alighting onto platform clears riding state');
      S.audio.lastPa = null;
      S.advance(25);
      expect(S.audio.lastPa === null, 'Standing on platform stays free from remote former train PA', S.audio.lastPa);

      // 乘客乘坐AI至终点折返：反向发车调度必须让出泊位，不得令所乘车在 turnback 饿死。
      const termCand = live()
        .filter(ai => ai.state !== 'turnback' && ((ai.dir === 1 && ai.idx >= stations.length - 5) || (ai.dir === -1 && ai.idx <= 4)))
        .sort((a, b) => (a.dir > 0 ? stations.length - 1 - a.idx : a.idx) - (b.dir > 0 ? stations.length - 1 - b.idx : b.idx))[0];
      expect(termCand, 'A live terminal-bound AI train exists for turnback verification');
      const origDir = termCand.dir;
      const termIdx = origDir > 0 ? stations.length - 1 : 0;
      const fTerm = stations[termIdx].frame;
      G.walk.station = termIdx;
      G.walk.direction = origDir;
      G.walk.level = 'platform';
      G.walk.pos.copy(fTerm.pos).addScaledVector(fTerm.right, -3 * origDir).addScaledVector(fTerm.up, 2.76);
      let openedAtTerm = false;
      for (let t = 0; t < 480; t++) {
        S.advance(1);
        if (termCand.state === 'dwell' && termCand.idx === termIdx && termCand.doorT > 0.45 && termCand.dir === origDir) {
          openedAtTerm = true;
          break;
        }
      }
      expect(openedAtTerm, 'Selected terminal-bound AI train opens doors at terminal for boarding', { carNo: termCand.carNo, state: termCand.state, idx: termCand.idx });
      key('KeyE');
      expect(G.walk?.inTrain?.aiRef === termCand, 'Passenger E boards terminal AI train before turnback', { carNo: termCand.carNo, inTrainNo: G.walk?.inTrain?.aiRef?.carNo });
      let enteredTurnback = false, completedTurnback = false;
      for (let t = 0; t < 240; t++) {
        S.advance(1);
        if (termCand.state === 'turnback') enteredTurnback = true;
        expect(!termCand.dead && !termCand.retire, 'Terminal AI train with passenger aboard never retires');
        if (enteredTurnback && termCand.dir === -origDir && termCand.state === 'dwell' && termCand.idx === termIdx) {
          completedTurnback = true;
          break;
        }
      }
      expect(enteredTurnback && completedTurnback, 'Passenger-ridden AI completes terminal turnback without berth starvation',
        { carNo: termCand.carNo, enteredTurnback, completedTurnback, dir: termCand.dir, state: termCand.state, idx: termCand.idx });
      report.terminalTurnback = { carNo: termCand.carNo, origDir, newDir: termCand.dir, termIdx };
      return report;
    });
    assert.deepEqual(errors, [], 'No browser page errors');
    console.log(JSON.stringify({ passed: true, result, errors }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

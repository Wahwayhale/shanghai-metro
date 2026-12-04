/* ------------------------------------------------------------------
   用户反馈 6 项核心问题端到端回归（tests/regress_feedback.js）
   覆盖：
   1. 2026.12 票价查询弹窗、月满 90 元 9 折、简报全程票价、乘车出站自动扣费
   2. 16 号线大站车（full16 + express）07:00 发车、按运行图到站（±20 s）、巡航峰值 75–120 km/h、龙阳路→新场 15.5–19.5 min
   3. ATO 全程牵引 <= 100%（彻底消除 130% 加力模式与条幅溢出）
   4. 乘降 12 秒内完成且手动关门不误扣分
   5. 冲标 -1.8m 时桌面 #hudReverseBtn 与触屏 #touchCtx 退行授权按钮均可见可点并能退回开门
   6. 仿真倍速 1× / 2× / 4× 切换与手动临近车站自动降回 1×
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: launchArgs(),
    protocolTimeout: 240000,
    defaultViewport: { width: 1280, height: 720 }
  });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer);

    /* ---- 1. 主菜单 2026.12 票价查询弹窗与月累计满 90 元 9 折 ---- */
    const farePickerUi = await page.evaluate(() => {
      const S = window.__sim;
      S.fare.resetFareWallet();
      document.getElementById('fareQueryBtn').click();
      const modal = document.getElementById('fareModal');
      const setPair = (f, t) => {
        const fi = document.getElementById('fareFrom'), ti = document.getElementById('fareTo');
        fi.value = f; ti.value = t;
        fi.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const sugTest = (() => {
        const ti = document.getElementById('fareTo');
        ti.value = '浦东机场';
        ti.dispatchEvent(new Event('input', { bubbles: true }));
        const sugBox = document.getElementById('fareSuggest');
        const sugShown = !sugBox.classList.contains('hidden');
        const pvgSug = sugBox.querySelector('button[data-station="浦东1号2号航站楼"]');
        const hasPvgSug = !!pvgSug;
        if (pvgSug) pvgSug.click();
        return {
          sugShown,
          hasPvgSug,
          pickedVal: ti.value,
          sugClosedAfterPick: sugBox.classList.contains('hidden')
        };
      })();
      document.querySelector('#fareTargetGroup button[data-target="from"]').click();
      document.querySelector('#fareLineBar button[data-line="10号线"]').click();
      const hzBtn = document.querySelector('#fareStationGrid button[data-station="航中路"]');
      const hasHangzhonglu = !!hzBtn;
      if (hzBtn) hzBtn.click();
      const afterFromVal = document.getElementById('fareFrom').value;
      const autoToTarget = document.querySelector('#fareTargetGroup button[data-target="to"]').classList.contains('on');
      document.querySelector('#fareLineBar button[data-line="11号线"]').click();
      const jdbBtn = document.querySelector('#fareStationGrid button[data-station="嘉定北"]');
      const jdbTextBefore = jdbBtn ? jdbBtn.innerText.replace(/\s+/g, ' ').trim() : '';
      if (jdbBtn) jdbBtn.click();
      const afterToVal = document.getElementById('fareTo').value;
      const branchResultTxt = document.getElementById('fareResult').innerText;
      const buyBtnDisabled = document.getElementById('fareBuyTicketBtn').disabled;
      const buyBtnText = document.getElementById('fareBuyTicketBtn').textContent.trim();
      const modalRect = modal.querySelector('.modal').getBoundingClientRect();
      const panelRect = document.getElementById('farePanelSingle').getBoundingClientRect();
      const buyRect = document.getElementById('fareBuyTicketBtn').getBoundingClientRect();
      const closeRect = document.getElementById('fareClose').getBoundingClientRect();
      const resRect = document.getElementById('fareResult').getBoundingClientRect();
      const jdbRect = document.querySelector('#fareStationGrid button[data-station="嘉定北"]').getBoundingClientRect();
      const gridRect = document.getElementById('fareStationGrid').getBoundingClientRect();
      const buyVisibleInModal = buyRect.top >= modalRect.top && buyRect.bottom <= modalRect.bottom + 2 && buyRect.bottom <= panelRect.bottom + 2 && buyRect.bottom <= window.innerHeight;
      const closeVisibleInModal = closeRect.top >= modalRect.top && closeRect.bottom <= modalRect.bottom + 2 && closeRect.bottom <= window.innerHeight;
      const noCloseOverlap = closeRect.top >= panelRect.bottom - 1 && closeRect.top >= resRect.bottom - 1 && closeRect.top >= buyRect.bottom - 1;
      const jdbVisibleInGrid = jdbRect.top >= gridRect.top - 2 && jdbRect.bottom <= gridRect.bottom + 2;
      return {
        opened: !modal.classList.contains('hidden'),
        lineCount: document.querySelectorAll('#fareLineBar button[data-line]').length,
        hasHangzhonglu, afterFromVal, autoToTarget,
        jdbTextBefore, afterToVal, branchResultTxt,
        buyBtnDisabled, buyBtnText, sugTest,
        buyVisibleInModal, closeVisibleInModal, noCloseOverlap, jdbVisibleInGrid, setPairReady: typeof setPair === 'function'
      };
    });
    await sleep(100);
    await page.screenshot({ path: path.join(__dirname, 'shots', 'fare_picker_verify.png') });
    const fareUi = await page.evaluate(() => {
      const S = window.__sim;
      const setPair = (f, t) => {
        const fi = document.getElementById('fareFrom'), ti = document.getElementById('fareTo');
        fi.value = f; ti.value = t;
        fi.dispatchEvent(new Event('input', { bubbles: true }));
      };
      setPair('人民广场', '陆家嘴');
      const cityTxt = document.getElementById('fareResult').innerText;
      setPair('虹桥2号航站楼', '浦东1号2号航站楼');
      const subTxt = document.getElementById('fareResult').innerText;
      setPair('龙阳路', '滴水湖');
      const l16Txt = document.getElementById('fareResult').innerText;
      /* 模拟刷卡 9 次达 >=90 元后验证 9 折 */
      for (let i = 0; i < 10; i++) document.getElementById('fareChargeBtn').click();
      const walAfter = S.fare.loadFareWallet();
      const discTxt = document.getElementById('fareResult').innerText;
      document.getElementById('fareClose').click();
      S.fare.resetFareWallet();
      return {
        closed: document.getElementById('fareModal').classList.contains('hidden'),
        cityTxt, subTxt, l16Txt, discTxt,
        walSpent: walAfter.spent
      };
    });
    assert.equal(farePickerUi.opened, true);
    assert.equal(fareUi.closed, true);
    assert.equal(farePickerUi.lineCount, 21);
    assert.equal(farePickerUi.hasHangzhonglu, true);
    assert.equal(farePickerUi.afterFromVal, '航中路');
    assert.equal(farePickerUi.autoToTarget, true);
    assert.match(farePickerUi.jdbTextBefore, /¥\d+/);
    assert.equal(farePickerUi.afterToVal, '嘉定北');
    assert.match(farePickerUi.branchResultTxt, /航中路 → 嘉定北/);
    assert.equal(farePickerUi.buyBtnDisabled, false);
    assert.match(farePickerUi.buyBtnText, /¥/);
    assert.equal(farePickerUi.buyVisibleInModal, true, '购买单程票按钮必须在弹窗视口内可见');
    assert.equal(farePickerUi.closeVisibleInModal, true, '关闭按钮必须在弹窗视口内直接可见');
    assert.equal(farePickerUi.noCloseOverlap, true, '底部关闭按钮不得遮挡结果与购买按钮');
    assert.equal(farePickerUi.jdbVisibleInGrid, true, '选中的嘉定北站应自动滚动进网格视口');
    assert.equal(farePickerUi.sugTest.sugShown, true);
    assert.equal(farePickerUi.sugTest.hasPvgSug, true);
    assert.equal(farePickerUi.sugTest.pickedVal, '浦东1号2号航站楼');
    assert.equal(farePickerUi.sugTest.sugClosedAfterPick, true);
    assert.match(fareUi.subTxt, /¥26/);
    assert.match(fareUi.l16Txt, /¥(9|10|11)/);
    assert.ok(fareUi.walSpent >= 90, 'expected monthly spent >= 90');
    assert.match(fareUi.discTxt, /9折优惠/);

    /* ---- 2. 16 号线大站车 07:00 发车、高速巡航、龙阳路→新场 ~18 分钟、ATO <= 100% ---- */
    await page.evaluate(() => {
      localStorage.setItem('sm_onboarded', '1');
      const idx = window.__sim.routes.findIndex(r => r.id === 'full16');
      document.querySelectorAll('.route-card')[idx].click();
      document.getElementById('startBtn').click();
      document.querySelector('#brServiceGroup button[data-v="express"]').click();
    });
    await sleep(200);
    const briefInfo = await page.evaluate(() => ({
      depart: document.getElementById('brDepart').textContent.trim(),
      fare: document.getElementById('brFare').textContent.trim(),
      sub: document.getElementById('brSub').textContent.trim()
    }));
    assert.equal(briefInfo.depart, '07:00:00');
    assert.match(briefInfo.fare, /2026\.12/);
    assert.match(briefInfo.sub, /大站车/);

    await page.evaluate(() => document.getElementById('brGo').click());
    await page.waitForFunction(() => window.__sim && window.__sim.G.mode === 'driving', { timeout: 120000 });

    const expressRun = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      Math.random = () => 1;
      G.autoQuality = false;

      const t0 = S.path.startSec;
      G.clock = t0 - 30;
      S.toggleATO(true);
      let maxLever = 0, maxHudPct = 0, vMax = 0;
      let arrivedXcClock = null;
      for (let i = 0; i < 1600; i++) {
        S.advance(1);
        maxLever = Math.max(maxLever, G.lever);
        vMax = Math.max(vMax, G.v * 3.6);
        const m = (document.getElementById('hudLeverTxt')?.textContent || '').match(/牵引\s*(\d+)%/);
        if (m) maxHudPct = Math.max(maxHudPct, Number(m[1]));
        const xc = G.results.find(r => r.zh === '新场');
        if (xc) { arrivedXcClock = xc.arrClock; break; }
      }
      return {
        t0,
        arrivedXcClock,
        travelMin: arrivedXcClock != null ? +((arrivedXcClock - t0) / 60).toFixed(2) : null,
        maxLever: +maxLever.toFixed(4),
        maxHudPct,
        vMax: +vMax.toFixed(1),
        arrDelays: G.results.map(r => r.arrDelay != null ? +r.arrDelay.toFixed(1) : null),
        stops: G.results.map(r => r.zh)
      };
    });
    assert.ok(expressRun.travelMin != null && expressRun.travelMin >= 15.5 && expressRun.travelMin <= 19.5,
      `龙阳路→新场耗时异常: ${JSON.stringify(expressRun)}`);
    /* L061：大站车运行图改由用户运营表生成（龙阳路 07:00 发、罗山路 07:06 发、新场 07:18 发、滴水湖 07:46 到），
       ATO 按图反解巡航速度，峰值由表定区间时分决定，不再是 L029 旧运行图（15.83 min / 100.7 km/h）的数值。
       判据改为「按图运行」：各停站到站偏差在 ±20 s 内，巡航峰值落在 75–120 km/h（仍明显高于普通车约 55 km/h，且不超线路 120 km/h）。 */
    assert.ok(expressRun.vMax >= 75 && expressRun.vMax <= 120,
      `16号线大站车巡航速度不在表定窗口内: ${expressRun.vMax}`);
    assert.ok(expressRun.arrDelays.length >= 2 && expressRun.arrDelays.every(d => d != null && Math.abs(d) <= 20),
      `16号线大站车未按运行图到站: ${JSON.stringify(expressRun.arrDelays)}`);
    assert.ok(expressRun.maxLever <= 1.0001 && expressRun.maxHudPct <= 100,
      `ATO 出现超 100% 牵引: ${JSON.stringify(expressRun)}`);

    /* ---- 3. 乘降完成窗口与关门不误扣分 + 步行乘车出站自动扣费 ---- */
    const crowdAndFare = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      if (S.G.ato) S.toggleATO(false);
      S.openDoors('L');
      const penBefore = G.penalties;
      for (let i = 0; i < 13; i++) S.advance(1);
      const csAfter13s = G.crowdStatus ? { ...G.crowdStatus } : null;
      S.closeDoors();
      const penAfterClose = G.penalties;

      /* 重新开门并测试乘客进出站扣费 */
      S.openDoors('L');
      S.advance(2);
      const originIdx = G.targetIdx;
      const originZh = S.path.stations[originIdx].zh;
      S.fare.resetFareWallet();
      G.walk = {
        active: true, station: originIdx, direction: 1,
        pos: S.path.stations[originIdx].frame.pos.clone(),
        yaw: 0, pitch: 0, tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null
      };
      S.enterTrainCar(S.train, 0, 0);
      const tripStarted = G.fareTrip ? { ...G.fareTrip } : null;
      /* 切到前面一站停稳下车 */
      const nextIdx = originIdx > 0 ? 0 : 2;
      const stNext = S.path.stations[nextIdx];
      G.targetIdx = nextIdx;
      G.s = S.playerStopPos(stNext);
      G.v = 0; G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 1;
      S.advance(0.1);
      S.alightPassengerTrain();
      const wal = S.fare.loadFareWallet();
      G.walk = null;
      return {
        csAfter13s,
        penDelta: penAfterClose - penBefore,
        originZh,
        tripStarted,
        tripCleared: G.fareTrip === null,
        tripsCount: wal.trips.length,
        chargedFare: wal.trips[0] ? wal.trips[0].fare : 0
      };
    });
    assert.equal(crowdAndFare.penDelta, 0, '开门 13s 后手动关门不应扣分');
    if (crowdAndFare.csAfter13s) {
      assert.equal(crowdAndFare.csAfter13s.done, true, '13s 后乘降应已完成');
    }
    assert.ok(crowdAndFare.tripStarted && crowdAndFare.tripStarted.originZh === crowdAndFare.originZh);
    assert.equal(crowdAndFare.tripCleared, true);
    assert.ok(crowdAndFare.tripsCount >= 1 && crowdAndFare.chargedFare >= 3);

    /* ---- 4. 倍速系统 1×/2×/4× 与手动近站回落 1× ---- */
    const speedPre = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      if (G.ato) S.toggleATO(false);
      document.getElementById('hudSpeedToggle').click();
      const t2 = G.timeScale, lbl2 = document.getElementById('hudSpeedToggle').textContent;
      document.getElementById('hudSpeedToggle').click();
      const t4 = G.timeScale, lbl4 = document.getElementById('hudSpeedToggle').textContent;
      /* 放到下一站前 180m 触发真实主循环近站自动回 1× */
      const nextIdx = 8;
      const st8 = S.path.stations[nextIdx];
      G.targetIdx = nextIdx;
      G.eb = false; G.atpEbi = false; G.atpSbi = false; G.atpSbiLatch = false; G.atpBrake = false;
      G.stopState = 'run'; G.doorsOpen = false; G.doorT = 0; G.v = 3.5;
      G.s = S.playerStopPos(st8) - 210;
      delete G.announced['tsDrop_' + nextIdx];
      return { t2, lbl2, t4, lbl4 };
    });
    await page.waitForFunction(() => window.__sim && window.__sim.G.timeScale === 1, { timeout: 10000 });
    const speedCheck = await page.evaluate((pre) => {
      const S = window.__sim, G = S.G;
      const droppedTo = G.timeScale;
      S.setTimeScale(1, true);
      return { ...pre, droppedTo };
    }, speedPre);
    assert.equal(speedCheck.t2, 2);
    assert.equal(speedCheck.lbl2, '2×');
    assert.equal(speedCheck.t4, 4);
    assert.equal(speedCheck.lbl4, '4×');
    assert.equal(speedCheck.droppedTo, 1);

    /* ---- 5. 冲标 -1.8m 时桌面与触屏退行授权（B）全链路 ---- */
    const revCheck = await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      Math.random = () => 1;
      S.setTouchMode(false);
      if (G.ato) S.toggleATO(false);
      const st = S.path.stations[8];
      G.targetIdx = 8;
      delete G.announced['over_8'];
      G.eb = false; G.atpEbi = false; G.atpSbi = false; G.atpSbiLatch = false; G.atpBrake = false;
      G.doorsOpen = false; G.doorT = 0; G.reverseAuth = false; G.stopState = 'run';
      G.s = S.playerStopPos(st) + 1.8; // dir=+1 时过标 1.8m (dist = -1.8)
      G.v = 0.01;
      G.lever = 0; G.notch = 0;
      S.advance(0.15);
      const desktopBtn = document.getElementById('hudReverseBtn');
      const desktopVisible = !!desktopBtn && !desktopBtn.classList.contains('hidden');
      desktopBtn.click();
      const desktopAuth = G.reverseAuth;
      const desktopMode = G.controlMode;
      const desktopLim = G.vPermitted;

      /* 推小牵引倒车并在距标约 0.9m 时施闸停准 ±0.5m 内 */
      S.setLever(0.25);
      for (let i = 0; i < 80; i++) {
        S.advance(0.1);
        const d = S.stationDist();
        if (d > -0.9) { S.setLever(-1); break; }
      }
      for (let i = 0; i < 20; i++) S.advance(0.1);
      const reversedDist = +S.stationDist().toFixed(2);
      const doorEnableAfterRev = G.doorEnable;

      /* 验证触屏模式 #touchCtx 是否显示授权退行 */
      S.setTouchMode(true);
      G.reverseAuth = false; G.stopState = 'run';
      G.s = S.playerStopPos(st) + 1.8;
      G.v = 0.01; G.lever = 0; G.notch = 0;
      S.advance(0.15);
      const touchCtxBtn = document.querySelector('#touchCtx button[data-tctx="reverse"]');
      const touchBtnText = touchCtxBtn ? touchCtxBtn.textContent.trim() : '';
      if (touchCtxBtn) touchCtxBtn.click();
      const touchAuth = G.reverseAuth;
      return {
        desktopVisible, desktopAuth, desktopMode, desktopLim,
        reversedDist, doorEnableAfterRev,
        touchBtnText, touchAuth
      };
    });
    assert.equal(revCheck.desktopVisible, true, '桌面态冲标应显示可点击退行按钮');
    assert.equal(revCheck.desktopAuth, true);
    assert.equal(revCheck.desktopMode, 'RM');
    assert.equal(revCheck.desktopLim, 5);
    assert.ok(Math.abs(revCheck.reversedDist) <= 0.5, `退行后停位偏差超标: ${revCheck.reversedDist}`);
    assert.equal(revCheck.doorEnableAfterRev, true);
    assert.match(revCheck.touchBtnText, /授权退行/);
    assert.equal(revCheck.touchAuth, true);

    /* ---- 6. 开车挣工资 → 购买单程票/月票 → 站厅 TVM 与乘客月票/单程票出站核销闭环 ---- */
    const econCheck = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      S.setTouchMode(false);
      S.fare.resetFareWallet();
      G.playMode = 'single';
      G.dutyTrackExplicit = 'standard_duty';
      G.dutyPaid = false;
      G.mode = 'driving';
      G.driveTime = 180;
      G.atoTime = 0;
      G.penalties = 0;
      G.results = [
        { idx: 0, zh: S.path.stations[0].zh, stopScore: 100, punc: 100, err: 0 },
        { idx: 4, zh: S.path.stations[4].zh, stopScore: 98, punc: 96, err: 0.08 },
        { idx: 8, zh: S.path.stations[8].zh, stopScore: 96, punc: 95, err: -0.12 }
      ];
      S.finishService();
      const bal1 = S.fare.loadFareWallet().balance;
      const payTxt = document.getElementById('resPay').innerText;
      /* 重复调 finishService 不应重复发薪 */
      S.finishService();
      const bal1Repeat = S.fare.loadFareWallet().balance;

      /* 在售票中心购买单程票与地铁月票 */
      S.fare.openFareModal({ from: '人民广场', to: '陆家嘴', tab: 'single' });
      document.getElementById('fareBuyTicketBtn').click();
      const afterTicketWal = S.fare.loadFareWallet();

      /* 再补充一趟较大值乘薪酬，确保余额足够购买 ¥220 月票 */
      S.fare.creditDriverPay({ eligible: true, total: 220 }, { label: '长交路值乘薪酬' });
      document.querySelector('#fareTabs button[data-tab="passes"]').click();
      const monthBtn = document.querySelector('#farePassGrid button[data-buy-pass="month_metro"]');
      if (monthBtn) monthBtn.click();
      const afterPassWal = S.fare.loadFareWallet();
      S.fare.closeFareModal();

      /* 检查站台/乘车 HUD #wbFare 打开售票中心与 Escape 关闭 */
      const tvmStation = 0;
      G.mode = 'driving';
      G.results = [];
      G.walk = {
        active: true, station: tvmStation, direction: 1,
        pos: S.path.stations[tvmStation].frame.pos.clone(),
        yaw: 0, pitch: 0, tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null
      };
      S.advance(0.05);
      const wbBtn = document.getElementById('wbFare');
      const wbVisible = !!wbBtn && !wbBtn.hidden;
      const wbTxt = wbBtn ? wbBtn.textContent : '';
      if (wbBtn) wbBtn.click();
      const modalOpenedFromWalk = !document.getElementById('fareModal').classList.contains('hidden');
      const modalFromSt = document.getElementById('fareFrom').value;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
      const modalClosedByEsc = document.getElementById('fareModal').classList.contains('hidden');

      /* 乘客持月票出站核销 ¥0 */
      S.enterTrainCar(S.train, 0, 0);
      const nextStIdx = tvmStation > 0 ? 0 : 2;
      G.targetIdx = nextStIdx;
      G.s = S.playerStopPos(S.path.stations[nextStIdx]);
      G.v = 0; G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 1;
      S.advance(0.1);
      S.alightPassengerTrain();
      const walPassRide = S.fare.loadFareWallet();

      /* 有钱未买票必须被拦在车厢外，买票后放行；没钱免除记负 + 上限 100 拦阻 + 开车抵消 */
      S.fare.resetFareWallet();
      S.fare.creditDriverPay({ eligible: true, total: 30 }, { label: '检票测试薪酬' });
      G.targetIdx = 0;
      G.s = S.playerStopPos(S.path.stations[0]);
      G.v = 0; G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 1;
      G.walk.station = 0; G.walk.inTrain = null; G.fareTrip = null;
      const blockedNoTicket = S.enterTrainCar(S.train, 0, 0);
      const blockedInTrain = G.walk.inTrain;
      const noticeTxt = document.getElementById('fareGateNotice').textContent;
      /* 弹窗已自动打开，直接买从龙阳路→新场的单程票后再上车 */
      document.getElementById('fareFrom').value = '龙阳路';
      document.getElementById('fareTo').value = '新场';
      document.getElementById('fareFrom').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('fareBuyTicketBtn').click();
      S.fare.closeFareModal();
      const enteredWithTicket = S.enterTrainCar(S.train, 0, 0);

      /* 清空钱包测 0 元免除记负、-100 拦截、以及开车抵消负余额 */
      G.walk.inTrain = null; G.fareTrip = null;
      S.fare.resetFareWallet();
      const enteredWaived = S.enterTrainCar(S.train, 0, 0);
      const waivedFlag = !!(G.fareTrip && G.fareTrip.waived);
      G.targetIdx = 2; G.s = S.playerStopPos(S.path.stations[2]); G.v = 0; G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 1;
      S.alightPassengerTrain();
      const debtBalAfterWaived = S.fare.loadFareWallet().balance;

      /* 模拟欠满 -100 上限禁止上车，开车领薪后自动抵消欠款 */
      const wCap = S.fare.loadFareWallet();
      wCap.balance = -100;
      S.fare.saveFareWallet(wCap);
      G.walk.inTrain = null; G.fareTrip = null; G.walk.station = 0;
      const blockedAtCap = S.enterTrainCar(S.train, 0, 0);
      S.fare.closeFareModal();
      G.walk = null;
      G.dutyPaid = false;
      G.mode = 'driving';
      G.results = [
        { idx: 0, zh: S.path.stations[0].zh, stopScore: 100, punc: 100, err: 0 },
        { idx: 4, zh: S.path.stations[4].zh, stopScore: 98, punc: 96, err: 0.05 },
        { idx: 8, zh: S.path.stations[8].zh, stopScore: 96, punc: 95, err: -0.05 }
      ];
      S.finishService();
      const balAfterOffset = S.fare.loadFareWallet().balance;
      const offsetPayTxt = document.getElementById('resPay').innerText;

      S.fare.resetFareWallet();
      return {
        bal1, bal1Repeat, payTxt,
        ticketsAfterBuy: afterTicketWal.tickets.length,
        balAfterTicket: afterTicketWal.balance,
        passBought: S.fare.getActivePasses(afterPassWal).some(p => p.id === 'month_metro'),
        wbVisible, wbTxt, modalOpenedFromWalk, modalFromSt, modalClosedByEsc,
        passRideFare: walPassRide.trips[0] ? walPassRide.trips[0].fare : -1,
        passRideMethod: walPassRide.trips[0] ? walPassRide.trips[0].payMethod : '',
        passRideBalance: walPassRide.balance,
        passRideBalanceBefore: afterPassWal.balance,
        blockedNoTicket, blockedInTrain, noticeTxt, enteredWithTicket,
        enteredWaived, waivedFlag, debtBalAfterWaived, blockedAtCap, balAfterOffset, offsetPayTxt
      };
    });
    assert.ok(econCheck.bal1 > 50, `驾驶完成后余额应大幅增加: ${econCheck.bal1}`);
    assert.equal(econCheck.bal1, econCheck.bal1Repeat, '重复 finishService 不应重复发放薪酬');
    assert.match(econCheck.payTxt, /\+¥/);
    assert.equal(econCheck.ticketsAfterBuy, 1);
    assert.equal(econCheck.balAfterTicket, +(econCheck.bal1 - 3).toFixed(2));
    assert.equal(econCheck.passBought, true, '应能使用薪酬余额购买地铁月票');
    assert.equal(econCheck.wbVisible, true, '步行态 #wbFare 购票入口应常驻可见');
    assert.equal(econCheck.modalOpenedFromWalk, true, '点击 #wbFare 应打开售票中心');
    assert.equal(econCheck.modalFromSt, '龙阳路');
    assert.equal(econCheck.modalClosedByEsc, true, 'Escape 应关闭售票中心');
    assert.equal(econCheck.passRideMethod, 'pass');
    assert.equal(econCheck.passRideFare, 0);
    assert.equal(econCheck.passRideBalance, econCheck.passRideBalanceBefore, '持月票乘车出站不应扣减现金余额');
    assert.equal(econCheck.blockedNoTicket, false, '钱包有钱未买票时必须拦截上车');
    assert.equal(econCheck.blockedInTrain, null);
    assert.match(econCheck.noticeTxt, /必须先买票/);
    assert.equal(econCheck.enteredWithTicket, true, '买单程票后应成功进入车厢');
    assert.equal(econCheck.enteredWaived, true, '钱包没钱应允许免除提前购票上车');
    assert.equal(econCheck.waivedFlag, true);
    assert.ok(econCheck.debtBalAfterWaived < 0, `免除上车下车后应记负余额: ${econCheck.debtBalAfterWaived}`);
    assert.equal(econCheck.blockedAtCap, false, '欠费达 ¥100 上限后禁止免票进车厢');
    assert.ok(econCheck.balAfterOffset > 0, `从 -100 开车挣钱抵消后余额应转正: ${econCheck.balAfterOffset}`);
    assert.match(econCheck.offsetPayTxt, /抵消全部欠款/);

    /* ---- 7. 小程序宿主存储与云存档桥接 + 存档码导入导出 & 16KB 压缩 ---- */
    const hostSaveCheck = await page.evaluate(() => {
      const S = window.__sim;
      let dirtyCount = 0;
      let lastKind = '';
      let copiedTxt = '';
      localStorage.removeItem('sm_career');
      S.fare.resetFareWallet();
      window.__METRO_HOST_STORAGE__ = {
        isMiniapp: true,
        markDirty(k) { dirtyCount++; lastKind = k; },
        copyText(t) { copiedTxt = t; return Promise.resolve(true); },
        syncNow() { return Promise.resolve({ hostOk: true, cloudOk: true, cloudStatus: 'ready' }); },
        getStatus() { return { hostStorage: 'ready', cloudStatus: 'ready', syncing: false }; }
      };
      const extRes = S.applyExternalSaveSnapshot({
        v: 1,
        updatedAt: Date.now(),
        routes: { full1: { score: 97, grade: 'S' } },
        settings: { voice: 'on', diff: 'hard' },
        fareWallet: {
          month: '2026-12', balance: -28.5, totalEarned: 60, totalSpent: 88.5, dutyCount: 1,
          passes: [], tickets: [{ uid: 'tk_sync_1', from: '人民广场', to: '徐家汇', km: 5, price: 4, purchasedAt: 1 }], incomeLog: []
        }
      }, null);
      const dirtyDuringHydrate = dirtyCount;
      /* 导出存档触发 dirty + 打开存档码弹窗 */
      document.getElementById('saveExport').click();
      const exportModalOpen = !document.getElementById('saveCodeModal').classList.contains('hidden');
      const syncPillTxt = document.getElementById('saveSyncStatus').textContent;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
      const exportModalClosed = document.getElementById('saveCodeModal').classList.contains('hidden');

      /* 构造 40 张单程票测试 15200 字节上限压缩 */
      const wal = S.fare.loadFareWallet();
      for (let i = 0; i < 40; i++) {
        wal.tickets.push({ uid: 'tk_big_' + i, from: '龙阳路', to: '滴水湖', km: 52, price: 11, purchasedAt: i });
        wal.incomeLog.push({ type: 'earn', amount: 50, label: '长交路测试日志' + i, detail: '详细描述信息'.repeat(6), at: i });
      }
      S.fare.saveFareWallet(wal);
      const compactJson = S.buildCompactSavePayload({ maxBytes: 15200 });
      const compactBytes = new TextEncoder().encode(compactJson).length;

      /* 打开导入窗口通过存档码合并另一条线路成绩 */
      document.getElementById('saveImport').click();
      document.getElementById('saveCodeText').value = JSON.stringify({
        v: 1,
        routes: { full4: { score: 94, grade: 'S' } }
      });
      document.getElementById('saveCodeApply').click();
      const careerAfterImport = S.loadCareer();
      delete window.__METRO_HOST_STORAGE__;
      localStorage.removeItem('sm_career');
      S.fare.resetFareWallet();
      return {
        extRes,
        dirtyDuringHydrate,
        dirtyAfterEdits: dirtyCount,
        lastKind,
        exportModalOpen,
        exportModalClosed,
        syncPillTxt,
        copiedLen: copiedTxt.length,
        compactBytes,
        hasFull1: !!(careerAfterImport.full1 && careerAfterImport.full1.score === 97),
        hasFull4: !!(careerAfterImport.full4 && careerAfterImport.full4.score === 94)
      };
    });
    assert.equal(hostSaveCheck.extRes.changed, true);
    assert.equal(hostSaveCheck.dirtyDuringHydrate, 0, '水合合并外部存档期间不应反向触发 dirty 死循环');
    assert.ok(hostSaveCheck.dirtyAfterEdits > 0 && hostSaveCheck.lastKind === 'profile');
    assert.equal(hostSaveCheck.exportModalOpen, true);
    assert.equal(hostSaveCheck.exportModalClosed, true);
    assert.match(hostSaveCheck.syncPillTxt, /云存档已开启/);
    assert.ok(hostSaveCheck.copiedLen > 20);
    assert.ok(hostSaveCheck.compactBytes <= 15200, `云端载荷超限: ${hostSaveCheck.compactBytes}`);
    assert.equal(hostSaveCheck.hasFull1, true);
    assert.equal(hostSaveCheck.hasFull4, true);

    /* ---- 8. 每日签到 ¥10（主菜单按钮 + 售票中心按钮 + 防重领 + 负余额抵消） ---- */
    const checkInCheck = await page.evaluate(() => {
      const S = window.__sim;
      S.fare.resetFareWallet();
      S.fare.refreshWalletUi();
      const menuBtn = document.getElementById('dailyCheckInBtn');
      const modalBtn = document.getElementById('fareCheckInBtn');
      const fareBtn = document.getElementById('fareQueryBtn');
      const beforeTxt = menuBtn ? menuBtn.textContent : '';
      const beforeBal = S.fare.loadFareWallet().balance;
      if (menuBtn) menuBtn.click();
      const afterFirstTxt = menuBtn ? menuBtn.textContent : '';
      const afterFirstBal = S.fare.loadFareWallet().balance;
      const fareBtnTxt = fareBtn ? fareBtn.textContent : '';
      if (menuBtn) menuBtn.click();
      const afterDupBal = S.fare.loadFareWallet().balance;

      S.fare.openFareModal({ tab: 'wallet' });
      const modalBtnTxt = modalBtn ? modalBtn.textContent : '';
      const logTxt = document.getElementById('fareWalletDetail') ? document.getElementById('fareWalletDetail').innerText : '';
      S.fare.closeFareModal();

      /* 模拟 -100 欠款未签到态，从售票中心点击签到直接抵消 10 元 */
      S.fare.resetFareWallet();
      const wDebt = S.fare.loadFareWallet();
      wDebt.balance = -100;
      S.fare.saveFareWallet(wDebt);
      S.fare.openFareModal({ tab: 'single' });
      if (modalBtn) modalBtn.click();
      const afterDebtBal = S.fare.loadFareWallet().balance;
      const modalBalTxt = document.getElementById('fareBalVal') ? document.getElementById('fareBalVal').textContent : '';
      S.fare.closeFareModal();
      S.fare.resetFareWallet();
      S.fare.refreshWalletUi();

      return {
        beforeTxt,
        beforeBal,
        afterFirstTxt,
        afterFirstBal,
        fareBtnTxt,
        afterDupBal,
        modalBtnTxt,
        hasCheckInLog: /每日签到奖励/.test(logTxt),
        afterDebtBal,
        modalBalTxt
      };
    });
    assert.match(checkInCheck.beforeTxt, /每日签到 \+¥10/);
    assert.equal(checkInCheck.beforeBal, 0);
    assert.match(checkInCheck.afterFirstTxt, /今日已签/);
    assert.equal(checkInCheck.afterFirstBal, 10);
    assert.match(checkInCheck.fareBtnTxt, /¥10\.0/);
    assert.equal(checkInCheck.afterDupBal, 10, '同一天重复点击签到不得重复入账');
    assert.match(checkInCheck.modalBtnTxt, /今日已签/);
    assert.equal(checkInCheck.hasCheckInLog, true, '我的票夹流水应记录每日签到奖励');
    assert.equal(checkInCheck.afterDebtBal, -90, '欠费 -100 时签到 +10 应自动抵消为 -90');
    assert.match(checkInCheck.modalBalTxt, /-¥90\.0/);

    /* ---- 9. 地下与高架全站台/站厅 3D 自助售票机渲染与站台 E 键交互 + 视觉截图 ---- */
    const tvm3dCheck = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      const countTvmMeshes = (idx) => {
        const so = S.stationObjs ? S.stationObjs[idx] : null;
        if (!so || !so.group) return { meshes: 0, instances: 0, platformAnchors: 0, concourseAnchors: 0, minClear: 0, liftDoorBlock: 99 };
        const p2 = S.shmetro && S.shmetro.inspect ? S.shmetro.inspect(so) : null;
        const selected = p2 && p2.tvm.status === 'assembled' ? p2.tvm.sourceAssetId : null;
        const sourceAsset = selected && S.shmetro.data.assets[selected];
        let meshes = 0, instances = 0, validBatches = true;
        so.group.traverse(o => {
          const actualTvm = o && o.isInstancedMesh && o.userData && (selected ? o.userData.shmetroAssetId === selected : o.userData.facility === 'tvm');
          if (actualTvm) {
            meshes++; instances += o.count || 0;
            validBatches = validBatches && !!(o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count > 0 && o.material && o.count === so.nav.tvms.length);
          }
        });
        const nav = so.nav || {};
        const tvms = nav.tvms || [];
        const platPts = (nav.escalators || []).map(e => ({ x: e.x, z: e.z }));
        if (nav.lift) platPts.push({ x: nav.lift.x, z: nav.lift.z });
        const concPts = (nav.escalators || []).filter(e => e.to).map(e => ({ x: e.to.x, z: e.to.z }));
        if (nav.lift && nav.lift.to) concPts.push({ x: nav.lift.to.x, z: nav.lift.to.z });
        let minClear = Infinity;
        let liftDoorBlock = 0;
        for (const t of tvms) {
          const pts = t.level === 'concourse' ? concPts : platPts;
          for (const p of pts) {
            const d = Math.hypot(t.x - p.x, t.z - p.z);
            if (d < minClear) minClear = d;
          }
          if (t.level === 'platform' && Math.abs(t.x) < 1.5 && t.z > 1.2 && t.z < 7) liftDoorBlock++;
        }
        if (!Number.isFinite(minClear)) minClear = 99;
        return {
          zh: S.path.stations[idx] ? S.path.stations[idx].zh : '',
          underground: !!(S.path.stations[idx] && S.path.stations[idx].y < -2),
          meshes,
          instances, validBatches,
          p2: p2 ? { status: p2.tvm.status, reason: p2.tvm.fallbackReason, sourceAssetId: selected, expectedBatches: sourceAsset ? sourceAsset.batches.length : 0, anchorCount: tvms.length } : null,
          platformAnchors: tvms.filter(t => t.level === 'platform').length,
          concourseAnchors: tvms.filter(t => t.level === 'concourse').length,
          minClear: +minClear.toFixed(2),
          liftDoorBlock
        };
      };
      const ugIdx = S.path.stations.findIndex(st => st.y < -2);
      const elIdx = S.path.stations.findIndex(st => st.y >= -2);
      const ugStats = ugIdx >= 0 ? countTvmMeshes(ugIdx) : null;
      const elStats = elIdx >= 0 ? countTvmMeshes(elIdx) : null;

      /* 在首座地下站站在第 1 台站台自助售票机前（避开 z=56 立柱），关闭先前弹窗并恢复 #hud，验证 prompt 与按 E 打开售票中心 */
      document.getElementById('results').classList.add('hidden');
      document.getElementById('menu').classList.add('hidden');
      document.getElementById('hud').classList.add('on');
      document.getElementById('toastArea').innerHTML = '';
      const testIdx = ugIdx >= 0 ? ugIdx : 0;
      const st = S.path.stations[testIdx], f = st.frame;
      const so = S.stationObjs[testIdx];
      so.group.visible = true;
      G.s = S.playerStopPos(st);
      const pTvm = (so.nav.tvms || []).find(t => t.level === 'platform');
      G.mode = 'driving';
      G.results = [];
      G.freeCam = null;
      const localEye = { x: pTvm.x + 0.35, y: pTvm.y + 1.60, z: pTvm.z + (pTvm.z >= 0 ? 2.15 : -2.15) };
      const worldPos = f.pos.clone()
        .addScaledVector(f.right, localEye.x)
        .addScaledVector(f.up, localEye.y)
        .addScaledVector(f.tan, localEye.z);
      const targetWorld = f.pos.clone()
        .addScaledVector(f.right, pTvm.x)
        .addScaledVector(f.up, pTvm.y + 1.15)
        .addScaledVector(f.tan, pTvm.z);
      const lookVec = targetWorld.clone().sub(worldPos);
      const yaw = Math.atan2(-lookVec.x, -lookVec.z);
      const horiz = Math.hypot(lookVec.x, lookVec.z);
      const pitch = Math.atan2(lookVec.y, horiz);
      G.walk = {
        active: true, station: testIdx, direction: 1,
        pos: worldPos, yaw, pitch,
        tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null
      };
      S.clampWalk();
      S.advance(0.05);
      S.snapCam();
      const promptAfterStand = G.walk.prompt ? { ...G.walk.prompt } : null;
      const hudActionVisible = document.getElementById('hudAction').classList.contains('on');
      const hudActionText = document.getElementById('hudActionText').textContent;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
      const modalOpenByE = !document.getElementById('fareModal').classList.contains('hidden');
      S.fare.closeFareModal();
      S.clampWalk();
      S.advance(0.02);
      S.snapCam();
      if (S.renderer && S.scene && S.camera) S.renderer.render(S.scene, S.camera);
      return { ugStats, elStats, promptAfterStand, hudActionVisible, hudActionText, modalOpenByE };
    });
    await sleep(120);
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
    await page.screenshot({ path: path.join(__dirname, 'shots', 'tvm_platform_verify.png') });

    /* 检查高架站站厅/天桥抵达口视野清晰、售票机靠墙不挡路 + solids 碰撞推离 */
    const concCheck = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      const elIdx = S.path.stations.findIndex(st => st.y >= -2);
      const idx = elIdx >= 0 ? elIdx : 0;
      const st = S.path.stations[idx], f = st.frame;
      const so = S.stationObjs[idx];
      so.group.visible = true;
      G.s = S.playerStopPos(st);
      const nav = so.nav || {};
      const area = (nav.areas && nav.areas[0]) || { y: 5.4, xMin: -10, xMax: 10, zMin: 44, zMax: 50 };
      const arr = (nav.escalators && nav.escalators[0] && nav.escalators[0].to) || { x: 0, y: area.y, z: 47 };
      const aimX = arr.x <= (area.xMin + area.xMax) * 0.5 ? area.xMax : area.xMin;

      /* 先测 solids 推离：把玩家放进某台站厅售票机盒中心，clampWalk 后必须推出包围盒外 */
      let solidPushed = false;
      const sBox = nav.solids && nav.solids[0];
      if (sBox) {
        const cx = (sBox.x0 + sBox.x1) * 0.5;
        const cz = (sBox.z0 + sBox.z1) * 0.5;
        G.walk = {
          active: true, station: idx, direction: 1,
          pos: f.pos.clone().addScaledVector(f.right, cx).addScaledVector(f.up, area.y + 1.7).addScaledVector(f.tan, cz),
          yaw: 0, pitch: 0, tip: false, tpHidden: false, awayTimer: 0,
          inTrain: null, level: 'concourse', ride: null, prompt: null, nearDoor: null
        };
        S.clampWalk();
        const rel = G.walk.pos.clone().sub(f.pos);
        const lx = rel.dot(f.right), lz = rel.dot(f.tan);
        solidPushed = lx <= sBox.x0 || lx >= sBox.x1 || lz <= sBox.z0 || lz >= sBox.z1;
      }

      const cTvm = (nav.tvms || []).find(t => t.level === 'concourse');
      const eye = f.pos.clone().addScaledVector(f.right, arr.x).addScaledVector(f.up, area.y + 1.7).addScaledVector(f.tan, arr.z);
      const lookAt = cTvm
        ? f.pos.clone().addScaledVector(f.right, cTvm.x).addScaledVector(f.up, area.y + 1.1).addScaledVector(f.tan, cTvm.z)
        : f.pos.clone().addScaledVector(f.right, aimX).addScaledVector(f.up, area.y + 1.2).addScaledVector(f.tan, arr.z);
      const lv = lookAt.clone().sub(eye);
      const yaw = Math.atan2(-lv.x, -lv.z);
      const pitch = Math.atan2(lv.y, Math.hypot(lv.x, lv.z));
      G.walk = {
        active: true, station: idx, direction: 1,
        pos: eye, yaw, pitch, tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'concourse', ride: null, prompt: null, nearDoor: null
      };
      S.clampWalk();
      S.advance(0.05);
      S.snapCam();
      if (S.renderer && S.scene && S.camera) S.renderer.render(S.scene, S.camera);
      return { solidPushed, concZh: st.zh, solidsCount: (nav.solids || []).length };
    });
    await sleep(120);
    await page.screenshot({ path: path.join(__dirname, 'shots', 'tvm_concourse_verify.png') });
    await page.evaluate(() => {
      const S = window.__sim;
      S.G.walk = null;
      S.fare.resetFareWallet();
    });
    for (const stats of [tvm3dCheck.ugStats, tvm3dCheck.elStats]) {
      assert.ok(stats && stats.validBatches && stats.instances > 0, '每台售票机应有有效几何/材质和对应全部导航锚点的真实实例');
      if (stats.p2) {
        assert.equal(stats.p2.status, 'assembled', '默认P2不能静默回退: ' + stats.p2.reason);
        assert.ok(stats.p2.sourceAssetId && stats.p2.expectedBatches > 0);
        assert.equal(stats.meshes, stats.p2.expectedBatches, '真实TVM批次必须与原模型一致');
        assert.equal(stats.instances, stats.p2.expectedBatches * stats.p2.anchorCount, '原模型每批必须实例化全部售票机锚点');
      } else assert.ok(stats.meshes >= 6, '旧外观仍须保留至少六个有效设备批次');
    }
    assert.ok(tvm3dCheck.ugStats.platformAnchors >= 2 && tvm3dCheck.elStats.platformAnchors >= 2, '地下与高架站台均须分布自助售票机交互点');
    assert.ok(tvm3dCheck.ugStats.minClear >= 2.5, `地下站售票机距楼扶梯/电梯抵达口净空不足 2.5m: ${tvm3dCheck.ugStats.minClear}`);
    assert.ok(tvm3dCheck.elStats.minClear >= 2.5, `高架站售票机距楼梯抵达口净空不足 2.5m: ${tvm3dCheck.elStats.minClear}`);
    assert.equal(tvm3dCheck.ugStats.liftDoorBlock, 0, '地下岛式站台电梯口前方不得摆放阻挡售票机');
    assert.equal(tvm3dCheck.elStats.liftDoorBlock, 0, '高架站台电梯口前方不得摆放阻挡售票机');
    assert.equal(concCheck.solidPushed, true, '站厅自助售票机必须具备实体碰撞推离（防穿模）');
    assert.ok(tvm3dCheck.promptAfterStand && /自助售票机/.test(tvm3dCheck.promptAfterStand.text), '站台走近 3D 自助售票机应弹出按 E 购票提示');
    assert.equal(tvm3dCheck.hudActionVisible, true, '站台走近 3D 自助售票机时底部 #hudAction 提示条必须可见');
    assert.match(tvm3dCheck.hudActionText, /自助售票机/);
    assert.equal(tvm3dCheck.modalOpenByE, true, '站台 3D 自助售票机前按 E 应打开售票中心');

    /* ---- 10. 1 号线莘庄侧式站台：楼梯井靠外墙缩窄且留足 >=2.2m 通行净空 + 消除踏步闪烁截图 ---- */
    await page.evaluate(async () => {
      const S = window.__sim;
      const r1Idx = S.routes.findIndex(r => r.id === 'full1');
      /* 与所有生产入口一致：重建前先切到 loading，避免渲染循环在 train 为空的窗口里跑物理。 */
      S.G.mode = 'loading';
      await S.buildService(r1Idx, false);
      S.beginDriving();
    });
    const xinzhuangCheck = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      const st = S.path.stations[0], f = st.frame;
      const so = S.stationObjs[0];
      so.group.visible = true;
      G.s = S.playerStopPos(st);
      G.v = 0;
      G.stopState = 'dwell';
      S.openDoors();
      G.doorT = 1;
      const stairsObs = (so.obstacles || []).filter(o => o.tag === 'stairs');
      const minWalkway = stairsObs.reduce((mn, o) => {
        const inner = Math.min(Math.abs(o.x0), Math.abs(o.x1));
        return Math.min(mn, inner - so.sidePsdX);
      }, Infinity);
      const nav = so.nav || {};
      const eye = f.pos.clone().addScaledVector(f.right, -8.6).addScaledVector(f.up, (nav.platformY || 1.06) + 1.65).addScaledVector(f.tan, 38.5);
      const lookAt = f.pos.clone().addScaledVector(f.right, -9.5).addScaledVector(f.up, (nav.platformY || 1.06) + 1.35).addScaledVector(f.tan, 47.0);
      const lv = lookAt.clone().sub(eye);
      const yaw = Math.atan2(-lv.x, -lv.z);
      const pitch = Math.atan2(lv.y, Math.hypot(lv.x, lv.z));
      G.walk = {
        active: true, station: 0, direction: 1,
        pos: eye, yaw, pitch, tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null
      };
      S.clampWalk();
      S.advance(0.05);
      S.snapCam();
      if (S.renderer && S.scene && S.camera) S.renderer.render(S.scene, S.camera);
      return { zh: st.zh, topo: st.topology, minWalkway: +minWalkway.toFixed(2), sidePsdX: so.sidePsdX };
    });
    await sleep(120);
    await page.screenshot({ path: path.join(__dirname, 'shots', 'xinzhuang_stairs_verify.png') });
    await page.evaluate(() => { window.__sim.G.walk = null; });
    assert.ok(xinzhuangCheck.minWalkway >= 2.2, `莘庄侧式站台楼梯井内侧通行净空不足 2.2m: ${xinzhuangCheck.minWalkway}`);

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({
      passed: true,
      briefInfo,
      expressRun,
      crowdAndFare: {
        penDelta: crowdAndFare.penDelta,
        done: crowdAndFare.csAfter13s ? crowdAndFare.csAfter13s.done : null,
        tripCleared: crowdAndFare.tripCleared,
        chargedFare: crowdAndFare.chargedFare
      },
      speedCheck,
      revCheck,
      econCheck,
      checkInCheck,
      tvm3dCheck,
      xinzhuangCheck,
      errors
    }, null, 1));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error('FATAL', e.stack || e.message);
  process.exit(1);
});

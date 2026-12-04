/* ------------------------------------------------------------------
   乘客体验、游戏性机制与画面修复专项浏览器回归：
   1. 乘客态运营日：站台/乘它车不强制打断，步行栏主动结束运营日入口可用，乘本务终到正常交班
   2. 故障记账：AI 接管自动清障不送 legFaultsFixed；司机按 L 必须先回零/停稳且修好不扣 6 分
   3. 门控与就座：关门警示/关门阶段禁登车与下车，满座车厢兜底防穿模，按 E 平滑步入
   4. 步行乘梯脱离 performance.now()，纯 advance() 即可完成乘梯
   5. 车厢乘客密度随早高峰/低峰与大客流事件动态变化
   6. 司机台三屏（ATP/HMI/TCMS）首帧及接管后非全黑、单趟 ATO 封顶、难度手感、隧道/吊顶贴图与 HUD 精简持久化
   ------------------------------------------------------------------ */
const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');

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
    page.on('pageerror', err => errors.push('pageerror: ' + err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });

    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer);

    const step1 = await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      const expect = (ok, msg, detail) => {
        if (!ok) throw new Error(msg + (detail === undefined ? '' : ': ' + JSON.stringify(detail)));
      };
      const key = code => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      };

      G.autoQuality = false;
      G.autoDRS = false;
      G.quality = 'medium';
      G.playMode = 'day';
      G.sessionSeed = 112233;
      G.sessionMinutes = 10;

      // 1) 加载磁浮线运营日（2 站短段）验证乘客态运营日与故障记账
      const cfIdx = S.routes.findIndex(r => r.id === 'fullCF');
      expect(cfIdx >= 0, 'fullCF route exists');
      G.mode = 'loading';
      await S.buildService(cfIdx, false);
      S.sessionStart(cfIdx);
      window.requestAnimationFrame = cb => (cb && cb.name === 'loop' ? 0 : setTimeout(cb, 0));
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      Math.random = () => 1;

      // 下车站在站台，注入故障并等 AI 接管
      key('KeyF');
      expect(G.walk?.active && !G.walk.inTrain, 'Walk active on origin platform');
      const endBtn = document.getElementById('wbEndSession');
      expect(endBtn && !endBtn.hidden, 'Walk bar exposes wbEndSession during Operations Day');

      G.session.events = [{ kind: 'fault', at: G.clock + 1, faultType: 'traction', faultName: '牵引逆变器', legIndex: 0 }];
      G.session.cursor = 0;
      G.aiTakeoverDelay = 5;
      S.advance(2);
      expect(G.fault && G.fault.type === 'traction' && G.session.legFaults === 1, 'Session fault fires while away');
      expect(!document.getElementById('toastArea').textContent.includes('按 L'), 'Platform passenger does not receive cab KeyL repair prompt');
      S.advance(5);
      expect(G.aiTakeover && !G.fault && G.session.legFaultsFixed === 0 && G.penalties === 0,
        'AI takeover clears blocker without granting free faultFixed or penalty',
        { fixed: G.session.legFaultsFixed, pen: G.penalties });

      // 原车离站，玩家仍在站台等待：原车跑完到达终到站不打断站台上的玩家
      for (let i = 0; i < 420; i++) {
        S.advance(1);
        if (G.targetIdx === S.path.stations.length - 1 && G.doorsOpen) break;
      }
      S.advance(8);
      expect(G.mode === 'driving' && G.walk?.active && G.session.log.length === 0,
        'Platform passenger is not interrupted when unmanned former train finishes at terminal',
        { mode: G.mode, logLen: G.session.log.length });

      // 再测试乘在本务上到达终到站：进入正常交班结算
      await S.buildService(cfIdx, false);
      S.sessionStart(cfIdx);
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      // 先测在驾驶室按 L 必须回零且无 -6 惩罚
      G.fault = { type: 'traction', name: '牵引逆变器', warned: false };
      G.session.legFaults = 1; G.session.legFaultsFixed = 0;
      S.setLever(0.75);
      key('KeyL');
      expect(G.fault !== null, 'Manual KeyL refuses traction reset while throttle is non-zero');
      S.setLever(0);
      key('KeyL');
      expect(G.fault === null && G.session.legFaultsFixed === 1 && G.penalties === 0,
        'Manual KeyL after neutral clears fault with fixed++ and ZERO -6 penalty');

      // 乘上本务，AI 开到终到站，应触发交班结果面板
      key('KeyF');
      key('KeyE');
      expect(G.walk?.active && G.walk.inTrain && !G.walk.inTrain.aiRef, 'Boarded player stock as passenger');
      G.aiTakeoverDelay = 2;
      for (let i = 0; i < 450; i++) {
        S.advance(1);
        if (G.mode === 'results') break;
      }
      expect(G.mode === 'results' && G.session.phase === 'intermission' && G.session.log.length === 1,
        'Riding player stock to terminal commits leg and opens intermission',
        { mode: G.mode, phase: G.session.phase, logLen: G.session.log.length });

      const cfTerminal = { err: G.stopErr, atpViol: G.atpViol, ebCount: G.ebCount };
      expect(cfTerminal.atpViol === 0 && cfTerminal.ebCount === 0,
        'Maglev ATO reaches terminal without relying on ATP intervention', cfTerminal);

      // 测试站台点击主动「结束运营日」
      await S.sessionNextLeg();
      key('KeyF');
      expect(G.walk?.active, 'Walking in leg 2');
      document.getElementById('wbEndSession').click();
      expect(G.mode === 'results' && G.session.phase === 'done' && !document.getElementById('results').classList.contains('hidden'),
        'Clicking wbEndSession cleanly settles and opens results modal');
      S.sessionClearSave();
      return { ok: true, cfStops: S.path.stations.length, cfTerminal };
    });
    console.error('STEP1_OK', JSON.stringify(step1));

    const report = await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      const expect = (ok, msg, detail) => {
        if (!ok) throw new Error(msg + (detail === undefined ? '' : ': ' + JSON.stringify(detail)));
      };
      const key = code => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      };
      const canvasNonBlack = (canvas) => {
        if (!canvas) return false;
        const ctx = canvas.getContext('2d');
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let lit = 0;
        for (let i = 0; i < data.length; i += 40) {
          if (data[i] + data[i + 1] + data[i + 2] > 24) lit++;
        }
        return lit > 40;
      };

      // 2) 加载 1 号线（3 屏司机台 + 隧道 + 站台）测：三屏非黑、动态客流、门控警示、满座防穿模、乘梯模拟时钟、ATO封顶
      if (S.fare && S.fare.resetFareWallet) S.fare.resetFareWallet();
      G.playMode = 'single';
      G.session = null;
      const l1Idx = S.routes.findIndex(r => r.id === 'full1');
      G.mode = 'loading';
      await S.buildService(l1Idx, false);
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      Math.random = () => 1;

      const cab = S.train.cabDisplay;
      const cabScreensOk = cab && canvasNonBlack(cab.c1) && canvasNonBlack(cab.c2) && canvasNonBlack(cab.c3);
      expect(cabScreensOk, 'All 3 cab screens (ATP/HMI/TCMS) are drawn immediately on driving start');

      // 车厢客流：早 05:30 低峰 vs 08:00 高峰对比
      const offPeakTotal = S.train.cars[1].passengerCount.total;
      G.clock = 8 * 3600;
      S.refreshTrainPassengerLoads(false);
      const peakTotal = S.train.cars[1].passengerCount.total;
      S.refreshTrainPassengerLoads(true);
      const surgeTotal = S.train.cars[1].passengerCount.total;
      expect(peakTotal > offPeakTotal && surgeTotal >= peakTotal,
        'Train interior passenger count increases from off-peak to peak & surge',
        { offPeakTotal, peakTotal, surgeTotal });

      // 门控警示阶段禁止登车 / 下车 + 按 E 平滑入车 + 满座防穿模 + 乘梯模拟时钟
      key('KeyF');
      // 模拟乘梯用纯粹 advance() 推进
      const so0 = S.stationObjs[0];
      if (so0 && so0.nav && so0.nav.escalators && so0.nav.escalators.length) {
        const esc = so0.nav.escalators[0];
        const f0 = S.path.stations[0].frame;
        G.walk.pos.copy(f0.pos).addScaledVector(f0.right, esc.x).addScaledVector(f0.up, 2.76).addScaledVector(f0.tan, esc.z);
        expect(S.walkInteractE(), 'Escalator interaction starts on platform');
        expect(G.walk.ride && G.walk.level === 'moving', 'Escalator ride starts moving');
        S.advance(1.1);
        expect(G.walk.ride !== null, 'Halfway through simulated 2.2s ride');
        S.advance(1.3);
        expect(G.walk.ride === null && G.walk.level === 'concourse', 'Escalator ride finishes purely on simulation advance()', G.walk.level);
        // 乘回站台
        S.walkInteractE();
        S.advance(2.5);
        expect(G.walk.level === 'platform', 'Returned to platform purely on simulation advance()');
      }

      // 在站台定位到有开着门的 AI 或自车
      const ai = S.aiTrains.find(a => !a.dead && a.dir === 1 && a.state === 'dwell');
      if (ai) {
        const fAi = S.path.stations[ai.idx].frame;
        G.walk.station = ai.idx;
        G.walk.direction = 1;
        G.walk.pos.copy(fAi.pos).addScaledVector(fAi.right, -3).addScaledVector(fAi.up, 2.76);
        ai.doorPhase = 'warning'; ai.doorT = 1;
        expect(!S.findOpenTrainsAtStation(ai.idx).some(item => item.aiRef === ai),
          'Warning doorPhase is excluded from boardable trains');
        expect(!S.walkInteractE(), 'KeyE blocks boarding during warning phase');
        ai.doorPhase = 'boarding'; ai.doorT = 1;
        expect(S.walkInteractE() && G.walk.inTrain && G.walk.inTrain.aiRef === ai,
          'KeyE boards AI train cleanly during boarding phase');
        const lx0 = G.walk.inTrain.lx;
        S.advance(0.4);
        const lx1 = G.walk.inTrain.lx;
        expect(Math.abs(lx0 - lx1) > 0.1, 'Smooth boarding shifts lx from threshold into aisle', { lx0, lx1 });

        // 关门警示阶段禁止按 X 下车
        ai.doorPhase = 'closing'; ai.doorT = 0.7;
        expect(!S.alightPassengerTrain(), 'Alighting blocked during closing doorPhase');
        ai.doorPhase = 'boarding'; ai.doorT = 1;

        // 模拟满座车厢禁止强行穿模就座
        const carObj = ai.train.cars[G.walk.inTrain.carIdx];
        const savedSpots = carObj.seatSpots.slice();
        const savedPassengerCount = { ...carObj.passengerCount };
        const savedOperationalPassengerCount = carObj.operationalPassengerCount && { ...carObj.operationalPassengerCount };
        carObj.seatSpots = [];
        // Exercise both occupancy sources explicitly: visible sample meshes can
        // intentionally be absent on the original RTM shell, while physical
        // logical passenger loads still retain their seated count.
        carObj.passengerCount.seated = 0;
        if (carObj.operationalPassengerCount) carObj.operationalPassengerCount.seated = Math.max(1, carObj.operationalPassengerCount.seated);
        else carObj.passengerCount.seated = 1;
        expect(!S.walkInteractE() && !G.walk.inTrain.seated,
          'Full car refuses seat clip fallback from logical occupancy when seatSpots is empty');
        carObj.seatSpots = savedSpots;
        carObj.passengerCount = savedPassengerCount;
        if (savedOperationalPassengerCount) carObj.operationalPassengerCount = savedOperationalPassengerCount;

        // 接管该 AI 车，检查接管瞬间三屏 CabDisplay 立即刷新不黑屏
        expect(S.takeOverTrain(ai), 'Take over AI train');
        expect(canvasNonBlack(S.train.cabDisplay.c1) && canvasNonBlack(S.train.cabDisplay.c2) && canvasNonBlack(S.train.cabDisplay.c3),
          'All 3 cab screens immediately drawn after takeover even with rAF frozen');
      }

      // 3) 检查 HUD 精简持久化、极简去重报站、三档难度真实浏览器物理差异、ATO 封顶及单趟种子
      const toggleBtn = document.getElementById('hudMinimalToggle');
      toggleBtn.click();
      expect(G.hudMinimal === true && S.loadSettings().hudMinimal === true, 'Minimal HUD toggles and persists');

      // 精简模式出站加速触发 next PA：应仅显示顶部 #hudPa 报站条，#toastArea 不再堆叠重复「下一站」胶囊
      G.mode = 'loading';
      await S.buildService(l1Idx, false);
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      document.getElementById('toastArea').innerHTML = '';
      G.doorsOpen = false; G.doorT = 0; G.stopState = 'run';
      S.setLever(1);
      for (let i = 0; i < 15; i++) {
        S.advance(1);
        if (S.audio.lastPa && S.audio.lastPa.kind === 'next') break;
      }
      const paOn = document.getElementById('hudPa').classList.contains('on');
      const dupToast = document.getElementById('toastArea').textContent.includes('下一站');
      expect(paOn && !dupToast, 'Minimal HUD shows #hudPa without duplicate 下一站 toast', { paOn, dupToast });
      toggleBtn.click();

      // 实测雨天高架露天区段（16 号线龙阳路-华夏中路 y=+10m）三档难度真实物理与手感差异
      const l16Idx = S.routes.findIndex(r => r.id === 'full16');
      expect(l16Idx >= 0, 'full16 elevated route exists');
      G.mode = 'loading';
      await S.buildService(l16Idx, false);
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      const rainBtn = document.querySelector('#weatherGroup button[data-v="rain"]');
      const clearBtn = document.querySelector('#weatherGroup button[data-v="clear"]');
      if (rainBtn) rainBtn.click();
      const probeDiff = (diffVal) => {
        G.diff = diffVal;
        G.targetIdx = 1;
        G.s = S.path.stations[0].stopS + 40;
        G.depFromS = S.path.stations[0].stopS;
        G.v = 0; G.eb = false; G.atpBrake = false; G.fault = null;
        G.doorsOpen = false; G.doorT = 0; G.stopState = 'run';
        G._driveResponse = { traction: 0, brake: 0 };
        G._drivePrevA = 0; G._driveComfort = { jerk: 0, comfort: 100 };
        G._slipWarned = false; G.slipping = false;
        S.setLever(1);
        let slipped = false;
        for (let i = 0; i < 40; i++) {
          S.advance(0.1);
          if (G.slipping) slipped = true;
        }
        const accelV = +G.v.toFixed(2);
        // 测试 75.6 km/h 同等常用制动距离差异
        G.s = S.path.stations[0].stopS + 100;
        const s0 = G.s;
        G.v = 21;
        G._driveResponse = { traction: 0, brake: 0 };
        S.setLever(-1);
        for (let i = 0; i < 300; i++) {
          S.advance(0.1);
          if (G.v <= 0.05) break;
        }
        return {
          diff: diffVal,
          slipped,
          accelV,
          brakeDist: +(G.s - s0).toFixed(2),
          stopAt42cm: +S.stopPrecisionScore(0.42, diffVal).toFixed(1)
        };
      };
      const diffEasy = probeDiff('easy');
      const diffNorm = probeDiff('normal');
      const diffHard = probeDiff('hard');
      if (clearBtn) clearBtn.click();
      G.diff = 'normal';
      expect(diffHard.slipped && !diffEasy.slipped,
        'Rain outdoor P4 triggers wheel-slip on hard while easy preserves grip',
        { diffEasy, diffNorm, diffHard });
      expect(diffHard.accelV < diffEasy.accelV && diffEasy.brakeDist < diffNorm.brakeDist && diffNorm.brakeDist < diffHard.brakeDist,
        'Braking distance and wet acceleration in browser separate easy / normal / hard',
        { diffEasy, diffNorm, diffHard });
      expect(diffEasy.stopAt42cm === 100 && diffNorm.stopAt42cm < 100 && diffHard.stopAt42cm < diffNorm.stopAt42cm,
        'Stop precision grading differentiates easy > normal > hard',
        { diffEasy, diffNorm, diffHard });

      // 模拟单趟全程 ATO 到站结算，检查 ATO 封顶与种子显示
      G.results = [{ idx: 1, zh: S.path.stations[1].zh, err: 0, stopScore: 100, punc: 100, depDelay: 0 }];
      G.driveTime = 120; G.atoTime = 120; G.ato = true; G.penalties = 0; G.fault = null;
      S.finishService();
      const atoResScore = Number(document.getElementById('resScore').textContent);
      const atoResGrade = document.getElementById('resGrade').textContent;
      const resEnergyTxt = document.getElementById('resEnergy').textContent;
      expect(atoResScore === 78 && atoResGrade === 'B' && resEnergyTxt.includes('种子'),
        'Single run full ATO caps score at 78/B and displays runSeed',
        { atoResScore, atoResGrade, resEnergyTxt });

      // 验证同种子重跑按钮可复用 G.runSeed
      const prevSeed = G.runSeed;
      document.getElementById('resReplaySeed').click();
      expect(G.mode === 'driving' && G.runSeed === prevSeed, 'resReplaySeed preserves exact single-run seed');
      G.singleSeed = null;

      return {
        cabScreensOk,
        offPeakTotal, peakTotal, surgeTotal,
        diffEasy, diffNorm, diffHard,
        atoResScore, atoResGrade, prevSeed
      };
    });

    assert.deepEqual(errors, [], 'Zero console/page errors during quality regression');
    console.log(JSON.stringify({ passed: true, step1, report, errors }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

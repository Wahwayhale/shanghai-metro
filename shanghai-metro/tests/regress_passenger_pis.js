const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: launchArgs(), protocolTimeout: 240000, defaultViewport: { width: 1280, height: 720 } });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__sim);
    await page.evaluate(() => document.querySelectorAll('.route-card')[0].click());
    await sleep(400);
    await page.click('#startBtn');
    await sleep(400);
    await page.click('#brGo');
    await page.waitForFunction(() => window.__sim.G.mode === 'driving', { timeout: 120000 });
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
    await page.evaluate(() => { const S = window.__sim; if (S.G.onboardOpen) S.onboardFinish(); });

    await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      const idx = S.path.stations.findIndex((st, i) => i > 0 && i < S.path.stations.length - 1
        && S.stationObjs[i] && S.stationObjs[i].pis && st.served);
      if (idx < 1) throw new Error('No intermediate served station with PIS');
      G.targetIdx = idx; G.s = S.path.stations[idx].stopS; G.v = 0;
      G.stopState = 'dwell'; G.doorsOpen = true; G.doorT = 1; G.paused = false;
      S.snapTrain();
      window.__passengerPisStation = idx;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
    });
    await sleep(300);

    const first = await page.evaluate(() => {
      const S = window.__sim, G = S.G, station = window.__passengerPisStation;
      S.refreshPis();
      const so = S.stationObjs[station];
      const ai = S.aiTrains.find(item => item && !item.dead && item.carNo === G.nextTrainNo);
      const wbClockEl = document.getElementById('wbClock');
      const wbTimerEl = document.getElementById('wbTimer');
      return { clock: G.clock, originFirst: S.path.aiOperations?.[1]?.first, originLast: S.path.aiOperations?.[1]?.last, nextDeparture: S.path.aiNextDeparture?.[1],
        walk: !!(G.walk && G.walk.active && !G.walk.inTrain), station, trainNo: G.nextTrainNo,
        eta: G.nextTrainEta, pis: so && so.pis && so.pis.info ? { eta: so.pis.info.eta, label: so.pis.info.etaLabel, etaCaption: so.pis.info.etaCaption, clock: so.pis.info.clock } : null,
        wbClock: wbClockEl ? wbClockEl.textContent.trim() : null,
        wbClockVisible: wbClockEl ? getComputedStyle(wbClockEl).display !== 'none' : false,
        wbTimer: wbTimerEl ? wbTimerEl.textContent.trim() : null,
        ai: ai ? { dir: ai.dir, stops: ai.stops, skip: ai.skip, state: ai.state, idx: ai.idx } : null };
    });
    assert.equal(first.walk, true);
    assert.ok(first.trainNo, 'leaving the train immediately schedules a real AI service: ' + JSON.stringify(first));
    assert.ok(Number.isFinite(first.eta) && first.eta > 0, 'the passenger ETA includes berth clearance and approach');
    assert.ok(first.ai && first.ai.dir === 1 && first.ai.stops && !first.ai.skip, 'scheduled car is an actual stopping AI train');
    assert.ok(first.pis && /^\d{2}:\d{2}$/.test(first.pis.eta), 'platform PIS displays an MM:SS countdown');
    assert.ok(first.pis.label.includes(first.trainNo), 'PIS identifies the scheduled AI train');
    assert.ok(/\d{2}:\d{2}/.test(first.pis.label), 'PIS label includes estimated arrival clock time');
    assert.ok(first.pis.etaCaption && first.pis.etaCaption.includes('距到站'), 'PIS clarifies countdown meaning');
    assert.ok(/^\d{2}:\d{2}:\d{2}$/.test(first.pis.clock), 'PIS displays current simulation clock');
    assert.ok(first.wbClockVisible && first.wbClock === first.pis.clock, 'passenger HUD bar displays current simulation clock');
    assert.ok(first.wbTimer && first.wbTimer.includes('距到站') && /\d{2}:\d{2}/.test(first.wbTimer), 'passenger HUD timer separates countdown from arrival clock');

    const after = await page.evaluate(() => {
      const S = window.__sim, station = window.__passengerPisStation;
      S.advance(3);
      S.refreshPis();
      const so = S.stationObjs[station];
      return {
        eta: S.G.nextTrainEta,
        clock: so && so.pis && so.pis.info ? so.pis.info.clock : null,
        wbClock: document.getElementById('wbClock')?.textContent?.trim() || null
      };
    });
    assert.ok(Number.isFinite(after.eta) && after.eta < first.eta, 'ETA decreases with simulation time');
    assert.ok(after.clock && after.clock !== first.pis.clock && after.wbClock === after.clock, 'passenger clock advances with simulation time');

    const arrived = await page.evaluate(() => {
      const S = window.__sim, G = S.G, station = window.__passengerPisStation;
      const ai = S.aiTrains.find(item => item && !item.dead && item.carNo === G.nextTrainNo);
      if (!ai) return null;
      const saved = { state: ai.state, idx: ai.idx, s: ai.s, v: ai.v };
      ai.state = 'dwell'; ai.idx = station; ai.s = ai.stopPosOf(station); ai.v = 0;
      S.refreshPis();
      const info = S.stationObjs[station].pis.info;
      Object.assign(ai, saved); S.refreshPis();
      return { eta: info.eta, etaCaption: info.etaCaption };
    });
    assert.equal(arrived.eta, '已到站', 'PIS changes to arrived when the scheduled train dwells at the platform');
    assert.equal(arrived.etaCaption, '', 'arrived PIS clears countdown caption');

    const empty = await page.evaluate(() => {
      const S = window.__sim, station = window.__passengerPisStation;
      for (const ai of S.aiTrains) if (ai && !ai.dead) ai.service = { stops: [] };
      S.G.nextTrainNo = null;
      S.refreshPis();
      const info = S.stationObjs[station].pis.info;
      return { eta: info.eta, label: info.etaLabel, etaCaption: info.etaCaption };
    });
    assert.equal(empty.label, '调度中', 'PIS does not invent an ETA without an eligible train');
    assert.equal(empty.etaCaption, '', 'empty PIS clears countdown caption');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, immediate: first, after, arrived, empty }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

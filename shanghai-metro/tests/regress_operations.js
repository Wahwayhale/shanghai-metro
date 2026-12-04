const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: launchArgs(), protocolTimeout: 240000, defaultViewport: { width: 1440, height: 900 } });
  const errors = [];
  const evidence = process.env.METRO_EVIDENCE_DIR || path.join(os.tmpdir(), 'metro-station-operations-20261120');
  fs.mkdirSync(evidence, { recursive: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__sim);
    const result = await page.evaluate(async () => {
      const simulator = window.__sim;
      const state = simulator.G;
      state.quality = 'medium'; state.autoQuality = false; state.autoDRS = false;
      state.mode = 'loading';
      await simulator.buildService(simulator.routes.findIndex(route => route.id === 'full1'), true);
      simulator.beginDriving();
      state.mode = 'paused';
      let visualCalls = 0, decisionCalls = 0;
      for (const ai of simulator.aiTrains) {
        const visual = ai.train.update.bind(ai.train);
        ai.train.update = (...args) => { visualCalls++; return visual(...args); };
        const decision = ai.update.bind(ai);
        ai.update = (...args) => { decisionCalls++; return decision(...args); };
      }
      const before = state.clock;
      const start = performance.now();
      simulator.advance(0.1);
      const advanceMs = performance.now() - start;
      const clockDelta = state.clock - before;
      simulator.renderer.render(simulator.scene, simulator.camera);
      const render = { ...simulator.renderer.info.render };
      const callCounts = { visualCalls, decisionCalls };
      const aiVisualState = simulator.aiTrains.map(ai => ({ visible: !!(ai.train.group && ai.train.group.visible), dirty: !!ai._visualDirty }));
      const previewIndex = simulator.path.stations.findIndex(station => station.y < -2);
      const models = [];
      simulator.stationObjs[previewIndex].group.traverse(object => {
        if (object.name.startsWith('station-kit:')) models.push({ name: object.name, count: object.count });
      });
      const ai = simulator.aiTrains[0];
      const other = simulator.aiTrains[1];
      for (const item of simulator.aiTrains) item.dead = item !== ai;
      const platform = simulator.stationObjs[previewIndex];
      ai.dir = 1; ai.lateral = -5.72; ai.idx = previewIndex;
      ai.s = ai.stopPosOf(previewIndex); ai.v = 0; ai.service = null;
      ai.state = 'dwell'; ai.dwellT = 0; ai.dwellNeed = 26;
      ai.doorT = 0; ai.doorPhase = null; ai.doorPhaseT = 0; ai.holdT = 60;
      /* L078：离屏 AI 的车体/车门镜像按 _visualDirty 延迟同步；读镜像前按可见补刷路径强制同步一次。 */
      const syncMirror = () => { if (typeof ai.syncVisual === 'function') ai.syncVisual(true); };
      simulator.advance(30);
      syncMirror();
      const heldDoors = { state: ai.state, train: ai.train.doorT, platform: platform.psdL.t };
      ai.command('go');
      simulator.advance(4);
      const closingState = ai.state;
      simulator.advance(4);
      syncMirror();
      const releasedDoors = { state: ai.state, train: ai.train.doorT, platform: platform.psdL.t };
      ai.dir = -1; ai.lateral = 5.72; ai.s = 2000; ai.len = 50;
      simulator.train.dir = -1; simulator.train.lateral = 5.72;
      state.mode = 'driving'; state.s = 1800;
      const reverseLeader = ai.leader();
      state.s = 2100;
      const behindPlayer = ai.leader();
      state.mode = 'paused';
      ai.dir = 1; ai.lateral = -5.72; ai.s = 2000;
      other.dead = false; other.dir = 1; other.lateral = -5.72; other.s = 1900; other.len = 139;
      const behindAi = ai.leader();
      ai.state = 'dwell'; ai.dwellT = 1; ai.dwellNeed = 26; ai.holdT = 60;
      ai.command('go');
      const releaseDwellT = ai.dwellT;
      simulator.train.dir = 1; simulator.train.lateral = -5.72;
      const station = simulator.stationObjs[previewIndex];
      for (const item of simulator.stationObjs) item.group.visible = item === station;
      station.group.updateMatrixWorld(true);
      const position = simulator.camera.position.clone().set(2.5, 2.75, -33);
      const target = position.clone().set(0, 2.1, 5);
      simulator.camera.position.copy(station.group.localToWorld(position));
      simulator.camera.up.copy(simulator.path.stations[previewIndex].frame.up);
      simulator.camera.lookAt(station.group.localToWorld(target));
      simulator.camera.updateMatrixWorld(true);
      simulator.renderer.render(simulator.scene, simulator.camera);
      return { aiCount: simulator.aiTrains.length, ...callCounts, aiVisualState, clockDelta, heldDoors, closingState, releasedDoors,
        advanceMs, render, models, reverseLeader, behindPlayer, behindAi,
        playerLength: simulator.train.cars.length * 22.8 + (simulator.train.cars.length - 1) * 0.35, releaseDwellT };
    });
    /* L078 契约：公共推进仍按 1/120s 子步，AI 决策改为 ≥0.032s 累积节拍（约 30Hz）；
       离屏 AI 跳过车体视觉同步并以 _visualDirty 标记，可见或被接管时补刷。 */
    const SUBSTEPS = Math.max(1, Math.ceil(0.1 * 120));
    const SUBSTEPS_PER_DECISION = Math.ceil(0.032 * 120);
    const expectedDecisions = Math.ceil(SUBSTEPS / SUBSTEPS_PER_DECISION);
    const visibleAi = result.aiVisualState.filter(item => item.visible).length;
    assert.equal(result.decisionCalls, result.aiCount * expectedDecisions,
      `AI 决策次数应为 ${result.aiCount}×${expectedDecisions}（约 30Hz 节拍），实际 ${result.decisionCalls}`);
    assert.equal(result.visualCalls, visibleAi,
      `车体视觉同步次数应等于可见 AI 数 ${visibleAi}，实际 ${result.visualCalls}`);
    assert.equal(result.aiVisualState.filter(item => !item.visible && item.dirty).length, result.aiCount - visibleAi,
      '离屏 AI 必须标记 _visualDirty 以便可见时补刷');
    assert.ok(Math.abs(result.clockDelta - 0.1) < 1e-7);
    assert.equal(result.models.length, 4);
    assert.ok(result.reverseLeader);
    assert.ok(Math.abs(result.reverseLeader.gap - (200 - result.playerLength)) < 1e-6);
    assert.equal(result.behindPlayer, null);
    assert.equal(result.behindAi, null);
    assert.equal(result.releaseDwellT, 1);
    assert.equal(result.heldDoors.state, 'dwell');
    assert.equal(result.heldDoors.train, 1);
    assert.ok(Math.abs(result.heldDoors.platform - 1) < 1e-9);
    assert.equal(result.closingState, 'dwell');
    assert.equal(result.releasedDoors.state, 'run');
    assert.equal(result.releasedDoors.train, 0);
    assert.ok(Math.abs(result.releasedDoors.platform) < 1e-9);
    await page.addStyleTag({ content: '#app > :not(#scene) { visibility: hidden !important; }' });
    await page.screenshot({ path: path.join(evidence, 'station-platform.png') });

    const fleetCheck = await page.evaluate(async () => {
      const simulator = window.__sim, state = simulator.G;
      const previewPsd = simulator.stationObjs.find(Boolean).psdL;
      previewPsd.setOpen(0.01);
      previewPsd.setOpen(0.00114);
      previewPsd.setOpen(0);
      const closedSnap = previewPsd.t;
      previewPsd.setOpen(0.99);
      previewPsd.setOpen(0.9991);
      previewPsd.setOpen(1);
      const openSnap = previewPsd.t;
      previewPsd.setOpen(0);

      state.quality = 'low'; state.autoQuality = false; state.autoDRS = false;
      state.mode = 'loading';
      const l2eIdx = simulator.routes.findIndex(route => route.id === 'l2e');
      await simulator.buildService(l2eIdx >= 0 ? l2eIdx : 0, false);
      window.requestAnimationFrame = () => 0;
      simulator.beginDriving();
      if (state.onboardOpen) simulator.onboardFinish();
      const initial = new Map(simulator.aiTrains.map(ai => [ai, ai.idx]));
      const frames = Math.round(90 / 0.016);
      for (let i = 0; i < frames; i++) simulator.advance(0.016);
      const live = simulator.aiTrains.filter(ai => ai && !ai.dead);
      const stuck = live.filter(ai => ai.state === 'dwell' && ai.doorPhase === 'locked' && ai.dwellT > ai.dwellNeed + 5);
      const badPsd = live.filter(ai => ai.doorPhase === 'locked' && ai._psd && ai._psd.psd.t > 0.001);
      const posMoved = live.filter(ai => ai.dir > 0 && (ai.idx !== initial.get(ai) || ai.state === 'run' || ai.v > 0.1)).length;
      const negMoved = live.filter(ai => ai.dir < 0 && (ai.idx !== initial.get(ai) || ai.state === 'run' || ai.v > 0.1)).length;
      return { closedSnap, openSnap, total: live.length, stuckCount: stuck.length, badPsdCount: badPsd.length, posMoved, negMoved };
    });
    assert.equal(fleetCheck.closedSnap, 0, 'PSDGroup.setOpen must not skip exact 0 endpoint');
    assert.equal(fleetCheck.openSnap, 1, 'PSDGroup.setOpen must not skip exact 1 endpoint');
    assert.equal(fleetCheck.stuckCount, 0, 'No AI train may deadlock in locked dwell under 0.016s steps');
    assert.equal(fleetCheck.badPsdCount, 0, 'No locked AI train may leave PSD above 0.001 threshold');
    assert.ok(fleetCheck.posMoved > 0 && fleetCheck.negMoved > 0, 'Both directions must depart under 0.016s browser frame steps');

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, result, fleetCheck, evidence }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

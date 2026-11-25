const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: launchArgs(),
    protocolTimeout: 240000, defaultViewport: { width: 1280, height: 720 } });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer);
    const result = await page.evaluate(async () => {
      const simulator = window.__sim, state = simulator.G;
      state.autoQuality = false;
      state.autoDRS = false;
      state.quality = 'medium';
      state.sessionLegs = 3;
      state.sessionSeed = 424242;
      state.diff = 'easy';
      Math.random = () => 1;
      const routeIndex = simulator.routes.findIndex(route => route.id === 'full2');
      state.mode = 'loading';
      await simulator.buildService(routeIndex, true, { variantId: 'short_gl' });
      const peak = { clock: simulator.path.startSec, gaps: [1, -1].map(dir => {
        const order = simulator.aiTrains.filter(ai => ai.dir === dir && ai.dispatchStationIdx != null)
          .map(ai => ai.dispatchStationIdx).sort((a, b) => a - b);
        return order.slice(1).map((idx, i) => idx - order[i]);
      }) };
      simulator.sessionStart(routeIndex);
      simulator.beginDriving();
      state.mode = 'paused';
      state.doorsOpen = false; state.doorT = 0; state.stopState = 'stop';
      state.energyTraction = 120; state.regen = 20; state.energy = 100;
      state.atpViol = 2; state.ebCount = 1;
      simulator.sessionSave(true);
      const original = { stations: simulator.path.stations.map(station => station.zh),
        variant: state.serviceVariantId, reverse: state.reverse, directions: state.session.plan.legs.map(leg => leg.dir) };
      let oldGeometryDisposed = 0, oldBloomDisposed = 0;
      const oldScene = simulator.scene;
      const geometries = new Set();
      oldScene.traverse(object => { if (object.geometry) geometries.add(object.geometry); });
      for (const geometry of geometries) geometry.addEventListener('dispose', () => oldGeometryDisposed++);
      if (simulator.bloomPass) {
        const previous = simulator.bloomPass, dispose = previous.dispose.bind(previous);
        previous.dispose = () => { oldBloomDisposed++; dispose(); };
      }
      const memory = [];
      const restored = [];
      for (let iteration = 0; iteration < 3; iteration++) {
        const resumed = await simulator.sessionResume();
        state.mode = 'paused';
        simulator.renderer.render(simulator.scene, simulator.camera);
        simulator.advance(1 / 120);
        restored.push({ resumed, stations: simulator.path.stations.map(station => station.zh),
          variant: state.serviceVariantId, reverse: state.reverse, energy: state.energy,
          traction: state.energyTraction, regen: state.regen, atpViol: state.atpViol, ebCount: state.ebCount });
        memory.push({ ...simulator.renderer.info.memory });
      }
      const settled = simulator.sessionCommitLeg();
      await simulator.sessionNextLeg();
      state.mode = 'paused';
      const next = { variant: state.serviceVariantId, reverse: state.reverse,
        stations: simulator.path.stations.map(station => station.zh) };
      let passDisposals = 0;
      for (let iteration = 0; iteration < 3; iteration++) {
        for (const pass of simulator.composer.passes) {
          if (!pass.dispose) continue;
          const dispose = pass.dispose.bind(pass);
          pass.dispose = () => { passDisposals++; dispose(); };
        }
        state.quality = iteration % 2 === 0 ? 'high' : 'medium';
        simulator.rebuildPostChain();
      }
      state.session = null;
      state.mode = 'loading';
      const expressIndex = simulator.routes.findIndex(route => route.id === 'full16');
      await simulator.buildService(expressIndex, false, { variantId: 'express' });
      simulator.sessionStart(expressIndex); simulator.beginDriving(); state.mode = 'paused';
      const stops = [...state.stopPlan];
      simulator.sessionSave(true);
      const expressResumed = await simulator.sessionResume(); state.mode = 'paused';
      const express = { resumed: expressResumed, variant: state.serviceVariantId, stops, restoredStops: [...state.stopPlan] };

      state.mode = 'driving';
      const reverseTrain = simulator.aiTrains.find(ai => !ai.dead && ai.dir === -1 && ai.state === 'dwell' && ai.doorT > 0.45);
      if (!reverseTrain || !simulator.takeOverTrain(reverseTrain)) throw new Error('Missing reverse AI takeover fixture');
      const stock = () => ({ no: state.carNo, routeReverse: state.reverse, dir: simulator.train.dir,
        lateral: simulator.train.lateral, idx: state.targetIdx, service: simulator.playerService.no,
        berthOffset: state.s - simulator.playerStopPos(simulator.path.stations[state.targetIdx]),
        doorsOpen: state.doorsOpen, rightPsdOpen: simulator.playerPlatformPsd()?.t > 0.45,
        arrivals: simulator.playerService.stops.map(st => [st.idx, st.arr]),
        hud: document.getElementById('hudTrainNo').textContent.trim(),
        duplicates: simulator.aiTrains.filter(ai => !ai.dead && ai.carNo === state.carNo).length });
      const savedStock = stock(), savedClock = state.clock;
      simulator.sessionSave(true);
      const stockResumed = await simulator.sessionResume();
      state.mode = 'paused';
      const restoredPosition = state.s;
      simulator.advance(1 / 120);
      const stockRestore = { resumed: stockResumed, saved: savedStock, restored: stock(),
        elapsed: state.clock - savedClock, moved: state.s - restoredPosition };
      const audio = simulator.audio;
      const RealAudio = window.Audio;
      let fakeAudio;
      window.Audio = class {
        constructor() { fakeAudio = this; }
        play() { return Promise.resolve(); }
      };
      audio.stopPA();
      audio._startPaItem({ clip: { f: 'missing.mp3', dur: 1 }, meta: { subTxt: '缺音频字幕验证' } });
      fakeAudio.onerror();
      window.Audio = RealAudio;
      const missingAudio = { warned: audio._missingPaWarned, source: audio.lastPa.src };
      simulator.sessionClearSave();
      return { original, restored, memory, settled, next, express, peak, stockRestore, missingAudio,
        oldGeometryDisposed, oldBloomDisposed, oldSceneCleared: oldScene.children.length === 0,
        resourceDisposal: state.resourceDisposal, passDisposals };
    });
    console.log(JSON.stringify({ diagnostics: result, errors }, null, 1));
    assert.deepEqual(result.original.directions, [-1, 1, -1]);
    assert.equal(result.original.stations[0], '广兰路');
    assert.equal(result.original.stations.at(-1), '淞虹路');
    for (const restored of result.restored) {
      assert.equal(restored.resumed, true);
      assert.deepEqual(restored.stations, result.original.stations);
      assert.equal(restored.variant, 'short_gl'); assert.equal(restored.reverse, true);
      assert.equal(restored.energy, 100); assert.equal(restored.traction, 120); assert.equal(restored.regen, 20);
      assert.equal(restored.atpViol, 2); assert.equal(restored.ebCount, 1);
    }
    assert.equal(result.settled.energy, 100); assert.equal(result.settled.energyTraction, 120); assert.equal(result.settled.regen, 20);
    assert.equal(result.next.variant, 'short_gl'); assert.equal(result.next.reverse, false);
    assert.deepEqual(result.next.stations, result.original.stations.slice().reverse());
    assert.equal(result.express.resumed, true); assert.equal(result.express.variant, 'express');
    assert.deepEqual(result.express.restoredStops, result.express.stops);
    assert.equal(result.peak.clock, 8 * 3600);
    for (const gaps of result.peak.gaps) assert.deepEqual([...new Set(gaps)].sort(), [1, 2]);
    assert.equal(result.stockRestore.resumed, true);
    assert.equal(result.stockRestore.saved.dir, -1);
    assert.equal(result.stockRestore.saved.routeReverse, false);
    assert.equal(result.stockRestore.saved.hud, result.stockRestore.saved.no);
    assert.equal(result.stockRestore.saved.duplicates, 0);
    assert.equal(result.stockRestore.saved.berthOffset, 0);
    assert.equal(result.stockRestore.saved.doorsOpen, true);
    assert.equal(result.stockRestore.saved.rightPsdOpen, true);
    assert.deepEqual(result.stockRestore.restored, result.stockRestore.saved);
    assert.equal(result.stockRestore.moved, 0);
    assert.ok(Math.abs(result.stockRestore.elapsed - 1 / 120) < 1e-7);
    assert.ok(result.oldGeometryDisposed > 0); assert.equal(result.oldSceneCleared, true);
    assert.ok(result.passDisposals > 0);
    assert.ok(result.memory[2].geometries <= result.memory[0].geometries);
    assert.ok(result.memory[2].textures <= result.memory[0].textures);
    assert.equal(result.missingAudio.warned, true); assert.equal(result.missingAudio.source, 'mp3-error');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, ...result, errors }, null, 1));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

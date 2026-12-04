const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const path = require('path');
const EDGE = require('./testenv').CHROME;
const base = require('./testenv').ROOT;
const file = 'file:///' + path.resolve(base + '/上海地铁模拟驾驶.html').replace(/\\/g, '/');

(async () => {
  const b = await puppeteer.launch({
    executablePath: EDGE, headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    defaultViewport: { width: 1280, height: 720 }
  });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(file, { waitUntil: 'load', timeout: 120000 });
  await new Promise(r => setTimeout(r, 2500));
  await p.evaluate(() => document.querySelectorAll('.route-card')[0].click());
  await new Promise(r => setTimeout(r, 400));
  await p.click('#startBtn'); await new Promise(r => setTimeout(r, 400)); await p.click('#brGo');
  for (let i = 0; i < 120; i++) { await new Promise(r => setTimeout(r, 1000)); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await new Promise(r => setTimeout(r, 800));
  const result = await p.evaluate(async () => {
    const S = window.__sim, G = S.G;
    window.requestAnimationFrame = () => 0;
    await new Promise(resolve => setTimeout(resolve, 120));
    Math.random = () => 1; G._faultRng = () => 1;
    if (G.onboardOpen) S.onboardFinish();
    S.toggleATO(true);
    const chain = S.train.chain, originalStep = chain.step;
    let samples = 0, maxLever = 0, chatter = 0, signBefore = 0;
    const reversals = [], interventions = [];
    let lastAtp = G.atpViol;
    chain.step = function (...args) {
      samples++; maxLever = Math.max(maxLever, Math.abs(G.lever));
      if (G.atpViol !== lastAtp) {
        interventions.push({ s: G.s, v: G.v * 3.6, perm: G.vPermitted, reason: G.limitReason, d: S.stationDist(), lever: G.lever });
        lastAtp = G.atpViol;
      }
      const sign = G.lever > 0.15 ? 1 : G.lever < -0.15 ? -1 : 0;
      if (sign && sign !== signBefore) {
        reversals.push(G.clock); signBefore = sign;
        while (reversals.length && G.clock - reversals[0] > 2) reversals.shift();
        if (reversals.length >= 4) chatter++;
      }
      return originalStep.apply(this, args);
    };
    const snaps = [];
    for (let i = 0; i < 1200; i++) {
      S.advance(1);
      if (i % 120 === 0) snaps.push({ t: i, s: Math.round(G.s), v: Math.round(G.v * 3.6), st: G.stopState, ato: G.atoState, tgt: G.targetIdx, res: G.results.length });
      if (G.results.length >= 6) break;
    }
    chain.step = originalStep;
    return {
      samples, maxLever, chatter, interventions, atpViol: G.atpViol, ebCount: G.ebCount,
      target: G.targetIdx, results: G.results.length, mode: G.mode, paused: G.paused,
      state: G.atoState, ato: G.ato, doors: G.doorsOpen, doorT: G.doorT,
      stops: G.results.map(r => ({ zh: r.zh, err: +r.err.toFixed(2) })),
      snaps
    };
  });
  await b.close();
  assert.ok(result.results >= 6, 'ATO must finish at least six served stops');
  assert.ok(result.stops.every(stop => Math.abs(stop.err) <= 0.5), 'Each stop must enable the platform door interlock');
  assert.ok(result.samples > 10000 && result.maxLever <= 1, 'Measure actual 120Hz bounded commands');
  assert.equal(result.chatter, 0, 'No P/B/P/B command pattern within two seconds');
  assert.equal(result.atpViol, 0, 'Normal ATO must not rely on ATP intervention: ' + JSON.stringify(result.interventions));
  assert.equal(result.ebCount, 0, 'Normal ATO must not trigger emergency braking');
  assert.deepEqual(errs, []);
  console.log(JSON.stringify({ passed: true, result, errors: errs }, null, 1));
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

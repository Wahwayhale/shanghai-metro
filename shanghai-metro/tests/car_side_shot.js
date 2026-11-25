/* 车体外观截图：node tests/car_side_shot.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const EDGE = require('./testenv').CHROME;
const base = require('./testenv').ROOT;
const file = 'file:///' + path.resolve(base + '/上海地铁模拟驾驶.html').replace(/\\/g, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: EDGE, headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    defaultViewport: { width: 1280, height: 720 }
  });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(file, { waitUntil: 'load', timeout: 120000 });
  await sleep(2500);
  await p.evaluate(() => { const c = document.querySelector('.route-card'); if (c) c.click(); });
  await sleep(400);
  await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(800);
  await p.evaluate(() => {
    const S = window.__sim;
    if (S.G.onboardOpen) S.onboardFinish();
    const skip = document.getElementById('obSkip'); if (skip) skip.click();
    const h = document.getElementById('hud'); if (h) h.style.display = 'none';
    S.G.camMode = 2;
    if (typeof S.updateCamera === 'function') S.updateCamera(0, true);
  });
  await sleep(6000);
  await p.screenshot({ path: base + '/shanghai-metro/shots/car_grime_a.png' });
  await p.evaluate(() => {
    const S = window.__sim;
    S.G.camMode = 3;
    if (typeof S.updateCamera === 'function') S.updateCamera(0, true);
  });
  await sleep(5000);
  await p.screenshot({ path: base + '/shanghai-metro/shots/car_grime_b.png' });
  console.log(JSON.stringify({ errs: errs.slice(0, 3) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

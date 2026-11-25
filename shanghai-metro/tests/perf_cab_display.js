/* 驾驶室屏幕缓存基准：node tests/perf_cab_display.js [线路关键字] */
const puppeteer = require('puppeteer-core');
const path = require('path');
const { CHROME, ROOT } = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const file = 'file:///' + path.resolve(ROOT, '上海地铁模拟驾驶.html').replace(/\\/g, '/');
const lineKey = process.argv[2] || '1号线';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    defaultViewport: { width: 1280, height: 720 }
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(file, { waitUntil: 'load', timeout: 120000 });
  await sleep(2000);
  await page.evaluate(key => {
    const card = [...document.querySelectorAll('.route-card')].find(c => c.textContent.includes(key));
    if (card) card.click();
  }, lineKey);
  await sleep(300);
  await page.click('#startBtn'); await sleep(300); await page.click('#brGo');
  for (let i = 0; i < 120; i++) {
    if (await page.evaluate(() => window.__sim.G.mode) === 'driving') break;
    await sleep(1000);
  }

  const result = await page.evaluate(() => {
    const S = window.__sim, D = S.train.cabDisplay;
    const redraws = { atp: 0, hmi: 0, speed: 0 };
    for (const [method, key] of [['drawATP', 'atp'], ['drawHMI', 'hmi'], ['drawSpeedo', 'speed']]) {
      const original = D[method].bind(D);
      D[method] = (...args) => { redraws[key]++; return original(...args); };
    }
    const state = {
      sigMode: 'cbtc', ato: false, speedKmh: 0, limit: 80, overSpeed: false,
      signal: 2, signalDist: 120, distToStop: 0, doorOpen: true, eb: false,
      traction: 0, atpWarn: false, delay: 0, depLeft: 30, progress: 0,
      coupler: { tension: 0, compression: 0 }, lineColor: '#e4002b',
      lineBadge: '1', lineName: '1号线', nextZh: '莘庄', nextEn: 'Xinzhuang',
      schArr: 3600, schDep: 3630, clock: 3600, fromZh: '莘庄', toZh: '外环路'
    };
    const update = value => { D.last = -Infinity; D.update(0.1, value); };

    for (let i = 0; i < 120; i++) update(state);
    const stableRedraws = { ...redraws };

    Object.keys(redraws).forEach(k => { redraws[k] = 0; });
    update({ ...state, speedKmh: 1 });
    const speedChangeRedraws = { ...redraws };

    Object.keys(redraws).forEach(k => { redraws[k] = 0; });
    update({ ...state, progress: 0.0001 });
    const subpixelRedraws = { ...redraws };
    update({ ...state, progress: 0.003 });
    const visibleProgressRedraws = { ...redraws };

    return {
      mode: S.G.mode,
      stableUpdates: 120, stableRedraws,
      speedChangeRedraws, subpixelRedraws, visibleProgressRedraws,
      checks: {
        idle: stableRedraws.atp === 1 && stableRedraws.hmi === 1 && stableRedraws.speed === 1,
        speed: speedChangeRedraws.atp === 1 && speedChangeRedraws.hmi === 0 && speedChangeRedraws.speed === 1,
        progress: subpixelRedraws.hmi === 0 && visibleProgressRedraws.hmi === 1
      }
    };
  });
  console.log(JSON.stringify({ ...result, errors: errors.slice(0, 5) }, null, 2));
  await browser.close();
  if (errors.length || result.mode !== 'driving' || Object.values(result.checks).some(x => !x)) process.exit(1);
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

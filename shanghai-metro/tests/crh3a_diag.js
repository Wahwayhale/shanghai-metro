const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 800, height: 450 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2500);
  await p.evaluate(() => {
    const S = window.__sim; const i = S.routes.findIndex(r => r.id === 'full51');
    document.querySelector('.route-card[data-i="' + i + '"]').click();
  });
  await sleep(600);
  await p.click('#startBtn'); await sleep(600); await p.click('#brGo');
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  const mid = await p.evaluate(() => {
    const S = window.__sim, G = S.G;
    return { mode: G.mode, paused: G.paused, camMode: G.camMode, walk: G.walk && G.walk.active,
      onboard: G.onboardOpen, orbit: G.orbit, train: !!S.train,
      cam: S.camera ? S.camera.position.toArray().map(v => +v.toFixed(1)) : null,
      trainPos: S.train ? S.train.group.position.toArray().map(v => +v.toFixed(1)) : null };
  });
  console.log('mid', JSON.stringify(mid));
  const after = await p.evaluate(() => {
    const S = window.__sim, G = S.G;
    if (G.onboardOpen && typeof S.onboardFinish === 'function') S.onboardFinish();
    const skip = document.getElementById('obSkip'); if (skip) skip.click();
    G.walk && (G.walk.active = false);
    G.camMode = 2; G.orbit.az = Math.PI / 2; G.orbit.el = 0.1; G.orbit.dist = 70;
    if (typeof S.snapCam === 'function') S.snapCam();
    return { camMode: G.camMode, walk: G.walk && G.walk.active, orbit: G.orbit };
  });
  console.log('after', JSON.stringify(after));
  await sleep(2500);
  const st = await p.evaluate(() => {
    const S = window.__sim;
    return { cam: S.camera.position.toArray().map(v => +v.toFixed(1)),
      train: S.train && S.train.group.position.toArray().map(v => +v.toFixed(1)),
      car0: S.train && S.train.cars[0].group.position.toArray().map(v => +v.toFixed(1)),
      s: S.G.s, mode: S.G.mode, camMode: S.G.camMode };
  });
  console.log('st', JSON.stringify(st));
  await p.screenshot({ path: require('path').join(T.SHOTS, 'crh3a_diag.png') });
  console.log('errs', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack); process.exit(1); });

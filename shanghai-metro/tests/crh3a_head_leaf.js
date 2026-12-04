const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 640, height: 360 } });
  const p = await b.newPage();
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1000);
  const out = await p.evaluate(() => {
    const tr = window.__sim.train;
    const out = {};
    [0, 3].forEach(ci => {
      const c = tr.doorSets[ci].crh3a;
      out['car' + ci] = c.leaves.map(L => ({ side: L.side, dir: L.dir, door: L.doorIdx,
        z: (() => { const g = L.geo; g.computeBoundingBox(); return [+g.boundingBox.min.z.toFixed(2), +g.boundingBox.max.z.toFixed(2)]; })(),
        x: (() => { const g = L.geo; return [+g.boundingBox.min.x.toFixed(2), +g.boundingBox.max.x.toFixed(2)]; })() }));
    });
    /* 头车车牌分组统计：哪些 part 被启用 */
    return out;
  });
  console.log(JSON.stringify(out));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack); process.exit(1); });

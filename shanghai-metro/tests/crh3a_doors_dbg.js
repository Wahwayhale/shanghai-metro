const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 800, height: 450 } });
  const p = await b.newPage();
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  const out = await p.evaluate(() => {
    const tr = window.__sim.train;
    const res = { cars: tr.cars.length, doorSide: tr.doorSide, doorT: tr.doorT, leaves: [] };
    tr.doorSets.forEach((set, ci) => {
      const c = set.crh3a; if (!c) return;
      for (const L of c.leaves) {
        const g = L.mesh.geometry; g.computeBoundingBox();
        const bb = g.boundingBox;
        res.leaves.push({ car: ci, side: L.side, dir: L.dir, slide: +L.slide.toFixed(3),
          x: [+bb.min.x.toFixed(2), +bb.max.x.toFixed(2)],
          y: [+bb.min.y.toFixed(2), +bb.max.y.toFixed(2)],
          z: [+bb.min.z.toFixed(2), +bb.max.z.toFixed(2)] });
      }
    });
    return res;
  });
  console.log(JSON.stringify(out));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack); process.exit(1); });

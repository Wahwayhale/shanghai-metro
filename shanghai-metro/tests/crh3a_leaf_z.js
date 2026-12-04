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
    const rows = [];
    tr.doorSets.forEach((set, ci) => {
      const c = set.crh3a; if (!c) return;
      for (const L of c.leaves) {
        const pos = L.mesh.geometry.attributes.position;
        let mn = 1e9, mx = -1e9, n = pos.count;
        const zs = [];
        for (let i = 0; i < n; i++) { const z = pos.getZ(i); zs.push(z); mn = Math.min(mn, z); mx = Math.max(mx, z); }
        /* z 分段聚类：门位间距 8.08 m，用 1.2 m 分箱 */
        const bins = new Set(zs.map(z => Math.round(z / 1.2)));
        rows.push({ car: ci, side: L.side, dir: L.dir, verts: n, z: [+mn.toFixed(2), +mx.toFixed(2)], clusters: bins.size });
      }
    });
    return { doorZ: (typeof CRH3A_DOOR_Z !== 'undefined' ? CRH3A_DOOR_Z : null), rows };
  });
  console.log(JSON.stringify(out));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 800, height: 450 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  const out = await p.evaluate(() => {
    const tr = window.__sim.train;
    const res = { cars: tr.cars.length, cars_: [] };
    tr.doorSets.forEach((set, ci) => {
      const c = set.crh3a; if (!c) return;
      const sides = {}; for (const L of c.leaves) sides[L.side] = (sides[L.side] || 0) + 1;
      res.cars_.push({ car: ci, leaves: c.leaves.length, sides });
    });
    /* 位移：doorT=0 与 1 时的 z 位置差 */
    const c1 = tr.doorSets[1].crh3a;
    tr.setDoorT(0);
    const z0 = c1.leaves.map(L => +L.mesh.position.z.toFixed(3));
    tr.setDoorT(1);
    const z1 = c1.leaves.map(L => +L.mesh.position.z.toFixed(3));
    res.shift = c1.leaves.map((L, i) => ({ side: L.side, dir: L.dir, dz: +(z1[i] - z0[i]).toFixed(3) }));
    tr.setDoorT(0);
    /* 站客：统计乘客网格里位于座椅区(z 2.2..7.6)的人数（应为 0） */
    const car = tr.cars[1];
    let paxMeshes = 0; const paxX = [];
    car.group.traverse(o => {
      if (!o.isMesh || !o.parent || o.parent.name !== 'car-pax') return;
      paxMeshes++;
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      const c = g.boundingSphere.center; paxX.push(+c.x.toFixed(2));
    });
    res.pax = { meshes: paxMeshes, xAbsMax: paxX.length ? +Math.max(...paxX.map(Math.abs)).toFixed(2) : 0 };
    return res;
  });
  console.log(JSON.stringify(out));
  console.log('errs', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

/* 市域机场线 CRH3A 移植模型验证：node tests/crh3a_shot.js
   走真实启动流程选市域机场线交路，检查玩家车几何并拍外观 / 开门 / 车内 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new',
    args: T.launchArgs(), defaultViewport: { width: 1280, height: 720 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2500);
  const picked = await p.evaluate(() => {
    const S = window.__sim;
    const i = (S.routes || []).findIndex(r => r.id === 'full51');
    if (i < 0) return { fatal: 'no route full51', ids: (S.routes || []).map(r => r.id).slice(0, 8) };
    const card = document.querySelector('.route-card[data-i="' + i + '"]');
    if (!card) return { fatal: 'no card ' + i };
    card.click();
    return { i, route: S.routes[i].id };
  });
  console.log('picked', JSON.stringify(picked));
  if (picked.fatal) throw new Error(picked.fatal);
  await sleep(500);
  await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  await p.evaluate(() => {
    const S = window.__sim;
    if (S.G.onboardOpen && typeof S.onboardFinish === 'function') S.onboardFinish();
    const skip = document.getElementById('obSkip'); if (skip) skip.click();
    const h = document.getElementById('hud'); if (h) h.style.display = 'none';
  });
  await sleep(500);
  const info = await p.evaluate(() => {
    const S = window.__sim;
    const tr = S.train;
    if (!tr) return { fatal: 'no player train' };
    const stat = t => {
      let meshes = 0, tris = 0; const mats = new Set(), texs = new Set();
      let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
      t.group.updateMatrixWorld(true);
      t.group.traverse(o => {
        if (!o.isMesh || !o.geometry) return; meshes++;
        mats.add(o.material.uuid); if (o.material.map) texs.add(o.material.map.uuid);
        const g = o.geometry; tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        if (o.userData.carShell) { g.computeBoundingBox(); const bb = g.boundingBox;   /* 几何已预变换到车厢局部坐标 */
          minX = Math.min(minX, bb.min.x); minY = Math.min(minY, bb.min.y); minZ = Math.min(minZ, bb.min.z); maxX = Math.max(maxX, bb.max.x); maxY = Math.max(maxY, bb.max.y); maxZ = Math.max(maxZ, bb.max.z); }
      });
      return { meshes, tris: Math.round(tris), materials: mats.size, textures: texs.size, model: t.line && t.line.model, cars: t.cars.length,
        doorSets: t.doorSets.length, leaves: (t.doorSets[0] && t.doorSets[0].crh3a ? t.doorSets[0].crh3a.leaves.length : -1),
        shellBox: { x: [+minX.toFixed(2), +maxX.toFixed(2)], y: [+minY.toFixed(2), +maxY.toFixed(2)], z: [+minZ.toFixed(2), +maxZ.toFixed(2)] } };
    };
    return { player: stat(tr) };
  });
  console.log(JSON.stringify(info));
  const orbitShots = [
    ['side', Math.PI / 2, 0.10, 78],
    ['q34', 0.85, 0.26, 46],
    ['nose', 0.30, 0.16, 30],
    ['top', 0.02, 0.85, 46]
  ];
  for (const [name, az, el, dist] of orbitShots) {
    await p.evaluate((az, el, dist) => {
      const S = window.__sim; S.G.camMode = 2; S.G.orbit.az = az; S.G.orbit.el = el; S.G.orbit.dist = dist;
      if (typeof S.snapCam === 'function') S.snapCam();
    }, az, el, dist);
    await sleep(2600);
    await p.screenshot({ path: path.join(T.SHOTS, 'crh3a_' + name + '.png') });
  }
  /* 开门（站台侧）后同机位再拍 */
  await p.evaluate(() => {
    const S = window.__sim; S.G.camMode = 2; S.G.orbit.az = Math.PI / 2; S.G.orbit.el = 0.10; S.G.orbit.dist = 52;
    if (S.train && S.train.setDoorT) S.train.setDoorT(1);
    if (typeof S.snapCam === 'function') S.snapCam();
  });
  await sleep(2600);
  await p.screenshot({ path: path.join(T.SHOTS, 'crh3a_side_open.png') });
  /* 司机室视角：检查模型车头与项目司机室是否重叠 */
  await p.evaluate(() => { const S = window.__sim; S.G.camMode = 0; if (typeof S.snapCam === 'function') S.snapCam(); });
  await sleep(2600);
  await p.screenshot({ path: path.join(T.SHOTS, 'crh3a_cab.png') });
  console.log(JSON.stringify({ errs: errs.slice(0, 6) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

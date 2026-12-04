/* 11 号线移植模型验证：node tests/l11_shot.js
   走真实启动流程选 11 号线交路，检查玩家车与 AI 车的几何，拍外观与车内 */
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
    const i = (S.routes || []).findIndex(r => r.id === 'full11' || r.id === 'br11');
    if (i < 0) return { fatal: 'no L11 route', ids: (S.routes || []).slice(0, 5).map(r => r.id) };
    const card = document.querySelector('.route-card[data-i="' + i + '"]');
    if (!card) return { fatal: 'no card ' + i };
    card.click();
    return { i, route: S.routes[i].id };
  });
  console.log(JSON.stringify(picked));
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
        if (o.userData.carShell) { g.computeBoundingBox(); const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
          minX = Math.min(minX, bb.min.x); minY = Math.min(minY, bb.min.y); minZ = Math.min(minZ, bb.min.z); maxX = Math.max(maxX, bb.max.x); maxY = Math.max(maxY, bb.max.y); maxZ = Math.max(maxZ, bb.max.z); }
      });
      return { meshes, tris: Math.round(tris), materials: mats.size, textures: texs.size, model: t.line && t.line.model, cars: t.cars.length,
        doorSets: t.doorSets.length, shellBox: { x: [+minX.toFixed(2), +maxX.toFixed(2)], y: [+minY.toFixed(2), +maxY.toFixed(2)], z: [+minZ.toFixed(2), +maxZ.toFixed(2)] } };
    };
    const ai = (S.aiTrains || []).filter(a => a.train && a.train.line && a.train.line.id === 'L11').slice(0, 2).map(a => stat(a.train));
    return { player: stat(tr), aiCount: (S.aiTrains || []).length, aiL11: ai };
  });
  console.log(JSON.stringify(info));
  /* 外观：把相机放到玩家车侧后方 */
  const shots = [
    ['side', 2], ['q34', 3], ['far', 4]
  ];
  for (const [name, mode] of shots) {
    await p.evaluate((mode) => { const S = window.__sim; S.G.camMode = mode; if (typeof S.snapCam === 'function') S.snapCam(); }, mode);
    await sleep(3500);
    await p.screenshot({ path: path.join(T.SHOTS, 'l11_' + name + '.png') });
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 5) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

/* CRH3A 车门开合像素对比：node tests/crh3a_door_open_check.js
   同一机位分别渲染 doorT=0 / doorT=1，比较门洞区域差异像素，确认每道门都真的打开 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1600, height: 500 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  const render = async (t) => p.evaluate((t) => {
    const S = window.__sim; const tr = S.train;
    if (tr.setDoorT) tr.setDoorT(t);
    const scn = S.scene, r = S.renderer;
    const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
    const scene = new Sc();
    scene.environment = scn.environment;
    const HL = scn.children.find(o => o.isHemisphereLight), DL = scn.children.find(o => o.isDirectionalLight);
    if (HL) scene.add(new (HL.constructor)(0xffffff, 0xa0a0a0, 3.0));
    if (DL) { const dl = new (DL.constructor)(0xffffff, 2.4); dl.position.set(30, 50, 20); scene.add(dl); }
    const inv = new M4().copy(tr.group.matrixWorld).invert();
    const root = new G3(); scene.add(root);
    const car = tr.cars[1];
    car.group.updateMatrixWorld(true);
    car.group.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry;
      if (!g || !g.attributes || !g.attributes.position || g.attributes.position.count < 6) return;
      if (!o.userData.carShell && !(o.material && o.material.map) ) return;
      const m = new o.constructor(g, o.material);
      m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
      m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix();
      root.add(m);
    });
    root.updateMatrixWorld(true);
    const V3 = tr.group.position.constructor;
    const cw = new V3(); car.group.getWorldPosition(cw);
    const c = cw.applyMatrix4(inv);
    const w = 1600, h = 500;
    const sz = r.getSize(new V3());
    r.setSize(w, h, false);
    const cam = new Cam(38, w / h, 0.05, 300);
    cam.position.set(c.x + 9.0, c.y + 1.9, c.z + 0.2);
    cam.lookAt(c.x, c.y + 1.9, c.z);
    cam.updateProjectionMatrix();
    scene.updateMatrixWorld(true);
    const gl = r.getContext();
    r.setClearColor(0x203038, 1);
    r.render(scene, cam);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    r.setSize(sz.x, sz.y, false);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) { const s = (h - 1 - y) * w * 4, d = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[d + x] = px[s + x]; }
    ctx.putImageData(img, 0, 0);
    return { url: cv.toDataURL('image/png'), raw: Array.from(px) };
  }, t);
  const closed = await render(0);
  const open = await render(1);
  fs.writeFileSync(path.join(T.SHOTS, 'crh3a_door_closed.png'), Buffer.from(closed.url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(T.SHOTS, 'crh3a_door_open.png'), Buffer.from(open.url.split(',')[1], 'base64'));
  let diff = 0;
  for (let i = 0; i < closed.raw.length; i += 4) {
    if (Math.abs(closed.raw[i] - open.raw[i]) + Math.abs(closed.raw[i+1] - open.raw[i+1]) + Math.abs(closed.raw[i+2] - open.raw[i+2]) > 40) diff++;
  }
  const total = closed.raw.length / 4;
  console.log(JSON.stringify({ diffPx: diff, ratio: +(diff / total * 100).toFixed(2), errs: errs.slice(0, 4) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

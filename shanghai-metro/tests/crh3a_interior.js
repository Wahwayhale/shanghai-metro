/* CRH3A 车内/车门验证：node tests/crh3a_interior.js
   开门后从站台侧拍车门与车内，检查门叶齐开、乘客坐姿 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1280, height: 720 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  await p.evaluate(() => {
    const S = window.__sim;
    if (S.G.onboardOpen && typeof S.onboardFinish === 'function') S.onboardFinish();
    const skip = document.getElementById('obSkip'); if (skip) skip.click();
    const h = document.getElementById('hud'); if (h) h.style.display = 'none';
    if (S.train && S.train.setDoorT) S.train.setDoorT(1);
  });
  /* 用独立场景 + readPixels 拍车内（与 shell_shot 同法，避免主循环覆盖） */
  await sleep(1200);
  const shots = [
    /* [名称, 相机相对车体中心的 xyz(m), 看向相对 xyz, fov] */
    ['int_door', [0.0, 1.65, 5.6], [0.9, 1.9, -8.0], 62],
    ['int_seats', [0.0, 1.75, 6.4], [-0.9, 1.5, 2.0], 66],
    ['ext_doors_open', [8.5, 1.7, 0.0], [0, 1.9, 0], 46]
  ];
  for (const [name, off, look, fov] of shots) {
    const b64 = await p.evaluate((off, look, fov) => {
      const S = window.__sim; const tr = S.train;
      const scn = S.scene, r = S.renderer;
      const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
      const scene = new Sc();
      scene.environment = scn.environment;
      const HL = scn.children.find(o => o.isHemisphereLight), DL = scn.children.find(o => o.isDirectionalLight);
      if (HL) scene.add(new (HL.constructor)(0xffffff, 0x909090, 2.6));
      if (DL) { const dl = new (DL.constructor)(0xffffff, 2.2); dl.position.set(30, 50, 20); scene.add(dl); }
      const inv = new M4().copy(tr.group.matrixWorld).invert();
      const root = new G3(); scene.add(root);
      /* 第 2 节车（中间车），带内饰与乘客 */
      const car = tr.cars[Math.min(1, tr.cars.length - 1)];
      car.group.updateMatrixWorld(true);
      car.group.traverse(o => {
        if (!o.isMesh) return;
        if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        if (o.geometry.attributes.position.count < 6) return;
        const m = new o.constructor(o.geometry, o.material);
        m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
        m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix();
        root.add(m);
      });
      root.updateMatrixWorld(true);
      const V3 = tr.group.position.constructor;
      const g = car.group;
      const c = new V3(0, 0, 0).applyMatrix4(g.matrixWorld).applyMatrix4(inv);
      const w = 1280, h = 720;
      const sz = r.getSize(new V3());
      r.setSize(w, h, false);
      const cam = new Cam(fov, w / h, 0.05, 400);
      cam.position.set(c.x + off[0], c.y + off[1], c.z + off[2]);
      cam.lookAt(c.x + look[0], c.y + look[1], c.z + look[2]);
      cam.updateProjectionMatrix();
      scene.updateMatrixWorld(true);
      const gl = r.getContext();
      r.setClearColor(0x202a30, 1);
      r.render(scene, cam);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      r.setSize(sz.x, sz.y, false);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) { const s = (h - 1 - y) * w * 4, d = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[d + x] = px[s + x]; }
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    }, off, look, fov);
    require('fs').writeFileSync(path.join(T.SHOTS, 'crh3a_' + name + '.png'), Buffer.from(b64.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 5) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

/* CRH3A 车内近景：node tests/crh3a_cabin_close.js
   只看第 2 节车的内饰与乘客，隐藏车壳外板，用于核对坐姿是否贴合模型座椅 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1280, height: 720 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  await p.evaluate(() => { const S = window.__sim; if (S.train && S.train.setDoorT) S.train.setDoorT(1); });
  await sleep(600);
  const info = await p.evaluate(() => {
    const tr = window.__sim.train;
    const car = tr.cars[Math.min(1, tr.cars.length - 1)];
    car.group.updateMatrixWorld(true);
    const box = new (tr.group.position.constructor)();
    const counts = { int: 0, pax: 0, shell: 0, other: 0 };
    car.group.traverse(o => {
      if (!o.isMesh) return;
      if (o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count > 4) {
        if (o.userData.carShell) counts.shell++;
        else if (o.parent && o.parent.name === 'car-pax') counts.pax++;
        else counts.int++;
      }
    });
    return { cars: tr.cars.length, counts, pos: car.group.getWorldPosition(box).toArray().map(v => +v.toFixed(2)) };
  });
  console.log('info', JSON.stringify(info));
  const shots = [
    ['cabin_side', [4.2, 4.2, 2.0], [0, 1.4, 0], 55],
    ['cabin_front', [0, 2.3, 7.0], [0, 1.3, -2.0], 62]
  ];
  for (const [name, off, look, fov] of shots) {
    const b64 = await p.evaluate((off, look, fov) => {
      const S = window.__sim; const tr = S.train;
      const scn = S.scene, r = S.renderer;
      const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
      const scene = new Sc();
      scene.environment = scn.environment;
      const HL = scn.children.find(o => o.isHemisphereLight), DL = scn.children.find(o => o.isDirectionalLight);
      if (HL) scene.add(new (HL.constructor)(0xffffff, 0xa0a0a0, 3.0));
      if (DL) { const dl = new (DL.constructor)(0xffffff, 2.4); dl.position.set(20, 40, 20); scene.add(dl); }
      const root = new G3(); scene.add(root);
      const car = tr.cars[Math.min(1, tr.cars.length - 1)];
      car.group.updateMatrixWorld(true);
      const inv = new M4().copy(tr.group.matrixWorld).invert();
      /* 只取内饰与乘客，隐藏外车壳，避免车皮挡住视线 */
      car.group.traverse(o => {
        if (!o.isMesh || o.userData.carShell) return;
        const g = o.geometry;
        if (!g || !g.attributes || !g.attributes.position || g.attributes.position.count < 6) return;
        const isPax = o.parent && o.parent.name === 'car-pax';
        const isInt = o.material && o.material.map && !o.material.map.isCanvasTexture && !isPax;
        if (!isPax && !isInt) return;
        const m = new o.constructor(g, o.material);
        m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
        m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix();
        root.add(m);
      });
      root.updateMatrixWorld(true);
      const V3 = tr.group.position.constructor;
      const c = new V3(0, 0, 0);
      const cw = new V3();
      car.group.getWorldPosition(cw);
      c.copy(cw).applyMatrix4(inv);
      const w = 1280, h = 720;
      const sz = r.getSize(new V3());
      r.setSize(w, h, false);
      const cam = new Cam(fov, w / h, 0.05, 300);
      cam.position.set(c.x + off[0], c.y + off[1], c.z + off[2]);
      cam.lookAt(c.x + look[0], c.y + look[1], c.z + look[2]);
      cam.updateProjectionMatrix();
      scene.updateMatrixWorld(true);
      const gl = r.getContext();
      r.setClearColor(0x1a2228, 1);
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
    fs.writeFileSync(path.join(T.SHOTS, 'crh3a_' + name + '.png'), Buffer.from(b64.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 4) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

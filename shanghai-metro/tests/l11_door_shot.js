/* L11 车门开合对比图：把一节车单独渲染，拍同一处车门在 t=0 / t=1 的状态。
   node tests/l11_door_shot.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1400, height: 700 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = (window.__sim.routes || []).findIndex(r => r.id === 'full11'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  const setup = await p.evaluate(() => {
    const S = window.__sim; const scn = S.scene; const r = S.renderer; const t = S.train;
    /* 不依赖 window.THREE：从现有对象反向借构造器（同 l11_shell_shot.js） */
    const Sc = scn.constructor;
    const Cam = S.camera.constructor;
    const G3 = t.group.constructor;
    let Col = null;
    scn.traverse(o => { if (o.material && o.material.color && !Col) Col = o.material.color.constructor; });
    if (!Col) Col = scn.background && scn.background.constructor;
    const LightCtor = scn.children.find(o => o.isHemisphereLight) ? scn.children.find(o => o.isHemisphereLight).constructor : null;
    const DirCtor = scn.children.find(o => o.isDirectionalLight) ? scn.children.find(o => o.isDirectionalLight).constructor : null;
    const T3 = {
      Scene: Sc, Color: Col, Group: G3, PerspectiveCamera: Cam,
      Vector3: t.group.position.constructor,
      Box3: (t.group.position.constructor === Object) ? null : null
    };
    const V3 = t.group.position.constructor;
    const M4 = t.group.matrix.constructor;
    const scene = new Sc();
    scene.background = Col ? new Col(0x26333d) : null;
    scene.environment = scn.environment;
    if (LightCtor) scene.add(new LightCtor(0xffffff, 0x9aa7b0, 2.8));
    if (DirCtor) { const d1 = new DirCtor(0xffffff, 2.4); d1.position.set(30, 40, 20); scene.add(d1);
                   const d2 = new DirCtor(0xffffff, 1.4); d2.position.set(-30, 20, -20); scene.add(d2); }
    /* 克隆第一节车，位置归零 */
    const g = t.cars[0].group.clone(true);
    g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1);
    g.updateMatrixWorld(true);
    scene.add(g);
    window.__DS = { scene, g, T3, r, Sc, Col, Cam, V3, M4 };
    return { ok: true, cars: t.cars.length };
  });
  console.log('setup', JSON.stringify(setup));
  if (setup.fatal) { await b.close(); return; }
  /* 门叶在克隆体里按「同一几何+同一材质+同一初始位置」定位不易，改为直接改原车门再克隆 */
  for (const [name, tv] of [['closed', 0], ['open', 1]]) {
    const shot = await p.evaluate((tv) => {
      const S = window.__sim; const t = S.train;
      t.updateDoorSet(t.doorSets[0], tv);
      const X = window.__DS; const T3 = X.T3;
      /* 用当前（已设置门位）的整车重新克隆 */
      X.scene.remove(X.g);
      const g = t.cars[0].group.clone(true);
      g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1);
      g.updateMatrixWorld(true);
      X.scene.add(g); X.g = g;
      X.scene.updateMatrixWorld(true);
      const size = [23.6, 3.8, 3.0];
      /* 正对第一个车门（本地 z=-9.7）从车外侧看 */
      const cam = new X.Cam(42, 1400 / 700, 0.05, 400);
      cam.position.set(-6.2, 2.3, -9.7);
      cam.lookAt(0, 1.9, -9.7);
      cam.updateProjectionMatrix();
      X.r.render(X.scene, cam);
      const gl = X.r.getContext();
      const w = 1400, h = 700;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) { const s = (h - 1 - y) * w * 4, d = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[d + x] = px[s + x]; }
      ctx.putImageData(img, 0, 0);
      return { url: cv.toDataURL('image/png'), size };
    }, tv);
    fs.writeFileSync(path.join(T.SHOTS, 'l11door_' + name + '.png'), Buffer.from(shot.url.split(',')[1], 'base64'));
    console.log(name, JSON.stringify(shot.size));
  }
  console.log('errors', JSON.stringify(errs.slice(0, 3)));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

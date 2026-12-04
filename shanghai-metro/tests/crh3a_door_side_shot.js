/* CRH3A 车门外部近景：node tests/crh3a_door_side_shot.js
   隔离渲染列车（车壳 + 带贴图部件），从车外正对车门拍关门/开门两张：
     - 中间车 +X 侧（原来两片叶会互换位置的一侧）
     - 头车 -X 侧（原来整侧没有门叶）
   输出 shots/crh3a_doorside_<name>_closed.png / _open.png，供人工复核门叶是否真的分开。
   几何断言在 tests/unit/crh3a_doors.test.js，这里只做视觉。 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 640, height: 360 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2200);
  await p.evaluate(() => { const i = window.__sim.routes.findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1200);
  /* 相机垂直正对两道门的中点（车外 8 m），门叶分合最清楚 */
  const shots = [
    ['mid_plusx', 1, 1, 0],       // 中间车，+X 侧（z=0 门）
    ['head_minusx', 0, -1, -4.0], // 头车，-X 侧：z=0 与 z=-8.08 两道门之间
    ['tail_plusx', 3, 1, 4.0]     // 尾车，+X 侧：z=0 与 z=+8.08 两道门之间
  ];
  for (const [name, ci, side, midDz] of shots) {
    const render = async (t) => p.evaluate((t, ci, side, midDz) => {
      const S = window.__sim; const tr = S.train;
      if (tr.setDoorT) tr.setDoorT(t);
      const scn = S.scene, r = S.renderer;
      const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
      const scene = new Sc();
      scene.environment = scn.environment;
      const HL = scn.children.find(o => o.isHemisphereLight), DL = scn.children.find(o => o.isDirectionalLight);
      if (HL) scene.add(new (HL.constructor)(0xffffff, 0xa0a0a0, 3.0));
      if (DL) { const dl = new (DL.constructor)(0xffffff, 2.4); dl.position.set(side * 30, 50, 20); scene.add(dl); }
      const inv = new M4().copy(tr.group.matrixWorld).invert();
      const root = new G3(); scene.add(root);
      const car = tr.cars[ci];
      car.group.updateMatrixWorld(true);
      car.group.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry;
        if (!g || !g.attributes || !g.attributes.position || g.attributes.position.count < 6) return;
        if (!o.userData.carShell && !(o.material && o.material.map)) return;
        const m = new o.constructor(g, o.material);
        m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
        m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix();
        root.add(m);
      });
      root.updateMatrixWorld(true);
      const V3 = tr.group.position.constructor;
      /* 车厢 group 按各自转向架姿态摆在世界坐标下（弯道处相对列车组有旋转），
         机位必须按车厢自身坐标系给出，再换算到隔离场景（= 列车组坐标系）。 */
      const carM = new M4().multiplyMatrices(inv, car.group.matrixWorld);
      const toScene = (lx, ly, lz) => new V3(lx, ly, lz).applyMatrix4(carM);
      const w = 1600, h = 600;
      const sz = r.getSize(new V3());
      r.setSize(w, h, false);
      const cam = new Cam(30, w / h, 0.05, 300);
      /* 站在车外 8 m 垂直正对两道门的中点，关门/开门差异最明显 */
      cam.position.copy(toScene(side * 8.0, 2.0, midDz));
      cam.lookAt(toScene(0, 2.0, midDz));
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
    }, t, ci, side, midDz);
    const closed = await render(0);
    const open = await render(1);
    fs.writeFileSync(path.join(T.SHOTS, `crh3a_doorside_${name}_closed.png`), Buffer.from(closed.url.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(T.SHOTS, `crh3a_doorside_${name}_open.png`), Buffer.from(open.url.split(',')[1], 'base64'));
    let diff = 0;
    for (let i = 0; i < closed.raw.length; i += 4) {
      if (Math.abs(closed.raw[i] - open.raw[i]) + Math.abs(closed.raw[i + 1] - open.raw[i + 1]) + Math.abs(closed.raw[i + 2] - open.raw[i + 2]) > 40) diff++;
    }
    console.log(JSON.stringify({ name, car: ci, side, diffPx: diff, ratio: +(diff / (closed.raw.length / 4) * 100).toFixed(2) }));
  }
  console.log('errs', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });



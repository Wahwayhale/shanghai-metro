/* 3 号线车壳隔离渲染：把玩家车上来自 51_l3.js 的车壳 mesh 克隆到独立场景渲染，
   输出 PNG 供人工复核。node tests/l3_shell_shot.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1600, height: 500 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 180000 });
  await sleep(2500);
  const routes = await p.evaluate(() => (window.__sim.routes || []).map(r => r.id));
  const rid = routes.find(r => /^full3$/i.test(r)) || routes.find(r => /3/.test(r));
  console.log('route', rid);
  await p.evaluate((rid) => { const i = (window.__sim.routes || []).findIndex(r => r.id === rid); document.querySelector('.route-card[data-i="' + i + '"]').click(); }, rid);
  await sleep(500); await p.click('#startBtn'); await sleep(600); await p.click('#brGo');
  for (let i = 0; i < 180; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  const info = await p.evaluate(() => {
    const S = window.__sim; const tr = S.train; const scn = S.scene; const r = S.renderer;
    const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
    const scene = new Sc();
    scene.environment = scn.environment;
    const HL = scn.children.find(o => o.isHemisphereLight); const DL = scn.children.find(o => o.isDirectionalLight);
    if (HL) scene.add(new HL.constructor(0xffffff, 0x808080, 2.2));
    if (DL) { const dl = new DL.constructor(0xffffff, 2.4); dl.position.set(40, 60, 30); scene.add(dl); }
    const shell = [];
    tr.cars.forEach(car => { car.group.updateMatrixWorld(true); car.group.traverse(o => {
      if (!o.isMesh || !o.userData.carShell) return;
      const g = o.geometry; if (!g.attributes.position || g.attributes.position.count < 8) return;
      shell.push(o);
    }); });
    const inv = new M4().copy(tr.group.matrixWorld).invert();
    const root = new G3(); scene.add(root);
    let texOk = 0, tri = 0;
    for (const o of shell) { const m = o.clone(); m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld)); m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix(); root.add(m);
      if (o.material.map && o.material.map.image && o.material.map.image.width) texOk++;
      tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }
    root.updateMatrixWorld(true);
    const mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9], V3 = tr.group.position.constructor, v = new V3();
    root.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); mn[0]=Math.min(mn[0],v.x); mn[1]=Math.min(mn[1],v.y); mn[2]=Math.min(mn[2],v.z); mx[0]=Math.max(mx[0],v.x); mx[1]=Math.max(mx[1],v.y); mx[2]=Math.max(mx[2],v.z); } });
    const c = new V3((mn[0]+mx[0])/2, (mn[1]+mx[1])/2, (mn[2]+mx[2])/2);
    window.__shell = { scene, r, Cam, V3, c, len: mx[2]-mn[2], w: mx[0]-mn[0], h: mx[1]-mn[1], n: shell.length, texOk, tri, box: [mn.map(x => +x.toFixed(2)), mx.map(x => +x.toFixed(2))] };
    return { shell: shell.length, texOk, tri, box: [mn.map(x => +x.toFixed(2)), mx.map(x => +x.toFixed(2))], carCount: tr.cars.length, model: tr.line && tr.line.model };
  });
  console.log(JSON.stringify(info));
  const shots = [
    ['side', [0, 0.4, 92], 0, 1600, 500, 40],
    ['q34', [46, 22, 58], 0, 1600, 500, 40],
    ['nose', [0, 1.0, 20], 0, 900, 900, 32],
    ['car', [0, 1.2, 30], 0, 1600, 500, 38],
    ['top', [0.01, 90, 0.01], 0, 1600, 500, 40],
    ['interior', [0, 2.4, 6], 0, 1200, 800, 60],
  ];
  for (const [name, off, dz, w, h, fov] of shots) {
    const b64 = await p.evaluate((off, dz, w, h, fov) => {
      const X = window.__shell; const r = X.r; const c = X.c;
      const sz = r.getSize(new X.V3());
      r.setSize(w, h, false);
      const cam = new X.Cam(fov, w / h, 0.1, 600);
      cam.position.set(c.x + off[0], c.y + off[1], c.z + off[2] + dz); cam.lookAt(c.x, c.y, c.z + dz); cam.updateProjectionMatrix();
      X.scene.updateMatrixWorld(true);
      const gl = r.getContext();
      r.setClearColor(0x2a3a44, 1);
      r.render(X.scene, cam);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      r.setSize(sz.x, sz.y, false);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) { const s = (h - 1 - y) * w * 4, d = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[d + x] = px[s + x]; }
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    }, off, dz, w, h, fov);
    fs.writeFileSync(path.join(T.SHOTS, 'l3shell_' + name + '.png'), Buffer.from(b64.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 6) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

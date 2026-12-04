/* 市域机场线 CRH3A 车壳隔离渲染：把车壳/门叶克隆到独立场景，readPixels 读帧输出 PNG。
   node tests/crh3a_shell_shot.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1600, height: 400 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 120000 });
  await sleep(2000);
  await p.evaluate(() => { const i = (window.__sim.routes || []).findIndex(r => r.id === 'full51'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(400); await p.click('#startBtn'); await sleep(500); await p.click('#brGo');
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1000);
  await p.evaluate(() => {
    const S = window.__sim; const tr = S.train; const scn = S.scene; const r = S.renderer;
    const Sc = scn.constructor, Cam = S.camera.constructor, G3 = tr.group.constructor, M4 = tr.group.matrix.constructor;
    const scene = new Sc();
    scene.environment = scn.environment;
    const HL = scn.children.find(o => o.isHemisphereLight), DL = scn.children.find(o => o.isDirectionalLight);
    if (HL) scene.add(new (HL.constructor)(0xffffff, 0x808080, 2.4));
    if (DL) { const dl = new (DL.constructor)(0xffffff, 2.6); dl.position.set(40, 60, 30); scene.add(dl); }
    const shell = [];
    tr.cars.forEach(car => { car.group.updateMatrixWorld(true); car.group.traverse(o => {
      if (!o.isMesh || !o.userData.carShell || !o.material || !o.material.map) return;
      const g = o.geometry; if (g.parameters) return;
      if (!g.attributes.position || g.attributes.position.count < 8) return;
      shell.push(o);
    }); });
    const inv = new M4().copy(tr.group.matrixWorld).invert();
    const root = new G3(); scene.add(root);
    let texOk = 0;
    for (const o of shell) { const m = o.clone(); m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld)); m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix(); root.add(m);
      if (o.material.map.image && o.material.map.image.width) texOk++; }
    /* 门叶：记录原始局部位置，供开门镜头平移（沿列车长轴） */
    const leaves = [];
    const set0 = tr.doorSets[0] && tr.doorSets[0].crh3a;
    if (set0) for (const L of set0.leaves) {
      const o = L.mesh; const m = o.clone();
      m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
      m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix(); root.add(m);
      leaves.push({ m, base: m.position.clone(), side: L.side, dir: L.dir, slide: L.slide });
    }
    window.__leaves = leaves;
    /* 动态显示面（车号/电显）：MeshBasicMaterial + CanvasTexture，几何已是世界变换后的局部坐标 */
    const dyn = [];
    tr.cars.forEach(car => { car.group.updateMatrixWorld(true); car.group.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.map || !o.material.map.isCanvasTexture) return;
      const m = o.clone();
      m.matrix.copy(new M4().multiplyMatrices(inv, o.matrixWorld));
      m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix(); root.add(m);
      dyn.push(m);
    }); });
    window.__dynCount = dyn.length;
    /* 记录每个动态面的世界包围盒中心，供特写机位 */
    const V3b = tr.group.position.constructor;
    window.__dynInfo = dyn.map(m => {
      m.updateMatrixWorld(true);
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      const c = bb.getCenter(new V3b());
      return { c: [c.x, c.y, c.z].map(v => +v.toFixed(2)), size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map(v => +v.toFixed(2)), canvas: m.material.map.image.width + 'x' + m.material.map.image.height };
    });
    root.updateMatrixWorld(true);
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], V3 = tr.group.position.constructor, v = new V3();
    root.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); mn[0] = Math.min(mn[0], v.x); mn[1] = Math.min(mn[1], v.y); mn[2] = Math.min(mn[2], v.z); mx[0] = Math.max(mx[0], v.x); mx[1] = Math.max(mx[1], v.y); mx[2] = Math.max(mx[2], v.z); } });
    const c = new V3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    /* 列车朝向随线路而变（full51 沿世界 X 轴）：按包围盒长轴自动确定纵向 */
    const axis = (mx[0] - mn[0]) >= (mx[2] - mn[2]) ? 'x' : 'z';
    window.__shell = { scene, r, Cam, V3, c, axis, mn, mx, len: Math.max(mx[0] - mn[0], mx[2] - mn[2]), h: mx[1] - mn[1], n: shell.length, texOk, box: [mn.map(x => +x.toFixed(2)), mx.map(x => +x.toFixed(2))] };
  });
  console.log(JSON.stringify(await p.evaluate(() => { const X = window.__shell; return { shell: X.n, texOk: X.texOk, dyn: window.__dynCount, box: X.box, len: +X.len.toFixed(2), h: +X.h.toFixed(2) }; })));
  console.log('dynInfo', JSON.stringify(await p.evaluate(() => window.__dynInfo.slice(0, 10))));
  /* [名称, 横向偏移, 高度偏移, 纵向偏移, 看向的纵向偏移, 宽, 高, fov]；纵向沿长轴 */
  const shots = [
    ['side', 120, 0.6, 0, 0, 1600, 400, 36],
    ['q34', 74, 30, 62, 0, 1600, 400, 36],
    ['nose', 0, 1.2, 26, 0, 900, 700, 32],
    ['car', 36, 1.4, -24, -24, 1200, 600, 36],
    ['top', 0.01, 120, 0.01, 0, 1600, 400, 36],
  ];
  /* 动态显示特写：直接用 dynInfo 的世界中心 + 法向偏移 */
  const dynShots = await p.evaluate(() => {
    const info = window.__dynInfo;
    const lcd = info.find(d => d.canvas === '1024x352' && d.size[2] > 4);
    const carno = info.find(d => d.canvas === '224x64' && d.size[0] > 0.5);
    const tn = info.find(d => d.canvas === '224x64' && d.size[2] > 0.5 && d.size[0] < 0.5);
    const out = [];
    if (lcd) out.push(['lcd', lcd.c, [0, 0.5, 4.5]]);
    if (carno) out.push(['carno', carno.c, [0, 0.2, 2.2]]);
    if (tn) out.push(['trainno', tn.c, [2.2, 0.2, 0]]);
    return out;
  });
  for (const [name, c, off] of dynShots) {
    const b64 = await p.evaluate((c, off) => {
      const X = window.__shell; const r = X.r;
      const sz = r.getSize(new X.V3());
      const w = 1000, h = 500;
      r.setSize(w, h, false);
      const cam = new X.Cam(30, w / h, 0.05, 900);
      cam.position.set(c[0] + off[0], c[1] + off[1], c[2] + off[2]);
      cam.lookAt(c[0], c[1], c[2]); cam.updateProjectionMatrix();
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
    }, c, off);
    fs.writeFileSync(path.join(T.SHOTS, 'crh3ashell_' + name + '.png'), Buffer.from(b64.split(',')[1], 'base64'));
  }
  for (const [name, lat, up, lon, lookLon, w, h, fov] of shots) {
    const b64 = await p.evaluate((lat, up, lon, lookLon, w, h, fov) => {
      const X = window.__shell; const r = X.r; const c = X.c;
      const sz = r.getSize(new X.V3());
      r.setSize(w, h, false);
      const cam = new X.Cam(fov, w / h, 0.1, 900);
      const P = (l, u, t) => X.axis === 'x' ? [c.x + l, c.y + u, c.z + t] : [c.x + t, c.y + u, c.z + l];
      const eye = P(lon, up, lat), look = P(lookLon, 0, 0);
      cam.position.set(...eye); cam.lookAt(...look); cam.updateProjectionMatrix();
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
    }, lat, up, lon, lookLon, w, h, fov);
    fs.writeFileSync(path.join(T.SHOTS, 'crh3ashell_' + name + '.png'), Buffer.from(b64.split(',')[1], 'base64'));
  }
  /* 开门对比：把门叶沿长轴按 dir*slide 平移后同机位再拍 */
  const doorShots = [['car', 36, 1.4, -24, -24, 1200, 600, 36]];
  for (const open of [1]) {
    await p.evaluate((open) => {
      const X = window.__shell;
      for (const L of window.__leaves) {
        const d = L.dir * L.slide * open;
        L.m.position.copy(L.base);
        if (X.axis === 'x') L.m.position.x += d; else L.m.position.z += d;
      }
      X.scene.updateMatrixWorld(true);
    }, open);
    for (const [name, lat, up, lon, lookLon, w, h, fov] of doorShots) {
      const b64 = await p.evaluate((lat, up, lon, lookLon, w, h, fov) => {
        const X = window.__shell; const r = X.r; const c = X.c;
        const sz = r.getSize(new X.V3());
        r.setSize(w, h, false);
        const cam = new X.Cam(fov, w / h, 0.1, 900);
        const P = (l, u, t) => X.axis === 'x' ? [c.x + l, c.y + u, c.z + t] : [c.x + t, c.y + u, c.z + l];
        const eye = P(lon, up, lat), look = P(lookLon, 0, 0);
        cam.position.set(...eye); cam.lookAt(...look); cam.updateProjectionMatrix();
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
      }, lat, up, lon, lookLon, w, h, fov);
      fs.writeFileSync(path.join(T.SHOTS, 'crh3ashell_' + name + '_open.png'), Buffer.from(b64.split(',')[1], 'base64'));
    }
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 5) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

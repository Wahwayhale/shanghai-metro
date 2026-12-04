const puppeteer = require('puppeteer-core');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 1280, height: 720 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 180000 });
  await sleep(2200);
  await p.evaluate(() => { const i = (window.__sim.routes || []).findIndex(r => r.id === 'full3'); document.querySelector('.route-card[data-i="' + i + '"]').click(); });
  await sleep(500); await p.click('#startBtn'); await sleep(600); await p.click('#brGo');
  for (let i = 0; i < 180; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  /* 切到外部跟随视角并离屏渲染 */
  const out = await p.evaluate(() => {
    const S = window.__sim, tr = S.train, r = S.renderer, scn = S.scene;
    const V = tr.group.position.constructor;
    const car = tr.cars[2].group;
    const c = car.getWorldPosition(new V());
    const cam = new (S.camera.constructor)(55, 1280 / 720, 0.1, 500);
    cam.position.set(c.x + 26, c.y + 9, c.z + 16);
    cam.lookAt(c.x, c.y + 1.8, c.z);
    cam.updateMatrixWorld(true);
    const w = 1280, h = 720; r.setSize(w, h, false);
    const gl = r.getContext();
    r.setClearColor(0x334455, 1);
    const ac = r.autoClear; r.autoClear = true;
    r.setRenderTarget(null); r.clear(); r.render(scn, cam);
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    r.autoClear = ac;
    let s = 0, dark = 0;
    for (let i = 0; i < px.length; i += 4) { const g2 = (px[i] + px[i+1] + px[i+2]) / 3; s += g2; if (g2 < 12) dark++; }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) { const a = (h - 1 - y) * w * 4, b2 = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[b2 + x] = px[a + x]; }
    ctx.putImageData(img, 0, 0);
    return { mean: +(s / (w * h)).toFixed(1), darkPct: +(100 * dark / (w * h)).toFixed(1), png: cv.toDataURL('image/png') };
  });
  fs.writeFileSync('shots/l3_exterior.png', Buffer.from(out.png.split(',')[1], 'base64'));
  console.log('EXT', JSON.stringify({ mean: out.mean, darkPct: out.darkPct }), JSON.stringify(errs.slice(0, 3)));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const T = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function measure(lineId, tag) {
  const b = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), defaultViewport: { width: 960, height: 540 } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 180000 });
  await sleep(2200);
  await p.evaluate((lineId) => { const i = (window.__sim.routes || []).findIndex(r => r.id === lineId); document.querySelector('.route-card[data-i="' + i + '"]').click(); }, lineId);
  await sleep(500); await p.click('#startBtn'); await sleep(600); await p.click('#brGo');
  for (let i = 0; i < 180; i++) { await sleep(1000); if (await p.evaluate(() => window.__sim.G.mode) === 'driving') break; }
  await sleep(1500);
  const out = await p.evaluate(() => {
    const S = window.__sim, r = S.renderer, scn = S.scene, cam = S.camera;
    const w = 960, h = 540; r.setSize(w, h, false);
    const gl = r.getContext();
    r.setClearColor(0x000000, 1);
    const ac = r.autoClear; r.autoClear = true;
    r.setRenderTarget(null); r.clear(); r.render(scn, cam);
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    r.autoClear = ac;
    let s = 0, dark = 0, bright = 0;
    for (let i = 0; i < px.length; i += 4) { const g2 = (px[i] + px[i+1] + px[i+2]) / 3; s += g2; if (g2 < 12) dark++; if (g2 > 60) bright++; }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) { const a = (h - 1 - y) * w * 4, b2 = y * w * 4; for (let x = 0; x < w * 4; x++) img.data[b2 + x] = px[a + x]; }
    ctx.putImageData(img, 0, 0);
    return { model: S.train.line.model, mean: +(s / (w * h)).toFixed(1), darkPct: +(100 * dark / (w * h)).toFixed(1), brightPct: +(100 * bright / (w * h)).toFixed(1), png: cv.toDataURL('image/png') };
  });
  fs.writeFileSync('shots/off_' + tag + '.png', Buffer.from(out.png.split(',')[1], 'base64'));
  delete out.png;
  console.log(tag, JSON.stringify(out), JSON.stringify(errs.slice(0, 3)));
  await b.close();
}
(async () => { await measure('full1', 'line1'); await measure('full3', 'line3'); })().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

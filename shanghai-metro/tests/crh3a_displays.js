/* 验证 CRH3A 电显/车号画布内容：把 CanvasTexture 的 canvas 直接导出成 PNG。
   node tests/crh3a_displays.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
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
  /* 让 tick 至少刷新一次电显 */
  await sleep(1500);
  const info = await p.evaluate(() => {
    const tr = window.__sim.train;
    if (!tr || !tr._crh3aDisplays) return { fatal: 'no displays' };
    const d0 = tr._crh3aDisplays[0];
    /* 4 倍放大导出，便于人眼核对小画布上的文字 */
    const zoom = (cv, k) => {
      const z = document.createElement('canvas');
      z.width = cv.width * k; z.height = cv.height * k;
      const c = z.getContext('2d');
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, z.width, z.height);   /* 白底，避免透明被预览器吞掉 */
      c.imageSmoothingEnabled = false;
      c.drawImage(cv, 0, 0, z.width, z.height);
      return z;
    };
    const stat = cv => {
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let ink = 0; const seen = new Set();
      for (let i = 0; i < d.length; i += 4) {
        const opaque = d[i + 3] > 128;
        if (opaque && (d[i] < 120 || d[i + 1] < 120 || d[i + 2] < 120)) ink++;
        if (seen.size < 2000) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
      }
      return { w: cv.width, h: cv.height, ink, colors: seen.size };
    };
    /* 字体与文字实测：确认 Canvas 真的画出了车号 */
    const probe = (() => {
      const cv = document.createElement('canvas'); cv.width = 224; cv.height = 64;
      const ctx = cv.getContext('2d');
      const font = 'bold 30px ' + (typeof CRH3A_FONT !== 'undefined' ? CRH3A_FONT : 'sans-serif');
      ctx.font = font;
      const m = ctx.measureText('JC4051');
      return { font, fontOk: ctx.font, width: Math.round(m.width), trainNo: (tr._crh3aRouteInfo || {}).trainNo };
    })();
    return {
      probe,
      count: tr._crh3aDisplays.length,
      route: tr._crh3aRouteInfo,
      lcd: d0.lcd ? { stat: stat(d0.lcd.cv), png: zoom(d0.lcd.cv, 2).toDataURL('image/png') } : null,
      car: d0.carTex ? { stat: stat(d0.carTex.cv), png: zoom(d0.carTex.cv, 4).toDataURL('image/png') } : null,
      train: d0.trainTex ? { stat: stat(d0.trainTex.cv), png: zoom(d0.trainTex.cv, 4).toDataURL('image/png') } : null
    };
  });
  if (info.fatal) { console.log(JSON.stringify({ fatal: info.fatal })); process.exit(1); }
  for (const k of ['lcd', 'car', 'train']) {
    if (!info[k]) continue;
    fs.writeFileSync(path.join(T.SHOTS, 'crh3a_canvas_' + k + '.png'), Buffer.from(info[k].png.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({
    probe: info.probe, count: info.count, route: info.route,
    lcd: info.lcd && info.lcd.stat, car: info.car && info.car.stat, train: info.train && info.train.stat,
    errs: errs.slice(0, 4)
  }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

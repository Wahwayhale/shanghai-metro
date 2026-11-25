/* 换乘通道截图：node tests/corridor_shot.js */
const puppeteer = require('puppeteer-core');
const path = require('path');
const EDGE = require('./testenv').CHROME;
const base = require('./testenv').ROOT;
const file = 'file:///' + path.resolve(base + '/上海地铁模拟驾驶.html').replace(/\\/g, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await puppeteer.launch({
    executablePath: EDGE, headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    defaultViewport: { width: 1280, height: 720 }
  });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(file, { waitUntil: 'load', timeout: 120000 });
  await sleep(2500);
  const idx = await p.evaluate(() => [...document.querySelectorAll('.route-card')]
    .findIndex(c => (c.querySelector('.rc-title')?.innerText || '').includes('南京东路')));
  console.log('cardIdx', idx);
  await p.evaluate(i => document.querySelectorAll('.route-card')[i].click(), idx);
  await sleep(500);
  await p.click('#startBtn'); await sleep(600); await p.click('#brGo');
  let driving = false;
  for (let i = 0; i < 150; i++) {
    await sleep(1000);
    const st = await p.evaluate(() => ({ m: window.__sim && window.__sim.G.mode, err: document.getElementById('loadStep')?.textContent }));
    if (st.m === 'driving') { driving = true; break; }
    if (st.err && st.err.indexOf('构建失败') >= 0) { console.log('BUILD_FAIL', st.err); break; }
  }
  console.log('driving', driving);
  await sleep(900);
  await p.evaluate(() => {
    const S = window.__sim;
    if (S.G.onboardOpen) S.onboardFinish();
    const skip = document.getElementById('obSkip'); if (skip) skip.click();
    S.G.ato = false;
    S.G.s = S.path.stations[0].stopS; S.G.v = 0; S.G.doorsOpen = true; S.G.doorT = 1; S.G.stopState = 'dwell';
    S.G.targetIdx = 0;
  });
  await sleep(500);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })));
  await sleep(800);
  let walk = await p.evaluate(() => !!(window.__sim.G.walk && window.__sim.G.walk.active));
  if (!walk) {
    await p.evaluate(() => { const S = window.__sim; if (typeof S.toggleWalk === 'function') S.toggleWalk(); });
    await sleep(800);
    walk = await p.evaluate(() => !!(window.__sim.G.walk && window.__sim.G.walk.active));
  }
  console.log('walk', walk, 'errors', errs.slice(0, 3));
  await p.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });

  const view = async (x, z, name, yawOff = 0, pitch = 0) => {
    const ok = await p.evaluate(([x, z, yawOff, pitch]) => {
      const S = window.__sim, G = S.G;
      if (!G.walk || !G.walk.active) return false;
      const st = S.path.stations[G.walk.station], f = st.frame;
      G.walk.pos.copy(f.pos).addScaledVector(f.right, x).addScaledVector(f.up, 2.76).addScaledVector(f.tan, z);
      S.clampWalk();
      G.walk.yaw = Math.atan2(-f.tan.x, -f.tan.z) + yawOff;
      G.walk.pitch = pitch;
      G.walk.tpHidden = true;
      return true;
    }, [x, z, yawOff, pitch]);
    await sleep(1400);
    await p.screenshot({ path: base + '/shanghai-metro/shots/' + name + '.png' });
    console.log('shot', name, ok);
    return ok;
  };
  await view(1.4, 71.5, 'tr_entry');
  await view(0.8, 80.0, 'tr_mid');
  await view(0.6, 78.2, 'tr_floor', 0, -0.42);
  await view(1.6, 88.0, 'tr_hall_in');
  await view(-1.6, 93.4, 'tr_hall');
  await view(-2.4, 84.0, 'tr_wall', Math.PI / 2, 0.02);
  const info = await p.evaluate(() => {
    const S = window.__sim, r = S.renderer;
    r.info.reset(); r.render(S.scene, S.camera);
    const st = S.G.walk ? S.path.stations[S.G.walk.station] : null;
    return {
      calls: r.info.render.calls, tris: r.info.render.triangles,
      geos: r.info.memory.geometries, tex: r.info.memory.textures,
      q: S.G.quality, tr: st ? st.tr : null, zh: st ? st.zh : null
    };
  });
  console.log('INFO', JSON.stringify({ info, errors: errs.slice(0, 4) }));
  await b.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

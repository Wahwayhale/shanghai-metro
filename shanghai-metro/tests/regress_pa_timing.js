/* Real L9 arrival timing through public simulation, released desktop and miniapp. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const miniapp = process.argv.includes('--miniapp');
const root = miniapp ? path.join(T.ROOT, 'miniapp/dist') : T.ROOT;
const entry = miniapp ? path.join(root, 'index.html') : T.HTML;
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function previewHtml(source) {
  return source.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '')
    .replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '')
    .replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/,
      (_, src) => '<script type="module" src="' + src + '"></script>');
}
(async () => {
  const before = hash(entry), errors = [], resourceErrors = [];
  const server = http.createServer((req, res) => {
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const file = url === '/' ? entry : path.resolve(root, '.' + url);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404); res.end('not found'); return;
      }
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mp3': 'audio/mpeg', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
      const headers = { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' };
      if (miniapp) headers['Content-Security-Policy'] = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob:";
      res.writeHead(200, headers);
      if (file === entry && miniapp) res.end(previewHtml(fs.readFileSync(file, 'utf8')));
      else fs.createReadStream(file).pipe(res);
    } catch (error) { res.writeHead(500); res.end(String(error)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: T.CHROME, headless: true,
      args: T.launchArgs(['--autoplay-policy=no-user-gesture-required']), protocolTimeout: 240000 });
    const page = await browser.newPage();
    if (miniapp) {
      await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    }
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) resourceErrors.push(response.status() + ' ' + response.url()); });
    await page.evaluateOnNewDocument(() => {
      let seed = 20261201;
      Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.routes, { timeout: 60000 });
    await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      G.quality = 'low'; G.autoQuality = false; G.autoDRS = false; G.mode = 'loading';
      await S.buildService(S.routes.findIndex(route => route.id === 'full9'), false);
      window.requestAnimationFrame = () => 0;
      S.beginDriving();
      if (G.onboardOpen) S.onboardFinish();
      G.shakeOn = false;
    });
    const report = await page.evaluate(async miniapp => {
      const S = window.__sim, G = S.G, a = S.audio, checks = [];
      const expect = (ok, name, detail) => {
        if (!ok) throw new Error(name + ': ' + JSON.stringify(detail));
        checks.push(name);
      };
      const st = S.path.stations.find(station => station.zh === '松江体育中心');
      expect(!!st, 'L9 real station is available');
      const ai = S.aiTrains.find(train => train && !train.dead && train.train);
      expect(!!ai, 'L9 real AI formation is available');
      G.walk = { active: false, station: st.index, direction: 1, pos: st.frame.pos.clone(),
        yaw: 0, pitch: 0, tip: false, tpHidden: false, awayTimer: 0,
        inTrain: null, level: 'platform', ride: null, prompt: null, nearDoor: null };
      a.voiceOn = false; a.stopPA(); a.pausePA(false);
      function driver(distance, speed, dir, reset = true) {
        G.walk.active = false; G.walk.inTrain = null; G.paused = false;
        S.train.dir = dir; G.targetIdx = st.index; G.stopState = 'run';
        G.v = speed; G.s = S.playerStopPos(st) - distance * dir;
        G.ato = false; G.eb = false; G.rollbackTriggered = false; G.respotNeeded = false; G.reverseAuth = false;
        G.doorsOpen = false; G.doorT = 0; G.lever = 0; G.notch = 0; G.fault = null;
        if (reset) { a.stopPA(); a.lastPa = null; G.announced = { ['next' + st.index]: true, ['arrLead' + st.index]: 260 }; }
        S.snapTrain(); S.advance(0);
        return { pa: a.lastPa && { ...a.lastPa }, distance: S.stationDist(), speed: G.v, state: G.stopState };
      }
      function passenger(distance, speed, dir, reset = true) {
        ai.dir = dir; ai.train.dir = dir; ai.idx = st.index; ai.service = null;
        ai.state = 'run'; ai.v = speed; ai.s = ai.stopPosOf(st.index) - distance * dir;
        ai.stops = true; ai.skip = false; ai.holdT = 0; ai.dead = false;
        ai.doorT = 0; ai.doorPhase = 'locked'; ai.entryGap = null;
        G.walk.active = true; G.walk.station = st.index;
        if (reset) {
          a.stopPA(); a.lastPa = null;
          G.walk.inTrain = { trainRef: ai.train, aiRef: ai, carIdx: 0, lx: 0, lz: 0,
            seated: false, enterT: 0, pa: { depS: ai.s, lastDir: dir, lastDoorPhase: null,
              boardedAtIdx: null, announced: { ['next:' + dir + ':' + st.index]: true, ['arrLead:' + dir + ':' + st.index]: 260 } } };
        }
        S.advance(0);
        return { pa: a.lastPa && { ...a.lastPa }, distance: ai.gapToStop(st.index), speed: ai.v, state: ai.state };
      }
      for (const dir of [1, -1]) {
        for (const [mode, run] of [['driver', driver], ['passenger', passenger]]) {
          for (const [distance, speed] of [[160, 0], [160, 1], [160, 20], [80, 1], [40, 0]]) {
            const result = run(distance, speed, dir);
            expect(!result.pa, `${mode} dir=${dir} silent at ${distance}m/${speed}mps`, result);
          }
          let result = run(20, 6, dir);
          expect(result.pa?.kind === 'arr' && result.pa.station === st.zh && result.distance <= 100,
            `${mode} dir=${dir} announces near actual station`, result);
          expect(result.pa.clipOk && result.pa.file === '09号线/006_松江体育中心_到站.mp3',
            `${mode} dir=${dir} selects correct real L9 clip`, result);
          a.lastPa = null;
          result = run(18, 5, dir, false);
          expect(!result.pa, `${mode} dir=${dir} no repeated arrival`, result);
          result = run(0, 0, dir);
          expect(result.pa?.kind === 'arr', `${mode} dir=${dir} stop fallback`, result);
        }
      }
      a.init(); a.voiceOn = true; a.pausePA(false);
      if (a.ctx.state === 'suspended') await a.ctx.resume();
      const playback = driver(20, 6, 1);
      expect(playback.pa?.src === 'mp3' && playback.pa.clipOk, 'Physical approach starts real audio', playback);
      const deadline = performance.now() + 20000;
      let duration = 0;
      while (performance.now() < deadline) {
        if (miniapp) {
          if (a._paBufActive && a._paBuf && a._paBufSrc) { duration = a._paBuf.duration; break; }
        } else {
          const el = a._paAudio;
          if (el?.error) throw new Error('MP3 decode error ' + el.error.code);
          if (el?.readyState === 4 && el.networkState === 1 && !el.paused) { duration = el.duration; break; }
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      expect(Math.abs(duration - 18.84) < 0.12, 'Correct L9 recording loads and plays completely available', { duration });
      a.stopPA();
      return { route: S.routeDef.id, seed: 20261201, simulationStep: 0, checks, duration };
    }, miniapp);
    assert.deepEqual(errors, [], 'Browser errors');
    assert.deepEqual(resourceErrors, [], 'Resource errors');
    assert.equal(hash(entry), before);
    console.log(JSON.stringify({ passed: true, target: miniapp ? 'miniapp mobile strict CSP' : 'ordinary', ...report, errors, resourceErrors, entryUnchanged: true }, null, 2));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    assert.equal(hash(entry), before, 'Regression must not alter released artifact');
  }
})().catch(error => { console.error(error.stack || String(error)); process.exitCode = 1; });

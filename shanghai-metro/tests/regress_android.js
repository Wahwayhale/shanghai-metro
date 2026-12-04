'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const { sessionFromSave } = require('../parts/65_session');
const { PA_DATA } = require('../parts/61_pa_manifest');
const dir = path.join(T.SHOTS, 'ignored/android-audio-fix-20261201');
const assets = path.join(T.ROOT, 'android/build/work/assets');
const entry = path.join(assets, 'index.html');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const report = { checks: [], errors: [], failedRequests: [], blockedMedia: [] };
const check = (name, run) => { run(); report.checks.push(name); console.log('ANDROID_OK ' + name); };
async function blockDirectMedia(page) {
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.resourceType() === 'media' && /\.(?:ogg|mp3)(?:[?#]|$)/.test(req.url())) {
      report.blockedMedia.push(req.url()); void req.abort('failed');
    } else void req.continue();
  });
}
async function probeAudio(page, samples) {
  return page.evaluate(async samples => {
    const a = window.__sim.audio, results = [];
    a.init(); a.voiceOn = true; await a.ctx.resume();
    for (const sample of samples) {
      const { badge, station, kind, clip } = sample;
      a.stopPA(); a.pausePA(false);
      const meta = a.playStationPA(kind, { zh: station }, { lineBadge: badge, destZh: clip[2], isTerm: clip[3].includes('T') });
      if (!meta || !meta.clipOk || meta.file !== clip[0]) throw new Error('Wrong PA selection: ' + JSON.stringify(meta));
      const deadline = performance.now() + 25000;
      while (!(a._paBufSrc && a._paBuf && a.ctx.currentTime - a._paBufStartedAt > 0.06)) {
        if (a._missingPaWarned || performance.now() > deadline) throw new Error('PA failed: ' + JSON.stringify(window.__PA_DIAG_LOG__));
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      let peak = 0;
      const pcm = a._paBuf.getChannelData(0);
      for (let i = 0; i < pcm.length; i += 101) peak = Math.max(peak, Math.abs(pcm[i]));
      results.push({ badge, station, kind, duration: a._paBuf.duration, expected: clip[1], url: window.__PA_AUDIO_URL_MAP__[meta.file], peak });
      if (a._paAudio) throw new Error('Unexpected direct media backend');
    }
    a.stopPA();
    return results;
  }, samples);
}
fs.mkdirSync(dir, { recursive: true });
(async () => {
  assert(fs.existsSync(entry), 'Run npm run build:android first');
  const before = hash(entry);
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (!url.pathname.startsWith('/assets/')) { res.writeHead(404); res.end(); return; }
      const file = path.resolve(assets, '.' + decodeURIComponent(url.pathname.slice('/assets'.length)));
      if (!file.startsWith(assets + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      const mime = { '.html': 'text/html; charset=utf-8', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.json': 'application/json', '.js': 'application/javascript' };
      const size = fs.statSync(file).size;
      const headers = { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes',
        'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob:; font-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'self'" };
      const range = req.headers.range;
      let start = 0, end = size - 1;
      if (range) { const match = /^bytes=(\d+)-(\d*)$/.exec(range); if (!match) { res.writeHead(416); res.end(); return; } start = +match[1]; end = match[2] ? Math.min(+match[2], end) : end; headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size; }
      headers['Content-Length'] = end - start + 1;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file, { start, end }).pipe(res);
    } catch (error) { res.writeHead(500); res.end(String(error)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(), protocolTimeout: 240000 });
    const page = await browser.newPage();
    await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 MetroAndroid/1.4.1');
    await blockDirectMedia(page);
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) report.failedRequests.push(response.status() + ' ' + response.url()); });
    await page.evaluateOnNewDocument(() => { localStorage.setItem('sm_onboarded', '1'); if (!localStorage.getItem('sm_settings')) localStorage.setItem('sm_settings', JSON.stringify({ quality: 'medium', qualityManual: true, voice: true })); });
    await page.goto('http://127.0.0.1:' + server.address().port + '/assets/index.html', { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer && window.__METRO_ANDROID__, { timeout: 60000 });
    const initial = await page.evaluate(() => ({ mobile: window.__sim.isMobileGpu, touch: window.__sim.G.touchMode, quality: window.__sim.G.quality, composer: window.__sim.usePostComposer(), map: Object.keys(window.__PA_AUDIO_URL_MAP__).length, scroll: document.getElementById('menu').scrollWidth, width: innerWidth }));
    check('Android branch retains medium mobile direct rendering, complete PA map and a fitting touch menu', () => {
      assert(initial.mobile && initial.touch); assert.equal(initial.quality, 'medium'); assert.equal(initial.composer, false); assert.equal(initial.map, 1123); assert(initial.scroll <= initial.width + 2);
    });
    await page.screenshot({ path: path.join(dir, 'apk-menu.png') });
    await page.tap('.route-card[data-line="CF"]');
    await page.tap('#startBtn'); await page.tap('#brGo');
    await page.waitForFunction(() => window.__sim.G.mode === 'driving', { timeout: 120000 });
    await page.waitForFunction(() => window.__sim.G.ready, { timeout: 15000 });
    const service = await page.evaluate(() => ({ route: window.__sim.G.routeIdx, id: window.__sim.G.mode, ready: window.__sim.G.ready }));
    check('real touch menu and briefing build the chosen service', () => { assert.equal(service.id, 'driving'); assert(service.ready); assert(Number.isInteger(service.route)); });
    await page.screenshot({ path: path.join(dir, 'apk-driving.png') });
    await page.keyboard.down('KeyW');
    const paused = await page.evaluate(async () => {
      const S = window.__sim;
      const before = { s: S.G.s, clock: S.G.clock };
      window.__METRO_ANDROID__.background();
      await new Promise(resolve => setTimeout(resolve, 300));
      return { before, after: { s: S.G.s, clock: S.G.clock }, mode: S.G.mode, held: Object.values(S.getKeys()).some(Boolean), context: S.audio.ctx && S.audio.ctx.state, pausedPA: S.audio._paPaused };
    });
    await page.keyboard.up('KeyW');
    check('background clears actual keyboard state, freezes simulation and suspends sound', () => {
      assert.deepEqual(paused.after, paused.before); assert.equal(paused.mode, 'paused'); assert.equal(paused.held, false); assert(paused.pausedPA); assert.equal(paused.context, 'suspended');
    });
    const stillPaused = await page.evaluate(() => { window.__METRO_ANDROID__.foreground(); return window.__sim.G.mode; });
    check('returning to foreground never resumes driving automatically', () => assert.equal(stillPaused, 'paused'));
    await page.tap('#pResume');
    await page.waitForFunction(() => window.__sim.G.mode === 'driving' && window.__sim.audio.ctx.state === 'running', { timeout: 10000 });
    const recut = require('../assets/pa-overrides/9.json').stations['醉白池'];
    const samples = ['next', 'arr'].map(kind => ({ badge: '9', station: '醉白池', kind, clip: recut[kind][0] }));
    for (const badge of ['1', '11', '21', '22']) {
      const [station, entries] = Object.entries(PA_DATA[badge]).find(([, e]) => e.next && e.next.length);
      samples.push({ badge, station, kind: 'next', clip: entries.next[0] });
    }
    report.audio = await probeAudio(page, samples);
    check('six original Opus/MP3 clips across five lines play decoded PCM with intact duration', () => {
      assert.equal(report.audio.length, 6);
      for (const clip of report.audio) { assert(Math.abs(clip.duration - clip.expected) < 0.12, JSON.stringify(clip)); assert(clip.peak > 0.0001); }
      assert(report.audio.some(c => c.url.endsWith('.mp3')) && report.audio.some(c => c.url.endsWith('.ogg')));
    });
    report.render = await page.evaluate(() => {
      const S = window.__sim, quality = S.G.quality, saved = localStorage.getItem('sm_settings');
      const tiers = ['low', 'medium', 'high'].map(q => { S.G.quality = q; S.applyRenderScale(); S.rebuildPostChain(); return { quality: q, pixels: S.G.renderPx, composer: S.usePostComposer() }; });
      S.G.quality = quality; S.applyRenderScale(); S.rebuildPostChain();
      if (!saved) throw new Error('Expected real saved settings');
      return { tiers, savedUnchanged: saved === localStorage.getItem('sm_settings') };
    });
    check('all APK tiers use bounded direct rendering and preserve saved preferences', () => {
      assert(report.render.savedUnchanged);
      for (const tier of report.render.tiers) { assert.equal(tier.composer, false); assert(tier.pixels <= { low: 650000, medium: 1050000, high: 1600000 }[tier.quality]); }
    });
    const saved = await page.evaluate(() => { const S = window.__sim; S.G.sessionSeed = 424242; S.sessionStart(S.G.routeIdx); S.sessionSave(true); return localStorage.getItem(S.sessionStorageKey); });
    check('Android day progress serializes through the real session schema', () => assert.equal(sessionFromSave(saved).ok, true));
    await page.reload({ waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout: 60000 });
    const persisted = await page.evaluate(() => localStorage.getItem(window.__sim.sessionStorageKey));
    check('fixed origin retains the exact saved progress across app-like reload', () => assert.equal(persisted, saved));
    await page.tap('#resumeDay');
    await page.waitForFunction(() => window.__sim.G.mode === 'driving', { timeout: 120000 });
    const next = await page.evaluate(() => { const S = window.__sim; S.advance(1 / 120); return { route: S.G.session.routeId, s: S.G.s, v: S.G.v, glLost: S.renderer.getContext().isContextLost() }; });
    check('restored service advances through the public physics loop', () => { assert.equal(next.route, 'fullCF'); assert(Number.isFinite(next.s) && Number.isFinite(next.v)); assert.equal(next.glLost, false); });
    await page.screenshot({ path: path.join(dir, 'apk-resumed.png') });
    await page.close();
    const fallbackPage = await browser.newPage();
    await fallbackPage.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await fallbackPage.setUserAgent('Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 MetroAndroid/1.4.1');
    await blockDirectMedia(fallbackPage);
    fallbackPage.on('pageerror', error => report.errors.push(error.message));
    fallbackPage.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
    fallbackPage.on('response', response => { if (response.status() >= 400) report.failedRequests.push(response.status() + ' ' + response.url()); });
    await fallbackPage.evaluateOnNewDocument(() => {
      window.__forcedOpusFailures = 0;
      const native = AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData = function(bytes, ...args) {
        const header = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 4));
        if (header[0] === 79 && header[1] === 103 && header[2] === 103 && header[3] === 83) {
          window.__forcedOpusFailures++;
          throw new DOMException('Regression: native Opus decoder unavailable', 'EncodingError');
        }
        return native.call(this, bytes, ...args);
      };
    });
    await fallbackPage.goto('http://127.0.0.1:' + server.address().port + '/assets/index.html', { waitUntil: 'load', timeout: 180000 });
    await fallbackPage.waitForFunction(() => window.__sim && window.__sim.audio, { timeout: 60000 });
    await fallbackPage.tap('body');
    report.fallbackAudio = await probeAudio(fallbackPage, samples.filter(s => s.badge === '9' || s.badge === '11'));
    const decoder = await fallbackPage.evaluate(() => ({ forced: window.__forcedOpusFailures, loaded: typeof window.__METRO_OPUS_DECODE_OGG__ === 'function' }));
    check('packaged JS Opus fallback plays real PCM when native codec is forced unavailable', () => {
      assert.equal(decoder.forced, 3); assert(decoder.loaded);
      for (const clip of report.fallbackAudio) { assert(Math.abs(clip.duration - clip.expected) < 0.12, JSON.stringify(clip)); assert(clip.peak > 0.0001); }
    });
    check('all PA playback bypasses the deliberately disabled direct media route', () => assert.deepEqual(report.blockedMedia, []));
    check('runtime emits no browser or asset errors', () => { assert.deepEqual(report.errors, []); assert.deepEqual(report.failedRequests, []); });
    check('APK entry remains byte-for-byte unchanged after regression', () => assert.equal(hash(entry), before));
    report.passed = true;
    console.log(JSON.stringify(report, null, 2));
  } finally {
    fs.writeFileSync(path.join(dir, 'browser-report.json'), JSON.stringify(report, null, 2));
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });

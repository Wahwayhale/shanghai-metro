/* Verify every updated L11 clip through the released desktop/miniapp audio pipeline. */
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
const receipt = require('../assets/pa-overrides/11.json');
const cases = Object.entries(receipt.stations).flatMap(([station, kinds]) =>
  ['next', 'arr'].flatMap(kind => kinds[kind].map(clip => ({ station, kind, file: clip[0], dur: clip[1], dest: clip[2], flags: clip[3] }))));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function previewHtml(source) {
  return source.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '')
    .replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '')
    .replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/,
      (_, src) => '<script type="module" src="' + src + '"></script>');
}
(async () => {
  assert.equal(cases.length, 86);
  const before = hash(entry), errors = [], failedRequests = [];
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
      if (!(file === entry && miniapp)) headers['Content-Length'] = fs.statSync(file).size;
      if (miniapp) headers['Content-Security-Policy'] = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; media-src 'self' blob:; worker-src 'none'";
      res.writeHead(200, headers);
      if (file === entry && miniapp) res.end(previewHtml(fs.readFileSync(file, 'utf8')));
      else fs.createReadStream(file).pipe(res);
    } catch (error) { res.writeHead(500); res.end(String(error)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(['--autoplay-policy=no-user-gesture-required']), protocolTimeout: 240000 });
    const page = await browser.newPage();
    if (miniapp) {
      await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    }
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) failedRequests.push(response.status() + ' ' + response.url()); });
    page.on('requestfailed', request => failedRequests.push(request.url() + ' ' + request.failure()?.errorText));
    await page.evaluateOnNewDocument(() => {
      window.__l11TtsCalls = 0;
      if (window.speechSynthesis) window.speechSynthesis.speak = () => { window.__l11TtsCalls++; };
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.audio, { timeout: 60000 });
    const result = await page.evaluate(async ({ cases, miniapp }) => {
      const S = window.__sim, a = S.audio, loaded = [];
      const expect = (ok, message) => { if (!ok) throw new Error(message); };
      a.init(); a.voiceOn = true; a.pausePA(false);
      if (a.ctx.state === 'suspended') await a.ctx.resume();
      async function probe(test) {
        a.stopPA(); a.pausePA(false);
        const meta = a.playStationPA(test.kind, { zh: test.station }, { lineBadge: '11', destZh: test.dest, isTerm: test.flags.includes('T') });
        expect(meta && meta.clipOk && meta.file === test.file && !meta.queued, 'Wrong L11 selection: ' + JSON.stringify({ test, meta }));
        expect(meta.src === 'mp3' && !meta.prefixFile && meta.startAt === 0, 'Unexpected splice/fallback: ' + JSON.stringify(meta));
        let dur = 0;
        const deadline = performance.now() + 20000;
        while (performance.now() < deadline) {
          if (miniapp) {
            if (a._paBufActive && a._paBuf && a._paBufSrc) { dur = a._paBuf.duration; break; }
          } else {
            const el = a._paAudio;
            if (el && el.error) throw new Error('MP3 error ' + el.error.code + ': ' + test.file);
            if (el && el.readyState === 4 && el.networkState === 1 && !el.paused) { dur = el.duration; break; }
          }
          await new Promise(resolve => setTimeout(resolve, 15));
        }
        expect(dur > 0 && Math.abs(dur - test.dur) < 0.12, 'Clip did not play with its new duration: ' + JSON.stringify({ file: test.file, dur, expected: test.dur, last: a.lastPa }));
        expect(a.lastPa && a.lastPa.src !== 'tts' && window.__l11TtsCalls === 0, 'Unexpected TTS fallback');
        a.stopPA();
        return { file: test.file, dur };
      }
      for (const test of cases) loaded.push(await probe(test));
      const fallback = [];
      if (miniapp) {
        const native = a.ctx.decodeAudioData;
        try {
          a.ctx.decodeAudioData = () => Promise.reject(new Error('test-native-opus-unavailable'));
          for (const test of [cases.find(c => c.station === '康恒路' && c.kind === 'next'), cases.find(c => c.station === '三林' && c.kind === 'arr' && c.flags.includes('T'))]) {
            a._paBufCache.clear();
            fallback.push(await probe(test));
          }
          expect(typeof window.__METRO_OPUS_DECODE_OGG__ === 'function', 'Pure JS Opus fallback was not loaded');
        } finally { a.ctx.decodeAudioData = native; }
      }
      a.stopPA();
      return { clips: loaded.length, fallback, ttsCalls: window.__l11TtsCalls, durationRange: [Math.min(...loaded.map(c => c.dur)), Math.max(...loaded.map(c => c.dur))] };
    }, { cases, miniapp });
    assert.equal(result.clips, 86);
    assert.equal(result.ttsCalls, 0);
    if (miniapp) assert.equal(result.fallback.length, 2);
    assert.deepEqual(errors, [], 'Browser errors');
    assert.deepEqual(failedRequests, [], 'Resource failures');
    console.log(JSON.stringify({ passed: true, target: miniapp ? 'miniapp strict CSP (desktop mobile emulation)' : 'ordinary', ...result, errors, failedRequests, entryUnchanged: hash(entry) === before }, null, 2));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    assert.equal(hash(entry), before, 'The browser regression modified the released HTML/runtime gate');
  }
})().catch(error => { console.error(error.stack || String(error)); process.exitCode = 1; });

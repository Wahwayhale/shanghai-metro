'use strict';
// Execute the real AudioEngine and core functions; no duplicate production algorithms.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createAndroidHost } = require('../../parts/68_android_host');
const audioSource = fs.readFileSync(path.resolve(__dirname, '../../parts/60_audio.js'), 'utf8');
const coreSource = fs.readFileSync(path.resolve(__dirname, '../../parts/70_core.js'), 'utf8');
let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('PASS ' + name); };
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function audioEnv(android = true) {
  const timers = new Map(), nodes = [], warnings = [], failures = [], fetched = [];
  const win = { navigator: { userAgent: android ? 'MetroAndroid/1.4.1' : 'Heybox Android' }, addEventListener() {} };
  createAndroidHost(win, { addEventListener() {} }, {});
  const bytes = new Uint8Array(128); bytes.set([79, 103, 103, 83]);
  const buffer = { duration: 10, length: 240000, numberOfChannels: 1 };
  const env = { window: win, Uint8Array, AbortController, Blob, URL, console, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    setTimeout(fn, ms) { const id = {}; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); }, clearInterval() {},
    toast(msg) { warnings.push(msg); }, fetch(url, options) { fetched.push({ url, options }); return Promise.resolve({ ok: true, arrayBuffer: async () => bytes.buffer }); } };
  vm.runInNewContext(audioSource + '\nglobalThis.engine = AUDIO;', env);
  const a = env.engine;
  a.ctx = { state: 'running', currentTime: 0, destination: {}, resume() { return Promise.resolve(); },
    decodeAudioData(ab, ok) { ok(buffer); },
    createBufferSource() { const n = { connect() {}, disconnect() { this.disconnected = true; }, stop() { this.stopped = true; }, start(...args) { this.args = args; } }; nodes.push(n); return n; } };
  a._triggerTtsFallback = item => failures.push(item);
  const item = { meta: { kind: 'next' }, clip: {} };
  function start(seg = {}) { a._paSegs = [{ url: 'pa_audio/clip0001.ogg', ...seg }]; a._paSegItem = item; a._playPaSegment(0, item, ++a._paPlayToken); }
  return { env, a, start, bytes, buffer, item, timers, nodes, warnings, failures, fetched };
}
function fn(name) {
  const start = coreSource.indexOf('function ' + name + '('); assert(start >= 0, name);
  const open = coreSource.indexOf('{', start); let depth = 1, i = open + 1;
  for (; depth && i < coreSource.length; i++) { if (coreSource[i] === '{') depth++; else if (coreSource[i] === '}') depth--; }
  return coreSource.slice(start, i);
}
function coreEnv(mobile = true, android = true) {
  const win = { navigator: { userAgent: android ? 'MetroAndroid/1.4.1' : 'browser' }, devicePixelRatio: 3, addEventListener() {} };
  createAndroidHost(win, { addEventListener() {} }, {});
  const c = { window: win, G: { mode: 'driving', quality: 'high', renderScale: 1 }, IS_MOBILE_GPU: mobile, STARTUP_RECOVERY: { ios: false },
    PIXEL_BUDGET: { low: 1400000, medium: 2100000, high: 3700000 }, DRS_MIN: 0.62, DRS_MAX: 1, DRS_SLOW: 20.5, DRS_FAST: 13,
    FPS_SAMPLE: 60, FPS_TARGET_MS: 1000 / 60, performance: { now: () => c.now }, now: 10000, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    viewportSize: () => ({ w: 2400, h: 1080 }), renderer: { setPixelRatio() {}, setSize() {} }, composer: null, bloomPass: null, fxaaPass: null,
    updatePerfBadge() {}, rebuildPostChain() {}, toast() {} };
  vm.createContext(c);
  vm.runInContext(['usePostComposer', 'pixelRatioForBudget', 'applyRenderScale', 'drsMinScale', 'tuneDRS', 'sampleFrame'].map(fn).join('\n'), c);
  return c;
}
(async () => {
  await test('Android loads packaged bytes and plays actual WebAudio nodes with segment boundaries', async () => {
    const e = audioEnv(); e.start({ startAt: 2, endAt: 6 }); await flush();
    assert.equal(e.fetched.length, 1); assert.equal(e.a._paLoading, false); assert.equal(e.a._paBackend, 'webaudio');
    assert.deepEqual(e.nodes[0].args, [0, 2, 4]); assert.equal(e.failures.length, 0); assert.equal(e.warnings.length, 0);
  });
  await test('loading remains busy through decode; pause before decode holds playback until resume', async () => {
    const e = audioEnv(); let decode;
    e.a.ctx.decodeAudioData = (ab, ok) => { decode = ok; };
    e.start(); await flush(); assert(e.a._paLoading && e.a.isPaBusy());
    e.a.pausePA(true); decode(e.buffer); await flush();
    assert.equal(e.nodes.length, 0); assert(e.a._paBufActive); assert.equal(e.a._paLoading, false);
    e.a.pausePA(false); assert.equal(e.nodes.length, 1);
    e.a.ctx.currentTime = 1.25; e.a.pausePA(true);
    assert(e.nodes[0].stopped && e.nodes[0].disconnected); assert.equal(e.a._paBufOffset, 1.25);
    e.a.pausePA(false); assert.equal(e.nodes[1].args[1], 1.25);
  });
  await test('stop aborts byte fetch and ignores late successful responses without warning', async () => {
    const e = audioEnv(), gate = deferred(); let signal;
    e.env.fetch = (url, options) => { signal = options.signal; return gate.promise; };
    e.start(); await flush(); e.a.stopPA(); assert(signal.aborted); assert.equal(e.a._paFetchCancel, null);
    gate.resolve({ ok: true, arrayBuffer: async () => e.bytes.buffer }); await flush();
    assert.equal(e.nodes.length, 0); assert.equal(e.a._paBufCache.size, 0); assert.equal(e.failures.length + e.warnings.length, 0);
  });
  await test('stop during decode prevents late playback and stale cache writes', async () => {
    const e = audioEnv(); let finish;
    e.a.ctx.decodeAudioData = (ab, ok) => { finish = ok; }; e.start(); await flush();
    e.a.stopPA(); finish(e.buffer); await flush(); assert.equal(e.nodes.length, 0); assert.equal(e.a._paBufCache.size, 0);
    assert.equal(e.a.isPaBusy(), false);
  });
  await test('timeout aborts fetch, clears loading and reports load error instead of absent files', async () => {
    const e = audioEnv(); let signal;
    e.env.fetch = (u, o) => { signal = o.signal; return new Promise(() => {}); }; e.start(); await flush();
    const timeout = [...e.timers.values()].find(t => t.ms === 12000); assert(timeout); timeout.fn(); await flush();
    assert(signal.aborted); assert.equal(e.a._paLoading, false); assert.equal(e.failures.length, 1);
    assert(e.warnings[0].includes('pa-load-timeout')); assert(!e.warnings[0].includes('未找到原声'));
  });
  await test('HTTP and corrupt-payload errors reach explicit fallback and release busy state', async () => {
    for (const response of [{ ok: false, status: 404 }, { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }]) {
      const e = audioEnv(); e.env.fetch = async () => response; e.start(); await flush();
      assert.equal(e.a._paLoading, false); assert.equal(e.failures.length, 1); assert.equal(e.warnings.length, 1);
      assert(!e.warnings[0].includes('未找到原声')); assert.equal(e.a.isPaBusy(), false);
    }
  });
  await test('native Opus failure invokes existing offline PCM decoder and creates real buffer data', async () => {
    const e = audioEnv(); const pcm = new Float32Array([0.1, -0.2, 0.4]); let output;
    e.a.ctx.decodeAudioData = (ab, ok, fail) => fail(new Error('unsupported'));
    e.env.window.__METRO_OPUS_DECODE_OGG__ = () => ({ pcm, channels: 1, sampleRate: 24000 });
    e.a.ctx.createBuffer = (ch, len, sr) => { assert.equal(ch, 1); assert.equal(len, 3); assert.equal(sr, 24000); output = new Float32Array(len); return { getChannelData: () => output, duration: len / sr }; };
    const buf = await e.a._decodePaAudioBytes(e.bytes); assert.equal(buf.duration, 3 / 24000); assert.deepEqual(output, pcm);
  });
  await test('cache reuses decoded buffers and Android cache is bounded by entries and PCM bytes', async () => {
    const e = audioEnv(); e.start(); await flush(); e.a.stopPA(); e.start(); await flush(); assert.equal(e.fetched.length, 1);
    for (let i = 0; i < 9; i++) e.a._cachePaBuf('other' + i, e.buffer);
    assert.equal(e.a._paBufCache.size, 3);
    e.a._cachePaBuf('too-large', { length: 4 * 1024 * 1024, numberOfChannels: 1 }); assert.equal(e.a._paBufCache.size, 0);
    const ordinary = audioEnv(false); for (let i = 0; i < 9; i++) ordinary.a._cachePaBuf('x' + i, e.buffer); assert.equal(ordinary.a._paBufCache.size, 6);
  });
  await test('ordinary media and miniapp JS routes retain their backends', () => {
    const e = audioEnv(false); let media = 0, js = 0;
    e.a._playPaHtmlAudio = () => media++; e.env.Audio = function() {}; e.start();
    e.a._startPaJsItem = () => js++; e.start({ url: 'clip.js' }); assert.equal(media, 1); assert.equal(js, 1);
  });
  await test('APK DRS reaches exact floor for either GPU classification, then auto downgrades once', () => {
    for (const mobile of [true, false]) {
      const c = coreEnv(mobile, true), floor = mobile ? 0.8 : 0.62;
      for (let i = 0; i < 30; i++) { c.now += 4000; c.tuneDRS(50); }
      assert.equal(c.G.renderScale, floor);
      for (let i = 0; i < 14; i++) c.sampleFrame(0.05);
      assert.equal(c.G.quality, 'medium'); assert.equal(c.G.renderScale, 1); assert(c.G._fpsCooldown > 0);
    }
  });
  await test('manual quality, DRS opt-out and scales above floor never trigger unwanted changes', () => {
    for (const options of [{ autoQuality: false, renderScale: 0.8 }, { renderScale: 0.88 }, { autoDRS: false, autoQuality: false }]) {
      const c = coreEnv(); Object.assign(c.G, options); const before = c.G.renderScale;
      for (let i = 0; i < 14; i++) c.sampleFrame(0.05);
      assert.equal(c.G.quality, 'high'); assert.equal(c.G.renderScale, before);
    }
  });
  await test('ordinary/Heybox retain previous DRS thresholds and JS audio decode/loading behavior', async () => {
    for (const mobile of [true, false]) {
      const c = coreEnv(mobile, false);
      for (let i = 0; i < 30; i++) { c.now += 4000; c.tuneDRS(50); }
      assert(Math.abs(c.G.renderScale - (mobile ? 0.82 : 0.64)) < 0.00001);
      for (let i = 0; i < 14; i++) c.sampleFrame(0.05);
      assert.equal(c.G.quality, 'high');
    }
    const e = audioEnv(false); let finish;
    e.env.decodePaPayloadToBytes = () => e.bytes;
    e.a._loadPaJsPayload = async () => ({ payload: 'existing-b91-data', enc: 'b91' });
    e.a.ctx.decodeAudioData = (ab, ok) => { finish = ok; };
    e.start({ url: 'clip.js' }); await flush();
    assert.equal(e.a._paLoading, false); assert.equal(e.a._paBufActive, false);
    finish(e.buffer); await flush(); assert.equal(e.nodes.length, 1); assert.equal(e.fetched.length, 0);
  });
  await test('APK uses bounded direct rendering in all tiers; browser high retains postprocessing', () => {
    const c = coreEnv();
    for (const [quality, budget] of Object.entries({ low: 650000, medium: 1050000, high: 1600000 })) {
      c.G.quality = quality; assert.equal(c.usePostComposer(), false); c.applyRenderScale();
      assert(c.G.renderPx <= budget && c.G.renderPx > budget * 0.99);
    }
    const browser = coreEnv(true, false); assert.equal(browser.usePostComposer(), true); browser.applyRenderScale(); assert(browser.G.renderPx > 3600000);
  });
  console.log(JSON.stringify({ pass, fail: 0 }));
})().catch(error => { console.error(error); process.exitCode = 1; });

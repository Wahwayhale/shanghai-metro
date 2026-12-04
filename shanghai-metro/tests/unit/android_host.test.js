'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { createAndroidHost, androidAudioEntries } = require('../../parts/68_android_host');
const { PA_DATA } = require('../../parts/61_pa_manifest');
const { audioFiles } = require('../../scripts/audio-assets');
const { createSnapshot } = require('../../scripts/check-maintenance');
const { packedAudioPath, unpackOpus } = require('../../scripts/build-android');
let pass = 0;
function test(name, fn) { fn(); pass++; console.log('PASS ' + name); }
function environment(android = true) {
  const calls = [], events = {};
  const win = { navigator: { userAgent: android ? 'Android 12 Mobile MetroAndroid/1.4.1' : 'Android Mobile' }, innerWidth: 844, innerHeight: 390,
    location: { href: 'https://appassets.androidplatform.net/assets/index.html' }, Event: function(type) { this.type = type; },
    dispatchEvent(e) { calls.push(e.type); }, addEventListener(name, handler) { events[name] = handler; } };
  const doc = { hidden: false, addEventListener(name, handler) { events[name] = handler; } };
  return { win, doc, events, calls };
}
test('ordinary browser and Heybox Android are untouched', () => {
  const e = environment(false); assert.equal(createAndroidHost(e.win, e.doc, PA_DATA), null); assert.deepEqual(e.calls, []); assert.equal(e.win.__PA_AUDIO_URL_MAP__, undefined); assert.equal(e.win.__PA_OPUS_DECODER_URL__, undefined); assert.equal(e.win.__METRO_ANDROID__, undefined);
});
test('all 1049 compressed clips match native package paths and preserve 74 originals', () => {
  const e = environment(); createAndroidHost(e.win, e.doc, PA_DATA);
  const map = e.win.__PA_AUDIO_URL_MAP__;
  assert.equal(Object.keys(map).length, 1123);
  const entries = new Map(androidAudioEntries(PA_DATA).map(e => [e.source, e]));
  for (const relative of audioFiles()) {
    const opus = /^(?:0[1-9]|1[0-8])号线\//.test(relative);
    assert.equal(map[relative], entries.get(relative).packaged);
    assert(/^[a-z0-9_./]+$/.test(map[relative]));
    assert.equal(map[relative].endsWith('.ogg'), opus);
  }
  assert.equal([...entries.values()].filter(e => !e.opus).length, 74);
});
test('APK enables offline decoder and bounded audio/render policies only in native host', () => {
  const e = environment(); const h = createAndroidHost(e.win, e.doc, {});
  assert.equal(new URL(e.win.__PA_OPUS_DECODER_URL__, e.win.location.href).pathname, '/assets/opus-dec.js');
  assert(h.audio.decoded); assert.equal(h.audio.cacheEntries, 3); assert.equal(h.audio.cacheBytes, 12 * 1024 * 1024);
  assert.equal(h.render.postprocessing, false); assert.deepEqual(h.render.pixelBudget, { low: 650000, medium: 1050000, high: 1600000 });
});
test('background pauses driving, clears input through blur, pauses PA and suspends audio', () => {
  const e = environment(); let pauses = 0, sound = 0, suspend = 0;
  e.win.__sim = { G: { mode: 'driving' }, togglePause(value) { assert(value); pauses++; this.G.mode = 'paused'; }, audio: { pausePA(v) { assert(v); sound++; }, ctx: { state: 'running', suspend() { suspend++; this.state = 'suspended'; return Promise.resolve(); } } } };
  const host = createAndroidHost(e.win, e.doc, {}); host.background(); host.background();
  assert.equal(pauses, 1); assert.equal(sound, 2); assert.equal(suspend, 1); assert.deepEqual(e.calls, ['blur', 'blur']);
});
test('foreground preserves pause and simulation position until a user gesture', () => {
  const e = environment(); e.win.__sim = { G: { mode: 'paused', s: 81, v: 4 }, audio: { pausePA(v) { assert(v); } } };
  const before = JSON.stringify(e.win.__sim.G); createAndroidHost(e.win, e.doc, {}).foreground();
  assert.equal(JSON.stringify(e.win.__sim.G), before); assert.deepEqual(e.calls, ['resize']);
});
test('Android return key pauses driving and delegates menu exit to native confirmation', () => {
  const e = environment(); e.win.__sim = { G: { mode: 'driving' }, togglePause() { this.G.mode = 'paused'; } };
  const h = createAndroidHost(e.win, e.doc, {}); assert.equal(h.back(), true); assert.equal(h.back(), false); e.win.__sim.G.mode = 'menu'; assert.equal(h.back(), false);
});
test('early lifecycle notifications before game initialization are safe', () => {
  const e = environment(); const h = createAndroidHost(e.win, e.doc, {}); h.background(); h.foreground(); assert.equal(h.back(), false);
});
test('display state follows actual viewport and routes native rotation commands', () => {
  const e = environment(); createAndroidHost(e.win, e.doc, {}); const d = e.win.__METRO_HOST_DISPLAY__;
  assert(d.isMobileHost); assert.equal(d.getState().orientation, 'landscape'); d.setLandscape(false); assert.equal(e.win.location.href, 'metroapp://orientation/portrait');
  e.win.innerHeight = 900; assert.equal(d.getState().orientation, 'portrait');
});
test('visibility and pagehide use the same lifecycle handler', () => {
  const e = environment(); createAndroidHost(e.win, e.doc, {}); e.doc.hidden = true; e.events.visibilitychange(); e.events.pagehide(); assert.deepEqual(e.calls, ['blur', 'blur']);
});
test('paths reject traversal and absolute paths', () => {
  for (const p of ['../x.mp3', '/x.mp3', 'line/../x.mp3', 'line//x.mp3', 'line/./x.mp3']) assert.throws(() => packedAudioPath(p, true));
});
test('reuse decodes the actual existing Ogg Opus bytes without recompression', () => {
  const repo = path.resolve(__dirname, '../../..'); const map = require(path.join(repo, 'miniapp/src/pa-map.generated.json'));
  const shortRel = Object.values(map.map)[0]; const source = fs.readFileSync(path.join(repo, 'miniapp/public', shortRel), 'utf8');
  const bytes = unpackOpus(source, shortRel); assert.equal(bytes.subarray(0, 4).toString(), 'OggS'); assert(bytes.includes(Buffer.from('OpusHead'))); assert(bytes.length > 1024);
  assert.throws(() => unpackOpus(source, 'wrong.js')); assert.throws(() => unpackOpus('window.__METRO_PA_RX__("x","bad","b91")', 'x'));
});
test('Android native source, manifest and resources enter maintenance fingerprints', () => {
  const snapshot = createSnapshot(path.resolve(__dirname, '../../..'));
  for (const file of ['AndroidManifest.xml', 'README.md', 'res/values/styles.xml', 'res/drawable/ic_launcher.png', 'src/com/metro/simulator/offline/MainActivity.java', 'src/com/metro/simulator/offline/LocalAssets.java']) assert(snapshot.sources['android/' + file]);
});
console.log(JSON.stringify({ pass, fail: 0 }));

/* Standalone Android host only. Browser and Heybox builds retain their existing behavior. */
function androidAudioEntries(manifest) {
  const seen = new Set(), entries = [];
  for (const [badge, stations] of Object.entries(manifest || {})) {
    const opus = /^(?:[1-9]|1[0-8])$/.test(badge);
    for (const station of Object.values(stations)) {
      for (const clips of Object.values(station)) {
        for (const entry of clips || []) {
          const source = entry[0];
          if (typeof source !== 'string' || seen.has(source)) continue;
          seen.add(source);
          entries.push({ source, opus, packaged: 'pa_audio/clip' + String(entries.length + 1).padStart(4, '0') + (opus ? '.ogg' : '.mp3') });
        }
      }
    }
  }
  return entries;
}
function createAndroidHost(win, doc, manifest) {
  if (!/\bMetroAndroid\//.test((win.navigator && win.navigator.userAgent) || '')) return null;
  const audioMap = Object.create(null);
  for (const entry of androidAudioEntries(manifest)) audioMap[entry.source] = entry.packaged;
  win.__PA_AUDIO_URL_MAP__ = audioMap;
  win.__PA_OPUS_DECODER_URL__ = 'opus-dec.js';
  function background() {
    const sim = win.__sim;
    win.dispatchEvent(new win.Event('blur'));
    if (!sim) return;
    if (sim.G.mode === 'driving') sim.togglePause(true);
    if (sim.audio) {
      sim.audio.pausePA(true);
      if (sim.audio.ctx && sim.audio.ctx.state === 'running') {
        const suspended = sim.audio.ctx.suspend();
        if (suspended && suspended.catch) suspended.catch(() => {});
      }
    }
  }
  function foreground() {
    // Resume remains a user gesture, preserving the pause and the audio autoplay policy.
    const sim = win.__sim;
    if (sim && sim.G.mode === 'paused' && sim.audio) sim.audio.pausePA(true);
    win.dispatchEvent(new win.Event('resize'));
  }
  win.__METRO_HOST_DISPLAY__ = {
    isMobileHost: true,
    getState: () => ({ confirmed: true, orientation: win.innerWidth >= win.innerHeight ? 'landscape' : 'portrait', fullscreen: true }),
    async setLandscape(on) {
      win.location.href = 'metroapp://orientation/' + (on ? 'landscape' : 'portrait');
      return { ok: true, supported: true };
    }
  };
  const host = {
    // Decode packaged bytes through WebAudio; media URL interception varies by WebView.
    audio: Object.freeze({ decoded: true, cacheEntries: 3, cacheBytes: 12 * 1024 * 1024 }),
    render: Object.freeze({ postprocessing: false, pixelBudget: Object.freeze({ low: 650000, medium: 1050000, high: 1600000 }) }),
    background, foreground,
    back() {
      const sim = win.__sim;
      if (!sim || sim.G.mode !== 'driving') return false;
      sim.togglePause(true);
      return true;
    }
  };
  win.__METRO_ANDROID__ = host;
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) background();
    else Promise.resolve().then(foreground);
  });
  win.addEventListener('pagehide', background);
  return host;
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') createAndroidHost(window, document, PA_DATA);
if (typeof module !== 'undefined' && module.exports) module.exports = { createAndroidHost, androidAudioEntries };

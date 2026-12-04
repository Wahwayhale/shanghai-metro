/* ------------------------------------------------------------------
   16A02 54 段原始采样。仅在 L16 的 AudioEngine.update 调用：
     const sampled = l16AudioUpdate(this, spd, { traction, brake, exterior, paused }, dt);
   sampled=true 时调用方必须将 motorGain 与 legacy 电机增益置 0，并向 dq 发送零速度/零受力；
   不屏蔽轮轨、门音或 PA。采样只连 owner.master，继承现有总音量与压缩器。
   暂停/切线/切换当前乘坐实体/停止：l16AudioStop(owner)；销毁：l16AudioStop(owner, true)。
   恢复时按当前列车速度调用 update；不在异步解码完成回调自动开声，避免暂停后幽灵播放。
   返回 true=采样接管（含加载/惰行/静止）；false=没有上下文或确定不支持，允许原合成回退。
   owner._l16AudioDiag / l16AudioGetStatus 提供诊断，不访问 G、不持有列车/场景对象。
   原包是 Ogg Vorbis；既有 PA 纯 JS 兜底仅为 Opus，禁止交给它或加载外链解码器。
   原 ac19 门音文件缺失，模块不触碰项目门音。
   MTR 原阈值来源和适配差异见同源生成数据 mappingSource：0a,0b,0c,1a…8c，0.8m/s/档。
   原每4tick触发短音，这里依需求循环 + 90ms 线性交叉淡化；惰行保持最近 bank。
   ------------------------------------------------------------------ */
'use strict';
const L16_AUDIO_SEGMENT_STEP_MS = 0.8;
const L16_AUDIO_CROSSFADE_SECONDS = 0.09;
const _l16AudioOwners = new WeakMap();
const _l16AudioClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function l16AudioFrame(speedMs, effort, previousMode) {
  const e = typeof effort === 'number' ? { traction: Math.max(0, effort), brake: Math.max(0, -effort) } : (effort || {});
  const traction = Number.isFinite(e.traction) ? _l16AudioClamp(e.traction, 0, 1) : 0;
  const brake = Number.isFinite(e.brake) ? _l16AudioClamp(e.brake, 0, 1) : 0;
  const speed = Number.isFinite(speedMs) ? Math.abs(speedMs) : 0;
  const mode = brake > 0.001 ? 'deceleration' : (traction > 0.001 ? 'acceleration' : (previousMode === 'deceleration' ? previousMode : 'acceleration'));
  // 浮点十进制阈值（例如2.4/0.8）只校正1e-12档舍入误差，不引入速度滞回。
  const floorSpeed = Math.floor(speed / L16_AUDIO_SEGMENT_STEP_MS + 1e-12);
  const index = floorSpeed < 1 ? -1 : Math.min(floorSpeed, 27) - 1;
  return { mode, index, label: index < 0 ? null : Math.floor(index / 3) + 'abc'[index % 3], pitch: 1,
    gain: (Number.isFinite(e.gain) ? _l16AudioClamp(e.gain, 0, 1) : 0.4) * (e.exterior ? 1.15 : 1), paused: !!e.paused };
}

function _l16AudioData() {
  // 本文件排序早于_data；只能在所有分片初始化后的 update 内懒读取，避免TDZ/未注册模块。
  if (typeof L16_AUDIO_DATA !== 'undefined' && L16_AUDIO_DATA) return L16_AUDIO_DATA;
  if (typeof require === 'function') {
    const dataModuleId = './59c_l16_audio_data.js'; // Node 独立调用时才解析；浏览器使用上方已桥接常量。
    return require(dataModuleId).L16_AUDIO_DATA;
  }
  return null;
}

function _l16AudioBytes(b64) {
  if (typeof atob === 'function') {
    const raw = atob(b64), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  throw new Error('no-base64-decoder');
}

function _l16AudioDisconnect(node) { try { if (node) node.disconnect(); } catch (error) {} }
function _l16AudioParam(param, value, time) {
  if (!param) return;
  if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(time);
  if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, time);
  else param.value = value;
}
function _l16AudioVoiceLevel(voice, now) {
  if (now >= voice.end) return voice.to;
  return voice.from + (voice.to - voice.from) * _l16AudioClamp((now - voice.begin) / Math.max(0.0001, voice.end - voice.begin), 0, 1);
}
function _l16AudioRamp(voice, value, now) {
  const current = _l16AudioVoiceLevel(voice, now), param = voice.gain.gain;
  _l16AudioParam(param, current, now);
  if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(value, now + L16_AUDIO_CROSSFADE_SECONDS);
  else param.value = value;
  voice.from = current; voice.to = value; voice.begin = now; voice.end = now + L16_AUDIO_CROSSFADE_SECONDS;
}
function _l16AudioDropVoice(state, voice, stop) {
  if (!state.voices.has(voice)) return;
  state.voices.delete(voice);
  voice.source.onended = null;
  if (stop) { try { voice.source.stop(0); } catch (error) {} }
  _l16AudioDisconnect(voice.source);
  _l16AudioDisconnect(voice.gain);
}
function _l16AudioRetire(state, now) {
  for (const voice of state.voices) {
    if (voice.stopping) continue;
    _l16AudioRamp(voice, 0, now);
    voice.stopping = true;
    voice.stopAt = now + L16_AUDIO_CROSSFADE_SECONDS + 0.005;
    try { voice.source.stop(voice.stopAt); } catch (error) { _l16AudioDropVoice(state, voice, true); }
  }
  state.currentKey = null;
}

function _l16AudioDecode(state, segment) {
  const key = segment.mode + ':' + segment.index;
  if (state.buffers.has(key)) {
    const value = state.buffers.get(key);
    state.buffers.delete(key); state.buffers.set(key, value);
    return;
  }
  if (state.failed || state.disposed || state.pending.has(key) || state.pending.size >= 4) return;
  const ctx = state.ctx;
  const decode = new Promise((resolve, reject) => {
    let settled = false;
    const success = value => {
      if (settled) return;
      settled = true;
      if (!value || !Number.isFinite(value.duration) || value.duration <= 0) reject(new Error('empty-audio-buffer'));
      else resolve(value);
    };
    const failure = error => { if (!settled) { settled = true; reject(error || new Error('native-vorbis-decode-failed')); } };
    try {
      const bytes = _l16AudioBytes(segment.b64);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const result = ctx.decodeAudioData(buffer, success, failure);
      if (result && typeof result.then === 'function') result.then(success, failure);
    } catch (error) { failure(error); }
  });
  state.pending.set(key, decode);
  decode.then(buffer => {
    if (state.disposed || state.failed) return;
    state.buffers.set(key, buffer);
    while (state.buffers.size > 8) state.buffers.delete(state.buffers.keys().next().value);
  }, error => {
    if (state.disposed) return;
    state.failed = true;
    state.diag = 'l16-vorbis-unsupported: 原始 Ogg Vorbis 无法在当前宿主解码；PA 的 Opus 解码器不适用，未联网。' + (error && error.message ? ' ' + error.message : '');
  }).then(() => { state.pending.delete(key); });
}

function l16AudioStop(owner, release) {
  if (!owner || (typeof owner !== 'object' && typeof owner !== 'function')) return;
  const state = _l16AudioOwners.get(owner);
  if (!state) return;
  const now = state.ctx.currentTime || 0;
  if (state.bus) _l16AudioParam(state.bus.gain, 0, now);
  for (const voice of Array.from(state.voices)) _l16AudioDropVoice(state, voice, true);
  _l16AudioDisconnect(state.bus); state.bus = null; state.currentKey = null; state.active = false;
  if (release) {
    state.disposed = true;
    state.buffers.clear(); state.pending.clear();
    _l16AudioOwners.delete(owner);
  }
}

function l16AudioUpdate(owner, speedMs, effort, dt) {
  if (!owner || (typeof owner !== 'object' && typeof owner !== 'function')) return false;
  const ctx = owner.ctx;
  if (!ctx || !owner.master || ctx.state === 'closed' || typeof ctx.createGain !== 'function' || typeof ctx.createBufferSource !== 'function' || typeof ctx.decodeAudioData !== 'function') {
    l16AudioStop(owner, true);
    owner._l16AudioDiag = 'l16-audio-context-unavailable';
    return false;
  }
  let state = _l16AudioOwners.get(owner);
  if (state && (state.ctx !== ctx || state.destination !== owner.master)) { l16AudioStop(owner, true); state = null; }
  if (!state) {
    let data;
    try { data = _l16AudioData(); } catch (error) { owner._l16AudioDiag = 'l16-audio-data-unavailable'; return false; }
    if (!data || data.codec !== 'vorbis' || !Array.isArray(data.segments) || data.segments.length !== 54) { owner._l16AudioDiag = 'l16-audio-data-invalid'; return false; }
    state = { ctx, destination: owner.master, data, buffers: new Map(), pending: new Map(), voices: new Set(), bus: null,
      currentKey: null, mode: 'acceleration', failed: false, disposed: false, active: false, diag: '' };
    _l16AudioOwners.set(owner, state);
  }
  if (state.failed) {
    l16AudioStop(owner);
    owner._l16AudioDiag = state.diag;
    return false;
  }
  const frame = l16AudioFrame(speedMs, effort, state.mode);
  state.mode = frame.mode;
  if (frame.paused || ctx.state === 'suspended' || owner.volume === 0 || !Number.isFinite(speedMs) || (Number.isFinite(dt) && dt < 0)) {
    l16AudioStop(owner);
    return true;
  }
  const now = ctx.currentTime || 0;
  for (const voice of Array.from(state.voices)) if (voice.stopping && now >= voice.stopAt) _l16AudioDropVoice(state, voice, true);
  if (frame.index < 0) { if (state.currentKey != null) _l16AudioRetire(state, now); return true; }
  if (!state.bus) { state.bus = ctx.createGain(); state.bus.gain.value = 0; state.bus.connect(state.destination); }
  if (typeof state.bus.gain.setTargetAtTime === 'function') state.bus.gain.setTargetAtTime(frame.gain, now, 0.025);
  else state.bus.gain.value = frame.gain;
  state.active = true;
  const index = (frame.mode === 'deceleration' ? 27 : 0) + frame.index;
  const segment = state.data.segments[index], key = frame.mode + ':' + frame.index;
  _l16AudioDecode(state, segment);
  const buffer = state.buffers.get(key);
  if (state.currentKey !== key) {
    if (state.currentKey != null) _l16AudioRetire(state, now);
    if (buffer) {
      while (state.voices.size >= 4) _l16AudioDropVoice(state, state.voices.values().next().value, true);
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer; source.loop = true;
      if (source.playbackRate) source.playbackRate.value = segment.pitch;
      gain.gain.value = 0; source.connect(gain); gain.connect(state.bus);
      const voice = { source, gain, key, from: 0, to: 0, begin: now, end: now, stopping: false, stopAt: Infinity };
      state.voices.add(voice); source.onended = () => _l16AudioDropVoice(state, voice, false);
      try { source.start(now); _l16AudioRamp(voice, 1, now); state.currentKey = key; }
      catch (error) {
        _l16AudioDropVoice(state, voice, true);
        state.failed = true; state.diag = 'l16-source-start-failed: ' + (error.message || error);
        owner._l16AudioDiag = state.diag; l16AudioStop(owner); return false;
      }
    }
  }
  // 邻档与同速另一bank预取；最多4个在途解码、8段PCM缓存、4个淡化声源。
  const base = frame.mode === 'deceleration' ? 27 : 0;
  const other = frame.mode === 'deceleration' ? 0 : 27;
  for (const next of [base + Math.min(26, frame.index + 1), base + Math.max(0, frame.index - 1), other + frame.index]) _l16AudioDecode(state, state.data.segments[next]);
  owner._l16AudioDiag = buffer ? '' : 'l16-audio-loading';
  return true;
}

function l16AudioGetStatus(owner) {
  const state = owner && (typeof owner === 'object' || typeof owner === 'function') ? _l16AudioOwners.get(owner) : null;
  return state ? { active: state.active, failed: state.failed, mode: state.mode, key: state.currentKey, voices: state.voices.size,
    buffers: state.buffers.size, pending: state.pending.size, diag: state.diag || (owner._l16AudioDiag || '') }
    : { active: false, failed: false, key: null, voices: 0, buffers: 0, pending: 0, diag: owner && owner._l16AudioDiag || '' };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { L16_AUDIO_SEGMENT_STEP_MS, L16_AUDIO_CROSSFADE_SECONDS, l16AudioFrame, l16AudioUpdate, l16AudioStop, l16AudioGetStatus };
}

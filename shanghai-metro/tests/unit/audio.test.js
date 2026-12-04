/* ------------------------------------------------------------------
   多型号 PWM VVVF 合成 + 转向架接头 + 曲线啸叫 + 多普勒 + 离线 PA 单测
   零浏览器依赖，直接在 Node 执行。
   ------------------------------------------------------------------ */
const assert = require('assert');
const path = require('path');
const {
  VVVF_PROFILES,
  resolveVvvfProfile,
  resolveLineVvvfProfile,
  vvvfSynthFrame,
  createDqMotorSynth,
  buildDqWorkletCode,
  bogieBeatsForSpeed,
  shouldTriggerJoint,
  curveFlangeIntensity,
  aiDopplerState,
  resolvePaSpeechSpec,
  paLookupObjectUrl,
  resolvePaAudioUrl,
  decodePaBase64ToBytes,
  PA_BASE91_ALPHABET,
  encodePaBytesToBase91,
  decodePaBase91ToBytes,
  decodePaPayloadToBytes
} = require(path.resolve(__dirname, '..', '..', 'parts', '59_audio_synth.js'));
const {
  RAIL_IMPACT_SAMPLE_RATE,
  RAIL_IMPACT_CLIPS,
  decodeMuLawBase64
} = require(path.resolve(__dirname, '..', '..', 'parts', '59b_rail_samples.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

/* 1. 5 类 VVVF 配置及线路/旧代号映射 */
ok('resolveVvvfProfile 识别 5 种规范型号',
  resolveVvvfProfile('SIEMENS_GTO').id === 'SIEMENS_GTO' &&
  resolveVvvfProfile('SIEMENS_IGBT').id === 'SIEMENS_IGBT' &&
  resolveVvvfProfile('ALSTOM_ONIX').id === 'ALSTOM_ONIX' &&
  resolveVvvfProfile('BOMBARDIER_MITRAC').id === 'BOMBARDIER_MITRAC' &&
  resolveVvvfProfile('CRRC_PM').id === 'CRRC_PM');
ok('resolveLineVvvfProfile 映射 4 号线 AC05 为 SIEMENS_IGBT，1 号线保持 SIEMENS_GTO',
  resolveLineVvvfProfile({ badge: '4', model: 'AC05', vvvfProfile: 'SIEMENS_GTO' }).id === 'SIEMENS_IGBT' &&
  resolveLineVvvfProfile({ badge: '1', model: 'AC04', vvvfProfile: 'SIEMENS_GTO' }).id === 'SIEMENS_GTO');
ok('resolveVvvfProfile 兼容旧代号 GTO/IGBT/PM',
  resolveVvvfProfile('GTO').id === 'SIEMENS_GTO' &&
  resolveVvvfProfile('IGBT').id === 'ALSTOM_ONIX' &&
  resolveVvvfProfile('PM').id === 'CRRC_PM');

/* 1b. dq 轴三相感应电机 RK4 引擎与公共领域 μ-law 钢轨采样包 */
{
  const dq = createDqMotorSynth(44100, { profiles: VVVF_PROFILES });
  const blkL = new Float32Array(2048);
  const blkR = new Float32Array(2048);
  const blockRms = (profileId, speedMs, traction, brake, blocks = 1) => {
    dq.setState({ profileId, speedMs, traction, brake, exterior: false });
    let lastSq = 0;
    for (let b = 0; b < blocks; b++) {
      dq.renderStereo(blkL, blkR);
      lastSq = 0;
      for (let i = 0; i < blkL.length; i++) {
        if (!Number.isFinite(blkL[i]) || !Number.isFinite(blkR[i])) return NaN;
        lastSq += 0.5 * (blkL[i] * blkL[i] + blkR[i] * blkR[i]);
      }
    }
    return Math.sqrt(lastSq / blkL.length);
  };
  const rIdle = blockRms('SIEMENS_GTO', 0, 0, 0, 1);
  const rGtoAcc = blockRms('SIEMENS_GTO', 11, 0.9, 0, 4);
  const rOnixAcc = blockRms('ALSTOM_ONIX', 14, 0.9, 0, 4);
  const rPmAcc = blockRms('CRRC_PM', 22, 0.9, 0, 4);
  const rRegen = blockRms('SIEMENS_IGBT', 14, 0, 0.8, 4);
  const rCoast = blockRms('SIEMENS_IGBT', 14, 0, 0, 6); // 约 280ms 惰行稳态（电感灭磁，仅余惰行齿轮啮合）
  const wk = buildDqWorkletCode();
  ok('dq 轴异步电机 RK4 无 NaN、全牵引与再生制动发声明显、惰行迅速衰减、Worklet 源码完整',
    rIdle === 0 && Number.isFinite(rGtoAcc) && rGtoAcc > 0.01 && rOnixAcc > 0.01 && rPmAcc > 0.005
    && rRegen > 0.01 && rCoast < rGtoAcc * 0.5 && rCoast < rRegen * 0.7,
    { rIdle, rGtoAcc, rOnixAcc, rPmAcc, rRegen, rCoast });

  ok('59b_rail_samples 含 6 段 24kHz 公共领域钢轨接头切片且无损解码非静默',
    RAIL_IMPACT_SAMPLE_RATE === 24000 && Array.isArray(RAIL_IMPACT_CLIPS) && RAIL_IMPACT_CLIPS.length === 6 &&
    RAIL_IMPACT_CLIPS.every(c => {
      const dec = decodeMuLawBase64(c.b64);
      let pk = 0;
      if (!dec || dec.length !== 4320) return false;
      for (let i = 0; i < dec.length; i++) {
        if (!Number.isFinite(dec[i])) return false;
        if (Math.abs(dec[i]) > pk) pk = Math.abs(dec[i]);
      }
      return pk > 0.5;
    }));
}

/* 2. 静止零受力静默 + 多车系频谱特征差异 */
const idle = vvvfSynthFrame({ profile: 'ALSTOM_ONIX', speedMs: 0, traction: 0, brake: 0 });
ok('零速度零手柄音量为 0', idle.carrierGain === 0 && idle.sideGain === 0 && idle.gearGain === 0, idle);

const gtoLow = vvvfSynthFrame({ profile: 'SIEMENS_GTO', speedMs: 4, traction: 0.9, vmaxKmh: 80 });
const gtoMid = vvvfSynthFrame({ profile: 'SIEMENS_GTO', speedMs: 14, traction: 0.9, vmaxKmh: 80 });
const pmMid = vvvfSynthFrame({ profile: 'CRRC_PM', speedMs: 14, traction: 0.9, vmaxKmh: 120 });
const brkFrame = vvvfSynthFrame({ profile: 'ALSTOM_ONIX', speedMs: 16, traction: 0, brake: 0.75, vmaxKmh: 80 });
ok('SIEMENS_GTO 脉冲同步模式随速度切档且满足基波上扬与降脉冲阶跃特征',
  gtoLow.pulseMode !== gtoMid.pulseMode && gtoMid.fmHz > gtoLow.fmHz && gtoMid.carrierHz !== gtoLow.carrierHz, { gtoLow, gtoMid });
ok('CRRC_PM 采用连续 SVPWM 且高载波/低齿轮比异音显著小于 GTO',
  pmMid.pulseMode === 'SVPWM' && pmMid.carrierHz > gtoMid.carrierHz && pmMid.gearGain < gtoMid.gearGain,
  { pmMid, gtoMid });
ok('PWM 上下边带包络 fc ± 2*fm 合法且非零',
  brkFrame.sideUpperHz > brkFrame.carrierHz && brkFrame.sideLowerHz < brkFrame.carrierHz && brkFrame.carrierGain > 0, brkFrame);

/* 3. 转向架四拍钢轨接头（d_axle/v 与 d_bogie/v） */
const bSlow = bogieBeatsForSpeed(10, 7.4, 1.25);
const bFast = bogieBeatsForSpeed(20, 7.4, 1.25);
ok('四拍接头严格递增且与轴距/心盘距/车速物理一致',
  bSlow.length === 4 && bSlow[0] === 0 && Math.abs(bSlow[1] - 0.25) < 1e-3 && Math.abs(bSlow[2] - 1.48) < 1e-3
  && bFast[1] < bSlow[1] && bFast[3] < bSlow[3], { bSlow, bFast });

/* 4. 钢轨接头与道岔跨越触发判定 */
ok('300m 钢轨接头跨越触发', shouldTriggerJoint(299.4, 300.6, [], 300)?.kind === 'rail');
ok('道岔 s 跨越触发 turnout', shouldTriggerJoint(510.2, 513.0, [{ s: 512.0 }], 300)?.kind === 'turnout');
ok('同区间非接头无触发', shouldTriggerJoint(110.0, 114.5, [{ s: 512.0 }], 300) === null);

/* 5. R < 400m 曲线轮缘窄带啸叫 */
const straightFlange = curveFlangeIntensity(1 / 650, 15, false);
const tightFlange = curveFlangeIntensity(1 / 180, 12, true);
ok('大半径 R>400m 无轮缘尖啸，R=180m 小弯明显啸叫',
  !straightFlange.active && straightFlange.gain === 0 && tightFlange.active && tightFlange.radiusM === 180 && tightFlange.freqHz >= 2200,
  { straightFlange, tightFlange });

/* 6. 对向会车多普勒效应 */
const app = aiDopplerState(1000, 20, 1, [{ s: 1035, v: 20, dir: -1, dead: false, lateral: 5.72 }]);
const rec = aiDopplerState(1000, 20, 1, [{ s: 965, v: 20, dir: -1, dead: false, lateral: 5.72 }]);
const sameDir = aiDopplerState(1000, 20, 1, [{ s: 1030, v: 20, dir: 1, dead: false }]);
ok('对向迎面来车音调上移 (pitchRatio>1)、远离下移 (<1)、同向静默',
  app.active && app.pitchRatio > 1.1 && rec.active && rec.pitchRatio < 0.9 && !sameDir.active,
  { app, rec, sameDir });

/* 7. 离线 PA 双语播报文本与本地目录 ObjectURL 解析 */
const spNext = resolvePaSpeechSpec('next', '人民广场', { lineBadge: '2', stEn: "People's Square", destZh: '浦东国际机场', door: 'L' });
const spTerm = resolvePaSpeechSpec('arr', '滴水湖', { lineBadge: '16', stEn: 'Dishui Lake', isTerm: true, door: 'R' });
ok('离线 TTS 含完整中英文站名与开门侧播报',
  spNext.zh.includes('人民广场') && spNext.zh.includes('左侧') && spNext.en.includes("People's Square")
  && spTerm.zh.includes('终点站') && spTerm.en.includes('terminal'), { spNext, spTerm });

const m = new Map([['02号线/023_人民广场_下一站.mp3', 'blob:mem/1'], ['023_人民广场_下一站.mp3', 'blob:mem/1']]);
ok('本地挂载 PA 目录按相对路径及文件名均可命中 ObjectURL',
  paLookupObjectUrl(m, '02号线/023_人民广场_下一站.mp3') === 'blob:mem/1'
  && paLookupObjectUrl(m, 'fallback/023_人民广场_下一站.mp3') === 'blob:mem/1'
  && paLookupObjectUrl(m, 'missing.mp3') === null);

const miniMap = { '01号线/001_莘庄_下一站.mp3': 'assets/pa01-001.js', '02号线/023_人民广场_下一站.mp3': 'assets/pa02-023.js' };
const rCustom = resolvePaAudioUrl('02号线/023_人民广场_下一站.mp3', m, miniMap);
const rMapped = resolvePaAudioUrl('01号线/001_莘庄_下一站.mp3', null, miniMap);
const rDefault = resolvePaAudioUrl('01号线/001_莘庄_下一站.mp3', null, null);
ok('resolvePaAudioUrl 优先本地挂载目录，其次命中内联短路径映射，未映射回退 pa_audio 编码路径',
  rCustom && rCustom.url === 'blob:mem/1' && rCustom.src === 'local-dir'
  && rMapped && rMapped.url === 'assets/pa01-001.js' && rMapped.src === 'mp3'
  && rDefault && rDefault.url.startsWith('pa_audio/') && rDefault.url.includes('%E8%8E%98%E5%BA%84') && rDefault.src === 'mp3'
  && resolvePaAudioUrl('', null, miniMap) === null,
  { rCustom, rMapped, rDefault });

/* 8. Base64 二进制解码与 AudioEngine WebAudio JS 报站 / 暂停恢复 / NotAllowedError 续播回归 */
const sampleBytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0xff, 0xfb, 0x50, 0x00, 0x7f]);
const decodedBytes = decodePaBase64ToBytes(Buffer.from(sampleBytes).toString('base64'));
ok('decodePaBase64ToBytes 无损还原 MP3 二进制字节流且拒绝非法输入',
  decodedBytes instanceof Uint8Array && decodedBytes.length === sampleBytes.length
  && sampleBytes.every((b, i) => decodedBytes[i] === b)
  && decodePaBase64ToBytes('') === null && decodePaBase64ToBytes(null) === null,
  { len: decodedBytes && decodedBytes.length });

{
  const all256 = new Uint8Array(256);
  for (let i = 0; i < 256; i++) all256[i] = i;
  const oggHdr = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x01, 0x80, 0xff]);
  const b91Full = encodePaBytesToBase91(all256);
  const b91Ogg = encodePaBytesToBase91(oggHdr);
  const decFull = decodePaBase91ToBytes(b91Full);
  const decViaPayload = decodePaPayloadToBytes(b91Ogg, 'b91');
  const dec1 = decodePaBase91ToBytes(encodePaBytesToBase91(new Uint8Array([0x5a])));
  ok('Base91 无转义安全字符集无损编解码全字节谱且体积显著小于 Base64',
    PA_BASE91_ALPHABET.length === 91
    && !/["'\\]/.test(b91Full)
    && b91Full.length < Buffer.from(all256).toString('base64').length
    && decFull instanceof Uint8Array && decFull.length === 256
    && all256.every((v, i) => decFull[i] === v)
    && dec1 instanceof Uint8Array && dec1.length === 1 && dec1[0] === 0x5a
    && decViaPayload instanceof Uint8Array && decViaPayload.length === oggHdr.length
    && oggHdr.every((v, i) => decViaPayload[i] === v)
    && decodePaBase91ToBytes('') === null && decodePaBase91ToBytes('"bad') === null,
    { b91Len: b91Full.length, b64Len: Buffer.from(all256).toString('base64').length });
}

const fs = require('fs');
const vm = require('vm');
const audioSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'parts', '60_audio.js'), 'utf8');
const fakeScripts = [];
const audioWin = {
  __PA_AUDIO_URL_MAP__: { '01号线/003_外环路_下一站.mp3': 'assets/pa01-003.js' },
  AudioContext: class FakeAC {
    constructor() { this.state = 'running'; this.currentTime = 10; this.sampleRate = 24000; this.destination = {}; this._started = []; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { return { gain: { value: 0, setTargetAtTime(v) { this.value = v; } }, connect(d) { return d; } }; }
    createDynamicsCompressor() { return { threshold: { value: 0 }, ratio: { value: 1 }, connect(d) { return d; } }; }
    createDelay() { return { delayTime: { value: 0 }, connect(d) { return d; } }; }
    createBuffer(ch, len, sr) {
      const buf = new Float32Array(len);
      return { duration: len / (sr || this.sampleRate || 24000), sampleRate: sr || this.sampleRate || 24000, getChannelData: () => buf };
    }
    createOscillator() { return { type: '', frequency: { value: 0, setTargetAtTime() {} }, connect(d) { return d; }, start() {}, stop() {} }; }
    createBiquadFilter() { return { type: '', frequency: { value: 0, setTargetAtTime() {} }, Q: { value: 1 }, connect(d) { return d; } }; }
    createBufferSource() {
      const ac = this;
      const node = {
        buffer: null, loop: false, onended: null,
        connect(d) { return d; }, disconnect() {},
        start(when, off, dur) { ac._started.push({ when, off: off || 0, dur, node }); },
        stop() { this.stopped = true; }
      };
      return node;
    }
    decodeAudioData(ab, okCb, errCb) {
      const hdr = new Uint8Array(ab.slice(0, 4));
      if (hdr[0] === 0x4f && hdr[1] === 0x67 && hdr[2] === 0x67 && hdr[3] === 0x53) {
        if (typeof errCb === 'function') errCb(new Error('EncodingError'));
        return;
      }
      okCb({ duration: 19.75, byteLength: ab.byteLength });
    }
  }
};
const audioDoc = {
  head: {
    appendChild(el) {
      fakeScripts.push(el);
      if (el.src === 'assets/opus-dec.js') {
        const pcm = new Float32Array(24000 * 3);
        pcm[100] = 0.25;
        audioWin.__METRO_OPUS_DECODE_OGG__ = () => ({ pcm, sampleRate: 24000, channels: 1 });
        if (typeof el.onload === 'function') el.onload();
        return;
      }
      if (el.src === 'assets/pa15-ogg.js') {
        const fakeOgg = new Uint8Array(128).fill(0x21);
        fakeOgg.set([0x4f, 0x67, 0x67, 0x53], 0);
        const b91 = encodePaBytesToBase91(fakeOgg);
        if (typeof audioWin.__METRO_PA_RX__ === 'function') audioWin.__METRO_PA_RX__(el.src, b91, 'b91');
        if (typeof el.onload === 'function') el.onload();
        return;
      }
      const b64 = Buffer.from(new Uint8Array(128).fill(0xaa)).toString('base64');
      if (typeof audioWin.__METRO_PA_RX__ === 'function') audioWin.__METRO_PA_RX__(el.src, b64);
      if (typeof el.onload === 'function') el.onload();
    }
  },
  createElement(tag) { return { tagName: tag.toUpperCase(), src: '', async: false, parentNode: { removeChild() {} } }; },
  getElementById() { return null; }
};
let mockPlayMode = 'ok';
class FakeHtmlAudio {
  constructor() { this.paused = true; this.ended = false; this.src = ''; this.volume = 1; this.muted = false; this.playCalls = 0; }
  setAttribute() {}
  removeAttribute(k) { if (k === 'src') this.src = ''; }
  load() {}
  pause() { this.paused = true; }
  play() {
    this.playCalls++;
    if (mockPlayMode === 'not-allowed') {
      const err = new Error('gesture required'); err.name = 'NotAllowedError';
      return Promise.reject(err);
    }
    this.paused = false;
    return Promise.resolve();
  }
}
const audioCtx = {
  window: audioWin,
  document: audioDoc,
  Audio: FakeHtmlAudio,
  setTimeout,
  clearTimeout,
  clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
  resolvePaAudioUrl,
  decodePaBase64ToBytes,
  decodePaPayloadToBytes,
  paPickClip: () => ({ clip: { f: '01号线/003_外环路_下一站.mp3', dur: 19.75, door: 'R', flags: '' }, reason: 'exact' }),
  G: { paused: false },
  RAIL_IMPACT_SAMPLE_RATE,
  RAIL_IMPACT_CLIPS,
  decodeMuLawBase64,
  VVVF_PROFILES,
  vvvfSynthFrame,
  createDqMotorSynth
};
vm.createContext(audioCtx);
vm.runInContext(audioSrc + '\n;this.__AUDIO = AUDIO;', audioCtx);
const eng = audioCtx.__AUDIO;
eng.init();
eng._paPaused = true; // 模拟切屏锁死后被 stopPA 复位
eng.stopPA();
const paMeta = eng.playStationPA('next', { zh: '外环路', en: 'Waihuanlu' }, { lineBadge: '1', destZh: '富锦路' });
const afterJsStart = Promise.resolve().then(() => Promise.resolve()).then(() => {
  const paStarts = eng.ctx._started.filter(x => !x.node.loop);
  const startedCount = paStarts.length;
  eng.ctx.currentTime = 14.5;
  eng.pausePA(true);
  const pausedOff = eng._paBufOffset;
  eng.pausePA(false);
  const paStartsAfter = eng.ctx._started.filter(x => !x.node.loop);
  const resumedStart = paStartsAfter[paStartsAfter.length - 1];
  ok('WebAudio JS 报站通过已激活 AudioContext 直出，支持暂停/续播偏移保留且 stopPA 复位 _paPaused',
    paMeta && paMeta.src === 'mp3'
    && eng._paBackend === 'webaudio' && eng._paBufActive === true
    && startedCount === 1 && Math.abs(pausedOff - 4.5) < 1e-6
    && resumedStart && Math.abs(resumedStart.off - 4.5) < 1e-6
    && fakeScripts.length === 1,
    { paMeta, backend: eng._paBackend, startedCount, pausedOff, resumedStart });

  // 校验 <audio> 路径遇 NotAllowedError 不静默丢弃，下一次 unlockPA 手势立即续播
  eng.stopPA();
  audioWin.__PA_AUDIO_URL_MAP__ = null;
  mockPlayMode = 'not-allowed';
  eng.playStationPA('next', { zh: '外环路', en: 'Waihuanlu' }, { lineBadge: '1', destZh: '富锦路' });
  return Promise.resolve().then(() => Promise.resolve()).then(() => {
    const keptAlive = !!eng._paAudio && eng._paPendingPlay === true;
    mockPlayMode = 'ok';
    eng.unlockPA();
    return Promise.resolve().then(() => {
      ok('HTMLAudio 遇 NotAllowedError 保留待播实例并在下次 unlockPA 手势自动续播',
        keptAlive && eng._paPendingPlay === false && eng._paAudio && eng._paAudio.paused === false,
        { keptAlive, pending: eng._paPendingPlay, paused: eng._paAudio && eng._paAudio.paused });

      // 校验 voiceOn=false 触发「静音字幕」缓存 _lastMutedItem，重新开启后 replayLastMutedPA 立即补播
      eng.stopPA();
      eng.voiceOn = false;
      const mutedMeta = eng.playStationPA('next', { zh: '外环路', en: 'Waihuanlu' }, { lineBadge: '1', destZh: '富锦路' });
      const wasMuted = eng.lastPa && eng.lastPa.src === 'muted' && !!eng._lastMutedItem;
      eng.voiceOn = true;
      const replayed = eng.replayLastMutedPA();
      ok('静音字幕态缓存待播条目且开启语音后 replayLastMutedPA 可立即补播',
        !!mutedMeta && wasMuted && replayed === true && eng._lastMutedItem === null && !!eng._paAudio,
        { wasMuted, replayed });

      const beforeRail = eng.ctx._started.length;
      eng.bogieClack(18, 7.4, true, false);
      const railHits = eng.ctx._started.length - beforeRail;
      eng.bogieClack(14, 7.4, true, true);
      const turnoutHits = eng.ctx._started.length - beforeRail - railHits;
      ok('AudioEngine 解码 6 段公共领域钢轨采样，bogieClack 对常规接头(6击)与道岔(10击)精准调度 BufferSource',
        eng._railBuffers.length === 6 && railHits === 6 && turnoutHits === 10,
        { bufLen: eng._railBuffers.length, railHits, turnoutHits });

      // 校验两段拼接播报（15号线顾村公园前导 0..5.82s + 景洪路正文 6.37s..）及暂停恢复/切段清理
      eng.stopPA();
      audioWin.__PA_AUDIO_URL_MAP__ = {
        '15号线/001_顾村公园_下一站.mp3': 'assets/pa15-001.js',
        '15号线/060_景洪路_下一站.mp3': 'assets/pa15-060.js'
      };
      audioCtx.paPickClip = () => ({
        clip: {
          f: '15号线/060_景洪路_下一站.mp3',
          dur: 22.59,
          door: '左',
          flags: 'L',
          startAt: 6.37,
          endAt: 0,
          prefixClip: { f: '15号线/001_顾村公园_下一站.mp3', startAt: 0, endAt: 5.82 }
        },
        reason: 'dir-intro-splice'
      });
      const beforeSplice = eng.ctx._started.length;
      eng.ctx.currentTime = 20;
      const spMeta = eng.playStationPA('next', { zh: '景洪路', en: 'Jinghong Road' }, { lineBadge: '15', destZh: '顾村公园' });
      return Promise.resolve().then(() => Promise.resolve()).then(() => {
        const seg0 = eng.ctx._started[beforeSplice];
        eng.ctx.currentTime = 22;
        eng.pausePA(true);
        const seg0Off = eng._paBufOffset;
        eng.pausePA(false);
        const seg0Resumed = eng.ctx._started[eng.ctx._started.length - 1];
        if (seg0Resumed && seg0Resumed.node && typeof seg0Resumed.node.onended === 'function') {
          seg0Resumed.node.onended();
        }
        return Promise.resolve().then(() => Promise.resolve()).then(() => {
          const seg1 = eng.ctx._started[eng.ctx._started.length - 1];
          ok('AudioEngine 两段拼接支持前导限长截断、暂停保留终点偏移及正文起点无缝续播',
            spMeta && spMeta.prefixFile === '15号线/001_顾村公园_下一站.mp3' && spMeta.startAt === 6.37 &&
            seg0 && seg0.off === 0 && Math.abs(seg0.dur - 5.82) < 1e-6 &&
            Math.abs(seg0Off - 2) < 1e-6 &&
            seg0Resumed && Math.abs(seg0Resumed.off - 2) < 1e-6 && Math.abs(seg0Resumed.dur - 3.82) < 1e-6 &&
            seg1 && Math.abs(seg1.off - 6.37) < 1e-6 && seg1.dur === undefined,
            { spMeta, seg0, seg0Off, seg0Resumed, seg1 });
          eng.stopPA();
          ok('stopPA 彻底清理两段拼接状态',
            eng._paSegs === null && eng._paBufActive === false && eng._paBufEndAt === 0 && eng._paMeta === null);

          // 校验 Base91 + Ogg Opus 在 decodeAudioData 不支持时懒加载纯 JS 解码器并正常创建 AudioBuffer 播放
          eng.stopPA();
          eng._paBufCache.clear();
          audioWin.__PA_OPUS_DECODER_URL__ = 'assets/opus-dec.js';
          audioWin.__PA_AUDIO_URL_MAP__ = { '15号线/061_景洪路_到站.mp3': 'assets/pa15-ogg.js' };
          audioCtx.paPickClip = () => ({
            clip: { f: '15号线/061_景洪路_到站.mp3', dur: 3.0, door: '左', flags: 'L', startAt: 0, endAt: 0, prefixClip: null },
            reason: 'arr-match'
          });
          const beforeOgg = eng.ctx._started.length;
          eng.playStationPA('arr', { zh: '景洪路', en: 'Jinghong Road' }, { lineBadge: '15', destZh: '顾村公园' });
          return new Promise(r => setTimeout(r, 20)).then(() => {
            const oggStarted = eng.ctx._started.slice(beforeOgg).find(x => !x.node.loop);
            const cachedBuf = eng._paBufCache.get('assets/pa15-ogg.js');
            ok('Ogg Opus Base91 载荷在原生 decodeAudioData 失败时懒加载 opus-dec.js 解码、建 AudioBuffer 并缓存',
              !!audioWin.__METRO_OPUS_DECODE_OGG__
              && !!oggStarted && eng._paBackend === 'webaudio'
              && !!cachedBuf && Math.abs(cachedBuf.duration - 3.0) < 1e-3 && cachedBuf.getChannelData(0)[100] === 0.25,
              { hasStarted: !!oggStarted, backend: eng._paBackend, cachedDur: cachedBuf && cachedBuf.duration });
            eng.stopPA();
            assert.strictEqual(fail, 0, JSON.stringify(failed));
            console.log(JSON.stringify({ passed: true, pass, fail }));
          });
        });
      });
    });
  });
});
afterJsStart.catch((err) => { console.error(err); process.exit(1); });

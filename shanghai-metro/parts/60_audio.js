/* =====================================================================
   声音：多型号 PWM VVVF 谐波合成 + 转向架 4 拍钢轨接头 + 曲线啸叫 + 对向多普勒 + 三级离线 PA
   ===================================================================== */
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.65;
    this.voiceOn = true;
    this.vType = 'IGBT';
    this.vvvfProfile = 'ALSTOM_ONIX';
    this.ready = false;
    this.paGain = null;
    this._paDiag = '';
    this._lastMutedItem = null;
    this._paEl = null;
    this._paUnlocked = false;
    this._paPendingPlay = false;
    this._paBlobUrl = null;
    this._paPlayToken = 0;
    this._paLoading = false;
    this._paFetchCancel = null;
    this._paBuf = null;
    this._paBufSrc = null;
    this._paBufItem = null;
    this._paBufActive = false;
    this._paBufStartedAt = 0;
    this._paBufOffset = 0;
    this._paBufEndAt = 0;
    this._paSegs = null;
    this._paSegIdx = 0;
    this._paSegItem = null;
    this._paSegTimer = null;
    this._paBufCache = new Map();
    this._opusDecPromise = null;
    this._paBackend = null;
    this._paAudio = null;
    this._paMeta = null;
    this._paQueue = [];
    this._paPaused = false;
    this._paHudTimer = 0;
    this.lastPa = null;
    this._customPaUrls = new Map();
    this._customPaCount = 0;
    this._ttsActive = false;
    this._ttsTimer = null;
    this._prevS = null;
    this._lastJointWallT = 0;
    this._dqActive = false;
    this._dqNode = null;
    this._dqScript = null;
    this._dqSynth = null;
    this._dqLastMsgT = 0;
    this._dqBlobUrl = null;
    this._railBuffers = [];
    this._railActiveCount = 0;
    this._railSeq = 0;
    this._wasStoppedForRel = true;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try { const r = this.ctx.resume(); if (r && typeof r.catch === 'function') r.catch(() => {}); } catch (e) {}
      }
      this.unlockPA();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.unlockPA(); return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(this.ctx.destination);
    this.paGain = this.ctx.createGain();
    this.paGain.gain.value = this._paVol();
    this.paGain.connect(this.comp);

    // 隧道早反射多抽头混响总线
    this.echo = this.ctx.createDelay(0.5);
    this.echo.delayTime.value = 0.022;
    this.echoTap2 = this.ctx.createDelay(0.5);
    this.echoTap2.delayTime.value = 0.052;
    this.echoTap3 = this.ctx.createDelay(0.5);
    this.echoTap3.delayTime.value = 0.096;
    this.echoLp = this.ctx.createBiquadFilter();
    this.echoLp.type = 'lowpass';
    this.echoLp.frequency.value = 2200;
    this.echoGain = this.ctx.createGain();
    this.echoGain.gain.value = 0.16;
    this.echo.connect(this.echoLp).connect(this.echoGain).connect(this.master);
    this.echoTap2.connect(this.echoLp);
    this.echoTap3.connect(this.echoLp);
    this.echoSend = this.ctx.createGain();
    this.echoSend.gain.value = 0;
    this.echoSend.connect(this.echo);
    this.echoSend.connect(this.echoTap2);
    this.echoSend.connect(this.echoTap3);

    // 白噪缓冲
    const sr = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // 1. 混合 VVVF 电机主母线：车体壳体 EQ + 实时 dq 电机引擎（带传统振荡器回退与遥测兼容）
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorGain.connect(this.master);
    this.motorGain.connect(this.echoSend);
    this.motorBus = this.motorGain;

    this.motorHpf = this.ctx.createBiquadFilter();
    this.motorHpf.type = 'highpass';
    this.motorHpf.frequency.value = 70;
    this.motorEq1 = this.ctx.createBiquadFilter();
    this.motorEq1.type = 'peaking';
    this.motorEq1.frequency.value = 520;
    this.motorEq1.Q.value = 1.6;
    if (this.motorEq1.gain) this.motorEq1.gain.value = 3.2;
    this.motorEq2 = this.ctx.createBiquadFilter();
    this.motorEq2.type = 'peaking';
    this.motorEq2.frequency.value = 1180;
    this.motorEq2.Q.value = 1.8;
    if (this.motorEq2.gain) this.motorEq2.gain.value = 2.8;
    this.motorBodyLpf = this.ctx.createBiquadFilter();
    this.motorBodyLpf.type = 'lowpass';
    this.motorBodyLpf.frequency.value = 3600;
    this.motorHpf.connect(this.motorEq1).connect(this.motorEq2).connect(this.motorBodyLpf).connect(this.motorGain);

    // 传统振荡器组（始终更新供诊断与 dq 尚未挂载时无缝回退）
    this._legacyBus = this.ctx.createGain();
    this._legacyBus.gain.value = 1;
    this._legacyBus.connect(this.master);
    this._legacyBus.connect(this.echoSend);

    this.oscCarrier = this.ctx.createOscillator();
    this.oscCarrier.type = 'triangle';
    this.oscCarrier.frequency.value = 240;
    this.carrierGain = this.ctx.createGain();
    this.carrierGain.gain.value = 0;
    this.oscCarrier.connect(this.carrierGain).connect(this._legacyBus);
    this.oscCarrier.start();

    this.oscSide1 = this.ctx.createOscillator();
    this.oscSide1.type = 'sine';
    this.oscSide1.frequency.value = 280;
    this.sideGain1 = this.ctx.createGain();
    this.sideGain1.gain.value = 0;
    this.oscSide1.connect(this.sideGain1).connect(this._legacyBus);
    this.oscSide1.start();

    this.oscSide2 = this.ctx.createOscillator();
    this.oscSide2.type = 'sine';
    this.oscSide2.frequency.value = 200;
    this.sideGain2 = this.ctx.createGain();
    this.sideGain2.gain.value = 0;
    this.oscSide2.connect(this.sideGain2).connect(this._legacyBus);
    this.oscSide2.start();

    this.oscMotor = this.ctx.createOscillator();
    this.oscMotor.type = 'sawtooth';
    this.oscMotor.frequency.value = 50;
    this.motorFilter = this.ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 520;
    this._legacyMotorGain = this.ctx.createGain();
    this._legacyMotorGain.gain.value = 0;
    this.oscMotor.connect(this.motorFilter).connect(this._legacyMotorGain).connect(this._legacyBus);
    this.oscMotor.start();

    this.oscGear = this.ctx.createOscillator();
    this.oscGear.type = 'triangle';
    this.oscGear.frequency.value = 40;
    this.gearGain = this.ctx.createGain();
    this.gearGain.gain.value = 0;
    this.oscGear.connect(this.gearGain).connect(this._legacyBus);
    this.oscGear.start();

    // 保留旧字段别名兼容外部调试与回归
    this.osc1 = this.oscCarrier;
    this.osc2 = this.oscSide1;
    this.osc3 = this.oscMotor;
    this.trGain = this.carrierGain;
    this.whineGain = this.sideGain1;

    // 2. 三层轮轨滚动噪声（低频车体 + 中频轨枕/波磨 + 高频钢轨亮泽）
    this.rollSrc = this.ctx.createBufferSource();
    this.rollSrc.buffer = this.noiseBuf;
    this.rollSrc.loop = true;
    this.rollFilter = this.ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 220;
    this.rollFilter.Q.value = 1.4;
    this.rollSubLp = this.ctx.createBiquadFilter();
    this.rollSubLp.type = 'lowpass';
    this.rollSubLp.frequency.value = 120;
    this.rollCorrugBp = this.ctx.createBiquadFilter();
    this.rollCorrugBp.type = 'bandpass';
    this.rollCorrugBp.frequency.value = 340;
    this.rollCorrugBp.Q.value = 3.2;
    this.rollHiBp = this.ctx.createBiquadFilter();
    this.rollHiBp.type = 'bandpass';
    this.rollHiBp.frequency.value = 1950;
    this.rollHiBp.Q.value = 0.9;
    this.rollSubGain = this.ctx.createGain();
    this.rollSubGain.gain.value = 0.65;
    this.rollCorrugGain = this.ctx.createGain();
    this.rollCorrugGain.gain.value = 0.42;
    this.rollHiGain = this.ctx.createGain();
    this.rollHiGain.gain.value = 0.24;
    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.value = 0;
    this.rollSrc.connect(this.rollFilter).connect(this.rollGain);
    this.rollSrc.connect(this.rollSubLp).connect(this.rollSubGain).connect(this.rollGain);
    this.rollSrc.connect(this.rollCorrugBp).connect(this.rollCorrugGain).connect(this.rollGain);
    this.rollSrc.connect(this.rollHiBp).connect(this.rollHiGain).connect(this.rollGain);
    this.rollGain.connect(this.master);
    this.rollGain.connect(this.echoSend);
    this.rollSrc.start();

    // 3. 空气制动嘶声 + 闸瓦高频啸叫
    this.brkSrc = this.ctx.createBufferSource();
    this.brkSrc.buffer = this.noiseBuf;
    this.brkSrc.loop = true;
    this.brkFilter = this.ctx.createBiquadFilter();
    this.brkFilter.type = 'bandpass';
    this.brkFilter.frequency.value = 1850;
    this.brkFilter.Q.value = 0.8;
    this.brkGain = this.ctx.createGain();
    this.brkGain.gain.value = 0;
    this.brkSrc.connect(this.brkFilter).connect(this.brkGain).connect(this.master);
    this.brkSrc.start();

    this.sqOsc = this.ctx.createOscillator();
    this.sqOsc.type = 'sine';
    this.sqOsc.frequency.value = 2400;
    this.sqGain = this.ctx.createGain();
    this.sqGain.gain.value = 0;
    this.sqOsc.connect(this.sqGain).connect(this.master);
    this.sqOsc.start();

    // 4. 小半径曲线轮缘高频尖啸 (R < 400m)
    this.flangeOsc = this.ctx.createOscillator();
    this.flangeOsc.type = 'sawtooth';
    this.flangeOsc.frequency.value = 2580;
    this.flangeFilter = this.ctx.createBiquadFilter();
    this.flangeFilter.type = 'bandpass';
    this.flangeFilter.frequency.value = 2580;
    this.flangeFilter.Q.value = 18;
    this.flangeGain = this.ctx.createGain();
    this.flangeGain.gain.value = 0;
    this.flangeOsc.connect(this.flangeFilter).connect(this.flangeGain);
    this.flangeGain.connect(this.master);
    this.flangeGain.connect(this.echoSend);
    this.flangeOsc.start();

    // 5. 对向会车多普勒气动呼啸声
    this.passSrc = this.ctx.createBufferSource();
    this.passSrc.buffer = this.noiseBuf;
    this.passSrc.loop = true;
    this.passFilter = this.ctx.createBiquadFilter();
    this.passFilter.type = 'bandpass';
    this.passFilter.frequency.value = 340;
    this.passFilter.Q.value = 1.6;
    this.passGain = this.ctx.createGain();
    this.passGain.gain.value = 0;
    this.passPanner = typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;
    if (this.passPanner) {
      this.passSrc.connect(this.passFilter).connect(this.passGain).connect(this.passPanner).connect(this.master);
    } else {
      this.passSrc.connect(this.passFilter).connect(this.passGain).connect(this.master);
    }
    this.passSrc.start();

    // 6. 地下车厢通风底噪
    this.ambSrc = this.ctx.createBufferSource();
    this.ambSrc.buffer = this.noiseBuf;
    this.ambSrc.loop = true;
    this.ambFilter = this.ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 135;
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0;
    this.ambSrc.connect(this.ambFilter).connect(this.ambGain).connect(this.master);
    this.ambSrc.start();

    this._initRailBuffers();
    this._initDqEngine();

    this.ready = true;
    this.unlockPA();
  }

  _initRailBuffers() {
    this._railBuffers = [];
    if (!this.ctx || typeof this.ctx.createBuffer !== 'function') return;
    const targetSr = typeof RAIL_IMPACT_SAMPLE_RATE !== 'undefined' ? RAIL_IMPACT_SAMPLE_RATE : 24000;
    if (typeof RAIL_IMPACT_CLIPS !== 'undefined' && Array.isArray(RAIL_IMPACT_CLIPS) && typeof decodeMuLawBase64 === 'function') {
      for (const clip of RAIL_IMPACT_CLIPS) {
        const samples = decodeMuLawBase64(clip.b64);
        if (!samples || !samples.length) continue;
        const buf = this.ctx.createBuffer(1, samples.length, targetSr);
        const ch = buf.getChannelData(0);
        ch.set(samples);
        this._railBuffers.push(buf);
      }
    }
    if (!this._railBuffers.length) {
      const len = Math.floor(targetSr * 0.16);
      const buf = this.ctx.createBuffer(1, len, targetSr);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / targetSr;
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.015) * 0.65 + Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t / 0.045) * 0.5;
      }
      this._railBuffers.push(buf);
    }
  }

  _attachScriptDq() {
    if (!this.ctx || this._dqActive || typeof createDqMotorSynth !== 'function' || typeof this.ctx.createScriptProcessor !== 'function') return;
    try {
      const bufSz = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 4096 : 2048;
      const sp = this.ctx.createScriptProcessor(bufSz, 0, 2);
      const synth = createDqMotorSynth(this.ctx.sampleRate, {
        profiles: typeof VVVF_PROFILES !== 'undefined' ? VVVF_PROFILES : {}
      });
      sp.onaudioprocess = (ev) => {
        const ob = ev.outputBuffer;
        const ch0 = ob.getChannelData(0);
        const ch1 = ob.numberOfChannels > 1 ? ob.getChannelData(1) : null;
        synth.renderStereo(ch0, ch1);
      };
      sp.connect(this.motorHpf);
      this._dqScript = sp;
      this._dqSynth = synth;
      this._dqActive = true;
      if (this._legacyBus && this._legacyBus.gain) {
        this._legacyBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    } catch (e) {}
  }

  _initDqEngine() {
    if (!this.ctx || typeof createDqMotorSynth !== 'function') return;
    const canWorklet = typeof AudioWorkletNode === 'function'
      && this.ctx.audioWorklet && typeof this.ctx.audioWorklet.addModule === 'function'
      && typeof buildDqWorkletCode === 'function'
      && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    if (!canWorklet) {
      this._attachScriptDq();
      return;
    }
    try {
      const blobUrl = URL.createObjectURL(new Blob([buildDqWorkletCode()], { type: 'application/javascript' }));
      this._dqBlobUrl = blobUrl;
      this.ctx.audioWorklet.addModule(blobUrl).then(() => {
        try { URL.revokeObjectURL(blobUrl); } catch (e) {}
        this._dqBlobUrl = null;
        if (!this.ctx) return;
        const node = new AudioWorkletNode(this.ctx, 'metro-dq-motor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { profiles: typeof VVVF_PROFILES !== 'undefined' ? VVVF_PROFILES : {} }
        });
        node.connect(this.motorHpf);
        this._dqNode = node;
        this._dqActive = true;
        if (this._legacyBus && this._legacyBus.gain) {
          this._legacyBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        }
      }).catch(() => {
        try { URL.revokeObjectURL(blobUrl); } catch (e) {}
        this._dqBlobUrl = null;
        this._attachScriptDq();
      });
    } catch (e) {
      this._attachScriptDq();
    }
  }

  unlockPA() {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        const rp = this.ctx.resume();
        if (rp && typeof rp.catch === 'function') rp.catch(() => {});
      } catch (e) {}
    }
    if (this._paPendingPlay && this._paAudio && this._paAudio.paused && this._paAudio.src && !this._paPaused) {
      this._paPendingPlay = false;
      try {
        const p = this._paAudio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { this._paUnlocked = true; }).catch((err) => {
            if (err && err.name === 'NotAllowedError') this._paPendingPlay = true;
          });
        } else {
          this._paUnlocked = true;
        }
      } catch (e) {}
      return;
    }
    if (this._paUnlocked || typeof Audio === 'undefined') return;
    try {
      const el = this._ensurePaEl();
      if (!el || this._paAudio) return;
      // 使用 blob: 静音 WAV 预解锁移动端复用的 <audio>（严格遵守 CSP media-src 'self' blob:，不走 data:）
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const wav = new Uint8Array([
          82,73,70,70,40,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,
          68,172,0,0,136,88,1,0,2,0,16,0,100,97,116,97,4,0,0,0,0,0,0,0
        ]);
        const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
        el.muted = true;
        el.src = url;
        const done = () => {
          try { URL.revokeObjectURL(url); } catch (e) {}
          if (!this._paAudio && el.src === url) {
            try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {}
            el.muted = false;
          } else if (!this._paAudio) {
            el.muted = false;
          }
        };
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { this._paUnlocked = true; done(); }).catch(() => { done(); });
        } else {
          this._paUnlocked = true;
          done();
        }
      }
    } catch (e) {}
  }

  _ensurePaEl() {
    if (this._paEl) return this._paEl;
    if (typeof Audio === 'undefined') return null;
    const el = new Audio();
    el.preload = 'auto';
    el.playsInline = true;
    try { el.setAttribute('playsinline', ''); el.setAttribute('webkit-playsinline', ''); } catch (e) {}
    this._paEl = el;
    return el;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (!this.volume && typeof l16AudioStop === 'function') l16AudioStop(this);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    if (this.paGain && this.ctx) this.paGain.gain.setTargetAtTime(this._paVol(), this.ctx.currentTime, 0.04);
    if (this._paAudio) this._paAudio.volume = this._paVol();
  }

  mountPaFiles(fileList) {
    this.clearCustomPaFiles();
    const files = Array.from(fileList || []);
    let count = 0;
    for (const file of files) {
      if (!file || !file.name) continue;
      if (!/\.(mp3|wav|ogg|m4a)$/i.test(file.name)) continue;
      let url = '';
      try { url = URL.createObjectURL(file); } catch (e) { continue; }
      if (!url) continue;
      const relRaw = String(file.webkitRelativePath || file.name).replace(/\\/g, '/').replace(/^\/+/, '');
      const parts = relRaw.split('/').filter(Boolean);
      // 支持用户直接选 pa_audio/ 目录或选单条线路目录
      const sub2 = parts.length >= 2 ? parts.slice(-2).join('/') : relRaw;
      for (const k of [relRaw, sub2, file.name]) {
        if (!k) continue;
        this._customPaUrls.set(k, url);
        this._customPaUrls.set(k.toLowerCase(), url);
      }
      count++;
    }
    this._customPaCount = count;
    return { count };
  }

  clearCustomPaFiles() {
    const seen = new Set();
    for (const u of this._customPaUrls.values()) {
      if (u && !seen.has(u)) {
        seen.add(u);
        try { URL.revokeObjectURL(u); } catch (e) {}
      }
    }
    this._customPaUrls.clear();
    this._customPaCount = 0;
  }

  update(dt, st) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    const spd = Math.max(0, st.speed || 0);
    const traction = clamp(st.traction || 0, 0, 1);
    const brake = clamp(st.brake || 0, 0, 1);
    const prof = st.vvvfProfile || this.vvvfProfile || this.vType || 'ALSTOM_ONIX';
    // 用实体UUID而不是对象引用隔离同型号换车，音频引擎不持有退役列车。
    if (this._l16StockKey !== st.stockKey && typeof l16AudioStop === 'function') l16AudioStop(this);
    this._l16StockKey = st.stockKey;
    // 16A02保留原Vorbis采样；解码失败才回退既有合成，不能两套电机叠音。
    const l16Sampled = st.stockModel === 'L16' && typeof l16AudioUpdate === 'function'
      ? l16AudioUpdate(this, spd, { traction, brake, exterior: !!st.exterior, paused: this._paPaused || this.volume <= 0 }, dt)
      : false;
    if (st.stockModel !== 'L16' && typeof l16AudioStop === 'function') l16AudioStop(this);
    if (this._legacyBus && this._legacyBus.gain) {
      this._legacyBus.gain.setTargetAtTime(l16Sampled || this._dqActive ? 0 : 1, t, 0.05);
    }

    // 起步缓解制动排气声
    if (this._wasStoppedForRel && traction > 0.16 && spd < 0.35) {
      this._wasStoppedForRel = false;
      this.hiss(0.42, 0.045);
    } else if (spd < 0.08 && traction < 0.05) {
      this._wasStoppedForRel = true;
    }

    const synth = typeof vvvfSynthFrame === 'function'
      ? vvvfSynthFrame({
          profile: prof,
          speedMs: spd,
          traction,
          brake,
          vmaxKmh: st.vmaxKmh || 80
        })
      : null;

    if (synth) {
      this.oscCarrier.frequency.setTargetAtTime(synth.carrierHz, t, 0.03);
      this.oscSide1.frequency.setTargetAtTime(synth.sideUpperHz, t, 0.03);
      this.oscSide2.frequency.setTargetAtTime(synth.sideLowerHz, t, 0.03);
      this.oscMotor.frequency.setTargetAtTime(synth.motorHz, t, 0.04);
      this.oscGear.frequency.setTargetAtTime(synth.gearHz, t, 0.03);

      this.carrierGain.gain.setTargetAtTime(synth.carrierGain, t, 0.05);
      this.sideGain1.gain.setTargetAtTime(synth.sideGain, t, 0.05);
      this.sideGain2.gain.setTargetAtTime(synth.sideGain * 0.85, t, 0.05);
      if (this._legacyMotorGain) this._legacyMotorGain.gain.setTargetAtTime(synth.motorGain, t, 0.06);
      this.gearGain.gain.setTargetAtTime(synth.gearGain, t, 0.05);

      const effort = Math.max(traction, brake * (synth.regenEff != null ? synth.regenEff : 1));
      const motorTarget = (spd > 0.08 || effort > 0.04) ? clamp(0.42 + 0.58 * effort, 0.35, 1.0) : 0;
      this.motorGain.gain.setTargetAtTime(l16Sampled ? 0 : motorTarget, t, 0.05);
    }

    if (this.motorBodyLpf) {
      this.motorBodyLpf.frequency.setTargetAtTime(st.exterior ? 4800 : 3600, t, 0.08);
    }

    // 同步实时状态到 dq 物理电机合成器 (AudioWorklet 约 30Hz 节流，ScriptProcessor 直接传值)
    if (l16Sampled && !synth) this.motorGain.gain.setTargetAtTime(0, t, 0.05);
    const dqState = { profileId: prof, speedMs: l16Sampled ? 0 : spd, traction: l16Sampled ? 0 : traction, brake: l16Sampled ? 0 : brake, exterior: !!st.exterior };
    if (this._dqSynth) {
      this._dqSynth.setState(dqState);
    } else if (this._dqNode && this._dqNode.port) {
      const nowW = typeof performance !== 'undefined' && performance.now ? performance.now() : t * 1000;
      if (nowW - this._dqLastMsgT > 28) {
        this._dqLastMsgT = nowW;
        try { this._dqNode.port.postMessage(dqState); } catch (e) {}
      }
    }

    // 三层轮轨滚动声 + 波磨呼啸
    const rollF = 180 + spd * 15;
    const extBoost = st.exterior ? 1.25 : 1.0;
    const rollG = spd < 0.3 ? 0 : Math.min(0.14, (spd / 24) * (st.inTunnel ? 0.115 : 0.072) * extBoost);
    this.rollFilter.frequency.setTargetAtTime(rollF, t, 0.08);
    if (this.rollCorrugBp) this.rollCorrugBp.frequency.setTargetAtTime(clamp(170 + spd * 17, 170, 560), t, 0.08);
    if (this.rollHiBp) this.rollHiBp.frequency.setTargetAtTime(clamp(1400 + spd * 60, 1400, 3200), t, 0.08);
    this.rollGain.gain.setTargetAtTime(rollG, t, 0.08);
    this.echoSend.gain.setTargetAtTime(st.inTunnel ? 0.44 : (st.nearStation ? 0.22 : 0.04), t, 0.15);

    // 真实 Public-Domain 钢轨接头/高架伸缩缝/道岔撞击（磁浮自动关闭）
    if (Number.isFinite(st.s) && !st.maglev) {
      if (this._prevS != null && spd > 1.5 && typeof shouldTriggerJoint === 'function') {
        const railStep = st.elevated ? 30 : 90;
        const jHit = shouldTriggerJoint(this._prevS, st.s, st.turnouts, railStep);
        const nowWall = typeof performance !== 'undefined' && performance.now ? performance.now() * 0.001 : t;
        if (jHit && (nowWall - this._lastJointWallT) > 0.22) {
          this._lastJointWallT = nowWall;
          this.bogieClack(spd, st.bogieHalf || 7.4, !!st.inTunnel, jHit.kind === 'turnout', !!st.elevated, !!st.apm);
        }
      }
      this._prevS = st.s;
    } else if (Number.isFinite(st.s)) {
      this._prevS = st.s;
    }

    // 小半径曲线轮缘尖啸 (R < 400m)
    if (this.flangeGain && typeof curveFlangeIntensity === 'function') {
      const fl = curveFlangeIntensity(st.curvature || 0, spd, !!st.inTunnel);
      this.flangeOsc.frequency.setTargetAtTime(fl.freqHz, t, 0.06);
      this.flangeFilter.frequency.setTargetAtTime(fl.freqHz, t, 0.06);
      this.flangeGain.gain.setTargetAtTime(fl.gain, t, 0.08);
    }

    // 对向 AI 会车多普勒声压与音高变换
    if (this.passGain && typeof aiDopplerState === 'function') {
      const dp = aiDopplerState(st.s, spd, st.dir ?? 1, st.aiTrains);
      this.passFilter.frequency.setTargetAtTime(340 * dp.pitchRatio, t, 0.04);
      this.passGain.gain.setTargetAtTime(dp.gain * (st.inTunnel ? 1.35 : 0.9), t, 0.04);
      if (this.passPanner) this.passPanner.pan.setTargetAtTime(dp.pan, t, 0.05);
    }

    // 空气制动声（低速时风阀放气；驻停前略带闸瓦啸叫）
    this.brkGain.gain.setTargetAtTime(brake * (spd > 0.4 ? 0.048 : 0.005), t, 0.08);
    const sqOn = brake > 0.2 && spd > 0.3 && spd < 3.6;
    this.sqGain.gain.setTargetAtTime(sqOn ? 0.015 * Math.sin(spd * 1.4) ** 2 : 0, t, 0.05);
    this.sqOsc.frequency.setTargetAtTime(2200 + spd * 140, t, 0.06);
    this.ambGain.gain.setTargetAtTime(st.inTunnel ? 0.025 : 0.012, t, 0.25);

    if (this._paHudTimer > 0 && !this._paPaused) {
      this._paHudTimer -= dt;
      if (this._paHudTimer <= 0 && !this.isPaBusy()) {
        this._paHudTimer = 0;
        this._updatePaHud(null);
      }
    }
  }

  _scheduleRailSample(when, gainVal, rateVal, filterHz, inTunnel, isApm, isFrogBoost) {
    if (!this.ctx || !this._railBuffers || !this._railBuffers.length) return;
    if (this._railActiveCount >= 24) return;
    const buf = this._railBuffers[this._railSeq % this._railBuffers.length];
    this._railSeq++;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (src.playbackRate) src.playbackRate.value = rateVal;

    const g = this.ctx.createGain();
    g.gain.value = gainVal;

    const flt = this.ctx.createBiquadFilter();
    flt.type = isApm ? 'lowpass' : (isFrogBoost ? 'peaking' : 'lowpass');
    flt.frequency.value = isApm ? 320 : (isFrogBoost ? 1280 : filterHz);
    if (isFrogBoost && flt.Q) flt.Q.value = 1.6;
    if (isFrogBoost && flt.gain) flt.gain.value = 4.5;

    src.connect(flt).connect(g);
    g.connect(this.master);
    if (inTunnel) g.connect(this.echoSend);

    this._railActiveCount++;
    src.onended = () => {
      this._railActiveCount = Math.max(0, this._railActiveCount - 1);
      try { src.disconnect(); flt.disconnect(); g.disconnect(); } catch (e) {}
    };
    src.start(when);
  }

  bogieClack(vMs, bogieHalf = 7.4, inTunnel = false, isTurnout = false, isElevated = false, isApm = false) {
    if (!this.ready || !this.ctx || vMs < 1.2) return;
    const t0 = this.ctx.currentTime;
    const speedScale = clamp(Math.pow(vMs / 16, 0.65), 0.38, 1.32);
    const envAmp = (inTunnel ? 1.15 : 0.96) * (isApm ? 0.45 : 1.0);
    const baseAmp = (isTurnout ? 0.24 : 0.16) * envAmp * speedScale;
    const dtAxle = clamp(2.5 / vMs, 0.04, 0.85);
    const dtBogie12 = clamp((bogieHalf * 2) / vMs, dtAxle + 0.05, 2.8);
    const dtCar2 = clamp((bogieHalf * 2 + 7.2) / vMs, dtBogie12 + 0.08, 4.0);

    const schedulePass = (baseT, gainScale, lpfHz, frog) => {
      const rateA = (frog ? 1.10 : 0.96) + (this._railSeq % 3) * 0.03;
      const rateB = rateA * 0.95;
      this._scheduleRailSample(baseT, baseAmp * gainScale, rateA, lpfHz, inTunnel, isApm, frog);
      this._scheduleRailSample(baseT + dtAxle, baseAmp * gainScale * 0.90, rateB, lpfHz * 0.94, inTunnel, isApm, frog);
    };

    if (isTurnout) {
      // 尖轨(0m) + 开放辙叉心(+6.2m) 连续过岔撞击
      schedulePass(t0, 0.88, 3600, false);
      schedulePass(t0 + dtBogie12, 0.68, 2800, false);
      const tFrog = t0 + 6.2 / vMs;
      schedulePass(tFrog, 1.18, 4200, true);
      schedulePass(tFrog + dtBogie12, 0.82, 3200, true);
      schedulePass(tFrog + dtCar2, 0.48, 2200, false);
    } else {
      schedulePass(t0, 1.0, 3200, false);
      schedulePass(t0 + dtBogie12, 0.76, 2600, false);
      schedulePass(t0 + dtCar2, 0.44, 2000, false);
      if (isElevated && !isApm) {
        // 高架箱梁 74 -> 32 Hz 空腔低频共鸣叠加
        for (const dtB of [0, dtBogie12]) {
          const tw = t0 + dtB;
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          if (o.frequency && typeof o.frequency.setValueAtTime === 'function') {
            o.frequency.setValueAtTime(74, tw);
            o.frequency.exponentialRampToValueAtTime(32, tw + 0.09);
          } else if (o.frequency) {
            o.frequency.value = 74;
          }
          if (g.gain && typeof g.gain.setValueAtTime === 'function') {
            g.gain.setValueAtTime(0.0001, tw);
            g.gain.linearRampToValueAtTime(baseAmp * 0.36, tw + 0.006);
            g.gain.exponentialRampToValueAtTime(0.0001, tw + 0.13);
          }
          o.connect(g).connect(this.master);
          o.start(tw);
          o.stop(tw + 0.14);
        }
      }
    }
  }

  chime(kind) {
    if (!this.ready || !this.ctx) return;
    const notes = kind === 'open' ? [659.25, 783.99, 987.77] : [783.99, 659.25, 523.25];
    const now = this.ctx.currentTime;
    notes.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + i * 0.13);
      g.gain.exponentialRampToValueAtTime(0.085, now + i * 0.13 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.13 + 0.34);
      o.connect(g).connect(this.master);
      o.start(now + i * 0.13); o.stop(now + i * 0.13 + 0.38);
    });
  }

  hiss(dur = 0.7, vol = 0.06) {
    if (!this.ready || !this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2800; f.Q.value = 0.9;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(now); s.stop(now + dur + 0.05);
  }

  windGust(strength = 1) {
    if (!this.ready || !this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 1.8;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.10 * strength, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    s.connect(f).connect(g).connect(this.master);
    s.start(now); s.stop(now + 0.5);
  }

  thud() {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, now);
    o.frequency.exponentialRampToValueAtTime(32, now + 0.14);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.2);
  }
  thump() { return this.thud(); }

  horn() {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    [311.13, 392.00].forEach(f => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f;
      const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1400;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.04);
      g.gain.setValueAtTime(0.09, now + 0.34);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      o.connect(fl).connect(g).connect(this.master);
      o.start(now); o.stop(now + 0.55);
    });
  }

  beep(high = false) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = high ? 1320 : 880;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.15);
  }

  gateBeep(ok = true) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = ok ? [1180, 1560] : [420, 340];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.075;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = ok ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(ok ? 0.048 : 0.052, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      o.connect(g).connect(this.master);
      o.start(t0); o.stop(t0 + 0.12);
    });
  }

  _paVol() {
    return clamp((this.volume || 0.65) * 1.15, 0, 1);
  }

  isPaBusy() {
    return !!(this._paAudio && !this._paAudio.ended) || !!this._paBufActive || !!this._paLoading || !!this._ttsActive || !!(this._paSegs && this._paSegs.length);
  }

  _revokePaBlob() {
    if (this._paBlobUrl) {
      const u = this._paBlobUrl;
      this._paBlobUrl = null;
      try { if (typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(u); } catch (e) {}
    }
  }

  /* 仅写入内存诊断环缓冲 window.__PA_DIAG_LOG__，不污染玩家报站字幕条 */
  _paDiagSet(s) {
    this._paDiag = String(s || '');
    try {
      if (typeof window === 'undefined') return;
      const log = window.__PA_DIAG_LOG__ || (window.__PA_DIAG_LOG__ = []);
      log.push(Date.now() + ' ' + this._paDiag);
      if (log.length > 60) log.shift();
    } catch (e) {}
  }

  _stopPaBufNode() {
    const src = this._paBufSrc;
    this._paBufSrc = null;
    if (src) {
      try { src.onended = null; src.stop(0); } catch (e) {}
      try { src.disconnect(); } catch (e) {}
    }
  }

  _updatePaHud(meta, holdSec = 0) {
    const box = typeof document !== 'undefined' ? document.getElementById('hudPa') : null;
    if (!box) return;
    if (!meta) {
      box.classList.remove('on', 'muted');
      return;
    }
    const tag = document.getElementById('hudPaTag');
    const txt = document.getElementById('hudPaTxt');
    const isTts = meta.src === 'tts-fallback';
    box.classList.toggle('muted', !this.voiceOn);
    if (tag) {
      tag.textContent = !this.voiceOn ? '静音字幕 · 点此开启'
        : isTts ? '离线TTS'
        : meta.tagKind === 'express' ? '大站车播报'
        : meta.tagKind === 'term' ? '终点站播报'
        : meta.tagKind === 'arr' ? '到站广播' : '下站预告';
    }
    if (txt) txt.textContent = meta.subTxt || meta.station || '';
    box.classList.add('on');
    this._paHudTimer = holdSec > 0 ? holdSec / 1000 : 0;
  }

  stopPA() {
    this._paPlayToken++;
    if (this._paFetchCancel) this._paFetchCancel();
    this._paLoading = false;
    this._paPendingPlay = false;
    this._paQueue.length = 0;
    this._paMeta = null;
    this._paHudTimer = 0;
    this._paSegs = null;
    this._paSegIdx = 0;
    this._paSegItem = null;
    this._paBufEndAt = 0;
    if (this._paSegTimer) { clearInterval(this._paSegTimer); this._paSegTimer = null; }
    this._stopPaBufNode();
    this._paBuf = null;
    this._paBufItem = null;
    this._paBufActive = false;
    this._paBufOffset = 0;
    this._paBufStartedAt = 0;
    if (typeof G === 'undefined' || !G.paused) this._paPaused = false;
    if (this._ttsTimer) { clearTimeout(this._ttsTimer); this._ttsTimer = null; }
    this._ttsActive = false;
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {}
    const prev = this._paAudio;
    this._paAudio = null;
    if (prev) {
      try {
        prev.onended = null; prev.onerror = null;
        prev.ontimeupdate = null; prev.onloadedmetadata = null; prev.onseeked = null;
        prev.muted = false;
        prev.pause(); prev.removeAttribute('src'); prev.load();
      } catch (e) {}
    }
    this._revokePaBlob();
    this._updatePaHud(null);
  }

  pausePA(paused) {
    this._paPaused = !!paused;
    if (paused && typeof l16AudioStop === 'function') l16AudioStop(this);
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis && this._ttsActive) {
        if (this._paPaused) window.speechSynthesis.pause();
        else window.speechSynthesis.resume();
      }
    } catch (e) {}
    if (this._paPaused) {
      if (this._paBufSrc && this.ctx) {
        this._paBufOffset += Math.max(0, this.ctx.currentTime - this._paBufStartedAt);
        this._stopPaBufNode();
      }
      if (this._paAudio && !this._paAudio.paused) {
        try { this._paAudio.pause(); } catch (e) {}
      }
    } else {
      if (this._paBufActive && this._paBuf && !this._paBufSrc) {
        this._startPaBufNode(this._paBuf, this._paBufOffset, this._paBufItem, this._paPlayToken, this._paBufEndAt);
      } else if (this._paAudio && this._paAudio.paused && this._paAudio.src) {
        try {
          const p = this._paAudio.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err) => {
              if (err && err.name === 'NotAllowedError') this._paPendingPlay = true;
            });
          }
        } catch (e) {}
      } else if (!this.isPaBusy() && this._paQueue.length) {
        this._pumpPaQueue();
      }
    }
  }

  _pumpPaQueue() {
    if (this._paPaused || this.isPaBusy() || !this._paQueue.length) return;
    const next = this._paQueue.shift();
    this._startPaItem(next);
  }

  _triggerTtsFallback(item, fromMp3Error = false) {
    const meta = item.meta;
    const canSpeak = typeof window !== 'undefined'
      && window.speechSynthesis
      && typeof window.SpeechSynthesisUtterance === 'function';

    if (this.voiceOn && !this._paPaused) this.chime(meta.kind === 'arr' ? 'close' : 'open');

    if (canSpeak && this.voiceOn && meta.speechSpec) {
      meta.src = 'tts-fallback';
      this._ttsActive = true;
      this.lastPa = Object.assign({}, meta, { startedAt: Date.now() });
      this._paMeta = meta;
      this._updatePaHud(meta, 6200);
      try {
        window.speechSynthesis.cancel();
        const uZh = new window.SpeechSynthesisUtterance(meta.speechSpec.zh);
        uZh.lang = 'zh-CN';
        uZh.rate = 1.02;
        uZh.volume = this._paVol();
        const finishTts = () => {
          if (!this._ttsActive) return;
          this._ttsActive = false;
          if (this._ttsTimer) { clearTimeout(this._ttsTimer); this._ttsTimer = null; }
          this._paMeta = null;
          this._updatePaHud(null);
          this._pumpPaQueue();
        };
        const uEn = new window.SpeechSynthesisUtterance(meta.speechSpec.en);
        uEn.lang = 'en-US';
        uEn.rate = 1.04;
        uEn.volume = this._paVol();
        uEn.onend = finishTts;
        uEn.onerror = finishTts;
        uZh.onend = () => {
          if (!this._ttsActive) return;
          try { window.speechSynthesis.speak(uEn); } catch (e) { finishTts(); }
        };
        uZh.onerror = finishTts;
        window.speechSynthesis.speak(uZh);
        this._ttsTimer = setTimeout(finishTts, 12000);
        return;
      } catch (e) {
        this._ttsActive = false;
      }
    }

    meta.src = fromMp3Error ? 'mp3-error' : 'none';
    this.lastPa = Object.assign({}, meta, { startedAt: Date.now() });
    this._updatePaHud(meta, 4800);
    this._paMeta = null;
    this._pumpPaQueue();
  }

  _loadPaJsPayload(srcUrl) {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        reject(new Error('no-dom'));
        return;
      }
      const waiters = window.__METRO_PA_WAITERS__ || (window.__METRO_PA_WAITERS__ = Object.create(null));
      if (typeof window.__METRO_PA_RX__ !== 'function') {
        window.__METRO_PA_RX__ = (key, payload, enc) => {
          const list = waiters[key];
          if (!list || !list.length) return;
          delete waiters[key];
          const pkt = { payload, enc: enc || 'b64' };
          for (const cb of list) {
            try { cb(null, pkt); } catch (e) {}
          }
        };
      }
      let settled = false;
      const s = document.createElement('script');
      s.async = true;
      s.src = srcUrl;
      const finish = (err, pkt) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (waiters[srcUrl]) {
          waiters[srcUrl] = waiters[srcUrl].filter(fn => fn !== onData);
          if (!waiters[srcUrl].length) delete waiters[srcUrl];
        }
        try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) {}
        if (err) reject(err);
        else resolve(pkt);
      };
      const onData = (err, pkt) => finish(err, pkt);
      (waiters[srcUrl] || (waiters[srcUrl] = [])).push(onData);
      const timer = setTimeout(() => finish(new Error('pa-js-timeout')), 12000);
      s.onerror = () => finish(new Error('js-onerror'));
      s.onload = () => {
        if (!settled) setTimeout(() => finish(new Error('pa-js-empty')), 0);
      };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  _loadOpusDecoder() {
    if (typeof window !== 'undefined' && typeof window.__METRO_OPUS_DECODE_OGG__ === 'function') {
      return Promise.resolve(window.__METRO_OPUS_DECODE_OGG__);
    }
    if (this._opusDecPromise) return this._opusDecPromise;
    const url = (typeof window !== 'undefined' && window.__PA_OPUS_DECODER_URL__) || '';
    if (!url || typeof document === 'undefined') {
      return Promise.reject(new Error('no-opus-decoder'));
    }
    this._opusDecPromise = new Promise((resolve, reject) => {
      let settled = false;
      const s = document.createElement('script');
      s.async = true;
      s.src = url;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          this._opusDecPromise = null;
          reject(err);
        } else if (typeof window !== 'undefined' && typeof window.__METRO_OPUS_DECODE_OGG__ === 'function') {
          resolve(window.__METRO_OPUS_DECODE_OGG__);
        } else {
          this._opusDecPromise = null;
          reject(new Error('opus-decoder-empty'));
        }
      };
      const timer = setTimeout(() => done(new Error('opus-decoder-timeout')), 12000);
      s.onerror = () => done(new Error('opus-decoder-error'));
      s.onload = () => done(null);
      (document.head || document.documentElement).appendChild(s);
    });
    return this._opusDecPromise;
  }

  _decodePaAudioBytes(bytes) {
    const isOgg = !!(bytes && bytes.byteLength >= 4
      && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53);
    const tryJsOpus = () => this._loadOpusDecoder().then((decodeOgg) => {
      const out = decodeOgg(bytes);
      if (!out || !out.pcm || !out.pcm.length || !this.ctx || typeof this.ctx.createBuffer !== 'function') {
        throw new Error('opus-pcm-empty');
      }
      const ch = out.channels || 1;
      const buf = this.ctx.createBuffer(ch, out.pcm.length, out.sampleRate || 24000);
      buf.getChannelData(0).set(out.pcm);
      return buf;
    });
    if (!this.ctx || typeof this.ctx.decodeAudioData !== 'function') {
      return isOgg ? tryJsOpus() : Promise.reject(new Error('no-decode'));
    }
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return new Promise((resolve, reject) => {
      let handled = false;
      const onOk = (buf) => { if (!handled) { handled = true; resolve(buf); } };
      const onErr = (e) => { if (!handled) { handled = true; reject(e || new Error('decode-error')); } };
      try {
        const ret = this.ctx.decodeAudioData(ab, onOk, onErr);
        if (ret && typeof ret.catch === 'function') ret.catch(onErr);
      } catch (e) {
        onErr(e);
      }
    }).catch((err) => (isOgg ? tryJsOpus() : Promise.reject(err)));
  }

  _resolvePaUrl(fileRel) {
    if (!fileRel) return null;
    const urlMap = (typeof window !== 'undefined' && window.__PA_AUDIO_URL_MAP__) || null;
    return (typeof resolvePaAudioUrl === 'function')
      ? resolvePaAudioUrl(fileRel, this._customPaUrls, urlMap)
      : {
          url: (typeof paLookupObjectUrl === 'function' && paLookupObjectUrl(this._customPaUrls, fileRel))
            || ('pa_audio/' + String(fileRel).split('/').map(encodeURIComponent).join('/')),
          src: (typeof paLookupObjectUrl === 'function' && paLookupObjectUrl(this._customPaUrls, fileRel)) ? 'local-dir' : 'mp3'
        };
  }

  _cachePaBuf(srcUrl, audioBuf) {
    if (!srcUrl || !audioBuf || !this._paBufCache) return;
    if (this._paBufCache.has(srcUrl)) this._paBufCache.delete(srcUrl);
    this._paBufCache.set(srcUrl, audioBuf);
    const policy = typeof window !== 'undefined' && window.__METRO_ANDROID__ && window.__METRO_ANDROID__.audio;
    const byteSize = buf => (buf.length || 0) * (buf.numberOfChannels || 1) * 4;
    let bytes = policy ? Array.from(this._paBufCache.values()).reduce((n, buf) => n + byteSize(buf), 0) : 0;
    while (this._paBufCache.size > (policy ? policy.cacheEntries : 6) || (policy && bytes > policy.cacheBytes)) {
      const oldest = this._paBufCache.keys().next().value;
      bytes -= byteSize(this._paBufCache.get(oldest));
      this._paBufCache.delete(oldest);
    }
  }

  _prefetchPaJsBuffer(srcUrl) {
    if (!srcUrl || (this._paBufCache && this._paBufCache.has(srcUrl))) return;
    this._loadPaJsPayload(srcUrl).then((res) => {
      const payload = res && typeof res === 'object' ? res.payload : res;
      const enc = res && typeof res === 'object' ? res.enc : 'b64';
      const bytes = (typeof decodePaPayloadToBytes === 'function')
        ? decodePaPayloadToBytes(payload, enc)
        : ((typeof decodePaBase64ToBytes === 'function') ? decodePaBase64ToBytes(payload) : null);
      if (!bytes || bytes.byteLength < 64) return;
      if (!this.ctx) this.init();
      if (!this.ctx) return;
      this._decodePaAudioBytes(bytes).then((buf) => this._cachePaBuf(srcUrl, buf), () => {});
    }).catch(() => {});
  }

  _onPaSegmentDone(item, token) {
    if (token !== this._paPlayToken) return;
    if (this._paSegs && this._paSegIdx + 1 < this._paSegs.length) {
      this._paSegIdx++;
      this._playPaSegment(this._paSegIdx, item, token);
      return;
    }
    this._paSegs = null;
    this._paSegIdx = 0;
    this._paSegItem = null;
    this._paBuf = null;
    this._paBufItem = null;
    this._paBufActive = false;
    this._paBufOffset = 0;
    this._paBufEndAt = 0;
    this._paMeta = null;
    this._updatePaHud(null);
    this._pumpPaQueue();
  }

  _playPaSegment(segIdx, item, token) {
    if (token !== this._paPlayToken) return;
    const seg = this._paSegs && this._paSegs[segIdx];
    if (!seg || !seg.url) {
      this._onPaSegmentDone(item, token);
      return;
    }
    if (/\.js(?:[?#]|$)/i.test(seg.url)) {
      this._startPaJsItem(item, seg.url, token, seg);
      return;
    }
    const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
    if (android && android.audio.decoded) {
      this._startPaBinaryItem(item, seg.url, token, seg);
      return;
    }
    if (typeof Audio !== 'undefined') {
      try {
        this._playPaHtmlAudio(seg.url, item, token, null, seg);
        return;
      } catch (e) {}
    }
    this._paSegs = null;
    this._paSegIdx = 0;
    this._paSegItem = null;
    this._triggerTtsFallback(item);
  }

  _startPaBufNode(audioBuf, offset, item, token, endAt = 0) {
    if (token !== this._paPlayToken || !this.ctx || !audioBuf) return;
    if (this.ctx.state === 'suspended') {
      try {
        const rp = this.ctx.resume();
        if (rp && typeof rp.catch === 'function') rp.catch(() => {});
      } catch (e) {}
    }
    this._stopPaBufNode();
    const dur = Number(audioBuf.duration) || 0;
    const off = Math.max(0, Number(offset) || 0);
    const limit = endAt > 0 ? (dur > 0 ? Math.min(dur, endAt) : endAt) : dur;
    if (limit > 0 && off >= limit - 0.02) {
      this._paBuf = null;
      this._paBufItem = null;
      this._paBufActive = false;
      this._paBufOffset = 0;
      this._paBufEndAt = 0;
      this._onPaSegmentDone(item, token);
      return;
    }
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = audioBuf;
    const dest = this.paGain || this.master || this.ctx.destination;
    if (this.paGain) this.paGain.gain.value = this._paVol();
    src.connect(dest);
    this._paBufSrc = src;
    this._paBuf = audioBuf;
    this._paBufItem = item;
    this._paBufActive = true;
    this._paBufOffset = off;
    this._paBufEndAt = endAt > 0 ? limit : 0;
    this._paBufStartedAt = this.ctx.currentTime;
    this._paBackend = 'webaudio';
    src.onended = () => {
      if (token !== this._paPlayToken || this._paBufSrc !== src) return;
      this._paBufSrc = null;
      if (this._paPaused) return;
      this._paBuf = null;
      this._paBufItem = null;
      this._paBufActive = false;
      this._paBufOffset = 0;
      this._paBufEndAt = 0;
      this._onPaSegmentDone(item, token);
    };
    try {
      if (this._paBufEndAt > 0) src.start(0, off, Math.max(0.01, limit - off));
      else src.start(0, off);
      this._paDiagSet('play ctx=' + this.ctx.state + ' g=' + (this.paGain ? this.paGain.gain.value.toFixed(2) : 'm'));
      setTimeout(() => {
        if (token !== this._paPlayToken || !this.ctx) return;
        this._paDiagSet('play ctx=' + this.ctx.state + (this.ctx.currentTime > t0 + 0.3 ? ' clock-ok' : ' clock-STUCK'));
      }, 900);
    } catch (e) {
      this._paDiagSet('start-fail ' + (e && e.name ? e.name : 'err'));
      this._stopPaBufNode();
      this._paSegs = null;
      this._paSegIdx = 0;
      this._paSegItem = null;
      this._paBuf = null;
      this._paBufItem = null;
      this._paBufActive = false;
      this._paBufEndAt = 0;
      this._paMeta = null;
      this._triggerTtsFallback(item, true);
    }
  }

  _playPaHtmlAudio(srcUrl, item, token, blobUrlToRevoke, seg = null) {
    const a = this._ensurePaEl() || (typeof Audio !== 'undefined' ? new Audio() : null);
    if (!a) {
      this._revokePaBlob();
      this._paSegs = null;
      this._paSegIdx = 0;
      this._paSegItem = null;
      this._triggerTtsFallback(item, true);
      return;
    }
    if (this._paSegTimer) { clearInterval(this._paSegTimer); this._paSegTimer = null; }
    try {
      a.onended = null;
      a.onerror = null;
      a.ontimeupdate = null;
      a.onloadedmetadata = null;
      a.onseeked = null;
      a.muted = false;
      a.pause();
    } catch (e) {}
    this._revokePaBlob();
    if (blobUrlToRevoke) this._paBlobUrl = blobUrlToRevoke;
    const startAt = seg ? Math.max(0, Number(seg.startAt) || 0) : 0;
    const endAt = seg ? Math.max(0, Number(seg.endAt) || 0) : 0;
    a.muted = startAt > 0;
    a.preload = 'auto';
    a.volume = this._paVol();
    a.src = srcUrl;
    this._paAudio = a;
    this._paPendingPlay = false;
    this._paBackend = 'html-audio';
    let segDone = false;
    let seekApplied = false;
    const cleanup = () => {
      if (this._paSegTimer) { clearInterval(this._paSegTimer); this._paSegTimer = null; }
      if (this._paAudio === a) this._paAudio = null;
      a.onended = null;
      a.onerror = null;
      a.ontimeupdate = null;
      a.onloadedmetadata = null;
      a.onseeked = null;
      a.muted = false;
      this._paPendingPlay = false;
      this._revokePaBlob();
    };
    const finishSeg = () => {
      if (segDone || token !== this._paPlayToken) return;
      segDone = true;
      cleanup();
      this._onPaSegmentDone(item, token);
    };
    const applySeek = () => {
      if (seekApplied || token !== this._paPlayToken || this._paAudio !== a || startAt <= 0) return;
      seekApplied = true;
      const dur = Number(a.duration);
      const target = (Number.isFinite(dur) && dur > 0) ? Math.min(startAt, Math.max(0, dur - 0.1)) : startAt;
      try { a.currentTime = target; } catch (e) { a.muted = false; }
    };
    if (startAt > 0) {
      a.onloadedmetadata = applySeek;
      a.onseeked = () => {
        if (token === this._paPlayToken && this._paAudio === a) a.muted = false;
      };
      if (a.readyState >= 1) applySeek();
    }
    const checkProgress = () => {
      if (segDone || token !== this._paPlayToken || this._paAudio !== a) return;
      if (startAt > 0 && a.muted && Number(a.currentTime) >= startAt - 0.2) a.muted = false;
      if (endAt > 0 && !a.paused && !this._paPaused && Number(a.currentTime) >= endAt) {
        try { a.pause(); } catch (e) {}
        finishSeg();
      }
    };
    if (startAt > 0 || endAt > 0) a.ontimeupdate = checkProgress;
    if (endAt > 0) this._paSegTimer = setInterval(checkProgress, 40);
    a.onended = finishSeg;
    a.onerror = () => {
      if (token !== this._paPlayToken) return;
      cleanup();
      this._paSegs = null;
      this._paSegIdx = 0;
      this._paSegItem = null;
      if (typeof window !== 'undefined' && window.__METRO_ANDROID__) {
        this._warnPaFailure(new Error('media-' + (a.error ? a.error.code : 'unknown')));
      } else if (!this._missingPaWarned && typeof toast === 'function') {
        this._missingPaWarned = true;
        toast('未找到原声 pa_audio，已切换离线门音 + TTS 双语报站（可在设置中挂载本地文件夹）', 'info', 6200);
      }
      this._triggerTtsFallback(item, true);
    };
    if (!this._paPaused) {
      try {
        const p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this._paUnlocked = true;
            this._paDiagSet('html-audio playing');
            if (startAt > 0 && !seekApplied && a.readyState >= 1) applySeek();
          }).catch((err) => {
            if (token !== this._paPlayToken || this._paAudio !== a) return;
            const name = err && err.name ? String(err.name) : '';
            this._paDiagSet('html-audio-FAIL ' + (name || 'err'));
            if (name === 'AbortError') return;
            if (name === 'NotAllowedError') {
              // 保留当前报站实例，待下一次触屏/按键手势立即自动续播，不静默丢弃
              this._paPendingPlay = true;
              return;
            }
            if (a.paused) {
              cleanup();
              this._paSegs = null;
              this._paSegIdx = 0;
              this._paSegItem = null;
              this._paMeta = null;
              this._triggerTtsFallback(item, true);
            }
          });
        }
      } catch (e) {
        cleanup();
        this._paSegs = null;
        this._paSegIdx = 0;
        this._paSegItem = null;
        this._paMeta = null;
        this._triggerTtsFallback(item, true);
      }
    }
  }

  _warnPaFailure(error) {
    if (this._missingPaWarned || typeof toast !== 'function') return;
    this._missingPaWarned = true;
    const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
    toast(android
      ? '原声加载或解码失败（' + String(error && error.message || 'media-error') + '），已尝试离线兼容播放，请反馈此提示'
      : '未找到原声 pa_audio，已切换离线门音 + TTS 双语报站（可在设置中挂载本地文件夹）', 'info', 6200);
  }

  _loadPaBinaryBytes(srcUrl) {
    if (this._paFetchCancel) this._paFetchCancel();
    return new Promise((resolve, reject) => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let settled = false, timer;
      const finish = (err, bytes) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this._paFetchCancel === cancel) this._paFetchCancel = null;
        if (err) reject(err); else resolve(bytes);
      };
      const cancel = () => {
        finish(new Error('pa-load-cancelled'));
        if (controller) controller.abort();
      };
      this._paFetchCancel = cancel;
      timer = setTimeout(() => {
        finish(new Error('pa-load-timeout'));
        if (controller) controller.abort();
      }, 12000);
      Promise.resolve().then(() => fetch(srcUrl, controller ? { signal: controller.signal } : {}))
        .then(response => {
          if (!response.ok) throw new Error('pa-http-' + response.status);
          return response.arrayBuffer();
        }).then(buffer => finish(null, new Uint8Array(buffer)), error => finish(error));
    });
  }

  _startPaJsItem(item, srcUrl, token, seg = null) {
    const startAt = seg ? Math.max(0, Number(seg.startAt) || 0) : 0;
    const endAt = seg ? Math.max(0, Number(seg.endAt) || 0) : 0;
    const playDecoded = (audioBuf) => {
      if (token !== this._paPlayToken) return;
      this._paBuf = audioBuf;
      this._paBufItem = item;
      this._paBufOffset = startAt;
      this._paBufEndAt = endAt;
      this._paBufActive = true;
      if ((!this._paSegs || this._paSegs.length <= 1) && audioBuf && Number.isFinite(audioBuf.duration) && audioBuf.duration > 0) {
        this._updatePaHud(item.meta, Math.max(4000, Math.max(0.5, audioBuf.duration - startAt) * 1000 + 600));
      }
      if (!this._paPaused) {
        this._startPaBufNode(audioBuf, startAt, item, token, endAt);
      }
    };
    const cachedBuf = this._paBufCache && this._paBufCache.get(srcUrl);
    if (cachedBuf) {
      if (!this.ctx) this.init();
      if (this.ctx) {
        playDecoded(cachedBuf);
        return;
      }
    }
    this._paLoading = true;
    this._paBackend = 'webaudio';
    this._paDiagSet('js-loading ctx=' + (this.ctx ? this.ctx.state : 'none'));
    this._loadPaJsPayload(srcUrl).then((res) => {
      if (token !== this._paPlayToken) return;
      this._paLoading = false;
      const payload = res && typeof res === 'object' ? res.payload : res;
      const enc = res && typeof res === 'object' ? res.enc : 'b64';
      this._paDiagSet('js-ok ' + Math.round(String(payload || '').length / 1024) + 'KB decoding');
      const bytes = (typeof decodePaPayloadToBytes === 'function')
        ? decodePaPayloadToBytes(payload, enc)
        : ((typeof decodePaBase64ToBytes === 'function') ? decodePaBase64ToBytes(payload) : null);
      if (!bytes || bytes.byteLength < 64) {
        this._paSegs = null;
        this._paSegIdx = 0;
        this._paSegItem = null;
        this._paMeta = null;
        this._triggerTtsFallback(item, true);
        return;
      }
      if (!this.ctx) this.init();
      const isOgg = bytes.byteLength >= 4
        && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
      const fallbackBlob = () => {
        if (token !== this._paPlayToken) return;
        if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: isOgg ? 'audio/ogg; codecs=opus' : 'audio/mpeg' }));
          this._playPaHtmlAudio(blobUrl, item, token, blobUrl, seg);
        } else {
          this._paSegs = null;
          this._paSegIdx = 0;
          this._paSegItem = null;
          this._paMeta = null;
          this._triggerTtsFallback(item, true);
        }
      };
      if (!this.ctx) {
        fallbackBlob();
        return;
      }
      this._decodePaAudioBytes(bytes).then((audioBuf) => {
        if (token !== this._paPlayToken) return;
        this._cachePaBuf(srcUrl, audioBuf);
        playDecoded(audioBuf);
      }, (e) => {
        this._paDiagSet('decode-FAIL ' + (e && e.name ? e.name : 'err') + ' -> html-audio');
        fallbackBlob();
      });
    }).catch((err) => {
      if (token !== this._paPlayToken) return;
      this._paLoading = false;
      this._paSegs = null;
      this._paSegIdx = 0;
      this._paSegItem = null;
      this._paDiagSet('js-FAIL ' + (err && err.message ? err.message : 'err'));
      if (!this._missingPaWarned && typeof toast === 'function') {
        this._missingPaWarned = true;
        toast('未找到原声 pa_audio，已切换离线门音 + TTS 双语报站（可在设置中挂载本地文件夹）', 'info', 6200);
      }
      this._paMeta = null;
      this._triggerTtsFallback(item, true);
    });
  }

  _startPaBinaryItem(item, srcUrl, token, seg = null) {
    const startAt = seg ? Math.max(0, Number(seg.startAt) || 0) : 0;
    const endAt = seg ? Math.max(0, Number(seg.endAt) || 0) : 0;
    const playDecoded = (audioBuf) => {
      if (token !== this._paPlayToken) return;
      this._paLoading = false;
      this._paBuf = audioBuf;
      this._paBufItem = item;
      this._paBufOffset = startAt;
      this._paBufEndAt = endAt;
      this._paBufActive = true;
      if ((!this._paSegs || this._paSegs.length <= 1) && audioBuf && Number.isFinite(audioBuf.duration) && audioBuf.duration > 0) {
        this._updatePaHud(item.meta, Math.max(4000, Math.max(0.5, audioBuf.duration - startAt) * 1000 + 600));
      }
      if (!this._paPaused) {
        this._startPaBufNode(audioBuf, startAt, item, token, endAt);
      }
    };
    const cachedBuf = this._paBufCache && this._paBufCache.get(srcUrl);
    if (cachedBuf) {
      if (!this.ctx) this.init();
      if (this.ctx) {
        playDecoded(cachedBuf);
        return;
      }
    }
    this._paLoading = true;
    this._paBackend = 'webaudio';
    this._paDiagSet('bytes-loading ctx=' + (this.ctx ? this.ctx.state : 'none'));
    this._loadPaBinaryBytes(srcUrl).then((bytes) => {
      if (token !== this._paPlayToken) return;
      this._paDiagSet('bytes-ok ' + Math.round(bytes.byteLength / 1024) + 'KB decoding');
      if (!bytes || bytes.byteLength < 64) throw new Error('pa-bytes-empty');
      if (!this.ctx) this.init();
      const isOgg = bytes.byteLength >= 4
        && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
      const fallbackBlob = () => {
        if (token !== this._paPlayToken) return;
        this._paLoading = false;
        if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: isOgg ? 'audio/ogg; codecs=opus' : 'audio/mpeg' }));
          this._playPaHtmlAudio(blobUrl, item, token, blobUrl, seg);
        } else {
          this._paSegs = null;
          this._paSegIdx = 0;
          this._paSegItem = null;
          this._paMeta = null;
          this._triggerTtsFallback(item, true);
        }
      };
      if (!this.ctx) {
        fallbackBlob();
        return;
      }
      return this._decodePaAudioBytes(bytes).then((audioBuf) => {
        if (token !== this._paPlayToken) return;
        this._cachePaBuf(srcUrl, audioBuf);
        playDecoded(audioBuf);
      }, (e) => {
        if (token !== this._paPlayToken) return;
        this._paDiagSet('decode-FAIL ' + (e && e.name ? e.name : 'err') + ' -> html-audio');
        fallbackBlob();
      });
    }).catch((err) => {
      if (token !== this._paPlayToken) return;
      this._paLoading = false;
      this._paSegs = null;
      this._paSegIdx = 0;
      this._paSegItem = null;
      this._paDiagSet('bytes-FAIL ' + (err && err.message ? err.message : 'err'));
      this._warnPaFailure(err);
      this._paMeta = null;
      this._triggerTtsFallback(item, true);
    });
  }

  _startPaItem(item) {
    const clip = item.clip;
    const rawSegs = [];
    if (clip && clip.prefixClip && clip.prefixClip.f) {
      rawSegs.push({
        f: clip.prefixClip.f,
        startAt: Number(clip.prefixClip.startAt) || 0,
        endAt: Number(clip.prefixClip.endAt) || 0
      });
    }
    if (clip && clip.f) {
      rawSegs.push({
        f: clip.f,
        startAt: Number(clip.startAt) || 0,
        endAt: Number(clip.endAt) || 0
      });
    }
    const resolvedSegs = [];
    for (const s of rawSegs) {
      const r = this._resolvePaUrl(s.f);
      if (r && r.url) resolvedSegs.push({ f: s.f, url: r.url, src: r.src, startAt: s.startAt, endAt: s.endAt });
    }
    const mainSeg = resolvedSegs.length ? resolvedSegs[resolvedSegs.length - 1] : null;
    if (mainSeg && clip && mainSeg.f === clip.f) {
      const token = ++this._paPlayToken;
      item.meta.src = mainSeg.src;
      this._paMeta = item.meta;
      this.lastPa = Object.assign({}, item.meta, { startedAt: Date.now() });
      this._updatePaHud(item.meta, Math.max(4000, ((clip && clip.dur) || 8) * 1000 + 800));
      this._paSegs = resolvedSegs;
      this._paSegIdx = 0;
      this._paSegItem = item;
      this._playPaSegment(0, item, token);
      if (resolvedSegs.length > 1 && /\.js(?:[?#]|$)/i.test(resolvedSegs[1].url)) {
        this._prefetchPaJsBuffer(resolvedSegs[1].url);
      }
      return;
    }
    this._triggerTtsFallback(item);
  }

  replayLastMutedPA() {
    if (!this.voiceOn || !this._lastMutedItem || this.isPaBusy()) return false;
    const item = this._lastMutedItem;
    this._lastMutedItem = null;
    if (item.clip) item.meta.src = 'mp3';
    this._startPaItem(item);
    return true;
  }

  playStationPA(kind, st, ctx = {}) {
    if (!st) return null;
    const badge = String(ctx.lineBadge || (typeof line !== 'undefined' && line ? line.badge : '') || '');
    const lineName = ctx.lineName || (typeof line !== 'undefined' && line ? line.name : '') || (badge ? `${badge}号线` : '');
    const destZh = ctx.destZh || '';
    const normDest = (typeof paNormStation === 'function') ? paNormStation(badge, destZh) : destZh;
    const isTerm = !!ctx.isTerm;
    const isLoop = !!ctx.isLoop;
    const isExpress = !!ctx.isExpress && (badge !== '16' || !normDest || normDest === '滴水湖');
    const pick = (typeof paPickClip === 'function' && badge)
      ? paPickClip(badge, st.zh, kind, { destZh, isTerm, isLoop, isExpress, allowMismatch: !!ctx.allowMismatch })
      : { clip: null, reason: 'no-manifest' };
    const clip = pick ? pick.clip : null;
    const tagKind = (clip && (clip.flags || '').includes('D')) ? 'express' : (kind === 'arr' && isTerm ? 'term' : kind);
    const doorHint = clip && clip.door ? ` · ${clip.door}侧开门` : '';
    const svcTag = ctx.serviceKind && ctx.serviceKind !== '大交路' ? `[${ctx.serviceKind}] ` : '';
    const subTxt = kind === 'next'
      ? `${svcTag}${destZh ? '往 ' + destZh + ' · ' : ''}下一站 ${st.zh}${doorHint}`
      : `${svcTag}${isTerm ? '终点站 ' : ''}${st.zh} 站到了${isTerm ? ' · 请全体乘客下车' : doorHint}`;
    const speechSpec = typeof resolvePaSpeechSpec === 'function'
      ? resolvePaSpeechSpec(kind, st.zh, {
          lineBadge: badge,
          lineName,
          stEn: st.en || ctx.stEn || '',
          destZh,
          isTerm,
          isExpress,
          door: clip ? clip.door : ''
        })
      : { zh: subTxt, en: st.en || st.zh, full: subTxt };
    const meta = {
      kind, tagKind, station: st.zh, dest: destZh, serviceKind: ctx.serviceKind || '',
      clipOk: !!clip, file: clip ? clip.f : '', dur: clip ? clip.dur : 0,
      prefixFile: (clip && clip.prefixClip && clip.prefixClip.f) ? clip.prefixClip.f : '',
      startAt: (clip && Number(clip.startAt)) || 0,
      reason: pick ? pick.reason : 'none', needTermSuffix: false,
      src: clip ? 'mp3' : 'none', text: subTxt, subTxt, speechSpec
    };
    if (!this.voiceOn) {
      this._lastMutedItem = { clip, meta: Object.assign({}, meta), at: Date.now() };
      this.lastPa = Object.assign({}, meta, { src: 'muted' });
      this._updatePaHud(meta, 5200);
      return meta;
    }
    this._lastMutedItem = null;
    const item = { clip, meta };
    if (this.isPaBusy() || this._paPaused) {
      meta.queued = true;
      this._paQueue = [item];
      this.lastPa = Object.assign({}, meta);
    } else {
      meta.queued = false;
      this._startPaItem(item);
    }
    return meta;
  }
}
const AUDIO = new AudioEngine();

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
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(this.ctx.destination);

    // 隧道混响总线
    this.echo = this.ctx.createDelay(0.5);
    this.echo.delayTime.value = 0.11;
    this.echoGain = this.ctx.createGain();
    this.echoGain.gain.value = 0.18;
    this.echo.connect(this.echoGain).connect(this.master);
    this.echoSend = this.ctx.createGain();
    this.echoSend.gain.value = 0;
    this.echoSend.connect(this.echo);

    // 白噪缓冲
    const sr = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // 1. 多型号 PWM VVVF 谐波声源（主载波 + 上下边带 + 电机基波 + 齿轮啮合）
    this.oscCarrier = this.ctx.createOscillator();
    this.oscCarrier.type = 'triangle';
    this.oscCarrier.frequency.value = 240;
    this.carrierGain = this.ctx.createGain();
    this.carrierGain.gain.value = 0;
    this.oscCarrier.connect(this.carrierGain);
    this.carrierGain.connect(this.master);
    this.carrierGain.connect(this.echoSend);
    this.oscCarrier.start();

    this.oscSide1 = this.ctx.createOscillator();
    this.oscSide1.type = 'sine';
    this.oscSide1.frequency.value = 280;
    this.sideGain1 = this.ctx.createGain();
    this.sideGain1.gain.value = 0;
    this.oscSide1.connect(this.sideGain1).connect(this.master);
    this.oscSide1.start();

    this.oscSide2 = this.ctx.createOscillator();
    this.oscSide2.type = 'sine';
    this.oscSide2.frequency.value = 200;
    this.sideGain2 = this.ctx.createGain();
    this.sideGain2.gain.value = 0;
    this.oscSide2.connect(this.sideGain2).connect(this.master);
    this.oscSide2.start();

    this.oscMotor = this.ctx.createOscillator();
    this.oscMotor.type = 'sawtooth';
    this.oscMotor.frequency.value = 50;
    this.motorFilter = this.ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 520;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.oscMotor.connect(this.motorFilter).connect(this.motorGain).connect(this.master);
    this.oscMotor.start();

    this.oscGear = this.ctx.createOscillator();
    this.oscGear.type = 'triangle';
    this.oscGear.frequency.value = 40;
    this.gearGain = this.ctx.createGain();
    this.gearGain.gain.value = 0;
    this.oscGear.connect(this.gearGain).connect(this.master);
    this.oscGear.start();

    // 保留旧字段别名兼容外部调试
    this.osc1 = this.oscCarrier;
    this.osc2 = this.oscSide1;
    this.osc3 = this.oscMotor;
    this.trGain = this.carrierGain;
    this.whineGain = this.sideGain1;

    // 2. 轮轨滚动白噪
    this.rollSrc = this.ctx.createBufferSource();
    this.rollSrc.buffer = this.noiseBuf;
    this.rollSrc.loop = true;
    this.rollFilter = this.ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 220;
    this.rollFilter.Q.value = 1.4;
    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.value = 0;
    this.rollSrc.connect(this.rollFilter).connect(this.rollGain);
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

    this.ready = true;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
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
    const prof = st.vvvfProfile || this.vvvfProfile || this.vType || 'ALSTOM_ONIX';

    const synth = typeof vvvfSynthFrame === 'function'
      ? vvvfSynthFrame({
          profile: prof,
          speedMs: spd,
          traction: st.traction || 0,
          brake: st.brake || 0,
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
      this.motorGain.gain.setTargetAtTime(synth.motorGain, t, 0.06);
      this.gearGain.gain.setTargetAtTime(synth.gearGain, t, 0.05);
    }

    // 轮轨滚动（车厢外或隧道更响）
    const rollF = 160 + spd * 14;
    const rollG = spd < 0.3 ? 0 : Math.min(0.11, (spd / 26) * (st.inTunnel ? 0.11 : 0.06));
    this.rollFilter.frequency.setTargetAtTime(rollF, t, 0.08);
    this.rollGain.gain.setTargetAtTime(rollG, t, 0.08);
    this.echoSend.gain.setTargetAtTime(st.inTunnel ? 0.42 : (st.nearStation ? 0.2 : 0), t, 0.15);

    // 转向架 4 拍钢轨接头 / 道岔冲击声 (t1=d_axle/v, t2=d_bogie/v)
    if (Number.isFinite(st.s)) {
      if (this._prevS != null && spd > 1.5 && typeof shouldTriggerJoint === 'function') {
        const jHit = shouldTriggerJoint(this._prevS, st.s, st.turnouts, 300);
        const nowWall = performance.now ? performance.now() * 0.001 : t;
        if (jHit && (nowWall - this._lastJointWallT) > 0.22) {
          this._lastJointWallT = nowWall;
          this.bogieClack(spd, st.bogieHalf || 7.4, !!st.inTunnel, jHit.kind === 'turnout');
        }
      }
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
    this.brkGain.gain.setTargetAtTime(st.brake * (spd > 0.4 ? 0.048 : 0.005), t, 0.08);
    const sqOn = st.brake > 0.2 && spd > 0.3 && spd < 3.6;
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

  bogieClack(vMs, bogieHalf = 7.4, inTunnel = false, isTurnout = false) {
    if (!this.ready || !this.ctx || vMs < 1.2) return;
    const offsets = typeof bogieBeatsForSpeed === 'function'
      ? bogieBeatsForSpeed(vMs, bogieHalf, 1.25)
      : [0, 0.16, 0.95, 1.11];
    const t0 = this.ctx.currentTime;
    const baseAmp = (isTurnout ? 0.14 : 0.085) * (inTunnel ? 1.2 : 0.95) * clamp(vMs / 18, 0.35, 1.15);
    for (let i = 0; i < offsets.length; i++) {
      const tw = t0 + offsets[i];
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = isTurnout ? 'triangle' : 'sine';
      const fStart = isTurnout ? (i % 2 === 0 ? 155 : 132) : (i % 2 === 0 ? 115 : 96);
      o.frequency.setValueAtTime(fStart, tw);
      o.frequency.exponentialRampToValueAtTime(34, tw + 0.075);
      const amp = baseAmp * (i >= 2 ? 0.78 : 1.0);
      g.gain.setValueAtTime(0.0001, tw);
      g.gain.linearRampToValueAtTime(amp, tw + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, tw + 0.095);
      o.connect(g);
      g.connect(this.master);
      if (inTunnel) g.connect(this.echoSend);
      o.start(tw);
      o.stop(tw + 0.105);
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

  _paVol() {
    return clamp((this.volume || 0.65) * 1.15, 0, 1);
  }

  isPaBusy() {
    return !!(this._paAudio && !this._paAudio.ended) || !!this._ttsActive;
  }

  _updatePaHud(meta, holdSec = 0) {
    const box = typeof document !== 'undefined' ? document.getElementById('hudPa') : null;
    if (!box) return;
    if (!meta) {
      box.classList.remove('on');
      return;
    }
    const tag = document.getElementById('hudPaTag');
    const txt = document.getElementById('hudPaTxt');
    const isTts = meta.src === 'tts-fallback';
    if (tag) {
      tag.textContent = !this.voiceOn ? '静音字幕'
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
    this._paQueue.length = 0;
    this._paMeta = null;
    this._paHudTimer = 0;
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
      try { prev.onended = null; prev.onerror = null; prev.pause(); prev.removeAttribute('src'); prev.load(); } catch (e) {}
    }
    this._updatePaHud(null);
  }

  pausePA(paused) {
    this._paPaused = !!paused;
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis && this._ttsActive) {
        if (this._paPaused) window.speechSynthesis.pause();
        else window.speechSynthesis.resume();
      }
    } catch (e) {}
    if (this._paPaused) {
      if (this._paAudio && !this._paAudio.paused) {
        try { this._paAudio.pause(); } catch (e) {}
      }
    } else {
      if (this._paAudio && this._paAudio.paused && this._paAudio.src) {
        try {
          const p = this._paAudio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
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

  _startPaItem(item) {
    const clip = item.clip;
    const customUrl = (clip && typeof paLookupObjectUrl === 'function')
      ? paLookupObjectUrl(this._customPaUrls, clip.f)
      : null;

    if ((customUrl || clip) && typeof Audio !== 'undefined') {
      try {
        const srcUrl = customUrl || ('pa_audio/' + clip.f.split('/').map(encodeURIComponent).join('/'));
        item.meta.src = customUrl ? 'local-dir' : 'mp3';
        const a = new Audio(srcUrl);
        a.preload = 'auto';
        a.volume = this._paVol();
        this._paAudio = a;
        this._paMeta = item.meta;
        this.lastPa = Object.assign({}, item.meta, { startedAt: Date.now() });
        this._updatePaHud(item.meta, Math.max(4000, ((clip && clip.dur) || 8) * 1000 + 800));
        const cleanup = () => {
          if (this._paAudio === a) this._paAudio = null;
          a.onended = null;
          a.onerror = null;
        };
        a.onended = () => {
          cleanup();
          this._paMeta = null;
          this._updatePaHud(null);
          this._pumpPaQueue();
        };
        a.onerror = () => {
          cleanup();
          // Tier 1 MP3 缺失或离线报错时，无缝降级到 Tier 2（门音提示 + 双语 TTS + 挂载引导）
          if (!this._missingPaWarned && typeof toast === 'function') {
            this._missingPaWarned = true;
            toast('未找到原声 pa_audio，已切换离线门音 + TTS 双语报站（可在设置中挂载本地文件夹）', 'info', 6200);
          }
          this._triggerTtsFallback(item, true);
        };
        if (!this._paPaused) {
          const p = a.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              if (this._paAudio === a && a.paused) {
                cleanup();
                this._paMeta = null;
                this._pumpPaQueue();
              }
            });
          }
        }
        return;
      } catch (e) {}
    }
    this._triggerTtsFallback(item);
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
      reason: pick ? pick.reason : 'none', needTermSuffix: false,
      src: clip ? 'mp3' : 'none', text: subTxt, subTxt, speechSpec
    };
    if (!this.voiceOn) {
      this.lastPa = Object.assign({}, meta, { src: 'muted' });
      this._updatePaHud(meta, 5200);
      return meta;
    }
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

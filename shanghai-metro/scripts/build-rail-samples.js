/* ------------------------------------------------------------------
   提取 Wikimedia Commons 公共领域（Public Domain）钢轨接头撞击采样，
   切分 6 段去直流瞬态碰撞切片并压缩为 24kHz 8-bit ITU-T G.711 μ-law
   Base64 内联模块 parts/59b_rail_samples.js（仅 ~35 KB，零外链依赖）。
   运行：node scripts/build-rail-samples.js
   ------------------------------------------------------------------ */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { SM, ROOT, CHROME, launchArgs } = require('../tests/testenv');

const TARGET_SR = 24000;
const CLIP_PRE_SAMPLES = Math.round(0.012 * TARGET_SR);   // peak - 12ms = 288
const CLIP_LEN_SAMPLES = Math.round(0.180 * TARGET_SR);   // 180ms = 4320 samples
const MIN_GAP_SAMPLES = Math.round(0.250 * TARGET_SR);    // >= 250ms 间距

const SOURCES = [
  {
    idPrefix: 'mse',
    commonsTitle: 'Rail Joint sound OER MSE.ogg',
    author: 'Cassiopeia sweet',
    license: 'Public domain',
    file: path.join(ROOT, 'sfx_demo', 'real_ref', 'ref04_钢轨接头实录_MSE_PublicDomain.ogg')
  },
  {
    idPrefix: 'hise',
    commonsTitle: 'Rail Joint sound OER HiSE.ogg',
    author: 'Cassiopeia sweet',
    license: 'Public domain',
    file: path.join(ROOT, 'sfx_demo', 'real_ref', 'ref05_钢轨接头实录_HiSE_PublicDomain.ogg')
  }
];

function linearToMuLaw(sample) {
  const MULAW_MAX = 32635;
  const MULAW_BIAS = 132;
  let pcm = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
  let mask = 0xFF;
  if (pcm < 0) {
    pcm = -pcm;
    mask = 0x7F;
  }
  pcm = Math.min(MULAW_MAX, pcm) + MULAW_BIAS;
  let seg = 7;
  for (let expMask = 0x4000; seg > 0 && !(pcm & expMask); seg--, expMask >>= 1) {}
  const mantissa = (pcm >> (seg + 3)) & 0x0F;
  const mulaw = ((seg << 4) | mantissa) ^ mask;
  return mulaw & 0xFF;
}

function muLawToLinear(uVal) {
  const u = (~uVal) & 0xFF;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0F;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return (sign ? -sample : sample) / 32768;
}

function highpass45(samples, sr) {
  const out = new Float32Array(samples.length);
  const r = Math.exp((-2 * Math.PI * 45) / sr);
  let xPrev = 0, yPrev = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = x - xPrev + r * yPrev;
    out[i] = y;
    xPrev = x;
    yPrev = y;
  }
  return out;
}

function pickTopImpacts(samples, sr, count) {
  const n = samples.length;
  const marginStart = Math.round(0.15 * sr);
  const marginEnd = n - CLIP_LEN_SAMPLES;
  const candidates = [];
  const step = Math.round(0.004 * sr); // 每 4ms 扫描一次局部峰值
  for (let i = marginStart; i < marginEnd; i += step) {
    let localPeak = 0;
    let peakIdx = i;
    for (let k = i; k < i + step && k < marginEnd; k++) {
      const a = Math.abs(samples[k]);
      if (a > localPeak) { localPeak = a; peakIdx = k; }
    }
    if (localPeak < 0.08) continue;
    // 计算前窗背景 RMS（[peak - 60ms .. peak - 14ms]）
    let bgSq = 0, bgN = 0;
    for (let k = Math.max(0, peakIdx - Math.round(0.06 * sr)); k < peakIdx - Math.round(0.014 * sr); k++) {
      bgSq += samples[k] * samples[k];
      bgN++;
    }
    const bgRms = Math.sqrt(bgSq / Math.max(1, bgN)) + 0.008;
    const ratio = localPeak / bgRms;
    candidates.push({ peakIdx, localPeak, score: localPeak * Math.min(ratio, 12) });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.some(p => Math.abs(p.peakIdx - c.peakIdx) < MIN_GAP_SAMPLES)) continue;
    picked.push(c);
    if (picked.length >= count) break;
  }
  return picked.sort((a, b) => a.peakIdx - b.peakIdx);
}

function extractClipBytes(samples, peakIdx) {
  const start = Math.max(0, peakIdx - CLIP_PRE_SAMPLES);
  const slice = new Float32Array(CLIP_LEN_SAMPLES);
  let maxAbs = 1e-6;
  for (let i = 0; i < CLIP_LEN_SAMPLES; i++) {
    const v = samples[start + i] || 0;
    slice[i] = v;
    if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
  }
  const fadeIn = Math.round(0.003 * TARGET_SR);   // 3ms = 72
  const fadeOut = Math.round(0.025 * TARGET_SR);  // 25ms = 600
  const gain = 0.94 / maxAbs;
  const u8 = new Uint8Array(CLIP_LEN_SAMPLES);
  for (let i = 0; i < CLIP_LEN_SAMPLES; i++) {
    let w = 1;
    if (i < fadeIn) w = 0.5 * (1 - Math.cos(Math.PI * i / fadeIn));
    else if (i >= CLIP_LEN_SAMPLES - fadeOut) {
      const t = CLIP_LEN_SAMPLES - 1 - i;
      w = 0.5 * (1 - Math.cos(Math.PI * t / fadeOut));
    }
    u8[i] = linearToMuLaw(slice[i] * gain * w);
  }
  return u8;
}

async function decodeAndResampleOgg(page, oggPath) {
  const b64 = fs.readFileSync(oggPath).toString('base64');
  const arr = await page.evaluate(async (rawB64, sr) => {
    const bin = atob(rawB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const decoded = await ac.decodeAudioData(bytes.buffer);
    const len = Math.ceil(decoded.duration * sr);
    const off = new OfflineAudioContext(1, len, sr);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start(0);
    const rendered = await off.startRendering();
    try { await ac.close(); } catch (e) {}
    const ch = rendered.getChannelData(0);
    return Array.from(ch);
  }, b64, TARGET_SR);
  return Float32Array.from(arr);
}

(async () => {
  for (const s of SOURCES) {
    if (!fs.existsSync(s.file)) {
      throw new Error('缺少公共领域钢轨采样源文件: ' + s.file);
    }
  }
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: launchArgs(['--autoplay-policy=no-user-gesture-required']),
    protocolTimeout: 120000
  });
  const clips = [];
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');
    for (const src of SOURCES) {
      const monoRaw = await decodeAndResampleOgg(page, src.file);
      const hp = highpass45(monoRaw, TARGET_SR);
      const picked = pickTopImpacts(hp, TARGET_SR, 3);
      if (picked.length < 3) {
        throw new Error(`${src.commonsTitle} 仅提取到 ${picked.length} 个有效钢轨撞击瞬态`);
      }
      picked.forEach((p, idx) => {
        const bytes = extractClipBytes(hp, p.peakIdx);
        let peakDecoded = 0;
        for (let k = 0; k < bytes.length; k++) {
          const val = muLawToLinear(bytes[k]);
          if (!Number.isFinite(val)) throw new Error('μ-law 解码非有限值');
          if (Math.abs(val) > peakDecoded) peakDecoded = Math.abs(val);
        }
        if (peakDecoded < 0.5) throw new Error(`${src.idPrefix}_${idx + 1} 峰值过低: ${peakDecoded}`);
        clips.push({
          id: `${src.idPrefix}_${idx + 1}`,
          source: src.commonsTitle,
          b64: Buffer.from(bytes).toString('base64'),
          peakSec: +(p.peakIdx / TARGET_SR).toFixed(3),
          peakDecoded: +peakDecoded.toFixed(3)
        });
      });
    }
  } finally {
    await browser.close();
  }

  const outPath = path.join(SM, 'parts', '59b_rail_samples.js');
  const clipsLiteral = clips.map(c => ({ id: c.id, source: c.source, b64: c.b64 }));
  const content = `/* =====================================================================
   真实钢轨接头撞击采样库（24 kHz 8-bit ITU-T G.711 μ-law Base64，零外链依赖）
   音源授权：Wikimedia Commons Public Domain（无版权限制，允许免费商用与重构）
     - File:Rail Joint sound OER MSE.ogg (Author: Cassiopeia sweet, Public domain)
     - File:Rail Joint sound OER HiSE.ogg (Author: Cassiopeia sweet, Public domain)
   生成脚本：scripts/build-rail-samples.js
   ===================================================================== */
const RAIL_IMPACT_SAMPLE_RATE = ${TARGET_SR};
const RAIL_IMPACT_CLIPS = ${JSON.stringify(clipsLiteral, null, 2)};

function decodeMuLawBase64(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  let bytes = null;
  try {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
  } catch (e) {
    return null;
  }
  if (!bytes || !bytes.length) return null;
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const u = (~bytes[i]) & 0xFF;
    const sign = u & 0x80;
    const exp = (u >> 4) & 0x07;
    const man = u & 0x0F;
    let s = ((man << 3) + 0x84) << exp;
    s -= 0x84;
    out[i] = (sign ? -s : s) / 32768;
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    RAIL_IMPACT_SAMPLE_RATE,
    RAIL_IMPACT_CLIPS,
    decodeMuLawBase64
  };
}
`;
  fs.writeFileSync(outPath, content, 'utf8');
  const sizeBytes = fs.statSync(outPath).size;
  console.log(JSON.stringify({
    passed: sizeBytes < 50 * 1024 && clips.length === 6,
    outPath,
    sizeKB: +(sizeBytes / 1024).toFixed(2),
    sampleRate: TARGET_SR,
    samplesPerClip: CLIP_LEN_SAMPLES,
    clips: clips.map(c => ({ id: c.id, source: c.source, peakSec: c.peakSec, peakDecoded: c.peakDecoded }))
  }, null, 2));
})().catch((err) => {
  console.error('FATAL:', err.stack || err.message);
  process.exit(1);
});

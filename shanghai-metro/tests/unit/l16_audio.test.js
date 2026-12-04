/* 16A02 原字节、MTR 27档映射、转换校验、WebAudio 所有权与异步停止回归。
   直接运行：node tests/unit/l16_audio.test.js；不构建、不更新金标准、不依赖浏览器。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..', '..');
const converter = require(path.join(root, 'scripts', 'convert-l16-audio.js'));
const { L16_AUDIO_DATA: data } = require(path.join(root, 'parts', '59c_l16_audio_data.js'));
const { l16AudioFrame, l16AudioUpdate, l16AudioStop, l16AudioGetStatus, L16_AUDIO_CROSSFADE_SECONDS } = require(path.join(root, 'parts', '59c_l16_audio.js'));
let pass = 0, fail = 0;
const failed = [];
async function test(name, action) {
  try { await action(); pass++; }
  catch (error) { fail++; failed.push({ name, detail: error.stack || String(error) }); }
}
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const flush = () => new Promise(resolve => setImmediate(resolve));

class Param {
  constructor(value = 0) { this.value = value; this.events = []; }
  cancelScheduledValues(time) { this.events.push({ op: 'cancel', time }); }
  setValueAtTime(value, time) { this.value = value; this.events.push({ op: 'set', value, time }); }
  linearRampToValueAtTime(value, time) { this.value = value; this.events.push({ op: 'ramp', value, time }); }
  setTargetAtTime(value, time, constant) { this.value = value; this.events.push({ op: 'target', value, time, constant }); }
}
class Node {
  constructor() { this.gain = new Param(); this.outputs = []; this.disconnected = false; }
  connect(other) { this.outputs.push(other); return other; }
  disconnect() { this.disconnected = true; this.outputs = []; }
}
class Context {
  constructor(style = 'both') { this.state = 'running'; this.currentTime = 1; this.style = style; this.decoded = []; this.sources = []; this.gains = []; this.resolvers = []; }
  createGain() { const node = new Node(); this.gains.push(node); return node; }
  createBufferSource() {
    const source = new Node(); source.playbackRate = new Param(1); source.starts = []; source.stops = []; source.stopAt = Infinity;
    source.start = when => { source.starts.push(when); };
    source.stop = when => { source.stops.push(when); source.stopAt = when; };
    this.sources.push(source); return source;
  }
  decodeAudioData(buffer, success, failure) {
    this.decoded.push(Buffer.from(buffer));
    const out = { duration: 0.2, sampleRate: 44100, numberOfChannels: 1 };
    if (this.style === 'fail') { failure(new Error('unsupported Vorbis')); return Promise.reject(new Error('unsupported Vorbis')); }
    if (this.style === 'throw') throw new Error('unsupported Vorbis');
    if (this.style === 'deferred') return new Promise(resolve => this.resolvers.push(() => { success(out); resolve(out); }));
    if (this.style === 'callback') { success(out); return undefined; }
    if (this.style === 'promise') return Promise.resolve(out);
    success(out); return Promise.resolve(out);
  }
  advance(seconds) {
    this.currentTime += seconds;
    for (const source of this.sources) if (source.stopAt <= this.currentTime && source.onended) source.onended();
  }
}
const owner = (style = 'both') => ({ ctx: new Context(style), master: new Node(), volume: 0.65 });

(async () => {
  await test('54段原包各27档、顺序为0a/0b/0c而非JSON插入顺序', () => {
    assert.strictEqual(data.segments.length, 54);
    assert.deepStrictEqual(data.segmentOrder.slice(0, 7), ['0a', '0b', '0c', '1a', '1b', '1c', '2a']);
    assert.strictEqual(data.segmentOrder[26], '8c');
    for (const mode of ['acceleration', 'deceleration']) assert.strictEqual(data.segments.filter(s => s.mode === mode).length, 27);
  });
  for (const clip of data.segments) {
    await test(clip.event + ' 原始字节、SHA256、完整Ogg页CRC与样本数相等', () => {
      const original = fs.readFileSync(path.join(converter.DEFAULT_SOURCE_ROOT, clip.path));
      const decoded = Buffer.from(clip.b64, 'base64');
      assert.ok(decoded.equals(original)); assert.strictEqual(clip.bytes, original.length);
      assert.strictEqual(hash(decoded), clip.sha256);
      const info = converter.validateL16Ogg(decoded, clip.event);
      assert.strictEqual(info.duration, clip.duration); assert.strictEqual(info.samples, clip.samples);
      assert.strictEqual(info.channels, clip.channels); assert.strictEqual(info.sampleRate, clip.sampleRate);
      assert.strictEqual(clip.pitch, 1); assert.strictEqual(clip.attenuationDistance, 32);
    });
  }
  await test('原始清单哈希、总字节、内容哈希与确定性再生成一致', () => {
    const reread = converter.readL16AudioPack();
    assert.deepStrictEqual(reread, data);
    assert.strictEqual(data.totalBytes, data.segments.reduce((sum, clip) => sum + Buffer.from(clip.b64, 'base64').length, 0));
    assert.strictEqual(converter.serializeL16AudioData(data), fs.readFileSync(converter.DEFAULT_OUTPUT, 'utf8'));
    assert.strictEqual(converter.convertL16Audio(undefined, undefined, { check: true }).checked, true);
  });
  await test('默认路径基于工程assets/l16-source、无个人盘符或用户名', () => {
    assert.strictEqual(converter.DEFAULT_SOURCE_ROOT, path.join(root, 'assets', 'l16-source'));
    const src = fs.readFileSync(path.join(root, 'scripts', 'convert-l16-audio.js'), 'utf8');
    assert.ok(!src.includes('35498')); assert.ok(!src.includes('Downloads')); assert.ok(!src.includes('E:/project'));
  });
  await test('ac19门音缺失必须如实记录并保留项目门音', () => {
    assert.strictEqual(data.door.available, false);
    assert.deepStrictEqual(data.door.missingEvents, ['ac19_door_open', 'ac19_door_close']);
    assert.strictEqual(data.door.policy, 'keep-project-door-sounds');
    assert.ok(data.segments.every(s => !s.event.includes('door')));
  });
  await test('固定原引擎版本与阈值来源可追溯', () => {
    assert.strictEqual(data.mappingSource.commit, '2525e231c97a973af6272ff8a125606b64a5ace6');
    assert.ok(data.mappingSource.algorithm.includes('JonTrainSound.java'));
    assert.ok(data.mappingSource.acceleration.includes('Train.java'));
    assert.ok(data.mappingSource.interval.includes('MTRClient.java'));
    assert.ok(data.mappingSource.adaptation.includes('coasting'));
  });
  for (let index = 0; index < 27; index++) {
    await test('MTR档' + index + ' 阈值前/阈值/后及命名边界', () => {
      const threshold = (index + 1) * 0.8;
      assert.strictEqual(l16AudioFrame(threshold - 0.000001, 1).index, index - 1);
      assert.strictEqual(l16AudioFrame(threshold, 1).index, index);
      assert.strictEqual(l16AudioFrame(threshold + 0.000001, -1).index, index);
      assert.strictEqual(l16AudioFrame(threshold, 1).label, data.segmentOrder[index]);
    });
  }
  await test('零速/非法速度静默，120km/h和超高速保持8c，方向不改音高', () => {
    for (const value of [0, 0.1, NaN, Infinity]) assert.strictEqual(l16AudioFrame(value, 1).index, -1);
    assert.strictEqual(l16AudioFrame(120 / 3.6, 1).index, 26);
    assert.strictEqual(l16AudioFrame(1000, 1).index, 26);
    assert.deepStrictEqual(l16AudioFrame(-8.1, -1), l16AudioFrame(8.1, -1));
    assert.strictEqual(l16AudioFrame(2.4, 1).label, '0c');
  });
  await test('牵引/制动/惰行/暂停/音量入参分离、制动优先且不依赖G', () => {
    assert.strictEqual(l16AudioFrame(10, 0.8).mode, 'acceleration');
    assert.strictEqual(l16AudioFrame(10, -0.8).mode, 'deceleration');
    assert.strictEqual(l16AudioFrame(10, { traction: 1, brake: 1 }).mode, 'deceleration');
    assert.strictEqual(l16AudioFrame(10, {}, 'deceleration').mode, 'deceleration');
    assert.strictEqual(l16AudioFrame(10, { gain: -2, paused: true }).gain, 0);
    assert.strictEqual(l16AudioFrame(10, { paused: true }).paused, true);
  });

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-l16-audio-test-'));
  const pack = path.join(temp, 'pack');
  try {
    fs.mkdirSync(path.join(pack, 'assets', 'mtr'), { recursive: true });
    fs.cpSync(path.join(converter.DEFAULT_SOURCE_ROOT, 'assets', 'mtr', 'sounds'), path.join(pack, 'assets', 'mtr', 'sounds'), { recursive: true });
    for (const item of data.sourceManifests) fs.copyFileSync(path.join(converter.DEFAULT_SOURCE_ROOT, item.path), path.join(pack, item.path));
    const mutate = (relative, change, check) => {
      const file = path.join(pack, relative), original = fs.readFileSync(file);
      try { fs.writeFileSync(file, change(original)); check(); } finally { fs.writeFileSync(file, original); }
    };
    const soundsRel = 'assets/mtr/sounds.json', customRel = 'assets/mtr/mtr_custom_resources.json';
    await test('转换输出可检查且幂等，--check过期拒绝且不改输出', () => {
      const out = path.join(temp, 'generated.js');
      assert.strictEqual(converter.convertL16Audio(pack, out).changed, true);
      assert.strictEqual(converter.convertL16Audio(pack, out).changed, false);
      assert.strictEqual(converter.convertL16Audio(pack, out, { check: true }).checked, true);
      fs.appendFileSync(out, '/* stale */');
      const before = fs.readFileSync(out);
      assert.throws(() => converter.convertL16Audio(pack, out, { check: true }), /不一致/);
      assert.ok(fs.readFileSync(out).equals(before));
    });
    await test('转换器拒绝输出覆盖原资源包', () => { assert.throws(() => converter.convertL16Audio(pack, path.join(pack, 'generated.js')), /不得覆盖/); });
    await test('转换器拒绝非法JSON与清单结构', () => {
      mutate(soundsRel, () => '{bad', () => assert.throws(() => converter.readL16AudioPack(pack)));
      mutate(customRel, () => '{}', () => assert.throws(() => converter.readL16AudioPack(pack), /清单结构/));
    });
    await test('转换器拒绝缺少映射、路径逃逸、音调改变', () => {
      for (const change of [s => { delete s['16a02_acceleration_0a']; }, s => { s['16a02_acceleration_0a'].sounds[0].name = 'mtr:../../outside'; }, s => { s['16a02_acceleration_0a'].sounds[0].pitch = 2; }]) {
        mutate(soundsRel, b => { const s = JSON.parse(b); change(s); return JSON.stringify(s); }, () => assert.throws(() => converter.readL16AudioPack(pack), /映射|配置已变化/));
      }
    });
    await test('转换器拒绝27档数量或constant_playback_speed契约改变', () => {
      for (const change of [t => { t.speed_sound_count = 26; }, t => { t.constant_playback_speed = true; }]) {
        mutate(customRel, b => { const c = JSON.parse(b); change(c.custom_trains['16a02_n']); return JSON.stringify(c); }, () => assert.throws(() => converter.readL16AudioPack(pack), /契约已变化|重新核实/));
      }
    });
    await test('转换器拒绝漏片、多片及Ogg数据损坏', () => {
      const file = path.join(pack, data.segments[0].path), bytes = fs.readFileSync(file);
      try { fs.unlinkSync(file); assert.throws(() => converter.readL16AudioPack(pack), /完整的 27/); } finally { fs.writeFileSync(file, bytes); }
      const extra = path.join(path.dirname(file), 'extra.ogg');
      try { fs.writeFileSync(extra, bytes); assert.throws(() => converter.readL16AudioPack(pack), /完整的 27/); } finally { fs.unlinkSync(extra); }
      const corrupt = Buffer.from(bytes); corrupt[corrupt.length - 1] ^= 1;
      assert.throws(() => converter.validateL16Ogg(corrupt, 'corrupt'), /CRC/);
      assert.throws(() => converter.validateL16Ogg(bytes.subarray(0, bytes.length - 5), 'truncated'), /截断/);
      assert.throws(() => converter.validateL16Ogg(Buffer.from('not ogg'), 'wrong'), /过短/);
    });
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }

  await test('回调、Promise和双回调三种原生decode契约均能实际建采样节点', async () => {
    for (const style of ['callback', 'promise', 'both']) {
      const a = owner(style);
      assert.strictEqual(l16AudioUpdate(a, 4.1, 1, 0.016), true);
      assert.strictEqual(a.ctx.sources.length, 0);
      await flush(); l16AudioUpdate(a, 4.1, 1, 0.016);
      assert.strictEqual(l16AudioGetStatus(a).key, 'acceleration:4');
      assert.strictEqual(a.ctx.sources.length, 1);
      assert.strictEqual(a.ctx.sources[0].loop, true); assert.strictEqual(a.ctx.sources[0].playbackRate.value, 1);
      const clip = data.segments[4]; assert.ok(a.ctx.decoded[0].equals(Buffer.from(clip.b64, 'base64')));
      l16AudioStop(a, true);
    }
  });
  await test('同段不重启，邻档切换用90ms交叉淡化，结束后断开旧声源', async () => {
    const a = owner(); l16AudioUpdate(a, 4.1, 1, 0.016); await flush(); l16AudioUpdate(a, 4.1, 1, 0.016);
    a.ctx.advance(0.2); const first = a.ctx.sources[0];
    l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(a.ctx.sources.length, 1);
    l16AudioUpdate(a, 4.9, 1, 0.016); assert.strictEqual(a.ctx.sources.length, 2);
    const second = a.ctx.sources[1];
    const firstGain = first.outputs[0], secondGain = second.outputs[0];
    assert.ok(firstGain.gain.events.some(e => e.op === 'ramp' && e.value === 0 && Math.abs(e.time - a.ctx.currentTime - L16_AUDIO_CROSSFADE_SECONDS) < 1e-12));
    assert.ok(secondGain.gain.events.some(e => e.op === 'ramp' && e.value === 1 && Math.abs(e.time - a.ctx.currentTime - L16_AUDIO_CROSSFADE_SECONDS) < 1e-12));
    a.ctx.advance(0.1); assert.strictEqual(first.disconnected, true); assert.strictEqual(firstGain.disconnected, true);
    assert.strictEqual(l16AudioGetStatus(a).voices, 1); l16AudioStop(a, true);
  });
  await test('制动切换使用真实减速片段，惰行保持bank不叠多余节点', async () => {
    const a = owner(); l16AudioUpdate(a, 8.1, 1, 0.016); await flush(); l16AudioUpdate(a, 8.1, 1, 0.016);
    l16AudioUpdate(a, 8.1, -1, 0.016); await flush(); l16AudioUpdate(a, 8.1, -1, 0.016);
    assert.strictEqual(l16AudioGetStatus(a).key, 'deceleration:9');
    const count = a.ctx.sources.length; l16AudioUpdate(a, 8.1, 0, 0.016); assert.strictEqual(a.ctx.sources.length, count);
    assert.ok(a.ctx.decoded.some(b => hash(b) === data.segments[36].sha256)); l16AudioStop(a, true);
  });
  await test('只接master继承总音量，mute和paused立即停全部采样', async () => {
    const a = owner(); l16AudioUpdate(a, 4.1, { traction: 1, gain: 0.3 }, 0.016); await flush(); l16AudioUpdate(a, 4.1, 1, 0.016);
    const bus = a.ctx.gains.find(g => g.outputs.includes(a.master)); assert.ok(bus); assert.strictEqual(bus.outputs.length, 1);
    a.volume = 0; l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(l16AudioGetStatus(a).voices, 0); assert.strictEqual(bus.disconnected, true);
    a.volume = 0.65; l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(l16AudioGetStatus(a).voices, 1);
    l16AudioUpdate(a, 4.1, { traction: 1, paused: true }, 0.016); assert.strictEqual(l16AudioGetStatus(a).voices, 0);
    l16AudioStop(a, true);
  });
  await test('异步解码完成不会在暂停/切线/释放后自行重播', async () => {
    for (const release of [false, true]) {
      const a = owner('deferred'); l16AudioUpdate(a, 4.1, 1, 0.016);
      assert.strictEqual(l16AudioGetStatus(a).pending, 4); l16AudioStop(a, release);
      for (const resolve of a.ctx.resolvers) resolve(); await flush();
      assert.strictEqual(a.ctx.sources.length, 0); assert.strictEqual(l16AudioGetStatus(a).active, false);
      if (release) assert.strictEqual(l16AudioGetStatus(a).buffers, 0);
      else { l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(a.ctx.sources.length, 1); }
      l16AudioStop(a, true);
    }
  });
  await test('上下文挂起/关闭/更换与独立owner生命周期正确', async () => {
    const a = owner(), b = owner(); l16AudioUpdate(a, 4.1, 1, 0.016); l16AudioUpdate(b, 8.1, -1, 0.016); await flush();
    l16AudioUpdate(a, 4.1, 1, 0.016); l16AudioUpdate(b, 8.1, -1, 0.016);
    a.ctx.state = 'suspended'; l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(l16AudioGetStatus(a).voices, 0); assert.strictEqual(l16AudioGetStatus(b).voices, 1);
    a.ctx.state = 'closed'; assert.strictEqual(l16AudioUpdate(a, 4.1, 1, 0.016), false); assert.strictEqual(l16AudioGetStatus(a).buffers, 0);
    const oldContext = b.ctx; b.ctx = new Context(); l16AudioUpdate(b, 8.1, 1, 0.016);
    assert.ok(oldContext.sources.every(s => s.disconnected)); l16AudioStop(b, true);
  });
  await test('原生Vorbis失败明确诊断，不借Opus/联网，不产生采样与合成叠音', async () => {
    for (const style of ['fail', 'throw']) {
      const a = owner(style); let opusCalls = 0; a._decodePaAudioBytes = () => { opusCalls++; throw new Error('must not call Opus decoder'); };
      assert.strictEqual(l16AudioUpdate(a, 4.1, 1, 0.016), true); await flush();
      assert.strictEqual(l16AudioUpdate(a, 4.1, 1, 0.016), false);
      assert.strictEqual(a.ctx.sources.length, 0); assert.strictEqual(opusCalls, 0);
      assert.ok(a._l16AudioDiag.includes('l16-vorbis-unsupported'));
      const attempts = a.ctx.decoded.length; l16AudioUpdate(a, 4.1, 1, 0.016); assert.strictEqual(a.ctx.decoded.length, attempts);
      l16AudioStop(a, true);
    }
    const a = owner(); a.ctx.decodeAudioData = null; assert.strictEqual(l16AudioUpdate(a, 1, 1, 0.016), false);
    assert.strictEqual(l16AudioUpdate(null, 1, 1, 0.016), false);
  });
  await test('54档往返扫频与快速跳档声源/PCM/并发解码都有硬上限，最终完全释放', async () => {
    const a = owner();
    for (const sign of [1, -1]) for (let i = 0; i < 27; i++) {
      const speed = (i + 1) * 0.8 + 0.01;
      l16AudioUpdate(a, speed, sign, 0.008); await flush(); l16AudioUpdate(a, speed, sign, 0.008);
      const status = l16AudioGetStatus(a);
      assert.strictEqual(status.key, (sign === 1 ? 'acceleration:' : 'deceleration:') + i);
      assert.ok(status.voices <= 4); assert.ok(status.buffers <= 8); assert.ok(status.pending <= 4);
      a.ctx.advance(0.008);
    }
    l16AudioStop(a, true); assert.strictEqual(l16AudioGetStatus(a).buffers, 0); assert.strictEqual(l16AudioGetStatus(a).voices, 0);
    assert.ok(a.ctx.sources.every(s => s.disconnected));
  });
  await test('排序拼接先runtime后data仍可懒加载，不提前require或访问TDZ', async () => {
    const runtime = fs.readFileSync(path.join(root, 'parts', '59c_l16_audio.js'), 'utf8');
    const generated = fs.readFileSync(converter.DEFAULT_OUTPUT, 'utf8');
    const symbols = ['L16_AUDIO_SEGMENT_STEP_MS', 'L16_AUDIO_CROSSFADE_SECONDS', 'l16AudioFrame', 'l16AudioUpdate', 'l16AudioStop', 'l16AudioGetStatus'];
    const script = 'const factories={}; const mods={}; function define(id,fn){factories[id]=fn;} function require(id){id=id.replace("./","");if(mods[id])return mods[id];const m={exports:{}};factories[id](m,m.exports,require);mods[id]=m.exports;return m.exports;}' +
      'define("59c_l16_audio.js",function(module,exports,require){' + runtime + '});const {' + symbols.join(',') + '}=require("59c_l16_audio.js");' +
      'define("59c_l16_audio_data.js",function(module,exports,require){' + generated + '});const {L16_AUDIO_DATA}=require("59c_l16_audio_data.js");' +
      'result=l16AudioUpdate(testOwner,4.1,1,0.016);';
    const context = { testOwner: owner(), result: null, Uint8Array, atob, Buffer };
    vm.runInNewContext(script, context); assert.strictEqual(context.result, true); await flush();
    assert.strictEqual(context.testOwner.ctx.decoded[0].length, data.segments[4].bytes);
  });
  await test('build2与miniapp实际导出扫描器识别全部桥接符号且无冲突', () => {
    const runtime = fs.readFileSync(path.join(root, 'parts', '59c_l16_audio.js'), 'utf8');
    const generated = fs.readFileSync(converter.DEFAULT_OUTPUT, 'utf8');
    const build = fs.readFileSync(path.join(root, 'build2.js'), 'utf8');
    const mini = fs.readFileSync(path.join(root, '..', 'miniapp', 'scripts', 'sync-parts.mjs'), 'utf8');
    const getParser = (src, start, end, name) => vm.runInNewContext(src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start))) + ';' + name);
    const parsers = [getParser(build, 'function extractExportedKeyNames', 'function transformModuleSource', 'extractExportedKeyNames'),
      getParser(mini, 'function exportedKeyNames', 'const imports =', 'exportedKeyNames')];
    const expected = Object.keys(require(path.join(root, 'parts', '59c_l16_audio.js'))).sort().join(',');
    for (const parse of parsers) {
      assert.strictEqual(Array.from(parse(runtime)).sort().join(','), expected);
      assert.strictEqual(Array.from(parse(generated)).join(','), 'L16_AUDIO_DATA');
    }
  });
  await test('miniapp实际require改写规则下runtime先于data仍可播放', async () => {
    const runtime = fs.readFileSync(path.join(root, 'parts', '59c_l16_audio.js'), 'utf8');
    const generated = fs.readFileSync(converter.DEFAULT_OUTPUT, 'utf8');
    const transform = src => src.replace(/(^|[^.\w$])require\s*\(/g, '$1__partRequire(').replace(/\btypeof\s+require\b/g, 'typeof __partRequire');
    const script = 'const factories={}; const mods={}; function define(id,fn){factories[id]=fn;} function __partRequire(id){id=id.replace("./","");if(mods[id])return mods[id];const m={exports:{}};factories[id](m,__partRequire);mods[id]=m.exports;return m.exports;}' +
      'define("59c_l16_audio.js",function(module,__partRequire){' + transform(runtime) + '});const {l16AudioUpdate}=__partRequire("59c_l16_audio.js");' +
      'define("59c_l16_audio_data.js",function(module,__partRequire){' + transform(generated) + '});const {L16_AUDIO_DATA}=__partRequire("59c_l16_audio_data.js");' +
      'result=l16AudioUpdate(testOwner,4.1,1,0.016);';
    const context = { testOwner: owner(), result: null, Uint8Array, atob, Buffer };
    vm.runInNewContext(script, context); assert.strictEqual(context.result, true); await flush();
    assert.strictEqual(context.testOwner.ctx.decoded[0].length, data.segments[4].bytes);
  });
  await test('运行时不引入网络/动态脚本/音频元素/对象URL或私有列车全局', () => {
    const src = fs.readFileSync(path.join(root, 'parts', '59c_l16_audio.js'), 'utf8');
    for (const disallowed of ['fetch(', 'XMLHttpRequest', 'createElement(', 'new Audio(', 'createObjectURL', '_loadOpusDecoder(', 'G.']) assert.ok(!src.includes(disallowed), disallowed);
  });
  console.log(JSON.stringify({ pass, fail, failed, passed: fail === 0 }, null, 2));
  if (fail) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });

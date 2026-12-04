/* ------------------------------------------------------------------
   16A02 原始 54 段 Ogg Vorbis → 离线 Base64（不转码、不重采样、不改字节）。
   node scripts/convert-l16-audio.js [sourceRoot] [--output file] [--check]
   默认 sourceRoot 为本工程 assets/l16-source，不含个人盘符。
   --check 只验证源包、哈希及生成结果；原门音 ac19 缺失，继续使用项目门音。
   ------------------------------------------------------------------ */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_SOURCE_ROOT = path.resolve(__dirname, '..', 'assets', 'l16-source');
const DEFAULT_OUTPUT = path.resolve(__dirname, '..', 'parts', '59c_l16_audio_data.js');
const MTR_COMMIT = '2525e231c97a973af6272ff8a125606b64a5ace6';
const MTR_ROOT = 'https://github.com/Minecraft-Transit-Railway/Minecraft-Transit-Railway/blob/' + MTR_COMMIT + '/common/src/main/java/mtr/';
const SHA256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error('[l16-audio] ' + message); };

const OGG_CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let r = n << 24;
  for (let bit = 0; bit < 8; bit++) r = (r << 1) ^ ((r & 0x80000000) ? 0x04c11db7 : 0);
  return r >>> 0;
});

function validateL16Ogg(bytes, label) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 58) fail(label + ': Ogg 文件过短');
  let offset = 0, serial = null, sequence = 0, granule = 0, eos = false, identification = null;
  const packet = [];
  while (offset < bytes.length) {
    if (offset + 27 > bytes.length || bytes.toString('ascii', offset, offset + 4) !== 'OggS') fail(label + ': Ogg 页头损坏');
    if (bytes[offset + 4] !== 0) fail(label + ': 不支持的 Ogg 版本');
    const flags = bytes[offset + 5], count = bytes[offset + 26];
    if (flags & ~7) fail(label + ': 非法 Ogg 标志');
    if (eos || offset + 27 + count > bytes.length) fail(label + ': Ogg 页截断或 EOS 后有数据');
    const stream = bytes.readUInt32LE(offset + 14);
    if (serial == null) {
      serial = stream;
      if (!(flags & 2) || (flags & 1)) fail(label + ': 缺少 Ogg BOS');
    } else if (stream !== serial || (flags & 2)) fail(label + ': 不支持链式/复用 Ogg');
    if (bytes.readUInt32LE(offset + 18) !== sequence++) fail(label + ': Ogg 页序号不连续');
    let size = 27 + count;
    for (let i = 0; i < count; i++) size += bytes[offset + 27 + i];
    if (offset + size > bytes.length) fail(label + ': Ogg 音频数据截断');
    let crc = 0;
    for (let i = 0; i < size; i++) {
      const b = i >= 22 && i < 26 ? 0 : bytes[offset + i];
      crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ b) & 255]) >>> 0;
    }
    if (crc !== bytes.readUInt32LE(offset + 22)) fail(label + ': Ogg CRC 不匹配');
    let cursor = offset + 27 + count;
    for (let i = 0; i < count; i++) {
      const n = bytes[offset + 27 + i];
      if (!identification) packet.push(bytes.subarray(cursor, cursor + n));
      cursor += n;
      if (!identification && n < 255) identification = Buffer.concat(packet);
    }
    const g = bytes.readBigUInt64LE(offset + 6);
    if (g !== 0xffffffffffffffffn) {
      if (g > BigInt(Number.MAX_SAFE_INTEGER)) fail(label + ': Ogg granule 超出安全范围');
      granule = Number(g);
    }
    eos = !!(flags & 4);
    offset += size;
  }
  if (!eos || !identification || identification.length !== 30 || identification[0] !== 1 || identification.toString('ascii', 1, 7) !== 'vorbis') fail(label + ': 必须是完整 Ogg Vorbis，不能误用 Opus 解码器');
  if (identification.readUInt32LE(7) !== 0 || identification[29] !== 1) fail(label + ': 非法 Vorbis 标识头');
  const channels = identification[11], sampleRate = identification.readUInt32LE(12);
  if (channels < 1 || channels > 2 || sampleRate < 8000 || sampleRate > 192000 || granule <= 0 || granule / sampleRate > 30) fail(label + ': 声道/采样率/时长超出采样片段范围');
  return { channels, sampleRate, samples: granule, duration: granule / sampleRate };
}

function readL16AudioPack(sourceRoot = DEFAULT_SOURCE_ROOT) {
  const root = fs.realpathSync(sourceRoot);
  if (!fs.statSync(root).isDirectory()) fail('输入必须是原资源包目录');
  const read = relative => {
    const target = path.resolve(root, relative);
    const real = fs.realpathSync(target);
    const rel = path.relative(root, real);
    if (rel.startsWith('..' + path.sep) || rel === '..' || path.isAbsolute(rel)) fail('资源路径越界: ' + relative);
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) fail('资源不是普通文件或超过 4 MiB: ' + relative);
    return fs.readFileSync(real);
  };
  const manifestPaths = ['assets/mtr/sounds.json', 'assets/mtr/mtr_custom_resources.json'];
  const manifests = manifestPaths.map(relative => ({ path: relative, bytes: read(relative) }));
  const sounds = JSON.parse(manifests[0].bytes.toString('utf8').replace(/^﻿/, ''));
  const custom = JSON.parse(manifests[1].bytes.toString('utf8').replace(/^﻿/, ''));
  if (!sounds || typeof sounds !== 'object' || Array.isArray(sounds) || !custom || !custom.custom_trains) fail('JSON 清单结构无效');
  const trainKeys = ['16a02_n', '16a02_e', '16a02_d'];
  for (const key of trainKeys) {
    const train = custom.custom_trains[key];
    if (!train || train.speed_sound_count !== 27 || train.speed_sound_base_id !== '16a02' || train.door_sound_base_id !== 'ac19') fail('原车速度音/门音契约已变化: ' + key);
    if (train.constant_playback_speed === true) fail('需重新核实 constant_playback_speed 的速度阈值');
  }
  const order = Array.from({ length: 27 }, (_, index) => Math.floor(index / 3) + 'abc'[index % 3]);
  const segments = [];
  for (const mode of ['acceleration', 'deceleration']) {
    const dir = path.join(root, 'assets', 'mtr', 'sounds', '16a02', mode);
    const actual = fs.readdirSync(dir).filter(name => /\.ogg$/i.test(name)).sort();
    const expected = order.map(label => 'speed_' + label + '.ogg').sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) fail(mode + ': 必须恰好有完整的 27 个原始 Ogg');
    for (let index = 0; index < order.length; index++) {
      const label = order[index], event = '16a02_' + mode + '_' + label;
      const entry = sounds[event];
      if (!entry || !Array.isArray(entry.sounds) || entry.sounds.length !== 1) fail('声音映射必须恰含一段采样: ' + event);
      const spec = entry.sounds[0];
      const name = 'mtr:16a02/' + mode + '/speed_' + label;
      if (!spec || spec.name !== name || spec.pitch !== 1 || spec.attenuation_distance !== 32 || spec.stream === true) fail('原声路径/音调/衰减配置已变化: ' + event);
      const relative = 'assets/mtr/sounds/' + name.slice(4) + '.ogg';
      const bytes = read(relative), info = validateL16Ogg(bytes, relative);
      const b64 = bytes.toString('base64');
      if (!Buffer.from(b64, 'base64').equals(bytes)) fail('Base64 往返字节不一致: ' + relative);
      segments.push({ index, label, mode, event, path: relative, pitch: spec.pitch, attenuationDistance: spec.attenuation_distance, ...info, bytes: bytes.length, sha256: SHA256(bytes), b64 });
    }
  }
  const missingDoorEvents = ['ac19_door_open', 'ac19_door_close'].filter(event => !sounds[event]);
  if (missingDoorEvents.length !== 2) fail('ac19 门音资源已变化，需人工核实，禁止默认忽略');
  const sourceManifests = manifests.map(item => ({ path: item.path, bytes: item.bytes.length, sha256: SHA256(item.bytes) }));
  const hashInput = [...sourceManifests, ...segments].map(item => [item.path, item.sha256, item.bytes].join(String.fromCharCode(0))).join(String.fromCharCode(10));
  return {
    schemaVersion: 1, id: '16a02', codec: 'vorbis', mime: 'audio/ogg; codecs=vorbis',
    speedSoundCount: 27, segmentStepMs: 0.8, segmentOrder: order,
    mappingSource: {
      commit: MTR_COMMIT,
      algorithm: MTR_ROOT + 'sound/JonTrainSound.java#L52-L67',
      acceleration: MTR_ROOT + 'data/Train.java#L63',
      interval: MTR_ROOT + 'MTRClient.java#L38',
      formula: 'floorSpeed=floor(speedMs/0.8); index=min(floorSpeed,27)-1; label=floor(index/3)+abc[index%3]; floorSpeed=0 is silent',
      adaptation: 'WebAudio looping + 90 ms crossfade; coasting retains previous acceleration/deceleration bank instead of MTR random selection'
    },
    door: { requestedBaseId: 'ac19', available: false, missingEvents: missingDoorEvents, policy: 'keep-project-door-sounds' },
    sourceManifests, totalBytes: segments.reduce((sum, item) => sum + item.bytes, 0), contentSha256: SHA256(hashInput), segments
  };
}

function serializeL16AudioData(data) {
  return [
    '/* Generated by scripts/convert-l16-audio.js. Original Ogg bytes, no transcoding. */',
    'const L16_AUDIO_DATA = ' + JSON.stringify(data) + ';',
    "if (typeof module !== 'undefined' && module.exports) { module.exports = { L16_AUDIO_DATA }; }",
    ''
  ].join(String.fromCharCode(10));
}

function convertL16Audio(sourceRoot = DEFAULT_SOURCE_ROOT, output = DEFAULT_OUTPUT, options = {}) {
  const data = readL16AudioPack(sourceRoot);
  const target = path.resolve(output), source = fs.realpathSync(sourceRoot);
  const rel = path.relative(source, target);
  if (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)) fail('输出不得覆盖原资源包内的文件');
  const text = serializeL16AudioData(data);
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (options.check) {
    if (current !== text) fail('内联数据与当前原包不一致，请重新运行转换器');
  } else if (current !== text) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  }
  return { clips: data.segments.length, originalBytes: data.totalBytes, generatedBytes: Buffer.byteLength(text), contentSha256: data.contentSha256, output: target, checked: !!options.check, changed: !options.check && current !== text, door: data.door };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    let source = DEFAULT_SOURCE_ROOT, output = DEFAULT_OUTPUT, check = false, sourceSet = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--check') check = true;
      else if (args[i] === '--output' && args[i + 1]) output = args[++i];
      else if (!args[i].startsWith('-') && !sourceSet) { source = args[i]; sourceSet = true; }
      else fail('用法: node scripts/convert-l16-audio.js [sourceRoot] [--output file] [--check]');
    }
    console.log(JSON.stringify(convertL16Audio(source, output, { check }), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { DEFAULT_SOURCE_ROOT, DEFAULT_OUTPUT, validateL16Ogg, readL16AudioPack, serializeL16AudioData, convertL16Audio };

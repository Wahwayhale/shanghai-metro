'use strict';
/* Reproducible local workflow using the installed Android SDK + JDK, without Gradle downloads. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { audioFiles, validateAudio } = require('./audio-assets');
const { androidAudioEntries } = require('../parts/68_android_host');
const { PA_DATA } = require('../parts/61_pa_manifest');
const { decodePaBase91ToBytes } = require('../parts/59_audio_synth');
const { checkMaintenance } = require('./check-maintenance');
const ROOT = path.resolve(__dirname, '../..');
const ANDROID = path.join(ROOT, 'android');
const PROFILE = 'opus-mono-24khz-14k-voip-hp80-jsb91-v1';
const SHA = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

function run(executable, args, options = {}) {
  console.log('[android]', path.basename(executable), args.map(a => /pass|signing/i.test(a) ? '<signing-option>' : a).join(' '));
  const result = spawnSync(executable, args, { cwd: ROOT, stdio: 'inherit', ...options });
  if (result.error || result.status !== 0) throw new Error(path.basename(executable) + ' failed: ' + (result.error ? result.error.message : result.status));
}
function sdkTools(env = process.env) {
  const candidates = [env.ANDROID_SDK_ROOT, env.ANDROID_HOME,
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android', 'Sdk'),
    path.join(os.homedir(), 'Android', 'Sdk'), path.join(os.homedir(), 'Library', 'Android', 'sdk')].filter(Boolean);
  const sdk = candidates.find(p => fs.existsSync(path.join(p, 'platforms', 'android-36', 'android.jar')));
  if (!sdk) throw new Error('Install Android SDK platform android-36 and build-tools 36.0.0; set ANDROID_SDK_ROOT.');
  const tools = path.join(sdk, 'build-tools', '36.0.0');
  for (const p of ['lib/d8.jar', 'lib/apksigner.jar', 'aapt2' + (process.platform === 'win32' ? '.exe' : ''), 'zipalign' + (process.platform === 'win32' ? '.exe' : '')]) {
    if (!fs.existsSync(path.join(tools, p))) throw new Error('Missing Android build tool: ' + p);
  }
  let javaHome = env.JAVA_HOME;
  if (!javaHome) {
    const info = spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
    const m = String(info.stderr).match(/java\.home\s*=\s*(.+)/);
    if (m) javaHome = m[1].trim();
  }
  if (!javaHome) throw new Error('Set JAVA_HOME to a JDK (17 or later).');
  const jdk = name => path.join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
  for (const name of ['java', 'javac', 'jar', 'keytool']) if (!fs.existsSync(jdk(name))) throw new Error('Missing JDK executable: ' + name);
  return { sdk, tools, jdk, androidJar: path.join(sdk, 'platforms/android-36/android.jar') };
}
function packedAudioPath(relative, opus) {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).some(p => !p || p === '..' || p === '.')) throw new Error('Unsafe audio path');
  return 'pa_audio/' + (opus ? relative.replace(/\.mp3$/i, '.ogg') : relative);
}
function unpackOpus(source, expectedName) {
  let received = null;
  const context = { window: { __METRO_PA_RX__(name, payload, encoding) {
    if (received || name !== expectedName || encoding !== 'b91') throw new Error('Invalid packed audio callback');
    received = Buffer.from(decodePaBase91ToBytes(payload));
  } } };
  vm.runInNewContext(source, context, { timeout: 5000 });
  if (!received || received.subarray(0, 4).toString() !== 'OggS' || received.indexOf('OpusHead') < 0) throw new Error('Invalid Ogg Opus payload: ' + expectedName);
  return received;
}
function walk(directory, extension) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const p = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(p, extension) : p.endsWith(extension) ? [p] : [];
  });
}
function build() {
  checkMaintenance(ROOT);
  const tool = sdkTools();
  const npmCli = process.env.npm_execpath;
  if (!npmCli || !fs.existsSync(npmCli)) throw new Error('Run using npm run build:android from shanghai-metro/.');
  // These are the two required delivery builds. Miniapp sync also refreshes the shared PA cache.
  run(process.execPath, [npmCli, 'run', 'build'], { cwd: path.join(ROOT, 'miniapp') });
  run(process.execPath, [npmCli, 'run', 'build'], { cwd: path.join(ROOT, 'shanghai-metro') });

  const work = path.resolve(ANDROID, 'build', 'work');
  if (work !== path.join(ANDROID, 'build', 'work') || path.relative(ANDROID, work).startsWith('..')) throw new Error('Unsafe build directory');
  fs.rmSync(work, { recursive: true, force: true });
  const assets = path.join(work, 'assets');
  const classes = path.join(work, 'classes');
  const dex = path.join(work, 'dex');
  for (const dir of [assets, classes, dex]) fs.mkdirSync(dir, { recursive: true });
  const html = fs.readFileSync(path.join(ROOT, '上海地铁模拟驾驶.html'));
  fs.writeFileSync(path.join(assets, 'index.html'), html);
  // Generated by the required miniapp sync above; needed when WebView lacks native Opus decode.
  const opusDecoder = fs.readFileSync(path.join(ROOT, 'miniapp/public/assets/opus-dec.js'));
  if (!opusDecoder.includes(Buffer.from('__METRO_OPUS_DECODE_OGG__'))) throw new Error('Invalid offline Opus decoder');
  fs.writeFileSync(path.join(assets, 'opus-dec.js'), opusDecoder);
  const paRoot = path.join(ROOT, 'pa_audio');
  const audio = audioFiles();
  const entries = new Map(androidAudioEntries(PA_DATA).map(entry => [entry.source, entry]));
  if (entries.size !== audio.length) throw new Error('Android audio inventory mismatch');
  validateAudio(paRoot, audio);
  const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'miniapp/src/pa-map.generated.json'), 'utf8'));
  if (map.profile !== PROFILE) throw new Error('Unexpected miniapp audio profile; review before repacking.');
  let originalBytes = 0, packedBytes = 0, opusCount = 0;
  const inventory = [];
  for (const relative of audio) {
    const sourcePath = path.join(paRoot, relative);
    const source = fs.readFileSync(sourcePath);
    originalBytes += source.length;
    const shortRel = map.map[relative];
    const entry = entries.get(relative);
    if (!entry) throw new Error('Missing Android audio mapping');
    const opus = entry.opus;
    let bytes = source;
    if (opus) {
      const metadata = map.meta[relative];
      const stat = fs.statSync(sourcePath);
      if (!shortRel || !metadata || metadata.srcSize !== stat.size || Math.abs(metadata.srcMtimeMs - stat.mtimeMs) >= 2) throw new Error('Stale miniapp PA cache; run miniapp sync: ' + relative);
      bytes = unpackOpus(fs.readFileSync(path.join(ROOT, 'miniapp/public', shortRel), 'utf8'), shortRel);
      opusCount++;
    }
    const packaged = entry.packaged;
    const destination = path.join(assets, packaged);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, bytes);
    packedBytes += bytes.length;
    inventory.push({ source: relative, sourceSha256: SHA(source), packaged, bytes: bytes.length, sha256: SHA(bytes) });
  }
  const manifest = fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8');
  const version = manifest.match(/android:versionName="([^"]+)"/)[1];
  const sourceHashes = {};
  for (const file of walk(path.join(ROOT, 'shanghai-metro/parts'), '.js').concat(walk(path.join(ROOT, 'shanghai-metro/parts'), '.html'), walk(path.join(ANDROID, 'src'), '.java'), walk(path.join(ANDROID, 'res'), '.xml'), walk(path.join(ANDROID, 'res'), '.png'), [path.join(ANDROID, 'AndroidManifest.xml'), __filename])) {
    sourceHashes[path.relative(ROOT, file).replace(/\\/g, '/')] = SHA(fs.readFileSync(file));
  }
  const report = { version, opusDecoderSha256: SHA(opusDecoder), minSdk: 26, targetSdk: 36, htmlSha256: SHA(html), originalAudioBytes: originalBytes, packagedAudioBytes: packedBytes, opusCount, originalCount: audio.length - opusCount, clipCount: audio.length, audioProfile: PROFILE, sourceHashes, inventory };
  fs.writeFileSync(path.join(assets, 'android-build.json'), JSON.stringify(report));
  const exe = name => path.join(tool.tools, name + (process.platform === 'win32' ? '.exe' : ''));
  const resources = path.join(work, 'resources.zip');
  const unsigned = path.join(work, 'unsigned.apk');
  const aligned = path.join(work, 'aligned.apk');
  const signed = path.join(work, 'signed.apk');
  run(exe('aapt2'), ['compile', '--dir', path.join(ANDROID, 'res'), '-o', resources]);
  run(exe('aapt2'), ['link', '-I', tool.androidJar, '--manifest', path.join(ANDROID, 'AndroidManifest.xml'), '--min-sdk-version', '26', '--target-sdk-version', '36', '-A', assets, '-0', 'ogg', '-0', 'mp3', '-o', unsigned, resources]);
  run(tool.jdk('javac'), ['-encoding', 'UTF-8', '-source', '8', '-target', '8', '-bootclasspath', tool.androidJar, '-d', classes, ...walk(path.join(ANDROID, 'src'), '.java')]);
  run(tool.jdk('java'), ['-cp', path.join(tool.tools, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', tool.androidJar, '--output', dex, ...walk(classes, '.class')]);
  run(tool.jdk('jar'), ['--update', '--file', unsigned, '-C', dex, 'classes.dex']);
  run(exe('zipalign'), ['-f', '-P', '16', '4', unsigned, aligned]);
  const signing = path.join(ANDROID, '.signing');
  const key = process.env.ANDROID_KEYSTORE || path.join(signing, 'local-release.p12');
  const passwordFile = process.env.ANDROID_KEYSTORE_PASSWORD_FILE || path.join(signing, 'password.txt');
  const alias = process.env.ANDROID_KEY_ALIAS || 'metro-local-release';
  if (!fs.existsSync(key)) {
    if (process.env.ANDROID_KEYSTORE) throw new Error('Configured signing key is missing; will not replace it.');
    if (fs.existsSync(passwordFile)) throw new Error('Signing password exists without key; recover the original key before rebuilding.');
    fs.mkdirSync(signing, { recursive: true });
    fs.writeFileSync(passwordFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
    run(tool.jdk('keytool'), ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass:file', passwordFile, '-alias', alias, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Shanghai Metro Local Build,OU=Local Distribution,O=Metro Simulator,C=CN', '-noprompt']);
  }
  if (!fs.existsSync(passwordFile)) throw new Error('Signing password file is missing.');
  run(tool.jdk('java'), ['-jar', path.join(tool.tools, 'lib/apksigner.jar'), 'sign', '--ks', key, '--ks-key-alias', alias, '--ks-pass', 'file:' + passwordFile, '--v1-signing-enabled', 'false', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--v4-signing-enabled', 'false', '--out', signed, aligned]);
  run(tool.jdk('java'), ['-jar', path.join(tool.tools, 'lib/apksigner.jar'), 'verify', '--verbose', '--print-certs', signed]);
  run(exe('zipalign'), ['-c', '-P', '16', '4', signed]);
  const outputDir = path.join(ANDROID, 'releases');
  fs.mkdirSync(outputDir, { recursive: true });
  const output = path.join(outputDir, 'ShanghaiMetro-' + version + '-android.apk');
  fs.copyFileSync(signed, output);
  report.apkBytes = fs.statSync(output).size;
  report.apkSha256 = SHA(fs.readFileSync(output));
  fs.writeFileSync(output + '.sha256', report.apkSha256 + '  ' + path.basename(output) + '\n');
  fs.writeFileSync(path.join(outputDir, 'build-report.json'), JSON.stringify(report, null, 2));
  console.log('[android] SUCCESS ' + output);
  console.log(JSON.stringify({ bytes: report.apkBytes, sha256: report.apkSha256, clipCount: report.clipCount, opusCount, originalAudioBytes: originalBytes, packagedAudioBytes: packedBytes }, null, 2));
}
if (require.main === module) {
  try { build(); } catch (error) { console.error('[android] ' + error.stack); process.exitCode = 1; }
}
module.exports = { sdkTools, packedAudioPath, unpackOpus, PROFILE };

/* 小程序专用真声报站压制脚本（仅 1–18 号线，Opus 单声道 24 kHz / 14 kbps VBR + Base91 JS 按需数据块）
   - 保持根目录 pa_audio/ 原始 128k MP3 零改动（桌面离线版仍使用原声）
   - 输出至 miniapp/public/assets/pa<LL>-<NNN>.js（18 字节，使用标准 application/javascript MIME 与 CSP script-src 'self'，
     优先经 Web Audio AudioContext.decodeAudioData 原生解码，iOS/鸿蒙不支持 Ogg Opus 时自动回落至纯 JS CSP-safe opus-dec.js）
   - 同步产出 miniapp/src/pa-map.generated.json 供 sync-parts.mjs 内联映射表，支持增量跳过未变更文件 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const miniappRoot = path.resolve(here, '..');
const repoRoot = path.resolve(miniappRoot, '..');
const paSrcRoot = path.join(repoRoot, 'pa_audio');
const manifestPath = path.join(repoRoot, 'shanghai-metro', 'parts', '61_pa_manifest.js');
const audioSynthPath = path.join(repoRoot, 'shanghai-metro', 'parts', '59_audio_synth.js');
const outPaRoot = path.join(miniappRoot, 'public', 'assets');
const legacyPaRoot = path.join(miniappRoot, 'public', 'pa');
const mapOutPath = path.join(miniappRoot, 'src', 'pa-map.generated.json');

const requireFromHere = createRequire(import.meta.url);
const { encodePaBytesToBase91 } = requireFromHere(audioSynthPath);

const PROFILE_ID = 'opus-mono-24khz-14k-voip-hp80-jsb91-v1';
const PLAYABLE_LINES = new Set(Array.from({ length: 18 }, (_, i) => String(i + 1)));
const AUDIO_BUDGET_BYTES = 95 * 1024 * 1024; // 为 Web 主包、图标与封面预留 >= 5 MiB（总上限 100 MiB）
const MAX_REL_PATH_BYTES = 28;               // 留足 hb-sdk /u/<alias>/<10位session>/ 前缀余量（总上限 64 B）
const FORCE = process.argv.includes('--force');

function resolveFfmpeg() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  const direct = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (direct.status === 0) return 'ffmpeg';
  for (const py of ['python', 'py', 'python3']) {
    const args = py === 'py' ? ['-3', '-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())']
      : ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'];
    const r = spawnSync(py, args, { encoding: 'utf8' });
    if (r.status === 0) {
      const exe = (r.stdout || '').trim().split(/\r?\n/).pop();
      if (exe && fs.existsSync(exe)) return exe;
    }
  }
  throw new Error('未找到 ffmpeg。请将 ffmpeg 加入 PATH、设置环境变量 FFMPEG_PATH，或安装 Python imageio-ffmpeg。');
}

function loadPlayableClips() {
  const src = fs.readFileSync(manifestPath, 'utf8');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(src + '\n;this.__PA_DATA = PA_DATA;', ctx);
  const byLine = new Map();
  for (const [lineKey, stations] of Object.entries(ctx.__PA_DATA || {})) {
    if (!PLAYABLE_LINES.has(String(lineKey))) continue;
    let set = byLine.get(String(lineKey));
    if (!set) { set = new Set(); byLine.set(String(lineKey), set); }
    for (const stObj of Object.values(stations || {})) {
      for (const kind of ['next', 'arr']) {
        for (const entry of (stObj && stObj[kind]) || []) {
          if (entry && entry[0]) set.add(entry[0]);
        }
      }
    }
  }
  const items = [];
  const sortedLines = [...byLine.keys()].sort((a, b) => Number(a) - Number(b));
  for (const lineKey of sortedLines) {
    const linePad = lineKey.padStart(2, '0');
    const clips = [...byLine.get(lineKey)].sort((a, b) => a.localeCompare(b, 'en'));
    clips.forEach((origRel, idx) => {
      const shortRel = `assets/pa${linePad}-${String(idx + 1).padStart(3, '0')}.js`;
      if (Buffer.byteLength(shortRel, 'utf8') > MAX_REL_PATH_BYTES) {
        throw new Error(`短路径超长：${shortRel}`);
      }
      items.push({
        line: lineKey,
        origRel,
        srcPath: path.join(paSrcRoot, origRel),
        shortRel,
        dstPath: path.join(miniappRoot, 'public', shortRel)
      });
    });
  }
  return items;
}

function encodeOne(ffmpegExe, srcPath, dstPath, shortRel) {
  return new Promise((resolve, reject) => {
    const tmpOgg = dstPath + '.tmp.ogg';
    const tmpJs = dstPath + '.tmp.js';
    const args = [
      '-y', '-v', 'error',
      '-i', srcPath,
      '-map', '0:a:0', '-vn', '-sn', '-dn', '-map_metadata', '-1',
      '-ac', '1', '-ar', '24000',
      '-af', 'highpass=f=80',
      '-c:a', 'libopus', '-b:a', '14k', '-vbr', 'on', '-application', 'voip',
      tmpOgg
    ];
    const cp = spawn(ffmpegExe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errTxt = '';
    cp.stderr.on('data', chunk => { errTxt += chunk.toString(); });
    cp.on('error', reject);
    cp.on('close', (code) => {
      if (code !== 0) {
        try { fs.unlinkSync(tmpOgg); } catch {}
        reject(new Error(`ffmpeg 失败 (exit=${code}) ${srcPath}: ${errTxt.trim()}`));
        return;
      }
      try {
        const raw = fs.readFileSync(tmpOgg);
        try { fs.unlinkSync(tmpOgg); } catch {}
        if (raw.byteLength < 256) throw new Error(`输出音频过小 (${raw.byteLength} B)`);
        const b91 = encodePaBytesToBase91(raw);
        const js = `window.__METRO_PA_RX__&&window.__METRO_PA_RX__(${JSON.stringify(shortRel)},${JSON.stringify(b91)},"b91");`;
        fs.writeFileSync(tmpJs, js, 'utf8');
        const st = fs.statSync(tmpJs);
        fs.renameSync(tmpJs, dstPath);
        resolve(st.size);
      } catch (e) {
        try { fs.unlinkSync(tmpOgg); } catch {}
        try { fs.unlinkSync(tmpJs); } catch {}
        reject(e);
      }
    });
  });
}

async function cleanupStaleFiles(validDstSet) {
  let removed = 0;
  async function walk(dir, onlyManagedPa) {
    if (!fs.existsSync(dir)) return;
    for (const ent of await fsp.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        await walk(full, onlyManagedPa);
        const rest = await fsp.readdir(full);
        if (!rest.length) await fsp.rmdir(full);
      } else if ((!onlyManagedPa || /^pa\d{2}-\d{3}\.(?:js|mp3|m4a|ogg)(?:\.tmp\.(?:js|mp3|m4a|ogg))?$/.test(ent.name))
        && !validDstSet.has(path.resolve(full))) {
        await fsp.unlink(full);
        removed++;
      }
    }
  }
  await walk(outPaRoot, true);
  if (fs.existsSync(legacyPaRoot)) {
    await walk(legacyPaRoot, false);
    if (fs.existsSync(legacyPaRoot)) {
      const rest = await fsp.readdir(legacyPaRoot);
      if (!rest.length) await fsp.rmdir(legacyPaRoot);
    }
  }
  return removed;
}

async function main() {
  if (!fs.existsSync(paSrcRoot)) {
    throw new Error(`未找到原声目录：${paSrcRoot}`);
  }
  const items = loadPlayableClips();
  const missing = items.filter(it => !fs.existsSync(it.srcPath));
  if (missing.length) {
    throw new Error(`原声目录缺少 ${missing.length} 个文件，首个：${missing[0].origRel}`);
  }

  let prev = null;
  if (!FORCE && fs.existsSync(mapOutPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(mapOutPath, 'utf8'));
      if (parsed && parsed.profile === PROFILE_ID && parsed.meta) prev = parsed;
    } catch {}
  }

  const todo = [];
  const nextMeta = Object.create(null);
  const nextMap = Object.create(null);
  let totalOrigBytes = 0;
  let cachedCount = 0;

  for (const it of items) {
    const srcStat = fs.statSync(it.srcPath);
    totalOrigBytes += srcStat.size;
    const prevEntry = prev && prev.meta ? prev.meta[it.origRel] : null;
    const dstExists = fs.existsSync(it.dstPath);
    const dstSize = dstExists ? fs.statSync(it.dstPath).size : 0;
    const upToDate = !FORCE && dstExists && dstSize >= 256 && prevEntry
      && prevEntry.shortRel === it.shortRel
      && prevEntry.srcSize === srcStat.size
      && Math.abs(prevEntry.srcMtimeMs - srcStat.mtimeMs) < 2;

    nextMap[it.origRel] = it.shortRel;
    if (upToDate) {
      cachedCount++;
      nextMeta[it.origRel] = { shortRel: it.shortRel, srcSize: srcStat.size, srcMtimeMs: srcStat.mtimeMs, dstSize };
    } else {
      todo.push({ it, srcSize: srcStat.size, srcMtimeMs: srcStat.mtimeMs });
    }
  }

  const t0 = Date.now();
  if (todo.length) {
    const ffmpegExe = resolveFfmpeg();
    const dirs = new Set(todo.map(x => path.dirname(x.it.dstPath)));
    for (const d of dirs) await fsp.mkdir(d, { recursive: true });
    const concurrency = Math.max(2, Math.min(8, os.cpus().length || 4));
    console.log(`[pa-build] 压制 ${todo.length}/${items.length} 段（缓存复用 ${cachedCount}）| ${PROFILE_ID} | 并发 ${concurrency}`);
    let cursor = 0, done = 0;
    async function worker() {
      while (cursor < todo.length) {
        const job = todo[cursor++];
        const dstSize = await encodeOne(ffmpegExe, job.it.srcPath, job.it.dstPath, job.it.shortRel);
        nextMeta[job.it.origRel] = {
          shortRel: job.it.shortRel,
          srcSize: job.srcSize,
          srcMtimeMs: job.srcMtimeMs,
          dstSize
        };
        done++;
        if (done % 150 === 0 || done === todo.length) {
          console.log(`[pa-build] 进度 ${done}/${todo.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        }
      }
    }
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  const validDstSet = new Set(items.map(it => path.resolve(it.dstPath)));
  const removed = await cleanupStaleFiles(validDstSet);

  let totalDstBytes = 0;
  let maxRelLen = 0;
  for (const it of items) {
    const sz = nextMeta[it.origRel].dstSize;
    totalDstBytes += sz;
    maxRelLen = Math.max(maxRelLen, Buffer.byteLength(it.shortRel, 'utf8'));
  }

  if (totalDstBytes > AUDIO_BUDGET_BYTES) {
    throw new Error(`压缩音频总大小 ${(totalDstBytes / 1048576).toFixed(2)} MiB 超过预算 ${(AUDIO_BUDGET_BYTES / 1048576).toFixed(0)} MiB`);
  }

  await fsp.mkdir(path.dirname(mapOutPath), { recursive: true });
  const payload = {
    version: 1,
    profile: PROFILE_ID,
    lines: [...PLAYABLE_LINES],
    count: items.length,
    totalOrigBytes,
    totalDstBytes,
    maxRelBytes: maxRelLen,
    map: nextMap,
    meta: nextMeta
  };
  await fsp.writeFile(mapOutPath, JSON.stringify(payload), 'utf8');

  const ratio = ((totalDstBytes / totalOrigBytes) * 100).toFixed(1);
  console.log(
    `[pa-build] 完成: ${items.length} 段（新压 ${todo.length} / 复用 ${cachedCount}${removed ? ` / 清理 ${removed}` : ''}）` +
    `| ${(totalOrigBytes / 1048576).toFixed(2)} MiB → ${(totalDstBytes / 1048576).toFixed(2)} MiB (${ratio}%)` +
    `| maxPath ${maxRelLen}B | ${((Date.now() - t0) / 1000).toFixed(1)}s`
  );
}

main().catch((err) => {
  console.error('[pa-build] 失败:', err && err.message ? err.message : err);
  process.exit(1);
});

/* 把 shanghai-metro/parts 同步成小程序可打包的 ESM 源
   —— 唯一来源仍是 parts/；本脚本只做「拼接 + 模块边界还原 + 路径改写」 */
import { existsSync } from 'node:fs';
import operationAssets from '../../shanghai-metro/official/build_operations.js';
operationAssets.verifyOperationSources();
import { readdir, readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const partsDir = resolve(root, '..', 'shanghai-metro', 'parts');
const srcDir = join(root, 'src');

const files = (await readdir(partsDir)).filter(f => /\.(js|html)$/.test(f)).sort();
const jsFiles = files.filter(f => f.endsWith('.js'));
const headFile = files.find(f => f.endsWith('.html'));
if (!headFile) throw new Error('parts/ 下未找到 HTML 骨架');

const LAZY_DATA_PARTS = {
  '33_shmetro_data.js': { id: 'shmetro', asset: 'data-shmetro.js', symbols: ['SHMETRO_DATA'], deflateJson: true },
  '39_mtc_track_data.js': { id: 'mtc-track', asset: 'data-mtc-track.js', symbols: ['MTC_TRACK_DATA'] },
  '51_rtm_data.js': { id: 'rtm', asset: 'data-rtm.js', symbols: ['RTM_SHANGHAI_DATA'] },
  '51_l16_data.js': { id: 'l16', asset: 'data-l16.js', symbols: ['L16_DATA', 'L16_TEX_B64'] },
  '51_l16_lcd_data.js': { id: 'l16-lcd', asset: 'data-l16-lcd.js', symbols: ['L16_LCD_DATA', 'l16CreateOriginalLcd'] },
  '59c_l16_audio_data.js': { id: 'l16-audio', asset: 'data-l16-audio.js', symbols: ['L16_AUDIO_DATA'] },
  '51_l3_data.js': { id: 'l3', asset: 'data-l3.js', symbols: ['L3_DATA'], deflateJson: true },
  '51_l11_data.js': { id: 'l11', asset: 'data-l11.js', symbols: ['L11_DATA'] },
  '51_crh3a_data.js': { id: 'crh3a', asset: 'data-crh3a.js', symbols: ['CRH3A_DATA', 'CRH3A_TEX_B64'] },
};
const publicAssetsDir = join(root, 'public', 'assets');
await mkdir(publicAssetsDir, { recursive: true });
const expectedChunkAssets = new Set(Object.values(LAZY_DATA_PARTS).map(x => x.asset));
for (const existing of await readdir(publicAssetsDir)) {
  if (/^data-.*\.js$/.test(existing) && !expectedChunkAssets.has(existing)) {
    await unlink(join(publicAssetsDir, existing));
  }
}

const IMPORT_LINE = /^\s*import\s+(?:[\s\S]*?)\s*from\s*['"][^'"]+['"];?\s*$|^\s*import\s+['"][^'"]+['"];?\s*$/;
const isModuleSource = src => /\bmodule\.exports\b/.test(src)
  || /^\s*export\s+(?:\{|class|function|const|let|var|async\s+function)/m.test(src);

function exportedKeyNames(src) {
  const keys = new Set();
  const obj = src.match(/module\.exports\s*=\s*\{([\s\S]*?)\n?\};?/);
  if (obj) {
    for (const raw of obj[1].split(',')) {
      const cleaned = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim();
      if (!cleaned) continue;
      const m = cleaned.match(/^([A-Za-z_$][\w$]*)(?:\s*:\s*[\s\S]+)?$/);
      if (m) keys.add(m[1]);
    }
  }
  for (const m of src.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) keys.add(m[1]);
  for (const m of src.matchAll(/^\s*export\s*\{([\s\S]*?)\};?/gm)) {
    for (const ent of m[1].split(',')) {
      const t = ent.trim();
      if (!t) continue;
      const p = t.split(/\s+as\s+/);
      keys.add((p.length === 2 ? p[1] : p[0]).trim());
    }
  }
  return [...keys];
}

const imports = [];
const blocks = [];
const bridged = new Map();
let chunkCount = 0;
let chunkBytes = 0;

for (const f of jsFiles) {
  const raw = await readFile(join(partsDir, f), 'utf8');
  const lazyMeta = LAZY_DATA_PARTS[f];
  if (lazyMeta) {
    let chunkSrc;
    if (lazyMeta.deflateJson) {
      const sym = lazyMeta.symbols[0];
      const declRe = new RegExp('^\\s*const\\s+' + sym + '\\s*=\\s*');
      const line = raw.split('\n').find(l => declRe.test(l));
      if (!line) throw new Error(`deflateJson 未找到声明 ${sym} (${f})`);
      const jsonText = line.replace(declRe, '').trim().replace(/;+\s*$/, '');
      JSON.parse(jsonText);
      const b64 = deflateRawSync(Buffer.from(jsonText, 'utf8'), { level: 9 }).toString('base64');
      chunkSrc = `/* Auto-generated lossless raw-deflated lazy data chunk from parts/${f} */\nwindow.__METRO_DATA_RX__(${JSON.stringify(lazyMeta.id)}, { ${sym}: window.__METRO_INFLATE_JSON__(${JSON.stringify(b64)}) });\n`;
    } else {
      chunkSrc = `/* Auto-generated lazy data chunk from parts/${f} */\n(function () {\nvar module = undefined;\n${raw}\nwindow.__METRO_DATA_RX__(${JSON.stringify(lazyMeta.id)}, { ${lazyMeta.symbols.join(', ')} });\n})();\n`;
    }
    await writeFile(join(publicAssetsDir, lazyMeta.asset), chunkSrc, 'utf8');
    chunkBytes += Buffer.byteLength(chunkSrc);
    chunkCount++;
    if (isModuleSource(raw)) {
      const defs = lazyMeta.symbols.map(sym =>
        `  Object.defineProperty(module.exports, ${JSON.stringify(sym)}, { enumerable: true, get: function () { return ${sym}; } });`
      ).join('\n');
      blocks.push(`/* ===== ${f} (lazy bridge) ===== */\n__partDefine('${f}', function (module) {\n${defs}\n});\n`);
    } else {
      blocks.push(`/* ===== ${f} (lazy chunk: ${lazyMeta.asset}) ===== */\n`);
    }
    continue;
  }
  const kept = [];
  for (const line of raw.split('\n')) {
    if (IMPORT_LINE.test(line)) { imports.push(line.trim()); continue; }
    kept.push(line);
  }
  let body = kept.join('\n')
    .replace(/(^|[^.\w$])require\s*\(/g, '$1__partRequire(')
    .replace(/\btypeof\s+require\b/g, 'typeof __partRequire');

  if (isModuleSource(raw)) {
    const keys = exportedKeyNames(raw);
    blocks.push(`/* ===== ${f} ===== */\n__partDefine('${f}', function (module, __partRequire) {\n${body}\n});\n`);
    if (keys.length) {
      for (const k of keys) {
        if (bridged.has(k)) throw new Error(`导出符号冲突：${k} 同时由 ${bridged.get(k)} 与 ${f} 导出`);
        bridged.set(k, f);
      }
      blocks.push(`const { ${keys.join(', ')} } = __partRequire('${f}');\n`);
    } else {
      blocks.push(`__partRequire('${f}');\n`);
    }
  } else {
    blocks.push(`/* ===== ${f} ===== */\n${body}\n`);
  }
}

const runtime = `const __partFactories = Object.create(null);
const __partModules = Object.create(null);
function __partDefine(id, factory) { __partFactories[id] = factory; }
function __partRequire(spec) {
  const id = String(spec).replace(/^\\.\\//, '').replace(/^parts\\//, '');
  if (id in __partModules) return __partModules[id];
  const factory = __partFactories[id];
  if (!factory) return {};
  const module = { exports: {} };
  __partModules[id] = module.exports;
  factory(module, __partRequire);
  __partModules[id] = module.exports;
  return module.exports;
}
`;

const lazyDataRuntime = `let SHMETRO_DATA = null, MTC_TRACK_DATA = null, RTM_SHANGHAI_DATA = null,
  L16_DATA = null, L16_TEX_B64 = null, L16_LCD_DATA = null, l16CreateOriginalLcd = null,
  L16_AUDIO_DATA = null, L3_DATA = null, L11_DATA = null, CRH3A_DATA = null, CRH3A_TEX_B64 = null;
const __METRO_DATA_CHUNKS__ = {
  SHMETRO_DATA: {
    id: 'shmetro', url: 'assets/data-shmetro.js',
    loaded: () => !!SHMETRO_DATA,
    apply: d => { SHMETRO_DATA = d.SHMETRO_DATA || null; }
  },
  MTC_TRACK_DATA: {
    id: 'mtc-track', url: 'assets/data-mtc-track.js',
    loaded: () => !!MTC_TRACK_DATA,
    apply: d => { MTC_TRACK_DATA = d.MTC_TRACK_DATA || null; }
  },
  RTM_SHANGHAI_DATA: {
    id: 'rtm', url: 'assets/data-rtm.js',
    loaded: () => !!RTM_SHANGHAI_DATA,
    apply: d => { RTM_SHANGHAI_DATA = d.RTM_SHANGHAI_DATA || null; }
  },
  L16_DATA: {
    id: 'l16', url: 'assets/data-l16.js',
    loaded: () => !!(L16_DATA && L16_TEX_B64),
    apply: d => { L16_DATA = d.L16_DATA || null; L16_TEX_B64 = d.L16_TEX_B64 || null; }
  },
  L16_LCD_DATA: {
    id: 'l16-lcd', url: 'assets/data-l16-lcd.js',
    loaded: () => !!(L16_LCD_DATA && l16CreateOriginalLcd),
    apply: d => { L16_LCD_DATA = d.L16_LCD_DATA || null; l16CreateOriginalLcd = d.l16CreateOriginalLcd || null; }
  },
  L16_AUDIO_DATA: {
    id: 'l16-audio', url: 'assets/data-l16-audio.js',
    loaded: () => !!L16_AUDIO_DATA,
    apply: d => { L16_AUDIO_DATA = d.L16_AUDIO_DATA || null; }
  },
  L3_DATA: {
    id: 'l3', url: 'assets/data-l3.js',
    loaded: () => !!L3_DATA,
    apply: d => { L3_DATA = d.L3_DATA || null; }
  },
  L11_DATA: {
    id: 'l11', url: 'assets/data-l11.js',
    loaded: () => !!L11_DATA,
    apply: d => { L11_DATA = d.L11_DATA || null; }
  },
  CRH3A_DATA: {
    id: 'crh3a', url: 'assets/data-crh3a.js',
    loaded: () => !!(CRH3A_DATA && CRH3A_TEX_B64),
    apply: d => { CRH3A_DATA = d.CRH3A_DATA || null; CRH3A_TEX_B64 = d.CRH3A_TEX_B64 || null; }
  }
};
const __metroDataById = Object.create(null);
for (const k in __METRO_DATA_CHUNKS__) __metroDataById[__METRO_DATA_CHUNKS__[k].id] = __METRO_DATA_CHUNKS__[k];
const __metroDataWaiters = Object.create(null);
const __metroDataPromises = Object.create(null);
if (typeof window !== 'undefined') {
  window.__METRO_INFLATE_JSON__ = function (b64) {
    const raw = atob(b64);
    const input = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) input[i] = raw.charCodeAt(i);
    const out = RTM_SHANGHAI_INFLATE(input);
    return JSON.parse(new TextDecoder('utf-8').decode(out));
  };
  window.__METRO_DATA_RX__ = function (id, payload) {
    const chunk = __metroDataById[id];
    if (chunk && payload) chunk.apply(payload);
    const list = __metroDataWaiters[id];
    if (list && list.length) {
      delete __metroDataWaiters[id];
      for (let i = 0; i < list.length; i++) {
        try { list[i](null, payload); } catch (_) {}
      }
    }
  };
  window.__METRO_ENSURE_DATA__ = function (symbols) {
    const reqs = Array.isArray(symbols) ? symbols : [symbols];
    const seen = new Set();
    const tasks = [];
    for (let i = 0; i < reqs.length; i++) {
      const chunk = __METRO_DATA_CHUNKS__[reqs[i]];
      if (!chunk || seen.has(chunk.id) || chunk.loaded()) continue;
      seen.add(chunk.id);
      if (__metroDataPromises[chunk.id]) {
        tasks.push(__metroDataPromises[chunk.id]);
        continue;
      }
      const p = new Promise((resolve, reject) => {
        if (typeof document === 'undefined') { reject(new Error('no-dom-for-data:' + chunk.id)); return; }
        let settled = false;
        const s = document.createElement('script');
        s.async = true;
        s.src = chunk.url;
        const finish = (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (__metroDataWaiters[chunk.id]) {
            __metroDataWaiters[chunk.id] = __metroDataWaiters[chunk.id].filter(fn => fn !== onData);
            if (!__metroDataWaiters[chunk.id].length) delete __metroDataWaiters[chunk.id];
          }
          try { if (s.parentNode) s.parentNode.removeChild(s); } catch (_) {}
          if (err) {
            delete __metroDataPromises[chunk.id];
            reject(err);
          } else {
            resolve();
          }
        };
        const onData = (err) => finish(err);
        (__metroDataWaiters[chunk.id] || (__metroDataWaiters[chunk.id] = [])).push(onData);
        const timer = setTimeout(() => finish(new Error('data-chunk-timeout:' + chunk.url)), 45000);
        s.onerror = () => finish(new Error('data-chunk-load-failed:' + chunk.url));
        s.onload = () => { if (!settled) setTimeout(() => finish(chunk.loaded() ? null : new Error('data-chunk-empty:' + chunk.url)), 0); };
        (document.head || document.documentElement).appendChild(s);
      });
      __metroDataPromises[chunk.id] = p;
      tasks.push(p);
    }
    return Promise.all(tasks);
  };
}
`;

/* build2.js 会把以下 jsm 符号注入成全局；ESM 下必须显式导入 */
const REQUIRED_IMPORTS = [
  "import { inflateSync as RTM_SHANGHAI_INFLATE } from 'three/examples/jsm/libs/fflate.module.js';",
  "import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';",
];
const allImports = [...new Set([...imports, ...REQUIRED_IMPORTS])];

/* 车站构件数据：与 build2.js 一样走 station-assets 校验后内联 */
const { createRequire } = await import('node:module');
const requireFromParts = createRequire(join(partsDir, 'noop.cjs'));
const stationKit = requireFromParts(resolve(partsDir, '..', 'scripts', 'station-assets.js')).readStationKit(resolve(partsDir, '..'));
requireFromParts(resolve(partsDir, '..', 'scripts', 'shmetro-assets.js')).checkData(resolve(partsDir, '..'));
requireFromParts(resolve(partsDir, '..', 'scripts', 'convert-mtc-track.js')).checkGenerated(resolve(partsDir, '..'));
requireFromParts(resolve(partsDir, '..', 'scripts', 'convert-rtm-shanghai.js')).checkGenerated();
const stationKitBlock = `const STATION_KIT_DATA = ${JSON.stringify(stationKit)};\n`;

/* 小程序压缩报站短路径映射与纯 JS Opus 解码器声明（缺失时优雅回退离线 TTS） */
let paMapObj = null;
try {
  const rawMap = JSON.parse(await readFile(join(srcDir, 'pa-map.generated.json'), 'utf8'));
  if (rawMap && rawMap.map && typeof rawMap.map === 'object') paMapObj = rawMap.map;
} catch {}
const paMapCount = paMapObj ? Object.keys(paMapObj).length : 0;
const opusDecUrl = existsSync(join(root, 'public', 'assets', 'opus-dec.js')) ? 'assets/opus-dec.js' : '';
const paMapBlock = (paMapObj
  ? `if (typeof window !== 'undefined') window.__PA_AUDIO_URL_MAP__ = ${JSON.stringify(paMapObj)};\n`
  : '') + (opusDecUrl
  ? `if (typeof window !== 'undefined') window.__PA_OPUS_DECODER_URL__ = ${JSON.stringify(opusDecUrl)};\n`
  : '');

const bundle = `/* 自动生成：node scripts/sync-parts.mjs —— 请勿手改 */
${allImports.join('\n')}

${stationKitBlock}${paMapBlock}${runtime}${lazyDataRuntime}
${blocks.join('\n')}
`;

let headHtml = await readFile(join(partsDir, headFile), 'utf8');
// 工坊小程序禁止 data: favicon 等 rel 链接，入口页去掉图标声明
headHtml = headHtml.replace(/<link[^>]+rel=["']icon["'][^>]*>\s*/gi, '');
const page = `${headHtml}
<script type="module" src="./src/main.js"></script>
</body>
</html>
`;

await mkdir(srcDir, { recursive: true });
await writeFile(join(srcDir, 'parts.bundle.js'), bundle, 'utf8');
await writeFile(join(root, 'index.html'), page, 'utf8');

const kb = n => (n / 1024).toFixed(0) + ' KB';
console.log('[sync] parts →', jsFiles.length, 'files,', kb(Buffer.byteLength(bundle)), '| lazy-chunks', chunkCount, kb(chunkBytes), '| imports', new Set(imports).size, '| bridged', bridged.size, '| pa-map', paMapCount);
console.log('[sync] index.html ←', headFile);
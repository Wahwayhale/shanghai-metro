/* ---------------------------------------------------------------
   纯 JS 模块化单文件打包器 v2（零外部二进制依赖）
   —— 词法 ESM 导出扫描 + __metroDefine/__metroRequire 闭包模块注册表
   —— 保留双击单文件 HTML（file://）离线运行与可读版产物输出
   --------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
require('./official/build_operations.js').verifyOperationSources();

function resolveThreeNodeModules() {
  const candidates = [
    process.env.WORKBUDDY_NODE_MODULES,
    path.join(dir, 'node_modules'),
    path.join(dir, '..', 'node_modules')
  ].filter(Boolean);
  try {
    const pkgPath = require.resolve('three/package.json', { paths: [dir, path.join(dir, '..')] });
    const nmRoot = path.resolve(path.dirname(pkgPath), '..');
    if (!candidates.includes(nmRoot)) candidates.unshift(nmRoot);
  } catch (e) { /* 回退候选目录扫描 */ }
  return candidates;
}

const NM_CANDIDATES = resolveThreeNodeModules();

/* --readable：用未压缩的 three.module.js 出「可读版」产物，规避单行超长被静态误报混淆。 */
const READABLE = process.argv.includes('--readable') || process.env.READABLE === '1';

const THREE_MIN = READABLE ? 'three/build/three.module.js' : 'three/build/three.module.min.js';
const NM = NM_CANDIDATES.find(p => fs.existsSync(path.join(p, THREE_MIN)));
if (!NM) {
  const hasThree = NM_CANDIDATES.find(p => fs.existsSync(path.join(p, 'three/package.json')));
  const hint = hasThree
    ? `在 ${hasThree} 找到了 three，但缺少 ${THREE_MIN}。\n` +
      '请执行 npm ci 或 npm i three@0.160.1'
    : '请在 shanghai-metro/ 下执行：npm install';
  throw new Error(`未找到可用的 three 依赖。\n${hint}\n已查找：\n  ${NM_CANDIDATES.join('\n  ')}`);
}
const threePkg = JSON.parse(fs.readFileSync(path.join(NM, 'three/package.json'), 'utf8'));
if (threePkg.version !== '0.160.1') {
  console.warn(`[warn] three 版本为 ${threePkg.version}，请确认与视觉及打包基线兼容（基线 0.160.1）`);
}

/* ---------- ESM 导出扫描器（兼容单行/多行 export { ... } 及注释） ---------- */
function extractEsmNamedExports(src) {
  const exportMatches = [];
  const re = /(?:^|[;\n}\s])export\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    const braceOpen = src.indexOf('{', m.index);
    const exportStart = src.indexOf('export', m.index);
    let k = braceOpen + 1;
    let inLine = false, inBlock = false;
    while (k < src.length) {
      const ch = src[k], nx = src[k + 1];
      if (inLine) { if (ch === '\n') inLine = false; k++; continue; }
      if (inBlock) { if (ch === '*' && nx === '/') { inBlock = false; k += 2; continue; } k++; continue; }
      if (ch === '/' && nx === '/') { inLine = true; k += 2; continue; }
      if (ch === '/' && nx === '*') { inBlock = true; k += 2; continue; }
      if (ch === '}') break;
      k++;
    }
    if (k < src.length && src[k] === '}') {
      let end = k + 1;
      while (end < src.length && /[ \t]/.test(src[end])) end++;
      if (src[end] === ';') end++;
      const body = src.slice(braceOpen + 1, k).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      exportMatches.push({ start: exportStart, end, body });
      re.lastIndex = end;
    }
  }
  return exportMatches;
}

/* ---------- 1. three 核心 ---------- */
let threeSrc = fs.readFileSync(path.join(NM, THREE_MIN), 'utf8');
const threeExports = extractEsmNamedExports(threeSrc);
if (!threeExports.length) throw new Error('three 导出语句未找到');
const lastThreeExp = threeExports[threeExports.length - 1];
threeSrc = threeSrc.slice(0, lastThreeExp.start) + threeSrc.slice(lastThreeExp.end);

const names = lastThreeExp.body.split(',').map(s => s.trim()).filter(Boolean).map(ent => {
  const m = ent.split(/\s+as\s+/);
  return m.length === 2 ? `${m[1]}:${m[0]}` : m[0];
});
const exportBody = READABLE
  ? '\n' + names.map(n => '  ' + n).join(',\n') + '\n'
  : names.join(',');
const threeBlock = `const THREE = (function(){\n${threeSrc}\nreturn {${exportBody}};\n})();\n`;

/* Pin the MIT-licensed inflater already shipped with Three 0.160.1.
   Keep its scope separate from both Three and the other JSM modules. */
const rtmInflateSource = fs.readFileSync(path.join(NM, 'three/examples/jsm/libs/fflate.module.js'), 'utf8')
  .replace(/export\s*\{[\s\S]*?\};?/g, '')
  .replace(/\bexport\s+(?=function|class|var|const|let)/g, '');
const rtmInflateBlock = 'const RTM_SHANGHAI_INFLATE = (function(){\n' + rtmInflateSource + '\nreturn inflateSync;\n})();\n';

/* ---------- 2. jsm 模块 ---------- */
const ENTRIES = [
  'three/examples/jsm/geometries/RoundedBoxGeometry.js',
  'three/examples/jsm/postprocessing/EffectComposer.js',
  'three/examples/jsm/postprocessing/RenderPass.js',
  'three/examples/jsm/postprocessing/UnrealBloomPass.js',
  'three/examples/jsm/postprocessing/ShaderPass.js',
  'three/examples/jsm/postprocessing/OutputPass.js',
  'three/examples/jsm/shaders/FXAAShader.js',
  'three/examples/jsm/utils/BufferGeometryUtils.js'
];

const cache = new Map();
const order = [];
const threeNames = new Set();
const exportsByName = new Map();

function resolveSpec(spec, fromFile) {
  if (spec === 'three') return null;
  return path.resolve(path.dirname(fromFile), spec);
}

function loadJsm(file) {
  if (cache.has(file)) return cache.get(file);
  cache.set(file, 'pending');
  let src = fs.readFileSync(file, 'utf8');
  const exported = [];

  src = src.replace(/import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?/g, (m, list, spec) => {
    const namesArr = list.split(',').map(s => s.trim()).filter(Boolean);
    const target = resolveSpec(spec, file);
    if (target === null) {
      namesArr.forEach(n => threeNames.add(n.split(/\s+as\s+/)[0].trim()));
    } else {
      loadJsm(target);
    }
    return '';
  });
  src = src.replace(/import\s*\*\s*as\s*(\w+)\s*from\s*['"]([^'"]+)['"];?/g, (m, alias, spec) => {
    const target = resolveSpec(spec, file);
    if (target !== null) {
      const ex = loadJsm(target) || [];
      src += `\nconst ${alias} = {${ex.join(',')}};\n`;
    }
    return '';
  });

  const namedExps = extractEsmNamedExports(src);
  for (let idx = namedExps.length - 1; idx >= 0; idx--) {
    const ne = namedExps[idx];
    ne.body.split(',').map(s => s.trim()).filter(Boolean).forEach(ent => {
      const p = ent.split(/\s+as\s+/);
      exported.push(p.length === 2 ? `${p[1]}:${p[0]}` : p[0]);
    });
    src = src.slice(0, ne.start) + src.slice(ne.end);
  }
  src = src.replace(/export\s+default\s+/g, 'const __default__ = ');
  src = src.replace(/export\s+(class|function|const|let|var)\s+(\w+)/g, (m, kw, nm) => {
    exported.push(nm);
    return `${kw} ${nm}`;
  });

  const plain = exported.map(e => e.split(':')[0]);
  cache.set(file, plain);
  exportsByName.set(file, plain);
  order.push({ file, src });
  return plain;
}

for (const e of ENTRIES) loadJsm(path.join(NM, e));

const jsmSrc = order.map(o => `/* ${path.basename(o.file)} */\n${o.src}`).join('\n');
const want = ['RoundedBoxGeometry', 'EffectComposer', 'RenderPass', 'UnrealBloomPass', 'ShaderPass', 'OutputPass', 'FXAAShader', 'BufferGeometryUtils'];
const bguFile = path.join(NM, 'three/examples/jsm/utils/BufferGeometryUtils.js');
const bguNames = exportsByName.get(bguFile) || [];
const jsmBlock = `const { ${want.join(', ')} } = (function(){
const { ${[...threeNames].join(', ')} } = THREE;
${jsmSrc}
const BufferGeometryUtils = {${bguNames.join(',')}};
return { ${want.join(', ')} };
})();
`;

/* ---------- 3. 模块化源码装配（__metroDefine / __metroRequire 闭包注册表） ---------- */
const parts = fs.readdirSync(path.join(dir, 'parts')).filter(f => /\.(js|html)$/.test(f)).sort();
const stationKit = require('./scripts/station-assets').readStationKit(dir);
require('./scripts/shmetro-assets').checkData(dir);
require('./scripts/convert-mtc-track').checkGenerated(dir);
require('./scripts/convert-rtm-shanghai').checkGenerated();

function extractExportedKeyNames(src) {
  const keys = new Set();
  /* 匹配 module.exports = { a, b, ... } */
  const objExp = src.match(/module\.exports\s*=\s*\{([\s\S]*?)\};?/);
  if (objExp) {
    for (const raw of objExp[1].split(',')) {
      const cleaned = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim();
      if (!cleaned) continue;
      const m = cleaned.match(/^([A-Za-z_$][\w$]*)(?:\s*:\s*([\s\S]+))?$/);
      if (m) keys.add(m[1]);
    }
  }
  /* 匹配 export function/const/class/let/var */
  for (const m of src.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) {
    keys.add(m[1]);
  }
  /* 匹配 export { a, b as c } */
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

function transformModuleSource(src) {
  let out = src;
  const esmExports = [];
  out = out.replace(/^\s*import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?[ \t]*$/gm, (_, alias, spec) => {
    return `const ${alias} = require('${spec}');`;
  });
  out = out.replace(/^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?[ \t]*$/gm, (_, list, spec) => {
    const mapped = list.split(',').map(s => s.trim()).filter(Boolean).map(ent => {
      const p = ent.split(/\s+as\s+/);
      return p.length === 2 ? `${p[0].trim()}: ${p[1].trim()}` : p[0].trim();
    }).join(', ');
    return `const { ${mapped} } = require('${spec}');`;
  });
  out = out.replace(/^\s*import\s+['"]([^'"]+)['"];?[ \t]*$/gm, (_, spec) => `require('${spec}');`);
  out = out.replace(/^\s*export\s+(async\s+function|function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (_, kw, nm) => {
    esmExports.push(nm);
    return `${kw} ${nm}`;
  });
  out = out.replace(/^\s*export\s*\{([\s\S]*?)\};?[ \t]*$/gm, (_, list) => {
    for (const ent of list.split(',')) {
      const t = ent.trim();
      if (!t) continue;
      const p = t.split(/\s+as\s+/);
      esmExports.push(p.length === 2 ? `${p[1].trim()}: ${p[0].trim()}` : p[0].trim());
    }
    return '';
  });
  if (esmExports.length) {
    out += `\nif (typeof module !== 'undefined' && module.exports) { Object.assign(module.exports, { ${esmExports.join(', ')} }); }\n`;
  }
  return out;
}

let head = '';
const moduleBlocks = [];
const exposedPublicSymbols = new Map();
let isolatedCount = 0;

for (const f of parts) {
  const txt = fs.readFileSync(path.join(dir, 'parts', f), 'utf8');
  if (f.endsWith('.html')) {
    head += txt + '\n';
    continue;
  }

  const isModule = /\bmodule\.exports\b/.test(txt)
    || /^\s*export\s+(?:\{|class|function|const|let|var|async\s+function)/m.test(txt)
    || /^\s*['"]use module['"];?/m.test(txt);

  if (isModule) {
    isolatedCount++;
    const body = transformModuleSource(txt);
    const expKeys = extractExportedKeyNames(txt);
    for (const k of expKeys) {
      if (exposedPublicSymbols.has(k)) {
        throw new Error(`模块导出符号冲突：${k} 同时由 ${exposedPublicSymbols.get(k)} 与 ${f} 导出`);
      }
      exposedPublicSymbols.set(k, f);
    }
    const bridge = expKeys.length
      ? `const { ${expKeys.join(', ')} } = __metroRequire('${f}');`
      : `__metroRequire('${f}');`;
    moduleBlocks.push(
      `\n/* ===== ${f} ===== */\n` +
      `__metroDefine('${f}', function(module, exports, require) {\n${body}\n});\n` +
      `${bridge}\n`
    );
  } else {
    let legacy = txt.replace(/^\s*import[\s\S]*?from\s*['"][^'"]+['"];?[ \t]*$/gm, '');
    legacy = legacy.replace(/^\s*import\s*['"][^'"]+['"];?[ \t]*$/gm, '');
    if (READABLE) {
      legacy = legacy.replace(/^(\s*)const (NETWORK_LINES|NETWORK_ROUTES) = (\[.*\]);?$/gm, (m, indent, name, arr) => {
        try {
          return `${indent}const ${name} = ${JSON.stringify(JSON.parse(arr), null, 2)};`;
        } catch (e) {
          console.warn(`[readable] ${name} 格式化失败（非纯 JSON），保持原样`);
          return m;
        }
      });
    }
    moduleBlocks.push(`\n/* ===== ${f} ===== */\n` + legacy + '\n');
  }
}

const runtimeRegistry = `
const __metroModules = Object.create(null);
const __metroFactories = Object.create(null);
function __metroNormId(spec, fromId) {
  if (spec === 'three' || spec.startsWith('three/')) return spec;
  const clean = spec.replace(/^\\.\\//, '').replace(/^parts\\//, '');
  if (__metroFactories[clean] || __metroModules[clean]) return clean;
  if (!clean.endsWith('.js')) {
    const withJs = clean + '.js';
    if (__metroFactories[withJs] || __metroModules[withJs]) return withJs;
  }
  return clean;
}
function __metroDefine(id, factory) {
  __metroFactories[id] = factory;
}
function __metroRequire(spec, fromId) {
  const id = __metroNormId(spec, fromId);
  if (Object.prototype.hasOwnProperty.call(__metroModules, id)) return __metroModules[id];
  const fn = __metroFactories[id];
  if (!fn) throw new Error('[metro] 未注册模块: ' + spec + (fromId ? ' (from ' + fromId + ')' : ''));
  const mod = { exports: {} };
  __metroModules[id] = mod.exports;
  fn(mod, mod.exports, function(dep) { return __metroRequire(dep, id); });
  __metroModules[id] = mod.exports;
  return mod.exports;
}
__metroModules['three'] = THREE;
__metroModules['three/examples/jsm/geometries/RoundedBoxGeometry.js'] = { RoundedBoxGeometry };
__metroModules['three/examples/jsm/postprocessing/EffectComposer.js'] = { EffectComposer };
__metroModules['three/examples/jsm/postprocessing/RenderPass.js'] = { RenderPass };
__metroModules['three/examples/jsm/postprocessing/UnrealBloomPass.js'] = { UnrealBloomPass };
__metroModules['three/examples/jsm/postprocessing/ShaderPass.js'] = { ShaderPass };
__metroModules['three/examples/jsm/postprocessing/OutputPass.js'] = { OutputPass };
__metroModules['three/examples/jsm/shaders/FXAAShader.js'] = { FXAAShader };
__metroModules['three/examples/jsm/utils/BufferGeometryUtils.js'] = BufferGeometryUtils;
`;

const js = 'const STATION_KIT_DATA = ' + JSON.stringify(stationKit) + ';\n' + runtimeRegistry + moduleBlocks.join('');

/* ---------- 4. 输出 ---------- */
const bundle = `(function(){
'use strict';
${threeBlock}
${jsmBlock}
${rtmInflateBlock}
${js}
})();`;

const out = `${head}
<script>
${bundle}
</script>
</body>
</html>
`.replace(/\r\n?/g, '\n'); // Canonical HTML newlines; archived input bytes remain untouched.
const target = READABLE
  ? path.join(dir, '..', '上海地铁模拟驾驶-可读版.html')
  : path.join(dir, '..', '上海地铁模拟驾驶.html');

/* 产物完整性校验 */
const required = [
  '/* ===== 05_store.js ===== */',
  '/* ===== 10_data.js ===== */',
  '/* ===== 70_core.js ===== */',
  '/* ===== 71_scene.js ===== */',
  '/* ===== 72_physics.js ===== */',
  '/* ===== 73_flow.js ===== */',
  '/* ===== 74_hud.js ===== */',
  '/* ===== 75_view.js ===== */',
  '/* ===== 80_ui.js ===== */',
  '__metroDefine',
  'UnrealBloomPass'
];
const missing = required.filter(k => !out.includes(k));
if (missing.length) throw new Error('产物缺少关键片段，构建中止：' + missing.join(', '));
if (out.length < 800 * 1024) throw new Error(`产物仅 ${(out.length / 1024).toFixed(0)} KB，疑似打包不完整`);

fs.writeFileSync(target, out, 'utf8');

const deployDir = path.join(dir, '..', READABLE ? 'deploy-readable' : 'deploy');
try {
  fs.mkdirSync(deployDir, { recursive: true });
  fs.copyFileSync(target, path.join(deployDir, 'index.html'));
  const srcPaDir = path.join(dir, '..', 'pa_audio');
  const dstPaDir = path.join(deployDir, 'pa_audio');
  const audioCount = require('./scripts/audio-assets.js').syncAudio(srcPaDir, dstPaDir);
  console.log('audio →', audioCount, 'files verified');
  console.log('deploy →', path.join(deployDir, 'index.html'));
} catch (e) {
  console.error('[deploy] 同步失败：', e.message);
  process.exitCode = 1;
}

console.log('built', target, (out.length / 1024).toFixed(0) + ' KB', '| bundle', (bundle.length / 1024).toFixed(0) + ' KB',
  '| three', (threeSrc.length / 1024).toFixed(0) + 'KB', '| jsm', (jsmSrc.length / 1024).toFixed(0) + 'KB',
  '| three@' + threePkg.version, '| isolated', isolatedCount);

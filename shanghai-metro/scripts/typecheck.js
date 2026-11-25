/* ------------------------------------------------------------------
   零外部依赖静态类型与契约检查器（scripts/typecheck.js）
   1. 校验 jsconfig.json 与 types/metro.d.ts 存在且字段对齐 05_store.js
   2. 对所有 parts/*.js、scripts/*.js、tests/ 下的 js 做语法编译校验
   3. 扫描全库 G.<field> 引用，防止未在 05_store.js 声明的幽灵字段写入
   4. 检查 parts/*.js 模块依赖顺序（不得前向 require 后序模块）
   5. 检查禁止硬编码个人绝对路径（C:\Users\... / /Users/...）
   6. 若本机安装了 tsc，自动追加 tsc --noEmit 校验
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const SM = path.resolve(__dirname, '..');
const errors = [];
const warnings = [];

function checkJsonAndDts() {
  const jsconfigPath = path.join(SM, 'jsconfig.json');
  const dtsPath = path.join(SM, 'types', 'metro.d.ts');
  if (!fs.existsSync(jsconfigPath)) errors.push('缺少 jsconfig.json');
  else {
    const cfg = JSON.parse(fs.readFileSync(jsconfigPath, 'utf8'));
    if (!cfg.compilerOptions || !cfg.compilerOptions.checkJs) {
      errors.push('jsconfig.json 必须开启 checkJs: true');
    }
  }
  if (!fs.existsSync(dtsPath)) errors.push('缺少 types/metro.d.ts');
  else {
    const dts = fs.readFileSync(dtsPath, 'utf8');
    for (const iface of ['WorldState', 'ConsistState', 'SignalingState', 'DutyState', 'SandboxState', 'MetroStore']) {
      if (!dts.includes(`interface ${iface}`)) errors.push(`types/metro.d.ts 缺少 interface ${iface}`);
    }
  }
}

function checkStoreAndLegacyG() {
  const store = require(path.join(SM, 'parts', '05_store.js'));
  const declared = new Set(Object.keys(store.FIELD_TO_DOMAIN));
  const testStore = store.createStore({ strictUnknown: true });
  for (const dom of ['world', 'consist', 'signaling', 'duty', 'sandbox']) {
    const snap = store.serializeDomain(testStore, dom);
    const res = store.validateAndHydrateDomain(testStore, dom, snap);
    if (!res.ok) errors.push(`05_store.js 状态域 ${dom} 序列化往返失败: ${res.reason}`);
  }
  const bridge = store.createLegacyBridge(testStore, { strictUnknown: true });
  bridge.s = 123.4;
  if (testStore.consist.s !== 123.4) errors.push('createLegacyBridge 未正确映射到 consist.s');
  let threw = false;
  try { bridge.__nonExistentFieldForCheck = 1; } catch (e) { threw = true; }
  if (!threw) errors.push('strictUnknown=true 时未拦截对 G 的未声明写入');

  const scanDirs = [path.join(SM, 'parts'), path.join(SM, 'tests'), path.join(SM, 'tests', 'unit')];
  for (const dir of scanDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js'))) {
      const full = path.join(dir, f);
      const src = fs.readFileSync(full, 'utf8');
      const shadowsG = f !== '70_core.js' && (/\b(?:const|let|var)\s+G\s*=/.test(src) || /function\s+\w*\s*\([^)]*\bG\b/.test(src));
      if (shadowsG) continue;
      const re = /\bG\.([A-Za-z_$][\w$]*)\b/g;
      let m;
      while ((m = re.exec(src))) {
        const key = m[1];
        if (key === '__store' || key === 'constructor' || key === 'toString') continue;
        if (!declared.has(key)) {
          errors.push(`${path.relative(SM, full)} 使用了未在 05_store.js 声明的字段 G.${key}`);
        }
      }
    }
  }
  return declared.size;
}

function checkSyntaxAndOrder() {
  const partsDir = path.join(SM, 'parts');
  const partFiles = fs.readdirSync(partsDir).filter(f => f.endsWith('.js')).sort();
  const orderMap = new Map(partFiles.map((f, i) => [f, i]));
  let checked = 0;

  for (let i = 0; i < partFiles.length; i++) {
    const f = partFiles[i];
    const full = path.join(partsDir, f);
    let src = fs.readFileSync(full, 'utf8');
    /* 剥离头部 ESM import/export 以便 vm.Script 做语法检查 */
    const clean = src
      .replace(/^\s*import[\s\S]*?from\s*['"][^'"]+['"];?[ \t]*$/gm, '')
      .replace(/^\s*import\s*['"][^'"]+['"];?[ \t]*$/gm, '')
      .replace(/^\s*export\s+(async\s+function|function|class|const|let|var)\s+/gm, '$1 ')
      .replace(/^\s*export\s*\{[\s\S]*?\};?[ \t]*$/gm, '');
    try {
      new vm.Script(`(function(module, exports, require) {\n${clean}\n});`, { filename: f });
      checked++;
    } catch (e) {
      errors.push(`parts/${f} 语法错误: ${e.message}`);
    }

    /* 检查模块顶层前向 require 依赖 */
    for (const m of src.matchAll(/\brequire\s*\(\s*['"]\.\/([^'"]+\.js)['"]\s*\)/g)) {
      const dep = path.basename(m[1]);
      if (orderMap.has(dep) && orderMap.get(dep) > i) {
        errors.push(`parts/${f} 依赖了排序靠后的模块 ${dep}，违反拓扑序`);
      }
    }

    /* 禁止硬编码个人电脑路径 */
    if (/C:[\\/]+Users[\\/]+[^\\/]+[\\/]+/i.test(src) || /\/Users\/[^/]+\//.test(src)) {
      errors.push(`parts/${f} 包含硬编码个人绝对路径`);
    }
  }

  /* 检查 build2.js 与 scripts/ 无硬编码个人路径且语法正确 */
  const buildSrc = fs.readFileSync(path.join(SM, 'build2.js'), 'utf8');
  if (/C:[\\/]+Users[\\/]+[^\\/]+[\\/]+/i.test(buildSrc)) {
    errors.push('build2.js 仍包含硬编码个人绝对路径');
  }
  const extraDirs = [path.join(SM, 'scripts'), path.join(SM, 'tests'), path.join(SM, 'tests', 'unit')];
  for (const dir of extraDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js'))) {
      const full = path.join(dir, f);
      const src = fs.readFileSync(full, 'utf8');
      try {
        new vm.Script(`(function(module, exports, require, __dirname, __filename) {\n${src}\n});`, { filename: f });
        checked++;
      } catch (e) {
        errors.push(`${path.relative(SM, full)} 语法错误: ${e.message}`);
      }
    }
  }
  return checked;
}

function runOptionalTsc() {
  const localTsc = path.join(SM, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  const whichCmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const hasGlobal = spawnSync(whichCmd, ['tsc'], { encoding: 'utf8' }).status === 0;
  const tscBin = fs.existsSync(localTsc) ? localTsc : (hasGlobal ? 'tsc' : null);
  if (!tscBin) {
    warnings.push('本机未安装 tsc，已使用内置零依赖静态契约校验器');
    return false;
  }
  const probe = spawnSync(tscBin, ['--noEmit', '-p', 'jsconfig.json'], { cwd: SM, shell: true, encoding: 'utf8' });
  if (probe.status !== 0) {
    errors.push('tsc --noEmit 失败:\n' + (probe.stdout || '') + (probe.stderr || ''));
    return true;
  }
  return true;
}

checkJsonAndDts();
const fieldCount = checkStoreAndLegacyG();
const filesChecked = checkSyntaxAndOrder();
const usedTsc = runOptionalTsc();

const report = {
  passed: errors.length === 0,
  filesChecked,
  storeFields: fieldCount,
  tscExecuted: usedTsc,
  warnings,
  errors
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);

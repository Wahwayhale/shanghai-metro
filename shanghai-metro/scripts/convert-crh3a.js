/* ------------------------------------------------------------------
   上海市域铁路机场联络线列车（MTR 资源包 shal_crh3a_a）→ parts/51_crh3a_data.js
   用法：node scripts/convert-crh3a.js "<资源包目录>"
   - 读取 Blockbench 模型的方块（cube）、分组旋转、面 UV 与 MTR 部件布局
   - 贴图已是 2048²，直接内联为 base64（不重采样，保持原样）
   - 输出纯数据文件，运行时由 parts/51_crh3a.js 构建 Three.js 几何
   约定同 convert-sh15.js / convert-l11.js：本文件是唯一入口，产物勿手改。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');

const pack = process.argv[2];
if (!pack) { console.error('用法：node scripts/convert-crh3a.js "<资源包目录>"'); process.exit(1); }
const dir = path.join(pack, 'assets', 'mtr', 'shal_crh3a_a');
const bb = JSON.parse(fs.readFileSync(path.join(dir, 'shal_crh3a_a.bbmodel'), 'utf8'));
const props = JSON.parse(fs.readFileSync(path.join(dir, 'shal_crh3a_a.json'), 'utf8'));

const byId = {};
bb.elements.forEach(e => { byId[e.uuid] = e; });
const r2 = v => Math.round(v * 100) / 100;
const FACES = ['north', 'east', 'south', 'west', 'up', 'down'];

/* 展开：顶层分组 → 其全部后代方块（带分组旋转链，内层在前） */
function collect(node, chain, out) {
  for (const c of node.children || []) {
    if (typeof c === 'string') {
      const e = byId[c];
      if (!e) continue;
      const inf = e.inflate || 0;
      const rec = {
        f: e.from.map(v => r2(v - inf)),
        t: e.to.map(v => r2(v + inf)),
        o: (e.origin || [0, 0, 0]).map(r2),
        r: (e.rotation || [0, 0, 0]).map(r2),
        u: []
      };
      for (const fn of FACES) {
        const fc = e.faces && e.faces[fn];
        if (!fc || fc.texture == null || !fc.uv) rec.u.push(0, 0, 0, 0, 0);
        else rec.u.push(1, ...fc.uv.map(r2));
      }
      const us = [];
      for (let i = 0; i < 6; i++) us.push(rec.u.slice(i * 5, i * 5 + 5));
      rec.u = us.map(a => a[0] ? a.slice(1) : null);
      if (rec.r.every(v => v === 0)) delete rec.r;
      if (chain.length) rec.g = chain.slice();
      out.push(rec);
    }
  }
}
/* 分组旋转链按「外层在前」记录，运行时从最内层向外依次施加 */
function collect2(node, chain, out) {
  for (const c of node.children || []) {
    if (typeof c === 'string') {
      const tmp = [];
      collect({ children: [c] }, chain, tmp);
      out.push(...tmp);
    } else {
      const g = [...(c.origin || [0, 0, 0]).map(r2), ...(c.rotation || [0, 0, 0]).map(r2)];
      const hasRot = g[3] || g[4] || g[5];
      collect2(c, hasRot ? chain.concat([g]) : chain, out);
    }
  }
}

const NEED = new Set(props.parts.map(p => p.name));
const models = {};
const skipped = [];
for (const top of bb.outliner) {
  if (typeof top === 'string') continue;
  if (!NEED.has(top.name)) continue;
  const out = [];
  const g0 = [...(top.origin || [0, 0, 0]).map(r2), ...(top.rotation || [0, 0, 0]).map(r2)];
  collect2(top, (g0[3] || g0[4] || g0[5]) ? [g0] : [], out);
  models[top.name] = out;
}
for (const n of NEED) if (!models[n]) skipped.push(n);

/* 部件布局（MTR parts）：车号白/黑名单里的 %N 变量按 MTR 语义无法在运行时还原，
   与 convert-sh15.js 一致地丢弃，只保留固定车号。 */
const parse = s => String(s || '').split(',').map(x => x.trim()).filter(x => x && !x.startsWith('%')).map(Number);
const parts = props.parts.map(p => ({
  n: p.name, s: p.stage, m: p.mirror ? 1 : 0, d: p.door_offset, c: p.render_condition,
  p: p.positions, w: parse(p.whitelisted_cars), b: parse(p.blacklisted_cars)
}));

/* 动态显示 OBJ（车号/电显）：MTR 单位是米（不除 16），UV 的 v 原点在下（不翻转）。
   这些面在原包里贴 shal_dynamic.png（运行时 GraphicsTexture），这里只存几何，
   贴图由 parts/51_crh3a.js 的 CanvasTexture 提供。 */
function parseDynObj(name) {
  const txt = fs.readFileSync(path.join(dir, name + '.obj'), 'utf8');
  const vs = [], vts = [], quads = [];
  for (const line of txt.split('\n')) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') vs.push(t.slice(1, 4).map(Number));
    else if (t[0] === 'vt') vts.push(t.slice(1, 3).map(Number));
    else if (t[0] === 'f') {
      const idx = t.slice(1).map(s => s.split('/').map(Number));
      quads.push(idx.map(([vi, ti]) => ({ v: vs[vi - 1], t: vts[ti - 1] })));
    }
  }
  return quads;
}
const dyn = {};
for (const n of ['train_number', 'car_number', 'car_number_inside', 'lcd_out_number']) dyn[n] = parseDynObj(n);

/* 贴图：资源包内已是 2048²，直接内联 */
const texSrc = (bb.textures && bb.textures[0] && bb.textures[0].source) || '';
const b64 = texSrc.replace(/^data:image\/png;base64,/, '');
if (!b64) { console.error('未找到内联贴图'); process.exit(1); }

const data = {
  res: bb.resolution.width,
  length: props.length, doorMax: props.door_max,
  parts, models, dyn
};
const outFile = path.join(__dirname, '..', 'parts', '51_crh3a_data.js');
fs.writeFileSync(outFile,
  '/* 由 scripts/convert-crh3a.js 从 shal_crh3a_a.bbmodel 生成，勿手改 */\n' +
  'const CRH3A_DATA = ' + JSON.stringify(data) + ';\n' +
  'const CRH3A_TEX_B64 = "' + b64 + '";\n');
const cubes = Object.values(models).reduce((a, m) => a + m.length, 0);
console.log('parts', parts.length, 'models', Object.keys(models).length, 'cubes', cubes,
  'texB64', (b64.length / 1024).toFixed(0) + ' KB',
  'out', (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB',
  skipped.length ? ('missing: ' + skipped.join(',')) : '');

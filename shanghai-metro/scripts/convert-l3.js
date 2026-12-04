/* ------------------------------------------------------------------
   上海地铁 3 号线列车（GTA San Andreas 模组 ShanghaiMetroLine3：freight/freibox/freiflat .dff + .txd）
   → parts/51_l3_data.js
   用法：node scripts/convert-l3.js "<模组目录>" [--max-tex 512] [--budget-head 16000 --budget-mid 12000] [--no-simplify]
   流程：
   1. scripts/dff_decode.py --objs：按 librw 的 GTA SA(0x1803FFFF) 布局解码 .dff/.txd，帧层级烘焙后逐部件导出 OBJ
   2. scripts/dff_simplify.py（Blender 后台）：按三角预算对每个部件做 Decimate，输出紧凑 JSON
   3. 本脚本：按材质合并、GTA 左手系 (X宽,Y长,Z高) → 项目右手系 (X宽,Y高,Z长，车头朝 +Z)，贴图 DXT 解码为 PNG 内联
   输出纯数据文件，运行时由 parts/51_l3.js 构建 Three.js 几何；勿手改生成结果。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const pack = args.find(a => !a.startsWith('--')) || '';
if (!pack || !fs.existsSync(pack)) { console.error('用法：node scripts/convert-l3.js "<模组目录>"'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const MAX_TEX = parseInt(opt('max-tex', '512'), 10);
const BUDGET_HEAD = parseInt(opt('budget-head', '16000'), 10);
const BUDGET_MID = parseInt(opt('budget-mid', '12000'), 10);
const SIMPLIFY = !args.includes('--no-simplify');
const PY = process.env.PYTHON || 'python';
const BLENDER = process.env.BLENDER || 'blender';
const here = __dirname;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l3-'));

/* 尺寸：模型实测车体 ±1.57 宽（含突出物 ±1.77）、车长 ±10.5（21 m）、轨面 z=-1.26、地板 z≈0.04 */
const S = { x: 3.0 / 3.14, y: 1.0, z: 22.8 / 21.0 };
const FLOOR_SRC = 0.04, FLOOR_DST = 1.08;
/* 模型门中心不对称（GTA y: -7.52…6.765），整体平移让门组居中以对齐 doorOffsetsOf */
const DOOR_SHIFT = 0.3775;
/* 客室内饰部件（模型自带，无光源）：salon 客室 / pol 地板 / sid 座椅 / fire 内壁 / stekla 内窗 /
   pult 司机台 / kabina 司机室 / TV / Torus 吊环 / invalidka 轮椅区 / kryshki 顶盖内板 / dno 底架内面 */
const L3_INT_PARTS = /^(salon|pol|sid|fire|stekla|pult|kabina|TV|Torus|invalidka|kryshki|dno|M$|22001)/;
/* 模型司机台区域部件：项目自带 3D 司机室（含操纵台/屏幕/司机座椅）会占据同一空间，
   这些部件保留会与项目司机室互相穿模，头车装配时跳过。 */
const L3_CAB_PARTS = /^(pult|sige|kabina|M$|81-717|control|rule)/;
const CARS = [
  { key: 'freight', name: '带司机室动车', budget: BUDGET_HEAD },
  { key: 'freibox', name: '中间车 (box)', budget: BUDGET_MID },
  { key: 'freiflat', name: '中间车 (flat)', budget: BUDGET_MID },
];

const texMap = {};
const cars = [];
let totalTri = 0, totalVerts = 0;
for (const car of CARS) {
  const objDir = path.join(tmp, car.key);
  const simpPath = path.join(tmp, car.key + '.simp.json');
  execFileSync(PY, [path.join(here, 'dff_decode.py'), '--objs', path.join(pack, car.key + '.dff'), path.join(pack, car.key + '.txd'), objDir], { stdio: ['ignore', 'inherit', 'inherit'] });
  const decodedIndex = JSON.parse(fs.readFileSync(path.join(objDir, 'index.json'), 'utf8'));
  // GTA 运行时按 LOD 切换 chassis_vlo；与精细车壳同画会在窗框和侧墙上深度冲突。
  const excludedLods = [...new Set(decodedIndex.filter(it => /_vlo(?:#|$)/i.test(it.frame)).map(it => it.frame))];
  const index = decodedIndex.filter(it => !/_vlo(?:#|$)/i.test(it.frame));
  let parts;
  if (SIMPLIFY) {
    execFileSync(BLENDER, ['-b', '-P', path.join(here, 'dff_simplify.py'), '--', objDir, simpPath, String(car.budget)], { stdio: ['ignore', 'pipe', 'pipe'] });
    const simp = JSON.parse(fs.readFileSync(simpPath, 'utf8'));
    parts = index.map(it => Object.assign({}, simp[it.obj.replace(/\.obj$/, '')] || {}, { frame: it.frame, mats: it.mats }));
    parts = parts.filter(p => p.idx && p.idx.length);
  } else {
    // 不减面：直接读 OBJ
    parts = index.map(it => {
      const lines = fs.readFileSync(path.join(objDir, it.obj), 'utf8').split('\n');
      const pos = [], nrm = [], uv = [], idx = [];
      const vts = [], vns = [];
      for (const ln of lines) {
        if (ln.startsWith('v ')) { const [x, y, z] = ln.slice(2).trim().split(/\s+/).map(Number); pos.push(x, y, z); }
        else if (ln.startsWith('vt ')) { const [u, v] = ln.slice(3).trim().split(/\s+/).map(Number); vts.push(u, v); }
        else if (ln.startsWith('vn ')) { const [x, y, z] = ln.slice(3).trim().split(/\s+/).map(Number); vns.push(x, y, z); }
        else if (ln.startsWith('f ')) { const ids = ln.slice(2).trim().split(/\s+/).map(s => parseInt(s.split('/')[0], 10) - 1); idx.push(ids[0], ids[1], ids[2]); }
      }
      return { pos, nrm: vns, uv: vts, idx, frame: it.frame, mats: it.mats };
    });
  }
  /* 贴图：只解码一次（每车 txd 内容相同，按名称去重） */
  const texJson = path.join(tmp, car.key + '.tex.json');
  execFileSync(PY, [path.join(here, 'dff_decode.py'), path.join(pack, car.key + '.txd'), path.join(pack, car.key + '.txd'), texJson, path.join(tmp, 'tex'), String(MAX_TEX)], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (fs.existsSync(texJson)) {
    for (const [name, p] of Object.entries(JSON.parse(fs.readFileSync(texJson, 'utf8')).textures || {})) {
      if (!(name in texMap)) texMap[name] = fs.readFileSync(p).toString('base64');
    }
  }
  /* 车门：模型 'dveri' 部件是 8 扇门（每侧 4 道）的合集。按固定的门中心（GTA Y：-7.52 / -2.755 / 2.005 / 6.765）
     归类，并沿车长对半分成两片对开滑门叶（k=-1 靠 -z，k=+1 靠 +z），运行时按 doorT 滑移。 */
  const DOOR_Y = [-7.52, -2.755, 2.005, 6.765];
  const expanded = [];
  for (const part of parts) {
    if (!/^dveri/.test(part.frame) || !part.idx || !part.idx.length) { expanded.push(part); continue; }
    const P = part.pos, I = part.idx;
    const buckets = new Map();     // key: side|doorIdx|k
    for (let t = 0; t < I.length; t += 3) {
      const y = (P[3 * I[t] + 1] + P[3 * I[t + 1] + 1] + P[3 * I[t + 2] + 1]) / 3;
      const x = (P[3 * I[t]] + P[3 * I[t + 1]] + P[3 * I[t + 2]]) / 3;
      const side = x >= 0 ? 1 : -1;
      let di = 0, best = 1e9;
      for (let k = 0; k < DOOR_Y.length; k++) { const d = Math.abs(y - DOOR_Y[k]); if (d < best) { best = d; di = k; } }
      const lk = y >= DOOR_Y[di] ? 1 : -1;
      const key = side + '|' + di + '|' + lk;
      let bk = buckets.get(key);
      if (!bk) buckets.set(key, bk = { side, di, k: lk, ts: [] });
      bk.ts.push(t);
    }
    const hasN = part.nrm && part.nrm.length === P.length, hasUV = part.uv && part.uv.length / 2 === P.length / 3;
    for (const bk of buckets.values()) {
      const vmap = new Map(); const pos = [], nrm = [], uv = [], idx = [];
      for (const t of bk.ts) {
        const tri = [];
        for (const vi of [I[t], I[t + 1], I[t + 2]]) {
          if (!vmap.has(vi)) {
            vmap.set(vi, pos.length / 3);
            pos.push(P[3 * vi], P[3 * vi + 1], P[3 * vi + 2]);
            if (hasN) nrm.push(part.nrm[3 * vi], part.nrm[3 * vi + 1], part.nrm[3 * vi + 2]);
            if (hasUV) uv.push(part.uv[2 * vi], part.uv[2 * vi + 1]);
          }
          tri.push(vmap.get(vi));
        }
        idx.push(tri[0], tri[1], tri[2]);
      }
      expanded.push({ pos, nrm, uv, idx, frame: part.frame, mats: part.mats, door: { side: bk.side, y: DOOR_Y[bk.di], k: bk.k } });
    }
  }
  parts = expanded;
  if (process.env.L3_DEBUG) console.log('  frames:', parts.map(p => p.frame + (p.door ? '(door)' : '')).join(','));
  /* 按材质合并 */
  const groups = new Map();
  for (const part of parts) {
    const mat = part.mats && part.mats[0] ? part.mats[0] : { color: 0xffffffff, tex: null };
    const tex = mat.tex || null;
    // RwRGBA 字节顺序为 R,G,B,A；以 little-endian uint32 读取后是 AABBGGRR。
    const col = Number.isFinite(mat.color) ? mat.color >>> 0 : 0xffc8c8c8;
    const r = col & 255, g = (col >>> 8) & 255, b = (col >>> 16) & 255;
    let alpha = 1;
    if (mat.alpha != null && mat.alpha < 0.999) alpha = mat.alpha;
    else if (((col >>> 24) & 255) < 255) alpha = (col >>> 24) / 255;
    const doorKey = part.door ? JSON.stringify([part.door.side, Math.round(part.door.y * 100), part.door.k]) : '';
    const isIntPart = L3_INT_PARTS.test(part.frame || '');
    const isCabPart = L3_CAB_PARTS.test(part.frame || '');
    const key = JSON.stringify([doorKey, tex, tex ? -1 : (r << 16 | g << 8 | b), alpha < 0.999 ? Math.round(alpha * 100) : 100, isIntPart ? 1 : 0, isCabPart ? 1 : 0]);
    let G = groups.get(key);
    if (!groups.has(key)) groups.set(key, G = { pos: [], nrm: [], uv: [], idx: [], tex, col: tex ? null : [r, g, b], alpha: alpha < 0.999 ? alpha : null, door: part.door || null, int: isIntPart, cab: isCabPart });
    const P = part.pos, N = part.nrm, UV = part.uv, I = part.idx;
    const hasN = N && N.length === P.length;
    const hasUV = UV && UV.length / 2 === P.length / 3;
    const base = G.pos.length / 3;
    for (let vi = 0; vi < P.length / 3; vi++) {
      const x = P[3 * vi], y = P[3 * vi + 1], z = P[3 * vi + 2];
      G.pos.push(+(x * S.x).toFixed(4), +((z - FLOOR_SRC + FLOOR_DST) * S.y).toFixed(4), +((y + DOOR_SHIFT) * S.z).toFixed(4));
      let nx = 0, ny = 1, nz = 0;
      if (hasN) { nx = N[3 * vi]; ny = N[3 * vi + 1]; nz = N[3 * vi + 2]; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; }
      G.nrm.push(+nx.toFixed(4), +nz.toFixed(4), +ny.toFixed(4));
      if (hasUV) G.uv.push(+UV[2 * vi].toFixed(4), +(1 - UV[2 * vi + 1]).toFixed(4));
    }
    for (let t = 0; t < I.length; t += 3) {
      /* 轴映射 (x,z,y) 行列式 -1（左手→右手），反转绕向保持正面朝外 */
      G.idx.push(base + I[t], base + I[t + 2], base + I[t + 1]);
    }
  }
  const meshes = [];
  for (const G of groups.values()) {
    if (!G.idx.length) continue;
    meshes.push({ tex: G.tex, col: G.col, alpha: G.alpha, int: G.int ? 1 : undefined, cab: G.cab ? 1 : undefined, v: G.pos, n: G.nrm, uv: G.uv.length ? G.uv : undefined, f: G.idx,
      door: G.door ? { side: G.door.side, k: G.door.k, zc: +((G.door.y + DOOR_SHIFT) * S.z).toFixed(4) } : undefined });
    totalTri += G.idx.length / 3; totalVerts += G.pos.length / 3;
  }
  cars.push({ key: car.key, name: car.name, excludedLods, meshes });
  console.log(car.key, 'parts', parts.length, 'meshes', meshes.length, 'tris', meshes.reduce((a, m) => a + m.f.length / 3, 0));
}

const out = {
  meta: {
    source: 'ShanghaiMetroLine3 (GTA SA freight/freibox/freiflat)', generated: new Date().toISOString(),
    scale: S, axes: 'GTA(X宽,Y长,Z高,左手系) → 项目(X宽,Y高,Z长,车头朝+Z,右手系)，绕向反转', floor: [FLOOR_SRC, FLOOR_DST], doorShift: DOOR_SHIFT,
    simplify: SIMPLIFY ? { head: BUDGET_HEAD, mid: BUDGET_MID } : null, maxTex: MAX_TEX,
  },
  tex: texMap,
  cars,
};
const header = `/* 由 scripts/convert-l3.js 生成：3 号线列车（GTA SA 模组 ShanghaiMetroLine3 的 freight/freibox/freiflat），勿手改。
   坐标已是项目约定：车头朝 +Z、车体中心在原点、Y 向上；地板 1.08；宽 3.0 / 长 22.8。 */
`;
const dst = path.join(here, '..', 'parts', '51_l3_data.js');
fs.writeFileSync(dst, header + 'const L3_DATA = ' + JSON.stringify(out) + ';\n');
console.log('写出', dst, 'bytes', fs.statSync(dst).size, 'tris', totalTri, 'verts', totalVerts, 'textures', Object.keys(texMap).length);
fs.rmSync(tmp, { recursive: true, force: true });

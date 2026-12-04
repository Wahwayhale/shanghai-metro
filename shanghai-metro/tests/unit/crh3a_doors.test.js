/* ------------------------------------------------------------------
   市域机场线 CRH3A 车门几何单测（L041 教训 8/9）

   不进浏览器：用 Node 的 three 直接跑 parts/51_crh3a.js 的 crh3aCarGeos，
   对 4 节编组逐侧逐门位断言：
   1. 端车两侧都有门叶（头车 z=0/-8.08、尾车 z=0/+8.08），中间车两侧 3 门齐全；
   2. 每个门位每侧恰有外叶 + 车内侧门板（door_in_*）各两片（NEG/POS），
      关门时对称居于门心 ±0.41 m —— 内板不滑动的话门洞永远被挡死；
   3. 滑动方向朝外：开门位移 = dir × slide，门叶远离门心而不是滑过对方；
   4. 开门后门心 |z - doorZ| < 0.3 m 的范围没有任何门叶覆盖；
   5. 没有门叶落在车体之外（|x| > 1.8 m）。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('three');

const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

const ctx = vm.createContext({
  THREE, PI: Math.PI, D2R: Math.PI / 180,
  Image: function () {}, document: { createElement: () => ({ getContext: () => ({}) }) },
  performance: { now: () => 0 }
});
vm.runInContext(fs.readFileSync(path.join(root, 'parts', '51_crh3a_data.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'parts', '51_crh3a.js'), 'utf8'), ctx);
const geos = vm.runInContext('crh3aCarGeos', ctx);
const DOOR_Z = vm.runInContext('CRH3A_DOOR_Z', ctx);
const N = 4;
/* 车内门套 door_in_* 的分布：头车 0/-8.08，中间车三门，尾车 0/+8.08（项目局部 z，车头朝 +z） */
const EXPECT = {
  1: [0, -8.08], 2: [0, 8.08, -8.08], 3: [0, 8.08, -8.08], 4: [0, 8.08]
};
const summary = {};
for (let k = 1; k <= N; k++) {
  const r = geos(k, N, false);
  const doors = EXPECT[k];
  ok(`car${k} 门叶总数 = 门位数 × 2 侧 × (外叶 2 + 内板 2)`, r.leaves.length === doors.length * 8,
    { leaves: r.leaves.length, doors: doors.length });
  const seen = {};
  for (const L of r.leaves) {
    const g = L.geo; g.computeBoundingBox();
    const b = g.boundingBox;
    const xAbs = Math.max(Math.abs(b.min.x), Math.abs(b.max.x));
    ok(`car${k} side${L.side} door${L.doorIdx} 门叶在车体内 (|x|<=1.8)`, xAbs <= 1.8, { xAbs });
    const zc = (b.min.z + b.max.z) / 2;
    let di = 0, best = 1e9;
    for (let i = 0; i < DOOR_Z.length; i++) { const d = Math.abs(DOOR_Z[i] - zc); if (d < best) { best = d; di = i; } }
    const key = `${L.side}:${DOOR_Z[di].toFixed(2)}`;
    (seen[key] = seen[key] || []).push({ dir: L.dir, zc, min: b.min.z, max: b.max.z });
    /* 方向必须朝外：dir 与「叶心相对门心的偏移」同号 */
    ok(`car${k} side${L.side} door${DOOR_Z[di]} 叶片滑动方向朝外`, Math.sign(L.dir) === Math.sign(zc - DOOR_Z[di]) && Math.abs(Math.abs(zc - DOOR_Z[di]) - 0.41) < 0.03,
      { dir: L.dir, zc: +zc.toFixed(3), door: DOOR_Z[di] });
    /* 开门后门心 0.3 m 内不得被覆盖 */
    const s = r.slide * L.dir;
    const omin = b.min.z + s, omax = b.max.z + s;
    const coversCenter = omin < DOOR_Z[di] + 0.3 && omax > DOOR_Z[di] - 0.3;
    ok(`car${k} side${L.side} door${DOOR_Z[di]} 开门后门心露空`, !coversCenter, { open: [+omin.toFixed(2), +omax.toFixed(2)] });
  }
  for (const side of [1, -1]) for (const dz of doors) {
    const key = `${side}:${dz.toFixed(2)}`;
    const arr = seen[key] || [];
    const neg = arr.filter(l => l.dir === -1).length, pos = arr.filter(l => l.dir === 1).length;
    ok(`car${k} side${side} door${dz} 外叶+内板齐全 (各 2×NEG+POS)`, arr.length === 4 && neg === 2 && pos === 2, { leaves: arr.map(l => l.dir) });
  }
  const cells = Object.keys(seen).length;
  summary[`car${k}`] = { leaves: r.leaves.length, cells };
  ok(`car${k} 没有落在预期门位之外的门叶`, cells === doors.length * 2, { cells, expected: doors.length * 2 });
}

console.log(JSON.stringify({ pass, fail, failed, summary }, null, 2));
process.exit(fail ? 1 : 0);

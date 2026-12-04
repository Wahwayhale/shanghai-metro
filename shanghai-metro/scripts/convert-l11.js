/* ------------------------------------------------------------------
   上海地铁 11 号线列车（openBVE 资源包 train.dat/extensions.cfg + csv/*.csv）
   → parts/51_l11_data.js
   用法：node scripts/convert-l11.js "<资源包目录>"
   - 按 extensions.cfg 顺序解析每节车的 CSV（openBVE CSV 网格格式）
   - 支持 CreateMeshBuilder / AddVertex / AddFace / AddFace2 / Cube / Cylinder /
     SetColor / LoadTexture / SetTextureCoordinates / SetDecalTransparentColor /
     Translate / Rotate / Translateall / Rotateall
   - BMP 贴图转 PNG 并 base64 内联（透明色由 SetDecalTransparentColor 指定）
   - 输出纯数据文件，运行时由 parts/51_l11.js 构建 Three.js 几何
   坐标：openBVE 原生（X 右 / Y 上 / Z 向后）。转换器不做坐标变换，
   运行时按项目约定（车头朝 +Z，车体中心在原点）处理。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const pack = process.argv[2];
if (!pack) { console.error('用法：node scripts/convert-l11.js "<资源包目录>"'); process.exit(1); }

/* ---- extensions.cfg：节车顺序 ---- */
const ext = fs.readFileSync(path.join(pack, 'extensions.cfg'), 'utf8');
const cars = [];
for (const m of ext.matchAll(/\[car(\d+)\]\s*\nObject=([^\r\n]+)\s*\nLength\s*=\s*([\d.]+)/g)) {
  cars.push({ idx: +m[1], file: m[2].trim().replace(/\\/g, '/'), length: +m[3] });
}
cars.sort((a, b) => a.idx - b.idx);

/* ---- CSV 解析 ---- */
function parseCsv(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
  const meshes = [];
  let cur = null;
  const allOps = [];   // Translateall / Rotateall 按文本出现顺序依次应用（openBVE 语义）
  const lines = raw.split('\n');
  for (const line of lines) {
    const p = line.split(',').map(s => s.trim());
    const c = p[0];
    if (!c) continue;
    const f = i => (p[i] === undefined || p[i] === '') ? 0 : parseFloat(p[i]);
    const fi = i => (p[i] === undefined || p[i] === '') ? 0 : parseInt(p[i], 10);
    switch (c) {
      case 'CreateMeshBuilder':
        cur = { v: [], f: [], uv: new Map(), col: null, tex: null, decal: null, xl: [0, 0, 0], rot: [], dbl: false, alpha: 255 };
        meshes.push(cur);
        break;
      case 'AddVertex': cur.v.push([f(1), f(2), f(3)]); break;
      case 'AddFace': cur.f.push(p.slice(1).filter(x => x !== '').map(Number)); break;
      case 'AddFace2': cur.dbl = true; cur.f.push(p.slice(1).filter(x => x !== '').map(Number)); break;
      case 'Cube': {
        const [hx, hy, hz] = [f(1), f(2), f(3)];
        const b = 8;
        cur.v.push([-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]);
        cur.f.push([0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]);
        break;
      }
      case 'Cylinder': {
        const n = fi(1), r1 = f(2), r2 = f(3), h = f(4);
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2;
          cur.v.push([Math.cos(a) * r1, -h / 2, Math.sin(a) * r1]);
        }
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2;
          cur.v.push([Math.cos(a) * r2, h / 2, Math.sin(a) * r2]);
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          cur.f.push([i, j, j + n, i + n]);
        }
        cur.f.push(Array.from({ length: n }, (_, i) => n - 1 - i));
        cur.f.push(Array.from({ length: n }, (_, i) => n + i));
        break;
      }
      case 'SetColor': cur.col = [fi(1), fi(2), fi(3)]; cur.alpha = p[4] !== undefined && p[4] !== '' ? fi(4) : 255; break;
      case 'SetEmissiveColor': cur.emi = [fi(1), fi(2), fi(3)]; break;
      case 'LoadTexture': cur.tex = p[1]; break;
      case 'SetTextureCoordinates': cur.uv.set(fi(1), [f(2), f(3)]); break;
      case 'SetDecalTransparentColor': cur.decal = [fi(1), fi(2), fi(3)]; break;
      case 'Translate': cur.xl = cur.xl.map((v, i) => v + f(i + 1)); break;
      case 'Rotate': cur.rot.push([f(1), f(2), f(3), f(4)]); break;
      case 'Translateall': allOps.push({ t: 'T', v: [f(1), f(2), f(3)] }); break;
      case 'Rotateall': allOps.push({ t: 'R', v: [f(1), f(2), f(3), f(4)] }); break;
      default: break; // GenerateNormals 等运行时不需要
    }
  }
  return { meshes, allOps };
}

/* ---- 贴图：BMP → PNG，decal 透明色 → alpha 0 ---- */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l11-'));
const texMap = {};  // name → base64 png
const usedTex = new Set();
const decalOf = {};  // name → [r,g,b]
for (const car of cars) {
  const { meshes } = parseCsv(path.join(pack, car.file));
  for (const m of meshes) {
    if (m.tex && m.decal) decalOf[m.tex] = m.decal;
    if (m.tex) usedTex.add(m.tex);
  }
}
for (const name of [...usedTex].sort()) {
  const srcBmp = path.join(pack, 'csv', name);
  if (!fs.existsSync(srcBmp)) { console.error('缺贴图', name); process.exit(1); }
  const dst = path.join(tmp, name.replace(/\.bmp$/i, '.png'));
  const decal = decalOf[name];
  const py = decal
    ? `from PIL import Image\nim=Image.open(r'${srcBmp}').convert('RGBA')\npx=im.load();w,h=im.size;d=(${decal[0]},${decal[1]},${decal[2]})\nfor y in range(h):\n  for x in range(w):\n    if px[x,y][:3]==d: px[x,y]=(0,0,0,0)\nim.save(r'${dst}',optimize=True)`
    : `from PIL import Image\nImage.open(r'${srcBmp}').convert('RGBA').save(r'${dst}',optimize=True)`;
  execFileSync('python', ['-c', py]);
  texMap[name] = fs.readFileSync(dst).toString('base64');
}

/* ---- 几何：每节车输出一个 mesh 列表，顶点已应用局部变换与全局变换 ---- */
function rotMat(axis, deg) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const [x, y, z] = axis;
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c]
  ];
}
const apply = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
const r3 = v => Math.round(v * 1000) / 1000;

const outCars = cars.map(car => {
  const { meshes, allOps } = parseCsv(path.join(pack, car.file));
  const list = [];
  for (const m of meshes) {
    if (!m.v.length || !m.f.length) continue;
    let verts = m.v.map(v => v.slice());
    for (const r of m.rot) { const R = rotMat(r.slice(0, 3), r[3]); verts = verts.map(v => apply(R, v)); }
    verts = verts.map(v => [v[0] + m.xl[0], v[1] + m.xl[1], v[2] + m.xl[2]]);
    for (const op of allOps) {
      if (op.t === 'T') verts = verts.map(v => [v[0] + op.v[0], v[1] + op.v[1], v[2] + op.v[2]]);
      else { const R = rotMat(op.v.slice(0, 3), op.v[3]); verts = verts.map(v => apply(R, v)); }
    }
    const uv = m.uv.size ? [...m.uv.entries()].sort((a, b) => a[0] - b[0]).map(e => [r3(e[1][0]), r3(e[1][1])]) : null;
    list.push({
      v: verts.map(v => v.map(r3)),
      f: m.f,
      uv,
      tex: m.tex || null,
      col: m.col,
      alpha: m.alpha === 255 ? undefined : m.alpha,
      dbl: m.dbl ? 1 : undefined
    });
  }
  return { file: path.basename(car.file), len: car.length, meshes: list };
});

const data = {
  src: '上海地铁11号线列车 (openBVE) 车号1123 6A',
  cars: outCars,
  tex: texMap
};
const outFile = path.join(__dirname, '..', 'parts', '51_l11_data.js');
fs.writeFileSync(outFile,
  '/* 由 scripts/convert-l11.js 从 openBVE 资源包生成，勿手改 */\n' +
  'const L11_DATA = ' + JSON.stringify(data) + ';\n');
fs.rmSync(tmp, { recursive: true, force: true });
let tris = 0, meshesN = 0;
for (const c of outCars) for (const m of c.meshes) { meshesN++; for (const f of m.f) tris += Math.max(0, f.length - 2); }
console.log('cars', outCars.length, 'meshes', meshesN, 'tris', tris, 'textures', usedTex.size,
  'out', (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');

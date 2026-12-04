/* ================================================================
   上海地铁 11 号线列车（车号 1123，6A 编组）—— 由 openBVE 资源包移植
   数据：parts/51_l11_data.js（scripts/convert-l11.js 生成）
   - openBVE CSV 网格按「贴图 / 颜色 / alpha / 双面」合并为 BufferGeometry
   - 坐标已是项目约定：车头朝 +Z，车体中心在原点，Y 向上，宽 3.0 / 长 ~23.4 / 地板 1.08
   - 车门与车窗是侧墙贴图（side*.bmp）的一部分，没有独立门叶网格，
     因此车门不做滑动动画；门灯由项目内饰系统负责
   ================================================================ */
const L11 = { tex: {}, mats: {}, geoCache: {} };

function l11Tex(name) {
  if (L11.tex[name]) return L11.tex[name];
  const b64 = L11_DATA.tex[name];
  const img = new Image();
  const tex = new THREE.Texture(img);
  img.onload = () => { tex.needsUpdate = true; };
  img.src = 'data:image/png;base64,' + b64;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = false;            // openBVE 的 UV 原点在左上，与 Three.js 相反
  L11.tex[name] = tex;
  return tex;
}

/* 材质键：贴图名 / 颜色 / alpha / 双面 决定一种材质 */
function l11Mat(key) {
  if (L11.mats[key]) return L11.mats[key];
  const [texName, col, alpha, dbl] = JSON.parse(key);
  const base = {
    roughness: 0.55, metalness: 0.08, envMapIntensity: 0.7,
    side: dbl ? THREE.DoubleSide : THREE.FrontSide
  };
  let mat;
  if (texName) {
    mat = new THREE.MeshStandardMaterial(Object.assign({ map: l11Tex(texName), alphaTest: 0.5 }, base));
  } else {
    mat = new THREE.MeshStandardMaterial(Object.assign({ color: new THREE.Color(col[0] / 255, col[1] / 255, col[2] / 255) }, base));
  }
  if (alpha != null && alpha < 255) {
    mat.transparent = true;
    mat.opacity = alpha / 255;
    mat.depthWrite = false;
  }
  L11.mats[key] = mat;
  return mat;
}

/* 主侧墙判定：覆盖头车 side1/side11、中间车 side12..side15、尾车 side16/side61（排除 side2 转角装饰面） */
function l11IsMainSideWall(m) {
  return !!(m && m.tex && /^side(?!2\.)/i.test(m.tex) && m.f.length >= 2
    && m.v.some(v => v[1] > 3.0) && m.v.some(v => v[1] < 1.2));
}

/* 由主侧墙四边形实际 4 角点线性拟合 x(y) / v(y) / u(z)，适配左右侧墙与 6 节车全部 UV 方向 */
function l11QuadMapper(P, U) {
  let lo = null, hi = null;
  const zs = P.map(p => p[2]);
  const zA = Math.min(...zs), zB = Math.max(...zs);
  for (let k = 0; k < 4; k++) {
    const y = P[k][1], x = P[k][0], v = U[k][1];
    if (lo === null || y < lo.y) lo = { y, x, v };
    if (hi === null || y > hi.y) hi = { y, x, v };
  }
  const dy = (hi.y - lo.y) || 1;
  const xAt = y => lo.x + ((y - lo.y) / dy) * (hi.x - lo.x);
  const vAt = y => lo.v + ((y - lo.y) / dy) * (hi.v - lo.v);
  const uAt = z => {
    let best = null;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const za = P[k][2], zb = P[k2][2];
      if (Math.abs(zb - za) < 1e-6) continue;
      const t = (z - za) / (zb - za);
      if (t < -0.02 || t > 1.02) continue;
      const u = U[k][0] + (U[k2][0] - U[k][0]) * t;
      if (best === null || Math.abs(t - 0.5) < Math.abs(best.t - 0.5)) best = { u, t };
    }
    if (best) return best.u;
    let zLo = null, zHi = null;
    for (let k = 0; k < 4; k++) {
      if (zLo === null || P[k][2] < zLo.z) zLo = { z: P[k][2], u: U[k][0] };
      if (zHi === null || P[k][2] > zHi.z) zHi = { z: P[k][2], u: U[k][0] };
    }
    const dz = (zHi.z - zLo.z) || 1;
    return zLo.u + ((z - zLo.z) / dz) * (zHi.u - zLo.u);
  };
  return { zA, zB, yLow: lo.y, yHigh: hi.y, xAt, vAt, uAt };
}

/* 将 openBVE 左手系顶点统一转换为 Three.js 右手系（x 取反并反转绕向，保持车头朝 +Z 且两侧车号/贴图 u 均左→右正向） */
function l11EnsureRightHanded() {
  if (typeof L11_DATA === 'undefined' || !L11_DATA || L11_DATA._rh || !Array.isArray(L11_DATA.cars)) return;
  for (const car of L11_DATA.cars) {
    if (!car || !Array.isArray(car.meshes)) continue;
    for (const m of car.meshes) {
      if (Array.isArray(m.v)) for (const v of m.v) v[0] = -v[0];
      if (Array.isArray(m.f)) for (const f of m.f) f.reverse();
    }
  }
  L11_DATA._rh = true;
}

/* 把一节车的 mesh 列表合并为若干 BufferGeometry（按材质分组） */
function l11CarGeos(carIdx) {
  l11EnsureRightHanded();
  if (L11.geoCache[carIdx]) return L11.geoCache[carIdx];
  const car = L11_DATA.cars[carIdx];
  if (!car) return [];
  const groups = new Map();     // key → { pos, nrm, uv, idx }
  for (const m of car.meshes) {
    if (!m.v.length || !m.f.length) continue;
    const isSideWall = l11IsMainSideWall(m);
    const key = JSON.stringify([m.tex, m.col || null, m.alpha == null ? 255 : m.alpha, !!m.dbl]);
    let g = groups.get(key);
    if (!g) groups.set(key, g = { pos: [], nrm: [], uv: [], idx: [] });
    if (isSideWall) {
      l11PushWallWithDoorHoles(g, m);
      continue;
    }
    const base = g.pos.length / 3;
    for (const v of m.v) { g.pos.push(v[0], v[1], v[2]); g.nrm.push(0, 1, 0); }
    /* UV 每顶点 2 个分量（u, v）；openBVE 的 v 向下，靠 flipY=false 对齐 */
    if (m.uv) for (const t of m.uv) g.uv.push(t[0], t[1]);
    else for (let i = 0; i < m.v.length; i++) g.uv.push(0, 0);
    for (const f of m.f) {
      /* 多边形按扇形三角化；openBVE 面法线遵循右手定则（逆时针为正面） */
      for (let i = 1; i + 1 < f.length; i++) g.idx.push(base + f[0], base + f[i], base + f[i + 1]);
    }
  }
  const out = [];
  for (const [key, g] of groups) {
    if (!g.idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setIndex(g.idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    out.push({ geo, mat: l11Mat(key) });
  }
  L11.geoCache[carIdx] = out;
  return out;
}

function l11AddMesh(parent, geo, mat, shell) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false; m.receiveShadow = false;
  m.userData.noMerge = true;
  if (shell) m.userData.carShell = true;
  parent.add(m);
  return m;
}

/* 按「逐四边形」处理侧墙：仅对主上侧墙（zSpan > 10 且 ySpan > 1.5）挖 5 组门洞，
   下部裙板（y=0.80..1.08）与车端斜过渡面（z>11.15）原样保留。 */
function l11PushWallWithDoorHoles(g, m) {
  for (const f of m.f) {
    const idx = f.slice(0, 4);
    if (idx.length < 4) continue;
    const P = idx.map(i => m.v[i]);
    const U = idx.map(i => m.uv && m.uv[i] ? m.uv[i] : [0, 0]);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
    const side = Math.sign(xs[0]) || 1;
    const zA = Math.min(...zs), zB = Math.max(...zs);
    const yLo = Math.min(...ys), yHi = Math.max(...ys);
    if (zB - zA < 10 || yHi - yLo < 1.5) {
      const base = g.pos.length / 3;
      for (let k = 0; k < 4; k++) {
        g.pos.push(P[k][0], P[k][1], P[k][2]);
        g.nrm.push(side, 0, 0);
        g.uv.push(U[k][0], U[k][1]);
      }
      g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      continue;
    }
    const mp = l11QuadMapper(P, U);
    const emit = (za, zb, ya, yb) => {
      if (zb - za < 1e-3 || yb - ya < 1e-3) return;
      const xa = mp.xAt(ya), xb = mp.xAt(yb);
      const ua = mp.uAt(za), ub2 = mp.uAt(zb);
      const va = mp.vAt(ya), vb = mp.vAt(yb);
      const base = g.pos.length / 3;
      g.pos.push(xa, ya, za, xb, yb, za, xb, yb, zb, xa, ya, zb);
      g.nrm.push(side, 0, 0, side, 0, 0, side, 0, 0, side, 0, 0);
      g.uv.push(ua, va, ua, vb, ub2, vb, ub2, va);
      if (side > 0) g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else g.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    const holes = L11_DOOR_Z.map(zc => [zc - L11_DOOR_HALF, zc + L11_DOOR_HALF]).sort((a, b) => a[0] - b[0]);
    const doorBot = L11_DOOR_Y0, doorTop = L11_DOOR_Y0 + L11_DOOR_H;
    let cursor = zA;
    for (const [ha, hb] of holes) {
      if (hb <= zA || ha >= zB) continue;
      const a = Math.max(ha, zA), b = Math.min(hb, zB);
      if (a > cursor) emit(cursor, a, mp.yLow, mp.yHigh);
      if (doorTop < mp.yHigh) emit(a, b, doorTop, mp.yHigh);
      if (doorBot > mp.yLow) emit(a, b, mp.yLow, doorBot);
      cursor = Math.max(cursor, b);
    }
    if (cursor < zB) emit(cursor, zB, mp.yLow, mp.yHigh);
  }
}

/* ---------- 车门几何常量（实测与 doorOffsetsOf(F11/L11) 严格对齐） ---------- */
const L11_DOOR_Z = [-9.30, -4.65, 0, 4.65, 9.30];
const L11_DOOR_W = 1.36;    // 门洞总宽（两扇对开）
const L11_DOOR_HALF = L11_DOOR_W / 2; // 0.68 m：单扇门叶宽 = 门洞一半 = 单扇滑移距离
const L11_DOOR_LEAF = L11_DOOR_HALF;
const L11_DOOR_H = 1.92;    // 门洞高
const L11_DOOR_Y0 = 1.06;   // 门洞下沿（地板面）

/* 在 Train 的一节车组里装配 L11 车体 */
function l11BuildCar(g, i, n) {
  const src = L11_DATA.cars;
  let ci;
  if (n === src.length) ci = i;
  else if (i === 0) ci = 0;
  else if (i === n - 1) ci = src.length - 1;
  else ci = 1 + (i - 1) % (src.length - 2);
  for (const it of l11CarGeos(ci)) l11AddMesh(g, it.geo, it.mat, true);
  return { nose: null, leaves: [], dlights: [], hasInterior: false };
}

function l11WallMapperForSide(car, side) {
  l11EnsureRightHanded();
  const wall = car.meshes.find(m => l11IsMainSideWall(m) && m.v.some(v => Math.sign(v[0]) === side));
  if (!wall) return null;
  for (const f of wall.f) {
    const idx = f.slice(0, 4);
    if (idx.length < 4) continue;
    const P = idx.map(i => wall.v[i]);
    const U = idx.map(i => wall.uv && wall.uv[i] ? wall.uv[i] : [0, 0]);
    const zs = P.map(p => p[2]), ys = P.map(p => p[1]);
    if (Math.max(...zs) - Math.min(...zs) > 10 && Math.max(...ys) - Math.min(...ys) > 1.5) {
      return { tex: wall.tex, mapper: l11QuadMapper(P, U) };
    }
  }
  return { tex: wall.tex, mapper: null };
}

/* 车门：与项目车门系统共用 doorSets 契约。
   单扇宽精确等于 L11_DOOR_HALF（0.68m），UV 按实测侧墙直接采样（不交换 u0/u1 防镜像），
   开门时内缩 2.5cm 滑入侧墙夹层，与 5 门屏蔽门、车厢内饰与上下车窗口一一对应。 */
function l11BuildDoors(train, g, carIdx) {
  const leaves = [];
  const src = L11_DATA.cars;
  const ci = (train && train.carCount === src.length) ? carIdx : Math.min(carIdx, src.length - 1);
  const car = src[ci] || src[0];
  for (const side of [-1, 1]) {
    const wInfo = l11WallMapperForSide(car, side);
    const texName = wInfo && wInfo.tex;
    const mp = wInfo && wInfo.mapper;
    const matKey = 'door|' + (texName || '');
    const mat = L11.mats[matKey] || (L11.mats[matKey] = new THREE.MeshStandardMaterial({
      map: texName ? l11Tex(texName) : null,
      color: texName ? 0xffffff : 0xe8ecee,
      roughness: 0.44, metalness: 0.12, envMapIntensity: 0.85,
      side: THREE.DoubleSide
    }));
    const y0 = L11_DOOR_Y0, y1 = L11_DOOR_Y0 + L11_DOOR_H;
    const xBot = (mp ? mp.xAt(y0) : side * 1.50) - side * 0.025;
    const xTop = (mp ? mp.xAt(y1) : side * 1.417) - side * 0.025;
    const vBot = mp ? mp.vAt(y0) : 0.938;
    const vTop = mp ? mp.vAt(y1) : 0.145;
    /* 同侧同开向的 5 片门叶运动完全一致，合并为单批 BufferGeometry（120 -> 24 网格）且不重复投射阴影 */
    for (const k of [-1, 1]) {
      const pos = [], uv = [], idx = [];
      for (const zc of L11_DOOR_Z) {
        const za = k < 0 ? zc - L11_DOOR_HALF : zc;
        const zb = k < 0 ? zc : zc + L11_DOOR_HALF;
        const ua = mp ? mp.uAt(za) : 0;
        const ub = mp ? mp.uAt(zb) : 1;
        const base = pos.length / 3;
        pos.push(xBot, y0, za, xTop, y1, za, xTop, y1, zb, xBot, y0, zb);
        uv.push(ua, vBot, ua, vTop, ub, vTop, ub, vBot);
        if (side > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.userData.noMerge = true;
      m.position.set(0, 0, 0);
      g.add(m);
      leaves.push({ mesh: m, side, zc: 0, k });
    }
  }
  return { l11Doors: true, leaves, doorSide: train ? train.doorSide : 1 };
}

/* 车门动画：t∈[0,1]，每扇门叶滑移自身宽度（0.68 m）让开整道 1.36 m 门洞 */
function l11UpdateDoorLeaves(set, t, doorSide) {
  if (!set || !set.leaves) return;
  for (const L of set.leaves) {
    const open = L.side === doorSide ? t : 0;
    L.mesh.position.z = L.k * L11_DOOR_HALF * open;
  }
}

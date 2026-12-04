/* ================================================================
   程序化纹理与材质
   ================================================================ */
const TEX_CACHE = new Map();
const MAT = {};

function cv2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function mobileTexScale(scale = 0.5) {
  return (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? scale : 1;
}
function cv2dScaled(w, h, mobileScale = 0.5) {
  const s = mobileTexScale(mobileScale);
  const cw = Math.max(16, Math.round(w * s));
  const ch = Math.max(16, Math.round(h * s));
  const [c, x] = cv2d(cw, ch);
  if (s !== 1) x.scale(cw / w, ch / h);
  return [c, x];
}
function evictRouteCaches(retainRoots = []) {
  const retained = typeof collectRenderResources === 'function' ? collectRenderResources(retainRoots) : new Set();
  const routeTexRe = /^(sign_|twall_|psdcap_|diag_|trsign|trportal2_|trtotem_|trwayfinding_)/;
  const subMaps = new Set();
  if (typeof MAT !== 'undefined' && MAT && MAT._sub && typeof MAT._sub.entries === 'function') subMaps.add(MAT._sub);
  if (typeof MAT_CACHE !== 'undefined' && MAT_CACHE && typeof MAT_CACHE.values === 'function') {
    for (const snap of MAT_CACHE.values()) {
      if (snap && snap._sub && typeof snap._sub.entries === 'function') subMaps.add(snap._sub);
    }
  }
  const candidateTex = new Map();
  for (const [k, tex] of TEX_CACHE.entries()) {
    if (!routeTexRe.test(k) || !tex || retained.has(tex)) continue;
    candidateTex.set(tex, k);
  }
  if (!candidateTex.size) return { matsEvicted: 0, texEvicted: 0 };

  const matRefsCandidate = m => {
    if (!m) return false;
    for (const p of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) {
      if (m[p] && candidateTex.has(m[p])) return true;
    }
    return false;
  };
  let matsEvicted = 0;
  for (const sub of subMaps) {
    for (const [k, mat] of Array.from(sub.entries())) {
      if (!matRefsCandidate(mat)) continue;
      if (retained.has(mat)) {
        for (const p of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) {
          if (mat[p]) candidateTex.delete(mat[p]);
        }
        continue;
      }
      try { mat.dispose(); } catch (e) {}
      sub.delete(k);
      matsEvicted++;
    }
  }
  let texEvicted = 0;
  for (const [tex, k] of candidateTex.entries()) {
    try { tex.dispose(); } catch (e) {}
    const img = tex.image;
    if (img && img.tagName === 'CANVAS') {
      try { img.width = 0; img.height = 0; } catch (e) {}
    }
    TEX_CACHE.delete(k);
    texEvicted++;
  }
  return { matsEvicted, texEvicted };
}
function toTex(canvas, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 4 : 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* ---------------- 程序化法线贴图（建模提升） ----------------
   本项目所有材质原本只有基础色 + 常数粗糙度，normalMap / bumpMap 全为 0，
   这就是画面「像塑料」的根源——表面没有任何微观起伏。

   这里的做法：给一个高度函数 h(x,y)，用中心差分算梯度，直接写出法线贴图的
   RGB。采样时用 RepeatWrapping，与基础色贴图共用 UV（three.js 会按材质里的
   map 的 repeat 自动处理，所以只要两张贴图的 repeat 一致即可对齐）。

   注意：不生成切线属性。three.js 在没有 tangent 时会用屏幕空间导数推 TBN，
   对这种大平面接缝类几何完全够用，省掉每顶点 4 个 float。 */
function texNormalMap(key, W, H, heightFn, strength) {
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const s = strength == null ? 2.0 : strength;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      /* 环绕采样，保证贴图平铺时四边无缝 */
      const hl = heightFn((x - 1 + W) % W, y);
      const hr = heightFn((x + 1) % W, y);
      const hu = heightFn(x, (y - 1 + H) % H);
      const hd = heightFn(x, (y + 1) % H);
      let nx = (hl - hr) * s;
      let ny = (hu - hd) * s;
      let nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * W + x) * 4;
      d[i] = (nx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (nz * inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  /* 法线贴图是数据贴图，不能当 sRGB 颜色处理 */
  tex.colorSpace = THREE.NoColorSpace;
  TEX_CACHE.set(key, tex);
  return tex;
}

/* 程序化粗糙度贴图：把「哪里光滑、哪里粗糙」写成灰度。
   three.js 的 roughnessMap 取 GREEN 通道，灰度写入即可。
   和法线贴图一样必须 NoColorSpace（它是数据贴图，不是颜色）。
   用途：让表面出现「用旧了」的不均匀感 —— 隧道壁有光滑的水痕、
   站台地砖边角被磨亮、道砟整体粗糙但颗粒间有明暗。 */
function texRoughMap(key, W, H, fn) {
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = Math.max(0, Math.min(1, fn(x, y)));
      const g = Math.round(v * 255);
      const i = (y * W + x) * 4;
      d[i] = g; d[i + 1] = g; d[i + 2] = g; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  TEX_CACHE.set(key, tex);
  return tex;
}

/* 确定性哈希噪声：同一个坐标永远得到同一个值，便于平铺 */
function hash2(x, y, seed) {
  let h = x * 374761393 + y * 668265263 + (seed || 0) * 1442695040;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

/* 平滑值噪声：在格点上插值，得到连续的起伏场 */
function valueNoise(x, y, cells, seed) {
  const fx = x / 256 * cells, fy = y / 256 * cells;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, seed), b = hash2(x0 + 1, y0, seed);
  const c2 = hash2(x0, y0 + 1, seed), d2 = hash2(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * sx;
  const bot = c2 + (d2 - c2) * sx;
  return top + (bot - top) * sy;
}

/* 多倍频噪声，模拟混凝土/道砟的粗糙表面 */
function fbm2(x, y, seed, octaves) {
  let v = 0, amp = 0.5, cells = 6;
  const n = octaves || 3;
  for (let i = 0; i < n; i++) {
    v += valueNoise(x, y, cells, seed + i * 17) * amp;
    amp *= 0.5; cells *= 2;
  }
  return v;
}

function noiseFill(ctx, w, h, n, col, aMin, aMax) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const s = Math.random() * 2.2 + 0.4;
    ctx.globalAlpha = aMin + Math.random() * (aMax - aMin);
    ctx.fillStyle = col;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

/* ---------------- 混凝土 ---------------- */
function texConcrete(base = '#6a6d70', dark = 0.1, seams = 0) {
  const key = 'conc' + base + dark + seams;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const [c, x] = cv2d(512, 512);
  x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  // 大块色斑
  for (let i = 0; i < 26; i++) {
    const g = x.createRadialGradient(Math.random() * 512, Math.random() * 512, 4, Math.random() * 512, Math.random() * 512, 60 + Math.random() * 110);
    g.addColorStop(0, `rgba(0,0,0,${0.02 + Math.random() * 0.05})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  }
  noiseFill(x, 512, 512, 5200, '#000', 0.02, 0.07);
  noiseFill(x, 512, 512, 2600, '#fff', 0.015, 0.05);
  // 模板拼缝
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const y = 64 + i * 128;
    x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke();
  }
  if (seams) {
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2.5;
    for (let y = 0; y < 512; y += seams) { x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 1;
    for (let y = 2; y < 512; y += seams) { x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke(); }
  }
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 盾构管片衬砌 ---------------- */
function texTunnelLining() {
  if (TEX_CACHE.has('tlining')) return TEX_CACHE.get('tlining');
  const W = 512, H = 512;
  const [c, x] = cv2d(W, H);
  const rng = mulberry32(4109);
  x.fillStyle = '#53585c'; x.fillRect(0, 0, W, H);
  // 细密混凝土骨料颗粒（去除大面积模糊噪点云）
  for (let i = 0; i < 6400; i++) {
    const shade = rng() > 0.45 ? 'rgba(0,0,0,' : 'rgba(255,255,255,';
    x.fillStyle = shade + (0.02 + rng() * 0.055).toFixed(3) + ')';
    const sz = 1 + rng() * 1.8;
    x.fillRect(rng() * W, rng() * H, sz, sz);
  }
  // 4 环盾构管片：环缝 + 错缝纵缝 + 螺栓手孔
  const rings = 4, ringH = H / rings;
  for (let r = 0; r < rings; r++) {
    const y0 = r * ringH;
    const tone = 82 + ((r * 7) % 3) * 3;
    x.fillStyle = `rgba(${tone},${tone + 4},${tone + 7},0.16)`;
    x.fillRect(0, y0 + 3, W, ringH - 6);
    // 环缝暗槽与高光倒角
    x.fillStyle = 'rgba(14,17,19,0.52)';
    x.fillRect(0, y0, W, 3);
    x.fillStyle = 'rgba(210,220,225,0.10)';
    x.fillRect(0, y0 + 3, W, 1.5);
    // 错缝纵向接缝与两侧沉孔螺栓点位
    const offset = (r % 2) * (W / 6);
    for (let b = 0; b < 3; b++) {
      const bx = (offset + b * (W / 3)) % W;
      x.fillStyle = 'rgba(14,17,19,0.44)';
      x.fillRect(bx, y0 + 3, 2.5, ringH - 4);
      x.fillStyle = 'rgba(205,214,220,0.08)';
      x.fillRect(bx + 2.5, y0 + 3, 1.5, ringH - 4);
      for (const dy of [0.28, 0.72]) {
        for (const dx of [-12, 12]) {
          const hx = (bx + dx + W) % W, hy = y0 + ringH * dy;
          x.fillStyle = 'rgba(18,21,24,0.42)';
          x.fillRect(hx - 2.5, hy - 2.5, 5, 5);
        }
      }
    }
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('tlining', t);
  return t;
}

/* ---------------- 车站穿孔铝板 / 条形格栅吊顶 ---------------- */
function texStationCeiling() {
  if (TEX_CACHE.has('stceil')) return TEX_CACHE.get('stceil');
  const W = 512, H = 512;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#aeb6ba'; x.fillRect(0, 0, W, H);
  const cols = 4, rows = 8;
  const cw = W / cols, rh = H / rows;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const shade = 172 + ((gx + gy * 3) % 3) * 4;
      x.fillStyle = `rgb(${shade},${shade + 4},${shade + 7})`;
      x.fillRect(gx * cw + 2, gy * rh + 2, cw - 4, rh - 4);
      x.fillStyle = 'rgba(255,255,255,0.10)';
      x.fillRect(gx * cw + 2, gy * rh + 2, cw - 4, 2);
      // 细微吸音孔阵列
      x.fillStyle = 'rgba(32,38,42,0.16)';
      for (let py = 10; py < rh - 8; py += 12) {
        for (let px = 10; px < cw - 8; px += 14) {
          x.fillRect(gx * cw + px, gy * rh + py, 2, 2);
        }
      }
    }
  }
  x.strokeStyle = 'rgba(26,32,36,0.34)'; x.lineWidth = 2;
  for (let gx = 0; gx <= cols; gx++) { x.beginPath(); x.moveTo(gx * cw, 0); x.lineTo(gx * cw, H); x.stroke(); }
  for (let gy = 0; gy <= rows; gy++) { x.beginPath(); x.moveTo(0, gy * rh); x.lineTo(W, gy * rh); x.stroke(); }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('stceil', t);
  return t;
}

/* ---------------- 道砟 / 道床 ---------------- */
function texBallast() {
  if (TEX_CACHE.has('ballast')) return TEX_CACHE.get('ballast');
  const [c, x] = cv2d(256, 256);
  x.fillStyle = '#37393b'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const g = 40 + Math.random() * 55;
    x.fillStyle = `rgba(${g},${g + 2},${g + 3},${0.5 + Math.random() * 0.5})`;
    const s = 1 + Math.random() * 3;
    x.beginPath(); x.ellipse(Math.random() * 256, Math.random() * 256, s, s * 0.8, Math.random() * 3, 0, TAU); x.fill();
  }
  noiseFill(x, 256, 256, 1500, '#000', 0.05, 0.18);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('ballast', t);
  return t;
}

/* ---------------- 站台地面 ---------------- */
function texPlatformFloor() {
  if (TEX_CACHE.has('pfloor')) return TEX_CACHE.get('pfloor');
  const [c, x] = cv2d(512, 512);
  x.fillStyle = '#adb4b8'; x.fillRect(0, 0, 512, 512);
  /* 8×8 花岗岩地砖网格，与 256² 法线贴图的 32px 周期（8×8）严格对齐 */
  const tw = 64, th = 64;
  for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 8; gx++) {
    const v = 186 + ((gx * 7 + gy * 13) % 5) * 3 + Math.random() * 8;
    x.fillStyle = `rgb(${v | 0},${(v + 3) | 0},${(v + 6) | 0})`;
    x.fillRect(gx * tw + 1.5, gy * th + 1.5, tw - 3, th - 3);
    // 砖面微弱高光边与斜向抛光光泽
    x.fillStyle = 'rgba(255,255,255,.10)';
    x.fillRect(gx * tw + 2, gy * th + 2, tw - 4, 3);
    x.fillRect(gx * tw + 2, gy * th + 2, 3, th - 4);
    x.fillStyle = 'rgba(0,0,0,.06)';
    x.fillRect(gx * tw + 2, (gy + 1) * th - 4, tw - 4, 2);
  }
  // 花岗岩矿物细斑点
  noiseFill(x, 512, 512, 5500, '#2b3136', 0.025, 0.075);
  noiseFill(x, 512, 512, 4200, '#ffffff', 0.03, 0.08);
  // 砖缝
  x.strokeStyle = 'rgba(42,48,54,.22)'; x.lineWidth = 1.5;
  for (let i = 0; i <= 8; i++) {
    x.beginPath(); x.moveTo(i * tw, 0); x.lineTo(i * tw, 512); x.stroke();
    x.beginPath(); x.moveTo(0, i * th); x.lineTo(512, i * th); x.stroke();
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('pfloor', t);
  return t;
}

/* ---------------- 磨损细节带：站台压边磨亮 ----------------
   站台靠轨道侧的压边石被踩了十几年，会磨出一条抛光亮带，内侧则积灰发暗。
   返回 { map, rough }：颜色贴图给出磨亮/划痕/积灰，粗糙度贴图与之配套
   （磨亮处低、积灰处高），由 MAT.platformEdge 挂到站台压边细节带。
   贴图沿长度方向平铺，v 轴为压边宽度方向。 */
function texPlatformEdgeWear() {
  if (TEX_CACHE.has('pedge')) return TEX_CACHE.get('pedge');
  const W = 512, H = 128;
  const [c, x] = cv2d(W, H);
  const [rc, rx] = cv2d(W, H);
  /* 花岗岩底：靠轨道侧（v 小）略亮，站台内侧（v 大）积灰发暗 */
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#c4c9cb'); g.addColorStop(0.42, '#b4babc');
  g.addColorStop(0.78, '#9ba1a3'); g.addColorStop(1, '#8b9193');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rng = mulberry32(6127);
  /* 沿长度方向连续的抛光磨亮痕 */
  for (let i = 0; i < 90; i++) {
    const y = 24 + rng() * 60;
    x.fillStyle = 'rgba(255,255,255,' + (0.05 + rng() * 0.15).toFixed(3) + ')';
    x.fillRect(rng() * W, y, 30 + rng() * 190, 1 + rng() * 2.2);
  }
  /* 划痕与缺损 */
  for (let i = 0; i < 160; i++) {
    x.strokeStyle = 'rgba(60,66,68,' + (0.06 + rng() * 0.18).toFixed(3) + ')';
    x.lineWidth = 0.8 + rng() * 1.2;
    const px = rng() * W, py = rng() * H;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + 4 + rng() * 26, py + (rng() - 0.5) * 2); x.stroke();
  }
  /* 内侧积灰暗带与尘点 */
  const dg = x.createLinearGradient(0, H * 0.6, 0, H);
  dg.addColorStop(0, 'rgba(44,42,38,0)'); dg.addColorStop(1, 'rgba(40,38,34,.44)');
  x.fillStyle = dg; x.fillRect(0, H * 0.6, W, H * 0.4);
  noiseFill(x, W, H, 900, '#1f1d1a', 0.03, 0.10);
  /* 粗糙度：磨亮带 ~0.24，向内逐渐变涩到 ~0.72，叠加噪声 */
  const img = rx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    const ny = y / H;
    for (let px = 0; px < W; px++) {
      const n = fbm2(px % 256, y % 256, 33, 2);
      const r = 0.24 + ny * ny * 0.48 + n * 0.10;
      const v = Math.round(Math.max(0, Math.min(1, r)) * 255);
      const i = (y * W + px) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
  }
  rx.putImageData(img, 0, 0);
  const out = { map: toTex(c, 1, 1), rough: texRoughFromCanvas(rc) };
  TEX_CACHE.set('pedge', out);
  return out;
}

/* 把已画好的灰度画布直接包装成 NoColorSpace 粗糙度贴图（不重复生成噪声） */
function texRoughFromCanvas(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/* ---------------- 磨损细节带：隧道壁烟熏 ----------------
   隧道拱腰以上被尾气、轮轨电弧和多年补光熏黑，并拖出竖向流痕。
   贴图 v=0 是带下缘（接近混凝土本色，便于与 MAT.tunnel 过渡），
   v=1 是带上缘（最黑）。buildTunnels 的烟熏细节带共用此贴图。 */
function texTunnelSoot() {
  if (TEX_CACHE.has('tsoot')) return TEX_CACHE.get('tsoot');
  const W = 512, H = 128;
  const [c, x] = cv2d(W, H);
  const g = x.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, '#53585c');
  g.addColorStop(0.38, '#44494c');
  g.addColorStop(0.75, '#2b3033');
  g.addColorStop(1, '#181c1e');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rng = mulberry32(8823);
  /* 细竖向流痕：从熏黑的上缘向下拖，逐渐消失 */
  for (let i = 0; i < 65; i++) {
    const px = rng() * W;
    const top = rng() * H * 0.24;
    const len = H * (0.3 + rng() * 0.55);
    const sg = x.createLinearGradient(0, top, 0, top + len);
    sg.addColorStop(0, 'rgba(12,14,15,.34)');
    sg.addColorStop(1, 'rgba(12,14,15,0)');
    x.strokeStyle = sg; x.lineWidth = 0.7 + rng() * 2.0;
    x.beginPath(); x.moveTo(px, top); x.lineTo(px + (rng() - 0.5) * 3, top + len); x.stroke();
  }
  /* 延续管片环缝（每隔 128 px 一条细环缝，消除平滑过渡断层） */
  for (let sx = 0; sx < W; sx += 128) {
    x.fillStyle = 'rgba(10,12,14,0.38)';
    x.fillRect(sx, 0, 2, H);
  }
  noiseFill(x, W, H, 900, '#000', 0.02, 0.08);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('tsoot', t);
  return t;
}

/* ---------------- 磨损细节带：道砟尘迹 ----------------
   车底落灰、刹车粉末与碎石风化后的细粉在道心积成一条灰褐色暗带。
   底层仍是碎石颗粒，只是颗粒对比被粉尘压平，并留有顺线路方向的拖痕。 */
function texBallastDust() {
  if (TEX_CACHE.has('bdust')) return TEX_CACHE.get('bdust');
  const W = 256, H = 256;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#35373a'; x.fillRect(0, 0, W, H);
  const rng = mulberry32(3391);
  for (let i = 0; i < 1800; i++) {
    const g = 46 + rng() * 44;
    x.fillStyle = `rgba(${g},${g - 2},${g - 6},${0.45 + rng() * 0.5})`;
    const s = 1 + rng() * 3;
    x.beginPath(); x.ellipse(rng() * W, rng() * H, s, s * 0.8, rng() * 3, 0, TAU); x.fill();
  }
  /* 顺线路方向（贴图 v 轴）的粉尘拖痕 */
  for (let i = 0; i < 60; i++) {
    const px = rng() * W, py = rng() * H;
    const g2 = x.createLinearGradient(px, py, px + (rng() - 0.5) * 8, py + 40 + rng() * 120);
    g2.addColorStop(0, 'rgba(126,116,96,.22)');
    g2.addColorStop(1, 'rgba(126,116,96,0)');
    x.strokeStyle = g2; x.lineWidth = 2 + rng() * 6;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rng() - 0.5) * 10, py + 40 + rng() * 120); x.stroke();
  }
  /* 褐色积尘斑 */
  for (let i = 0; i < 22; i++) {
    const g3 = x.createRadialGradient(rng() * W, rng() * H, 3, rng() * W, rng() * H, 20 + rng() * 60);
    g3.addColorStop(0, 'rgba(138,127,104,.24)');
    g3.addColorStop(1, 'rgba(138,127,104,0)');
    x.fillStyle = g3; x.fillRect(0, 0, W, H);
  }
  noiseFill(x, W, H, 900, '#000', 0.03, 0.12);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('bdust', t);
  return t;
}

/* ---------------- 盲道 ---------------- */
function texTactile() {
  if (TEX_CACHE.has('tactile')) return TEX_CACHE.get('tactile');
  const [c, x] = cv2d(128, 128);
  x.fillStyle = '#e0ab1b'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = 'rgba(90,62,0,.35)'; x.lineWidth = 3;
  x.strokeRect(1.5, 1.5, 125, 125);
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const cx = 16 + gx * 32, cy = 16 + gy * 32;
    x.fillStyle = 'rgba(0,0,0,.24)';
    x.beginPath(); x.arc(cx + 1.5, cy + 1.5, 8.5, 0, TAU); x.fill();
    x.fillStyle = '#f2c138';
    x.beginPath(); x.arc(cx, cy, 8, 0, TAU); x.fill();
    x.fillStyle = 'rgba(255,250,210,.45)';
    x.beginPath(); x.arc(cx - 2, cy - 2, 4.2, 0, TAU); x.fill();
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('tactile', t);
  return t;
}

/* ---------------- 楼宇立面 ---------------- */
function texBuilding(variant = 0, floors = 16) {
  const key = 'bld' + variant + '_' + floors;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 256, H = 512;
  const [c, x] = cv2d(W, H);
  const [ec, ex] = cv2d(W, H);
  const facades = ['#242a31', '#2c3339', '#1f252b'];
  const base = facades[variant % 3];
  x.fillStyle = base; x.fillRect(0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  // 立面竖向分隔
  x.fillStyle = 'rgba(255,255,255,.035)';
  for (let i = 0; i < 4; i++) x.fillRect(i * 64 + 6, 0, 3, H);
  const cols = 6;
  const rows = floors;
  const cw = W / cols, ch = H / rows;
  const winW = cw * 0.58, winH = ch * 0.56;
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    const px = col * cw + (cw - winW) / 2;
    const py = r * ch + (ch - winH) / 2;
    const lit = Math.random() < (variant === 2 ? 0.42 : 0.3);
    if (lit) {
      const warm = Math.random() < 0.72;
      const g = x.createLinearGradient(px, py, px, py + winH);
      g.addColorStop(0, warm ? '#ffe3ae' : '#dff0ff');
      g.addColorStop(1, warm ? '#c79352' : '#8fb6cc');
      x.fillStyle = g; x.fillRect(px, py, winW, winH);
      ex.fillStyle = warm ? 'rgba(255,214,150,.95)' : 'rgba(200,230,255,.9)';
      ex.fillRect(px, py, winW, winH);
    } else {
      x.fillStyle = 'rgba(9,13,18,.92)'; x.fillRect(px, py, winW, winH);
      x.fillStyle = 'rgba(120,160,190,.08)';
      x.fillRect(px, py, winW, winH * 0.4);
    }
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(px, py + winH, winW, 2);
  }
  // 顶部设备层
  x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, 0, W, 10);
  const t = toTex(c, 1, 1);
  const e = toTex(ec, 1, 1);
  const out = { map: t, emissive: e };
  TEX_CACHE.set(key, out);
  return out;
}

/* ---------------- 车厢侧面涂装 ---------------- */
function doorOffsetsOf(line) {
  const rtm = typeof rtmShanghaiProfile === 'function' ? rtmShanghaiProfile(line) : null;
  if (rtm) return rtm.doors.slice();
  const sp = (typeof lineConsistSpec === 'function' && line) ? lineConsistSpec(line) : null;
  if (sp && sp.apm) return [-3.1, 3.1];                                    // 浦江 APM-Rubber (12.6m, 2 宽门)
  if (sp && sp.carLen <= 19.6) return [-6.5, -2.2, 2.2, 6.5];              // C 型窄体 (19.4m, 4 门)
  if (line && line.model === 'L16') return [-8.125, 0, 8.125];             // 原包16A02 positions/slots同源，保持米制尺寸
  if (line && line.model === 'CRH3A') return [-8.08, 0, 8.08];             // 市域机场线 CRH3A 模型：3 门/侧，门中心 0 / ±8.08（与 51_crh3a.js DOOR_Z 对齐）
  if (sp && sp.carLen >= 24.2) return [-6.8, 6.8];                         // 市域动车 CRHC / 磁浮 (24.5m, 双塞拉门)
  if (line && line.model === 'L11') return [-9.30, -4.65, 0, 4.65, 9.30];  // 11 号线 openBVE 模型：5 门/侧
  if (line && line.doors === 5) return [-9.5, -4.75, 0, 4.75, 9.5];        // 15 号线 sh15 模型：5 门/侧
  return (line && line.doors === 3) ? [-7.6, 0, 7.6] : [-7.6, -2.6, 2.6, 7.6];
}

/* 车窗沿车长的排布（米，相对车厢中心）：只在「门与门之间」的区段里排窗，
   这样窗洞永远不会被门洞吃掉。内外壁共用同一套位置，视线才对得上。 */
const CAR_WIN_W = 1.30, CAR_WIN_GAP = 0.34, CAR_DOOR_HALF = 0.70;
function carWinSlots(doorList, carLen = 22.8) {
  const doors = doorList || [-7.6, -2.6, 2.6, 7.6];
  const HALF = carLen * 0.5;
  const edges = [];
  for (const z of doors) edges.push([z - CAR_DOOR_HALF, z + CAR_DOOR_HALF]);
  /* 车长区段：[起, 止] */
  const gaps = [];
  let cur = -HALF;
  for (const [a, b] of edges) {
    if (a - cur > 1.2) gaps.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (HALF - cur > 1.2) gaps.push([cur, HALF]);
  const out = [];
  for (const [a, b] of gaps) {
    const L = b - a;
    /* 每个区段按 1.3 m 窗 + 0.34 m 间隔尽量均分，两侧留 0.30 m 边距 */
    const usable = L - 0.6;
    let n = Math.max(1, Math.floor((usable + CAR_WIN_GAP) / (CAR_WIN_W + CAR_WIN_GAP)));
    let w = (usable - CAR_WIN_GAP * (n - 1)) / n;
    if (w > 1.5) { n += 1; w = (usable - CAR_WIN_GAP * (n - 1)) / n; }
    if (w < 0.95) { n = Math.max(1, n - 1); w = (usable - CAR_WIN_GAP * (n - 1)) / n; }
    const step = w + CAR_WIN_GAP;
    const x0 = a + (L - (n * w + (n - 1) * CAR_WIN_GAP)) / 2;
    for (let i = 0; i < n; i++) out.push({ z: x0 + w / 2 + i * step, w });
  }
  return out;
}
function texCarSide(color, open = false, mirror = false, lineNo = '02', doorList, color2 = null, carLen = 22.8, stockTag = 'A型车  定员 310') {
  const key = `car_${color}_${color2 || ''}_${open}_${mirror}_${lineNo}_${carLen}_${(doorList || []).join('_')}_${stockTag}`;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 2048, H = 512;
  const halfLen = carLen * 0.5;
  const [c, x] = cv2dScaled(W, H);
  if (mirror) { x.translate(W, 0); x.scale(-1, 1); }
  // 车体
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fbfcfb'); g.addColorStop(0.72, '#eef0ef'); g.addColorStop(1, '#d6d9d8');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 顶部阴影
  x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(0, 0, W, 12);
  // 裙板
  x.fillStyle = '#3c4246'; x.fillRect(0, 448, W, 64);
  x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(0, 448, W, 3);
  // 色带（共线段使用双色）
  x.fillStyle = color; x.fillRect(0, 402, W, 40);
  if (color2) { x.fillStyle = color2; x.fillRect(0, 442, W, 6); }
  x.fillStyle = 'rgba(255,255,255,.28)'; x.fillRect(0, 402, W, 3);
  // 窗带
  x.fillStyle = '#141a1f'; x.fillRect(20, 128, W - 40, 214);
  // 车窗（按门间区段排布，与内壁窗洞同一套位置）
  const zToPx = (z) => ((z + halfLen) / carLen) * W;
  const slots = carWinSlots(doorList, carLen);
  for (const sl of slots) {
    const pw = (sl.w / carLen) * W, px = zToPx(sl.z) - pw / 2;
    const wg = x.createLinearGradient(px, 140, px + pw, 330);
    wg.addColorStop(0, '#2b3d4b'); wg.addColorStop(0.45, '#101820'); wg.addColorStop(1, '#1b2a35');
    x.fillStyle = wg;
    x.beginPath(); x.roundRect(px, 140, pw, 190, 12); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2;
    x.beginPath(); x.roundRect(px, 140, pw, 190, 12); x.stroke();
    x.fillStyle = 'rgba(180,215,235,.10)';
    x.beginPath(); x.moveTo(px + 8, 330); x.lineTo(px + pw * 0.42, 140); x.lineTo(px + pw * 0.66, 140); x.lineTo(px + pw * 0.30, 330); x.closePath(); x.fill();
  }
  // 车门（门洞 1.15m~3.05m 高，按真实车长比例投影至像素宽）
  const doorCenters = doorList || [-7.6, -2.6, 2.6, 7.6];
  const DW = Math.round((1.40 / carLen) * W), DH = 341, DY = 143;
  for (const zc of doorCenters) {
    const px = zToPx(zc);
    x.fillStyle = '#c9cdcc'; x.fillRect(px - DW / 2 - 5, DY - 5, DW + 10, DH + 6);
    if (open) {
      x.fillStyle = '#0a0d0f'; x.fillRect(px - DW / 2, DY, DW, DH);
    } else {
      const dg = x.createLinearGradient(px - DW / 2, 0, px + DW / 2, 0);
      dg.addColorStop(0, '#e8ebea'); dg.addColorStop(.5, '#f4f6f5'); dg.addColorStop(1, '#dfe2e1');
      x.fillStyle = dg; x.fillRect(px - DW / 2, DY, DW, DH);
      x.fillStyle = '#5b6469'; x.fillRect(px - 1.5, DY, 3, DH);
      x.fillStyle = '#16212a';
      x.beginPath(); x.roundRect(px - DW / 2 + 14, DY + 26, DW / 2 - 20, 120, 8); x.fill();
      x.beginPath(); x.roundRect(px + 6, DY + 26, DW / 2 - 20, 120, 8); x.fill();
      x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(px - DW / 2 + 8, DY + 190, DW - 16, 130);
      x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(px - DW / 2 + 10, DY + 172, DW - 20, 4);
    }
    x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 1.5;
    x.strokeRect(px - DW / 2 - 5, DY - 5, DW + 10, DH + 6);
  }
  // 开孔：车窗与门洞（仅玩家列车使用 open 版本）
  if (open) {
    /* destination-out 按「源 alpha」擦除：必须先把 fillStyle 设成不透明纯色。
     否则沿用上一段的半透明色（rgba(0,0,0,.10)）只会擦掉一点点，
     窗洞/门洞的 alpha 仍是 229 > alphaTest 0.45，等于根本没开孔 —— 车厢内看不到窗外就是这个原因。 */
    x.fillStyle = '#000';
    x.globalCompositeOperation = 'destination-out';
    for (const sl of slots) {
      const pw = (sl.w / carLen) * W, px = zToPx(sl.z) - pw / 2;
      x.beginPath(); x.roundRect(px + 2, 142, pw - 4, 186, 10); x.fill();
    }
    for (const zc of doorCenters) {
      const px = zToPx(zc);
      x.beginPath(); x.roundRect(px - DW / 2 + 2, DY + 3, DW - 4, DH - 5, 4); x.fill();
    }
    x.globalCompositeOperation = 'source-over';
  }
  // 编号 / 标识
  x.fillStyle = '#2a3034'; x.font = '600 26px "Microsoft YaHei",sans-serif';
  x.fillText('上海地铁', 1520, 96);
  x.fillStyle = color; x.fillRect(1490, 108, 132, 6);
  x.fillStyle = '#4a5257'; x.font = '500 22px ui-monospace,monospace';
  x.fillText(`SHANGHAI METRO  ·  ${lineNo}A014`, 1460, 140);
  x.fillStyle = '#7a8288'; x.font = '500 20px ui-monospace,monospace';
  x.fillText(stockTag, 150, 476);
  // 车身分色线
  x.strokeStyle = 'rgba(0,0,0,.08)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, 126); x.lineTo(W, 126); x.stroke();
  // 车体下部污渍：轮轨溅泥、裙板积灰与竖向流痕（越靠下越重）
  const gm = x.createLinearGradient(0, 300, 0, H);
  gm.addColorStop(0, 'rgba(56,46,36,0)');
  gm.addColorStop(0.58, 'rgba(56,46,36,.09)');
  gm.addColorStop(1, 'rgba(42,36,30,.32)');
  x.fillStyle = gm; x.fillRect(0, 300, W, H - 300);
  const grng = mulberry32(4471);
  for (let i = 0; i < 260; i++) {
    const px = grng() * W, py = 448 + grng() * 62;
    x.fillStyle = 'rgba(' + (46 + grng() * 26 | 0) + ',' + (40 + grng() * 22 | 0) + ',' + (34 + grng() * 18 | 0) + ',' + (0.08 + grng() * 0.20).toFixed(3) + ')';
    x.beginPath(); x.arc(px, py, 1 + grng() * 3.4, 0, TAU); x.fill();
  }
  for (let i = 0; i < 30; i++) {
    const px = grng() < 0.5 ? 60 + grng() * 420 : 1420 + grng() * 580;
    const y0 = 300 + grng() * 40, y1 = y0 + 60 + grng() * 150;
    const sg = x.createLinearGradient(px, y0, px, y1);
    sg.addColorStop(0, 'rgba(64,58,50,0)');
    sg.addColorStop(1, 'rgba(64,58,50,.22)');
    x.strokeStyle = sg; x.lineWidth = 1.2 + grng() * 2.4;
    x.beginPath(); x.moveTo(px, y0); x.lineTo(px + (grng() - 0.5) * 6, y1); x.stroke();
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 站台立柱搪瓷板 ---------------- */
function texColumnEnamel() {
  if (TEX_CACHE.has('colenamel')) return TEX_CACHE.get('colenamel');
  const W = 256, H = 256;
  const [c, x] = cv2d(W, H);
  /* 米白搪瓷底 + 极细颗粒 */
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f2f4f3'); g.addColorStop(0.55, '#e9eceb'); g.addColorStop(1, '#dfe3e2');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  noiseFill(x, W, H, 2200, '#8b9490', 0.02, 0.05);
  /* 4 条竖向分缝（每块搪瓷板一条） */
  for (let i = 1; i < 4; i++) {
    const px = (i / 4) * W;
    x.fillStyle = 'rgba(120,130,128,.42)';
    x.fillRect(px - 1.5, 0, 3, H);
    x.fillStyle = 'rgba(255,255,255,.55)';
    x.fillRect(px + 1.5, 0, 1.5, H);
  }
  /* 上下收边 */
  x.fillStyle = 'rgba(110,120,118,.35)';
  x.fillRect(0, 0, W, 3);
  x.fillRect(0, H - 3, W, 3);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('colenamel', t);
  return t;
}

/* ---------------- 站名牌 ---------------- */
function texStationSign(station, line, dirTo) {
  const key = 'sign_' + line.id + '_' + station.zh + '_' + (dirTo || '');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const BASE_W = 1536, BASE_H = 384;
  const ms = mobileTexScale(0.5);
  const W = Math.round(1152 * ms), H = Math.round(288 * ms);
  const S = W / BASE_W;                  // 桌面 0.75，移动端 0.375（1/4 内存）
  const [c, x] = cv2d(W, H);
  x.scale(S, S);
  // Keep complete bilingual names inside their existing columns, including long
  // station/destination names. Measure before drawing; maxWidth is a final guard.
  const fitSignText = (text, px, py, maxWidth) => {
    const value = String(text == null ? '' : text);
    const measured = x.measureText(value).width;
    if (measured > maxWidth) {
      x.font = x.font.replace(/([\d.]+)px/, (_, size) => Math.max(1, Math.floor(Number(size) * maxWidth / measured)) + 'px');
    }
    x.fillText(value, px, py, maxWidth);
  };
  const stationTextWidth = (dirTo ? BASE_W - 500 : BASE_W - 40) - 268;
  // 灯箱底板（顶部深灰金属檐 + 柔白灯箱面 + 底部线路色条）
  const bg = x.createLinearGradient(0, 0, 0, BASE_H);
  bg.addColorStop(0, '#f8faf9'); bg.addColorStop(0.88, '#eef1f0'); bg.addColorStop(1, '#dfe4e6');
  x.fillStyle = bg; x.fillRect(0, 0, BASE_W, BASE_H);
  x.fillStyle = '#1c2328'; x.fillRect(0, 0, BASE_W, 18);
  x.fillStyle = line.color; x.fillRect(0, BASE_H - 22, BASE_W, 22);
  if (line.color2) x.fillRect(0, BASE_H - 10, BASE_W, 10);

  // 左侧线路色块与徽标
  x.fillStyle = line.color; x.fillRect(0, 18, 220, BASE_H - 40);
  if (line.color2) { x.fillStyle = line.color2; x.fillRect(110, 18, 110, BASE_H - 40); }
  const isLightLine = ['#fcd600', '#FFD100', '#8cc220', '#8CC63F', '#98d1c0', '#c8b38e', '#cccccc'].includes(line.color);
  x.fillStyle = isLightLine ? '#101619' : '#ffffff';
  x.font = `800 ${line.badge.length > 1 ? 116 : 142}px "Microsoft YaHei",sans-serif`;
  x.textAlign = 'center';
  fitSignText(line.badge, 110, 195, 196);
  x.font = '700 38px "Microsoft YaHei",sans-serif';
  fitSignText(line.name, 110, 272, 196);
  x.font = '600 24px "Segoe UI",sans-serif';
  fitSignText((line.en || ('LINE ' + line.badge)).toUpperCase(), 110, 312, 196);

  // 中部大号站名（中英双语居中对齐）
  x.textAlign = 'left';
  x.fillStyle = '#111619';
  const zhLen = (station.zh || '').length;
  const zhSize = zhLen > 6 ? 92 : zhLen > 4 ? 112 : 132;
  x.font = `800 ${zhSize}px "PingFang SC","Microsoft YaHei",sans-serif`;
  fitSignText(station.zh, 268, 196, stationTextWidth);
  x.fillStyle = '#4a565d';
  x.font = '600 42px "Segoe UI",Helvetica,sans-serif';
  fitSignText((station.en || station.zh).toUpperCase(), 272, 276, stationTextWidth - 4);

  // 右侧开往方向 + 指示箭头
  if (dirTo) {
    x.fillStyle = '#eef2f4';
    x.beginPath(); x.roundRect(BASE_W - 470, 56, 430, 256, 18); x.fill();
    x.strokeStyle = '#cfd6da'; x.lineWidth = 3;
    x.beginPath(); x.roundRect(BASE_W - 470, 56, 430, 256, 18); x.stroke();
    x.fillStyle = '#5c6a72'; x.font = '600 34px "Microsoft YaHei",sans-serif';
    x.textAlign = 'right';
    x.fillText('开往 · TO', BASE_W - 148, 126);
    x.fillStyle = '#151b1f'; x.font = '800 54px "Microsoft YaHei",sans-serif';
    fitSignText(dirTo, BASE_W - 148, 198, 292);
    x.fillStyle = line.color;
    x.beginPath(); x.arc(BASE_W - 92, 184, 38, 0, TAU); x.fill();
    x.fillStyle = isLightLine ? '#101619' : '#ffffff';
    x.font = '800 48px sans-serif'; x.textAlign = 'center';
    x.fillText('→', BASE_W - 92, 201);
  }
  x.strokeStyle = '#333b40'; x.lineWidth = 6; x.strokeRect(3, 3, BASE_W - 6, BASE_H - 6);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 线路图 ---------------- */
function texLineDiagram(line, currentIdx) {
  const key = 'diag_' + line.id;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 2048, H = 320;
  const [c, x] = cv2dScaled(W, H);
  x.fillStyle = '#f4f6f5'; x.fillRect(0, 0, W, H);
  const n = line.stations.length;
  const x0 = 90, x1 = W - 90;
  const y = 150;
  x.strokeStyle = line.color; x.lineWidth = 18; x.lineCap = 'round';
  x.beginPath(); x.moveTo(x0, y); x.lineTo(x1, y); x.stroke();
  if (line.color2) {
    x.strokeStyle = line.color2; x.lineWidth = 6;
    x.beginPath(); x.moveTo(x0, y); x.lineTo(x1, y); x.stroke();
  }
  for (let i = 0; i < n; i++) {
    const px = x0 + (x1 - x0) * (i / (n - 1));
    x.fillStyle = '#fff'; x.beginPath(); x.arc(px, y, 13, 0, TAU); x.fill();
    x.strokeStyle = line.color; x.lineWidth = 7; x.beginPath(); x.arc(px, y, 13, 0, TAU); x.stroke();
    x.save(); x.translate(px, y + 64); x.rotate(-PI / 5.2);
    x.fillStyle = '#2a3236'; x.font = '600 27px "Microsoft YaHei",sans-serif'; x.textAlign = 'left';
    x.fillText(line.stations[i].zh, 0, 0);
    x.fillStyle = '#8c979c'; x.font = '500 17px "Segoe UI",sans-serif';
    x.fillText(line.stations[i].en, 0, 26);
    x.restore();
  }
  x.fillStyle = line.color; x.fillRect(0, 0, 26, H);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 广告 ---------------- */
function texAd(i) {
  const key = 'ad' + i;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 256;
  const [c, x] = cv2d(W, H);
  const pal = [
    ['#12232e', '#2e6f7d', '#9fe8d8'],
    ['#2a1420', '#7b2c46', '#ffb7a8'],
    ['#101a2c', '#2c4b8a', '#a8c8ff'],
    ['#1c2412', '#4c6b25', '#d8f0a0']
  ][i % 4];
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalAlpha = 0.25;
  for (let k = 0; k < 5; k++) {
    x.fillStyle = pal[2];
    x.beginPath(); x.arc(Math.random() * W, Math.random() * H, 30 + Math.random() * 80, 0, TAU); x.fill();
  }
  x.globalAlpha = 1;
  x.fillStyle = '#fff'; x.font = '800 44px "Microsoft YaHei",sans-serif';
  x.fillText(['文明乘车', '安全出行', '低碳生活', '城市脉搏'][i % 4], 34, 118);
  x.fillStyle = pal[2]; x.font = '500 22px "Microsoft YaHei",sans-serif';
  x.fillText(['先下后上 · 有序排队', '请勿倚靠车门', '地铁让城市更美好', '每一程 都值得'][i % 4], 36, 160);
  x.fillStyle = 'rgba(255,255,255,.5)'; x.font = '600 14px ui-monospace,monospace';
  x.fillText('SHANGHAI METRO  ·  PUBLIC SERVICE', 36, 214);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 目的地 LED ---------------- */
function texDestination(line, station, arrow = true) {
  const key = 'dest_' + station.zh + line.id;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  /* 车头目的地屏：从 512×128 提到 768×192。这块是玩家在追车视角、
     站台视角都会看到的文字，原尺寸在 2K 屏上偏糊。 */
  const W = 768, H = 192;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#080a08'; x.fillRect(0, 0, W, H);
  x.fillStyle = line.color; x.fillRect(0, 0, 12, H);
  x.fillStyle = '#ffb733'; x.font = '700 66px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center'; x.fillText(station.zh, W / 2 + 8, 93);
  x.fillStyle = '#ff8a1f'; x.font = '600 36px "Segoe UI",sans-serif';
  x.fillText(station.en.toUpperCase(), W / 2 + 8, 144);
  if (arrow) { x.fillStyle = '#ffb733'; x.font = '700 51px sans-serif'; x.fillText('→', W - 39, 108); }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

function contrastInk(hex) {
  const m = String(hex || '').trim().replace('#', '');
  if (m.length !== 6) return '#08110a';
  const lin = ch => {
    const c = parseInt(ch, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const L = 0.2126 * lin(m.slice(0, 2)) + 0.7152 * lin(m.slice(2, 4)) + 0.0722 * lin(m.slice(4, 6));
  return L > 0.30 ? '#08110a' : '#ffffff';
}

/* ---------------- 天空 ---------------- */
const THEMES = {
  day: {
    top: new THREE.Color('#3f7fc4'), horizon: new THREE.Color('#cfe3f0'), ground: new THREE.Color('#9fb0bb'),
    sun: new THREE.Color('#fff3d6'), sunDir: new THREE.Vector3(-0.45, 0.72, 0.52), sunSize: 0.9993,
    amb: 1.05, hemi: 0.95, sunI: 2.1, fog: '#bcd3e2', fogD: 0.00028,
    bloom: 0.14, exposure: 0.94, windowGlow: 0.06, headlight: 0.35
  },
  dusk: {
    top: new THREE.Color('#101d33'), horizon: new THREE.Color('#e79a63'), ground: new THREE.Color('#4a4a4e'),
    sun: new THREE.Color('#ffb473'), sunDir: new THREE.Vector3(-0.88, 0.10, 0.46), sunSize: 0.9989,
    amb: 0.68, hemi: 0.80, sunI: 1.35, fog: '#6d6a70', fogD: 0.00042,
    bloom: 0.44, exposure: 0.95, windowGlow: 0.85, headlight: 1.0
  },
  night: {
    top: new THREE.Color('#02050d'), horizon: new THREE.Color('#0e1a28'), ground: new THREE.Color('#05080c'),
    sun: new THREE.Color('#a9c4e0'), sunDir: new THREE.Vector3(0.4, 0.6, -0.5), sunSize: 0.9995,
    amb: 0.13, hemi: 0.15, sunI: 0.26, fog: '#05090f', fogD: 0.0005,
    bloom: 0.70, exposure: 1.0, windowGlow: 1.5, headlight: 1.4
  }
};

function createSky(theme) {
  // 球体半径需严格落在移动端 (far=1600) 与桌面端 (far=2900) 远裁剪面以内且关闭深度测试，
  // 防止宽屏视角正前方天空被 camera.far 裁切为大片黑块（fragment 仅依赖 normalize(vDir)，半径 900 与 2200 像素完全一致）
  const geo = new THREE.SphereGeometry(900, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      top: { value: theme.top }, horizon: { value: theme.horizon }, ground: { value: theme.ground },
      sunColor: { value: theme.sun }, sunDir: { value: theme.sunDir.clone().normalize() },
      sunSize: { value: theme.sunSize }
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top, horizon, ground, sunColor; uniform vec3 sunDir; uniform float sunSize;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(horizon, top, pow(clamp(h,0.0,1.0), 0.55));
        col = mix(ground, col, smoothstep(-0.12, 0.02, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(s, 2200.0) * 3.2;
        col += sunColor * pow(s, 22.0) * 0.14;
        float band = exp(-abs(h) * 26.0);
        col += horizon * band * 0.10;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -1000;
  return m;
}


/* ---------------- 车门门扇 ---------------- */
function texDoorLeaf(hollow = false) {
  const key = hollow ? 'doorleaf_hollow' : 'doorleaf';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 256, H = 680;
  const [c, x] = cv2d(W, H);
  // 门板
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#dfe3e2'); g.addColorStop(0.35, '#f4f6f5'); g.addColorStop(1, '#e6e9e8');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 边框
  x.strokeStyle = '#9aa4a8'; x.lineWidth = 8; x.strokeRect(4, 4, W - 8, H - 8);
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2; x.strokeRect(12, 12, W - 24, H - 24);
  // 门玻璃框（玩家车可选透空以便车内外互通视野）
  if (!hollow) {
    const wg = x.createLinearGradient(0, 150, W, 470);
    wg.addColorStop(0, '#22323f'); wg.addColorStop(.4, '#0a1117'); wg.addColorStop(1, '#1a2831');
    x.fillStyle = wg;
    x.beginPath(); x.roundRect(38, 154, W - 76, 306, 10); x.fill();
    x.fillStyle = 'rgba(190,220,240,.09)';
    x.beginPath(); x.moveTo(52, 452); x.lineTo(106, 160); x.lineTo(144, 160); x.lineTo(90, 452); x.closePath(); x.fill();
  }
  x.strokeStyle = '#aeb7bb'; x.lineWidth = 8;
  x.beginPath(); x.roundRect(38, 154, W - 76, 306, 10); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 2;
  x.beginPath(); x.roundRect(45, 161, W - 90, 292, 8); x.stroke();
  // 中部不锈钢腰带
  x.fillStyle = '#c8cfd2'; x.fillRect(16, 486, W - 32, 16);
  x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(16, 486, W - 32, 4);
  x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(16, 500, W - 32, 3);
  // 下部红色警示
  x.fillStyle = '#a8281f'; x.fillRect(46, 556, W - 92, 52);
  x.fillStyle = '#ffe9e5'; x.font = '700 20px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText('请勿倚靠', W / 2, 590);
  x.textAlign = 'left';
  // 橡胶边
  x.fillStyle = '#2a2f33'; x.fillRect(0, 0, 8, H); x.fillRect(W - 8, 0, 8, H);
  x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(0, H - 26, W, 26);
  if (hollow) {
    x.fillStyle = '#000';
    x.globalCompositeOperation = 'destination-out';
    x.beginPath(); x.roundRect(44, 160, W - 88, 294, 8); x.fill();
    x.globalCompositeOperation = 'source-over';
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* 车门内侧面板（带镂空观察窗框、防夹橡胶条与安全提示标识） */
function texDoorInnerLeaf() {
  if (TEX_CACHE.has('doorinner')) return TEX_CACHE.get('doorinner');
  const W = 256, H = 680;
  const [c, x] = cv2d(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#dde2e3'); g.addColorStop(0.6, '#d1d7d9'); g.addColorStop(1, '#bcc3c6');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(0,0,0,.14)'; x.lineWidth = 3; x.strokeRect(10, 10, W - 20, H - 20);
  // 橡胶密封条（防夹手黑边 + 黄色警示细边）
  x.fillStyle = '#24292d'; x.fillRect(0, 0, 10, H); x.fillRect(W - 10, 0, 10, H);
  x.fillStyle = '#d9a41e'; x.fillRect(10, 60, 4, H - 100); x.fillRect(W - 14, 60, 4, H - 100);
  // 窗框铝金属边 + 密封胶圈
  x.strokeStyle = '#9aa3a8'; x.lineWidth = 10;
  x.beginPath(); x.roundRect(38, 154, W - 76, 306, 10); x.stroke();
  x.strokeStyle = '#333b40'; x.lineWidth = 4;
  x.beginPath(); x.roundRect(42, 158, W - 84, 298, 8); x.stroke();
  // 中腰拉丝不锈钢压条与"禁止倚靠"标识牌
  x.fillStyle = '#bfc7ca'; x.fillRect(18, 486, W - 36, 14);
  x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(18, 486, W - 36, 3);
  x.fillStyle = '#9d2922'; x.beginPath(); x.roundRect(38, 536, W - 76, 46, 6); x.fill();
  x.fillStyle = '#fff5f2'; x.font = '700 18px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText('请勿倚靠车门', W / 2, 562);
  x.fillStyle = 'rgba(255,255,255,.82)'; x.font = '600 10px "Segoe UI",sans-serif';
  x.fillText('DO NOT LEAN ON DOOR', W / 2, 576);
  // 底部铝合金护踢板
  x.fillStyle = '#8b9498'; x.fillRect(10, H - 56, W - 20, 56);
  x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(10, H - 56, W - 20, 3);
  // 镂空观察窗（露出站台与窗外）
  x.fillStyle = '#000';
  x.globalCompositeOperation = 'destination-out';
  x.beginPath(); x.roundRect(44, 160, W - 88, 294, 8); x.fill();
  x.globalCompositeOperation = 'source-over';
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('doorinner', t);
  return t;
}


/* ---------------- 车厢内壁（带窗洞与内饰丝印） ---------------- */
function texCarInterior(mirror = false, doorList, lineColor, carLen = 22.8) {
  const key = 'carint' + mirror + (doorList ? doorList.join('_') : '') + (lineColor || '') + '_' + carLen;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 2048, H = 512;
  const halfLen = carLen * 0.5;
  const [c, x] = cv2dScaled(W, H);
  if (mirror) { x.translate(W, 0); x.scale(-1, 1); }
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#dfe4e5'); g.addColorStop(0.52, '#d1d7d8'); g.addColorStop(1, '#bcc3c5');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 模块化内装饰板纵缝与高光
  for (let i = 0; i < 16; i++) {
    const sx = i * 128;
    x.fillStyle = 'rgba(0,0,0,.09)'; x.fillRect(sx, 0, 2, H);
    x.fillStyle = 'rgba(255,255,255,.28)'; x.fillRect(sx + 2, 0, 1.5, H);
  }
  x.fillStyle = 'rgba(255,255,255,.42)'; x.fillRect(0, 0, W, 8);
  // 踢脚板、腰线及线路主题细饰线
  x.fillStyle = '#6c767a'; x.fillRect(0, 434, W, 78);
  x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, 434, W, 4);
  x.fillStyle = '#eceff0'; x.fillRect(0, 344, W, 12);
  x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, 356, W, 3);
  if (lineColor) {
    x.fillStyle = lineColor;
    x.fillRect(0, 347, W, 4);
  }
  const zToPxI = (z) => ((z + halfLen) / carLen) * W;
  const slots = carWinSlots(doorList, carLen);
  // 窗框外圈浅凹槽压边
  for (const sl of slots) {
    const pw = (sl.w / carLen) * W, px = zToPxI(sl.z) - pw / 2;
    x.strokeStyle = '#9ea7aa'; x.lineWidth = 6;
    x.beginPath(); x.roundRect(px - 2, 138, pw + 4, 194, 12); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2;
    x.beginPath(); x.roundRect(px - 5, 135, pw + 10, 200, 14); x.stroke();
  }
  // 门侧安全警示贴与铝压框
  const DW = Math.round((1.40 / carLen) * W), DH = 341, DY = 143;
  for (const zc of (doorList || [-7.6, -2.6, 2.6, 7.6])) {
    const px = zToPxI(zc);
    x.fillStyle = '#b4bdc0'; x.fillRect(px - DW / 2 - 6, DY - 4, DW + 12, DH + 4);
    x.fillStyle = '#252b2f'; x.fillRect(px - DW / 2 - 2, DY - 1, DW + 4, DH + 1);
  }
  // 开窗洞与门洞
  x.fillStyle = '#000';
  x.globalCompositeOperation = 'destination-out';
  for (const sl of slots) {
    const pw = (sl.w / carLen) * W, px = zToPxI(sl.z) - pw / 2;
    x.beginPath(); x.roundRect(px + 1, 142, pw - 2, 186, 10); x.fill();
  }
  for (const zc of (doorList || [-7.6, -2.6, 2.6, 7.6])) {
    const px = zToPxI(zc);
    x.beginPath(); x.roundRect(px - DW / 2 + 2, DY + 3, DW - 4, DH - 5, 4); x.fill();
  }
  x.globalCompositeOperation = 'source-over';
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}


/* ---------------- 换乘指示牌（透明底） ---------------- */
function texTransferSign(st) {
  const key = 'trsign' + st.zh + (st.tr || []).join('');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1024, H = 206;
  const [c, x] = cv2dScaled(W, H);
  x.clearRect(0, 0, W, H);
  // 底板
  x.fillStyle = 'rgba(9,14,18,.94)';
  x.beginPath(); x.roundRect(2, 2, W - 4, H - 4, 14); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 3;
  x.beginPath(); x.roundRect(8, 8, W - 16, H - 16, 11); x.stroke();
  // 左侧换乘图标
  x.fillStyle = '#f2f7fa';
  x.font = '800 62px "Microsoft YaHei",sans-serif';
  x.textAlign = 'left'; x.textBaseline = 'middle';
  x.fillText('换乘', 34, 100);
  x.font = '600 26px "Microsoft YaHei",sans-serif';
  x.fillStyle = '#9fb6c2';
  x.fillText('TRANSFER', 36, 155);
  // 右侧线路徽标
  const list = (st.tr || []).slice(0, 4);
  const bw = 118, gap = 16;
  const totalW = list.length * bw + (list.length - 1) * gap;
  let bx = W - 40 - totalW;
  const COLORS = { '1号线': '#E4002B', '2号线': '#8CC63F', '3号线': '#FFD100', '4号线': '#5A2D82', '6号线': '#D9027D', '7号线': '#F97F00', '8号线': '#0094D8', '9号线': '#71C5E8', '10号线': '#C6AFD4', '11号线': '#7A1F3D', '12号线': '#007B5F', '13号线': '#E999C0', '14号线': '#827A04', '15号线': '#BBA786', '支线': '#9aa4a8' };
  for (const ln of list) {
    const col = COLORS[ln] || '#7c8b93';
    x.fillStyle = col;
    x.beginPath(); x.roundRect(bx, 52, bw, 100, 12); x.fill();
    const label = ln.replace('号线', '');
    x.fillStyle = '#0b1114';
    x.font = label.length > 2 ? '700 36px "Microsoft YaHei",sans-serif' : '800 58px "Microsoft YaHei",sans-serif';
    x.textAlign = 'center';
    x.fillText(label, bx + bw / 2, 104);
    if (ln.indexOf('号线') > 0) {
      x.fillStyle = 'rgba(11,17,20,.72)';
      x.font = '600 20px "Microsoft YaHei",sans-serif';
      x.fillText('号线', bx + bw / 2, 140);
    }
    bx += bw + gap;
  }
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 挡风玻璃雨滴 ---------------- */
function texRainGlass() {
  if (TEX_CACHE.has('rainglass')) return TEX_CACHE.get('rainglass');
  const W = 1024, H = 512;
  const [c, x] = cv2d(W, H);
  x.clearRect(0, 0, W, H);
  const rng = mulberry32(9182);
  // 细小竖椭水珠（使用透明折射感替代加亮大圆点，避免雪花球观感）
  x.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 280; i++) {
    const px = rng() * W, py = rng() * H;
    const rx = 0.7 + rng() * 1.3;
    const ry = rx * (1.7 + rng() * 0.8);
    x.fillStyle = 'rgba(20,38,52,.14)';
    x.beginPath(); x.ellipse(px, py + ry * 0.25, rx, ry, 0, 0, TAU); x.fill();
    x.fillStyle = 'rgba(210,236,252,.28)';
    x.beginPath(); x.ellipse(px - rx * 0.2, py - ry * 0.15, rx * 0.65, ry * 0.72, 0, 0, TAU); x.fill();
  }
  // 细长流下的水痕
  for (let i = 0; i < 95; i++) {
    const px = rng() * W, py = rng() * H;
    const len = 28 + rng() * 135;
    const g = x.createLinearGradient(px, py, px, py + len);
    g.addColorStop(0, 'rgba(205,235,250,.22)');
    g.addColorStop(0.75, 'rgba(185,220,242,.10)');
    g.addColorStop(1, 'rgba(185,220,242,0)');
    x.strokeStyle = g; x.lineWidth = 0.7 + rng() * 0.9;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px, py + len); x.stroke();
  }
  const t = toTex(c, 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  TEX_CACHE.set('rainglass', t);
  return t;
}

/* ---------------- 站台门前地面排队候车标线 ---------------- */
function texQueueDecal(line) {
  const key = 'qdecal_' + (line && line.color || '');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 256;
  const [c, x] = cv2d(W, H);
  x.clearRect(0, 0, W, H);
  // 顶部紧靠安全门黄色警示带
  x.fillStyle = '#f0bc2e';
  x.fillRect(10, 4, W - 20, 18);
  x.fillStyle = '#14181b';
  for (let s = 14; s < W - 20; s += 36) {
    x.beginPath();
    x.moveTo(s, 4); x.lineTo(s + 18, 4);
    x.lineTo(s + 8, 22); x.lineTo(s - 10, 22);
    x.closePath(); x.fill();
  }
  // 中央下车通道（红橙底框 + 双向箭头朝站台内）
  x.fillStyle = 'rgba(205, 52, 42, 0.85)';
  x.beginPath(); x.roundRect(184, 30, 144, 188, 8); x.fill();
  x.strokeStyle = '#ffd8cf'; x.lineWidth = 3;
  x.beginPath(); x.roundRect(188, 34, 136, 180, 6); x.stroke();
  x.fillStyle = '#ffffff';
  x.font = '800 22px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center';
  x.fillText('先下后上', 256, 66);
  x.font = '700 13px "Segoe UI",sans-serif';
  x.fillText('ALIGHT FIRST', 256, 86);
  // 下车大箭头（朝下，即朝站台内侧）
  for (const ax of [226, 286]) {
    x.fillStyle = '#fff5f2';
    x.fillRect(ax - 7, 102, 14, 62);
    x.beginPath();
    x.moveTo(ax - 20, 158); x.lineTo(ax + 20, 158); x.lineTo(ax, 194);
    x.closePath(); x.fill();
  }
  // 两侧排队候车区（绿/黄导流框 + 斜向朝车门箭头）
  for (const side of [-1, 1]) {
    const bx = side < 0 ? 18 : 340;
    x.fillStyle = 'rgba(22, 118, 72, 0.82)';
    x.beginPath(); x.roundRect(bx, 30, 154, 196, 8); x.fill();
    x.strokeStyle = '#f2c138'; x.lineWidth = 4;
    x.beginPath(); x.roundRect(bx + 4, 34, 146, 188, 6); x.stroke();
    const cx = bx + 77;
    x.fillStyle = '#f9d45c';
    x.font = '800 22px "Microsoft YaHei",sans-serif';
    x.fillText('排队候车', cx, 188);
    x.fillStyle = '#d7f5e4';
    x.font = '700 12px "Segoe UI",sans-serif';
    x.fillText('QUEUE HERE', cx, 208);
    // 朝向车门中央的斜箭头
    x.save();
    x.translate(cx, 108);
    x.rotate(side < 0 ? 0.36 : -0.36);
    x.fillStyle = '#ffffff';
    x.fillRect(-8, -24, 16, 62);
    x.beginPath();
    x.moveTo(-24, -18); x.lineTo(24, -18); x.lineTo(0, -54);
    x.closePath(); x.fill();
    x.restore();
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 轨行区侧墙大字站名牌 ---------------- */
function texTrackWallSign(station, line, dirTo) {
  const key = 'twall_' + line.id + '_' + station.zh + '_' + (dirTo || '');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1024, H = 256;
  const [c, x] = cv2dScaled(W, H);
  // 深灰蓝搪瓷底板 + 线路色上下腰线
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#161d22'); g.addColorStop(0.5, '#1d262d'); g.addColorStop(1, '#12181c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = line.color;
  x.fillRect(0, 0, W, 18);
  x.fillRect(0, H - 24, W, 24);
  if (line.color2) x.fillRect(0, H - 10, W, 10);
  x.fillStyle = 'rgba(255,255,255,.16)';
  x.fillRect(0, 20, W, 2);
  x.fillRect(0, H - 27, W, 2);

  // 左侧线路徽章
  const isLight = ['#fcd600', '#FFD100', '#8cc220', '#8CC63F', '#98d1c0', '#c8b38e', '#cccccc'].includes(line.color);
  x.fillStyle = line.color;
  x.beginPath(); x.roundRect(36, 48, 128, 152, 16); x.fill();
  x.fillStyle = isLight ? '#101518' : '#ffffff';
  x.textAlign = 'center';
  x.font = `800 ${line.badge.length > 1 ? 66 : 82}px "Microsoft YaHei",sans-serif`;
  x.fillText(line.badge, 100, 134);
  x.font = '700 24px "Microsoft YaHei",sans-serif';
  x.fillText(line.name, 100, 178);

  // 中央大字站名
  x.textAlign = 'center';
  x.fillStyle = '#f5f8fa';
  const zhLen = (station.zh || '').length;
  const fSize = zhLen > 6 ? 68 : zhLen > 4 ? 84 : 98;
  x.font = `800 ${fSize}px "PingFang SC","Microsoft YaHei",sans-serif`;
  x.fillText(station.zh, 520, 134);
  x.fillStyle = '#9bb0bc';
  x.font = '600 30px "Segoe UI",Helvetica,sans-serif';
  x.fillText((station.en || station.zh).toUpperCase(), 520, 188);

  // 右侧前方到站方向
  if (dirTo) {
    x.textAlign = 'right';
    x.fillStyle = '#90a4b0';
    x.font = '600 24px "Microsoft YaHei",sans-serif';
    x.fillText('下一站 · NEXT', W - 42, 96);
    x.fillStyle = '#ffffff';
    x.font = '700 38px "Microsoft YaHei",sans-serif';
    x.fillText(dirTo + ' →', W - 38, 154);
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 屏蔽门门楣单元贴图（车门号 + 导向条） ---------------- */
function texPsdDoorCap(line, station, dirTo) {
  const key = 'psdcap_' + line.id + '_' + station.zh + '_' + (dirTo || '');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1024, H = 192;
  const [c, x] = cv2dScaled(W, H);
  // 浅灰白铝塑门楣底面
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#eef1f2'); g.addColorStop(0.82, '#e2e7e9'); g.addColorStop(1, '#cfd6d9');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 顶部深灰压条 + 底部线路色带
  x.fillStyle = '#22282d'; x.fillRect(0, 0, W, 18);
  x.fillStyle = line.color; x.fillRect(0, H - 30, W, 30);
  if (line.color2) x.fillRect(0, H - 12, W, 12);
  // 左侧本站名与线路标
  const isLight = ['#fcd600', '#FFD100', '#8cc220', '#8CC63F', '#98d1c0', '#c8b38e', '#cccccc'].includes(line.color);
  x.fillStyle = line.color;
  x.beginPath(); x.roundRect(24, 34, 86, 86, 12); x.fill();
  x.fillStyle = isLight ? '#101619' : '#ffffff';
  x.textAlign = 'center';
  x.font = '800 48px "Microsoft YaHei",sans-serif';
  x.fillText(line.badge, 67, 92);
  x.textAlign = 'left';
  x.fillStyle = '#182024';
  x.font = '800 46px "Microsoft YaHei",sans-serif';
  x.fillText(station.zh, 128, 84);
  x.fillStyle = '#5a6870';
  x.font = '600 22px "Segoe UI",sans-serif';
  x.fillText((station.en || station.zh).toUpperCase(), 130, 116);
  // 中部安全提示
  x.textAlign = 'center';
  x.fillStyle = '#283238';
  x.font = '700 28px "Microsoft YaHei",sans-serif';
  x.fillText('安全门自动开启 · 请勿倚靠 · 先下后上', 556, 78);
  x.fillStyle = '#68767e';
  x.font = '600 18px "Segoe UI",sans-serif';
  x.fillText('AUTOMATIC PLATFORM DOORS · DO NOT LEAN · ALIGHT FIRST', 556, 110);
  // 右侧开往方向胶囊标
  if (dirTo) {
    x.fillStyle = '#1d252a';
    x.beginPath(); x.roundRect(W - 246, 36, 222, 84, 14); x.fill();
    x.fillStyle = '#9bb0bc';
    x.font = '600 18px "Microsoft YaHei",sans-serif';
    x.textAlign = 'left';
    x.fillText('开往 TO', W - 226, 64);
    x.fillStyle = '#ffffff';
    x.font = '800 30px "Microsoft YaHei",sans-serif';
    x.fillText(dirTo + ' →', W - 226, 102);
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 无障碍电梯与站厅导向灯箱 ---------------- */
function texElevatorSign(isConcourse = false) {
  const key = isConcourse ? 'esc_sign_conc' : 'elev_sign_acc';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 128;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#0e171d'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#3b4c56'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
  x.fillStyle = isConcourse ? '#0e6b3a' : '#145da0';
  x.beginPath(); x.roundRect(14, 14, 100, 100, 12); x.fill();
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.font = '800 54px "Microsoft YaHei",sans-serif';
  x.fillText(isConcourse ? '↑' : '♿', 64, 82);
  x.textAlign = 'left';
  x.fillStyle = '#f0f6fa';
  x.font = '800 42px "Microsoft YaHei",sans-serif';
  x.fillText(isConcourse ? '站厅 · 出入口' : '无障碍电梯', 134, 62);
  x.fillStyle = '#8fa6b5';
  x.font = '600 22px "Segoe UI",sans-serif';
  x.fillText(isConcourse ? 'CONCOURSE & EXITS' : 'ACCESSIBLE LIFT · TO CONCOURSE', 136, 98);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 车厢防滑地胶与门区警戒线 ---------------- */
function texCarFloor(lineObj, isLead = false) {
  const dl = doorOffsetsOf(lineObj);
  const sp = (typeof lineConsistSpec === 'function' && lineObj) ? lineConsistSpec(lineObj) : { carLen: 22.8, goa4: false };
  const halfLen = sp.carLen * 0.5;
  const z0 = -(halfLen - 0.25), z1 = (isLead && !sp.goa4) ? (halfLen - 4.55) : (halfLen - 0.25);
  const key = `carfloor_${dl.join('_')}_${sp.carLen}_${sp.goa4 ? 1 : 0}_${isLead ? 'L' : 'M'}`;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 256, H = 1024;
  const [c, x] = cv2dScaled(W, H);
  // 双拼防滑地胶：两侧座椅区深铁灰、中央过道略浅石英灰
  x.fillStyle = '#3f4549'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#535a5f'; x.fillRect(48, 0, W - 96, H);
  x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(48, 0, 3, H); x.fillRect(W - 51, 0, 3, H);
  // 细石英防滑颗粒
  const rng = mulberry32(3104);
  for (let i = 0; i < 1600; i++) {
    const px = rng() * W, py = rng() * H;
    x.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.085)';
    x.fillRect(px, py, 1.5, 1.5);
  }
  // 拼接暗缝
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2;
  for (let r = 1; r < 10; r++) {
    const py = (r / 10) * H;
    x.beginPath(); x.moveTo(0, py); x.lineTo(W, py); x.stroke();
  }
  // 门区半弧黄色警示区域 + 车门防滑踩线
  const len = z1 - z0;
  for (const dz of dl) {
    if (dz < z0 + 0.3 || dz > z1 - 0.3) continue;
    const py = ((dz - z0) / len) * H;
    const halfPx = (0.72 / len) * H;
    for (const side of [-1, 1]) {
      const cx = side < 0 ? 0 : W;
      x.save();
      x.beginPath();
      x.arc(cx, py, 56, side < 0 ? -PI / 2 : PI / 2, side < 0 ? PI / 2 : 3 * PI / 2);
      x.strokeStyle = '#d4a017'; x.lineWidth = 4;
      x.stroke();
      x.restore();
      const bx = side < 0 ? 0 : W - 14;
      x.fillStyle = '#e0ab1c'; x.fillRect(bx, py - halfPx, 14, halfPx * 2);
      x.fillStyle = '#1b1f22';
      for (let sy = -halfPx + 4; sy < halfPx - 4; sy += 12) x.fillRect(bx + 2, py + sy, 10, 5);
    }
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 车门上方动态路线图 LCD 屏 ---------------- */
function texCarDoorLcd(lineObj) {
  const cur = lineObj || { id: '1', name: '1号线', badge: '1', color: '#E4002B', stations: [] };
  const key = 'car_lcd_' + cur.id + '_' + (cur.stations ? cur.stations.length : 0);
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1024, H = 192;
  const [c, x] = cv2dScaled(W, H);
  // 屏底（暗青蓝科技底+顶部信息栏）
  x.fillStyle = '#0e161d'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#15222d'; x.fillRect(0, 0, W, 48);
  x.fillStyle = cur.color || '#E4002B'; x.fillRect(0, 44, W, 4);
  // 左侧线路徽标
  x.fillStyle = cur.color || '#E4002B';
  x.beginPath(); x.roundRect(14, 7, 54, 32, 6); x.fill();
  const isLight = ['#fcd600', '#FFD100', '#8cc220', '#8CC63F', '#98d1c0', '#c8b38e', '#cccccc'].includes(cur.color);
  x.fillStyle = isLight ? '#101518' : '#ffffff';
  x.font = '800 20px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText(cur.badge || cur.id || '1', 41, 30);
  x.textAlign = 'left';
  x.fillStyle = '#e7f0f5'; x.font = '700 21px "Microsoft YaHei",sans-serif';
  x.fillText(`${cur.name || '1号线'}  动态路线图`, 82, 30);
  x.fillStyle = '#7ec8f0'; x.font = '600 17px "Segoe UI",sans-serif';
  x.textAlign = 'right';
  x.fillText('NEXT STATION · 开门侧 DOOR OPEN', W - 20, 30);
  // 路线站点折线胶囊
  const rawSt = (cur.stations || []).slice(0, 9);
  const names = rawSt.length >= 2
    ? rawSt.map(s => (typeof s === 'string' ? s : (s.zh || '')))
    : ['起点站', '换乘枢纽', '人民广场', '徐家汇', '上海南站', '终点站'];
  const n = names.length;
  const x0 = 56, x1 = W - 56, yLine = 104;
  x.strokeStyle = cur.color || '#E4002B'; x.lineWidth = 9;
  x.beginPath(); x.moveTo(x0, yLine); x.lineTo(x1, yLine); x.stroke();
  for (let i = 0; i < n; i++) {
    const px = x0 + (i / Math.max(1, n - 1)) * (x1 - x0);
    x.fillStyle = i === 1 ? '#6ef2a8' : '#ffffff';
    x.beginPath(); x.arc(px, yLine, i === 1 ? 11 : 8, 0, TAU); x.fill();
    x.strokeStyle = i === 1 ? '#113a24' : (cur.color || '#E4002B'); x.lineWidth = 3;
    x.stroke();
    x.fillStyle = i === 1 ? '#8ff7c0' : '#d8e3ea';
    x.font = (i === 1 ? '700 ' : '500 ') + '17px "Microsoft YaHei",sans-serif';
    x.textAlign = 'center';
    const label = names[i].length > 5 ? names[i].slice(0, 5) : names[i];
    x.fillText(label, px, 146 + (i % 2) * 20);
  }
  x.textAlign = 'left';
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 车端贯通道上方 LED 滚屏 ---------------- */
function texCarEndLed(lineObj) {
  const cur = lineObj || { name: '1号线', color: '#E4002B' };
  const key = 'car_end_led_' + (cur.name || '1');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 96;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#070b0d'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#2b3438'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
  x.fillStyle = '#ffb347'; x.font = '700 28px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText(`欢迎乘坐 ${cur.name || '上海地铁'}`, W / 2, 42);
  x.fillStyle = '#6fe3a2'; x.font = '600 18px "Microsoft YaHei",sans-serif';
  x.fillText('请给有需要的乘客让座  WELCOME', W / 2, 74);
  x.textAlign = 'left';
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 顶棚中央空调散流微孔格栅 ---------------- */
function texCarAcGrille() {
  if (TEX_CACHE.has('car_ac_grille')) return TEX_CACHE.get('car_ac_grille');
  const W = 128, H = 256;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#e4e9ec'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#5c666c';
  for (let yy = 5; yy < H; yy += 8) {
    x.fillRect(10, yy, W - 20, 3);
  }
  x.fillStyle = 'rgba(255,255,255,.35)';
  x.fillRect(2, 0, 5, H); x.fillRect(W - 7, 0, 5, H);
  const t = toTex(c, 1, 8);
  TEX_CACHE.set('car_ac_grille', t);
  return t;
}

/* ---------------- 座椅端头钢化玻璃挡风屏磨砂丝印 ---------------- */
function texWindscreenFrost(lineObj) {
  const col = (lineObj && lineObj.color) || '#E4002B';
  const key = 'car_windscreen_' + col;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 128, H = 256;
  const [c, x] = cv2d(W, H);
  x.clearRect(0, 0, W, H);
  x.fillStyle = 'rgba(188,224,236,.10)'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(236,246,250,.55)'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
  // 中部磨砂安全防撞横带 + 线路色细条
  x.fillStyle = 'rgba(240,248,252,.78)';
  x.fillRect(6, 108, W - 12, 20);
  x.fillStyle = col;
  x.fillRect(6, 116, W - 12, 4);
  x.fillStyle = 'rgba(240,248,252,.52)';
  x.fillRect(6, 136, W - 12, 7);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

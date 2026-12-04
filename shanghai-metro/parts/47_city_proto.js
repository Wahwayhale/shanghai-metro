/* =====================================================================
   建筑原型库（P5-1 / v2.0）
   ---------------------------------------------------------------------
   每个原型是一份**合并好的几何**（几种基础体拼成），运行时按原型分组用
   InstancedMesh 绘制。8 种原型 = 8 个 draw call，这是城市能加入而不拖垮
   帧率的前提（当前总 draw call 975，瓶颈在 CPU）。

   坐标系约定：原型立在原点，底面 y=0，朝向 +z。
   几何按**参考尺寸**建（ref），实例用 (w/ref.w, h/ref.h, d/ref.d) 缩放。
   非等比缩放会让细节轻微变形，但在城市尺度下看不出来，换来的是
   一套几何能吃下任意长宽高组合。
   ===================================================================== */

/* 合并工具：把若干已 translate 的几何合成一个 */
function protoMerge(parts) {
  if (typeof BufferGeometryUtils === 'undefined' || !BufferGeometryUtils.mergeGeometries) {
    /* 兜底：合并不可用时返回第一个（不会崩，只是少了细节） */
    return parts[0];
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  return merged || parts[0];
}

/* 一个盒子，中心落在 (x, y, z) */
function protoBox(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* ---------------- 8 种原型 ---------------- */

const CITY_PROTO_DEF = {
  /* 板楼：住宅主力。主体 + 女儿墙 + 屋顶电梯机房 */
  slab: () => ({
    ref: { w: 32, h: 58, d: 13 },
    geo: protoMerge([
      protoBox(32, 56, 13, 0, 28, 0),
      protoBox(32.8, 1.4, 13.8, 0, 56.7, 0),      // 女儿墙
      protoBox(6, 3.2, 6, -8, 58.2, 0)            // 电梯机房
    ])
  }),

  /* 矩形塔楼：商务区主力 */
  tower: () => ({
    ref: { w: 28, h: 108, d: 28 },
    geo: protoMerge([
      protoBox(28, 104, 28, 0, 52, 0),
      protoBox(29, 1.6, 29, 0, 105, 0),
      protoBox(9, 4.5, 9, 0, 108, 0)              // 屋顶机房
    ])
  }),

  /* 退台塔楼：核心商务区地标式体量，三段收分 + 顶冠 */
  towerSetback: () => ({
    ref: { w: 36, h: 178, d: 36 },
    geo: protoMerge([
      protoBox(36, 96, 36, 0, 48, 0),
      protoBox(30, 52, 30, 0, 122, 0),
      protoBox(23, 32, 23, 0, 164, 0),
      protoBox(25, 2.2, 25, 0, 97.5, 0),          // 第一段收分线脚
      protoBox(19, 1.8, 19, 0, 148.5, 0),         // 第二段线脚
      protoBox(11, 9, 11, 0, 182, 0)              // 顶冠
    ])
  }),

  /* 裙房 + 塔楼：商场上盖综合体 */
  podium: () => ({
    ref: { w: 52, h: 96, d: 44 },
    geo: protoMerge([
      protoBox(52, 20, 44, 0, 10, 0),             // 裙房
      protoBox(53, 1.2, 45, 0, 20.6, 0),
      protoBox(26, 72, 24, 0, 56, 0),             // 塔楼
      protoBox(27, 1.4, 25, 0, 92.5, 0),
      protoBox(8, 3.5, 8, 0, 95, 0)
    ])
  }),

  /* 低层洋房：衡复风貌区。主体 + 简单坡顶 + 烟囱 */
  villa: () => ({
    ref: { w: 16, h: 15, d: 13 },
    geo: protoMerge([
      protoBox(16, 11, 13, 0, 5.5, 0),
      protoBox(14, 3.4, 11, 0, 12.7, 0),          // 坡顶近似（收窄一段）
      protoBox(11, 1.6, 9, 0, 14.8, 0),
      protoBox(1.2, 2.4, 1.2, 4, 12, 2)           // 烟囱
    ])
  }),

  /* 老式里弄：三开间连排，山墙分隔 */
  lane: () => ({
    ref: { w: 27, h: 13, d: 11 },
    geo: protoMerge([
      protoBox(8.4, 12, 11, -9.2, 6, 0),
      protoBox(8.4, 12, 11, 0, 6, 0),
      protoBox(8.4, 12, 11, 9.2, 6, 0),
      protoBox(27.6, 1.2, 11.6, 0, 12.6, 0),      // 统一檐口
      protoBox(27.6, 0.8, 11.2, 0, 0.4, 0)        // 台基
    ])
  }),

  /* 大跨厂房：锯齿屋顶 + 高侧窗带 */
  factory: () => ({
    ref: { w: 62, h: 18, d: 32 },
    geo: protoMerge([
      protoBox(62, 14, 32, 0, 7, 0),
      protoBox(20, 3.2, 33, -20, 15.6, 0),        // 锯齿顶（三段坡）
      protoBox(20, 3.2, 33, 0, 15.6, 0),
      protoBox(20, 3.2, 33, 20, 15.6, 0),
      protoBox(63, 1.0, 33, 0, 14.2, 0)
    ])
  }),

  /* 外滩历史建筑：厚重的石砌体量 + 檐口 + 中部塔冠 */
  heritage: () => ({
    ref: { w: 34, h: 42, d: 26 },
    geo: protoMerge([
      protoBox(34, 32, 26, 0, 16, 0),
      protoBox(35.2, 2.4, 27.2, 0, 33.2, 0),      // 檐口
      protoBox(24, 6, 20, 0, 37.5, 0),            // 退台
      protoBox(18, 4, 16, 0, 41, 0),
      protoBox(2.4, 3.6, 24, 0, 0, 13.2)          // 门廊柱列（前脸）
    ])
  }),

  /* 筒仓 / 冷却塔：工业带点缀 */
  silo: () => ({
    ref: { w: 14, h: 34, d: 14 },
    geo: protoMerge([
      (() => { const g = new THREE.CylinderGeometry(6.4, 7.2, 32, 14); g.translate(0, 16, 0); return g; })(),
      (() => { const g = new THREE.CylinderGeometry(7.4, 7.4, 2, 14); g.translate(0, 33, 0); return g; })()
    ])
  })
};

const CITY_PROTO_CACHE = new Map();

/* 取原型（懒构造 + 缓存）。返回 { name, ref, geo } */
function cityProto(name) {
  const key = CITY_PROTO_DEF[name] ? name : 'slab';
  if (CITY_PROTO_CACHE.has(key)) return CITY_PROTO_CACHE.get(key);
  const built = CITY_PROTO_DEF[key]();
  const out = { name: key, ref: built.ref, geo: built.geo };
  CITY_PROTO_CACHE.set(key, out);
  return out;
}

/* 远景 LOD：只保留一个盒子（12 三角面）。
   原型本体 36–112 三角面，远景下这些细节完全看不见，但乘上几千栋就是
   十几万面。换成盒子几何后，同一批实例的三角面降到 1/4 ~ 1/8。 */
const CITY_FAR_GEO_CACHE = new Map();
function cityProtoFar(name) {
  const p = cityProto(name);
  if (CITY_FAR_GEO_CACHE.has(p.name)) return CITY_FAR_GEO_CACHE.get(p.name);
  const g = new THREE.BoxGeometry(p.ref.w, p.ref.h, p.ref.d);
  g.translate(0, p.ref.h / 2, 0);
  CITY_FAR_GEO_CACHE.set(p.name, g);
  return g;
}

/* ---------------- 分块 + LOD 的城市实例化 ----------------
   为什么要分块：
   全局一个 InstancedMesh 时，`frustumCulled=false` —— 相机背后的建筑
   也会被提交。分块后每个块是一个独立 mesh，`frustumCulled=true`，
   three.js 会把不在视锥内的块**连 draw call 一起跳过**。
   实测 1 号线城市约 1568 栋 / 8.6 万面，占全场景 200 万面的 4%，
   所以省面本身收益不大；真正的收益是「相机背后的块完全不提交」。

   块大小 1200 m：太小会让 draw call 变多（CPU 是当前瓶颈），
   太大又失去了视锥剔除的粒度。1200 m 在一条 30 km 线路上约 25 个块。
   --------------------------------------------------------------------- */
const CITY_CHUNK = 1200;         // 分块边长（米）
const CITY_LOD_DIST = 750;       // 超过这个距离改用远景盒子
const CITY_VISIBLE_DIST = 2500;  // 超过这个距离整块隐藏（配合 FogExp2 雾化裁切）

let cityChunks = [];             // [{ cx, cz, near: [mesh], far: [mesh], x, z }]
let cityMatRef = null;

function cityChunkNormGeo(src) {
  const g2 = src.clone();
  for (const k of Object.keys(g2.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g2.deleteAttribute(k);
  }
  if (!g2.attributes.normal) g2.computeVertexNormals();
  if (!g2.attributes.uv) {
    const n = g2.attributes.position.count;
    g2.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  }
  return g2;
}

function cityVertexMat(baseMat) {
  if (!baseMat) return baseMat;
  const key = 'vmat|city';
  let m = CITY_PROTO_CACHE.get(key);
  if (!m) {
    m = baseMat.clone();
    m.vertexColors = true;
    CITY_PROTO_CACHE.set(key, m);
  }
  if (m.color && baseMat.color) m.color.copy(baseMat.color);
  if (m.emissive && baseMat.emissive) m.emissive.copy(baseMat.emissive);
  m.emissiveIntensity = baseMat.emissiveIntensity;
  m.map = baseMat.map || null;
  m.emissiveMap = baseMat.emissiveMap || null;
  m.roughness = baseMat.roughness;
  m.metalness = baseMat.metalness;
  m.envMapIntensity = baseMat.envMapIntensity;
  m.needsUpdate = true;
  return m;
}

function buildCityChunked(group, items, material) {
  cityChunks = [];
  cityMatRef = material;
  if (!items || !items.length) return { chunks: 0, meshes: 0 };

  /* 按空间分块归类：每块合并为 1 个近景静态网格 + 1 个远景合并实例化网格，
     将每块 draw call 从 16 个降至 2 个，同时补全 boundingSphere 恢复硬件视锥剔除。 */
  const buckets = new Map();
  for (const it of items) {
    const kx = Math.floor(it.x / CITY_CHUNK);
    const kz = Math.floor(it.z / CITY_CHUNK);
    const key = kx + ',' + kz;
    let ch = buckets.get(key);
    if (!ch) {
      ch = { kx, kz, items: [], byProto: new Map() };
      buckets.set(key, ch);
    }
    const pk = CITY_PROTO_DEF[it.proto] ? it.proto : 'slab';
    ch.items.push({ ...it, protoKey: pk });
    if (!ch.byProto.has(pk)) ch.byProto.set(pk, []);
    ch.byProto.get(pk).push(it);
  }

  let farBoxGeo = CITY_FAR_GEO_CACHE.get('far_unit_box');
  if (!farBoxGeo && typeof THREE !== 'undefined') {
    farBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    farBoxGeo.translate(0, 0.5, 0);
    CITY_FAR_GEO_CACHE.set('far_unit_box', farBoxGeo);
  }

  const d = new THREE.Object3D();
  const col = new THREE.Color();
  const nearVertexMat = cityVertexMat(material);
  let meshCount = 0;

  const makeFallbackInst = (protoName, arr, far) => {
    const proto = cityProto(protoName);
    const geo = far ? cityProtoFar(protoName) : proto.geo;
    const im = new THREE.InstancedMesh(geo, material, arr.length);
    im.frustumCulled = true;
    arr.forEach((it, i) => {
      d.position.set(it.x, it.y || 0, it.z);
      d.rotation.set(0, it.rot || 0, 0);
      d.scale.set(
        Math.max(0.05, it.w / proto.ref.w),
        Math.max(0.05, it.h / proto.ref.h),
        Math.max(0.05, it.d / proto.ref.d)
      );
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      const t = it.tint == null ? 1 : it.tint;
      col.setRGB(t, t, t * (0.97 + (it.warmth || 0) * 0.06));
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = false;
    im.receiveShadow = false;
    im.visible = false;
    group.add(im);
    meshCount++;
    return im;
  };

  for (const [, ch] of buckets) {
    const near = [], far = [];
    // 近景：整块全部原型带顶点色合并为单个静态 Mesh（每块仅 1 个 draw call）
    let nearMerged = null;
    if (typeof BufferGeometryUtils !== 'undefined' && BufferGeometryUtils.mergeGeometries && ch.items.length > 0) {
      const geos = [];
      let wantIdx = false;
      for (const it of ch.items) {
        const proto = cityProto(it.protoKey);
        if (proto.geo && proto.geo.index) wantIdx = true;
      }
      for (const it of ch.items) {
        const proto = cityProto(it.protoKey);
        const g2 = cityChunkNormGeo(proto.geo);
        if (wantIdx && !g2.index && g2.attributes.position) {
          const n = g2.attributes.position.count;
          const idxArr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
          for (let k = 0; k < n; k++) idxArr[k] = k;
          g2.setIndex(new THREE.BufferAttribute(idxArr, 1));
        }
        d.position.set(it.x, it.y || 0, it.z);
        d.rotation.set(0, it.rot || 0, 0);
        d.scale.set(
          Math.max(0.05, it.w / proto.ref.w),
          Math.max(0.05, it.h / proto.ref.h),
          Math.max(0.05, it.d / proto.ref.d)
        );
        d.updateMatrix();
        g2.applyMatrix4(d.matrix);
        const vCnt = g2.attributes.position.count;
        const cArr = new Float32Array(vCnt * 3);
        const t = it.tint == null ? 1 : it.tint;
        const b = t * (0.97 + (it.warmth || 0) * 0.06);
        for (let k = 0; k < vCnt; k++) { cArr[k * 3] = t; cArr[k * 3 + 1] = t; cArr[k * 3 + 2] = b; }
        g2.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
        geos.push(g2);
      }
      try { nearMerged = BufferGeometryUtils.mergeGeometries(geos, false); } catch (_) { nearMerged = null; }
      geos.forEach(g2 => g2.dispose());
    }
    if (nearMerged) {
      nearMerged.computeBoundingSphere();
      const nm = new THREE.Mesh(nearMerged, nearVertexMat);
      nm.frustumCulled = true;
      nm.castShadow = false;
      nm.receiveShadow = false;
      nm.matrixAutoUpdate = false;
      nm.visible = false;
      group.add(nm);
      near.push(nm);
      meshCount++;
    } else {
      for (const [pk, arr] of ch.byProto) near.push(makeFallbackInst(pk, arr, false));
    }

    // 远景：单盒体覆盖整块所有楼宇（每块仅 1 个 InstancedMesh）
    if (farBoxGeo && ch.items.length) {
      const fim = new THREE.InstancedMesh(farBoxGeo, material, ch.items.length);
      fim.frustumCulled = true;
      ch.items.forEach((it, i) => {
        d.position.set(it.x, it.y || 0, it.z);
        d.rotation.set(0, it.rot || 0, 0);
        d.scale.set(Math.max(1, it.w), Math.max(1, it.h), Math.max(1, it.d));
        d.updateMatrix();
        fim.setMatrixAt(i, d.matrix);
        const t = it.tint == null ? 1 : it.tint;
        col.setRGB(t, t, t * (0.97 + (it.warmth || 0) * 0.06));
        fim.setColorAt(i, col);
      });
      fim.instanceMatrix.needsUpdate = true;
      if (fim.instanceColor) fim.instanceColor.needsUpdate = true;
      fim.computeBoundingSphere();
      fim.castShadow = false;
      fim.receiveShadow = false;
      fim.visible = false;
      group.add(fim);
      far.push(fim);
      meshCount++;
    } else {
      for (const [pk, arr] of ch.byProto) far.push(makeFallbackInst(pk, arr, true));
    }

    /* 块中心用于距离判定 */
    let sx = 0, sz = 0;
    const n = ch.items.length;
    for (const it of ch.items) { sx += it.x; sz += it.z; }
    cityChunks.push({ near, far, x: sx / n, z: sz / n });
  }

  return { chunks: cityChunks.length, meshes: meshCount };
}

/* 每帧调用：按相机距离切换 LOD 与整块可见性。
   只遍历 chunk（约 25 个），不做任何矩阵运算，开销可忽略。
   LOD 与可见性都带**滞回**（进入用近阈值、退出用远阈值），
   否则相机停在阈值上时整块会在「细节/盒子」之间反复跳变。 */
const CITY_LOD_HYST = 90;        // LOD 切换滞回（米）
const CITY_VIS_HYST = 220;       // 可见性切换滞回（米）

function updateCityLOD(camPos) {
  if (!cityChunks.length || !camPos) return;
  const scale = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 0.68 : 1;
  const lodDist = CITY_LOD_DIST * scale;
  const visDist = CITY_VISIBLE_DIST * scale;
  for (const ch of cityChunks) {
    const dx = ch.x - camPos.x, dz = ch.z - camPos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    /* 沿用上一帧状态做滞回判断 */
    const wasNear = ch.isNear !== undefined ? ch.isNear : (dist < lodDist);
    const wasVis = ch.visible !== undefined ? ch.visible : (dist < visDist);

    const isNear = wasNear ? dist < lodDist + CITY_LOD_HYST * scale : dist < lodDist - CITY_LOD_HYST * scale;
    const vis = wasVis ? dist < visDist + CITY_VIS_HYST * scale : dist < visDist - CITY_VIS_HYST * scale;

    ch.isNear = isNear;
    ch.visible = vis;
    for (const m of ch.near) m.visible = vis && isNear;
    for (const m of ch.far) m.visible = vis && !isNear;
  }
}

/* 兼容旧调用：不想要分块时仍可用（当前 buildCity 已改走分块版本） */
function buildCityProtos(group, items, material) {
  const r = buildCityChunked(group, items, material);
  return r.chunks ? r.chunks : 0;
}

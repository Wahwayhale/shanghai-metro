/* ================================================================
   上海地铁 3 号线列车（GTA SA 模组 ShanghaiMetroLine3：freight/freibox/freiflat）—— 移植版车壳
   数据：parts/51_l3_data.js（scripts/convert-l3.js 生成，勿手改）
   - 每个 mesh 已按材质合并、坐标烘焙到项目约定：车头朝 +Z、Y 向上、地板 1.08、宽 3.0 / 长 22.8
   - 贴图为 TXD 内 DXT1/DXT3/DXT5 解码后的 PNG，base64 内联，不额外请求资源
   - 车门由模型自带的 8 扇门（每侧 4 道 × 2 片对开）驱动，按 doorT 滑移
   - 客室内饰（座椅/地板/顶板/司机台）都是模型自带几何，不再叠加项目通用内饰
   ================================================================ */
const L3 = {
  tex: {}, mats: {}, geoCache: {},
  DOOR_SLIDE: 0.74,     // 单扇门叶滑移距离（≈门洞半宽）
  DOOR_IN: 0.03,        // 开门时门叶向车内缩进
};

function l3Tex(name) {
  if (L3.tex[name]) return L3.tex[name];
  const b64 = L3_DATA.tex[name];
  if (!b64) return null;
  const img = new Image();
  const tex = new THREE.Texture(img);
  img.onload = () => { tex.needsUpdate = true; };
  img.src = 'data:image/png;base64,' + b64;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  L3.tex[name] = tex;
  return tex;
}

/* 材质键：贴图名 / 颜色 / alpha / 是否内饰
   模型自带内饰没有光源：隧道与夜间场景里车厢与司机室会全黑（用户实测「一进去全是黑的」）。
   内饰材质给自发光（同 SH15 的做法），外饰保持 PBR。 */
function l3Mat(tex, col, alpha, isInt) {
  const key = JSON.stringify([tex, col, alpha, isInt ? 1 : 0]);
  if (L3.mats[key]) return L3.mats[key];
  const base = { roughness: 0.62, metalness: 0.10, envMapIntensity: 0.75 };
  let mat;
  if (tex) {
    const map = l3Tex(tex);
    // TXD 贴图自身的透明像素也要裁切，不能依赖独立的材质透明度字段。
    mat = new THREE.MeshStandardMaterial(Object.assign({ map, alphaTest: 0.45, side: THREE.DoubleSide }, base));
    if (isInt) {
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveMap = map;
      mat.emissiveIntensity = 0.24;
    }
  } else {
    const cc = (col && col.length === 3 && col.every(Number.isFinite)) ? col : [200, 200, 200];
    const c = new THREE.Color().setRGB(cc[0] / 255, cc[1] / 255, cc[2] / 255, THREE.SRGBColorSpace);
    mat = new THREE.MeshStandardMaterial(Object.assign({ color: c, side: THREE.DoubleSide }, base));
    if (isInt) {
      mat.emissive = c.clone();
      mat.emissiveIntensity = 0.20;
    }
  }
  if (alpha != null && alpha < 0.999) {
    mat.transparent = true;
    mat.opacity = alpha;
    mat.depthWrite = false;
  }
  L3.mats[key] = mat;
  return mat;
}

/* 车体镜像（尾车绕 Y 转 180°：x,z 取反，绕向不变） */
function l3Mirror(arr, stride) {
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i += stride) {
    out[i] = -arr[i];
    for (let k = 1; k < stride; k++) out[i + k] = arr[i + k];
    if (stride >= 3) out[i + 2] = -arr[i + 2];
  }
  return out;
}

/* 导入模型含零法线（车头内面板也有有效三角引用它）。顶点 shader normalize(0)
   会产生 NaN，进入 HalfFloat + Bloom 后扩散为整屏黑；只修补异常法线，保留原平滑边。 */
function l3RepairNormals(geo) {
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const normal = geo.getAttribute('normal');
  const invalid = [];
  for (let i = 0; i < normal.count; i++) {
    const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
    if (!Number.isFinite(length) || length < 1e-6) invalid.push(i);
  }
  if (!invalid.length) return;
  const fallback = geo.clone();
  fallback.computeVertexNormals();
  const computed = fallback.getAttribute('normal');
  for (const i of invalid) {
    const x = computed.getX(i), y = computed.getY(i), z = computed.getZ(i);
    const length = Math.hypot(x, y, z);
    // 只有退化面或孤立顶点时没有可恢复方向；给有限单位兜底以避免 NaN。
    if (Number.isFinite(length) && length >= 1e-6) normal.setXYZ(i, x / length, y / length, z / length);
    else normal.setXYZ(i, 0, 1, 0);
  }
  normal.needsUpdate = true;
  fallback.dispose();
}

/* 把一辆车的所有 mesh 按材质合并成若干 BufferGeometry（门叶单独返回） */
function l3CarGeos(carIdx, mirror) {
  const key = carIdx + '|' + (mirror ? 1 : 0);
  if (L3.geoCache[key]) return L3.geoCache[key];
  const car = L3_DATA.cars[carIdx];
  const groups = new Map();   // matKey → { pos, nrm, uv, idx }
  const doors = new Map();    // side|k|zc|matKey → { pos, nrm, uv, idx, side, k, zc }
  for (const m of car.meshes) {
    let v = m.v, n = m.n, f = m.f;
    if (mirror) { v = l3Mirror(v, 3); n = l3Mirror(n, 3); }
    if (m.cab && carIdx === 0 && !mirror && !l3KeepModelCab()) continue;
    // 颜色数组必须原样往返；join(',') 会让 l3Mat 把颜色误判为无效并全部回退。
    const matKey = JSON.stringify([m.tex || null, m.tex ? null : (m.col || [200, 200, 200]), m.alpha, m.int ? 1 : 0]);
    const target = m.door
      ? (() => {
          const side = mirror ? -m.door.side : m.door.side;
          const k = mirror ? -m.door.k : m.door.k;
          const dk = side + '|' + k + '|' + matKey;
          if (!doors.has(dk)) doors.set(dk, { pos: [], nrm: [], uv: [], idx: [], side, k, zc: mirror ? -m.door.zc : m.door.zc, matKey });
          return doors.get(dk);
        })()
      : (() => {
          if (!groups.has(matKey)) groups.set(matKey, { pos: [], nrm: [], uv: [], idx: [] });
          return groups.get(matKey);
        })();
    const base = target.pos.length / 3;
    for (let i = 0; i < v.length; i++) target.pos.push(v[i]);
    for (let i = 0; i < n.length; i++) target.nrm.push(n[i]);
    if (m.uv) for (let i = 0; i < m.uv.length; i++) target.uv.push(m.uv[i]);
    for (let i = 0; i < f.length; i++) target.idx.push(base + f[i]);
  }
  const build = (src) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(src.pos, 3));
    if (src.nrm.length === src.pos.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(src.nrm, 3));
    if (src.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(src.uv, 2));
    geo.setIndex(src.idx);
    l3RepairNormals(geo);
    geo.computeBoundingSphere();
    return geo;
  };
  const shells = [];
  for (const [matKey, g] of groups) {
    if (!g.idx.length) continue;
    const [tex, col, alpha, isInt] = JSON.parse(matKey);
    shells.push({ geo: build(g), mat: l3Mat(tex, col, alpha, isInt), isInt: !!isInt });
  }
  const leaves = [];
  for (const d of doors.values()) {
    if (!d.idx.length) continue;
    const [tex, col, alpha, isInt] = JSON.parse(d.matKey);
    leaves.push({ geo: build(d), mat: l3Mat(tex, col, alpha, isInt), side: d.side, k: d.k, zc: d.zc });
  }
  const res = { shells, leaves };
  L3.geoCache[key] = res;
  return res;
}

/* 项目司机室对 L3 已隐藏，默认必须保留模型司机台；其照明由 l3AddInteriorLights 提供。 */
function l3KeepModelCab() {
  return typeof L3_KEEP_MODEL_CAB === 'undefined' || !!L3_KEEP_MODEL_CAB;
}

/* 模型部件是否落在司机室占用体积内（项目司机室 z 8.5~10.4、y 1.05~3.35、|x|<1.45）。
   只剔除「整体落在里面」的小件（操纵台、后隔板、仪表板），整车外壳与车头鼻锥跨度大，不会被误删。 */
function l3InCabVolume(m) {
  const v = m.v;
  let zMin = 1e9, zMax = -1e9, yMin = 1e9, yMax = -1e9, xMin = 1e9, xMax = -1e9;
  for (let i = 0; i < v.length; i += 3) {
    if (v[i + 2] < zMin) zMin = v[i + 2];
    if (v[i + 2] > zMax) zMax = v[i + 2];
    if (v[i + 1] < yMin) yMin = v[i + 1];
    if (v[i + 1] > yMax) yMax = v[i + 1];
    if (v[i] < xMin) xMin = v[i];
    if (v[i] > xMax) xMax = v[i];
  }
  return zMin > 8.3 && zMax < 11.0 && yMin > 0.9 && yMax < 3.7 && xMin > -1.5 && xMax < 1.5;
}

function l3AddMesh(parent, geo, mat, carShell) {
  if (!geo) return null;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false; m.receiveShadow = false;
  m.userData.noMerge = true;
  if (carShell) m.userData.carShell = true;
  parent.add(m);
  return m;
}

/* 仅完整内饰启用局部灯，轻量 AI 车靠内饰自发光，避免每列 AI 都给全场景增加 13 盏灯。 */
function l3AddInteriorLights(g, isLead) {
  if (g.userData.l3InteriorLit) return;
  g.userData.l3InteriorLit = true;
  /* 车内补光：模型没有内饰灯。客室两盏 + 司机室一盏（司机室是封闭盒子，没有灯就是纯黑）。 */
  for (const z of [-5.2, 5.2]) {
    const lamp = new THREE.PointLight(0xffe9d2, 1.6, 10, 2);
    lamp.position.set(0, 3.05, z);
    lamp.userData.noMerge = true;
    g.add(lamp);
  }
  if (isLead) {
    const cabLamp = new THREE.PointLight(0xffe9d2, 2.2, 6.5, 2);
    cabLamp.position.set(0, 3.05, 9.5);
    cabLamp.userData.noMerge = true;
    g.add(cabLamp);
  }
}

/* 在 Train 的一节车组里装配 L3 车体：车头（含司机室）用 freight，中间车用 freibox，尾车镜像 freight */
function l3BuildCar(g, i, n, withInterior) {
  let carIdx = 1, mirror = false;
  if (i === 0) { carIdx = 0; mirror = false; }
  else if (i === n - 1 && n > 1) { carIdx = 0; mirror = true; }
  const geos = l3CarGeos(carIdx, mirror);
  for (const s of geos.shells) l3AddMesh(g, s.geo, s.mat, !s.isInt);
  /* 移动端仅头车注入局部补光（中间/尾车靠内饰自发光，全列车 PointLight 从 13 降至 3）；桌面保留全车 13 盏补光兼容既有契约 */
  const mobileL3 = typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU;
  if (withInterior && (!mobileL3 || i === 0)) l3AddInteriorLights(g, i === 0);
  const leaves = [];
  for (const L of geos.leaves) {
    const m = l3AddMesh(g, L.geo, L.mat, false);
    leaves.push({ mesh: m, side: L.side, k: L.k, zc: L.zc, base: L.geo.boundingSphere ? 0 : 0 });
  }
  return { l3: { leaves, carIdx, mirror }, leaves };
}

/* 车门动画：t∈[0,1]，站台侧门叶沿车长滑移自身宽度，其余保持关闭 */
function l3UpdateDoors(set, t, doorSide) {
  if (!set || !set.leaves) return;
  const pose = set._doorPose;
  if (pose && pose.t === t && pose.side === doorSide && pose.leaves === set.leaves && pose.count === set.leaves.length) return;
  set._doorPose = null;
  for (const L of set.leaves) {
    const open = (L.side === doorSide) ? t : 0;
    L.mesh.position.z = L.k * L3.DOOR_SLIDE * open;
    L.mesh.position.x = -L.side * L3.DOOR_IN * open;
  }
  set._doorPose = { t, side: doorSide, leaves: set.leaves, count: set.leaves.length };
}

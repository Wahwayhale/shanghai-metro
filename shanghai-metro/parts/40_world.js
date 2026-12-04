/* ================================================================
   世界构建 A：材质初始化、轨道、隧道、高架、地面、城市、地标
   ================================================================ */

/* 材质缓存：initMaterials 唯一依赖的主题参数是 theme.windowGlow（纹理本身
   已有 TEX_CACHE）。同一主题重复加载线路时直接复用整套材质，
   省掉 30+ 次 MeshStandardMaterial 构造与着色器编译。
   实测 4 号线加载中 initMaterials 占 2.1 s，是第二大瓶颈。 */
const MAT_CACHE = new Map();

function initMaterials(renderer, theme) {
  const key = String(theme.windowGlow);
  const cached = MAT_CACHE.get(key);
  if (cached) {
    /* 复用：把缓存的材质灌回 MAT（MAT 是模块级对象，被各构建函数直接引用） */
    for (const k in cached) MAT[k] = cached[k];
    return MAT;
  }

  const anisoCap = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 4 : 8;
  const aniso = Math.min(anisoCap, renderer.capabilities.getMaxAnisotropy());
  const setAniso = t => { t.anisotropy = aniso; return t; };

  MAT.tunnel = new THREE.MeshStandardMaterial({
    map: setAniso(texTunnelLining()), roughness: 0.92, metalness: 0.03,
    color: 0xffffff, side: THREE.DoubleSide, emissive: new THREE.Color('#222628'), emissiveIntensity: 0.28
  });
  MAT.tunnel.map.repeat.set(1, 1);
  /* 隧道壁法线：低频起伏（衬砌不平整）+ 横向拼缝（管片接缝） */
  MAT.tunnel.normalMap = setAniso(texNormalMap('n_tunnel', 256, 256, (x, y) => {
    let h = fbm2(x, y, 11, 3) * 0.8;
    /* 每 64 px 一条管片缝，缝处高度下陷 */
    const seam = Math.abs((y % 64) - 0.5);
    if (seam < 1.2) h -= 0.5;
    return h;
  }, 3.2));
  MAT.tunnel.normalScale = new THREE.Vector2(1.1, 1.1);
  /* 隧道壁粗糙度：整体 0.94，混入竖向水痕（更光滑）与斑驳 */
  MAT.tunnel.roughnessMap = setAniso(texRoughMap('r_tunnel', 256, 256, (x, y) => {
    const base = 0.90 + fbm2(x, y, 71, 3) * 0.10;
    const streak = Math.sin(x * 0.11 + fbm2(x, y, 83, 2) * 6.0);
    return base - (streak > 0.75 ? 0.28 : 0);
  }));
  MAT.tunnel.roughness = 1.0;
  /* 隧道壁烟熏细节带：拱腰以上被尾气与轮轨电弧熏黑，贴图由 30_materials 程序化生成
     （TEX_CACHE 复用），buildTunnels 把这条带贴在衬砌内侧，不新增 point light。 */
  MAT.tunnelSoot = new THREE.MeshStandardMaterial({
    map: setAniso(texTunnelSoot()), roughness: 0.92, metalness: 0.03,
    color: 0xffffff, side: THREE.DoubleSide,
    emissive: new THREE.Color('#101212'), emissiveIntensity: 0.25
  });

  MAT.stationWall = new THREE.MeshStandardMaterial({
    map: setAniso(texConcrete('#93979a', 0.06, 0)), roughness: 0.82, metalness: 0.04,
    color: 0xffffff, side: THREE.DoubleSide, emissive: new THREE.Color('#3b3c36'), emissiveIntensity: 0.14
  });
  /* 站台墙：细密抹灰起伏 + 竖向板材缝 */
  MAT.stationWall.normalMap = setAniso(texNormalMap('n_stwall', 256, 256, (x, y) => {
    let h = fbm2(x, y, 23, 3) * 0.6;
    if (Math.abs((x % 128) - 0.5) < 1.0) h -= 0.35;
    return h;
  }, 2.4));
  MAT.stationWall.normalScale = new THREE.Vector2(0.8, 0.8);

  MAT.concrete = new THREE.MeshStandardMaterial({
    map: setAniso(texConcrete('#7e8387', 0.08, 0)), roughness: 0.9, metalness: 0.03,
    side: THREE.DoubleSide, emissive: new THREE.Color('#1c2024'), emissiveIntensity: 0.22
  });
  MAT.concreteDark = new THREE.MeshStandardMaterial({
    map: setAniso(texConcrete('#545a5f', 0.1, 0)), roughness: 0.94, metalness: 0.02,
    side: THREE.DoubleSide, emissive: new THREE.Color('#181c20'), emissiveIntensity: 0.14
  });
  MAT.ballast = new THREE.MeshStandardMaterial({
    map: setAniso(texBallast()), roughness: 0.98, metalness: 0.0, color: 0xbfc2c2, side: THREE.DoubleSide,
    emissive: new THREE.Color('#101010'), emissiveIntensity: 0.4
  });
  MAT.ballast.map.repeat.set(1, 1);
  /* 道砟：碎石颗粒。用高频哈希做颗粒感，凹凸尺度比隧道壁细得多 */
  MAT.ballast.normalMap = setAniso(texNormalMap('n_ballast', 128, 128, (x, y) => {
    return hash2(x >> 1, y >> 1, 7) * 0.7 + fbm2(x, y, 5, 2) * 0.3;
  }, 4.5));
  MAT.ballast.normalScale = new THREE.Vector2(1.4, 1.4);
  /* 道砟粗糙度：整体 0.9~1.0，碎石颗粒间有明暗 */
  MAT.ballast.roughnessMap = setAniso(texRoughMap('r_ballast', 128, 128, (x, y) => {
    return 0.86 + hash2(x >> 1, y >> 1, 19) * 0.14;
  }));
  MAT.ballast.roughness = 1.0;
  /* 道砟尘迹细节带：道心的落灰、刹车粉末与风化细粉，buildTrack 把它铺在道床顶面 */
  MAT.ballastDust = new THREE.MeshStandardMaterial({
    map: setAniso(texBallastDust()), roughness: 0.99, metalness: 0.0,
    color: 0xffffff, side: THREE.DoubleSide,
    emissive: new THREE.Color('#0c0c0c'), emissiveIntensity: 0.2
  });

  /* 金属件按「抛光程度」分档给反射强度：钢轨最亮，不锈钢次之，深色钢构与轨枕最弱。 */
  MAT.rail = new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.28, metalness: 0.92, envMapIntensity: 1.25 });
  MAT.maglevGuide = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.78, metalness: 0.25, envMapIntensity: 0.40 });
  MAT.sleeper = new THREE.MeshStandardMaterial({ color: 0x9a9d9c, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.35 });
  MAT.platform = new THREE.MeshStandardMaterial({ map: setAniso(texPlatformFloor()), roughness: 0.58, metalness: 0.08, envMapIntensity: 1.0, color: 0xe4e8ea, emissive: new THREE.Color('#343638'), emissiveIntensity: 0.1 });
  MAT.platform.map.repeat.set(2, 28);
  /* 站台地面：地砖网格 + 轻微磨损。砖缝用 32px 周期，与基础色贴图对齐 */
  MAT.platform.normalMap = setAniso(texNormalMap('n_platform', 256, 256, (x, y) => {
    const gx = Math.abs((x % 32) - 0.5), gy = Math.abs((y % 32) - 0.5);
    let h = 0.6;
    if (gx < 1.0 || gy < 1.0) h -= 0.45;      // 砖缝
    h += fbm2(x, y, 41, 2) * 0.25;            // 磨损起伏
    return h;
  }, 1.35));
  MAT.platform.normalScale = new THREE.Vector2(0.58, 0.58);
  /* 站台地面粗糙度：砖面 0.72，砖缝积灰更涩，局部磨亮 */
  MAT.platform.roughnessMap = setAniso(texRoughMap('r_platform', 256, 256, (x, y) => {
    const gx = Math.abs((x % 32) - 0.5), gy = Math.abs((y % 32) - 0.5);
    const inJoint = gx < 1.0 || gy < 1.0;
    const wear = fbm2(x, y, 97, 2);
    let r = inJoint ? 0.94 : 0.68 + wear * 0.18;
    if (wear > 0.78) r -= 0.22;          // 被踩亮的地方
    return r;
  }));
  MAT.platform.roughness = 1.0;
  /* 站台压边磨亮细节带：长年被踩踏的压边石抛光 + 内侧积灰，
     与隧道烟熏、道床尘迹同属一套程序化磨损贴图（TEX_CACHE 只生成一次）。 */
  const edgeTex = texPlatformEdgeWear();
  MAT.platformEdge = new THREE.MeshStandardMaterial({
    map: setAniso(edgeTex.map), roughnessMap: setAniso(edgeTex.rough),
    roughness: 1.0, metalness: 0.14, envMapIntensity: 1.35,
    emissive: new THREE.Color('#1c1d1e'), emissiveIntensity: 0.06
  });
  MAT.platformEdge.map.repeat.set(1, 18);
  MAT.platformEdge.roughnessMap.repeat.set(1, 18);
  MAT.tactile = new THREE.MeshStandardMaterial({ map: setAniso(texTactile()), roughness: 0.68, metalness: 0.04, color: 0xffffff, emissive: new THREE.Color('#4a3606'), emissiveIntensity: 0.1 });
  MAT.tactile.map.repeat.set(1, 180);
  MAT.safety = new THREE.MeshStandardMaterial({ color: 0xf0be32, roughness: 0.62, metalness: 0.05, emissive: new THREE.Color('#4a3808'), emissiveIntensity: 0.1 });
  MAT.darkMetal = new THREE.MeshStandardMaterial({ color: 0x262d32, roughness: 0.44, metalness: 0.72, envMapIntensity: 0.55, emissive: new THREE.Color('#121518'), emissiveIntensity: 0.08 });
  MAT.metal = new THREE.MeshStandardMaterial({ color: 0xb4bec4, roughness: 0.30, metalness: 0.82, envMapIntensity: 1.15, emissive: new THREE.Color('#22272a'), emissiveIntensity: 0.08 });
  /* 站台立柱专用：搪瓷钢板贴图 + 轻微自发光，避免纯白塑料感 */
  MAT.column = new THREE.MeshStandardMaterial({
    map: setAniso(texColumnEnamel()), roughness: 0.36, metalness: 0.12,
    envMapIntensity: 0.9, emissive: new THREE.Color('#4a4f4e'), emissiveIntensity: 0.10
  });
  MAT.column.map.repeat.set(1, 2);
  MAT.white = new THREE.MeshStandardMaterial({ color: 0xf0f3f4, roughness: 0.42, metalness: 0.08, envMapIntensity: 0.5, emissive: new THREE.Color('#3b3f42'), emissiveIntensity: 0.1 });
  /* 吊顶：比墙面暗一档。真实站台吊顶（铝板/矿棉板）反射率低，
     而且紧贴灯带，用白色会把灯光二次反射成一片亮斑。 */
  MAT.ceiling = new THREE.MeshStandardMaterial({
    map: setAniso(texStationCeiling()), color: 0xd0d6d8, roughness: 0.74, metalness: 0.14,
    envMapIntensity: 0.40, emissive: new THREE.Color('#202528'), emissiveIntensity: 0.08
  });
  MAT.ceiling.map.repeat.set(4, 14);
  /* 玻璃：极弱的法线波纹打破完美平整（真实玻璃并不绝对平整），不新增 mesh、不新增 pass。 */
  /* 屏蔽门玻璃用 Standard 材质：原 MeshPhysicalMaterial + clearcoat 每像素多算一套清漆 BRDF，
     而玻璃铺满整个站台、层层叠加，是核显上的大头开销之一。 */
  MAT.psdGlass = new THREE.MeshStandardMaterial({
    color: 0xcfe6ee, roughness: 0.06, metalness: 0.10, transparent: true, opacity: 0.16,
    envMapIntensity: 1.9, side: THREE.DoubleSide, depthWrite: false
  });
  MAT.psdGlass.normalMap = setAniso(texNormalMap('n_glass', 128, 128, (x, y) => {
    /* 极缓慢的起伏，幅度很小，只让反射略微扭曲 */
    return fbm2(x, y, 131, 2) * 0.06;
  }, 1.6));
  MAT.psdGlass.normalScale = new THREE.Vector2(0.35, 0.35);
  MAT.water = new THREE.MeshStandardMaterial({ color: 0x0c2230, roughness: 0.08, metalness: 0.9, envMapIntensity: 1.4 });
  MAT.tree = new THREE.MeshStandardMaterial({ color: 0x1e3320, roughness: 0.95 });
  MAT.trunk = new THREE.MeshStandardMaterial({ color: 0x322a24, roughness: 0.9 });
  MAT.ground = new THREE.MeshStandardMaterial({ map: setAniso(texGround()), roughness: 0.95, metalness: 0.02, color: 0x8a8f90 });
  MAT.ground.map.repeat.set(26, 26);
  MAT.asphalt = new THREE.MeshStandardMaterial({ color: 0x34383a, roughness: 0.96, metalness: 0.02 });
  MAT.sidewalk = new THREE.MeshStandardMaterial({ map: setAniso(texPlatformFloor()), roughness: 0.82, metalness: 0.04, color: 0xb9bfc0 });

  /* 灯带用 Basic 材质 + toneMapped:false，颜色值 >1 会直接溢到纯白并撑爆泛光。
     原来是 (1.15,1.08,0.94)，配合 bloom 后整条灯带是一坨白斑。
     压到 1.0 以下（不到 1 的亮度靠 ACES 也能保住「亮」的观感），泛光只留一圈柔光。 */
  MAT.strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.86, 0.82, 0.72), toneMapped: false, fog: false });
  MAT.stripCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.80, 0.96, 1.06), toneMapped: false, fog: false });
  MAT.lampWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.8), toneMapped: false });
  MAT.lampRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.25, 0.2), toneMapped: false });
  MAT.lampGreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 1.1), toneMapped: false });
  MAT.exitSign = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.9, 1.0), toneMapped: false, side: THREE.DoubleSide });
  /* 站台灯具实体外形：不发光浅灰铝罩体 + 不锈钢边框。
     二者只由 42_stations 的 InstancedMesh 使用，不额外增加 draw call 数量级。 */
  MAT.lampShade = new THREE.MeshStandardMaterial({
    color: 0xd5d9d8, roughness: 0.5, metalness: 0.24,
    envMapIntensity: 0.45, emissive: new THREE.Color('#000000'), emissiveIntensity: 0
  });
  MAT.lampTrim = new THREE.MeshStandardMaterial({
    color: 0x9ba3a7, roughness: 0.3, metalness: 0.68, envMapIntensity: 0.9
  });

  MAT.bld = [];
  for (let v = 0; v < 3; v++) {
    for (let f = 0; f < 3; f++) {
      const t = texBuilding(v, [10, 20, 34][f]);
      MAT.bld.push(new THREE.MeshStandardMaterial({
        map: setAniso(t.map), emissiveMap: setAniso(t.emissive), emissive: 0xffffff,
        emissiveIntensity: theme.windowGlow, roughness: 0.82, metalness: 0.15, color: 0xffffff
      }));
    }
  }

  /* 幕墙与拱顶共用材质：复用同一批缓存材质，避免每座出入口/拱顶各自实例化 MeshPhysicalMaterial */
  MAT.pavilionGlass = new THREE.MeshStandardMaterial({
    color: 0xbcd4dc, roughness: 0.08, metalness: 0.14, transparent: true, opacity: 0.28,
    envMapIntensity: 1.45, side: THREE.DoubleSide, depthWrite: false
  });
  /* 站厅 3D 玻璃栏板/客服台平玻璃用轻量单面材质：无切线法线开销且避免前后双面重复过绘 */
  MAT.concourseGlass = new THREE.MeshStandardMaterial({
    color: 0xcfe6ee, roughness: 0.10, metalness: 0.08, transparent: true, opacity: 0.22,
    envMapIntensity: 1.25, side: THREE.FrontSide, depthWrite: false
  });
  MAT.vaultCeil = new THREE.MeshStandardMaterial({
    color: 0xd0d6d8, roughness: 0.78, metalness: 0.08, side: THREE.DoubleSide,
    emissive: new THREE.Color('#3c4246'), emissiveIntensity: 0.34
  });
  MAT._sub = new Map();

  /* 存一份快照供下次复用（浅拷贝，材质对象本身共享） */
  const snap = {};
  for (const k in MAT) snap[k] = MAT[k];
  MAT_CACHE.set(key, snap);
  return MAT;
}

function sharedMat(key, make) {
  if (!MAT._sub) MAT._sub = new Map();
  let m = MAT._sub.get(key);
  if (!m) {
    m = make();
    MAT._sub.set(key, m);
  }
  return m;
}

function texGround() {
  if (TEX_CACHE.has('ground')) return TEX_CACHE.get('ground');
  const [c, x] = cv2d(512, 512);
  x.fillStyle = '#4e5352'; x.fillRect(0, 0, 512, 512);
  // 街区
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const v = 62 + Math.random() * 16;
    x.fillStyle = `rgb(${v},${v + 3},${v + 2})`;
    x.fillRect(gx * 128 + 10, gy * 128 + 10, 108, 108);
  }
  // 道路
  x.fillStyle = '#3a3e3f';
  for (let i = 0; i < 4; i++) { x.fillRect(i * 128, 0, 20, 512); x.fillRect(0, i * 128, 512, 20); }
  x.fillStyle = 'rgba(210,200,160,.25)';
  for (let i = 0; i < 4; i++) {
    x.fillRect(i * 128 + 9, 0, 2, 512);
    x.fillRect(0, i * 128 + 9, 512, 2);
  }
  noiseFill(x, 512, 512, 6000, '#000', 0.02, 0.09);
  noiseFill(x, 512, 512, 2000, '#fff', 0.01, 0.04);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('ground', t);
  return t;
}

/* ---------------- 沿线路挤出截面 ---------------- */
/* 分块阈值：单段挤出几何超过这个长度（米）就切开，
   让每块有自己的包围球，视锥外的块可以被 three.js 整体跳过。
   1.3 km 的线路按 150 m 切 = 9 块，可见时通常只有 2–3 块在视野内。 */
const EXTRUDE_CHUNK = 260;

/* 原 extrudeAlong 的实现（生成单块）。extrudeAlong 会在它之上做分块。 */
function extrudeAlongChunk(route, i0, i1, profile, mat, opts = {}) {
  const { step = 2, uScale = 6, vScale = 8, closed = true, latFn = null, useCant = false } = opts;
  const prof = profile.slice();
  if (closed) prof.push(prof[0]);
  const cum = [0];
  for (let k = 1; k < prof.length; k++) {
    cum.push(cum[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
  }
  const rings = Math.max(2, Math.ceil((i1 - i0) / step) + 1);
  const vc = prof.length;
  const pos = new Float32Array(rings * vc * 3);
  const uv = new Float32Array(rings * vc * 2);
  const idx = [];
  let vi = 0, ui = 0;
  for (let r = 0; r < rings; r++) {
    const i = Math.min(i1, i0 + r * step);
    const p = route.P[i], r0 = route.R[i], u0 = route.U[i];
    const s = route.S[i];
    const lat = latFn ? latFn(i, s) : 0;
    const cx = p.x + r0.x * lat, cy = p.y + r0.y * lat, cz = p.z + r0.z * lat;
    let rx = r0.x, ry = r0.y, rz = r0.z;
    let ux = u0.x, uy = u0.y, uz = u0.z;
    if (useCant && route.CANT && Math.abs(route.CANT[i]) > 1e-5) {
      const c = Math.cos(route.CANT[i]), sn = Math.sin(route.CANT[i]);
      rx = r0.x * c - u0.x * sn; ry = r0.y * c - u0.y * sn; rz = r0.z * c - u0.z * sn;
      ux = u0.x * c + r0.x * sn; uy = u0.y * c + r0.y * sn; uz = u0.z * c + r0.z * sn;
    }
    for (let k = 0; k < vc; k++) {
      pos[vi++] = cx + rx * prof[k][0] + ux * prof[k][1];
      pos[vi++] = cy + ry * prof[k][0] + uy * prof[k][1];
      pos[vi++] = cz + rz * prof[k][0] + uz * prof[k][1];
      uv[ui++] = cum[k] / uScale;
      uv[ui++] = s / vScale;
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let k = 0; k < vc - 1; k++) {
      const a = r * vc + k, b = a + 1, c = a + vc, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

function extrudeTrackAligned(route, i0, i1, latFn, profile, mat, opts = {}) {
  return extrudeAlong(route, i0, i1, profile, mat, { ...opts, latFn, useCant: opts.useCant !== false });
}

/* 分块包装：按路线索引区间切成多段，每段一个 mesh，各自有包围球。
   返回一个 Group（调用方一律 group.add(...)，兼容）。 */
function extrudeAlong(route, i0, i1, profile, mat, opts = {}) {
  const step = opts.step || 2;
  /* 把「索引区间」换算成米数：route.S[i] 是累计里程 */
  const sStart = route.S ? route.S[Math.max(0, Math.min(route.N, i0))] : 0;
  const sEnd = route.S ? route.S[Math.max(0, Math.min(route.N, i1))] : 0;
  const spanM = Math.abs(sEnd - sStart);
  if (!(spanM > 360) || !route.S) {
    return extrudeAlongChunk(route, i0, i1, profile, mat, opts);
  }
  const g = new THREE.Group();
  const pieces = Math.max(1, Math.ceil(spanM / EXTRUDE_CHUNK));
  const idxPerPiece = Math.max(1, Math.round((i1 - i0) / pieces));
  for (let k = 0; k < pieces; k++) {
    const a = i0 + k * idxPerPiece;
    const b = k === pieces - 1 ? i1 : Math.min(i1, a + idxPerPiece + 1);   // +1 让相邻块共享一圈顶点，避免接缝
    if (b - a < 2) continue;
    const mesh = extrudeAlongChunk(route, a, b, profile, mat, opts);
    mesh.frustumCulled = true;
    g.add(mesh);
  }
  return g;
}

/* ---------------- 轨道 ---------------- */
function buildTrack(route, group, quality) {
  const i0 = 0, i1 = route.N;
  const isApm = (typeof line !== 'undefined' && line && line.apm);
  const isMaglev = (typeof line !== 'undefined' && line && line.maglev);
  const dummy = new THREE.Object3D();

  if (isApm || isMaglev) {
    // 浦江线 APM 胶轮走行混凝土轨道梁 / 磁浮导向梁（无钢轨与碎石道砟）
    const beamProf = [[-1.35, -0.58], [-1.35, -0.10], [1.35, -0.10], [1.35, -0.58]];
    const padProfL = [[-1.18, -0.10], [-1.18, 0.0], [-0.62, 0.0], [-0.62, -0.10]];
    const padProfR = [[0.62, -0.10], [0.62, 0.0], [1.18, 0.0], [1.18, -0.10]];
    const guideProf = [[-0.08, -0.02], [-0.08, 0.34], [0.08, 0.34], [0.08, -0.02]];
    for (const side of [-1, 1]) {
      const latFn = () => side * TRACK_LAT;
      group.add(extrudeTrackAligned(route, i0, i1, latFn, beamProf, MAT.concrete, { step: 2, uScale: 4, vScale: 5 }));
      group.add(extrudeTrackAligned(route, i0, i1, latFn, padProfL, MAT.concreteDark, { step: 3, uScale: 2, vScale: 4 }));
      group.add(extrudeTrackAligned(route, i0, i1, latFn, padProfR, MAT.concreteDark, { step: 3, uScale: 2, vScale: 4 }));
      group.add(extrudeTrackAligned(route, i0, i1, latFn, guideProf, MAT.maglevGuide, { step: 2, uScale: 1, vScale: 2 }));
    }
    buildThirdRail(route, group);
    buildAtGradeCorridors(route, group);
    return;
  }

  // 区分地下/高架整体道床（混凝土整浇 + 承轨台 + 排水沟）与地面有砟道床（碎石 + 埋置轨枕）
  const isSlabY = y => y < -1.7 || y > 3.2;
  const bedRuns = [];
  let curBed = null;
  for (let i = i0; i <= i1; i++) {
    const slab = isSlabY(route.P[i].y);
    if (!curBed || curBed.slab !== slab) {
      if (curBed) { curBed.b = i; bedRuns.push(curBed); }
      curBed = { a: Math.max(i0, i - 1), b: i, slab };
    } else {
      curBed.b = i;
    }
  }
  if (curBed) bedRuns.push(curBed);

  // 地面有砟道床顶面抬至 -0.27 且顶宽延至 ±7.05 m，使 ±5.72 正线外侧钢轨 (±6.44) 与轨枕 (±6.97) 完整落座于道床之上
  const bedProfile = [[-7.35, -0.98], [-7.05, -0.27], [7.05, -0.27], [7.35, -0.98]];
  const dustProfile = [[-2.55, -0.268], [2.55, -0.268], [2.55, -0.256], [-2.55, -0.256]];
  // 地下与高架整体道床：顶宽延至 ±7.24 m 完整承托双线外轨承轨台 (±6.64)，且保留外侧余量不侵占高架桥缘 (±7.40) 与侧式站台 (±7.44)
  const slabProfile = [
    [-7.34, -0.44], [-7.24, -0.29], [-0.55, -0.29], [-0.36, -0.37],
    [0.36, -0.37], [0.55, -0.29], [7.24, -0.29], [7.34, -0.44]
  ];
  const plinthBaseProf = [[-0.20, -0.31], [-0.15, -0.172], [0.15, -0.172], [0.20, -0.31]];
  const trackTroughProf = [[-0.24, -0.286], [0.24, -0.286], [0.24, -0.276], [-0.24, -0.276]];

  for (const run of bedRuns) {
    if (run.b - run.a < 2) continue;
    if (run.slab) {
      group.add(extrudeAlong(route, run.a, run.b, slabProfile, MAT.concrete, { step: 2, uScale: 4, vScale: 4 }));
      for (const side of [-1, 1]) {
        const trFn = () => side * TRACK_LAT;
        group.add(extrudeTrackAligned(route, run.a, run.b, trFn, trackTroughProf, MAT.concreteDark, { step: 3, uScale: 2, vScale: 4 }));
        for (const railSide of [-RAIL_HALF, RAIL_HALF]) {
          const pp = plinthBaseProf.map(([a, b]) => [a + railSide, b]);
          group.add(extrudeTrackAligned(route, run.a, run.b, trFn, pp, MAT.concreteDark, { step: 2, uScale: 2, vScale: 4 }));
        }
      }
    } else {
      group.add(extrudeAlong(route, run.a, run.b, bedProfile, MAT.ballast, { step: 2, uScale: 4, vScale: 4 }));
      group.add(extrudeAlong(route, run.a, run.b, dustProfile, MAT.ballastDust, { step: 4, uScale: 6, vScale: 6 }));
    }
  }

  // 四条钢轨（随线路曲率超高倾斜，使曲线外轨真实高于内轨）
  const railProf = [[-0.04, -0.17], [0.04, -0.17], [0.04, -0.015], [0.028, 0], [-0.028, 0], [-0.04, -0.015]];
  for (const side of [-1, 1]) {
    const trFn = () => side * TRACK_LAT;
    for (const railSide of [-RAIL_HALF, RAIL_HALF]) {
      const p = railProf.map(([a, b]) => [a + railSide, b]);
      group.add(extrudeTrackAligned(route, i0, i1, trFn, p, MAT.rail, { step: 2, uScale: 1, vScale: 2 }));
    }
  }

  // 轨枕（仅铺设于地面有砟段；地下/高架段采用上方整体道床承轨台，无木枕/碎石）
  const stepM = 1.75;
  const sleeperGeo = new THREE.BoxGeometry(2.5, 0.16, 0.26);
  const trackDetail = createMtcTrackDetailFactory(THREE, MTC_TRACK_DATA, {
    mobile: typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU,
    railHalf: RAIL_HALF, quality,
    getQuality: () => typeof G !== 'undefined' ? G.quality : quality
  });
  const CHUNK_LEN = trackDetail ? trackDetail.chunkLength : 1000;
  const chunkCount = Math.max(1, Math.ceil(route.length / CHUNK_LEN));
  const basisM = new THREE.Matrix4();
  const rVec = new THREE.Vector3(), uVec = new THREE.Vector3();
  for (let ci = 0; ci < chunkCount; ci++) {
    const s0 = ci * CHUNK_LEN;
    const s1 = Math.min(route.length - 1, s0 + CHUNK_LEN);
    if (s1 - s0 < 2) continue;
    const perTrack = Math.floor((s1 - s0) / stepM) + 1;
    const cap = perTrack * 2;
    const chunk = new THREE.InstancedMesh(sleeperGeo, MAT.sleeper, cap);
    let n = 0;
    for (let tr = 0; tr < 2; tr++) {
      const lat = tr === 0 ? -TRACK_LAT : TRACK_LAT;
      for (let s = mtcTrackFirstSample(s0, 0.5, stepM); s < s1; s += stepM) {
        const f = route.frameAt(s);
        if (isSlabY(f.pos.y)) continue;
        const cAngle = f.cant || 0;
        const c = Math.cos(cAngle), sn = Math.sin(cAngle);
        rVec.copy(f.right).multiplyScalar(c).addScaledVector(f.up, -sn).normalize();
        uVec.copy(f.up).multiplyScalar(c).addScaledVector(f.right, sn).normalize();
        dummy.position.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(uVec, -0.25);
        basisM.makeBasis(rVec, uVec, f.tan);
        dummy.quaternion.setFromRotationMatrix(basisM);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.setMatrixAt(n++, dummy.matrix);
        if (n >= cap) break;
      }
      if (n >= cap) break;
    }
    if (!n) { chunk.dispose(); continue; }
    chunk.count = n;
    chunk.instanceMatrix.needsUpdate = true;
    chunk.frustumCulled = true;
    chunk.computeBoundingSphere();
    group.add(trackDetail ? trackDetail.wrap(chunk, route.frameAt((s0 + s1) / 2).pos) : chunk);
  }

  // 双岛四线越行站侧线轨道（±12.92 m 慢车外侧线 + 渡线过渡段；按高程匹配整体道床/有砟道床）
  for (const sr of (route.sidingRanges || [])) {
    const ia = clamp(Math.floor(sr.sEnter0 / route.ds), 0, route.N);
    const ib = clamp(Math.ceil(sr.sExit1 / route.ds), 0, route.N);
    if (ib - ia < 2) continue;
    const midY = route.P[Math.round((ia + ib) * 0.5)].y;
    const sideSlab = isSlabY(midY);
    for (const side of [-1, 1]) {
      const latFn = (idx, sVal) => {
        const ss = sVal ?? route.S[idx];
        return side * route.lateralAt(ss, TRACK_LAT, true);
      };
      const sideBed = sideSlab
        ? [[-2.0, -0.44], [-1.6, -0.29], [1.6, -0.29], [2.0, -0.44]]
        : [[-2.0, -0.92], [-1.5, -0.27], [1.5, -0.27], [2.0, -0.92]];
      group.add(extrudeTrackAligned(route, ia, ib, latFn, sideBed, sideSlab ? MAT.concrete : MAT.ballast, { step: 2, uScale: 3, vScale: 4 }));
      for (const railSide of [-RAIL_HALF, RAIL_HALF]) {
        if (sideSlab) {
          const pp = plinthBaseProf.map(([a, b]) => [a + railSide, b]);
          group.add(extrudeTrackAligned(route, ia, ib, latFn, pp, MAT.concreteDark, { step: 2, uScale: 2, vScale: 4 }));
        }
        const rp = railProf.map(([a, b]) => [a + railSide, b]);
        group.add(extrudeTrackAligned(route, ia, ib, latFn, rp, MAT.rail, { step: 2, uScale: 1, vScale: 2 }));
      }
      if (!sideSlab) {
        for (let s0 = sr.sEnter0; s0 < sr.sExit1; s0 += CHUNK_LEN) {
          const s1 = Math.min(sr.sExit1, s0 + CHUNK_LEN);
          const sCnt = Math.max(1, Math.ceil((s1 - s0) / stepM) + 1);
          const sSleepers = new THREE.InstancedMesh(sleeperGeo, MAT.sleeper, sCnt);
          let sn = 0;
          for (let s = mtcTrackFirstSample(s0, sr.sEnter0 + 0.5, stepM); s < s1 && sn < sCnt; s += stepM) {
            const fp = route.poseAt(s, side * TRACK_LAT, true);
            dummy.position.copy(fp.pos).addScaledVector(fp.up, -0.25);
            basisM.makeBasis(fp.right, fp.up, fp.tan);
            dummy.quaternion.setFromRotationMatrix(basisM);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            sSleepers.setMatrixAt(sn++, dummy.matrix);
          }
          if (!sn) { sSleepers.dispose(); continue; }
          sSleepers.count = sn;
          sSleepers.instanceMatrix.needsUpdate = true;
          sSleepers.frustumCulled = true;
          sSleepers.computeBoundingSphere();
          const mid = route.poseAt((s0 + s1) / 2, side * TRACK_LAT, true).pos;
          group.add(trackDetail ? trackDetail.wrap(sSleepers, mid) : sSleepers);
        }
      }
    }
  }

  // 接触网或第三轨 + 地面路基隔音屏障
  const third = (typeof line !== 'undefined' && line && line.thirdRail);
  if (!third) buildCatenary(route, group);
  else buildThirdRail(route, group);
  buildAtGradeCorridors(route, group);
}

/* 地面明线区段（高程 -1.7~+3.2m 非站台段）：路基边墙 + 弧形声屏障 + 封闭防护栏 */
function buildAtGradeCorridors(route, group) {
  const skip = route.stations.map(s => {
    const half = Math.max(route.platHalf || PLATFORM_HALF, (s.platformLen || 0) * 0.5) + 6;
    return [s.s - half, s.s + half];
  });
  const runs = [];
  let cur = null;
  const openCuts = (route._openCutRuns && route._openCutRuns.length) ? route._openCutRuns : openCutRanges(route);
  for (let i = 0; i <= route.N; i++) {
    const y = route.P[i].y, s = route.S[i];
    const inSkip = skip.some(([a, b]) => s > a && s < b) || openCuts.some(oc => i >= oc.a && i <= oc.b);
    const on = y >= -1.7 && y <= 3.2 && !inSkip;
    if (on && !cur) cur = { a: i, b: i };
    else if (on && cur) cur.b = i;
    else if (!on && cur) { if (cur.b - cur.a > 4) runs.push(cur); cur = null; }
  }
  if (cur && cur.b - cur.a > 4) runs.push(cur);
  if (!runs.length) return;
  const barrierMat = sharedMat('atgrade_barrier', () => new THREE.MeshStandardMaterial({
    color: 0x6f7b82, roughness: 0.58, metalness: 0.25, side: THREE.DoubleSide
  }));
  const postMat = sharedMat('atgrade_fence', () => new THREE.MeshStandardMaterial({
    color: 0x3b444a, roughness: 0.65, metalness: 0.45
  }));
  const postGeo = new THREE.BoxGeometry(0.10, 3.1, 0.14);
  const d = new THREE.Object3D();
  for (const run of runs) {
    for (const side of [-1, 1]) {
      const curbProf = [[side * 8.50, -0.95], [side * 8.50, 0.48], [side * 8.82, 0.48], [side * 8.82, -0.95]];
      const wallProf = [[side * 8.74, 0.48], [side * 8.76, 2.55], [side * 8.60, 3.12], [side * 8.70, 3.14], [side * 8.86, 2.55], [side * 8.84, 0.48]];
      group.add(extrudeAlong(route, run.a, run.b, curbProf, MAT.concreteDark, { step: 2, uScale: 3, vScale: 5 }));
      group.add(extrudeAlong(route, run.a, run.b, wallProf, barrierMat, { step: 2, uScale: 3, vScale: 4 }));
    }
    const span = route.S[run.b] - route.S[run.a];
    const cnt = Math.max(1, Math.floor(span / 4));
    const posts = new THREE.InstancedMesh(postGeo, postMat, cnt * 2);
    let pi = 0;
    for (let k = 0; k < cnt; k++) {
      const s = route.S[run.a] + k * 4 + 2;
      const f = route.frameAt(s);
      for (const side of [-1, 1]) {
        d.position.copy(f.pos).addScaledVector(f.right, side * 8.86).addScaledVector(f.up, 1.52);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
        d.updateMatrix();
        posts.setMatrixAt(pi++, d.matrix);
      }
    }
    posts.count = pi;
    posts.instanceMatrix.needsUpdate = true;
    posts.frustumCulled = true;
    posts.computeBoundingSphere();
    group.add(posts);
  }
}

function buildThirdRail(route, group) {
  const railProf = [[-0.07, 0.14], [0.07, 0.14], [0.07, 0.24], [-0.07, 0.24]];
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x39433f, roughness: 0.8 });
  const brGeo = new THREE.BoxGeometry(0.1, 0.24, 0.16);
  const brMat = new THREE.MeshStandardMaterial({ color: 0x8a7f5e, roughness: 0.7 });
  const addThirdRange = (i0, i1, latFn, sideSign) => {
    const offLocal = sideSign * (RAIL_HALF + 0.34);
    const p = railProf.map(([a, b]) => [a + offLocal, b]);
    group.add(extrudeTrackAligned(route, i0, i1, latFn, p, MAT.rail, { step: 3, uScale: 1, vScale: 1 }));
    const cover = [[offLocal - 0.18, 0.34], [offLocal + 0.18, 0.34], [offLocal + 0.18, 0.38], [offLocal - 0.18, 0.38]];
    group.add(extrudeTrackAligned(route, i0, i1, latFn, cover, coverMat, { step: 4, uScale: 2, vScale: 2 }));
  };
  for (const side of [-1, 1]) {
    addThirdRange(0, route.N, () => side * TRACK_LAT, side);
    for (const sr of (route.sidingRanges || [])) {
      const ia = clamp(Math.floor(sr.sEnter0 / route.ds), 0, route.N);
      const ib = clamp(Math.ceil(sr.sExit1 / route.ds), 0, route.N);
      if (ib - ia > 2) addThirdRange(ia, ib, (idx, sv) => side * route.lateralAt(sv ?? route.S[idx], TRACK_LAT, true), side);
    }
    const off = side * (TRACK_LAT + RAIL_HALF + 0.34);
    // 绝缘支架（按 900 m 分块并开启视锥剔除，避免 30 km 全线一万个支架每帧全量提交）
    const STEP_BR = 6, BR_CHUNK = 900;
    const d = new THREE.Object3D();
    for (let s0 = 2; s0 < route.length; s0 += BR_CHUNK) {
      const s1 = Math.min(route.length, s0 + BR_CHUNK);
      const cnt = Math.floor((s1 - s0) / STEP_BR);
      if (cnt <= 0) continue;
      const br = new THREE.InstancedMesh(brGeo, brMat, cnt);
      for (let i = 0; i < cnt; i++) {
        const f = route.frameAt(s0 + i * STEP_BR);
        d.position.copy(f.pos).addScaledVector(f.right, off).addScaledVector(f.up, 0.16);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
        d.updateMatrix();
        br.setMatrixAt(i, d.matrix);
      }
      br.instanceMatrix.needsUpdate = true;
      br.frustumCulled = true;
      br.computeBoundingSphere();
      group.add(br);
    }
  }
}

function buildCatenary(route, group) {
  const wireMat = new THREE.LineBasicMaterial({ color: 0x3d4448, transparent: true, opacity: 0.9 });
  const pts = [[], []];
  for (let s = 0; s <= route.length; s += 10) {
    const f = route.frameAt(s);
    for (let tr = 0; tr < 2; tr++) {
      const lat = tr === 0 ? -TRACK_LAT : TRACK_LAT;
      const p = f.pos.clone().addScaledVector(f.right, lat).addScaledVector(f.up, 4.85);
      pts[tr].push(p);
    }
  }
  for (let tr = 0; tr < 2; tr++) {
    const g = new THREE.BufferGeometry().setFromPoints(pts[tr]);
    group.add(new THREE.Line(g, wireMat));
  }
  // 吊弦（地下隧道内采用刚性/短吊弦 0.85 m，避免刺穿盾构拱顶）
  const drop = [];
  for (let s = 0; s <= route.length; s += 24) {
    const f = route.frameAt(s);
    const dropH = f.pos.y < -1.7 ? 0.85 : 1.15;
    for (let tr = 0; tr < 2; tr++) {
      const lat = tr === 0 ? -TRACK_LAT : TRACK_LAT;
      const a = f.pos.clone().addScaledVector(f.right, lat).addScaledVector(f.up, 4.85);
      const b = a.clone().add(new THREE.Vector3(0, dropH, 0));
      drop.push(a, b);
    }
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(drop), wireMat));

  // 支柱（仅在无隧道区段，按空间分段建多个小 InstancedMesh，配合视锥剔除避免整条线数千根支柱同帧提交）
  const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7.4, 6);
  const armGeo = new THREE.BoxGeometry(4.4, 0.09, 0.09);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x565b5d, roughness: 0.6, metalness: 0.5 });
  const tunnelList = (route._tunnelRuns && route._tunnelRuns.length) ? route._tunnelRuns : tunnelRanges(route);
  const inTunnelS = (s) => tunnelList.some(r => s >= route.S[r.a] - 2 && s <= route.S[r.b] + 2);
  const noPoleStList = (route.stations || []).filter(st => st.y < -2 || isOpenCutStation(st));
  const phSt = (route.platHalf || PLATFORM_HALF) + 6;
  const positions = [];
  for (let s = 30; s < route.length; s += 26) {
    const i = Math.round(s / route.ds);
    if (route.P[i].y < -2.2 && !isOpenCutAtS(route, s)) continue;
    if (inTunnelS(s)) continue;
    if (noPoleStList.some(st => Math.abs(s - st.s) <= phSt)) continue;
    for (const side of [-1, 1]) {
      positions.push({ s, side });
    }
  }
  const CAT_CHUNK = 40;
  const d = new THREE.Object3D();
  const armBasis = new THREE.Matrix4();
  const basePos = new THREE.Vector3();
  const armPos = new THREE.Vector3();
  for (let c0 = 0; c0 < positions.length; c0 += CAT_CHUNK) {
    const cnt = Math.min(CAT_CHUNK, positions.length - c0);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, cnt);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, cnt);
    for (let j = 0; j < cnt; j++) {
      const p = positions[c0 + j];
      const f = route.frameAt(p.s);
      const inOpenCut = isOpenCutAtS(route, p.s);
      const poleLat = inOpenCut ? (TRACK_LAT + 2.85) : (TRACK_LAT + 3.4);
      basePos.copy(f.pos).addScaledVector(f.right, p.side * poleLat);
      basePos.y = inOpenCut ? (f.pos.y - 0.5) : Math.max(0, basePos.y - 0.5);
      d.position.set(basePos.x, basePos.y + 3.7, basePos.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      poles.setMatrixAt(j, d.matrix);
      armPos.copy(f.pos).addScaledVector(f.right, p.side * (TRACK_LAT + 2.1)).addScaledVector(f.up, 5.55);
      d.position.copy(armPos);
      armBasis.makeBasis(f.right, f.up, f.tan);
      d.quaternion.setFromRotationMatrix(armBasis);
      d.scale.set(p.side, 1, 1);
      d.updateMatrix();
      arms.setMatrixAt(j, d.matrix);
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    poles.frustumCulled = true; poles.computeBoundingSphere();
    arms.frustumCulled = true; arms.computeBoundingSphere();
    group.add(poles, arms);
  }
}

/* ---------------- 下沉式露天切土站判定与引道区间 ---------------- */
function isOpenCutStation(st) {
  return !!(st && st.elevType === 'at_grade' && st.y < -0.5);
}

function openCutRanges(route) {
  if (!route || !route.P || !route.stations) return [];
  const raw = [];
  const ph = (route.platHalf || PLATFORM_HALF) + 6;
  for (let si = 0; si < route.stations.length; si++) {
    const st = route.stations[si];
    if (!isOpenCutStation(st)) continue;
    const center = clamp(Math.round(st.s / route.ds), 0, route.N);
    let a = center, b = center;
    while (a > 0) {
      const yPrev = route.P[a - 1].y;
      if (yPrev < -4.5) break;
      if (yPrev >= 0.30 && Math.abs(route.S[a - 1] - st.s) > ph) break;
      a--;
    }
    while (b < route.N) {
      const yNext = route.P[b + 1].y;
      if (yNext < -4.5) break;
      if (yNext >= 0.30 && Math.abs(route.S[b + 1] - st.s) > ph) break;
      b++;
    }
    raw.push({ a, b, stationIndices: [si] });
  }
  if (!raw.length) return [];
  raw.sort((x, y) => x.a - y.a);
  const merged = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r.a <= last.b + 2) {
      last.b = Math.max(last.b, r.b);
      last.stationIndices.push(...r.stationIndices);
    } else {
      merged.push({ a: r.a, b: r.b, stationIndices: r.stationIndices.slice() });
    }
  }
  return merged;
}

function isOpenCutAtS(route, s) {
  const list = (route && route._openCutRuns) || [];
  return list.some(oc => s >= route.S[oc.a] - 0.5 && s <= route.S[oc.b] + 0.5);
}

/* ---------------- 隧道 ---------------- */
function tunnelRanges(route) {
  const openCuts = openCutRanges(route);
  route._openCutRuns = openCuts;
  const runs = [];
  let cur = null;
  const skipHalf = (route.platHalf || PLATFORM_HALF) + 2;
  const skip = route.stations.filter(s => s.y < -2 && !isOpenCutStation(s)).map(s => [s.s - skipHalf, s.s + skipHalf]);
  for (let i = 0; i <= route.N; i += 1) {
    const s = route.S[i];
    const inSkip = skip.some(([a, b]) => s > a && s < b) || openCuts.some(oc => i >= oc.a && i <= oc.b);
    const isT = route.P[i].y < -1.7 && !inSkip;
    if (isT && !cur) cur = { a: i, b: i };
    else if (isT && cur) cur.b = i;
    else if (!isT && cur) { if (cur.b - cur.a > 3) runs.push(cur); cur = null; }
  }
  if (cur && cur.b - cur.a > 3) runs.push(cur);
  return runs;
}

/* 沿线路生成一条「面向下」的发光带（隧道灯带）。
   原来是 THREE.Line（1 像素线宽），在 1080p 以上会细到看不见，
   而且在弯道里会因线段角度变化而闪烁。改成实心带状几何：
   每个采样点向左右各扩展 width/2，相邻两点之间连成两个三角形。 */
function ceilingRibbon(route, a, b, width, yOff, mat, step) {
  const pos = [];
  const idx = [];
  const st = step || 2;
  let n = 0;
  for (let i = a; i <= b; i += st) {
    const p = route.P[i], u = route.U[i], r = route.R[i];
    const cx = p.x + u.x * yOff, cy = p.y + u.y * yOff, cz = p.z + u.z * yOff;
    const hw = width / 2;
    pos.push(cx - r.x * hw, cy - r.y * hw, cz - r.z * hw);
    pos.push(cx + r.x * hw, cy + r.y * hw, cz + r.z * hw);
    if (n > 0) {
      const k = (n - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

/* 隧道壁烟熏带：沿线路在两侧拱腰以上各铺一条竖直窄带，两条带合并成一个 mesh。
    每段隧道只多一个 draw call，贴图由 texTunnelSoot（TEX_CACHE）提供。 */
function tunnelSootBand(route, a, b, R, y0, y1, mat, step) {
  const pos = [], uv = [], idx = [];
  const st = step || 3;
  let n = 0;
  for (let i = a; i <= b; i += st) {
    const p = route.P[i], u = route.U[i], r = route.R[i];
    const s = route.S[i];
    for (const side of [-1, 1]) {
      const lat = side * (R - 0.03);
      for (const y of [y0, y1]) {
        pos.push(p.x + r.x * lat + u.x * y, p.y + r.y * lat + u.y * y, p.z + r.z * lat + u.z * y);
        uv.push(s / 6, (y - y0) / (y1 - y0));
      }
    }
    if (n > 0) {
      const k = (n - 1) * 4;
      idx.push(k, k + 4, k + 1, k + 1, k + 4, k + 5);
      idx.push(k + 2, k + 3, k + 6, k + 3, k + 7, k + 6);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

/* ---------------- 隧道统一断面参数（供隧道、洞门、信号灯与照明共用） ---------------- */
function tunnelGeometrySpec(route) {
  const carW = (route && route.spec && route.spec.carW) || CAR_W;
  const extraCarHalf = Math.max(0, (carW - 3.0) * 0.5);
  const boreR = +(3.55 + extraCarHalf * 1.4).toFixed(3);      // 标准内径 7.10 m（R=3.55），CRHC 宽体 7.52 m（R=3.76）
  const boreCy = +(2.48 + extraCarHalf * 0.4).toFixed(3);     // 圆心 y=2.48 m，拱顶 6.03 m（CRHC 6.30 m）
  const boxHalfW = +(9.65 + extraCarHalf * 1.4).toFixed(3);   // 明挖矩形箱涵半宽 9.65 m（右墙距轨中 3.93 m），CRHC 9.86 m
  const boxH = +(6.45 + extraCarHalf * 0.4).toFixed(3);       // 明挖矩形箱涵净高 6.45 m（拱顶上方留足 0.42 m 实体隔墙过梁）
  const floorY = -0.298;                                      // 洞内满铺底板顶面（紧贴道床 -0.290 无暗沟与 Z-fighting）
  const sigOffTunnel = +(boreR - 0.50).toFixed(3);            // 隧道信号灯紧贴右壁（标准 3.05 m / CRHC 3.26 m，壁挂悬臂约 0.31 m）
  const sigOffOpen = +(2.08 + extraCarHalf).toFixed(3);       // 地面/高架信号灯中心距轨中 2.08 m（CRHC 2.23 m，磁浮 2.43 m）
  return { carW, extraCarHalf, boreR, boreCy, boxHalfW, boxH, floorY, sigOffTunnel, sigOffOpen };
}

function tunnelPortalBoxLen() { return 38; }

function isDaylightPortalEnd(route, idx, dir) {
  if (!route || !route.P) return false;
  if ((dir < 0 && idx <= 4) || (dir > 0 && idx >= route.N - 4)) return false;
  const adj = clamp(idx + dir, 0, route.N);
  return route.P[adj].y >= -1.7;
}

function isTunnelBoxAtS(route, s, runs) {
  if (!route) return false;
  if (isOpenCutAtS(route, s)) return false;
  if (s < 210 || s > route.length - 210) return true;
  for (const st of (route.stations || [])) {
    if (st.y < -2 && !isOpenCutStation(st) && Math.abs(s - st.s) <= 155) return true;
  }
  const pLen = tunnelPortalBoxLen();
  const list = runs || route._tunnelRuns || [];
  for (const run of list) {
    const sA = route.S[run.a], sB = route.S[run.b];
    if (s < sA - 1 || s > sB + 1) continue;
    if (isDaylightPortalEnd(route, run.a, -1) && s - sA <= pLen) return true;
    if (isDaylightPortalEnd(route, run.b, 1) && sB - s <= pLen) return true;
  }
  return false;
}

function tunnelContextAt(route, s) {
  const spec = tunnelGeometrySpec(route);
  if (!route) return { kind: 'atgrade', spec, station: null };
  const ph = route.platHalf || PLATFORM_HALF;
  for (const st of (route.stations || [])) {
    const half = Math.max(ph, (st.platformLen || 0) * 0.5) + 4;
    if (Math.abs(s - st.s) <= half) {
      const outer = st.topology === 'side' || st.topology === 'double_island';
      return { kind: outer ? 'station_outer' : 'station_island', spec, station: st };
    }
  }
  const f = route.frameAt(s);
  const runs = route._tunnelRuns || [];
  for (const run of runs) {
    if (s >= route.S[run.a] - 0.5 && s <= route.S[run.b] + 0.5) {
      return { kind: isTunnelBoxAtS(route, s, runs) ? 'box' : 'bore', spec, station: null };
    }
  }
  if (f.pos.y < -1.7) return { kind: isTunnelBoxAtS(route, s, runs) ? 'box' : 'bore', spec, station: null };
  if (f.pos.y > 3.2) return { kind: 'elevated', spec, station: null };
  return { kind: 'atgrade', spec, station: null };
}

/* 盾构始发/接收端头隔墙（明挖矩形箱涵 → 双洞圆形盾构过渡封口，消除空洞与悬空管片边） */
function boreBulkheadGeo(spec) {
  const { boxHalfW, boxH, boreR, boreCy, floorY } = spec;
  const key = `BORE_BULK|${boxHalfW}|${boxH}|${boreR}|${boreCy}|${floorY}`;
  return shapeCached(key, () => {
    const shape = new THREE.Shape();
    const ox = boxHalfW + 0.28, oy0 = floorY - 0.16, oy1 = boxH + 0.24;
    shape.moveTo(-ox, oy0);
    shape.lineTo(ox, oy0);
    shape.lineTo(ox, oy1);
    shape.lineTo(-ox, oy1);
    shape.closePath();
    const rHole = boreR - 0.04;
    const yBot = floorY - 0.02;
    const sinA = clamp((yBot - boreCy) / rHole, -0.96, 0.96);
    const aBot = Math.asin(sinA);
    const aLeft = Math.PI - aBot;
    const aRight = aBot;
    for (const side of [-1, 1]) {
      const cx = side * TRACK_LAT;
      const hole = new THREE.Path();
      hole.moveTo(cx + rHole * Math.cos(aLeft), yBot);
      hole.absarc(cx, boreCy, rHole, aLeft, aRight, true);
      hole.lineTo(cx + rHole * Math.cos(aLeft), yBot);
      hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.15, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, -0.575);
    return geo;
  });
}

/* ---------------- 隧道：双洞单线圆形盾构 + 车站/洞口明挖矩形箱涵 + U 型槽洞口坡道 ---------------- */
function buildPortals(route, group, runs, spec) {
  const sp = spec || tunnelGeometrySpec(route);
  const { boxHalfW, boxH, floorY } = sp;
  const portalGantryMat = sharedMat('portal_gantry', () => new THREE.MeshStandardMaterial({
    color: 0x3b444a, roughness: 0.55, metalness: 0.45
  }));
  const railPipeMat = MAT.metal;
  for (const run of runs) {
    for (const [idx, dir] of [[run.a, -1], [run.b, 1]]) {
      // 仅在地面明挖出入洞口或全线地下端头建洞门；地下车站端头已有车站端墙，不叠建露天洞门与 U 型槽
      const nearBoundary = (dir < 0 && idx <= 4) || (dir > 0 && idx >= route.N - 4);
      const isDaylight = isDaylightPortalEnd(route, idx, dir);
      if (!nearBoundary && !isDaylight) continue;
      const f = route.frameAt(route.S[idx]);
      const frame = new THREE.Group();
      frame.position.copy(f.pos);
      frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
      const addPart = (geo, mat, x, y, z) => {
        const b = new THREE.Mesh(geo, mat);
        b.position.set(x, y, z);
        frame.add(b);
      };
      // 明挖矩形敞口门框（净宽 2*boxHalfW、净高 boxH，与洞内明挖箱涵严丝合缝无漏空）
      const pierH = boxH + 1.35;
      addPart(RBOX(2 * boxHalfW + 3.0, 1.45, 2.5, 0.08), MAT.concrete, 0, boxH + 0.62, 0);
      addPart(RBOX(2 * boxHalfW + 3.3, 0.34, 2.75, 0.06), MAT.concreteDark, 0, boxH + 1.44, 0);
      addPart(RBOX(2 * boxHalfW + 0.16, 0.36, 0.45, 0.04), MAT.concreteDark, 0, boxH + 0.02, dir * 1.06);
      for (const side of [-1, 1]) {
        addPart(RBOX(1.35, pierH, 2.4, 0.08), MAT.concrete, side * (boxHalfW + 0.68), pierH * 0.5 - 0.42, 0);
        addPart(RBOX(0.32, boxH + 0.35, 0.45, 0.04), MAT.concreteDark, side * (boxHalfW + 0.12), boxH * 0.5 - 0.15, dir * 1.06);
        addPart(RBOX(0.24, 2.8, 0.14, 0.03), MAT.safety, side * (boxHalfW + 0.30), 1.45, dir * 1.24);
      }
      group.add(frame);

      if (nearBoundary) continue;

      // U 型槽明挖敞开段挡土墙（与洞口明挖箱涵同宽，向外延伸约 90 m 直至地面标高以上防淹挡坎）
      const iFrom = clamp(idx, 0, route.N);
      const stepN = clamp(Math.round(90 / route.ds), 6, 48);
      const ia = dir > 0 ? iFrom : Math.max(0, iFrom - stepN);
      const ib = dir > 0 ? Math.min(route.N, iFrom + stepN) : iFrom;
      if (ib - ia >= 3) {
        const uHalf = boxHalfW + 0.55;
        const wIn = boxHalfW - 0.08, wOut = boxHalfW + 0.52;
        const uFloor = [[-uHalf, -0.95], [-uHalf, floorY - 0.08], [uHalf, floorY - 0.08], [uHalf, -0.95]];
        group.add(extrudeAlong(route, ia, ib, uFloor, MAT.concreteDark, { step: 2, uScale: 4, vScale: 5 }));
        for (const side of [-1, 1]) {
          const wallProf = [[side * wIn, -0.45], [side * wIn, 3.45], [side * wOut, 3.45], [side * wOut, -0.45]];
          const pipeProf = [[side * (wIn + 0.20), 3.88], [side * (wIn + 0.38), 3.88], [side * (wIn + 0.38), 3.99], [side * (wIn + 0.20), 3.99]];
          group.add(extrudeAlong(route, ia, ib, wallProf, MAT.concrete, { step: 2, uScale: 4, vScale: 5 }));
          group.add(extrudeAlong(route, ia, ib, pipeProf, railPipeMat, { step: 3, uScale: 1, vScale: 2 }));
        }
        // 出入洞防淹门门架横梁
        const fGate = route.frameAt(route.S[clamp(idx + dir * 2, 0, route.N)]);
        const gate = new THREE.Group();
        gate.position.copy(fGate.pos);
        gate.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fGate.right, fGate.up, fGate.tan));
        const addG = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); gate.add(m); };
        const gSpan = 2 * boxHalfW + 1.2;
        addG(RBOX(gSpan, 0.55, 0.65, 0.04), portalGantryMat, 0, 5.75, 0);
        addG(RBOX(gSpan, 0.14, 0.68, 0.02), MAT.safety, 0, 5.42, 0);
        group.add(gate);
      }
    }
  }
}

function buildTunnels(route, group) {
  const runs = tunnelRanges(route);
  route._tunnelRuns = runs;
  if (!runs.length) return;

  const spec = tunnelGeometrySpec(route);
  const { boreR, boreCy, boxHalfW, boxH, floorY, extraCarHalf } = spec;
  const xAtY = (y) => {
    const dy = y - boreCy;
    return Math.sqrt(Math.max(0.01, boreR * boreR - dy * dy));
  };
  const boreFootX = xAtY(floorY);
  const sinFoot = clamp((floorY - boreCy) / boreR, -0.96, 0.96);
  const aBot = Math.asin(sinFoot);
  const aLeft = Math.PI - aBot;
  const aRight = aBot;
  const boreStep = 20;

  // 双洞圆形盾构断面（±TRACK_LAT 居中，沿完整圆弧落至道床底板 y = -0.298，左右完全对称）
  const makeBoreProf = (side) => {
    const prof = [];
    for (let k = 0; k <= boreStep; k++) {
      const a = aLeft + (aRight - aLeft) * (k / boreStep);
      prof.push([side * TRACK_LAT + boreR * Math.cos(a), boreCy + boreR * Math.sin(a)]);
    }
    return prof;
  };
  const boreProfL = makeBoreProf(-1), boreProfR = makeBoreProf(1);
  // 每洞墙到墙满铺整体混凝土仰拱底板（消除外侧轨旁暗沟与道床落差，左右与钢轨对称）
  const makeBoreFloorProf = (side) => {
    const fh = boreFootX + 0.08;
    return [
      [side * TRACK_LAT - fh, floorY - 0.14],
      [side * TRACK_LAT - fh, floorY],
      [side * TRACK_LAT + fh, floorY],
      [side * TRACK_LAT + fh, floorY - 0.14]
    ];
  };
  const boreFloorL = makeBoreFloorProf(-1), boreFloorR = makeBoreFloorProf(1);

  // 车站/渡线/洞口咽喉明挖矩形箱涵（墙到墙满铺底板 + 对称宽净空）
  const boxProf = [[-boxHalfW, floorY], [-boxHalfW, boxH], [boxHalfW, boxH], [boxHalfW, floorY]];
  const boxFloorProf = [[-boxHalfW - 0.05, floorY - 0.14], [-boxHalfW - 0.05, floorY], [boxHalfW + 0.05, floorY], [boxHalfW + 0.05, floorY - 0.14]];

  const stripMat = sharedMat('tunnel_led_strip', () => new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 1.42, 1.28), toneMapped: false, fog: false, side: THREE.DoubleSide
  }));
  const stripSubtleMat = sharedMat('tunnel_led_subtle', () => new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 1.02, 1.08), toneMapped: false, fog: false, side: THREE.DoubleSide
  }));
  const walkwayMat = MAT.concreteDark;
  const cableMat = MAT.darkMetal;
  const lampGeo = new THREE.BoxGeometry(0.45, 0.08, 0.30);
  const cpInnerWallX = TRACK_LAT - xAtY(1.35);
  const cpWidth = Math.max(2.6, cpInnerWallX * 2 + 0.20);
  const cpArchGeo = RBOX(cpWidth, 3.0, 1.8, 0.12);
  const cpFrameGeo = RBOX(0.18, 2.38, 1.50, 0.03);
  const cpDoorGeo = RBOX(0.10, 2.20, 1.24, 0.03);
  const bulkheadGeo = boreBulkheadGeo(spec);

  const ledY = boreCy + boreR * 0.44; // 约 y=4.04 m，两侧拱腰对称贴壁导光带
  const ledXWall = xAtY(ledY) - 0.04;
  const walkInX = Math.min(boreFootX - 0.06, 2.12 + extraCarHalf);
  const walkTopX = xAtY(0.72) + 0.05;
  const benchInX = Math.min(boreFootX - 0.04, 2.16 + extraCarHalf);
  const benchTopX = xAtY(0.32) + 0.05;
  const cableY1 = 1.12, cableY2 = 1.46;
  const cableX1 = xAtY(cableY1) - 0.06, cableX2 = xAtY(cableY2) - 0.06;
  const signY = 2.05;
  const signInnerX = xAtY(signY) - 0.05;

  for (const run of runs) {
    // 把连续隧道切分为「箱涵咽喉段」与「标准双洞圆形盾构段」（共享精确边界点，由始发隔墙无缝衔接）
    const subSpans = [];
    let curSub = null;
    for (let i = run.a; i <= run.b; i++) {
      const box = isTunnelBoxAtS(route, route.S[i], runs);
      if (!curSub || curSub.box !== box) {
        if (curSub) { curSub.b = i; subSpans.push(curSub); }
        curSub = { a: i, b: i, box };
      } else {
        curSub.b = i;
      }
    }
    if (curSub) subSpans.push(curSub);

    const lampPositions = [];
    const crossPassPositions = [];
    const exitSignItems = [];

    for (let si = 0; si < subSpans.length; si++) {
      const sp = subSpans[si];
      if (sp.b - sp.a < 2) continue;

      // 箱涵 ↔ 圆形盾构边界：放置混凝土始发/接收端头隔墙封口
      if (si > 0 && subSpans[si - 1].box !== sp.box) {
        const fB = route.frameAt(route.S[sp.a]);
        const bulk = new THREE.Mesh(bulkheadGeo, MAT.concreteDark);
        bulk.position.copy(fB.pos);
        bulk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fB.right, fB.up, fB.tan));
        group.add(bulk);
      }

      if (sp.box) {
        group.add(extrudeAlong(route, sp.a, sp.b, boxProf, MAT.tunnel, { step: 2, uScale: 4.5, vScale: 6.0, closed: false }));
        group.add(extrudeAlong(route, sp.a, sp.b, boxFloorProf, MAT.concrete, { step: 2, uScale: 4.0, vScale: 5.0 }));
        // 双线正上方对称顶灯带（与双洞盾构拱顶视线对齐）
        for (const side of [-1, 1]) {
          const lx = side * TRACK_LAT;
          const ribProf = [[lx - 0.11, boxH - 0.10], [lx + 0.11, boxH - 0.10], [lx + 0.11, boxH - 0.05], [lx - 0.11, boxH - 0.05]];
          group.add(extrudeAlong(route, sp.a, sp.b, ribProf, stripMat, { step: 3, uScale: 1, vScale: 4 }));
        }
        for (let s = route.S[sp.a] + 10; s < route.S[sp.b] - 6; s += 24) {
          lampPositions.push({ s, lat: -TRACK_LAT, y: boxH - 0.16 });
          lampPositions.push({ s, lat: TRACK_LAT, y: boxH - 0.16 });
        }
      } else {
        // 标准区间：双洞圆形 TBM 管片衬砌 + 满铺混凝土仰拱底板 + 内侧疏散走道 + 外侧电缆检修台与桥架 + 双侧贴壁导光带
        group.add(extrudeAlong(route, sp.a, sp.b, boreProfL, MAT.tunnel, { step: 2, uScale: 4.0, vScale: 4.5, closed: false }));
        group.add(extrudeAlong(route, sp.a, sp.b, boreProfR, MAT.tunnel, { step: 2, uScale: 4.0, vScale: 4.5, closed: false }));
        group.add(extrudeAlong(route, sp.a, sp.b, boreFloorL, MAT.concrete, { step: 2, uScale: 3.0, vScale: 4.5 }));
        group.add(extrudeAlong(route, sp.a, sp.b, boreFloorR, MAT.concrete, { step: 2, uScale: 3.0, vScale: 4.5 }));

        for (const side of [-1, 1]) {
          const cx = side * TRACK_LAT;
          // 内侧应急疏散平台（紧贴内侧盾构管片弧面，距轨中 >=2.26 m 远离车体）
          const walkProf = [
            [cx - side * (boreFootX + 0.04), floorY],
            [cx - side * walkTopX, 0.72],
            [cx - side * walkInX, 0.72],
            [cx - side * walkInX, floorY]
          ];
          group.add(extrudeAlong(route, sp.a, sp.b, walkProf, walkwayMat, { step: 3, uScale: 2, vScale: 4 }));

          // 外侧低矮电缆台座 + 双道贴壁电缆托架（对称勾勒右侧空间并给司机右侧清晰深度参照，不侵入信号灯高度）
          const benchProf = [
            [cx + side * benchInX, floorY],
            [cx + side * benchInX, 0.32],
            [cx + side * benchTopX, 0.32],
            [cx + side * (boreFootX + 0.05), floorY]
          ];
          group.add(extrudeAlong(route, sp.a, sp.b, benchProf, walkwayMat, { step: 3, uScale: 2, vScale: 4 }));
          for (const [cy, cxOff] of [[cableY1, cableX1], [cableY2, cableX2]]) {
            const cLat = cx + side * cxOff;
            const cProf = [[cLat - 0.045, cy - 0.04], [cLat + 0.045, cy - 0.04], [cLat + 0.045, cy + 0.04], [cLat - 0.045, cy + 0.04]];
            group.add(extrudeAlong(route, sp.a, sp.b, cProf, cableMat, { step: 4, uScale: 1, vScale: 4 }));
          }

          // 左右拱腰贴壁导光带（内侧暖白主灯带 + 外侧柔和冷白轮廓带，彻底消除右侧黑洞压迫感）
          const ledIn = cx - side * ledXWall;
          const ledInProf = [[ledIn - 0.035, ledY - 0.055], [ledIn + 0.035, ledY - 0.055], [ledIn + 0.035, ledY + 0.055], [ledIn - 0.035, ledY + 0.055]];
          group.add(extrudeAlong(route, sp.a, sp.b, ledInProf, stripMat, { step: 3, uScale: 1, vScale: 4 }));
          const ledOut = cx + side * ledXWall;
          const ledOutProf = [[ledOut - 0.03, ledY - 0.04], [ledOut + 0.03, ledY - 0.04], [ledOut + 0.03, ledY + 0.04], [ledOut - 0.03, ledY + 0.04]];
          group.add(extrudeAlong(route, sp.a, sp.b, ledOutProf, stripSubtleMat, { step: 3, uScale: 1, vScale: 4 }));

          for (let s = route.S[sp.a] + 12; s < route.S[sp.b] - 10; s += 24) {
            lampPositions.push({ s, lat: cx, y: boreCy + boreR - 0.16 });
          }
          // 疏散绿标牌（仅设于圆洞段内侧管片贴壁处，上下行双洞均有，不悬空于箱涵段）
          for (let s = route.S[sp.a] + 35; s < route.S[sp.b] - 30; s += 120) {
            exitSignItems.push({ s, side });
          }
        }
        // 每 480 m 设置区间防灾联络通道（Cross-Passage，远离箱涵端头）
        for (let s = route.S[sp.a] + 240; s < route.S[sp.b] - 120; s += 480) {
          crossPassPositions.push(s);
        }
      }
    }

    // 环向隧道灯 InstancedMesh
    if (lampPositions.length) {
      const lamps = new THREE.InstancedMesh(lampGeo, MAT.lampWarm, lampPositions.length);
      const d = new THREE.Object3D();
      lampPositions.forEach((lp, k) => {
        const f = route.frameAt(lp.s);
        d.position.copy(f.pos).addScaledVector(f.right, lp.lat).addScaledVector(f.up, lp.y);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
        d.updateMatrix();
        lamps.setMatrixAt(k, d.matrix);
      });
      lamps.instanceMatrix.needsUpdate = true;
      lamps.frustumCulled = true;
      lamps.computeBoundingSphere();
      group.add(lamps);
    }

    // 联络通道门框、防火门体与疏散标识（紧贴内侧盾构管片壁）
    if (crossPassPositions.length) {
      const cpMesh = new THREE.InstancedMesh(cpArchGeo, MAT.concreteDark, crossPassPositions.length);
      const cpFrames = new THREE.InstancedMesh(cpFrameGeo, MAT.darkMetal, crossPassPositions.length * 2);
      const cpDoors = new THREE.InstancedMesh(cpDoorGeo, MAT.metal, crossPassPositions.length * 2);
      const cpSigns = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.34, 0.68), MAT.exitSign, crossPassPositions.length * 2);
      const d = new THREE.Object3D();
      const cpSignX = TRACK_LAT - xAtY(2.58) + 0.03;
      crossPassPositions.forEach((s, i) => {
        const f = route.frameAt(s);
        d.position.copy(f.pos).addScaledVector(f.up, 1.48);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
        d.updateMatrix();
        cpMesh.setMatrixAt(i, d.matrix);
        for (let si = 0; si < 2; si++) {
          const sd = si === 0 ? -1 : 1;
          d.position.copy(f.pos).addScaledVector(f.right, sd * (cpInnerWallX + 0.04)).addScaledVector(f.up, 1.32);
          d.updateMatrix();
          cpFrames.setMatrixAt(i * 2 + si, d.matrix);
          d.position.copy(f.pos).addScaledVector(f.right, sd * (cpInnerWallX + 0.09)).addScaledVector(f.up, 1.28);
          d.updateMatrix();
          cpDoors.setMatrixAt(i * 2 + si, d.matrix);
          d.position.copy(f.pos).addScaledVector(f.right, sd * cpSignX).addScaledVector(f.up, 2.58);
          d.updateMatrix();
          cpSigns.setMatrixAt(i * 2 + si, d.matrix);
        }
      });
      [cpMesh, cpFrames, cpDoors, cpSigns].forEach(m => { m.instanceMatrix.needsUpdate = true; m.frustumCulled = true; m.computeBoundingSphere(); group.add(m); });
    }

    // 贴壁疏散绿标牌（单批 InstancedMesh，零额外 draw call）
    if (exitSignItems.length) {
      const signGeo = new THREE.BoxGeometry(0.04, 0.30, 0.64);
      const signs = new THREE.InstancedMesh(signGeo, MAT.exitSign, exitSignItems.length);
      const d = new THREE.Object3D();
      exitSignItems.forEach((it, k) => {
        const f = route.frameAt(it.s);
        const lat = it.side * (TRACK_LAT - signInnerX);
        d.position.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(f.up, signY);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
        d.updateMatrix();
        signs.setMatrixAt(k, d.matrix);
      });
      signs.instanceMatrix.needsUpdate = true;
      signs.frustumCulled = true;
      signs.computeBoundingSphere();
      group.add(signs);
    }
  }
  buildPortals(route, group, runs, spec);
  buildOpenCutTrenches(route, group, spec);
}

/* 下沉切土敞开引道 U 型槽：避让车站范围，挡土墙顶随当地地形保持在世界地面 y=0 以上 +0.40 m */
function buildOpenCutTrenches(route, group, spec) {
  const openCuts = (route && route._openCutRuns) || openCutRanges(route);
  if (!openCuts.length || !route.P || !route.R) return;
  const sp = spec || tunnelGeometrySpec(route);
  const ph = route.platHalf || PLATFORM_HALF;
  const halfW = sp.boxHalfW - 0.12;
  const outW = sp.boxHalfW + 0.52;
  const skipSpans = openCuts.flatMap(oc => oc.stationIndices).map(si => {
    const st = route.stations[si];
    return [st.s - (ph + 4), st.s + (ph + 4)];
  });

  const buildStrip = (ia, ib, floorY, sideSign) => {
    const pos = [], uv = [], idx = [];
    const st = 2;
    let ring = 0;
    for (let i = ia; i <= ib; i += st) {
      const k = Math.min(ib, i);
      const p = route.P[k], u = route.U[k], r = route.R[k], s = route.S[k];
      const topH = Math.max(0.65, -p.y + 0.40);
      const pts = sideSign === 0
        ? [[-outW, floorY - 0.18], [-outW, floorY], [outW, floorY], [outW, floorY - 0.18]]
        : [
            [sideSign * halfW, -0.45],
            [sideSign * halfW, topH],
            [sideSign * outW, topH],
            [sideSign * outW, -0.45]
          ];
      for (let m = 0; m < pts.length; m++) {
        pos.push(p.x + r.x * pts[m][0] + u.x * pts[m][1], p.y + r.y * pts[m][0] + u.y * pts[m][1], p.z + r.z * pts[m][0] + u.z * pts[m][1]);
        uv.push(m / 3, s / 6);
      }
      if (ring > 0) {
        const b = (ring - 1) * 4;
        for (let m = 0; m < 3; m++) {
          const a = b + m, c = b + 4 + m;
          idx.push(a, c, a + 1, a + 1, c, c + 1);
        }
      }
      ring++;
      if (k === ib) break;
    }
    if (ring < 2) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return new THREE.Mesh(g, sideSign === 0 ? MAT.concreteDark : MAT.concrete);
  };

  for (const oc of openCuts) {
    const segs = [];
    let curA = null;
    for (let i = oc.a; i <= oc.b; i++) {
      const s = route.S[i];
      const inSt = skipSpans.some(([a, b]) => s > a && s < b);
      if (!inSt && curA == null) curA = Math.max(oc.a, i - 1);
      else if (inSt && curA != null) { if (i - curA >= 2) segs.push([curA, Math.min(oc.b, i)]); curA = null; }
    }
    if (curA != null && oc.b - curA >= 2) segs.push([curA, oc.b]);
    for (const [ia, ib] of segs) {
      const floorM = buildStrip(ia, ib, -0.34, 0);
      if (floorM) group.add(floorM);
      for (const sd of [-1, 1]) {
        const wallM = buildStrip(ia, ib, -0.34, sd);
        if (wallM) group.add(wallM);
      }
    }
  }
}

/* ---------------- 高架 ---------------- */
function buildViaduct(route, group) {
  const deckProf = [[-7.4, -0.34], [-7.35, -1.15], [-6.2, -1.55], [6.2, -1.55], [7.35, -1.15], [7.4, -0.34]];
  const rawRuns = [];
  let cur = null;
  for (let i = 0; i <= route.N; i++) {
    const on = route.P[i].y > 3.2;
    if (on && !cur) cur = { a: i, b: i };
    else if (on && cur) cur.b = i;
    else if (!on && cur) { if (cur.b - cur.a > 4) rawRuns.push(cur); cur = null; }
  }
  if (cur && cur.b - cur.a > 4) rawRuns.push(cur);
  /* 长高架段（如 16 号线全线高架）按约 900 m 切块，配合 computeBoundingSphere 让桥墩支持视锥剔除 */
  const runs = [];
  const RUN_SLICE = 140;
  for (const r of rawRuns) {
    for (let a = r.a; a < r.b; a += RUN_SLICE) {
      const b = Math.min(r.b, a + RUN_SLICE);
      if (b - a > 2) runs.push({ a, b });
    }
  }
  const pierGeo = new THREE.CylinderGeometry(0.95, 1.08, 1, 12);
  const capGeo = new RoundedBoxGeometry(9.6, 1.1, 1.6, 1, 0.16);
  const plinthGeo = new THREE.BoxGeometry(2.5, 0.55, 2.5);
  const padGeo = new THREE.BoxGeometry(1.3, 0.24, 1.0);
  const pierMat = MAT.concrete;
  const elevHallZones = (route.stations || [])
    .filter(st => st && !st.synthetic && st.y >= 8.0)
    .map(st => {
      const stopS = st.stopS != null ? st.stopS : (st.s || 0);
      return { s0: stopS - 54, s1: stopS + 54, isIsland: (st.topology || 'island') === 'island' };
    });
  const splitRunByZones = (iA, iB, zones) => {
    let segs = [{ a: iA, b: iB, zone: null }];
    for (const z of zones) {
      const za = clamp(Math.floor(z.s0 / route.ds), iA, iB);
      const zb = clamp(Math.ceil(z.s1 / route.ds), iA, iB);
      if (zb - za < 2) continue;
      const next = [];
      for (const seg of segs) {
        if (seg.zone || zb <= seg.a || za >= seg.b) { next.push(seg); continue; }
        if (za - seg.a > 2) next.push({ a: seg.a, b: za, zone: null });
        next.push({ a: Math.max(seg.a, za), b: Math.min(seg.b, zb), zone: z });
        if (seg.b - zb > 2) next.push({ a: zb, b: seg.b, zone: null });
      }
      segs = next;
    }
    return segs.filter(s => s.b - s.a > 2);
  };
  const deckSplitL = [[-7.4, -0.34], [-7.35, -1.15], [-6.2, -1.55], [-3.9, -1.55], [-3.9, -0.34]];
  const deckSplitR = [[3.9, -0.34], [3.9, -1.55], [6.2, -1.55], [7.35, -1.15], [7.4, -0.34]];

  for (const run of runs) {
    for (const seg of splitRunByZones(run.a, run.b, elevHallZones.filter(z => z.isIsland))) {
      if (seg.zone) {
        group.add(extrudeAlong(route, seg.a, seg.b, deckSplitL, MAT.concrete, { step: 2, uScale: 5, vScale: 5 }));
        group.add(extrudeAlong(route, seg.a, seg.b, deckSplitR, MAT.concrete, { step: 2, uScale: 5, vScale: 5 }));
      } else {
        group.add(extrudeAlong(route, seg.a, seg.b, deckProf, MAT.concrete, { step: 2, uScale: 5, vScale: 5 }));
      }
    }
    // 双岛四线越行站加宽桥梁箱梁翼缘板（避让高架桥下站厅，仅承托车站两端过渡区）
    for (const sr of (route.sidingRanges || [])) {
      const ia = clamp(Math.floor(sr.sEnter0 / route.ds), run.a, run.b);
      const ib = clamp(Math.ceil(sr.sExit1 / route.ds), run.a, run.b);
      if (ib - ia < 3) continue;
      const wideDeck = [[-15.2, -0.34], [-14.8, -1.25], [-12.2, -1.55], [12.2, -1.55], [14.8, -1.25], [15.2, -0.34]];
      for (const seg of splitRunByZones(ia, ib, elevHallZones)) {
        if (!seg.zone) group.add(extrudeAlong(route, seg.a, seg.b, wideDeck, MAT.concrete, { step: 2, uScale: 5, vScale: 5 }));
      }
    }
    // 护栏（避开双岛加宽段）
    for (const side of [-1, 1]) {
      const p = [[side * 5.45, -0.34], [side * 5.45, 0.86], [side * 5.2, 0.96], [side * 5.2, -0.34]];
      group.add(extrudeAlong(route, run.a, run.b, p, MAT.concreteDark, { step: 3, uScale: 4, vScale: 4 }));
    }
    const spanStep = 26;
    const s0 = route.S[run.a], s1 = route.S[run.b];
    const rawCnt = Math.max(1, Math.floor((s1 - s0) / spanStep));
    const pierS = [];
    for (let k = 0; k < rawCnt; k++) {
      const s = s0 + k * spanStep + 8;
      if (!elevHallZones.some(z => s >= z.s0 && s <= z.s1)) pierS.push(s);
    }
    if (!pierS.length) continue;
    const cnt = pierS.length;
    const piers = new THREE.InstancedMesh(pierGeo, pierMat, cnt);
    const caps = new THREE.InstancedMesh(capGeo, pierMat, cnt);
    const plinths = new THREE.InstancedMesh(plinthGeo, MAT.concreteDark, cnt);
    const pads = new THREE.InstancedMesh(padGeo, MAT.darkMetal, cnt * 2);
    const d = new THREE.Object3D();
    for (let k = 0; k < cnt; k++) {
      const s = pierS[k];
      const f = route.frameAt(s);
      const h = Math.max(2.5, f.pos.y - 1.6);
      d.position.copy(f.pos); d.position.y = h / 2;
      d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.tan));
      d.scale.set(1, h, 1);
      d.updateMatrix(); piers.setMatrixAt(k, d.matrix);
      d.position.copy(f.pos); d.position.y = 0.27;
      d.scale.set(1, 1, 1); d.updateMatrix(); plinths.setMatrixAt(k, d.matrix);
      d.position.copy(f.pos); d.position.y = f.pos.y - 1.9;
      d.updateMatrix(); caps.setMatrixAt(k, d.matrix);
      for (let b = 0; b < 2; b++) {
        d.position.copy(f.pos).addScaledVector(f.right, b ? 2.6 : -2.6);
        d.position.y = f.pos.y - 1.32;
        d.updateMatrix(); pads.setMatrixAt(k * 2 + b, d.matrix);
      }
    }
    piers.instanceMatrix.needsUpdate = true; caps.instanceMatrix.needsUpdate = true;
    plinths.instanceMatrix.needsUpdate = true; pads.instanceMatrix.needsUpdate = true;
    piers.frustumCulled = true; piers.computeBoundingSphere();
    caps.frustumCulled = true; caps.computeBoundingSphere();
    plinths.frustumCulled = true; plinths.computeBoundingSphere();
    pads.frustumCulled = true; pads.computeBoundingSphere();
    group.add(piers, caps, plinths, pads);
  }
}

/* ---------------- 街道层（P5-4） ----------------
   高架段下面的地面原本是空的，看起来像浮在空中。
   真实的高架地铁绝大多数沿城市主干道走，所以这里沿线路在两侧各铺一条
   道路 + 人行道，再加车道虚线。全部用带状几何 + 实例化，draw call 控制在
   个位数（当前固定成本 6.5 ms，加 draw call 会直接吃掉分辨率预算）。

   ribbonY 的帮助函数：按给定的横向偏移与宽度，沿线路生成一条水平带。
   y 用固定值（地面高度），不跟随线路起伏 —— 线路是架在空中的。 */
function cityRibbon(route, a, b, side, latCenter, width, y, mat, step) {
  const pos = [], idx = [];
  const st = step || 3;
  let n = 0;
  for (let i = a; i <= b; i += st) {
    const P = route.P[i], R = route.R[i];
    const cx = P.x + R.x * side * latCenter;
    const cz = P.z + R.z * side * latCenter;
    const hw = width / 2;
    pos.push(cx - R.x * hw, y, cz - R.z * hw);
    pos.push(cx + R.x * hw, y, cz + R.z * hw);
    if (n > 0) {
      const k = (n - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = false;
  return m;
}

function buildRoads(route, group) {
  /* 只在高架段铺路：地下段的地面在城市建筑之间，铺了也看不见 */
  const rawRuns = [];
  let cur = null;
  for (let i = 0; i <= route.N; i++) {
    const on = route.P[i].y > 3.2;
    if (on && !cur) cur = { a: i, b: i };
    else if (on && cur) cur.b = i;
    else if (!on && cur) { if (cur.b - cur.a > 4) rawRuns.push(cur); cur = null; }
  }
  if (cur && cur.b - cur.a > 4) rawRuns.push(cur);
  if (typeof G !== 'undefined' && G) G.roadRuns = rawRuns.length;
  if (!rawRuns.length) return 0;
  const runs = [];
  const ROAD_SLICE = 140;
  for (const r of rawRuns) {
    for (let a = r.a; a < r.b; a += ROAD_SLICE) {
      const b = Math.min(r.b, a + ROAD_SLICE);
      if (b - a > 2) runs.push({ a, b });
    }
  }

  /* 带状几何的三角形绕序容易朝下，被背面剔除后就整条看不见。
     路面是平面条带，用 DoubleSide 的代价可以忽略，省掉绕序调试。 */
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide });
  const walkMat = new THREE.MeshStandardMaterial({ color: 0xa8adb2, roughness: 0.90, metalness: 0.02, side: THREE.DoubleSide });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xd2d6d6, roughness: 0.82, side: THREE.DoubleSide });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xd8d2b8, toneMapped: false });
  const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 5);
  const toMerge = g => (g.index ? g.toNonIndexed() : g);
  const pCol = new THREE.CylinderGeometry(0.20, 0.24, 0.65, 8); pCol.translate(0, 0.325, 0);
  const pShaft = new THREE.CylinderGeometry(0.09, 0.14, 7.85, 8); pShaft.translate(0, 4.05, 0);
  const pArm = new THREE.BoxGeometry(1.5, 0.09, 0.10); pArm.rotateZ(0.22); pArm.translate(0.66, 7.98, 0);
  const poleGeo = BufferGeometryUtils.mergeGeometries([toMerge(pCol), toMerge(pShaft), toMerge(pArm)], false);
  const headGeo = new THREE.BoxGeometry(0.92, 0.14, 0.36);

  let meshes = 0, totalLamps = 0;
  for (const run of runs) {
    for (const side of [-1, 1]) {
      /* 车行道：中心距线路 18 m，宽 12 m（双向四车道） */
      group.add(cityRibbon(route, run.a, run.b, side, 18, 12, 0.03, roadMat)); meshes++;
      /* 人行道：靠线路一侧 3 m */
      group.add(cityRibbon(route, run.a, run.b, side, 10.6, 3.0, 0.14, walkMat)); meshes++;
      /* 路缘石 */
      group.add(cityRibbon(route, run.a, run.b, side, 12.25, 0.35, 0.16, curbMat)); meshes++;
      /* 外侧人行道 */
      group.add(cityRibbon(route, run.a, run.b, side, 25.6, 3.0, 0.14, walkMat)); meshes++;
    }

    /* 车道虚线：沿道路中心线每 12 m 一段 5 m 长的短条，按块实例化 + 视锥剔除 */
    const totalLen = route.S[run.b] - route.S[run.a];
    const cnt = Math.max(1, Math.floor(totalLen / 12));
    const dashes = new THREE.InstancedMesh(dashGeo, lineMat, cnt * 2);
    const d = new THREE.Object3D();
    let di = 0;
    for (let k = 0; k < cnt; k++) {
      const s = route.S[run.a] + k * 12 + 3;
      const f = route.frameAt(s);
      for (const side of [-1, 1]) {
        d.position.set(
          f.pos.x + f.right.x * side * 18,
          0.05,
          f.pos.z + f.right.z * side * 18
        );
        d.rotation.set(0, Math.atan2(f.tan.x, f.tan.z), 0);
        d.updateMatrix();
        dashes.setMatrixAt(di++, d.matrix);
      }
    }
    dashes.count = di;
    dashes.instanceMatrix.needsUpdate = true;
    dashes.frustumCulled = true;
    dashes.computeBoundingSphere();
    group.add(dashes);
    meshes++;

    /* 路灯：沿外侧人行道每 28 m 一根，灯头自发光。 */
    const lampCnt = Math.max(1, Math.floor(totalLen / 28));
    const poles = new THREE.InstancedMesh(poleGeo, MAT.metal, lampCnt * 2);
    const heads = new THREE.InstancedMesh(headGeo, MAT.strip, lampCnt * 2);
    const dl = new THREE.Object3D();
    const bm = new THREE.Matrix4(), bx = new THREE.Vector3(), bz = new THREE.Vector3();
    let li = 0;
    for (let k = 0; k < lampCnt; k++) {
      const s = route.S[run.a] + k * 28 + 14;
      const f = route.frameAt(s);
      for (const side of [-1, 1]) {
        const lx = f.pos.x + f.right.x * side * 27.6;
        const lz = f.pos.z + f.right.z * side * 27.6;
        bx.copy(f.right).multiplyScalar(-side);
        bz.copy(f.tan).multiplyScalar(-side);
        bm.makeBasis(bx, f.up, bz);
        dl.position.set(lx, 0, lz);
        dl.quaternion.setFromRotationMatrix(bm);
        dl.scale.set(1, 1, 1);
        dl.updateMatrix(); poles.setMatrixAt(li, dl.matrix);
        dl.position.set(lx + bx.x * 1.28, 8.12, lz + bx.z * 1.28);
        dl.updateMatrix(); heads.setMatrixAt(li, dl.matrix);
        li++;
      }
    }
    poles.count = li; heads.count = li;
    poles.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
    poles.frustumCulled = true; poles.computeBoundingSphere();
    heads.frustumCulled = true; heads.computeBoundingSphere();
    group.add(poles, heads);
    meshes += 2;
    totalLamps += li;
  }
  if (typeof G !== 'undefined' && G) {
    G.lampCount = totalLamps;
    G.roadStats = { runs: rawRuns.length, meshes };
  }
  return meshes;
}

/* 计算明挖洞口 U 型槽、下沉式露天站及浅埋站台的地面开洞多边形，
   避免 y=-0.05 地面平面横切敞开 U 型槽轨道、下沉站台或洞口门洞 */
function collectPortalGroundCutouts(route) {
  const runs = (route && route._tunnelRuns) || [];
  const openCuts = (route && route._openCutRuns) || openCutRanges(route);
  if (!route.P || !route.R) return [];
  const sp = tunnelGeometrySpec(route);
  const ph = (route && route.platHalf) || PLATFORM_HALF;
  const halfW = sp.boxHalfW - 0.10; // 紧贴 U 型槽/箱涵内墙，外部地面无缝衔接
  const holes = [];

  const pushStripHole = (ia, ib, halfWFn) => {
    if (ib - ia < 1) return;
    const leftPts = [], rightPts = [];
    const stride = Math.max(1, Math.floor((ib - ia) / 36));
    for (let i = ia; i <= ib; i += stride) {
      const p = route.P[i], r = route.R[i], hw = halfWFn(route.S[i]);
      leftPts.push([p.x - r.x * hw, p.z - r.z * hw]);
      rightPts.push([p.x + r.x * hw, p.z + r.z * hw]);
      if (i < ib && i + stride > ib) {
        const pe = route.P[ib], re = route.R[ib], hwe = halfWFn(route.S[ib]);
        leftPts.push([pe.x - re.x * hwe, pe.z - re.z * hwe]);
        rightPts.push([pe.x + re.x * hwe, pe.z + re.z * hwe]);
      }
    }
    const poly = leftPts.concat(rightPts.reverse());
    if (poly.length >= 4) holes.push(poly);
  };

  // 1. 下沉式露天切土站及其前后坡道：合并为单个连续开洞，站台段加宽贴合外挡墙
  for (const oc of openCuts) {
    const sts = oc.stationIndices.map(si => route.stations[si]).filter(Boolean);
    pushStripHole(oc.a, oc.b, (s) => {
      for (const st of sts) {
        if (Math.abs(s - st.s) <= ph + 6) {
          return st.topology === 'side' ? 11.85 : (st.topology === 'double_island' ? 15.75 : 10.10);
        }
      }
      return halfW;
    });
  }

  // 2. 兜底防回归：任何未落入 openCuts 但标高处于 [-7.8, 0.25] 的浅埋站均自动开洞
  for (const st of (route.stations || [])) {
    if (!(st.y < 0.25 && st.y > -7.8)) continue;
    if (isOpenCutAtS(route, st.s)) continue;
    const ia = clamp(Math.floor((st.s - (ph + 6)) / route.ds), 0, route.N);
    const ib = clamp(Math.ceil((st.s + (ph + 6)) / route.ds), 0, route.N);
    const stHW = st.topology === 'side' ? 11.85 : (st.topology === 'double_island' ? 15.75 : 10.10);
    pushStripHole(ia, ib, () => stHW);
  }

  // 3. 明挖隧道洞口 U 型槽及洞口下坡段（直到隧道顶板沉入 y=-0.25 以下）
  for (const run of runs) {
    const runMid = Math.round((run.a + run.b) * 0.5);
    for (const [idx, dir] of [[run.a, -1], [run.b, 1]]) {
      if (!isDaylightPortalEnd(route, idx, dir)) continue;
      // 洞外沿 U 型槽向上延伸直至轨面升至 y > 0.28
      const stepOut = clamp(Math.round(95 / route.ds), 6, 60);
      const iOutLim = clamp(idx + dir * stepOut, 0, route.N);
      let iOut = idx;
      if (dir > 0) {
        for (let i = idx; i <= iOutLim; i++) { iOut = i; if (route.P[i].y > 0.28) break; }
      } else {
        for (let i = idx; i >= iOutLim; i--) { iOut = i; if (route.P[i].y > 0.28) break; }
      }
      // 洞内沿下坡延伸直至隧道顶板（y + boxH）完全沉入地面 y = -0.25 以下，避免地面切片横穿门洞
      const stepInMax = clamp(Math.round(320 / route.ds), 12, 160);
      const iInLim = dir < 0
        ? Math.min(runMid, idx + stepInMax)
        : Math.max(runMid, idx - stepInMax);
      let iIn = idx;
      if (dir < 0) {
        for (let i = idx; i <= iInLim; i++) { iIn = i; if (route.P[i].y + sp.boxH < -0.25) break; }
      } else {
        for (let i = idx; i >= iInLim; i--) { iIn = i; if (route.P[i].y + sp.boxH < -0.25) break; }
      }
      pushStripHole(Math.min(iIn, iOut), Math.max(iIn, iOut), () => halfW);
    }
  }
  return holes;
}

/* ---------------- 地面 / 河流 ---------------- */
function buildGround(route, group) {
  /* 地面平面必须盖住整条线路：线路可延伸到 ±20 km，
     原来固定 14 km 且以原点居中，远端建筑会「悬在虚空里」。
     改为按线路中点居中、边长 60 km；在明挖洞口 U 型槽下穿段自动开洞，避免地面切穿轨道与洞门。 */
  const midPt = route.frameAt(route.length * 0.5).pos;
  const cutouts = collectPortalGroundCutouts(route);
  let groundGeo;
  if (cutouts.length) {
    const H = 30000;
    const shape = new THREE.Shape();
    shape.moveTo(-H, -H);
    shape.lineTo(H, -H);
    shape.lineTo(H, H);
    shape.lineTo(-H, H);
    shape.closePath();
    const addedBoxes = [];
    for (const poly of cutouts) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const localPts = poly.map(([wx, wz]) => {
        const lx = clamp(wx - midPt.x, -H + 50, H - 50);
        const ly = clamp(-(wz - midPt.z), -H + 50, H - 50);
        if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly; if (ly > maxY) maxY = ly;
        return [lx, ly];
      });
      const overlaps = addedBoxes.some(b => !(maxX < b.minX - 2 || minX > b.maxX + 2 || maxY < b.minY - 2 || minY > b.maxY + 2));
      if (overlaps) continue;
      addedBoxes.push({ minX, maxX, minY, maxY });
      const hole = new THREE.Path();
      hole.moveTo(localPts[0][0], localPts[0][1]);
      for (let k = 1; k < localPts.length; k++) hole.lineTo(localPts[k][0], localPts[k][1]);
      hole.closePath();
      shape.holes.push(hole);
    }
    groundGeo = new THREE.ShapeGeometry(shape);
    const posAttr = groundGeo.attributes.position;
    const uvArr = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvArr[i * 2] = (posAttr.getX(i) + H) / (2 * H);
      uvArr[i * 2 + 1] = (posAttr.getY(i) + H) / (2 * H);
    }
    groundGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  } else {
    groundGeo = new THREE.PlaneGeometry(60000, 60000, 1, 1);
  }
  const plane = new THREE.Mesh(groundGeo, MAT.ground);
  plane.rotation.x = -PI / 2;
  plane.position.set(midPt.x, -0.05, midPt.z);
  plane.receiveShadow = true;
  group.add(plane);

  // 黄浦江
  const cps = RIVER_PATH.map(([la, lo]) => {
    const p = route.projectLL(la, lo);
    return new THREE.Vector3(p.x, 0, p.z);
  });
  const curve = new THREE.CatmullRomCurve3(cps, false, 'catmullrom', 0.5);
  const N = 160;
  const pts = curve.getSpacedPoints(N);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const p = pts[i];
    const t = (i < N ? pts[i + 1].clone().sub(p) : p.clone().sub(pts[i - 1])).normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x);
    const a = p.clone().addScaledVector(n, RIVER_WIDTH / 2);
    const b = p.clone().addScaledVector(n, -RIVER_WIDTH / 2);
    pos.push(a.x, 0.04, a.z, b.x, 0.04, b.z);
    uv.push(0, i / 8, 1, i / 8);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const water = new THREE.Mesh(g, MAT.water);
  water.receiveShadow = false;
  group.add(water);

  // 河岸
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x5c605f, roughness: 0.9 });
  for (const side of [1, -1]) {
    const bp = [], bi = [];
    for (let i = 0; i <= N; i++) {
      const p = pts[i];
      const t = (i < N ? pts[i + 1].clone().sub(p) : p.clone().sub(pts[i - 1])).normalize();
      const n = new THREE.Vector3(-t.z, 0, t.x).multiplyScalar(side * RIVER_WIDTH / 2);
      const a = p.clone().add(n);
      bp.push(a.x, -0.1, a.z, a.x, 0.9, a.z);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) bi.push(a, c, b, b, c, d); else bi.push(a, b, c, b, d, c);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    bg.setIndex(bi); bg.computeVertexNormals();
    group.add(new THREE.Mesh(bg, bankMat));
  }
  return { riverPts: pts };
}

function distToRiver(x, z, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i += 2) {
    const ax = pts[i].x, az = pts[i].z, bx = pts[i + 1].x, bz = pts[i + 1].z;
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const px = ax + dx * t, pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) best = d;
  }
  return best;
}

/* ---------------- 城市 ---------------- */
/* ----------------------------------------------------------------
   静态世界合并（性能）
   ----------------------------------------------------------------
   世界里的路灯、桥墩、护栏、地标零件等大量一次性小网格，每个占 1 个 draw call。
   它们全程不动，按「材质 + 是否投影」分桶后合并成大 mesh：
     draw call 从「网格数」降到「材质种类数」（通常十几）。
   只处理直接挂在 worldGroup 下、且不是 InstancedMesh / 不是挤出分块 Group 的网格，
   避免破坏需要单独控制可见性的东西。
   ---------------------------------------------------------------- */
function mergeWorldStatics(group) {
  if (!group || typeof BufferGeometryUtils === "undefined") return 0;
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const remove = [];
  const meshes = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (!o.geometry || !o.material || Array.isArray(o.material)) return;
    if (o.material.transparent) return;              // 透明件顺序敏感，不合并
    if (o.userData && o.userData.noMerge) return;    // 需要单独控制的跳过
    if (!o.geometry.attributes || !o.geometry.attributes.position) return;
    meshes.push(o);
  });
  /* 空间分格：只在同一格内合并。
     以前只按「材质 + 是否投影」分桶，结果整条线（可达 26 km）的道床/钢轨/隧道衬砌/桥墩
     全部并成每种材质一个超大 mesh，包围球覆盖整条线 —— 视锥剔除对它永远失效，
     无论相机在哪，每帧都要把约 60 万三角形整条线路提交一遍（主 pass 与阴影 pass 各一次）。
     现在按 WORLD_MERGE_CELL（米）的 XZ 网格再分一层，draw call 略增（每格每材质一个），
     但每个 mesh 只覆盖一小块，相机视锥外的格子被整块剔除。 */
  const WORLD_MERGE_CELL = 420;
  const _c = new THREE.Vector3();
  for (const o of meshes) {
    const og = o.geometry;
    if (!og.boundingSphere) og.computeBoundingSphere();
    _c.copy(og.boundingSphere ? og.boundingSphere.center : _c.set(0, 0, 0)).applyMatrix4(o.matrixWorld);
    const cell = Math.floor(_c.x / WORLD_MERGE_CELL) + "," + Math.floor(_c.z / WORLD_MERGE_CELL);
    /* 按是否带索引分桶，保留 extrudeAlong 索引几何避免 toNonIndexed 将顶点数放大 3.5–4 倍 */
    const idxBit = og.index ? 'I' : 'N';
    const key = o.material.uuid + "|" + (o.castShadow ? 1 : 0) + "|" + cell + "|" + idxBit;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: !!o.castShadow, list: [] });
    buckets.get(key).list.push(o);
  }
  const invGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relM4 = new THREE.Matrix4();
  let merged = 0;
  buckets.forEach(b => {
    if (b.list.length < 2) return;                   // 单个网格无需合并
    const geos = [];
    for (const o of b.list) {
      relM4.multiplyMatrices(invGroup, o.matrixWorld);
      if (relM4.determinant() < 0) continue;
      const g2 = o.geometry.clone();
      for (const k of Object.keys(g2.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv') g2.deleteAttribute(k);
      }
      g2.applyMatrix4(relM4);
      if (!g2.attributes.normal) g2.computeVertexNormals();
      /* 合并要求属性一致：缺 uv 的补一个零 uv */
      if (!g2.attributes.uv) {
        const c = g2.attributes.position.count;
        g2.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(c * 2), 2));
      }
      geos.push(g2);
    }
    if (geos.length < 2) { geos.forEach(g2 => g2.dispose()); return; }
    let mg = null;
    try { mg = BufferGeometryUtils.mergeGeometries(geos, false); } catch (e) { mg = null; }
    geos.forEach(g2 => g2.dispose());
    if (!mg) return;
    mg.computeBoundingSphere();
    const mesh = new THREE.Mesh(mg, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = true;
    /* 几何已变换到 group 坐标系，直接挂回 group，避免子组位姿被二次叠加 */
    group.add(mesh);
    b.list.forEach(o => { if (o.parent) o.parent.remove(o); });
    merged += b.list.length;
  });
  return merged;
}
function buildCity(route, group, riverPts) {
  /* ---- P5：分区驱动的城市 ----
     原来是把沿线走廊按高度分 3 桶、每桶一个 InstancedMesh 铺方盒子。
     现在改为：按位置查所属城市分区 → 取该区允许的建筑原型 → 分组实例化。
     分区数据在 45_city_data.js，原型几何在 47_city_proto.js。
     draw call 预算：8 种原型 × 1 个材质 = 8，远低于原来的 3 桶 + 树。 */
  const districts = resolveCityDistricts(route);

  /* 地标避让表：城市建筑不能压在地标上。
     半径按地标体量给：塔类/穹顶类大（150-200 m），塔/寺/教堂中等（90 m）。
     不避让的后果是「静安寺被一栋 140 m 塔楼盖住」，而且相机贴近时会
     直接黑屏（在建筑内部）。 */
  const LM_CLEAR = {
    pearl: 200, twist: 190, swfc: 180, jinmao: 170, bund: 260,
    stadium: 160, museum: 150, temple: 110, pagoda: 90, church: 100,
    shells: 170, dome_station: 210, egg: 110, funnel: 160
  };
  const lmSites = [];
  if (typeof LANDMARKS !== 'undefined') {
    for (const lm of LANDMARKS) {
      const w = route.projectLL(lm.lat, lm.lon);
      lmSites.push({ x: w.x, z: w.z, r: LM_CLEAR[lm.kind] || 120 });
    }
  }

  const rng = mulberry32(77123);
  const items = [];
  const districtHits = new Set();

  /* 关键：建筑必须落在**格网**上，而不是随机撒点。
     随机撒点会让大体量街区互相重叠，看起来是一张黑毯子 —— 没有一点
     街道缝隙，就是典型的「像 SimCity 不像上海」。
     这里按分区街区尺度推算格距，间距取街区的 1.45 倍，保证楼间留出马路；
     再用填充率 district.density 决定填不填。
     注意：必须用**累加步长**推进，不能用「采样序号取模」——
     后者会因为步长与采样间隔不是整数倍而漏掉绝大部分行。 */
  let sPos = 260;
  let guard = 0;
  while (sPos < route.length - 220 && guard < 4000) {
    guard++;
    const f = route.frameAt(sPos);
    const probe = f.pos.clone().addScaledVector(f.right, 90);
    const dist0 = cityDistrictAt(probe.x, probe.z, districts);
    const bs = dist0.block || [80, 160];
    /* 格距上限 150 m：再大就会变成「每 200 m 才一栋楼」的空旷感。
       真实上海街区虽有 200 m 级的，但街区内部是多栋小楼，不是一栋巨构。 */
    const latStep = Math.min(150, (bs[0] + bs[1]) * 0.5 * 1.45);

    for (const side of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const lat = side * (72 + k * latStep);
        const along = (rng() - 0.5) * latStep * 0.4;
        const p = f.pos.clone().addScaledVector(f.right, lat).addScaledVector(f.tan, along);
        if (distToRiver(p.x, p.z, riverPts) < RIVER_WIDTH / 2 + 30) continue;

        let blocked = false;
        let nearestSt = 1e9;
        for (const st of route.stations) {
          const dSt = Math.hypot(p.x - st.frame.pos.x, p.z - st.frame.pos.z);
          if (dSt < nearestSt) nearestSt = dSt;
          if (dSt < 36) { blocked = true; break; }
          if (st.y < -2) {
            const ex = st.frame.pos.clone().addScaledVector(st.frame.right, 14).addScaledVector(st.frame.tan, 47);
            if (Math.hypot(p.x - ex.x, p.z - ex.z) < 48) { blocked = true; break; }
          }
        }
        /* 地标避让 */
        if (!blocked) {
          for (const lm of lmSites) {
            if (Math.hypot(p.x - lm.x, p.z - lm.z) < lm.r) { blocked = true; break; }
          }
        }
        if (blocked) continue;

        const dist = cityDistrictAt(p.x, p.z, districts);
        districtHits.add(dist.id);
        if (rng() > (dist.density || 0.7)) continue;

        const rH = rng(), rJ = rng(), rP = rng(), rW = rng(), rD = rng(), rT = rng(), rC = rng();
        const dbs = dist.block || [80, 160];
        /* 楼宽只能取街区的一个零头：街区 80–220 m，单栋楼通常 18–70 m。
           之前直接把 block 当楼宽，结果全是「100 m 宽 20 m 高」的薄饼。 */
        const w = 16 + rW * Math.min(54, dbs[1] * 0.34);
        const d = 14 + rD * Math.min(46, dbs[1] * 0.28);
        /* 注意：CITY_FALLBACK 没有 x/z 字段。直接减会得到 NaN，
           高度变 NaN -> 缩放矩阵失效 -> 建筑整批不可见（且不报错）。
           这里兜底成「以自身为原点」，衰减取最大值。 */
        const cx = dist.x == null ? p.x : dist.x;
        const cz = dist.z == null ? p.z : dist.z;
        let h = cityBuildingHeight(dist, p.x - cx, p.z - cz, rH, rJ);
        /* 车站周边限高：真实车站是开放空间（站前广场、公交枢纽、低层配套），
           不会紧贴着盖一栋 150 m 塔楼。原来建筑高度只看分区与离中心的距离，
           完全不知道车站在哪，导致站旁天际线不合理。
             60 m 内   -> 压到 35%
             60–220 m  -> 从 35% 线性恢复到 100%
             220 m 外  -> 不限制 */
        if (nearestSt < 220) {
          const k = nearestSt <= 60 ? 0.35 : 0.35 + 0.65 * ((nearestSt - 60) / 160);
          h *= k;
        }
        items.push({
          proto: cityPickProto(dist.kind, rP),
          x: p.x, y: 0, z: p.z,
          w, h, d,
          rot: Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 0.25,
          tint: 0.80 + rT * 0.34,
          warmth: rC
        });
      }
    }
    sPos += latStep * 0.7;
  }

  /* 8 种原型共用一个材质：靠 instanceColor 做明度差异。
     用 MAT.bld 的第一组（最亮的立面贴图），其余靠染色区分。 */
  /* 高架站下方铺一块站前广场：否则车站像是「立在一片空地上」。
     全部用实例化，26 个站只占 1 个 draw call。 */
  const plazaStations = route.stations.filter(st => st.frame.pos.y > 3 && !st.synthetic);
  if (plazaStations.length) {
    const plazaGeo = new THREE.BoxGeometry(1, 1, 1);
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x9a9fa2, roughness: 0.94, metalness: 0.02 });
    const plazas = new THREE.InstancedMesh(plazaGeo, plazaMat, plazaStations.length);
    const dp = new THREE.Object3D();
    plazaStations.forEach((st, k) => {
      const f = st.frame;
      dp.position.set(f.pos.x, 0.10, f.pos.z);
      dp.rotation.set(0, Math.atan2(f.tan.x, f.tan.z), 0);
      dp.scale.set(30, 0.2, 118);   /* 比两侧道路内缘（21.2 m）略宽即可，太宽会盖住车道 */
      dp.updateMatrix();
      plazas.setMatrixAt(k, dp.matrix);
    });
    plazas.instanceMatrix.needsUpdate = true;
    plazas.frustumCulled = true;
    plazas.computeBoundingSphere();
    group.add(plazas);
  }

  const cityMat = (MAT.bld && MAT.bld[2]) || MAT.bld[0];
  const built = buildCityChunked(group, items, cityMat);
  /* 站周限高验证：统计距最近车站 100 m 内的最高建筑 */
  let maxNearSt = 0, cntNearSt = 0;
  for (const it of items) {
    let d = 1e9;
    for (const st of route.stations) {
      const dd = Math.hypot(it.x - st.frame.pos.x, it.z - st.frame.pos.z);
      if (dd < d) d = dd;
    }
    if (d < 100) { cntNearSt++; if (it.h > maxNearSt) maxNearSt = it.h; }
  }
  G.cityStats = {
    buildings: items.length,
    chunks: built.chunks,
    meshes: built.meshes,
    districts: districtHits.size,
    nearStation: cntNearSt,
    maxHeightNearStation: Math.round(maxNearSt)
  };
  /* 首次建好后立刻按当前相机刷一次可见性，避免第一帧整城不显示 */
  if (camera) updateCityLOD(camera.position);


  /* 行道树
     原来的实现有两个问题：
     1) 位置用 f.pos（线路中心），高架段的 y 是十几米 —— 树直接浮在空中；
     2) 只有 320 棵，撒在 14–38 m 的随机横向位置，看不出成行。
     改为：贴地（y 由地面起算）、沿道路外侧人行道成行布置、间隔 14 m。 */
  const treeN = 1400, TREE_CHUNK = 400;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 2.2, 5);
  const crownGeo = new THREE.IcosahedronGeometry(1.7, 0);
  const dt = new THREE.Object3D();
  const trunkM4 = [], crownM4 = [];
  let tn = 0;
  const treeStep = 14;
  for (let s = 160; s < route.length - 160 && tn < treeN; s += treeStep) {
    const f = route.frameAt(s);
    for (const side of [-1, 1]) {
      if (tn >= treeN) break;
      /* 外侧人行道（27–29 m）之外再留 1 m，避开路灯 */
      const lat = side * (29 + RNG() * 2.5);
      const p = f.pos.clone().addScaledVector(f.right, lat);
      if (distToRiver(p.x, p.z, riverPts) < RIVER_WIDTH / 2 + 8) continue;
      const h = 0.95 + RNG() * 0.7;
      /* 关键：y 从地面起算，不要用 f.pos.y（那是线路高度） */
      dt.position.set(p.x, 1.1 * h, p.z);
      dt.rotation.set(0, RNG() * TAU, 0);
      dt.scale.set(h, h, h);
      dt.updateMatrix(); trunkM4.push(dt.matrix.clone());
      dt.position.y = 2.6 * h;
      dt.scale.set(h * (0.8 + RNG() * 0.5), h, h * (0.8 + RNG() * 0.5));
      dt.updateMatrix(); crownM4.push(dt.matrix.clone());
      tn++;
    }
  }
  for (let c0 = 0; c0 < tn; c0 += TREE_CHUNK) {
    const cn = Math.min(TREE_CHUNK, tn - c0);
    const trunks = new THREE.InstancedMesh(trunkGeo, MAT.trunk, cn);
    const crowns = new THREE.InstancedMesh(crownGeo, MAT.tree, cn);
    for (let j = 0; j < cn; j++) {
      trunks.setMatrixAt(j, trunkM4[c0 + j]);
      crowns.setMatrixAt(j, crownM4[c0 + j]);
    }
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = true; trunks.computeBoundingSphere();
    crowns.frustumCulled = true; crowns.computeBoundingSphere();
    group.add(trunks, crowns);
  }
  if (typeof G !== 'undefined' && G) G.treeCount = tn;
}

/* ---------------- 地标 ---------------- */
function buildLandmarks(route, group, theme) {
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.5, 1.1), toneMapped: false });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2b4050, roughness: 0.12, metalness: 0.85, envMapIntensity: 1.3,
    emissive: new THREE.Color(0x1a2a3a), emissiveIntensity: 0.5
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.8, metalness: 0.1 });

  let builtCount = 0;
  const builtKinds = [];
  for (const lm of LANDMARKS) {
    const p = route.projectLL(lm.lat, lm.lon);
    let nearest = 1e9;
    for (const st of route.stations) nearest = Math.min(nearest, Math.hypot(p.x - st.frame.pos.x, p.z - st.frame.pos.z));
    if (nearest > 3600) continue;
    builtCount++;
    builtKinds.push(lm.kind);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);

    if (lm.kind === 'pearl') {
      // 三根斜撑
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 150, 10), concreteMat);
        leg.position.set(Math.cos(a) * 26, 75, Math.sin(a) * 26);
        leg.rotation.z = Math.cos(a) * 0.17; leg.rotation.x = -Math.sin(a) * 0.17;
        g.add(leg);
      }
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(7, 11, 300, 16), concreteMat);
      shaft.position.y = 150; g.add(shaft);
      const sphereMat = new THREE.MeshStandardMaterial({
        color: 0xd94a63, roughness: 0.25, metalness: 0.5, emissive: 0xb01f3a, emissiveIntensity: 0.9
      });
      for (const [y, r] of [[112, 28], [263, 23], [350, 14]]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), sphereMat);
        s.position.y = y; g.add(s);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.008, 0.7, 6, 24), glow);
        ring.position.y = y; ring.rotation.x = PI / 2; g.add(ring);
      }
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 110, 8), concreteMat);
      ant.position.y = 405; g.add(ant);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), MAT.lampRed);
      tip.position.y = 462; g.add(tip);
    } else if (lm.kind === 'twist') {
      const seg = 26, total = lm.h;
      for (let i = 0; i < seg; i++) {
        const t = i / seg;
        const w = lerp(62, 34, t), d = lerp(58, 30, t);
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, total / seg * 1.02, d), glassMat);
        b.position.y = total * (i + 0.5) / seg;
        b.rotation.y = t * 0.9;
        g.add(b);
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(36, 8, 32), glow);
      crown.position.y = total; g.add(crown);
    } else if (lm.kind === 'swfc') {
      const b = new THREE.Mesh(new THREE.BoxGeometry(58, 430, 58), glassMat);
      b.position.y = 215; b.scale.set(1, 1, 1); g.add(b);
      const top = new THREE.Mesh(new THREE.BoxGeometry(56, 62, 56), glassMat);
      top.position.y = 461; g.add(top);
      // 顶部风洞
      const hole = new THREE.Mesh(new THREE.BoxGeometry(24, 30, 60), new THREE.MeshBasicMaterial({ color: 0x05080c }));
      hole.position.y = 452; g.add(hole);
    } else if (lm.kind === 'jinmao') {
      const tiers = [[54, 52, 190], [44, 42, 80], [36, 34, 60], [28, 26, 42], [20, 18, 30]];
      const tierMat = new THREE.MeshStandardMaterial({
        color: 0x8b8172, roughness: 0.35, metalness: 0.75, envMapIntensity: 1.2
      });
      let y = 0;
      for (const [w, d, h] of tiers) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tierMat);
        b.position.y = y + h / 2; g.add(b);
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 1.2, d + 0.6), glow);
        band.position.y = y + h; g.add(band);
        y += h;
      }
      const spire = new THREE.Mesh(new THREE.ConeGeometry(8, 42, 8), MAT.metal);
      spire.position.y = y + 21; g.add(spire);
    } else if (lm.kind === 'bund') {
      const warmMat = new THREE.MeshStandardMaterial({
        color: 0x6b5f4c, roughness: 0.75, metalness: 0.15,
        emissive: new THREE.Color(0xffc07a), emissiveIntensity: 0.55
      });
      const domeMat = new THREE.MeshStandardMaterial({ color: 0x5b6158, roughness: 0.5, metalness: 0.5 });
      for (let i = 0; i < 9; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(30 + RNG() * 14, 26 + RNG() * 16, 22), warmMat);
        b.position.set(0, b.geometry.parameters.height / 2, -180 + i * 44);
        b.rotation.y = PI / 2;
        g.add(b);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 6), domeMat);
        dome.position.set(0, b.geometry.parameters.height + 5, -180 + i * 44);
        g.add(dome);
      }
    } else if (lm.kind === 'stadium') {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(95, 88, 34, 24, 1, true), new THREE.MeshStandardMaterial({
        color: 0x9aa3a6, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide
      }));
      ring.position.y = 17; g.add(ring);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(98, 98, 5, 24), new THREE.MeshStandardMaterial({ color: 0xc9d3d6, roughness: 0.4, metalness: 0.4 }));
      roof.position.y = 36; g.add(roof);
      const field = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 1.4, 24), new THREE.MeshStandardMaterial({ color: 0x22451f, roughness: 0.95 }));
      field.position.y = 1.5; g.add(field);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 40, 6), MAT.metal);
        post.position.set(Math.cos(a) * 96, 20, Math.sin(a) * 96); g.add(post);
      }
    } else if (lm.kind === 'museum') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(120, 22, 90), new THREE.MeshStandardMaterial({ color: 0xb9bdbd, roughness: 0.5, metalness: 0.4 }));
      base.position.y = 11; g.add(base);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(38, 16, 8, 0, TAU, 0, PI / 2), new THREE.MeshPhysicalMaterial({
        color: 0x9fc6d8, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.55, envMapIntensity: 1.3
      }));
      dome.position.y = 22; g.add(dome);

    /* ================= P5-3 新增 7 个地标 ================= */

    } else if (lm.kind === 'temple') {
      /* 静安寺：台基 + 主殿 + 金色歇山顶 + 左右配殿 */
      const stone = new THREE.MeshStandardMaterial({ color: 0x8a7f6d, roughness: 0.85 });
      const gold = new THREE.MeshStandardMaterial({
        color: 0xc9a24a, roughness: 0.35, metalness: 0.75,
        emissive: new THREE.Color(0x6b4a10), emissiveIntensity: 0.35
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(76, 6, 56), stone);
      base.position.y = 3; g.add(base);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(52, 20, 34), stone);
      hall.position.y = 16; g.add(hall);
      /* 歇山顶：用四坡四边形近似 —— 上小下大的两段 */
      const roof1 = new THREE.Mesh(new THREE.CylinderGeometry(19, 40, 9, 4), gold);
      roof1.position.y = 30.5; roof1.rotation.y = PI / 4; roof1.scale.z = 0.72;
      g.add(roof1);
      const roof2 = new THREE.Mesh(new THREE.CylinderGeometry(6, 19, 6, 4), gold);
      roof2.position.y = 38; roof2.rotation.y = PI / 4; roof2.scale.z = 0.72;
      g.add(roof2);
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 22), stone);
        wing.position.set(sx * 40, 12, 6); g.add(wing);
        const wr = new THREE.Mesh(new THREE.CylinderGeometry(8, 16, 6, 4), gold);
        wr.position.set(sx * 40, 21, 6); wr.rotation.y = PI / 4; wr.scale.z = 0.8;
        g.add(wr);
      }

    } else if (lm.kind === 'pagoda') {
      /* 龙华塔：八角七层，逐层收分，塔刹 */
      const brick = new THREE.MeshStandardMaterial({ color: 0x9d7a5c, roughness: 0.9 });
      const eave = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.75 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 5, 8), brick);
      base.position.y = 2.5; g.add(base);
      let y = 5;
      for (let i = 0; i < 7; i++) {
        const r = 7.4 - i * 0.72;
        const h = 4.4 - i * 0.18;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, h, 8), brick);
        body.position.y = y + h / 2; g.add(body);
        const eaveRing = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.28, r * 1.12, 0.7, 8), eave);
        eaveRing.position.y = y + h; g.add(eaveRing);
        y += h + 0.7;
      }
      /* 塔刹用铜金色。注意不能引用 temple 分支里的 gold ——
         那是块级作用域，在 pagoda 分支里取不到，运行时会抛 ReferenceError。 */
      const spireMat = new THREE.MeshStandardMaterial({ color: 0xb08d3f, roughness: 0.4, metalness: 0.7 });
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.1, 7, 8), spireMat);
      spire.position.y = y + 3.5; g.add(spire);

    } else if (lm.kind === 'church') {
      /* 徐家汇天主教堂：中殿 + 双尖塔 + 玫瑰窗 */
      const brickM = new THREE.MeshStandardMaterial({ color: 0x8d5a44, roughness: 0.9 });
      const roofM = new THREE.MeshStandardMaterial({ color: 0x3b3a3c, roughness: 0.8 });
      const nave = new THREE.Mesh(new THREE.BoxGeometry(28, 22, 64), brickM);
      nave.position.y = 11; g.add(nave);
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 64, 3), roofM);
      ridge.rotation.z = PI / 2; ridge.rotation.y = PI / 2;
      ridge.position.y = 27; ridge.scale.z = 0.55; g.add(ridge);
      for (const sx of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(11, 42, 11), brickM);
        tower.position.set(sx * 15, 21, 34); g.add(tower);
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 7.6, 18, 8), roofM);
        spire.position.set(sx * 15, 51, 34); g.add(spire);
      }
      const rose = new THREE.Mesh(new THREE.CircleGeometry(5, 16), new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.4, 1.15, 0.75), toneMapped: false
      }));
      rose.position.set(0, 20, 32.2); g.add(rose);

    } else if (lm.kind === 'shells') {
      /* 东方体育中心：三片弧形壳体 */
      const shellM = new THREE.MeshStandardMaterial({
        color: 0xd7dee2, roughness: 0.3, metalness: 0.55, side: THREE.DoubleSide
      });
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(
          new THREE.SphereGeometry(34 + i * 6, 16, 8, 0, TAU, 0, PI * 0.42),
          shellM
        );
        s.position.set((i - 1) * 44, 6, (i - 1) * 16);
        s.scale.set(1.25, 1.0, 0.85);
        s.rotation.y = i * 0.5;
        g.add(s);
      }
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(80, 80, 0.6, 28), MAT.water || shellM);
      pool.position.y = 0.3; g.add(pool);

    } else if (lm.kind === 'dome_station') {
      /* 上海南站：圆形大屋盖 + 环状基座 */
      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(105, 112, 16, 32, 1, true), new THREE.MeshStandardMaterial({
        color: 0xa8b0b3, roughness: 0.65, metalness: 0.25, side: THREE.DoubleSide
      }));
      baseRing.position.y = 8; g.add(baseRing);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(118, 20, 9, 0, TAU, 0, PI * 0.34), new THREE.MeshPhysicalMaterial({
        color: 0xcfd8dc, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.62, envMapIntensity: 1.4,
        side: THREE.DoubleSide
      }));
      dome.position.y = 14; g.add(dome);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(112, 2.2, 8, 40), MAT.metal);
      rim.position.y = 16; rim.rotation.x = PI / 2; g.add(rim);
      const plaza = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 0.8, 32), new THREE.MeshStandardMaterial({ color: 0x6e7376, roughness: 0.95 }));
      plaza.position.y = 0.4; g.add(plaza);

    } else if (lm.kind === 'egg') {
      /* 五角场彩蛋：椭球发光体 + 环形基座 */
      const eggMat = new THREE.MeshPhysicalMaterial({
        color: 0xdfe9ee, roughness: 0.18, metalness: 0.4,
        emissive: new THREE.Color(0x2a4a66), emissiveIntensity: 0.8,
        transparent: true, opacity: 0.78, envMapIntensity: 1.6
      });
      const egg = new THREE.Mesh(new THREE.SphereGeometry(15, 16, 11), eggMat);
      egg.position.y = 22; egg.scale.set(1, 1.35, 1);
      g.add(egg);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(24, 26, 4, 28), new THREE.MeshStandardMaterial({
        color: 0x8f979b, roughness: 0.5, metalness: 0.5
      }));
      ring.position.y = 2; g.add(ring);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(23, 28), new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.6, 1.1, 1.5), toneMapped: false, transparent: true, opacity: 0.5
      }));
      glow.position.y = 4.1; glow.rotation.x = -PI / 2; g.add(glow);

    } else if (lm.kind === 'funnel') {
      /* 世博轴阳光谷：六个倒锥形采光罩 */
      const funnelMat = new THREE.MeshStandardMaterial({
        color: 0xcfe0e6, roughness: 0.2, metalness: 0.45, side: THREE.DoubleSide
      });
      const glassM = new THREE.MeshPhysicalMaterial({
        color: 0x9fc6d8, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.42, envMapIntensity: 1.5,
        side: THREE.DoubleSide
      });
      for (let i = 0; i < 6; i++) {
        const f = new THREE.Mesh(new THREE.CylinderGeometry(26, 7, 30, 20, 1, true), glassM);
        f.position.set(0, 15, -160 + i * 64);
        g.add(f);
        const lip = new THREE.Mesh(new THREE.TorusGeometry(26, 1.1, 6, 28), funnelMat);
        lip.position.set(0, 30, -160 + i * 64); lip.rotation.x = PI / 2;
        g.add(lip);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 420), new THREE.MeshStandardMaterial({ color: 0x9aa3a6, roughness: 0.7, metalness: 0.3 }));
      deck.position.y = 1.5; g.add(deck);
    } else if (lm.kind === 'bridge_cable' || lm.kind === 'bridge_arch') {
      // 黄浦江标志性跨江大桥：按最近江道切线自动垂直横跨江面，且全桥合并为 <= 2 个静态网格
      let bestYaw = 0, bestD2 = Infinity;
      if (typeof RIVER_PATH !== 'undefined' && RIVER_PATH.length > 1) {
        for (let ri = 0; ri < RIVER_PATH.length - 1; ri++) {
          const rA = route.projectLL(RIVER_PATH[ri][0], RIVER_PATH[ri][1]);
          const rB = route.projectLL(RIVER_PATH[ri + 1][0], RIVER_PATH[ri + 1][1]);
          const mx = (rA.x + rB.x) * 0.5, mz = (rA.z + rB.z) * 0.5;
          const d2 = (mx - p.x) ** 2 + (mz - p.z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestYaw = Math.atan2(rB.x - rA.x, rB.z - rA.z) + PI / 2;
          }
        }
      }
      g.rotation.y = bestYaw;
      const span = Math.max(440, lm.span || 520);
      const deckH = 44;
      const niB = x => (x.index ? x.toNonIndexed() : x);
      const bGeos = [];
      const addB = (geo, tx, ty, tz, rx = 0, ry = 0, rz = 0) => {
        if (rx) geo.rotateX(rx);
        if (ry) geo.rotateY(ry);
        if (rz) geo.rotateZ(rz);
        geo.translate(tx, ty, tz);
        bGeos.push(niB(geo));
      };
      addB(new THREE.BoxGeometry(28, 3.6, span + 180), 0, deckH, 0);
      if (lm.kind === 'bridge_arch') {
        // 卢浦大桥：提篮式双钢拱肋 + 吊杆 + 桥墩
        for (const sx of [-13.5, 13.5]) {
          for (let ai = 0; ai < 14; ai++) {
            const t0 = -1 + (ai / 14) * 2, t1 = -1 + ((ai + 1) / 14) * 2;
            const z0 = t0 * span * 0.45, z1 = t1 * span * 0.45;
            const y0 = 12 + (1 - t0 * t0) * lm.h;
            const y1 = 12 + (1 - t1 * t1) * lm.h;
            const segLen = Math.hypot(z1 - z0, y1 - y0);
            const segAng = Math.atan2(y1 - y0, z1 - z0);
            addB(new THREE.BoxGeometry(2.8, 3.4, segLen + 2), sx * (1 - (1 - (t0 + t1) * 0.5 * (t0 + t1) * 0.5) * 0.14), (y0 + y1) * 0.5, (z0 + z1) * 0.5, -segAng, 0, 0);
            if (ai % 2 === 1 && y0 > deckH + 4) {
              addB(new THREE.CylinderGeometry(0.22, 0.22, y0 - deckH, 6), sx * 0.92, (y0 + deckH) * 0.5, z0);
            }
          }
          addB(new THREE.BoxGeometry(8, deckH + 4, 14), sx, (deckH + 4) * 0.5, -span * 0.45);
          addB(new THREE.BoxGeometry(8, deckH + 4, 14), sx, (deckH + 4) * 0.5, span * 0.45);
        }
      } else {
        // 杨浦/南浦/徐浦双塔斜拉桥：H型主塔 + 扇形斜拉索
        const towZ = span * 0.36, towH = lm.h || 170;
        for (const tz of [-towZ, towZ]) {
          for (const sx of [-13, 13]) {
            addB(new THREE.BoxGeometry(5.2, towH, 6.2), sx, towH * 0.5, tz, 0, 0, -sx * 0.045);
          }
          addB(new THREE.BoxGeometry(26, 4.5, 4.5), 0, deckH - 2, tz);
          addB(new THREE.BoxGeometry(21, 5.2, 4.5), 0, towH * 0.72, tz);
          addB(new THREE.BoxGeometry(16, 4.5, 4.5), 0, towH * 0.94, tz);
          for (const sx of [-12, 12]) {
            for (const ci of [1, 2, 3, 4]) {
              const dz = ci * 36;
              for (const dir of [-1, 1]) {
                const topY = towH * (0.76 + ci * 0.045);
                const dy = topY - deckH;
                const cLen = Math.hypot(dz, dy);
                addB(new THREE.CylinderGeometry(0.18, 0.18, cLen, 5), sx, (topY + deckH) * 0.5, tz + dir * dz * 0.5, -dir * Math.atan2(dz, dy), 0, 0);
              }
            }
          }
        }
      }
      const bridgeMat = sharedMat(`lm_bridge_${lm.kind}`, () => new THREE.MeshStandardMaterial({
        color: lm.kind === 'bridge_arch' ? 0xd9e1e5 : 0xadb5bd, roughness: 0.48, metalness: 0.42
      }));
      const mergedB = BufferGeometryUtils.mergeGeometries(bGeos, false);
      bGeos.forEach(b => b.dispose());
      if (mergedB) g.add(new THREE.Mesh(mergedB, bridgeMat));
      // 夜间桥梁轮廓航空障碍灯 + 侧沿灯带
      const bLights = new THREE.BoxGeometry(28.4, 0.7, span + 170);
      const lmMesh = new THREE.Mesh(bLights, glow);
      lmMesh.position.y = deckH + 1.9;
      g.add(lmMesh);
    }
    group.add(g);
  }
  /* 统计本次实际建造的地标（离线路 3.6 km 内的才建），供回归与调试用 */
  if (typeof G !== 'undefined' && G) G.landmarks = { total: LANDMARKS.length, built: builtCount, kinds: builtKinds };
}

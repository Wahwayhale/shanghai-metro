/* ================================================================
   菜单场景与线路世界构建
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */

/* ---- PMREM 环境贴图缓存（P1-1）----
   PMREMGenerator.fromScene() 会把天空盒渲染成一个立方体再预滤波，
   是整条加载链里最贵的一步（实测挂在「初始化材质」标签下约 2 s）。
   它只依赖 theme，因此按 theme.windowGlow 缓存即可复用。
   注意：缓存的是 texture，不随场景销毁；PMREM 生成器本身用完即弃。 */
const ENV_CACHE = new Map();

function sharedRenderRoots() {
  return [TEX_CACHE, MAT_CACHE, MAT, SHAPE_CACHE, STATION_KIT_CACHE, UNIT_BOX, UNIT_PLANE,
    CITY_PROTO_CACHE, CITY_FAR_GEO_CACHE, INT_MAT, PAX_MATS, TRAIN_MATS,
    PSDGroup, ENV_CACHE, SH15, hero && hero.scene];
}

function envTextureFor(theme2) {
  const key = String(theme2.windowGlow);
  if (ENV_CACHE.has(key)) return ENV_CACHE.get(key);
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene(); es.add(createSky(theme2));
  let tex = null;
  try {
    tex = pm.fromScene(es, 0.02).texture;
  } catch (e) {
    console.warn('[PMREM] 降级', e);
  }
  /* 生成器用完释放，只留贴图 */
  try { pm.dispose(); } catch (e) { /* 忽略 */ }
  disposeSceneResources(es, [TEX_CACHE]);
  ENV_CACHE.set(key, tex);
  return tex;
}

/* ---------------------------------------------------------------- 菜单场景 */
function buildHero() {
  const th = THEMES[G.tod];
  const s = new THREE.Scene();
  s.fog = new THREE.FogExp2(th.fog, 0.0022);
  s.add(createSky(th));
  const env = envTextureFor(th);
  if (env) s.environment = env;
  const sunL = new THREE.DirectionalLight(th.sun, th.sunI * 2.4);
  sunL.position.set(-70, 26, 40);
  s.add(sunL);
  const fill = new THREE.DirectionalLight(0xd6e4f0, 2.3);
  fill.position.set(60, 24, 70);
  s.add(fill);
  s.add(new THREE.HemisphereLight(0xb9d3e8, 0x33302a, th.hemi * 1.5));
  renderer.toneMappingExposure = 1.25;

  // 地面
  const g = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x3a3e3f, roughness: 0.92 }));
  g.name = 'main-ground';
  g.rotation.x = -PI / 2; g.position.y = -0.1; s.add(g);

  // 轨道
  const bal = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 340), new THREE.MeshStandardMaterial({ map: texBallast(), roughness: 0.95, color: 0xbfc4c4 }));
  bal.position.set(0, -0.22, 30); s.add(bal);
  for (const off of [-3.1175, -1.6825, 1.6825, 3.1175]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 340), MAT.rail);
    r.position.set(off, -0.04, 30); s.add(r);
  }
  // 站台
  const plat = new THREE.Mesh(new THREE.BoxGeometry(7.86, 1.5, 220), new THREE.MeshStandardMaterial({ map: texPlatformFloor(), roughness: 0.7, color: 0xd2d8d8 }));
  plat.position.set(-8.07, 0.62, 30); s.add(plat);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 220), MAT.safety);
  edge.position.set(-4.03, 0.628, 30); s.add(edge);
  const tactile = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 220), MAT.tactile);
  tactile.position.set(-4.7, 1.38, 30); s.add(tactile);
  const platLight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 218), MAT.stripCool);
  platLight.position.set(-4.0, 1.0, 30); s.add(platLight);
  for (let i = 0; i < 5; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 5.4, 10), MAT.metal);
    col.position.set(-9.2, 3.4, -50 + i * 40); s.add(col);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(15, 0.28, 220), new THREE.MeshStandardMaterial({ color: 0xe4e9e8, roughness: 0.35, metalness: 0.45 }));
  roof.position.set(-8, 6.2, 30); s.add(roof);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.68, 220.08), new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.5, metalness: 0.25, emissive: new THREE.Color(line.color), emissiveIntensity: 0.25
  }));
  fascia.position.set(-8, 6.70, 30); s.add(fascia);
  // 雨棚灯带
  for (let i = 0; i < 26; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 0.3), MAT.strip);
    l.position.set(-8, 6.0, -70 + i * 8); s.add(l);
  }
  // 站台吊挂站名牌
  const signMat = new THREE.MeshStandardMaterial({
    map: texStationSign(line.stations[0], line, line.stations[1].zh), roughness: 0.5, metalness: 0.05,
    emissive: 0xffffff, emissiveMap: texStationSign(line.stations[0], line, line.stations[1].zh), emissiveIntensity: 0.55
  });
  for (const z of [10, 58]) {
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), signMat);
    sg.position.set(-7.4, 4.3, z); sg.material.side = THREE.DoubleSide;
    s.add(sg);
  }
  // 远景天际线（带亮窗）
  const rng = mulberry32(4242);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 90; i++) {
    const h = 24 + rng() * 150;
    const w = 16 + rng() * 30;
    const b = new THREE.Mesh(boxGeo, MAT.bld[Math.floor(rng() * 9)]);
    b.position.set(-320 + rng() * 760, h / 2, -150 - rng() * 460);
    b.scale.set(w, h, w * (0.7 + rng() * 0.6));
    s.add(b);
  }

  // 列车
  const fakeRoute = {
    frameAt: () => ({ pos: new THREE.Vector3(), tan: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) }),
    stations: line ? line.stations : []
  };
  const t = new Train(line, fakeRoute, { cars: 3, player: false, dest: line.stations[line.stations.length - 1] });
  const heroPitch = (t.spec && t.spec.pitch) || CAR_PITCH;
  t.cars.forEach((c, i) => { c.group.position.set(0, 0, 34 - i * heroPitch); });
  if (typeof t.updateBellowBridge === 'function') t.updateBellowBridge();
  s.add(t.group);
  hero = { scene: s, train: t, t: 0, cam: camera };
  return hero;
}

function updateHero(dt) {
  if (!hero) return;
  hero.t += dt;
  const a = 0.62 + Math.sin(hero.t * 0.06) * 0.3;
  const R = 33;
  const cx = Math.sin(a) * R, cz = 26 + Math.cos(a) * R;
  const cy = 6.2 + Math.sin(hero.t * 0.1) * 0.7;
  const target = new THREE.Vector3(0, 2.4, 10);
  const dir = target.clone().sub(new THREE.Vector3(cx, cy, cz)).normalize();
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  target.addScaledVector(right, -8.5);
  if (hero.t < 0.05) camera.position.set(cx, cy, cz);
  else camera.position.lerp(new THREE.Vector3(cx, cy, cz), 0.05);
  camera.lookAt(target);
  camera.fov = 46; camera.updateProjectionMatrix();
}
/* ---------------------------------------------------------------- 世界构建 */
/* 分帧让出：原来只有 rAF + setTimeout(0)，浏览器拿到的是「立即执行」，
   长任务仍是 2 s 级。现在按预算让出：每片最多占用 12 ms，
   超过就让出一帧，让加载条能刷新、浏览器不判定为卡死。
   frameBudget 可用 ?fast=1 关闭（自动化测试不需要可视反馈）。 */
const FRAME_BUDGET = (typeof location !== 'undefined' && /[?&]fast=1/.test(location.search)) ? 1e9 : 12;

async function loadStep(label, pct) {
  $('loadStep').textContent = label;
  $('loadFill').style.width = Math.round(pct * 100) + '%';
  $('loadPct').textContent = Math.round(pct * 100) + '%';
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
}

/* 把一个长循环切成若干片，每片结束让出一次。
   items 可以是数组或数字（次数）；fn 收到 (index, item)。 */
async function chunked(items, fn, label, pctFrom, pctTo) {
  const n = typeof items === 'number' ? items : items.length;
  if (!n) return;
  let sliceStart = performance.now();
  for (let i = 0; i < n; i++) {
    fn(i, typeof items === 'number' ? i : items[i]);
    if (performance.now() - sliceStart > FRAME_BUDGET) {
      sliceStart = performance.now();
      if (label) {
        const p = pctFrom + (pctTo - pctFrom) * (i / n);
        $('loadFill').style.width = Math.round(p * 100) + '%';
        $('loadPct').textContent = Math.round(p * 100) + '%';
      }
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    }
  }
}

/* 仅车体外壳投射阴影；座椅和司机室不占阴影绘制预算。 */
function createPlayerStock(root) {
  const usesPassingLoop = !!(path && path.sidingRanges && path.sidingRanges.length && !(routeDef && routeDef.stopPlan));
  train = new Train(line, path, { player: true, lateral: -TRACK_LAT, usesPassingLoop, dest: path.stations.at(-1) });
  root.add(train.group);
  train.group.traverse(o => {
    if (!o.isMesh || !o.material || o.material.transparent === true) return;
    o.castShadow = o.userData.carShell === true;
    o.receiveShadow = true;
  });
}

async function buildService(routeIdx, reverse, opts = {}) {
  const rawDef = ROUTES[routeIdx];
  const baseLine = LINES[rawDef.line];
  const variantId = opts.variantId || 'std';
  if (!routeVariantsFor(rawDef).some(variant => variant.id === variantId)) throw new Error('交路变体已不存在：' + variantId);
  const eff = (typeof buildEffectiveRouteDef === 'function')
    ? buildEffectiveRouteDef(rawDef, baseLine, variantId, reverse, LINES)
    : null;
  if (eff) {
    routeDef = eff.def;
    line = eff.line;
    reverse = eff.reverse;
    G.serviceKind = eff.serviceKind;
    G.serviceVariantId = eff.variant.id;
  } else {
    routeDef = rawDef;
    // 路由可覆盖站表（支线 / 共线段），环线和停站计划交路不支持反向
    if (routeDef.loop || routeDef.stopPlan) reverse = false;
    const srcStations = routeDef.stations || baseLine.stations;
    // 反向值乘：站点倒序，终点变起点
    line = Object.assign({}, baseLine, {
      stations: reverse ? srcStations.slice().reverse().map((st) => Object.assign({}, st, { tr: st.tr })) : srcStations
    });
    G.serviceKind = routeDef.loop ? '环线' : routeDef.stopPlan ? '大站车' : '大交路';
    G.serviceVariantId = variantId;
  }
  G.stopPlan = routeDef.stopPlan ? new Set(routeDef.stopPlan) : null;
  if ('expectedStopPlan' in opts && JSON.stringify(opts.expectedStopPlan) !== JSON.stringify(routeDef.stopPlan || null)) {
    throw new Error('存档停站方案与当前交路不一致');
  }
  G.reverse = !!reverse;
  G.activeService = null;
  G.carNo = line.badge + '014';
  const lastSt = line.stations && line.stations[line.stations.length - 1];
  G.destZh = routeDef.loop ? '环线' : (lastSt ? lastSt.zh : '');
  theme = THEMES[G.tod];
  G.routeIdx = routeIdx;
  renderer.toneMappingExposure = theme.exposure;

  await loadStep('正在解算线路中心线…', 0.04);
  path = new RoutePath(routeDef, line);

  /* 运营日（P2-1）：下一段按「交班时刻」而不是交路首班车时刻排点。
     buildSchedule 会把 st.schArr/schDep 一起重排，HUD 时刻表与运行图口径一致。 */
  const sessionStart = (typeof G.session !== 'undefined' && G.session && G.session.pendingStart != null)
    ? G.session.pendingStart : null;
  if (sessionStart != null) path.buildSchedule(sessionStart);

  /* ---------------- 运行图（P1-1） ----------------
     RoutePath 里已有单趟时刻表（buildSchedule 把 schArr/schDep 写在车站对象上），
     但它本质只能表示「一趟车」。这里用 57_timetable.js 的纯函数生成真正的
     运行图：一个时段内的全部车次，为后续 AI 按图运行、正晚点统计做准备。

     本步不改任何现有行为，只做两件事：
       1) 生成运行图并挂到 path.timetable
       2) 把「本务对应的那一趟车」与现有 schArr/schDep 逐站比对，
          偏差记到 G.ttStats —— 用旧的实现校验新的实现 */
  if (typeof ttBuildTimetable === 'function') {
    const ttStations = path.stations.map(st => ({ stopS: st.stopS, served: st.served !== false }));
    const off = routeDef.officialRunTimes !== undefined
      ? routeDef.officialRunTimes
      : ((typeof OFFICIAL_RUN !== 'undefined' && OFFICIAL_RUN[routeDef.id])
        || (typeof OFFICIAL_RUN_NETWORK !== 'undefined' && OFFICIAL_RUN_NETWORK[routeDef.id])
        || null);
    const startSec = path.startSec != null ? path.startSec : 6 * 3600;
    path.timetable = ttBuildTimetable(ttStations, {
      fromSec: startSec - 1800,
      toSec: startSec + 3 * 3600,
      dwell: routeDef.dwell,
      vmax: line.vmax,
      runTimes: off
    });
    /* 找首站发车时刻与本务一致的那趟车 */
    let best = null, bd = 1e9;
    for (const svc of path.timetable.services) {
      const d = Math.abs(svc.startSec - startSec);
      if (d < bd) { bd = d; best = svc; }
    }
    /* 运营日下一段的发车时刻不一定落在发车间隔网格上：
       整张运行图平移，让本务那趟车精确从 pendingStart 发车，
       否则 HUD/ATO/AI 三方会差出半个间隔（最多 150 s）。 */
    if (best && typeof ttShiftTimetable === 'function' && Math.abs(best.startSec - startSec) > 1e-6) {
      ttShiftTimetable(path.timetable, startSec - best.startSec);
    }
    path.playerService = best;

    /* 交叉校验：新运行图 vs 旧的 schArr/schDep */
    let maxArr = 0, maxDep = 0, cmp = 0;
    if (best) {
      for (const sp of best.stops) {
        const st = path.stations[sp.idx];
        if (!st || st.schArr == null) continue;
        maxArr = Math.max(maxArr, Math.abs(sp.arr - st.schArr));
        maxDep = Math.max(maxDep, Math.abs(sp.dep - st.schDep));
        cmp++;
      }
    }
    G.ttStats = {
      services: path.timetable.services.length,
      playerNo: best ? best.no : null,
      compared: cmp,
      maxArrDiff: Math.round(maxArr),
      maxDepDiff: Math.round(maxDep)
    };
  }

  await loadStep('正在初始化材质…', 0.1);
  initMaterials(renderer, theme);
  matInited = true;

  if (scene) {
    G.resourceDisposal = disposeSceneResources(scene, sharedRenderRoots());
  }
  AUDIO.stopPA();
  const s = new THREE.Scene();
  scene = s;
  s.fog = new THREE.FogExp2(theme.fog, theme.fogD);
  skyMesh = createSky(theme);
  s.add(skyMesh);
  /* 同一主题的环境贴图在菜单 hero 场景里已经生成过，这里直接复用。
     之前每次进线路都重跑一次 fromScene，是「初始化材质」耗时 2 s 的主因。 */
  const env = envTextureFor(theme);
  if (env) s.environment = env;

  hemi = new THREE.HemisphereLight(0xc2d8e8, 0x2c2a22, theme.hemi);
  s.add(hemi);
  s.add(new THREE.AmbientLight(0xffffff, theme.amb * 0.35));
  sun = new THREE.DirectionalLight(theme.sun, theme.sunI);
  sun.position.copy(theme.sunDir).multiplyScalar(200);
  sun.castShadow = G.quality !== 'low';
  /* 阴影贴图 1024²（原 1536²）：阴影 pass 每帧要重画一遍所有投影体，
     面积缩到 44% 后帧时间明显下降；1024² 配 PCFSoft 在这套场景里几乎看不出差别。 */
  sun.shadow.mapSize.set(1024, 1024);
  /* 阴影范围从 ±90 m 收到 ±55 m：地铁站台半长 70 m，但玩家视野里真正需要投影的
     区域就是身边这几十米。范围缩小后同样的 1024² 采样密度提高 2.7 倍，
     阴影反而更清晰，同时 cull 掉大量远处的投影体。 */
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 500;
  sun.shadow.bias = -0.0009;
  sun.shadow.normalBias = 0.4;
  /* 阴影贴图改为按需重画（见 updateGame）：太阳光源只在里程位移超过 12 m、
     主题/画质变化或强制标记时才重定位，其余帧复用上一帧结果。
     菜单 hero 场景有自己的光源，仍保持默认的自动更新。 */
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  s.add(sun); s.add(sun.target);

  stationLights = [];
  for (let i = 0; i < SL_OFF.length; i++) {
    /* 站台用暖白，与隧道的中性冷白形成色温对比 —— 
       原来站台灯和隧道灯几乎同色（都是暖黄），进出隧道没有光线氛围的切换感。 */
    const L = new THREE.PointLight(0xffe6c4, 0, 85, 2);
    /* 点光源一律不投影：阴影只由太阳光提供，避免逐帧多出 4 个阴影 pass */
    L.castShadow = false;
    s.add(L);
    stationLights.push(L);
  }

  /* 隧道照明：3 盏跟随玩家的 PointLight。
     原来隧道里 0 个真实光源，只有自发光灯条 —— 自发光不会照亮周围，
     所以洞壁永远是均匀暗色，没有「灯下亮斑、灯间暗区」。
     只点亮玩家附近 3 盏（间距 22 m 与灯具布置一致），远处不占预算。 */
  tunnelLights = [];
  for (let i = 0; i < 3; i++) {
    /* 隧道用中性偏冷白：与站台暖白拉开色温差，进出隧道时氛围能明显切换 */
    const L = new THREE.PointLight(0xd6e2f5, 0, 34, 2);
    L.castShadow = false;
    s.add(L);
    tunnelLights.push(L);
  }

  const root = new THREE.Group();
  worldGroup = root;
  s.add(root);

  await loadStep('正在铺设轨道与道床…', 0.2);
  buildTrack(path, root, G.quality);

  await loadStep('正在开挖隧道…', 0.33);
  buildTunnels(path, root);

  await loadStep('正在架设高架桥…', 0.42);
  buildViaduct(path, root);

  await loadStep('正在还原黄浦江与地面…', 0.5);
  const river = buildGround(path, root);

  await loadStep('正在铺设地面道路…', 0.56);
  buildRoads(path, root);

  await loadStep('正在生成沿线城市…', 0.6);
  buildCity(path, root, river.riverPts);

  await loadStep('正在布置地标建筑…', 0.7);
  buildLandmarks(path, root, theme);

  /* 静态世界合并：把路灯/桥墩/护栏/地标零件等一次性小网格按材质并成少数几个大 mesh，
     draw call 从「网格数」降到「材质种类数」。必须在车站建造之前做，
     这样车站自己的构件不会被并进来（车站需要按距离整组隐藏）。 */
  if (typeof mergeWorldStatics === 'function') {
    const mergedN = mergeWorldStatics(root);
    if (mergedN) console.log('[world] 静态网格已合并', mergedN, '个');
  }

  /* 逐站建造：用 chunked 分帧，避免 27 站连续同步执行形成 2 s 长任务。
     每站自身仍是原子的（buildStation 内部不能中断），但站与站之间会让出。 */
  stationObjs = [];
  $('loadStep').textContent = '正在建造车站…';
  await chunked(path.stations.length, (i) => {
    const st = path.stations[i];
    if (st.synthetic) { stationObjs.push(null); return; }
    $('loadStep').textContent = `正在建造车站  ${st.zh}…`;
    const so = buildStation(path, line, st, i, theme);
    root.add(so.group);
    stationObjs.push(so);
  }, '正在建造车站', 0.72, 0.9);

  await loadStep('列车整备中…', 0.94);
  AUDIO.vType = line.vvvf || 'IGBT';
  AUDIO.vvvfProfile = line.vvvfProfile || line.vvvf || 'ALSTOM_ONIX';
  createPlayerStock(root);

  buildSignals(path, root);
  IX.build(path, root);
  buildWeather(scene);
  applyWeather(G.weather, scene);
  spawnAiTrains(path, line, root);
  G.aiSched = { bound: aiTrains.filter(ai => ai.service).length, total: aiTrains.length };

  await loadStep('完成', 1.0);
  if (typeof updateStationCulling === 'function') updateStationCulling();
  makeComposer(scene, false);
  G.ready = true;
}

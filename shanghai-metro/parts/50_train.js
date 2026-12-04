/* ================================================================
   列车：A 型车 6 辆编组 / 外部模型 / 司机室 / 仪表
   ================================================================ */
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/* 各车型司机室差异 */
const CAB_CFG = {
  AC02: { desk: 0x252c31, wall: 0xa8b0b3, lever: -1, screens: 2, speedo: -1, seat: 0x1d2a3a },
  AC03: { desk: 0x2b2d2e, wall: 0xaab1b2, lever: 1, screens: 2, speedo: -1, seat: 0x2a2422 },
  AC04: { desk: 0x1c2225, wall: 0x9ea6a9, lever: -1, screens: 3, speedo: 1, seat: 0x241f1c },
  AC05: { desk: 0x212832, wall: 0xa6aeb4, lever: -1, screens: 2, speedo: 1, seat: 0x1d2432 },
  AC06: { desk: 0x272b2d, wall: 0xa8b0b3, lever: -1, screens: 2, speedo: -1, seat: 0x20262c },
  AC16: { desk: 0x1f2a2a, wall: 0xaebbb8, lever: 1, screens: 3, speedo: 1, seat: 0x1c2a28 },
  L16: { desk: 0x1f2a2a, wall: 0xaebbb8, lever: 1, screens: 3, speedo: 1, seat: 0x1c2a28 },
  SH15: { desk: 0x212832, wall: 0xa6aeb4, lever: -1, screens: 2, speedo: 1, seat: 0x1d2432 },
  /* 11 号线：车壳换成移植的 openBVE 模型后 model 由 AC06 改为 L11，司机室配色沿用原 11 号线（AC06）风格 */
  L11: { desk: 0x272b2d, wall: 0xa8b0b3, lever: -1, screens: 2, speedo: -1, seat: 0x20262c },
  /* 市域机场线：车壳换成移植的 MTR 模型（model 由 AC05 改为 CRH3A），司机室沿用 AC05 配色 */
  CRH3A: { desk: 0x212832, wall: 0xa6aeb4, lever: -1, screens: 2, speedo: 1, seat: 0x1d2432 },
  /* 3 号线：车壳换成移植的 GTA SA 模型（model 由 AC03 改为 L3），司机室沿用原 3 号线（AC03）配色 */
  L3: { desk: 0x2b2d2e, wall: 0xaab1b2, lever: 1, screens: 2, speedo: -1, seat: 0x2a2422 }
};
/* 车内「小五金」低模盒：RoundedBoxGeometry 默认 2 段圆角 = 每个 300 三角，
   一节车厢里吊环/卡箍/门框/脚踏等几百个小件合起来每节 17 万三角、6 节 100 万。
   这些零件最小边 < 7 cm、观察距离 ≥ 0.5 m，圆角完全看不出来：
     最小边 < 7 cm → 普通盒（12 三角）；其余 → 1 段圆角（108 三角）。 */
function FBOX(w, h, d) {
  return shapeCached(`FBOX|${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
}
function LRBOX(w, h, d, r = 0.01) {
  if (![w, h, d].every(shapeNum) || w <= 0 || h <= 0 || d <= 0) return RBOX(w, h, d, r, 1);
  return Math.min(w, h, d) < 0.07 ? FBOX(w, h, d) : RBOX(w, h, d, r, 1);
}
const INT_MAT = {};
const PAX_MATS = {};
const _PX_M4 = new THREE.Matrix4();
const _PX_Q = new THREE.Quaternion();
const _PX_E = new THREE.Euler();
const _PX_P = new THREE.Vector3();
const _PX_S = new THREE.Vector3();

function pushGeo(buckets, mat, srcGeo, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (!srcGeo || !srcGeo.attributes || !srcGeo.attributes.uv) return;
  let entry = buckets.get(mat);
  if (!entry) { entry = { indexed: [], nonIndexed: [] }; buckets.set(mat, entry); }
  const g2 = srcGeo.clone();
  for (const k of Object.keys(g2.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g2.deleteAttribute(k);
  }
  if (!g2.attributes.normal) g2.computeVertexNormals();
  _PX_E.set(rx, ry, rz);
  _PX_Q.setFromEuler(_PX_E);
  _PX_P.set(px, py, pz);
  _PX_S.set(sx, sy, sz);
  _PX_M4.compose(_PX_P, _PX_Q, _PX_S);
  g2.applyMatrix4(_PX_M4);
  (g2.index ? entry.indexed : entry.nonIndexed).push(g2);
}

function flushGeoBuckets(group, buckets, tagLite = false, collectOut = null) {
  const emit = (geos, mat) => {
    if (!geos.length) return;
    let merged = null;
    if (geos.length === 1) {
      merged = geos[0];
    } else {
      try { merged = BufferGeometryUtils.mergeGeometries(geos, false); } catch (e) { merged = null; }
      if (merged) geos.forEach(g2 => g2.dispose());
    }
    if (merged) {
      merged.computeBoundingSphere();
      if (collectOut) collectOut.push({ geo: merged, mat });
      const m = new THREE.Mesh(merged, mat);
      m.matrixAutoUpdate = false;
      if (tagLite) m.userData.liteInt = true;
      if (collectOut) m.userData.noMerge = true;
      group.add(m);
    } else {
      geos.forEach(g2 => {
        if (collectOut) collectOut.push({ geo: g2, mat });
        const m = new THREE.Mesh(g2, mat);
        if (tagLite) m.userData.liteInt = true;
        if (collectOut) m.userData.noMerge = true;
        group.add(m);
      });
    }
  };
  buckets.forEach((entry, mat) => {
    emit(entry.indexed, mat);
    emit(entry.nonIndexed, mat);
  });
  buckets.clear();
}
const CAR_INTERIOR_CACHE = new Map();

function paxMats() {
  if (!PAX_MATS.coats) {
    const mk = (c, e = '#101418', r = 0.84) => new THREE.MeshStandardMaterial({
      color: c, roughness: r, metalness: 0.04, emissive: new THREE.Color(e), emissiveIntensity: 0.12
    });
    PAX_MATS.coats = [
      mk(0x283c52, '#101a24'),
      mk(0x6b2d34, '#240d10'),
      mk(0x2d5446, '#0e1f19'),
      mk(0xb8ad98, '#2b2822'),
      mk(0x3e4a59, '#151a20'),
      mk(0x7a5638, '#24180e')
    ];
    PAX_MATS.pants = [mk(0x1f252d, '#0b0e12'), mk(0x2e343d, '#101317')];
    PAX_MATS.skin = mk(0xdca884, '#2d1f16', 0.76);
    PAX_MATS.hair = mk(0x1b1816, '#080706', 0.72);
    PAX_MATS.shoes = mk(0x181b1e, '#060708', 0.65);
    PAX_MATS.bag = mk(0x262320, '#090807', 0.78);
    PAX_MATS.phone = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 1.05, 1.25), toneMapped: false });
    const mkTorso = () => {
      const pts = [
        new THREE.Vector2(0.001, -0.31),
        new THREE.Vector2(0.155, -0.30),
        new THREE.Vector2(0.132, 0.00),
        new THREE.Vector2(0.175, 0.21),
        new THREE.Vector2(0.062, 0.308),
        new THREE.Vector2(0.056, 0.388),
        new THREE.Vector2(0.001, 0.392)
      ];
      const g = new THREE.LatheGeometry(pts, 8);
      g.scale(0.76, 1.0, 1.18);
      g.computeVertexNormals();
      SHAPE_CACHE.set('pax_torso_v2', g);
      return g;
    };
    PAX_MATS.geo = {
      torso: mkTorso(),
      head: (() => { const sg = new THREE.SphereGeometry(0.112, 8, 6); sg.scale(0.95, 1.06, 0.92); SHAPE_CACHE.set('pax_head', sg); return sg; })(),
      hair: (() => { const hg = new THREE.SphereGeometry(0.117, 8, 5, 0, TAU, 0, PI * 0.56); hg.scale(0.96, 1.06, 0.94); SHAPE_CACHE.set('pax_hair', hg); return hg; })(),
      upperArm: CAPSULE(0.044, 0.22, 2, 5),
      foreArm: CAPSULE(0.038, 0.21, 2, 5),
      thigh: CAPSULE(0.064, 0.26, 2, 5),
      calf: CAPSULE(0.052, 0.28, 2, 5),
      shoe: FBOX(0.17, 0.068, 0.098),
      phone: FBOX(0.016, 0.088, 0.054),
      bag: FBOX(0.11, 0.28, 0.22)
    };
  }
  return PAX_MATS;
}

function intMats(lineArg) {
  const curLine = lineArg || line;
  if (!INT_MAT.floor) {
    INT_MAT.floor = new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.92, metalness: 0.05, emissive: new THREE.Color('#22262a'), emissiveIntensity: 0.16 });
    INT_MAT.ceil = new THREE.MeshStandardMaterial({ color: 0xf1f4f5, roughness: 0.78, metalness: 0.04, emissive: new THREE.Color('#8c9498'), emissiveIntensity: 0.24 });
    INT_MAT.alum = new THREE.MeshStandardMaterial({ color: 0xd0d7da, roughness: 0.42, metalness: 0.52, emissive: new THREE.Color('#303638'), emissiveIntensity: 0.10 });
    INT_MAT.chrome = new THREE.MeshStandardMaterial({ color: 0xdce2e5, roughness: 0.24, metalness: 0.80, emissive: new THREE.Color('#282e32'), emissiveIntensity: 0.08 });
    INT_MAT.seat = new THREE.MeshStandardMaterial({ color: 0x2f4a63, roughness: 0.78, metalness: 0.04, emissive: new THREE.Color('#1f2f3f'), emissiveIntensity: 0.14 });
    INT_MAT.seatPriority = new THREE.MeshStandardMaterial({ color: 0xd97d1e, roughness: 0.72, metalness: 0.04, emissive: new THREE.Color('#5a3008'), emissiveIntensity: 0.14 });
    INT_MAT.panel = new THREE.MeshStandardMaterial({ color: 0xb4bcbf, roughness: 0.76, metalness: 0.08, emissive: new THREE.Color('#35393b'), emissiveIntensity: 0.10 });
    INT_MAT.darkTrim = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 0.62, metalness: 0.22, emissive: new THREE.Color('#0c0f12'), emissiveIntensity: 0.08 });
    INT_MAT.strap = new THREE.MeshStandardMaterial({ color: 0x2c3237, roughness: 0.86, metalness: 0.05 });
    INT_MAT.grip = new THREE.MeshStandardMaterial({ color: 0xe8e0cf, roughness: 0.48, metalness: 0.06, emissive: new THREE.Color('#5a5446'), emissiveIntensity: 0.18 });
    INT_MAT.stripSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 0.94, 0.96), toneMapped: true });
    INT_MAT.redAccent = new THREE.MeshStandardMaterial({ color: 0xb62b22, roughness: 0.46, metalness: 0.12, emissive: new THREE.Color('#4d0f0b'), emissiveIntensity: 0.18 });
    INT_MAT.doorWarn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.22, 0.16), toneMapped: true });
    INT_MAT.acGrille = new THREE.MeshStandardMaterial({
      map: texCarAcGrille(), roughness: 0.54, metalness: 0.26,
      emissive: new THREE.Color('#6a7276'), emissiveIntensity: 0.18
    });
    INT_MAT.lcd = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.5, 1.2), toneMapped: false });
    INT_MAT.walls = {};
    INT_MAT.floors = {};
    INT_MAT.lines = {};
  }
  const dl = doorOffsetsOf(curLine);
  const sp = (typeof lineConsistSpec === 'function' && curLine) ? lineConsistSpec(curLine) : { carLen: CAR_LEN, goa4: false };
  const wKey = dl.join('_') + '_' + (curLine.color || '') + '_' + sp.carLen;
  if (!INT_MAT.walls[wKey]) {
    const mkWall = (m) => new THREE.MeshStandardMaterial({
      map: texCarInterior(m, dl, curLine.color, sp.carLen), transparent: false, alphaTest: 0.45,
      roughness: 0.76, metalness: 0.06, side: THREE.FrontSide,
      emissive: new THREE.Color('#3c4142'), emissiveIntensity: 0.10
    });
    INT_MAT.walls[wKey] = { L: mkWall(true), R: mkWall(false) };
  }
  const fKey = dl.join('_') + '_' + sp.carLen + '_' + (sp.goa4 ? 1 : 0);
  if (!INT_MAT.floors[fKey]) {
    const mkFloor = (isL) => new THREE.MeshStandardMaterial({
      map: texCarFloor(curLine, isL), roughness: 0.84, metalness: 0.06,
      emissive: new THREE.Color('#1f2326'), emissiveIntensity: 0.14
    });
    INT_MAT.floors[fKey] = { L: mkFloor(true), M: mkFloor(false) };
  }
  const lid = (curLine.id || '1') + '_' + (curLine.color || '') + '_' + sp.carLen;
  if (!INT_MAT.lines[lid]) {
    const wsTex = texWindscreenFrost(curLine);
    const lcdTex = texCarDoorLcd(curLine);
    const ledTex = texCarEndLed(curLine);
    INT_MAT.lines[lid] = {
      windscreen: new THREE.MeshStandardMaterial({
        map: wsTex, transparent: true, opacity: 0.72, roughness: 0.14, metalness: 0.05,
        envMapIntensity: 0.45, side: THREE.FrontSide, depthWrite: false
      }),
      doorLcd: new THREE.MeshStandardMaterial({
        map: lcdTex, roughness: 0.32, metalness: 0.05,
        emissive: 0xffffff, emissiveMap: lcdTex, emissiveIntensity: 0.42
      }),
      endLed: new THREE.MeshStandardMaterial({
        map: ledTex, roughness: 0.35, metalness: 0.05,
        emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0.46
      })
    };
  }
  INT_MAT.wallL = INT_MAT.walls[wKey].L;
  INT_MAT.wallR = INT_MAT.walls[wKey].R;
  INT_MAT.floorLead = INT_MAT.floors[fKey].L;
  INT_MAT.floorMid = INT_MAT.floors[fKey].M;
  INT_MAT.windscreen = INT_MAT.lines[lid].windscreen;
  INT_MAT.doorLcd = INT_MAT.lines[lid].doorLcd;
  INT_MAT.endLed = INT_MAT.lines[lid].endLed;
  return INT_MAT;
}
function normLocalGeo(src) {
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

/* 车厢静态网格合批：跳过单网格桶（直接保留 SHAPE_CACHE 共享几何避免 136 节车厢重复克隆）并按索引态分桶。 */
function mergeLocalBoxes(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    let p = o;
    while (p && p !== group) {
      if (p.userData && p.userData.noMerge) return;
      p = p.parent;
    }
    if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    if (!o.material || Array.isArray(o.material) || o.material.transparent) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (m.determinant() < 0) return;
    const shell = o.userData && o.userData.carShell ? 1 : 0;
    const lite = o.userData && o.userData.liteInt ? 1 : 0;
    const idxBit = o.geometry.index ? 'I' : 'N';
    const key = o.material.uuid + '|' + shell + '|' + lite + '|' + idxBit;
    let bk = buckets.get(key);
    if (!bk) buckets.set(key, bk = { mat: o.material, shell: !!shell, lite: !!lite, items: [] });
    bk.items.push({ mesh: o, mat4: m });
  });
  buckets.forEach(bk => {
    const { mat, shell, lite, items } = bk;
    if (items.length < 2) return;
    const geos = [];
    const mergedItems = [];
    for (const it of items) {
      const g2 = normLocalGeo(it.mesh.geometry);
      if (!g2.attributes.position.count) { g2.dispose(); continue; }
      g2.applyMatrix4(it.mat4);
      geos.push(g2);
      mergedItems.push(it.mesh);
    }
    if (geos.length < 2) {
      geos.forEach(g2 => g2.dispose());
      return;
    }
    let merged = null;
    try { merged = BufferGeometryUtils.mergeGeometries(geos, false); } catch (e) { merged = null; }
    geos.forEach(g2 => g2.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      if (shell) m.userData.carShell = true;
      if (lite) m.userData.liteInt = true;
      m.matrixAutoUpdate = false;
      group.add(m);
      mergedItems.forEach(o => o.parent && o.parent.remove(o));
    }
  });
}

function carSideMats(line, open) {
  const sp = (typeof lineConsistSpec === 'function' && line) ? lineConsistSpec(line) : { carLen: CAR_LEN, stockType: 'A型车  定员 310' };
  const key = 'cs' + line.id + open + '_' + sp.carLen;
  if (!TRAIN_MATS[key]) {
    const dOffs = doorOffsetsOf(line);
    TRAIN_MATS[key] = {
      right: new THREE.MeshStandardMaterial({ map: texCarSide(line.color, open, false, line.badge, dOffs, line.color2, sp.carLen, sp.stockType), roughness: 0.42, metalness: 0.12, envMapIntensity: 0.8, alphaTest: 0.45, transparent: false }),
      left: new THREE.MeshStandardMaterial({ map: texCarSide(line.color, open, true, line.badge, dOffs, line.color2, sp.carLen, sp.stockType), roughness: 0.42, metalness: 0.12, envMapIntensity: 0.8, alphaTest: 0.45, transparent: false })
    };
  }
  return TRAIN_MATS[key];
}
const TRAIN_MATS = {};

class CabDisplay {
  constructor() {
    const [c1, x1] = cv2d(560, 350);
    const [c2, x2] = cv2d(560, 350);
    const [c3, x3] = cv2d(560, 350);
    this.c1 = c1; this.x1 = x1; this.c2 = c2; this.x2 = x2; this.c3 = c3; this.x3 = x3;
    this.t1 = toTex(c1); this.t2 = toTex(c2); this.t3 = toTex(c3);
    this.t1.anisotropy = 4; this.t2.anisotropy = 4; this.t3.anisotropy = 4;
    this.speedCanvas = document.createElement('canvas');
    this.speedCanvas.width = 320; this.speedCanvas.height = 320;
    this.sx = this.speedCanvas.getContext('2d');
    this.speedTex = toTex(this.speedCanvas);
    this.speedFaceCanvas = document.createElement('canvas');
    this.speedFaceCanvas.width = 320; this.speedFaceCanvas.height = 320;
    this.speedFaceCtx = this.speedFaceCanvas.getContext('2d');
    this.last = 0;
    this.lastATP = null; this.lastHMI = null; this.lastTCMS = null; this.lastSpeed = null;
    const curLine = (typeof line !== 'undefined' && line) ? line : { color: '#8CC63F', badge: '2', name: '上海地铁', cars: 6, vmax: 80 };
    const curSpec = (typeof lineConsistSpec === 'function') ? lineConsistSpec(curLine) : { cars: curLine.cars || 6, vmax: curLine.vmax || 80 };
    this.speedMaxKmh = curSpec.vmax >= 340 ? 440 : curSpec.vmax >= 200 ? 320 : curSpec.vmax >= 140 ? 180 : 120;
    this.drawSpeedoFace();
    const initSt = {
      signal: 2, signalDist: 0, speedKmh: 0, limit: curSpec.vmax || 80, distToStop: 0,
      doorOpen: true, doorT: 1, eb: false, traction: 0, brake: 0, regenOn: false,
      fault: null, cars: curSpec.cars || 6, atpWarn: false, overSpeed: false, ato: false, sigMode: 'cbtc',
      coupler: null, lineColor: curLine.color, lineBadge: curLine.badge, lineName: curLine.name,
      nextZh: '始发站', nextEn: 'Origin', schArr: 0, schDep: 0, clock: 0, delay: 0,
      depLeft: 30, progress: 0, fromZh: '起点', toZh: '终点'
    };
    this.drawATP(initSt);
    this.drawHMI(initSt);
    this.drawTCMS(initSt);
    this.drawSpeedo(initSt, 0);
  }
  update(dt, st, force = false) {
    const now = performance.now();
    const minInterval = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 200 : 100;
    if (!force && now - this.last < minInterval) return;
    this.last = now;

    const speed = Math.round(st.speedKmh);
    const limit = Math.round(st.vPermitted != null ? st.vPermitted : st.limit);
    const signalDist = Math.round(st.signalDist);
    const stopDist = Math.max(0, Math.round(st.distToStop));
    const maDist = Math.max(0, Math.round(st.maDist != null ? st.maDist : stopDist));
    const logPx = Math.round(320 * clamp(st.logTargetBar != null ? st.logTargetBar : 1, 0, 1));
    const badge = st.cbtcBadge || (st.sigMode === 'fixed' ? (st.ato ? 'AM-I' : 'SM-I') : (st.ato ? 'AM-C' : 'SM-C'));
    const atpKey = [badge, st.sigMode, !!st.ato, speed, limit, Math.round(st.vSbi || limit + 2),
      !!st.overSpeed, !!st.atpSbi, !!st.atpEbi, st.signal, signalDist, stopDist, maDist, logPx,
      !!st.doorOpen, !!st.doorEnable, !!st.respotNeeded, !!st.reverseAuth, !!st.eb, st.traction > 0.01, !!st.atpWarn].join('|');
    if (force || atpKey !== this.lastATP) {
      this.drawATP(st);
      this.lastATP = atpKey;
    }

    const delay = Math.round(st.delay);
    const delayBand = Math.abs(st.delay) > 60 ? 2 : Math.abs(st.delay) > 15 ? 1 : 0;
    const depLeft = st.depLeft != null && st.depLeft > -120 ? Math.round(Math.max(0, st.depLeft)) : null;
    const progressPx = Math.round(444 * st.progress);
    const cp = st.coupler || { tension: 0, compression: 0 };
    const cpVal = Math.abs(cp.compression) > Math.abs(cp.tension) ? cp.compression : cp.tension;
    const cpPx = Math.round(Math.min(1, Math.abs(cpVal / 160)) * 120);
    const cpBand = Math.abs(cpVal) > 120 ? 2 : Math.abs(cpVal) > 60 ? 1 : 0;
    const drive = G.drive;
    const driveKey = drive ? [drive.label ?? 0, drive.jerk ?? 0, drive.recKmh ?? 0, drive.comfort ?? 0].join('|') : 'inactive';
    const hmiKey = [st.lineColor, st.lineBadge, st.lineName, st.nextZh, st.nextEn,
      fmtClock(st.schArr), fmtClock(st.schDep), fmtClock(st.clock), delay, delayBand, depLeft,
      progressPx, st.fromZh, st.toZh, cpPx, Math.sign(cpVal), cpBand,
      Math.abs(cpVal) < 2 ? '—' : Math.round(cpVal), driveKey].join('|');
    if (force || hmiKey !== this.lastHMI) {
      this.drawHMI(st);
      this.lastHMI = hmiKey;
    }

    const isoKey = Array.isArray(st.isolatedDoors) ? st.isolatedDoors.join(',') : '';
    const faultKey = st.faultObj ? `${st.faultObj.caseId || st.fault}|${st.faultObj.step || 0}|${!!st.faultObj.reopenTried}` : (st.fault || '');
    const tcmsKey = [st.cars || 6, !!st.doorOpen, Math.round((st.doorT || 0) * 10),
      Math.round((st.traction || 0) * 20), Math.round((st.brake || 0) * 20),
      !!st.eb, !!st.regenOn, faultKey, st.lineColor,
      st.tcmsTab | 0, !!st.hscbClosed, !!st.pantoUp, Math.round(st.catenaryV ?? 1500),
      !!st.doorBypass, isoKey, st.wiperMode | 0, !!(st.radioLog && st.radioLog.orderNo)].join('|');
    if (force || tcmsKey !== this.lastTCMS) {
      this.drawTCMS(st);
      this.lastTCMS = tcmsKey;
    }

    const speedStep = Math.round(st.speedKmh * 2) / 2;
    if (force || speedStep !== this.lastSpeed) {
      this.drawSpeedo(st, speedStep);
      this.lastSpeed = speedStep;
    }
  }
  drawATP(st) {
    const x = this.x1, W = 560, H = 350;
    x.fillStyle = '#06110c'; x.fillRect(0, 0, W, H);
    x.strokeStyle = st.atpEbi || st.eb ? '#ff5a4a' : st.atpSbi ? '#ffb020' : '#1d3a2e';
    x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
    x.fillStyle = '#0c1f17'; x.fillRect(0, 0, W, 46);
    x.fillStyle = '#5ef2a8'; x.font = '700 23px "Microsoft YaHei",sans-serif';
    x.fillText('CBTC DMI · 列车自动防护', 16, 31);

    // 标准模式徽章：AM-C / AM-I / SM-C / SM-I / RM / NRM / OFF
    const badge = st.cbtcBadge || (st.sigMode === 'fixed' ? (st.ato ? 'AM-I' : 'SM-I') : (st.ato ? 'AM-C' : 'SM-C'));
    const badgeBg = badge === 'NRM' || badge === 'OFF' ? '#4a1816'
      : badge.endsWith('-I') || badge === 'RM' ? '#3d2a08'
        : badge.startsWith('AM') ? '#0f3a26' : '#13302a';
    const badgeFg = badge === 'NRM' || badge === 'OFF' ? '#ff7c6e'
      : badge.endsWith('-I') || badge === 'RM' ? '#ffb020' : '#7dffc0';
    x.fillStyle = badgeBg; x.fillRect(W - 118, 9, 102, 28);
    x.strokeStyle = badgeFg; x.lineWidth = 1.5; x.strokeRect(W - 118, 9, 102, 28);
    x.fillStyle = badgeFg; x.font = '700 18px ui-monospace,monospace';
    x.fillText(badge, W - 103, 29);

    // 实测速度（超限/干预分级变色）
    const vCol = st.atpEbi || st.eb ? '#ff5a4a' : st.atpSbi ? '#ff9f43' : st.atpWarn ? '#ffe083' : '#7dffc0';
    x.fillStyle = vCol; x.font = '700 94px ui-monospace,monospace';
    x.fillText(String(Math.round(st.speedKmh)).padStart(3, '0'), 24, 148);
    x.fillStyle = '#3f8f6c'; x.font = '600 18px "Microsoft YaHei",sans-serif';
    x.fillText('km/h', 216, 146);

    // 允许速度 V_perm（橙色游标框 + SBI 阈值）
    const vPerm = Math.round(st.vPermitted != null ? st.vPermitted : st.limit);
    const vSbiTxt = st.controlMode === 'NRM' ? 'NRM' : Math.round(st.vSbi != null ? st.vSbi : vPerm + 2);
    x.fillStyle = '#0f2a1e'; x.fillRect(300, 62, 240, 92);
    x.strokeStyle = st.atpSbi ? '#ff5a4a' : '#ff9f43'; x.lineWidth = 2; x.strokeRect(300, 62, 240, 92);
    x.fillStyle = '#f6ad55'; x.font = '600 15px "Microsoft YaHei",sans-serif';
    x.fillText('Vperm 允许速度', 314, 85);
    x.fillStyle = '#9aa8a4'; x.font = '600 13px ui-monospace,monospace';
    x.fillText('SBI ' + vSbiTxt, 456, 85);
    x.fillStyle = st.overSpeed || st.atpSbi ? '#ff6b5a' : '#ffad42';
    x.font = '700 52px ui-monospace,monospace';
    x.fillText(String(vPerm).padStart(2, '0'), 316, 138);

    // 前方信号机 / MA 来源
    if (st.signal !== undefined) {
      const cbtcPerm = st.sigMode !== 'fixed';
      const sc = cbtcPerm ? '#38bdf8' : (['#ff5a4a', '#ffb020', '#3ddc97'][st.signal] || '#3ddc97');
      const sTxt = cbtcPerm ? 'CBTC 蓝' : (['红', '黄', '绿'][st.signal] || '');
      x.fillStyle = '#0f2a1e'; x.fillRect(300, 160, 240, 50);
      x.strokeStyle = '#2f7c58'; x.lineWidth = 1.5; x.strokeRect(300, 160, 240, 50);
      x.fillStyle = sc;
      x.beginPath(); x.arc(320, 185, 8, 0, TAU); x.fill();
      x.fillStyle = '#8fa8a0'; x.font = '600 15px "Microsoft YaHei",sans-serif';
      x.fillText('信号进路', 336, 191);
      x.fillStyle = sc; x.font = '700 16px ui-monospace,monospace';
      x.fillText(sTxt, 404, 191);
      x.fillStyle = '#7f9a90'; x.font = '600 14px ui-monospace,monospace';
      x.fillText(Math.round(st.signalDist) + 'm', 476, 191);
    }

    // 0–1000m 标准对数目标距离光带
    const maDist = Math.max(0, Math.round(st.maDist != null ? st.maDist : st.distToStop));
    const logRatio = clamp(st.logTargetBar != null ? st.logTargetBar : Math.log10(1 + clamp(maDist, 0, 1000)) / Math.log10(1001), 0, 1);
    x.fillStyle = '#8fa8a0'; x.font = '600 14px "Microsoft YaHei",sans-serif';
    x.fillText('目标距离 (0–1000m)', 24, 182);
    x.fillStyle = '#e8fff4'; x.font = '700 32px ui-monospace,monospace';
    x.fillText(maDist + 'm', 176, 186);

    const bw = 264, bx = 24, by = 198;
    x.fillStyle = '#132b20'; x.fillRect(bx, by, bw, 14);
    const barCol = maDist < 50 ? '#ff5a4a' : maDist < 220 ? '#ffb020' : '#3ddc97';
    x.fillStyle = barCol; x.fillRect(bx, by, bw * logRatio, 14);
    // 对数刻度线：10m / 100m / 1000m
    x.fillStyle = '#7f9a90'; x.font = '500 11px ui-monospace,monospace';
    for (const [mTick, lbl] of [[10, '10'], [100, '100'], [1000, '1k']]) {
      const tx = bx + bw * (Math.log10(1 + mTick) / Math.log10(1001));
      x.fillRect(tx - 0.5, by - 2, 1.5, 18);
      x.fillText(lbl, tx - 8, by + 27);
    }

    // 状态栏（车门安全回路 + ATP 干预层级）
    x.fillStyle = '#0c1f17'; x.fillRect(0, 248, W, 102);
    x.font = '600 17px "Microsoft YaHei",sans-serif';
    const doorMsg = st.doorOpen ? '● 车门开启'
      : st.doorEnable ? '● 停稳对标 · 允许开门'
        : st.respotNeeded ? '● 欠标 · 需二次对标'
          : st.reverseAuth ? '● 退行授权 · 限速 5'
            : '● 门联锁封锁';
    x.fillStyle = st.doorOpen ? '#ffb020' : st.doorEnable ? '#5ef2a8' : '#8fa8a0';
    x.fillText(doorMsg, 20, 280);

    x.fillStyle = st.eb || st.atpEbi ? '#ff5a4a' : st.atpSbi ? '#ffb020' : '#3f8f6c';
    x.fillText(st.atpEbi ? '● ATP 紧急干预' : st.eb ? '● 紧急制动' : st.atpSbi ? '● ATP 常用干预' : '● 制动正常', 20, 310);

    x.fillStyle = st.traction > 0.01 ? '#5ef2a8' : '#3f8f6c';
    x.fillText(st.traction > 0.01 ? '● 牵引输出' : '● 牵引切除', 300, 280);

    const atpStatus = st.controlMode === 'NRM' ? '● NRM ATP切除'
      : st.atpSbi ? '● 超速干预 (SBI)'
        : st.atpWarn ? '● ATP 超速报警'
          : '● ATP 监督正常';
    x.fillStyle = st.controlMode === 'NRM' || st.atpSbi ? '#ff6b5a' : st.atpWarn ? '#ffb020' : '#3f8f6c';
    x.fillText(atpStatus, 300, 310);

    x.fillStyle = '#1a3a2c'; x.fillRect(16, 330, W - 32, 2);
    x.fillStyle = '#3f8f6c'; x.font = '500 12px ui-monospace,monospace';
    x.fillText(`SHANGHAI METRO  CBTC-ATP  [${badge}]`, 18, 344);
    this.t1.needsUpdate = true;
  }
  drawHMI(st) {
    const x = this.x2, W = 560, H = 350;
    x.fillStyle = '#080d14'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#1a2c40'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
    const drive = G.drive;
    if (drive) {
      const items = [
        ['级位', String(drive.label ?? 0)],
        ['冲击', (drive.jerk ?? 0).toFixed(2) + 'm/s³'],
        ['进站', Math.round(drive.recKmh ?? 0) + 'km/h'],
        ['舒适', Math.round(drive.comfort ?? 0)]
      ];
      x.save();
      x.fillStyle = '#101c29'; x.fillRect(88, 5, 452, 20);
      items.forEach((item, i) => {
        const xx = 96 + i * 111;
        x.fillStyle = '#7f95a8'; x.font = '600 11px "Microsoft YaHei",sans-serif';
        x.fillText(item[0], xx, 19);
        const labelW = x.measureText(item[0]).width;
        x.fillStyle = '#dfeefb'; x.font = '700 12px ui-monospace,monospace';
        x.fillText(item[1], xx + labelW + 5, 19);
      });
      x.restore();
    }
    // 线路徽标（按线路色亮度自适应黑/白字色）
    const lineInk = typeof contrastInk === 'function' ? contrastInk(st.lineColor) : '#08110a';
    x.fillStyle = st.lineColor; x.fillRect(0, 0, 74, H);
    x.fillStyle = lineInk; x.font = '800 52px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
    x.fillText(st.lineBadge, 37, 88);
    x.save(); x.translate(37, 110); x.rotate(PI / 2);
    x.fillStyle = lineInk; x.font = '700 18px "Microsoft YaHei",sans-serif'; x.textAlign = 'left';
    x.fillText(st.lineName, 0, 0); x.restore();
    x.textAlign = 'left';
    // 下一站
    x.fillStyle = '#7f95a8'; x.font = '600 14px "Microsoft YaHei",sans-serif';
    x.fillText('下一站  NEXT STATION', 98, 40);
    x.fillStyle = '#ffffff'; x.font = '800 46px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText(st.nextZh, 96, 92);
    x.fillStyle = '#7f95a8'; x.font = '500 19px "Segoe UI",sans-serif';
    x.fillText(st.nextEn, 98, 118);
    // 时刻
    x.strokeStyle = '#1c2f42'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(96, 136); x.lineTo(540, 136); x.stroke();
    /* 正晚点表述：真实 HMI 不会只给一个带符号的数字，
       而是直接说「早点 / 晚点 / 正点」。这里按 ±5 s 分界。 */
    const dv = Math.round(st.delay);
    let puncTxt;
    if (Math.abs(dv) <= 5) puncTxt = '正点';
    else if (dv < 0) puncTxt = '早点 ' + (-dv) + ' s';
    else puncTxt = '晚点 ' + dv + ' s';
    /* 停站时补一个「距计划发车还有多久」：正点与否之外，
       司机真正要判断的是「还能不能按点发车」。 */
    if (st.depLeft != null && st.depLeft > -120) {
      puncTxt += ' · 余 ' + Math.round(Math.max(0, st.depLeft)) + 's';
    }
    const rows = [
      ['计划到达', fmtClock(st.schArr)],
      ['计划发车', fmtClock(st.schDep)],
      ['当前时间', fmtClock(st.clock)],
      ['正晚点', puncTxt]
    ];
    rows.forEach((r, i) => {
      const yy = 164 + i * 34;
      x.fillStyle = '#7f95a8'; x.font = '500 17px "Microsoft YaHei",sans-serif';
      x.fillText(r[0], 98, yy);
      /* ±60 s 以上转红告警（与 HUD / ATS 同口径），±15 s 以上琥珀 */
      x.fillStyle = i === 3 ? (Math.abs(st.delay) > 60 ? '#ff6b5a' : Math.abs(st.delay) > 15 ? '#ffb020' : '#6ef0b0') : '#dfeefb';
      x.font = '600 21px ui-monospace,monospace';
      x.fillText(r[1], 250, yy);
    });
    // 线路条
    x.fillStyle = '#0f1a26'; x.fillRect(96, 292, 444, 6);
    x.fillStyle = st.lineColor; x.fillRect(96, 292, 444 * st.progress, 6);
    x.fillStyle = st.lineColor;
    x.beginPath(); x.arc(96 + 444 * st.progress, 295, 7, 0, TAU); x.fill();
    x.fillStyle = '#5c7386'; x.font = '500 12px "Microsoft YaHei",sans-serif';
    x.fillText(st.fromZh, 96, 318);
    x.textAlign = 'right'; x.fillText(st.toZh, 540, 318);
    x.textAlign = 'left';

    /* ---- 车钩力仪表（多质点动力学的可视化） ----
       放在线路条上方独立一行，避免压住站名。
       横轴以 0 为中心：向右为拉伸（起动时后车拖曳），向左为压缩（制动时后车顶上）。
       量程 ±160 kN，超过 120 kN 转红。这是驾驶室里唯一能「看见」车钩的地方。 */
    const cp = st.coupler || { tension: 0, compression: 0 };
    const cpVal = Math.abs(cp.compression) > Math.abs(cp.tension) ? cp.compression : cp.tension;
    const cpMax = 160;
    const barX = 300, barY = 330, barW = 240, barH = 10;
    x.fillStyle = '#0d1720'; x.fillRect(barX, barY, barW, barH);
    x.strokeStyle = '#1c2f42'; x.lineWidth = 1; x.strokeRect(barX, barY, barW, barH);

    const mid = barX + barW / 2;
    const norm = clamp(cpVal / cpMax, -1, 1);
    const fillW = Math.abs(norm) * (barW / 2);
    const cc = Math.abs(cpVal) > 120 ? '#ff6b5a' : Math.abs(cpVal) > 60 ? '#ffb020' : '#6ec7ff';
    x.fillStyle = cc;
    if (norm >= 0) x.fillRect(mid, barY, fillW, barH);
    else x.fillRect(mid - fillW, barY, fillW, barH);
    /* 零位与 ±50% 刻度 */
    x.fillStyle = '#3a5570'; x.fillRect(mid - 1, barY - 2, 2, barH + 4);
    x.fillStyle = '#1c2f42';
    for (const f of [-0.5, 0.5]) x.fillRect(mid + (barW / 2) * f, barY, 1, barH);

    /* 标签与读数：都放左侧（右侧会被 560px 画布裁掉） */
    x.font = '500 12px "Microsoft YaHei",sans-serif';
    x.fillStyle = '#5c7386';
    x.fillText('车钩', 96, barY + 9);
    x.fillStyle = cc;
    x.font = '700 13px ui-monospace,monospace';
    x.textAlign = 'right';
    x.fillText(Math.abs(cpVal) < 2 ? '—' : (cpVal > 0 ? '+' : '') + Math.round(cpVal) + ' kN', barX - 6, barY + 9);
    x.textAlign = 'left';

    this.t2.needsUpdate = true;
  }
  drawTCMS(st) {
    const x = this.x3, W = 560, H = 350;
    const tab = st.tcmsTab | 0;
    const catV = st.catenaryV != null ? Math.round(st.catenaryV) : 1500;
    const hscbOk = st.hscbClosed !== false;
    const pantoOk = st.pantoUp !== false;
    const fObj = st.faultObj || null;
    const iso = Array.isArray(st.isolatedDoors) ? st.isolatedDoors : [];

    x.fillStyle = '#070f16'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#1b3146'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
    x.fillStyle = '#0d1b28'; x.fillRect(0, 0, W, 42);
    x.fillStyle = '#6ec7ff'; x.font = '700 20px "Microsoft YaHei",sans-serif';
    x.fillText('TCMS  车辆控制与诊断', 14, 28);
    x.fillStyle = catV < 750 || !pantoOk ? '#ff6b5a' : '#5ef2a8';
    x.font = '700 14px ui-monospace,monospace';
    x.fillText(`DC ${catV}V`, 298, 28);
    x.fillStyle = hscbOk ? '#5ef2a8' : '#ff5a4a';
    x.fillText(hscbOk ? 'HSCB 闭合' : 'HSCB 跳闸', 392, 28);
    if (st.doorBypass) {
      x.fillStyle = '#ffb020';
      x.fillText('旁路', 506, 28);
    }

    const n = Math.min(8, Math.max(3, st.cars || 6));
    if (tab === 0) {
      // Tab 0: 运行总览
      const gap = 8, margin = 20;
      const cw = Math.floor((W - margin * 2 - gap * (n - 1)) / n);
      const cy = 58, ch = 92;
      for (let i = 0; i < n; i++) {
        const cx = margin + i * (cw + gap);
        const isMotor = i > 0 && i < n - 1;
        const hasIso = iso.some(d => d.startsWith((i + 1) + '-'));
        const isJamCar = fObj && fObj.type === 'door' && ((fObj.car && fObj.car === i + 1) || (!fObj.car && i === 2));
        x.fillStyle = '#112232'; x.fillRect(cx, cy, cw, ch);
        x.strokeStyle = isJamCar ? '#ff5a4a' : hasIso ? '#ffb020' : st.fault ? '#ffb020' : '#2d5270';
        x.lineWidth = 2; x.strokeRect(cx, cy, cw, ch);
        x.fillStyle = '#cfe4f2'; x.font = '700 14px ui-monospace,monospace'; x.textAlign = 'center';
        x.fillText((i + 1) + (isMotor ? 'M' : 'Tc'), cx + cw / 2, cy + 22);
        for (let d = 0; d < 4; d++) {
          const did = `${i + 1}-${d + 1}`;
          const isIsoD = iso.includes(did);
          const isJamD = fObj && fObj.doorId === did;
          x.fillStyle = isJamD ? '#ff4d4f' : isIsoD ? '#7f8c8d' : (st.doorOpen ? '#ffb020' : '#3ddc97');
          x.fillRect(cx + 8 + d * Math.floor((cw - 16) / 4), cy + 38, 9, 16);
        }
        x.fillStyle = isJamCar ? '#ff6b5a' : hasIso ? '#ffb020' : '#6ef0b0';
        x.font = '600 11px "Microsoft YaHei",sans-serif';
        x.fillText(isJamCar ? '门故障' : hasIso ? '已隔离' : (st.doorOpen ? '门开' : '闭锁'), cx + cw / 2, cy + 78);
      }
      x.textAlign = 'left';
      const tr = clamp(st.traction || 0, 0, 1);
      const br = clamp(st.brake || 0, 0, 1);
      x.fillStyle = '#8fa8b8'; x.font = '600 14px "Microsoft YaHei",sans-serif';
      x.fillText('牵引出力', 20, 184);
      x.fillStyle = '#112230'; x.fillRect(114, 170, 422, 16);
      x.fillStyle = (!hscbOk || st.fault === 'traction') ? '#ffb020' : '#3ddc97';
      x.fillRect(114, 170, Math.round(422 * tr), 16);
      x.fillStyle = '#8fa8b8';
      x.fillText(st.regenOn ? '再生制动' : '空气制动', 20, 218);
      x.fillStyle = '#112230'; x.fillRect(114, 204, 422, 16);
      x.fillStyle = st.eb ? '#ff5a4a' : st.regenOn ? '#6ec7ff' : '#ffb020';
      x.fillRect(114, 204, Math.round(422 * br), 16);

      x.fillStyle = '#0d1b28'; x.fillRect(18, 240, W - 36, 48);
      x.strokeStyle = st.fault || !hscbOk ? '#ff5a4a' : '#24425c'; x.lineWidth = 2; x.strokeRect(18, 240, W - 36, 48);
      x.fillStyle = st.fault || !hscbOk ? '#ff8b8d' : '#5ef2a8';
      x.font = '700 16px "Microsoft YaHei",sans-serif';
      const fTxt = !hscbOk ? '⚠ HSCB 高速断路器断开 · 请确认网压后复位'
        : st.fault ? `⚠ ${fObj?.brief || st.faultName || st.fault}（点击下方【故障诊断】处理）`
          : '● 车辆系统全部正常 · 1500V/SIV/空压机在线';
      x.fillText(fTxt, 30, 270);
    } else if (tab === 1) {
      // Tab 1: 车门与空调状态
      x.fillStyle = '#9ac0d8'; x.font = '700 15px "Microsoft YaHei",sans-serif';
      x.fillText('各车客室车门与空调矩阵（点击按钮可单门隔离）', 20, 68);
      for (let i = 0; i < n; i++) {
        const yRow = 84 + i * 21;
        x.fillStyle = '#cfe4f2'; x.font = '700 13px ui-monospace,monospace';
        x.fillText(`${i + 1}车`, 20, yRow + 13);
        for (let d = 1; d <= 4; d++) {
          const did = `${i + 1}-${d}`;
          const isJam = fObj && fObj.doorId === did;
          const isIso = iso.includes(did);
          x.fillStyle = isJam ? '#52181a' : isIso ? '#3b3316' : '#0f2b22';
          x.fillRect(66 + (d - 1) * 76, yRow, 68, 17);
          x.strokeStyle = isJam ? '#ff5a4a' : isIso ? '#ffb020' : '#2f7c58';
          x.lineWidth = 1; x.strokeRect(66 + (d - 1) * 76, yRow, 68, 17);
          x.fillStyle = isJam ? '#ff8b8d' : isIso ? '#ffd166' : '#5ef2a8';
          x.font = '600 11px ui-monospace,monospace';
          x.fillText(`${did} ${isJam ? '卡阻' : isIso ? '隔离' : (st.doorOpen ? '开' : '关')}`, 72 + (d - 1) * 76, yRow + 12);
        }
        x.fillStyle = '#7fa0b5'; x.font = '500 12px ui-monospace,monospace';
        x.fillText(`HVAC 24.${i % 3}℃`, 388, yRow + 12);
      }
      if (fObj && fObj.type === 'door') {
        x.fillStyle = '#1f4b6e'; x.fillRect(336, 250, 204, 38);
        x.strokeStyle = '#6ec7ff'; x.lineWidth = 2; x.strokeRect(336, 250, 204, 38);
        x.fillStyle = '#ffffff'; x.font = '700 15px "Microsoft YaHei",sans-serif';
        x.fillText(`单门手动隔离 (${fObj.doorId || '故障门'})`, 348, 275);
      }
    } else if (tab === 2) {
      // Tab 2: 牵引辅助电路 (VVVF / HSCB / PANTO)
      x.fillStyle = '#9ac0d8'; x.font = '700 15px "Microsoft YaHei",sans-serif';
      x.fillText('高压受流 / HSCB 高速断路器 / VVVF 逆变器', 20, 68);
      const cards = [
        ['受电弓 / 集电靴', pantoOk ? '升弓供电' : '已降弓隔离', pantoOk ? '#5ef2a8' : '#ff6b5a'],
        ['接触网 / 三轨网压', `DC ${catV} V`, catV >= 750 ? '#5ef2a8' : '#ff5a4a'],
        ['高速断路器 HSCB', hscbOk ? '闭合就绪' : '跳闸断开！', hscbOk ? '#5ef2a8' : '#ff5a4a'],
        ['辅助逆变 SIV', pantoOk && catV >= 750 ? 'AC 380V 正常' : '失压停机', pantoOk && catV >= 750 ? '#5ef2a8' : '#ffb020']
      ];
      cards.forEach(([k, val, col], idx) => {
        const cx = 20 + (idx % 2) * 266, cy = 84 + Math.floor(idx / 2) * 74;
        x.fillStyle = '#0d1d2b'; x.fillRect(cx, cy, 252, 62);
        x.strokeStyle = '#24425c'; x.lineWidth = 1.5; x.strokeRect(cx, cy, 252, 62);
        x.fillStyle = '#8fa8b8'; x.font = '600 13px "Microsoft YaHei",sans-serif';
        x.fillText(k, cx + 14, cy + 24);
        x.fillStyle = col; x.font = '700 20px ui-monospace,monospace';
        x.fillText(val, cx + 14, cy + 50);
      });
      const canReset = !hscbOk && catV >= 750;
      x.fillStyle = canReset ? '#17543a' : hscbOk ? '#132433' : '#3a2614';
      x.fillRect(336, 250, 204, 38);
      x.strokeStyle = canReset ? '#5ef2a8' : '#2d5270'; x.lineWidth = 2; x.strokeRect(336, 250, 204, 38);
      x.fillStyle = canReset ? '#ffffff' : '#8fa8b8'; x.font = '700 15px "Microsoft YaHei",sans-serif';
      x.fillText(hscbOk ? 'HSCB 状态正常' : catV >= 750 ? '点击闭合 HSCB 复位' : '等待网压恢复 1500V…', 348, 275);
    } else {
      // Tab 3: 故障诊断与隔离向导
      x.fillStyle = '#9ac0d8'; x.font = '700 15px "Microsoft YaHei",sans-serif';
      x.fillText('故障诊断与标准作业向导 (SOP)', 20, 68);
      x.fillStyle = '#0d1b28'; x.fillRect(20, 82, W - 40, 156);
      x.strokeStyle = fObj ? '#ff5a4a' : '#24425c'; x.lineWidth = 2; x.strokeRect(20, 82, W - 40, 156);
      x.font = '600 15px "Microsoft YaHei",sans-serif';
      if (!fObj) {
        x.fillStyle = '#5ef2a8';
        x.fillText('● 当前无活动故障 · VOBC / VVVF / 制动 / 车门均正常', 34, 128);
        x.fillStyle = '#8fa8b8'; x.font = '500 14px "Microsoft YaHei",sans-serif';
        x.fillText(st.radioLog ? `最新行调命令：${st.radioLog.orderNo} (${st.radioLog.authKind})` : '无线电台：热备中（点击驾驶台呼叫按钮联系行调）', 34, 168);
      } else {
        x.fillStyle = '#ff8b8d';
        x.fillText(`当前故障：${fObj.brief || fObj.name}`, 34, 114);
        x.fillStyle = '#e2edf3'; x.font = '500 14px "Microsoft YaHei",sans-serif';
        const lines = fObj.caseId === 'door_jam'
          ? [
              `${fObj.reopenTried ? '[✓]' : '[→]'} 1. 点击台面【再开闭】按钮尝试弹开异物`,
              `${iso.includes(fObj.doorId) ? '[✓]' : '[ ]'} 2. 前往【车门空调】页隔离 ${fObj.doorId || '3-2'} 车门（或掀盖旁路）`
            ]
          : fObj.caseId === 'hscb_trip'
            ? [
                `[→] 1. 主手柄拉回零位 (N)，确认网压恢复 DC 1500V (当前 ${catV}V)`,
                `[${hscbOk ? '✓' : ' '}] 2. 按台面【HSCB 闭合】或【牵引辅助】页复位按钮`
              ]
            : fObj.caseId === 'vobc_freeze'
              ? [
                  `${!st.eb ? '[✓]' : '[→]'} 1. 停稳并缓解紧急制动 (空格/拍红钮)`,
                  `${st.radioLog ? '[✓]' : '[ ]'} 2. 点击【无线电呼叫】领调度命令，切 RM 进站停稳后重启 VOBC`
                ]
              : [
                  `[→] 处理指导：${fObj.hint || '回零位 / 停稳后在右侧或按 L 执行复位'}`
                ];
        lines.forEach((ln, idx) => x.fillText(ln, 34, 152 + idx * 32));
        x.fillStyle = '#1f4b6e'; x.fillRect(336, 250, 204, 38);
        x.strokeStyle = '#6ec7ff'; x.lineWidth = 2; x.strokeRect(336, 250, 204, 38);
        x.fillStyle = '#ffffff'; x.font = '700 15px "Microsoft YaHei",sans-serif';
        const actLbl = fObj.caseId === 'door_jam' ? (fObj.reopenTried ? '隔离故障车门' : '执行再开闭')
          : fObj.caseId === 'hscb_trip' ? '复位闭合 HSCB'
            : fObj.caseId === 'vobc_freeze' ? '重启车载 VOBC' : '执行故障复位';
        x.fillText(actLbl, 366, 275);
      }
    }

    // 底部 4 页签触摸栏（y = 302..344）
    const tabs = ['运行总览', '车门空调', '牵引辅助', '故障诊断'];
    tabs.forEach((lbl, idx) => {
      const tx = 14 + idx * 134, tw = 128, active = tab === idx;
      x.fillStyle = active ? '#173a56' : '#0b1620';
      x.fillRect(tx, 302, tw, 40);
      x.strokeStyle = active ? '#6ec7ff' : '#24425c';
      x.lineWidth = active ? 2 : 1.5;
      x.strokeRect(tx, 302, tw, 40);
      x.fillStyle = active ? '#ffffff' : (idx === 3 && st.fault ? '#ff8b8d' : '#8fa8b8');
      x.font = active ? '700 15px "Microsoft YaHei",sans-serif' : '600 14px "Microsoft YaHei",sans-serif';
      x.textAlign = 'center';
      x.fillText(lbl, tx + tw / 2, 327);
    });
    x.textAlign = 'left';
    this.t3.needsUpdate = true;
  }
  drawSpeedoFace() {
    const x = this.speedFaceCtx, a0 = PI * 0.75, a1 = PI * 2.25;
    const vmax = this.speedMaxKmh || 120;
    const step = vmax > 200 ? 10 : 5;
    const bigStep = vmax > 200 ? 40 : 20;
    x.fillStyle = '#0b0f12'; x.beginPath(); x.arc(160, 160, 156, 0, TAU); x.fill();
    for (let v = 0; v <= vmax; v += step) {
      const a = lerp(a0, a1, v / vmax);
      const big = v % bigStep === 0 || (vmax <= 120 && v % 10 === 0), r1 = big ? 118 : 128;
      x.strokeStyle = v >= vmax * 0.82 ? '#ff6b5a' : '#8fa8a0';
      x.lineWidth = big ? 3 : 1.5;
      x.beginPath();
      x.moveTo(160 + Math.cos(a) * r1, 160 + Math.sin(a) * r1);
      x.lineTo(160 + Math.cos(a) * 140, 160 + Math.sin(a) * 140);
      x.stroke();
      if (v % bigStep === 0 || (vmax <= 120 && v % 10 === 0)) {
        x.fillStyle = v >= vmax * 0.82 ? '#ff8f80' : '#cfe6dd';
        x.font = '600 18px ui-monospace,monospace';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(String(v), 160 + Math.cos(a) * 96, 160 + Math.sin(a) * 96);
      }
    }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#5c7386'; x.font = '600 13px "Segoe UI",sans-serif';
    x.fillText('km/h', 160, 220);
  }
  drawSpeedo(st, speedKmh) {
    const x = this.sx, W = 320, H = 320;
    const vmax = this.speedMaxKmh || 120;
    x.clearRect(0, 0, W, H);
    x.drawImage(this.speedFaceCanvas, 0, 0);
    const a0 = PI * 0.75, a1 = PI * 2.25;
    const a = lerp(a0, a1, clamp(speedKmh / vmax, 0, 1));
    x.strokeStyle = '#6ef0b0'; x.lineWidth = 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(160, 160);
    x.lineTo(160 + Math.cos(a) * 112, 160 + Math.sin(a) * 112); x.stroke();
    x.fillStyle = '#0b0f12'; x.beginPath(); x.arc(160, 160, 13, 0, TAU); x.fill();
    x.strokeStyle = '#6ef0b0'; x.lineWidth = 2; x.beginPath(); x.arc(160, 160, 13, 0, TAU); x.stroke();
    this.speedTex.needsUpdate = true;
  }
}

function texButtonPanel() {
  if (TEX_CACHE.has('btnpanel')) return TEX_CACHE.get('btnpanel');
  const [c, x] = cv2d(512, 256);
  x.fillStyle = '#20262a'; x.fillRect(0, 0, 512, 256);
  x.strokeStyle = '#3a444a'; x.lineWidth = 3; x.strokeRect(4, 4, 504, 248);
  const btns = [['开门', 40, 40], ['关门', 190, 40], ['鸣笛', 340, 40], ['头灯', 40, 140], ['广播', 190, 140], ['对讲', 340, 140]];
  btns.forEach(([t, bx, by]) => {
    x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(bx, by + 34, 130, 40);
    x.strokeStyle = '#4a565d'; x.lineWidth = 2; x.strokeRect(bx, by + 34, 130, 40);
    x.fillStyle = '#c9d6dd'; x.font = '600 22px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
    x.fillText(t, bx + 65, by + 62);
    x.fillStyle = '#0d1114'; x.beginPath(); x.arc(bx + 65, by + 12, 11, 0, TAU); x.fill();
    x.strokeStyle = '#4a565d'; x.beginPath(); x.arc(bx + 65, by + 12, 11, 0, TAU); x.stroke();
  });
  x.textAlign = 'left';
  const t = toTex(c);
  TEX_CACHE.set('btnpanel', t);
  return t;
}

function texClipboard(st) {
  const curL = typeof line !== 'undefined' && line ? line : null;
  const sp = typeof lineConsistSpec === 'function' && curL ? lineConsistSpec(curL) : { cars: 6, label: 'A 型车' };
  const key = 'clip' + st.zh + '_' + sp.cars + '_' + sp.label;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const [c, x] = cv2d(256, 340);
  x.fillStyle = '#e8e4d8'; x.fillRect(0, 0, 256, 340);
  x.fillStyle = '#2b3236'; x.font = '700 19px "Microsoft YaHei",sans-serif';
  x.fillText('本次乘务', 16, 34);
  x.strokeStyle = '#b9b3a4'; x.lineWidth = 1;
  for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(16, 56 + i * 30); x.lineTo(240, 56 + i * 30); x.stroke(); }
  x.fillStyle = '#3b444a'; x.font = '500 13px ui-monospace,monospace';
  x.fillText(st.zh, 18, 76);
  x.fillText(`${sp.cars} 辆编组  ${sp.label}`, 18, 106);
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

function carLoadProfile(clockSec, surgeBoost = false) {
  const sec = Number.isFinite(clockSec) ? ((clockSec % 86400) + 86400) % 86400 : 8 * 3600;
  const hour = sec / 3600;
  const peak = (hour >= 7 && hour < 9) || (hour >= 17 && hour < 19);
  const daytime = (hour >= 9 && hour < 17) || (hour >= 19 && hour < 21.5);
  let seatRate = peak ? 0.85 : daytime ? 0.50 : 0.25;
  let standRate = peak ? 0.88 : daytime ? 0.42 : 0.16;
  if (surgeBoost) {
    seatRate = Math.min(0.92, seatRate + 0.18);
    standRate = 1.0;
  }
  return { seatRate, standRate };
}

/* 通用车壳的站客锚点（缩放横向/纵向以适配 C 型窄体与 APM 短车厢）。 */
function genericStandingAnchors(wScale, lScale) {
  return [
    { x: -0.68 * wScale, z: -6.78 * lScale }, { x: 0.68 * wScale, z: -3.52 * lScale }, { x: -0.68 * wScale, z: 3.52 * lScale }, { x: 0.68 * wScale, z: 6.78 * lScale },
    { x: 0.56 * wScale, z: -9.6 * lScale }, { x: -0.54 * wScale, z: -5.2 * lScale }, { x: 0.52 * wScale, z: -0.4 * lScale }, { x: -0.54 * wScale, z: 0.8 * lScale },
    { x: 0.56 * wScale, z: 5.2 * lScale }, { x: -0.52 * wScale, z: 9.4 * lScale }, { x: 0.18 * wScale, z: -6.1 * lScale }, { x: -0.20 * wScale, z: -2.1 * lScale },
    { x: 0.20 * wScale, z: 2.1 * lScale }, { x: -0.18 * wScale, z: 6.1 * lScale }
  ];
}

function refreshTrainPassengerLoads(surgeBoost = false) {
  const opts = { clock: G.clock, surge: !!surgeBoost };
  if (train && typeof train.refreshOperationalPassengerLoad === 'function') train.refreshOperationalPassengerLoad(opts);
  if (train && typeof train.refreshCarPassengers === 'function') train.refreshCarPassengers(opts);
  if (typeof aiTrains !== 'undefined') {
    for (const ai of aiTrains) {
      if (!ai || ai.dead || !ai.train) continue;
      // Physical load refresh is independent from whether an AI interior is currently rendered.
      if (typeof ai.train.refreshOperationalPassengerLoad === 'function') ai.train.refreshOperationalPassengerLoad(opts);
      if (ai.train._fullInterior && typeof ai.train.refreshCarPassengers === 'function') ai.train.refreshCarPassengers(opts);
    }
  }
}

function trainModelDataReady(model) {
  if (model === 'L16') return typeof L16_DATA !== 'undefined' && !!L16_DATA && typeof L16_TEX_B64 !== 'undefined' && !!L16_TEX_B64 && typeof L16_LCD_DATA !== 'undefined' && !!L16_LCD_DATA;
  if (model === 'L3') return typeof L3_DATA !== 'undefined' && !!L3_DATA;
  if (model === 'L11') return typeof L11_DATA !== 'undefined' && !!L11_DATA;
  if (model === 'CRH3A') return typeof CRH3A_DATA !== 'undefined' && !!CRH3A_DATA && typeof CRH3A_TEX_B64 !== 'undefined' && !!CRH3A_TEX_B64;
  return true;
}

class Train {
  constructor(line, route, opts = {}) {
    this.line = line;
    this._rtmProfile = typeof rtmShanghaiProfile === 'function' ? rtmShanghaiProfile(line) : null;
    const _tm = line && line.model;
    this._useL16 = _tm === 'L16' && trainModelDataReady('L16');
    this._useL3 = _tm === 'L3' && trainModelDataReady('L3');
    this._useL11 = _tm === 'L11' && trainModelDataReady('L11');
    this._useCrh3a = _tm === 'CRH3A' && trainModelDataReady('CRH3A');
    this.route = route;
    this.spec = typeof lineConsistSpec === 'function'
      ? lineConsistSpec(line)
      : {
          family: 'Metro-6A', cars: 6, carLen: CAR_LEN, carW: CAR_W, carGap: CAR_GAP,
          pitch: CAR_PITCH, len: 6 * CAR_LEN + 5 * CAR_GAP, noseStyle: 'round_modern',
          goa4: false, apm: false, maglev: false, bodyCfg: BODY, dynCfg: {}
        };
    this.cars = [];
    this.carCount = opts.cars || this.spec.cars;
    this.bogieHalf = Math.min(7.4, this.spec.carLen * 0.324);
    this.isPlayer = !!opts.player;
    this.group = new THREE.Group();
    this.doorOpen = false;
    this.wheels = [];
    this.cab = null;
    this.lateral = opts.lateral || 0;
    this.dir = opts.dir || 1;
    this.destination = opts.dest || (route && route.stations && route.stations[this.dir > 0 ? route.stations.length - 1 : 0]) || null;
    this.serviceKind = opts.serviceKind || (route && route.def && (route.def.serviceKind || route.def.seg)) || '';
    this.sideMats = carSideMats(line, true);
    this.doorSets = [];
    this.doorT = 0;
    this.doorSide = 1;          // 岛式站台在本地 +X 侧，即司机视角左侧
    this.usesPassingLoop = !!opts.usesPassingLoop;
    this.carLag = new Array(this.carCount).fill(0);  // 车钩间隙视觉量（旧的正弦近似）
    this._lastV = 0;
    /* 多质点车链：玩家列车才跑真实车钩动力学，AI 车仍用轻量视觉近似 */
    this.chain = (this.isPlayer && typeof BodyChain === 'function')
      ? new BodyChain(Object.assign({}, this.spec.bodyCfg || BODY, { n: this.carCount }))
      : null;
    this.chainOffsets = null;

    for (let i = 0; i < this.carCount; i++) {
      const car = this.buildCar(i, i === 0, opts);
      this.cars.push(car);
      this.group.add(car.group);
    }
    if (this._rtmProfile || this._useL16) {
      this.refreshOperationalPassengerLoad({ clock: typeof G !== 'undefined' ? G.clock : 8 * 3600, surge: false });
    }
    // 16A02原包已含end/end_exterior/endcon，不能再叠加通用风挡。
    if (!this._rtmProfile && !this._useL16) this.buildBellowBridge();
    if (this.isPlayer) this.promoteToPlayer();
  }

  /* 计算实时载客总人数与总重（kg）：M = M_tare + N_pax × 62 kg */
  totalPaxCount() {
    let total = 0, hasReal = false;
    for (const c of this.cars) {
      if (!c) continue;
      if (Number.isSafeInteger(c.operationalPaxCount) && c.operationalPaxCount >= 0) {
        total += c.operationalPaxCount; hasReal = true; continue;
      }
      if (c.passengerCount && c.passengerCount.total > 0) { total += c.passengerCount.total; hasReal = true; }
    }
    if (hasReal) return total;
    const prof = typeof carLoadProfile === 'function' ? carLoadProfile(typeof G !== 'undefined' ? G.clock : 8 * 3600, false) : { seatRate: 0.45, standRate: 0.25 };
    return Math.round(this.carCount * (prof.seatRate * 48 + prof.standRate * 110));
  }
  totalMassKg(extraPax = 0) {
    const tare = this.spec ? (this.spec.tarePerCarKg * this.carCount) : (BODY.mass * this.carCount);
    const pax = Math.max(0, this.totalPaxCount() + extraPax);
    return tare + pax * 62;
  }
  refreshOperationalPassengerLoad(opts = {}) {
    if (this._rtmProfile) {
      if (this._liteInterior) return false;
      const prof = carLoadProfile(opts.clock == null ? (typeof G !== 'undefined' ? G.clock : 8 * 3600) : opts.clock, !!opts.surge);
      rtmShanghaiLegacyLoads(this, prof).forEach((load, i) => {
        this.cars[i].operationalPaxCount = load.total;
        this.cars[i].operationalPassengerCount = load;
      });
      return true;
    }
    if (!this._useL16 || typeof l16LegacyPassengerLoadCounts !== 'function') return false;
    const clock = opts.clock == null ? (typeof G !== 'undefined' ? G.clock : 8 * 3600) : opts.clock;
    const profile = carLoadProfile(clock, !!opts.surge);
    const loads = l16LegacyPassengerLoadCounts(profile, this.cars.length);
    for (let i = 0; i < this.cars.length; i++) {
      if (this.cars[i]) this.cars[i].operationalPaxCount = loads[i].total;
    }
    return true;
  }

  /* 原车体与编组始终留在场景中，只有驾驶室设备和车链随控制权启停。 */
  promoteToPlayer() {
    this.isPlayer = true;
    if (this._rtmProfile || this._useL3 || this._useL16) this.ensureFullInterior();
    if (!this.cab) {
      this.cabDisplay = new CabDisplay();
      this.cab = this.buildCab(this.cars[0]);
      this.cars[0].group.add(this.cab.group);
      if (this._rtmProfile || this._useL11 || this._useL3 || this._useL16) this.cab.group.visible = false;
      if (this._rtmProfile) this.eyePos.fromArray(this.doorSets[0].rtm.eye);
      if (this._useL16 && typeof l16CabEye === 'function') this.eyePos.copy(l16CabEye(this));
      this.headlight = this.buildHeadlight(this.cars[0]);
    }
    this.headlight.visible = true;
    if (!this.chain) this.chain = new BodyChain(Object.assign({}, this.spec.bodyCfg || BODY, { n: this.carCount }));
  }

  releasePlayerControl() {
    this.isPlayer = false;
    if (this.chainOffsets) this.carLag = this.chainOffsets.slice();
    this.chain = null;
    this.chainOffsets = null;
    if (this.headlight) this.headlight.visible = false;
    if (this.noseGlass) this.noseGlass.visible = true;
    if (this.noseCabMasks) for (const m of this.noseCabMasks) m.visible = true;
    if (this._useL11 || this._useL16) {
      if (this.cab && this.cab.group) this.cab.group.visible = false;
      if (this.l11ExtInt) this.l11ExtInt.visible = true;
    }
  }

  setDestination(station) {
    this.destination = station || this.destination;
    if (this._useL16) { l16UpdateDisplayRoute(this); l16UpdateDestination(this); }
    if (this._crh3aRouteInfo && station) {
      this._crh3aRouteInfo.toZh = station.zh;
      this._crh3aRouteInfo.nextZh = station.zh;
    }
    if (this.destinationMat && station) {
      this.destinationMat.map = texDestination(this.line, station, true);
      this.destinationMat.needsUpdate = true;
    }
  }

  /* 15 号线：整节车体来自移植的 sh15_pth 模型（parts/51_sh15.js） */
  buildCarSH15(i, isLead, opts) {
    const g = new THREE.Group();
    const lite = !!(opts && opts.liteInterior);
    const built = sh15BuildCar(g, i, this.carCount, !lite, isLead && this.isPlayer);
    const set = { sh15: built };
    this.doorSets.push(set);
    if (isLead && built.nose) this.noseGlass = built.nose;
    if (lite) this.buildLiteInterior(g, isLead, true);
    this.updateDoorSet(set, 0);
    const pax = lite
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i);
    mergeLocalBoxes(g);
    return { group: g, right: null, left: null, index: i, length: CAR_LEN, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  /* 市域机场线：整节车体来自移植的 MTR 模型 shal_crh3a_a（parts/51_crh3a.js）。
     车体按 24.5 m / 3.3 m 缩放到本项目市域动车尺寸；车门与门灯由模型自带叶片驱动。 */
  buildCarCRH3A(i, isLead, opts) {
    const g = new THREE.Group();
    const lite = !!(opts && opts.liteInterior);
    const built = crh3aBuildCar(g, i, this.carCount, !lite, isLead && this.isPlayer);
    /* 车号规则沿用原包 main.js：JC + 节数(10节为X) + 线路编号后三位 */
    const railNo = String((this.route && this.route.id) || '51').replace(/\D/g, '').slice(-3).padStart(3, '0');
    const trainNo = 'JC' + (this.carCount === 10 ? 'X' : String(this.carCount)) + railNo;
    const lineColor = (this.line && this.line.color) || '#27BCFF';
    built.displays = lite ? null : crh3aBuildDisplays(g, i, this.carCount, trainNo, lineColor);
    if (built.displays) {
      this._crh3aDisplays = this._crh3aDisplays || [];
      this._crh3aDisplays.push(built.displays);
      const rSt = (this.route && this.route.stations) || [];
      const rLast = rSt.length ? rSt[rSt.length - 1] : null;
      const destZh = (this.destination && this.destination.zh) || (rLast && rLast.zh) || '';
      this._crh3aRouteInfo = this._crh3aRouteInfo || {
        color: (this.line && this.line.color) || '#27BCFF',
        lineName: (this.line && this.line.name) || '市域机场线',
        fromZh: (rSt[0] && rSt[0].zh) || '',
        toZh: destZh, nextZh: destZh,
        trainNo: trainNo
      };
      crh3aDrawLcd(built.displays.lcd.ctx, this._crh3aRouteInfo, 0);
      built.displays.lcd.tex.needsUpdate = true;
    }
    const set = { crh3a: built };
    this.doorSets.push(set);
    if (lite) this.buildLiteInterior(g, isLead, true);
    /* 建车时就把门叶摆到当前 doorT，避免停在建模位置（L039 教训 7） */
    this.updateDoorSet(set, this.doorT || 0);
    const pax = lite
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i);
    mergeLocalBoxes(g);
    const L = (this.spec && this.spec.carLen) || CAR_LEN;
    return { group: g, right: null, left: null, index: i, length: L, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  /* 11 号线：车壳来自移植的 openBVE 模型（parts/51_l11.js），内饰 / 乘客 / 司机室复用项目系统。
     车体尺寸与项目 A 型车一致（宽 3.0 / 长 22.8 / 地板 1.08），不需要缩放。 */
  buildCarL11(i, isLead, opts) {
    const g = new THREE.Group();
    const lite = !!(opts && opts.liteInterior);
    const built = l11BuildCar(g, i, this.carCount);
    const dset = l11BuildDoors(this, g, i);
    this.doorSets.push(dset);
    /* 关键：建车时必须把门叶摆到「当前 doorT」对应的位置。
       通用 buildDoors 末尾有 updateDoorSet(set, 0)，L11 分支早期漏了这一步，
       导致门叶停在建模位置、随后 setDoorT 又因数值未变而提前返回，门永远不动。 */
    this.updateDoorSet(dset, this.doorT || 0);
    if (isLead && !this.destinationMat) {
      const destStation = (opts && opts.dest) || (this.line && this.line.stations && this.line.stations[this.line.stations.length - 1]);
      const destMat = new THREE.MeshBasicMaterial({ map: texDestination(this.line, destStation, true), toneMapped: false });
      this.destinationMat = destMat;
      const destMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.22), destMat);
      destMesh.position.set(0, 3.24, 11.96);
      destMesh.rotation.x = -0.32;
      destMesh.userData.noMerge = true;
      g.add(destMesh);
    }
    if (lite) this.buildLiteInterior(g, isLead, true);
    else {
      this.buildInterior(g, isLead);
      if (isLead) {
        const MI = intMats(this.line);
        const halfW = ((this.spec && this.spec.carW) || CAR_W) * 0.5;
        const extGrp = new THREE.Group();
        pbox(extGrp, halfW * 2 - 0.34, 0.056, 3.43, MI.floor, 0, 1.148, 8.565);
        pbox(extGrp, 2.40, 0.05, 3.43, MI.ceil, 0, 3.30, 8.565);
        pbox(extGrp, 2.66, 2.15, 0.08, MI.panel, 0, 2.22, 10.26);
        for (const side of [-1, 1]) {
          for (const ks of [-1, 1]) {
            pbox(extGrp, 0.055, 1.94, 0.065, MI.alum, side * (halfW - 0.08), 2.13, 9.30 + ks * 0.725);
          }
          pbox(extGrp, 0.09, 0.022, 1.42, MI.alum, side * (halfW - 0.11), 1.182, 9.30);
        }
        extGrp.traverse(o => { if (o.isMesh) o.userData.noMerge = true; });
        g.add(extGrp);
        this.l11ExtInt = extGrp;
      }
    }
    const pax = lite
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i);
    mergeLocalBoxes(g);
    return { group: g, right: null, left: null, index: i, length: CAR_LEN, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  /* 3 号线：整节车体来自移植的 GTA SA 模组（parts/51_l3.js）。
     头车 freight 带司机室、中间车 freibox、尾车用 freight 镜像；车门是模型自带的 8 扇对开门。 */
  buildCarL3(i, isLead, opts) {
    const g = new THREE.Group();
    const lite = !!(opts && opts.liteInterior);
    if (lite) this._liteInterior = true;
    const built = l3BuildCar(g, i, this.carCount, !lite);
    const set = { l3Doors: built.l3 };
    this.doorSets.push(set);
    /* 建车时必须把门叶摆到当前 doorT，否则 setDoorT 因数值未变而提前返回、门永远不动（L039 教训 7） */
    this.updateDoorSet(set, this.doorT || 0);
    if (isLead && !this.destinationMat) {
      const destStation = (opts && opts.dest) || (this.line && this.line.stations && this.line.stations[this.line.stations.length - 1]);
      const destMat = new THREE.MeshBasicMaterial({ map: texDestination(this.line, destStation, true), toneMapped: false });
      this.destinationMat = destMat;
      /* 模型自带终点牌位（marsh）在 y 2.84~3.04、z 10.78，把项目电显贴在它前面 */
      const destMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 0.20), destMat);
      destMesh.position.set(0, 2.94, 10.80);
      destMesh.userData.noMerge = true;
      g.add(destMesh);
    }
    const pax = lite
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i);
    mergeLocalBoxes(g);
    return { group: g, right: null, left: null, index: i, length: CAR_LEN, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  /* 16A02：模型、内饰、塞拉门及涂装全部来自原包；不叠加通用车壳或内饰。 */
  buildCarL16(i, isLead, opts) {
    const g = new THREE.Group();
    const lite = !!(opts && opts.liteInterior);
    if (lite) this._liteInterior = true;
    const built = l16BuildCar(this, g, i, { liteInterior: lite });
    const set = { l16: built };
    this.doorSets.push(set);
    if (!lite) l16BuildDisplays(this, g, i);
    this.updateDoorSet(set, this.doorT || 0);
    const pax = lite
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i, opts);
    const L = this.spec.carLen;
    return { group: g, right: null, left: null, index: i, length: L, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  buildCarRTM(i, isLead, opts) {
    const g = new THREE.Group(), lite = !!(opts && opts.liteInterior);
    if (lite) this._liteInterior = true;
    const built = rtmShanghaiBuildCar(this, g, i), set = { rtm: built };
    this.doorSets.push(set); this.updateDoorSet(set, this.doorT || 0);
    const pax = lite ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null } : this.buildCarPassengers(g, isLead, i);
    return { group: g, right: null, left: null, index: i, length: this.spec.carLen, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
  }
  buildCar(i, isLead, opts) {
    if (this._rtmProfile) return this.buildCarRTM(i, isLead, opts);
    if (this._useL16) return this.buildCarL16(i, isLead, opts);
    if (this._useL3) return this.buildCarL3(i, isLead, opts);
    if (this._useCrh3a) return this.buildCarCRH3A(i, isLead, opts);
    if (this.line && this.line.model === 'SH15') return this.buildCarSH15(i, isLead, opts);
    if (this._useL11) return this.buildCarL11(i, isLead, opts);
    const g = new THREE.Group();
    const line = this.line;
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, bogieHalf: 7.4, thirdRail: !!line.thirdRail, apm: !!line.apm, maglev: !!line.maglev };
    const L = sp.carLen || CAR_LEN;
    const W = sp.carW || CAR_W;
    const halfL = L * 0.5, halfW = W * 0.5;
    const bHalf = this.bogieHalf || Math.min(7.4, L * 0.324);
    const mats = this.sideMats;
    // 侧墙：鼓形断面（不再是平板）
    /* 真实地铁车体是「中间最宽、上下收窄」的鼓形。原来两片 PlaneGeometry
       完全平直，从 3/4 视角看侧面像一块板。
       这里用网格重建曲面，但 **保持 UV 与原来完全一致**：
       右侧 u=0 对应 z=+L/2（原 PlaneGeometry 绕 Y 转 +90° 的结果），
       左侧相反。否则车门的贴图会左右镜像。 */
    const sideMesh = (sign) => {
      const geo = shapeCached(`car_side_${L}_${W}_${sign}`, () => {
        const NX = 24, NY = 12;                 // 沿车长 / 沿高度分段
        const H = 2.72, Y0 = 1.0;
        const pos = [], uv = [], idx = [];
        for (let iz = 0; iz <= NX; iz++) {
          const zt = iz / NX;                   // 0..1
          /* 右侧 u=0 在 z=+len/2；左侧 u=0 在 z=-len/2 */
          const z = (sign > 0 ? 0.5 - zt : zt - 0.5) * L;
          for (let iy = 0; iy <= NY; iy++) {
            const v = iy / NY;
            const y = Y0 + v * H;
            /* 鼓形：中段最宽，上下各收 */
            const k = Math.abs(2 * v - 1);
            const inset = v < 0.5 ? 0.055 * Math.pow(k, 1.7) : 0;
            pos.push(sign * (halfW - inset), y, z);
            uv.push(zt, v);
          }
        }
        for (let iz = 0; iz < NX; iz++) {
          for (let iy = 0; iy < NY; iy++) {
            const a = iz * (NY + 1) + iy;
            const b = a + NY + 1;
            if (sign > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
            else idx.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
        const gSide = new THREE.BufferGeometry();
        gSide.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        gSide.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        gSide.setIndex(idx);
        gSide.computeVertexNormals();
        gSide.computeBoundingSphere();
        return gSide;
      });
      return new THREE.Mesh(geo, sign > 0 ? mats.right : mats.left);
    };
    const right = sideMesh(1);
    const left = sideMesh(-1);
    /* 标记为「车壳」：71_scene 只给带这个标记的网格开 castShadow，见那里的注释 */
    right.userData.carShell = true; left.userData.carShell = true;
    g.add(right, left);

    // 车顶（底缘 y=3.55 留足净空给客室 3.52 拱形天花与通风带）
    const roofMat = sharedMat('train_roof', () => new THREE.MeshStandardMaterial({ color: 0xb9bfc1, roughness: 0.62, metalness: 0.3 }));
    const roof = new THREE.Mesh(RBOX(W, 0.40, L, 0.14, 3), roofMat);
    roof.position.y = 3.75;
    roof.userData.carShell = true;
    g.add(roof);
    // 车顶空调机组与冷凝风机罩（圆角导流罩 + 格栅 + 双风口环，按尺寸共享缓存避免全列复制）
    const acZ = (i % 2 ? 1 : -1) * Math.min(3.4, L * 0.15);
    const acW = Math.min(1.94, W * 0.64), acL = Math.min(5.6, L * 0.28);
    const acMat = sharedMat('train_ac_body', () => new THREE.MeshStandardMaterial({ color: 0x9aa2a6, roughness: 0.58, metalness: 0.25 }));
    const ac = new THREE.Mesh(RBOX(acW, 0.34, acL, 0.11, 3), acMat);
    ac.position.set(0, 3.98, acZ);
    g.add(ac);
    const ni = g2 => (g2.index ? g2.toNonIndexed() : g2);
    const acTrimGeo = shapeCached(`car_actrim_${acW.toFixed(3)}_${acL.toFixed(3)}_${acZ.toFixed(3)}`, () => {
      const acTrimParts = [];
      const louver = new RoundedBoxGeometry(acW * 0.76, 0.06, acL * 0.78, 2, 0.02);
      louver.translate(0, 4.14, acZ);
      acTrimParts.push(ni(louver));
      for (const fz of [-acL * 0.26, acL * 0.26]) {
        const fanRing = new THREE.TorusGeometry(Math.min(0.36, acW * 0.18), 0.04, 8, 18);
        fanRing.rotateX(PI / 2); fanRing.translate(0, 4.16, acZ + fz);
        acTrimParts.push(ni(fanRing));
        const fanHub = new THREE.CylinderGeometry(Math.min(0.32, acW * 0.16), Math.min(0.32, acW * 0.16), 0.04, 16);
        fanHub.translate(0, 4.14, acZ + fz);
        acTrimParts.push(ni(fanHub));
      }
      const mg = BufferGeometryUtils.mergeGeometries(acTrimParts, false);
      acTrimParts.forEach(p => p.dispose());
      mg.computeBoundingSphere();
      return mg;
    });
    const acTrimMesh = new THREE.Mesh(acTrimGeo, MAT.darkMetal);
    acTrimMesh.userData.noMerge = true;
    g.add(acTrimMesh);
    // 端部与车厢贯通道（镂空可自由通行，配波纹折棚褶皱、防滑金属渡板与端墙 LED 屏）
    const endMat = sharedMat('train_end_wall', () => new THREE.MeshStandardMaterial({ color: 0xdfe3e2, roughness: 0.5, metalness: 0.1 }));
    const bellowMat = sharedMat('train_bellow', () => new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.85 }));
    const M = intMats(this.line);
    const endBuckets = new Map();
    const wScale = W / 3.0;
    const passHalf = 0.72 * Math.min(1, wScale);
    const endPostW = Math.max(0.38, halfW - passHalf - 0.06);
    const endPostX = passHalf + endPostW * 0.5;
    const endZs = isLead ? [-halfL] : [-halfL, halfL];
    for (const ez of endZs) {
      const sgn = Math.sign(ez);
      for (const sx of [-1, 1]) {
        pbox(g, endPostW, 2.58, 0.08, endMat, sx * endPostX, 2.38, ez);
        pbox(g, 0.16, 2.36, 0.18, bellowMat, sx * (passHalf + 0.06), 2.28, ez + sgn * 0.05);
        pushGeo(endBuckets, M.alum, LRBOX(0.06, 2.28, 0.10, 0.02), sx * passHalf, 2.28, ez - sgn * 0.02);
        pushGeo(endBuckets, M.chrome, CYL(0.016, 1.35, 8), sx * (passHalf + 0.12), 2.02, ez - sgn * 0.08);
      }
      pbox(g, passHalf * 2, 0.38, 0.08, endMat, 0, 3.48, ez);
      pbox(g, (passHalf + 0.14) * 2, 0.14, 0.18, bellowMat, 0, 3.42, ez + sgn * 0.05);
      for (const bf of [0.04, 0.11]) {
        const bz = ez + sgn * bf;
        for (const sx of [-1, 1]) pushGeo(endBuckets, bellowMat, LRBOX(0.09, 2.34, 0.045, 0.015), sx * (passHalf + 0.02), 2.28, bz);
        pushGeo(endBuckets, bellowMat, LRBOX((passHalf + 0.11) * 2, 0.09, 0.045, 0.015), 0, 3.38, bz);
      }
      pushGeo(endBuckets, M.alum, LRBOX(passHalf * 1.94, 0.032, 0.30, 0.01), 0, 1.172, ez + sgn * 0.08);
      for (let rz = -0.10; rz <= 0.10; rz += 0.10) {
        pushGeo(endBuckets, M.darkTrim, LRBOX(passHalf * 1.80, 0.012, 0.024, 0.004), 0, 1.190, ez + sgn * (0.08 + rz));
      }
      if (!(opts && opts.liteInterior)) {
        pushGeo(endBuckets, M.darkTrim, LRBOX(1.18 * Math.min(1, wScale), 0.24, 0.055, 0.02), 0, 3.24, ez - sgn * 0.05);
        pplane(g, 1.08 * Math.min(1, wScale), 0.18, M.endLed, 0, 3.24, ez - sgn * 0.082, sgn > 0 ? PI : 0);
        pushGeo(endBuckets, M.redAccent, LRBOX(0.24, 0.42, 0.055, 0.018), -(passHalf + 0.30), 2.04, ez - sgn * 0.06);
        pushGeo(endBuckets, M.darkTrim, LRBOX(0.22, 0.28, 0.045, 0.015), (passHalf + 0.30), 2.18, ez - sgn * 0.055);
      }
    }
    flushGeoBuckets(g, endBuckets);
    // 底部裙板与车底设备舱
    const skirtMat = sharedMat('train_skirt', () => new THREE.MeshStandardMaterial({ color: 0x33393d, roughness: 0.76, metalness: 0.24 }));
    const skirt = new THREE.Mesh(RBOX(W - 0.08, 0.52, L - 0.28, 0.08, 2), skirtMat);
    skirt.position.y = 0.92; skirt.userData.carShell = true; g.add(skirt);
    const underMat = sharedMat('train_under', () => new THREE.MeshStandardMaterial({ color: 0x1c2124, roughness: 0.9 }));
    pbox(g, W - 0.54, 0.44, Math.max(2.0, L - 1.6), underMat, 0, 0.56, 0);
    const uSpan = Math.min(3.4, L * 0.15);
    for (const uz of [-uSpan, 0, uSpan]) {
      pbox(g, W - 0.22, 0.46, Math.min(2.1, L * 0.11), MAT.darkMetal, 0, 0.58, uz);
    }
    // 转向架 / 浦江线胶轮转向架 / 磁浮抱轨转向架
    const bogieMat = sharedMat('train_bogie', () => new THREE.MeshStandardMaterial({ color: 0x252b2f, roughness: 0.72, metalness: 0.48 }));
    if (sp.maglev) {
      // 磁浮长定子包络裙板与悬浮电磁铁模块
      for (const sx of [-1, 1]) {
        pbox(g, 0.28, 0.62, L - 0.4, bogieMat, sx * (halfW - 0.14), 0.48, 0);
      }
      for (const bz of [-bHalf, 0, bHalf]) {
        pbox(g, W + 0.12, 0.26, 2.2, MAT.darkMetal, 0, 0.34, bz);
      }
    } else if (sp.apm) {
      // 浦江 APM 胶轮转向架：双充气胶轮走行轮 + 中央垂直导向轮
      const tireMat = sharedMat('apm_tire', () => new THREE.MeshStandardMaterial({ color: 0x181b1e, roughness: 0.92, metalness: 0.05 }));
      for (const z of [-bHalf, bHalf]) {
        const bogie = new THREE.Group();
        bogie.position.set(0, 0, z);
        pbox(bogie, 1.56, 0.24, 1.68, bogieMat, 0, 0.64, 0);
        for (const wx of [-0.74, 0.74]) {
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16), tireMat);
          tire.rotation.z = PI / 2; tire.position.set(wx, 0.42, 0);
          bogie.add(tire);
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.30, 12), MAT.metal);
          hub.rotation.z = PI / 2; hub.position.set(wx, 0.42, 0);
          bogie.add(hub);
        }
        for (const gz of [-0.62, 0.62]) {
          const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.10, 12), tireMat);
          gr.position.set(0, 0.30, gz); bogie.add(gr);
        }
        g.add(bogie);
      }
    } else {
      const bogieFrameGeo = shapeCached('bogie_frame_std', () => {
        const bParts = [];
        const addB = (geo, tx, ty, tz) => { geo.translate(tx, ty, tz); bParts.push(ni(geo)); };
        addB(new RoundedBoxGeometry(1.96, 0.26, 0.72, 2, 0.05), 0, 0.66, 0);
        for (const bx of [-0.98, 0.98]) {
          addB(new RoundedBoxGeometry(0.18, 0.34, 2.86, 2, 0.04), bx, 0.60, 0);
          addB(new THREE.CylinderGeometry(0.28, 0.28, 0.20, 12), bx * 0.70, 0.84, 0);
          for (const bz of [-0.95, 0.95]) {
            const ax = new THREE.CylinderGeometry(0.11, 0.11, 0.28, 10);
            ax.rotateZ(PI / 2); addB(ax, bx * 1.02, 0.43, bz);
            addB(new THREE.CylinderGeometry(0.08, 0.08, 0.20, 8), bx, 0.54, bz);
          }
        }
        const mg = BufferGeometryUtils.mergeGeometries(bParts, false);
        bParts.forEach(p => p.dispose());
        mg.computeBoundingSphere();
        return mg;
      });
      const bogieWheelGeo = shapeCached('bogie_wheel_std', () => {
        const wg = [];
        for (const wx of [-0.78, 0.78]) for (const wz of [-0.95, 0.95]) {
          const w = new THREE.CylinderGeometry(0.43, 0.43, 0.14, 18);
          w.rotateZ(PI / 2); w.translate(wx, 0.43, wz);
          wg.push(w);
        }
        for (const wz of [-0.95, 0.95]) {
          const axle = new THREE.CylinderGeometry(0.075, 0.075, 1.88, 10);
          axle.rotateZ(PI / 2); axle.translate(0, 0.43, wz);
          wg.push(axle);
        }
        const mg = BufferGeometryUtils.mergeGeometries(wg, false);
        wg.forEach(g2 => g2.dispose());
        mg.computeBoundingSphere();
        return mg;
      });
      const bogieDiscGeo = shapeCached('bogie_disc_std', () => {
        const dg = [];
        for (const wx of [-0.78, 0.78]) for (const wz of [-0.95, 0.95]) {
          const disc = new THREE.CylinderGeometry(0.29, 0.29, 0.17, 14);
          disc.rotateZ(PI / 2); disc.translate(wx * 0.94, 0.43, wz);
          dg.push(disc);
        }
        const mg = BufferGeometryUtils.mergeGeometries(dg, false);
        dg.forEach(g2 => g2.dispose());
        mg.computeBoundingSphere();
        return mg;
      });
      if (this.isPlayer && !this.discMat) {
        this.discMat = new THREE.MeshStandardMaterial({
          color: 0x8a8f94, roughness: 0.35, metalness: 0.85,
          emissive: new THREE.Color(0xff4210), emissiveIntensity: 0
        });
      }
      for (const z of [-bHalf, bHalf]) {
        const bogie = new THREE.Group();
        bogie.position.set(0, 0, z);
        bogie.userData.noMerge = true;
        bogie.add(new THREE.Mesh(bogieFrameGeo, bogieMat));
        bogie.add(new THREE.Mesh(bogieWheelGeo, MAT.rail));
        bogie.add(new THREE.Mesh(bogieDiscGeo, this.isPlayer ? this.discMat : MAT.rail));
        if (!this._bogies) this._bogies = [];
        this._bogies.push({ group: bogie, carIdx: i, offsetZ: z });
        g.add(bogie);
      }
    }
    // 受电弓 / 第三轨集电靴（按车节位置自适应，磁浮车顶无受电弓）
    const pantoB = Math.max(1, this.carCount - 2);
    if (!sp.maglev && (i === 1 || (this.carCount > 3 && i === pantoB))) {
      if (line.thirdRail || sp.thirdRail) {
        const shoeX = halfW + 0.42;
        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.16), MAT.darkMetal);
          arm.position.set(sx * (shoeX - 0.22), 0.55, 0);
          g.add(arm);
          const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.55), MAT.metal);
          shoe.position.set(sx * shoeX, 0.46, 0);
          g.add(shoe);
        }
      } else {
        const p = new THREE.Group();
        p.position.set(0, 3.98, 0);
        p.userData.noMerge = true;
        const insMat = sharedMat('train_ins', () => new THREE.MeshStandardMaterial({ color: 0xe6ebec, roughness: 0.35, metalness: 0.1 }));
        const pantoInsGeo = shapeCached('panto_ins_std', () => {
          const insGeos = [];
          for (const ix of [-0.62, 0.62]) for (const iz of [-0.28, 0.28]) {
            const ins = new THREE.CylinderGeometry(0.055, 0.085, 0.20, 10);
            ins.translate(ix, 0.08, iz); insGeos.push(ins);
          }
          const mg = BufferGeometryUtils.mergeGeometries(insGeos, false);
          insGeos.forEach(ig => ig.dispose());
          mg.computeBoundingSphere();
          return mg;
        });
        p.add(new THREE.Mesh(pantoInsGeo, insMat));
        const pantoArmGeo = shapeCached('panto_arm_std', () => {
          const armParts = [];
          const baseFrame = new RoundedBoxGeometry(1.56, 0.08, 0.72, 2, 0.025); baseFrame.translate(0, 0.20, 0); armParts.push(ni(baseFrame));
          const a1 = new THREE.CylinderGeometry(0.036, 0.044, 1.48, 10); a1.rotateX(0.42); a1.translate(0.28, 0.88, 0.26); armParts.push(ni(a1));
          const a2 = new THREE.CylinderGeometry(0.030, 0.036, 1.46, 10); a2.rotateX(-0.40); a2.translate(-0.22, 1.62, -0.14); armParts.push(ni(a2));
          const elbow = new THREE.CylinderGeometry(0.055, 0.055, 0.38, 10); elbow.rotateZ(PI / 2); elbow.translate(0.04, 1.24, 0.52); armParts.push(ni(elbow));
          const pHead = new RoundedBoxGeometry(1.48, 0.06, 0.18, 2, 0.02); pHead.translate(0, 2.26, 0); armParts.push(ni(pHead));
          const mg = BufferGeometryUtils.mergeGeometries(armParts, false);
          armParts.forEach(ap => ap.dispose());
          mg.computeBoundingSphere();
          return mg;
        });
        p.add(new THREE.Mesh(pantoArmGeo, MAT.darkMetal));
        const horn = new THREE.Mesh(RBOX(1.66, 0.04, 0.24, 0.015), MAT.metal);
        horn.position.y = 2.31; p.add(horn);
        g.add(p);
      }
    }
    if (isLead) this.buildNose(g, line, opts);
    /* AI 车默认只建「轻量内饰」：地板 + 顶灯 + 内壁（够从车窗外看进去），
       不建座椅与乘客。玩家靠近时由 ensureAiInterior() 现场补齐。 */
    if (opts && opts.liteInterior) {
      this.buildLiteInterior(g, isLead);
    } else {
      this.buildInterior(g, isLead);
    }
    const pax = (opts && opts.liteInterior)
      ? { seatSpots: [], count: { seated: 0, standing: 0, total: 0 }, paxGroup: null }
      : this.buildCarPassengers(g, isLead, i, opts);
    this.buildDoors(g);
    mergeLocalBoxes(g);
    const car = { group: g, right, left, index: i, length: L, seatSpots: pax.seatSpots, passengerCount: pax.count, paxGroup: pax.paxGroup };
    return car;
  }
  buildNose(g, line, opts) {
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, noseStyle: 'round_modern', goa4: false, apm: false, maglev: false };
    const style = (opts && opts.noseStyle) || sp.noseStyle || (line.model === 'AC04' ? 'square_classic' : 'round_modern');
    const sq = style === 'square_classic';
    const isStream = style === 'bombardier_streamline';
    const isBullet = style === 'bullet_crhc';
    const isApm = style === 'apm_glass';
    const mid = line.model === 'AC03' || style === 'alstom_arc';
    const L = sp.carLen || CAR_LEN, W = sp.carW || CAR_W;
    const wScale = W / 3.0;
    const zF = L * 0.5;
    const noseMat = sharedMat(`train_nose_${style}_${line.color}`, () => new THREE.MeshStandardMaterial({
      color: isBullet ? 0xf6f8f9 : 0xf1f3f2, roughness: sq ? 0.32 : isBullet ? 0.24 : 0.36, metalness: isBullet ? 0.26 : 0.18, envMapIntensity: 0.95
    }));
    // 车型参数：四种标志性前脸轮廓 + GoA4 观景风挡
    const noseProj = isBullet ? 1.55 : isStream ? 0.68 : isApm ? 0.32 : sq ? 0.0 : 0.18;
    const loH = isApm ? 0.42 : sq ? 0.56 : isBullet ? 0.58 : 0.62;
    const upH = sq ? 0.54 : 0.72;
    const gw = (sq ? 2.52 : isApm ? 2.18 : 2.34) * wScale;
    const gh = isApm ? 1.72 : sq ? 1.58 : isBullet ? 1.28 : 1.40;
    const glassCtrY = isApm ? 2.36 : 2.32;
    const rakeAngle = isBullet ? 0.46 : isStream ? 0.34 : isApm ? 0.12 : sq ? 0.015 : 0.08;

    this.noseCabMasks = this.noseCabMasks || [];
    const lower = new THREE.Mesh(RBOX(W - 0.06, loH, 0.26 + noseProj * 0.45, 0.08, 2), noseMat);
    lower.position.set(0, 1.05 + loH / 2, zF - 0.06 + noseProj * 0.22);
    g.add(lower);
    this.noseCabMasks.push(lower);

    if (isBullet) {
      // 子弹头流线鼻锥：多截面渐缩圆角椎体
      for (let s = 0; s < 4; s++) {
        const t = (s + 1) / 4;
        const sw = Math.max(0.75, (W - 0.08) * (1 - 0.58 * t * t));
        const sh = Math.max(0.32, 0.92 * (1 - 0.55 * t));
        const tip = new THREE.Mesh(RBOX(sw, sh, 0.52, 0.14, 2), noseMat);
        tip.position.set(0, 1.38 - t * 0.28, zF + s * 0.38);
        tip.rotation.x = 0.22;
        g.add(tip);
        this.noseCabMasks.push(tip);
      }
    } else if (isStream) {
      // 庞巴迪/16号线双曲流线楔形前围
      const wedge = new THREE.Mesh(RBOX(W - 0.16, 0.68, 0.66, 0.18, 3), noseMat);
      wedge.position.set(0, 1.22, zF + 0.24);
      wedge.rotation.x = 0.18;
      g.add(wedge);
      this.noseCabMasks.push(wedge);
    }

    if (sq) {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, upH, 0.22), noseMat);
      upper.position.set(0, 3.52, zF - 0.06);
      g.add(upper);
      this.noseCabMasks.push(upper);
    } else {
      const plateLen = isBullet ? 1.48 : 1.02;
      const upper = new THREE.Mesh(RBOX(W - 0.06, plateLen, 0.22, 0.06, 2), noseMat);
      upper.position.set(0, isBullet ? 3.36 : 3.45, zF - 0.29 + noseProj * 0.18);
      upper.rotation.x = -(isBullet ? 0.82 : isStream ? 0.68 : 0.58);
      g.add(upper);
      this.noseCabMasks.push(upper);
    }
    for (const sx of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry((sq ? 0.26 : 0.34) * wScale, 1.48, 0.22), noseMat);
      pillar.position.set(sx * (W * 0.5 - (sq ? 0.13 : 0.17) * wScale), 2.32, zF - 0.06 + noseProj * 0.16);
      g.add(pillar);
      this.noseCabMasks.push(pillar);
    }
    const mask = new THREE.Mesh(new THREE.PlaneGeometry((sq ? 2.76 : 2.62) * wScale, gh + 0.18), new THREE.MeshStandardMaterial({ color: 0x0a0d0f, roughness: 0.5, metalness: 0.4 }));
    mask.position.set(0, glassCtrY, zF + 0.002 + noseProj * 0.22);
    mask.rotation.x = -rakeAngle;
    g.add(mask);
    this.noseCabMasks.push(mask);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshPhysicalMaterial({
      color: 0x0d1a22, roughness: 0.045, metalness: sp.goa4 ? 0.35 : 0.86, transparent: true, opacity: sp.goa4 ? 0.32 : 0.60,
      envMapIntensity: 2.3, clearcoat: 1.0, clearcoatRoughness: 0.035, reflectivity: 0.6
    }));
    if (typeof MAT !== 'undefined' && MAT.psdGlass && MAT.psdGlass.normalMap) {
      glass.material.normalMap = MAT.psdGlass.normalMap;
      glass.material.normalScale = new THREE.Vector2(0.5, 0.5);
    }
    glass.position.set(0, glassCtrY, zF + 0.042 + noseProj * 0.24);
    glass.rotation.x = -rakeAngle;
    g.add(glass);
    this.noseGlass = glass;

    if (sq) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(W - 0.10, 0.46, 0.16), new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 0.55, metalness: 0.35 }));
      band.position.set(0, 3.52, zF + 0.02);
      g.add(band);
    }
    if (mid) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.1, 0.06), new THREE.MeshStandardMaterial({ color: 0x20262a, roughness: 0.5 }));
      brow.position.set(0, 3.08, zF + 0.1 + noseProj * 0.12);
      g.add(brow);
      this.noseCabMasks.push(brow);
    }
    // 前脸色带
    const stripeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(line.color), roughness: 0.45, metalness: 0.2, emissive: new THREE.Color(line.color), emissiveIntensity: 0.15 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, mid ? 0.26 : 0.17, 0.02), stripeMat);
    stripe.position.set(0, sq ? 1.02 : 1.16, zF + 0.03 + noseProj * 0.46);
    g.add(stripe);
    if (line.color2) {
      const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.06, 0.02),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(line.color2), roughness: 0.45, metalness: 0.2, emissive: new THREE.Color(line.color2), emissiveIntensity: 0.15 }));
      stripe2.position.set(0, (sq ? 1.02 : 1.16) - 0.12, zF + 0.032 + noseProj * 0.46);
      g.add(stripe2);
    }
    // 雨刷（水平贴窗台停放）
    this.noseWipers = this.noseWipers || [];
    for (const wx of [-0.76 * wScale, 0.76 * wScale]) {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.62, 0.036), MAT.darkMetal);
      wiper.position.set(wx, 1.78, zF + 0.10 + noseProj * 0.26); wiper.rotation.z = wx > 0 ? 1.50 : -1.50;
      wiper.userData.noMerge = true;
      g.add(wiper);
      this.noseWipers.push(wiper);
    }
    // 头灯
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.35, 1.15), toneMapped: true });
    const housingMat = sharedMat('train_lamp_housing', () => new THREE.MeshStandardMaterial({ color: 0x1d2326, roughness: 0.36, metalness: 0.64 }));
    const lampY = sq ? 1.6 : isBullet ? 1.18 : 1.32;
    for (const lx of [-0.94 * wScale, 0.94 * wScale]) {
      const housing = new THREE.Mesh(RBOX((sq ? 0.76 : 0.64) * wScale, sq ? 0.22 : 0.34, 0.16, 0.055), housingMat);
      housing.position.set(lx, lampY, zF + 0.05 + noseProj * 0.48);
      if (isStream || isBullet) housing.rotation.y = Math.sign(lx) * -0.18;
      g.add(housing);
      if (sq || isStream || isBullet) {
        const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.54 * wScale, 0.13), lampMat);
        lamp.position.set(lx, lampY, zF + 0.14 + noseProj * 0.48);
        if (isStream || isBullet) lamp.rotation.y = Math.sign(lx) * -0.18;
        g.add(lamp);
        this.headLamps = this.headLamps || [];
        this.headLamps.push(lamp);
      } else {
        for (const dx of [-0.13, 0.13]) {
          const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), lampMat);
          lamp.position.set(lx + dx * wScale, lampY, zF + 0.14 + noseProj * 0.48);
          g.add(lamp);
          this.headLamps = this.headLamps || [];
          this.headLamps.push(lamp);
        }
      }
    }
    // 目的地屏
    const destMat = new THREE.MeshBasicMaterial({ map: texDestination(line, opts.dest || line.stations[line.stations.length - 1], true), toneMapped: false });
    this.destinationMat = destMat;
    const dest = new THREE.Mesh(new THREE.PlaneGeometry((sq ? 2.05 : 1.55) * wScale, sq ? 0.34 : 0.39), destMat);
    dest.position.set(0, sq ? 3.52 : 3.42, sq ? zF + 0.11 : zF - 0.21 + noseProj * 0.14);
    if (!sq) dest.rotation.x = -(isBullet ? 0.76 : 0.58);
    g.add(dest);
    // 线路号
    const bc = document.createElement('canvas'); bc.width = 128; bc.height = 128;
    const bx = bc.getContext('2d');
    bx.fillStyle = line.color; bx.fillRect(0, 0, 128, 128);
    bx.fillStyle = '#0a1206'; bx.font = '800 72px "Microsoft YaHei",sans-serif'; bx.textAlign = 'center'; bx.textBaseline = 'middle';
    bx.fillText(line.badge, 64, 68);
    const badgeTex = toTex(bc);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: false }));
    badge.position.set(-1.12 * wScale, sq ? 3.4 : 3.40, sq ? zF + 0.12 : zF - 0.19 + noseProj * 0.14);
    if (!sq) badge.rotation.x = -(isBullet ? 0.76 : 0.58);
    g.add(badge);
    // 全自动密接式车钩 + 下围裙 + 楔形排障器
    const apron = new THREE.Mesh(RBOX(W - 0.10, 0.44, 0.42, 0.10, 3), noseMat);
    apron.position.set(0, 0.90, zF - 0.06 + noseProj * 0.35); g.add(apron);
    const couplerMat = sharedMat('train_coupler', () => new THREE.MeshStandardMaterial({ color: 0x363c40, roughness: 0.58, metalness: 0.65 }));
    const couplerZ = zF + (isBullet ? noseProj * 0.85 : 0.20);
    const draftBar = new THREE.Mesh(CYL(0.085, 0.56, 12), couplerMat);
    draftBar.rotation.x = PI / 2; draftBar.position.set(0, 0.84, couplerZ); g.add(draftBar);
    const couplerHead = new THREE.Mesh(RBOX(0.38, 0.26, 0.26, 0.055), couplerMat);
    couplerHead.position.set(0, 0.85, couplerZ + 0.28); g.add(couplerHead);
    const elecBox = new THREE.Mesh(RBOX(0.28, 0.12, 0.16, 0.03), MAT.darkMetal);
    elecBox.position.set(0, 0.68, couplerZ + 0.25); g.add(elecBox);
    const pilotMat = sharedMat('train_pilot', () => new THREE.MeshStandardMaterial({ color: 0x262c30, roughness: 0.78, metalness: 0.25 }));
    for (const sx of [-1, 1]) {
      const plow = new THREE.Mesh(RBOX(1.18 * wScale, 0.42, 0.22, 0.04), pilotMat);
      plow.position.set(sx * 0.72 * wScale, 0.48, zF + 0.06 + noseProj * 0.35);
      plow.rotation.y = -sx * 0.22;
      g.add(plow);
    }
    for (const s of [-1, 1]) {
      const corner = new THREE.Mesh(new RoundedBoxGeometry(0.30 * wScale, 2.62, 0.46 + noseProj * 0.22, 3, 0.13), noseMat);
      corner.position.set(s * (W / 2 - 0.15 * wScale), 2.36, zF - 0.20 + noseProj * 0.12);
      g.add(corner);
      this.noseCabMasks.push(corner);
    }
    for (const m of this.noseCabMasks) m.userData.noMerge = true;
  }
  buildHeadlight(car) {
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W };
    const L = sp.carLen || CAR_LEN;
    const W = sp.carW || CAR_W;
    const rig = new THREE.Group();
    const zHead = this._useL16 ? 12.82 : (L / 2 + 0.36);
    /* 合并近/远光为单盏动态 SpotLight（随远近配光动态插值距离/张角/目标），全场景减半聚光灯着色器循环 */
    const beamSpot = new THREE.SpotLight(0xfff4de, 24, 120, 0.34, 0.85, 2.0);
    beamSpot.position.set(0, 1.66, zHead);
    const beamTarget = new THREE.Object3D();
    beamTarget.position.set(0, 0.72, zHead + 56);
    beamSpot.target = beamTarget;

    const beamGeo = new THREE.ConeGeometry(1.45, 11, 14, 1, true);
    beamGeo.rotateX(-PI / 2);
    beamGeo.translate(0, 0, 5.8);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xf4f9ff, transparent: true, opacity: 0.022,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const beams = [];
    for (const sx of [-1, 1]) {
      const cone = new THREE.Mesh(beamGeo, beamMat);
      cone.position.set(sx * (W * 0.34), 1.54, L / 2 + 0.30);
      cone.visible = false;
      rig.add(cone);
      beams.push(cone);
    }
    rig.add(beamSpot, beamTarget);
    car.group.add(rig);
    this.headSpot = beamSpot;
    this.headSpotZHead = zHead;
    this.headSpotHigh = { intensity: 0, isMergedStub: true };
    this.headBeamMat = beamMat;
    this.headBeams = beams;
    return rig;
  }
  buildCab(car) {
    const g = new THREE.Group();
    const rawModel = (this.line && this.line.model) || 'AC02';
    const cfg = CAB_CFG[rawModel] || CAB_CFG.AC02;
    this.cabCfg = cfg;
    const model = (rawModel === 'L16' && !this._useL16) ? 'AC02' : rawModel;
    if (model === 'L16') return l16BuildCab(this);
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, goa4: false, apm: false };
    const L = sp.carLen || CAR_LEN, W = sp.carW || CAR_W;
    const wScale = Math.min(1.0, (W - 0.14) / 2.86);
    const isL11 = !!this._useL11;
    const cabW = isL11 ? Math.min(2.64, W - 0.36) : Math.min(2.86, W - 0.14), hw = cabW * 0.5;
    const cabCeilY = isL11 ? 3.30 : 3.52;
    const dz = L * 0.5 - 11.4;
    const goa4 = !!sp.goa4;
    const wallMat = new THREE.MeshStandardMaterial({ color: cfg.wall, roughness: 0.74, metalness: 0.04 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3438, roughness: 0.62, metalness: 0.15 });
    const deskMat = new THREE.MeshStandardMaterial({ color: cfg.desk, roughness: 0.55, metalness: 0.1 });
    const zBack = (goa4 ? 9.55 : 7.05) + dz, zFront = 10.36 + dz;
    const zMid = (zBack + zFront) * 0.5, cabDepth = zFront - zBack + 0.4;
    // 地板 / 顶板
    pbox(g, cabW, 0.1, cabDepth, new THREE.MeshStandardMaterial({ color: 0x3a4145, roughness: 0.9 }), 0, 1.17, zMid);
    pbox(g, cabW, 0.08, cabDepth, wallMat, 0, cabCeilY, zMid);
    if (!goa4) {
      // 传统封闭司机室：左右双侧均设对齐外车体开窗位的透明观察侧窗（方便司机左右探头瞭望站台与屏蔽门）
      const sideGlassMat = new THREE.MeshStandardMaterial({
        color: 0x8fb4c4, roughness: 0.16, metalness: 0.04, transparent: true, opacity: 0.08,
        envMapIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false
      });
      for (const sgn of [-1, 1]) {
        const wx = sgn * hw;
        const ry = sgn < 0 ? PI / 2 : -PI / 2;
        pplane(g, 3.4, 0.84, wallMat, wx, 1.58, 8.70 + dz, ry);
        pplane(g, 3.4, 0.58, wallMat, wx, 3.23, 8.70 + dz, ry);
        pplane(g, 1.53, 0.94, wallMat, wx, 2.47, 7.815 + dz, ry);
        pplane(g, 0.68, 0.94, wallMat, wx, 2.47, 10.04 + dz, ry);
        const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.94), sideGlassMat);
        sg.position.set(wx + sgn * 0.005, 2.47, 9.14 + dz);
        sg.rotation.y = ry;
        g.add(sg);
        pbox(g, 0.07, 0.06, 1.18, MAT.darkMetal, wx + sgn * 0.01, 2.95, 9.14 + dz);
        pbox(g, 0.07, 0.06, 1.18, MAT.darkMetal, wx + sgn * 0.01, 1.99, 9.14 + dz);
        pbox(g, 0.07, 0.98, 0.06, MAT.darkMetal, wx + sgn * 0.01, 2.47, 8.56 + dz);
        pbox(g, 0.07, 0.98, 0.06, MAT.darkMetal, wx + sgn * 0.01, 2.47, 9.72 + dz);
      }
    } else {
      // GoA4 无人驾驶开放式车头客室：低剖面齐台面不锈钢扶手与下玻璃围裙（与操纵台前缘平齐，低头看屏与按键零遮挡）
      const railMat = MAT.metal;
      const railZ = zBack - 0.08;
      pbox(g, cabW - 0.16, 0.038, 0.038, railMat, 0, 1.74, railZ);
      pbox(g, cabW - 0.16, 0.54, 0.02, MAT.psdGlass, 0, 1.45, railZ);
      for (const px of [-(hw - 0.14), -0.94 * wScale, 0.94 * wScale, (hw - 0.14)]) {
        pbox(g, 0.038, 0.58, 0.038, railMat, px, 1.46, railZ);
      }
    }
    // 封住前脸与司机室之间的侧向缝隙（L11 使用原生渐缩车鼻外壳，跳过方头填缝盒）
    if (!isL11) {
      pbox(g, 0.06, 2.42, 1.04, wallMat, -hw, 2.36, 10.88 + dz);
      pbox(g, 0.06, 2.42, 1.04, wallMat, hw, 2.36, 10.88 + dz);
    }
    const MI = intMats(this.line);
    const cabBuckets = new Map();
    if (!goa4) {
      pbox(g, 0.55 * wScale, 2.36, 0.14, wallMat, -(hw - 0.29 * wScale), 2.36, zBack);
      pbox(g, 0.55 * wScale, 2.36, 0.14, wallMat, (hw - 0.29 * wScale), 2.36, zBack);
      pbox(g, cabW, 0.45, 0.14, wallMat, 0, 3.3, zBack);
      pbox(g, 1.72 * wScale, 1.9, 0.08, new THREE.MeshStandardMaterial({ color: 0xa4afb3, roughness: 0.56, metalness: 0.18 }), 0, 2.22, zBack + 0.02);
      pbox(g, 0.6 * wScale, 0.72, 0.04, new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.22, metalness: 0.25, envMapIntensity: 0.45, transparent: true, opacity: 0.5, depthWrite: false }), 0, 2.62, zBack + 0.07);
      for (const sx of [-1, 1]) pushGeo(cabBuckets, MI.alum, LRBOX(0.06, 1.96, 0.16, 0.018), sx * 0.86 * wScale, 2.16, zBack);
      pushGeo(cabBuckets, MI.alum, LRBOX(1.78 * wScale, 0.07, 0.16, 0.018), 0, 3.12, zBack);
      pushGeo(cabBuckets, MI.darkTrim, LRBOX(0.56 * wScale, 0.66, 0.032, 0.014), 0, 2.54, zBack - 0.030);
      pplane(g, 0.46 * wScale, 0.54, new THREE.MeshStandardMaterial({ color: 0x162229, roughness: 0.18, metalness: 0.22, envMapIntensity: 0.45, transparent: true, opacity: 0.86, depthWrite: false }), 0, 2.54, zBack - 0.048, PI);
      pushGeo(cabBuckets, MI.alum, LRBOX(1.66 * wScale, 0.24, 0.024, 0.008), 0, 1.32, zBack - 0.028);
      pushGeo(cabBuckets, MI.chrome, LRBOX(0.04, 0.20, 0.06, 0.01), 0.40 * wScale, 2.12, zBack - 0.05);
      pushGeo(cabBuckets, MI.redAccent, LRBOX(0.24, 0.56, 0.09, 0.02), -(hw - 0.31), 1.72, zBack - 0.08);
      pushGeo(cabBuckets, MI.darkTrim, LRBOX(1.18 * wScale, 0.24, 0.055, 0.02), 0, 3.29, zBack - 0.08);
      pplane(g, 1.08 * wScale, 0.18, MI.endLed, 0, 3.29, zBack - 0.112, PI);
    }
    // 前墙（深色消光挡风窗框，放大透视视野）
    pbox(g, cabW, 0.50, 0.14, darkMat, 0, 1.40, zFront);
    pbox(g, cabW, 0.42, 0.14, darkMat, 0, 3.36, zFront);
    pbox(g, 0.09, 2.3, 0.14, darkMat, -(hw - 0.045), 2.35, zFront);
    pbox(g, 0.09, 2.3, 0.14, darkMat, (hw - 0.045), 2.35, zFront);
    // 前挡风消光抗眩玻璃：禁用高对比清漆/镜面反光与深度写入，保留极淡玻璃质感
    const wglass = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(2.1, cabW - 0.18), 1.48), new THREE.MeshStandardMaterial({
      color: 0x8fb4c4, roughness: 0.16, metalness: 0.04, transparent: true, opacity: 0.06, envMapIntensity: 0.30, side: THREE.DoubleSide, depthWrite: false
    }));
    wglass.position.set(0, 2.39, zFront + 0.08);
    wglass.rotation.x = -0.04;
    g.add(wglass);
    this.cabGlass = wglass;
    // 遮阳板
    pbox(g, Math.max(2.0, cabW - 0.24), 0.08, 0.05, new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.8 }), 0, 3.16, zFront - 0.06);
    // 雨刷（静止时水平贴合下窗台，仅雨天向上摆动）
    this.wipers = [];
    for (const x of [-0.88 * wScale, 0.88 * wScale]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 1.71, zFront - 0.03);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.64, 0.024), MAT.darkMetal);
      arm.position.y = 0.32; pivot.add(arm);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.52, 0.042), new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.8 }));
      blade.position.y = 0.36; pivot.add(blade);
      const base = x > 0 ? 1.51 : -1.51;
      pivot.rotation.z = base;
      g.add(pivot);
      this.wipers.push({ pivot, base, sign: x > 0 ? -1 : 1 });
    }
    // 挡风玻璃雨滴层
    const rainTex = texRainGlass();
    this.rainTex = rainTex;
    this.rainGlass = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1.8, cabW - 0.44), 1.2), new THREE.MeshBasicMaterial({
      map: rainTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide
    }));
    this.rainGlass.position.set(0, 2.33, zFront + 0.055);
    this.rainGlass.rotation.x = -0.04;
    this.rainGlass.visible = false;
    g.add(this.rainGlass);
    // 动态水珠层
    const [dc, dx] = cv2d(256, 128);
    this.rainDropCtx = dx;
    this.rainDropTex = toTex(dc);
    this.rainDrops = [];
    for (let i = 0; i < 42; i++) {
      this.rainDrops.push({
        x: Math.random() * 256, y: Math.random() * 128,
        r: 0.55 + Math.random() * 0.95, v: 0.5 + Math.random(),
        drift: (Math.random() - 0.5) * 3
      });
    }
    this.rainDropPlane = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1.8, cabW - 0.44), 1.2), new THREE.MeshBasicMaterial({
      map: this.rainDropTex, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide
    }));
    this.rainDropPlane.position.set(0, 2.33, zFront + 0.06);
    this.rainDropPlane.rotation.x = -0.04;
    this.rainDropPlane.visible = false;
    g.add(this.rainDropPlane);
    // 驾驶台（GoA4 为紧凑隐藏式应急操纵台）
    const deskW = Math.max(1.9, cabW - 0.28);
    const deskZ = (goa4 ? 9.90 : 9.72) + dz;
    const desk = pbox(g, deskW, 0.14, 0.78, deskMat, 0, 1.66, deskZ);
    desk.rotation.x = -0.08;
    pbox(g, deskW, 0.5, 0.12, deskMat, 0, 1.39, deskZ - 0.36);
    pbox(g, deskW - 0.08, 0.02, 0.03, MAT.metal, 0, 1.75, deskZ - 0.40);
    // 屏幕 1 / 2 / 3（ATP / HMI / TCMS）— 所有屏幕、边框与仪表面板共用同一倾斜坐标系，消除交叉穿模
    const scrMat1 = new THREE.MeshBasicMaterial({ map: this.cabDisplay.t1, toneMapped: false });
    const scrMat2 = new THREE.MeshBasicMaterial({ map: this.cabDisplay.t2, toneMapped: false });
    const scrMat3 = new THREE.MeshBasicMaterial({ map: this.cabDisplay.t3, toneMapped: false });
    const scrXs = (cfg.screens === 3 ? [-0.74, -0.22, 0.30] : [-0.58, 0.02]).map(sx => sx * wScale);
    const scrW = (cfg.screens === 3 ? 0.44 : 0.52) * wScale;
    const scrH = cfg.screens === 3 ? 0.27 : 0.31;
    const binW = (cfg.screens === 3 ? 1.78 : 1.26) * wScale;
    const podGroup = new THREE.Group();
    podGroup.position.set(0, 1.92, deskZ - 0.03);
    podGroup.rotation.x = 0.38;
    g.add(podGroup);
    pbox(podGroup, binW, 0.36, 0.10, darkMat, (cfg.screens === 3 ? -0.22 : -0.28) * wScale, 0, 0.04);
    const bezel = new THREE.MeshStandardMaterial({ color: 0x11161a, roughness: 0.6 });
    this.cabControls = [];
    this._cabCtrlMap = Object.create(null);
    const registerCtrl = (id, label, mesh, baseEmissive = 0.25) => {
      mesh.userData.cabCtrlId = id;
      mesh.userData.cabCtrlLabel = label;
      const entry = { id, label, mesh, baseEmissive };
      this.cabControls.push(entry);
      this._cabCtrlMap[id] = entry;
      return entry;
    };

    const scrMats = [scrMat1, scrMat2, scrMat3];
    scrXs.forEach((bx, i) => {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), scrMats[i] || scrMat2);
      scr.position.set(bx, 0, -0.022);
      scr.rotation.set(0, PI, 0); podGroup.add(scr);
      pbox(podGroup, scrW + 0.035, scrH + 0.035, 0.014, bezel, bx, 0, -0.012);
      if (i === scrXs.length - 1) {
        this.tcmsScreenMesh = scr;
        registerCtrl('TCMS_SCREEN', 'TCMS 触摸屏（点击切换页签 / 隔离故障）', scr, 0);
      }
    });
    // 速度表（与仪表面板共面嵌入）
    const speedoMat = new THREE.MeshBasicMaterial({ map: this.cabDisplay.speedTex, toneMapped: false });
    const speedo = new THREE.Mesh(new THREE.CircleGeometry(0.145 * wScale, 32), speedoMat);
    speedo.position.set(cfg.speedo * 1.05 * wScale, 0, -0.022);
    speedo.rotation.set(0, PI, 0);
    podGroup.add(speedo);
    pbox(podGroup, 0.32 * wScale, 0.32 * wScale, 0.014, bezel, cfg.speedo * 1.05 * wScale, 0, -0.012);
    // 主控手柄
    const leverX = cfg.lever * 1.12 * wScale;
    pbox(g, 0.26, 0.12, 0.44, darkMat, leverX, 1.78, deskZ - 0.32);
    const leverPivot = new THREE.Group();
    leverPivot.position.set(leverX, 1.84, deskZ - 0.32);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.3, 8), MAT.metal);
    shaft.position.y = 0.15; leverPivot.add(shaft);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.24, 14), new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.55, metalness: 0.25 }));
    knob.position.y = 0.31; leverPivot.add(knob);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.45 }));
    cap.position.y = 0.42; leverPivot.add(cap);
    g.add(leverPivot);
    this.leverPivot = leverPivot;
    // 按钮面板
    const bpMat = new THREE.MeshBasicMaterial({ map: texButtonPanel(), toneMapped: false });
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * wScale, 0.25), bpMat);
    bp.position.set(0.86 * wScale, 1.78, deskZ - 0.32); bp.rotation.x = -PI / 2 + 0.18;
    g.add(bp);

    /* ---- 3D 可点击驾驶台实体控件（方向 / 模式 / 双ATO / 车门 / HSCB / 受电弓 / 旁路铅封盖 / 雨刷 / 灯光 / 无线电 / 指差） ---- */
    const mkBtn = (id, label, px, pz, col, w = 0.068, h = 0.032, shape = 'cyl') => {
      const geo = shape === 'box' ? new THREE.BoxGeometry(w, h, w) : new THREE.CylinderGeometry(w * 0.5, w * 0.54, h, 14);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.38, metalness: 0.22, emissive: col, emissiveIntensity: 0.35 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, 1.795, pz);
      m.rotation.x = -0.08;
      g.add(m);
      registerCtrl(id, label, m, 0.35);
      return m;
    };
    const mkKnob = (id, label, px, pz, col) => {
      const grp = new THREE.Group();
      grp.position.set(px, 1.79, pz);
      grp.rotation.x = -0.08;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.02, 14), darkMat);
      const ptrMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.3, emissive: col, emissiveIntensity: 0.28 });
      const ptr = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.042, 0.072), ptrMat);
      ptr.position.y = 0.022;
      grp.add(base, ptr);
      g.add(grp);
      registerCtrl(id, label, ptr, 0.28).pivot = grp;
      return grp;
    };

    this._cabReverserKnob = mkKnob('REVERSER', '方向手柄 (前/零/后)', -0.34 * wScale, deskZ - 0.16, 0x90a4ae);
    this._cabModeKnob = mkKnob('MODE_KNOB', '驾驶模式开关 (OFF/RM/SM/AM/NRM)', -0.52 * wScale, deskZ - 0.16, 0x4fc3f7);
    this._cabPantoBtn = mkBtn('PANTO_BTN', '升弓 / 降弓高压供电', -0.70 * wScale, deskZ - 0.16, 0xffb020, 0.056);
    this._cabHscbBtn = mkBtn('HSCB_BTN', 'HSCB 高速断路器复位闭合', -0.84 * wScale, deskZ - 0.16, 0x26c6da, 0.060);
    this._cabWiperKnob = mkKnob('WIPER_KNOB', '雨刷三档旋钮 (关/间歇/高速)', -0.98 * wScale, deskZ - 0.28, 0xcfd8dc);

    this._cabAtoBtnL = mkBtn('ATO_BTN_L', 'ATO 自动运行启动按钮 (左)', 0.36 * wScale, deskZ - 0.16, 0x2ecc71, 0.060);
    this._cabAtoBtnR = mkBtn('ATO_BTN_R', 'ATO 自动运行启动按钮 (右)', 0.48 * wScale, deskZ - 0.16, 0x2ecc71, 0.060);
    this._cabConfirmBtn = mkBtn('DISPATCH_CONFIRM', '发车前指差确认（信号·车门·空隙）', 0.10 * wScale, deskZ - 0.16, 0xa3e635, 0.068, 0.030, 'box');
    this._cabRadioBtn = mkBtn('RADIO_CALL', '车载无线电呼叫行调台', 0.22 * wScale, deskZ - 0.34, 0x38bdf8, 0.062, 0.032, 'box');

    this._cabDoorOpenL = mkBtn('DOOR_OPEN_L', '开启左侧车门', 0.62 * wScale, deskZ - 0.16, 0x22c55e, 0.056);
    this._cabDoorOpenR = mkBtn('DOOR_OPEN_R', '开启右侧车门', 0.72 * wScale, deskZ - 0.16, 0x22c55e, 0.056);
    this._cabDoorClose = mkBtn('DOOR_CLOSE', '关闭客室车门', 0.83 * wScale, deskZ - 0.16, 0xf59e0b, 0.056);
    this._cabDoorReopen = mkBtn('DOOR_REOPEN', '车门再开闭防夹解锁', 0.94 * wScale, deskZ - 0.16, 0x06b6d4, 0.056);

    this._cabHeadSw = mkBtn('HEADLIGHT_SW', '列车头灯远近光开关', 0.62 * wScale, deskZ - 0.36, 0xfef08a, 0.050, 0.026, 'box');
    this._cabLampSw = mkBtn('CABLAMP_SW', '司机室顶灯开关', 0.74 * wScale, deskZ - 0.36, 0xfde68a, 0.050, 0.026, 'box');

    // 车门关好旁路旋钮 + 可掀开透明铅封保护盖
    const bypX = 1.00 * wScale, bypZ = deskZ - 0.34;
    this._cabDoorBypassKnob = mkKnob('DOOR_BYPASS', '车门关好旁路旋钮（紧急带门动车）', bypX, bypZ, 0xff5a4a);
    const covPivot = new THREE.Group();
    covPivot.position.set(bypX, 1.825, bypZ + 0.045);
    const covMat = new THREE.MeshStandardMaterial({ color: 0xffe082, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const covMesh = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.012, 0.098), covMat);
    covMesh.position.set(0, 0.015, -0.045);
    covPivot.add(covMesh);
    g.add(covPivot);
    this._cabBypassCoverPivot = covPivot;
    registerCtrl('BYPASS_COVER', '车门旁路透明铅封盖（点击掀开/合上）', covMesh, 0.15);

    // 紧急制动按钮
    const ebX = 1.14 * wScale;
    const ebBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.7 }));
    ebBase.position.set(ebX, 1.8, deskZ - 0.07); ebBase.rotation.x = -PI / 2 + 0.2; g.add(ebBase);
    this.ebButton = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0xc4231f, roughness: 0.35, metalness: 0.2, emissive: 0x5a0d0b, emissiveIntensity: 0.7 }));
    this.ebButton.position.set(ebX, 1.83, deskZ - 0.07); this.ebButton.rotation.x = -PI / 2 + 0.2; g.add(this.ebButton);
    this._cabEbRestY = 1.83;
    registerCtrl('EB_BTN', '紧急制动蘑菇自锁按钮', this.ebButton, 0.7);
    if (!goa4) {
      // 对讲机 + 司机椅（GoA4 开放式前端不设固定司机座椅）
      pbox(g, 0.1, 0.3, 0.18, MAT.darkMetal, hw - 0.03, 2.5, 8.15 + dz);
      const handset = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.06), new THREE.MeshStandardMaterial({ color: 0x1b2024, roughness: 0.8, emissive: 0x183042, emissiveIntensity: 0.2 }));
      handset.position.set(hw - 0.10, 2.32, 8.15 + dz); handset.rotation.z = 0.16; g.add(handset);
      registerCtrl('RADIO_CALL', '车载无线电台手柄（呼叫行调）', handset, 0.2);
      const seatMat = new THREE.MeshStandardMaterial({ color: cfg.seat, roughness: 0.85, metalness: 0.05 });
      const sx = -0.55 * wScale;
      pushGeo(cabBuckets, seatMat, LRBOX(0.56 * wScale, 0.12, 0.52, 0.035), sx, 1.60, 8.02 + dz);
      pushGeo(cabBuckets, seatMat, LRBOX(0.52 * wScale, 0.58, 0.11, 0.035), sx, 1.94, 7.77 + dz, -0.06, 0, 0);
      pushGeo(cabBuckets, seatMat, LRBOX(0.28 * wScale, 0.19, 0.08, 0.03), sx, 2.30, 7.75 + dz);
      for (const ax of [sx - 0.27 * wScale, sx + 0.27 * wScale]) pushGeo(cabBuckets, darkMat, LRBOX(0.06, 0.05, 0.34, 0.015), ax, 1.76, 7.98 + dz);
      pushGeo(cabBuckets, MAT.darkMetal, CYL(0.055, 0.36, 12), sx, 1.38, 8.02 + dz);
      pushGeo(cabBuckets, MAT.darkMetal, CYL(0.18, 0.03, 14), sx, 1.22, 8.02 + dz);
    }
    flushGeoBuckets(g, cabBuckets);
    // 顶灯 + 时刻表夹板 + 内部补光
    pbox(g, 0.7 * wScale, 0.03, 0.18, MAT.lampWarm, 0, cabCeilY - 0.06, 8.6 + dz);
    const clip = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), new THREE.MeshBasicMaterial({ map: texClipboard(this.line.stations[0]) }));
    clip.position.set(0.62 * wScale, 1.78, deskZ - 0.60); clip.rotation.x = -PI / 2 + 0.1;
    g.add(clip);
    const lamp = new THREE.PointLight(0xffe6c8, 12, 4.6, 2);
    lamp.position.set(-0.2, cabCeilY - 0.22, zMid);
    g.add(lamp);
    this.cabLampLight = lamp;
    // 相机安装点（有司机室车退回真实司机座椅眼位，可直视前窗并自然看到车载屏幕与操纵台；GoA4 位于客室前端安全观景位且避开首排乘客与 SH15 车壳）
    /* L3：项目司机室隐藏，使用模型司机室。座椅 z≈9.25~10.13、椅背顶 y≈2.51，
       操纵台 z≈10.38~11.26；眼位在座面上方、椅背前方，不能落在司机椅背后。 */
    this.eyePos = (model === 'L3')
      ? new THREE.Vector3(0, 2.60, 9.60 + dz)
      : new THREE.Vector3(goa4 ? 0 : -0.38 * wScale, goa4 ? 2.34 : 2.32, (goa4 ? 8.96 : 8.54) + dz);
    return { group: g };
  }
  syncCabControls(state, hoverId) {
    if (!state) return;
    this._wiperMode = state.wiperMode | 0;
    if (this.cabLampLight) {
      this.cabLampLight.intensity = state.cabLampOn ? 24 : 12;
    }
    if (this.headSpot) {
      const on = state.headlightOn !== false;
      if (!on) {
        this.headSpot.intensity = 0;
        if (this.headSpotHigh) this.headSpotHigh.intensity = 0;
        if (this.headBeamMat) this.headBeamMat.opacity = 0;
      } else if (this.headBeamMat) {
        const dayDim = (typeof theme !== 'undefined' && theme && theme.night === false) ? 0.45 : 1;
        this.headBeamMat.opacity = dayDim < 1 ? 0.012 : 0.042;
      }
    }
    const r = state.reverser != null ? state.reverser : 1;
    const rDir = r > 0 ? 1 : r < 0 ? -1 : 0;
    const modeStr = state.controlMode || (state.ato ? 'AM' : 'SM');
    const ctrlKey = [
      rDir, modeStr, this._wiperMode,
      state.doorBypassCoverOpen ? 1 : 0, state.doorBypass ? 1 : 0, state.eb ? 1 : 0,
      state.ato ? 1 : 0, state.hscbClosed === false ? 0 : 1, state.pantoUp === false ? 0 : 1,
      state.cabCheckConfirmed ? 1 : 0, hoverId || ''
    ].join('|');
    if (this._cabCtrlKey === ctrlKey) return;
    this._cabCtrlKey = ctrlKey;
    if (this._cabReverserKnob) {
      this._cabReverserKnob.rotation.y = r > 0 ? -0.45 : r < 0 ? 0.45 : 0;
    }
    if (this._cabModeKnob) {
      const idx = ['OFF', 'RM', 'SM', 'AM', 'NRM'].indexOf(modeStr);
      this._cabModeKnob.rotation.y = (idx >= 0 ? idx - 2 : 0) * 0.42;
    }
    if (this._cabWiperKnob) {
      this._cabWiperKnob.rotation.y = (this._wiperMode - 1) * 0.55;
    }
    if (this._cabBypassCoverPivot) {
      this._cabBypassCoverPivot.rotation.x = state.doorBypassCoverOpen ? -1.72 : 0;
    }
    if (this._cabDoorBypassKnob) {
      this._cabDoorBypassKnob.rotation.y = state.doorBypass ? 0.55 : -0.45;
    }
    if (this.ebButton && this._cabEbRestY != null) {
      this.ebButton.position.y = state.eb ? this._cabEbRestY - 0.022 : this._cabEbRestY;
    }
    if (this.cabControls) {
      for (const ctrl of this.cabControls) {
        const mat = ctrl.mesh && ctrl.mesh.material;
        if (!mat || !('emissiveIntensity' in mat)) continue;
        let inten = ctrl.baseEmissive;
        if (ctrl.id === 'ATO_BTN_L' || ctrl.id === 'ATO_BTN_R') inten = state.ato ? 1.4 : 0.25;
        else if (ctrl.id === 'HSCB_BTN') inten = state.hscbClosed === false ? 1.6 : 0.35;
        else if (ctrl.id === 'PANTO_BTN') inten = state.pantoUp === false ? 1.3 : 0.35;
        else if (ctrl.id === 'EB_BTN') inten = state.eb ? 1.7 : 0.55;
        else if (ctrl.id === 'DISPATCH_CONFIRM') inten = state.cabCheckConfirmed ? 0.25 : 1.35;
        if (hoverId && ctrl.id === hoverId) inten += 0.65;
        mat.emissiveIntensity = inten;
      }
    }
  }
  setDoorT(t) {
    t = clamp(t, 0, 1);
    /* 不再因「与上次差值太小」直接返回：门叶材质/几何可能在建车后才就绪，
       必须把当前 t 无条件写下去，否则 L11 这类自建门叶的模型会永远停在初始位置。 */
    this.doorT = t;
    for (const set of this.doorSets) this.updateDoorSet(set, t);
  }
  updateDoorSet(set, t) {
    if (set.rtm) { rtmShanghaiUpdateDoors(set.rtm, t, this.doorSide); return; }
    if (set.l16) { l16UpdateDoors(this, set, t); return; }
    if (set.crh3a) { crh3aUpdateDoors(set.crh3a, t, this.doorSide); return; }
    if (set.sh15) { sh15UpdateDoors(set.sh15, t, this.doorSide); return; }
    if (set.l11Doors) { l11UpdateDoorLeaves(set, t, this.doorSide); return; }
    if (set.l3Doors) { l3UpdateDoors(set.l3Doors, t, this.doorSide); return; }
    const halfW = ((this.spec && this.spec.carW) || CAR_W) * 0.5;
    /* Cache only the generic instance batches, after custom/late-loaded models have
       handled their own state. Exact equality preserves every animation sample;
       a new batch/buffer or an outside write must initialize the pose again. */
    const pose = set._doorPose;
    const leaf = set.mesh.instanceMatrix, panel = set.panel.instanceMatrix;
    const glass = set.glass && set.glass.instanceMatrix;
    if (pose && pose.t === t && pose.side === this.doorSide && pose.halfW === halfW &&
        pose.list === set.list && pose.count === set.list.length &&
        pose.leaf === leaf && pose.panel === panel && pose.glass === glass &&
        pose.leafVersion === leaf.version && pose.panelVersion === panel.version &&
        pose.glassVersion === (glass ? glass.version : -1)) return;
    set._doorPose = null;
    const d = this._doorDummy || (this._doorDummy = new THREE.Object3D());
    for (let i = 0; i < set.list.length; i++) {
      const L = set.list[i];
      const openT = L.side === this.doorSide ? t : 0;
      const z = L.off + L.k * (0.36 + 0.705 * openT);
      d.position.set(L.side * (halfW + 0.018), 2.105, z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      set.mesh.setMatrixAt(i, d.matrix);
      d.position.set(L.side * (halfW - 0.011), 2.105, z);
      d.updateMatrix();
      set.panel.setMatrixAt(i, d.matrix);
      if (set.glass) {
        d.position.set(L.side * (halfW + 0.003), 2.198, z);
        d.updateMatrix();
        set.glass.setMatrixAt(i, d.matrix);
      }
    }
    set.mesh.instanceMatrix.needsUpdate = true;
    set.panel.instanceMatrix.needsUpdate = true;
    if (set.glass) set.glass.instanceMatrix.needsUpdate = true;
    set._doorPose = {
      t, side: this.doorSide, halfW, list: set.list, count: set.list.length,
      leaf, panel, glass, leafVersion: leaf.version, panelVersion: panel.version,
      glassVersion: glass ? glass.version : -1
    };
  }
  buildDoors(g) {
    const sp = this.spec || { carLen: CAR_LEN };
    const list = [];
    for (const side of [-1, 1]) for (const off of doorOffsetsOf(this.line)) for (const k of [-1, 1]) list.push({ side, off, k });
    const hollow = !!this.isPlayer;
    const doorBound = new THREE.Sphere(new THREE.Vector3(0, 2.15, 0), sp.carLen * 0.5 + 1.0);
    const mat = sharedMat('door_leaf_' + (hollow ? 1 : 0), () => new THREE.MeshStandardMaterial({
      map: texDoorLeaf(hollow), roughness: 0.42, metalness: 0.16, envMapIntensity: 0.9,
      transparent: false, alphaTest: hollow ? 0.45 : 0
    }));
    const geo = FBOX(0.048, 1.91, 0.715);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = doorBound;
    mesh.frustumCulled = true;
    g.add(mesh);
    // 内侧车门饰板（带镂空观察窗、橡胶防夹条与禁止倚靠标志）+ 中间透明玻璃层
    const panelMat = sharedMat('door_inner_panel', () => new THREE.MeshStandardMaterial({
      map: texDoorInnerLeaf(), roughness: 0.68, metalness: 0.08,
      emissive: new THREE.Color('#34393b'), emissiveIntensity: 0.10,
      transparent: false, alphaTest: 0.45
    }));
    const panel = new THREE.InstancedMesh(FBOX(0.02, 1.89, 0.7), panelMat, list.length);
    panel.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    panel.boundingSphere = doorBound;
    panel.frustumCulled = true;
    g.add(panel);
    let glass = null;
    if (hollow) {
      const glassMat = MAT.psdGlass || sharedMat('door_win_glass', () => new THREE.MeshPhysicalMaterial({
        color: 0xaad3e2, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false
      }));
      glass = new THREE.InstancedMesh(FBOX(0.01, 0.83, 0.46), glassMat, list.length);
      glass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      glass.boundingSphere = doorBound;
      glass.frustumCulled = true;
      g.add(glass);
    }
    const set = { mesh, list, panel, glass };
    this.doorSets.push(set);
    this.updateDoorSet(set, 0);
  }
  /* 轻量内饰：只有地板、顶板、两条灯带与内壁。目的是「从外面看进来不是空壳」，
     同时把每节车的网格数压到个位数。 */
  buildLiteInterior(g, isLead, trimEnds) {
    const M = intMats(this.line);
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, goa4: false };
    const L = sp.carLen || CAR_LEN, W = sp.carW || CAR_W;
    const halfL = L * 0.5, halfW = W * 0.5, innerW = W - 0.30;
    const z0 = trimEnds ? -(halfL - 2.3) : -(halfL - 0.25);
    const leadMaxZ1 = isLead ? (sp.goa4 ? (halfL - 2.65) : (halfL - 4.55)) : (halfL - 0.85);
    const z1 = trimEnds ? Math.min(halfL - 2.3, leadMaxZ1) : leadMaxZ1;
    const len = z1 - z0, zc = (z0 + z1) / 2;
    const wallW = trimEnds ? len : L;
    const wallX = trimEnds ? (halfW - 0.06) : (halfW - 0.032);
    const yF = 1.15;
    for (const side of [-1, 1]) {
      const wmat = side < 0 ? M.wallL : M.wallR;
      const wg = new THREE.Mesh(new THREE.PlaneGeometry(wallW, 2.85), wmat);
      wg.position.set(side * wallX, 2.42, 0);
      wg.rotation.y = side > 0 ? -PI / 2 : PI / 2;
      wg.userData.liteInt = true;
      g.add(wg);
    }
    const stripX = Math.min(0.62, innerW * 0.23);
    const mkL = (w, h, d, m, x, y, z) => { const bx = pbox(g, w, h, d, m, x, y, z); bx.userData.liteInt = true; };
    mkL(innerW, 0.06, len, M.floor, 0, yF, zc);
    mkL(innerW, 0.05, len, M.ceil, 0, 3.44, zc);
    mkL(0.16, 0.035, Math.max(1, len - 0.8), M.stripSoft, -stripX, 3.405, zc);
    mkL(0.16, 0.035, Math.max(1, len - 0.8), M.stripSoft, stripX, 3.405, zc);
    this._liteInterior = true;
  }

  /* 把轻量内饰升级为完整内饰（座椅 + 乘客）。只对「玩家可能看得到」的 AI 车调用。 */
  ensureFullInterior(opts = {}) {
    if (!this._liteInterior || this._fullInterior) return false;
    this._fullInterior = true;
    this._liteInterior = false;
    if (this._rtmProfile) this.refreshOperationalPassengerLoad(opts);
    const isSH15 = !!(this.line && this.line.model === 'SH15');
    const isL11 = !!this._useL11;
    const isCRH3A = !!this._useCrh3a;
    const isL3 = !!this._useL3;
    const isL16 = !!this._useL16;
    const L = (this.spec && this.spec.carLen) || CAR_LEN;
    this.cars.forEach((car, i) => {
      const g = car.group;
      /* 清掉轻量内饰留下的内壁/地板/顶板/灯带（靠标记识别） */
      const kill = [];
      g.traverse(o => { if (o.userData && o.userData.liteInt) kill.push(o); });
      /* 旧版本没有标记，用几何特征兜底：内壁 Plane 且贴图为车内贴图 */
      g.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const p = o.geometry.parameters;
        if (o.geometry.type === 'PlaneGeometry' && p && Math.abs(p.width - L) < 0.05 && Math.abs(p.height - 2.85) < 0.05) kill.push(o);
      });
      kill.forEach(o => { if (o.parent) o.parent.remove(o); });
      if (this._rtmProfile) {
        // Original RTM shell already contains the complete interior.
      } else if (isL16) {
        l16AddInterior(this, i);
        l16BuildDisplays(this, g, i);
        this.updateDoorSet(this.doorSets[i], this.doorT || 0);
      } else if (isCRH3A) {
        const ds = this.doorSets[i];
        if (ds && ds.crh3a) {
          crh3aAddInterior(g, i, this.carCount, ds.crh3a);
          this.updateDoorSet(ds, this.doorT || 0);
        }
      } else if (isSH15) {
        const ds = this.doorSets[i];
        if (ds && ds.sh15) {
          sh15AddInterior(g, i, this.carCount, ds.sh15);
          this.updateDoorSet(ds, this.doorT || 0);
        }
      } else if (isL3) {
        /* L3 车壳由 GTA SA 模型提供，客室内饰（座椅/地板/顶板/司机台）都在模型里，
           不能再叠加项目通用内饰，否则双层座椅与穿模；仅头车注入局部补光，中间车靠自发光 */
        const mobileL3 = typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU;
        if (!mobileL3 || i === 0) l3AddInteriorLights(g, i === 0);
      } else if (isL11) {
        /* L11 车壳由 openBVE 模型提供，内饰直接用项目通用客室 */
        this.buildInterior(g, i === 0);
      } else {
        this.buildInterior(g, i === 0);
      }
      const pax = this.buildCarPassengers(g, i === 0, i, opts);
      car.seatSpots = pax.seatSpots;
      car.passengerCount = pax.count;
      car.paxGroup = pax.paxGroup;
      mergeLocalBoxes(g);
    });
    return true;
  }

  buildInterior(g, isLead) {
    const M = intMats(this.line);
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, goa4: false };
    const L = sp.carLen || CAR_LEN, W = sp.carW || CAR_W;
    const halfL = L * 0.5, halfW = W * 0.5, wScale = W / 3.0;
    const floorW = W - 0.26;
    const z0 = -(halfL - 0.25), z1 = isLead ? (sp.goa4 ? (halfL - 2.65) : (halfL - 4.55)) : (halfL - 0.85);
    const len = Math.max(4.0, z1 - z0), zc = (z0 + z1) / 2;
    const yF = 1.15;
    const dOffsKey = doorOffsetsOf(this.line).join('_');
    const intCacheKey = `car_int_${this.line.id}_${L}_${W}_${sp.goa4 ? 1 : 0}_${dOffsKey}_${isLead ? 'L' : 'M'}`;

    // 内壁（带窗洞与线路细装饰腰带；L11 外壳收口较低且头车带渐缩车鼻，裁齐到 [1.08, 3.30]×[zLo, zHi] 防穿模）
    const isL11Int = !!this._useL11;
    const wallPlaneGeo = shapeCached(`car_int_wall_${L}`, () => new THREE.PlaneGeometry(L, 2.85));
    for (const side of [-1, 1]) {
      const wmat = side < 0 ? M.wallL : M.wallR;
      let geo = wallPlaneGeo;
      if (isL11Int) {
        const lKey = `car_int_wall_l11_${L}_${side}_${isLead ? 'L' : 'M'}`;
        geo = shapeCached(lKey, () => {
          const g2 = new THREE.PlaneGeometry(L, 2.85);
          const pos = g2.attributes.position, uv = g2.attributes.uv;
          const zLo = -11.05, zHi = isLead ? 10.24 : 11.05;
          const lxMin = side > 0 ? zLo : -zHi, lxMax = side > 0 ? zHi : -zLo;
          for (let k = 0; k < pos.count; k++) {
            const lx = clamp(pos.getX(k), lxMin, lxMax);
            const ly = clamp(pos.getY(k), -1.34, 0.88);
            pos.setXY(k, lx, ly);
            uv.setXY(k, (lx + halfL) / L, (ly + 1.425) / 2.85);
          }
          g2.computeBoundingBox(); g2.computeBoundingSphere();
          return g2;
        });
      }
      const wg = new THREE.Mesh(geo, wmat);
      wg.position.set(side * (halfW - (isL11Int ? 0.11 : 0.032)), 2.42, 0);
      wg.rotation.y = side > 0 ? -PI / 2 : PI / 2;
      wg.userData.noMerge = true;
      g.add(wg);
    }

    // 地板底板 + 防滑安全地胶
    pbox(g, floorW, 0.056, len, M.floor, 0, yF - 0.002, zc);
    const floorPlaneGeo = shapeCached(`car_int_floor_${floorW.toFixed(3)}_${len.toFixed(3)}`, () => new THREE.PlaneGeometry(floorW, len));
    const floorSkin = new THREE.Mesh(floorPlaneGeo, isLead ? M.floorLead : M.floorMid);
    floorSkin.position.set(0, yF + 0.028, zc);
    floorSkin.rotation.x = -PI / 2;
    floorSkin.userData.noMerge = true;
    g.add(floorSkin);

    const acStripGeo = shapeCached(`car_int_acstrip_${(0.62 * wScale).toFixed(3)}_${(len - 0.6).toFixed(3)}`, () => new THREE.PlaneGeometry(0.62 * wScale, len - 0.6));
    const acStrip = new THREE.Mesh(acStripGeo, M.acGrille);
    acStrip.position.set(0, 3.496, zc);
    acStrip.rotation.x = PI / 2;
    acStrip.userData.noMerge = true;
    g.add(acStrip);

    // 同车型同位（头车/中车）静态客室（座椅/扶手/吊环/拱肋/挡风屏/LCD）共用合批几何，避免 7 节中车与 AI 车重复 7–128 倍缓冲
    const cachedSpec = CAR_INTERIOR_CACHE.get(intCacheKey);
    if (cachedSpec) {
      for (const it of cachedSpec) {
        const geo = SHAPE_CACHE.get(it.geoKey);
        if (!geo) continue;
        const m = new THREE.Mesh(geo, it.mat);
        m.matrixAutoUpdate = false;
        m.userData.noMerge = true;
        g.add(m);
      }
      return;
    }

    const buckets = new Map();
    const collected = [];

    // 三段式现代地铁拱顶天花板 + 中央空调微孔送风带 + 两侧漫反射灯槽
    pushGeo(buckets, M.ceil, LRBOX(1.10 * wScale, 0.032, len, 0.01), 0, 3.516, zc);
    for (const side of [-1, 1]) {
      pushGeo(buckets, M.ceil, LRBOX(0.68 * wScale, 0.028, len, 0.01), side * 0.82 * wScale, 3.428, zc, 0, 0, -side * 0.28);
      pushGeo(buckets, M.stripSoft, LRBOX(0.16 * wScale, 0.022, len - 0.7, 0.006), side * 0.76 * wScale, 3.408, zc, 0, 0, -side * 0.28);
      pushGeo(buckets, M.darkTrim, LRBOX(0.035, 0.028, len - 0.5, 0.006), side * 0.65 * wScale, 3.438, zc, 0, 0, -side * 0.28);
      pushGeo(buckets, M.alum, LRBOX(0.42 * wScale, 0.035, len, 0.01), side * (halfW - 0.23), 3.31, zc, 0, 0, -side * 0.14);
    }
    const ceilRibGeo = VAULT_RIB(Math.max(1.8, W - 0.36), 0.23, 0.034, 0.036, 14);
    const downBezelGeo = CYL(0.115, 0.024, 14);
    const downGlowGeo = CYL(0.085, 0.018, 14);
    for (let rz = z0 + 1.4; rz <= z1 - 0.8; rz += 2.2) {
      pushGeo(buckets, M.alum, ceilRibGeo, 0, 3.285, rz);
      if (Math.abs((rz - z0) % 4.4 - 1.4) < 1.1) {
        pushGeo(buckets, M.darkTrim, downBezelGeo, 0, 3.495, rz);
        pushGeo(buckets, M.stripSoft, downGlowGeo, 0, 3.489, rz);
      }
    }

    // 立体车门区：门内框护柱 + 铝防滑门槛 + 门眉斜罩 + LCD 动态路线图显示屏
    const doorJambGeo = LRBOX(0.055, 1.94, 0.065, 0.014);
    const doorSillGeo = LRBOX(0.09, 0.022, 1.42, 0.006);
    const hoodGeo = LRBOX(0.13, 0.27, 1.46, 0.024);
    const lcdFrameGeo = LRBOX(0.038, 0.215, 1.22, 0.014);
    const lcdLightGeo = LRBOX(0.045, 0.036, 0.12, 0.01);
    const lcdScreenPs = [];
    for (const dz of doorOffsetsOf(this.line)) {
      if (dz > z1 - 0.5 || dz < z0 + 0.5) continue;
      for (const side of [-1, 1]) {
        for (const ks of [-1, 1]) {
          pushGeo(buckets, M.alum, doorJambGeo, side * (halfW - 0.055), yF + 0.98, dz + ks * 0.725);
        }
        pushGeo(buckets, M.alum, doorSillGeo, side * (halfW - 0.10), yF + 0.032, dz);
        pushGeo(buckets, M.darkTrim, hoodGeo, side * (halfW - 0.10), 3.165, dz, 0, 0, side * 0.12);
        pushGeo(buckets, M.darkTrim, lcdFrameGeo, side * (halfW - 0.145), 3.16, dz);
        pushGeo(buckets, M.doorWarn, lcdLightGeo, side * (halfW - 0.15), 3.29, dz);
        lcdScreenPs.push({ x: side * (halfW - 0.167), y: 3.16, z: dz, ry: side > 0 ? -PI / 2 : PI / 2 });
      }
    }
    const lcdScreenGeo = shapeCached('car_int_lcd_plane', () => new THREE.PlaneGeometry(1.14, 0.17));
    lcdScreenPs.forEach(p => pushGeo(buckets, M.doorLcd, lcdScreenGeo, p.x, p.y, p.z, 0, p.ry, 0));

    // 长条座椅（按车型门间距自动计算不挡门的座椅区段，窄体 C/APM 自动缩放宽度）
    const SEAT_PITCH = 0.62;
    const doorsSorted = doorOffsetsOf(this.line).slice().sort((a, b) => a - b);
    const seats = [];
    let seatCur = z0 + 0.15;
    for (const dd of doorsSorted) {
      const segEnd = Math.min(z1 - 0.10, dd - 0.88);
      if (segEnd - seatCur >= 1.1) seats.push([seatCur, segEnd]);
      seatCur = Math.max(seatCur, dd + 0.88);
    }
    if ((z1 - 0.15) - seatCur >= 1.1) seats.push([seatCur, z1 - 0.15]);

    const seatX = Math.max(0.76, halfW - 0.38);
    const backX = halfW - 0.18;
    const poleX = Math.max(0.56, halfW - 0.59);
    const railX = Math.max(0.42, poleX - 0.27);
    const legGeo = CYL(0.022, 0.36, 10);
    const legBaseGeo = CYL(0.042, 0.022, 10);
    const poleGeo = CYL(0.020, 2.22, 10);
    const poleCollarGeo = CYL(0.042, 0.024, 10);
    const windArmGeo = CYL(0.018, 0.42 * wScale, 8);
    const elbowGeo = new THREE.TorusGeometry(0.075, 0.018, 6, 8, PI / 2);
    const windscreenPs = [];
    for (const side of [-1, 1]) {
      for (const [a, b] of seats) {
        if (b > z1 - 0.1 || a < z0 + 0.1) continue;
        const SL = b - a, c = (a + b) / 2;
        pushGeo(buckets, M.chrome, LRBOX(0.36 * wScale, 0.045, SL - 0.04, 0.015), side * seatX, yF + 0.36, c);
        const nSeat = Math.max(1, Math.round(SL / SEAT_PITCH));
        const pitch = SL / nSeat;
        const seatPadGeo = LRBOX(0.42 * wScale, 0.095, pitch - 0.028, 0.032, 2);
        const backPadGeo = LRBOX(0.095, 0.48, pitch - 0.028, 0.03, 2);
        const priIdx = a > 0 ? 0 : nSeat - 1;
        for (let k = 0; k < nSeat; k++) {
          const sz = a + (k + 0.5) * pitch;
          const smat = k === priIdx ? M.seatPriority : M.seat;
          pushGeo(buckets, smat, seatPadGeo, side * seatX, yF + 0.44, sz);
          pushGeo(buckets, smat, backPadGeo, side * backX, yF + 0.72, sz, 0, 0, side * 0.06);
        }
        pushGeo(buckets, M.alum, LRBOX(0.075, 0.042, SL - 0.02, 0.016), side * (backX - 0.04), yF + 1.00, c);
        const nLeg = Math.max(2, Math.round(SL / 1.7));
        for (let k = 0; k <= nLeg; k++) {
          const sz = a + 0.12 + (k / nLeg) * (SL - 0.24);
          pushGeo(buckets, M.chrome, legGeo, side * (seatX + 0.02), yF + 0.20, sz);
          pushGeo(buckets, M.chrome, legBaseGeo, side * (seatX + 0.02), yF + 0.03, sz);
        }
        const clampGeo = LRBOX(0.042, 0.056, 0.036, 0.01);
        for (const ezSeat of [a + 0.03, b - 0.03]) {
          pushGeo(buckets, M.chrome, poleGeo, side * poleX, yF + 1.15, ezSeat);
          pushGeo(buckets, M.chrome, poleCollarGeo, side * poleX, yF + 0.036, ezSeat);
          pushGeo(buckets, M.chrome, poleCollarGeo, side * poleX, 3.28, ezSeat);
          pushGeo(buckets, M.chrome, windArmGeo, side * seatX, yF + 1.34, ezSeat, 0, 0, PI / 2);
          pushGeo(buckets, M.chrome, elbowGeo, side * (poleX + 0.075), yF + 1.265, ezSeat, 0, side > 0 ? 0 : PI, 0);
          pushGeo(buckets, M.chrome, clampGeo, side * (poleX + 0.03), yF + 0.56, ezSeat);
          pushGeo(buckets, M.chrome, clampGeo, side * (poleX + 0.03), yF + 1.10, ezSeat);
          windscreenPs.push({ x: side * seatX, y: yF + 0.86, z: ezSeat });
        }
      }
      pushGeo(buckets, M.panel, LRBOX(0.08, 0.29, Math.max(1, len - 3.6), 0.015), side * (halfW - 0.13), yF + 0.16, zc);
      pushGeo(buckets, M.chrome, CYL(0.018, Math.max(1, len - 1.8), 10), side * railX, 3.165, zc, PI / 2, 0, 0);
      for (let hz = z0 + 1.3; hz <= z1 - 1.3; hz += 2.3) {
        pushGeo(buckets, M.chrome, CYL(0.015, 0.34, 8), side * (railX + 0.06), 3.30, hz, 0, 0, -side * 0.36);
        pushGeo(buckets, M.alum, poleCollarGeo, side * (railX + 0.12), 3.43, hz, 0, 0, -side * 0.28);
      }
    }
    elbowGeo.dispose();

    const wsGeos = [];
    const wsTpl = new THREE.BoxGeometry(0.36 * wScale, 0.90, 0.010);
    for (const wp of windscreenPs) {
      const wg2 = wsTpl.clone();
      wg2.translate(wp.x, wp.y, wp.z);
      wsGeos.push(wg2);
    }
    wsTpl.dispose();
    if (wsGeos.length) {
      const wsMerged = BufferGeometryUtils.mergeGeometries(wsGeos, false);
      if (wsMerged) {
        wsMerged.computeBoundingSphere();
        collected.push({ geo: wsMerged, mat: M.windscreen });
        const wm = new THREE.Mesh(wsMerged, M.windscreen);
        wm.matrixAutoUpdate = false;
        wm.userData.noMerge = true;
        g.add(wm);
        wsGeos.forEach(gg => gg.dispose());
      }
    }

    const clipGeo = LRBOX(0.040, 0.048, 0.048, 0.01);
    const strapGeo = LRBOX(0.012, 0.175, 0.028, 0.004);
    const gripBarGeo = LRBOX(0.018, 0.020, 0.120, 0.009);
    const gripSideGeo = LRBOX(0.016, 0.112, 0.016, 0.006);
    for (const side of [-1, 1]) {
      for (const [a, b] of seats) {
        if (b > z1 - 0.1 || a < z0 + 0.1) continue;
        for (let hz = a + 0.38; hz <= b - 0.38; hz += 0.62) {
          pushGeo(buckets, M.alum, clipGeo, side * railX, 3.165, hz);
          pushGeo(buckets, M.strap, strapGeo, side * railX, 3.072, hz);
          pushGeo(buckets, M.grip, gripBarGeo, side * railX, 2.895, hz);
          pushGeo(buckets, M.grip, gripSideGeo, side * railX, 2.948, hz - 0.027, 0.48, 0, 0);
          pushGeo(buckets, M.grip, gripSideGeo, side * railX, 2.948, hz + 0.027, -0.48, 0, 0);
        }
      }
    }

    flushGeoBuckets(g, buckets, false, collected);
    if (collected.length) {
      const specList = [];
      collected.forEach((it, idx) => {
        const geoKey = `${intCacheKey}#${idx}`;
        SHAPE_CACHE.set(geoKey, it.geo);
        specList.push({ geoKey, mat: it.mat });
      });
      CAR_INTERIOR_CACHE.set(intCacheKey, specList);
    }
  }
  /* RTM 原车壳的乘客与座位网格：座椅来自源包 seatPos（转换器已换算到运行时坐标并实测座垫），
     坐姿按实测座垫顶面下沉，站姿以实测地板 deck 为准（转向架基准 floor 比车厢地板低 0.17–0.35 m）。
     空位写入 seatSpots 供玩家就座，占座按与通用车壳相同的哈希与 seatRate 决定。 */
  buildCarPassengersRTM(g, carIdx, opts) {
    const PM = paxMats(), PG = PM.geo;
    const set = this.doorSets[carIdx].rtm;
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W };
    const W = sp.carW || CAR_W, wScale = W / 3.0, lScale = (sp.carLen || CAR_LEN) / 22.8;
    const yF = Number.isFinite(set.deck) ? set.deck : this._rtmProfile.roles.M.floor;
    const prof = carLoadProfile(opts && opts.clock != null ? opts.clock : (typeof G !== 'undefined' ? G.clock : 8 * 3600), !!(opts && opts.surge));
    const seatSpots = [], buckets = new Map(), paxGroup = new THREE.Group();
    paxGroup.name = 'car-pax';
    paxGroup.userData.noMerge = true;
    g.add(paxGroup);
    let seated = 0;
    set.seats.forEach((s, k) => {
      const side = s[2], sz = s[1];
      /* 躯干中心距座垫墙侧边缘 0.13 m；过道侧边缘与小腿位置沿用通用车壳的相对关系。 */
      const seatBodyX = s[5] - 0.13, seatFrontX = s[4];
      const calfAbsX = Math.min(seatBodyX - 0.34, seatFrontX - 0.065);
      const seatDrop = 0.4875 - (s[3] - yF);
      const hash = ((carIdx * 13 + (k + 1) * 7 + (side > 0 ? 3 : 0)) % 20) / 20;
      if (hash >= prof.seatRate) {
        seatSpots.push({ x: +(side * (seatBodyX - 0.16)).toFixed(3), z: +sz.toFixed(2), side, bodyX: +seatBodyX.toFixed(3), top: s[3] });
        return;
      }
      seated++;
      const coat = PM.coats[(carIdx + k + 1) % PM.coats.length];
      const pants = PM.pants[(carIdx + k + 1) % PM.pants.length];
      const hasPhone = (k + 1 + carIdx) % 3 === 0;
      const hasBag = (k + 1 + carIdx) % 4 === 1;
      pushGeo(buckets, coat, PG.torso, side * seatBodyX, yF + 0.835 - seatDrop, sz, 0, 0, -side * 0.10);
      pushGeo(buckets, PM.skin, PG.head, side * (seatBodyX - 0.025), yF + 1.225 - seatDrop, sz, 0, 0, hasPhone ? side * 0.22 : 0);
      pushGeo(buckets, PM.hair, PG.hair, side * (seatBodyX - 0.02), yF + 1.235 - seatDrop, sz, 0, 0, hasPhone ? side * 0.22 : -side * 0.08);
      for (const zs of [-1, 1]) {
        pushGeo(buckets, coat, PG.upperArm, side * (seatBodyX - 0.04), yF + 0.855 - seatDrop, sz + zs * 0.185, 0, 0, side * 0.28);
        pushGeo(buckets, coat, PG.foreArm, side * (seatBodyX - 0.19), yF + 0.715 - seatDrop, sz + zs * 0.125, 0, 0, PI / 2 - side * 0.22);
        pushGeo(buckets, pants, PG.thigh, side * (seatBodyX - 0.20), yF + 0.555 - seatDrop, sz + zs * 0.095, 0, 0, PI / 2);
        pushGeo(buckets, pants, PG.calf, side * calfAbsX, yF + 0.295 - seatDrop, sz + zs * 0.095);
        pushGeo(buckets, PM.shoes, PG.shoe, side * (calfAbsX - 0.03), yF + 0.055 - seatDrop, sz + zs * 0.095);
      }
      if (hasPhone) {
        pushGeo(buckets, PM.phone, PG.phone, side * (seatBodyX - 0.29), yF + 0.765 - seatDrop, sz, 0, 0, side * 0.42);
      } else if (hasBag) {
        pushGeo(buckets, PM.bag, PG.bag, side * (seatBodyX - 0.22), yF + 0.705 - seatDrop, sz, 0, 0, side * 0.12);
      }
    });
    /* 站客只走通道（|x| ≤ 0.42）、避开门区，并限制在座位区段内（头车/尾车司机室在座位区之外）。 */
    const seatZs = set.seats.map(s => s[1]);
    const zMin = Math.min(...seatZs) - 0.9, zMax = Math.max(...seatZs) + 0.9;
    const dOffsets = doorOffsetsOf(this.line);
    const standSpots = genericStandingAnchors(wScale, lScale).filter((p, k) => {
      if (p.z < zMin || p.z > zMax) return false;
      if (Math.abs(p.x) > 0.42) return false;
      if (!dOffsets.every(dz => Math.abs(p.z - dz) > 0.92)) return false;
      return ((carIdx * 7 + k * 11 + 5) % 20) / 20 < prof.standRate;
    });
    let standing = 0;
    standSpots.forEach((p, k) => {
      standing++;
      const s = Math.sign(p.x) || 1;
      pushGeo(buckets, PM.coats[(carIdx * 3 + k + 2) % PM.coats.length], PG.torso, p.x, yF + 1.09, p.z);
      pushGeo(buckets, PM.skin, PG.head, p.x, yF + 1.505, p.z);
      pushGeo(buckets, PM.hair, PG.hair, p.x, yF + 1.515, p.z, 0, 0, -s * 0.05);
      pushGeo(buckets, PM.coats[(carIdx * 3 + k + 2) % PM.coats.length], PG.upperArm, p.x, yF + 1.13, p.z - 0.20);
      pushGeo(buckets, PM.coats[(carIdx * 3 + k + 2) % PM.coats.length], PG.foreArm, p.x, yF + 0.92, p.z - 0.20);
      for (const ls of [-1, 1]) {
        pushGeo(buckets, PM.pants[(carIdx + k) % PM.pants.length], PG.thigh, p.x, yF + 0.62, p.z + ls * 0.095);
        pushGeo(buckets, PM.pants[(carIdx + k) % PM.pants.length], PG.calf, p.x, yF + 0.28, p.z + ls * 0.095);
        pushGeo(buckets, PM.shoes, PG.shoe, p.x - s * 0.03, yF + 0.055, p.z + ls * 0.095);
      }
    });
    flushGeoBuckets(paxGroup, buckets);
    return { seatSpots, count: { seated, standing, total: seated + standing }, paxGroup };
  }

  buildCarPassengers(g, isLead, carIdx, opts) {
    const rtmSet = this._rtmProfile && this.doorSets && this.doorSets[carIdx] && this.doorSets[carIdx].rtm;
    if (rtmSet && Array.isArray(rtmSet.seats) && rtmSet.seats.length) return this.buildCarPassengersRTM(g, carIdx, opts);
    const PM = paxMats();
    const PG = PM.geo;
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, goa4: false };
    const L = sp.carLen || CAR_LEN, W = sp.carW || CAR_W;
    const halfL = L * 0.5, halfW = W * 0.5, wScale = W / 3.0;
    const isSh15 = !!(this.line && this.line.model === 'SH15');
    /* CRH3A：车体更宽（3.3 m）但模型座椅靠内侧（|x| 0.4~1.2），
       通用 1.33 m 的座面 X 会让乘客坐到模型座椅外面、穿进车壁 */
    const isCRH3A = !!this._useCrh3a;
    const isL3 = !!this._rtmProfile || !!this._useL3;
    const isL16 = !!this._useL16;
    const yF = this._rtmProfile ? this._rtmProfile.roles.M.floor : isL16 ? L16.YF : 1.15;
    const z0 = -(halfL - 0.25);
    const z1 = isL16 ? halfL - 1.3 : isSh15 ? (isLead ? 6.85 : 11.15) : (isLead ? (sp.goa4 ? (halfL - 2.65) : (halfL - 4.55)) : (halfL - 0.85));
    const doorsSorted = doorOffsetsOf(this.line).slice().sort((a, b) => a - b);
    const benchSegs = [];
    if (isSh15) {
      benchSegs.push([-7.6, -6.1], [-3.0, -1.5], [1.5, 3.0], [6.1, 7.6]);
    } else {
      let cur = z0 + 0.35;
      for (const dd of doorsSorted) {
        const segEnd = Math.min(z1 - 0.25, dd - 0.95);
        if (segEnd - cur >= 1.1) benchSegs.push([cur, segEnd]);
        cur = Math.max(cur, dd + 0.95);
      }
      if ((z1 - 0.25) - cur >= 1.1) benchSegs.push([cur, z1 - 0.25]);
    }
    const prof = carLoadProfile(opts && opts.clock != null ? opts.clock : (typeof G !== 'undefined' ? G.clock : 8 * 3600), !!(opts && opts.surge));
    const seatSpots = [];
    const buckets = new Map();
    const paxGroup = new THREE.Group();
    paxGroup.name = 'car-pax';
    paxGroup.userData.noMerge = true;
    g.add(paxGroup);
    let seated = 0, standing = 0, slotIdx = 0;
    /* CRH3A 模型坐垫顶面实测 y≈1.40（项目通用布局按 1.64 排），整段坐姿需下沉 0.24，
       否则乘客悬在座面上方、腿穿进前方座椅 */
    const seatDrop = isCRH3A ? 0.24 : 0;
    const seatBodyX = isCRH3A ? 0.88 : Math.max(0.72, halfW - 0.32);
    const seatFrontX = isCRH3A ? (seatBodyX - 0.06) : (Math.max(0.76, halfW - 0.38) - 0.21 * wScale);
    const calfAbsX = Math.min(seatBodyX - 0.34, seatFrontX - 0.065);

    /* CRH3A：座椅由移植模型自带（seat 组只在 z≈3~7 有一小段），
       项目通用「沿墙两排长凳」与模型不符，会在别处长出空气座椅并让乘客悬空穿模，
       因此本节跳过通用坐姿，只保留通道站姿。 */
    for (const side of [-1, 1]) {
      if (isCRH3A || isL3 || isL16) break;   /* 模型自带座椅，跳过通用长凳 */
      for (const [za, zb] of benchSegs) {
        if (zb > z1 - 0.15) continue;
        const nSlots = Math.max(2, Math.floor((zb - za) / 0.68));
        const step = (zb - za) / nSlots;
        for (let s = 0; s < nSlots; s++) {
          const sz = za + (s + 0.5) * step;
          slotIdx++;
          const hash = ((carIdx * 13 + slotIdx * 7 + (side > 0 ? 3 : 0)) % 20) / 20;
          const occupy = hash < prof.seatRate;
          if (!occupy) {
            seatSpots.push({ x: side * (seatBodyX - 0.16), z: +sz.toFixed(2), side });
            continue;
          }
          seated++;
          const coat = PM.coats[(carIdx + slotIdx) % PM.coats.length];
          const pants = PM.pants[(carIdx + slotIdx) % PM.pants.length];
          const hasPhone = (slotIdx + carIdx) % 3 === 0;
          const hasBag = (slotIdx + carIdx) % 4 === 1;
          pushGeo(buckets, coat, PG.torso, side * seatBodyX, yF + 0.835 - seatDrop, sz, 0, 0, -side * 0.10);
          pushGeo(buckets, PM.skin, PG.head, side * (seatBodyX - 0.025), yF + 1.225 - seatDrop, sz, 0, 0, hasPhone ? side * 0.22 : 0);
          pushGeo(buckets, PM.hair, PG.hair, side * (seatBodyX - 0.02), yF + 1.235 - seatDrop, sz, 0, 0, hasPhone ? side * 0.22 : -side * 0.08);
          for (const zs of [-1, 1]) {
            pushGeo(buckets, coat, PG.upperArm, side * (seatBodyX - 0.04), yF + 0.855 - seatDrop, sz + zs * 0.185, 0, 0, side * 0.28);
            pushGeo(buckets, coat, PG.foreArm, side * (seatBodyX - 0.19), yF + 0.715 - seatDrop, sz + zs * 0.125, 0, 0, PI / 2 - side * 0.22);
            // 大腿底面 yF+0.491 贴合座垫顶面 yF+0.4875，小腿位于座垫前缘外侧 6.5cm，避免穿模
            pushGeo(buckets, pants, PG.thigh, side * (seatBodyX - 0.20), yF + 0.555 - seatDrop, sz + zs * 0.095, 0, 0, PI / 2);
            pushGeo(buckets, pants, PG.calf, side * calfAbsX, yF + 0.295 - seatDrop, sz + zs * 0.095);
            pushGeo(buckets, PM.shoes, PG.shoe, side * (calfAbsX - 0.03), yF + 0.055 - seatDrop, sz + zs * 0.095);
          }
          if (hasPhone) {
            pushGeo(buckets, PM.phone, PG.phone, side * (seatBodyX - 0.29), yF + 0.765 - seatDrop, sz, 0, 0, side * 0.42);
          } else if (hasBag) {
            pushGeo(buckets, PM.bag, PG.bag, side * (seatBodyX - 0.22), yF + 0.705 - seatDrop, sz, 0, 0, side * 0.12);
          }
        }
      }
    }

    // 站姿乘客（缩放横向/纵向站位适配 C 型窄体与 APM 短车厢）
    const dOffsets = doorOffsetsOf(this.line);
    const lScale = L / 22.8;
    const rawStands = isL16 ? l16StandingAnchors() : isSh15
      ? [
          { x: -0.68, z: -6.16 }, { x: 0.68, z: -2.94 }, { x: -0.68, z: 2.94 }, { x: 0.68, z: 6.16 },
          { x: 0.56, z: -7.1 }, { x: -0.54, z: -4.8 }, { x: 0.52, z: -1.6 }, { x: -0.56, z: 1.6 },
          { x: 0.56, z: 4.8 }, { x: -0.52, z: 7.0 }, { x: 0.16, z: -5.4 }, { x: -0.18, z: 0.0 }, { x: 0.18, z: 5.4 }
        ]
      : [
          { x: -0.68 * wScale, z: -6.78 * lScale }, { x: 0.68 * wScale, z: -3.52 * lScale }, { x: -0.68 * wScale, z: 3.52 * lScale }, { x: 0.68 * wScale, z: 6.78 * lScale },
          { x: 0.56 * wScale, z: -9.6 * lScale }, { x: -0.54 * wScale, z: -5.2 * lScale }, { x: 0.52 * wScale, z: -0.4 * lScale }, { x: -0.54 * wScale, z: 0.8 * lScale },
          { x: 0.56 * wScale, z: 5.2 * lScale }, { x: -0.52 * wScale, z: 9.4 * lScale }, { x: 0.18 * wScale, z: -6.1 * lScale }, { x: -0.20 * wScale, z: -2.1 * lScale },
          { x: 0.20 * wScale, z: 2.1 * lScale }, { x: -0.18 * wScale, z: 6.1 * lScale }
        ];
    const standSpots = rawStands.filter((sp, k) => {
      if (sp.z > z1 - 0.8) return false;
      /* CRH3A 通道净宽约 ±0.45 m，站客必须站在通道里，否则会插进模型座椅 */
      if ((isCRH3A || isL3 || isL16) && Math.abs(sp.x) > 0.42) return false;
      // L16锚点已按原门厅及中心扶杆验证，不能再用通用长凳门区筛掉全部站客。
      if (!isL16 && !dOffsets.every(dz => Math.abs(sp.z - dz) > 0.92)) return false;
      /* CRH3A 模型座椅占 z≈2.6~7.2，站客避开该区段 */
      if ((isCRH3A || isL3) && sp.z > 2.2 && sp.z < 7.6) return false;
      const hash = ((carIdx * 7 + k * 11 + 5) % 20) / 20;
      return hash < prof.standRate;
    });
    standSpots.forEach((sp, k) => {
      standing++;
      const s = Math.sign(sp.x) || 1;
      const coat = PM.coats[(carIdx * 3 + k + 2) % PM.coats.length];
      const pants = PM.pants[(carIdx + k) % PM.pants.length];
      const phonePose = (carIdx + k) % 2 === 1;
      pushGeo(buckets, coat, PG.torso, sp.x, yF + 1.09, sp.z);
      pushGeo(buckets, PM.skin, PG.head, sp.x, yF + 1.505, sp.z, 0, 0, phonePose ? s * 0.20 : 0);
      pushGeo(buckets, PM.hair, PG.hair, sp.x, yF + 1.515, sp.z, 0, 0, phonePose ? s * 0.20 : -s * 0.05);
      if (phonePose) {
        // 姿态 B：双手持手机微低头阅读（面向通道中心）
        for (const zs of [-1, 1]) {
          pushGeo(buckets, coat, PG.upperArm, sp.x - s * 0.04, yF + 1.15, sp.z + zs * 0.19, 0, 0, -s * 0.30);
          pushGeo(buckets, coat, PG.foreArm, sp.x - s * 0.16, yF + 1.08, sp.z + zs * 0.11, 0, 0, PI / 2 - s * 0.25);
        }
        pushGeo(buckets, PM.phone, PG.phone, sp.x - s * 0.25, yF + 1.14, sp.z, 0, 0, -s * 0.45);
      } else {
        // 姿态 A：一手自然垂落，另一手于胸肩高度侧伸握持座椅端头竖向立柱（不遮挡头部轮廓）
        pushGeo(buckets, coat, PG.upperArm, sp.x, yF + 1.13, sp.z - 0.20);
        pushGeo(buckets, coat, PG.foreArm, sp.x, yF + 0.92, sp.z - 0.20);
        pushGeo(buckets, coat, PG.upperArm, sp.x + s * 0.08, yF + 1.24, sp.z + 0.16, 0, 0, -s * 0.85);
        pushGeo(buckets, coat, PG.foreArm, sp.x + s * 0.20, yF + 1.32, sp.z + 0.08, 0, 0, -s * 0.35);
      }
      for (const ls of [-1, 1]) {
        pushGeo(buckets, pants, PG.thigh, sp.x, yF + 0.62, sp.z + ls * 0.095);
        pushGeo(buckets, pants, PG.calf, sp.x, yF + 0.28, sp.z + ls * 0.095);
        pushGeo(buckets, PM.shoes, PG.shoe, sp.x - s * 0.03, yF + 0.055, sp.z + ls * 0.095);
      }
      if ((carIdx + k) % 2 === 0) {
        pushGeo(buckets, PM.bag, PG.bag, sp.x - s * 0.18, yF + 1.10, sp.z);
      }
    });

    flushGeoBuckets(paxGroup, buckets);
    return { seatSpots, count: { seated, standing, total: seated + standing }, paxGroup };
  }
  refreshCarPassengers(opts) {
    if (this._liteInterior) return;
    this.cars.forEach((car, i) => {
      if (!car || !car.group) return;
      if (typeof G !== 'undefined' && G.walk?.inTrain?.trainRef === this && G.walk.inTrain.carIdx === i && G.walk.inTrain.seated) {
        return; // 玩家正在本车厢就座时不动本节乘客，防穿模
      }
      if (car.paxGroup) {
        car.paxGroup.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
        car.paxGroup.removeFromParent();
      }
      const pax = this.buildCarPassengers(car.group, i === 0, i, opts);
      car.seatSpots = pax.seatSpots;
      car.passengerCount = pax.count;
      car.paxGroup = pax.paxGroup;
    });
  }
  updateRainDrops(dt, tw, rainAmt) {
    if (!this.rainDropCtx) return;
    this._rainAcc = (this._rainAcc || 0) + dt;
    if (this._rainAcc < 1 / 24) return;
    const step = this._rainAcc;
    this._rainAcc = 0;
    const ctx = this.rainDropCtx, W = 256, H = 128;
    ctx.clearRect(0, 0, W, H);
    // 雨刷扫过的竖直区域清除水珠
    for (const wp of (this.wipers || [])) {
      const angle = wp.base + Math.sin(tw * 3.1) * wp.sign * 0.62;
      const cx = W * (wp.base < 0 ? 0.75 : 0.25);
      const tipX = cx + Math.sin(angle) * W * 0.30;
      for (const d of this.rainDrops) {
        if (Math.abs(d.x - tipX) < 14 && d.y > 4) {
          d.y = -4; d.x = Math.random() * W;
          d.r = 0.55 + Math.random() * 0.95;
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const d of this.rainDrops) {
      d.y += (12 + d.r * 7) * step * d.v;
      d.x += d.drift * step;
      if (d.x < 0) d.x += W; else if (d.x > W) d.x -= W;
      if (d.y > H + 6) {
        d.y = -4; d.x = Math.random() * W;
        d.r = 0.55 + Math.random() * 0.95;
      }
      const rx = Math.max(0.45, Math.min(1.15, d.r * 0.65));
      const ry = rx * 1.9;
      const trailLen = 10 + rx * 11;
      const trail = ctx.createLinearGradient(d.x, d.y - trailLen, d.x, d.y + 1);
      trail.addColorStop(0, 'rgba(185,220,242,0)');
      trail.addColorStop(0.7, `rgba(185,220,242,${0.14 * rainAmt})`);
      trail.addColorStop(1, `rgba(215,240,255,${0.32 * rainAmt})`);
      ctx.strokeStyle = trail; ctx.lineWidth = Math.max(0.5, rx * 0.85);
      ctx.beginPath(); ctx.moveTo(d.x, d.y - trailLen); ctx.lineTo(d.x, d.y); ctx.stroke();
      ctx.fillStyle = `rgba(210,238,255,${0.34 * rainAmt})`;
      ctx.beginPath(); ctx.ellipse(d.x, d.y, rx, ry, 0, 0, TAU); ctx.fill();
    }
    this.rainDropTex.needsUpdate = true;
  }
  buildSimpleInterior(g) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x242a2e, roughness: 0.92, metalness: 0.02 });
    const inner = new THREE.Mesh(new THREE.BoxGeometry(2.82, 2.45, CAR_LEN - 0.5), mat);
    inner.position.set(0, 2.28, 0);
    g.add(inner);
  }
  setLever(v) {
    if (this.leverPivot) {
      this.leverPivot.rotation.x = lerp(-0.5, 0.5, (v + 1) / 2);
    }
  }
  update(s, v, dt) {
    if (this._useL16) {
      this._l16Motion = { s, v };
      l16TickDisplays(this, dt);
      l16TickDestination(this, dt);
    }
    if (this._crh3aDisplays) crh3aTickDisplays(this, dt);
    // 雨刷与挡风玻璃雨滴（隧道内关闭；无雨刷与雨滴层的 AI 车跳过路线采样）
    if (this.wipers || this.noseWipers || this.rainDropPlane) {
      const fUnder = typeof this.route.frameAtInto === 'function' ? this.route.frameAtInto(s, _tPoseOut) : this.route.frameAt(s);
      const underground = fUnder.pos.y < -2;
      const wcfg = (typeof WEATHER !== 'undefined' && typeof weatherNow !== 'undefined') ? (WEATHER[weatherNow] || WEATHER.clear) : null;
      const rainAmt = (!underground && wcfg) ? wcfg.rain : 0;
      const tw = performance.now() * 0.001;
      const wSpeed = this._wiperMode === 2 ? 5.8 : this._wiperMode === 1 ? 2.6 : (rainAmt > 0 ? 3.1 : 0);
      if (this.wipers) {
        for (const wp of this.wipers) {
          const sweep = wSpeed > 0 ? 0.5 * (1 - Math.cos(tw * wSpeed)) * 1.15 : 0;
          wp.pivot.rotation.z = wp.base + sweep * wp.sign;
        }
        if (this.rainGlass) {
          const on = rainAmt > 0;
          if (this.rainGlass.visible !== on) this.rainGlass.visible = on;
          if (on) {
            this.rainGlass.material.opacity = rainAmt * 0.62;
            if (this.rainTex) {
              this.rainTex.offset.y = (this.rainTex.offset.y - dt * 0.06) % 1;
              this.rainTex.offset.x = (this.rainTex.offset.x + dt * 0.004) % 1;
            }
          }
        }
      }
      if (this.noseWipers) {
        this.noseWipers.forEach((mesh, i) => {
          const base = i ? 1.50 : -1.50;
          const sign = i ? -1 : 1;
          const sweep = rainAmt > 0 ? 0.5 * (1 - Math.cos(tw * 2.7 + i * PI)) * 1.0 : 0;
          mesh.rotation.z = base + sweep * sign;
        });
      }
      if (this.rainDropPlane) {
        const on = rainAmt > 0;
        if (this.rainDropPlane.visible !== on) this.rainDropPlane.visible = on;
        if (on) this.updateRainDrops(dt, tw, rainAmt);
      }
    }
    let curAcc = 0;
    if (dt > 0) {
      const acc = (v - this._lastV) / dt;
      curAcc = acc;
      this._lastV = v;
      /* 有真实车链时不再用正弦近似；偏移由 BodyChain 解出 */
      if (!this.chain) {
        for (let i = 1; i < this.carCount; i++) {
          const target = clamp(acc * 0.025 * i, -0.08, 0.08);
          this.carLag[i] += (target - this.carLag[i]) * Math.min(1, dt * 5);
        }
      }
    } else {
      this._lastV = v;
    }
    if (this.discMat && dt > 0) {
      const heatIn = (curAcc < -0.25 && Math.abs(v) > 0.6) ? clamp((-curAcc * Math.abs(v)) / 14, 0, 1.5) : 0;
      this._brakeHeat = clamp((this._brakeHeat || 0) + (heatIn * 0.55 - 0.14 * (this._brakeHeat || 0)) * dt, 0, 1);
      this.discMat.emissiveIntensity = +(this._brakeHeat * 1.45).toFixed(4);
    }
    const offs = this.chainOffsets;
    const dir = this.dir;
    if (Math.abs(v) < 0.01 && this.doorT > 0.01 && !offs) {
      this.carLag.fill(0);
    }
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W, pitch: CAR_PITCH };
    const carLen = sp.carLen || CAR_LEN;
    const halfLen = carLen * 0.5;
    const pitch = sp.pitch || CAR_PITCH;
    const bHalf = this.bogieHalf || BOGIE_HALF;
    const nCars = this.cars.length;
    const useSiding = !!(this.usesPassingLoop && !(this.route && this.route.def && this.route.def.stopPlan));
    const hasCurv = !!(this.isPlayer && this._bogies && typeof this.route?.curvatureAt === 'function');
    const dive = hasCurv ? clamp((curAcc || 0) * 0.004, -0.014, 0.014) : 0;
    const xoRef = (this.route && this.route.xo) || null;
    const xoLen = xoRef ? xoRef.length : 0;
    const lagSrc = offs || this.carLag;
    const pc = this._poseCache;
    let poseSame = !!(pc && pc.s === s && pc.dir === dir && pc.lat === this.lateral &&
      pc.useSiding === useSiding && pc.carLen === carLen && pc.pitch === pitch &&
      pc.bHalf === bHalf && pc.nCars === nCars && pc.dive === dive &&
      pc.xoRef === xoRef && pc.xoLen === xoLen && pc.lags.length === nCars);
    if (poseSame) {
      for (let i = 0; i < nCars; i++) {
        if ((lagSrc[i] || 0) !== pc.lags[i]) { poseSame = false; break; }
      }
    }
    if (poseSame) {
      for (let i = 0; i < nCars; i++) {
        this.cars[i].group.updateWorldMatrix(true, false);
      }
    } else {
      let prevLag = offs && offs[0] != null ? offs[0] : (this.carLag[0] || 0);
      let cs = dir > 0 ? s - halfLen - prevLag : s + halfLen + prevLag;
      let prevCs = cs;
      for (let i = 0; i < nCars; i++) {
        const lag = offs && offs[i] != null ? offs[i] : (this.carLag[i] || 0);
        if (i > 0) {
          /* 用三维车厢中心距守恒替代纯中心线弧长叠加，消除外轨弯道处车间距被几何拉断的问题 */
          const targetDist = Math.max(carLen - 0.12, pitch + (lag - prevLag));
          cs = prevCs - dir * targetDist;
          let prevStepCs = cs, prevStepD = 0;
          for (let it = 0; it < 6; it++) {
            trainBogiePose(this.route, cs, this.lateral, dir, _tPos, _tRight, _tUp, _tTan, useSiding, bHalf);
            const d = _tPrevPos.distanceTo(_tPos);
            const err = targetDist - d;
            if (Math.abs(err) < 0.002 || d < 0.1) break;
            let step;
            if (it > 0 && Math.abs((prevStepCs - cs) * dir) > 0.01 && Math.abs(d - prevStepD) > 0.005) {
              const slope = clamp((d - prevStepD) / ((prevStepCs - cs) * dir), 0.35, 3.0);
              step = dir * clamp(err / slope, -6, 6);
            } else {
              step = dir * clamp(err * 0.85, -6, 6);
            }
            prevStepCs = cs;
            prevStepD = d;
            cs -= step;
          }
          prevCs = cs;
          prevLag = lag;
        }
        trainBogiePose(this.route, cs, this.lateral, dir, _tPos, _tRight, _tUp, _tTan, useSiding, bHalf);
        const car = this.cars[i];
        car.group.position.copy(_tPos);
        _tMat.makeBasis(_tRight, _tUp, _tTan);
        car.group.quaternion.setFromRotationMatrix(_tMat);
        /* Keep the car/ancestor pose current for cameras and boarding queries.
           The renderer updates descendants once before drawing; recursing here
           would update every seat, wheel and door a second time each frame. */
        car.group.updateWorldMatrix(true, false);
        if (hasCurv) {
          const kF = this.route.curvatureAt(cs + dir * bHalf);
          const kR = this.route.curvatureAt(cs - dir * bHalf);
          for (let bi = i * 2; bi < i * 2 + 2 && bi < this._bogies.length; bi++) {
            const bg = this._bogies[bi];
            if (!bg || bg.carIdx !== i) continue;
            const kLoc = bg.offsetZ >= 0 ? kF : kR;
            bg.group.rotation.y = clamp(dir * kLoc * bg.offsetZ * 0.5, -0.09, 0.09);
            bg.group.rotation.x = dive;
          }
        }
        _tPrevPos.copy(_tPos);
      }
      const lags = new Array(nCars);
      for (let i = 0; i < nCars; i++) lags[i] = lagSrc[i] || 0;
      this._poseCache = { s, dir, lat: this.lateral, useSiding, carLen, pitch, bHalf, nCars, dive, xoRef, xoLen, lags };
    }
    if (this.bellowGeo) {
      if (this.group && !this.group.visible) {
        if (!poseSame) this._bellowDirty = true;
      } else if (!poseSame || this._bellowDirty) {
        this.updateBellowBridge();
        this._bellowDirty = false;
      }
    }
    if (v !== 0 && dt !== 0) {
      const dw = v * dt / 0.43;
      for (const w of this.wheels) w.rotation.x -= dw;
    }
  }
  /* 建立全列动态铰接风挡网格（单次 DrawCall 连续缝合相邻车厢端墙风挡） */
  buildBellowBridge() {
    const nj = Math.max(0, this.cars.length - 1);
    if (!nj) return;
    const RINGS = 5, PTS = 6;
    const pos = new Float32Array(nj * RINGS * PTS * 3);
    const idx = [];
    for (let j = 0; j < nj; j++) {
      const base = j * RINGS * PTS;
      for (let k = 0; k < RINGS - 1; k++) {
        const r0 = base + k * PTS, r1 = r0 + PTS;
        for (let m = 0; m < PTS; m++) {
          const m2 = (m + 1) % PTS;
          idx.push(r0 + m, r0 + m2, r1 + m2, r0 + m, r1 + m2, r1 + m);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = sharedMat('train_bellow_bridge', () => new THREE.MeshStandardMaterial({
      color: 0x262c30, roughness: 0.86, metalness: 0.06, side: THREE.DoubleSide
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.bellowGeo = geo;
    this.bellowMesh = mesh;
    this.group.add(mesh);
  }
  /* 按两端车厢实时位姿更新柔性风挡折棚顶点，保持弯道 G1 光滑衔接与手风琴褶皱 */
  updateBellowBridge() {
    if (!this.bellowGeo || this.cars.length < 2) return;
    const posAttr = this.bellowGeo.getAttribute('position');
    const arr = posAttr.array;
    const sp = this.spec || { carLen: CAR_LEN, carW: CAR_W };
    const endOff = (sp.carLen || CAR_LEN) * 0.5 - 0.08;
    const bwScale = Math.min(1.0, (sp.carW || CAR_W) / 3.0);
    const RINGS = 5, PTS = 6;
    const midY = 2.28;
    let wi = 0;
    for (let j = 0; j < this.cars.length - 1; j++) {
      const ca = this.cars[j].group, cb = this.cars[j + 1].group;
      _bMA.makeRotationFromQuaternion(ca.quaternion).extractBasis(_bRA, _bUA, _bTA);
      _bMB.makeRotationFromQuaternion(cb.quaternion).extractBasis(_bRB, _bUB, _bTB);
      _bC0.copy(ca.position).addScaledVector(_bTA, -endOff);
      _bC1.copy(cb.position).addScaledVector(_bTB, endOff);
      const gap = clamp(_bC0.distanceTo(_bC1), 0.1, 6.0);
      _bD0.copy(_bTA).multiplyScalar(-gap);
      _bD1.copy(_bTB).multiplyScalar(-gap);
      for (let k = 0; k < RINGS; k++) {
        const t = k / (RINGS - 1);
        const t2 = t * t, t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;
        _bCtr.set(0, 0, 0)
          .addScaledVector(_bC0, h00).addScaledVector(_bD0, h10)
          .addScaledVector(_bC1, h01).addScaledVector(_bD1, h11);
        _bRk.lerpVectors(_bRA, _bRB, t).normalize();
        _bUk.lerpVectors(_bUA, _bUB, t).normalize();
        const rib = (k === 1 || k === 3) ? 1.036 : (k === 2 ? 0.985 : 1.0);
        const sy = 1 + (rib - 1) * 0.55;
        for (let m = 0; m < PTS; m++) {
          const px = BELLOW_PROF[m * 2] * rib * bwScale;
          const py = midY + (BELLOW_PROF[m * 2 + 1] - midY) * sy;
          arr[wi++] = _bCtr.x + _bRk.x * px + _bUk.x * py;
          arr[wi++] = _bCtr.y + _bRk.y * px + _bUk.y * py;
          arr[wi++] = _bCtr.z + _bRk.z * px + _bUk.z * py;
        }
      }
    }
    posAttr.needsUpdate = true;
    this.bellowGeo.computeVertexNormals();
  }
  getCabWorld() {
    const car = this.cars[0];
    const p = car.group.localToWorld(this.eyePos.clone());
    return p;
  }
}
const BOGIE_HALF = 7.4;
const BELLOW_PROF = [-0.88, 1.08, -0.88, 3.24, -0.64, 3.49, 0.64, 3.49, 0.88, 3.24, 0.88, 1.08];
const _tPos = new THREE.Vector3(), _tPrevPos = new THREE.Vector3(), _tFPos = new THREE.Vector3(), _tRPos = new THREE.Vector3();
const _tRight = new THREE.Vector3(), _tUp = new THREE.Vector3(), _tTan = new THREE.Vector3(), _tMat = new THREE.Matrix4();
const _bMA = new THREE.Matrix4(), _bMB = new THREE.Matrix4();
const _bRA = new THREE.Vector3(), _bUA = new THREE.Vector3(), _bTA = new THREE.Vector3();
const _bRB = new THREE.Vector3(), _bUB = new THREE.Vector3(), _bTB = new THREE.Vector3();
const _bC0 = new THREE.Vector3(), _bC1 = new THREE.Vector3(), _bD0 = new THREE.Vector3(), _bD1 = new THREE.Vector3();
const _bCtr = new THREE.Vector3(), _bRk = new THREE.Vector3(), _bUk = new THREE.Vector3();
const _tPoseOut = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), cant: 0 };
function trainSamplePose(route, s, lat, outPos, outTan, useSiding = false) {
  const len = route.length || 0;
  let cs = s, extra = 0;
  if (s < 0 && len > 0) { cs = 0; extra = s; }
  else if (len > 0 && s > len) { cs = len; extra = s - len; }
  if (typeof route.poseAtInto === 'function') {
    const f = route.poseAtInto(cs, lat, useSiding, _tPoseOut, false);
    outPos.copy(f.pos);
    if (extra !== 0) outPos.addScaledVector(f.tan, extra);
    if (outTan) outTan.copy(f.tan);
    return;
  }
  if (typeof route.poseAt !== 'function' && typeof route.frameAtInto === 'function') {
    const f = route.frameAtInto(cs, _tPoseOut);
    outPos.copy(f.pos).addScaledVector(f.right, lat);
    if (extra !== 0) outPos.addScaledVector(f.tan, extra);
    if (outTan) outTan.copy(f.tan);
    return;
  }
  const usePose = typeof route.poseAt === 'function';
  const f = usePose ? route.poseAt(cs, lat, useSiding) : route.frameAt(cs);
  outPos.copy(f.pos);
  if (!usePose) outPos.addScaledVector(f.right, lat);
  if (extra !== 0) outPos.addScaledVector(f.tan, extra);
  if (outTan) outTan.copy(f.tan);
}
function trainBogiePose(route, cs, lat, dir, outPos, outRight, outUp, outTan, useSiding = false, bogieHalf = BOGIE_HALF) {
  trainSamplePose(route, cs + dir * bogieHalf, lat, _tFPos, outTan, useSiding);
  trainSamplePose(route, cs - dir * bogieHalf, lat, _tRPos, null, useSiding);
  outPos.addVectors(_tFPos, _tRPos).multiplyScalar(0.5);
  outTan.subVectors(_tFPos, _tRPos);
  if (outTan.lengthSq() > 1e-6) outTan.normalize();
  else if (dir < 0) outTan.negate();
  outRight.crossVectors(WORLD_UP, outTan);
  if (outRight.lengthSq() < 1e-6) outRight.set(1, 0, 0);
  else outRight.normalize();
  outUp.crossVectors(outTan, outRight).normalize();
  if (typeof route.cantAt === 'function') {
    const rawCant = route.cantAt(cs);
    if (Math.abs(rawCant) > 1e-5) {
      const cEff = dir < 0 ? -rawCant : rawCant;
      const cc = Math.cos(cEff), ss = Math.sin(cEff);
      const rx = outRight.x, ry = outRight.y, rz = outRight.z;
      const ux = outUp.x, uy = outUp.y, uz = outUp.z;
      outRight.set(rx * cc - ux * ss, ry * cc - uy * ss, rz * cc - uz * ss).normalize();
      outUp.set(ux * cc + rx * ss, uy * cc + ry * ss, uz * cc + rz * ss).normalize();
    }
  }
}

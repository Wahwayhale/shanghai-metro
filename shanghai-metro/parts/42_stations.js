/* ================================================================
   世界构建 B：车站（站台 / 屏蔽门 / 导向 / 乘客）
   ================================================================ */
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

function pbox(parent, w, h, d, mat, x, y, z, cast = false) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d); m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = false;
  parent.add(m);
  return m;
}
function pplane(parent, w, h, mat, x, y, z, ry = 0, rx = 0) {
  const m = new THREE.Mesh(UNIT_PLANE, mat);
  m.scale.set(w, h, 1); m.position.set(x, y, z);
  m.rotation.set(rx, ry, 0);
  parent.add(m);
  return m;
}
/* 共享造型几何（31_shapes.js）的放置辅助：与 pbox 同签名语义，但不参与 UNIT_BOX 合并，
   因此可用于需要运行期独立驱动的构件（如轿厢与轿门）。 */
function pmesh(parent, geo, mat, x, y, z, cast = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = false;
  parent.add(m);
  return m;
}

/* 灯具实体外形：不发光罩体 + 金属边框。
   所有灯具共用两个 InstancedMesh（罩体 1 个/灯、边框 4 条/灯），
   几何复用 UNIT_BOX，不新增 PointLight，也不逐灯增加 draw call。 */
function addLampHousings(group, spots, dummy) {
  const n = spots.length;
  if (!n) return;
  const shells = new THREE.InstancedMesh(UNIT_BOX, MAT.lampShade, n);
  const trims = new THREE.InstancedMesh(UNIT_BOX, MAT.lampTrim, n * 4);
  spots.forEach((sp, i) => {
    const h = sp.sy + 0.10, w = sp.sx + 0.20, l = sp.sz + 0.26;
    const y = sp.y + h / 2 + 0.015;
    dummy.position.set(sp.x, y, sp.z);
    dummy.scale.set(w, h, l);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    shells.setMatrixAt(i, dummy.matrix);
    /* 四条金属边框：两条长边 + 两端 */
    const fr = [
      [sp.x - w / 2 + 0.03, y, sp.z, 0.06, h + 0.03, l],
      [sp.x + w / 2 - 0.03, y, sp.z, 0.06, h + 0.03, l],
      [sp.x, y, sp.z - l / 2 + 0.03, w, h + 0.03, 0.06],
      [sp.x, y, sp.z + l / 2 - 0.03, w, h + 0.03, 0.06]
    ];
    for (let k = 0; k < 4; k++) {
      const f = fr[k];
      dummy.position.set(f[0], f[1], f[2]);
      dummy.scale.set(f[3], f[4], f[5]);
      dummy.updateMatrix();
      trims.setMatrixAt(i * 4 + k, dummy.matrix);
    }
  });
  shells.instanceMatrix.needsUpdate = true; shells.frustumCulled = true; shells.computeBoundingSphere();
  trims.instanceMatrix.needsUpdate = true; trims.frustumCulled = true; trims.computeBoundingSphere();
  group.add(shells, trims);
}

function texStopBoard() {
  if (TEX_CACHE.has('stopboard')) return TEX_CACHE.get('stopboard');
  const [c, x] = cv2d(256, 256);
  x.fillStyle = '#f2f4f2'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#1d7a44'; x.fillRect(0, 0, 256, 62);
  x.fillStyle = '#fff'; x.font = '700 30px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText('停 车 标', 128, 43);
  x.strokeStyle = '#1d7a44'; x.lineWidth = 12;
  x.beginPath(); x.moveTo(128, 78); x.lineTo(128, 190); x.stroke();
  x.lineWidth = 8; x.beginPath(); x.moveTo(90, 160); x.lineTo(128, 200); x.lineTo(166, 160); x.stroke();
  x.fillStyle = '#3b4448'; x.font = '600 20px "Segoe UI",sans-serif';
  x.fillText('STOP MARK', 128, 232);
  const t = toTex(c);
  TEX_CACHE.set('stopboard', t);
  return t;
}
function texExitSign() {
  if (TEX_CACHE.has('exitsign')) return TEX_CACHE.get('exitsign');
  const [c, x] = cv2d(256, 96);
  x.fillStyle = '#0e6b3a'; x.fillRect(0, 0, 256, 96);
  x.fillStyle = '#eafff2'; x.font = '700 34px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText('出 口', 128, 45);
  x.font = '600 18px "Segoe UI",sans-serif'; x.fillText('EXIT', 128, 74);
  const t = toTex(c);
  TEX_CACHE.set('exitsign', t);
  return t;
}

/* ---------------- 乘客服务设施与导向 ---------------- */
function texFacilitySign(kind) {
  const cacheKey = `facility-sign-${kind}`;
  if (TEX_CACHE.has(cacheKey)) return TEX_CACHE.get(cacheKey);
  const emergency = kind === 'emergency';
  const width = emergency ? 256 : 768, height = emergency ? 256 : 144;
  const [c, x] = cv2d(width, height);
  x.fillStyle = emergency ? '#a91f28' : '#075c3b';
  x.fillRect(0, 0, width, height);
  x.fillStyle = emergency ? '#f7f4e9' : '#cde9d9';
  x.fillRect(0, 0, width, emergency ? 10 : 7);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  if (emergency) {
    x.fillStyle = '#fff';
    x.fillRect(105, 30, 46, 92);
    x.fillRect(82, 53, 92, 46);
    x.font = '700 34px "Microsoft YaHei",sans-serif';
    x.fillText('应急设备', 128, 166);
    x.font = '600 19px "Segoe UI",sans-serif';
    x.fillText('EMERGENCY', 128, 199);
    x.font = '500 15px "Microsoft YaHei",sans-serif';
    x.fillText('火灾报警 · 灭火器材', 128, 228);
  } else {
    const content = {
      gate: {
        title: '进站 ENTRY ↑   出站 EXIT',
        sub: '标准通道 0.55 m    无障碍宽通道 0.90 m'
      },
      service: {
        title: '客服中心',
        sub: 'CUSTOMER SERVICE · 票务处理'
      },
      wayfinding: {
        title: '↑ 出口 EXIT      无障碍电梯 ♿ ↑',
        sub: 'CONCOURSE · ACCESSIBLE LIFT'
      }
    }[kind];
    x.fillStyle = '#f4fff8';
    x.font = `700 ${kind === 'service' ? 52 : 40}px "Microsoft YaHei",sans-serif`;
    x.fillText(content.title, width / 2, 70);
    x.fillStyle = '#d5eee1';
    x.font = '500 24px "Microsoft YaHei","Segoe UI",sans-serif';
    x.fillText(content.sub, width / 2, 115);
  }
  const texture = toTex(c);
  TEX_CACHE.set(cacheKey, texture);
  return texture;
}

function facilitySignMaterial(kind, emissiveIntensity = 0.30) {
  return sharedMat(`fac_sign_${kind}_${emissiveIntensity}`, () => {
    const texture = texFacilitySign(kind);
    return new THREE.MeshStandardMaterial({
      map: texture, roughness: 0.44, metalness: 0.05,
      emissive: 0xffffff, emissiveMap: texture, emissiveIntensity
    });
  });
}

function addFacilityInstances(parent, geometry, material, placements) {
  if (!placements.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const dummy = new THREE.Object3D();
  placements.forEach((placement, index) => {
    dummy.position.set(placement.x, placement.y, placement.z);
    dummy.scale.set(
      placement.scaleX ?? 1,
      placement.scaleY ?? 1,
      placement.scaleZ ?? 1
    );
    dummy.rotation.set(
      placement.rotationX ?? 0,
      placement.rotationY ?? 0,
      placement.rotationZ ?? 0
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

function addConcourseFacilities(group, hallY) {
  const floorY = hallY + 0.075;
  const bankX = -5.25, serviceX = 5.55;
  const cabinetW = 0.26, cabinetD = 1.46, cabinetH = 1.0;
  const channelWidths = [0.55, 0.55, 0.55, 0.55, 0.90];
  const bankWidth = channelWidths.reduce((sum, width) => sum + width, 0)
    + cabinetW * (channelWidths.length + 1);
  const cabinetPlacements = [], cabinetBasePlacements = [], wingPlacements = [];
  const readerPlacements = [], indicatorPlacements = [];
  const gateHousingPlacements = [], gateFacePlacements = [];
  const counterPlacements = [], countertopPlacements = [], glassPlacements = [];
  const serviceHousingPlacements = [], serviceFacePlacements = [];

  for (const bankZ of [-47, 47]) {
    let cursor = -bankWidth / 2;
    for (let index = 0; index <= channelWidths.length; index++) {
      const cabinetX = bankX + cursor + cabinetW / 2;
      cabinetPlacements.push({ x: cabinetX, y: floorY + 0.54, z: bankZ });
      cabinetBasePlacements.push({ x: cabinetX, y: floorY + 0.04, z: bankZ });
      readerPlacements.push({ x: cabinetX, y: floorY + 1.052, z: bankZ + 0.39 });
      indicatorPlacements.push({ x: cabinetX, y: floorY + 1.055, z: bankZ - 0.39 });
      cursor += cabinetW;
      if (index === channelWidths.length) continue;
      const channelWidth = channelWidths[index];
      const channelCenter = cursor + channelWidth / 2;
      const leafWidth = channelWidth * 0.44;
      for (const side of [-1, 1]) {
        wingPlacements.push({
          x: bankX + channelCenter + side * (channelWidth - leafWidth) / 2,
          y: floorY + 0.59, z: bankZ + 0.16, scaleX: leafWidth
        });
      }
      cursor += channelWidth;
    }

    gateHousingPlacements.push({ x: bankX, y: floorY + 2.28, z: bankZ });
    serviceHousingPlacements.push({ x: serviceX, y: floorY + 2.28, z: bankZ });
    counterPlacements.push({ x: serviceX, y: floorY + 0.48, z: bankZ });
    countertopPlacements.push({ x: serviceX, y: floorY + 0.97, z: bankZ });
    for (const facing of [0, PI]) {
      const faceOffset = facing === 0 ? 0.066 : -0.066;
      gateFacePlacements.push({
        x: bankX, y: floorY + 2.28, z: bankZ + faceOffset,
        scaleX: bankWidth + 0.18, scaleY: 0.50, rotationY: facing
      });
      serviceFacePlacements.push({
        x: serviceX, y: floorY + 2.28, z: bankZ + faceOffset,
        scaleX: 3.22, scaleY: 0.50, rotationY: facing
      });
    }
    for (const side of [-1, 1]) {
      pbox(group, 0.06, 2.28, 0.06, MAT.darkMetal,
        bankX + side * (bankWidth / 2 - 0.10), floorY + 1.14, bankZ);
      pbox(group, 0.06, 2.28, 0.06, MAT.darkMetal,
        serviceX + side * 1.46, floorY + 1.14, bankZ);
      glassPlacements.push({
        x: serviceX + side * 1.01, y: floorY + 1.37, z: bankZ + 0.32,
        scaleX: 0.86, scaleY: 0.72, scaleZ: 0.045
      });
    }
    glassPlacements.push({
      x: serviceX, y: floorY + 1.61, z: bankZ + 0.32,
      scaleX: 1.14, scaleY: 0.24, scaleZ: 0.045
    });
    for (const offset of [-1.46, -0.58, 0.58, 1.46]) {
      pbox(group, 0.045, 0.80, 0.055, MAT.metal,
        serviceX + offset, floorY + 1.37, bankZ + 0.32);
    }
    pbox(group, 3.0, 0.05, 0.06, MAT.metal, serviceX, floorY + 1.77, bankZ + 0.32);
    pbox(group, 2.55, 0.12, 0.035, MAT.metal, serviceX, floorY + 0.55, bankZ - 0.666);
  }

  const indicatorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.12, 1.15, 0.42), toneMapped: false
  });
  addFacilityInstances(group, RBOX(cabinetW, cabinetH, cabinetD, 0.055), MAT.metal, cabinetPlacements);
  addFacilityInstances(group, RBOX(0.30, 0.08, 1.50, 0.025), MAT.darkMetal, cabinetBasePlacements);
  addFacilityInstances(group, RBOX(1, 0.72, 0.045, 0.018), MAT.psdGlass, wingPlacements);
  addFacilityInstances(group, RBOX(0.18, 0.028, 0.27, 0.012), MAT.darkMetal, readerPlacements);
  addFacilityInstances(group, RBOX(0.12, 0.032, 0.22, 0.012), indicatorMat, indicatorPlacements);
  addFacilityInstances(group, RBOX(bankWidth + 0.36, 0.62, 0.12, 0.05), MAT.darkMetal, gateHousingPlacements);
  addFacilityInstances(group, UNIT_PLANE, facilitySignMaterial('gate'), gateFacePlacements);

  addFacilityInstances(group, RBOX(3.10, 0.92, 1.30, 0.15), MAT.white, counterPlacements);
  addFacilityInstances(group, RBOX(3.28, 0.10, 1.42, 0.04), MAT.metal, countertopPlacements);
  addFacilityInstances(group, RBOX(1, 1, 1, 0), MAT.psdGlass, glassPlacements);
  addFacilityInstances(group, RBOX(3.40, 0.62, 0.12, 0.05), MAT.darkMetal, serviceHousingPlacements);
  addFacilityInstances(group, UNIT_PLANE, facilitySignMaterial('service'), serviceFacePlacements);
}

function addPlatformDetails(group, pt, H, underground, opts = {}) {
  const outer = !!opts.outerPlat;
  const platHalfW = opts.platHalfW || PLAT_HALF;
  const outerCx = opts.outerCx || 9.32;
  const seamPlacements = [];
  const seamY = pt + 0.003;
  const platXs = outer ? [-outerCx, outerCx] : [0];
  const crossSeamW = outer ? 2.6 : Math.max(2.2, (platHalfW - 1.15) * 2);
  for (const cx of platXs) {
    for (let seamIndex = -28; seamIndex <= 28; seamIndex++) {
      seamPlacements.push({
        x: cx, y: seamY, z: seamIndex * 2.4,
        scaleX: crossSeamW, scaleY: 0.006, scaleZ: 0.018
      });
    }
    const longXs = outer ? [cx - 0.7, cx, cx + 0.7] : [-1.4, 0, 1.4];
    for (const seamX of longXs) {
      seamPlacements.push({
        x: seamX, y: seamY, z: 0,
        scaleX: 0.018, scaleY: 0.006, scaleZ: 136
      });
    }
  }
  addFacilityInstances(group, RBOX(1, 1, 1, 0), MAT.concreteDark, seamPlacements);

  const emergencyMat = sharedMat('plat_emergency', () => new THREE.MeshStandardMaterial({
    color: 0xb3262d, roughness: 0.38, metalness: 0.28,
    emissive: 0x260304, emissiveIntensity: 0.16
  }));
  const emergencyBodyPlacements = [], emergencyFacePlacements = [];
  const emX = Math.min(2.75, platHalfW - 1.15);
  const emSpots = outer
    ? [{ x: -outerCx, z: -20 }, { x: outerCx, z: 20 }]
    : [{ x: emX, z: -20 }, { x: -emX, z: 20 }];
  for (const placement of emSpots) {
    const inward = -Math.sign(placement.x);
    emergencyBodyPlacements.push({ x: placement.x, y: pt + 0.53, z: placement.z });
    emergencyFacePlacements.push({
      x: placement.x + inward * 0.156, y: pt + 0.55, z: placement.z,
      scaleX: 0.60, scaleY: 0.82,
      rotationY: inward > 0 ? PI / 2 : -PI / 2
    });
    pbox(group, 0.34, 0.08, 0.76, MAT.darkMetal, placement.x, pt + 0.04, placement.z);
    pbox(group, 0.035, 0.18, 0.045, MAT.metal,
      placement.x + inward * 0.175, pt + 0.46, placement.z + 0.23);
  }
  addFacilityInstances(group, RBOX(0.30, 1.02, 0.72, 0.05), emergencyMat, emergencyBodyPlacements);
  addFacilityInstances(group, UNIT_PLANE, facilitySignMaterial('emergency', 0.20), emergencyFacePlacements);

  const signY = underground ? 4.05 : 3.92;
  const wayfindingHousingPlacements = [], wayfindingFacePlacements = [];
  for (const cx of platXs) {
    const signW = outer ? 3.1 : 4.28;
    const rodHalf = outer ? 1.15 : 1.72;
    for (const signZ of [-36, 36]) {
      wayfindingHousingPlacements.push({ x: cx, y: signY, z: signZ, scaleX: outer ? 0.72 : 1 });
      for (const facing of [0, PI]) {
        wayfindingFacePlacements.push({
          x: cx, y: signY, z: signZ + (facing === 0 ? 0.076 : -0.076),
          scaleX: signW, scaleY: 0.54, rotationY: facing
        });
      }
      const rodH = H - signY;
      for (const rodX of [-rodHalf, rodHalf]) {
        pbox(group, 0.05, rodH, 0.05, MAT.darkMetal, cx + rodX, signY + rodH / 2, signZ);
      }
    }
  }
  addFacilityInstances(group, RBOX(4.46, 0.68, 0.14, 0.05), MAT.darkMetal, wayfindingHousingPlacements);
  addFacilityInstances(group, UNIT_PLANE, facilitySignMaterial('wayfinding'), wayfindingFacePlacements);
}

/* ---------------- 屏蔽门 ---------------- */
class PSDGroup {
  constructor(parent, x, openings, height, opts = {}) {
    this.x = x;
    this.height = height;
    this.baseY = opts.baseY ?? 0;
    this.openings = openings;
    this.leaves = [];
    this.t = -1;
    const glass = MAT.psdGlass;
    const frameMat = MAT.darkMetal;
    const y0 = this.baseY;
    const zMin = opts.zMin ?? -70, zMax = opts.zMax ?? 70;
    const full = height > 1.6;
    const inward = opts.inward ?? (x > 0 ? -1 : 1);
    const stLine = opts.line || (typeof line !== 'undefined' ? line : { id: '1', name: '1号线', color: '#E4002B' });
    const stObj = opts.station || null;
    const dirTo = opts.dirTo || '';
    const ceilY = opts.ceilY || (y0 + height + 1.35);
    const headH0 = opts.headH ?? 1.28;
    this.openDist = opts.openDist ?? 0.72;

    // 固定玻璃板
    const segs = [];
    let cur = zMin;
    const halfOpen = opts.halfOpen ?? 0.86;
    const sorted = openings.slice().sort((a, b) => a - b);
    for (const o of sorted) {
      const a = o - halfOpen, b = o + halfOpen;
      if (a - cur > 0.25) segs.push({ c: (cur + a) / 2, w: a - cur });
      cur = b;
    }
    if (zMax - cur > 0.25) segs.push({ c: (cur + zMax) / 2, w: zMax - cur });

    const fixed = new THREE.InstancedMesh(UNIT_BOX, glass, segs.length);
    const waistMat = PSDGroup._waistMat || (PSDGroup._waistMat = new THREE.MeshStandardMaterial({
      color: 0xe2b024, roughness: 0.42, metalness: 0.18,
      emissive: 0x3b2a04, emissiveIntensity: 0.35
    }));
    const fixedWaist = new THREE.InstancedMesh(UNIT_BOX, waistMat, segs.length);
    const waistY = y0 + Math.min(0.98, height * 0.54);
    const d = new THREE.Object3D();
    const fixedH = full ? (height - 0.12) : (height - 0.18);
    const fixedCy = full ? (y0 + height / 2) : (y0 + 0.12 + fixedH / 2);
    segs.forEach((sg, i) => {
      d.position.set(x, fixedCy, sg.c);
      d.scale.set(0.055, fixedH, sg.w);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      fixed.setMatrixAt(i, d.matrix);

      d.position.set(x, waistY, sg.c);
      d.scale.set(0.068, 0.042, Math.max(0.05, sg.w - 0.04));
      d.updateMatrix();
      fixedWaist.setMatrixAt(i, d.matrix);
    });
    fixed.instanceMatrix.needsUpdate = true;
    fixed.frustumCulled = true; fixed.computeBoundingSphere();
    fixedWaist.instanceMatrix.needsUpdate = true;
    fixedWaist.frustumCulled = true; fixedWaist.computeBoundingSphere();
    parent.add(fixed, fixedWaist);

    // 门扇（左右两片）：使用更不透明的淡青色玻璃 + 浅色粗边框，关门时一眼可见门体，
    // 开门时门扇滑到固定玻璃站台侧，露出清晰的门洞
    this.inward = inward;
    this.leafX = x + inward * 0.08;
    const leafW = opts.leafW ?? 0.84;
    this.leafW = leafW;
    const leafCount = sorted.length * 2;
    if (!PSDGroup._leafGlass) {
      /* 门扇玻璃：关门时给到 0.62 的不透明度（一眼能看出「这里有两片门」），
         开门过程中 lerp 到 0.16，让门洞彻底透亮 —— 开/关状态靠本体就能分辨，
         不必只依赖灯色。 */
      PSDGroup._leafGlass = new THREE.MeshStandardMaterial({
        color: 0xa9cfdd, roughness: 0.2, metalness: 0.18, transparent: true, opacity: 0.62,
        envMapIntensity: 1.55, side: THREE.DoubleSide, depthWrite: false,
        emissive: 0x1d3f53, emissiveIntensity: 0.12
      });
      PSDGroup._leafGlassBase = { opacity: 0.62, color: new THREE.Color(0xa9cfdd) };
      PSDGroup._leafGlassOpen = { opacity: 0.16, color: new THREE.Color(0xdfeef3) };
      PSDGroup._leafFrame = new THREE.MeshStandardMaterial({
        color: 0xe4e9eb, roughness: 0.38, metalness: 0.45,
        emissive: 0x4a5558, emissiveIntensity: 0.5
      });
    }
    const leaves = new THREE.InstancedMesh(UNIT_BOX, PSDGroup._leafGlass, leafCount);
    let li = 0;
    for (const o of sorted) {
      for (const dir of [-1, 1]) {
        this.leaves.push({ z: o + dir * leafW / 2, dir });
        d.position.set(this.leafX, y0 + height / 2, o + dir * leafW / 2);
        d.scale.set(0.065, height - 0.06, leafW);
        d.updateMatrix();
        leaves.setMatrixAt(li++, d.matrix);
      }
    }
    this.leafMesh = leaves;
    leaves.instanceMatrix.needsUpdate = true;
    leaves.frustumCulled = true;
    parent.add(leaves);

    // 门扇边框（4 边 + 1 条防撞腰线）
    const frames = new THREE.InstancedMesh(UNIT_BOX, PSDGroup._leafFrame, leafCount * 5);
    this.frameMesh = frames;
    frames.userData.noMerge = true;
    frames.frustumCulled = true;
    parent.add(frames);

    // 立柱与站台侧不锈钢护板：仅落在门洞两侧门框与固定玻璃段内部（严禁落入开门洞内）
    const posts = [];
    for (const o of sorted) { posts.push(o - halfOpen, o + halfOpen); }
    for (const sg of segs) {
      if (sg.w > 2.4) {
        const subN = Math.max(2, Math.round(sg.w / 2.2));
        for (let k = 1; k < subN; k++) {
          posts.push(sg.c - sg.w * 0.5 + (sg.w * k) / subN);
        }
      }
    }
    const postH = full ? height : (height - 0.04);
    const postCy = y0 + postH / 2;
    const pm = new THREE.InstancedMesh(UNIT_BOX, frameMat, posts.length);
    const pmTrim = new THREE.InstancedMesh(UNIT_BOX, MAT.metal, posts.length);
    posts.forEach((z, i) => {
      d.position.set(x, postCy, z);
      d.scale.set(0.13, postH, 0.10);
      d.updateMatrix(); pm.setMatrixAt(i, d.matrix);

      d.position.set(x + inward * 0.058, postCy, z);
      d.scale.set(0.03, postH - 0.04, 0.075);
      d.updateMatrix(); pmTrim.setMatrixAt(i, d.matrix);
    });
    pm.instanceMatrix.needsUpdate = true; pm.frustumCulled = true; pm.computeBoundingSphere();
    pmTrim.instanceMatrix.needsUpdate = true; pmTrim.frustumCulled = true; pmTrim.computeBoundingSphere();
    parent.add(pm, pmTrim);

    // 底部踢脚横梁与不锈钢门槛踏步条（门槛贴地，不阻挡门洞通行）
    pbox(parent, 0.16, 0.12, zMax - zMin, frameMat, x, y0 + 0.06, (zMin + zMax) / 2);
    pbox(parent, 0.20, 0.036, zMax - zMin, MAT.metal, x, y0 + 0.018, (zMin + zMax) / 2);

    // 线路色带共享材质（全高门楣 & 半高门固定段顶边共用）
    const psdBandMat = sharedMat(`psd_band_${stLine.color}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(stLine.color), roughness: 0.45, metalness: 0.15,
      emissive: new THREE.Color(stLine.color), emissiveIntensity: 0.26
    }));

    // 门状态指示灯材质（关=红 / 动作=琥珀 / 开=绿）
    this.statusMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.02, 0.10, 0.06), toneMapped: false });

    if (!full) {
      // 半高安全门（1.48 m）：仅在固定玻璃段顶部安装上横梁、不锈钢圆润扶手盖板与线路色条；
      // 滑动门洞上方 100% 敞空，严禁跨越门洞设置横梁或凸出驱动箱！
      for (const sg of segs) {
        pbox(parent, 0.14, 0.06, sg.w, frameMat, x, y0 + height - 0.05, sg.c);
        pmesh(parent, RBOX(0.18, 0.042, sg.w + 0.02, 0.018), MAT.metal, x, y0 + height - 0.015, sg.c);
        if (sg.w > 0.35) {
          pbox(parent, 0.018, 0.036, sg.w - 0.08, psdBandMat, x + inward * 0.075, y0 + height - 0.055, sg.c);
        }
      }
      // 精巧状态指示灯座：紧贴每道门右侧固定门柱顶端（不侵入开门净空）
      const bY = y0 + height + 0.036;
      const bX = x + inward * 0.022;
      addFacilityInstances(parent, RBOX(0.10, 0.068, 0.22, 0.016), MAT.darkMetal,
        sorted.map(o => ({ x: bX, y: bY, z: o + halfOpen + 0.06 })));
      const lampMesh = new THREE.InstancedMesh(RBOX(0.072, 0.048, 0.17, 0.012), this.statusMat, sorted.length);
      sorted.forEach((o, i) => {
        d.position.set(bX + inward * 0.032, bY, o + halfOpen + 0.06);
        d.scale.set(1, 1, 1);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        lampMesh.setMatrixAt(i, d.matrix);
      });
      lampMesh.userData.noMerge = true;
      lampMesh.instanceMatrix.needsUpdate = true;
      lampMesh.frustumCulled = true;
      lampMesh.computeBoundingSphere();
      parent.add(lampMesh);
    } else {
      // 全高屏蔽门（2.00 m 净高，与列车门顶 3.06 m 平齐）：流线门楣箱体 + 互不重叠的色带/导向灯箱/状态灯 + 通透上部玻璃气窗
      const headH = opts.headH ?? 0.68;
      // 门洞顶部纤细金属门框横梁
      pbox(parent, 0.18, 0.08, zMax - zMin, frameMat, x, y0 + height + 0.04, (zMin + zMax) / 2);
      // 门楣主面板（内嵌驱动机构，不再额外凸出笨重外挂方盒遮挡标志）
      pbox(parent, 0.19, headH - 0.08, zMax - zMin, MAT.white, x, y0 + height + 0.08 + (headH - 0.08) / 2, (zMin + zMax) / 2);
      pbox(parent, 0.21, 0.06, zMax - zMin, frameMat, x, y0 + height + headH, (zMin + zMax) / 2);
      // 线路色带（位于门楣下缘 +0.13m，与上方导向灯箱严格分离）
      pbox(parent, 0.02, 0.08, zMax - zMin, psdBandMat, x + inward * 0.10, y0 + height + 0.13, (zMin + zMax) / 2);
      if (stLine.color2 && headH >= 0.6) {
        const psdBandMat2 = sharedMat(`psd_band_${stLine.color2}`, () => new THREE.MeshStandardMaterial({
          color: new THREE.Color(stLine.color2), roughness: 0.45, metalness: 0.15,
          emissive: new THREE.Color(stLine.color2), emissiveIntensity: 0.26
        }));
        pbox(parent, 0.02, 0.036, zMax - zMin, psdBandMat2, x + inward * 0.10, y0 + height + 0.082, (zMin + zMax) / 2);
      }
      // 门楣导向盖板灯箱（站名 + 下一站 + 安全提示，严格位于色带上方与状态灯下方）
      if (stObj && headH >= 0.52) {
        const capTex = texPsdDoorCap(stLine, stObj, dirTo);
        const capMat = sharedMat(`psd_cap_${stLine.id}_${stObj.zh}_${dirTo}`, () => new THREE.MeshStandardMaterial({
          map: capTex, roughness: 0.45, metalness: 0.05,
          emissive: 0xffffff, emissiveMap: capTex, emissiveIntensity: 0.24
        }));
        const capRy = inward > 0 ? PI / 2 : -PI / 2;
        const capH = headH >= 0.64 ? 0.30 : 0.24;
        const capY = y0 + height + (headH >= 0.64 ? 0.42 : 0.35);
        for (let i = 0; i < sorted.length; i += 2) {
          pplane(parent, 1.68, capH, capMat, x + inward * 0.104, capY, sorted[i], capRy);
        }
      }
      // 门顶状态指示灯舱：居中坐落于每道滑动门门楣顶沿，清晰辨识红/琥珀/绿且与下方灯箱零重叠
      const podY = y0 + height + headH + 0.062;
      const podX = x + inward * 0.11;
      addFacilityInstances(parent, RBOX(0.12, 0.085, 0.56, 0.020), MAT.darkMetal,
        sorted.map(o => ({ x: podX - inward * 0.014, y: podY, z: o })));
      const lampMesh = new THREE.InstancedMesh(RBOX(0.078, 0.056, 0.46, 0.014), this.statusMat, sorted.length);
      sorted.forEach((o, i) => {
        d.position.set(podX + inward * 0.036, podY, o);
        d.scale.set(1, 1, 1);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        lampMesh.setMatrixAt(i, d.matrix);
      });
      lampMesh.userData.noMerge = true;
      lampMesh.instanceMatrix.needsUpdate = true;
      lampMesh.frustumCulled = true;
      lampMesh.computeBoundingSphere();
      parent.add(lampMesh);

      // 地下全高屏蔽门门楣至顶板：采用通透上部玻璃气窗 + 纤细竖挺（告别厚重压抑黑混凝土墙）
      const topBase = y0 + height + headH + 0.03;
      const topH = ceilY - topBase;
      if (topH > 0.25) {
        pbox(parent, 0.05, topH - 0.12, zMax - zMin, glass, x - inward * 0.01, topBase + topH / 2, (zMin + zMax) / 2);
        pbox(parent, 0.20, 0.12, zMax - zMin, frameMat, x, ceilY - 0.06, (zMin + zMax) / 2);
        if (topH > 2.0) {
          pbox(parent, 0.12, 0.08, zMax - zMin, frameMat, x, topBase + topH * 0.5, (zMin + zMax) / 2);
        }
        for (let z = zMin + 3; z <= zMax - 3; z += 4.5) {
          pbox(parent, 0.12, topH, 0.09, frameMat, x, topBase + topH / 2, z);
        }
      }
    }

    this.d = d;
    this.setOpen(0);
    leaves.computeBoundingSphere();
    if (leaves.boundingSphere) leaves.boundingSphere.radius += 0.9;
    frames.computeBoundingSphere();
    if (frames.boundingSphere) frames.boundingSphere.radius += 0.9;
  }
  setOpen(t) {
    t = clamp(t, 0, 1);
    if (this.t === t) return;
    if (t > 0 && t < 1 && Math.abs(t - this.t) < 0.0015) return;
    this.t = t;
    const d = this.d;
    const h = this.height, y0 = this.baseY;
    const waistY = y0 + Math.min(0.98, h * 0.54);
    const openDist = (this.openDist || 0.72) * t;
    const lw = this.leafW || 0.84;
    const stileOff = lw * 0.5 - 0.032;
    this.leaves.forEach((leaf, i) => {
      const z = leaf.z + leaf.dir * openDist;
      d.position.set(this.leafX, y0 + h / 2, z);
      d.scale.set(0.065, h - 0.06, lw);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      this.leafMesh.setMatrixAt(i, d.matrix);
      // 4 条完整闭合门扇外框（左右立挺 + 全宽上下横框）+ 1 条防撞腰线
      const fr = [
        [z - stileOff, y0 + h / 2, 0.092, h - 0.04, 0.064],
        [z + stileOff, y0 + h / 2, 0.092, h - 0.04, 0.064],
        [z, y0 + h - 0.042, 0.096, 0.080, lw],
        [z, y0 + 0.055, 0.096, 0.110, lw],
        [z, waistY, 0.088, 0.044, Math.max(0.1, lw - 0.04)]
      ];
      for (let k = 0; k < 5; k++) {
        const f = fr[k];
        d.position.set(this.leafX, f[1], f[0]);
        d.scale.set(f[2], f[3], f[4]);
        d.updateMatrix();
        this.frameMesh.setMatrixAt(i * 5 + k, d.matrix);
      }
    });
    this.leafMesh.instanceMatrix.needsUpdate = true;
    this.frameMesh.instanceMatrix.needsUpdate = true;
    /* 门扇本身也随状态变化：关门不透明度 0.62（看得见门体），全开 0.16（门洞透亮） */
    const lm = PSDGroup._leafGlass;
    if (lm) {
      const k = t * t * (3 - 2 * t);
      lm.opacity = PSDGroup._leafGlassBase.opacity * (1 - k) + PSDGroup._leafGlassOpen.opacity * k;
      lm.color.copy(PSDGroup._leafGlassBase.color).lerp(PSDGroup._leafGlassOpen.color, k);
    }
    /* 门顶指示灯舱同步变色：关=红 / 动作中=琥珀 / 全开=绿 */
    const col = this.statusMat.color;
    if (t > 0.97) col.setRGB(0.14, 0.96, 0.36);
    else if (t > 0.02) col.setRGB(1.05, 0.65, 0.06);
    else col.setRGB(1.02, 0.10, 0.06);
  }
}

/* ---------------- 车站 ---------------- */
/* ---------------- 6 类建筑结构模板 + 12 座地标车站主题 ---------------- */
const STATION_LANDMARK_THEMES = {
  '人民广场': { id: 'peoples_sq', accent: '#d9a441', trim: '#7a2e22', wall: '#d8cfc0' },
  '陆家嘴': { id: 'lujiazui', accent: '#38bdf8', trim: '#1e3a5f', wall: '#c6dae6' },
  '徐家汇': { id: 'xujiahui', accent: '#c97b4b', trim: '#5c2c1d', wall: '#d8c5b8' },
  '静安寺': { id: 'jingan_temple', accent: '#d49b35', trim: '#5b4328', wall: '#d6ccb8' },
  '南京东路': { id: 'e_nanjing', accent: '#3f8f72', trim: '#254238', wall: '#cbd7d0' },
  '世纪大道': { id: 'century_ave', accent: '#8cc63f', trim: '#283d4f', wall: '#d1dae2' },
  '上海南站': { id: 'sh_south', accent: '#60a5fa', trim: '#3b4a58', wall: '#cdd5dc' },
  '东方体育中心': { id: 'oriental_sports', accent: '#06b6d4', trim: '#1e4e68', wall: '#d5eaf2' },
  '虹桥火车站': { id: 'hongqiao_hub', accent: '#3b82f6', trim: '#324256', wall: '#e2e8f0' },
  '龙阳路': { id: 'longyang_maglev', accent: '#0ea5e9', trim: '#1e293b', wall: '#cbdce8' },
  '滴水湖': { id: 'dishui_lake', accent: '#14b8a6', trim: '#1b4d49', wall: '#cdece8' },
  '浦东1号2号航站楼': { id: 'pvg_t12', accent: '#2563eb', trim: '#1e3a5f', wall: '#dce6f2' },
  '浦东国际机场': { id: 'pvg_t12', accent: '#2563eb', trim: '#1e3a5f', wall: '#dce6f2' },
  '一大会址·黄陂南路': { id: 'first_congress', accent: '#b91c1c', trim: '#4b2718', wall: '#8d4639' },
  '一大会址·新天地': { id: 'first_congress', accent: '#b91c1c', trim: '#4b2718', wall: '#8d4639' },
  '上海科技馆': { id: 'sci_museum', accent: '#38bdf8', trim: '#1e3a5f', wall: '#d7e4ef' },
  '汉中路': { id: 'hanzhong_rd', accent: '#a855f7', trim: '#0d9488', wall: '#d2dbe3' },
  '豫园': { id: 'yuyuan', accent: '#d97706', trim: '#5c2c1d', wall: '#dcd2c0' }
};

function addLandmarkStationFeature(g, lmTheme, pt, H, pLen, SIDE, underground, outerPlat, themeAccentMat) {
  if (!lmTheme) return;
  const trimMat = sharedMat(`st_trim_${lmTheme.id}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(lmTheme.trim), roughness: 0.58, metalness: 0.16
  }));
  const brickMat = sharedMat(`st_brick_${lmTheme.id}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(lmTheme.accent), roughness: 0.68, metalness: 0.08,
    emissive: new THREE.Color(lmTheme.id === 'first_congress' ? '#3a140d' : '#000000'),
    emissiveIntensity: lmTheme.id === 'first_congress' ? 0.35 : 0
  }));
  const ph = pLen * 0.5;
  if (lmTheme.id === 'first_congress') {
    // 石库门红青砖拱门壁柱与乌漆门楣线条（外墙 + 站台可见柱面门框）
    for (const sx of [-1, 1]) {
      for (let z = -(ph - 12); z <= ph - 12; z += 18) {
        pbox(g, 0.24, 3.6, 0.48, brickMat, sx * (SIDE - 0.14), pt + 1.8, z - 2.6);
        pbox(g, 0.24, 3.6, 0.48, trimMat, sx * (SIDE - 0.14), pt + 1.8, z + 2.6);
        pbox(g, 0.26, 0.44, 5.7, trimMat, sx * (SIDE - 0.15), pt + 3.65, z);
        pbox(g, 0.28, 0.14, 5.2, themeAccentMat || brickMat, sx * (SIDE - 0.16), pt + 3.92, z);
      }
    }
    const cxList = outerPlat ? [-9.32, 9.32] : [0];
    for (const cx of cxList) {
      for (let z = -(ph - 16); z <= ph - 16; z += 18) {
        pbox(g, 0.92, 3.25, 0.92, brickMat, cx, pt + 1.62, z);
        pbox(g, 0.98, 0.34, 1.48, trimMat, cx, pt + 3.30, z);
        pbox(g, 1.04, 0.16, 1.56, themeAccentMat || brickMat, cx, pt + 3.55, z);
        pbox(g, 0.18, 0.24, 18.0, brickMat, cx, pt + 3.12, z);
      }
    }
  } else if (lmTheme.id === 'sci_museum') {
    // 中庭椭圆流线采光天窗藻井环与竖向科技翼肋
    for (let z = -(ph - 18); z <= ph - 18; z += 24) {
      pbox(g, outerPlat ? 12.0 : 5.6, 0.16, 4.4, trimMat, 0, H - 0.18, z);
      pbox(g, outerPlat ? 11.0 : 4.8, 0.12, 3.4, themeAccentMat || brickMat, 0, H - 0.22, z);
    }
  } else if (lmTheme.id === 'hanzhong_rd') {
    // 地下蝶形V撑柱冠与多彩换乘光环
    const cxList = outerPlat ? [-9.32, 9.32] : [0];
    for (const cx of cxList) {
      for (let z = -(ph - 16); z <= ph - 16; z += 16) {
        pbox(g, 1.9, 0.22, 0.55, themeAccentMat || trimMat, cx, H - 0.65, z);
        pbox(g, 0.24, 0.85, 0.44, trimMat, cx - 0.55, H - 1.05, z, 0, 0, 0.45);
        pbox(g, 0.24, 0.85, 0.44, trimMat, cx + 0.55, H - 1.05, z, 0, 0, -0.45);
      }
    }
  } else if (lmTheme.id === 'yuyuan' || lmTheme.id === 'jingan_temple') {
    // 江南木构斗拱格栅藻井横梁与金棕檐口装饰
    for (let z = -(ph - 12); z <= ph - 12; z += 12) {
      pbox(g, outerPlat ? 14.0 : 6.4, 0.22, 0.34, trimMat, 0, H - 0.28, z);
      for (const sx of [-1, 1]) {
        pbox(g, 0.28, 0.18, 8.0, themeAccentMat || trimMat, sx * (SIDE - 0.35), H - 0.45, z);
      }
    }
  } else {
    // 其他城市地标枢纽站：顶棚定制流线横肋与墙面竖向立体装饰框
    for (let z = -(ph - 16); z <= ph - 16; z += 20) {
      pbox(g, outerPlat ? 13.5 : 6.0, 0.16, 0.36, themeAccentMat || trimMat, 0, H - 0.22, z);
    }
  }
}

function stationTemplateOf(st, line, spec) {
  const underground = st.y < -2;
  const topo = st.topology || 'island';
  if (topo === 'double_island') return { id: 'double_island_passing', label: '双岛四线越行站' };
  if (spec && (spec.maglev || spec.apm)) return { id: 'maglev_capsule', label: '磁浮/APM全封闭舱' };
  if (underground) {
    if (st.y <= -16 || st.elevType === 'underground_deep') return { id: 'underground_vault', label: '深埋盾构暗挖单拱' };
    return { id: 'underground_colonnade', label: '地下明挖双柱廊' };
  }
  if (st.elevType === 'at_grade' || Math.abs(st.y) <= 2.5) return { id: 'at_grade_truss', label: '大跨度地面钢桁架' };
  return { id: 'elevated_cantilever', label: '高架悬挑蝶形雨棚' };
}

function buildStation(route, line, st, idx, theme) {
  const g = new THREE.Group();
  g.position.copy(st.frame.pos);
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(st.frame.right, st.frame.up, st.frame.tan));
  const pt = 1.06;                       // 站台面标高
  const underground = st.y < -2;
  const topo = st.topology || 'island';
  const isSide = topo === 'side';
  const isDoubleIsland = topo === 'double_island';
  const outerPlat = isSide || isDoubleIsland;
  const spec = typeof lineConsistSpec === 'function'
    ? lineConsistSpec(line)
    : { cars: 6, carLen: CAR_LEN, carGap: CAR_GAP, pitch: CAR_PITCH, len: 6 * CAR_LEN + 5 * CAR_GAP, platHalf: PLATFORM_HALF, apm: false, maglev: false };
  const tpl = stationTemplateOf(st, line, spec);
  const lmTheme = STATION_LANDMARK_THEMES[String(st.zh || '').trim()] || null;
  st.__template = tpl.id;
  st.__landmarkTheme = lmTheme ? lmTheme.id : null;
  const isHalfPsd = !underground && !!st.halfPsd;
  const dirTo = idx >= route.stations.length - 1
    ? route.stations[route.stations.length - 2].zh
    : route.stations[idx + 1].zh;

  const wallMat = lmTheme
    ? sharedMat(`st_wall_${lmTheme.id}`, () => new THREE.MeshStandardMaterial({
        color: new THREE.Color(lmTheme.wall), roughness: 0.78, metalness: 0.06,
        side: THREE.DoubleSide, emissive: new THREE.Color('#232528'), emissiveIntensity: 0.22
      }))
    : (underground ? MAT.stationWall : MAT.concrete);
  const themeAccentMat = lmTheme
    ? sharedMat(`st_accent_${lmTheme.id}`, () => new THREE.MeshStandardMaterial({
        color: new THREE.Color(lmTheme.accent), roughness: 0.36, metalness: 0.28,
        emissive: new THREE.Color(lmTheme.accent), emissiveIntensity: 0.32
      }))
    : null;
  const H = tpl.id === 'underground_vault' ? 8.2 : underground ? 7.4 : (tpl.id === 'double_island_passing' ? 6.4 : 5.8);
  const SIDE = isDoubleIsland ? 15.6 : isSide ? 11.7 : 9.9;
  const ph = (route && route.platHalf) || spec.platHalf || PLATFORM_HALF;
  const pLen = ph * 2;
  const boxLen = pLen + 8;
  const endWallZ = ph + 3.8;
  const endRibZ = ph + 4;

  /* ---------------- 站台板与边缘构件（支持岛式 / 侧式 / 双岛四线；宽体市域/磁浮按车宽自动留足安全限界） ---------------- */
  const extraHalfW = Math.max(0, (((spec && spec.carW) || CAR_W) - 3.0) * 0.5);
  const platHalfW = PLAT_HALF - extraHalfW;
  const psdIslandX = PSD_X - extraHalfW;
  const sidePsdX = 7.38 + extraHalfW;
  const outerCx = 9.32 + extraHalfW;
  const platDecks = outerPlat
    ? [{ cx: -outerCx, hw: 1.88, edges: isSide ? [1] : [-1, 1] }, { cx: outerCx, hw: 1.88, edges: isSide ? [-1] : [-1, 1] }]
    : [{ cx: 0, hw: platHalfW, edges: [-1, 1] }];
  const edgeStripMat = sharedMat('plat_edge_glow', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.72, 1.02, 0.86), toneMapped: false }));

  for (const dk of platDecks) {
    pbox(g, dk.hw * 2, 1.52, pLen, MAT.platform, dk.cx, pt - 0.76, 0);
    for (const side of dk.edges) {
      pbox(g, 0.18, 1.52, pLen, MAT.concreteDark, dk.cx + side * (dk.hw - 0.05), pt - 0.76, 0);
      pbox(g, 0.36, 0.016, pLen - 0.4, MAT.concreteDark, dk.cx + side * (dk.hw - 0.19), pt + 0.008, 0);
      pbox(g, 0.30, 0.018, pLen - 0.6, MAT.platformEdge, dk.cx + side * (dk.hw - 0.19), pt + 0.020, 0);
      pbox(g, 0.42, 0.018, pLen - 2, MAT.tactile, dk.cx + side * (dk.hw - 0.74), pt + 0.011, 0);
      pbox(g, 0.10, 0.018, pLen - 2, MAT.safety, dk.cx + side * (dk.hw - 0.44), pt + 0.011, 0);
      pbox(g, 0.10, 0.10, pLen - 2, MAT.concreteDark, dk.cx + side * (dk.hw - 0.24), pt - 0.24, 0);
      pbox(g, 0.05, 0.05, pLen - 2, edgeStripMat, dk.cx + side * (dk.hw - 0.15), pt - 0.08, 0);
    }
    pbox(g, dk.hw * 2 - 0.4, 0.10, 0.05, MAT.darkMetal, dk.cx, pt - 0.05, -(ph - 0.05));
    pbox(g, dk.hw * 2 - 0.4, 0.10, 0.05, MAT.darkMetal, dk.cx, pt - 0.05, ph - 0.05);
  }
  if (outerPlat) {
    // 侧式/双岛中央双线之间的隔离护栏
    pbox(g, 0.16, 0.95, pLen - 2, MAT.concreteDark, 0, 0.35, 0);
  }

  /* ---------------- 站台端头检修门与防护栏（换乘站+Z端让出换乘入口） ---------------- */
  const hasTr = !!(st.tr && st.tr.length);
  for (const dk of platDecks) {
    for (const dir of [-1, 1]) {
      if (!outerPlat && dir > 0 && hasTr) continue;
      const ez = dir * (ph - 0.6);
      const rw = Math.min(3.06, dk.hw * 1.65);
      for (const sx of [-1, 1]) {
        pbox(g, 0.06, 1.05, 0.06, MAT.metal, dk.cx + sx * (rw * 0.48), pt + 0.52, ez);
      }
      pbox(g, rw, 0.05, 0.05, MAT.metal, dk.cx, pt + 1.02, ez);
      pbox(g, rw, 0.045, 0.045, MAT.metal, dk.cx, pt + 0.55, ez);
      pbox(g, 1.0, 2.05, 0.07, MAT.darkMetal, dk.cx, pt + 1.03, ez - dir * 0.04);
      pbox(g, 0.05, 0.22, 0.10, MAT.metal, dk.cx + 0.34, pt + 1.02, ez - dir * 0.10);
    }
  }

  /* ---------------- 轨道基础板 ---------------- */
  for (const side of [-1, 1]) {
    pbox(g, 3.7, 0.3, boxLen, MAT.concreteDark, side * TRACK_LAT, -0.45, 0);
    if (isDoubleIsland) {
      pbox(g, 3.7, 0.3, boxLen, MAT.concreteDark, side * 12.92, -0.45, 0);
    }
  }

  if (underground) {
    /* 侧墙 / 轨行区搪瓷钢板墙裙 / 电缆桥架 / 顶板 */
    const lineBandMat = sharedMat(`line_band_${line.color}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(line.color), roughness: 0.45, metalness: 0.12,
      emissive: new THREE.Color(line.color), emissiveIntensity: 0.28
    }));
    const wallBannerTex = texTrackWallSign(st, line, dirTo);
    const wallBannerMat = sharedMat(`wall_banner_${line.id}_${st.zh}_${dirTo}`, () => new THREE.MeshStandardMaterial({
      map: wallBannerTex, roughness: 0.45, metalness: 0.08,
      emissive: 0xffffff, emissiveMap: wallBannerTex, emissiveIntensity: 0.28
    }));
    for (const side of [-1, 1]) {
      const inward = -side;
      pplane(g, boxLen, H + 1.2, wallMat, side * SIDE, (H - 1.2) / 2 + 0.5, 0, side > 0 ? -PI / 2 : PI / 2);
      // 下部轨行区深色防污踢脚与搪瓷腰带
      pbox(g, 0.08, 1.35, boxLen, MAT.concreteDark, side * (SIDE - 0.04), 0.45, 0);
      pbox(g, 0.06, 0.36, boxLen, lineBandMat, side * (SIDE - 0.05), 2.55, 0);
      pbox(g, 0.07, 0.06, boxLen, MAT.darkMetal, side * (SIDE - 0.055), 2.34, 0);
      pbox(g, 0.07, 0.06, boxLen, MAT.darkMetal, side * (SIDE - 0.055), 2.76, 0);
      // 上部轨行区综合管线桥架（3道）
      for (const cy of [4.8, 5.35, 5.9]) {
        pbox(g, 0.18, 0.10, boxLen, MAT.darkMetal, side * (SIDE - 0.09), cy, 0);
      }
      // 轨行区侧墙大号搪瓷站名牌（透过屏蔽门玻璃清晰可见）
      const ry = inward > 0 ? PI / 2 : -PI / 2;
      for (let zz = -(ph - 16); zz <= ph - 12; zz += 16) {
        pplane(g, 3.8, 0.72, wallBannerMat, side * (SIDE - 0.075), 2.55, zz, ry);
      }
    }
    // 顶板分三段，在两个楼扶梯位置开洞通向站厅
    const HOLE = [[-53, -41], [41, 53]];
    const segs = [[-endRibZ, HOLE[0][0]], [HOLE[0][1], HOLE[1][0]], [HOLE[1][1], endRibZ]];
    for (const [a, b] of segs) {
      pbox(g, SIDE * 2 + 0.4, 0.36, b - a, MAT.ceiling, 0, H + 0.18, (a + b) / 2);
      // 站台主吊顶两侧灯槽折边
      for (const side of [-1, 1]) {
        pbox(g, 0.45, 0.28, b - a, MAT.darkMetal, side * 3.35, H - 0.14, (a + b) / 2);
      }
    }
    // 站厅层（洞口上方的一层，带完整围合墙体、柱廊、吊顶灯带、电梯围栏与自助售票机）
    const hallSlabMat = MAT.platform;
    const hallLightMat = sharedMat('hall_well_light', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.58, 0.48), toneMapped: false }));
    const hallSlabY = H + 3.6;
    const hallSlabW = SIDE * 2 + 0.4;
    for (const [a, b] of HOLE) {
      pbox(g, hallSlabW, 0.14, b - a, hallSlabMat, 0, hallSlabY, (a + b) / 2);
      pbox(g, 0.9, 0.05, b - a, hallLightMat, 0, H + 3.5, (a + b) / 2);
      for (const zz of [a, b]) {
        pbox(g, SIDE * 2 + 0.4, 3.5, 0.2, MAT.concreteDark, 0, H + 1.9, zz);
      }
      for (const side of [-1, 1]) {
        pbox(g, 0.2, 3.5, b - a, MAT.concreteDark, side * (SIDE + 0.1), H + 1.9, (a + b) / 2);
      }
    }
    /* 站厅中段楼板：把两个洞口平台连成一片，仅在电梯井投影（|x| ≤ 1.4 && |z| ≤ 1.4）处留洞。 */
    const liftHoleX = 1.4, liftHoleZ = 1.4;
    const midHalf = HOLE[1][0];
    for (const dir of [-1, 1]) {
      const len = midHalf - liftHoleZ;
      pbox(g, hallSlabW, 0.14, len, hallSlabMat, 0, hallSlabY, dir * (liftHoleZ + len / 2));
    }
    for (const side of [-1, 1]) {
      const w = hallSlabW / 2 - liftHoleX;
      pbox(g, w, 0.14, liftHoleZ * 2, hallSlabMat, side * (liftHoleX + w / 2), hallSlabY, 0);
    }
    addConcourseFacilities(g, hallSlabY);

    // 站厅层空间围合：围墙、吊顶格栅、中柱廊、圆形电梯玻璃护栏、自助售票机与出入口导向拱门
    const floorH = hallSlabY + 0.07;
    const ceilH = 4.05;
    const concColPs = [];
    for (const cz of [-36, -18, 0, 18, 36]) {
      for (const cx of [-3.1, 3.1]) concColPs.push({ x: cx, y: floorH + ceilH / 2 - 0.05, z: cz });
    }
    addFacilityInstances(g, CYL(0.28, ceilH, 16), MAT.column, concColPs);
    addFacilityInstances(g, CYL(0.36, 0.26, 16), MAT.concreteDark,
      concColPs.map(p => ({ x: p.x, y: floorH + 0.13, z: p.z })));
    addFacilityInstances(g, CYL(0.295, 0.14, 16), lineBandMat,
      concColPs.map(p => ({ x: p.x, y: floorH + 1.95, z: p.z })));
    for (const side of [-1, 1]) {
      pbox(g, 0.24, ceilH, 108.4, wallMat, side * (SIDE + 0.22), floorH + ceilH / 2, 0);
      pbox(g, 0.08, 0.20, 108.0, MAT.darkMetal, side * (SIDE + 0.08), floorH + 0.10, 0);
      pbox(g, 0.06, 0.18, 108.0, lineBandMat, side * (SIDE + 0.09), floorH + 1.45, 0);
      pbox(g, 20.6, ceilH, 0.28, wallMat, 0, floorH + ceilH / 2, side * 54.0);
      pbox(g, 20.2, 0.20, 0.08, MAT.darkMetal, 0, floorH + 0.10, side * 53.86);
      pbox(g, 20.2, 0.18, 0.06, lineBandMat, 0, floorH + 1.45, side * 53.85);
    }
    pbox(g, hallSlabW, 0.22, 108.4, wallMat, 0, floorH + ceilH + 0.08, 0);
    const concLights = [], concBaffles = [];
    for (let z = -51; z <= 51; z += 3.0) {
      concBaffles.push({ x: 0, y: floorH + ceilH - 0.12, z, scaleX: hallSlabW - 1.2, scaleY: 0.07, scaleZ: 0.08 });
      if ((Math.abs(z) % 6) < 2) {
        for (const sx of [-4.2, 4.2, -8.8, 8.8]) concLights.push({ x: sx, y: floorH + ceilH - 0.04, z, scaleX: 0.42, scaleY: 0.04, scaleZ: 2.2 });
      }
    }
    addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.darkMetal, concBaffles);
    addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.strip, concLights);
    // 站厅中央观光电梯井口玻璃围栏（留出 +Z 轿门开口）
    const concLiftGlass = pmesh(g, ARC_GLASS(1.48, 1.12, 0.44, PI * 2 - 0.88, 28), MAT.psdGlass, 0, floorH + 0.56, 0);
    const concLiftRail = pmesh(g, TORUS(1.48, 0.036, 28, 8), MAT.metal, 0, floorH + 1.13, 0);
    concLiftRail.rotation.x = PI / 2;
    pmesh(g, RBOX(0.18, 1.18, 0.18, 0.03), MAT.metal, -0.62, floorH + 0.59, 1.35);
    pmesh(g, RBOX(0.18, 1.18, 0.18, 0.03), MAT.metal, 0.62, floorH + 0.59, 1.35);
    // 自助售票机（TVM）整排布置于站厅非付费区侧墙
    const tvmBodies = [], tvmScreens = [];
    for (const tz of [-35, -33.2, -31.4, 31.4, 33.2, 35]) {
      tvmBodies.push({ x: -SIDE + 0.55, y: floorH + 0.96, z: tz });
      tvmScreens.push({ x: -SIDE + 0.92, y: floorH + 1.18, z: tz });
    }
    const tvmMat = sharedMat('conc_tvm', () => new THREE.MeshStandardMaterial({ color: 0x3b4449, roughness: 0.38, metalness: 0.52 }));
    addFacilityInstances(g, RBOX(0.72, 1.92, 1.32, 0.06), tvmMat, tvmBodies);
    addFacilityInstances(g, RBOX(0.04, 0.72, 0.88, 0.02), MAT.stripCool, tvmScreens);
    // 出入口连接口门框（+X 侧通往地面出入口）
    pmesh(g, RBOX(0.32, 2.75, 4.1, 0.05), MAT.darkMetal, SIDE - 0.02, floorH + 1.38, 47);

    // 端墙（双线/四线隧道洞口及站台端封墙）
    for (const dir of [-1, 1]) {
      pbox(g, SIDE * 2 + 0.4, 2.2, 0.6, wallMat, 0, H - 0.9, dir * endRibZ);
      if (!outerPlat) {
        pbox(g, SIDE - TRACK_LAT - 1.4, H + 1.4, 0.6, wallMat,
          -(TRACK_LAT + (SIDE - TRACK_LAT) / 2 + 0.7), (H - 1.4) / 2 + 0.2, dir * endRibZ);
        pbox(g, SIDE - TRACK_LAT - 1.4, H + 1.4, 0.6, wallMat,
          (TRACK_LAT + (SIDE - TRACK_LAT) / 2 + 0.7), (H - 1.4) / 2 + 0.2, dir * endRibZ);
        if (dir < 0 || !hasTr) {
          pbox(g, PLAT_HALF * 2 + 0.4, H - pt + 0.4, 0.5, wallMat, 0, (H + pt) / 2, dir * endWallZ);
        } else {
          pbox(g, PLAT_HALF * 2 + 0.4, H - (pt + 3.25) + 0.4, 0.5, wallMat, 0, (H + pt + 3.25) / 2, dir * (ph + 0.3));
          pmesh(g, RBOX(PLAT_HALF * 2 + 0.2, 0.28, 0.56, 0.05), MAT.darkMetal, 0, pt + 3.30, dir * (ph + 0.2));
        }
      } else {
        for (const side of [-1, 1]) {
          pbox(g, 3.8, H - pt + 0.4, 0.5, wallMat, side * 9.32, (H + pt) / 2, dir * endWallZ);
        }
      }
      for (const side of [-1, 1]) {
        pbox(g, 0.5, 6.6, 0.7, MAT.concreteDark, side * (TRACK_LAT + 2.1), 3.0, dir * endRibZ);
        pbox(g, 0.5, 6.6, 0.7, MAT.concreteDark, side * (TRACK_LAT - 2.1), 3.0, dir * endRibZ);
        pbox(g, 4.7, 0.5, 0.7, MAT.concreteDark, side * TRACK_LAT, 5.7, dir * endRibZ);
      }
    }
    /* 中段立柱：深埋单拱站靠两侧收拢，保留 central wide-span 无柱视野与站台 4 项基线；标准明挖设中柱廊与 Blender 柱帽 */
    const isVault = tpl.id === 'underground_vault';
    const colZs = ph > 75 ? [-86, -74, -64, -56, -34, -22, -10, 10, 22, 34, 56, 64, 74, 86] : [-64, -56, -34, -22, -10, 10, 22, 34, 56, 64];
    const colPositions = [];
    if (outerPlat) {
      for (const z of colZs) for (const sx of [-9.32, 9.32]) colPositions.push({ x: sx, z });
    } else if (isVault) {
      for (const z of colZs) for (const sx of [-3.32, 3.32]) colPositions.push({ x: sx, z });
    } else {
      for (const z of colZs) colPositions.push({ x: Math.abs(z) === 10 ? Math.sign(z) * 1.45 : 0, z });
    }
    const colCount = colPositions.length;
    const cols = new THREE.InstancedMesh(stationKitGeometry('column'), MAT.column, colCount);
    cols.name = 'station-kit:column';
    const kitCapGeo = (typeof STATION_KIT_DATA !== 'undefined' && STATION_KIT_DATA?.meshes?.column_cap)
      ? stationKitGeometry('column_cap')
      : CYL(0.44, 0.22, 16);
    const colBase = new THREE.InstancedMesh(CYL(isVault ? 0.36 : 0.46, 0.42, 16), MAT.concreteDark, colCount);
    const colCap = new THREE.InstancedMesh(kitCapGeo, themeAccentMat || MAT.metal, colCount);
    const colRing = new THREE.InstancedMesh(CYL(isVault ? 0.28 : 0.345, 0.16, 16), themeAccentMat || lineBandMat, colCount);
    const colHalo = new THREE.InstancedMesh(CYL(0.50, 0.06, 16), MAT.strip, colCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < colCount; i++) {
      const { x, z } = colPositions[i];
      d.position.set(x, (H + pt) / 2 - 0.05, z);
      d.scale.set(isVault ? 0.72 : 1, H - pt, isVault ? 0.72 : 1);
      d.updateMatrix(); cols.setMatrixAt(i, d.matrix);
      d.scale.set(1, 1, 1);
      d.position.set(x, pt + 0.21, z); d.updateMatrix(); colBase.setMatrixAt(i, d.matrix);
      d.position.set(x, H - 0.22, z); d.updateMatrix(); colCap.setMatrixAt(i, d.matrix);
      d.position.set(x, pt + 2.15, z); d.updateMatrix(); colRing.setMatrixAt(i, d.matrix);
      d.position.set(x, H - 0.06, z); d.updateMatrix(); colHalo.setMatrixAt(i, d.matrix);
    }
    [cols, colBase, colCap, colRing, colHalo].forEach(m => {
      m.instanceMatrix.needsUpdate = true; m.frustumCulled = true; m.computeBoundingSphere(); g.add(m);
    });
    if (isVault) {
      // 深埋盾构暗挖单拱：大跨椭圆形拱顶 + 拱脚线性洗墙光槽
      pmesh(g, VAULT(SIDE * 1.92, boxLen, 1.55, 16), MAT.vaultCeil || MAT.ceiling, 0, H - 0.18, 0);
      for (const sx of [-1, 1]) {
        pbox(g, 0.24, 0.08, boxLen - 2, themeAccentMat || MAT.stripCool, sx * (SIDE * 0.84), H - 0.14, 0);
      }
    }
    if (themeAccentMat) {
      // 12 座地标主题车站：两侧屏蔽门楣与侧墙主题灯饰腰带
      for (const sx of [-1, 1]) {
        pbox(g, 0.10, 0.14, pLen, themeAccentMat, sx * (SIDE - 0.06), 3.35, 0);
      }
    }
    const fireMat = sharedMat('plat_fire', () => new THREE.MeshStandardMaterial({ color: 0xb82424, roughness: 0.4, metalness: 0.3, emissive: 0x300505 }));
    const fireFrames = [], fireDoors = [];
    for (const fz of [-34, -10, 10, 34]) {
      const fx = outerPlat ? (fz > 0 ? 9.32 : -9.32) : (Math.abs(fz) === 10 ? Math.sign(fz) * 1.45 : 0);
      fireFrames.push({ x: fx, y: pt + 1.15, z: fz + 0.43 });
      fireDoors.push({ x: fx, y: pt + 1.15, z: fz + 0.44 });
    }
    addFacilityInstances(g, RBOX(0.54, 0.80, 0.14, 0.03), MAT.metal, fireFrames);
    addFacilityInstances(g, RBOX(0.44, 0.68, 0.15, 0.025), fireMat, fireDoors);

    const inHole = z => (z > -53.5 && z < -40.5) || (z > 40.5 && z < 53.5);
    const lightZs = [];
    for (let z = -(ph - 1); z <= ph - 1; z += 3) {
      if (!inHole(z)) lightZs.push(z);
    }
    const lightXs = outerPlat ? [-9.32, 9.32] : [-2.45, 2.45];
    const lights = new THREE.InstancedMesh(UNIT_BOX, MAT.strip, lightZs.length * lightXs.length);
    let li2 = 0;
    const lampSpots = [];
    for (const z of lightZs) {
      for (const lx of lightXs) {
        d.position.set(lx, H - 0.16, z);
        d.scale.set(0.26, 0.06, 1.5);
        d.updateMatrix(); lights.setMatrixAt(li2++, d.matrix);
        lampSpots.push({ x: lx, y: H - 0.16, z, sx: 0.26, sy: 0.06, sz: 1.5 });
      }
    }
    lights.instanceMatrix.needsUpdate = true; lights.frustumCulled = true; lights.computeBoundingSphere();
    g.add(lights);
    addLampHousings(g, lampSpots, d);

    const grilleZs = [];
    for (let z = -ph; z <= ph; z += 1.2) {
      if (!inHole(z)) grilleZs.push(z);
    }
    const grille = new THREE.InstancedMesh(UNIT_BOX, MAT.darkMetal, grilleZs.length);
    const dg = new THREE.Object3D();
    grilleZs.forEach((z, i) => {
      dg.position.set(0, H - 0.34, z);
      dg.scale.set(SIDE * 1.85, 0.07, 0.09);
      dg.updateMatrix(); grille.setMatrixAt(i, dg.matrix);
    });
    grille.instanceMatrix.needsUpdate = true; grille.frustumCulled = true; grille.computeBoundingSphere();
    g.add(grille);
  } else {
    /* 地面 / 高架 / 磁浮全封闭 / 双岛四线越行站：四类地上结构模板差异化建造 */
    const roofW = SIDE * 2 + 0.4;
    const isMaglevCap = tpl.id === 'maglev_capsule';
    const isTrussGround = tpl.id === 'at_grade_truss';
    const isPass4 = tpl.id === 'double_island_passing';
    const accentHex = lmTheme ? lmTheme.accent : (isMaglevCap ? '#0ea5e9' : line.color);
    const fasciaMat = sharedMat(`elev_fascia_${accentHex}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex).multiplyScalar(0.65), roughness: 0.45, metalness: 0.25,
      emissive: new THREE.Color(accentHex), emissiveIntensity: isMaglevCap ? 0.36 : 0.18
    }));
    const roofBandMat = themeAccentMat || sharedMat(`elev_band_${line.color}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(line.color), roughness: 0.42, metalness: 0.20,
      emissive: new THREE.Color(line.color), emissiveIntensity: 0.16
    }));
    pmesh(g, VAULT(roofW + 0.6, boxLen, isMaglevCap ? 1.95 : isPass4 ? 1.75 : 1.45, 16), MAT.vaultCeil, 0, H - 0.08, 0);
    if (isTrussGround) {
      // 地面钢桁架采光天窗脊带
      pbox(g, 2.2, 0.16, boxLen - 2, MAT.stripCool, 0, H + 0.85, 0);
    } else if (isMaglevCap) {
      // 磁浮/APM全封闭舱：流线冰蓝灯环光带
      for (const sx of [-1, 1]) pbox(g, 0.20, 0.10, boxLen - 2, MAT.stripCool, sx * (SIDE - 1.2), H - 0.15, 0);
    } else if (isPass4) {
      // 双岛四线越行站：跨四线钢门架横梁
      for (let z = -ph; z <= ph; z += 18) pbox(g, roofW - 0.4, 0.32, 0.45, MAT.darkMetal, 0, H - 0.18, z);
    }
    for (const side of [-1, 1]) {
      pbox(g, 0.36, 0.44, boxLen, fasciaMat, side * (roofW / 2 + 0.1), H + 0.12, 0);
      pbox(g, 0.24, 0.16, boxLen, MAT.darkMetal, side * (roofW / 2 - 0.1), H - 0.12, 0);
    }
    const trussZs = [];
    for (let z = -ph; z <= ph; z += 10) trussZs.push({ x: 0, y: H - 0.14, z });
    addFacilityInstances(g, VAULT_RIB(roofW - 0.3, 1.24, 0.24, 0.16, 18), MAT.darkMetal, trussZs);
    for (const endZ of [-endWallZ, endWallZ]) {
      pmesh(g, VAULT_RIB(roofW + 0.55, 1.44, 0.30, 0.16, 18), fasciaMat, 0, H - 0.09, endZ);
    }

    const mullionPs = [];
    for (const side of [-1, 1]) {
      pbox(g, 0.22, isMaglevCap ? 2.1 : 1.7, boxLen, MAT.concrete, side * SIDE, isMaglevCap ? 0.75 : 0.55, 0);
      pbox(g, 0.14, 0.22, boxLen, fasciaMat, side * (SIDE - side * 0.04), 1.48, 0);
      pbox(g, 0.08, isMaglevCap ? 3.2 : 2.7, boxLen, MAT.psdGlass, side * SIDE, isMaglevCap ? 3.25 : 2.95, 0);
      pbox(g, 0.24, 0.24, boxLen, MAT.darkMetal, side * SIDE, 4.35, 0);
      for (let z = -(ph + 2); z <= ph + 2; z += 6) {
        mullionPs.push({ x: side * SIDE, y: (H - 0.25) / 2, z });
      }
    }
    addFacilityInstances(g, CYL(0.11, H - 0.1, 10), MAT.darkMetal, mullionPs);

    const colZs = ph > 75 ? [-86, -74, -64, -56, -34, -22, -10, 10, 22, 34, 56, 64, 74, 86] : [-64, -56, -34, -22, -10, 10, 22, 34, 56, 64];
    const colXs = outerPlat ? [-9.32, 9.32] : [0];
    const colPairs = [];
    for (const z of colZs) for (const x of colXs) colPairs.push({ x, z });
    const cols = new THREE.InstancedMesh(CYL(outerPlat ? 0.24 : 0.32, H - pt, 16), MAT.metal, colPairs.length);
    const colBase = new THREE.InstancedMesh(CYL(outerPlat ? 0.34 : 0.44, 0.38, 16), MAT.concreteDark, colPairs.length);
    const kitCapGeo2 = (typeof STATION_KIT_DATA !== 'undefined' && STATION_KIT_DATA?.meshes?.column_cap)
      ? stationKitGeometry('column_cap')
      : CYL(outerPlat ? 0.255 : 0.335, 0.16, 16);
    const colCap = new THREE.InstancedMesh(kitCapGeo2, MAT.metal, colPairs.length);
    const colRing = new THREE.InstancedMesh(CYL(outerPlat ? 0.255 : 0.335, 0.16, 16), roofBandMat, colPairs.length);
    const armPs = [];
    const d = new THREE.Object3D();
    colPairs.forEach(({ x, z }, i) => {
      d.position.set(x, (H + pt) / 2, z); d.updateMatrix(); cols.setMatrixAt(i, d.matrix);
      d.position.set(x, pt + 0.19, z); d.updateMatrix(); colBase.setMatrixAt(i, d.matrix);
      d.position.set(x, H - 0.22, z); d.updateMatrix(); colCap.setMatrixAt(i, d.matrix);
      d.position.set(x, pt + 2.15, z); d.updateMatrix(); colRing.setMatrixAt(i, d.matrix);
      for (const s of [-1, 1]) armPs.push({ x: x + s * (tpl.id === 'elevated_cantilever' ? 1.25 : 0.95), y: H - 0.36, z, rotationZ: -s * (tpl.id === 'elevated_cantilever' ? 0.48 : 0.36) });
    });
    cols.instanceMatrix.needsUpdate = true; cols.frustumCulled = true; cols.computeBoundingSphere();
    colBase.instanceMatrix.needsUpdate = true; colBase.frustumCulled = true; colBase.computeBoundingSphere();
    colCap.instanceMatrix.needsUpdate = true; colCap.frustumCulled = true; colCap.computeBoundingSphere();
    colRing.instanceMatrix.needsUpdate = true; colRing.frustumCulled = true; colRing.computeBoundingSphere();
    g.add(cols, colBase, colCap, colRing);
    addFacilityInstances(g, RBOX(0.14, 1.9, 0.16, 0.03), MAT.darkMetal, armPs);

    const lightCols = outerPlat ? [-9.32, 9.32] : [-2.4, 2.4];
    const elevLightZs = [];
    for (let z = -(ph - 1); z <= ph - 1; z += 4.7) elevLightZs.push(z);
    const lights = new THREE.InstancedMesh(UNIT_BOX, MAT.stripCool, elevLightZs.length * lightCols.length);
    let li3 = 0;
    const lampSpots = [], hangerPs = [];
    for (const z of elevLightZs) {
      for (const lx of lightCols) {
        d.position.set(lx, H - 0.18, z);
        d.scale.set(0.38, 0.08, 3.2);
        d.rotation.set(0, 0, 0);
        d.updateMatrix(); lights.setMatrixAt(li3++, d.matrix);
        lampSpots.push({ x: lx, y: H - 0.18, z, sx: 0.38, sy: 0.08, sz: 3.2 });
        hangerPs.push({ x: lx, y: H + 0.40, z });
      }
    }
    lights.instanceMatrix.needsUpdate = true; lights.frustumCulled = true; lights.computeBoundingSphere();
    g.add(lights);
    addFacilityInstances(g, CYL(0.025, 1.12, 8), MAT.darkMetal, hangerPs);
    addLampHousings(g, lampSpots, d);
  }

  /* ---------------- 屏蔽门 / 1.5 m 半高安全门与地面排队候车标线 ---------------- */
  const doors = [];
  const dOffList = doorOffsetsOf(line);
  for (let car = 0; car < spec.cars; car++) {
    for (const off of dOffList) {
      doors.push(ph - spec.carLen * 0.5 - car * spec.pitch + off);
    }
  }
  const psdH = isHalfPsd ? 1.48 : 2.00;
  const psdExtra = { zMin: -ph, zMax: ph, halfOpen: spec.apm ? 0.96 : 0.86, leafW: spec.apm ? 0.94 : 0.84, openDist: spec.apm ? 0.82 : 0.72 };
  const mkPsdOpts = (inward) => isHalfPsd
    ? Object.assign({ baseY: pt, line, station: st, dirTo, ceilY: pt + psdH, headH: 0, inward }, psdExtra)
    : (underground
      ? Object.assign({ baseY: pt, line, station: st, dirTo, ceilY: H, headH: 0.68, inward }, psdExtra)
      : Object.assign({ baseY: pt, line, station: st, dirTo, ceilY: pt + psdH + 0.56, headH: 0.56, inward }, psdExtra));

  let psdL, psdR, psdLOuter = null, psdROuter = null;
  if (isSide) {
    psdL = new PSDGroup(g, -sidePsdX, doors, psdH, mkPsdOpts(-1));
    psdR = new PSDGroup(g, sidePsdX, doors, psdH, mkPsdOpts(1));
  } else if (isDoubleIsland) {
    psdL = new PSDGroup(g, -sidePsdX, doors, psdH, mkPsdOpts(-1));
    psdR = new PSDGroup(g, sidePsdX, doors, psdH, mkPsdOpts(1));
    psdLOuter = new PSDGroup(g, -11.26, doors, psdH, mkPsdOpts(1));
    psdROuter = new PSDGroup(g, 11.26, doors, psdH, mkPsdOpts(-1));
  } else {
    psdL = new PSDGroup(g, -psdIslandX, doors, psdH, mkPsdOpts(1));
    psdR = new PSDGroup(g, psdIslandX, doors, psdH, mkPsdOpts(-1));
  }

  const qTex = texQueueDecal(line);
  const qMat = sharedMat(`plat_queue_${line.id}`, () => new THREE.MeshStandardMaterial({
    map: qTex, roughness: 0.55, metalness: 0.05,
    emissive: 0xffffff, emissiveMap: qTex, emissiveIntensity: 0.08,
    polygonOffset: true, polygonOffsetFactor: -1
  }));
  const qGeo = new THREE.PlaneGeometry(1.76, 0.92);
  const qRows = isSide
    ? [{ x: -(sidePsdX + 0.62), ry: -PI / 2 }, { x: (sidePsdX + 0.62), ry: PI / 2 }]
    : isDoubleIsland
      ? [{ x: -(sidePsdX + 0.62), ry: -PI / 2 }, { x: -10.6, ry: PI / 2 }, { x: (sidePsdX + 0.62), ry: PI / 2 }, { x: 10.6, ry: -PI / 2 }]
      : [{ x: -(platHalfW - 1.12), ry: PI / 2 }, { x: (platHalfW - 1.12), ry: -PI / 2 }];
  const qMesh = new THREE.InstancedMesh(qGeo, qMat, doors.length * qRows.length);
  const qDummy = new THREE.Object3D();
  let qi = 0;
  for (const row of qRows) {
    for (const dz of doors) {
      qDummy.position.set(row.x, pt + 0.015, dz);
      qDummy.rotation.set(-PI / 2, 0, row.ry);
      qDummy.updateMatrix();
      qMesh.setMatrixAt(qi++, qDummy.matrix);
    }
  }
  qMesh.instanceMatrix.needsUpdate = true;
  qMesh.frustumCulled = true;
  qMesh.computeBoundingSphere();
  g.add(qMesh);

  /* ---------------- 站名牌 / 导向 / 广告 ---------------- */
  const signMat = new THREE.MeshStandardMaterial({
    map: texStationSign(st, line, dirTo), roughness: 0.45, metalness: 0.08,
    emissive: 0xffffff, emissiveMap: texStationSign(st, line, dirTo), emissiveIntensity: 0.42
  });
  const diagMat = new THREE.MeshStandardMaterial({
    map: texLineDiagram(line, idx), roughness: 0.5, metalness: 0.06,
    emissive: 0xffffff, emissiveMap: texLineDiagram(line, idx), emissiveIntensity: 0.35
  });

  const signY = underground ? 4.65 : 4.22;
  const signXs = outerPlat ? [-outerCx, outerCx] : [0];
  const signW = outerPlat ? 3.2 : 4.0;
  for (const sx of signXs) {
    for (const z of [-60, -28, 28, 60]) {
      pmesh(g, RBOX(signW + 0.12, 1.06, 0.14, 0.05), MAT.darkMetal, sx, signY, z);
      for (const ry of [0, PI]) {
        pplane(g, signW, 0.96, signMat, sx, signY, z + (ry === 0 ? 0.075 : -0.075), ry);
      }
      const rodH = H - (signY + 0.53);
      pbox(g, 0.05, rodH, 0.05, MAT.darkMetal, sx - signW * 0.36, signY + 0.53 + rodH / 2, z);
      pbox(g, 0.05, rodH, 0.05, MAT.darkMetal, sx + signW * 0.36, signY + 0.53 + rodH / 2, z);
    }
    const diagY = underground ? 4.08 : 3.92;
    const dW = outerPlat ? 3.2 : 5.4;
    pmesh(g, RBOX(dW + 0.14, 0.94, 0.14, 0.05), MAT.darkMetal, sx, diagY, -6);
    pplane(g, dW, 0.84, diagMat, sx, diagY, -6 + 0.075, 0);
    pplane(g, dW, 0.84, diagMat, sx, diagY, -6 - 0.075, PI);
    pbox(g, 0.05, H - diagY, 0.05, MAT.darkMetal, sx - dW * 0.38, (H + diagY) / 2, -6);
    pbox(g, 0.05, H - diagY, 0.05, MAT.darkMetal, sx + dW * 0.38, (H + diagY) / 2, -6);
  }

  // 侧墙广告灯箱（带金属外框与内发光画面；按画片缓存共享材质，便于跨位置合批）
  for (const side of [-1, 1]) {
    for (const z of [-62, -30, 30, 62]) {
      const adIdx = (idx + Math.abs(z)) % 4;
      const ad = sharedMat(`plat_ad_${adIdx}`, () => new THREE.MeshStandardMaterial({
        map: texAd(adIdx), roughness: 0.5,
        emissive: 0xffffff, emissiveMap: texAd(adIdx), emissiveIntensity: 0.58
      }));
      pbox(g, 0.16, 2.34, 4.44, MAT.darkMetal, side * (SIDE - 0.16), 3.05, z);
      pplane(g, 4.2, 2.1, ad, side * (SIDE - 0.075), 3.05, z, side > 0 ? -PI / 2 : PI / 2);
    }
  }
  // 高架站：雨棚檐口外侧站名大牌
  if (!underground) {
    for (const z of [-48, 0, 48]) {
      pbox(g, 0.12, 1.15, 4.6, MAT.darkMetal, -SIDE - 0.08, H + 0.28, z);
      pplane(g, 4.4, 1.05, signMat, -SIDE - 0.15, H + 0.28, z, -PI / 2);
      pbox(g, 0.12, 1.15, 4.6, MAT.darkMetal, SIDE + 0.08, H + 0.28, z);
      pplane(g, 4.4, 1.05, signMat, SIDE + 0.15, H + 0.28, z, PI / 2);
    }
  }
  // 出口牌
  const exitMat = sharedMat('plat_exit_sign', () => new THREE.MeshStandardMaterial({
    map: texExitSign(), roughness: 0.45, emissive: 0xffffff, emissiveMap: texExitSign(), emissiveIntensity: 0.85
  }));
  for (const side of [-1, 1]) {
    for (const z of [-18, 20]) {
      pbox(g, 0.10, 0.62, 1.56, MAT.darkMetal, side * (SIDE - 0.11), 3.15, z);
      pplane(g, 1.5, 0.56, exitMat, side * (SIDE - 0.055), 3.15, z, side > 0 ? -PI / 2 : PI / 2);
    }
  }
  addPlatformDetails(g, pt, H, underground, { outerPlat, platHalfW, outerCx });

  /* ---------------- 楼扶梯、跨线天桥与无障碍观光电梯 ---------------- */
  const escMetal = sharedMat('esc_metal', () => new THREE.MeshStandardMaterial({
    color: 0xb9c1c6, roughness: 0.34, metalness: 0.45,
    emissive: 0x32383c, emissiveIntensity: 0.10
  }));
  const stepMat = sharedMat('esc_step', () => new THREE.MeshStandardMaterial({
    color: 0x3b4247, roughness: 0.62, metalness: 0.35,
    emissive: 0x0d1012, emissiveIntensity: 0.10
  }));
  const handrailMat = sharedMat('esc_rail', () => new THREE.MeshStandardMaterial({
    color: 0x16191c, roughness: 0.28, metalness: 0.2,
    emissive: 0x060809, emissiveIntensity: 0.08
  }));
  const hallSignTex = texElevatorSign(true);
  const hallSignMat = sharedMat('hall_sign_mat', () => new THREE.MeshStandardMaterial({
    map: hallSignTex, roughness: 0.45, emissive: 0xffffff, emissiveMap: hallSignTex, emissiveIntensity: 0.34
  }));

  const stairsXs = outerPlat ? [-9.32, 9.32] : [0];
  let car = null, doorL = null, doorR = null;

  if (underground && !outerPlat) {
    const newelPs = [], railCapPs = [], clampPs = [];
    for (const dir of [-1, 1]) {
      const z0 = dir * 47;
      const steps = 16, rise = (H - pt) / steps, run = 0.68;
      const spanZ = steps * run;
      const len = Math.hypot(H - pt, spanZ);
      const ang = -dir * Math.atan2(H - pt, spanZ);

      const truss = pbox(g, 2.86, 0.56, len + 0.5, escMetal, 0, pt + (H - pt) / 2 - 0.22, z0);
      truss.rotation.x = ang;
      const supH = (H - pt) * 0.52;
      pbox(g, 2.68, supH, 3.8, MAT.stationWall, 0, pt + supH / 2, z0 + dir * (spanZ * 0.26));
      pbox(g, 2.74, 0.18, 3.9, MAT.darkMetal, 0, pt + 0.09, z0 + dir * (spanZ * 0.26));
      pbox(g, 2.94, 0.26, 1.45, escMetal, 0, pt - 0.08, z0 - dir * (spanZ / 2 + 0.55));
      pbox(g, 2.60, 0.03, 0.55, MAT.safety, 0, pt + 0.015, z0 - dir * (spanZ / 2 + 0.35));
      pbox(g, 2.94, 0.32, 1.45, escMetal, 0, H - 0.12, z0 + dir * (spanZ / 2 + 0.55));

      for (let k = 0; k < steps; k++) {
        const sy = pt + rise * (k + 0.5);
        const sz = z0 - dir * (spanZ / 2) + dir * (k + 0.5) * run;
        pbox(g, 2.56, 0.22, run + 0.03, stepMat, 0, sy + rise * 0.22, sz);
        pbox(g, 2.58, 0.025, 0.04, MAT.safety, 0, sy + rise * 0.50, sz - dir * run * 0.44);
      }
      const midBal = pbox(g, 0.14, 0.86, len + 0.4, MAT.psdGlass, 0, pt + (H - pt) / 2 + 0.48, z0);
      midBal.rotation.x = ang;
      const midRail = pbox(g, 0.16, 0.09, len + 0.55, handrailMat, 0, pt + (H - pt) / 2 + 0.92, z0);
      midRail.rotation.x = ang;
      newelPs.push({ x: 0, y: pt + 0.47, z: z0 - dir * (spanZ / 2 + 0.32), rotationX: -dir * PI / 2, rotationZ: PI / 2 });

      for (const side of [-1, 1]) {
        const skirt = pbox(g, 0.16, 0.42, len + 0.5, escMetal, side * 1.38, pt + (H - pt) / 2 + 0.02, z0);
        skirt.rotation.x = ang;
        const skirtLed = pbox(g, 0.03, 0.03, len + 0.3, MAT.strip, side * 1.29, pt + (H - pt) / 2 + 0.14, z0);
        skirtLed.rotation.x = ang;
        const glassBal = pbox(g, 0.06, 0.86, len + 0.35, MAT.psdGlass, side * 1.38, pt + (H - pt) / 2 + 0.48, z0);
        glassBal.rotation.x = ang;
        const rail = pbox(g, 0.12, 0.09, len + 0.55, handrailMat, side * 1.38, pt + (H - pt) / 2 + 0.92, z0);
        rail.rotation.x = ang;
        newelPs.push({ x: side * 1.38, y: pt + 0.47, z: z0 - dir * (spanZ / 2 + 0.32), rotationX: -dir * PI / 2, rotationZ: PI / 2 });
        newelPs.push({ x: side * 1.38, y: H + 0.47, z: z0 + dir * (spanZ / 2 + 0.32), rotationX: dir * PI / 2, rotationZ: PI / 2 });
        railCapPs.push({ x: side * 1.38, y: pt + 0.92, z: z0 - dir * (spanZ / 2 + 0.28) });
        railCapPs.push({ x: side * 1.38, y: H + 0.92, z: z0 + dir * (spanZ / 2 + 0.28) });
        for (let k = 0; k <= 4; k++) {
          const ft = (k + 0.5) / 5;
          clampPs.push({ x: side * 1.38, y: pt + 0.30 + ft * (H - pt), z: z0 - dir * spanZ * (0.5 - ft) });
        }
      }
      const entryZ = z0 - dir * (spanZ / 2 + 0.8);
      pmesh(g, RBOX(3.08, 0.58, 0.16, 0.05), MAT.darkMetal, 0, pt + 3.05, entryZ);
      pplane(g, 2.92, 0.48, hallSignMat, 0, pt + 3.05, entryZ - dir * 0.09, dir > 0 ? PI : 0);
      pbox(g, 0.06, H - (pt + 3.05), 0.06, MAT.darkMetal, -1.42, (H + pt + 3.05) / 2, entryZ);
      pbox(g, 0.06, H - (pt + 3.05), 0.06, MAT.darkMetal, 1.42, (H + pt + 3.05) / 2, entryZ);
    }
    addFacilityInstances(g, HALF_CYL(0.45, 0.13, 14), handrailMat, newelPs);
    addFacilityInstances(g, RBOX(0.16, 0.08, 0.52, 0.03), escMetal, railCapPs);
    addFacilityInstances(g, CYL(0.03, 0.32, 8), escMetal, clampPs);
  } else {
    // 高架/地下侧式及高架岛式楼梯井 + 跨线人行天桥（侧式/双岛连通左右站台）
    const postPs = [], railPs = [];
    for (const sx of stairsXs) {
      for (const dir of [-1, 1]) {
        const z0 = dir * 47;
        const wellL = 7.6, wellW = outerPlat ? 2.1 : 2.6;
        for (const side of [-1, 1]) {
          pbox(g, 0.10, 1.12, wellL, MAT.psdGlass, sx + side * (wellW / 2), pt + 0.56, z0);
          railPs.push({ x: sx + side * (wellW / 2), y: pt + 1.14, z: z0, scaleZ: wellL + 0.2 });
          pbox(g, 0.16, 0.16, wellL + 0.2, MAT.concreteDark, sx + side * (wellW / 2), pt + 0.08, z0);
          for (const pz of [-wellL / 2, 0, wellL / 2]) postPs.push({ x: sx + side * (wellW / 2), y: pt + 0.57, z: z0 + pz });
        }
        const backZ = z0 + dir * (wellL / 2);
        const openZ = z0 - dir * (wellL / 2);
        pbox(g, wellW + 0.1, 1.12, 0.10, MAT.psdGlass, sx, pt + 0.56, backZ);
        pmesh(g, RBOX(wellW + 0.22, 0.07, 0.14, 0.03), escMetal, sx, pt + 1.14, backZ);
        pmesh(g, RBOX(wellW + 0.30, 0.54, 0.16, 0.05), MAT.darkMetal, sx, pt + 2.58, openZ);
        pplane(g, wellW + 0.12, 0.44, hallSignMat, sx, pt + 2.58, openZ - dir * 0.09, dir > 0 ? PI : 0);
        pbox(g, 0.12, 2.75, 0.12, MAT.darkMetal, sx - wellW / 2, pt + 1.38, openZ);
        pbox(g, 0.12, 2.75, 0.12, MAT.darkMetal, sx + wellW / 2, pt + 1.38, openZ);
        for (let k = 0; k < 7; k++) {
          pbox(g, wellW - 0.16, 0.16, 0.85, stepMat, sx, pt - 0.08 - k * 0.16, openZ + dir * (0.6 + k * 0.92));
        }
      }
    }
    addFacilityInstances(g, CYL(0.04, 1.14, 10), escMetal, postPs);
    addFacilityInstances(g, RBOX(0.14, 0.07, 1, 0.03), escMetal, railPs);
    if (outerPlat && !underground) {
      // 高架侧式/双岛跨线天桥（标高 pt + 4.35 m，上跨列车净空连接两侧站台）
      const bridgeY = pt + 4.35;
      pbox(g, 21.6, 0.24, 5.2, MAT.concrete, 0, bridgeY, 47);
      for (const bz of [44.5, 49.5]) {
        pbox(g, 21.6, 1.1, 0.08, MAT.psdGlass, 0, bridgeY + 0.65, bz);
        pbox(g, 21.6, 0.08, 0.12, MAT.metal, 0, bridgeY + 1.2, bz);
      }
    }
  }

  // 中央无障碍圆形观光电梯（仅岛式站在 z=0 站台中央设置，侧式/双岛不阻挡正线）
  if (!outerPlat) {
    const liftZ = 0, liftR = 1.32;
    const liftH = underground ? ((H + 3.6 - pt) + 2.5) : 3.45;
    const liftTopY = pt + liftH;
    for (let k = 0; k < 4; k++) {
      const a = PI / 4 + k * PI / 2;
      pmesh(g, CYL(0.07, liftH, 12), MAT.darkMetal, Math.cos(a) * liftR, pt + liftH / 2, liftZ + Math.sin(a) * liftR);
    }
    for (let hOff = 0.08; hOff <= liftH; hOff += 2.2) {
      const ring = pmesh(g, TORUS(liftR + 0.02, 0.06, 32, 8), MAT.darkMetal, 0, pt + Math.min(hOff, liftH - 0.06), liftZ);
      ring.rotation.x = PI / 2;
    }
    const capShape = new THREE.Shape();
    capShape.absarc(0, 0, liftR + 0.12, 0, PI * 2, false);
    const capHole = new THREE.Path();
    capHole.absarc(0, 0, 1.22, 0, PI * 2, true);
    capShape.holes.push(capHole);
    const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.22, bevelEnabled: false, curveSegments: 32 });
    capGeo.rotateX(-PI / 2);
    pmesh(g, capGeo, MAT.darkMetal, 0, liftTopY - 0.11, liftZ);
    const liftHalo = pmesh(g, TORUS(liftR + 0.06, 0.035, 32, 8), MAT.strip, 0, liftTopY - 0.13, liftZ);
    liftHalo.rotation.x = PI / 2;
    pmesh(g, ARC_GLASS(liftR, liftH - 0.2, 0, PI * 2, 32), MAT.psdGlass, 0, pt + liftH / 2, liftZ);

    car = new THREE.Group();
    car.position.set(0, pt, liftZ);
    g.add(car);
    const carW = 1.7, carD = 1.7;
    pmesh(car, RBOX(carW, 0.14, carD, 0.05), MAT.metal, 0, 0.07, 0);
    pmesh(car, RBOX(carW, 0.12, carD, 0.05), MAT.metal, 0, 2.42, 0);
    pmesh(car, RBOX(carW - 0.24, 0.05, carD - 0.24, 0.02), MAT.strip, 0, 2.34, 0);
    pmesh(car, RBOX(carW, 2.3, 0.08, 0.04), MAT.metal, 0, 1.15, -carD / 2);
    for (const sx of [-1, 1]) {
      pmesh(car, RBOX(0.08, 2.3, carD, 0.04), MAT.metal, sx * carW / 2, 1.15, 0);
    }
    const carDoorGeo = RBOX(0.84, 2.15, 0.06, 0.03);
    doorL = pmesh(car, carDoorGeo, MAT.metal, -0.42, 1.12, carD / 2 + 0.02);
    doorR = pmesh(car, carDoorGeo, MAT.metal, 0.42, 1.12, carD / 2 + 0.02);
    car.traverse(o => { o.userData.noMerge = true; });
    const liftSignTex = texElevatorSign(false);
    const liftSignMat = sharedMat('lift_sign_mat', () => new THREE.MeshStandardMaterial({
      map: liftSignTex, roughness: 0.4, emissive: 0xffffff, emissiveMap: liftSignTex, emissiveIntensity: 0.36
    }));
    for (const sz of [-1, 1]) {
      pplane(g, 1.88, 0.38, liftSignMat, 0, pt + 2.48, liftZ + sz * (liftR + 0.09), sz > 0 ? 0 : PI);
    }
    const sillRing = pmesh(g, TORUS(liftR + 0.04, 0.025, 32, 8), MAT.metal, 0, pt + 0.015, liftZ);
    sillRing.rotation.x = PI / 2;
    pmesh(g, RBOX(0.18, 1.08, 0.18, 0.04), MAT.darkMetal, 0.95, pt + 0.54, liftZ + liftR + 0.16);
    pmesh(g, RBOX(0.06, 0.06, 0.04, 0.01), MAT.strip, 0.95, pt + 0.92, liftZ + liftR + 0.25);
  }

  /* ---------------- 现代不锈钢候车排椅与圆角双色分类垃圾桶 ---------------- */
  const seatGreenMat = sharedMat('plat_seat_green', () => new THREE.MeshStandardMaterial({ color: 0x1d6b48, roughness: 0.5, metalness: 0.2, emissive: 0x061f14 }));
  const binBlueMat = sharedMat('plat_bin_blue', () => new THREE.MeshStandardMaterial({ color: 0x225a96, roughness: 0.5, metalness: 0.2, emissive: 0x071a30 }));
  for (const z of [-28, 16, 28, 38, 60]) {
    const benchXs = outerPlat ? [-9.32, 9.32] : [-1.95, 1.95];
    for (const bx of benchXs) {
      const side = bx < 0 ? -1 : 1;
      const frameX = outerPlat ? bx : side * 1.85;
      const seatX = outerPlat ? bx : side * 1.95;
      const backX = outerPlat ? bx + side * 0.20 : side * 1.75;
      pbox(g, 0.08, 0.08, 2.56, MAT.darkMetal, frameX, pt + 0.38, z);
      pbox(g, 0.08, 0.38, 0.08, MAT.darkMetal, frameX, pt + 0.19, z - 1.05);
      pbox(g, 0.08, 0.38, 0.08, MAT.darkMetal, frameX, pt + 0.19, z + 1.05);
      for (let s = 0; s < 4; s++) {
        const sz = z - 0.9 + s * 0.6;
        pmesh(g, RBOX(0.46, 0.05, 0.52, 0.02, 1), MAT.metal, seatX, pt + 0.44, sz);
        pmesh(g, RBOX(0.06, 0.42, 0.50, 0.025, 1), MAT.metal, backX, pt + 0.66, sz);
        pbox(g, 0.48, 0.12, 0.04, MAT.darkMetal, seatX, pt + 0.50, sz - 0.26);
      }
      pbox(g, 0.48, 0.12, 0.04, MAT.darkMetal, seatX, pt + 0.50, z + 1.16);
    }
  }
  const binBodyPs = [], binHoodPs = [], binBluePs = [], binGreenPs = [];
  for (const [i, z] of [-31.5, 11, 31.5, -55].entries()) {
    const x = outerPlat ? (i % 2 ? 9.32 : -9.32) : (i % 2 ? 1.45 : -1.45);
    binBodyPs.push({ x, y: pt + 0.41, z });
    binHoodPs.push({ x, y: pt + 0.88, z });
    binBluePs.push({ x, y: pt + 0.56, z: z - 0.21 });
    binGreenPs.push({ x, y: pt + 0.56, z: z + 0.21 });
  }
  addFacilityInstances(g, RBOX(0.46, 0.82, 0.92, 0.06), MAT.metal, binBodyPs);
  addFacilityInstances(g, RBOX(0.50, 0.12, 0.96, 0.05), MAT.darkMetal, binHoodPs);
  addFacilityInstances(g, RBOX(0.48, 0.22, 0.36, 0.03), binBlueMat, binBluePs);
  addFacilityInstances(g, RBOX(0.48, 0.22, 0.36, 0.03), seatGreenMat, binGreenPs);

  /* ---------------- 停车标（双面正向贴图 + 金属背板，消除背面镜像文字） ---------------- */
  const sbMat = sharedMat('plat_stopboard', () => new THREE.MeshStandardMaterial({
    map: texStopBoard(), roughness: 0.6, emissive: 0xffffff,
    emissiveMap: texStopBoard(), emissiveIntensity: 0.24, side: THREE.FrontSide
  }));
  const sbBackMat = sharedMat('plat_stopboard_back', () => new THREE.MeshStandardMaterial({
    color: 0x3b444a, roughness: 0.65, metalness: 0.35
  }));
  const sbXs = isSide ? [-(sidePsdX + 0.47), (sidePsdX + 0.47)] : isDoubleIsland ? [-(sidePsdX + 0.47), -10.85, (sidePsdX + 0.47), 10.85] : [-(platHalfW - 0.50), (platHalfW - 0.50)];
  for (const sbx of sbXs) {
    const sbCore = new THREE.Mesh(RBOX(0.72, 0.72, 0.028, 0.01), sbBackMat);
    sbCore.position.set(sbx, pt + 1.5, ph);
    g.add(sbCore);
    pplane(g, 0.7, 0.7, sbMat, sbx, pt + 1.5, ph - 0.016, PI);
    pplane(g, 0.7, 0.7, sbMat, sbx, pt + 1.5, ph + 0.016, 0);
    pbox(g, 0.06, 1.5, 0.06, MAT.darkMetal, sbx, pt + 0.75, ph);
  }

  /* ---------------- 站台端部护栏 ---------------- */
  for (const dk of platDecks) {
    for (const dir of [-1, 1]) {
      const gap = (!outerPlat && dir > 0 && hasTr) ? 3.4 : 0;
      if (gap) {
        for (const side of [-1, 1]) {
          const w = dk.hw - gap;
          const cx = dk.cx + side * (gap + w / 2);
          pmesh(g, RBOX(w, 0.07, 0.07, 0.025), MAT.safety, cx, pt + 1.05, dir * (ph + 0.2));
          pmesh(g, RBOX(w, 0.06, 0.06, 0.02), MAT.safety, cx, pt + 0.55, dir * (ph + 0.2));
          for (let i = 0; i < 2; i++) {
            pmesh(g, CYL(0.038, 1.1, 10), MAT.metal, dk.cx + side * (gap + 0.25 + i * (w - 0.5)), pt + 0.55, dir * (ph + 0.2));
          }
        }
      } else {
        pmesh(g, RBOX(dk.hw * 2 - 0.4, 0.07, 0.07, 0.025), MAT.safety, dk.cx, pt + 1.05, dir * (ph + 0.2));
        pmesh(g, RBOX(dk.hw * 2 - 0.4, 0.06, 0.06, 0.02), MAT.safety, dk.cx, pt + 0.55, dir * (ph + 0.2));
        for (let i = 0; i < 4; i++) {
          pmesh(g, CYL(0.038, 1.1, 10), MAT.metal, dk.cx - (dk.hw - 0.4) + i * ((dk.hw * 2 - 0.8) / 3), pt + 0.55, dir * (ph + 0.2));
        }
      }
    }
  }

  /* ---------------- 换乘通道 / 出入口 / PIS ---------------- */
  const trPass = buildTransferPassage(g, st, line, underground, pt, H, ph, { outerPlat, platHalfW, outerCx });
  const pavilion = underground
    ? buildUndergroundExit(g, st, line, pt, H)
    : buildEntrancePavilion(g, st, line, pt);
  st.__dest = dirTo;
  const pis = buildPis(g, st, line, underground, pt, { outerPlat });

  /* ---------------- 站端道岔与转辙机 ---------------- */
  const pointMat = sharedMat('track_point', () => new THREE.MeshStandardMaterial({ color: 0x8e9598, roughness: 0.42, metalness: 0.72 }));
  const machineMat = sharedMat('track_machine', () => new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.7, metalness: 0.3 }));
  for (const dir of [-1, 1]) {
    for (const side of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 14.4), pointMat);
      a.position.set(0, -0.02, dir * (ph + 2));
      a.rotation.y = side * 0.42;
      g.add(a);
    }
    for (const side of [-1, 1]) {
      pbox(g, 0.62, 0.42, 0.9, machineMat, side * (TRACK_LAT + 0.95), pt - 0.5, dir * (ph - 4));
      pbox(g, 0.1, 0.1, 1.6, pointMat, side * (TRACK_LAT + 0.95), pt - 0.32, dir * (ph - 4));
    }
  }

  /* ---------------- 垂直交通锚点（供步行状态机只读驱动） ---------------- */
  const nav = { platformY: pt, areas: [], escalators: [], lift: null };
  if (underground) {
    const hallY = H + 3.6;
    nav.areas.push({ y: hallY, xMin: -(SIDE - 0.4), xMax: (SIDE - 0.4), zMin: -53, zMax: 53 });
    for (const sx of stairsXs) {
      for (const dir of [-1, 1]) {
        nav.escalators.push({ x: sx, z: dir * 41, kind: 'escalator', to: { x: sx, y: hallY, z: dir * 52 }, label: '站厅' });
      }
    }
    if (!outerPlat && car) {
      nav.lift = {
        x: 0, z: 1.9, to: { x: 0, y: hallY, z: 0 }, label: '站厅',
        car, baseY: pt, topY: hallY, doorL, doorR
      };
    }
  } else {
    if (outerPlat) {
      const bridgeY = pt + 4.35;
      nav.areas.push({ y: bridgeY, xMin: -10.8, xMax: 10.8, zMin: 44.5, zMax: 49.5 });
      for (const sx of stairsXs) {
        nav.escalators.push({ x: sx, z: 41, kind: 'stairs', to: { x: sx, y: bridgeY, z: 47 }, label: '天桥/对侧站台' });
      }
    } else if (pavilion) {
      const px = pavilion.position.x, py = pavilion.position.y;
      nav.areas.push({ y: py + 0.24, xMin: px - 3.0, xMax: px + 3.0, zMin: 2, zMax: 14 });
      for (const dir of [-1, 1]) {
        nav.escalators.push({ x: 0, z: dir * 41, kind: 'stairs', to: { x: px + 2.0, y: py + 1.76, z: 8 }, label: '站厅' });
      }
    }
  }

  /* 候车乘客 + 地标车站特征构件 + Blender 站场族实例化 */
  addLandmarkStationFeature(g, lmTheme, pt, H, pLen, SIDE, underground, outerPlat, themeAccentMat);
  addStationKitFacilities(g, pt, H, underground, { outerPlat, platHalf: ph, platHalfW, sidePsdX, templateId: tpl.id, thirdRail: !!(spec && spec.thirdRail), maglev: !!(spec && spec.maglev), apm: !!(spec && spec.apm) });

  // 汇总站台实体障碍物表（电梯/楼扶梯/立柱/长椅/垃圾桶/紧急柱/换乘立柱与分流栏），供乘客避障与步行防穿模共用
  const obstacles = [];
  if (!outerPlat) {
    obstacles.push({ kind: 'circle', cx: 0, cz: 0, r: 1.48, tag: 'lift' });
  }
  if (underground && !outerPlat) {
    for (const dir of [-1, 1]) {
      const z0 = dir * 47;
      obstacles.push({ kind: 'box', x0: -1.60, x1: 1.60, z0: z0 - 6.2, z1: z0 + 6.2, tag: 'escalator' });
    }
  } else {
    for (const sx of stairsXs) {
      const hw = outerPlat ? 1.18 : 1.44;
      for (const dir of [-1, 1]) {
        const z0 = dir * 47;
        obstacles.push({ kind: 'box', x0: sx - hw, x1: sx + hw, z0: z0 - 4.1, z1: z0 + 4.1, tag: 'stairs' });
      }
    }
  }
  const obsColZs = ph > 75 ? [-86, -74, -64, -56, -34, -22, -10, 10, 22, 34, 56, 64, 74, 86] : [-64, -56, -34, -22, -10, 10, 22, 34, 56, 64];
  const obsIsVault = underground && tpl.id === 'underground_vault';
  for (const cz of obsColZs) {
    if (outerPlat) {
      for (const cx of [-9.32, 9.32]) obstacles.push({ kind: 'circle', cx, cz, r: 0.48, tag: 'column' });
    } else if (obsIsVault) {
      for (const cx of [-3.32, 3.32]) obstacles.push({ kind: 'circle', cx, cz, r: 0.48, tag: 'column' });
    } else {
      const cx = (underground && Math.abs(cz) === 10) ? Math.sign(cz) * 1.45 : 0;
      obstacles.push({ kind: 'circle', cx, cz, r: 0.56, tag: 'column' });
    }
  }
  for (const bz of [-28, 16, 28, 38, 60]) {
    const bXs = outerPlat ? [-9.32, 9.32] : [-1.95, 1.95];
    for (const bx of bXs) obstacles.push({ kind: 'box', x0: bx - 0.44, x1: bx + 0.44, z0: bz - 1.48, z1: bz + 1.48, tag: 'bench' });
  }
  if (!outerPlat) {
    for (const bz of [-28, 28]) {
      for (const side of [-1, 1]) obstacles.push({ kind: 'box', x0: side * 1.30 - 0.44, x1: side * 1.30 + 0.44, z0: bz - 1.38, z1: bz + 1.38, tag: 'bench' });
    }
  }
  for (const [bi, bz] of [-31.5, 11, 31.5, -55].entries()) {
    const bx = outerPlat ? (bi % 2 ? 9.32 : -9.32) : (bi % 2 ? 1.45 : -1.45);
    obstacles.push({ kind: 'box', x0: bx - 0.40, x1: bx + 0.40, z0: bz - 0.62, z1: bz + 0.62, tag: 'bin' });
  }
  if (!underground && !(spec && (spec.thirdRail || spec.maglev || spec.apm)) && tpl.id !== 'maglev_capsule') {
    const mx = outerPlat ? 10.75 : 3.95;
    for (let gz = -(ph - 10); gz <= ph - 10; gz += 24) {
      obstacles.push({ kind: 'circle', cx: -mx, cz: gz, r: 0.42, tag: 'gantry' });
      obstacles.push({ kind: 'circle', cx: mx, cz: gz, r: 0.42, tag: 'gantry' });
    }
  }
  const emObsX = Math.min(2.75, platHalfW - 1.15);
  for (const ep of (outerPlat ? [{ x: -outerCx, z: -20 }, { x: outerCx, z: 20 }] : [{ x: emObsX, z: -20 }, { x: -emObsX, z: 20 }])) {
    obstacles.push({ kind: 'box', x0: ep.x - 0.38, x1: ep.x + 0.38, z0: ep.z - 0.52, z1: ep.z + 0.52, tag: 'pillar' });
  }
  if (st.tr && st.tr.length && trPass && !trPass.outerPlat) {
    const zM = trPass.zM || (ph + 21);
    obstacles.push({ kind: 'box', x0: -0.18, x1: 0.18, z0: ph + 2.2, z1: ph + 18.8, tag: 'tr_divider' });
    obstacles.push({ kind: 'box', x0: -0.68, x1: 0.68, z0: zM + 4.9, z1: zM + 6.3, tag: 'tr_totem' });
  }

  const crowd = new StationCrowd(g, st, underground, pt, doors, {
    topology: topo, platHalf: ph, platHalfW, sidePsdX, outerCx, trainLen: spec.len, trPass, obstacles
  });
  mergeStationBoxes(g, !underground);
  return {
    group: g,
    station: st,
    topology: topo,
    template: tpl.id,
    templateLabel: tpl.label,
    landmarkTheme: lmTheme ? lmTheme.id : null,
    psdL,
    psdR,
    psdLOuter,
    psdROuter,
    psdFor: lat => (isDoubleIsland && Math.abs(lat) > 9 ? (lat > 0 ? psdROuter : psdLOuter) : (lat > 0 ? psdR : psdL)),
    stopZ: ph,
    platHalf: ph,
    platHalfW,
    sidePsdX,
    outerCx,
    obstacles,
    crowd,
    s: st.stopS != null ? st.stopS : (st.s || 0),
    pis,
    trPass,
    pavilion,
    nav
  };
}

function normStationGeo(src) {
  const g2 = src.index ? src.toNonIndexed() : src.clone();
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

/* 合并车站内所有静态不透明构件（含静态 Facility/PSD 非活动 InstancedMesh；保留透明玻璃、可动电梯/PSD门扇及 station-kit/kit-*） */
function mergeStationBoxes(group, shadows = true) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  const _instM = new THREE.Matrix4();
  const _wM = new THREE.Matrix4();
  group.traverse(o => {
    if (!o.isMesh) return;
    if (o.userData && o.userData.noMerge) return;
    if (o.name && (o.name.startsWith('station-kit:') || o.name.startsWith('kit-'))) return;
    if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    if (!o.material || Array.isArray(o.material) || o.material.transparent) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const castBit = (shadows && o.castShadow) ? 1 : 0;
    const key = o.material.uuid + '|' + castBit;
    if (o.isInstancedMesh) {
      if (o.instanceColor || !o.count) return;
      const mats = [];
      for (let ii = 0; ii < o.count; ii++) {
        o.getMatrixAt(ii, _instM);
        _wM.multiplyMatrices(m, _instM);
        if (_wM.determinant() < 0) return;
        mats.push(_wM.clone());
      }
      const baseG = normStationGeo(o.geometry);
      if (!baseG.attributes.position.count) { baseG.dispose(); return; }
      let bk = buckets.get(key);
      if (!bk) buckets.set(key, bk = { mat: o.material, cast: !!castBit, geos: [] });
      for (let ii = 0; ii < mats.length; ii++) {
        const gi = baseG.clone();
        gi.applyMatrix4(mats[ii]);
        bk.geos.push(gi);
      }
      baseG.dispose();
      remove.push(o);
      return;
    }
    if (m.determinant() < 0) return;
    const g2 = normStationGeo(o.geometry);
    if (!g2.attributes.position.count) { g2.dispose(); return; }
    g2.applyMatrix4(m);
    let bk = buckets.get(key);
    if (!bk) buckets.set(key, bk = { mat: o.material, cast: !!castBit, geos: [] });
    bk.geos.push(g2);
    remove.push(o);
  });
  remove.forEach(o => o.parent && o.parent.remove(o));
  buckets.forEach(bk => {
    const { mat, cast, geos } = bk;
    let merged;
    try { merged = BufferGeometryUtils.mergeGeometries(geos, false); } catch (e) { merged = null; }
    if (merged) {
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast; mesh.receiveShadow = !!shadows;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      geos.forEach(g2 => g2.dispose());
    } else {
      geos.forEach(g2 => {
        const mesh = new THREE.Mesh(g2, mat);
        mesh.castShadow = cast; mesh.receiveShadow = !!shadows;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      });
    }
  });
}

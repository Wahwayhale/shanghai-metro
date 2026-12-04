/* ================================================================
   车站附加设施：换乘通道、出入口地面亭、站台 PIS 显示屏
   ================================================================ */

/* ---------------- 换乘通道：站台端部通向另一条线 ---------------- */
function trColorOf(name) {
  const COLORS = {
    '1号线': '#E4002B', '2号线': '#8CC63F', '3号线': '#FFD100', '4号线': '#5A2D82',
    '5号线': '#944D9A', '6号线': '#D9027D', '7号线': '#F97F00', '8号线': '#0094D8',
    '9号线': '#71C5E8', '10号线': '#C6AFD4', '11号线': '#7A1F3D', '12号线': '#007B5F',
    '13号线': '#E999C0', '14号线': '#827A04', '15号线': '#BBA786', '16号线': '#32D2CA',
    '17号线': '#BC796D', '18号线': '#C4984F', '磁浮线': '#008B9A', '市域机场线': '#2A6BB2', '浦江线': '#999999'
  };
  return COLORS[name] || '#36b37e';
}

const TRANSFER_DESTINATIONS = {
  '1号线': '上海火车站', '2号线': '张江高科', '3号线': '江湾镇', '4号线': '上海火车站',
  '5号线': '奉贤新城', '6号线': '东方体育中心', '7号线': '花木路', '8号线': '市光路',
  '9号线': '曹路', '10号线': '虹桥火车站', '11号线': '嘉定北', '12号线': '金海路',
  '13号线': '张江路', '14号线': '桂桥路', '15号线': '紫竹高新区', '16号线': '滴水湖',
  '17号线': '东方绿舟', '18号线': '航头', '磁浮线': '浦东国际机场',
  '市域机场线': '虹桥2号航站楼', '浦江线': '汇臻路'
};

function transferDirectionOf(name) {
  return TRANSFER_DESTINATIONS[name] || '换乘站台';
}

function texTransferPortalSign(trName, arrow = '↑', stationName = '', destination = transferDirectionOf(trName)) {
  const key = ['trportal2', trName, arrow, stationName, destination].join('_');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1024, H = 192;
  const [c, x] = cv2dScaled(W, H);
  const col = trColorOf(trName);
  x.fillStyle = '#090f14'; x.fillRect(0, 0, W, H);
  x.fillStyle = col; x.fillRect(0, 0, W, 12);
  x.strokeStyle = 'rgba(255,255,255,0.22)'; x.lineWidth = 2;
  x.strokeRect(4, 16, W - 8, H - 20);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#f2f7fa'; x.font = '800 68px "Microsoft YaHei",sans-serif';
  x.fillText(arrow, 56, 102);
  x.fillStyle = col;
  x.beginPath(); x.roundRect(104, 42, 180, 100, 12); x.fill();
  x.fillStyle = '#071014';
  x.font = trName.length > 3 ? '800 32px "Microsoft YaHei",sans-serif' : '800 44px "Microsoft YaHei",sans-serif';
  x.fillText(trName, 194, 94);
  x.textAlign = 'left';
  x.fillStyle = '#9bb2bf'; x.font = '600 24px "Microsoft YaHei",sans-serif';
  x.fillText((stationName || '换乘车站') + ' · 换乘指引', 316, 46);
  const guide = '前往 ' + trName + '（往' + destination + '方向）';
  const guideSize = Math.max(24, Math.min(40, 660 / guide.length));
  x.fillStyle = '#ffffff'; x.font = `800 ${guideSize}px "Microsoft YaHei",sans-serif`;
  x.fillText(guide, 316, 105);
  x.fillStyle = '#9bb2bf'; x.font = '600 20px "Segoe UI",sans-serif';
  x.fillText('INTERCHANGE · 请沿通道前行', 316, 158);
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

/* ---------------- 换乘导向立柱 / 地面箭头 / 消防箱贴图 ---------------- */
function texTransferTotem(st, line) {
  const key = 'trtotem_' + st.zh + (st.tr || []).join('');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 1024;
  const [c, x] = cv2dScaled(W, H);
  x.fillStyle = '#0a1015'; x.fillRect(0, 0, W, H);
  x.fillStyle = line.color; x.fillRect(0, 0, W, 16);
  x.fillStyle = '#eef6fa'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '800 54px "Microsoft YaHei",sans-serif';
  x.fillText(st.zh, W / 2, 92);
  x.fillStyle = '#8fb0c2'; x.font = '500 21px "Segoe UI",sans-serif';
  x.fillText((st.en || '').toUpperCase(), W / 2, 130);
  x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(36, 160); x.lineTo(W - 36, 160); x.stroke();
  x.fillStyle = '#ffffff'; x.font = '800 44px "Microsoft YaHei",sans-serif';
  x.fillText('换  乘', W / 2, 210);
  x.fillStyle = '#8fb0c2'; x.font = '500 18px "Segoe UI",sans-serif';
  x.fillText('INTERCHANGE', W / 2, 244);
  const list = (st.tr || []).slice(0, 4);
  for (let i = 0; i < list.length; i++) {
    const y0 = 272 + i * 172;
    const col = trColorOf(list[i]);
    x.fillStyle = col; x.beginPath(); x.roundRect(40, y0, 432, 144, 14); x.fill();
    x.fillStyle = '#0a1015'; x.textAlign = 'left';
    const label = list[i].replace('号线', '');
    x.font = label.length > 2 ? '800 46px "Microsoft YaHei",sans-serif' : '800 68px "Microsoft YaHei",sans-serif';
    x.fillText(label, 70, y0 + 62);
    if (list[i].indexOf('号线') > 0) {
      x.font = '600 26px "Microsoft YaHei",sans-serif';
      x.fillText('号线', 70, y0 + 110);
    }
    const destination = '往' + transferDirectionOf(list[i]) + '方向';
    x.font = `700 ${destination.length > 11 ? 19 : 23}px "Microsoft YaHei",sans-serif`;
    x.fillText(destination, 166, y0 + 70);
    x.textAlign = 'right'; x.font = '800 46px "Microsoft YaHei",sans-serif';
    x.fillText('↗', 438, y0 + 106);
  }
  x.textAlign = 'center'; x.fillStyle = '#9fb6c2';
  x.font = '600 23px "Microsoft YaHei",sans-serif';
  x.fillText('沿换乘通道前往对应站台', W / 2, H - 48);
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

function texTransferWayfinding(st, line, doors) {
  const key = 'trwayfinding_' + st.zh + '_' + doors.map(d => d.line + d.dir).join('_');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 1280, H = 256;
  const [c, x] = cv2dScaled(W, H);
  x.fillStyle = '#081117'; x.fillRect(0, 0, W, H);
  x.fillStyle = line.color; x.fillRect(0, 0, W, 8);
  x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillStyle = '#f2f7fa'; x.font = '800 34px "Microsoft YaHei",sans-serif';
  x.fillText(st.zh, 26, 39);
  x.fillStyle = '#91a9b7'; x.font = '600 18px "Segoe UI",sans-serif';
  x.fillText('TRANSFER / EXIT', 310, 41);
  x.fillStyle = '#176b48';
  x.beginPath(); x.roundRect(886, 16, 366, 46, 9); x.fill();
  x.fillStyle = '#ffffff'; x.font = '700 25px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center'; x.fillText('1号口   2号口   3号口   →', 1069, 40);
  const doorArrow = { N: '↑', S: '↓', E: '→', W: '←' };
  const rows = Math.max(1, Math.ceil(doors.length / 2));
  const rowH = Math.min(60, 116 / rows);
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    const col = i % 2, row = Math.floor(i / 2);
    const left = 24 + col * 628, cy = 78 + row * rowH + rowH / 2;
    const color = trColorOf(d.line);
    x.textAlign = 'center'; x.fillStyle = '#f4f8fa';
    x.font = '800 35px "Microsoft YaHei",sans-serif';
    x.fillText(doorArrow[d.dir] || '↑', left + 20, cy);
    x.fillStyle = color;
    x.beginPath(); x.roundRect(left + 46, cy - 22, 112, 44, 8); x.fill();
    x.fillStyle = '#071014'; x.font = d.line.length > 3 ? '800 21px "Microsoft YaHei",sans-serif' : '800 27px "Microsoft YaHei",sans-serif';
    x.fillText(d.line, left + 102, cy + 1);
    const destination = '往' + transferDirectionOf(d.line) + '方向';
    x.textAlign = 'left'; x.fillStyle = '#eef5f8';
    x.font = `700 ${destination.length > 11 ? 22 : 26}px "Microsoft YaHei",sans-serif`;
    x.fillText(destination, left + 178, cy + 1);
  }
  x.fillStyle = '#12232c'; x.fillRect(0, 202, W, 54);
  x.textAlign = 'left'; x.fillStyle = '#8ed8ff';
  x.font = '700 25px "Microsoft YaHei",sans-serif';
  x.fillText('♿ 无障碍电梯  ←', 28, 230);
  x.fillStyle = '#f3f7f9'; x.fillText('卫生间  →', 420, 230);
  x.fillStyle = '#9eb4c0'; x.font = '600 19px "Segoe UI",sans-serif';
  x.fillText('ACCESSIBLE LIFT / TOILET', 760, 231);
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

function texTransferFloorArrow(col) {
  const key = 'trarrow_' + col;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 256, H = 512;
  const [c, x] = cv2d(W, H);
  x.clearRect(0, 0, W, H);
  // 深色导向地贴底版（在浅色地面上才看得清）
  x.fillStyle = 'rgba(12,20,26,.86)';
  x.beginPath(); x.roundRect(26, 20, W - 52, H - 40, 26); x.fill();
  x.strokeStyle = col; x.lineWidth = 8;
  x.beginPath(); x.roundRect(30, 24, W - 60, H - 48, 24); x.stroke();
  // 线路色块
  x.fillStyle = col;
  x.beginPath(); x.roundRect(88, 54, 80, 56, 10); x.fill();
  // 白色下行箭头（画布向下 = 通道前进方向）
  x.fillStyle = '#f4f9fc';
  x.beginPath();
  x.moveTo(128, 472); x.lineTo(206, 352); x.lineTo(158, 352);
  x.lineTo(158, 150); x.lineTo(98, 150); x.lineTo(98, 352);
  x.lineTo(50, 352); x.closePath(); x.fill();
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}

function texFireCabinet() {
  const key = 'firecab';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 256, H = 320;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#941f1f'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 4; x.strokeRect(10, 10, W - 20, H - 20);
  x.fillStyle = '#ffffff'; x.textAlign = 'center';
  x.font = '800 44px "Microsoft YaHei",sans-serif';
  x.fillText('消防栓', W / 2, 122);
  x.font = '700 28px "Segoe UI",sans-serif';
  x.fillText('FIRE HYDRANT', W / 2, 168);
  x.font = '800 40px "Segoe UI",sans-serif';
  x.fillText('119', W / 2, 216);
  x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(76, 246, 104, 5);
  const t = toTex(c);
  TEX_CACHE.set(key, t);
  return t;
}


function buildOuterTransferPassage(g, st, line, underground, pt, H, platHalf, opts = {}) {
  // 侧式/双岛站换乘通道沿 -X 外侧站台端头延伸（x = -outerCx，严格位于正线轨道 x∈[-7.4,+7.4] 之外）
  const outerCx = opts.outerCx || 9.32;
  const xOff = -outerCx;
  const W = 3.56;
  const HH = 3.3;
  const zA = platHalf, zM = platHalf + 14, zB = platHalf + 24;
  const corrLen = zB - zA, corrMid = (zA + zB) / 2;
  const trNames = [...new Set(st.tr)];
  const routeIdxOf = name => (typeof transferRouteFor === 'function' ? transferRouteFor(name) : -1);
  const doorSlots = [{ x: xOff, z: zB - 0.55, dir: 'N' }];
  for (let i = 1; i < trNames.length; i++) {
    doorSlots.push({ x: xOff - (W / 2 - 0.16), z: zM + 2.5 + (i - 1) * 4.2, dir: 'W' });
  }
  const doors = trNames.map((name, i) => ({
    line: name, routeIdx: routeIdxOf(name),
    x: doorSlots[i].x, z: doorSlots[i].z, dir: doorSlots[i].dir,
    label: name + ' 换乘通道'
  }));

  const wallMat = underground ? MAT.stationWall : MAT.concrete;
  const vaultMat = MAT.vaultCeil || wallMat;
  const lineBandMat = sharedMat(`tr_band_${line.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.45, metalness: 0.15,
    emissive: new THREE.Color(line.color), emissiveIntensity: 0.28
  }));
  const trPrimaryCol = trColorOf(trNames[0]);
  const trBandMat = sharedMat(`tr_band_${trPrimaryCol}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(trPrimaryCol), roughness: 0.42, metalness: 0.15,
    emissive: new THREE.Color(trPrimaryCol), emissiveIntensity: 0.30
  }));

  // 地板、拱顶、入口门套与双侧墙（东侧紧邻站台侧线护栏，西侧外墙向站外留门洞）
  pbox(g, W, 0.16, corrLen, MAT.platform, xOff, pt - 0.08, corrMid);
  pbox(g, W + 0.36, 0.22, corrLen, wallMat, xOff, pt + HH + 0.44, corrMid);
  pmesh(g, ARCH_FRAME(W - 0.22, 2.35, 0.48, 0.65, 0.20), MAT.darkMetal, xOff, pt, zA + 0.22);
  pmesh(g, VAULT(W - 0.32, corrLen, 0.56, 16), vaultMat, xOff, pt + HH - 0.16, corrMid);
  pbox(g, 0.18, HH, corrLen, wallMat, xOff + W / 2, pt + HH / 2, corrMid);
  pbox(g, 0.14, 1.0, corrLen, MAT.metal, xOff + W / 2 - 0.08, pt + 0.50, corrMid);
  pbox(g, 0.05, 0.14, corrLen, lineBandMat, xOff + W / 2 - 0.10, pt + 1.12, corrMid);
  pbox(g, 0.05, 0.12, corrLen, trBandMat, xOff + W / 2 - 0.10, pt + 1.28, corrMid);
  pbox(g, 0.18, HH, corrLen, wallMat, xOff - W / 2, pt + HH / 2, corrMid);
  pbox(g, 0.14, 1.0, corrLen, MAT.metal, xOff - W / 2 + 0.08, pt + 0.50, corrMid);
  pbox(g, 0.05, 0.14, corrLen, lineBandMat, xOff - W / 2 + 0.10, pt + 1.12, corrMid);
  pbox(g, 0.05, 0.12, corrLen, trBandMat, xOff - W / 2 + 0.10, pt + 1.28, corrMid);
  pbox(g, W + 0.2, HH, 0.22, wallMat, xOff, pt + HH / 2, zB);
  pbox(g, 0.26, 0.05, corrLen - 0.8, MAT.strip, xOff, pt + HH - 0.06, corrMid);
  pbox(g, 0.30, 0.014, corrLen - 1.0, MAT.tactile, xOff, pt + 0.007, corrMid);

  if (!underground && st.y > 1.2) {
    const pierH = st.y + pt - 0.20;
    for (const pz2 of [zA + 6, zM + 3, zB - 3]) {
      pmesh(g, CYL(0.42, pierH, 12), MAT.concrete, xOff, pt - 0.20 - pierH / 2, pz2);
    }
  }

  const doorArrow = { N: '↑', S: '↓', E: '→', W: '←' };
  for (const d of doors) {
    const col = trColorOf(d.line);
    const dMat = sharedMat(`tr_door_${col}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(col), roughness: 0.42, metalness: 0.18,
      emissive: new THREE.Color(col), emissiveIntensity: 0.24
    }));
    const sTex = texTransferPortalSign(d.line, doorArrow[d.dir], st.zh, transferDirectionOf(d.line));
    const sMat = sharedMat(`tr_portal_${d.line}_${d.dir}_${st.zh}`, () => new THREE.MeshStandardMaterial({
      map: sTex, roughness: 0.38, emissive: 0xffffff, emissiveMap: sTex, emissiveIntensity: 0.28
    }));
    const grp = new THREE.Group();
    grp.position.set(d.x, pt, d.z);
    grp.rotation.y = d.dir === 'W' ? -PI / 2 : 0;
    const arch = new THREE.Mesh(ARCH_FRAME(2.6, 2.1, 0.30, 0.55, 0.18), dMat);
    arch.position.z = -0.15;
    grp.add(arch);
    const lintel = new THREE.Mesh(RBOX(2.96, 0.46, 0.32, 0.05), MAT.darkMetal);
    lintel.position.set(0, 2.75, 0);
    grp.add(lintel);
    pplane(grp, 2.74, 0.40, sMat, 0, 2.75, -0.17, PI);
    pbox(grp, 2.4, 2.05, 0.06, MAT.pavilionGlass || MAT.psdGlass, 0, 1.04, 0.02);
    pbox(grp, 2.6, 0.04, 0.14, MAT.strip, 0, 0.02, -0.02);
    g.add(grp);
  }

  const tex = texTransferWayfinding(st, line, doors);
  const mat = sharedMat(`tr_wf_${line.id}_${st.zh}`, () => new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.30
  }));
  for (const sz of [zA + 0.65, zM]) {
    const lightbox = new THREE.Mesh(RBOX(2.86, 0.66, 0.14, 0.06), MAT.darkMetal);
    lightbox.position.set(xOff, pt + 2.58, sz);
    g.add(lightbox);
    pplane(g, 2.74, 0.58, mat, xOff, pt + 2.58, sz - 0.08, PI);
    pplane(g, 2.74, 0.58, mat, xOff, pt + 2.58, sz + 0.08, 0);
  }

  return { zA, zM, zB, outerPlat: true, xOff, halfW: W / 2 - 0.22, corrHalfW: W / 2, hallHalfW: W / 2, doors };
}

function buildTransferPassage(g, st, line, underground, pt, H, platHalf = 70, opts = {}) {
  const zA = platHalf, zM = platHalf + 21, zB = platHalf + 33;  // zA..zM 双向换乘长廊，zM..zB 换乘分流大厅
  if (!st.tr || !st.tr.length) return { zA, zM, zB, outerPlat: !!opts.outerPlat, xOff: 0, corrHalfW: 3.2, hallHalfW: 3.6, doors: [] };
  if (opts.outerPlat) {
    return buildOuterTransferPassage(g, st, line, underground, pt, H, platHalf, opts);
  }
  // 岛式站换乘长廊与大厅严格约束在双正线净空内（|x| <= 3.70 m < 列车包络 4.22 m），绝不侵占轨行区
  const platHalfW = opts.platHalfW || 4.0;
  const W = Math.min(6.4, (platHalfW - 0.25) * 2);
  const W2 = Math.min(7.4, (platHalfW - 0.05) * 2);
  const HH = 3.4, HH2 = 3.7;
  const DOOR_HALF = Math.min(1.50, W2 * 0.205);
  const DOOR_SPAN = DOOR_HALF - 0.08;

  // 换乘门锚点：每条线路唯一一扇门，槽位按契约由正前 → 左右 → 走廊补门排布
  const frontDoorX = Math.min(1.76, W2 * 0.24);
  const sideDoorX = W2 / 2 - 0.16;
  const doorSlots = [
    { x: -frontDoorX, z: zB - 0.6, dir: 'N' },
    { x: frontDoorX, z: zB - 0.6, dir: 'N' },
    { x: -sideDoorX, z: zM + 6.0, dir: 'W' },
    { x: sideDoorX, z: zM + 6.0, dir: 'E' }
  ];
  const trNames = [...new Set(st.tr)];
  for (let i = doorSlots.length; i < trNames.length; i++) {
    const k = Math.floor((i - doorSlots.length) / 2);
    const side = (i - doorSlots.length) % 2 === 0 ? -1 : 1;
    doorSlots.push({ x: side * (W / 2 - 0.14), z: (zA + 9) - k * 5.0, dir: side < 0 ? 'W' : 'E' });
  }
  const routeIdxOf = name => (typeof transferRouteFor === 'function' ? transferRouteFor(name) : -1);
  const doors = trNames.map((name, i) => ({
    line: name, routeIdx: routeIdxOf(name),
    x: doorSlots[i].x, z: doorSlots[i].z, dir: doorSlots[i].dir,
    label: name + ' 换乘通道'
  }));

  // 墙体留洞区间的通用工具：给出某侧墙在 [z0,z1] 内需要保留的实体段
  const doorZsOnSide = (side, z0, z1) => doors
    .filter(d => d.dir === (side < 0 ? 'W' : 'E') && d.z >= z0 && d.z <= z1)
    .map(d => d.z).sort((a, b) => a - b);
  const wallSpans = (side, z0, z1) => {
    const out = [];
    let start = z0;
    for (const dz of doorZsOnSide(side, z0, z1)) {
      const a = Math.max(z0, dz - DOOR_HALF), b = Math.min(z1, dz + DOOR_HALF);
      if (a - start > 0.02) out.push({ a: start, b: a });
      start = Math.max(start, b);
    }
    if (z1 - start > 0.02) out.push({ a: start, b: z1 });
    return out;
  };
  const wallStrip = (side, xBase, dx, w, h, y, mat, z0 = zA, z1 = zM) => {
    for (const sp of wallSpans(side, z0, z1)) {
      pbox(g, w, h, sp.b - sp.a, mat, side * (xBase - dx), y, (sp.a + sp.b) / 2);
    }
  };
  const inDoorGap = (side, z, half) => doors.some(d =>
    d.dir === (side < 0 ? 'W' : 'E') && Math.abs(d.z - z) < DOOR_HALF + half);
  const wallMat = underground ? MAT.stationWall : MAT.concrete;
  const vaultMat = MAT.vaultCeil || wallMat;
  const lineBandMat = sharedMat(`tr_band_${line.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.45, metalness: 0.15,
    emissive: new THREE.Color(line.color), emissiveIntensity: 0.28
  }));
  const trPrimaryCol = trColorOf(st.tr[0]);
  const ceilPanelMat = sharedMat('tr_ceil_panel', () => new THREE.MeshStandardMaterial({
    color: 0xb2babd, roughness: 0.62, metalness: 0.16,
    emissive: new THREE.Color('#4a5256'), emissiveIntensity: 0.34
  }));
  const trBandMat = sharedMat(`tr_band_${trPrimaryCol}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(trPrimaryCol), roughness: 0.42, metalness: 0.15,
    emissive: new THREE.Color(trPrimaryCol), emissiveIntensity: 0.30
  }));

  // 1. 双向换乘长廊（z = 70..91）：拱形石材过渡门冠 + 弧形铝板拱顶 + 横向声学肋梁
  const corrLen = zM - zA, corrMid = (zA + zM) / 2;
  pbox(g, W, 0.16, corrLen, MAT.platform, 0, pt - 0.08, corrMid);
  pbox(g, W + 0.4, 0.24, corrLen, wallMat, 0, pt + HH + 0.62, corrMid);
  // 站台端入口立体门套（无缝对接站台端墙封板，消除突变台阶感）
  pmesh(g, ARCH_FRAME(W - 0.24, 2.38, 0.56, 0.85, 0.24), MAT.darkMetal, 0, pt, zA + 0.24);
  pmesh(g, RBOX(W + 0.08, 0.02, 0.28, 0.008), MAT.metal, 0, pt + 0.01, zA + 0.12);
  const trOccl = [];
  // 走廊拱顶与线性灯槽折边
  pmesh(g, VAULT(W - 0.48, corrLen, 0.78, 20), vaultMat, 0, pt + 3.26, corrMid);
  const ribPs = [];
  for (let rz = zA + 1.1; rz <= zM - 0.6; rz += 2.15) ribPs.push({ x: 0, y: pt + 3.24, z: rz });
  trOccl.push(addFacilityInstances(g, VAULT_RIB(W - 0.52, 0.72, 0.10, 0.12, 18), MAT.darkMetal, ribPs));

  // 两侧墙、不锈钢护壁、圆角扶手、双线路色腰带与广告灯箱（遇门洞整段断开）
  const pilasterPs = [], railWallPs = [];
  for (const side of [-1, 1]) {
    wallStrip(side, W / 2, 0, 0.20, HH, pt + HH / 2, wallMat);
    wallStrip(side, W / 2, 0.10, 0.06, 0.22, pt + 0.11, MAT.darkMetal);
    wallStrip(side, W / 2, 0.10, 0.05, 0.14, pt + 1.12, lineBandMat);
    wallStrip(side, W / 2, 0.10, 0.05, 0.12, pt + 1.28, trBandMat);
    wallStrip(side, W / 2, 0.08, 0.16, 1.04, pt + 0.52, MAT.metal);
    for (const sp of wallSpans(side, zA, zM)) {
      const sl = sp.b - sp.a - 0.4;
      if (sl > 0.4) railWallPs.push({ x: side * (W / 2 - 0.19), y: pt + 0.90, z: (sp.a + sp.b) / 2, scaleZ: sl, rotationX: PI / 2 });
    }
    for (let pz = zA + 1.2; pz < zM - 0.4; pz += 4.3) {
      if (inDoorGap(side, pz, 0.16)) continue;
      if (Math.abs(pz - (zA + 5.8)) < 2.45 || Math.abs(pz - (zA + 15.0)) < 2.45) continue;
      pilasterPs.push({ x: side * (W / 2 - 0.10), y: pt + HH / 2, z: pz });
    }
    const adMat = sharedMat(`tr_ad_${side > 0 ? 1 : 3}`, () => new THREE.MeshStandardMaterial({
      map: texAd(side > 0 ? 1 : 3), roughness: 0.5, emissive: 0xffffff,
      emissiveMap: texAd(side > 0 ? 1 : 3), emissiveIntensity: 0.28
    }));
    for (const az of [zA + 5.8, zA + 15.0]) {
      if (inDoorGap(side, az, 2.28)) continue;
      pmesh(g, RBOX(0.14, 1.48, 4.58, 0.04, 1), MAT.darkMetal, side * (W / 2 - 0.11), pt + 1.98, az);
      pplane(g, 4.4, 1.3, adMat, side * (W / 2 - 0.19), pt + 1.98, az, side > 0 ? -PI / 2 : PI / 2);
    }
  }
  trOccl.push(
    addFacilityInstances(g, RBOX(0.12, HH - 0.1, 0.16, 0.03, 1), MAT.metal, pilasterPs),
    addFacilityInstances(g, CYL(0.025, 1, 10), MAT.metal, railWallPs)
  );
  // 走廊拱腰侧向铝板折边 + 柔光洗墙灯槽 + 嵌入式圆形筒灯
  for (const side of [-1, 1]) {
    pbox(g, 0.46, 0.10, corrLen, ceilPanelMat, side * (W / 2 - 0.24), pt + 3.23, corrMid);
    pbox(g, 0.16, 0.04, corrLen - 0.4, MAT.strip, side * (W / 2 - 0.40), pt + 3.26, corrMid);
  }
  const downlightBezelPs = [], downlightGlowPs = [];
  for (let z = zA + 2.2; z < zM - 0.8; z += 3.1) {
    for (const sx of [-1, 1]) {
      downlightBezelPs.push({ x: sx * 2.35, y: pt + 3.40, z });
      downlightGlowPs.push({ x: sx * 2.35, y: pt + 3.38, z });
    }
  }
  trOccl.push(
    addFacilityInstances(g, CYL(0.18, 0.05, 16), MAT.darkMetal, downlightBezelPs),
    addFacilityInstances(g, CYL(0.13, 0.03, 16), MAT.stripCool, downlightGlowPs)
  );

  // 墙面细节：踢脚线、搪瓷板竖缝、检修门、疏散指示、通风百叶与消防栓箱
  const exitTex = texExitSign();
  const exitSignMat = sharedMat('tr_exit_sign', () => new THREE.MeshStandardMaterial({
    map: exitTex, emissive: 0xffffff, emissiveMap: exitTex, emissiveIntensity: 0.42, roughness: 0.42
  }));
  for (const side of [-1, 1]) {
    wallStrip(side, W / 2, 0.115, 0.05, 0.10, pt + 0.05, MAT.darkMetal);
    for (let jz = zA + 3.2; jz < zM - 1.2; jz += 3.6) {
      if (inDoorGap(side, jz, 0.10)) continue;
      pbox(g, 0.02, HH - 1.55, 0.035, MAT.darkMetal, side * (W / 2 - 0.112), pt + HH / 2 + 0.34, jz);
    }
    for (const ez of [zA + 4.6, zM - 3.2]) {
      if (inDoorGap(side, ez, 0.31)) continue;
      pplane(g, 0.62, 0.24, exitSignMat, side * (W / 2 - 0.13), pt + 0.52, ez, side > 0 ? -PI / 2 : PI / 2);
    }
    if (!inDoorGap(side, zA + 9.6, 0.34)) {
      pmesh(g, RBOX(0.04, 0.94, 0.66, 0.02, 1), MAT.darkMetal, side * (W / 2 - 0.12), pt + 1.06, zA + 9.6);
      pmesh(g, RBOX(0.03, 0.84, 0.56, 0.015, 1), MAT.concreteDark, side * (W / 2 - 0.132), pt + 1.06, zA + 9.6);
    }
    for (const vz of [zA + 2.4, zA + 10.6, zM - 1.4]) {
      if (inDoorGap(side, vz, 0.44)) continue;
      pbox(g, 0.06, 0.64, 0.88, MAT.darkMetal, side * (W / 2 - 0.115), pt + 2.62, vz);
      for (let k = 0; k < 6; k++) {
        pbox(g, 0.10, 0.035, 0.78, MAT.metal, side * (W / 2 - 0.10), pt + 2.36 + k * 0.10, vz);
      }
    }
  }
  // 消防栓箱（左墙）
  const fireTex = texFireCabinet();
  const fireSignMat = sharedMat('tr_fire_sign', () => new THREE.MeshStandardMaterial({
    map: fireTex, emissive: 0xffffff, emissiveMap: fireTex, emissiveIntensity: 0.25, roughness: 0.5
  }));
  if (!inDoorGap(-1, zA + 6.8, 0.39)) {
    pmesh(g, RBOX(0.17, 1.08, 0.78, 0.03, 1), MAT.darkMetal, -W / 2 + 0.09, pt + 1.34, zA + 6.8);
    pplane(g, 0.66, 0.98, fireSignMat, -W / 2 + 0.18, pt + 1.34, zA + 6.8, PI / 2);
  }

  // 中央双向客流分流钢化玻璃不锈钢护栏（圆柱立柱 + 底座法兰 + 玻璃镶板 + 圆润扶手）
  const railSpan = 16.0, railMid = zA + 10.5;
  pmesh(g, RBOX(0.07, 0.048, railSpan, 0.022, 1), MAT.metal, 0, pt + 0.94, railMid);
  pmesh(g, RBOX(0.045, 0.035, railSpan, 0.015, 1), MAT.metal, 0, pt + 0.32, railMid);
  const railPostPs = [], railBasePs = [], railGlassPs = [];
  for (let rz = zA + 2.5; rz <= zA + 18.5; rz += 2.66) {
    railPostPs.push({ x: 0, y: pt + 0.47, z: rz });
    railBasePs.push({ x: 0, y: pt + 0.015, z: rz });
    if (rz < zA + 18.0) railGlassPs.push({ x: 0, y: pt + 0.62, z: rz + 1.33 });
  }
  trOccl.push(
    addFacilityInstances(g, CYL(0.030, 0.94, 12), MAT.metal, railPostPs),
    addFacilityInstances(g, CYL(0.072, 0.03, 12), MAT.darkMetal, railBasePs),
    addFacilityInstances(g, RBOX(0.022, 0.54, 2.48, 0.008, 1), MAT.concourseGlass || MAT.pavilionGlass || MAT.psdGlass, railGlassPs)
  );

  // 左右分流车道地面换乘导向色带（严格分置盲道两侧，消除Z冲突穿插）
  for (const gz of [zA + 2.0, zA + 6.5, zA + 11.0, zA + 15.5, zA + 19.5]) {
    pbox(g, 1.15, 0.014, 0.22, trBandMat, 1.65, pt + 0.007, gz);
    pbox(g, 1.15, 0.014, 0.22, MAT.safety, -1.65, pt + 0.007, gz);
  }

  // 地面：中央分流分段盲道（遇到方向地贴自动断开，告别重叠撕裂）与墙边防滑收边条
  const arrowZs = [zA + 3.2, zA + 9.2, zA + 15.2, zM - 2.6];
  const arrowHalf = 1.55;
  let tacCur = zA + 0.7;
  for (const az of arrowZs) {
    const segEnd = az - arrowHalf;
    if (segEnd - tacCur > 0.25) {
      pbox(g, 0.36, 0.014, segEnd - tacCur, MAT.tactile, 0, pt + 0.007, (tacCur + segEnd) / 2);
    }
    tacCur = az + arrowHalf;
  }
  if (zM - 0.7 - tacCur > 0.25) {
    pbox(g, 0.36, 0.014, zM - 0.7 - tacCur, MAT.tactile, 0, pt + 0.007, (tacCur + zM - 0.7) / 2);
  }
  for (const side of [-1, 1]) {
    pbox(g, 0.10, 0.012, corrLen - 0.6, MAT.darkMetal, side * (W / 2 - 0.20), pt + 0.006, corrMid);
  }
  const arrowMat = sharedMat(`tr_floor_arr_${trPrimaryCol}`, () => new THREE.MeshBasicMaterial({
    map: texTransferFloorArrow(trPrimaryCol), transparent: true, toneMapped: false,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, opacity: 0.92
  }));
  trOccl.push(addFacilityInstances(g, UNIT_PLANE, arrowMat, arrowZs.map(az => ({
    x: 0, y: pt + 0.018, z: az, scaleX: 1.36, scaleY: 2.72, rotationX: -PI / 2, rotationZ: PI
  }))));

  // 2. 换乘分流大厅（宽度严格收敛在双线轨行区净空之内）：多线换乘门洞与圆顶藻井大厅
  const hallLen = zB - zM, hallMid = (zM + zB) / 2;

  // 大厅顶板（留出中央圆形藻井开洞 + 圆孔收口环填补方洞四角，彻底消除悬空缝隙）
  const cofferR = Math.min(2.65, W2 * 0.35);
  const frontDepth = (hallMid - cofferR) - zM;
  const backDepth = zB - (hallMid + cofferR);
  const sideBandW = Math.max(0.25, (W2 + 0.4) / 2 - cofferR);
  pbox(g, W2 + 0.4, 0.24, frontDepth, wallMat, 0, pt + HH2 + 0.12, zM + frontDepth / 2);
  pbox(g, W2 + 0.4, 0.24, backDepth, wallMat, 0, pt + HH2 + 0.12, zB - backDepth / 2);
  for (const side of [-1, 1]) {
    pbox(g, sideBandW, 0.24, cofferR * 2, wallMat, side * (cofferR + sideBandW / 2), pt + HH2 + 0.12, hallMid);
  }
  const collarKey = `oculus_collar_${cofferR.toFixed(2)}`;
  const collarGeo = SHAPE_CACHE.get(collarKey) || (() => {
    const cg = new THREE.RingGeometry(cofferR - 0.02, cofferR * 1.48, 48);
    SHAPE_CACHE.set(collarKey, cg);
    return cg;
  })();
  const cofferCollar = pmesh(g, collarGeo, wallMat, 0, pt + HH2 - 0.002, hallMid);
  cofferCollar.rotation.x = PI / 2;
  // 退台藻井穹顶穹盖 + 贴顶金属收边环 + 环形漫反射光槽 + 穹内放射状格栅肋条
  pbox(g, cofferR * 2 + 0.6, 0.18, cofferR * 2 + 0.6, wallMat, 0, pt + HH2 + 0.50, hallMid);
  const cofferWall = pmesh(g, ARC_GLASS(cofferR, 0.46, 0, PI * 2, 48), ceilPanelMat, 0, pt + HH2 + 0.22, hallMid);
  const cofferTrim = pmesh(g, TORUS(cofferR, 0.065, 48, 10), MAT.darkMetal, 0, pt + HH2 + 0.01, hallMid);
  cofferTrim.rotation.x = PI / 2;
  const cofferCove = pmesh(g, TORUS(cofferR - 0.10, 0.045, 48, 8), MAT.strip, 0, pt + HH2 + 0.26, hallMid);
  cofferCove.rotation.x = PI / 2;
  const cofferCenterCap = new THREE.Mesh(CYL(0.75, 0.08, 24), MAT.darkMetal);
  cofferCenterCap.position.set(0, pt + HH2 + 0.36, hallMid); g.add(cofferCenterCap);
  const spokePs = [];
  const lampRx = Math.min(3.0, W2 * 0.40);
  for (let a = 0; a < 8; a++) {
    const ang = a * PI / 4;
    spokePs.push({ x: Math.sin(ang) * (cofferR * 0.62), y: pt + HH2 + 0.34, z: hallMid + Math.cos(ang) * (cofferR * 0.62), rotationY: ang });
    pbox(g, 0.42, 0.04, 0.42, MAT.darkMetal, Math.sin(ang) * lampRx, pt + HH2 - 0.02, hallMid + Math.cos(ang) * 3.8);
    pbox(g, 0.30, 0.02, 0.30, MAT.stripCool, Math.sin(ang) * lampRx, pt + HH2 - 0.036, hallMid + Math.cos(ang) * 3.8);
  }
  trOccl.push(addFacilityInstances(g, RBOX(0.08, 0.08, cofferR * 0.66, 0.02, 1), MAT.metal, spokePs));

  // 扩宽段侧向连接肩墙 + 两侧换乘门洞封堵（精确非重叠尺寸，杜绝共面 Z-fighting 三角噪斑）
  const shW = Math.max(0.1, (W2 - W) / 2);
  for (const side of [-1, 1]) {
    const sx = side * (W / 2 + shW / 2);
    pbox(g, shW + 0.16, HH2, 0.22, wallMat, sx, pt + HH2 / 2, zM);
    pbox(g, shW + 0.16, 1.04, 0.26, MAT.metal, sx, pt + 0.52, zM + 0.02);
    wallStrip(side, W2 / 2, 0, 0.22, HH2, pt + HH2 / 2, wallMat, zM, zB);
    wallStrip(side, W2 / 2, 0.12, 0.06, 0.16, pt + 1.22, trBandMat, zM, zB);
    pbox(g, 0.26, 0.05, hallLen - 1.2, MAT.strip, side * (W2 / 2 - 0.45), pt + HH2 - 0.04, hallMid);
    for (const dz of doorZsOnSide(side, zM, zB)) {
      pbox(g, 0.22, HH2 - 3.22, DOOR_HALF * 2, wallMat, side * W2 / 2, pt + 3.22 + (HH2 - 3.22) / 2, dz);
      for (const zs of [-1, 1]) {
        pbox(g, 0.20, 3.22, 0.20, wallMat, side * W2 / 2, pt + 1.61, dz + zs * (DOOR_HALF - 0.10));
      }
    }
  }
  // 后墙按正前门洞分段并封堵拱门上方空隙（严格无共面重叠）
  const backXs = doors.filter(d => d.dir === 'N').map(d => d.x).sort((a, b) => a - b);
  const backX0 = -(W2 - 0.22) / 2, backX1 = (W2 - 0.22) / 2;
  pbox(g, W2, 0.16, hallLen + 0.4, MAT.platform, 0, pt - 0.08, hallMid);
  let backStart = backX0;
  for (const dx of [...backXs, backX1]) {
    const a = Math.max(backX0, dx - (dx === backX1 ? 0 : DOOR_HALF));
    if (a - backStart > 0.02) {
      pbox(g, a - backStart, HH2, 0.25, wallMat, (backStart + a) / 2, pt + HH2 / 2, zB);
    }
    if (dx !== backX1) {
      pbox(g, DOOR_HALF * 2, HH2 - 3.22, 0.25, wallMat, dx, pt + 3.22 + (HH2 - 3.22) / 2, zB);
      for (const xs of [-1, 1]) {
        pbox(g, 0.20, 3.22, 0.23, wallMat, dx + xs * 1.70, pt + 1.61, zB);
      }
    }
    backStart = Math.max(backStart, Math.min(backX1, dx + DOOR_HALF));
  }

  // 大厅候车长椅（分段圆角座面 + 分隔扶手）、圆角双色垃圾箱、自助服务机与无障碍电梯厅门
  const benchMat = sharedMat('tr_bench', () => new THREE.MeshStandardMaterial({ color: 0xcfd6d9, roughness: 0.36, metalness: 0.65 }));
  const binBlue = sharedMat('tr_bin_blue', () => new THREE.MeshStandardMaterial({ color: 0x225a96, roughness: 0.5, metalness: 0.2, emissive: 0x071a30 }));
  const binGray = sharedMat('tr_bin_gray', () => new THREE.MeshStandardMaterial({ color: 0x4a5459, roughness: 0.55, metalness: 0.25 }));
  for (const bz of [zM + 3.4, zB - 3.6]) {
    for (const side of [-1, 1]) {
      if (inDoorGap(side, bz, 1.1)) continue;
      const bx = side * (W2 / 2 - 0.95);
      pbox(g, 0.08, 0.06, 2.20, MAT.darkMetal, bx, pt + 0.36, bz);
      for (const lz of [-0.88, 0.88]) pmesh(g, CYL(0.036, 0.38, 10), MAT.darkMetal, bx, pt + 0.19, bz + lz);
      for (let s = 0; s < 3; s++) {
        const sz = bz - 0.72 + s * 0.72;
        pmesh(g, RBOX(0.56, 0.06, 0.64, 0.025, 1), benchMat, bx, pt + 0.43, sz);
        const back = pmesh(g, RBOX(0.07, 0.38, 0.62, 0.025, 1), benchMat, side * (W2 / 2 - 0.66), pt + 0.66, sz);
        back.rotation.z = -side * 0.10;
      }
      for (const az of [-1.08, 0, 1.08]) {
        pmesh(g, RBOX(0.52, 0.08, 0.05, 0.02, 1), MAT.darkMetal, bx, pt + 0.54, bz + az);
      }
    }
  }
  for (const side of [-1, 1]) {
    pmesh(g, RBOX(0.46, 0.82, 0.50, 0.05, 1), binGray, side * (W2 / 2 - 0.55), pt + 0.41, zB - 1.3);
    pmesh(g, RBOX(0.42, 0.30, 0.44, 0.05, 1), binBlue, side * (W2 / 2 - 0.55), pt + 0.96, zB - 1.3);
    pmesh(g, RBOX(0.46, 0.06, 0.46, 0.025, 1), MAT.darkMetal, side * (W2 / 2 - 0.55), pt + 1.13, zB - 1.3);
  }
  const vendMat = sharedMat('tr_vend', () => new THREE.MeshStandardMaterial({ color: 0xdde5e8, roughness: 0.42, metalness: 0.22 }));
  const vendAdMat = sharedMat('tr_vend_ad', () => new THREE.MeshStandardMaterial({
    map: texAd(2), emissive: 0xffffff, emissiveMap: texAd(2), emissiveIntensity: 0.34, roughness: 0.42
  }));
  pmesh(g, RBOX(0.76, 1.94, 1.08, 0.06, 1), vendMat, -W2 / 2 + 0.47, pt + 0.97, zM + 1.6);
  pmesh(g, RBOX(0.08, 1.68, 0.88, 0.02, 1), MAT.darkMetal, -W2 / 2 + 0.82, pt + 1.02, zM + 1.6);
  pplane(g, 0.84, 1.50, vendAdMat, -W2 / 2 + 0.87, pt + 1.06, zM + 1.6, PI / 2);
  pmesh(g, RBOX(0.06, 0.24, 0.52, 0.02, 1), MAT.darkMetal, -W2 / 2 + 0.85, pt + 0.28, zM + 1.6);
  // 无障碍电梯（大厅左后角：嵌入式不锈钢门套 + 视窗中分厅门 + 呼梯显示板）
  const liftZ = zB - 2.3;
  const liftFace = -W2 / 2 + 0.16;
  const trLiftSignMat = sharedMat('tr_hall_lift_sign', () => new THREE.MeshStandardMaterial({
    map: texElevatorSign(false), emissive: 0xffffff, emissiveMap: texElevatorSign(false),
    emissiveIntensity: 0.36, roughness: 0.4
  }));
  pmesh(g, RBOX(0.32, 2.48, 2.18, 0.045, 1), MAT.darkMetal, liftFace - 0.09, pt + 1.24, liftZ);
  pmesh(g, RBOX(0.06, 2.08, 0.80, 0.015, 1), MAT.metal, liftFace + 0.04, pt + 1.04, liftZ - 0.42);
  pmesh(g, RBOX(0.06, 2.08, 0.80, 0.015, 1), MAT.metal, liftFace + 0.04, pt + 1.04, liftZ + 0.42);
  const trLiftGlassMat = MAT.concourseGlass || MAT.pavilionGlass || MAT.psdGlass;
  for (const ws of [-1, 1]) {
    pbox(g, 0.07, 1.25, 0.16, trLiftGlassMat, liftFace + 0.045, pt + 1.26, liftZ + ws * 0.22);
  }
  pbox(g, 0.025, 2.10, 0.025, MAT.darkMetal, liftFace + 0.075, pt + 1.05, liftZ);
  pmesh(g, RBOX(0.20, 0.03, 1.72, 0.01, 1), MAT.metal, liftFace + 0.08, pt + 0.015, liftZ);
  pmesh(g, RBOX(0.06, 0.28, 0.14, 0.02, 1), MAT.darkMetal, liftFace + 0.05, pt + 1.26, liftZ + 1.18);
  pbox(g, 0.04, 0.04, 0.04, MAT.stripCool, liftFace + 0.08, pt + 1.32, liftZ + 1.18);
  pplane(g, 0.72, 0.28, trLiftSignMat, liftFace + 0.09, pt + 2.26, liftZ, PI / 2);

  // 大厅中央四面换乘导向立柱（按 zM 动态锚定，适配 4/6/8 节编组不同站台长度）
  const pz = zM + 5.6;
  pmesh(g, RBOX(1.06, 0.22, 1.06, 0.04, 1), MAT.darkMetal, 0, pt + 0.11, pz);
  pmesh(g, RBOX(0.96, 0.12, 0.96, 0.03, 1), MAT.metal, 0, pt + 0.26, pz);
  pmesh(g, RBOX(0.88, 2.06, 0.88, 0.04, 1), MAT.darkMetal, 0, pt + 1.35, pz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pmesh(g, CYL(0.032, 2.08, 10), MAT.metal, sx * 0.43, pt + 1.35, pz + sz * 0.43);
  }
  const totemTex = texTransferTotem(st, line);
  const totemMat = sharedMat(`tr_totem_${line.id}_${st.zh}`, () => new THREE.MeshStandardMaterial({
    map: totemTex, roughness: 0.36, metalness: 0.08,
    emissive: 0xffffff, emissiveMap: totemTex, emissiveIntensity: 0.26
  }));
  for (let f = 0; f < 4; f++) {
    const a = f * PI / 2;
    pplane(g, 1.00, 1.94, totemMat, Math.sin(a) * 0.45, pt + 1.36, pz + Math.cos(a) * 0.45, a);
  }
  pmesh(g, RBOX(1.04, 0.10, 1.04, 0.03, 1), trBandMat, 0, pt + 2.41, pz);
  pmesh(g, RBOX(0.94, 0.05, 0.94, 0.02, 1), MAT.stripCool, 0, pt + 2.48, pz);

  /* ---------------- 每条换乘线路一扇实体门 + 放射状拱形延续支通道 ---------------- */
  const doorArrow = { N: '↑', S: '↓', E: '→', W: '←' };
  const arrowYaw = { N: 0, S: PI, E: PI / 2, W: -PI / 2 };
  const BR_LEN = 4.6, BR_W = 3.2, BR_H = 2.9;   // 支通道进深（契约 4–8 m）/ 净宽 / 净高
  const brGlass = MAT.pavilionGlass || MAT.psdGlass;
  for (const d of doors) {
    const col = trColorOf(d.line);
    const dMat = sharedMat(`tr_door_${col}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(col), roughness: 0.42, metalness: 0.18,
      emissive: new THREE.Color(col), emissiveIntensity: 0.24
    }));
    const sTex = texTransferPortalSign(d.line, doorArrow[d.dir], st.zh, transferDirectionOf(d.line));
    const sMat = sharedMat(`tr_portal_${d.line}_${d.dir}_${st.zh}`, () => new THREE.MeshStandardMaterial({
      map: sTex, roughness: 0.38, emissive: 0xffffff, emissiveMap: sTex, emissiveIntensity: 0.28
    }));
    const floorArrow = sharedMat(`tr_farr_${col}`, () => new THREE.MeshBasicMaterial({
      map: texTransferFloorArrow(col), transparent: true, toneMapped: false,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, opacity: 0.92
    }));
    const ry = d.dir === 'N' ? 0 : d.dir === 'S' ? PI : d.dir === 'E' ? PI / 2 : -PI / 2;
    const grp = new THREE.Group();
    grp.position.set(d.x, pt, d.z);
    grp.rotation.y = ry;
    const arch = new THREE.Mesh(ARCH_FRAME(3.2, 2.1, 0.36, 0.8, 0.2), dMat);
    arch.position.z = -0.18;
    grp.add(arch);
    for (const hs of [-1, 1]) {
      const trim = new THREE.Mesh(RBOX(0.10, 2.16, 0.30, 0.03, 1), dMat);
      trim.position.set(hs * 1.74, 1.08, -0.16);
      grp.add(trim);
    }
    const lintel = new THREE.Mesh(RBOX(3.60, 0.50, 0.38, 0.06, 1), MAT.darkMetal);
    lintel.position.set(0, BR_H + 0.25, 0);
    grp.add(lintel);
    pplane(grp, 3.32, 0.44, sMat, 0, BR_H + 0.25, -0.20, PI);
    pbox(grp, 3.24, 0.04, 0.14, MAT.strip, 0, 0.02, -0.02);
    pbox(grp, 3.16, 0.02, 0.32, MAT.tactile, 0, 0.01, -0.08);
    g.add(grp);

    // 支通道：拱顶 + 拱肋 + 双侧扶手 + 末端半透玻璃门与延伸换乘厅光影（消除尽头白墙呆板感）
    if (d.dir === 'N' || d.dir === 'S') {
      const sgn = d.dir === 'N' ? 1 : -1;
      const z0 = sgn > 0 ? zB : zM, z1 = z0 + sgn * BR_LEN, zm = (z0 + z1) / 2;
      pbox(g, BR_W + 0.4, 0.16, BR_LEN + 0.8, MAT.platform, d.x, pt - 0.085, zm + sgn * 0.3);
      const vault = new THREE.Mesh(VAULT(BR_W + 0.4, BR_LEN + 0.8, 0.8), vaultMat);
      vault.position.set(d.x, pt + BR_H, zm + sgn * 0.3);
      g.add(vault);
      pmesh(g, VAULT_RIB(BR_W + 0.28, 0.78, 0.10, 0.11, 16), MAT.darkMetal, d.x, pt + BR_H, zm);
      for (const hs of [-1, 1]) {
        pbox(g, 0.20, BR_H, BR_LEN + 0.8, wallMat, d.x + hs * DOOR_SPAN, pt + BR_H / 2, zm + sgn * 0.3);
        const hr = pmesh(g, CYL(0.025, BR_LEN - 0.4, 10), MAT.metal, d.x + hs * (DOOR_SPAN - 0.14), pt + 0.90, zm);
        hr.rotation.x = PI / 2;
      }
      // 延伸换乘延续厅：发光深景墙 + 前方玻璃金属分隔门扇 + 引导吊牌
      const farZ = z1 + sgn * 0.7;
      pbox(g, BR_W + 0.4, BR_H + 1.02, 0.24, ceilPanelMat, d.x, pt + BR_H / 2 + 0.4, farZ);
      pbox(g, BR_W - 0.4, 0.10, 0.08, MAT.strip, d.x, pt + BR_H - 0.12, farZ - sgn * 0.18);
      pmesh(g, ARCH_FRAME(2.7, 2.0, 0.14, 0.52, 0.22), MAT.darkMetal, d.x, pt, z1);
      pbox(g, 2.7, BR_H - 2.0, 0.14, MAT.darkMetal, d.x, pt + 2.55, z1);
      pbox(g, 2.5, 2.05, 0.06, brGlass, d.x, pt + 1.04, z1);
      for (const ds of [-0.6, 0, 0.6]) pbox(g, 0.05, 2.08, 0.09, MAT.metal, d.x + ds, pt + 1.04, z1);
      for (const ds of [-0.28, 0.28]) pmesh(g, RBOX(0.32, 0.04, 0.08, 0.015, 1), MAT.metal, d.x + ds, pt + 0.98, z1 - sgn * 0.05);
      pbox(g, 3.34, 0.66, 0.10, MAT.darkMetal, d.x, pt + 2.48, z1 - sgn * 0.18);
      pplane(g, 3.10, 0.58, sMat, d.x, pt + 2.48, z1 - sgn * 0.24, sgn > 0 ? PI : 0);
      const ag = new THREE.Group();
      ag.position.set(d.x, pt + 0.018, zm);
      ag.rotation.y = arrowYaw[d.dir];
      const ap = pplane(ag, 1.30, 2.60, floorArrow, 0, 0, 0, 0, -PI / 2);
      ap.rotation.z = PI;
      g.add(ag);
      for (const hs of [-1, 1]) {
        pbox(g, 0.05, 0.14, BR_LEN, dMat, d.x + hs * (DOOR_SPAN - 0.09), pt + 1.12, zm);
      }
      for (const lx of [0, -0.95, 0.95]) {
        const t = lx / ((BR_W + 0.4) / 2);
        pbox(g, 0.14, 0.05, BR_LEN - 0.3, MAT.strip,
          d.x + lx, pt + BR_H + 0.8 * Math.sqrt(1 - t * t) - 0.05, zm);
      }
    } else {
      // 岛式大厅侧向换乘门采用浅进深内嵌式门龛（严格 |x| <= W2/2+0.36，绝不横穿两侧正线钢轨）
      const sgn = d.dir === 'E' ? 1 : -1;
      const x0 = sgn * (d.z >= zM ? W2 / 2 : W / 2);
      const alcoveDepth = 0.32;
      const x1 = x0 + sgn * alcoveDepth;
      pbox(g, alcoveDepth + 0.16, BR_H + 0.3, DOOR_HALF * 2, ceilPanelMat, x1, pt + BR_H / 2 + 0.1, d.z);
      pbox(g, 0.06, 2.05, Math.min(2.5, DOOR_HALF * 1.65), brGlass, x0 + sgn * 0.12, pt + 1.04, d.z);
      for (const ds of [-0.55, 0, 0.55]) pbox(g, 0.09, 2.08, 0.05, MAT.metal, x0 + sgn * 0.12, pt + 1.04, d.z + ds);
      pbox(g, 0.08, 0.10, Math.min(2.5, DOOR_HALF * 1.6), MAT.strip, x0 + sgn * 0.16, pt + BR_H - 0.18, d.z);
      const ag = new THREE.Group();
      ag.position.set(x0 - sgn * 0.85, pt + 0.018, d.z);
      ag.rotation.y = arrowYaw[d.dir];
      const ap = pplane(ag, 1.15, 1.90, floorArrow, 0, 0, 0, 0, -PI / 2);
      ap.rotation.z = PI;
      g.add(ag);
    }
  }

  // 非地下换乘通道外立面天桥包覆与支撑墩柱（防止地面/高架换乘段外部悬空）
  if (!underground) {
    pbox(g, W + 0.8, 0.36, corrLen + 0.4, MAT.concreteDark, 0, pt + HH + 0.92, corrMid);
    pbox(g, W2 + 0.8, 0.36, hallLen + 0.6, MAT.concreteDark, 0, pt + HH2 + 0.34, hallMid);
    pbox(g, W2 + 0.6, 0.38, hallLen + 0.4, MAT.concreteDark, 0, pt - 0.24, hallMid);
    if (st.y > 1.2) {
      const pierH = st.y + pt - 0.24;
      for (const pz2 of [zA + 8, zM - 2, hallMid + 3]) {
        for (const sx of [-1, 1]) {
          pmesh(g, CYL(0.45, pierH, 12), MAT.concrete, sx * 2.6, pt - 0.24 - pierH / 2, pz2);
        }
      }
    }
  }

  // 3. 圆角悬挂双面牌：出口、无障碍、卫生间与各线路方向共用一套信息系统
  const tex = texTransferWayfinding(st, line, doors);
  const mat = sharedMat(`tr_wf_${line.id}_${st.zh}`, () => new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.30
  }));
  for (const sz of [zA + 0.55, zA + 11.0, zM + 0.35]) {
    const lightbox = new THREE.Mesh(RBOX(4.76, 1.04, 0.16, 0.07, 1), MAT.darkMetal);
    lightbox.position.set(0, pt + 2.62, sz);
    g.add(lightbox);
    pplane(g, 4.6, 0.92, mat, 0, pt + 2.62, sz - 0.09, PI);
    pplane(g, 4.6, 0.92, mat, 0, pt + 2.62, sz + 0.09, 0);
    pmesh(g, CYL(0.025, 0.72, 8), MAT.metal, -2.1, pt + 3.30, sz);
    pmesh(g, CYL(0.025, 0.72, 8), MAT.metal, 2.1, pt + 3.30, sz);
  }

  return { zA, zM, zB, outerPlat: false, xOff: 0, corrHalfW: W / 2, hallHalfW: W2 / 2, doors, _occlNodes: trOccl.filter(Boolean) };
}

/* ---------------- 高架站出入口地面亭 ---------------- */
function buildEntrancePavilion(g, st, line, pt, concLayout) {
  const gy = -st.y;                  // 站台组内地面标高
  if (!(gy < -3)) return null;
  const isElevHall = !!(concLayout && concLayout.mode === 'elevated_under_hall');
  const sideX = isElevHall ? Math.max(15.0, concLayout.SIDE + 5.1) : 15.0;
  const grp = new THREE.Group();
  grp.position.set(sideX, gy, 8);
  const glass = MAT.pavilionGlass || MAT.psdGlass;
  const bandMat = sharedMat(`pav_band_${line.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.42, metalness: 0.18,
    emissive: new THREE.Color(line.color), emissiveIntensity: 0.20
  }));
  // 倒角石材基座与台阶
  pmesh(grp, RBOX(6.4, 0.24, 9.6, 0.05), MAT.concrete, 0, 0.12, 0);
  pmesh(grp, RBOX(4.6, 0.12, 1.1, 0.03), MAT.concreteDark, 0, 0.06, 5.1);
  // 玻璃幕墙与圆柱不锈钢幕墙立梃
  const pavGlassPs = [
    { x: -2.6, y: 1.74, z: 0, scaleX: 0.09, scaleY: 3.0, scaleZ: 8.6 },
    { x: 2.6, y: 1.74, z: 0, scaleX: 0.09, scaleY: 3.0, scaleZ: 8.6 },
    { x: 0, y: 1.74, z: -4.3, scaleX: 5.2, scaleY: 3.0, scaleZ: 0.09 },
    { x: 0, y: 1.74, z: 4.3, scaleX: 5.2, scaleY: 3.0, scaleZ: 0.09 }
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-4.3, 0, 4.3]) {
      pmesh(grp, CYL(0.085, 3.25, 12), MAT.metal, sx * 2.6, 1.84, sz);
    }
  }
  // 现代弧形穹顶雨棚 + 金属桁架拱肋 + 线路色挑檐装饰带
  pmesh(grp, VAULT(6.6, 9.8, 0.85, 16), MAT.vaultCeil || MAT.white, 0, 3.45, 0);
  for (const rz of [-4.5, -1.5, 1.5, 4.5]) {
    pmesh(grp, VAULT_RIB(6.5, 0.82, 0.12, 0.14, 16), MAT.darkMetal, 0, 3.43, rz);
  }
  for (const sx of [-1, 1]) pmesh(grp, RBOX(0.24, 0.26, 9.8, 0.04), bandMat, sx * 3.3, 3.45, 0);
  for (const sz of [-4.9, 4.9]) pmesh(grp, RBOX(6.8, 0.14, 0.22, 0.03), MAT.darkMetal, 0, 3.45, sz);
  // 站名灯箱（圆角外壳）+ 独立出入口立牌支柱
  const signMat = sharedMat(`pav_sign_${line.id}_${st.zh}`, () => new THREE.MeshBasicMaterial({ map: texStationSign(st, line, ''), toneMapped: false }));
  pmesh(grp, RBOX(3.6, 1.12, 0.14, 0.04), MAT.darkMetal, 0, 3.02, 4.36);
  pplane(grp, 3.4, 1.0, signMat, 0, 3.02, 4.44, PI);
  pmesh(grp, RBOX(0.44, 2.85, 0.22, 0.04), MAT.darkMetal, -3.5, 1.43, 5.0);
  pmesh(grp, RBOX(0.46, 0.56, 0.24, 0.03), bandMat, -3.5, 2.55, 5.0);
  // 连廊通向车站：桥下站厅直连二层东侧厅口，其余按天桥高度平滑衔接
  if (isElevHall) {
    const hallLocalX = concLayout.SIDE - sideX;
    const hallRelY = concLayout.hallFloorY - gy;
    const xStart = -2.6;
    const dx = hallLocalX - xStart;
    const dy = hallRelY - 0.12;
    const span = Math.hypot(dx, dy);
    const pitch = Math.atan2(dy, Math.abs(dx));
    const midX = (xStart + hallLocalX) * 0.5;
    const midY = (0.12 + hallRelY) * 0.5;
    const bridgeDeck = pbox(grp, span + 0.4, 0.18, 3.6, MAT.concrete, midX, midY, 0);
    bridgeDeck.rotation.z = -pitch;
    for (const sz of [-1, 1]) {
      pavGlassPs.push({ x: midX, y: midY + 1.25, z: sz * 1.8, scaleX: span + 0.3, scaleY: 2.35, scaleZ: 0.10, rotationZ: -pitch });
    }
    const bridgeRoof = pbox(grp, span + 0.4, 0.16, 3.9, MAT.vaultCeil || MAT.metal, midX, midY + 2.55, 0);
    bridgeRoof.rotation.z = -pitch;
    pmesh(grp, CYL(0.16, hallRelY + 0.2, 10), MAT.concrete, hallLocalX + 1.0, hallRelY * 0.5, -1.65);
    pmesh(grp, CYL(0.16, hallRelY + 0.2, 10), MAT.concrete, hallLocalX + 1.0, hallRelY * 0.5, 1.65);
  } else {
    const len = sideX - 6.2;
    pbox(grp, len, 0.18, 3.6, MAT.concrete, -len / 2 - 3.1, 2.5, 0);
    for (const sz of [-1, 1]) {
      pavGlassPs.push({ x: -len / 2 - 3.1, y: 3.8, z: sz * 1.8, scaleX: len, scaleY: 2.4, scaleZ: 0.12 });
      pmesh(grp, CYL(0.055, 2.5, 10), MAT.metal, -3.4, 3.8, sz * 1.8);
      pmesh(grp, CYL(0.055, 2.5, 10), MAT.metal, -len / 2 - 3.1, 3.8, sz * 1.8);
    }
    const skyRoof = pmesh(grp, VAULT(3.8, len, 0.52, 12), MAT.vaultCeil || MAT.metal, -len / 2 - 3.1, 5.02, 0);
    skyRoof.rotation.y = PI / 2;
    for (let k = 0; k < 4; k++) {
      pbox(grp, 1.4, 0.05, 0.24, MAT.strip, -4.6 - k * 2.2, 4.96, 0);
    }
    pbox(grp, 3.6, 6.4, 3.4, MAT.concrete, -7.6, 6.6, 0);
  }
  addFacilityInstances(grp, RBOX(1, 1, 1, 0), glass, pavGlassPs);
  g.add(grp);
  return grp;
}

/* ---------------- 地下站地面出入口 ---------------- */
function buildUndergroundExit(g, st, line, pt, H, hallYOverride, sideOverride) {
  const surface = -st.y;
  const hallY = Number.isFinite(hallYOverride) ? hallYOverride : (H + 3.6);
  const depth = surface - hallY;
  if (depth < 0.6 || depth > 15.5) return null;
  const sideW = Number.isFinite(sideOverride) ? sideOverride : 9.9;
  const grpX = Math.max(14, sideW + 4.1);
  const connLen = Math.max(4.4, grpX - sideW + 0.5);
  const grp = new THREE.Group();
  grp.position.set(grpX, surface, 48.5);

  // 人行铺装与街道（中间留出楼梯井）
  pbox(grp, 13, 0.08, 3.0, MAT.sidewalk, 0, 0.04, -6.8);
  pbox(grp, 13, 0.08, 3.0, MAT.sidewalk, 0, 0.04, 12.8);
  pbox(grp, 3.5, 0.08, 16, MAT.sidewalk, -4.75, 0.04, 3);
  pbox(grp, 3.5, 0.08, 16, MAT.sidewalk, 4.75, 0.04, 3);
  pbox(grp, 6, 0.04, 42, MAT.asphalt, 8, 0.02, 0);
  for (let z = -16; z <= 16; z += 8) {
    pbox(grp, 0.12, 0.025, 3.2, MAT.safety, 8, 0.045, z);
  }
  pmesh(grp, CYL(0.06, 4.2, 10), MAT.darkMetal, 3.6, 2.1, 9);
  pmesh(grp, RBOX(0.72, 0.08, 0.30, 0.03), MAT.strip, 3.2, 4.18, 9);
  for (let z = -8; z <= 14; z += 11) {
    pmesh(grp, CYL(0.055, 0.65, 10), MAT.darkMetal, 4.6, 0.35, z);
  }
  const bmat1 = MAT.bld ? MAT.bld[1] : MAT.concrete;
  const bmat2 = MAT.bld ? MAT.bld[2] : MAT.concrete;
  pbox(grp, 14, 22, 18, bmat1, 24, 11, -14);
  pbox(grp, 12, 34, 16, bmat2, 30, 17, 18);
  pbox(grp, 10, 14, 12, bmat1, 20, 7, 28);

  const paving = MAT.concrete;
  pbox(grp, 6.4, 0.2, 1.4, paving, 0, 0.1, -3.8);
  pbox(grp, 6.4, 0.2, 1.4, paving, 0, 0.1, 3.8);
  pbox(grp, 1.1, 0.2, 6.4, paving, -2.65, 0.1, 0);
  pbox(grp, 1.1, 0.2, 6.4, paving, 2.65, 0.1, 0);

  // 玻璃幕墙与圆柱立柱 + 弧形玻璃铝板大顶棚
  const glass = MAT.pavilionGlass || MAT.psdGlass;
  const bandMat = sharedMat(`pav_band_${line.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.42, metalness: 0.18,
    emissive: new THREE.Color(line.color), emissiveIntensity: 0.20
  }));
  const ugGlassPs = [
    { x: -2.65, y: 1.65, z: 0, scaleX: 0.09, scaleY: 3.0, scaleZ: 7.0 },
    { x: 2.65, y: 1.65, z: 0, scaleX: 0.09, scaleY: 3.0, scaleZ: 7.0 },
    { x: 0, y: 1.65, z: -3.55, scaleX: 5.2, scaleY: 3.0, scaleZ: 0.09 },
    { x: 0, y: 1.65, z: 3.55, scaleX: 5.2, scaleY: 3.0, scaleZ: 0.09 }
  ];
  for (const sx of [-1, 1]) for (const sz of [-3.55, 0, 3.55]) {
    pmesh(grp, CYL(0.085, 3.25, 12), MAT.metal, sx * 2.65, 1.75, sz);
  }
  pmesh(grp, VAULT(6.2, 8.0, 0.78, 16), MAT.vaultCeil || MAT.white, 0, 3.42, 0);
  for (const rz of [-3.6, 0, 3.6]) pmesh(grp, VAULT_RIB(6.1, 0.75, 0.12, 0.14, 16), MAT.darkMetal, 0, 3.40, rz);
  for (const sx of [-1, 1]) pmesh(grp, RBOX(0.22, 0.22, 8.0, 0.04), bandMat, sx * 3.1, 3.42, 0);
  for (const sz of [-2.6, 0, 2.6]) pbox(grp, 5.0, 0.05, 0.24, MAT.strip, 0, 3.38, sz);

  // 圆角站名灯箱与独立地铁站徽标立柱
  const signMat = sharedMat(`pav_sign_${line.id}_${st.zh}`, () => new THREE.MeshBasicMaterial({ map: texStationSign(st, line, ''), toneMapped: false }));
  pmesh(grp, RBOX(3.75, 1.10, 0.14, 0.04), MAT.darkMetal, 0, 3.0, 3.62);
  pplane(grp, 3.6, 1.0, signMat, 0, 3.0, 3.70, PI);
  const exitMat = sharedMat('exit_pav_sign', () => new THREE.MeshBasicMaterial({ map: texExitSign(), toneMapped: false }));
  pplane(grp, 1.1, 0.42, exitMat, 2.15, 2.55, 3.68, PI);
  pmesh(grp, RBOX(0.42, 2.95, 0.22, 0.04), MAT.darkMetal, -3.5, 1.48, 4.2);
  pmesh(grp, RBOX(0.44, 0.56, 0.24, 0.03), bandMat, -3.5, 2.65, 4.2);

  // 下行楼梯与防滑黄条 + 两侧不锈钢扶手（自适应任意埋深）
  const stairN = Math.max(12, Math.round(depth * 2.2));
  const stairSpanZ = 4.4;
  const run = stairSpanZ / stairN, rise = depth / stairN;
  for (let k = 0; k < stairN; k++) {
    const sy = -rise * (k + 0.5), sz = 2.8 - k * run;
    pbox(grp, 3.4, rise + 0.05, run + 0.05, MAT.concrete, 0, sy, sz);
    pbox(grp, 3.36, 0.02, 0.04, MAT.safety, 0, sy + (rise + 0.05) / 2 + 0.01, sz + run * 0.42);
  }
  const sAng = Math.atan2(depth, stairSpanZ);
  const sLen = Math.hypot(depth, stairSpanZ);
  for (const sx of [-1.62, 1.62]) {
    const hr = pmesh(grp, CYL(0.032, sLen, 10), MAT.metal, sx, -depth / 2 + 0.92, 2.8 - stairSpanZ / 2);
    hr.rotation.x = PI / 2 - sAng;
  }
  pbox(grp, 0.2, depth, 6.4, MAT.concreteDark, 1.95, -depth / 2, 0);
  pbox(grp, 4.0, depth, 0.2, MAT.concreteDark, 0, -depth / 2, -3.15);
  pbox(grp, 4.0, depth, 0.2, MAT.concreteDark, 0, -depth / 2, 3.15);

  const connCx = -connLen * 0.5;
  pbox(grp, connLen, 0.14, 3.8, MAT.concrete, connCx, -depth + 0.07, 0);
  pbox(grp, connLen, 0.12, 0.18, MAT.concreteDark, connCx, -depth + 2.2, -1.85);
  pbox(grp, connLen, 0.12, 0.18, MAT.concreteDark, connCx, -depth + 2.2, 1.85);
  for (const sz of [-1, 1]) ugGlassPs.push({ x: connCx, y: -depth + 1.05, z: sz * 1.9, scaleX: connLen, scaleY: 1.9, scaleZ: 0.14 });
  addFacilityInstances(grp, RBOX(1, 1, 1, 0), glass, ugGlassPs);
  for (const z of [-1.2, 0, 1.2]) pbox(grp, 0.9, 0.04, 0.16, MAT.strip, connCx + 0.8, -depth + 2.35, z);

  g.add(grp);
  return grp;
}

/* ---------------- 站台 PIS 显示屏 ---------------- */
function makePisCanvas() {
  const [c, x] = typeof cv2dScaled === 'function' ? cv2dScaled(640, 176) : cv2d(640, 176);
  return { c, x };
}

function drawPis(pis, info) {
  pis.info = info;
  const { x } = pis;
  const W = 640, H = 176;
  x.fillStyle = '#070c10'; x.fillRect(0, 0, W, H);
  // 顶部线路色条与深色信息栏
  x.fillStyle = info.color; x.fillRect(0, 0, W, 12);
  x.fillStyle = '#111a22'; x.fillRect(0, 12, W, 94);
  // 左侧线路徽章与开往方向
  x.fillStyle = info.color;
  x.beginPath(); x.roundRect(18, 22, 118, 38, 6); x.fill();
  x.fillStyle = '#ffffff';
  x.font = '800 24px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center';
  x.fillText(info.line, 77, 49);
  x.fillStyle = '#e8f2f7';
  x.font = '700 26px "Microsoft YaHei",sans-serif';
  x.textAlign = 'left';
  x.fillText(info.dir, 148, 50, 285);
  // 6节车厢舒适度示意条
  x.fillStyle = '#7f9aa8';
  x.font = '600 15px "Microsoft YaHei",sans-serif';
  x.fillText('车厢拥挤度', 18, 88);
  const carCols = ['#36c268', '#36c268', '#e6b832', '#e6b832', '#36c268', '#36c268'];
  for (let c = 0; c < 6; c++) {
    x.fillStyle = carCols[c];
    x.beginPath(); x.roundRect(104 + c * 42, 73, 36, 18, 3); x.fill();
    x.fillStyle = '#071014';
    x.font = '800 13px "Segoe UI",sans-serif';
    x.textAlign = 'center';
    x.fillText(String(c + 1), 122 + c * 42, 87);
  }
  // 右侧大号倒计时
  x.textAlign = 'right';
  if (info.etaCaption) {
    x.fillStyle = '#92aebd';
    x.font = '600 13px "Microsoft YaHei",sans-serif';
    x.fillText(info.etaCaption, W - 20, 28);
  }
  x.fillStyle = info.soon ? '#ffcf5c' : '#65e678';
  x.font = info.etaCaption ? '800 48px ui-monospace,monospace' : '800 56px ui-monospace,monospace';
  x.fillText(info.eta, W - 20, info.etaCaption ? 76 : 74);
  x.fillStyle = '#92aebd';
  x.font = '600 16px "Microsoft YaHei",sans-serif';
  x.fillText(info.etaLabel, W - 20, 99, 250);
  // 底部滚动服务提示条
  x.fillStyle = '#0c141b'; x.fillRect(0, 110, W, 66);
  x.strokeStyle = 'rgba(255,255,255,0.12)'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(0, 110); x.lineTo(W, 110); x.stroke();
  x.textAlign = 'left';
  x.fillStyle = '#ffd15c';
  x.font = '700 19px "Microsoft YaHei",sans-serif';
  x.fillText('● 站台提示', 18, 148);
  x.fillStyle = '#d0e2ec';
  x.font = '600 20px "Microsoft YaHei",sans-serif';
  x.fillText(info.tip, 132, 148, info.clock ? 315 : 490);
  if (info.clock) {
    x.textAlign = 'right';
    x.fillStyle = '#cfe6f2';
    x.font = '700 19px ui-monospace,monospace';
    x.fillText('当前 ' + info.clock, W - 20, 148);
  }
  if (pis.tex) pis.tex.needsUpdate = true;
}

function buildPis(g, st, line, underground, pt, opts = {}) {
  const outer = !!opts.outerPlat;
  const pis = makePisCanvas();
  pis.tex = toTex(pis.c);
  const mat = new THREE.MeshBasicMaterial({ map: pis.tex, toneMapped: false });
  const y = underground ? 3.86 : 3.74;
  const ceilY = opts.ceilY || (underground ? 7.4 : 5.8);
  const grp = new THREE.Group();
  const bodyGeo = RBOX(2.60, 0.78, 0.16, 0.05);
  const bodyMat = sharedMat('pis_body', () => new THREE.MeshStandardMaterial({ color: 0x161b20, roughness: 0.45, metalness: 0.4 }));
  const scrGeo = new THREE.PlaneGeometry(2.40, 0.64);
  const xs = outer ? [-9.32, 9.32] : [0];
  for (const px of xs) {
    for (const pz of [-16, 16]) {
      const unit = new THREE.Group();
      unit.position.set(px, y, pz);
      unit.add(new THREE.Mesh(bodyGeo, bodyMat));
      for (const ry of [0, PI]) {
        const scr = new THREE.Mesh(scrGeo, mat);
        scr.position.set(0, 0, ry === 0 ? 0.085 : -0.085);
        scr.rotation.y = ry;
        unit.add(scr);
      }
      const rodH = ceilY - (y + 0.39);
      for (const sx of [-1, 1]) {
        pmesh(unit, CYL(0.024, rodH, 10), MAT.metal, sx * 0.95, 0.39 + rodH / 2, 0);
        pmesh(unit, CYL(0.055, 0.04, 10), MAT.darkMetal, sx * 0.95, 0.39 + rodH - 0.02, 0);
      }
      grp.add(unit);
    }
  }
  g.add(grp);
  pis.group = grp;
  drawPis(pis, {
    color: line.color, line: line.name, dir: `开往 ${st.__dest || ''}`,
    eta: '—', etaLabel: '', tip: '请先下后上，站在安全线内排队候车'
  });
  return pis;
}

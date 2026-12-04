/* ================================================================
   上海市域铁路机场联络线列车（shal_crh3a_a）—— 由 MTR / Blockbench 模型移植
   数据：parts/51_crh3a_data.js（scripts/convert-crh3a.js 生成）
   - 把 .bbmodel 的方块按「面 UV」重建为 BufferGeometry，贴图共用一张 2048²
   - 部件布局（车头/中部车体/车门/内饰/座椅/灯光/转向架）沿用 MTR 的 parts 配置
   - 车门叶片可滑动；门灯随开门状态切换；头灯/尾灯按车端启用
   坐标：Blockbench 1/16 m，模型 y=0 为地板面；先按 SX/SY/SZ 缩放，
   抬到项目地板高度 YF，再整体绕 Y 转 180°，使车头朝 +Z。
   ================================================================ */
const CRH3A = {
  /* 模型实测：车体半宽 23.9 u、车体长 388 u、门中心 ±128 u（1/16 m） */
  SX: 1.10, SY: 1.00, SZ: 1.01,   // 模型 → 项目尺寸（宽×高×长）
  YF: 1.08,                        // 模型地板（y=0）对应的世界高度
  DOOR_Z: 128 * 1.01 / 16,         // 门中心（项目米），= ±8.08
  tex: null, mats: null, geoCache: {}
};
const CRH3A_FACES = ['north', 'east', 'south', 'west', 'up', 'down'];
/* MTR 里真正会滑动的车门叶分组（door_in_left/door_in_right 是车内门套，不滑） */
const LEAF_PARTS = new Set(['dlm1', 'drm1', 'dlm2', 'drm2', 'dlh1', 'drh1', 'dlh2', 'drh2',
  'door_in_left', 'door_in_right']);   // door_in_* 是车内侧门板（带 door_offset），必须随门滑动
/* 车体半宽（米）：模型半宽 23.9u × SX/16 ≈ 1.64，留 0.15 余量判定「这块是否在车上」 */
const CRH3A_BODY_HALF_W = 1.80;
/* 三道门的本地 z 中心（与 doorOffsetsOf(CRH3A) 同源：[-8.08, 0, 8.08]）。
   模型的门叶是整条 16 m 长板（覆盖全车 3 道门），必须按门位切成独立叶片，
   否则滑动时只有中间一道门在动，两侧门看起来"没开/只开半扇"。 */
const CRH3A_DOOR_Z = [CRH3A.DOOR_Z, 0, -CRH3A.DOOR_Z];
const CRH3A_LEAF_HALF = 0.86;   // 单扇门叶覆盖的半宽（门宽 1.63 / 2 + 余量）

function crh3aTex() {
  if (CRH3A.tex) return CRH3A.tex;
  const img = new Image();
  const tex = new THREE.Texture(img);
  img.onload = () => { tex.needsUpdate = true; };
  img.src = 'data:image/png;base64,' + CRH3A_TEX_B64;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  CRH3A.tex = tex;
  return tex;
}

function crh3aMats() {
  if (CRH3A.mats) return CRH3A.mats;
  const map = crh3aTex();
  CRH3A.mats = {
    ext: new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.52, metalness: 0.12, envMapIntensity: 0.85, side: THREE.DoubleSide }),
    /* 车内：与项目其余车厢一致，给一层自发光，隧道里也看得清 */
    int: new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.8, metalness: 0.04, side: THREE.DoubleSide,
      emissive: new THREE.Color(0xffffff), emissiveMap: map, emissiveIntensity: 0.5 }),
    light: new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false })
  };
  return CRH3A.mats;
}

/* 是否命中 MTR 车号列表（1 起，负数从尾部数起） */
function crh3aMatch(list, k, n) {
  for (const t of list) if (t === k || t === k - n - 1) return true;
  return false;
}
function crh3aPartOn(p, k, n) {
  return p.w.length ? crh3aMatch(p.w, k, n) : !crh3aMatch(p.b, k, n);
}

/* 方块 → 面（带变换）追加到 acc */
const _crh3aT = new THREE.Matrix4(), _crh3aR = new THREE.Matrix4(), _crh3aE = new THREE.Euler();
function crh3aRot(o, rx, ry, rz) {
  _crh3aE.set(rx * D2R, ry * D2R, rz * D2R, 'ZYX');
  const m = new THREE.Matrix4().makeTranslation(o[0], o[1], o[2]);
  m.multiply(_crh3aR.makeRotationFromEuler(_crh3aE));
  m.multiply(_crh3aT.makeTranslation(-o[0], -o[1], -o[2]));
  return m;
}
/* 方块 → 世界矩阵（分组旋转链 + 方块自身旋转 → 放置矩阵） */
function crh3aCubeMatrix(c, place) {
  const M = new THREE.Matrix4();
  if (c.g) for (const g of c.g) M.multiply(crh3aRot([g[0], g[1], g[2]], g[3], g[4], g[5]));
  if (c.r) M.multiply(crh3aRot(c.o, c.r[0], c.r[1], c.r[2]));
  return place.clone().multiply(M);
}
/* 变换后方块中心（用于判定门叶在哪一侧） */
const _crh3aV = new THREE.Vector3();
function crh3aCubeCenter(c, place) {
  const T = crh3aCubeMatrix(c, place);
  _crh3aV.set((c.f[0] + c.t[0]) / 2, (c.f[1] + c.t[1]) / 2, (c.f[2] + c.t[2]) / 2).applyMatrix4(T);
  return [_crh3aV.x, _crh3aV.y, _crh3aV.z];
}
function crh3aCube(c, place, acc) {
  const T = crh3aCubeMatrix(c, place);
  const NM = new THREE.Matrix3().getNormalMatrix(T);
  const [x0, y0, z0] = c.f, [x1, y1, z1] = c.t;
  const R = CRH3A.res;
  const corners = {
    north: [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [x0, y0, z0]],
    south: [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [x1, y0, z1]],
    east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [x1, y0, z0]],
    west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [x0, y0, z1]],
    up: [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [x1, y1, z1]],
    down: [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [x1, y0, z0]]
  };
  const normals = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let fi = 0; fi < 6; fi++) {
    const uv = c.u[fi];
    if (!uv) continue;
    const name = CRH3A_FACES[fi];
    const [TL, TR, BL, BR] = corners[name];
    /* 退化面（零厚度方块的侧面）面积为 0，直接跳过 */
    const ex = [TR[0] - TL[0], TR[1] - TL[1], TR[2] - TL[2]], ey = [BL[0] - TL[0], BL[1] - TL[1], BL[2] - TL[2]];
    const cx = ex[1] * ey[2] - ex[2] * ey[1], cy = ex[2] * ey[0] - ex[0] * ey[2], cz = ex[0] * ey[1] - ex[1] * ey[0];
    if (cx * cx + cy * cy + cz * cz < 1e-6) continue;
    nv.set(...normals[name]).applyMatrix3(NM).normalize();
    const [u1, v1, u2, v2] = uv;
    const quad = [[TL, u1, v1], [BL, u1, v2], [TR, u2, v1], [BR, u2, v2]];
    const base = acc.pos.length / 3;
    for (const [P, u, vv] of quad) {
      v.set(P[0], P[1], P[2]).applyMatrix4(T);
      acc.pos.push(v.x, v.y, v.z);
      acc.nrm.push(nv.x, nv.y, nv.z);
      acc.uv.push(u / R, 1 - vv / R);
    }
    acc.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
}
function crh3aGeo(acc) {
  if (!acc.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setIndex(acc.idx);
  g.computeBoundingSphere();
  return g;
}
const crh3aAcc = () => ({ pos: [], nrm: [], uv: [], idx: [] });

/* 一节车（MTR 车号 k / 共 n 节）的几何集合。结果按车型缓存复用 */
function crh3aCarGeos(k, n, cab) {
  const key = Math.min(k, 3) + '|' + Math.min(n - k + 1, 3) + (cab ? '|cab' : '');
  if (CRH3A.geoCache[key]) return CRH3A.geoCache[key];
  CRH3A.res = CRH3A_DATA.res;
  /* 全局：缩放 → 抬到地板高度 → 绕 Y 转 180° */
  const G = new THREE.Matrix4().makeRotationY(PI)
    .multiply(new THREE.Matrix4().makeTranslation(0, CRH3A.YF, 0))
    .multiply(new THREE.Matrix4().makeScale(CRH3A.SX / 16, CRH3A.SY / 16, CRH3A.SZ / 16));
  const out = {
    ext: crh3aAcc(), int: crh3aAcc(), light: crh3aAcc(),
    leaves: {},          // side|dir → acc
    dlights: []          // 门灯：{ side, on, int, light, acc }
  };
  const slide = CRH3A_DATA.doorMax * CRH3A.SZ / 16;
  /* 每个门位各一组叶片：id = (int?)side:dir:doorIdx。door_in_* 是车内侧门板，
     也带 door_offset：若留在原地，外叶滑开后门洞仍被内侧板挡死，站台与车内看门都永远关着 */
  const leafAcc = (side, dir, doorIdx, int) => {
    const id = (int ? 'i' : 'e') + side + ':' + dir + ':' + doorIdx;
    return out.leaves[id] || (out.leaves[id] = { acc: crh3aAcc(), side, dir, doorIdx, doorZ: CRH3A_DOOR_Z[doorIdx], int: !!int });
  };
  for (const p of CRH3A_DATA.parts) {
    if (!crh3aPartOn(p, k, n)) continue;
    const cubes = CRH3A_DATA.models[p.n];
    if (!cubes) continue;
    /* 车号部件：头灯只在首车，尾灯只在末车（MTR 把这些挂在 car 1 的 mirror 上） */
    if (p.n === 'light_h' && k !== 1) continue;
    if (p.n === 'light_t' && k !== n) continue;
    /* 门叶（外叶 EXTERIOR / 内侧板 door_in_* INTERIOR）都参与滑动；
       m_door_in / door_in 框类不带 door_offset，留在静态内饰里 */
    const isLeaf = LEAF_PARTS.has(p.n);
    const isLight = p.s === 'LIGHTS' || p.s === 'ALWAYS_ON_LIGHTS';
    const isInt = p.s === 'INTERIOR';
    const side = p.m ? -1 : 1;
    const doorCond = /^DOOR_(LEFT|RIGHT)_(OPEN|CLOSED)$/.exec(p.c || '');
    for (const [px, pz] of p.p) {
      /* 玩家车头：车头 ~9 m 以内的车内部分由项目自带司机室接管，避免两套内饰重叠 */
      if (cab && k === 1 && pz <= -150 && (isInt || (isLight && p.n !== 'light_h' && p.n !== 'light_t'))) continue;
      /* 端车另一侧门叶（dlh2/drh2）是 MTR 包里唯一带 x 偏移 positions 的门叶部件。
         实测原包：分组旋转 (180,0,180) 已经把方块放到车体另一侧的正确门位；若再叠加 positions
         与镜像 rotY，方块会落到 x≈4.5 m 的车外并被下方过滤丢弃，端车就只剩一侧车门。
         因此这类部件只用分组旋转（方块自身矩阵内施加）；尾车再绕车中心转 180°。 */
      let place;
      if (isLeaf && px !== 0) {
        place = G.clone();
        if (k === n) place.multiply(new THREE.Matrix4().makeRotationY(PI));
      } else {
        place = G.clone().multiply(new THREE.Matrix4().makeTranslation(px, 0, pz));
        if (p.m) place.multiply(new THREE.Matrix4().makeRotationY(PI));
      }
      let acc;
      if (isLeaf) {
        /* 分侧与滑动方向都按几何位置判定，不依赖 MTR 的 mirror / door_offset 名称：
           实测原包里名称与落点不一致（如 dlm2 名为 RIGHT_NEGATIVE，分组旋转后却落在 +X 侧门心 +z 半边）。
           规则：方块中心 x 的符号定侧；占据门心哪一侧，开门时就往那一侧滑（否则两片叶会互相滑过对方）。
           个别分组的方块经变换后落在车体之外或远离任何门位，那些是副本/开门位几何，逐块剔除。 */
        for (const c of cubes) {
          const ctr = crh3aCubeCenter(c, place);
          if (Math.abs(ctr[0]) > CRH3A_BODY_HALF_W) continue;
          /* 按立方块所在门位归属到对应门叶组 */
          let di = 0, best = 1e9;
          for (let k = 0; k < CRH3A_DOOR_Z.length; k++) {
            const d = Math.abs(ctr[2] - CRH3A_DOOR_Z[k]);
            if (d < best) { best = d; di = k; }
          }
          if (best > CRH3A_LEAF_HALF) continue;   // 不在任何门位范围内的碎块
          const dir = ctr[2] >= CRH3A_DOOR_Z[di] ? 1 : -1;
          crh3aCube(c, place, leafAcc(ctr[0] >= 0 ? 1 : -1, dir, di, isInt).acc);
        }
        continue;
      } else if (doorCond) {
        const on = doorCond[2] === 'OPEN';
        let dl = out.dlights.find(o => o.side === side && o.on === on && o.light === isLight && o.int === isInt);
        if (!dl) out.dlights.push(dl = { side, on, light: isLight, int: isInt, acc: crh3aAcc() });
        acc = dl.acc;
      } else if (isLight) acc = out.light;
      else acc = isInt ? out.int : out.ext;
      for (const c of cubes) crh3aCube(c, place, acc);
    }
  }
  const res = {
    slide,
    ext: crh3aGeo(out.ext), int: crh3aGeo(out.int), light: crh3aGeo(out.light),
    leaves: Object.values(out.leaves).map(l => ({ side: l.side, dir: l.dir, doorIdx: l.doorIdx, doorZ: l.doorZ, int: l.int, geo: crh3aGeo(l.acc) })).filter(l => l.geo),
    dlights: out.dlights.map(d => ({ side: d.side, on: d.on, light: d.light, int: d.int, geo: crh3aGeo(d.acc) })).filter(d => d.geo)
  };
  CRH3A.geoCache[key] = res;
  return res;
}

function crh3aAddMesh(parent, geo, mat, carShell) {
  if (!geo) return null;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false; m.receiveShadow = false;
  m.userData.noMerge = true;     // 保留索引几何与动态门/灯状态，避免合并失真
  if (carShell) m.userData.carShell = true;
  parent.add(m);
  return m;
}

function crh3aAttachInterior(g, geos, M, built) {
  if (built.hasInterior) return;
  built.hasInterior = true;
  crh3aAddMesh(g, geos.int, M.int, false);
  /* 内侧门板（door_in_*）随门滑动：与 sh15 的 dil/dir 同一处理，
     不加这里的话外叶滑开后门洞仍被静态内板挡死（门看起来永远不开） */
  for (const L of geos.leaves) {
    if (!L.int) continue;
    const m = crh3aAddMesh(g, L.geo, M.int, false);
    built.leaves.push({ mesh: m, side: L.side, dir: L.dir, slide: geos.slide });
  }
  for (const D of geos.dlights) {
    if (!D.int) continue;
    const m = crh3aAddMesh(g, D.geo, D.light ? M.light : M.int, false);
    m.visible = !D.on;
    built.dlights.push({ mesh: m, side: D.side, on: D.on });
  }
}

/* 在 Train 的一节车组里装配 CRH3A 车体。返回 { leaves, dlights, hasInterior }。 */
function crh3aBuildCar(g, i, n, withInterior, cab) {
  const geos = crh3aCarGeos(i + 1, n, cab);
  const M = crh3aMats();
  crh3aAddMesh(g, geos.ext, M.ext, true);    // 车壳
  crh3aAddMesh(g, geos.light, M.light, false);
  const leaves = [];
  for (const L of geos.leaves) {
    if (L.int) continue;          // 内侧门板随内饰一起挂（crh3aAttachInterior）
    const m = crh3aAddMesh(g, L.geo, M.ext, false);
    leaves.push({ mesh: m, side: L.side, dir: L.dir, slide: geos.slide });
  }
  const dlights = [];
  for (const D of geos.dlights) {
    if (D.int) continue;
    const m = crh3aAddMesh(g, D.geo, D.light ? M.light : M.ext, false);
    m.visible = !D.on;
    dlights.push({ mesh: m, side: D.side, on: D.on });
  }
  const built = { leaves, dlights, hasInterior: false };
  if (withInterior) crh3aAttachInterior(g, geos, M, built);
  return built;
}

/* 将轻量 AI 车补充装配 CRH3A 车厢内饰与内门灯 */
function crh3aAddInterior(g, i, n, built) {
  if (!built || built.hasInterior) return;
  const geos = crh3aCarGeos(i + 1, n, false);
  const M = crh3aMats();
  crh3aAttachInterior(g, geos, M, built);
}



/* ================================================================
   动态显示：车号 / 车厢号 / 车侧电显（移植 main.js / lcd_out.js 语义）
   - 原包用 GraphicsTexture(2048²) 画 shal_dynamic.png 再替换 OBJ 贴图；
     这里用等效小画布 + 逐面 UV 重映射（OBJ 的 vt 是 2048 画布上的归一化区域）。
   - OBJ 单位为米（不除 16），v 原点在下（不翻转）；变换链与车壳一致：
     G(缩放/抬地板/转180°) × 原包矩阵（rotY180 / translate z±5）。
   - 字体：原包思源黑体 otf 16 MB 不内联，用系统黑体栈等效。
   ================================================================ */
const CRH3A_FONT = '"Source Han Sans SC","Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';

/* 把 2048 画布区域 [x,y,w,h]（y 原点在上）重映射到整张小画布 */
function crh3aRemapUV(t, region) {
  const [rx, ry, rw, rh] = region;
  const u = (t[0] * 2048 - rx) / rw;
  /* OBJ 的 v 原点在下：画布行号 y = (1 - v) * 2048；
     区域上沿 y=ry 对应贴图 v=1、下沿 y=ry+rh 对应 v=0 */
  const yTop = (1 - t[1]) * 2048;
  const v = (ry + rh - yTop) / rh;
  return [u, v];
}
function crh3aDynGeo(quads, region, place) {
  const pos = [], uv = [], idx = [];
  const v = new THREE.Vector3();
  for (const q of quads) {
    const base = pos.length / 3;
    for (const c of q) {
      v.set(c.v[0], c.v[1], c.v[2]).applyMatrix4(place);
      pos.push(v.x, v.y, v.z);
      const [u, vv] = crh3aRemapUV(c.t, region);
      uv.push(u, vv);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
function crh3aDynPlace(extraRotY, dz) {
  const G = new THREE.Matrix4().makeRotationY(PI)
    .multiply(new THREE.Matrix4().makeTranslation(0, CRH3A.YF, 0))
    .multiply(new THREE.Matrix4().makeScale(CRH3A.SX, CRH3A.SY, CRH3A.SZ));
  if (extraRotY) G.multiply(new THREE.Matrix4().makeRotationY(PI));
  if (dz) G.multiply(new THREE.Matrix4().makeTranslation(0, 0, dz));
  return G;
}
function crh3aCanvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { cv, ctx: cv.getContext('2d'), tex };
}
/* 线路色 → 浅底（原包 color_reset(color,'fa')：向白混合 94%） */
function crh3aTint(hex, mixWhite) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), mixWhite);
  return '#' + c.getHexString();
}
function crh3aRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* 车号画布：train_number 区域 (224,0,224,64)；car_number 区域 (0,0,224,64) */
function crh3aDrawTrainNumber(ctx, trainNo, color) {
  ctx.clearRect(0, 0, 224, 64);
  ctx.fillStyle = '#000';
  ctx.font = 'bold 44px ' + CRH3A_FONT;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(trainNo, 6, 50);
}
function crh3aDrawCarNumber(ctx, trainNo, carIdx, color) {
  ctx.clearRect(0, 0, 224, 64);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  /* 左半：车号 + 车厢序号（原包 f2 字体 40，JC40511 这种 7 字符必须缩到画布内） */
  ctx.fillStyle = '#000';
  ctx.font = 'bold 27px ' + CRH3A_FONT;
  ctx.fillText(trainNo + (carIdx + 1), 2, 44);
  /* 右半徽标：上半青色底条 + 下半线路色内芯 + 两位车厢号 */
  ctx.fillStyle = '#00F5FB';
  crh3aRoundRect(ctx, 160, 6, 56, 52, 7); ctx.fill();
  ctx.fillStyle = crh3aTint(color, 0.06);
  crh3aRoundRect(ctx, 165, 6, 46, 44, 6); ctx.fill();
  /* 下沿青色横条，编号写在条纹上（与原包 drawString 位置一致） */
  ctx.fillStyle = '#00F5FB';
  ctx.fillRect(165, 40, 46, 12);
  ctx.fillStyle = '#0a1a20';
  ctx.font = 'bold 22px ' + CRH3A_FONT;
  ctx.textAlign = 'center';
  ctx.fillText(carIdx < 9 ? '0' + (carIdx + 1) : String(carIdx + 1), 188, 52);
  ctx.textAlign = 'left';
}
function crh3aDrawLcd(ctx, info, tSec) {
  const W = 1024, H = 352;
  const bg = crh3aTint(info.color, 0.94);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const from = info.fromZh || '起点', to = info.toZh || '终点';
  const next = info.nextZh || to;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111';
  ctx.font = 'bold 52px ' + CRH3A_FONT;
  ctx.fillText(to, W * 0.22, 92);
  ctx.font = 'bold 30px ' + CRH3A_FONT;
  ctx.fillText('终到 Terminal', W * 0.22, 132);
  ctx.font = 'bold 52px ' + CRH3A_FONT;
  ctx.fillText(next, W * 0.78, 92);
  ctx.font = 'bold 30px ' + CRH3A_FONT;
  ctx.fillText('下一站 Next', W * 0.78, 132);
  ctx.font = 'bold 44px ' + CRH3A_FONT;
  ctx.fillText(info.lineName || '市域机场线', W * 0.5, 236);
  ctx.font = 'bold 26px ' + CRH3A_FONT;
  ctx.fillText('Airport Link', W * 0.5, 274);
  /* 滚动箭头：青色描边三角沿中部横带循环 */
  const shift = (tSec * 114) % 137;
  for (let i = 0; i < 8; i++) {
    const x = 340 + i * 137 - shift;
    if (x < 320 || x > 700) continue;
    ctx.strokeStyle = '#00F5FB';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x, 168); ctx.lineTo(x + 34, 186); ctx.lineTo(x, 204);
    ctx.stroke();
  }
  ctx.textAlign = 'left';
}

/* 装配动态显示。返回 displays 句柄挂在 doorSet.crh3a 上 */
function crh3aBuildDisplays(g, i, n, trainNo, color) {
  const D = CRH3A_DATA.dyn;
  if (!D) return null;
  const out = { lcd: null, carTex: null, trainTex: null, meshes: [] };
  const mk = (geo, tex) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    m.userData.noMerge = true;
    g.add(m);
    out.meshes.push(m);
    return m;
  };
  /* 车厢号：两侧，奇偶节 z±5（原包 matrices[i%2+1]） */
  const carC = crh3aCanvas(224, 64);
  crh3aDrawCarNumber(carC.ctx, trainNo, i, color);
  carC.tex.needsUpdate = true;
  out.carTex = carC;
  const dzCar = (i % 2 === 0) ? 5 : -5;
  mk(crh3aDynGeo(D.car_number, [0, 0, 224, 64], crh3aDynPlace(false, dzCar)), carC.tex);
  /* 车端连接处小号牌：非首节正放、非末节反放（原包 car_number_out_list） */
  if (i !== 0) mk(crh3aDynGeo(D.car_number_inside, [0, 0, 224, 64], crh3aDynPlace(false, 0)), carC.tex);
  if (i !== n - 1) mk(crh3aDynGeo(D.car_number_inside, [0, 0, 224, 64], crh3aDynPlace(true, 0)), carC.tex);
  /* 车侧电显：每节两侧（lcd_out_number 两个面共用一张画布） */
  const lcdC = crh3aCanvas(1024, 352);
  out.lcd = lcdC;
  mk(crh3aDynGeo(D.lcd_out_number, [0, 64, 512, 192], crh3aDynPlace(false, 0)), lcdC.tex);
  /* 车头车号：首车反放、末车正放（原包 tnm1/tnm2） */
  if (i === 0 || i === n - 1) {
    const tnC = crh3aCanvas(224, 64);
    crh3aDrawTrainNumber(tnC.ctx, trainNo, color);
    tnC.tex.needsUpdate = true;
    out.trainTex = tnC;
    mk(crh3aDynGeo(D.train_number, [224, 0, 224, 64], crh3aDynPlace(i === 0, 0)), tnC.tex);
  }
  return out;
}

/* 每帧节流刷新电显（玩家车 + 可见 AI 车都走 Train.update → 这里） */
function crh3aTickDisplays(train, dt) {
  if (!train._crh3aDisplays) return;
  train._crh3aLcdAcc = (train._crh3aLcdAcc || 0) + dt;
  if (train._crh3aLcdAcc < 0.2) return;
  train._crh3aLcdAcc = 0;
  const tSec = performance.now() * 0.001;
  const st = train._crh3aRouteInfo || {};
  for (const d of train._crh3aDisplays) {
    if (!d.lcd) continue;
    crh3aDrawLcd(d.lcd.ctx, st, tSec);
    d.lcd.tex.needsUpdate = true;
  }
}

/* 车门动画：t∈[0,1]，doorSide 为站台侧（本地 +1 / -1） */
function crh3aUpdateDoors(set, t, doorSide) {
  for (const L of set.leaves) {
    const open = L.side === doorSide ? t : 0;
    L.mesh.position.z = L.dir * L.slide * open;
  }
  for (const D of set.dlights) {
    const lit = D.side === doorSide && t > 0.02;
    D.mesh.visible = D.on ? lit : !lit;
  }
}

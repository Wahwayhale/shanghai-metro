/* =====================================================================
   地面信号机：单批 InstancedMesh + instanceColor（上绿/CBTC蓝 · 中黄 · 下红）
   —— CBTC 移动闭塞下区间信号机显示允许跨越蓝灯（道岔防护信号机仍按进路显示）
   —— 后备固定闭塞下全线点亮三显示红/黄/绿，按计轴区段占用/出清自动演进
   ===================================================================== */
const SIG_SPACING = 330;
const SIG_CHUNK = 6;
const SIG_RED = 0, SIG_YELLOW = 1, SIG_GREEN = 2;
const SIG_LAMP_Y = [0.33, 0, -0.33];        // 上（绿/CBTC蓝） / 中（黄） / 下（红）
const SIG_LAMP_OF = { 0: 2, 1: 1, 2: 0 };   // 状态 → 灯位
const SIG_BOX_W = 0.38;
const SIG_BOX_H = 1.12;
const SIG_BOX_D = 0.22;
const SIG_BOX_Y = 2.42;

let signals = [];            // { s, dir, state, dispKey, pos, up, fwd, lampIm, ci }
let sigLampMeshes = null;    // 所有分段信号灯 InstancedMesh（每段单批 + instanceColor）
let sigT = 0;

let _sigColorCache = null;
function sigColors() {
  if (_sigColorCache || typeof THREE === 'undefined') return _sigColorCache;
  _sigColorCache = {
    off: new THREE.Color(0x1b2025),
    green: new THREE.Color(0.06, 1.55, 0.42),
    yellow: new THREE.Color(1.75, 0.92, 0.06),
    red: new THREE.Color(1.95, 0.06, 0.05),
    cbtc: new THREE.Color(0.08, 0.62, 1.65)
  };
  return _sigColorCache;
}

/* 计算单架信号机的横向安装位置与支架方式（圆洞贴壁横臂 / 箱涵或明线立柱 / 侧式站台避让内侧立柱） */
function signalPlacementFor(route, s, dir) {
  const ctx = typeof tunnelContextAt === 'function'
    ? tunnelContextAt(route, s)
    : {
        kind: 'atgrade',
        spec: { boreR: 3.55, boreCy: 2.48, boxHalfW: 9.65, floorY: -0.298, sigOffTunnel: 3.05, sigOffOpen: 2.08 }
      };
  const sp = ctx.spec;
  const side = dir > 0 ? -1 : 1; // 行车方向右侧为 side * f.right
  if (ctx.kind === 'station_outer') {
    // 侧式/双岛站台外侧有屏蔽门与站台板，改置于双线中央侧立柱（距本线中心 2.38 m，不侵入站台与限界）
    const innerOff = 2.38;
    return {
      kind: ctx.kind,
      mount: 'pole',
      lat: side * (TRACK_LAT - innerOff),
      boxY: SIG_BOX_Y,
      poleBaseY: sp.floorY,
      bracketLen: 0,
      bracketMidLat: 0
    };
  }
  const inTunnel = ctx.kind === 'bore' || ctx.kind === 'box';
  const off = (inTunnel || ctx.kind === 'station_island') ? sp.sigOffTunnel : sp.sigOffOpen;
  const lat = side * (TRACK_LAT + off);
  if (ctx.kind === 'bore') {
    const dy = SIG_BOX_Y - sp.boreCy;
    const wallX = Math.sqrt(Math.max(0.01, sp.boreR * sp.boreR - dy * dy));
    const innerAttach = off + SIG_BOX_W * 0.5 - 0.02;
    const outerAttach = wallX + 0.10;
    const bracketLen = Math.max(0.22, outerAttach - innerAttach);
    const bracketMidLat = side * (TRACK_LAT + (innerAttach + outerAttach) * 0.5);
    return {
      kind: ctx.kind,
      mount: 'wall_bracket',
      lat,
      boxY: SIG_BOX_Y,
      poleBaseY: sp.floorY,
      bracketLen,
      bracketMidLat
    };
  }
  return {
    kind: ctx.kind,
    mount: 'pole',
    lat,
    boxY: SIG_BOX_Y,
    poleBaseY: ctx.kind === 'elevated' ? -0.34 : sp.floorY,
    bracketLen: 0,
    bracketMidLat: 0
  };
}

function buildSignals(route, group) {
  signals = [];
  const list = [];
  for (let s = 160; s < route.length - 90; s += SIG_SPACING) {
    list.push({ s, dir: 1 });
    list.push({ s, dir: -1 });
  }
  const n = list.length;
  if (!n) return;

  // 单位立方体支架：圆洞内横向伸臂固定于盾构右侧管片壁，箱涵/站台/明线内垂直立柱稳固落地（单批 InstancedMesh 零额外 Draw Call）
  const poleGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxGeo = new THREE.BoxGeometry(SIG_BOX_W, SIG_BOX_H, SIG_BOX_D);
  const lampGeo = new THREE.SphereGeometry(0.115, 8, 6);
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 0.72, metalness: 0.34 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const cols = sigColors();

  const allLampMeshes = [];
  const d = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  for (let start = 0; start < n; start += SIG_CHUNK) {
    const slice = list.slice(start, start + SIG_CHUNK);
    const mCount = slice.length;
    const lampIm = new THREE.InstancedMesh(lampGeo, lampMat, mCount * 3);
    lampIm.frustumCulled = true;
    const poles = new THREE.InstancedMesh(poleGeo, MAT.darkMetal, mCount);
    const boxes = new THREE.InstancedMesh(boxGeo, boxMat, mCount);
    poles.frustumCulled = true;
    boxes.frustumCulled = true;

    slice.forEach((item, k) => {
      const f = route.frameAt(item.s);
      const pl = signalPlacementFor(route, item.s, item.dir);
      const base = f.pos.clone().addScaledVector(f.right, pl.lat);
      const fwd = item.dir > 0 ? f.tan.clone().negate() : f.tan.clone();   // 朝向来车
      const rightBasis = item.dir > 0 ? f.right.clone().negate() : f.right.clone();
      q.setFromRotationMatrix(m.makeBasis(rightBasis, f.up, fwd));

      // 支架：盾构圆洞为短紧凑水平壁挂悬臂（直锚右侧管片壁，绝不斜插地面暗缝），其余为垂直立柱
      if (pl.mount === 'wall_bracket') {
        d.position.copy(f.pos).addScaledVector(f.right, pl.bracketMidLat).addScaledVector(f.up, pl.boxY);
        d.quaternion.setFromRotationMatrix(m.makeBasis(f.right, f.up, f.tan));
        d.scale.set(pl.bracketLen, 0.12, 0.14);
      } else {
        const mastTop = pl.boxY - SIG_BOX_H * 0.5 + 0.08;
        const mastH = Math.max(1.2, mastTop - pl.poleBaseY);
        d.position.copy(base).addScaledVector(f.up, pl.poleBaseY + mastH * 0.5);
        d.quaternion.copy(q);
        d.scale.set(0.11, mastH, 0.11);
      }
      d.updateMatrix();
      poles.setMatrixAt(k, d.matrix);

      // 紧凑型三显示 LED 灯箱
      d.position.copy(base).addScaledVector(f.up, pl.boxY);
      d.quaternion.copy(q);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      boxes.setMatrixAt(k, d.matrix);

      // 三位固定实体灯罩，靠 instanceColor 切换熄灭深灰与点亮 HDR
      for (let c = 0; c < 3; c++) {
        d.position.copy(base)
          .addScaledVector(f.up, pl.boxY + SIG_LAMP_Y[c])
          .addScaledVector(fwd, SIG_BOX_D * 0.5 - 0.025);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        const instIdx = k * 3 + c;
        lampIm.setMatrixAt(instIdx, d.matrix);
        lampIm.setColorAt(instIdx, cols.off);
      }

      signals.push({
        s: item.s, dir: item.dir, state: -1, dispKey: '',
        pos: base.clone(), up: f.up.clone(), fwd: fwd.clone(), q: q.clone(),
        mount: pl.mount, lat: pl.lat,
        lampIm, ci: k
      });
    });

    poles.instanceMatrix.needsUpdate = true; poles.computeBoundingSphere();
    boxes.instanceMatrix.needsUpdate = true; boxes.computeBoundingSphere();
    const lampBound = poles.boundingSphere ? poles.boundingSphere.clone() : null;
    if (lampBound) lampBound.radius += 2.0;
    lampIm.instanceMatrix.needsUpdate = true;
    if (lampIm.instanceColor) lampIm.instanceColor.needsUpdate = true;
    if (lampBound) lampIm.boundingSphere = lampBound;
    else lampIm.computeBoundingSphere();

    group.add(poles, boxes, lampIm);
    allLampMeshes.push(lampIm);
  }

  sigLampMeshes = allLampMeshes;
  sigT = 1;
  updateSignals(0.016);
}

/* 前方同向列车的最小距离（保留供单元测试与后备估算复用） */
function headwayAhead(s, dir) {
  let best = Infinity;
  for (const ai of aiTrains) {
    if (ai.dead || ai.dir !== dir) continue;
    const gap = dir > 0 ? ai.s - s : s - ai.s;
    if (gap > -1 && gap < best) best = gap;
  }
  if (typeof G !== 'undefined' && G.mode === 'driving' && train && dir === playerDirection()) {
    const gap = (G.s - s) * dir;
    if (gap > -1 && gap < best) best = gap;
  }
  return best;
}

/* 三显示：<380 m 红，<900 m 黄，其余绿 */
function signalStateFor(s, dir) {
  const d = headwayAhead(s, dir);
  if (d < 380) return SIG_RED;
  if (d < 900) return SIG_YELLOW;
  return SIG_GREEN;
}

function updateSignals(dt) {
  if (!sigLampMeshes || !signals.length) return;
  if (dt > 0) {
    sigT += dt;
    if (sigT < 0.15) return;
    sigT = 0;
  }

  let axleRes = null;
  if (typeof computeAxleBlocks === 'function') {
    const trains = [];
    for (let i = 0; i < aiTrains.length; i++) {
      const ai = aiTrains[i];
      if (!ai || ai.dead) continue;
      trains.push({ s: ai.s, dir: ai.dir, len: ai.len || 135 });
    }
    if (typeof G !== 'undefined' && G.mode === 'driving' && train) {
      const pLen = typeof playerTrainLen === 'function' ? playerTrainLen() : 140;
      const pDir = typeof playerDirection === 'function' ? playerDirection() : 1;
      trains.push({ s: G.s, dir: pDir, len: pLen });
    }
    axleRes = computeAxleBlocks(signals, trains, 12);
    if (typeof G !== 'undefined') G.occupiedAxles = axleRes.occupiedIndices;
  }

  const fixedInfra = typeof G !== 'undefined' && G.sigMode === 'fixed';
  const turnouts = (typeof IX !== 'undefined' && IX.turnouts) ? IX.turnouts : null;
  const cols = sigColors();
  const dirtyIms = new Set();

  for (let i = 0; i < signals.length; i++) {
    const sg = signals[i];
    let st = axleRes ? axleRes.signalAspects[i] : signalStateFor(sg.s, sg.dir);
    let ixAspect = null;
    if (typeof IX !== 'undefined' && typeof IX.aspectFor === 'function') {
      ixAspect = IX.aspectFor(sg);
      if (ixAspect !== null) st = Math.min(st, ixAspect);
    }
    const nearTurnout = !!(turnouts && turnouts.some(t => Math.abs(t.s - sg.s) < 160));
    const isGuard = ixAspect !== null || nearTurnout;
    const cbtcPermissive = !fixedInfra && !isGuard;
    const dispKey = cbtcPermissive ? `C:${st}` : `F:${st}`;
    sg.state = st;
    if (sg.dispKey === dispKey) continue;
    sg.dispKey = dispKey;

    const lit = cbtcPermissive ? 0 : SIG_LAMP_OF[st];
    const litCol = cbtcPermissive ? cols.cbtc : (st === SIG_RED ? cols.red : st === SIG_YELLOW ? cols.yellow : cols.green);
    for (let c = 0; c < 3; c++) {
      sg.lampIm.setColorAt(sg.ci * 3 + c, c === lit ? litCol : cols.off);
    }
    dirtyIms.add(sg.lampIm);
  }
  dirtyIms.forEach(im => { if (im.instanceColor) im.instanceColor.needsUpdate = true; });
}

/* 本务前方最近信号机（供 ATP 屏与后备固定闭塞模式读取） */
function nextSignalAhead() {
  let best = null, bd = Infinity;
  const dir = playerDirection();
  for (const sg of signals) {
    if (sg.dir !== dir) continue;
    const gap = (sg.s - G.s) * dir;
    if (gap > -6 && gap < bd) { bd = gap; best = { gap, state: sg.state, s: sg.s }; }
  }
  return best;
}

/* =====================================================================
   地面信号机：单批 InstancedMesh + instanceColor（上绿/CBTC蓝 · 中黄 · 下红）
   —— CBTC 移动闭塞下区间信号机显示允许跨越蓝灯（道岔防护信号机仍按进路显示）
   —— 后备固定闭塞下全线点亮三显示红/黄/绿，按计轴区段占用/出清自动演进
   ===================================================================== */
const SIG_SPACING = 330;
const SIG_CHUNK = 16;
const SIG_RED = 0, SIG_YELLOW = 1, SIG_GREEN = 2;
const SIG_LAMP_Y = [0.42, 0, -0.42];        // 上（绿/CBTC蓝） / 中（黄） / 下（红）
const SIG_LAMP_OF = { 0: 2, 1: 1, 2: 0 };   // 状态 → 灯位

let signals = [];            // { s, dir, state, dispKey, pos, up, fwd, lampIm, ci }
let sigLampMeshes = null;    // 所有分段信号灯 InstancedMesh（每段单批 + instanceColor）
let sigT = 0;

let _sigColorCache = null;
function sigColors() {
  if (_sigColorCache || typeof THREE === 'undefined') return _sigColorCache;
  _sigColorCache = {
    off: new THREE.Color(0x181c20),
    green: new THREE.Color(0.06, 1.55, 0.42),
    yellow: new THREE.Color(1.75, 0.92, 0.06),
    red: new THREE.Color(1.95, 0.06, 0.05),
    cbtc: new THREE.Color(0.10, 0.58, 1.48)
  };
  return _sigColorCache;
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

  const poleGeo = new THREE.CylinderGeometry(0.075, 0.095, 2.55, 6);
  const boxGeo = new THREE.BoxGeometry(0.52, 1.42, 0.24);
  const lampGeo = new THREE.SphereGeometry(0.155, 6, 4);
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.82, metalness: 0.28 });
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
      const lat = item.dir > 0 ? -(TRACK_LAT + 1.55) : (TRACK_LAT + 1.55);
      const base = f.pos.clone().addScaledVector(f.right, lat);
      const fwd = item.dir > 0 ? f.tan.clone().negate() : f.tan.clone();   // 朝向来车
      q.setFromRotationMatrix(m.makeBasis(f.right, f.up, fwd));

      // 立柱
      d.position.copy(base).addScaledVector(f.up, 1.27);
      d.quaternion.copy(q); d.scale.set(1, 1, 1);
      d.updateMatrix();
      poles.setMatrixAt(k, d.matrix);

      // 灯箱
      d.position.copy(base).addScaledVector(f.up, 2.62);
      d.updateMatrix();
      boxes.setMatrixAt(k, d.matrix);

      // 三位固定实体灯罩，靠 instanceColor 切换熄灭深灰与点亮 HDR
      for (let c = 0; c < 3; c++) {
        d.position.copy(base)
          .addScaledVector(f.up, 2.62 + SIG_LAMP_Y[c])
          .addScaledVector(fwd, 0.17);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        const instIdx = k * 3 + c;
        lampIm.setMatrixAt(instIdx, d.matrix);
        lampIm.setColorAt(instIdx, cols.off);
      }

      signals.push({
        s: item.s, dir: item.dir, state: -1, dispKey: '',
        pos: base.clone(), up: f.up.clone(), fwd: fwd.clone(), q: q.clone(),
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

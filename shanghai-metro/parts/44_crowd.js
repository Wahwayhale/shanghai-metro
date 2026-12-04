/* ================================================================
   乘客系统：低模人体 + 行走动画 + 上下车乘降 + 换乘通道真实客流
   ================================================================ */
const AXIS_X = typeof THREE !== 'undefined' ? new THREE.Vector3(1, 0, 0) : null;
const CROWD_UP = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 1, 0) : null;
const CROWD_CLOTHES = ['#2c3a4a', '#3d3a35', '#1f242a', '#4a4f57', '#6b5a4a', '#8a929a', '#39434a', '#5b4a55', '#7a2f33', '#2f4a5a', '#5a6b4a', '#c9c3b6', '#8a5a3a', '#334a5c'];
const CROWD_SKIN = ['#d9b391', '#c99a76', '#a8764f', '#e2c2a4', '#b98a63'];
const CROWD_HAIR = ['#141416', '#241a15', '#3a2a20', '#4a3a2c', '#2a2a2e'];

/* 纯几何站台可行走边界与避障推离（供 StationCrowd 与单测共用，杜绝人走铁轨与穿柱/穿电梯/穿座椅） */
function crowdWalkableXBounds(cfg, platSide, z, allowDoorEdge = false) {
  const topo = cfg.topology || 'island';
  const zPlat = cfg.zPlat || 70;
  const pad = allowDoorEdge ? 0.14 : 0.46;
  if (topo === 'side' || topo === 'double_island') {
    const side = platSide > 0 ? 1 : -1;
    const minAbs = (cfg.sidePsdX || 7.38) + (allowDoorEdge ? 0.12 : 0.46);
    const maxAbs = (cfg.outerCx || 9.32) + 1.44;
    if (cfg.hasTransfer && cfg.trPass && cfg.trPass.outerPlat && side < 0 && z > zPlat - 0.5) {
      const cx = cfg.trPass.xOff != null ? cfg.trPass.xOff : -(cfg.outerCx || 9.32);
      const hw = Math.max(0.9, (cfg.trPass.corrHalfW || 1.78) - 0.34);
      return [cx - hw, cx + hw];
    }
    return side < 0 ? [-maxAbs, -minAbs] : [minAbs, maxAbs];
  }
  const phw = cfg.platHalfW || 4.0;
  if (cfg.hasTransfer && (!cfg.trPass || !cfg.trPass.outerPlat) && z > zPlat - 0.5) {
    const zMid = cfg.zMid || (zPlat + 21);
    const corrHw = (cfg.trPass && cfg.trPass.corrHalfW) || 3.2;
    const hallHw = (cfg.trPass && cfg.trPass.hallHalfW) || 3.6;
    const hw = Math.max(1.2, (z > zMid ? hallHw : corrHw) - 0.38);
    return [-hw, hw];
  }
  const hw = Math.max(1.2, phw - pad);
  return [-hw, hw];
}

function crowdPointHitsObstacle(x, z, obstacles, personR = 0.28) {
  if (!obstacles || !obstacles.length) return false;
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (ob.kind === 'circle') {
      const dx = x - ob.cx, dz = z - ob.cz, minD = ob.r + personR;
      if (dx * dx + dz * dz < minD * minD) return true;
    } else if (ob.kind === 'box') {
      if (x > ob.x0 - personR && x < ob.x1 + personR && z > ob.z0 - personR && z < ob.z1 + personR) return true;
    }
  }
  return false;
}

function crowdResolvePoint(pos, cfg, platSide, allowCorridor = false, allowDoorEdge = false, personR = 0.28) {
  const zPlat = cfg.zPlat || 70;
  const zEnd = cfg.zEnd || (zPlat + 24);
  const canCorr = allowCorridor && cfg.hasTransfer && (
    cfg.topology === 'island'
      ? (!cfg.trPass || !cfg.trPass.outerPlat)
      : (cfg.trPass && cfg.trPass.outerPlat && platSide < 0)
  );
  const zMin = -(zPlat - 1.4);
  const zMax = canCorr ? (zEnd - 0.9) : (zPlat - 1.4);
  pos.z = Math.max(zMin, Math.min(zMax, pos.z));
  let [xMin, xMax] = crowdWalkableXBounds(cfg, platSide, pos.z, allowDoorEdge);
  pos.x = Math.max(xMin, Math.min(xMax, pos.x));

  const obs = cfg.obstacles;
  if (obs && obs.length) {
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < obs.length; i++) {
        const ob = obs[i];
        if (ob.kind === 'circle') {
          const dx = pos.x - ob.cx, dz = pos.z - ob.cz;
          const minD = ob.r + personR;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD) {
            const d = Math.sqrt(d2);
            // 优先向两侧净空步行道侧向推离，避免被前后相邻立柱/垃圾桶夹死
            let nx = d > 1e-4 ? dx / d : 0;
            let nz = d > 1e-4 ? dz / d : 0;
            if (Math.abs(nx) < 0.35) {
              const roomR = xMax - ob.cx, roomL = ob.cx - xMin;
              const prefDir = roomR >= roomL ? 1 : -1;
              if ((prefDir > 0 && ob.cx + minD + 0.03 <= xMax) || (prefDir < 0 && ob.cx - minD - 0.03 >= xMin)) {
                nx = prefDir; nz = 0;
              } else if (d <= 1e-4) {
                nx = 0; nz = 1;
              }
            }
            pos.x = ob.cx + nx * (minD + 0.03);
            pos.z = ob.cz + nz * (minD + 0.03);
            moved = true;
          }
        } else if (ob.kind === 'box') {
          const bx0 = ob.x0 - personR, bx1 = ob.x1 + personR;
          const bz0 = ob.z0 - personR, bz1 = ob.z1 + personR;
          if (pos.x > bx0 && pos.x < bx1 && pos.z > bz0 && pos.z < bz1) {
            const penL = pos.x - bx0, penR = bx1 - pos.x;
            const penB = pos.z - bz0, penT = bz1 - pos.z;
            const cands = [];
            // 若左右两侧仍有净空步行道，优先侧向绕行（0.65 权重），减少 Z 向来回反弹
            if (bx0 >= xMin + 0.02) cands.push({ pen: penL * 0.65, x: bx0 - 0.03, z: pos.z });
            if (bx1 <= xMax - 0.02) cands.push({ pen: penR * 0.65, x: bx1 + 0.03, z: pos.z });
            cands.push({ pen: penB, x: pos.x, z: bz0 - 0.03 });
            cands.push({ pen: penT, x: pos.x, z: bz1 + 0.03 });
            cands.sort((a, b) => a.pen - b.pen);
            pos.x = cands[0].x;
            pos.z = cands[0].z;
            moved = true;
          }
        }
      }
      pos.z = Math.max(zMin, Math.min(zMax, pos.z));
      [xMin, xMax] = crowdWalkableXBounds(cfg, platSide, pos.z, allowDoorEdge);
      pos.x = Math.max(xMin, Math.min(xMax, pos.x));
      if (!moved) break;
    }
  }
  return pos;
}

let CROWD_SHARED = null;
function getCrowdShared() {
  if (CROWD_SHARED) return CROWD_SHARED;
  const torsoPts = [
    new THREE.Vector2(0.001, -0.39),
    new THREE.Vector2(0.155, -0.32),
    new THREE.Vector2(0.132, 0.00),
    new THREE.Vector2(0.180, 0.22),
    new THREE.Vector2(0.062, 0.335),
    new THREE.Vector2(0.055, 0.425),
    new THREE.Vector2(0.001, 0.43)
  ];
  const bodyGeo = new THREE.LatheGeometry(torsoPts, 8);
  bodyGeo.scale(1.14, 1.0, 0.72);
  bodyGeo.computeVertexNormals();
  const legPts = [
    new THREE.Vector2(0.001, -0.68),
    new THREE.Vector2(0.072, -0.66),
    new THREE.Vector2(0.048, -0.56),
    new THREE.Vector2(0.058, -0.32),
    new THREE.Vector2(0.070, 0.02),
    new THREE.Vector2(0.001, 0.05)
  ];
  const legGeo = new THREE.LatheGeometry(legPts, 6);
  legGeo.scale(0.92, 1.0, 1.18);
  legGeo.computeVertexNormals();
  const armGeo = new THREE.CapsuleGeometry(0.043, 0.36, 2, 5); armGeo.translate(0, -0.22, 0);
  const headGeo = new THREE.SphereGeometry(0.116, 7, 5); headGeo.scale(0.94, 1.06, 0.95);
  const hairGeo = new THREE.SphereGeometry(0.121, 7, 4, 0, TAU, 0, PI * 0.56); hairGeo.scale(0.95, 1.06, 0.96);
  CROWD_SHARED = {
    geo: {
      body: bodyGeo,
      head: headGeo,
      hair: hairGeo,
      leg: legGeo,
      arm: armGeo
    },
    mat: {
      body: new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02 }),
      skin: new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.0 }),
      hair: new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05 }),
      leg: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 }),
      arm: new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02 })
    }
  };
  return CROWD_SHARED;
}

class StationCrowd {
  constructor(parent, st, underground, pt, doorsZ, opts = {}) {
    this.pt = pt;
    this.topology = opts.topology || (st && st.topology) || 'island';
    this.zPlat = opts.platHalf || 70;
    this.platHalfW = opts.platHalfW || 4.0;
    this.sidePsdX = opts.sidePsdX || 7.38;
    this.outerCx = opts.outerCx || 9.32;
    this.trPass = opts.trPass || null;
    this.nav = opts.nav || null;
    this.obstacles = Array.isArray(opts.obstacles) ? opts.obstacles : [];
    this.zMid = (this.trPass && this.trPass.zM) || (this.zPlat + (this.topology === 'island' ? 21 : 14));
    this.zEnd = (this.trPass && this.trPass.zB) || (this.zPlat + (this.topology === 'island' ? 33 : 24));
    this.trainLen = opts.trainLen || 138.55;
    this.doors = doorsZ.slice().sort((a, b) => a - b);
    this.hasTransfer = !!(st && st.tr && st.tr.length && (!this.trPass || (this.trPass.doors && this.trPass.doors.length)));
    this.trCount = this.hasTransfer ? (this.topology === 'island' ? 14 : 8) : 0;
    this.concCount = (this.nav && this.nav.concourseKind === 'hall')
      ? 10
      : (this.nav && this.nav.concourseKind === 'bridge' && Array.isArray(this.nav.ramps) && this.nav.ramps.length) ? 4 : 0;
    this.N = 54 + this.trCount + this.concCount;
    this._simT = 0;
    this.waitingCount = (typeof G !== 'undefined' && G.tod === 'night') ? 13 : (typeof G !== 'undefined' && G.tod === 'day') ? 30 : 24;
    this.rng = mulberry32(9001 + st.index * 137);
    this.exchanged = false;
    this.exchangeTotal = 0;
    this.exchangeBoard = [];
    this.doorT = 0;
    this.activeSide = -1;
    this.boardDelay = 0;
    this.boardQueue = [];
    this.acc = 0;
    this._idleTick = 0;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.dummy = new THREE.Object3D();
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this.build();
    this.reset();
  }

  _navCfg() {
    return {
      topology: this.topology,
      zPlat: this.zPlat,
      zMid: this.zMid,
      zEnd: this.zEnd,
      platHalfW: this.platHalfW,
      sidePsdX: this.sidePsdX,
      outerCx: this.outerCx,
      hasTransfer: this.hasTransfer,
      trPass: this.trPass,
      obstacles: this.obstacles
    };
  }

  build() {
    const N = this.N;
    const { geo, mat } = getCrowdShared();
    const crowdBound = new THREE.Sphere(new THREE.Vector3(0, this.pt + 1, 16), Math.max(98, this.zEnd + 16));

    const mk = (g, m) => {
      const im = new THREE.InstancedMesh(g, m, N);
      im.boundingSphere = crowdBound;
      im.frustumCulled = true;
      im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
      return im;
    };
    this.body = mk(geo.body, mat.body);
    this.head = mk(geo.head, mat.skin);
    this.hair = mk(geo.hair, mat.hair);
    this.legL = mk(geo.leg, mat.leg);
    this.legR = mk(geo.leg, mat.leg);
    this.armL = mk(geo.arm, mat.arm);
    this.armR = mk(geo.arm, mat.arm);

    this.colBody = [];
    this.colSkin = [];
    this.colHair = [];
    for (let i = 0; i < N; i++) {
      this.colBody.push(new THREE.Color(CROWD_CLOTHES[Math.floor(this.rng() * CROWD_CLOTHES.length)]));
      this.colSkin.push(new THREE.Color(CROWD_SKIN[Math.floor(this.rng() * CROWD_SKIN.length)]));
      this.colHair.push(new THREE.Color(CROWD_HAIR[Math.floor(this.rng() * CROWD_HAIR.length)]));
      this.body.setColorAt(i, this.colBody[i]);
      this.armL.setColorAt(i, this.colBody[i]);
      this.armR.setColorAt(i, this.colBody[i]);
      this.head.setColorAt(i, this.colSkin[i]);
      this.hair.setColorAt(i, this.colHair[i]);
      const legCol = new THREE.Color(['#2b3038', '#343a42', '#3d4048', '#2e3540', '#464a50'][Math.floor(this.rng() * 5)]);
      this.legL.setColorAt(i, legCol);
      this.legR.setColorAt(i, legCol);
    }
    [this.body, this.head, this.hair, this.armL, this.armR, this.legL, this.legR].forEach(m => {
      m.instanceColor.needsUpdate = true;
    });
  }

  _pickWaitSpot(platSide, waitMin, waitMax, placed) {
    const rng = this.rng;
    const cfg = this._navCfg();
    const [xMin, xMax] = crowdWalkableXBounds(cfg, platSide, 0, false);
    const xSpan = Math.max(0.2, (xMax - xMin) - 0.16);
    for (let tries = 0; tries < 24; tries++) {
      let x;
      if (this.topology === 'island') {
        // 岛式站台偏向对应股道侧候车，同时避开正中立柱/电梯带
        const bandLo = platSide < 0 ? xMin + 0.08 : Math.max(xMin + 0.08, 0.55);
        const bandHi = platSide < 0 ? Math.min(xMax - 0.08, -0.55) : xMax - 0.08;
        x = bandLo + rng() * Math.max(0.15, bandHi - bandLo);
      } else {
        x = (xMin + 0.08) + rng() * xSpan;
      }
      const z = waitMin + rng() * Math.max(16, waitMax - waitMin);
      if (crowdPointHitsObstacle(x, z, this.obstacles, 0.34)) continue;
      let tooClose = false;
      for (let j = 0; j < placed.length; j++) {
        const dx = x - placed[j].x, dz = z - placed[j].z;
        if (dx * dx + dz * dz < 0.58 * 0.58) { tooClose = true; break; }
      }
      if (!tooClose) return { x, z };
    }
    const fallback = { x: (xMin + xMax) * 0.5, z: Math.max(waitMin, Math.min(waitMax, 8)) };
    crowdResolvePoint(fallback, cfg, platSide, false, false, 0.34);
    return fallback;
  }

  reset() {
    this.exchanged = false;
    this.exchangeTotal = 0;
    this.exchangeBoard = [];
    this.doorT = 0;
    this._simT = 0;
    const rng = this.rng;
    const cfg = this._navCfg();
    this.people = [];
    const placed = [];
    const baseN = this.N - this.trCount - this.concCount;
    const trEndN = baseN + this.trCount;
    const waitMin = Math.max(-(this.zPlat - 6), this.zPlat - this.trainLen - 2);
    const waitMax = this.zPlat - 4;
    const isOuter = this.topology === 'side' || this.topology === 'double_island';
    const outerTrX = (this.trPass && this.trPass.xOff != null) ? this.trPass.xOff : -this.outerCx;
    const concNav = this.nav;
    const concFloorY = (concNav && concNav.areas && concNav.areas[0]) ? (concNav.areas[0].y + 0.08) : (this.pt + 4.35);
    const concRamps = (concNav && Array.isArray(concNav.ramps)) ? concNav.ramps : [];
    const escRamps = concRamps.filter(r => r.kind !== 'stairs');
    const rampPool = escRamps.length ? escRamps : concRamps;
    for (let i = 0; i < this.N; i++) {
      if (i >= trEndN) {
        const k = i - trEndN;
        if (rampPool.length && k < Math.min(6, this.concCount)) {
          const ramp = rampPool[k % rampPool.length];
          const tInit = ((k * 0.27) + 0.15) % 0.85;
          const xRight = ramp.x1 - 0.24 - (k % 2) * 0.06;
          const dirTravel = ramp.autoDir < 0 ? -1 : 1;
          const zSpan = ramp.zTop - ramp.zBottom;
          const ySpan = ramp.yTop - ramp.yBottom;
          const faceZ = dirTravel * zSpan >= 0 ? 0 : PI;
          this.people.push({
            x: xRight,
            y: ramp.yBottom + ySpan * tInit,
            z: ramp.zBottom + zSpan * tInit,
            ramp,
            rampT: tInit,
            dirTravel,
            state: 'conc_ramp',
            rot: faceZ,
            phase: rng() * TAU,
            speed: ramp.kind === 'stairs' ? 0.55 : (ramp.speed || 0.62),
            h: 0.90 + rng() * 0.10,
            scale: 1,
            fade: 0,
            moving: ramp.kind === 'stairs'
          });
        } else {
          // 站厅闸机宽通道（x = -3.63）及西侧商业廊道往返客流
          const wk = k - Math.min(6, this.concCount);
          const westCorridor = concNav && concNav.paidZone && concNav.paidZone.westCorridor && (wk % 2 === 1);
          const xStart = westCorridor ? -8.45 : -3.63;
          const zA = westCorridor ? -28 : (wk < 2 ? -51.5 : 39.5);
          const zB = westCorridor ? 28 : (wk < 2 ? -39.5 : 51.5);
          const zInit = zA + (zB - zA) * ((wk * 0.35 + 0.2) % 0.8);
          this.people.push({
            x: xStart,
            y: concFloorY,
            z: zInit,
            tx: xStart,
            tz: (wk % 2 === 0) ? zB : zA,
            wpA: { x: xStart, z: zA },
            wpB: { x: xStart, z: zB },
            wpDir: wk % 2 === 0 ? 1 : -1,
            state: 'conc_walk',
            rot: wk % 2 === 0 ? 0 : PI,
            phase: rng() * TAU,
            speed: 1.15 + (wk % 3) * 0.12,
            h: 0.90 + rng() * 0.11,
            scale: 1,
            fade: 0,
            moving: true
          });
        }
        continue;
      }
      if (i >= baseN && i < trEndN) {
        // 换乘通道双向真实客流：岛式在中央走廊，侧式/双岛严格限定于 -X 侧站台与外侧换乘廊，绝不踏入正线轨道
        const k = i - baseN;
        const toHall = (k % 2) === 0;
        const platSide = isOuter ? -1 : (toHall ? 1 : -1);
        let x, laneOut, laneBack, portalX, platTargetX;
        if (isOuter) {
          // 侧式站台设备（立柱/长椅/垃圾桶）位于中线 outerCx，换乘客流沿左右两侧净空通道行走（±0.86 m）
          laneOut = outerTrX + 0.86;
          laneBack = outerTrX - 0.86;
          x = toHall ? laneOut : laneBack;
          portalX = outerTrX + (toHall ? 0.35 : -0.35);
          platTargetX = outerTrX + (k % 2 === 0 ? 0.86 : -0.86);
        } else {
          const laneMag = Math.min(this.platHalfW - 0.85, 0.78 + (k % 4) * 0.38);
          laneOut = laneMag;
          laneBack = -laneMag;
          x = toHall ? laneOut : laneBack;
          const hallLim = Math.max(1.2, ((this.trPass && this.trPass.hallHalfW) || 3.6) - 0.65);
          portalX = (k % 2 === 0 ? -1 : 1) * Math.min(1.85, hallLim);
          platTargetX = -Math.min(this.platHalfW - 0.75, 1.45 + (k % 4) * 0.36);
        }
        const zSpan = Math.max(16, (this.zEnd - 2.5) - (this.zPlat - 14));
        const z = (this.zPlat - 14) + (k / Math.max(1, this.trCount)) * zSpan;
        const p = {
          x, z,
          tx: toHall ? portalX : platTargetX,
          tz: toHall ? (this.zEnd - 2.6 - (i % 3) * 0.8) : Math.min(this.zPlat - 6, 16 + (k % 5) * 6.5),
          laneOut,
          laneBack,
          portalX,
          platTargetX,
          platSide,
          role: 'transfer',
          state: toHall ? 'tr_to_hall' : 'tr_to_plat',
          rot: toHall ? 0 : PI,
          phase: rng() * TAU,
          speed: 1.28 + (k % 4) * 0.14,
          h: 0.9 + rng() * 0.12,
          scale: 1,
          fade: 0,
          moving: true
        };
        crowdResolvePoint(p, cfg, platSide, true, false, 0.28);
        this.people.push(p);
        continue;
      }
      const spare = i >= this.waitingCount;
      const platSide = (i % 2 === 0) ? -1 : 1;
      const rot = isOuter
        ? (platSide < 0 ? PI / 2 + (rng() - 0.5) * 0.5 : -PI / 2 + (rng() - 0.5) * 0.5)
        : (platSide < 0 ? -PI / 2 + (rng() - 0.5) * 0.55 : PI / 2 + (rng() - 0.5) * 0.55);
      const spot = spare ? { x: -24, z: 0 } : this._pickWaitSpot(platSide, waitMin, waitMax, placed);
      if (!spare) placed.push(spot);
      this.people.push({
        x: spot.x,
        z: spot.z,
        tx: 0, tz: 0,
        platSide,
        state: spare ? 'spare' : 'wait',
        rot,
        phase: rng() * TAU,
        speed: 0,
        h: 0.9 + rng() * 0.12,
        scale: spare ? 0 : 1,
        fade: 0,
        moving: false
      });
    }
    for (let i = 0; i < this.N; i++) {
      if (this.people[i].state === 'spare') this.zeroInstance(i);
    }
    this.update(0, 0, true);
  }

  transferringCount() {
    let c = 0;
    for (const p of this.people) {
      if (p.state === 'tr_to_hall' || p.state === 'tr_to_plat' || p.z > this.zPlat - 2) c++;
    }
    return c;
  }

  zeroInstance(i) {
    const d = this.dummy;
    d.position.set(0, -50, 0);
    d.quaternion.identity();
    d.scale.set(0.0001, 0.0001, 0.0001);
    d.updateMatrix();
    [this.body, this.head, this.hair, this.legL, this.legR, this.armL, this.armR].forEach(m => m.setMatrixAt(i, d.matrix));
    [this.body, this.head, this.hair, this.legL, this.legR, this.armL, this.armR].forEach(m => { m.instanceMatrix.needsUpdate = true; });
  }

  update(dt, doorT, force = false, activeSide = null) {
    this.doorT = doorT || 0;
    if (activeSide === -1 || activeSide === 1) this.activeSide = activeSide;
    if (doorT > 0.72 && !this.exchanged) this.startExchange(this.activeSide);
    if (this.exchanged && this.doorT > 0.45) this.exchangeAge = (this.exchangeAge || 0) + dt;
    else if (!this.exchanged || this.doorT < 0.12) this.exchangeAge = 0;
    if (this.boardDelay > 0) {
      this.boardDelay -= dt;
      if (this.boardDelay <= 0) this.startBoarding();
    }
    const cfg = this._navCfg();
    const isOuter = this.topology === 'side' || this.topology === 'double_island';
    if (doorT < 0.12) {
      for (const p of this.people) {
        if (p.state === 'board') {
          p.state = 'wait'; p.speed = 0; p._stateT = 0; p._stuckT = 0;
          crowdResolvePoint(p, cfg, p.platSide || -1, false, false, 0.28);
        }
      }
    }
    const N = this.N;
    this._simT = (this._simT || 0) + dt;
    const t = this._simT;
    const d = this.dummy, q = this._q, q2 = this._q2, v = this._v;
    this._idleTick = (this._idleTick + 1) & 3;
    const idlePhase = this._idleTick;
    let dirty = force;

    for (let i = 0; i < N; i++) {
      const p = this.people[i];
      if (p.state === 'spare') continue;
      if (p.scale <= 0.001 && p.state === 'gone') continue;
      /* 静止站立候车的乘客按 4 组轮流刷新矩阵（7.5 Hz，仅微弱呼吸起伏）；移动/乘降/换乘全帧刷新。 */
      if (!force && p.state === 'wait' && !p.moving && ((i + idlePhase) & 3) !== 0) continue;
      dirty = true;

      // 换乘通道客流与站厅/扶梯右立客流：均受模拟时钟 dt 驱动
      if (p.state === 'conc_ramp' && p.ramp) {
        const rm = p.ramp;
        const zSpan = rm.zTop - rm.zBottom;
        const stepT = ((p.speed * Math.cos(0.5)) / Math.max(1, Math.abs(zSpan))) * dt;
        p.rampT = (p.rampT + p.dirTravel * stepT) % 1;
        if (p.rampT < 0) p.rampT += 1;
        p.x = rm.x1 - 0.24;
        p.y = rm.yBottom + (rm.yTop - rm.yBottom) * p.rampT;
        p.z = rm.zBottom + zSpan * p.rampT;
        if (rm.kind === 'stairs') {
          p.phase += dt * 7.2;
          p.moving = true;
        } else {
          p.moving = false;
        }
      } else if (p.state === 'conc_walk') {
        const dx = p.tx - p.x, dz = p.tz - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          p.wpDir *= -1;
          const next = p.wpDir > 0 ? p.wpB : p.wpA;
          p.tx = next.x; p.tz = next.z;
        } else {
          const sp = Math.min(dist, p.speed * dt);
          p.x += (dx / dist) * sp;
          p.z += (dz / dist) * sp;
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 7.8;
        }
        p.moving = true;
      } else if (p.state === 'tr_to_hall') {
        const targetX = p.z < this.zMid ? (p.laneOut != null ? p.laneOut : (isOuter ? -this.outerCx + 0.45 : 1.25)) : (p.portalX != null ? p.portalX : (isOuter ? -this.outerCx : 1.5));
        const targetZ = p.z < this.zMid ? (this.zMid + 1.0) : p.tz;
        const dx = targetX - p.x, dz = targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (p.z >= this.zMid - 0.5 && dist < 0.55) {
          p.state = 'tr_to_plat';
          p.tx = p.platTargetX != null ? p.platTargetX : (isOuter ? -this.outerCx - 0.45 : -1.8);
          p.tz = Math.min(this.zPlat - 6, 16 + (i % 6) * 6.8);
          p.rot = PI;
          p.moving = true;
        } else if (dist > 0.01) {
          const sp = p.speed * dt;
          p.x += dx / dist * Math.min(sp, dist);
          p.z += dz / dist * Math.min(sp, dist);
          crowdResolvePoint(p, cfg, p.platSide || -1, true, false, 0.28);
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        }
      } else if (p.state === 'tr_to_plat') {
        const targetX = p.z > this.zPlat - 0.8 ? (p.laneBack != null ? p.laneBack : (isOuter ? -this.outerCx - 0.45 : -1.25)) : p.tx;
        const targetZ = p.z > this.zPlat - 0.8 ? (this.zPlat - 2.0) : p.tz;
        const dx = targetX - p.x, dz = targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (p.z <= this.zPlat - 1.5 && dist < 0.55) {
          p.state = 'tr_to_hall';
          p.tz = this.zEnd - 2.6 - (i % 3) * 0.8;
          p.moving = true;
        } else if (dist > 0.01) {
          const sp = p.speed * dt;
          p.x += dx / dist * Math.min(sp, dist);
          p.z += dz / dist * Math.min(sp, dist);
          crowdResolvePoint(p, cfg, p.platSide || -1, true, false, 0.28);
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        }
      } else if (p.state === 'board' || p.state === 'alight' || p.state === 'leave') {
        // 站台上下车行走：两段式避障 + 滞留切向绕行 + 超时保底收口，杜绝在柱椅前死锁拖延
        p._stateT = (p._stateT || 0) + dt;
        const sgn = p.platSide || -1;
        const needLaneFirst = p.state === 'board' && Math.abs(p.z - p.tz) > 0.85;
        const goalX = needLaneFirst
          ? (isOuter ? sgn * (this.sidePsdX + 0.95) : sgn * Math.max(0.85, this.platHalfW - 0.95))
          : p.tx;
        const dx = goalX - p.x, dz = p.tz - p.z;
        const distGoal = Math.hypot(dx, dz);
        const distFinal = Math.hypot(p.tx - p.x, p.tz - p.z);
        const allowDoorEdge = (p.state === 'board' && this.doorT > 0.45 && Math.abs(p.z - p.tz) < 0.95)
          || (p.state === 'alight' && distFinal > 1.0);
        const age = this.exchangeAge || 0;
        const finishAlight = () => {
          p._stateT = 0; p._stuckT = 0; p.moving = false;
          const canTransferFromHere = this.hasTransfer && (!isOuter || (p.platSide < 0 && this.trPass && this.trPass.outerPlat));
          if (canTransferFromHere && (i % 2 === 0)) {
            p.state = 'tr_to_hall';
            if (isOuter) {
              const outerTrX = (this.trPass && this.trPass.xOff != null) ? this.trPass.xOff : -this.outerCx;
              p.laneOut = outerTrX + 0.86;
              p.laneBack = outerTrX - 0.86;
              p.portalX = outerTrX + 0.30;
              p.platTargetX = outerTrX - 0.86;
            } else {
              const lm = Math.min(this.platHalfW - 0.85, 0.85 + (i % 4) * 0.36);
              p.laneOut = lm;
              p.laneBack = -lm;
              p.portalX = (i % 3 === 0 ? -1 : 1) * Math.min(1.75, ((this.trPass && this.trPass.hallHalfW) || 3.6) - 0.65);
              p.platTargetX = -lm;
            }
            p.tz = this.zEnd - 2.6 - (i % 3) * 0.8;
            p.moving = true;
          } else {
            p.state = 'leave';
            p.tx = isOuter ? (sgn * (this.outerCx - 0.82)) : (sgn * 0.95);
            p.tz = p.z >= 0 ? 40.2 : -40.2;
          }
        };

        if (p.state === 'board' && (distFinal <= 0.32 || p._stuckT > 1.5 || p._stateT > 8.0 || age > 10.5)) {
          p.moving = false; p.state = 'gone'; p.fade = 0.28; p._stuckT = 0;
        } else if (p.state === 'alight' && (distFinal <= 0.34 || p._stuckT > 1.5 || p._stateT > 6.0 || age > 9.0)) {
          finishAlight();
        } else if (p.state === 'leave' && (distFinal <= 0.34 || p._stuckT > 1.5 || p._stateT > 9.0)) {
          p.moving = false; p.state = 'gone'; p.fade = 0.30; p._stuckT = 0;
        } else if (distGoal > 0.05) {
          const prevX = p.x, prevZ = p.z;
          const sp = Math.max(1.2, p.speed || 1.6) * dt;
          p.x += dx / distGoal * Math.min(sp, distGoal);
          p.z += dz / distGoal * Math.min(sp, distGoal);
          crowdResolvePoint(p, cfg, sgn, false, allowDoorEdge, 0.28);
          const moved = Math.hypot(p.x - prevX, p.z - prevZ);
          if (moved < sp * 0.25 && distFinal > 0.35) {
            p._stuckT = (p._stuckT || 0) + dt;
            const sideSign = (i % 2 === 0) ? 1 : -1;
            const perp = sp * 0.95 * sideSign;
            p.x += (-dz / distGoal) * perp;
            p.z += (dx / distGoal) * perp;
            crowdResolvePoint(p, cfg, sgn, false, allowDoorEdge, 0.28);
          } else {
            p._stuckT = Math.max(0, (p._stuckT || 0) - dt * 0.5);
          }
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        }
      } else {
        p.moving = false;
      }

      if (p.state === 'gone') {
        p.fade -= dt;
        p.scale = Math.max(0, p.fade / 0.32);
        if (p.scale <= 0.002) { p.scale = 0; this.zeroInstance(i); continue; }
      }

      const h = p.h * p.scale;
      const bob = p.moving ? Math.abs(Math.sin(p.phase)) * 0.025 : Math.sin(t * 1.3 + p.phase) * 0.005;
      const yb = (p.y != null ? p.y : this.pt) + bob;
      q.setFromAxisAngle(CROWD_UP, p.rot);
      const legA = p.moving ? Math.sin(p.phase) * 0.45 : 0;
      const armA = p.moving ? -Math.sin(p.phase) * 0.36 : 0.04;

      // 躯干
      d.position.set(p.x, yb + 1.08 * h, p.z);
      d.quaternion.copy(q);
      d.scale.set(h, h, h);
      d.updateMatrix();
      this.body.setMatrixAt(i, d.matrix);

      // 头 / 头发
      d.position.set(p.x, yb + 1.57 * h, p.z);
      d.scale.set(h, h, h);
      d.updateMatrix();
      this.head.setMatrixAt(i, d.matrix);
      v.set(0, 0.012, -0.012).applyQuaternion(q);
      d.position.set(p.x + v.x * h, yb + 1.59 * h, p.z + v.z * h);
      d.updateMatrix();
      this.hair.setMatrixAt(i, d.matrix);

      // 腿
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        v.set(side * 0.092, 0, 0).applyQuaternion(q);
        d.position.set(p.x + v.x * h, yb + 0.72 * h, p.z + v.z * h);
        q2.setFromAxisAngle(AXIS_X, side > 0 ? legA : -legA);
        d.quaternion.copy(q).multiply(q2);
        d.updateMatrix();
        (k === 0 ? this.legL : this.legR).setMatrixAt(i, d.matrix);
      }
      // 手臂（紧贴肩线外缘 0.21m，消除与躯干断开的空隙）
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        v.set(side * 0.212, 0, 0).applyQuaternion(q);
        d.position.set(p.x + v.x * h, yb + 1.31 * h, p.z + v.z * h);
        q2.setFromAxisAngle(AXIS_X, side > 0 ? armA : -armA);
        d.quaternion.copy(q).multiply(q2);
        d.updateMatrix();
        (k === 0 ? this.armL : this.armR).setMatrixAt(i, d.matrix);
      }
    }

    if (this.exchanged && (this.exchangeAge || 0) > 10.5 && Array.isArray(this.exchangeBoard)) {
      for (const p of this.exchangeBoard) {
        if (p.state === 'wait' || p.state === 'board') {
          p.state = 'gone'; p.fade = 0.28; p.moving = false;
        }
      }
    }

    if (dirty) {
      [this.body, this.head, this.hair, this.legL, this.legR, this.armL, this.armR].forEach(m => {
        m.instanceMatrix.needsUpdate = true;
      });
    }
  }

  startBoarding() {
    const rng = this.rng;
    const sgn = this.activeSide === 1 ? 1 : -1;
    const isOuter = this.topology === 'side' || this.topology === 'double_island';
    const boardTx = isOuter
      ? sgn * (this.sidePsdX + 0.16)
      : sgn * (this.platHalfW - 0.16);
    for (const p of this.boardQueue) {
      if (p.state !== 'wait') continue;
      p.state = 'board';
      p.platSide = sgn;
      p.tx = boardTx;
      p.tz = this.nearestDoor(p.z);
      p.speed = 1.80 + rng() * 0.45;
      p._stateT = 0;
      p._stuckT = 0;
    }
    this.boardQueue = [];
  }

  nearestDoor(z) {
    let best = this.doors[0], bd = 1e9;
    for (const d of this.doors) {
      const dd = Math.abs(d - z);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  startExchange(sideArg) {
    this.exchanged = true;
    this.exchangeAge = 0;
    const rng = this.rng;
    const sgn = (sideArg === 1 || sideArg === -1) ? sideArg : (this.activeSide === 1 ? 1 : -1);
    this.activeSide = sgn;
    const isOuter = this.topology === 'side' || this.topology === 'double_island';
    const cfg = this._navCfg();
    // 优先组织距车门较近的同侧候车乘客登车，杜绝远处/斜跨障碍乘客拖慢乘降节奏
    const sameSideWait = this.people
      .filter(p => p.state === 'wait' && (p.platSide || -1) === sgn)
      .sort((a, b) => Math.abs(this.nearestDoor(a.z) - a.z) - Math.abs(this.nearestDoor(b.z) - b.z));
    const nearWait = sameSideWait.filter(p => Math.abs(this.nearestDoor(p.z) - p.z) <= 18);
    this.boardQueue = (nearWait.length >= 4 ? nearWait : sameSideWait).slice(0, 10);
    this.boardDelay = 0.9;
    const spare = this.people.filter(p => p.state === 'spare');
    const nAlight = Math.min(8, spare.length);
    for (let k = 0; k < nAlight; k++) {
      const p = spare[k];
      const door = this.doors[Math.floor(rng() * this.doors.length)];
      p.state = 'alight';
      p.platSide = sgn;
      p._stateT = 0;
      p._stuckT = 0;
      if (isOuter) {
        p.x = sgn * (this.sidePsdX + 0.22);
        p.rot = sgn < 0 ? -PI / 2 : PI / 2;
        p.tx = sgn * (this.outerCx - 0.84);
      } else {
        p.x = sgn * (this.platHalfW - 0.22);
        p.rot = sgn < 0 ? PI / 2 : -PI / 2;
        p.tx = sgn * Math.max(0.85, this.platHalfW - 1.35 - rng() * 0.95);
      }
      p.z = door;
      p.scale = 1;
      p.tz = Math.max(-(this.zPlat - 4), Math.min(this.zPlat - 4, door + (rng() - 0.5) * 4.5));
      p.speed = 1.75 + rng() * 0.45;
      crowdResolvePoint(p, cfg, sgn, false, true, 0.26);
      // 校验下车终点同样位于可行走无障区，彻底消除目标落在柱椅内导致永不达标的死锁
      const tgt = crowdResolvePoint({ x: p.tx, z: p.tz }, cfg, sgn, false, false, 0.30);
      p.tx = tgt.x;
      p.tz = tgt.z;
    }
    this.exchangeTotal = this.boardQueue.length + nAlight;
    /* 上车队列会在 startBoarding() 里清空，这里留一份快照供 exchangeStatus() 统计剩余人数 */
    this.exchangeBoard = this.boardQueue.slice();
    /* 新一次乘降开始：放开上一停站的「乘降未完成」标记 */
    if (typeof G !== 'undefined' && G.crowdStatus) G.crowdStatus.penalized = false;
  }

  /* 本次停站的乘降快照，供 physics / HUD 判断是否还有乘客未完成乘降 */
  exchangeStatus() {
    if (!this.people || !this.boardQueue) return { active: false, remaining: 0, total: 0, done: false };
    if (this.exchanged !== true) return { active: false, remaining: 0, total: 0, done: false };
    const active = (this.doorT || 0) > 0.15;
    let remaining = 0;
    for (const p of (this.exchangeBoard || this.boardQueue)) {
      if (p.state === 'wait' || p.state === 'board') remaining++;
    }
    for (const p of this.people) {
      if (p.state === 'alight') remaining++;
    }
    return { active, remaining, total: this.exchangeTotal || 0, done: active && remaining === 0 };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { StationCrowd, crowdWalkableXBounds, crowdPointHitsObstacle, crowdResolvePoint };
}

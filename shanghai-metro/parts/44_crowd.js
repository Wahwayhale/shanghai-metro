/* ================================================================
   乘客系统：低模人体 + 行走动画 + 上下车乘降 + 换乘通道真实客流
   ================================================================ */
const AXIS_X = new THREE.Vector3(1, 0, 0);
const CROWD_UP = new THREE.Vector3(0, 1, 0);
const CROWD_CLOTHES = ['#2c3a4a', '#3d3a35', '#1f242a', '#4a4f57', '#6b5a4a', '#8a929a', '#39434a', '#5b4a55', '#7a2f33', '#2f4a5a', '#5a6b4a', '#c9c3b6', '#8a5a3a', '#334a5c'];
const CROWD_SKIN = ['#d9b391', '#c99a76', '#a8764f', '#e2c2a4', '#b98a63'];
const CROWD_HAIR = ['#141416', '#241a15', '#3a2a20', '#4a3a2c', '#2a2a2e'];

let CROWD_SHARED = null;
function getCrowdShared() {
  if (CROWD_SHARED) return CROWD_SHARED;
  const torsoPts = [
    new THREE.Vector2(0.001, -0.39),
    new THREE.Vector2(0.145, -0.37),
    new THREE.Vector2(0.155, -0.32),
    new THREE.Vector2(0.145, -0.16),
    new THREE.Vector2(0.132, 0.00),
    new THREE.Vector2(0.162, 0.15),
    new THREE.Vector2(0.184, 0.24),
    new THREE.Vector2(0.136, 0.305),
    new THREE.Vector2(0.062, 0.335),
    new THREE.Vector2(0.055, 0.425),
    new THREE.Vector2(0.001, 0.43)
  ];
  const bodyGeo = new THREE.LatheGeometry(torsoPts, 10);
  bodyGeo.scale(1.14, 1.0, 0.72);
  bodyGeo.computeVertexNormals();
  const legPts = [
    new THREE.Vector2(0.001, -0.68),
    new THREE.Vector2(0.072, -0.68),
    new THREE.Vector2(0.062, -0.62),
    new THREE.Vector2(0.048, -0.56),
    new THREE.Vector2(0.056, -0.34),
    new THREE.Vector2(0.072, -0.02),
    new THREE.Vector2(0.066, 0.035),
    new THREE.Vector2(0.001, 0.05)
  ];
  const legGeo = new THREE.LatheGeometry(legPts, 8);
  legGeo.scale(0.92, 1.0, 1.18);
  legGeo.computeVertexNormals();
  const armGeo = new THREE.CapsuleGeometry(0.043, 0.36, 3, 6); armGeo.translate(0, -0.22, 0);
  const headGeo = new THREE.SphereGeometry(0.116, 10, 8); headGeo.scale(0.94, 1.06, 0.95);
  const hairGeo = new THREE.SphereGeometry(0.121, 10, 6, 0, TAU, 0, PI * 0.56); hairGeo.scale(0.95, 1.06, 0.96);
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
    this.zMid = this.zPlat + 21;
    this.zEnd = this.zPlat + 33;
    this.trainLen = opts.trainLen || 138.55;
    this.doors = doorsZ.slice().sort((a, b) => a - b);
    this.hasTransfer = !!(st && st.tr && st.tr.length);
    this.trCount = this.hasTransfer ? 14 : 0;
    this.N = 54 + this.trCount;
    this.waitingCount = G.tod === 'night' ? 13 : G.tod === 'day' ? 30 : 24;
    this.rng = mulberry32(9001 + st.index * 137);
    this.exchanged = false;
    this.exchangeTotal = 0;
    this.exchangeBoard = [];
    this.doorT = 0;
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

  build() {
    const N = this.N;
    const { geo, mat } = getCrowdShared();
    const crowdBound = new THREE.Sphere(new THREE.Vector3(0, this.pt + 1, 16), Math.max(98, this.zEnd + 10));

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

  reset() {
    this.exchanged = false;
    this.exchangeTotal = 0;
    this.exchangeBoard = [];
    this.doorT = 0;
    const rng = this.rng;
    this.people = [];
    const baseN = this.N - this.trCount;
    const waitMin = Math.max(-(this.zPlat - 6), this.zPlat - this.trainLen - 2);
    const waitMax = this.zPlat - 4;
    for (let i = 0; i < this.N; i++) {
      if (i >= baseN) {
        // 换乘通道双向真实客流（往返于站台与换乘分流大厅）
        const k = i - baseN;
        const toHall = (k % 2) === 0;
        const laneMag = 0.82 + (k % 4) * 0.45;
        const x = toHall ? laneMag : -laneMag;
        const z = (this.zPlat - 16) + (k / Math.max(1, this.trCount)) * 44;
        const portalX = (k % 3 === 0) ? -3.6 : (k % 3 === 1 ? 3.6 : (k % 4 === 0 ? -2.3 : 2.3));
        this.people.push({
          x, z,
          tx: toHall ? portalX : (-2.9 + (k % 5) * 0.55),
          tz: toHall ? (this.zEnd - 6.2 + (i % 3) * 1.4) : (12 + (k % 6) * 8.5),
          laneX: laneMag,
          portalX,
          role: 'transfer',
          state: toHall ? 'tr_to_hall' : 'tr_to_plat',
          rot: toHall ? 0 : PI,
          phase: rng() * TAU,
          speed: 1.32 + (k % 4) * 0.14,
          h: 0.9 + rng() * 0.12,
          scale: 1,
          fade: 0,
          moving: true
        });
        continue;
      }
      const spare = i >= this.waitingCount;
      let x;
      let rot = PI / 2 + (rng() - 0.5) * 0.7;
      let z = waitMin + rng() * Math.max(20, waitMax - waitMin);
      if (this.topology === 'side' || this.topology === 'double_island') {
        const sgn = (i % 2 === 0) ? -1 : 1;
        x = sgn * (8.2 + rng() * 2.1);
        rot = sgn < 0 ? PI / 2 + (rng() - 0.5) * 0.5 : -PI / 2 + (rng() - 0.5) * 0.5;
      } else {
        x = -3.4 + rng() * 6.6;
      }
      // 避开楼扶梯洞口
      if (Math.abs(Math.abs(z) - 44) < 6 && Math.abs(x) < 2.4) z += 14;
      this.people.push({
        x: spare ? -24 : x,
        z: spare ? 0 : z,
        tx: 0, tz: 0,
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

  update(dt, doorT, force = false) {
    this.doorT = doorT || 0;
    if (doorT > 0.72 && !this.exchanged) this.startExchange();
    if (this.boardDelay > 0) {
      this.boardDelay -= dt;
      if (this.boardDelay <= 0) this.startBoarding();
    }
    if (doorT < 0.12) {
      for (const p of this.people) if (p.state === 'board') { p.state = 'wait'; p.speed = 0; }
    }
    const N = this.N;
    const t = performance.now() * 0.001;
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

      // 换乘通道客流：右侧通道走向换乘大厅门洞（tr_to_hall），左侧通道走回站台（tr_to_plat）
      if (p.state === 'tr_to_hall') {
        const targetX = p.z < this.zMid ? (p.laneX || 1.25) : (p.portalX || 2.4);
        const targetZ = p.z < this.zMid ? (this.zMid + 1.0) : p.tz;
        const dx = targetX - p.x, dz = targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (p.z >= this.zMid && dist < 0.35) {
          p.state = 'tr_to_plat';
          p.x = -(0.85 + (i % 4) * 0.42);
          p.z = this.zEnd - 5.0 + (i % 3) * 1.1;
          p.laneX = Math.abs(p.x);
          p.tx = -2.9 + (i % 5) * 0.5;
          p.tz = 10 + (i % 7) * 8.2;
          p.rot = PI;
          p.moving = true;
        } else if (dist > 0.01) {
          const sp = p.speed * dt;
          p.x += dx / dist * Math.min(sp, dist);
          p.z += dz / dist * Math.min(sp, dist);
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        }
      } else if (p.state === 'tr_to_plat') {
        const targetX = p.z > this.zPlat - 0.5 ? -(p.laneX || 1.25) : p.tx;
        const targetZ = p.z > this.zPlat - 0.5 ? (this.zPlat - 1.5) : p.tz;
        const dx = targetX - p.x, dz = targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (p.z <= this.zPlat - 0.5 && dist < 0.35) {
          p.state = 'tr_to_hall';
          p.laneX = 0.85 + (i % 4) * 0.42;
          p.portalX = (i % 2 === 0 ? -3.4 : 3.4);
          p.tz = this.zEnd - 5.8 + (i % 3) * 1.3;
          p.moving = true;
        } else if (dist > 0.01) {
          const sp = p.speed * dt;
          p.x += dx / dist * Math.min(sp, dist);
          p.z += dz / dist * Math.min(sp, dist);
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        }
      } else if (p.state === 'board' || p.state === 'alight' || p.state === 'leave') {
        // 站台上下车行走
        const dx = p.tx - p.x, dz = p.tz - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.28) {
          const sp = p.speed * dt;
          p.x += dx / dist * Math.min(sp, dist);
          p.z += dz / dist * Math.min(sp, dist);
          const targetRot = Math.atan2(dx, dz);
          let dr = targetRot - p.rot;
          while (dr > PI) dr -= TAU;
          while (dr < -PI) dr += TAU;
          p.rot += dr * Math.min(1, dt * 7);
          p.phase += dt * 8.4;
          p.moving = true;
        } else {
          p.moving = false;
          if (p.state === 'board') { p.state = 'gone'; p.fade = 0.32; }
          else if (p.state === 'alight') {
            if (this.hasTransfer && (i % 2 === 0)) {
              p.state = 'tr_to_hall';
              p.laneX = 0.85 + (i % 4) * 0.4;
              p.portalX = (i % 3 === 0) ? -3.2 : 3.2;
              p.tz = 97.2 + (i % 3) * 1.2;
              p.moving = true;
            } else {
              p.state = 'leave';
              p.tx = (this.topology === 'side' || this.topology === 'double_island') ? (p.x < 0 ? -9.2 : 9.2) : -0.9;
              p.tz = p.z > 0 ? 44 : -44;
            }
          }
          else if (p.state === 'leave') { p.state = 'gone'; p.fade = 0.35; }
        }
      } else {
        p.moving = false;
      }

      if (p.state === 'gone') {
        p.fade -= dt;
        p.scale = Math.max(0, p.fade / 0.32);
        if (p.scale <= 0.002) { p.scale = 0; continue; }
      }

      const h = p.h * p.scale;
      const bob = p.moving ? Math.abs(Math.sin(p.phase)) * 0.025 : Math.sin(t * 1.3 + p.phase) * 0.005;
      const yb = this.pt + bob;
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

    if (dirty) {
      [this.body, this.head, this.hair, this.legL, this.legR, this.armL, this.armR].forEach(m => {
        m.instanceMatrix.needsUpdate = true;
      });
    }
  }

  startBoarding() {
    const rng = this.rng;
    const boardTx = this.topology === 'side' ? -7.56 : this.topology === 'double_island' ? -11.08 : -3.86;
    for (const p of this.boardQueue) {
      if (p.state !== 'wait') continue;
      p.state = 'board';
      p.tx = this.topology === 'island' ? boardTx : (p.x < 0 ? boardTx : -boardTx);
      p.tz = this.nearestDoor(p.z);
      p.speed = 1.35 + rng() * 0.35;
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

  startExchange() {
    this.exchanged = true;
    const rng = this.rng;
    this.boardQueue = this.people.filter(p => p.state === 'wait')
      .sort((a, b) => Math.abs(this.nearestDoor(a.z) - a.z) - Math.abs(this.nearestDoor(b.z) - b.z))
      .slice(0, 13);
    this.boardDelay = 2.2;
    const spare = this.people.filter(p => p.state === 'spare');
    const nAlight = Math.min(11, spare.length);
    for (let k = 0; k < nAlight; k++) {
      const p = spare[k];
      const door = this.doors[Math.floor(rng() * this.doors.length)];
      p.state = 'alight';
      if (this.topology === 'side') {
        p.x = -7.50; p.rot = -PI / 2; p.tx = -9.0 - rng() * 1.1;
      } else if (this.topology === 'double_island') {
        p.x = -11.05; p.rot = PI / 2; p.tx = -9.4 + rng() * 1.0;
      } else {
        p.x = -3.92; p.rot = PI / 2; p.tx = -0.6 - rng() * 1.4;
      }
      p.z = door;
      p.scale = 1;
      p.tz = door + (rng() - 0.5) * 10;
      p.speed = 1.35 + rng() * 0.45;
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

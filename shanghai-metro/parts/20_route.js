/* ================================================================
   线路几何：WGS-84 平面投影、直线-缓和曲线-圆曲线三段式定线、
   超高外轨抬高（Cant）、控坡纵断面与双岛四线越行线偏移（Phase 1）
   ================================================================ */

/** 计算归一化 [-PI, PI] 航向偏转角 */
function wrapAnglePi(a) {
  while (a > PI) a -= TAU;
  while (a < -PI) a += TAU;
  return a;
}

/**
 * 求解单弯道对称「缓和曲线 - 圆曲线 - 缓和曲线」几何（R=1 归一化后缩放）。
 * 保证曲率 kappa(s) 连续：0 -> +-1/R 线性过渡，再保持圆曲线，再线性归零。
 */
function buildSymmetricClothoidCorner(absDeflect, targetRadius, maxTangent) {
  const alpha = absDeflect > 1.3 ? 0.25 : 0.35; // 单端缓和曲线占总偏角比例
  const bs = alpha * absDeflect;
  const bc = Math.max(0, absDeflect - 2 * bs);
  const Lc1 = 2 * bs;
  const Lcirc1 = bc;

  // 对单位半径 (R=1) 做高精数值积分求端点的局部位移与切线退距 t1
  const integrateCorner = (R, sign) => {
    const pts = [];
    let x = 0, z = 0, psi = 0, s = 0;
    const nCloth = 18;
    const nCirc = Math.max(6, Math.ceil((R * Lcirc1) / 10));

    pts.push({ s: 0, x: 0, z: 0, psi: 0, k: 0 });
    const step = (len, kFn) => {
      const n = len === R * Lcirc1 ? nCirc : nCloth;
      if (len <= 1e-6) return;
      const ds = len / n;
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 1) / n;
        const k0 = sign * kFn(u0) / R;
        const k1 = sign * kFn(u1) / R;
        const km = 0.5 * (k0 + k1);
        const psiMid = psi + km * ds * 0.5;
        const psiNext = psi + km * ds;
        x += Math.cos(psiMid) * ds;
        z += Math.sin(psiMid) * ds;
        psi = psiNext;
        s += ds;
        pts.push({ s, x, z, psi, k: k1 });
      }
    };

    step(R * Lc1, u => u);
    step(R * Lcirc1, () => 1);
    step(R * Lc1, u => 1 - u);
    return { pts, endX: x, endZ: z, endPsi: psi, totalS: s };
  };

  const unit = integrateCorner(1, 1);
  const sinD = Math.sin(absDeflect);
  const tanD = Math.tan(absDeflect);
  // 对称切线退距公式：沿入曲线切线后退至交点的距离
  let t1 = Math.abs(sinD) > 1e-5
    ? unit.endX - unit.endZ / tanD
    : unit.endX * 0.5;
  if (!Number.isFinite(t1) || t1 <= 1e-4) t1 = unit.endX * 0.5;

  const R = Math.max(90, Math.min(targetRadius, maxTangent / t1));
  return {
    R,
    T: R * t1,
    integrate: (sign) => integrateCorner(R, sign)
  };
}

/** 构建整条线路的三段式水平中心线采样序列 */
function buildHorizontalAlignment(waypoints, stationVertexIndices, designVmaxKmh) {
  // 先对过近控制点做去重保护，同时保留所有车站与高程锚点标识
  const pts = [];
  const stationSet = new Map();
  for (let i = 0; i < waypoints.length; i++) {
    const w = waypoints[i];
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      const d = Math.hypot(w.x - prev.x, w.z - prev.z);
      if (d < 4 && !w.isStation && w.wpY == null) continue;
    }
    const idx = pts.length;
    pts.push({ ...w });
    if (w.isStation) stationSet.set(idx, w.stationIdx);
  }

  const m = pts.length;
  const segLen = new Float64Array(Math.max(1, m - 1));
  const segAng = new Float64Array(Math.max(1, m - 1));
  for (let i = 0; i < m - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dz = pts[i + 1].z - pts[i].z;
    segLen[i] = Math.hypot(dx, dz);
    segAng[i] = Math.atan2(dz, dx);
  }

  const Rtarget = designVmaxKmh >= 150 ? 1750 : designVmaxKmh >= 110 ? 1100 : designVmaxKmh >= 95 ? 850 : 620;
  const corners = new Array(m).fill(null);

  for (let i = 1; i < m - 1; i++) {
    if (segLen[i - 1] < 12 || segLen[i] < 12) continue;
    const dPsi = wrapAnglePi(segAng[i] - segAng[i - 1]);
    const absD = Math.abs(dPsi);
    if (absD < 0.004 || absD > Math.PI * 0.92) continue;

    // 保守切线退距上界：不超过前后直线段各 44%，保证相邻曲线之间存在纯净直线段且永不重叠
    const maxT = 0.44 * Math.min(segLen[i - 1], segLen[i]);
    if (maxT < 18) continue;

    const geom = buildSymmetricClothoidCorner(absD, Rtarget, maxT);
    const sign = dPsi >= 0 ? 1 : -1;
    const curve = geom.integrate(sign);
    corners[i] = {
      T: geom.T,
      R: geom.R,
      inAng: segAng[i - 1],
      curve
    };
  }

  // 按顺序拼接：直线段 -> 弯道缓和/圆曲线样本 -> 直线段
  const poly = [];
  const stationAnchorPos = new Map();
  const wpAnchors = [];
  let cumS = 0;

  const pushSample = (x, z, k, dS) => {
    cumS += dS;
    poly.push({ s: cumS, x, z, k });
  };

  poly.push({ s: 0, x: pts[0].x, z: pts[0].z, k: 0 });
  if (pts[0].isStation) stationAnchorPos.set(pts[0].stationIdx, 0);

  for (let i = 0; i < m - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = segLen[i];
    if (len < 1e-4) continue;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const tStart = corners[i] ? corners[i].T : 0;
    const tEnd = corners[i + 1] ? corners[i + 1].T : 0;
    const sx = a.x + ux * tStart;
    const sz = a.z + uz * tStart;
    const ex = b.x - ux * tEnd;
    const ez = b.z - uz * tEnd;

    const straightLen = Math.hypot(ex - sx, ez - sz);
    if (straightLen > 0.01) {
      const steps = Math.max(1, Math.ceil(straightLen / 18));
      const ds = straightLen / steps;
      for (let j = 1; j <= steps; j++) {
        pushSample(sx + ux * ds * j, sz + uz * ds * j, 0, ds);
      }
    }

    if (b.isStation) {
      // 站台中心强制位于无曲率直线，因此此处 corners[i+1] 为 null，cumS 正好等于站点里程
      stationAnchorPos.set(b.stationIdx, cumS);
    }
    if (b.wpY != null) {
      const approxS = cumS + (corners[i + 1] ? corners[i + 1].curve.totalS * 0.5 : 0);
      wpAnchors.push({ s: approxS, y: b.wpY });
    }

    const cn = corners[i + 1];
    if (cn) {
      const cosA = Math.cos(cn.inAng), sinA = Math.sin(cn.inAng);
      const zhX = ex, zhZ = ez;
      const cpts = cn.curve.pts;
      let prevX = zhX, prevZ = zhZ;
      for (let j = 1; j < cpts.length; j++) {
        const lp = cpts[j];
        const wx = zhX + lp.x * cosA - lp.z * sinA;
        const wz = zhZ + lp.x * sinA + lp.z * cosA;
        const dS = Math.hypot(wx - prevX, wz - prevZ);
        if (dS > 1e-4) {
          pushSample(wx, wz, lp.k, dS);
          prevX = wx;
          prevZ = wz;
        }
      }
    }
  }

  return { poly, length: cumS, stationAnchorPos, wpAnchors };
}

class RoutePath {
  constructor(def, line) {
    this.def = def;
    this.line = line;
    this._frameCache = new Map();
    const raw = line.stations;
    const lat0 = raw.reduce((a, s) => a + s.lat, 0) / raw.length;
    const lon0 = raw.reduce((a, s) => a + s.lon, 0) / raw.length;
    this.origin = { lat: lat0, lon: lon0 };
    this.KX = 111320 * Math.cos(lat0 * D2R);
    this.KZ = 111132;

    const pts = raw.map(s => {
      const p = this.project(s.lat, s.lon);
      return new THREE.Vector2(p.x, p.z);
    });
    this.rawStations = raw;

    this.loop = !!def.loop;
    this.vmax = line.vmax || VMAX;
    this.spec = typeof lineConsistSpec === 'function'
      ? lineConsistSpec(line)
      : { cars: 6, carLen: CAR_LEN, carW: CAR_W, carGap: CAR_GAP, pitch: CAR_PITCH, len: 6 * CAR_LEN + 5 * CAR_GAP, platHalf: PLATFORM_HALF };
    this.platHalf = this.spec.platHalf || PLATFORM_HALF;

    /* —— 查找走廊控制折点（同时支持正向 a->b 与反向 b->a 查找） —— */
    const lineKey = String(line.lineNo || line.badge || '').replace(/[^0-9A-Z]/gi, '');
    const corTable = (typeof CORRIDOR_WAYPOINTS !== 'undefined' && CORRIDOR_WAYPOINTS && CORRIDOR_WAYPOINTS[lineKey])
      ? CORRIDOR_WAYPOINTS[lineKey] : null;
    const corridorBetween = (aZh, bZh) => {
      if (!corTable) return [];
      const fwd = corTable[`${aZh}->${bZh}`];
      if (Array.isArray(fwd) && fwd.length) return fwd.slice();
      const rev = corTable[`${bZh}->${aZh}`];
      if (Array.isArray(rev) && rev.length) return rev.slice().reverse();
      return [];
    };

    /* —— 构建包含车站直线保护（±150m 含退距裕量）与真实走廊折点的控制序列 —— */
    const stDir = [];
    const stPrevAnchor = [];
    const stNextAnchor = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let vin = new THREE.Vector2(0, 0), vout = new THREE.Vector2(0, 0);
      let prevRef = null, nextRef = null;
      if (i > 0) {
        const wpsIn = corridorBetween(raw[i - 1].zh, raw[i].zh);
        prevRef = wpsIn.length
          ? (() => { const pr = this.project(wpsIn[wpsIn.length - 1][0], wpsIn[wpsIn.length - 1][1]); return new THREE.Vector2(pr.x, pr.z); })()
          : pts[i - 1];
        vin.subVectors(p, prevRef);
        if (vin.lengthSq() > 1e-4) vin.normalize();
      } else if (this.loop) {
        const wpsWrap = corridorBetween(raw[pts.length - 1].zh, raw[0].zh);
        prevRef = wpsWrap.length
          ? (() => { const pr = this.project(wpsWrap[wpsWrap.length - 1][0], wpsWrap[wpsWrap.length - 1][1]); return new THREE.Vector2(pr.x, pr.z); })()
          : pts[pts.length - 1];
        vin.subVectors(p, prevRef);
        if (vin.lengthSq() > 1e-4) vin.normalize();
      }
      if (i < pts.length - 1) {
        const wpsOut = corridorBetween(raw[i].zh, raw[i + 1].zh);
        nextRef = wpsOut.length
          ? (() => { const pr = this.project(wpsOut[0][0], wpsOut[0][1]); return new THREE.Vector2(pr.x, pr.z); })()
          : pts[i + 1];
        vout.subVectors(nextRef, p);
        if (vout.lengthSq() > 1e-4) vout.normalize();
      } else if (this.loop) {
        const wpsWrap = corridorBetween(raw[i].zh, raw[0].zh);
        nextRef = wpsWrap.length
          ? (() => { const pr = this.project(wpsWrap[0][0], wpsWrap[0][1]); return new THREE.Vector2(pr.x, pr.z); })()
          : pts[0];
        vout.subVectors(nextRef, p);
        if (vout.lengthSq() > 1e-4) vout.normalize();
      }
      stPrevAnchor.push(prevRef);
      stNextAnchor.push(nextRef);
      const dir = vin.clone().add(vout);
      if (dir.lengthSq() < 1e-4) dir.copy(vout.lengthSq() > 1e-4 ? vout : vin);
      if (dir.lengthSq() < 1e-4) dir.set(1, 0);
      dir.normalize();
      stDir.push(dir);
    }

    const waypoints = [];
    const appendStationTriplet = (idx, pt, dir, prevPt, nextPt, tagStation) => {
      const dIn = prevPt ? pt.distanceTo(prevPt) : 9999;
      const dOut = nextPt ? pt.distanceTo(nextPt) : 9999;
      const minD = Math.min(dIn, dOut);
      // 保留足量半直线长度（8A 时自动拉长，保证站台两端直道），同时绝不跨越邻近折点
      const maxBuf = Math.max(145, (this.platHalf || 70) + 55);
      const buf = clamp(minD * 0.34, 42, maxBuf);
      waypoints.push({ x: pt.x - dir.x * buf, z: pt.y - dir.y * buf });
      waypoints.push({ x: pt.x, z: pt.y, isStation: tagStation, stationIdx: idx });
      waypoints.push({ x: pt.x + dir.x * buf, z: pt.y + dir.y * buf });
    };

    waypoints.push({ x: pts[0].x - stDir[0].x * 240, z: pts[0].y - stDir[0].y * 240 });

    for (let i = 0; i < pts.length; i++) {
      appendStationTriplet(i, pts[i], stDir[i], stPrevAnchor[i], stNextAnchor[i], true);
      if (i < pts.length - 1) {
        const wps = corridorBetween(raw[i].zh, raw[i + 1].zh);
        for (const wp of wps) {
          const pr = this.project(wp[0], wp[1]);
          waypoints.push({ x: pr.x, z: pr.z, wpY: wp.length > 2 && wp[2] != null ? wp[2] : null });
        }
      }
    }

    if (this.loop) {
      const wpsWrap = corridorBetween(raw[pts.length - 1].zh, raw[0].zh);
      for (const wp of wpsWrap) {
        const pr = this.project(wp[0], wp[1]);
        waypoints.push({ x: pr.x, z: pr.z, wpY: wp.length > 2 && wp[2] != null ? wp[2] : null });
      }
      // 环线终到回到起点站台并外延尾部制动区
      appendStationTriplet(-1, pts[0], stDir[0], pts[pts.length - 1], pts[1], false);
      this._loopEndAnchorIndex = waypoints.length - 2;
      waypoints.push({ x: pts[0].x + stDir[0].x * 260, z: pts[0].y + stDir[0].y * 260 });
    } else {
      const last = pts.length - 1;
      waypoints.push({ x: pts[last].x + stDir[last].x * 240, z: pts[last].y + stDir[last].y * 240 });
    }

    const align = buildHorizontalAlignment(waypoints, null, this.vmax);
    this.length = Math.max(100, align.length);

    // 环线精确终到站台中心里程（pts[0] 是 Vector2(x, z)，其 z 分量在 .y 上）
    this.loopEndS = -1;
    if (this.loop) {
      const tEnd = pts[0];
      let bestS = -1, bestD = Infinity;
      const sMin = (align.stationAnchorPos.get(pts.length - 1) || this.length * 0.8) + 120;
      for (const sp of align.poly) {
        if (sp.s < sMin) continue;
        const d2 = (sp.x - tEnd.x) ** 2 + (sp.z - tEnd.y) ** 2;
        if (d2 < bestD) { bestD = d2; bestS = sp.s; }
      }
      if (bestS > 0) this.loopEndS = bestS;
    }

    this.ds = (this.def.id && /^full/.test(this.def.id))
      ? (this.length > 52000 ? 4 : this.length > 32000 ? 3 : 2.5)
      : 2.0;
    const N = Math.ceil(this.length / this.ds);
    this.ds = this.length / N;
    this.N = N;

    /* —— 等步长采样水平中心线与精确曲率 —— */
    const poly = align.poly;
    const flat = new Array(N + 1);
    const flatK = new Float32Array(N + 1);
    let pi = 0;
    for (let i = 0; i <= N; i++) {
      const s = Math.min(this.length, i * this.ds);
      while (pi < poly.length - 2 && poly[pi + 1].s < s) pi++;
      const a = poly[pi], b = poly[Math.min(poly.length - 1, pi + 1)];
      const denom = (b.s - a.s) || 1;
      const u = clamp((s - a.s) / denom, 0, 1);
      flat[i] = new THREE.Vector3(lerp(a.x, b.x, u), 0, lerp(a.z, b.z, u));
      flatK[i] = lerp(a.k, b.k, u);
    }

    /* —— 车站里程 —— */
    this.stationS = [];
    this.stationY = raw.map(s => s.y);
    for (let k = 0; k < pts.length; k++) {
      if (align.stationAnchorPos.has(k)) {
        this.stationS.push(align.stationAnchorPos.get(k));
      } else {
        const target = pts[k];
        let best = 0, bd = Infinity;
        for (let i = 0; i <= N; i++) {
          const d = (flat[i].x - target.x) ** 2 + (flat[i].z - target.y) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
        this.stationS.push(best * this.ds);
      }
    }

    /* —— 纵断面（含越江弧底与控坡竖曲线：普通 <=32‰，深埋越江 <=35‰） —— */
    const knots = [];
    for (let i = 0; i < this.stationS.length; i++) {
      const sc = this.stationS[i], y = this.stationY[i];
      knots.push({ s: Math.max(0, sc - 75), y, lock: true });
      knots.push({ s: Math.min(this.length, sc + 75), y, lock: true });
    }
    for (const wp of align.wpAnchors) {
      // 忽略落在站台平坦段内的折点高程
      if (this.stationS.some(ss => Math.abs(wp.s - ss) < 88)) continue;
      knots.push({ s: wp.s, y: wp.y, lock: false });
    }
    if (this.loop && this.loopEndS > 0) {
      knots.push({ s: Math.max(0, this.loopEndS - 75), y: this.stationY[0], lock: true });
      knots.push({ s: Math.min(this.length, this.loopEndS + 75), y: this.stationY[0], lock: true });
    }
    knots.sort((a, b) => a.s - b.s);
    // 去重相同或逆序锚点
    const cleanKnots = [];
    for (const k of knots) {
      if (!cleanKnots.length || k.s > cleanKnots[cleanKnots.length - 1].s + 2) cleanKnots.push(k);
    }

    const Ygrid = new Float32Array(N + 1);
    const stationLock = new Uint8Array(N + 1);
    const riverZone = new Uint8Array(N + 1);
    const lockHalf = (this.platHalf || 70) + 6;
    for (let i = 0; i <= N; i++) {
      const s = i * this.ds;
      for (let k = 0; k < this.stationS.length; k++) {
        if (Math.abs(s - this.stationS[k]) <= lockHalf) { stationLock[i] = 1; break; }
      }
      if (this.loop && this.loopEndS > 0 && Math.abs(s - this.loopEndS) <= lockHalf) stationLock[i] = 1;
    }
    for (let k = 0; k < cleanKnots.length - 1; k++) {
      const a = cleanKnots[k], b = cleanKnots[k + 1];
      if (a.y <= -22 || b.y <= -22) {
        const i0 = clamp(Math.floor(a.s / this.ds), 0, N);
        const i1 = clamp(Math.ceil(b.s / this.ds), 0, N);
        for (let i = i0; i <= i1; i++) riverZone[i] = 1;
      }
    }

    const rawElev = (s) => {
      if (!cleanKnots.length) return -13;
      if (s <= cleanKnots[0].s) return cleanKnots[0].y;
      for (let i = 0; i < cleanKnots.length - 1; i++) {
        const a = cleanKnots[i], b = cleanKnots[i + 1];
        if (s <= b.s) {
          const gap = b.s - a.s;
          if (gap < 1e-3 || Math.abs(b.y - a.y) < 1e-3) return a.y;
          const isRiver = Math.min(a.y, b.y) <= -22;
          const gMax = isRiver ? 0.0345 : 0.0315;
          const reqRamp = (1.5 * Math.abs(b.y - a.y)) / (0.94 * gMax);
          const ramp = clamp(reqRamp, Math.min(gap, 140), gap);
          const start = a.s + (gap - ramp) * 0.5;
          return lerp(a.y, b.y, smoothstep((s - start) / ramp));
        }
      }
      return cleanKnots[cleanKnots.length - 1].y;
    };

    for (let i = 0; i <= N; i++) Ygrid[i] = rawElev(i * this.ds);

    // 双向坡度钳位（普通 <=31.5‰，深埋越江 <=34.5‰）与竖曲线平滑
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i <= N; i++) {
        if (stationLock[i]) continue;
        const gLim = (riverZone[i] || riverZone[i - 1]) ? 0.0345 : 0.0315;
        const maxDy = gLim * this.ds;
        Ygrid[i] = clamp(Ygrid[i], Ygrid[i - 1] - maxDy, Ygrid[i - 1] + maxDy);
      }
      for (let i = N - 1; i >= 0; i--) {
        if (stationLock[i]) continue;
        const gLim = (riverZone[i] || riverZone[i + 1]) ? 0.0345 : 0.0315;
        const maxDy = gLim * this.ds;
        Ygrid[i] = clamp(Ygrid[i], Ygrid[i + 1] - maxDy, Ygrid[i + 1] + maxDy);
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const copy = Ygrid.slice();
      for (let i = 1; i < N; i++) {
        if (stationLock[i]) continue;
        Ygrid[i] = 0.25 * copy[i - 1] + 0.5 * copy[i] + 0.25 * copy[i + 1];
      }
    }
    this.Y = Ygrid;
    this.riverZone = riverZone;
    this.elevAt = (s) => {
      const f = clamp(s / this.ds, 0, this.N - 1e-4);
      const i = Math.floor(f), t = f - i;
      return lerp(this.Y[i], this.Y[i + 1], t);
    };

    /* —— 三维采样与站内严格拉直 —— */
    this.P = [];
    this.T = [];
    this.R = [];
    this.U = [];
    this.G = new Float32Array(N + 1);
    this.K = new Float32Array(N + 1);
    this.CANT = new Float32Array(N + 1);
    this.S = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const s = i * this.ds;
      this.S[i] = s;
      this.P.push(new THREE.Vector3(flat[i].x, Ygrid[i], flat[i].z));
    }

    const UP = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= N; i++) {
      const a = this.P[Math.max(0, i - 1)], b = this.P[Math.min(N, i + 1)];
      const t = b.clone().sub(a).normalize();
      const r = new THREE.Vector3().crossVectors(UP, t).normalize();
      const u = new THREE.Vector3().crossVectors(t, r).normalize();
      this.T.push(t); this.R.push(r); this.U.push(u);
      if (i > 0 && i < N) this.G[i] = (this.P[i + 1].y - this.P[i - 1].y) / (2 * this.ds);
    }
    this.G[0] = this.G[1];
    this.G[N] = this.G[N - 1];

    /* —— 曲率、超高外轨抬高 Cant（rad）与曲线限速 —— */
    this.LIM = new Float32Array(N + 1);
    const vk = this.vmax / VMAX;
    const vCant = Math.min(this.vmax, 80) * KMH;
    for (let i = 0; i <= N; i++) {
      let signedK = flatK[i];
      if (i > 0 && i < N && Math.abs(signedK) < 1e-6) {
        const dtVec = this.T[i + 1].clone().sub(this.T[i - 1]);
        signedK = dtVec.dot(this.R[i]) / (2 * this.ds);
      }
      if (stationLock[i]) signedK = 0;
      const k = Math.abs(signedK);
      this.K[i] = k;
      const R = k > 1e-6 ? 1 / k : 1e6;
      const lim = (R > 760 ? 80 : R > 560 ? 72 : R > 420 ? 62 : R > 300 ? 52 : 45) * vk;
      this.LIM[i] = Math.min(this.vmax, lim);

      // 超高：按平衡超高的 65% 设置，最大 0.08 rad（约 120mm 外轨抬高），车站与终点直线为 0
      const cantMag = (k > 1e-5 && !stationLock[i])
        ? Math.min(0.08, Math.atan((0.65 * vCant * vCant * k) / 9.81))
        : 0;
      const dT = (i > 0 && i < N) ? this.T[i + 1].clone().sub(this.T[i - 1]) : new THREE.Vector3();
      const sgn = dT.dot(this.R[i]) >= 0 ? 1 : -1;
      this.CANT[i] = sgn * cantMag;
    }

    /* —— 车站附加信息与双岛四线越行渡线区间 —— */
    const ph = this.platHalf || 70;
    this.stations = raw.map((st, i) => {
      const p = this.project(st.lat, st.lon);
      const s = this.stationS[i];
      const f = this.frameAt(s);
      return {
        ...st,
        index: i,
        s,
        stopS: s + ph,
        platformLen: ph * 2,
        x: p.x,
        z: p.z,
        frame: f,
        dist: i > 0 ? s - this.stationS[i - 1] : 0
      };
    });
    if (this.loop && this.loopEndS > 0) {
      const lastS = this.stationS[this.stationS.length - 1];
      this.stations.push({
        ...raw[0],
        index: this.stations.length,
        s: this.loopEndS,
        stopS: this.loopEndS + ph,
        platformLen: ph * 2,
        x: this.stations[0].x,
        z: this.stations[0].z,
        frame: this.frameAt(this.loopEndS),
        synthetic: true,
        loopEnd: true,
        dist: this.loopEndS - lastS
      });
    }

    this.sidingRanges = [];
    for (let i = 0; i < this.stations.length; i++) {
      const st = this.stations[i];
      if (st.synthetic || st.topology !== 'double_island') continue;
      this.sidingRanges.push({
        idx: i,
        sEnter0: Math.max(20, st.s - 220),
        sEnter1: Math.max(40, st.s - 100),
        sExit0: Math.min(this.length - 40, st.s + 100),
        sExit1: Math.min(this.length - 20, st.s + 220),
        mainLatAbs: TRACK_LAT,
        loopLatAbs: 12.92,
        deltaAbs: 12.92 - TRACK_LAT
      });
    }

    const served = this.def.stopPlan ? new Set(this.def.stopPlan) : null;
    this.stations.forEach((st, i) => { st.served = !served || served.has(i); });
    this.buildSchedule();
  }

  project(lat, lon) {
    return {
      x: (lon - this.origin.lon) * this.KX,
      z: (this.origin.lat - lat) * this.KZ
    };
  }
  projectLL(lat, lon) { return this.project(lat, lon); }

  cantAt(s) {
    if (!this.CANT) return 0;
    const f = clamp((isFinite(s) ? s : 0) / this.ds, 0, this.N - 1e-4);
    const i = Math.floor(f), t = f - i;
    return lerp(this.CANT[i], this.CANT[i + 1], t);
  }

  /** 按三次 Hermite 插值采样水平基准姿态，并附带 cant（弧度） */
  frameAtInto(s, out) {
    const sc = clamp(isFinite(s) ? s : 0, 0, this.length);
    const f = clamp(sc / this.ds, 0, this.N - 1e-4);
    const i = Math.floor(f), t = f - i;
    const p0 = this.P[i], p1 = this.P[i + 1];
    const t0 = this.T[i], t1 = this.T[i + 1];
    const chord = p0.distanceTo(p1);
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = (t3 - 2 * t2 + t) * chord;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = (t3 - t2) * chord;
    out.pos.set(0, 0, 0)
      .addScaledVector(p0, h00)
      .addScaledVector(t0, h10)
      .addScaledVector(p1, h01)
      .addScaledVector(t1, h11);
    out.tan.lerpVectors(t0, t1, t).normalize();
    out.right.lerpVectors(this.R[i], this.R[i + 1], t).normalize();
    out.up.crossVectors(out.tan, out.right).normalize();
    out.cant = this.cantAt(sc);
    if (Number.isFinite(s) && s < 0) out.pos.addScaledVector(out.tan, s);
    return out;
  }
  frameAt(s) {
    const out = {
      pos: new THREE.Vector3(),
      tan: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      cant: 0
    };
    return this.frameAtInto(s, out);
  }
  pointAt(s, lateral = 0, vert = 0) {
    const f = clamp(s / this.ds, 0, this.N - 1e-4);
    const i = Math.floor(f), t = f - i;
    return new THREE.Vector3().lerpVectors(this.P[i], this.P[i + 1], t)
      .addScaledVector(this.R[i], lateral).addScaledVector(new THREE.Vector3(0, 1, 0), vert);
  }

  /** 返回指定站台的轨道横向中心偏移（双岛四线快车走 ±5.72 内线，普通停站车走 ±12.92 外侧线） */
  stationTrackLateral(idx, isExpress = false, dir = 1) {
    const st = this.stations[idx];
    const sign = dir < 0 ? 1 : -1;
    if (st && st.topology === 'double_island' && !isExpress) {
      return sign * 12.92;
    }
    return sign * TRACK_LAT;
  }

  /* ----------------------------------------------------------------
     道岔横移：进路反位渡线横移 + 双岛四线越行站侧线分支
     ---------------------------------------------------------------- */
  clearCrossovers() { this.xo = []; }
  addCrossover(s0, s1, delta) {
    if (!(s1 > s0)) return;
    (this.xo || (this.xo = [])).push({ s0, s1, delta });
  }
  lateralAt(s, base = 0, useSiding = false) {
    let lat = base;
    if (useSiding && this.sidingRanges && this.sidingRanges.length) {
      const sign = base >= 0 ? 1 : -1;
      for (let i = 0; i < this.sidingRanges.length; i++) {
        const sr = this.sidingRanges[i];
        if (s <= sr.sEnter0 || s >= sr.sExit1) continue;
        if (s < sr.sEnter1) {
          lat += sign * sr.deltaAbs * smoothstep((s - sr.sEnter0) / (sr.sEnter1 - sr.sEnter0));
        } else if (s <= sr.sExit0) {
          lat += sign * sr.deltaAbs;
        } else {
          lat += sign * sr.deltaAbs * (1 - smoothstep((s - sr.sExit0) / (sr.sExit1 - sr.sExit0)));
        }
      }
    }
    const xs = this.xo;
    if (!xs || !xs.length) return lat;
    for (let i = 0; i < xs.length; i++) {
      const t = xs[i];
      if (s <= t.s0) continue;
      if (s >= t.s1) { lat += t.delta; continue; }
      lat += t.delta * smoothstep((s - t.s0) / (t.s1 - t.s0));
    }
    return lat;
  }

  /** 零分配采样含横向偏移与外轨超高 Cant 的轨道位姿；needBasis=false 时仅保证 pos/tan 精确一致 */
  poseAtInto(s, lateral = 0, useSiding = false, out, needBasis = false) {
    let sc = this._poseScratch;
    if (!sc) {
      const mkF = () => ({
        pos: new THREE.Vector3(), tan: new THREE.Vector3(),
        right: new THREE.Vector3(), up: new THREE.Vector3(), cant: 0
      });
      sc = this._poseScratch = {
        f: mkF(), fa: mkF(), fb: mkF(),
        pa: new THREE.Vector3(), pb: new THREE.Vector3(),
        t2: new THREE.Vector3(), upY: new THREE.Vector3(0, 1, 0),
        r0: new THREE.Vector3(), u0: new THREE.Vector3()
      };
    }
    const f = this.frameAtInto(s, sc.f);
    const hasXo = this.xo && this.xo.length;
    const hasSiding = useSiding && this.sidingRanges && this.sidingRanges.length;
    if (!hasXo && !hasSiding) {
      out.pos.copy(f.pos).addScaledVector(f.right, lateral);
      out.tan.copy(f.tan);
      if (needBasis) {
        const cant = f.cant || 0;
        if (Math.abs(cant) > 1e-5) {
          const c = Math.cos(cant), sn = Math.sin(cant);
          out.right.copy(f.right).multiplyScalar(c).addScaledVector(f.up, -sn).normalize();
          out.up.copy(f.up).multiplyScalar(c).addScaledVector(f.right, sn).normalize();
          out.cant = cant;
        } else {
          out.right.copy(f.right);
          out.up.copy(f.up);
          out.cant = 0;
        }
      }
      return out;
    }
    out.pos.copy(f.pos).addScaledVector(f.right, this.lateralAt(s, lateral, useSiding));
    out.tan.copy(f.tan);
    if (needBasis) {
      sc.r0.copy(f.right);
      sc.u0.copy(f.up);
    }
    const h = 2.0;
    const sa = clamp(s - h, 0, this.length), sb = clamp(s + h, 0, this.length);
    const fa = this.frameAtInto(sa, sc.fa), fb = this.frameAtInto(sb, sc.fb);
    sc.pa.copy(fa.pos).addScaledVector(fa.right, this.lateralAt(sa, lateral, useSiding));
    sc.pb.copy(fb.pos).addScaledVector(fb.right, this.lateralAt(sb, lateral, useSiding));
    sc.t2.subVectors(sc.pb, sc.pa).normalize();
    if (isFinite(sc.t2.x)) {
      out.tan.copy(sc.t2);
      if (needBasis) {
        sc.r0.crossVectors(sc.upY, out.tan).normalize();
        sc.u0.crossVectors(out.tan, sc.r0).normalize();
      }
    }
    if (needBasis) {
      const cant = f.cant || 0;
      if (Math.abs(cant) > 1e-5) {
        const c = Math.cos(cant), sn = Math.sin(cant);
        out.right.copy(sc.r0).multiplyScalar(c).addScaledVector(sc.u0, -sn).normalize();
        out.up.copy(sc.u0).multiplyScalar(c).addScaledVector(sc.r0, sn).normalize();
        out.cant = cant;
      } else {
        out.right.copy(sc.r0);
        out.up.copy(sc.u0);
        out.cant = 0;
      }
    }
    return out;
  }

  /** 含横向偏移与外轨超高 Cant 的真实轨道位姿 */
  poseAt(s, lateral = 0, useSiding = false) {
    const f = this.frameAt(s);
    const hasXo = this.xo && this.xo.length;
    const hasSiding = useSiding && this.sidingRanges && this.sidingRanges.length;
    let pos, tan = f.tan, right0 = f.right, up0 = f.up;
    if (!hasXo && !hasSiding) {
      pos = f.pos.clone().addScaledVector(f.right, lateral);
    } else {
      pos = f.pos.clone().addScaledVector(f.right, this.lateralAt(s, lateral, useSiding));
      const h = 2.0;
      const sa = clamp(s - h, 0, this.length), sb = clamp(s + h, 0, this.length);
      const fa = this.frameAt(sa), fb = this.frameAt(sb);
      const pa = fa.pos.clone().addScaledVector(fa.right, this.lateralAt(sa, lateral, useSiding));
      const pb = fb.pos.clone().addScaledVector(fb.right, this.lateralAt(sb, lateral, useSiding));
      const t2 = pb.clone().sub(pa).normalize();
      if (isFinite(t2.x)) {
        tan = t2;
        right0 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tan).normalize();
        up0 = new THREE.Vector3().crossVectors(tan, right0).normalize();
      }
    }
    const cant = f.cant || 0;
    if (Math.abs(cant) > 1e-5) {
      const c = Math.cos(cant), sn = Math.sin(cant);
      const rightC = right0.clone().multiplyScalar(c).addScaledVector(up0, -sn).normalize();
      const upC = up0.clone().multiplyScalar(c).addScaledVector(right0, sn).normalize();
      return { pos, tan, right: rightC, up: upC, cant };
    }
    return { pos, tan, right: right0, up: up0, cant: 0 };
  }
  tangentAt(s) {
    const i = clamp(Math.round(s / this.ds), 0, this.N);
    return this.T[i].clone();
  }
  gradeAt(s) {
    const i = clamp(Math.round(s / this.ds), 0, this.N);
    return this.G[i];
  }
  curvatureAt(s) {
    const i = clamp(Math.round(s / this.ds), 0, this.N);
    return this.K[i];
  }
  atpLimit(s, v, dir = 1) {
    dir = dir < 0 ? -1 : 1;
    let lim = this.LIM[clamp(Math.round(s / this.ds), 0, this.N)];
    const look = 620;
    for (let d = 0; d <= look; d += 20) {
      const idx = clamp(Math.round((s + dir * d) / this.ds), 0, this.N);
      const vl = this.LIM[idx];
      const vms = vl * KMH;
      const allow = Math.sqrt(vms * vms + 2 * 0.52 * d) * 3.6;
      if (allow < lim) lim = allow;
    }
    return lim;
  }
  buildSchedule(startOverride) {
    const st = this.stations;
    const requestedStart = (startOverride != null) ? startOverride : parseClock(this.def.start);
    const startSec = this.def.operating && typeof operatingNextStart === 'function'
      ? operatingNextStart(requestedStart, this.def.operating) : requestedStart;
    const order = st.map((s, i) => i).filter(i => st[i].served !== false);
    const first = order[0];
    const off = this.def.officialRunTimes !== undefined
      ? this.def.officialRunTimes
      : ((typeof OFFICIAL_RUN !== 'undefined' && OFFICIAL_RUN[this.def.id])
        || (typeof OFFICIAL_RUN_NETWORK !== 'undefined' && OFFICIAL_RUN_NETWORK[this.def.id])
        || null);
    st[first].schArr = startSec - this.def.dwell;
    st[first].schDep = startSec;
    for (let k = 1; k < order.length; k++) {
      const a = st[order[k - 1]], b = st[order[k]];
      let run = 0, official = false;
      if (off) {
        let sum = 0, ok = true;
        for (let j = order[k - 1] + 1; j <= order[k]; j++) {
          const v = off[j - 1];
          if (v == null) { ok = false; break; }
          sum += v;
        }
        if (ok && sum > 0) { run = sum; official = true; }
      }
      if (!official) run = estimateRunTime(Math.max(60, b.stopS - a.stopS), this.vmax, this.line) + 6;
      b.schArr = a.schDep + run;
      b.schDep = b.schArr + this.def.dwell;
    }
    st.forEach(s => { if (s.served === false) { s.schArr = null; s.schDep = null; } });
    this.startSec = startSec;
  }
  totalMeters() { return this.stations[this.stations.length - 1].stopS - this.stations[0].stopS; }
}

function parseClock(str) {
  const [h, m, s] = str.split(':').map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

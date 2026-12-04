/* ================================================================
   站厅规划、垂直连接实体（扶梯/步梯/桥下站厅/天桥）、
   上海地铁 VI 导视、付费区/非付费区围合、安检岛、动态闸机与斜坡步行
   ================================================================ */
'use strict';

/* ---------------- 1. 纯逻辑：全站型站厅与垂直交通规划（零 DOM / 零 THREE） ---------------- */
function concourseExitNamesFor(st) {
  const base = String((st && st.zh) || '车站').replace(/站$/, '');
  const nearParts = String((st && st.near) || '')
    .split(/[·、,/]/)
    .map(s => s.trim())
    .filter(Boolean);
  const roads = ['中山路', '人民路', '淮海路', '南京路', '延安路', '世纪大道', '龙阳路', '漕溪路', '虹桥路', '西藏路'];
  let h = 0;
  for (let i = 0; i < base.length; i++) h = (h * 131 + base.charCodeAt(i)) >>> 0;
  const rA = roads[h % roads.length];
  const rB = roads[(h + 3) % roads.length];
  return [
    { num: '1', side: -1, z: -50.5, xSign: -1, dir: 'W', label: nearParts[0] || `${base}北广场 · ${rA}` },
    { num: '2', side: 1, z: 50.5, xSign: -1, dir: 'W', label: nearParts[1] || `${base}南广场 · ${rB}` },
    { num: '3', side: 1, z: 48.5, xSign: 1, dir: 'E', label: nearParts[0] ? `${nearParts[0]}（无障碍）` : `${rA} · 公交枢纽` },
    { num: '4', side: -1, z: -48.5, xSign: 1, dir: 'E', label: nearParts[1] || `${rB} · 商业广场` }
  ];
}

function resolveStationConcourseLayout(input = {}) {
  const st = input.st || {};
  const tpl = input.tpl || { id: 'underground_colonnade' };
  const pt = Number.isFinite(input.pt) ? input.pt : 1.06;
  const H = Number.isFinite(input.H) ? input.H : 7.4;
  const SIDE = Number.isFinite(input.SIDE) ? input.SIDE : 9.9;
  const outerPlat = !!input.outerPlat;
  const isSide = !!input.isSide;
  const isDoubleIsland = !!input.isDoubleIsland;
  const outerCx = Number.isFinite(input.outerCx) ? input.outerCx : 9.32;
  const platHalf = Number.isFinite(input.platHalf) ? input.platHalf : 70;
  const isOpenCut = !!(st.elevType === 'at_grade' && st.y < -0.5);
  const underground = st.y < -2 && !isOpenCut;
  const isElevatedHall = !underground && !isOpenCut && st.y >= 8.0;

  let mode = 'overhead_bridge';
  let concourseKind = 'bridge';
  let hallSlabY = pt + 4.35;
  let hallFloorY = hallSlabY + 0.12;
  let ceilH = 3.30;
  if (underground) {
    mode = 'underground_hall';
    concourseKind = 'hall';
    hallSlabY = tpl.id === 'underground_vault' ? (H + 1.50) : (H + 0.65);
    hallFloorY = hallSlabY + 0.07;
    ceilH = 4.05;
  } else if (isElevatedHall) {
    mode = 'elevated_under_hall';
    concourseKind = 'hall';
    hallSlabY = -5.60;
    hallFloorY = hallSlabY + 0.07;
    ceilH = 3.48;
  }

  const stairsXs = isSide
    ? [-(outerCx + 1.24), outerCx + 1.24]
    : isDoubleIsland
      ? [-outerCx, outerCx]
      : [0];
  const areas = [];
  const wells = [];
  const ramps = [];
  const gateLines = [];
  let paidZone = null;

  if (mode === 'underground_hall' || mode === 'elevated_under_hall') {
    // 将 xMin 与 0.90m 宽道闸机中心 (-3.63) 按 0.30m 步距精确对齐，确保站厅可达性网格列必落于宽通道中线
    const xMin = Number((-3.63 - 0.30 * Math.floor((SIDE - 0.27 - 3.63 + 1e-9) / 0.30)).toFixed(2));
    const xMax = SIDE - 0.4;
    areas.push({ y: hallSlabY, xMin, xMax, zMin: -53, zMax: 53 });
    const wellHalfW = outerPlat ? 0.68 : 1.62;
    const zMouth = 49.5;
    const zConc = 36.2;
    const zOpenInner = 35.8;
    const zOpenOuter = 45.2;
    const zAnchorPlat = 50.2;
    const zAnchorConc = 35.2;
    const isUpToConc = mode === 'underground_hall';
    const yPlat = pt;
    const yConc = hallFloorY;

    for (const sx of stairsXs) {
      for (const dir of [-1, 1]) {
        const zP = dir * zMouth;
        const zC = dir * zConc;
        const zA = dir * zOpenInner;
        const zB = dir * zOpenOuter;
        wells.push({
          id: `${dir < 0 ? 'N' : 'S'}_${sx.toFixed(2)}`,
          dir,
          x: sx,
          halfW: wellHalfW,
          x0: sx - wellHalfW,
          x1: sx + wellHalfW,
          zOpenMin: Math.min(zA, zB),
          zOpenMax: Math.max(zA, zB),
          zPlat: zP,
          zConc: zC,
          yPlat,
          yConc,
          anchorPlat: { x: sx, y: yPlat, z: dir * zAnchorPlat },
          anchorConc: { x: sx, y: hallSlabY, z: dir * zAnchorConc },
          triple: !outerPlat,
          upperFence: mode === 'underground_hall'
            ? {
                z0: Math.min(zA, zB),
                z1: Math.max(zA, zB),
                openToward: Math.sign(zC - (zA + zB) * 0.5) || -dir
              }
            : {
                z0: dir > 0 ? 40.2 : -49.5,
                z1: dir > 0 ? 49.5 : -40.2,
                openToward: dir
              }
        });
        if (!outerPlat) {
          // 岛式三联梯：左(-1.42..-0.52)上行扶梯、中(-0.46..+0.46)步梯、右(+0.52..+1.42)下行扶梯
          const zBot = isUpToConc ? zP : zC;
          const yBot = isUpToConc ? yPlat : yConc;
          const zTop = isUpToConc ? zC : zP;
          const yTop = isUpToConc ? yConc : yPlat;
          const botLv = isUpToConc ? 'platform' : 'concourse';
          const topLv = isUpToConc ? 'concourse' : 'platform';
          ramps.push(
            {
              id: `esc_up_${dir}`, kind: 'escalator_up',
              x0: sx - 1.44, x1: sx - 0.52,
              zBottom: zBot, yBottom: yBot, zTop, yTop,
              bottomLevel: botLv, topLevel: topLv, autoDir: 1, speed: 0.65
            },
            {
              id: `stair_mid_${dir}`, kind: 'stairs',
              x0: sx - 0.46, x1: sx + 0.46,
              zBottom: zBot, yBottom: yBot, zTop, yTop,
              bottomLevel: botLv, topLevel: topLv, autoDir: 0, speed: 0
            },
            {
              id: `esc_dn_${dir}`, kind: 'escalator_down',
              x0: sx + 0.52, x1: sx + 1.44,
              zBottom: zBot, yBottom: yBot, zTop, yTop,
              bottomLevel: botLv, topLevel: topLv, autoDir: -1, speed: 0.65
            }
          );
        } else {
          const zBot = isUpToConc ? zP : zC;
          const yBot = isUpToConc ? yPlat : yConc;
          const zTop = isUpToConc ? zC : zP;
          const yTop = isUpToConc ? yConc : yPlat;
          ramps.push({
            id: `stair_${sx}_${dir}`, kind: 'stairs',
            x0: sx - 0.54, x1: sx + 0.54,
            zBottom: zBot, yBottom: yBot, zTop, yTop,
            bottomLevel: isUpToConc ? 'platform' : 'concourse',
            topLevel: isUpToConc ? 'concourse' : 'platform',
            autoDir: 0, speed: 0
          });
        }
      }
    }

    gateLines.push(
      { id: 'north', z: -47, paidSide: 1, x0: -7.58, x1: -2.92, wideX: -3.63, floorY: hallFloorY },
      { id: 'south', z: 47, paidSide: -1, x0: -7.58, x1: -2.92, wideX: -3.63, floorY: hallFloorY }
    );
    paidZone = outerPlat
      ? { xMin, xMax, zMin: -47, zMax: 47, westCorridor: false }
      : { xMin: -7.60, xMax: 7.05, zMin: -47, zMax: 47, westCorridor: true };
  } else {
    // 地面站 / 下沉露天站：高架天桥连廊（±11 m × 44.5..49.5 m）
    areas.push({ y: hallSlabY, xMin: -11.0, xMax: 11.0, zMin: 44.5, zMax: 49.5 });
    const bridgeFloorY = hallSlabY + 0.12;
    for (const sx of stairsXs) {
      wells.push({
        id: `BR_${sx.toFixed(2)}`,
        dir: 1,
        x: sx,
        halfW: outerPlat ? 0.60 : 1.05,
        x0: sx - (outerPlat ? 0.60 : 1.05),
        x1: sx + (outerPlat ? 0.60 : 1.05),
        zOpenMin: 35.5,
        zOpenMax: 44.5,
        zPlat: 35.2,
        zConc: 44.5,
        yPlat: pt,
        yConc: bridgeFloorY,
        anchorPlat: { x: sx, y: pt, z: 34.4 },
        anchorConc: { x: sx, y: hallSlabY, z: 45.6 },
        triple: false,
        upperFence: null
      });
      ramps.push({
        id: `bridge_stair_${sx}`, kind: 'stairs',
        x0: sx - (outerPlat ? 0.54 : 0.96), x1: sx + (outerPlat ? 0.54 : 0.96),
        zBottom: 35.2, yBottom: pt, zTop: 44.5, yTop: bridgeFloorY,
        bottomLevel: 'platform', topLevel: 'concourse', autoDir: 0, speed: 0
      });
    }
  }

  return {
    mode,
    concourseKind,
    underground,
    isElevatedHall,
    outerPlat,
    isSide,
    isDoubleIsland,
    pt,
    H,
    SIDE,
    outerCx,
    platHalf,
    hallSlabY,
    hallFloorY,
    ceilH,
    stairsXs,
    areas,
    wells,
    ramps,
    gateLines,
    paidZone,
    exits: concourseKind === 'hall' ? concourseExitNamesFor(st) : []
  };
}

function evaluateConcourseZone(layout, x, z) {
  const pz = layout && layout.paidZone;
  if (!pz) return 'paid';
  if (x >= pz.xMin && x <= pz.xMax && z >= pz.zMin && z <= pz.zMax) return 'paid';
  return 'unpaid';
}

function stepRampMovement(local, ramp, dt, moveDelta = { dx: 0, dz: 0 }) {
  if (!local || !ramp) return { level: 'platform', exited: false };
  const spanZ = ramp.zTop - ramp.zBottom;
  const safeSpan = Math.abs(spanZ) > 1e-4 ? spanZ : 1;
  const dirSign = Math.sign(safeSpan) || 1;
  const stepZ = moveDelta.dz || 0;
  const stepX = moveDelta.dx || 0;
  let autoZ = 0;
  if (ramp.autoDir && dt > 0) {
    autoZ = ramp.autoDir * dirSign * (ramp.speed || 0.65) * Math.cos(0.5) * dt;
  }
  const nextX = Math.max(ramp.x0 + 0.16, Math.min(ramp.x1 - 0.16, local.x + stepX));
  const nextZ = local.z + stepZ + autoZ;
  const rawT = (nextZ - ramp.zBottom) / safeSpan;

  if (rawT <= -0.005) {
    const minExitZ = ramp.zBottom - dirSign * 0.24;
    const exitZ = dirSign > 0 ? Math.min(nextZ, minExitZ) : Math.max(nextZ, minExitZ);
    return {
      x: nextX,
      y: ramp.yBottom + 1.7,
      z: exitZ,
      t: 0,
      level: ramp.bottomLevel || 'platform',
      exited: true
    };
  }
  if (rawT >= 1.005) {
    const minExitZ = ramp.zTop + dirSign * 0.24;
    const exitZ = dirSign > 0 ? Math.max(nextZ, minExitZ) : Math.min(nextZ, minExitZ);
    return {
      x: nextX,
      y: ramp.yTop + 1.7,
      z: exitZ,
      t: 1,
      level: ramp.topLevel || 'concourse',
      exited: true
    };
  }
  const t = Math.max(0, Math.min(1, rawT));
  const yFloor = ramp.yBottom + (ramp.yTop - ramp.yBottom) * t;
  return {
    x: nextX,
    y: yFloor + 1.7,
    z: nextZ,
    t,
    level: 'ramp',
    exited: false
  };
}

function evaluateGateCrossing(opts = {}) {
  const { prevZone, nextZone, x, z, gateLines, stationZh, line, fareTrip, wallet, canBoardFn } = opts;
  if (!prevZone || !nextZone || prevZone === nextZone || !Array.isArray(gateLines) || !gateLines.length) {
    return { action: 'none' };
  }
  let nearLine = null, minDz = Infinity;
  for (const gl of gateLines) {
    const d = Math.abs(z - gl.z);
    if (d < minDz) { minDz = d; nearLine = gl; }
  }
  if (!nearLine || minDz > 2.6 || x < nearLine.x0 - 0.35 || x > nearLine.x1 + 0.35) {
    return { action: 'none' };
  }
  if (prevZone === 'unpaid' && nextZone === 'paid') {
    const gateRes = typeof canBoardFn === 'function'
      ? canBoardFn(wallet, stationZh || '', line, { inTrip: !!fareTrip })
      : { allowed: true, reason: 'ok' };
    if (!gateRes || !gateRes.allowed) {
      return {
        action: 'enter_deny',
        gateLine: nearLine,
        gate: gateRes || { allowed: false, reason: 'need_ticket', message: '进站前请先在自助售票机购票！' },
        pushZ: nearLine.z - nearLine.paidSide * 0.65
      };
    }
    return { action: 'enter_ok', gateLine: nearLine, gate: gateRes };
  }
  if (prevZone === 'paid' && nextZone === 'unpaid') {
    if (fareTrip && fareTrip.originZh) {
      if (stationZh && fareTrip.originZh === stationZh) {
        return { action: 'exit_same_station', gateLine: nearLine };
      }
      return { action: 'exit_settle', gateLine: nearLine };
    }
    return { action: 'exit_free', gateLine: nearLine };
  }
  return { action: 'none' };
}

function extractStationTimetableRows(line, stationZh, route, opData) {
  const rows = [];
  const data = opData || (typeof OPERATION_TIMES !== 'undefined' ? OPERATION_TIMES : null);
  const lineNo = line ? String(line.lineNo || line.id || '').replace(/^L/, '') : '';
  const key = lineNo === '34' ? '3' : lineNo;
  const entry = data && key ? data[key] : null;
  if (entry && Array.isArray(entry.rows)) {
    const matched = entry.rows.filter(r => r && r.station === stationZh && !r.firstArrival && (r.first !== '--' || r.last !== '--'));
    for (const r of matched.slice(0, 3)) {
      rows.push({ dir: r.description || '列车方向', first: r.first || '--:--', last: r.last || '--:--' });
    }
  }
  if (!rows.length && route && Array.isArray(route.stations) && route.stations.length >= 2) {
    const firstZh = route.stations[0].zh, lastZh = route.stations[route.stations.length - 1].zh;
    if (stationZh !== lastZh) rows.push({ dir: `往 ${lastZh}`, first: '05:30', last: '22:30' });
    if (stationZh !== firstZh) rows.push({ dir: `往 ${firstZh}`, first: '05:45', last: '22:45' });
  }
  return rows;
}

/* ---------------- 2. 共享纹理与站专有 VI 导视绘制 ---------------- */
function texEscalatorTreads() {
  if (TEX_CACHE.has('esc_treads')) return TEX_CACHE.get('esc_treads');
  const W = 128, H = 256;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#2d3338'; x.fillRect(0, 0, W, H);
  // 两侧黄色安全警示边框
  x.fillStyle = '#eab308';
  x.fillRect(0, 0, 10, H);
  x.fillRect(W - 10, 0, 10, H);
  // 踏步横向与纵向防滑齿纹
  for (let y = 0; y < H; y += 32) {
    x.fillStyle = '#181c20'; x.fillRect(10, y, W - 20, 4);
    x.fillStyle = '#485057'; x.fillRect(10, y + 4, W - 20, 3);
    x.fillStyle = '#eab308'; x.fillRect(10, y + 28, W - 20, 3);
  }
  x.fillStyle = 'rgba(0,0,0,.35)';
  for (let px = 16; px < W - 16; px += 8) x.fillRect(px, 0, 3, H);
  const t = toTex(c, 1, 6);
  TEX_CACHE.set('esc_treads', t);
  return t;
}

function texPaidFenceDecal() {
  if (TEX_CACHE.has('conc_paid_fence')) return TEX_CACHE.get('conc_paid_fence');
  const W = 512, H = 64;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#16202a'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#d97706'; x.fillRect(0, 0, W, 10);
  x.fillStyle = '#f8fafc'; x.font = '700 26px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('付费区界线 · 请刷卡/扫码通过闸机   PAID AREA', W / 2, 38);
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('conc_paid_fence', t);
  return t;
}

function texSecurityProhibitedBoard() {
  if (TEX_CACHE.has('conc_sec_board')) return TEX_CACHE.get('conc_sec_board');
  const W = 384, H = 512;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#0f3d6e'; x.fillRect(0, 0, W, 92);
  x.fillStyle = '#ffffff'; x.font = '800 32px "Microsoft YaHei",sans-serif';
  x.textAlign = 'center';
  x.fillText('上海地铁安全检查', W / 2, 46);
  x.font = '600 18px "Segoe UI",sans-serif';
  x.fillStyle = '#bae6fd';
  x.fillText('SECURITY CHECK · 逢包必检', W / 2, 76);

  x.fillStyle = '#b91c1c'; x.beginPath(); x.roundRect(24, 114, W - 48, 54, 10); x.fill();
  x.fillStyle = '#ffffff'; x.font = '800 24px "Microsoft YaHei",sans-serif';
  x.fillText('严禁携带易燃易爆危险品', W / 2, 150);

  const items = [
    ['易燃液体 / 汽油酒精', '#dc2626'],
    ['烟花爆竹 / 管制刀具', '#ea580c'],
    ['散装白酒限带 2 公斤', '#d97706'],
    ['超标充电宝严禁托运', '#2563eb'],
    ['大件行李请走宽通道', '#059669']
  ];
  items.forEach(([txt, col], idx) => {
    const yy = 196 + idx * 58;
    x.fillStyle = col; x.beginPath(); x.arc(54, yy + 14, 16, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff'; x.font = '800 18px sans-serif'; x.fillText(idx < 2 ? '✕' : '!', 54, yy + 20);
    x.textAlign = 'left'; x.fillStyle = '#1e293b'; x.font = '700 22px "Microsoft YaHei",sans-serif';
    x.fillText(txt, 86, yy + 22);
    x.textAlign = 'center';
    x.fillStyle = '#cbd5e1'; x.fillRect(24, yy + 44, W - 48, 2);
  });
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('conc_sec_board', t);
  return t;
}

function texConcourseNetworkMap() {
  if (TEX_CACHE.has('conc_net_map_2026')) return TEX_CACHE.get('conc_net_map_2026');
  const W = 768, H = 512;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#f8fafc'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#0b5c3b'; x.fillRect(0, 0, W, 68);
  x.fillStyle = '#ffffff'; x.font = '800 30px "Microsoft YaHei",sans-serif'; x.textAlign = 'left';
  x.fillText('上海轨道交通全网示意图 · 2026.12 票价表', 26, 44);

  // 黄浦江示意蓝带
  x.strokeStyle = '#bae6fd'; x.lineWidth = 22;
  x.beginPath(); x.moveTo(260, 490); x.bezierCurveTo(300, 340, 320, 220, 410, 90); x.stroke();

  // 核心骨干线路网线
  const lines = [
    ['#e3002b', [[110, 450], [220, 310], [260, 240], [320, 120]]],
    ['#8cc220', [[60, 250], [260, 240], [450, 290], [670, 340]]],
    ['#fcd600', [[160, 420], [180, 230], [290, 160], [350, 110]]],
    ['#5a2d82', [[190, 230], [295, 165], [405, 295], [270, 360], [190, 230]]],
    ['#0094d8', [[340, 110], [260, 240], [320, 410]]],
    ['#87caed', [[70, 410], [240, 330], [440, 290], [610, 240]]],
    ['#871c2b', [[95, 120], [200, 240], [390, 360], [560, 440]]],
    ['#00a0e9', [[450, 290], [670, 340]]]
  ];
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const [col, pts] of lines) {
    x.strokeStyle = col; x.lineWidth = 7;
    x.beginPath(); pts.forEach((p, idx) => idx ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke();
  }
  for (const [hx, hy, lbl] of [[260, 240, '人民广场'], [415, 290, '世纪大道'], [220, 310, '徐家汇'], [460, 315, '龙阳路'], [95, 250, '虹桥枢纽']]) {
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(hx, hy, 8, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#0f172a'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#0f172a'; x.font = '700 13px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
    x.fillText(lbl, hx, hy + 21);
  }

  // 右下 2026.12 票价规则卡片
  x.fillStyle = '#eef2f6'; x.beginPath(); x.roundRect(452, 86, 294, 184, 12); x.fill();
  x.strokeStyle = '#cbd5e1'; x.lineWidth = 2; x.stroke();
  x.textAlign = 'left'; x.fillStyle = '#0f172a'; x.font = '800 20px "Microsoft YaHei",sans-serif';
  x.fillText('2026.12 阶梯票价标准', 470, 118);
  x.font = '600 16px "Microsoft YaHei",sans-serif'; x.fillStyle = '#334155';
  ['常规地铁：0–4 km ¥3 起步（封顶 ¥15）', '月累计满 ¥90 享 9 折优惠', '市域机场线：¥4 起 · ¥0.45/km（封顶 ¥26）', '磁浮线：单程 ¥50 · 公交卡/机票 ¥40'].forEach((t, i) => {
    x.fillText('• ' + t, 470, 152 + i * 28);
  });
  const t = toTex(c, 1, 1);
  TEX_CACHE.set('conc_net_map_2026', t);
  return t;
}

function texConvenienceStoreFacade(variant = 0) {
  const key = 'conc_shop_' + variant;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 512, H = 256;
  const [c, x] = cv2d(W, H);
  x.fillStyle = '#1e293b'; x.fillRect(0, 0, W, H);
  // 顶部灯箱招牌（0: 便利店, 1: 自助饮品/充电宝）
  x.fillStyle = variant === 0 ? '#0ea5e9' : '#059669';
  x.fillRect(8, 8, W - 16, 60);
  x.fillStyle = '#ffffff'; x.font = '800 30px "Microsoft YaHei",sans-serif'; x.textAlign = 'center';
  x.fillText(variant === 0 ? 'METRO 24H 便利店 · 鲜食/咖啡' : '自助饮品机 · 充电宝 · 共享雨伞', W / 2, 48);
  // 明亮橱窗陈列
  const wg = x.createLinearGradient(0, 76, 0, 236);
  wg.addColorStop(0, '#fef3c7'); wg.addColorStop(1, '#cbd5e1');
  x.fillStyle = wg; x.fillRect(18, 78, W - 36, 156);
  for (let row = 0; row < 3; row++) {
    const sy = 112 + row * 42;
    x.fillStyle = '#475569'; x.fillRect(24, sy, W - 48, 5);
    for (let col = 0; col < 10; col++) {
      const bx = 34 + col * 45;
      x.fillStyle = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'][(row * 5 + col) % 5];
      x.fillRect(bx, sy - 24, 24, 24);
    }
  }
  const t = toTex(c, 1, 1);
  TEX_CACHE.set(key, t);
  return t;
}

/* 站专有纹理：禁止进入 TEX_CACHE，随站点销毁独立释放 */
function texShmetroConcourseOverhead(kind, opts = {}) {
  const line = opts.line || { badge: '1', name: '1号线', color: '#e3002b' };
  const W = 768, H = 176;
  const [c, x] = cv2dScaled(W, H);
  x.fillStyle = '#181c21'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#2d353e'; x.fillRect(0, H - 8, W, 8);
  const badgeCol = line.color || '#e3002b';
  const ink = typeof contrastInk === 'function' ? contrastInk(badgeCol) : '#ffffff';

  if (kind === 'entry') {
    x.fillStyle = badgeCol; x.beginPath(); x.roundRect(22, 26, 92, 92, 14); x.fill();
    x.fillStyle = ink; x.textAlign = 'center';
    x.font = `800 ${String(line.badge || '').length > 2 ? 32 : 48}px "Microsoft YaHei",sans-serif`;
    x.fillText(line.badge || 'M', 68, 88);
    x.textAlign = 'left';
    x.fillStyle = '#f8fafc'; x.font = '800 40px "Microsoft YaHei",sans-serif';
    x.fillText(`进站乘车  ${line.name}  ↓`, 134, 70);
    x.fillStyle = '#94a3b8'; x.font = '600 22px "Segoe UI","Microsoft YaHei",sans-serif';
    x.fillText('TRAINS · 自助售票 TICKETS · 服务中心 SERVICE', 134, 114);
  } else if (kind === 'platform') {
    x.fillStyle = badgeCol; x.beginPath(); x.roundRect(22, 26, 92, 92, 14); x.fill();
    x.fillStyle = ink; x.textAlign = 'center';
    x.font = `800 ${String(line.badge || '').length > 2 ? 32 : 48}px "Microsoft YaHei",sans-serif`;
    x.fillText(line.badge || 'M', 68, 88);
    x.textAlign = 'left';
    x.fillStyle = '#f8fafc'; x.font = '800 38px "Microsoft YaHei",sans-serif';
    x.fillText(`↓  站台  PLATFORM  ♿`, 134, 66);
    x.fillStyle = '#cbd5e1'; x.font = '700 24px "Microsoft YaHei",sans-serif';
    x.fillText(`开往 ${opts.dirA || '始发'} / ${opts.dirB || '终点'} 方向`, 134, 114);
  } else if (kind === 'exit') {
    // 绿底跑动出站人 + 明黄方框数字出口
    x.fillStyle = '#0e7444'; x.beginPath(); x.roundRect(22, 26, 112, 96, 12); x.fill();
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.font = '800 36px "Microsoft YaHei",sans-serif';
    x.fillText('出口', 78, 70);
    x.font = '700 18px "Segoe UI",sans-serif'; x.fillText('EXIT', 78, 102);
    x.textAlign = 'left';
    const exits = (opts.exits || []).slice(0, 4);
    exits.forEach((ex, i) => {
      const bx = 152 + i * 150;
      x.fillStyle = '#facc15'; x.beginPath(); x.roundRect(bx, 28, 52, 52, 8); x.fill();
      x.fillStyle = '#111827'; x.textAlign = 'center'; x.font = '900 34px "Segoe UI",sans-serif';
      x.fillText(ex.num, bx + 26, 66);
      x.textAlign = 'left'; x.fillStyle = '#e2e8f0'; x.font = '600 18px "Microsoft YaHei",sans-serif';
      const lbl = String(ex.label || '').slice(0, 8);
      x.fillText(lbl, bx, 114);
    });
  } else {
    // portal: 单个出入口门楣
    x.fillStyle = '#facc15'; x.beginPath(); x.roundRect(24, 24, 118, 118, 14); x.fill();
    x.fillStyle = '#111827'; x.textAlign = 'center'; x.font = '900 74px "Segoe UI",sans-serif';
    x.fillText(opts.num || '1', 83, 108);
    x.textAlign = 'left';
    x.fillStyle = '#f8fafc'; x.font = '800 40px "Microsoft YaHei",sans-serif';
    x.fillText(`${opts.num || '1'} 号口 · 出入口 EXIT`, 166, 70);
    x.fillStyle = '#fde047'; x.font = '600 24px "Microsoft YaHei",sans-serif';
    x.fillText(opts.label || '通往地面街道', 166, 118);
  }
  return toTex(c, 1, 1);
}

function texStationTimetableBoard(line, st, rows) {
  const W = 448, H = 512;
  const [c, x] = cv2dScaled(W, H);
  x.fillStyle = '#f8fafc'; x.fillRect(0, 0, W, H);
  const col = (line && line.color) || '#0b5c3b';
  x.fillStyle = '#182026'; x.fillRect(0, 0, W, 96);
  x.fillStyle = col; x.fillRect(0, 96, W, 10);
  x.fillStyle = '#ffffff'; x.textAlign = 'left'; x.font = '800 30px "Microsoft YaHei",sans-serif';
  x.fillText(`${(st && st.zh) || '本站'} · 首末班车`, 24, 46);
  x.fillStyle = '#94a3b8'; x.font = '600 18px "Segoe UI",sans-serif';
  x.fillText(`${(line && line.name) || ''}  FIRST & LAST TRAINS`, 24, 78);

  const list = Array.isArray(rows) && rows.length ? rows : [{ dir: '全程运营方向', first: '05:30', last: '22:30' }];
  list.slice(0, 3).forEach((row, i) => {
    const yy = 128 + i * 114;
    x.fillStyle = '#e2e8f0'; x.beginPath(); x.roundRect(22, yy, W - 44, 98, 10); x.fill();
    x.fillStyle = '#0f172a'; x.font = '800 24px "Microsoft YaHei",sans-serif';
    x.fillText(String(row.dir || '').slice(0, 14), 38, yy + 36);
    x.fillStyle = '#0e7444'; x.font = '700 24px "Segoe UI","Microsoft YaHei",sans-serif';
    x.fillText(`首 ${row.first}`, 38, yy + 78);
    x.fillStyle = '#b91c1c';
    x.fillText(`末 ${row.last}`, 224, yy + 78);
  });
  x.fillStyle = '#475569'; x.font = '600 16px "Microsoft YaHei",sans-serif';
  x.fillText('具体列车到达以站台 PIS 屏实时显示为准', 24, 488);
  return toTex(c, 1, 1);
}

/* ---------------- 3. 垂直梯组、站厅结构与设施装配 ---------------- */
function concEmitSlabWithHoles(bounds, holes, emitFn) {
  const { xMin, xMax, zMin, zMax } = bounds;
  const activeHoles = (holes || [])
    .map(h => ({
      x0: Math.max(xMin, h.x0),
      x1: Math.min(xMax, h.x1),
      z0: Math.max(zMin, h.z0),
      z1: Math.min(zMax, h.z1)
    }))
    .filter(h => h.x1 - h.x0 > 0.05 && h.z1 - h.z0 > 0.05);
  const zBreaks = [zMin, zMax];
  for (const h of activeHoles) zBreaks.push(h.z0, h.z1);
  zBreaks.sort((a, b) => a - b);
  for (let zi = 0; zi < zBreaks.length - 1; zi++) {
    const za = zBreaks[zi], zb = zBreaks[zi + 1];
    if (zb - za <= 0.05) continue;
    const zMid = (za + zb) * 0.5;
    const rowHoles = activeHoles
      .filter(h => zMid > h.z0 && zMid < h.z1)
      .sort((a, b) => a.x0 - b.x0);
    let curX = xMin;
    for (const h of rowHoles) {
      if (h.x0 - curX > 0.05) emitFn(curX, h.x0, za, zb);
      curX = Math.max(curX, h.x1);
    }
    if (xMax - curX > 0.05) emitFn(curX, xMax, za, zb);
  }
}

function concSharedMats(line) {
  const escTreadsUp = sharedMat('conc_esc_treads_up', () => {
    const t = texEscalatorTreads().clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    TEX_CACHE.set('conc_esc_treads_up', t);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.56, metalness: 0.42, emissive: 0x0b0e10, emissiveIntensity: 0.14 });
  });
  const escTreadsDn = sharedMat('conc_esc_treads_dn', () => {
    const t = texEscalatorTreads().clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    TEX_CACHE.set('conc_esc_treads_dn', t);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.56, metalness: 0.42, emissive: 0x0b0e10, emissiveIntensity: 0.14 });
  });
  const fenceSign = sharedMat('conc_paid_fence_mat', () => {
    const t = texPaidFenceDecal();
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 });
  });
  const secBoard = sharedMat('conc_sec_board_mat', () => {
    const t = texSecurityProhibitedBoard();
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.24 });
  });
  const netMap = sharedMat('conc_net_map_mat', () => {
    const t = texConcourseNetworkMap();
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.30 });
  });
  const shopA = sharedMat('conc_shop_mat_0', () => {
    const t = texConvenienceStoreFacade(0);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 });
  });
  const shopB = sharedMat('conc_shop_mat_1', () => {
    const t = texConvenienceStoreFacade(1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.42 });
  });
  const borderStone = sharedMat('conc_border_stone', () => new THREE.MeshStandardMaterial({ color: 0x454c54, roughness: 0.72, metalness: 0.08 }));
  const lineBand = sharedMat(`conc_line_band_${line.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.color), roughness: 0.42, metalness: 0.16,
    emissive: new THREE.Color(line.color), emissiveIntensity: 0.26
  }));
  return { escTreadsUp, escTreadsDn, fenceSign, secBoard, netMap, shopA, shopB, borderStone, lineBand };
}

function buildRealEscalatorStairGroup(ctx, well, mats) {
  const { g, pbox, pmesh, pplane, escMetal, handrailMat, stepMat, addFacilityInstances } = ctx;
  const dz = well.zConc - well.zPlat;
  const dy = well.yConc - well.yPlat;
  const spanZ = Math.abs(dz);
  const rise = Math.abs(dy);
  const len = Math.hypot(spanZ, rise);
  const zMid = (well.zPlat + well.zConc) * 0.5;
  const yMid = (well.yPlat + well.yConc) * 0.5;
  // 梯段方向矢量沿 +Z 时：dy > 0 需要向 -X 抬头（rotation.x = -atan(dy / dz) 保持顶面朝上）
  const dzSign = Math.sign(dz) || 1;
  const ang = -Math.atan(dy / (Math.abs(dz) > 1e-4 ? dz : 1));
  const newelPs = [], railCapPs = [];

  const concGlassMat = MAT.concourseGlass || MAT.psdGlass;
  const wellGlassPs = Array.isArray(ctx.wellGlassPs) ? ctx.wellGlassPs : [];
  const pushGlass = (x, y, z, sx, sy, sz, rx = 0) => wellGlassPs.push({ x, y, z, scaleX: sx, scaleY: sy, scaleZ: sz, rotationX: rx });
  if (well.triple) {
    // 岛式三联梯（左扶梯 + 中步梯 + 右扶梯）
    const totalW = 3.04;
    const truss = pbox(g, totalW, 0.46, len + 0.55, escMetal, well.x, yMid - 0.24, zMid);
    truss.rotation.x = ang;
    // 下部落地底框与梳齿板
    for (const end of [{ y: well.yPlat, z: well.zPlat, sgn: Math.sign(well.zPlat - zMid) }, { y: well.yConc, z: well.zConc, sgn: Math.sign(well.zConc - zMid) }]) {
      pbox(g, totalW, 0.16, 0.96, escMetal, well.x, end.y - 0.04, end.z + end.sgn * 0.32);
      pbox(g, totalW - 0.28, 0.024, 0.28, MAT.safety, well.x, end.y + 0.015, end.z + end.sgn * 0.12);
    }
    // 左右自动扶梯连续踏步斜带（可随模拟时钟滚动）
    for (const lane of [{ ox: -0.98, mat: mats.escTreadsUp }, { ox: 0.98, mat: mats.escTreadsDn }]) {
      const band = pbox(g, 0.86, 0.08, len, lane.mat, well.x + lane.ox, yMid + 0.02, zMid);
      band.rotation.x = ang;
      band.userData.noMerge = true;
    }
    // 中央步行梯 22 级踏步 + 黄色防滑条
    const steps = 22;
    const sRise = (well.yConc - well.yPlat) / steps;
    const sRun = (well.zConc - well.zPlat) / steps;
    for (let k = 0; k < steps; k++) {
      const sy = well.yPlat + sRise * (k + 0.5);
      const sz = well.zPlat + sRun * (k + 0.5);
      pbox(g, 0.90, Math.abs(sRise) + 0.08, Math.abs(sRun) + 0.04, stepMat, well.x, sy, sz);
      pbox(g, 0.88, 0.018, 0.05, MAT.safety, well.x, sy + Math.abs(sRise) * 0.52, sz - Math.sign(sRun) * Math.abs(sRun) * 0.42);
    }
    // 四道透明玻璃栏板 + 黑色橡胶扶手 + LED 裾板灯
    for (const bx of [-1.46, -0.50, 0.50, 1.46]) {
      const skirt = pbox(g, 0.09, 0.34, len + 0.4, escMetal, well.x + bx, yMid + 0.06, zMid);
      skirt.rotation.x = ang;
      pushGlass(well.x + bx, yMid + 0.52, zMid, 0.05, 0.86, len + 0.35, ang);
      const rail = pbox(g, 0.10, 0.08, len + 0.55, handrailMat, well.x + bx, yMid + 0.95, zMid);
      rail.rotation.x = ang;
      if (Math.abs(bx) > 1.0) {
        const led = pbox(g, 0.025, 0.025, Math.max(0.5, len - 0.18), MAT.strip, well.x + bx - Math.sign(bx) * 0.06, yMid + 0.16, zMid);
        led.rotation.x = ang;
      }
      for (const end of [{ y: well.yPlat, z: well.zPlat, rx: -dzSign * Math.PI / 2 }, { y: well.yConc, z: well.zConc, rx: dzSign * Math.PI / 2 }]) {
        newelPs.push({ x: well.x + bx, y: end.y + 0.50, z: end.z, rotationX: end.rx, rotationZ: Math.PI / 2 });
        railCapPs.push({ x: well.x + bx, y: end.y + 0.94, z: end.z });
      }
    }
  } else {
    // 侧式/双岛/天桥实建楼梯
    const stairW = (well.halfW || 0.68) * 2 - 0.12;
    const stringer = pbox(g, stairW + 0.12, 0.32, len + 0.45, escMetal, well.x, yMid - 0.16, zMid);
    stringer.rotation.x = ang;
    const steps = 20;
    const sRise = (well.yConc - well.yPlat) / steps;
    const sRun = (well.zConc - well.zPlat) / steps;
    for (let k = 0; k < steps; k++) {
      const sy = well.yPlat + sRise * (k + 0.5);
      const sz = well.zPlat + sRun * (k + 0.5);
      pbox(g, stairW - 0.08, Math.abs(sRise) + 0.06, Math.abs(sRun) + 0.04, stepMat, well.x, sy, sz);
      pbox(g, stairW - 0.10, 0.018, 0.05, MAT.safety, well.x, sy + Math.abs(sRise) * 0.52, sz - Math.sign(sRun) * Math.abs(sRun) * 0.42);
    }
    for (const side of [-1, 1]) {
      const rx = well.x + side * (stairW * 0.5 + 0.02);
      pushGlass(rx, yMid + 0.52, zMid, 0.05, 0.96, len, ang);
      const rail = pbox(g, 0.08, 0.07, len, handrailMat, rx, yMid + 1.00, zMid);
      rail.rotation.x = ang;
      for (const end of [{ y: well.yPlat, z: well.zPlat }, { y: well.yConc, z: well.zConc }]) {
        pbox(g, 0.065, 1.02, 0.065, escMetal, rx, end.y + 0.51, end.z);
        railCapPs.push({ x: rx, y: end.y + 1.00, z: end.z });
      }
    }
  }

  // 上层洞口玻璃栏杆围合（高出上层地面 1.15 m，开口朝上层落点侧）
  if (well.upperFence) {
    const upperY = Math.max(well.yPlat, well.yConc);
    const openZ0 = well.upperFence.z0, openZ1 = well.upperFence.z1;
    const openMidZ = (openZ0 + openZ1) * 0.5, openLen = Math.max(1.0, openZ1 - openZ0);
    const fenceHalfW = (well.halfW || 1.62) + 0.06;
    for (const side of [-1, 1]) {
      pushGlass(well.x + side * fenceHalfW, upperY + 0.56, openMidZ, 0.07, 1.12, openLen, 0);
      pbox(g, 0.10, 0.07, openLen + 0.10, escMetal, well.x + side * fenceHalfW, upperY + 1.14, openMidZ);
    }
    const backZ = well.upperFence.openToward > 0 ? openZ0 : openZ1;
    pushGlass(well.x, upperY + 0.56, backZ, fenceHalfW * 2 + 0.10, 1.12, 0.07, 0);
    pbox(g, fenceHalfW * 2 + 0.14, 0.07, 0.10, escMetal, well.x, upperY + 1.14, backZ);

    // 地下站台顶板开洞下沿透明挡烟垂壁（0.48 m 高，不影响视线且还原地铁消防规范）
    if (ctx.underground) {
      const smokeH = 0.48;
      for (const side of [-1, 1]) {
        pushGlass(well.x + side * fenceHalfW, ctx.H - smokeH * 0.5, openMidZ, 0.04, smokeH, openLen, 0);
      }
      for (const ez of [openZ0, openZ1]) {
        pushGlass(well.x, ctx.H - smokeH * 0.5, ez, fenceHalfW * 2, smokeH, 0.04, 0);
      }
    }
  }
  if (!Array.isArray(ctx.wellGlassPs) && wellGlassPs.length) {
    addFacilityInstances(g, RBOX(1, 1, 1, 0), concGlassMat, wellGlassPs);
  }
  if (newelPs.length) addFacilityInstances(g, HALF_CYL(0.42, 0.10, 12), escMetal, newelPs);
  if (railCapPs.length) addFacilityInstances(g, RBOX(0.12, 0.06, 0.46, 0.02, 1), escMetal, railCapPs);
}

function buildOverheadSignBox(g, pbox, pplane, opts) {
  const { x, y, z, w, h, ry = 0, texA, texB, ceilY, matCache } = opts;
  const getMat = tex => {
    if (matCache && matCache.has(tex)) return matCache.get(tex);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.46 });
    if (matCache) matCache.set(tex, m);
    return m;
  };
  const matA = getMat(texA);
  const matB = texB ? getMat(texB) : matA;
  const box = pbox(g, w + 0.12, h + 0.10, 0.14, MAT.darkMetal, x, y, z);
  box.rotation.y = ry;
  const c = Math.cos(ry), s = Math.sin(ry);
  const off = 0.076;
  pplane(g, w, h, matA, x + s * off, y, z + c * off, ry);
  pplane(g, w, h, matB, x - s * off, y, z - c * off, ry + Math.PI);
  if (Number.isFinite(ceilY) && ceilY > y + h * 0.5) {
    const rodH = ceilY - (y + h * 0.5);
    for (const dx of [-w * 0.36, w * 0.36]) {
      pbox(g, 0.045, rodH, 0.045, MAT.darkMetal, x + c * dx, y + h * 0.5 + rodH * 0.5, z - s * dx);
    }
  }
}

function buildConcourseShellAndZoning(ctx, layout) {
  const { g, st, line, route, p2, wallMat, lmTheme, themeAccentMat, addFacilityInstances, pbox, pmesh, pplane } = ctx;
  const mats = concSharedMats(line);
  const SIDE = layout.SIDE;
  const floorH = layout.hallFloorY;
  const ceilH = layout.ceilH;
  const hallW = SIDE * 2 + 0.4;
  const occlNodes = [];

  // 1. 仅对高架桥下二层站厅新建架空结构壳体（地下站厅楼板与围墙在 42_stations.js 主分支按精确开洞铺设）
  if (layout.mode === 'elevated_under_hall') {
    const slabY = layout.hallSlabY;
    // 桥下二层站厅地板（完全走 p2.captureSurface('floor', ...)）
    p2.captureSurface('floor', pbox(g, hallW, 0.14, 108.0, MAT.platform, 0, slabY, 0), [hallW, 0.14, 108.0]);
    // 顶板（y = floorH + ceilH ≈ -2.05 m）：严格按梯井与中央电梯投影开洞
    const elCeilHoles = layout.wells.map(w => ({ x0: w.x0, x1: w.x1, z0: w.zOpenMin, z1: w.zOpenMax }));
    if (!layout.outerPlat) elCeilHoles.push({ x0: -1.4, x1: 1.4, z0: -1.4, z1: 1.4 });
    concEmitSlabWithHoles(
      { xMin: -hallW * 0.5, xMax: hallW * 0.5, zMin: -54.0, zMax: 54.0 },
      elCeilHoles,
      (x0, x1, z0, z1) => {
        pbox(g, x1 - x0, 0.18, z1 - z0, MAT.ceiling, (x0 + x1) * 0.5, floorH + ceilH + 0.08, (z0 + z1) * 0.5);
      }
    );
    // 左右落地玻璃幕墙（东侧留出 8 m 亭连廊口与 48.5 m 出入口洞口）+ 南北端玻璃幕墙
    const eastSegs = layout.outerPlat
      ? [[-54, 46.5], [50.5, 54]]
      : [[-54, 6.2], [9.8, 46.5], [50.5, 54]];
    const curtainGlassPs = [];
    for (const side of [-1, 1]) {
      const wx = side * (SIDE + 0.16);
      const segList = side < 0 ? [[-54, 54]] : eastSegs;
      for (const [za, zb] of segList) {
        const sLen = zb - za, sMid = (za + zb) * 0.5;
        pbox(g, 0.22, 0.65, sLen, MAT.concrete, wx, floorH + 0.32, sMid);
        curtainGlassPs.push({ x: wx, y: floorH + 0.65 + (ceilH - 0.72) * 0.5, z: sMid, scaleX: 0.08, scaleY: ceilH - 0.72, scaleZ: sLen });
      }
      pbox(g, 0.18, 0.16, 108.0, mats.lineBand, side * (SIDE + 0.24), floorH + ceilH - 0.06, 0);
      pbox(g, hallW, 0.65, 0.22, MAT.concrete, 0, floorH + 0.32, side * 53.9);
      curtainGlassPs.push({ x: 0, y: floorH + 0.65 + (ceilH - 0.72) * 0.5, z: side * 53.9, scaleX: hallW, scaleY: ceilH - 0.72, scaleZ: 0.08 });
    }
    if (curtainGlassPs.length) {
      addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.concourseGlass || MAT.pavilionGlass || MAT.psdGlass, curtainGlassPs);
    }
    // 门式承重框架柱（直落地面 gy = -st.y，替代跳过的桥墩）
    const groundY = -st.y;
    const colH = floorH + ceilH - groundY;
    const pierPs = [];
    for (const pz of [-42, -24, 0, 24, 42]) {
      for (const px of [-3.4, 3.4]) {
        pierPs.push({ x: px, y: groundY + colH * 0.5, z: pz });
      }
      // 顶横梁托起上方高架箱梁底面 (-1.55 m)
      pbox(g, 8.8, 0.52, 0.90, MAT.concrete, 0, floorH + ceilH + 0.26, pz);
    }
    addFacilityInstances(g, CYL(0.38, colH, 14), MAT.concrete, pierPs);
    // 桥下站厅吊顶格栅灯带
    const elLights = [];
    for (let z = -48; z <= 48; z += 6) {
      for (const sx of [-4.5, 4.5]) elLights.push({ x: sx, y: floorH + ceilH - 0.04, z, scaleX: 0.42, scaleY: 0.04, scaleZ: 2.8 });
    }
    addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.stripCool, elLights);
  }

  if (layout.concourseKind !== 'hall') {
    // 地面/下沉天桥站厅补加申通导向灯箱
    const dirA = route.stations[0] ? route.stations[0].zh : '';
    const dirB = route.stations[route.stations.length - 1] ? route.stations[route.stations.length - 1].zh : '';
    buildOverheadSignBox(g, pbox, pplane, {
      x: 0, y: floorH + 2.45, z: 46.8, w: 3.4, h: 0.68, ceilY: floorH + 3.2,
      texA: texShmetroConcourseOverhead('platform', { line, dirA, dirB }),
      texB: texShmetroConcourseOverhead('entry', { line })
    });
    return { serviceCenters: [], concourseTransfers: [], occlNodes };
  }

  // 2. 花岗岩深灰波打线 + 连续黄色盲道（出入口/TVM -> 宽道闸机 -> 无障碍直梯）
  const trimPs = [];
  for (const sx of [-SIDE + 0.85, SIDE - 0.85]) trimPs.push({ x: sx, y: floorH + 0.004, z: 0, scaleX: 0.24, scaleY: 0.008, scaleZ: 105 });
  for (const gz of [-47, 47]) trimPs.push({ x: 0, y: floorH + 0.004, z: gz, scaleX: hallW - 2.0, scaleY: 0.008, scaleZ: 0.22 });
  occlNodes.push(addFacilityInstances(g, RBOX(1, 1, 1, 0), mats.borderStone, trimPs));

  const tacPs = [];
  // 南北端连贯盲道（从 TVM/安检口引向 0.90m 宽通道 x = -3.63）
  for (const dir of [-1, 1]) {
    tacPs.push({ x: -3.63, y: floorH + 0.006, z: dir * 48.0, scaleX: 0.38, scaleY: 0.010, scaleZ: 8.2 });
    tacPs.push({ x: -1.82, y: floorH + 0.006, z: dir * 43.2, scaleX: 3.64, scaleY: 0.010, scaleZ: 0.38 });
    tacPs.push({ x: 0, y: floorH + 0.006, z: dir * 34.4, scaleX: 0.38, scaleY: 0.010, scaleZ: 2.2 });
  }
  if (!layout.outerPlat) {
    tacPs.push({ x: -1.8, y: floorH + 0.006, z: 2.05, scaleX: 3.6, scaleY: 0.010, scaleZ: 0.38 });
    tacPs.push({ x: -3.63, y: floorH + 0.006, z: 18.0, scaleX: 0.38, scaleY: 0.010, scaleZ: 32.0 });
  }
  occlNodes.push(addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.tactile, tacPs));

  // 3. 付费区 / 非付费区不锈钢玻璃围合护栏（严格避让 0.90m 宽闸机通道与 P3 东墙设施 > 0.65m）
  const fenceGlassPs = [], fencePostPs = [], fenceRailPs = [], fenceDecalPs = [];
  const addFenceSeg = (x0, z0, x1, z1, withDecal = false) => {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
    if (L < 0.25) return;
    const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5, ry = Math.atan2(dx, dz);
    fenceGlassPs.push({ x: cx, y: floorH + 0.55, z: cz, scaleX: 0.05, scaleY: 1.02, scaleZ: L, rotationY: ry });
    fenceRailPs.push({ x: cx, y: floorH + 1.10, z: cz, scaleX: 0.09, scaleY: 0.07, scaleZ: L + 0.08, rotationY: ry });
    if (withDecal && L >= 2.2) {
      fenceDecalPs.push({ x: cx, y: floorH + 0.55, z: cz, scaleX: 0.06, scaleY: 0.12, scaleZ: L * 0.85, rotationY: ry });
    }
    const nPosts = Math.max(2, Math.round(L / 2.2) + 1);
    for (let i = 0; i < nPosts; i++) {
      const k = i / (nPosts - 1);
      fencePostPs.push({ x: x0 + dx * k, y: floorH + 0.57, z: z0 + dz * k });
    }
  };
  const registerSolid = (x0, x1, z0, z1, tag) => {
    ctx.nav.solids.push({ x0, x1, z0, z1, y: layout.hallSlabY, tag });
  };

  if (!layout.outerPlat) {
    // 岛式：西侧保留非付费区连通廊，东侧在 x = 7.10 隔离（留 1.105 m > 0.65 m 给 P3 右墙设施），只建一次
    addFenceSeg(-7.60, -47, -7.60, 47, true);
    registerSolid(-7.67, -7.53, -47, 47, 'paid_fence');
    addFenceSeg(7.10, -47, 7.10, 47, true);
    registerSolid(7.03, 7.17, -47, 47, 'paid_fence');
  }
  const hallXMin = layout.areas[0] ? layout.areas[0].xMin : -(SIDE - 0.4);
  for (const gz of [-47, 47]) {
    if (layout.outerPlat) {
      // 侧式/双岛：南北闸机线全宽隔离（hallXMin .. -7.58 与 -2.92 .. +4.00 与 +7.10 .. SIDE-0.4）
      addFenceSeg(hallXMin, gz, -7.58, gz, true);
      registerSolid(hallXMin, -7.58, gz - 0.10, gz + 0.10, 'paid_fence');
    }
    // 闸机右柜(-3.05 + 0.13 = -2.92)到客服中心左缘(5.55 - 1.55 = 4.00)
    addFenceSeg(-2.92, gz, 4.00, gz, true);
    registerSolid(-2.92, 4.00, gz - 0.10, gz + 0.10, 'paid_fence');
    // 客服中心右缘(5.55 + 1.55 = 7.10)到东侧边界
    if (layout.outerPlat) {
      addFenceSeg(7.10, gz, SIDE - 0.4, gz, true);
      registerSolid(7.10, SIDE - 0.4, gz - 0.10, gz + 0.10, 'paid_fence');
    }
  }
  occlNodes.push(
    addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.concourseGlass || MAT.psdGlass, fenceGlassPs),
    addFacilityInstances(g, CYL(0.032, 1.14, 10), MAT.metal, fencePostPs),
    addFacilityInstances(g, RBOX(1, 1, 1, 0), MAT.metal, fenceRailPs),
    addFacilityInstances(g, RBOX(1, 1, 1, 0), mats.fenceSign, fenceDecalPs)
  );

  // 4. 梯井碰撞登记（只封两侧与背面，敞开站厅侧梯口以便真实步行进出）+ 电梯井防穿模
  for (const w of layout.wells) {
    const hw = (w.halfW || 1.62) + 0.08;
    const fz0 = layout.mode === 'underground_hall' ? w.zOpenMin : Math.min(w.zConc, w.zConc + w.dir * 4.8);
    const fz1 = layout.mode === 'underground_hall' ? w.zOpenMax : Math.max(w.zConc, w.zConc + w.dir * 4.8);
    const backZ = w.zConc > (fz0 + fz1) * 0.5 ? fz0 : fz1;
    for (const side of [-1, 1]) {
      registerSolid(w.x + side * hw - 0.06, w.x + side * hw + 0.06, fz0, fz1, 'well_rail');
    }
    registerSolid(w.x - hw, w.x + hw, backZ - 0.08, backZ + 0.08, 'well_rail');
  }
  if (!layout.outerPlat) {
    registerSolid(-1.55, 1.55, -1.55, 1.55, 'lift_shaft');
  }

  // 5. 骑跨式弧形服务中心实体增强 & 交互锚点（x = 5.55, z = ±47）
  const serviceCenters = [];
  for (const gz of [-47, 47]) {
    registerSolid(3.98, 7.12, gz - 0.72, gz + 0.72, 'service_center');
    // 弧形半圆端头罩 + 双屏工作台（外包半圆弧罩，去掉与正面平玻璃重叠的内侧半圈）
    for (const sx of [-1.52, 1.52]) {
      pmesh(g, CYL(0.68, 0.94, 16), MAT.white, 5.55 + sx, floorH + 0.47, gz);
      pmesh(g, CYL(0.72, 0.09, 16), MAT.metal, 5.55 + sx, floorH + 0.97, gz);
      pmesh(g, ARC_GLASS(0.68, 0.78, sx < 0 ? Math.PI : 0, Math.PI, 12), MAT.concourseGlass || MAT.pavilionGlass || MAT.psdGlass, 5.55 + sx, floorH + 1.40, gz);
    }
    pbox(g, 1.2, 0.38, 0.22, MAT.darkMetal, 5.55, floorH + 1.18, gz);
    serviceCenters.push({ x: 5.55, y: layout.hallSlabY, z: gz, label: '客服中心（票务/月票办理）' });
  }

  // 6. 安检岛增强（与 P3 security_machine z = ±28.5 协同：金属探测安检门拱架 + 导流铁马 + 禁带品目录）
  const secX = SIDE - 0.4 - 0.70;
  for (const dir of [-1, 1]) {
    const sz = dir * 28.5;
    // 探测安检门拱架位于机器入口前方（朝出入口侧偏移 1.7 m，跨度 0.96 m）
    const archZ = sz + dir * 1.75;
    for (const sx of [-0.46, 0.46]) pbox(g, 0.10, 2.15, 0.34, MAT.darkMetal, secX + sx, floorH + 1.075, archZ);
    pbox(g, 1.04, 0.20, 0.36, MAT.darkMetal, secX, floorH + 2.18, archZ);
    pbox(g, 0.88, 0.06, 0.38, MAT.strip, secX, floorH + 2.18, archZ);
    // 墙面《禁止携带物品目录》指引牌
    pbox(g, 0.05, 1.28, 0.96, MAT.darkMetal, SIDE + 0.04, floorH + 1.55, sz);
    pplane(g, 0.90, 1.20, mats.secBoard, SIDE + 0.01, floorH + 1.55, sz, -Math.PI / 2);
  }

  // 7. 嵌入式 TVM 售票墙背板灯眉 + 上海全网线路票价图 + 首末班车时刻牌
  const opRows = extractStationTimetableRows(line, st, route);
  const ttTex = texStationTimetableBoard(line, st, opRows);
  const ttMat = new THREE.MeshStandardMaterial({ map: ttTex, roughness: 0.4, emissive: 0xffffff, emissiveMap: ttTex, emissiveIntensity: 0.36 });
  for (const dir of [-1, 1]) {
    // 南北端 TVM 售票岛背墙灯眉与全网图
    const bankCenter = layout.outerPlat ? 0 : -6.5;
    pbox(g, 2.95, 2.25, 0.14, MAT.metal, bankCenter, floorH + 1.125, dir * 53.78);
    pbox(g, 2.95, 0.32, 0.18, mats.lineBand, bankCenter, floorH + 2.32, dir * 53.76);
    pbox(g, 2.40, 1.55, 0.08, MAT.darkMetal, 0, floorH + 1.55, dir * 53.74);
    pplane(g, 2.26, 1.44, mats.netMap, 0, floorH + 1.55, dir * 53.68, dir > 0 ? Math.PI : 0);
    // 邻近闸机的中柱面首末班车牌
    pbox(g, 0.06, 1.38, 1.18, MAT.darkMetal, -3.1 + 0.30, floorH + 1.52, dir * 36.0);
    pplane(g, 1.10, 1.30, ttMat, -3.1 + 0.34, floorH + 1.52, dir * 36.0, Math.PI / 2);
  }
  if (!layout.outerPlat) {
    for (const dir of [-1, 1]) {
      pbox(g, 0.12, 2.25, 5.8, MAT.metal, -SIDE + 0.12, floorH + 1.125, dir * 33.2);
      pbox(g, 0.16, 0.30, 5.8, mats.lineBand, -SIDE + 0.14, floorH + 2.32, dir * 33.2);
    }
  }

  // 8. 申通标准三级吊挂导视灯箱（进站非付费区 + 站台梯口 + 出站黄框数字牌）
  const dirA = route && route.stations && route.stations[0] ? route.stations[0].zh : '';
  const dirB = route && route.stations && route.stations.length ? route.stations[route.stations.length - 1].zh : '';
  const entryTex = texShmetroConcourseOverhead('entry', { line });
  const platTex = texShmetroConcourseOverhead('platform', { line, dirA, dirB });
  const exitTex = texShmetroConcourseOverhead('exit', { line, exits: layout.exits });
  const overheadY = floorH + Math.min(2.85, ceilH - 0.52);
  const ceilTopY = floorH + ceilH;
  const signMatCache = new Map();
  for (const dir of [-1, 1]) {
    // 非付费区主吊牌（z = ±50.4，朝外看进站，朝内看出站）
    buildOverheadSignBox(g, pbox, pplane, {
      x: -3.6, y: overheadY, z: dir * 50.4, w: 3.4, h: 0.72, ceilY: ceilTopY,
      texA: dir > 0 ? exitTex : entryTex,
      texB: dir > 0 ? entryTex : exitTex,
      matCache: signMatCache
    });
    // 付费区梯口吊牌（z = ±34.6）
    buildOverheadSignBox(g, pbox, pplane, {
      x: 0, y: overheadY, z: dir * 34.6, w: 3.4, h: 0.72, ceilY: ceilTopY,
      texA: dir > 0 ? platTex : exitTex,
      texB: dir > 0 ? exitTex : platTex,
      matCache: signMatCache
    });
  }

  // 9. 1–4 号出入口门厅与真实路名灯箱 + 西侧非付费区便利店/自助机商业立面
  for (const ex of layout.exits) {
    const px = ex.xSign * (SIDE + 0.06);
    const portalTex = texShmetroConcourseOverhead('portal', { line, num: ex.num, label: ex.label });
    const portalMat = new THREE.MeshStandardMaterial({ map: portalTex, roughness: 0.36, emissive: 0xffffff, emissiveMap: portalTex, emissiveIntensity: 0.50 });
    const ry = ex.xSign > 0 ? -Math.PI / 2 : Math.PI / 2;
    pbox(g, 0.24, 2.75, 3.8, MAT.darkMetal, px, floorH + 1.38, ex.z);
    pbox(g, 0.14, 0.76, 3.6, MAT.darkMetal, px - ex.xSign * 0.10, floorH + 2.86, ex.z);
    pplane(g, 3.4, 0.68, portalMat, px - ex.xSign * 0.18, floorH + 2.86, ex.z, ry);
    // 暗色通道纵深框（3 号口在地下站直接连通地面下沉楼梯）
    pbox(g, 0.08, 2.45, 3.3, MAT.concreteDark, px + ex.xSign * 0.06, floorH + 1.24, ex.z);
  }
  if (!layout.outerPlat) {
    // 西侧非付费区走廊（x = -SIDE）嵌入 24H 便利店与自助机橱窗
    for (const [idx, sz] of [-14, 14].entries()) {
      pbox(g, 0.14, 2.55, 5.2, MAT.darkMetal, -SIDE - 0.02, floorH + 1.28, sz);
      pplane(g, 4.9, 2.35, idx === 0 ? mats.shopA : mats.shopB, -SIDE + 0.06, floorH + 1.28, sz, Math.PI / 2);
    }
  }

  // 10. 站厅付费区换乘口（仅换乘站）：+X 侧内壁中段设线路色换乘门洞
  const concourseTransfers = [];
  if (st && Array.isArray(st.tr) && st.tr.length) {
    const trLineName = st.tr[0];
    const trCol = typeof trColorOf === 'function' ? trColorOf(trLineName) : line.color;
    const trMat = sharedMat(`conc_tr_arch_${trCol}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(trCol), roughness: 0.4, metalness: 0.16,
      emissive: new THREE.Color(trCol), emissiveIntensity: 0.28
    }));
    const tx = layout.outerPlat ? (SIDE - 0.12) : 6.92;
    pbox(g, 0.18, 2.65, 3.2, trMat, tx, floorH + 1.32, 0);
    pbox(g, 0.22, 2.25, 2.5, MAT.concreteDark, tx + 0.05, floorH + 1.12, 0);
    const signTex = texShmetroConcourseOverhead('entry', { line: { badge: trLineName.replace(/号线|线/, ''), name: `${trLineName} 换乘`, color: trCol } });
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.36, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.45 });
    pplane(g, 2.8, 0.56, signMat, tx - 0.11, floorH + 2.65, 0, -Math.PI / 2);
    concourseTransfers.push({ x: tx - 0.85, y: layout.hallSlabY, z: 0, line: trLineName, label: `换乘 ${trLineName}` });
  }

  // 11. 12 座地标主题在站厅的延续（石库门壁柱 / 藻井 / 蝶形柱冠等）
  if (lmTheme && themeAccentMat) {
    const accentPs = [];
    for (const cz of [-36, -18, 0, 18, 36]) {
      for (const cx of [-3.1, 3.1]) accentPs.push({ x: cx, y: floorH + ceilH - 0.16, z: cz, scaleX: 1.4, scaleY: 0.18, scaleZ: 1.4 });
    }
    occlNodes.push(addFacilityInstances(g, RBOX(1, 1, 1, 0.02, 1), themeAccentMat, accentPs));
  }

  return { serviceCenters, concourseTransfers, occlNodes };
}

/* ---------------- 4. 动态闸机翼门控制器 + 共享扶梯动画驱动 ---------------- */
function createConcourseGateController(group, layout) {
  if (!layout || layout.concourseKind !== 'hall' || !layout.gateLines || !layout.gateLines.length) return null;
  const wingGeo = RBOX(0.42, 0.78, 0.04, 0.015, 1);
  const ledGeo = RBOX(0.10, 0.024, 0.045, 0.01, 1);
  const narrowMat = sharedMat('conc_gate_wing_narrow', () => new THREE.MeshStandardMaterial({
    color: 0x10b981, roughness: 0.22, metalness: 0.1, transparent: true, opacity: 0.58,
    emissive: 0x065f46, emissiveIntensity: 0.34
  }));
  const wideMat = sharedMat('conc_gate_wing_wide', () => new THREE.MeshStandardMaterial({
    color: 0x10b981, roughness: 0.22, metalness: 0.1, transparent: true, opacity: 0.58,
    emissive: 0x065f46, emissiveIntensity: 0.34
  }));
  const narrowCabinetXs = [-7.45, -6.64, -5.83, -5.02, -4.21];
  const narrowWings = new THREE.InstancedMesh(wingGeo, narrowMat, narrowCabinetXs.length * 2 * layout.gateLines.length);
  narrowWings.userData.noMerge = true;
  narrowWings.frustumCulled = false;
  const dummy = new THREE.Object3D();
  group.add(narrowWings);

  // 0.90 m 宽通道左右翼门合批实例化（受模拟时钟控制实时开合）
  const wideWings = new THREE.InstancedMesh(wingGeo, wideMat, layout.gateLines.length * 2);
  wideWings.userData.noMerge = true;
  wideWings.frustumCulled = false;
  group.add(wideWings);
  const occlNodes = [narrowWings, wideWings];
  const banks = new Map();
  let ni = 0;
  let wi = 0;
  for (const gl of layout.gateLines) {
    const ledBank = new THREE.Group();
    ledBank.userData.noMerge = true;
    group.add(ledBank);
    occlNodes.push(ledBank);
    const lanes = [];
    for (let k = 0; k < 4; k++) {
      const cx = (narrowCabinetXs[k] + narrowCabinetXs[k + 1]) * 0.5;
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x16a34a, roughness: 0.35, metalness: 0.1,
        emissive: new THREE.Color(0x16a34a), emissiveIntensity: 0.65
      });
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.userData.noMerge = true;
      led.position.set(cx, gl.floorY + 1.055, gl.z);
      ledBank.add(led);
      lanes.push({
        gl,
        cx,
        isWide: false,
        leftIdx: ni++,
        rightIdx: ni++,
        ledMat,
        openT: 1,
        holdT: 0,
        denyT: 0,
        lastOpen: -1
      });
    }
    // 第 5 槽保留占位同步计数
    for (let side of [-1, 1]) {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(0, -80, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      narrowWings.setMatrixAt(ni++, dummy.matrix);
    }
    const wideLedMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a, roughness: 0.35, metalness: 0.1,
      emissive: new THREE.Color(0x16a34a), emissiveIntensity: 0.65
    });
    const wideLed = new THREE.Mesh(ledGeo, wideLedMat);
    wideLed.userData.noMerge = true;
    wideLed.position.set(gl.wideX, gl.floorY + 1.055, gl.z);
    ledBank.add(wideLed);
    lanes.push({
      gl,
      cx: gl.wideX,
      isWide: true,
      leftIdx: wi++,
      rightIdx: wi++,
      ledMat: wideLedMat,
      openT: 1,
      holdT: 0,
      denyT: 0,
      lastOpen: -1
    });
    banks.set(gl.id, { gl, lanes });
  }

  function applyLanePose(lane, t) {
    if (Math.abs(t - lane.lastOpen) < 1e-4) return false;
    lane.lastOpen = t;
    const gl = lane.gl;
    dummy.rotation.set(0, 0, 0);
    if (lane.isWide) {
      // t=0 闭合遮挡 0.90m 通道；t=1 完全缩入两侧机柜
      const s = Math.max(0.04, 1 - t * 0.96);
      const off = 0.21 + t * 0.23;
      dummy.scale.set(s, 1, 1);
      dummy.position.set(lane.cx - off, gl.floorY + 0.56, gl.z);
      dummy.updateMatrix();
      wideWings.setMatrixAt(lane.leftIdx, dummy.matrix);
      dummy.position.set(lane.cx + off, gl.floorY + 0.56, gl.z);
      dummy.updateMatrix();
      wideWings.setMatrixAt(lane.rightIdx, dummy.matrix);
    } else {
      // 0.55m 标准通道翼门：t=0 闭合；t=1 缩入相邻机柜
      const s = Math.max(0.04, 0.56 * (1 - t * 0.93));
      const off = 0.125 + t * 0.14;
      dummy.scale.set(s, 1, 1);
      dummy.position.set(lane.cx - off, gl.floorY + 0.56, gl.z);
      dummy.updateMatrix();
      narrowWings.setMatrixAt(lane.leftIdx, dummy.matrix);
      dummy.position.set(lane.cx + off, gl.floorY + 0.56, gl.z);
      dummy.updateMatrix();
      narrowWings.setMatrixAt(lane.rightIdx, dummy.matrix);
    }
    return true;
  }

  for (const b of banks.values()) {
    for (const lane of b.lanes) applyLanePose(lane, 1);
  }
  narrowWings.instanceMatrix.needsUpdate = true;
  wideWings.instanceMatrix.needsUpdate = true;

  function pickLane(b, x) {
    let best = null, bd = Infinity;
    for (const lane of b.lanes) {
      const d = Math.abs(lane.cx - x);
      if (d < bd) { bd = d; best = lane; }
    }
    return { lane: best, dist: bd };
  }

  return {
    _occlNodes: occlNodes,
    trigger(id, state = 'ok', x) {
      const b = banks.get(id);
      if (!b) return;
      const targets = Number.isFinite(x) ? [pickLane(b, x).lane].filter(Boolean) : b.lanes;
      for (const lane of targets) {
        if (state === 'deny') {
          lane.denyT = 1.6;
          lane.holdT = 0;
        } else {
          lane.holdT = 2.6;
          lane.denyT = 0;
        }
      }
    },
    approach(id, x) {
      const b = banks.get(id);
      if (!b || !Number.isFinite(x)) return;
      const picked = pickLane(b, x);
      if (picked.lane && picked.dist <= 0.45 && picked.lane.denyT <= 0) {
        picked.lane.holdT = Math.max(picked.lane.holdT, 0.45);
      }
    },
    update(dt, paused = false) {
      let dirtyNarrow = false;
      let dirtyWide = false;
      for (const b of banks.values()) {
        for (const lane of b.lanes) {
          if (paused) {
            lane.openT = 1;
            lane.ledMat.color.setHex(0x16a34a);
            lane.ledMat.emissive.setHex(0x16a34a);
            if (applyLanePose(lane, 1)) {
              if (lane.isWide) dirtyWide = true; else dirtyNarrow = true;
            }
            continue;
          }
          if (lane.denyT > 0) lane.denyT = Math.max(0, lane.denyT - dt);
          if (lane.holdT > 0) lane.holdT = Math.max(0, lane.holdT - dt);
          const target = lane.holdT > 0 ? 1 : 0;
          if (lane.openT < target) lane.openT = Math.min(1, lane.openT + dt / 0.24);
          else if (lane.openT > target) lane.openT = Math.max(0, lane.openT - dt / 0.32);
          const ledHex = lane.denyT > 0 ? 0xef4444 : lane.holdT > 0 ? 0x22c55e : 0x38bdf8;
          lane.ledMat.color.setHex(ledHex);
          lane.ledMat.emissive.setHex(ledHex);
          if (applyLanePose(lane, lane.openT)) {
            if (lane.isWide) dirtyWide = true; else dirtyNarrow = true;
          }
        }
      }
      if (dirtyNarrow) narrowWings.instanceMatrix.needsUpdate = true;
      if (dirtyWide) wideWings.instanceMatrix.needsUpdate = true;
    }
  };
}

function tickConcourseAnimations(dt, stationObjs, paused = false) {
  if (!paused && dt > 0 && typeof MAT !== 'undefined' && MAT && MAT._sub) {
    const upMat = MAT._sub.get('conc_esc_treads_up');
    const dnMat = MAT._sub.get('conc_esc_treads_dn');
    if (upMat && upMat.map) upMat.map.offset.y = (upMat.map.offset.y - dt * 0.48) % 1;
    if (dnMat && dnMat.map) dnMat.map.offset.y = (dnMat.map.offset.y + dt * 0.48) % 1;
  }
  if (!Array.isArray(stationObjs)) return;
  for (let i = 0; i < stationObjs.length; i++) {
    const so = stationObjs[i];
    if (so && so.group && so.group.visible && so.concourseGates) {
      so.concourseGates.update(dt, paused);
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    concourseExitNamesFor,
    resolveStationConcourseLayout,
    evaluateConcourseZone,
    stepRampMovement,
    evaluateGateCrossing,
    extractStationTimetableRows,
    concEmitSlabWithHoles,
    concSharedMats,
    buildRealEscalatorStairGroup,
    buildConcourseShellAndZoning,
    createConcourseGateController,
    tickConcourseAnimations
  };
}

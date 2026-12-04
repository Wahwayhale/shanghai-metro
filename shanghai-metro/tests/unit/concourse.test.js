/* ------------------------------------------------------------------
   站厅空间规划、垂直坡道步进、闸机检票闭环与时刻表提取单测（41_concourse.js）
   ------------------------------------------------------------------ */
const path = require('path');
const fs = require('fs');
const concourse = require(path.join(__dirname, '..', '..', 'parts', '41_concourse.js'));

const {
  concourseExitNamesFor,
  resolveStationConcourseLayout,
  evaluateConcourseZone,
  stepRampMovement,
  evaluateGateCrossing,
  extractStationTimetableRows
} = concourse;

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

/* ========== 1. 全站型布局解析（地下标准 / 地下单拱 / 高架岛式 / 高架侧式 / 地面露天） ========== */
{
  const ugIsland = resolveStationConcourseLayout({
    st: { zh: '人民广场', y: -12, topology: 'island', elevType: 'underground', near: '南京路/西藏路' },
    tpl: { id: 'underground_colonnade' },
    pt: 1.06, H: 7.4, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });
  ok('地下标准岛式识别为 underground_hall', ugIsland.mode === 'underground_hall' && ugIsland.concourseKind === 'hall', ugIsland);
  ok('地下标准岛式楼板 H+0.65 且开2组三联扶梯井', ugIsland.hallSlabY === 8.05 && ugIsland.wells.length === 2 && ugIsland.wells.every(w => w.triple), ugIsland.wells);
  ok('地下标准岛式配置6条坡道、2道闸机线与付费区', ugIsland.ramps.length === 6 && ugIsland.gateLines.length === 2 && !!ugIsland.paidZone, ugIsland.ramps.length);
  ok('地下站配置1–4号真实路名出入口', ugIsland.exits.length === 4 && ugIsland.exits[0].num === '1' && ugIsland.exits[2].num === '3', ugIsland.exits);

  const ugVault = resolveStationConcourseLayout({
    st: { zh: '徐家汇', y: -18, topology: 'island', elevType: 'underground' },
    tpl: { id: 'underground_vault' },
    pt: 1.06, H: 8.2, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });
  ok('深埋单拱站楼板标高避让拱顶(H+1.50)', ugVault.mode === 'underground_hall' && Math.abs(ugVault.hallSlabY - 9.70) < 1e-6, ugVault.hallSlabY);

  const elIsland = resolveStationConcourseLayout({
    st: { zh: '虹口足球场', y: 10.8, topology: 'island', elevType: 'elevated' },
    tpl: { id: 'elevated_canopy' },
    pt: 1.06, H: 5.8, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });
  ok('高架岛式(y>=8)升级为桥下二层真站厅 elevated_under_hall', elIsland.mode === 'elevated_under_hall' && elIsland.concourseKind === 'hall' && elIsland.isElevatedHall, elIsland);
  ok('高架桥下站厅楼板与顶板严格位于轨道梁下方(y=-5.60..-2.05)', elIsland.hallSlabY === -5.60 && (elIsland.hallFloorY + elIsland.ceilH) < -1.8, elIsland);
  ok('高架站梯井围栏对应站台层开洞 z=[40.2, 49.5]', elIsland.wells[1].upperFence && elIsland.wells[1].upperFence.z0 === 40.2, elIsland.wells[1]);

  const elSide = resolveStationConcourseLayout({
    st: { zh: '莘庄', y: 10.0, topology: 'side', elevType: 'elevated' },
    tpl: { id: 'elevated_canopy' },
    pt: 1.06, H: 5.8, SIDE: 11.7, outerPlat: true, isSide: true, outerCx: 9.32, platHalf: 70
  });
  ok('高架侧式生成4口双侧楼梯井连向桥下全宽站厅', elSide.mode === 'elevated_under_hall' && elSide.wells.length === 4 && elSide.paidZone.westCorridor === false, elSide.wells.length);

  const openCut = resolveStationConcourseLayout({
    st: { zh: '上海赛车场', y: -2.8, topology: 'side', elevType: 'at_grade' },
    tpl: { id: 'open_cut_sunken' },
    pt: 1.06, H: 5.4, SIDE: 11.7, outerPlat: true, isSide: true, outerCx: 9.32, platHalf: 70
  });
  ok('下沉露天切土站识别为 overhead_bridge 且无悬空孔栏', openCut.mode === 'overhead_bridge' && openCut.concourseKind === 'bridge' && openCut.wells.every(w => w.upperFence === null), openCut);

  for (const [sideW, topo] of [[9.9, 'island'], [11.7, 'side'], [15.6, 'double_island']]) {
    const lay = resolveStationConcourseLayout({
      st: { zh: '网格校验', y: -12, topology: topo, elevType: 'underground' },
      tpl: { id: 'underground_colonnade' },
      pt: 1.06, H: 7.4, SIDE: sideW, outerPlat: topo !== 'island', isSide: topo === 'side', isDoubleIsland: topo === 'double_island', outerCx: 9.32, platHalf: 70
    });
    const xMin = lay.areas[0] && lay.areas[0].xMin;
    const gridSteps = (-3.63 - xMin) / 0.30;
    ok(
      `SIDE=${sideW} 站厅 xMin 与 0.90m 宽道闸机中心(-3.63)按 0.30m 网格对齐`,
      xMin > -sideW + 0.16 && xMin <= -sideW + 0.30 && Math.abs(gridSteps - Math.round(gridSteps)) < 1e-6,
      { sideW, xMin, gridSteps }
    );
  }
}

/* ========== 2. 付费区判定、垂直坡道连续步进与闸机检票状态机 ========== */
{
  const layout = resolveStationConcourseLayout({
    st: { zh: '人民广场', y: -12, topology: 'island', elevType: 'underground' },
    tpl: { id: 'underground_colonnade' },
    pt: 1.06, H: 7.4, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });

  ok('站厅中央阶梯间属付费区 paid', evaluateConcourseZone(layout, 0, 0) === 'paid');
  ok('南侧进站非付费区属 unpaid', evaluateConcourseZone(layout, -3.63, 50.0) === 'unpaid');
  ok('西侧便利店走廊属 unpaid', evaluateConcourseZone(layout, -8.4, 0) === 'unpaid');
  ok('东侧内壁属 paid 内部', evaluateConcourseZone(layout, 6.2, 20) === 'paid');

  // 自动扶梯连续上升测试
  const upRamp = layout.ramps.find(r => r.id === 'esc_up_1');
  let cur = { x: -0.98, y: 1.06 + 1.7, z: 49.0 };
  for (let i = 0; i < 40; i++) {
    const nxt = stepRampMovement(cur, upRamp, 0.5, { dx: 0, dz: -0.25 });
    cur = nxt;
    if (nxt.exited) break;
  }
  ok('乘坐上行扶梯连续抬升并平滑退出到 concourse', cur.exited === true && cur.level === 'concourse' && cur.y > layout.hallFloorY + 1.5, cur);

  // 高架南侧楼梯(dz>0)朝站台走下：检查不会反相跌穿
  const elLayout = resolveStationConcourseLayout({
    st: { zh: '宝山路', y: 10.0, topology: 'island', elevType: 'elevated' },
    tpl: { id: 'elevated_canopy' },
    pt: 1.06, H: 5.8, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });
  const elStair = elLayout.ramps.find(r => r.id === 'stair_mid_1');
  const midStep = stepRampMovement({ x: 0, y: 0, z: 42.85 }, elStair, 0, { dx: 0, dz: 0 });
  ok('高架二层至站台步梯中点标高准确插值于两者之间', midStep.level === 'ramp' && midStep.y > elLayout.hallFloorY + 1.7 && midStep.y < 1.06 + 1.7, midStep);

  // 闸机进站拒止 -> 购票通过 -> 同站退闸 -> 异站扣费结算闭环
  const denyFn = () => ({ allowed: false, reason: 'need_ticket', message: '请先购票' });
  const denyRes = evaluateGateCrossing({
    prevZone: 'unpaid', nextZone: 'paid', x: -3.63, z: 46.8,
    gateLines: layout.gateLines, stationZh: '人民广场', line: { id: 1, name: '1号线' },
    canBoardFn: denyFn
  });
  ok('无票跨过南闸机进站触发 enter_deny 且弹回 z > 47', denyRes.action === 'enter_deny' && denyRes.pushZ > 47.0, denyRes);

  const allowRes = evaluateGateCrossing({
    prevZone: 'unpaid', nextZone: 'paid', x: -3.63, z: 46.8,
    gateLines: layout.gateLines, stationZh: '人民广场', line: { id: 1, name: '1号线' },
    canBoardFn: () => ({ allowed: true, payLabel: '单程票' })
  });
  ok('持票跨过闸机触发 enter_ok', allowRes.action === 'enter_ok', allowRes);

  const sameExit = evaluateGateCrossing({
    prevZone: 'paid', nextZone: 'unpaid', x: -3.63, z: 47.2,
    gateLines: layout.gateLines, stationZh: '人民广场',
    fareTrip: { originZh: '人民广场', fromGate: true }
  });
  ok('同站出闸触发 exit_same_station', sameExit.action === 'exit_same_station', sameExit);

  const settleExit = evaluateGateCrossing({
    prevZone: 'paid', nextZone: 'unpaid', x: -3.63, z: 47.2,
    gateLines: layout.gateLines, stationZh: '徐家汇',
    fareTrip: { originZh: '人民广场', fromGate: true }
  });
  ok('异站出闸触发 exit_settle', settleExit.action === 'exit_settle', settleExit);

  const awayGate = evaluateGateCrossing({
    prevZone: 'unpaid', nextZone: 'paid', x: 5.5, z: 47.0,
    gateLines: layout.gateLines, stationZh: '人民广场',
    canBoardFn: denyFn
  });
  ok('非闸机区侧栏不误触发闸机动作', awayGate.action === 'none', awayGate);
}

/* ========== 3. 出入口路名生成与首末班车时刻提取 + 源码仿真时钟约束 ========== */
{
  const exits = concourseExitNamesFor({ zh: '南京西路', near: '吴江路 · 石门一路' });
  ok('真实周边路名拆解为4个出口', exits.length === 4 && /吴江路/.test(exits[0].label) && /无障碍/.test(exits[2].label), exits);

  const tt = extractStationTimetableRows(
    { id: 1, name: '1号线', stations: [{ zh: '莘庄' }, { zh: '人民广场' }, { zh: '富锦路' }] },
    { zh: '人民广场' },
    { stations: [{ zh: '莘庄' }, { zh: '人民广场' }, { zh: '富锦路' }], operating: { first: 5.5 * 3600, last: 22.5 * 3600 } }
  );
  ok('时刻表板提取双方向并带首末班HH:MM格式', tt.length >= 2 && /\d{2}:\d{2}/.test(tt[0].first), tt);

  const crowdSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '44_crowd.js'), 'utf8');
  ok('StationCrowd 严禁依赖墙钟 performance.now，改由仿真时间 _simT += dt 驱动',
    !/performance\.now/.test(crowdSrc) && /this\._simT/.test(crowdSrc),
    'check 44_crowd.js timing'
  );

  const shapesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '31_shapes.js'), 'utf8');
  ok('RBOX(w,h,d,0) 短路为 12 三角 BoxGeometry 避免生成 300 三角退化圆角盒',
    /isFlat[\s\S]*new THREE\.BoxGeometry\(w,\s*h,\s*d\)/.test(shapesSrc),
    'check RBOX r<=1e-4 short-circuit'
  );

  const worldSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '40_world.js'), 'utf8');
  const concSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '41_concourse.js'), 'utf8');
  ok('站厅轻量玻璃材质无 normalMap 且服务台端头仅包外侧半圆(Math.PI)',
    /MAT\.concourseGlass\s*=\s*new THREE\.MeshStandardMaterial/.test(worldSrc)
    && /ARC_GLASS\(0\.68,\s*0\.78,\s*sx < 0 \? Math\.PI : 0,\s*Math\.PI,\s*12\)/.test(concSrc)
    && !/ARC_GLASS\(0\.68,\s*0\.78,\s*0,\s*Math\.PI \* 2/.test(concSrc),
    'check concourseGlass and half ARC_GLASS'
  );

  const headHtml = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '00_head.html'), 'utf8');
  const hudActionRule = (headHtml.match(/\.hud-action\{[^}]+\}/) || [''])[0];
  ok('.hud-action 不开启 backdrop-filter 以免贴近服务台弹出交互提示时卡顿',
    hudActionRule.length > 0 && !/backdrop-filter/.test(hudActionRule),
    hudActionRule
  );
}

/* ========== 4. 导视材质复用、闸机翼门批实例化与地下封闭剔除判定 ========== */
{
  const THREE = require('three');
  const vm = require('vm');
  const coreSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '70_core.js'), 'utf8');
  const evalFn = coreSrc.slice(coreSrc.indexOf('function evaluateSealedUnderground('), coreSrc.indexOf('function isSealedUndergroundObserver('));
  const evalCtx = vm.createContext({});
  vm.runInContext(evalFn + '\nglobalThis.evaluateSealedUnderground = evaluateSealedUnderground;', evalCtx);
  const evalSealed = evalCtx.evaluateSealedUnderground;

  ok('地下站台与地下站厅远离3号口判定为全封闭地下 (sealedUnderground=true)',
    evalSealed({ camY: -13.2, walkActive: true, walkLevel: 'platform', walkLocalX: 0, walkLocalZ: 0, concourseLayout: { underground: true, mode: 'underground_hall', SIDE: 9.9 } }).sealedUnderground === true
    && evalSealed({ camY: -6.2, walkActive: true, walkLevel: 'concourse', walkLocalX: 0, walkLocalZ: 20, concourseLayout: { underground: true, mode: 'underground_hall', SIDE: 9.9 } }).inUndergroundConcourse === true
  );
  ok('地下3号出入口梯口附近 (x>SIDE-3.5, z>43) 保留地上可见不隐藏天空地面',
    evalSealed({ camY: -5.5, walkActive: true, walkLevel: 'concourse', walkLocalX: 8.2, walkLocalZ: 48.0, concourseLayout: { underground: true, mode: 'underground_hall', SIDE: 9.9 } }).sealedUnderground === false
  );
  ok('高架桥下站厅正确识别为 inElevatedUnderHallConcourse 且不误判地下',
    (() => {
      const r = evalSealed({ camY: -3.8, walkActive: true, walkLevel: 'concourse', walkLocalX: 0, walkLocalZ: 10, concourseLayout: { underground: false, mode: 'elevated_under_hall', SIDE: 11.7 } });
      return r.sealedUnderground === false && r.inUndergroundConcourse === false && r.inElevatedUnderHallConcourse === true;
    })()
  );
  ok('下沉露天站台及临近隧道洞口禁止隐藏天空与地上世界',
    evalSealed({ camY: -3.5, walkActive: false, nearOpenCut: true, probeYs: [-3.5, -3.5, -3.5, -3.5, -3.5] }).sealedUnderground === false
    && evalSealed({ camY: -4.0, walkActive: false, nearOpenCut: false, probeYs: [-12, -8, -4, 0.5, 4] }).sealedUnderground === false
    && evalSealed({ camY: -12.0, walkActive: false, nearOpenCut: false, probeYs: [-14, -14, -14, -14, -14] }).sealedUnderground === true
  );

  // buildOverheadSignBox matCache deduplication & createConcourseGateController InstancedMesh batching
  const concSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '41_concourse.js'), 'utf8');
  const subMats = new Map();
  const cCtx = vm.createContext({
    THREE,
    Math,
    MAT: { darkMetal: new THREE.MeshStandardMaterial() },
    RBOX: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    sharedMat: (k, make) => { if (!subMats.has(k)) subMats.set(k, make()); return subMats.get(k); }
  });
  vm.runInContext(concSrc, cCtx);
  const g = new THREE.Group();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const pbox = (parent, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unitBox, mat); m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m; };
  const pplane = (parent, w, h, mat, x, y, z, ry) => { const m = new THREE.Mesh(unitPlane, mat); m.scale.set(w, h, 1); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m; };
  const texEntry = new THREE.Texture(), texExit = new THREE.Texture(), texPlat = new THREE.Texture();
  const cache = new Map();
  cCtx.buildOverheadSignBox(g, pbox, pplane, { x: 0, y: 3, z: 50, w: 3, h: 0.7, texA: texExit, texB: texEntry, matCache: cache });
  cCtx.buildOverheadSignBox(g, pbox, pplane, { x: 0, y: 3, z: -50, w: 3, h: 0.7, texA: texEntry, texB: texExit, matCache: cache });
  cCtx.buildOverheadSignBox(g, pbox, pplane, { x: 0, y: 3, z: 34, w: 3, h: 0.7, texA: texPlat, texB: texExit, matCache: cache });
  const signFaces = g.children.filter(m => m.geometry === unitPlane);
  const uniqueSignMats = new Set(signFaces.map(m => m.material));
  ok('buildOverheadSignBox 同站复用 matCache 去重纹理材质 (6 面 -> 3 材质)',
    signFaces.length === 6 && uniqueSignMats.size === 3,
    { faces: signFaces.length, mats: uniqueSignMats.size }
  );

  const gGate = new THREE.Group();
  const ctrl = cCtx.createConcourseGateController(gGate, {
    concourseKind: 'hall',
    gateLines: [
      { id: 'N', z: -47, floorY: 8.12, wideX: -3.63 },
      { id: 'S', z: 47, floorY: 8.12, wideX: -3.63 }
    ]
  });
  const gateInsts = gGate.children.filter(c => c.isInstancedMesh);
  ok('createConcourseGateController 将所有宽闸门翼门合批为单个 InstancedMesh 并登记 _occlNodes',
    gateInsts.length === 2 && gateInsts[1].count === 4 && Array.isArray(ctrl._occlNodes) && ctrl._occlNodes.length === 4,
    { instCount: gateInsts.length, wideCount: gateInsts[1] && gateInsts[1].count }
  );
}

/* ========== 5. 全 5 通道闸机通行与逐通道动画 + 服务台封闭/轨行区剔除 + 菜单样式回归 ========== */
{
  const THREE = require('three');
  const vm = require('vm');
  const concSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '41_concourse.js'), 'utf8');
  const flowSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '73_flow.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '70_core.js'), 'utf8');
  const headHtml = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '00_head.html'), 'utf8');

  const clampSlice = flowSrc.slice(
    flowSrc.indexOf('function clampConcourseWalk('),
    flowSrc.indexOf('function walkFacilityInteract(')
  );
  const flowCtx = vm.createContext({
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    Math
  });
  vm.runInContext(clampSlice + '\nglobalThis.clampConcourseWalk = clampConcourseWalk;', flowCtx);

  const cabinetXs = [-7.45, -6.64, -5.83, -5.02, -4.21, -3.05];
  const gateSolids = cabinetXs.map(cx => ({
    x0: cx - 0.15, x1: cx + 0.15, z0: 47 - 0.75, z1: 47 + 0.75, y: 8.05, tag: 'shmetro-p3-gate'
  }));
  const gateNav = { areas: [{ xMin: -9.63, xMax: 9.5, zMin: -54, zMax: 54, y: 8.05 }], solids: gateSolids };
  const laneXs = [-7.045, -6.235, -5.425, -4.615, -3.63];

  const passResults = laneXs.map(lx => {
    const pos = { x: lx, y: 8.05 + 1.7, z: 48.5 };
    for (let s = 0; s < 55; s++) {
      pos.z -= 0.06;
      flowCtx.clampConcourseWalk({ level: 'concourse' }, pos, gateNav);
    }
    return { lx, finalZ: +pos.z.toFixed(3), passed: pos.z < 46.0 };
  });
  ok('全 5 通道（4 窄 + 1 宽）以 0.06 m/step 连续步行均可穿过闸机',
    passResults.every(r => r.passed),
    passResults
  );

  const cabBlockResults = cabinetXs.map(cx => {
    const pos = { x: cx, y: 8.05 + 1.7, z: 48.0 };
    flowCtx.clampConcourseWalk({ level: 'concourse' }, pos, gateNav);
    return { cx, pushedZ: +pos.z.toFixed(3), blocked: pos.z >= 47.95 };
  });
  ok('全 6 组闸机机柜实体在 rx=0.14/rz=0.22 下仍可靠阻挡穿模',
    cabBlockResults.every(r => r.blocked),
    cabBlockResults
  );

  // Per-lane animation check for narrow and wide lanes
  const subMats = new Map();
  const cCtx = vm.createContext({
    THREE, Math,
    MAT: { darkMetal: new THREE.MeshStandardMaterial() },
    RBOX: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    sharedMat: (k, make) => { if (!subMats.has(k)) subMats.set(k, make()); return subMats.get(k); }
  });
  vm.runInContext(concSrc, cCtx);
  const gGate = new THREE.Group();
  const ctrl = cCtx.createConcourseGateController(gGate, {
    concourseKind: 'hall',
    gateLines: [{ id: 'S', z: 47, floorY: 8.12, wideX: -3.63 }]
  });
  const [narrowWings, wideWings] = gGate.children.filter(c => c.isInstancedMesh);
  // Settle closed at standby
  for (let i = 0; i < 30; i++) ctrl.update(0.05, false);
  const readX = (inst, idx) => { const m = new THREE.Matrix4(); inst.getMatrixAt(idx, m); return m.elements[12]; };
  const narrowClosedX0 = readX(narrowWings, 0);
  const wideClosedX0 = readX(wideWings, 0);

  ctrl.trigger('S', 'ok', -7.045);
  ctrl.update(0.18, false);
  const narrowOpenX0 = readX(narrowWings, 0);
  ctrl.approach('S', -3.63);
  ctrl.update(0.18, false);
  const wideOpenX0 = readX(wideWings, 0);
  ok('createConcourseGateController 支持逐通道触发窄通道与宽通道翼门独立开合',
    Math.abs(narrowOpenX0 - narrowClosedX0) > 0.05 && Math.abs(wideOpenX0 - wideClosedX0) > 0.05,
    { narrowClosedX0, narrowOpenX0, wideClosedX0, wideOpenX0 }
  );

  // Service desk sealed underground + escalator well helper
  const coreSlice = coreSrc.slice(
    coreSrc.indexOf('function evaluateSealedUnderground('),
    coreSrc.indexOf('function isSealedUndergroundObserver(')
  );
  const coreCtx = vm.createContext({});
  vm.runInContext(coreSlice + '\nglobalThis.evaluateSealedUnderground = evaluateSealedUnderground;\nglobalThis.isNearConcourseWell = isNearConcourseWell;', coreCtx);
  const concLay = resolveStationConcourseLayout({
    st: { zh: '人民广场', y: -12, topology: 'island', elevType: 'underground' },
    tpl: { id: 'underground_colonnade' },
    pt: 1.06, H: 7.4, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  });
  const deskSealed = coreCtx.evaluateSealedUnderground({
    camY: -5.5, walkActive: true, walkLevel: 'concourse', walkLocalX: 7.5, walkLocalZ: 48.0, concourseLayout: concLay
  });
  const deskNearWell = coreCtx.isNearConcourseWell(concLay, 5.55, 47.0);
  const escWellNear = coreCtx.isNearConcourseWell(concLay, 0, 40.0);
  const exit3Near = coreCtx.evaluateSealedUnderground({
    camY: -5.5, walkActive: true, walkLevel: 'concourse', walkLocalX: 8.2, walkLocalZ: 48.0, concourseLayout: concLay
  });
  ok('客服中心与 3 号口梯口紧邻分界正确（x=7.5 保持封闭且 !nearWell，x=8.2 梯口开放，x=0/z=40 梯井保持可见）',
    deskSealed.sealedUnderground === true && deskNearWell === false && escWellNear === true && exit3Near.sealedUnderground === false,
    { deskSealed, deskNearWell, escWellNear, exit3Near }
  );

  const walkBarRule = (headHtml.match(/\.walk-bar\{[^}]+\}/) || [''])[0];
  const routeListRule = (headHtml.match(/\.route-list\{[^}]+\}/) || [''])[0];
  ok('00_head.html 禁用 .walk-bar backdrop-filter、允许 .route-list 滚动链传递且含首屏 #bootSplash',
    walkBarRule.length > 0 && !/backdrop-filter/.test(walkBarRule)
    && /overscroll-behavior:\s*auto/.test(routeListRule)
    && /id="bootSplash"/.test(headHtml),
    { walkBarRule, routeListRule }
  );

  // 梯道顶端加速冲刺退出零回拽验证（地下站厅与高架站厅双拓扑）
  const ugRamp = resolveStationConcourseLayout({
    st: { zh: '蟠祥路', y: -13, topology: 'island', elevType: 'underground' },
    tpl: { id: 'underground_colonnade' },
    pt: 1.06, H: 7.4, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  }).ramps.find(r => r.id === 'stair_mid_1');
  const elRamp = resolveStationConcourseLayout({
    st: { zh: '宝山路', y: 10.0, topology: 'island', elevType: 'elevated' },
    tpl: { id: 'elevated_canopy' },
    pt: 1.06, H: 5.8, SIDE: 9.9, outerPlat: false, outerCx: 9.32, platHalf: 70
  }).ramps.find(r => r.id === 'stair_mid_1');
  const ugNearTop = stepRampMovement({ x: 0, y: ugRamp.yTop + 1.7, z: ugRamp.zTop - 0.14 }, ugRamp, 1 / 60, { dx: 0, dz: 0 });
  const ugOvershoot = stepRampMovement({ x: 0, y: ugRamp.yTop + 1.7, z: ugRamp.zTop - 0.35 }, ugRamp, 1 / 60, { dx: 0, dz: -0.40 });
  const ugReentryT = (ugNearTop.z - ugRamp.zBottom) / (ugRamp.zTop - ugRamp.zBottom);
  const elOvershoot = stepRampMovement({ x: 0, y: elRamp.yTop + 1.7, z: elRamp.zTop + 0.35 }, elRamp, 1 / 60, { dx: 0, dz: 0.40 });
  ok('stepRampMovement 梯顶冲刺顺滑踏出且绝不回拽（含反拓扑高架梯）',
    ugNearTop.exited === true && ugNearTop.level === 'concourse' && ugReentryT > 1.01
    && Math.abs(ugOvershoot.z - (ugRamp.zTop - 0.75)) < 1e-6
    && elOvershoot.exited === true && elOvershoot.level === elRamp.topLevel && Math.abs(elOvershoot.z - (elRamp.zTop + 0.75)) < 1e-6,
    { ugNearTop, ugOvershoot, ugReentryT, elOvershoot }
  );

  // hideGroupKeepLights 保持光源节点 visible 不触发全场景着色器重编译，且仅隐藏 Mesh
  const hideSlice = coreSrc.slice(
    coreSrc.indexOf('function hideForRender('),
    coreSrc.indexOf('function warmStationConcourseTextures(')
  );
  const endSlice = coreSrc.slice(
    coreSrc.indexOf('function endRenderOcclusion('),
    coreSrc.indexOf('function updateStationCulling(')
  );
  const hCtx = vm.createContext({ THREE });
  vm.runInContext(
    'const _occlHidden = [];\n' + hideSlice + '\n' + endSlice
    + '\nglobalThis.hideGroupKeepLights = hideGroupKeepLights; globalThis.endRenderOcclusion = endRenderOcclusion;',
    hCtx
  );
  const trainGrp = new THREE.Group();
  const carGrp = new THREE.Group();
  const shellMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const headSpot = new THREE.SpotLight(0xffffff, 18);
  const cabLamp = new THREE.PointLight(0xffffff, 12);
  const plainCar = new THREE.Group();
  const plainMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  plainCar.add(plainMesh);
  carGrp.add(shellMesh, headSpot, cabLamp);
  trainGrp.add(carGrp, plainCar);
  hCtx.hideGroupKeepLights(trainGrp);
  const keptLights = trainGrp.visible && carGrp.visible && headSpot.visible && cabLamp.visible;
  const hidMeshes = !shellMesh.visible && !plainCar.visible;
  hCtx.endRenderOcclusion();
  const restored = shellMesh.visible && plainCar.visible && headSpot.visible && cabLamp.visible;
  ok('hideGroupKeepLights 只隐藏网格组并保留所有动态光源可见，endRenderOcclusion 完整恢复',
    keptLights && hidMeshes && restored,
    { keptLights, hidMeshes, restored }
  );
}

const out = { suite: 'concourse.test.js', pass, fail, passed: fail === 0, failed };
console.log(JSON.stringify(out, null, 2));
if (!out.passed) process.exit(1);

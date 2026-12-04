/* ------------------------------------------------------------------
   进路表 / 敌对矩阵单测（55_routes.js，P3-3）

   覆盖：
   1. 每站一条正线通过 + 两端折返 + 两端同时，数量与 id 正确
   2. 敌对关系由「区段资源交集」推出：revA 与首站进路敌对，与中间站不敌对
   3. 锁闭进路时，请求敌对进路被拒绝且给出原因
   4. 区段占用时拒绝
   5. 矩阵对称、未知进路拒绝
   ------------------------------------------------------------------ */
const path = require('path');
const {
  buildRouteTable, checkRouteRequest, makeInterlockState
} = require(path.join(__dirname, '..', '..', 'parts', '55_routes.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

const stations = [];
for (let i = 0; i < 5; i++) stations.push({ idx: i, zh: 'S' + i, stopS: 500 + i * 1500 });
const turnouts = [{ key: 'A', s: 300 }, { key: 'B', s: 6800 }];
const table = buildRouteTable({ stations, turnouts });

ok('进路数 = 5 站 + 2 折返 + 1 双端', table.routes.length === 8, table.routes.length);
ok('每站都有正线进路', stations.every(s => !!table.byId[`S${s.idx}-main`]));
ok('存在起点折返进路', !!table.byId.revA && !!table.byId.revB && !!table.byId.both);
ok('首站进路占用 A 渡线资源', table.byId['S0-main'].resources.includes('ix:A'));
ok('末站进路占用 B 渡线资源', table.byId['S4-main'].resources.includes('ix:B'));
ok('中间站不占渡线资源',
  !table.byId['S2-main'].resources.some(r => r.startsWith('ix:')),
  table.byId['S2-main'].resources);

/* 敌对矩阵 */
ok('revA 与首站进路敌对', table.matrix.revA.includes('S0-main'), table.matrix.revA);
ok('revA 与末站进路不敌对', !table.matrix.revA.includes('S4-main'), table.matrix.revA);
ok('revA 与 revB 不共用资源', !table.matrix.revA.includes('revB'), table.matrix.revA);
ok('both 与两侧折返都敌对',
  table.matrix.both.includes('revA') && table.matrix.both.includes('revB'));
ok('敌对矩阵对称',
  table.routes.every(r => r.conflicts.every(id => table.matrix[id].includes(r.id))));

/* 请求检查 */
{
  const okReq = checkRouteRequest(table, 'S2-main', [], []);
  ok('无锁闭无占用 → 允许', okReq.ok === true, okReq);

  const conflict = checkRouteRequest(table, 'both', ['revA'], []);
  ok('锁闭 revA 时请求 both → 拒绝', conflict.ok === false, conflict);
  ok('拒绝原因包含敌对进路名',
    /敌对/.test(conflict.reason) && /起点折返/.test(conflict.reason), conflict.reason);

  const nonConflict = checkRouteRequest(table, 'S2-main', ['revA'], []);
  ok('锁闭 revA 时请求中间站 → 允许', nonConflict.ok === true, nonConflict);

  const busy = checkRouteRequest(table, 'revA', [], ['ix:A']);
  ok('A 渡线占用时请求 revA → 拒绝', busy.ok === false, busy);
  ok('占用拒绝原因带资源名', /ix:A/.test(busy.reason), busy.reason);

  const unknown = checkRouteRequest(table, 'nope', [], []);
  ok('未知进路 → 拒绝', unknown.ok === false && /未知/.test(unknown.reason), unknown);
}

/* 状态对象 */
{
  const st = makeInterlockState();
  ok('联锁状态初始为空', st.locks.length === 0 && st.occupied.length === 0);
}

/* Phase 1：真实 WGS-84 GIS 校验、三段式曲线、超高 Cant、纵坡控坡与双岛越行线 */
{
  const fs = require('fs');
  const vm = require('vm');
  const root = path.join(__dirname, '..', '..');
  const THREE = require(path.join(root, 'node_modules', 'three', 'build', 'three.cjs'));

  const gis = JSON.parse(fs.readFileSync(path.join(root, 'official', 'gis_stations.json'), 'utf8'));
  ok('GIS 数据库覆盖全网 >= 400 座真实站位', gis.count >= 400 && gis.datum === 'WGS-84', gis.count);

  const ctx = { console, THREE, Math, Number, Array, Object, Map, Set, Uint8Array, Float32Array, Float64Array };
  vm.createContext(ctx);
  for (const f of ['10_data.js', '12_network.js', '15_official.js', '20_route.js']) {
    const code = fs.readFileSync(path.join(root, 'parts', f), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, ctx);
  }
  vm.runInContext('this.LINES=LINES;this.ROUTES=ROUTES;this.RoutePath=RoutePath;this.CORRIDOR_WAYPOINTS=CORRIDOR_WAYPOINTS;', ctx);

  ok('全网交路数保持 39 条', ctx.ROUTES.length === 39, ctx.ROUTES.length);

  // 检验 12_network.js 压缩体积 (<65 KB) 与 L11 曹杨路/隆德路真实单调走向
  const netBytes = fs.statSync(path.join(root, 'parts', '12_network.js')).size;
  ok('12_network.js 增量微度编码 < 65 KB', netBytes < 65536, netBytes);
  const l11 = ctx.LINES.find(l => l.id === 'L11');
  const cy = l11.stations.find(s => s.zh === '曹杨路');
  const ld = l11.stations.find(s => s.zh === '隆德路');
  const js = l11.stations.find(s => s.zh === '江苏路');
  ok('11 号线 曹杨路→隆德路→江苏路 真实经度单调向东南延伸', cy.lon < ld.lon && ld.lon < js.lon && cy.lat > ld.lat && ld.lat > js.lat, { cy, ld, js });

  // 检验 L2 过江深隧纵断面 (-26m) 与控坡 (<=35‰)、平直站台 (K=0, CANT=0)
  const l2Def = ctx.ROUTES.find(r => r.id === 'l2e');
  const l2Path = new ctx.RoutePath(l2Def, ctx.LINES[l2Def.line]);
  let minY2 = Infinity, maxNormalG2 = 0, maxRiverG2 = 0, maxCant2 = 0, stMaxK2 = 0;
  for (let i = 0; i <= l2Path.N; i++) {
    if (l2Path.P[i].y < minY2) minY2 = l2Path.P[i].y;
    const ag = Math.abs(l2Path.G[i]);
    if (l2Path.riverZone && l2Path.riverZone[i]) { if (ag > maxRiverG2) maxRiverG2 = ag; }
    else { if (ag > maxNormalG2) maxNormalG2 = ag; }
    if (Math.abs(l2Path.CANT[i]) > maxCant2) maxCant2 = Math.abs(l2Path.CANT[i]);
  }
  for (const st of l2Path.stations) stMaxK2 = Math.max(stMaxK2, l2Path.curvatureAt(st.s));
  ok('2 号线越江隧道深埋弧底 <= -24m', minY2 <= -24.0, minY2);
  ok('2 号线非越江纵坡 <= 32‰ 且越江纵坡 <= 35‰', maxNormalG2 <= 0.0322 && maxRiverG2 <= 0.0352, { maxNormalG2, maxRiverG2 });
  ok('2 号线车站平直线曲率 K=0 且曲线段存在真实超高 Cant', stMaxK2 === 0 && maxCant2 > 0.001 && maxCant2 <= 0.081, { stMaxK2, maxCant2 });

  // 检验 16 号线双岛四线越行站拓扑与侧线偏移
  const f16Def = ctx.ROUTES.find(r => r.id === 'full16');
  const f16Path = new ctx.RoutePath(f16Def, ctx.LINES[f16Def.line]);
  const roshan = f16Path.stations.find(s => s.zh === '罗山路');
  ok('16 号线罗山路为 double_island 四线越行站', roshan && roshan.topology === 'double_island' && f16Path.sidingRanges.length >= 4, { topo: roshan?.topology, sidings: f16Path.sidingRanges.length });
  ok('双岛站快车走 ±5.72、普通停站车走 ±12.92',
    Math.abs(f16Path.stationTrackLateral(roshan.index, true, 1) - (-5.72)) < 0.01 &&
    Math.abs(f16Path.stationTrackLateral(roshan.index, false, 1) - (-12.92)) < 0.01 &&
    Math.abs(f16Path.lateralAt(roshan.s, -5.72, true) - (-12.92)) < 0.05);

  // 检验 4 号线完整环线闭合 (27 站含合成终点站)
  const f4Def = ctx.ROUTES.find(r => r.id === 'full4');
  const f4Path = new ctx.RoutePath(f4Def, ctx.LINES[f4Def.line]);
  ok('4 号线完整环线包含合成终点站 (27 站) 且共线段为高架侧式', f4Path.stations.length === 27 && f4Path.loopEndS > 0 && f4Path.stations.find(s => s.zh === '中山公园').y > 5, { len: f4Path.stations.length, loopEndS: f4Path.loopEndS });

  // 检验 11 号线真实站型（迪士尼浅埋地下岛式 / 上海赛车场下沉露天侧式半高门）、5门规格与交路数据一致性
  for (const f of ['51_l11_data.js', '51_l11.js', '62_services.js']) {
    const code = fs.readFileSync(path.join(root, 'parts', f), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, ctx);
  }
  const ext11 = (() => {
    const wSrc = fs.readFileSync(path.join(root, 'parts', '40_world.js'), 'utf8');
    const stFn = fs.readFileSync(path.join(root, 'parts', '42_stations.js'), 'utf8');
    const worldPart = wSrc.slice(wSrc.indexOf('/* ---------------- 下沉式露天切土站判定'), wSrc.indexOf('/* 沿线路生成一条'));
    const matSrc = fs.readFileSync(path.join(root, 'parts', '30_materials.js'), 'utf8');
    const matFn = matSrc.slice(matSrc.indexOf('function doorOffsetsOf('), matSrc.indexOf('/* 车窗沿车长的排布'));
    const stOf = stFn.slice(stFn.indexOf('function stationTemplateOf('), stFn.indexOf('function buildStation('));
    vm.runInContext(matFn + '\n' + worldPart + '\n' + stOf + '\nglobalThis.__stOf=stationTemplateOf;', ctx);
    return vm.runInContext('({ OFFICIAL_RUN, buildEffectiveRouteDef, doorOffsetsOf, L11_DATA, l11EnsureRightHanded, l11WallMapperForSide, l11BuildDoors, l11UpdateDoorLeaves, L11_DOOR_Z, L11_DOOR_HALF, l11IsMainSideWall, openCutRanges, tunnelRanges, isOpenCutStation })', ctx);
  })();
  const f11Line = ctx.LINES.find(l => l.id === 'F11');
  const l11bRoute = ctx.ROUTES.find(r => r.id === 'l11b');
  const f11Dis = f11Line.stations[0];
  const f11Cir = f11Line.stations.find(s => s.zh === '上海赛车场');
  const b11Cir = l11bRoute.stations.find(s => s.zh === '上海赛车场');
  ok('11 号线迪士尼还原浅埋地下岛式站 (y=-13, underground_shallow, island)',
    f11Dis.y === -13 && f11Dis.elevType === 'underground_shallow' && f11Dis.topology === 'island' && !f11Dis.halfPsd, f11Dis);
  ok('11 号线上海赛车场在全线与支线均为下沉露天侧式半高门 (y=-2.8, at_grade, side, halfPsd)',
    f11Cir.y === -2.8 && f11Cir.elevType === 'at_grade' && f11Cir.topology === 'side' && f11Cir.halfPsd === true &&
    b11Cir.y === -2.8 && b11Cir.elevType === 'at_grade' && b11Cir.topology === 'side' && b11Cir.halfPsd === true &&
    ctx.__stOf(f11Cir, f11Line, {}).id === 'open_cut_sunken',
    { f11Cir, b11Cir });
  ok('F11 与 L11 统一为 model=L11 / doors=5 / #871c2b 且 5 门坐标对齐',
    f11Line.model === 'L11' && f11Line.doors === 5 && l11.model === 'L11' && l11.doors === 5 && l11.color === '#871c2b' &&
    JSON.stringify(ext11.doorOffsetsOf(f11Line)) === '[-9.3,-4.65,0,4.65,9.3]',
    { f11: f11Line.doors, l11: l11.doors, offs: ext11.doorOffsetsOf(f11Line) });
  // 市域机场线 CRH3A 移植：model/doors/门偏移与模型数据同源（L041）
  {
    const crhData = fs.readFileSync(path.join(root, 'parts', '51_crh3a_data.js'), 'utf8');
    vm.runInContext(crhData, ctx);
    const f51Line = ctx.LINES.find(l => l.id === 'F51');
    ok('F51 市域机场线 model=CRH3A / doors=3 且门偏移与模型 DOOR_Z 同源',
      f51Line && f51Line.model === 'CRH3A' && f51Line.doors === 3 &&
      JSON.stringify(ext11.doorOffsetsOf(f51Line)) === '[-8.08,0,8.08]',
      { model: f51Line && f51Line.model, doors: f51Line && f51Line.doors, offs: ext11.doorOffsetsOf(f51Line) });
    const D = vm.runInContext('CRH3A_DATA', ctx);
    const names = new Set(Object.keys(D.models));
    ok('CRH3A_DATA 部件覆盖车头/中部车体/门叶/内饰/灯光且贴图分辨率 2048',
      D.res === 2048 && ['head', 'm', 'm2', 'dlm1', 'drm1', 'dlh1', 'drh1', 'seat', 'side', 'light_h', 'light_t', 'boggie'].every(n => names.has(n)) &&
      D.parts.length >= 60 && D.doorMax === 13,
      { res: D.res, models: names.size, parts: D.parts.length, doorMax: D.doorMax });
    const cubeCount = Object.values(D.models).reduce((s, m) => s + m.length, 0);
    ok('CRH3A_DATA 方块数与转换器输出一致 (927)', cubeCount === 927, { cubeCount });
  }
  /* CRH3A 车门必须按门位切成独立叶片，且只在外门叶上（L041 教训 6/7） */
  {
    const src51 = fs.readFileSync(path.join(root, 'parts', '51_crh3a.js'), 'utf8');
    const leafSet = (src51.match(/const LEAF_PARTS = new Set\(\[([^\]]+)\]\)/) || [])[1] || '';
    /* 车内侧门板 door_in_left/right 也参与滑动（原包带 door_offset，同 sh15 的 dil/dir）；
       不含 door_offset 的 m_door_in 门框仍是静态内饰（L041 教训 9）。 */
    ok('CRH3A 门叶白名单含外叶 dlm/drm/dlh/drh 与内侧板 door_in_left/right，不含静态门框 m_door_in',
      /dlm1|dlm2/.test(leafSet) && /dlh1|dlh2/.test(leafSet) && /door_in_left/.test(leafSet) && /door_in_right/.test(leafSet) && !/m_door_in/.test(leafSet),
      { leafSet });
    const doorZs = (src51.match(/const CRH3A_DOOR_Z = \[([^\]]+)\]/) || [])[1] || '';
    const partSrc = fs.readFileSync(path.join(root, 'parts', '30_materials.js'), 'utf8');
    const matFn = partSrc.slice(partSrc.indexOf('function doorOffsetsOf('), partSrc.indexOf('/* 车窗沿车长的排布'));
    vm.runInContext(matFn, ctx);
    const f51b = ctx.LINES.find(l => l.id === 'F51');
    const offs = vm.runInContext('doorOffsetsOf', ctx)(f51b);
    ok('CRH3A 门叶按 3 道门切分，门位与 doorOffsetsOf 同源',
      /CRH3A\.DOOR_Z/.test(doorZs) && offs.length === 3 && Math.abs(offs[0] + 8.08) < 0.01 && offs[1] === 0 && Math.abs(offs[2] - 8.08) < 0.01,
      { doorZs, offs });
    const trSrc = fs.readFileSync(path.join(root, 'parts', '50_train.js'), 'utf8');
    ok('CRH3A / L3 / L16 不生成通用长凳坐姿，站客限制在通道内',
      /if \(isCRH3A \|\| isL3 \|\| isL16\) break;/.test(trSrc) && /\(isCRH3A \|\| isL3 \|\| isL16\) && Math\.abs\(sp\.x\) > 0\.42/.test(trSrc),
      {});
    const f16Line = ctx.LINES[f16Def.line];
    const f16Spec = vm.runInContext('lineConsistSpec', ctx)(f16Line);
    ok('16号线全线与片段均为L16/6节/24m原尺寸/3门，门位与原slots同源',
      f16Line.model === 'L16' && ctx.LINES.find(l => l.id === 'L16').model === 'L16' &&
      f16Spec.cars === 6 && f16Spec.carLen === 24 && f16Spec.carW === 2.5125 && f16Spec.doors === 3 &&
      JSON.stringify(ext11.doorOffsetsOf(f16Line)) === '[-8.125,0,8.125]',
      { model: f16Line.model, carLen: f16Spec.carLen, offsets: ext11.doorOffsetsOf(f16Line) });
    /* 3 号线：车壳改为移植的 GTA SA 模型（freight/freibox/freiflat），4 门/侧、门叶按模型拆分 */
    const l3Line = ctx.LINES.find(l => l.id === 'L3');
    ok('3 号线 model=L3、doors=4 且运行时/数据文件就位',
      l3Line && l3Line.model === 'L3' && l3Line.doors === 4 &&
      /buildCarL3\(i, isLead, opts\)/.test(trSrc) && /l3UpdateDoors/.test(trSrc) &&
      /function l3BuildCar/.test(fs.readFileSync(path.join(root, 'parts', '51_l3.js'), 'utf8')) &&
      fs.existsSync(path.join(root, 'parts', '51_l3_data.js')),
      {});
  }
  ok('l11a/l11b 嘉定新城无无效换乘且官方运行时分无 null',
    !(l11.stations.find(s => s.zh === '嘉定新城').tr || []).includes('支线') &&
    !(l11bRoute.stations.find(s => s.zh === '嘉定新城').tr || []).includes('11号线') &&
    ext11.OFFICIAL_RUN.l11a.every(v => v != null) && ext11.OFFICIAL_RUN.l11b.every(v => v != null));
  const f11Def = ctx.ROUTES.find(r => r.id === 'full11');
  const effMainJd = ext11.buildEffectiveRouteDef(f11Def, f11Line, 'main_jd', false, ctx.LINES);
  const effShortSl = ext11.buildEffectiveRouteDef(f11Def, f11Line, 'short_sl', false, ctx.LINES);
  ok('full11 嘉定北大小交路具备完整官方运行时分',
    Array.isArray(effMainJd.def.officialRunTimes) && effMainJd.def.officialRunTimes.length === effMainJd.line.stations.length - 1 &&
    effMainJd.def.officialRunTimes.every(v => typeof v === 'number' && v > 0) &&
    Array.isArray(effShortSl.def.officialRunTimes) && effShortSl.def.officialRunTimes.length === effShortSl.line.stations.length - 1);
  ext11.l11EnsureRightHanded();
  const all6SidesOk = ext11.L11_DATA.cars.every(car =>
    [-1, 1].every(sd => car.meshes.some(m => ext11.l11IsMainSideWall(m) && m.v.some(v => Math.sign(v[0]) === sd))));
  const uvDirOk = ext11.L11_DATA.cars.every(car => {
    const r = ext11.l11WallMapperForSide(car, 1);
    const l = ext11.l11WallMapperForSide(car, -1);
    return r && r.mapper && r.mapper.uAt(5) < r.mapper.uAt(-5) && l && l.mapper && l.mapper.uAt(-5) < l.mapper.uAt(5);
  });
  ok('L11 全部 6 节车左右主侧墙命中门洞、门叶宽=0.68m 且贴图 u 左→右无镜像',
    all6SidesOk && uvDirOk && ext11.L11_DOOR_HALF === 0.68 && ext11.L11_DOOR_Z.length === 5);
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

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
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

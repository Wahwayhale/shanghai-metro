/* ------------------------------------------------------------------
   运营日纯逻辑单测（65_session.js）

   覆盖：
   1. 同一 seed 的时段编排/事件序列完全一致，不同 seed 不同
   2. 三档难度的事件数量符合设计
   3. 段数与方向：2–6 段、可反向时交替
   4. 事件时刻落在段内且按时间排序
   5. 结算分项与逐段记录可对账，评分随表现变化
   6. 存档结构校验与往返
   ------------------------------------------------------------------ */
const path = require('path');
const S = require(path.join(__dirname, '..', '..', 'parts', '65_session.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const base = { seed: 424242, diff: 'normal', legSeconds: 900, reverseAllowed: true };

/* ========== 1. 可复现 ========== */
{
  const a = S.buildSessionPlan(base);
  const b = S.buildSessionPlan(base);
  ok('同 seed 生成完全一致', deepEqual(a, b));
  const c = S.buildSessionPlan(Object.assign({}, base, { seed: 424243 }));
  ok('不同 seed 事件不同', !deepEqual(a.events, c.events));
  ok('车次/段数仍在合理范围', a.legCount >= 2 && a.legCount <= 6, a.legCount);
}

/* ========== 2. 难度事件数量 ========== */
{
  const easy = S.buildSessionPlan(Object.assign({}, base, { diff: 'easy' }));
  const normal = S.buildSessionPlan(Object.assign({}, base, { diff: 'normal' }));
  const hard = S.buildSessionPlan(Object.assign({}, base, { diff: 'hard' }));
  const count = (p, k) => p.events.filter(e => e.kind === k).length;

  ok('见习无故障', count(easy, 'fault') === 0, count(easy, 'fault'));
  ok('见习无临时限速', count(easy, 'slowzone') === 0, count(easy, 'slowzone'));
  ok('常规 2 条故障', count(normal, 'fault') === 2, count(normal, 'fault'));
  ok('常规 1 次大客流', count(normal, 'crowd') === 1, count(normal, 'crowd'));
  ok('常规 1 段临时限速', count(normal, 'slowzone') === 1, count(normal, 'slowzone'));
  ok('高峰 3 条故障', count(hard, 'fault') === 3, count(hard, 'fault'));
  ok('高峰 2 次大客流', count(hard, 'crowd') === 2, count(hard, 'crowd'));
  ok('高峰 2 段临时限速', count(hard, 'slowzone') === 2, count(hard, 'slowzone'));
  ok('每档都有调度指令', count(normal, 'dispatch') === 2, count(normal, 'dispatch'));
  ok('故障类型合法', normal.events.filter(e => e.kind === 'fault')
    .every(e => S.SESSION_FAULT_TYPES.some(t => t.type === e.faultType)));
}

/* ========== 3. 段数与方向 ========== */
{
  const long = S.buildSessionPlan(Object.assign({}, base, { legSeconds: 3600 }));  // 1 小时一段
  ok('长交路压缩到 2 段', long.legCount === 2, long.legCount);

  const short = S.buildSessionPlan(Object.assign({}, base, { legSeconds: 300 }));  // 5 分钟一段
  ok('短交路不超过 6 段', short.legCount === 6, short.legCount);

  ok('可反向时方向交替', short.legs.every((l, i) => l.dir === (i % 2 === 0 ? 1 : -1)),
    short.legs.map(l => l.dir).join(','));
  const noRev = S.buildSessionPlan(Object.assign({}, base, { reverseAllowed: false }));
  ok('不可反向时全部同向', noRev.legs.every(l => l.dir === 1));
}

/* ========== 4. 事件时刻 ========== */
{
  for (const diff of ['easy', 'normal', 'hard']) {
    const p = S.buildSessionPlan(Object.assign({}, base, { diff }));
    const bad = p.events.filter(e => e.atSec < 0 || e.atSec > p.legSeconds);
    ok(`事件时刻落在段内（${diff}）`, bad.length === 0, bad.length);
    const sorted = p.events.every((e, i) => i === 0 ||
      (e.legIndex > p.events[i - 1].legIndex ||
        (e.legIndex === p.events[i - 1].legIndex && e.atSec >= p.events[i - 1].atSec)));
    ok(`事件按段/时间排序（${diff}）`, sorted);
  }
  const p = S.buildSessionPlan(base);
  const ev = p.events.find(e => e.legIndex === 0);
  if (ev) {
    ok('sessEventsAt 到点前不触发', S.sessEventsAt(p, 0, 1000, 1000 + ev.atSec - 1).length === 0);
    ok('sessEventsAt 到点后触发', S.sessEventsAt(p, 0, 1000, 1000 + ev.atSec).length === 1);
  }
}

/* ========== 5. 运营结算 ========== */
{
  const perfect = S.scoreSession([
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1 },
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1 }
  ]);
  ok('全优结算接近 100 分', perfect.score >= 97, perfect.score);
  ok('全优评级 S', perfect.grade === 'S', perfect.grade);
  ok('全优各分项 100', Object.values(perfect.parts).every(v => v === 100), perfect.parts);

  const bad = S.scoreSession([
    { punc: 40, stopErr: 2, energy: 16 * 10, distanceKm: 10, faults: 2, faultsFixed: 0, crowds: 2, crowdsServed: 0 },
    { punc: 30, stopErr: 3, energy: 18 * 10, distanceKm: 10, faults: 2, faultsFixed: 1, crowds: 1, crowdsServed: 0 }
  ]);
  ok('表现差分数显著更低', bad.score < perfect.score - 30, { bad: bad.score, perfect: perfect.score });
  ok('故障未处置拉低满意度', bad.parts.satisfaction < 60, bad.parts.satisfaction);

  /* 对账：分项能从逐段记录重算 */
  const puncAvg = (40 + 30) / 2;
  ok('准点分项 = 逐段均值', near(bad.parts.punc, puncAvg, 0.6), bad.parts.punc);
  ok('总里程 = 逐段求和', near(bad.totals.distanceKm, 20, 1e-9), bad.totals.distanceKm);
  ok('故障汇总 = 逐段求和', bad.totals.faults === 4 && bad.totals.faultsFixed === 1,
    { f: bad.totals.faults, fixed: bad.totals.faultsFixed });
  ok('逐段明细行数 = 段数', bad.legs.length === 2, bad.legs.length);
}

/* ========== 6. 存档往返 ========== */
{
  const plan = S.buildSessionPlan(base);
  const session = {
    routeId: 'full4', routeIdx: 3, seed: base.seed, diff: 'normal',
    legIndex: 1, legCount: plan.legCount, pendingStart: 33000,
    variantId: 'short_gl', initialDirection: -1, stopPlan: null,
    log: [{ punc: 90 }], plan, snap: { s: 123, clock: 33010, targetIdx: 0, energyTraction: 120, energyRegen: 20 }
  };
  const save = S.sessionToSave(session);
  ok('存档带 schema 版本', save.v === S.SESSION_SCHEMA, save.v);
  const back = S.sessionFromSave(JSON.stringify(save));
  ok('存档可解析', back.ok === true, back.reason);
  ok('存档段号保留', back.ok && back.data.legIndex === 1);
  ok('存档计划完整', back.ok && back.data.plan.events.length === plan.events.length);

  const selectedService = {
    no: '0209', dir: -1, startSec: 130, endSec: 330,
    stops: [
      { idx: 2, s: 3000, arr: 100, dep: 130, dwell: 30, run: 0 },
      { idx: 1, s: 2000, arr: 200, dep: 230, dwell: 30, run: 70 },
      { idx: 0, s: 1000, arr: 300, dep: 330, dwell: 30, run: 70 }
    ],
    served: [2, 1, 0]
  };
  const withStock = Object.assign({}, save, { snap: Object.assign({}, save.snap, {
    stopState: 'dwell', stock: {
      carNo: '0209', dir: -1, lateral: 5.72, serviceKind: '小交路',
      destZh: '终点站', berthOffset: 0.28, service: selectedService
    }
  }) });
  const stockBack = S.sessionFromSave(JSON.stringify(withStock));
  ok('反向接管车辆与运行图可保存恢复', stockBack.ok
    && stockBack.data.snap.stock.carNo === '0209'
    && stockBack.data.snap.stock.dir === -1
    && stockBack.data.snap.stock.lateral === 5.72
    && stockBack.data.snap.stock.service.stops[1].arr === 200);
  const withPaxLoads = Object.assign({}, withStock, { snap: Object.assign({}, withStock.snap, {
    stock: Object.assign({}, withStock.snap.stock, { paxLoadCounts: [10, 14, 15, 11, 12, 14] })
  }) });
  const paxLoadsBack = S.sessionFromSave(JSON.stringify(withPaxLoads));
  ok('可选六车物理载荷快照往返保持', paxLoadsBack.ok
    && paxLoadsBack.data.snap.stock.paxLoadCounts.join(',') === '10,14,15,11,12,14');
  const invalidStocks = [
    Object.assign({}, withStock.snap.stock, { dir: 1 }),
    Object.assign({}, withStock.snap.stock, { lateral: -5.72 }),
    Object.assign({}, withStock.snap.stock, { berthOffset: 9 }),
    Object.assign({}, withStock.snap.stock, { paxLoadCounts: [10, 14, 15, 11, 12, -1] }),
    Object.assign({}, withStock.snap.stock, { paxLoadCounts: [10, 14] }),
    Object.assign({}, withStock.snap.stock, { service: Object.assign({}, selectedService, { stops: selectedService.stops.slice(1) }) })
  ];
  ok('拒绝方向、股道、站位与运行图损坏的车辆载荷', invalidStocks.every(stock =>
    S.sessionFromSave(Object.assign({}, withStock, { snap: Object.assign({}, withStock.snap, { stock }) })).ok === false));
  const legacySnap = Object.assign({}, save);
  delete legacySnap.snap.stock;
  ok('旧版无接管身份载荷仍可恢复', S.sessionFromSave(JSON.stringify(legacySnap)).ok);
  ok('schema 1 旧载荷迁移不要求接管身份', S.sessionFromSave(JSON.stringify(Object.assign({}, legacySnap, { v: 1 }))).ok);

  ok('拒绝旧版本', S.sessionFromSave(JSON.stringify(Object.assign({}, save, { v: 0 }))).ok === false);
  ok('拒绝坏 JSON', S.sessionFromSave('{oops').ok === false);
  ok('拒绝缺计划', S.sessionFromSave(JSON.stringify(Object.assign({}, save, { plan: null }))).ok === false);
}

/* ========== 7. 扣分与 ATO 封顶口径统一 ========== */
{
  const withPenalty = S.scoreSession([
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1, penalties: 15 },
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1, penalties: 5 }
  ]);
  ok('运营日总分实际计入单段扣分', withPenalty.score === 90 && withPenalty.totals.penalties === 20 && withPenalty.totals.penaltyDeduction === 10, withPenalty);

  const withAto = S.scoreSession([
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1, atoRatio: 1 },
    { punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1, atoRatio: 1 }
  ]);
  ok('运营日全程 ATO 同样封顶 78 分 (B)', withAto.score === 78 && withAto.grade === 'B' && withAto.totals.atoCapped, withAto);

  const sixLegs = Array.from({ length: 6 }, (_, idx) => ({
    punc: 100, stopErr: 0, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1,
    penalties: idx === 0 ? 20 : 0
  }));
  const antiDilute = S.scoreSession(sixLegs);
  ok('长运营日 6 段扣分不随趟数过度稀释（至少按 50% 计入）',
    antiDilute.totals.penaltyDeduction === 10 && antiDilute.score === 90, antiDilute);

  const missed = S.scoreSession([
    { punc: 100, stopErr: 12, missedStops: 1, energy: 7.5 * 10, distanceKm: 10, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1 }
  ]);
  ok('漏站/越站显著拉低满意度并记入 totals.missedStops',
    missed.totals.missedStops === 1 && missed.parts.satisfaction <= 82 && missed.score < 85, missed);

  const maglev = S.scoreSession([
    { punc: 100, stopErr: 0, energy: 15.0 * 30, distanceKm: 30, faults: 0, faultsFixed: 0, crowds: 1, crowdsServed: 1 }
  ], { vmax: 430 });
  ok('430 km/h 磁浮使用分段高速能耗基准 (15.3 kWh/km)',
    near(maglev.totals.refKwhPerKm, 15.3, 0.05) && maglev.parts.energy === 100, maglev);
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

/* ------------------------------------------------------------------
   上海地铁最新票价系统单测（16_fare.js · 2026 年 12 月 1 日施行标准）
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  FARE_STANDARD_2026,
  DEFAULT_START_BALANCE,
  MAX_OVERDRAFT_LIMIT,
  DAILY_CHECKIN_REWARD,
  PASS_CATALOG,
  fareSystemOfLine,
  calcMetroFare,
  calcSuburbanFare,
  calcMaglevFare,
  applyMonthlyDiscount,
  buildFareGraph,
  resolveFareStation,
  searchFareStations,
  queryNetworkFare,
  calcRouteFullFare,
  fareDayKey,
  loadFareWallet,
  saveFareWallet,
  recordFareTrip,
  resetFareWallet,
  mergeImportedFareWallet,
  calcDriverEarnings,
  creditDriverPay,
  getDailyCheckInStatus,
  claimDailyCheckIn,
  calcSingleTicketPrice,
  buySingleTicket,
  buyTransitPass,
  getActivePasses,
  lineMinBoardingFare,
  canBoardTrainWithTicket,
  findMatchingTicket,
  settlePassengerTrip
} = require(path.join(__dirname, '..', '..', 'parts', '16_fare.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

/* ========== 1. 常规地铁 2026.12 新阶梯边界（3–15 元封顶） ========== */
const metroExpect = [
  [0, 3], [4, 3],
  [4.01, 4], [8, 4],
  [8.01, 5], [12, 5],
  [12.01, 6], [16, 6],
  [16.01, 7], [23, 7],
  [23.01, 8], [30, 8],
  [30.01, 9], [40, 9],
  [40.01, 10], [50, 10],
  [50.01, 11], [65, 11],
  [65.01, 12], [80, 12],
  [80.01, 13], [95, 13],
  [95.01, 14], [110, 14],
  [110.01, 15], [160, 15]
];
for (const [km, expect] of metroExpect) {
  ok(`常规地铁 ${km} km → ${expect} 元`, calcMetroFare(km) === expect, calcMetroFare(km));
}

/* ========== 2. 市域机场线独立计价（起乘 4 元，0.45 元/km，<=0.5 舍 >0.5 进，封顶 26 元） ========== */
ok('市域机场线短途起乘 4 元', calcSuburbanFare(5) === 4, calcSuburbanFare(5));
ok('市域机场线 10km (4.5元 尾数=0.5 舍为 4 元)', calcSuburbanFare(10) === 4, calcSuburbanFare(10));
ok('市域机场线 12km (5.4元 -> 5元)', calcSuburbanFare(12) === 5, calcSuburbanFare(12));
ok('市域机场线 13km (5.85元 尾数>0.5 进为 6 元)', calcSuburbanFare(13) === 6, calcSuburbanFare(13));
ok('市域机场线全程 58.6km → 26 元封顶', calcSuburbanFare(58.6) === 26, calcSuburbanFare(58.6));

/* ========== 3. 磁浮线独立计价 ========== */
ok('磁浮普通单程 50 元', calcMaglevFare({ useCard: false }) === 50);
ok('磁浮公交卡/当日机票 8 折 40 元', calcMaglevFare({ useCard: true }) === 40);
ok('磁浮往返 80 元 / 联票 55 元', calcMaglevFare({ roundTrip: true }) === 80 && calcMaglevFare({ comboMetro: true }) === 55);

/* ========== 4. 月度累计满 90 元享 9 折 ========== */
ok('未满 90 元不打折', applyMonthlyDiscount(5, 89.9, true, true).fare === 5 && !applyMonthlyDiscount(5, 89.9, true, true).discounted);
ok('满 90 元后享 9 折（5 → 4.5）', near(applyMonthlyDiscount(5, 90, true, true).fare, 4.5) && applyMonthlyDiscount(5, 90, true, true).discounted);
ok('单程票不享月满 90 元折扣', applyMonthlyDiscount(5, 120, true, false).fare === 5);
ok('非合规（磁浮）不享月满 90 元折扣', applyMonthlyDiscount(50, 120, false, true).fare === 50);
ok('常用定额票/计次票数据完整', FARE_STANDARD_2026.dayPass1 === 24 && FARE_STANDARD_2026.dayPass3 === 60 && FARE_STANDARD_2026.countPasses.length === 4);

/* ========== 5. 加载全网 10_data.js + 12_network.js 实测全网计费图与分段联程 ========== */
{
  const root = path.join(__dirname, '..', '..');
  const THREE = require(path.join(root, 'node_modules', 'three', 'build', 'three.cjs'));
  const ctx = { console, THREE, Math, Number, Array, Object, Map, Set, Uint8Array, Float32Array, Float64Array };
  vm.createContext(ctx);
  for (const f of ['10_data.js', '12_network.js']) {
    const code = fs.readFileSync(path.join(root, 'parts', f), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
    vm.runInContext(code, ctx);
  }
  vm.runInContext('this.LINES=LINES;this.ROUTES=ROUTES;', ctx);
  const g = buildFareGraph(ctx.LINES, ctx.ROUTES);

  ok('全网计费图包含 >= 410 座车站', g.stations.length >= 410, g.stations.length);
  ok('全网计费图 lineList 覆盖 21 条实际线路且不含合成 3/4号线',
    Array.isArray(g.lineList) && g.lineList.length === 21 && !g.lineList.some(l => l.name === '3/4号线'),
    g.lineList && g.lineList.map(l => l.name));
  const branchStations = ['航中路', '紫藤路', '龙柏新村', '嘉定北', '嘉定西', '白银路'];
  ok('10号线/11号线支线车站全部入图且可全网互相算价',
    branchStations.every(st => g.adj.has(st) && queryNetworkFare(g, '人民广场', st).ok),
    branchStations.filter(st => !g.adj.has(st)));
  const b2b = queryNetworkFare(g, '航中路', '嘉定北', { monthlySpent: 0 });
  ok('支线跨线算价：10号线航中路 → 11号线嘉定北', b2b.ok && b2b.baseFare >= 6 && b2b.totalKm > 25, b2b);
  ok('站名解析支持 站后缀、符号忽略与常用俗称',
    resolveFareStation(g, '浦东机场') === '浦东1号2号航站楼' &&
    resolveFareStation(g, '人民广场站') === '人民广场' &&
    resolveFareStation(g, '黄陂南路') === '一大会址·黄陂南路');
  const sug = searchFareStations(g, '浦东机场', 8);
  ok('模糊搜索 浦东机场 优先返回 浦东1号2号航站楼', sug.length >= 1 && sug[0].name === '浦东1号2号航站楼', sug);
  ok('线路识别区分 常规/市域/磁浮',
    fareSystemOfLine({ name: '1号线', badge: '1' }) === 'metro' &&
    fareSystemOfLine({ name: '市域机场线', badge: '51' }) === 'suburban' &&
    fareSystemOfLine({ name: '磁浮线', badge: '磁浮', maglev: true }) === 'maglev');

  const rm = queryNetworkFare(g, '人民广场', '陆家嘴', { monthlySpent: 0 });
  ok('人民广场 → 陆家嘴 常规地铁起步区间 3~4 元', rm.ok && rm.baseFare >= 3 && rm.baseFare <= 4 && rm.transfers === 0, rm);

  const l16 = queryNetworkFare(g, '龙阳路', '滴水湖', { monthlySpent: 0 });
  ok('16号线全程 龙阳路 → 滴水湖 计费合理（9~11 元）', l16.ok && l16.baseFare >= 9 && l16.baseFare <= 11 && l16.totalKm > 40, l16);

  const sub = queryNetworkFare(g, '虹桥2号航站楼', '浦东1号2号航站楼', { monthlySpent: 0, avoidMaglev: true });
  ok('市域机场线全程 虹桥2号航站楼 → 浦东1号2号航站楼 为 26 元',
    sub.ok && sub.suburbanFare === 26 && sub.legs.some(x => x.system === 'suburban'), sub);

  const combo = queryNetworkFare(g, '景洪路', '浦东1号2号航站楼', { monthlySpent: 0 });
  ok('跨常规线/市域线联程计费正常返回', combo.ok && combo.baseFare >= 10 && combo.totalKm > 20, combo);

  const discCombo = queryNetworkFare(g, '龙阳路', '滴水湖', { monthlySpent: 95, useCard: true });
  ok('月度累计满 90 元后实际票价打 9 折', discCombo.ok && discCombo.discounted && near(discCombo.actualFare, discCombo.baseFare * 0.9), discCombo);

  const magCard = queryNetworkFare(g, '龙阳路', '浦东1号2号航站楼', { useCard: true, preferMaglev: true, monthlySpent: 120 });
  const magSingle = queryNetworkFare(g, '龙阳路', '浦东1号2号航站楼', { useCard: false, preferMaglev: true, monthlySpent: 120 });
  ok('磁浮 龙阳路→浦东机场 公交卡 40 元 / 单程 50 元（不叠加月满 90 元 9 折）',
    magCard.ok && magCard.actualFare === 40 && magSingle.actualFare === 50, { magCard, magSingle });

  const full16Route = ctx.ROUTES.find(r => r.id === 'full16');
  const full16Fare = calcRouteFullFare(full16Route, ctx.LINES[full16Route.line], g);
  ok('calcRouteFullFare 返回 16 号线全程参考票价文案', full16Fare.fare >= 9 && /2026\.12/.test(full16Fare.text), full16Fare);
}

/* ========== 6. 月度账本记录与清空（无 DOM 时安全降级） ========== */
{
  const w0 = resetFareWallet();
  ok('无 localStorage 时钱包读写安全降级', w0.spent === 0 && loadFareWallet().spent === 0 && w0.balance === DEFAULT_START_BALANCE);
  const w1 = recordFareTrip({ ok: true, from: 'A', to: 'B', totalKm: 5, baseFare: 4, actualFare: 4, eligibleAdd: 4, discounted: false });
  ok('recordFareTrip 在内存中正确累加并返回', w1.spent === 4 && w1.trips.length === 1, w1);
}

/* ========== 7. 驾驶薪酬 calcDriverEarnings & 入账 ========== */
{
  const sb = calcDriverEarnings({ playMode: 'sandbox', stops: 10, km: 20, grade: 'S' });
  ok('沙盒模式不发放驾驶薪酬', sb.eligible === false && sb.total === 0, sb);

  const zero = calcDriverEarnings({ playMode: 'single', stops: 0, km: 0.1, grade: 'C' });
  ok('未完成有效停站不发放薪酬', zero.eligible === false && zero.total === 0, zero);

  const sRun = calcDriverEarnings({
    playMode: 'single', stops: 10, missedStops: 0, km: 25,
    score: 96, grade: 'S', atoShare: 0, dutyTrack: 'manual_master',
    penalties: 0, unfixedFaults: 0, examPassed: true
  });
  ok('手动大师 + S 级 + 考试通过薪酬计算合理且包含补贴',
    sRun.eligible && sRun.total > 150 && sRun.breakdown.manualBonus > 0 && sRun.breakdown.examBonus === 50, sRun);

  const badRun = calcDriverEarnings({
    playMode: 'single', stops: 2, missedStops: 5, km: 5,
    score: 40, grade: 'D', atoShare: 1, penalties: 200, unfixedFaults: 3
  });
  ok('重扣分与越站受封顶保护且保底 5 元', badRun.eligible && badRun.total >= 5, badRun);
}

/* ========== 8. 购票 / 月票 / 计次卡与乘客出站优先级核销 ========== */
{
  const nov = new Date('2026-11-27T08:00:00Z');
  const dec = new Date('2026-12-03T08:00:00Z');
  resetFareWallet(nov);
  ok('票卡目录含地铁月票、一日票、三日票、计次卡与磁浮联票',
    ['month_metro', 'month_all', 'day1', 'day3', 'count35', 'maglev_combo'].every(id => PASS_CATALOG.some(p => p.id === id)));

  const earn = calcDriverEarnings({ playMode: 'single', stops: 28, km: 60, grade: 'S', atoShare: 0, examPassed: true });
  const cred = creditDriverPay(earn, { label: '测试线路' }, nov);
  ok('驾驶薪酬正确入账钱包余额', cred.ok && cred.wallet.balance > 220 && cred.wallet.dutyCount === 1, cred);

  const tripMetro = { ok: true, from: '人民广场', to: '陆家嘴', totalKm: 3.1, metroFare: 3, suburbanFare: 0, maglevFare: 0, maglevKm: 0, baseFare: 3, actualFare: 3 };
  ok('单程票定价等于基准票价', calcSingleTicketPrice(tripMetro) === 3);
  const tkRes = buySingleTicket(tripMetro, nov);
  ok('用工资余额成功购买单程票', tkRes.ok && tkRes.wallet.tickets.length === 1 && near(tkRes.wallet.balance, cred.wallet.balance - 3), tkRes);

  const passRes = buyTransitPass('month_metro', nov);
  ok('成功购买全网地铁月票（¥220）', passRes.ok && passRes.pass.id === 'month_metro' && getActivePasses(passRes.wallet, nov.getTime()).length === 1, passRes);

  const lowBuy = buyTransitPass('month_all', nov);
  ok('余额不足买 320 元畅行月票时明确拦截并提示差额', !lowBuy.ok && lowBuy.need > 0, lowBuy);

  const balBeforePassRide = loadFareWallet(nov).balance;
  const setPass = settlePassengerTrip(tripMetro, { nowDate: nov, nowMs: nov.getTime() + 1000 });
  ok('有月票时优先按月票 ¥0 核销，不误扣单程票也不扣余额',
    setPass.ok && setPass.payMethod === 'pass' && setPass.paidCash === 0
    && near(setPass.balanceAfter, balBeforePassRide) && setPass.wallet.tickets.length === 1, setPass);

  /* 跨月验证：仅清当月 90 元累计，保留钱包余额、月票与单程票 */
  const decWal = loadFareWallet(dec);
  ok('跨自然月保留钱包余额、有效月票与已购单程票',
    decWal.spent === 0 && decWal.saved === 0 && near(decWal.balance, balBeforePassRide)
    && decWal.passes.length === 1 && decWal.tickets.length === 1, decWal);

  /* 移除月票后，验证单程票双向自动核销 */
  decWal.passes = [];
  saveFareWallet(decWal);
  const reverseMetro = { ok: true, from: '陆家嘴', to: '人民广场', totalKm: 3.1, metroFare: 3, suburbanFare: 0, maglevFare: 0, baseFare: 3, actualFare: 3 };
  const setTk = settlePassengerTrip(reverseMetro, { nowDate: dec, nowMs: dec.getTime() });
  ok('无月票时反向行程同样匹配并核销单程票（¥0）',
    setTk.ok && setTk.payMethod === 'ticket' && setTk.paidCash === 0 && setTk.wallet.tickets.length === 0, setTk);

  /* 验证电子计次票与月满90元余额保底 */
  resetFareWallet(dec);
  creditDriverPay({ eligible: true, total: 220 }, { label: '计次前薪酬' }, dec);
  const cntBuy = buyTransitPass('count35', dec);
  ok('成功购买 35 次电子计次票', cntBuy.ok && cntBuy.wallet.passes[0].remainingRides === 35, cntBuy);
  const setCnt = settlePassengerTrip({ ok: true, from: '龙阳路', to: '滴水湖', totalKm: 52, metroFare: 11, suburbanFare: 0, maglevFare: 0, baseFare: 11 }, { nowDate: dec, nowMs: dec.getTime() });
  ok('电子计次票出站扣 1 次且免付现金', setCnt.ok && setCnt.payMethod === 'count_pass' && setCnt.paidCash === 0 && setCnt.passUsed.remainingRides === 34, setCnt);

  /* keepEconomy 清空月累计不影响余额和计次票 */
  const keepW = resetFareWallet(dec, { keepEconomy: true });
  ok('keepEconomy 清月累计时完整保留余额与计次票', keepW.spent === 0 && keepW.balance > 0 && keepW.passes.length === 1, keepW);

  /* 没钱免除记负、¥100 上限拦截与开车挣钱抵消欠款 */
  resetFareWallet(dec);
  const wZero = loadFareWallet(dec);
  ok('新钱包初始余额为 0，无票且欠款上限为 100', wZero.balance === 0 && DEFAULT_START_BALANCE === 0 && MAX_OVERDRAFT_LIMIT === 100, wZero);

  const gZeroWaive = canBoardTrainWithTicket(wZero, '人民广场', { name: '1号线', badge: '1' });
  ok('余额为 0 未买票时允许免除进车厢并提示负余额与 100 元上限', gZeroWaive.allowed && gZeroWaive.reason === 'overdraft_waiver' && gZeroWaive.waived, gZeroWaive);

  const poorRide = settlePassengerTrip({ ok: true, from: 'A', to: 'C', totalKm: 18, metroFare: 7, suburbanFare: 0, maglevFare: 0, baseFare: 7 }, { nowDate: dec });
  ok('余额 0 乘车出站记为负余额 -7，totalSpent 记 7', poorRide.ok && poorRide.overdraftUsed && poorRide.balanceAfter === -7 && poorRide.debtAfter === 7, poorRide);

  creditDriverPay({ eligible: true, total: 50 }, { label: '短班抵消欠款' }, dec);
  const wAfterPay = loadFareWallet(dec);
  ok('负余额 -7 开车挣 ¥50 自动抵消欠款后余额为 +43', wAfterPay.balance === 43, wAfterPay);

  const gRichNeedTk = canBoardTrainWithTicket(wAfterPay, '人民广场', { name: '1号线', badge: '1' });
  ok('钱包有钱（+43）但未买票时严禁进入车厢', !gRichNeedTk.allowed && gRichNeedTk.reason === 'need_ticket', gRichNeedTk);

  buySingleTicket({ ok: true, from: '人民广场', to: '陆家嘴', totalKm: 3.1, metroFare: 3, suburbanFare: 0, maglevFare: 0, baseFare: 3 }, dec);
  const wWithTk = loadFareWallet(dec);
  const gTkPass = canBoardTrainWithTicket(wWithTk, '人民广场', { name: '1号线', badge: '1' });
  ok('购买本站单程票后检票放行', gTkPass.allowed && gTkPass.reason === 'ticket', gTkPass);

  /* 跨月仍保留负余额；达到 -100 上限严禁再免票进站或赊账买票 */
  resetFareWallet(nov);
  const debtW = loadFareWallet(nov);
  debtW.balance = -99;
  saveFareWallet(debtW);
  const decDebtW = loadFareWallet(dec);
  ok('跨自然月保留负余额 -99（不逃债）', decDebtW.balance === -99, decDebtW);
  const gNearCap = canBoardTrainWithTicket(decDebtW, '人民广场', { name: '1号线', badge: '1' });
  ok('已欠 99 元再免 3 元将超 100 元上限时严格拦截进车厢', !gNearCap.allowed && gNearCap.reason === 'overdraft_limit', gNearCap);
  const odBuyFail = buySingleTicket({ ok: true, from: '人民广场', to: '陆家嘴', totalKm: 3.1, metroFare: 3, suburbanFare: 0, maglevFare: 0, baseFare: 3 }, dec);
  ok('欠费超 100 元上限时禁止免现赊账购票', !odBuyFail.ok && odBuyFail.overdraftLimitExceeded, odBuyFail);

  /* 超程核销单程票并记负余额补差 */
  resetFareWallet(dec);
  const wOdTk = buySingleTicket({ ok: true, from: '人民广场', to: '陆家嘴', totalKm: 3.1, metroFare: 3, suburbanFare: 0, maglevFare: 0, baseFare: 3 }, dec);
  ok('0 元免现赊账购买 3 元单程票成功记负 -3', wOdTk.ok && wOdTk.overdraftUsed && wOdTk.wallet.balance === -3, wOdTk);
  const overRide = settlePassengerTrip({ ok: true, from: '人民广场', to: '浦东1号2号航站楼', totalKm: 40, metroFare: 9, suburbanFare: 0, maglevFare: 0, baseFare: 9 }, { nowDate: dec, ticketUid: wOdTk.ticket.uid });
  ok('超程出站先核销 3 元单程票再补差 6 元，余额变为 -9', overRide.ok && overRide.payMethod === 'ticket' && overRide.overRideDiff === 6 && overRide.balanceAfter === -9, overRide);

  /* 空白钱包导入负余额与票卡应完整保留（不丢欠款） */
  resetFareWallet(dec);
  const mergedDebt = mergeImportedFareWallet({
    month: '2026-12', balance: -42.5, dutyCount: 2, totalEarned: 80, totalSpent: 122.5,
    tickets: [{ uid: 'tk_cloud_1', from: '龙阳路', to: '新场', km: 24, price: 6, purchasedAt: 1 }],
    passes: []
  }, dec, { skipNotify: true });
  ok('新设备初始空白钱包从云端合并负余额 -42.5 完整保留', mergedDebt.balance === -42.5 && mergedDebt.tickets.length === 1 && mergedDebt.dutyCount === 2, mergedDebt);
}

/* ========== 9. 每日签到：每日领取 ¥10、连签跨月、防重领、抵消负余额与云端合并 ========== */
{
  const d1 = new Date(2026, 10, 30, 9, 0, 0);
  const d2 = new Date(2026, 11, 1, 9, 0, 0);
  const dGap = new Date(2026, 11, 3, 9, 0, 0);
  resetFareWallet(d1);

  const st0 = getDailyCheckInStatus(null, d1);
  ok('初始未签到状态可领 ¥10', DAILY_CHECKIN_REWARD === 10 && st0.canCheckIn && !st0.checkedInToday && st0.reward === 10 && st0.streak === 0, st0);

  const c1 = claimDailyCheckIn(d1);
  ok('首次签到成功发放 ¥10 且写入签到流水',
    c1.ok && c1.amount === 10 && c1.balanceAfter === 10 && c1.streak === 1 && c1.totalCheckIns === 1
    && c1.wallet.lastCheckInDate === fareDayKey(d1) && c1.wallet.incomeLog[0].type === 'checkin', c1);

  const c1Dup = claimDailyCheckIn(d1);
  ok('同一自然日不可重复签到', !c1Dup.ok && c1Dup.alreadyClaimed && c1Dup.balanceAfter === 10 && c1Dup.wallet.totalCheckIns === 1, c1Dup);

  const stNext = getDailyCheckInStatus(null, d2);
  ok('次日跨月后可再次签到并继承昨日连签 1 天', stNext.canCheckIn && stNext.streak === 1 && stNext.nextStreak === 2, stNext);

  const c2 = claimDailyCheckIn(d2);
  ok('跨月连续次日签到成功累计 20 元且连签 2 天',
    c2.ok && c2.balanceAfter === 20 && c2.streak === 2 && c2.totalCheckIns === 2, c2);

  const cGap = claimDailyCheckIn(dGap);
  ok('隔天断签后连签重置为 1 天，但累计签到天数继续递增',
    cGap.ok && cGap.balanceAfter === 30 && cGap.streak === 1 && cGap.totalCheckIns === 3, cGap);

  const keepCi = resetFareWallet(dGap, { keepEconomy: true });
  ok('keepEconomy 清空月累计时保留签到天数与余额', keepCi.balance === 30 && keepCi.lastCheckInDate === fareDayKey(dGap) && keepCi.totalCheckIns === 3, keepCi);

  /* 负余额签到自动抵消 */
  resetFareWallet(d1);
  const wDebt = loadFareWallet(d1);
  wDebt.balance = -14;
  saveFareWallet(wDebt);
  const cDebt1 = claimDailyCheckIn(d1);
  ok('欠费 -14 元时签到 +10 自动抵消欠款至 -4', cDebt1.ok && cDebt1.debtOffset === 10 && cDebt1.debtAfter === 4 && cDebt1.balanceAfter === -4, cDebt1);
  const cDebt2 = claimDailyCheckIn(d2);
  ok('次日再签 +10 抵消剩余 4 元欠款后转正至 +6', cDebt2.ok && cDebt2.debtOffset === 4 && cDebt2.debtAfter === 0 && cDebt2.balanceAfter === 6, cDebt2);

  /* 云端/存档合并不可丢签到状态或允许同日再领 */
  resetFareWallet(d2);
  const mEmpty = mergeImportedFareWallet({
    month: '2026-12', balance: 10, dutyCount: 0, totalEarned: 0, totalSpent: 0,
    lastCheckInDate: fareDayKey(d2), checkInStreak: 5, totalCheckIns: 5,
    incomeLog: [{ type: 'checkin', amount: 10, label: '每日签到奖励', detail: '连签 5 天', at: d2.getTime() }]
  }, d2, { skipNotify: true });
  ok('新设备同步只有签到记录的云存档后保留余额/连签并锁定当日不可重领',
    mEmpty.balance === 10 && mEmpty.lastCheckInDate === fareDayKey(d2) && mEmpty.checkInStreak === 5 && !getDailyCheckInStatus(mEmpty, d2).canCheckIn, mEmpty);
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

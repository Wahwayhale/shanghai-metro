/* ------------------------------------------------------------------
   动力学核心单测（58_dynamics.js）

   这个文件第一次做到了「真·require」：58_dynamics.js 末尾有
   `if (typeof module !== 'undefined') module.exports = {...}`，
   所以 node 里直接 require 就能跑，不需要 vm 沙箱，也不需要浏览器。

   对比：tests/regress_* 每套要起浏览器、加载 1.1 MB 产物、等 10 秒构建，
   这里的断言全部在毫秒级完成，因此可以一次跑几百组工况。
   ------------------------------------------------------------------ */
const path = require('path');
const {
  DYN_DEFAULTS, DIFF_MODIFIERS, difficultyProfile, stopPrecisionScore, gradeFromScore, calcSingleRunScore,
  splitTraction, accelFromTraction, integrateSpeed, energyStep,
  notchToLever, notchLabel, driveResponse, comfortStep
} = require(path.join(__dirname, '..', '..', 'parts', '58_dynamics.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ========== splitTraction：手柄与联锁 ========== */

ok('手柄居中 → 无牵引无制动',
  (() => { const r = splitTraction({ lever: 0 }); return r.traction === 0 && r.brake === 0; })(),
  splitTraction({ lever: 0 }));

ok('手柄正 → 牵引',
  near(splitTraction({ lever: 0.7 }).traction, 0.7, 1e-9));

ok('手柄负 → 制动',
  near(splitTraction({ lever: -0.4 }).brake, 0.4, 1e-9));

ok('紧急制动优先于手柄',
  (() => { const r = splitTraction({ lever: 1, eb: true }); return r.brake === 1 && r.traction === 0; })());

ok('ATP 制动优先于手柄',
  (() => { const r = splitTraction({ lever: 1, atpBrake: true }); return r.brake === 1 && r.traction === 0; })());

ok('车门开启 → 牵引封锁并报告一次',
  (() => { const r = splitTraction({ lever: 1, doorsOpen: true }); return r.traction === 0 && r.events.includes('interlock:door'); })());

ok('车门已关 → 不报告联锁',
  (() => { const r = splitTraction({ lever: 1, doorsOpen: false, doorT: 0 }); return r.traction > 0 && r.events.length === 0; })());

ok('受电弓故障 → 牵引封锁',
  (() => { const r = splitTraction({ lever: 1, fault: { type: 'pantograph' } }); return r.traction === 0 && r.events.includes('fault:pantograph'); })());

ok('受电弓已警告过 → 不重复报告',
  (() => { const r = splitTraction({ lever: 1, fault: { type: 'pantograph', warned: true } }); return r.traction === 0 && r.events.length === 0; })());

ok('牵引故障 → 牵引减半',
  near(splitTraction({ lever: 1, fault: { type: 'traction' } }).traction, 0.5, 1e-9));

ok('制动故障 → 制动力降至 70%',
  near(splitTraction({ lever: -1, fault: { type: 'brake' } }).brake, 0.7, 1e-9));

ok('车门故障 → 牵引封锁',
  (() => { const r = splitTraction({ lever: 1, fault: { type: 'door', name: '3 号车门' } }); return r.traction === 0 && r.events.includes('fault:door'); })());

/* ========== accelFromTraction：牵引/制动/阻力/坡道 ========== */

{
  const idle = accelFromTraction({ traction: 0, brake: 0, v: 0, grade: 0 });
  ok('静止无操作 → 加速度约 0', near(idle.a, 0, 1e-9), idle);

  const full = accelFromTraction({ traction: 1, brake: 0, v: 0, grade: 0 });
  /* 废除硬编码 *0.94：v=0、AW0~AW2 应载荷补偿下应精准达到 DYN_DEFAULTS.ACC_MAX */
  const expectA = DYN_DEFAULTS.ACC_MAX;
  ok('全牵引静止 → 加速度精准匹配额定值（无 0.94 魔法乘子）', near(full.a, expectA, 1e-6), { a: full.a, expectA });
  ok('全牵引产生牵引力', full.force > 0, full.force);

  /* 有速度时才有基本阻力 */
  const fullAt5 = accelFromTraction({ traction: 1, brake: 0, v: 5, grade: 0 });
  ok('有速度时阻力使加速度略降', fullAt5.a < expectA, { at0: expectA, at5: fullAt5.a });

  const brakeFull = accelFromTraction({ traction: 0, brake: 1, v: 5, grade: 0 });
  ok('全常用制动 → 加速度为负', brakeFull.a < -0.9, brakeFull.a);
  ok('全常用制动时无牵引力', brakeFull.force === 0);

  const brakeEmg = accelFromTraction({ traction: 0, brake: 1, v: 5, eb: true });
  ok('紧急制动比常用制动更强', brakeEmg.a < brakeFull.a, { emg: brakeEmg.a, srv: brakeFull.a });

  const wet = accelFromTraction({ traction: 0, brake: 1, v: 5, grip: 0.6 });
  ok('雨天附着下降 → 制动力变弱', wet.a > brakeFull.a, { wet: wet.a, dry: brakeFull.a });

  const upGrade = accelFromTraction({ traction: 0, brake: 0, v: 0, grade: 0.02 });
  ok('上坡 → 加速度为负', upGrade.a < 0, upGrade.a);

  const downGrade = accelFromTraction({ traction: 0, brake: 0, v: 5, grade: -0.02 });
  ok('下坡比平道加速度更大', downGrade.a > accelFromTraction({ traction: 0, brake: 0, v: 5, grade: 0 }).a);
}

/* 三段式牵引包络（恒转矩 -> 恒功率 1/v -> 弱磁 1/v^2） */
{
  const low = accelFromTraction({ traction: 1, brake: 0, v: 5 });
  const atV1 = accelFromTraction({ traction: 1, brake: 0, v: DYN_DEFAULTS.V1 });
  const midPow = accelFromTraction({ traction: 1, brake: 0, v: 14 });
  const atV2 = accelFromTraction({ traction: 1, brake: 0, v: DYN_DEFAULTS.V2 });
  const weak = accelFromTraction({ traction: 1, brake: 0, v: 26 });
  ok('恒转矩区 (v<=V1) 保持高加速', low.a > atV1.a - 0.05 && low.a > midPow.a, { low: low.a, atV1: atV1.a });
  ok('恒功率区 (V1<v<=V2) 加速度按 1/v 衰减', midPow.a < atV1.a && midPow.force < atV1.force);
  ok('弱磁自然特性区 (v>V2) 衰减陡峭度高于 1/v', weak.components.traction < atV2.components.traction * (DYN_DEFAULTS.V2 / 26) - 0.01,
    { atV2: atV2.components.traction, weak: weak.components.traction });
}

/* AW0-AW2 应载荷补偿 vs AW3 超载能力退化 + 隧道阻塞Drag + 保持制动 ED/EP */
{
  const empty6A = accelFromTraction({ traction: 1, brake: 0, v: 2, mass: 219000 });
  const norm6A = accelFromTraction({ traction: 1, brake: 0, v: 2, mass: 290000 });
  const crush6A = accelFromTraction({ traction: 1, brake: 0, v: 2, mass: 365000 });
  ok('AW0~AW2 区间应载荷补偿维持牵引加速度一致', near(empty6A.a, norm6A.a, 0.01), { empty: empty6A.a, norm: norm6A.a });
  ok('AW3 超载触及电机电流上限导致加速显著变肉', crush6A.overload === true && crush6A.a < norm6A.a - 0.1, { crush: crush6A.a, norm: norm6A.a });

  const brkNorm = accelFromTraction({ traction: 0, brake: 1, v: 12, mass: 290000 });
  const brkCrush = accelFromTraction({ traction: 0, brake: 1, v: 12, mass: 365000 });
  ok('AW3 超载导致制动减速度下降（制动距离拉长）', brkCrush.a > brkNorm.a + 0.1, { norm: brkNorm.a, crush: brkCrush.a });

  const openRes = accelFromTraction({ traction: 0, brake: 0, v: 22, inTunnel: false });
  const tunRes = accelFromTraction({ traction: 0, brake: 0, v: 22, inTunnel: true });
  ok('进入单洞盾构隧道触发空气阻塞阻力跃升', tunRes.a < openRes.a - 0.01, { open: openRes.a, tun: tunRes.a });

  const edHi = accelFromTraction({ traction: 0, brake: 1, v: 10, eb: false });
  const edLo = accelFromTraction({ traction: 0, brake: 1, v: 0.4, eb: false });
  const ebCut = accelFromTraction({ traction: 0, brake: 1, v: 10, eb: true });
  ok('ED+EP 混合：高速再生为主、极低速转纯空气、EB 切断再生',
    edHi.edForce > edHi.epForce && edLo.edForce === 0 && edLo.epForce > 0 && ebCut.edForce === 0);

  const holdUp = accelFromTraction({ traction: 0, brake: 0, v: 0, grade: 0.03, holdingBrake: true });
  const freeUp = accelFromTraction({ traction: 0, brake: 0, v: 0, grade: 0.03, holdingBrake: false });
  ok('保持制动在 30‰ 上坡静止防溜（净加速度=0），无保持制动则顺坡滑落', holdUp.a === 0 && freeUp.a < -0.25, { holdUp: holdUp.a, freeUp: freeUp.a });
}

/* 阻力随速度增长 */
{
  const r0 = accelFromTraction({ traction: 0, brake: 0, v: 0.001 });
  const r60 = accelFromTraction({ traction: 0, brake: 0, v: 20 });
  ok('高速时基本阻力更大', r60.a < r0.a, { v0: r0.a, v20: r60.a });
}

/* ========== integrateSpeed：双向速度积分与制动零速停稳 ========== */

ok('制动到负速度 → 钳为 0', integrateSpeed({ v: 0.5, a: -5, brake: 1, dt: 0.1 }) === 0);
ok('无制动无保持制动 + 负加速度 → 允许积分至负速度（坡道溜逸）',
  integrateSpeed({ v: 0.1, a: -0.4, brake: 0, dt: 1.0 }) < -0.2);
ok('保持制动激活时低速/跨零 → 停稳于 0',
  integrateSpeed({ v: 0.05, a: -0.3, brake: 0, holdingBrake: true, dt: 0.2 }) === 0);
ok('正常加速 → 线性增长',
  near(integrateSpeed({ v: 10, a: 1, brake: 0, dt: 0.5 }), 10.5, 1e-9));
ok('低速且有制动 → 直接归零',
  integrateSpeed({ v: 0.01, a: -0.1, brake: 1, dt: 0.1 }) === 0);

/* ========== 参数可覆盖（不依赖全局常量） ========== */
{
  const custom = accelFromTraction({ traction: 1, brake: 0, v: 0, mu: 1.0 }, { ACC_MAX: 3.0 });
  ok('常量可被入参覆盖', custom.a > 2.5, custom.a);
}

/* ========== P3-1 轮轨黏着 / 空转 ========== */
{
  const dry = accelFromTraction({ traction: 1, brake: 0, v: 0, mu: 0.33 });
  ok('干燥轨面全牵引不空转', dry.slip === false, dry);
  ok('干燥轨面加速度精准匹配 DYN_DEFAULTS.ACC_MAX', near(dry.a, DYN_DEFAULTS.ACC_MAX, 0.01), dry.a);

  const rain = accelFromTraction({ traction: 1, brake: 0, v: 0, mu: 0.12 });
  ok('雨天湿滑轨面 μ=0.12 满牵引触发空转', rain.slip === true, rain);
  ok('空转时牵引力被黏着极限压住',
    rain.force < dry.force && rain.force <= rain.adhesion, { force: rain.force, adh: rain.adhesion });
  ok('空转时加速度出现平台（显著低于干燥）', rain.a < dry.a - 0.25, { rain: rain.a, dry: dry.a });

  /* 平台：牵引手柄继续加大，加速度不再增加 */
  const r80 = accelFromTraction({ traction: 0.9, brake: 0, v: 0, mu: 0.14 });
  const r95 = accelFromTraction({ traction: 0.98, brake: 0, v: 0, mu: 0.14 });
  const r100 = accelFromTraction({ traction: 1.0, brake: 0, v: 0, mu: 0.14 });
  ok('较低手柄级位下可保持不空转', accelFromTraction({ traction: 0.7, brake: 0, v: 0, mu: 0.14 }).slip === false);
  ok('超过黏着后 0.98 与 1.0 加速度相同（平台）',
    near(r95.a, r100.a, 1e-9), { a95: r95.a, a100: r100.a });
  ok('空转后受动摩擦惩罚低于未空转上限', r100.a < accelFromTraction({ traction: 0.85, brake: 0, v: 0, mu: 0.14 }).a + 0.01, { a100: r100.a });

  /* 低黏着下制动也受限 */
  const icy = accelFromTraction({ traction: 0, brake: 1, v: 5, eb: true, mu: 0.05 });
  ok('极低黏着时紧急制动被限制在 μg', icy.a > -0.6, icy.a);
}

/* ========== P3-2 能量积分与再生回馈 ========== */
{
  /* 恒定牵引力 200 kN、10 m/s、60 s：
     解析值 = 200000 × 10 × 60 / 3.6e6 = 33.333 kWh */
  const F = 200000, v = 10, dt = 0.001, T = 60;
  let eT = 0, eR = 0;
  for (let t = 0; t < T; t += dt) {
    const e = energyStep({ force: F, v, dt });
    eT += e.traction;
  }
  const analytic = F * v * T / 3.6e6;
  ok('牵引能耗积分与解析解偏差 < 0.1%',
    Math.abs(eT - analytic) / analytic < 1e-3, { eT, analytic });
  ok('恒定牵引 200 kN / 10 m/s / 60 s ≈ 33.33 kWh', near(eT, 33.333, 0.01), eT);

  /* 再生：100 kN 制动力、15 m/s、30 s、效率 0.85 */
  for (let t = 0; t < 30; t += dt) {
    const e = energyStep({ regenForce: 100000, v: 15, dt, regenEff: 0.85 });
    eR += e.regen;
  }
  const analyticR = 100000 * 15 * 30 / 3.6e6 * 0.85;
  ok('再生回馈积分与解析解偏差 < 0.1%',
    Math.abs(eR - analyticR) / analyticR < 1e-3, { eR, analyticR });
  ok('回馈小于牵引（效率损失）', eR < 100000 * 15 * 30 / 3.6e6, eR);
}

/* ========== 批量工况：1000 次加速度计算 ========== */
{
  const t0 = Date.now();
  let sum = 0;
  for (let i = 0; i < 1000; i++) {
    sum += accelFromTraction({ traction: (i % 100) / 100, brake: 0, v: i % 30 }).a;
  }
  const ms = Date.now() - t0;
  ok('1000 组工况计算无异常', isFinite(sum) && Math.abs(sum) < 1e6, sum);
  ok('1000 组工况耗时 < 50 ms', ms < 50, ms + 'ms');
}

/* ========== C-NOTCH：级位映射、惯性响应与舒适度 ========== */
{
  ok('级位映射覆盖牵引、零位与制动',
    notchToLever(4) === 1 && notchToLever(0) === 0 && near(notchToLever(-7), -1, 1e-12));
  ok('非整数级位先取整', notchToLever(3.8) === 0.75 && near(notchToLever(-3.8), -3 / 7, 1e-12));
  ok('级位名称覆盖 P/N/B/EB',
    notchLabel(2) === 'P2' && notchLabel(0) === 'N' && notchLabel(-5) === 'B5' && notchLabel(-5, true) === 'EB');

  const start = { traction: 0, brake: 0 };
  const traction = driveResponse(start, { traction: 1, brake: 0 }, 0.1);
  const tractionExpected = 1 - Math.exp(-0.1 / 0.55);
  ok('牵引上升使用 0.55 s 惯性', near(traction.traction, tractionExpected, 1e-12), traction);
  const brake = driveResponse(start, { traction: 0, brake: 1 }, 0.1);
  ok('制动上升使用 0.85 s 惯性', near(brake.brake, 1 - Math.exp(-0.1 / 0.85), 1e-12), brake);
  const release = driveResponse({ traction: 0.8, brake: 0.8 }, { traction: 0, brake: 0 }, 0.1);
  ok('缓解使用 0.70 s 惯性且响应保持单调',
    near(release.traction, 0.8 * Math.exp(-0.1 / 0.7), 1e-12)
      && release.traction < 0.8 && release.traction > 0
      && release.brake < 0.8 && release.brake > 0, release);
  ok('紧急制动直通且不修改输入',
    (() => {
      const prev = { traction: 0.2, brake: 0.1 };
      const r = driveResponse(prev, { traction: 0, brake: 0.4 }, 0.1, { eb: true });
      return r.brake === 1 && prev.brake === 0.1;
    })());
  ok('非正 dt 返回原响应',
    (() => {
      const r = driveResponse({ traction: 0.3, brake: 0.4 }, { traction: 1, brake: 1 }, 0);
      return r.traction === 0.3 && r.brake === 0.4;
    })());

  const filtered = comfortStep(0, 1, 0.1, { jerk: 0, comfort: 100 });
  const jerkExpected = 10 * (1 - Math.exp(-0.1 / 0.4));
  ok('冲击度按 0.4 s 滤波', near(filtered.jerk, jerkExpected, 1e-12), filtered);
  const penalty = comfortStep(0, 1, 0.1, { jerk: 1.25, comfort: 50 });
  const penaltyJerk = 1.25 + (10 - 1.25) * (1 - Math.exp(-0.1 / 0.4));
  ok('超限冲击按 6/s 扣减舒适度',
    near(penalty.comfort, 50 - (penaltyJerk - 0.75) * 0.1 * 6, 1e-12), penalty);
  ok('平稳运行舒适度按 1.5/s 回升并夹紧上限',
    comfortStep(0, 0, 1, { jerk: 0, comfort: 99.6 }).comfort === 100);
  ok('舒适度夹紧下限且非正 dt 保留原状态',
    (() => {
      const low = comfortStep(0, 100, 1, { jerk: 100, comfort: 1 });
      const same = comfortStep(0, 1, 0, { jerk: 0.2, comfort: 80 });
      return low.comfort === 0 && same.jerk === 0.2 && same.comfort === 80;
    })());
}

/* ========== 难度手感、停站容差与 ATO 评分边界 ========== */
{
  const easy = difficultyProfile('easy');
  const norm = difficultyProfile('normal');
  const hard = difficultyProfile('hard');
  ok('标准难度维持标定基线零偏移',
    norm.muScale === 1 && norm.tractionTauScale === 1 && norm.brakeTauScale === 1
      && norm.stopFullTol === 0.35 && norm.stopSlope === 26 && norm.jerkLimit === 0.75);
  ok('硬核制动滞后高于标准、新手更灵敏',
    hard.brakeTauScale > norm.brakeTauScale && easy.brakeTauScale < norm.brakeTauScale);
  ok('硬核粘着更严、新手更高',
    hard.muScale < norm.muScale && easy.muScale > norm.muScale);

  const brkEasy = driveResponse({ traction: 0, brake: 0 }, { traction: 0, brake: 1 }, 0.2, { brakeTauScale: easy.brakeTauScale }).brake;
  const brkNorm = driveResponse({ traction: 0, brake: 0 }, { traction: 0, brake: 1 }, 0.2, { brakeTauScale: norm.brakeTauScale }).brake;
  const brkHard = driveResponse({ traction: 0, brake: 0 }, { traction: 0, brake: 1 }, 0.2, { brakeTauScale: hard.brakeTauScale }).brake;
  ok('同一步长下制动建立速度：新手 > 标准 > 硬核', brkEasy > brkNorm && brkNorm > brkHard, { brkEasy, brkNorm, brkHard });

  const comfHard = comfortStep(0, 0.28, 0.4, { jerk: 0.70, comfort: 80 }, { jerkLimit: hard.jerkLimit });
  const comfEasy = comfortStep(0, 0.28, 0.4, { jerk: 0.70, comfort: 80 }, { jerkLimit: easy.jerkLimit });
  ok('同冲击度下硬核扣舒适度而新手恢复', comfHard.comfort < 80 && comfEasy.comfort > 80, { hard: comfHard.comfort, easy: comfEasy.comfort });

  ok('0.42 m 停站误差在三档难度区分得分',
    stopPrecisionScore(0.42, 'easy') === 100
      && stopPrecisionScore(0.42, 'normal') < 100
      && stopPrecisionScore(0.42, 'hard') < stopPrecisionScore(0.42, 'normal'));

  const sManual = calcSingleRunScore({ avgStop: 99, avgPunc: 98, penalties: 0, atoShare: 0 });
  const sAtoFull = calcSingleRunScore({ avgStop: 100, avgPunc: 100, penalties: 0, atoShare: 1 });
  const sAtoLow = calcSingleRunScore({ avgStop: 98, avgPunc: 98, penalties: 0, atoShare: 0.20 });
  const sUnfixed = calcSingleRunScore({ avgStop: 100, avgPunc: 100, penalties: 0, atoShare: 0, unfixedFaults: 1 });
  ok('纯手动驾驶可获 S 级', sManual.grade === 'S' && !sManual.atoCapped, sManual);
  ok('全程 ATO 辅助最高封顶 B 级 (78)', sAtoFull.score === 78 && sAtoFull.grade === 'B' && sAtoFull.atoCapped, sAtoFull);
  ok('短时 ATO (<=25%) 不触发封顶', !sAtoLow.atoCapped && sAtoLow.score === 98, sAtoLow);
  ok('终到未处置故障扣除 8 分', sUnfixed.score === 92 && sUnfixed.faultDeduct === 8, sUnfixed);

  /* ========== Phase 4.2 双赛道评分与旁路/HSCB/隔离门联锁 ========== */
  const stdAto = calcSingleRunScore({ avgStop: 100, avgPunc: 100, penalties: 0, atoShare: 1.0, dutyTrack: 'standard_duty' });
  ok('标准正线值乘赛道合规使用 ATO 可拿满分 S 级', stdAto.score === 100 && stdAto.grade === 'S' && !stdAto.atoCapped, stdAto);
  const stdWrongDoor = calcSingleRunScore({ avgStop: 100, avgPunc: 100, penalties: 0, atoShare: 1.0, dutyTrack: 'standard_duty', wrongSideCount: 1 });
  ok('侧式站台侧向开错门红牌大幅拉低作业评价分', stdWrongDoor.score < 93 && stdWrongDoor.grade !== 'S', stdWrongDoor);
  const masterS = calcSingleRunScore({ avgStop: 99, avgPunc: 96, penalties: 0, atoShare: 0, dutyTrack: 'manual_master', avgComfort: 96, regenShare: 0.45 });
  ok('手动控车大师赛高对标/舒适/回馈可达 S≥94', masterS.score >= 94 && masterS.grade === 'S', masterS);
  const masterAto = calcSingleRunScore({ avgStop: 100, avgPunc: 100, penalties: 0, atoShare: 0.12, dutyTrack: 'manual_master', avgComfort: 100, regenShare: 0.5 });
  ok('手动控车大师赛 ATO>5% 封顶 70 (C)', masterAto.score === 70 && masterAto.grade === 'C' && masterAto.atoCapped, masterAto);
  ok('全游戏评级门槛统一为 94/85/74/60',
    gradeFromScore(94) === 'S' && gradeFromScore(93) === 'A'
      && gradeFromScore(85) === 'A' && gradeFromScore(84) === 'B'
      && gradeFromScore(74) === 'B' && gradeFromScore(73) === 'C'
      && gradeFromScore(60) === 'C' && gradeFromScore(59) === 'D');
  ok('各单趟赛道均输出可读评分规则说明 ruleSummary',
    Boolean(sManual.ruleSummary && stdAto.ruleSummary && masterS.ruleSummary));
  ok('HSCB 跳闸切断牵引而投入车门旁路可带门动车',
    splitTraction({ lever: 1, hscbTripped: true }).traction === 0
      && splitTraction({ lever: 1, doorsOpen: true, doorBypass: true }).traction > 0.9
      && splitTraction({ lever: 1, fault: { type: 'door', doorId: '3-2' }, isolatedDoors: ['3-2'] }).traction > 0.9);
  ok('splitTraction 严格钳制手柄在 [0, 1]，杜绝超 100% 异常加力',
    splitTraction({ lever: 1.3 }).traction === 1 && splitTraction({ lever: -1.5 }).brake === 1);
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

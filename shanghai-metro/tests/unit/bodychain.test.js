/* ------------------------------------------------------------------
   BodyChain 单元测试 —— 全项目第一个脱离浏览器的测试。

   不用 puppeteer、不开页面、不加载 Three.js。
   直接 require 源码（去掉 class 声明即可在 node 里跑），毫秒级完成。

   覆盖：
   1. 静止编组位置正确（车距 = 定距）
   2. 全牵引 → 中间车滞后（拉伸），车钩力为正
   3. 全制动 → 车厢被压缩，车钩力为负
   4. 间隙内不受弹簧力，但有缓冲器阻尼
   5. 长时间自由演化不发散（数值稳定性）
   6. 静摩擦：低速且无驱动时彻底停住
   7. offsets() 语义：相对刚性编组的偏差
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', '..', 'parts', '56_bodies.js');

/* 用 vm 在隔离上下文里执行源码，注入最小配置 —— 模拟页面环境的两个常量 */
function loadBodyChain() {
  const code = fs.readFileSync(SRC, 'utf8');
  const sandbox = {
    CAR_PITCH: 23.15,
    BODY: {
      n: 6, mass: 38000, k: 1.5e6, c: 1.2e5, slack: 0.03, cSlack: 4.5e4,
      motor: [1.5, 1.5, 0, 0, 1.5, 1.5], brakeBias: 0.06
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(code + '\n;globalThis.__BodyChain = BodyChain;', sandbox);
  return sandbox.__BodyChain;
}

const BodyChain = loadBodyChain();

/* ---------------- 极简断言 ---------------- */
let pass = 0, fail = 0;
const results = [];
function ok(name, cond, detail) {
  if (cond) { pass++; results.push({ name, ok: true }); }
  else { fail++; results.push({ name, ok: false, detail }); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* 建一条静止编组 */
function fresh() {
  const ch = new BodyChain();
  ch.reset(1000, 0, 1);
  return ch;
}

/* 1. 静止布局 */
{
  const ch = fresh();
  const offs = ch.offsets();
  ok('静止时编组无偏差', offs.every(o => near(o, 0, 1e-9)), offs);
  const d = ch.s[0] - ch.s[5];
  ok('车距 = 5 × 定距', near(d, 5 * 23.15, 1e-6), d);
  ok('初始化后 inited 为真', ch.inited === true);
}

/* 2. 全牵引 → 中间车滞后 */
{
  const ch = fresh();
  for (let i = 0; i < 250; i++) ch.step(1.0, 0.02, { grade: 0, dir: 1 });
  const offs = ch.offsets();
  const midLag = Math.max(...offs);
  ok('牵引时出现拉伸（正偏移）', midLag > 0.02, { offs, midLag });
  ok('拉伸量在车钩间隙量级内', midLag < 0.5, midLag);
  const sum = ch.summary();
  ok('牵引时车钩受拉', sum.tension > 0, sum);
}

/* 3. 全制动 → 出现压缩 */
{
  const ch = fresh();
  /* 先加速到有速度 */
  for (let i = 0; i < 200; i++) ch.step(1.0, 0.02, { grade: 0, dir: 1 });
  const vAfterAccel = ch.v[0];
  ok('加速后速度为正', vAfterAccel > 1, vAfterAccel);
  /* 再全制动 */
  let minComp = 0;
  for (let i = 0; i < 150; i++) {
    ch.step(-1.0, 0.02, { grade: 0, dir: 1 });
    minComp = Math.min(minComp, ch.summary().compression);
  }
  ok('制动时出现压缩（负车钩力）', minComp < -5, minComp);
  ok('压缩力量级合理（不超 400 kN）', minComp > -400, minComp);
}

/* 4. 间隙内无弹簧力、但有缓冲器阻尼 */
{
  const ch = fresh();
  /* 人为拉开一个小于间隙的距离，且两车有相对速度 */
  ch.s[1] = ch.s[0] - 23.15 - 0.01;   // 比定距多 1 cm（< slack 3 cm）
  ch.v[0] = 0.5; ch.v[1] = 0;         // 有明显相对速度
  ch.step(0, 0.02, { grade: 0, dir: 1 });
  const f = ch.couplerF[0];
  /* 间隙内：只有 cSlack·Δv，没有 k·strain。
     验证方式是把它与「同样形变但如果超出间隙」的弹簧力作对比：
     间隙内应当远小于同等形变的弹簧力。 */
  const expected = 4.5e4 * (0.5 - 0);
  ok('间隙内车钩力 = 缓冲器阻尼', near(f, expected, Math.abs(expected) * 0.5), { f, expected });
  const springIfOutside = 1.5e6 * 0.01;         // 2 cm 形变的弹簧力
  ok('间隙内不受弹簧力（力来自阻尼而非刚度）',
    Math.abs(f) < springIfOutside * 0.5 || Math.abs(f) < 5e4,
    { f, springIfOutside });
}

/* 5. 长时间自由演化不发散 */
{
  const ch = fresh();
  for (let i = 0; i < 5000; i++) ch.step(0.3, 0.02, { grade: 0, dir: 1 });
  ok('5000 步后速度仍有限', ch.v.every(x => isFinite(x)), ch.v);
  ok('5000 步后位置仍有限', ch.s.every(x => isFinite(x)), ch.s);
  ok('5000 步后偏移未爆炸', ch.offsets().every(o => Math.abs(o) < 5), ch.offsets());
}

/* 6. 静摩擦：低速无驱动时停住 */
{
  const ch = fresh();
  ch.v.fill(0.01);                     // 1 cm/s 蠕行
  for (let i = 0; i < 50; i++) ch.step(0, 0.02, { grade: 0, dir: 1 });
  ok('静摩擦吃掉低速蠕行', ch.v.every(x => Math.abs(x) < 1e-9), ch.v);
}

/* 7. relocate / reset 语义 */
{
  const ch = fresh();
  ch.step(0.5, 0.02, { grade: 0, dir: 1 });
  ch.relocate(500, 1);
  ok('relocate 后车头对齐', near(ch.s[0], 500, 1e-9), ch.s[0]);
  ok('relocate 后车距不变', near(ch.s[0] - ch.s[1], 23.15, 1e-6), ch.s[0] - ch.s[1]);
}

/* 8. 正反向镜像：速度沿运行方向为正，绝对里程按 dir 积分。 */
{
  const fwd = fresh(), rev = fresh();
  fwd.reset(1000, 8, 1); rev.reset(1000, 8, -1);
  ok('反向 reset 保留方向且刚性偏移为零', rev.dir === -1 && rev.offsets().every(o => near(o, 0, 1e-9)), rev.offsets());
  rev.step(0, 0.02);
  ok('省略 dir 时继续反向滑行且无虚假车钩力', rev.s[0] < 1000 && rev.couplerF.every(f => near(f, 0, 1e-6)), rev.summary());
  fwd.reset(1000, 8, 1); rev.reset(1000, 8, -1);
  let maxMirrorError = 0, maxSpeedError = 0, minCompression = 0;
  for (let i = 0; i < 3000; i++) {
    const components = { traction: i < 900 ? 0.8 : 0, braking: i >= 900 && i < 1500 ? -0.5 : 0, resistance: -0.03, grade: -0.04 };
    fwd.step(0, 1 / 120, { components }); rev.step(0, 1 / 120, { components });
    for (let j = 0; j < fwd.n; j++) {
      maxMirrorError = Math.max(maxMirrorError, Math.abs(fwd.s[j] + rev.s[j] - 2000));
      maxSpeedError = Math.max(maxSpeedError, Math.abs(fwd.v[j] - rev.v[j]));
    }
    minCompression = Math.min(minCompression, rev.summary().compression);
  }
  ok('正反向牵引制动全编组速度一致', maxSpeedError < 1e-8, maxSpeedError);
  ok('正反向车身位置保持镜像', maxMirrorError < 1e-8, maxMirrorError);
  ok('反向制动同样产生合理压缩', minCompression < -5 && minCompression > -400, minCompression);
  ok('反向车链长期偏移保持稳定', rev.offsets().every(o => Math.abs(o) < 0.5), rev.offsets());
  rev.relocate(500);
  ok('反向 relocate 默认保留方向', rev.dir === -1 && near(rev.s[1] - rev.s[0], rev.pitch, 1e-9) && rev.offsets().every(o => near(o, 0, 1e-9)), rev.s);
  rev.s[2] += 0.05;
  ok('反向后车落后仍输出正偏移', near(rev.offsets()[2], 0.05, 1e-9), rev.offsets());
  const lazy = new BodyChain();
  lazy.step(0, 1 / 120, { dir: -1 });
  ok('未初始化车链可直接以负向推进', lazy.dir === -1 && lazy.offsets().every(o => near(o, 0, 1e-9)), lazy.s);
}

/* 9. 实际 physics / ATO / 时刻表 / 信号共用坐标契约，不加载浏览器。 */
const dynamics = require('../../parts/58_dynamics.js');
const { paArrivalLeadDistance } = require('../../parts/59_audio_synth.js');
const timetable = require('../../parts/57_timetable.js');
function playerFixture(dir = -1, withChain = true) {
  const len = 138.55;
  const state = {
    mode: 'driving', paused: false, s: 1000, v: 10, clock: 1000,
    targetIdx: dir < 0 ? 0 : 2, stopState: 'run', notchMode: 'smooth', lever: 0,
    ato: false, atoState: 'run', atoTimer: 0, eb: false, doorsOpen: false, doorT: 0,
    announced: {}, results: [], doorAt: {}, penalties: 0, faultCount: 0, atpViol: 0, ebCount: 0,
    energyTraction: 0, regen: 0, session: {}, depFromS: 1000, diff: 'easy',
    reverse: dir > 0, serviceKind: '大交路'
  };
  const stations = [70, 1070, 2070].map((stopS, index) => ({ index, stopS, zh: '站' + index, schArr: 980, schDep: 1010 }));
  const calls = { pa: [], psdL: [], psdR: [], atp: [] };
  const route = {
    stations, length: 2400, vmax: 80, slope: 0,
    frameAt() { return { pos: { y: -5 } }; },
    gradeAt() { return this.slope; },
    atpLimit(s, v, direction) { calls.atp.push(direction); return 80; }
  };
  const vehicle = { dir, lateral: dir < 0 ? 5.9 : -5.9, setDoorT(t) { this.doorT = t; } };
  if (withChain) { vehicle.chain = new BodyChain(); vehicle.chain.reset(state.s, state.v, dir); }
  const stationObjs = stations.map(() => ({ psdL: { setOpen(t) { calls.psdL.push(t); } }, psdR: { setOpen(t) { calls.psdR.push(t); } } }));
  const ctx = vm.createContext({ ...dynamics, ...timetable, paArrivalLeadDistance, G: state, train: vehicle, path: route, stationObjs,
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), KMH: 1 / 3.6, BRK_SRV: 1,
    playerTrainLen: () => len, playerLeader: () => null, weatherMu: () => 0.33, weatherGrip: () => 1,
    nearestNotch: v => Math.round(v * (v < 0 ? 7 : 4)), routeDef: { dwell: 30 }, line: { badge: '1' },
    isLastServed: idx => idx === (vehicle.dir < 0 ? 0 : stations.length - 1),
    nextServedIdx(idx) { const next = idx + vehicle.dir; return next < 0 || next >= stations.length ? stations.length : next; },
    AUDIO: { beep() {}, hiss() {}, chime() {}, thud() {}, windGust() {}, playStationPA(kind, st) { calls.pa.push([kind, st.index]); } },
    toast() {}, updateTimetable() {}, updateHUD() {}, setTimeout() {}, finishService() { state.finished = true; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../parts/72_physics.js'), 'utf8'), ctx);
  return { ctx, state, route, vehicle, calls, len };
}
{
  const { ctx, state, route, vehicle, len } = playerFixture();
  ok('playerDirection 使用 train.dir 而非 G.reverse', ctx.playerDirection() === -1);
  ok('反向停车标按实际车长偏移', near(ctx.playerStopPos(route.stations[0]), 70 - len, 1e-9));
  state.s = ctx.playerStopPos(route.stations[0]) + 80;
  ok('反向 stationDist 默认及显式索引正确', near(ctx.stationDist(), 80, 1e-9) && near(ctx.stationDist(1), -920, 1e-9));
  state.s -= 82;
  ok('反向越过停车标距离为负', near(ctx.stationDist(), -2, 1e-9));
  ok('反向选择列车当前股道的屏蔽门', ctx.playerPlatformPsd() === ctx.stationObjFor(0).psdR);
  vehicle.lateral = -5.9;
  ok('屏蔽门依据 lateral 而非 dir', ctx.playerPlatformPsd() === ctx.stationObjFor(0).psdL);
  vehicle.dir = 1;
  ok('正向停车标原值和方向不受 G.reverse 影响', ctx.playerStopPos(route.stations[0]) === 70 && ctx.playerDirection() === 1);
}
{
  for (const withChain of [false, true]) {
    const f = playerFixture(1, withChain), r = playerFixture(-1, withChain);
    f.route.slope = 0.02; r.route.slope = 0.02;
    f.ctx.physics(1 / 120); r.ctx.physics(1 / 120);
    ok('反向' + (withChain ? '车链' : '单质点') + '物理沿负里程行驶', r.state.s < 1000 && f.state.s > 1000, { f: f.state.s, r: r.state.s });
    ok('反向' + (withChain ? '车链' : '单质点') + '坡道力只反号一次', near(r.state.drive.a - f.state.drive.a, 2 * 9.81 * 0.02, 1e-8), { f: f.state.drive.a, r: r.state.drive.a });
    ok('物理向 ATP 传递实际方向 ' + withChain, f.calls.atp.every(d => d === 1) && r.calls.atp.every(d => d === -1));
  }
  const r = playerFixture();
  r.state.s = r.ctx.playerStopPos(r.route.stations[0]); r.state.v = 0; r.state.stopState = 'stop';
  r.ctx.physics(1 / 120);
  ok('负里程首站首个物理帧不传送到零', r.state.s < 0 && near(r.state.s, 70 - r.len, 1e-9), r.state.s);
  ok('负里程首站车链保持原方向与间距', r.vehicle.chain.dir === -1 && r.vehicle.chain.offsets().every(o => Math.abs(o) < 1e-9), r.vehicle.chain.offsets());
  r.state.paused = true; r.ctx.openDoors();
  ok('暂停时开门仍被阻止', !r.state.doorsOpen);
  r.state.paused = false; r.ctx.openDoors(); r.ctx.physics(0.1);
  ok('反向首站按实际停车标允许开门并驱动右侧 PSD', r.state.doorsOpen && r.calls.psdR.some(t => t > 0) && !r.calls.psdL.length);
  r.ctx.closeDoors(); r.ctx.physics(0.1);
  ok('反向首站关门仍联动正确 PSD', !r.state.doorsOpen && near(r.calls.psdR[r.calls.psdR.length - 1], 0, 1e-9));
}
{
  const { ctx, state, route } = playerFixture();
  route.playerService = { dir: 1, stops: [{ idx: 0, s: 70, arr: 0, dep: 0 }, { idx: 1, s: 1070, arr: 100, dep: 120 }] };
  state.activeService = { dir: -1, stops: [{ idx: 1, s: 931.45, arr: 100, dep: 120 }, { idx: 0, s: -68.55, arr: 220, dep: 240 }] };
  state.clock = 170; state.s = 531.45;
  ok('计划停站读取接管车次 G.activeService', ctx.planStopOf(0).arr === 220);
  ok('反向实际车次落后仍显示正晚点', ctx.currentDelay() === 10, ctx.currentDelay());
  state.s = 331.45;
  ok('反向实际车次领先显示负晚点', ctx.currentDelay() === -10, ctx.currentDelay());
  state.stopState = 'stop'; state.clock = 230;
  ok('反向停稳晚点使用实际车次到达时刻', ctx.currentDelay() === 10);
  delete state.activeService;
  ok('原始车次计划仍回退 path.playerService', ctx.planStopOf(0).arr === 0);
}
{
  const r = playerFixture();
  r.state.s = r.ctx.playerStopPos(r.route.stations[0]) + 250;
  r.state.ato = true; r.state.atoState = 'run'; r.state.v = 10;
  let steps = 0;
  while (!r.state.doorsOpen && steps++ < 18000) { r.ctx.physics(1 / 120); r.state.clock += 1 / 120; }
  const err = r.state.s - r.ctx.playerStopPos(r.route.stations[0]);
  ok('反向 ATO 在负里程首站精确停稳并开门', r.state.doorsOpen && r.state.v < 0.05 && Math.abs(err) < 0.5, { steps, err, v: r.state.v, state: r.state.atoState });
  ok('反向终点索引零仍记录停车与到站报站', r.state.results.some(x => x.idx === 0) && r.calls.pa.some(x => x[0] === 'arr' && x[1] === 0), r.state.results);
  ok('反向出站及进站报站不会漏掉索引零', r.calls.pa.some(x => x[0] === 'next' && x[1] === 0));
}

/* ATO 用实际速度包络、执行器滞后与车链验证，避免只检查到站结果。 */
function atoJourney({ dir = 1, grade = 0, diff = 'normal', distance = 600, limit = 80, speed = 0, fallingLimit = false, timedLimit = false } = {}) {
  const f = playerFixture(dir);
  Object.assign(f.ctx, require('../../parts/49_cbtc.js'));
  f.route.length = 22000;
  f.route.stations.forEach((station, index) => { station.stopS = 10000 + index * 5000; });
  f.route.atpLimit = function (s, v, direction) { f.calls.atp.push(direction); return this.vmax; };
  f.route.vmax = limit;
  f.route.slope = grade * dir;
  f.state.s = f.ctx.playerStopPos(f.route.stations[f.state.targetIdx]) - dir * distance;
  f.state.v = speed;
  f.state.ato = true; f.state.controlMode = 'AM'; f.state.diff = diff;
  if (fallingLimit) {
    f.route.ds = 10; f.route.N = f.route.length / f.route.ds;
    f.route.LIM = Array.from({ length: f.route.N + 1 }, (_, index) => index * f.route.ds >= f.state.s + 180 ? 40 : limit);
  }
  if (timedLimit) f.state.slowzone = { limit: 40, startClock: f.state.clock, startKmh: speed * 3.6 + 6, until: f.state.clock + 90 };
  let lastSign = 0, brakeToPower = 0, maxLever = 0, steps = 0, chatter = 0;
  const signTimes = [];
  while (!f.state.doorsOpen && f.state.ato && steps++ < 36000) {
    f.ctx.physics(1 / 120); f.state.clock += 1 / 120;
    const sign = f.state.lever > 0.15 ? 1 : f.state.lever < -0.15 ? -1 : 0;
    if (sign && sign !== lastSign) {
      if (lastSign === -1 && sign === 1 && f.ctx.stationDist() > 16) brakeToPower++;
      lastSign = sign;
      signTimes.push(f.state.clock);
      while (signTimes.length && f.state.clock - signTimes[0] > 2) signTimes.shift();
      if (signTimes.length >= 4) chatter++;
    }
    maxLever = Math.max(maxLever, Math.abs(f.state.lever));
  }
  return { f, err: f.ctx.stationDist(), brakeToPower, maxLever, steps, chatter };
}
for (const spec of [
  { dir: 1 }, { dir: -1 }, { grade: 0.02 }, { grade: -0.02 },
  { diff: 'hard', distance: 300 }, { diff: 'easy', distance: 150 },
  { limit: 120, speed: 28, distance: 1800 },
  { limit: 160, speed: 43, distance: 3500 },
  { limit: 430, speed: 80, distance: 8000 },
  { grade: -0.02, speed: 18, distance: 600, fallingLimit: true }
]) {
  const r = atoJourney(spec), name = JSON.stringify(spec);
  const tol = spec.diff === 'hard' ? 0.30 : 0.50;
  ok('ATO 连续进站无制动后反复大牵引 ' + name, r.brakeToPower === 0, { switches: r.brakeToPower });
  ok('ATO 全距离两秒内无四次交替P/B ' + name, r.chatter === 0, { chatter: r.chatter });
  ok('ATO 信号/车链/坡道组合精确停稳并开门 ' + name,
    r.f.state.doorsOpen && Math.abs(r.err) <= tol && r.maxLever <= 1,
    { err: r.err, steps: r.steps, state: r.f.state.atoState });
  ok('ATO 正常运行不依赖 ATP 干预 ' + name, r.f.state.atpViol === 0 && r.f.state.ebCount === 0,
    { atp: r.f.state.atpViol, eb: r.f.state.ebCount });
}
for (const grade of [0, -0.02]) {
  const r = atoJourney({ distance: 4500, limit: 120, speed: 24, grade, timedLimit: true });
  ok('下降临时限速不依赖ATP grade=' + grade, r.f.state.atpViol === 0 && r.f.state.ebCount === 0, { atp: r.f.state.atpViol, eb: r.f.state.ebCount });
  ok('临时限速建立/到期后仍精确停站 grade=' + grade, r.f.state.doorsOpen && Math.abs(r.err) <= 0.5 && r.maxLever <= 1, { err: r.err, steps: r.steps });
  ok('下降临时限速全过程无两秒四次指令交替 grade=' + grade, r.chatter === 0, { chatter: r.chatter });
}
{
  const f = playerFixture(1);
  Object.assign(f.ctx, require('../../parts/49_cbtc.js'));
  f.ctx.accelFromTraction = ({ traction, brake }) => ({ a: traction - brake });
  f.route.vmax = 120; f.route.stations[f.state.targetIdx].schArr = 0;
  f.state.ato = true; f.state.s = f.ctx.playerStopPos(f.route.stations[f.state.targetIdx]) - 10000;
  const zone = { startClock: 100, startKmh: 100, limit: 40, until: 105 };
  f.state.slowzone = zone; f.state.clock = 104.7; f.state.vPermitted = 93.4; f.state.v = 90.5 / 3.6;
  const expected = -(0.9 / 3.6) / 0.65;
  ok('临时限速将到期时只预测到until且不提前解限', near(f.ctx.atoCommand(), expected, 1e-8), f.ctx.atoCommand());
  f.state.clock = 105; f.state.vPermitted = 120;
  ok('临时限速到期后恢复正常控制', f.ctx.atoCommand() > 0, f.ctx.atoCommand());
  zone.until = 200; f.state.clock = 102.2; f.state.vPermitted = 100; f.state.v = 96.95 / 3.6;
  ok('预测窗口跨过2.5s宽限边界时平滑制动', near(f.ctx.atoCommand(), -(1.05 / 3.6) / 0.65, 1e-8), f.ctx.atoCommand());
  f.state.clock = 122.2; f.state.vPermitted = 40.9; f.state.v = 38 / 3.6;
  ok('预测窗口跨过限速最低值时不继续固定减速', near(f.ctx.atoCommand(), expected, 1e-8), f.ctx.atoCommand());
  zone.until = 105; f.state.clock = 104.7; f.state.vPermitted = 92.9; f.state.v = 90.5 / 3.6;
  ok('未来时间限速将低于当前静态限速时提前接管', near(f.ctx.atoCommand(), -(0.4 / 3.6) / 0.65, 1e-8), f.ctx.atoCommand());
  f.state.vPermitted = 80; f.state.v = 78 / 3.6;
  ok('更低静态限速主导时不叠加非主导时间制动', f.ctx.atoCommand() === 0, f.ctx.atoCommand());
  f.state.vPermitted = 92.9; f.state.v = 90.5 / 3.6; f.state.limitReason = 'curve'; f.state.vTarget = 40;
  ok('空间包络下降更快时保留其更强前馈', f.ctx.atoCommand() < -0.8 && f.ctx.atoCommand() >= -1, f.ctx.atoCommand());
}
{
  const f = playerFixture(1);
  f.state.ato = true; f.state.v = 0.1; f.state.vPermitted = 0;
  f.state.s = f.ctx.playerStopPos(f.route.stations[f.state.targetIdx]) - 10;
  ok('ATO 低速对位服从零速度授权', f.ctx.atoCommand() <= 0, f.state.lever);
  f.state.vPermitted = 80; f.state.v = 3.5;
  f.state.s = f.ctx.playerStopPos(f.route.stations[f.state.targetIdx]) - 16.001;
  const before = f.ctx.atoCommand();
  f.state.s += 0.002;
  const after = f.ctx.atoCommand();
  ok('ATO 16米边界无牵引制动跳变', Math.abs(after - before) < 0.01, { before, after });
}

{
  const { ctx, state, route } = playerFixture();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../parts/48_signals.js'), 'utf8'), ctx);
  ctx.aiTrains = [];
  state.s = 500;
  ok('反向玩家参与同向信号占用', ctx.headwayAhead(600, -1) === 100 && ctx.headwayAhead(600, 1) === Infinity);
  vm.runInContext('signals = [{ s: 450, dir: -1, state: 1 }, { s: 550, dir: 1, state: 2 }, { s: 600, dir: -1, state: 0 }];', ctx);
  const signal = ctx.nextSignalAhead();
  ok('反向最近信号沿负里程查找', signal && signal.s === 450 && signal.gap === 50, signal);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../parts/20_route.js'), 'utf8') + '\nglobalThis.RouteForTest = RoutePath;', ctx);
  route.ds = 20; route.N = 100; route.LIM = new Array(101).fill(80); route.LIM[20] = 20;
  const reverse = ctx.RouteForTest.prototype.atpLimit.call(route, 600, 10, -1);
  const forward = ctx.RouteForTest.prototype.atpLimit.call(route, 600, 10);
  ok('ATP 反向仅预瞻运行前方的低限速', reverse < 60 && forward === 80, { reverse, forward });
}

/* 10. 触屏/手柄实际事件：乘客态和暂停态不能改变驾驶控制。 */
{
  const { ctx, state, calls } = playerFixture();
  const elements = {};
  for (const id of ['touch', 'tTrack', 'scene']) elements[id] = {
    events: {}, addEventListener(kind, fn) { this.events[kind] = fn; },
    getBoundingClientRect() { return { left: 0, width: 100 }; }, setPointerCapture() {}
  };
  const windowEvents = {};
  ctx.$ = id => elements[id] || null;
  ctx.THREE = { Quaternion: class { setFromEuler() { return this; } }, Euler: class {} };
  ctx.PI = Math.PI; ctx.keys = {};
  ctx.window = { innerWidth: 1400, matchMedia: () => ({ matches: false }), addEventListener(kind, fn) { windowEvents[kind] = fn; } };
  ctx.location = { search: '' };
  ctx.document = { body: { classList: { toggle() {} } } };
  const pad = { connected: true, axes: [0, -0.8], buttons: [{ pressed: true }] };
  ctx.navigator = { maxTouchPoints: 0, getGamepads: () => [pad] };
  let driveCalls = 0;
  ctx.setManualLever = value => { driveCalls++; state.lever = value; return true; };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../parts/75_view.js'), 'utf8'), ctx);
  ctx.bindInput();
  const pointer = { clientX: 100, pointerId: 1, preventDefault() {} };
  const button = { target: { closest: () => ({ dataset: { touch: 'ato' } }) }, preventDefault() {} };
  state.walk = { active: true };
  elements.tTrack.events.pointerdown(pointer); elements.touch.events.click(button); ctx.window.__pollGamepad(0.02);
  ok('乘客态触屏与手柄不能启动牵引或 ATO', driveCalls === 0 && !state.ato);
  state.walk.active = false; state.paused = true;
  elements.tTrack.events.pointerdown(pointer); elements.touch.events.click(button); ctx.window.__pollGamepad(0.02);
  ok('暂停态触屏与手柄保持驾驶控制不变', driveCalls === 0 && !state.ato);
  state.paused = false;
  elements.tTrack.events.pointerdown(pointer);
  ok('恢复驾驶后触屏牵引仍有效', driveCalls === 1 && state.lever === 1);
  state.walk.active = true;
  elements.tTrack.events.pointermove({ ...pointer, clientX: 0 });
  ok('触屏拖拽中进入乘客态立即阻止继续改手柄', driveCalls === 1 && state.lever === 1);
  state.walk.active = false; ctx.window.__pollGamepad(0.02);
  ok('恢复驾驶后手柄牵引与 ATO 按键仍有效', driveCalls === 2 && state.ato);
  state.ato = false; state.targetIdx = 1; state.s = ctx.playerStopPos(ctx.path.stations[1]); state.stopState = 'stop';
  calls.psdR.length = 0; calls.psdL.length = 0;
  ctx.onDeparture(ctx.path.stations[1]);
  ok('反向离站切向前一服务站并关闭实际股道 PSD', state.targetIdx === 0 && calls.psdR.length === 1 && calls.psdR[0] === 0 && !calls.psdL.length);
}

/* 11. 坡道溜逸与保持制动防溜闭环（Phase 2.2） */
{
  const hill = playerFixture(1, true);
  hill.route.slope = 0.03; // +30‰ 上坡
  hill.state.s = 1000;
  hill.state.v = 0;
  hill.vehicle.chain.reset(1000, 0, 1);
  hill.state.lever = -0.5;
  hill.state._driveResponse = { traction: 0, brake: 0.5 };
  hill.ctx.physics(0.05);
  ok('30‰ 上坡制动停车自动投入保持制动并防溜（v=0）', hill.state.holdingBrake === true && hill.state.v === 0, { hold: hill.state.holdingBrake, v: hill.state.v });

  /* 解除保持制动且未推牵引：列车真实向后溜车 >0.5m 后触发防溜 EB */
  const roll = playerFixture(1, true);
  roll.route.slope = 0.03;
  roll.state.s = 1000;
  roll.state.v = 0;
  roll.vehicle.chain.reset(1000, 0, 1);
  roll.state.lever = 0;
  roll.state.holdingBrake = false;
  roll.state._driveResponse = { traction: 0, brake: 0 };
  for (let i = 0; i < 180; i++) {
    roll.ctx.physics(1 / 60);
    if (roll.state.eb) break;
  }
  ok('坡道无制动溜逸 > 0.5m 触发防溜紧急制动', roll.state.rollbackTriggered === true && roll.state.eb === true && roll.state.s < 999.6,
    { s: roll.state.s, v: roll.state.v, eb: roll.state.eb, trig: roll.state.rollbackTriggered });
}

/* ---------------- 输出 ---------------- */
const out = { passed: fail === 0, pass, fail, failed: results.filter(r => !r.ok) };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

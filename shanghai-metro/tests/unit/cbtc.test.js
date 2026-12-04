const assert = require('assert/strict');
const {
  CBTC_MODES,
  CBTC_DEFAULTS,
  cbtcBadgeOf,
  logTargetBarRatio,
  tailClearStaticLimit,
  slowzoneSpeedAt,
  computeAxleBlocks,
  parabolicSpeedAt,
  computeAtpEnvelope,
  evaluateStopSpot
} = require('../../parts/49_cbtc.js');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else {
    fail++;
    console.error('FAIL:', name, detail === undefined ? '' : JSON.stringify(detail));
  }
}

/* 1. 模式与徽章编码 */
ok('CBTC_MODES 包含五种模式', CBTC_MODES.join(',') === 'OFF,RM,SM,AM,NRM');
ok('AM + CBTC 徽章为 AM-C', cbtcBadgeOf('AM', 'cbtc', true) === 'AM-C');
ok('AM + Fixed 徽章为 AM-I', cbtcBadgeOf('AM', 'fixed', true) === 'AM-I');
ok('SM + CBTC 徽章为 SM-C', cbtcBadgeOf('SM', 'cbtc', false) === 'SM-C');
ok('SM + Fixed 徽章为 SM-I', cbtcBadgeOf('SM', 'fixed', false) === 'SM-I');
ok('RM / NRM / OFF 徽章正确', cbtcBadgeOf('RM', 'cbtc') === 'RM' && cbtcBadgeOf('NRM', 'fixed') === 'NRM' && cbtcBadgeOf('OFF', 'cbtc') === 'OFF');

/* 2. 0–1000m 对数目标距离柱 */
ok('0m 对应对数柱 0', logTargetBarRatio(0) === 0);
ok('1000m 对应对数柱 1', Math.abs(logTargetBarRatio(1000) - 1) < 1e-9);
ok('100m 分辨率显著高于线性（>0.60）', logTargetBarRatio(100) > 0.60 && logTargetBarRatio(10) < logTargetBarRatio(100));

/* 3. 车尾出清限速逻辑 */
{
  const ds = 10;
  const N = 200;
  const LIM = new Float32Array(N + 1).fill(80);
  for (let i = 50; i <= 70; i++) LIM[i] = 45; // 500m..700m 限速 45 km/h
  const route = { ds, N, LIM, vmax: 80 };

  // 列车长 185m：车头在 750m（已过 700m 标），但车尾在 565m 仍在限速区内 -> 必须维持 45 km/h
  const straddling = tailClearStaticLimit(750, 1, 185, route);
  ok('车头过标但车尾未出清（750m, tail=565m）仍限速 45', straddling === 45, straddling);

  // 车头在 895m（车尾在 710m，彻底出清 700m）-> 恢复 80 km/h
  const cleared = tailClearStaticLimit(895, 1, 185, route);
  ok('车尾彻底出清后（895m, tail=710m）恢复 80', cleared === 80, cleared);

  // 下行反方向同样适用车尾出清（head=450m, tail=635m 在 500..700 之间）
  const revStraddle = tailClearStaticLimit(450, -1, 185, route);
  ok('反方向车尾未出清（head=450m, tail=635m）同样限速 45', revStraddle === 45, revStraddle);
}

/* 4. 计轴区段占用状态机 */
{
  const signals = [
    { s: 100, dir: 1 }, { s: 400, dir: 1 }, { s: 700, dir: 1 }, { s: 1000, dir: 1 }, { s: 1300, dir: 1 },
    { s: 1300, dir: -1 }, { s: 1000, dir: -1 }
  ];
  // 列车车头在 1020m，长 185m -> 车尾在 835m，横跨 [700,1000) 和 [1000,1300) 两个计轴区段
  const axle = computeAxleBlocks(signals, [{ s: 1020, dir: 1, len: 185 }], 10);
  ok('跨区段列车占压 700m 和 1000m 两个防护区段',
    axle.signalAspects[2] === 0 && axle.signalAspects[3] === 0, axle.signalAspects);
  ok('后方紧邻区段 400m 显示黄灯 (1)', axle.signalAspects[1] === 1, axle.signalAspects);
  ok('再后方区段 100m 显示绿灯 (2)', axle.signalAspects[0] === 2, axle.signalAspects);
  ok('对向信号未受上行列车误占用', axle.signalAspects[5] === 2 && axle.signalAspects[6] === 2, axle.signalAspects);
}

/* 5. 四包络连续监督曲线（Warn / SBI 滞回 / EBI 锁死 / 坡度 / RM / NRM / OFF） */
{
  const ds = 10, N = 200;
  const LIM = new Float32Array(N + 1).fill(80);
  const route = { ds, N, LIM, vmax: 80, length: 2000 };

  const levelEnv = computeAtpEnvelope({ s: 500, v: 20, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', leaderGap: 180, grade: 0 });
  const downEnv = computeAtpEnvelope({ s: 500, v: 20, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', leaderGap: 180, grade: -0.03 });
  ok('下坡 -30‰ 降低了安全制动减速度 aSafe 与 V_perm',
    downEnv.aSafe < levelEnv.aSafe && downEnv.vPerm < levelEnv.vPerm, { levelEnv, downEnv });

  // 手动模式超速监督（不再跳过 ATP）
  const baseEnv = computeAtpEnvelope({ s: 200, v: 0, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM' });
  const vPerm = baseEnv.vPerm;
  const warnEnv = computeAtpEnvelope({ s: 200, v: (vPerm + 1.2) / 3.6, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM' });
  ok('手动 SM 超速 > +0.8 km/h 触发声光警告', warnEnv.atpWarn === true && warnEnv.atpSbi === false, warnEnv);

  const sbiEnv = computeAtpEnvelope({ s: 200, v: (vPerm + 2.5) / 3.6, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM' });
  ok('手动 SM 超速 > +2 km/h 触发 SBI 常用干预', sbiEnv.atpSbi === true && sbiEnv.atpBrake === true && sbiEnv.atpEbi === false, sbiEnv);

  const sbiHold = computeAtpEnvelope({ s: 200, v: (vPerm - 1.0) / 3.6, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', sbiLatched: true });
  ok('SBI 降至 Vperm - 1 km/h 时保持滞回不缓解', sbiHold.atpSbi === true && sbiHold.atpBrake === true, sbiHold);

  const sbiRel = computeAtpEnvelope({ s: 200, v: (vPerm - 3.2) / 3.6, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', sbiLatched: true });
  ok('SBI 降至 Vperm - 3.2 km/h 自动缓解', sbiRel.atpSbi === false && sbiRel.atpBrake === false, sbiRel);

  const ebiEnv = computeAtpEnvelope({ s: 200, v: (vPerm + 5.5) / 3.6, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM' });
  ok('超速 > +5 km/h 触发不可中途撤销的 EBI', ebiEnv.atpEbi === true && ebiEnv.atpBrake === true, ebiEnv);

  const ebiStillMoving = computeAtpEnvelope({ s: 200, v: 5.0, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', ebiLatched: true, ebCleared: true });
  ok('EBI 在未停稳前（v=5 m/s）不可被缓解', ebiStillMoving.atpEbi === true, ebiStillMoving);

  const ebiStoppedClear = computeAtpEnvelope({ s: 200, v: 0, dir: 1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM', ebiLatched: true, ebCleared: true });
  ok('EBI 停稳后（v=0 且手动确认）可缓解', ebiStoppedClear.atpEbi === false, ebiStoppedClear);

  // 固定闭塞红灯 Overlap 防护
  const redEnv = computeAtpEnvelope({ s: 500, v: 10, dir: 1, trainLen: 140, route, sigMode: 'fixed', controlMode: 'SM', nextSignal: { gap: 14, state: 0 } });
  ok('固定闭塞前方 14m 红灯含 12m Overlap 紧迫压低 Vperm', redEnv.vPerm < 12 && redEnv.limitReason === 'signal', redEnv);

  // RM / NRM / OFF
  const rmEnv = computeAtpEnvelope({ s: 200, v: 6, dir: 1, trainLen: 140, route, controlMode: 'RM' });
  ok('RM 模式限速 25 km/h', rmEnv.vPerm === 25 && rmEnv.badge === 'RM', rmEnv);
  const rmRevEnv = computeAtpEnvelope({ s: 200, v: 1, dir: 1, trainLen: 140, route, controlMode: 'RM', reverseAuth: true });
  ok('RM 退行授权限速 5 km/h', rmRevEnv.vPerm === 5 && rmRevEnv.badge === 'RM', rmRevEnv);
  const nrmEnv = computeAtpEnvelope({ s: 200, v: 30, dir: 1, trainLen: 140, route, controlMode: 'NRM' });
  ok('NRM 隔离模式不触发 ATP 告警/制动', !nrmEnv.atpWarn && !nrmEnv.atpBrake && nrmEnv.badge === 'NRM', nrmEnv);
  const offEnv = computeAtpEnvelope({ s: 200, v: 1, dir: 1, trainLen: 140, route, controlMode: 'OFF' });
  ok('OFF 模式允许速度为 0 且禁止动车', offEnv.vPerm === 0 && offEnv.atpBrake === true, offEnv);

  // 反向接管停靠靶点需扣除 trainLen（车头停在 stopS - trainLen，而不是提前在 stopS 触发站端 EBI）
  const revApproach = computeAtpEnvelope({
    s: 900, v: 6, dir: -1, trainLen: 140, route, sigMode: 'cbtc', controlMode: 'SM',
    targetStation: { stopS: 1000, served: true }, stopState: 'run'
  });
  ok('反向进站车头距 stopS - trainLen 尚有 40m 时不提前锁死站端限速',
    revApproach.vPerm > 20 && revApproach.atpBrake === false, revApproach);
}

/* 高速预告必须覆盖制动距离，不能等目标进入固定900m后突降包络。 */
{
  const ds = 10, N = 2200;
  for (const dir of [1, -1]) {
    const LIM = new Float32Array(N + 1).fill(430);
    const s = dir > 0 ? 2000 : 20000;
    const at = s + dir * 6000;
    for (let i = 0; i <= N; i++) if ((i * ds - at) * dir >= 0) LIM[i] = 40;
    const route = { ds, N, LIM, vmax: 430, length: N * ds };
    const opts = { s, v: 110, dir, trainLen: 150, route, controlMode: 'AM', ato: true };
    const env = computeAtpEnvelope(opts);
    ok('430km/h车型提前识别6km外降速 dir=' + dir, env.limitReason === 'curve' && env.vPerm < 390, env);
    const down = computeAtpEnvelope({ ...opts, grade: -0.02 });
    ok('高速下坡按更长制动距离预告 dir=' + dir, down.vPerm < env.vPerm, { env, down });
  }
  const route = { ds, N, LIM: new Float32Array(N + 1).fill(430), vmax: 430, length: N * ds };
  const base = { s: 2000, v: 110, dir: 1, trainLen: 150, route, controlMode: 'AM', ato: true };
  const leader = computeAtpEnvelope({ ...base, leaderGap: 6000 });
  ok('高速前车在900m外也纳入监督', leader.limitReason === 'leader' && leader.vPerm < 390, leader);
  const signal = computeAtpEnvelope({ ...base, sigMode: 'fixed', nextSignal: { gap: 6000, state: 0 } });
  ok('高速固定闭塞远方红灯纳入监督', signal.limitReason === 'signal' && signal.vPerm < 390, signal);
  const station = computeAtpEnvelope({ ...base, targetStation: { stopS: 8000, served: true }, stopState: 'run' });
  ok('高速远方终到站端提前监督', station.limitReason === 'station' && station.vPerm < 390, station);
  const turnout = computeAtpEnvelope({ ...base, activeRoute: 'reverse', turnouts: [{ s: 8000, t: 1, target: 1 }] });
  ok('高速远方反位道岔提前监督', turnout.limitReason === 'turnout' && turnout.vPerm < 390, turnout);
}

/* 临时限速ATP与ATO同源，覆盖预告/下降/最低值/失效及旧存档形态。 */
{
  const zone = { startClock: 100, startKmh: 100, limit: 40, until: 130 };
  ok('临时限速2.5s预告结束前后连续', slowzoneSpeedAt(zone, 102.5) === 100 && Math.abs(slowzoneSpeedAt(zone, 102.5 + 1 / 120) - 99.975) < 1e-9);
  ok('临时限速下降率保持3kmh每秒', slowzoneSpeedAt(zone, 103.5) === 97);
  ok('临时限速到达最低值后停止下降', slowzoneSpeedAt(zone, 122.5) === 40 && slowzoneSpeedAt(zone, 123) === 40);
  ok('临时限速没有起始元数据时兼容旧形态', slowzoneSpeedAt({ limit: 40 }, 103) === 40 && slowzoneSpeedAt(zone, null) === 40);
  const route = { vmax: 120 };
  ok('临时限速到期前仍受约束', tailClearStaticLimit(0, 1, 0, route, { slowzone: zone, clock: 130 - 1 / 120 }) === 40);
  ok('临时限速到期后正确解除', tailClearStaticLimit(0, 1, 0, route, { slowzone: zone, clock: 130 }) === 120);
}

/* 6. 严格 ±0.50m / ±0.30m 停站对标与车门联锁 */
{
  ok('±0.45m 在标准难度导通门安全回路', evaluateStopSpot(0.45, 'normal').doorEnable === true);
  ok('±0.45m 在硬核难度（±0.30m）欠标封锁门回路',
    evaluateStopSpot(0.45, 'hard').doorEnable === false && evaluateStopSpot(0.45, 'hard').status === 'short');
  ok('+3.2m 欠标触发二次对标提示',
    evaluateStopSpot(3.2, 'normal').respotNeeded === true && evaluateStopSpot(3.2, 'normal').doorEnable === false);
  ok('-2.4m 轻度冲标支持退行授权',
    evaluateStopSpot(-2.4, 'normal').reverseAuthEligible === true && evaluateStopSpot(-2.4, 'normal').status === 'overshoot_auth');
  ok('-6.5m 严重冲出站台判定飞站事故',
    evaluateStopSpot(-6.5, 'normal').overrun === true && evaluateStopSpot(-6.5, 'normal').status === 'overshoot_fail');
}

console.log(JSON.stringify({ unit: 'cbtc', pass, fail }));
if (fail > 0) process.exit(1);

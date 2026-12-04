/* ================================================================
   列车纵向动力学核心（纯函数，零浏览器依赖）
   ----------------------------------------------------------------
   从 72_physics.js 的 physics() 里抽出「牵引/制动分档 → 加速度」这一段。
   抽它的理由：这是整条动力学链上唯一既无副作用、又能决定走行行为的部分：

     手柄/故障/车门联锁 → traction/brake
     牵引/制动 + 基本阻力 + 坡道 + 载荷修正 → 加速度 a

   副作用（toast / AUDIO / examEvent / HUD）全部留在 physics() 里。
   本文件只做数学，因此在 node 里可毫秒级反复跑工况（见
   tests/unit/dynamics.test.js）。

   注意：抽的是「加速度」，不是「积分」。速度/位置的积分仍留在
   physics()，因为它和停站判定、车钩链、车门动画耦合在一起，
   整体搬走风险大于收益。
   ================================================================ */

/* 缺省参数（6A 基线）；各车型覆盖见 10_data.js lineConsistSpec() */
const DYN_DEFAULTS = {
  ACC_MAX: 0.95,      // m/s² 恒转矩区额定起动加速度
  V1: 10.2,           // m/s 恒转矩 → 恒功率转折点（~37 km/h）
  POWER_V: 10.2,      // m/s 兼容别名（V1）
  V2: 18.0,           // m/s 恒功率 → 弱磁自然特性区转折点（~65 km/h）
  BRK_SRV: 1.10,      // m/s² 常用制动
  BRK_EMG: 1.35,      // m/s² 紧急制动
  HOLD_RATIO: 0.70,   // 保持制动提供约 70% 常用制动力
  TARE_MASS: 219000,  // 6 节空车自重 kg
  AW2_MASS: 310000,   // 6 节满载额定补偿上限 kg
  MASS: 255000,       // 默认运行质量 kg（未传入实时载客时）
  MOTOR_RATIO: 0.667, // 动轴承担的车重比例（黏着重量）
  MU_DRY: 0.33,       // 干燥轨面黏着系数
  SLIP_PENALTY: 0.85, // 空转后动摩擦低于静摩擦
  REGEN_MIN_V: 0.6,   // m/s 再生电制动退坡下限（~2 km/h 以下交纯空气 EP）
  REGEN_FULL_V: 3.6,  // m/s 再生电制动全投入下限（~13 km/h）
  REGEN_EFF: 0.75,    // 再生制动回馈效率（含变流/线路损耗）
  BLOCKAGE: 1.48,     // 单洞圆盾构气动堵塞Drag倍数
  DAVIS_A: 0.016,
  DAVIS_B: 0.00040,
  DAVIS_C: 0.000062
};

/* 三档难度驾驶参数（标准档维持既定标定基线零偏移，新手/硬核真实区分手感与容差） */
const DIFF_MODIFIERS = {
  easy: {
    label: '新手',
    muScale: 1.12,
    minMu: 0.24,
    tractionTauScale: 0.80,
    brakeTauScale: 0.78,
    stopFullTol: 0.50,
    stopSlope: 22,
    jerkLimit: 0.95
  },
  normal: {
    label: '标准',
    muScale: 1.0,
    minMu: 0,
    tractionTauScale: 1.0,
    brakeTauScale: 1.0,
    stopFullTol: 0.35,
    stopSlope: 26,
    jerkLimit: 0.75
  },
  hard: {
    label: '硬核',
    muScale: 0.76,
    minMu: 0,
    tractionTauScale: 1.15,
    brakeTauScale: 1.28,
    stopFullTol: 0.25,
    stopSlope: 32,
    jerkLimit: 0.60
  }
};

function difficultyProfile(diff) {
  return DIFF_MODIFIERS[diff] || DIFF_MODIFIERS.normal;
}

function stopPrecisionScore(errMeters, diff) {
  const prof = difficultyProfile(diff);
  const e = Math.abs(finiteOrZero(errMeters));
  if (e <= prof.stopFullTol) return 100;
  return Math.max(0, Math.min(100, 100 - prof.stopSlope * e));
}

/* 统一全游戏评级门槛（单趟、双赛道、运营日共口径：S>=94 / A>=85 / B>=74 / C>=60） */
function gradeFromScore(score) {
  const s = Math.round(finiteOrZero(score));
  return s >= 94 ? 'S' : s >= 85 ? 'A' : s >= 74 ? 'B' : s >= 60 ? 'C' : 'D';
}

function calcSingleRunScore(opts) {
  const o = opts || {};
  const avgStop = finiteOrZero(o.avgStop);
  const avgPunc = finiteOrZero(o.avgPunc);
  const penalties = Math.max(0, finiteOrZero(o.penalties));
  const unfixedFaults = Math.max(0, Math.trunc(finiteOrZero(o.unfixedFaults)));
  const examPassed = !!o.examPassed;
  const atoShare = Math.max(0, Math.min(1, finiteOrZero(o.atoShare)));
  const faultDeduct = examPassed ? 0 : unfixedFaults * 8;
  const track = o.dutyTrack || '';

  if (track === 'manual_master' && !examPassed) {
    const avgComfort = o.avgComfort != null ? Math.max(0, Math.min(100, finiteOrZero(o.avgComfort))) : 92;
    const regenEff = o.regenShare != null
      ? Math.max(50, Math.min(100, 62 + Math.max(0, Math.min(1, finiteOrZero(o.regenShare))) * 90))
      : 90;
    const raw = 0.42 * avgStop + 0.23 * avgComfort + 0.20 * avgPunc + 0.15 * regenEff - penalties - faultDeduct;
    const base = Math.max(0, Math.min(100, Math.round(raw)));
    const maxCap = atoShare > 0.05 ? 70 : 100;
    const score = Math.min(base, maxCap);
    const grade = gradeFromScore(score);
    return { score, grade, base, maxCap, atoCapped: base > maxCap, atoShare, faultDeduct, track,
      ruleSummary: '手动大师赛（停站42%+舒适23%+准点20%+回馈15% · ATO>5%封顶70）' };
  }

  if (track === 'standard_duty' && !examPassed) {
    const sideMistake = Math.max(0, Math.trunc(finiteOrZero(o.wrongSideCount)));
    const opDiscipl = sideMistake > 0 ? 0 : Math.max(0, 100 - penalties * 0.4 - faultDeduct);
    const raw = 0.35 * avgStop + 0.35 * avgPunc + 0.30 * opDiscipl - sideMistake * 35;
    const clamped = Math.max(0, Math.min(100, Math.round(raw)));
    const score = sideMistake > 0 ? Math.min(clamped, 45) : clamped;
    const grade = gradeFromScore(score);
    return { score, grade, base: clamped, maxCap: sideMistake > 0 ? 45 : 100, atoCapped: false, atoShare, faultDeduct, track,
      ruleSummary: '标准值乘（停站35%+准点35%+作业纪律30% · 允许合规ATO）' };
  }

  const raw = 0.62 * avgStop + 0.38 * avgPunc - (examPassed ? 0 : penalties) - faultDeduct;
  const base = Math.max(0, Math.min(100, Math.round(raw)));
  let maxCap = 100;
  if (!examPassed && atoShare > 0.25) {
    maxCap = Math.round(100 - ((atoShare - 0.25) / 0.75) * 22);
  }
  const score = Math.min(base, maxCap);
  const atoCapped = !examPassed && base > maxCap;
  const grade = gradeFromScore(score);
  return { score, grade, base, maxCap, atoCapped, atoShare, faultDeduct, track,
    ruleSummary: '经典单趟（停站62%+准点38% · ATO>25%渐进封顶至78）' };
}

/**
 * 手柄与联锁 → 牵引/制动分档（0..1）。
 * 故障标志用布尔入参表达，避免这个纯函数去读全局 G。
 */
function splitTraction(o) {
  const events = [];
  let traction = 0, brake = 0;

  if (o.eb) brake = 1;
  else if (o.atpBrake) { brake = 1; traction = 0; }
  else if (o.lever > 0.005) traction = Math.min(1, o.lever);
  else if (o.lever < -0.005) brake = Math.min(1, -o.lever);

  if (o.hscbTripped && traction > 0) traction = 0;

  /* 受电弓 / HSCB 故障：牵引锁定 */
  if (o.fault && o.fault.type === 'pantograph' && traction > 0) {
    traction = 0;
    if (!o.fault.warned) events.push('fault:pantograph');
  }
  /* 牵引逆变器：牵引减半 */
  if (o.fault && o.fault.type === 'traction') traction *= 0.5;
  /* 制动缓解不良：制动力下降 */
  if (o.fault && o.fault.type === 'brake') brake *= 0.7;

  /* 车门故障：未旁路且未隔离则牵引锁定 */
  const doorIsolated = !!(o.fault && o.fault.doorId && Array.isArray(o.isolatedDoors) && o.isolatedDoors.includes(o.fault.doorId));
  if (o.fault && o.fault.type === 'door' && !o.doorBypass && !doorIsolated && traction > 0) {
    traction = 0;
    if (!o.fault.warned) events.push('fault:door');
  }

  /* 车门联锁：门未关不允许牵引（旁路启用时允许带门应急动车） */
  if ((o.doorsOpen || o.doorT > 0.02) && !o.doorBypass && traction > 0) {
    traction = 0;
    if (!o.doorWarned) events.push('interlock:door');
  }

  return { traction, brake, events };
}

/**
 * 牵引/制动 → 加速度。
 * 纯数学：不含任何 State 读取，也不写任何 State。
 *
 * @param {object} o
 * @param {number} o.traction   0..1
 * @param {number} o.brake      0..1
 * @param {number} o.v          m/s
 * @param {boolean} o.eb        紧急制动（决定用 BRK_EMG 还是 BRK_SRV）
 * @param {number} o.grip       附着系数（雨雾天 < 1）
 * @param {number} o.grade      坡度（正为上坡）
 * @param {object} [c]          常量覆盖
 * @returns {{a:number, force:number}}  a = m/s²，force = N（牵引力，用于能耗）
 */
/**
 * 三段式牵引 + 应载荷补偿 + ED/EP 电空混合制动 + 隧道气动阻塞 + 坡道保持防溜 → 加速度。
 * 纯数学：不含任何 State 读取，也不写任何 State；支持正/负双向速度（倒溜）。
 *
 * @param {object} o
 * @param {number} o.traction      0..1
 * @param {number} o.brake         0..1
 * @param {number} o.v             m/s（可为负，表示顺坡后溜）
 * @param {boolean} [o.eb]         紧急制动（决定用 BRK_EMG 还是 BRK_SRV）
 * @param {number} [o.grip]        附着系数倍率（雨雾天 < 1）
 * @param {number} [o.grade]       坡度（正为上坡）
 * @param {number} [o.mass]        实时总质量 kg（空重+乘客）
 * @param {number} [o.tareMass]    空重质量 kg
 * @param {number} [o.aw2Mass]     应载荷补偿上限 AW2 质量 kg
 * @param {number} [o.paxCount]    车载实时人数（若传入则自动 M = M_tare + pax*62）
 * @param {boolean} [o.inTunnel]   是否处于单洞盾构隧道（放大戴维斯二次气动项）
 * @param {boolean} [o.holdingBrake] 保持制动是否投入（约 70% 常用静摩擦抑溜）
 * @param {object} [c]             常量覆盖
 */
function accelFromTraction(o, c) {
  const C = Object.assign({}, DYN_DEFAULTS, c || {});
  const v = o.v || 0;
  const vAbs = Math.abs(v);
  const tare = o.tareMass || C.TARE_MASS || 219000;
  const mass = o.mass != null
    ? o.mass
    : (o.paxCount != null ? tare + Math.max(0, o.paxCount) * 62 : C.MASS);
  const aw2 = o.aw2Mass || C.AW2_MASS || (tare * 1.415);
  /* 应载荷补偿倍率：AW0..AW2 满额补偿维持标定加减速度；AW3 超载触发逆变器电流/制动缸压上限，真实变肉/延长制动距离 */
  const loadScale = mass > aw2 ? (aw2 / Math.max(1, mass)) : 1.0;

  const mu = o.mu != null ? o.mu : C.MU_DRY * (o.grip == null ? 1 : o.grip);
  const motorRatio = o.motorRatio || C.MOTOR_RATIO || 0.667;
  const adhesion = mu * mass * motorRatio * 9.81;

  const v1 = (c && c.V1 != null) ? c.V1
    : (c && c.POWER_V != null && (c.V2 == null)) ? c.POWER_V
    : (C.V1 || C.POWER_V || 10.2);
  const v2 = (c && c.V2 != null) ? c.V2
    : (c && c.POWER_V != null && c.V1 == null) ? Math.max(v1 * 1.6, c.POWER_V * 1.8)
    : Math.max(v1, C.V2 || 18.0);

  let aTraction = 0, force = 0, slip = false, slipRatio = 0;
  if (o.traction > 0) {
    /* 三段式牵引包络：
       1) v <= v1 恒转矩区
       2) v1 < v <= v2 恒功率区 (~ 1/v)
       3) v > v2 自然特性弱磁区 (~ 1/v²) */
    let envScale = 1.0;
    if (vAbs > v1 && vAbs <= v2) envScale = v1 / vAbs;
    else if (vAbs > v2) envScale = (v1 * v2) / (vAbs * vAbs);

    let aT = C.ACC_MAX * o.traction * envScale * loadScale;
    const fCmd = aT * mass;
    if (fCmd > adhesion) {
      slip = true;
      force = adhesion * C.SLIP_PENALTY;
      aT = force / mass;
      slipRatio = Math.min(1, (fCmd / Math.max(1, adhesion) - 1) * 2 + 0.05);
    } else {
      force = fCmd;
    }
    aTraction = (o.reverseDir ? -1 : 1) * aT;
  }

  /* 制动能力与 ED+EP 混合分配（紧急制动切断再生，低速平滑切换纯空气 EP） */
  let brakeCap = 0;
  let edForce = 0;
  let epForce = 0;
  const grip = o.grip == null ? 1 : o.grip;
  if (o.brake > 0) {
    const rawBrk = (o.eb ? C.BRK_EMG : C.BRK_SRV) * o.brake * grip * loadScale;
    brakeCap = Math.min(rawBrk, mu * 9.81 * 0.98);
    const totalBrkF = brakeCap * mass;
    if (!o.eb && vAbs > (C.REGEN_MIN_V || 0.6)) {
      const span = Math.max(0.5, (C.REGEN_FULL_V || 3.6) - (C.REGEN_MIN_V || 0.6));
      const fade = Math.max(0, Math.min(1, (vAbs - (C.REGEN_MIN_V || 0.6)) / span));
      const edAdh = mu * mass * motorRatio * 9.81;
      edForce = Math.min(totalBrkF, edAdh) * fade;
      epForce = Math.max(0, totalBrkF - edForce);
    } else {
      epForce = totalBrkF;
    }
  }
  if (o.holdingBrake) {
    const holdCap = Math.min(C.BRK_SRV * (C.HOLD_RATIO || 0.70), mu * 9.81 * 0.98);
    brakeCap = Math.max(brakeCap, holdCap);
  }

  /* 基本阻力（戴维斯三项式 + 隧道气动阻塞比放大二次项）+ 坡道重力分量 */
  const dA = o.davisA != null ? o.davisA : (C.DAVIS_A || 0.016);
  const dB = o.davisB != null ? o.davisB : (C.DAVIS_B || 0.00040);
  const dC = o.davisC != null ? o.davisC : (C.DAVIS_C || 0.000062);
  const blockage = o.inTunnel ? (o.blockageFactor || C.BLOCKAGE || 1.48) : 1.0;
  const resMag = dA + dB * vAbs + dC * blockage * vAbs * vAbs;
  const resSigned = -Math.sign(v) * resMag;
  const aGrade = -9.81 * (o.grade || 0);

  let aBraking = 0;
  let a = 0;
  if (Math.abs(v) > 0.02) {
    /* 运动状态下摩擦力始终反抗当前速度方向（防倒溜时制动使负速度减速回零） */
    aBraking = -Math.sign(v) * brakeCap;
    a = aTraction + aBraking + resSigned + aGrade;
  } else {
    /* 准静止状态：摩擦/保持制动仅对抗净外力，绝不会主动向后推车 */
    const aNet = aTraction + aGrade;
    if (brakeCap > 0) {
      if (Math.abs(aNet) <= brakeCap) {
        aBraking = -aNet;
        a = 0;
      } else {
        aBraking = -Math.sign(aNet) * brakeCap;
        a = aNet + aBraking;
      }
    } else {
      a = aNet;
    }
  }

  return {
    a, force, slip, slipRatio, adhesion, mu,
    loadScale, overload: mass > aw2,
    edForce, epForce, regenForce: edForce,
    blockage,
    components: { traction: aTraction, braking: aBraking, resistance: resSigned, grade: aGrade }
  };
}

/**
 * 一步能量：牵引电耗与再生回馈（kWh）。
 * 纯函数，便于用解析解校验积分误差（P3-2）。
 *
 * @param {object} o
 * @param {number} o.force      实际牵引力 N
 * @param {number} o.regenForce 实际再生制动力 N
 * @param {number} o.v          m/s
 * @param {number} o.dt         秒
 * @param {number} [o.regenEff] 回馈效率
 * @returns {{traction:number, regen:number}}
 */
function energyStep(o) {
  const dt = Math.max(0, o.dt || 0);
  const v = Math.abs(o.v || 0);
  const eff = o.regenEff == null ? DYN_DEFAULTS.REGEN_EFF : o.regenEff;
  const traction = Math.max(0, o.force || 0) * v * dt / 3.6e6;
  const regen = Math.max(0, o.regenForce || 0) * v * dt / 3.6e6 * eff;
  return { traction, regen };
}

/**
 * 双向速度积分（允许真实倒溜，不再无条件钳为 0）。
 * 仅在施加制动/保持制动跨过零速或低速驻停时停稳于 0。
 *
 * @param {object} o
 * @param {number} o.v
 * @param {number} o.a
 * @param {number} o.brake
 * @param {number} [o.traction]
 * @param {boolean} [o.holdingBrake]
 * @param {number} o.dt
 * @returns {number} 新速度（m/s，负值代表向后溜逸）
 */
function integrateSpeed(o) {
  const v = o.v || 0;
  const nv = v + (o.a || 0) * (o.dt || 0);
  const brkActive = (o.brake || 0) > 0.01 || !!o.holdingBrake;
  /* 正在施加制动且穿过零点或处于低速死区 → 停稳 */
  if (brkActive && (v * nv <= 0 || Math.abs(nv) < 0.02)) return 0;
  return nv;
}

function finiteOrZero(value) {
  return Number.isFinite(value) ? value : 0;
}

/** 级位映射到连续手柄：P1–P4 对应 0..1，B1–B7 对应 0..-1。 */
function notchToLever(n) {
  n = Math.trunc(finiteOrZero(n));
  if (n > 0) return n / 4;
  if (n < 0) return n / 7;
  return 0;
}

function notchLabel(n, eb) {
  if (eb) return 'EB';
  n = Math.trunc(finiteOrZero(n));
  if (n > 0) return 'P' + n;
  if (n < 0) return 'B' + (-n);
  return 'N';
}

/** 牵引与制动分别经过一阶惯性；紧急制动绕过滤波直接置为全制动。 */
function driveResponse(prev, cmd, dt, opts) {
  prev = prev || {};
  cmd = cmd || {};
  const traction = finiteOrZero(prev.traction);
  const brake = finiteOrZero(prev.brake);
  const cmdTraction = finiteOrZero(cmd.traction);
  const cmdBrake = finiteOrZero(cmd.brake);
  dt = finiteOrZero(dt);
  if (dt <= 0) return { traction, brake };

  const tScale = opts && Number.isFinite(opts.tractionTauScale) && opts.tractionTauScale > 0 ? opts.tractionTauScale : 1;
  const bScale = opts && Number.isFinite(opts.brakeTauScale) && opts.brakeTauScale > 0 ? opts.brakeTauScale : 1;
  const tractionTau = (cmdTraction >= traction ? 0.55 : 0.70) * tScale;
  const brakeTau = (cmdBrake >= brake ? 0.85 : 0.70) * bScale;
  return {
    traction: traction + (cmdTraction - traction) * (1 - Math.exp(-dt / tractionTau)),
    brake: opts && opts.eb === true ? 1
      : brake + (cmdBrake - brake) * (1 - Math.exp(-dt / brakeTau))
  };
}

/** 滤波冲击度，并按超限时长扣分、平稳时长恢复舒适度。 */
function comfortStep(prevA, a, dt, prev, opts) {
  prev = prev || {};
  prevA = finiteOrZero(prevA);
  a = finiteOrZero(a);
  dt = finiteOrZero(dt);
  const prevJerk = finiteOrZero(prev.jerk);
  const prevComfort = finiteOrZero(prev.comfort);
  if (dt <= 0) return { jerk: prevJerk, comfort: prevComfort };

  const jerkLimit = opts && Number.isFinite(opts.jerkLimit) && opts.jerkLimit > 0 ? opts.jerkLimit : 0.75;
  const j = Math.abs(a - prevA) / Math.max(dt, 1e-4);
  const jerk = prevJerk + (j - prevJerk) * (1 - Math.exp(-dt / 0.4));
  let comfort = prevComfort;
  if (jerk > jerkLimit) comfort -= (jerk - jerkLimit) * dt * 6;
  else comfort += dt * 1.5;
  return { jerk, comfort: Math.max(0, Math.min(100, comfort)) };
}

/* 页面环境无需导出（打包成 IIFE 后同作用域可见）；
   node 环境通过 module.exports 暴露，供单测直接 require */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DYN_DEFAULTS, DIFF_MODIFIERS, difficultyProfile, stopPrecisionScore, gradeFromScore, calcSingleRunScore,
    splitTraction, accelFromTraction, integrateSpeed, energyStep,
    notchToLever, notchLabel, driveResponse, comfortStep
  };
}

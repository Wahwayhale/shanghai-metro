/* ------------------------------------------------------------------
   多型号 PWM VVVF 合成 + 转向架接头 + 曲线啸叫 + 多普勒 + 离线 PA 单测
   零浏览器依赖，直接在 Node 执行。
   ------------------------------------------------------------------ */
const assert = require('assert');
const path = require('path');
const {
  VVVF_PROFILES,
  resolveVvvfProfile,
  vvvfSynthFrame,
  bogieBeatsForSpeed,
  shouldTriggerJoint,
  curveFlangeIntensity,
  aiDopplerState,
  resolvePaSpeechSpec,
  paLookupObjectUrl
} = require(path.resolve(__dirname, '..', '..', 'parts', '59_audio_synth.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

/* 1. 4 类 VVVF 配置及旧代号映射 */
ok('resolveVvvfProfile 识别 4 种规范型号',
  resolveVvvfProfile('SIEMENS_GTO').id === 'SIEMENS_GTO' &&
  resolveVvvfProfile('ALSTOM_ONIX').id === 'ALSTOM_ONIX' &&
  resolveVvvfProfile('BOMBARDIER_MITRAC').id === 'BOMBARDIER_MITRAC' &&
  resolveVvvfProfile('CRRC_PM').id === 'CRRC_PM');
ok('resolveVvvfProfile 兼容旧代号 GTO/IGBT/PM',
  resolveVvvfProfile('GTO').id === 'SIEMENS_GTO' &&
  resolveVvvfProfile('IGBT').id === 'ALSTOM_ONIX' &&
  resolveVvvfProfile('PM').id === 'CRRC_PM');

/* 2. 静止零受力静默 + 多车系频谱特征差异 */
const idle = vvvfSynthFrame({ profile: 'ALSTOM_ONIX', speedMs: 0, traction: 0, brake: 0 });
ok('零速度零手柄音量为 0', idle.carrierGain === 0 && idle.sideGain === 0 && idle.gearGain === 0, idle);

const gtoLow = vvvfSynthFrame({ profile: 'SIEMENS_GTO', speedMs: 4, traction: 0.9, vmaxKmh: 80 });
const gtoMid = vvvfSynthFrame({ profile: 'SIEMENS_GTO', speedMs: 14, traction: 0.9, vmaxKmh: 80 });
const pmMid = vvvfSynthFrame({ profile: 'CRRC_PM', speedMs: 14, traction: 0.9, vmaxKmh: 120 });
const brkFrame = vvvfSynthFrame({ profile: 'ALSTOM_ONIX', speedMs: 16, traction: 0, brake: 0.75, vmaxKmh: 80 });
ok('SIEMENS_GTO 脉冲同步模式随速度切档且呈台阶特征',
  gtoLow.pulseMode !== gtoMid.pulseMode && gtoMid.carrierHz > gtoLow.carrierHz, { gtoLow, gtoMid });
ok('CRRC_PM 采用连续 SVPWM 且高载波/低齿轮比异音显著小于 GTO',
  pmMid.pulseMode === 'SVPWM' && pmMid.carrierHz > gtoMid.carrierHz && pmMid.gearGain < gtoMid.gearGain,
  { pmMid, gtoMid });
ok('PWM 上下边带包络 fc ± 2*fm 合法且非零',
  brkFrame.sideUpperHz > brkFrame.carrierHz && brkFrame.sideLowerHz < brkFrame.carrierHz && brkFrame.carrierGain > 0, brkFrame);

/* 3. 转向架四拍钢轨接头（d_axle/v 与 d_bogie/v） */
const bSlow = bogieBeatsForSpeed(10, 7.4, 1.25);
const bFast = bogieBeatsForSpeed(20, 7.4, 1.25);
ok('四拍接头严格递增且与轴距/心盘距/车速物理一致',
  bSlow.length === 4 && bSlow[0] === 0 && Math.abs(bSlow[1] - 0.25) < 1e-3 && Math.abs(bSlow[2] - 1.48) < 1e-3
  && bFast[1] < bSlow[1] && bFast[3] < bSlow[3], { bSlow, bFast });

/* 4. 钢轨接头与道岔跨越触发判定 */
ok('300m 钢轨接头跨越触发', shouldTriggerJoint(299.4, 300.6, [], 300)?.kind === 'rail');
ok('道岔 s 跨越触发 turnout', shouldTriggerJoint(510.2, 513.0, [{ s: 512.0 }], 300)?.kind === 'turnout');
ok('同区间非接头无触发', shouldTriggerJoint(110.0, 114.5, [{ s: 512.0 }], 300) === null);

/* 5. R < 400m 曲线轮缘窄带啸叫 */
const straightFlange = curveFlangeIntensity(1 / 650, 15, false);
const tightFlange = curveFlangeIntensity(1 / 180, 12, true);
ok('大半径 R>400m 无轮缘尖啸，R=180m 小弯明显啸叫',
  !straightFlange.active && straightFlange.gain === 0 && tightFlange.active && tightFlange.radiusM === 180 && tightFlange.freqHz >= 2200,
  { straightFlange, tightFlange });

/* 6. 对向会车多普勒效应 */
const app = aiDopplerState(1000, 20, 1, [{ s: 1035, v: 20, dir: -1, dead: false, lateral: 5.72 }]);
const rec = aiDopplerState(1000, 20, 1, [{ s: 965, v: 20, dir: -1, dead: false, lateral: 5.72 }]);
const sameDir = aiDopplerState(1000, 20, 1, [{ s: 1030, v: 20, dir: 1, dead: false }]);
ok('对向迎面来车音调上移 (pitchRatio>1)、远离下移 (<1)、同向静默',
  app.active && app.pitchRatio > 1.1 && rec.active && rec.pitchRatio < 0.9 && !sameDir.active,
  { app, rec, sameDir });

/* 7. 离线 PA 双语播报文本与本地目录 ObjectURL 解析 */
const spNext = resolvePaSpeechSpec('next', '人民广场', { lineBadge: '2', stEn: "People's Square", destZh: '浦东国际机场', door: 'L' });
const spTerm = resolvePaSpeechSpec('arr', '滴水湖', { lineBadge: '16', stEn: 'Dishui Lake', isTerm: true, door: 'R' });
ok('离线 TTS 含完整中英文站名与开门侧播报',
  spNext.zh.includes('人民广场') && spNext.zh.includes('左侧') && spNext.en.includes("People's Square")
  && spTerm.zh.includes('终点站') && spTerm.en.includes('terminal'), { spNext, spTerm });

const m = new Map([['02号线/023_人民广场_下一站.mp3', 'blob:mem/1'], ['023_人民广场_下一站.mp3', 'blob:mem/1']]);
ok('本地挂载 PA 目录按相对路径及文件名均可命中 ObjectURL',
  paLookupObjectUrl(m, '02号线/023_人民广场_下一站.mp3') === 'blob:mem/1'
  && paLookupObjectUrl(m, 'fallback/023_人民广场_下一站.mp3') === 'blob:mem/1'
  && paLookupObjectUrl(m, 'missing.mp3') === null);

assert.strictEqual(fail, 0, JSON.stringify(failed));
console.log(JSON.stringify({ passed: true, pass, fail }));

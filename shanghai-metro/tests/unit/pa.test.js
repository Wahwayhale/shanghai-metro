/* ------------------------------------------------------------------
   原声报站清单 + 大小交路/大站车/方向 单测（61_pa_manifest.js & 62_services.js）
   零浏览器依赖，可在 Node 直接运行。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..', '..');
const repoRoot = path.resolve(root, '..');
const {
  PA_DATA, PA_LINE_ALIASES, paNormStation, paPickClip
} = require(path.join(root, 'parts', '61_pa_manifest.js'));
const {
  SHORT_TURN_RULES, routeVariantsFor, buildEffectiveRouteDef, routePaCoverage, assignAiServiceMeta
} = require(path.join(root, 'parts', '62_services.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

/* 1. 验证清单中所有 1123 个 MP3 文件均已在 pa_audio/ 与 deploy/pa_audio/ 就位 */
let totalEntries = 0, missingMain = 0, missingDeploy = 0, badDur = 0;
for (const [badge, stations] of Object.entries(PA_DATA)) {
  for (const [stZh, kinds] of Object.entries(stations)) {
    for (const k of ['next', 'arr']) {
      for (const c of (kinds[k] || [])) {
        totalEntries++;
        if (!(c[1] > 0)) badDur++;
        if (!fs.existsSync(path.join(repoRoot, 'pa_audio', c[0]))) missingMain++;
        if (!fs.existsSync(path.join(repoRoot, 'deploy', 'pa_audio', c[0]))) missingDeploy++;
      }
    }
  }
}
ok('清单总条目等于 1123', totalEntries === 1123, totalEntries);
ok('pa_audio MP3 文件全部存在', missingMain === 0, missingMain);
ok('deploy/pa_audio MP3 文件全部存在', missingDeploy === 0, missingDeploy);
ok('MP3 时长均大于 0', badDur === 0, badDur);

/* 2. 站名别名与空格规范化 */
ok('2号线 浦东1号2号航站楼 别名映射', paNormStation('2', '浦东1号2号航站楼') === '浦东国际机场');
ok('2号线 浦东南路 别名映射', paNormStation('2', '浦东南路') === '东昌路');
ok('2号线 国家会展中心 独立实声站名不映射为徐泾东', paNormStation('2', '国家会展中心') === '国家会展中心');
ok('4号线 向城路 别名映射', paNormStation('4', '向城路') === '浦电路');
ok('9号线 上海松江站 别名映射', paNormStation('9', '上海松江站') === '松江南站');
ok('15号线 景洪路 独立实声站名不映射为华泾西', paNormStation('15', '景洪路') === '景洪路');
ok('6/8号线尾空格自动裁剪', paNormStation('6', ' 临沂新村 ') === '临沂新村');

/* 3. 方向与交路精准匹配 */
{
  const pNext = paPickClip('2', '世纪大道', 'next', { destZh: '浦东国际机场', isTerm: false });
  ok('2号线 正向 世纪大道 next 命中', pNext.clip && pNext.clip.f === '02号线/031_世纪大道_下一站.mp3', pNext);

  const glFwd = paPickClip('2', '广兰路', 'next', { destZh: '浦东国际机场', isTerm: false });
  ok('2号线 大交路 广兰路 next 往浦东', glFwd.clip && glFwd.clip.f.includes('往浦东国际机场'), glFwd);

  const glShort = paPickClip('2', '广兰路', 'next', { destZh: '广兰路', isTerm: true });
  ok('2号线 小交路 广兰路 next 往广兰路', glShort.clip && glShort.clip.f.includes('往广兰路'), glShort);

  const glTermArr = paPickClip('2', '广兰路', 'arr', { destZh: '广兰路', isTerm: true });
  ok('2号线 小交路 广兰路 arr 命中实声且无需 TTS 后缀', glTermArr.clip && glTermArr.clip.needTermSuffix === false, glTermArr);

  const pRevNext = paPickClip('2', '世纪大道', 'next', { destZh: '徐泾东', isTerm: false });
  ok('2号线 反向中间站 next 命中该站真声 MP3', pRevNext.clip && pRevNext.clip.f === '02号线/031_世纪大道_下一站.mp3' && pRevNext.reason === 'station-next-match', pRevNext);

  const pRevArr = paPickClip('2', '世纪大道', 'arr', { destZh: '徐泾东', isTerm: false });
  ok('2号线 反向中间站 arr 可复用实声', pRevArr.clip && pRevArr.clip.f === '02号线/032_世纪大道_到站.mp3' && !pRevArr.clip.flags.includes('T'), pRevArr);

  const pxNext = paPickClip('2', '蟠祥路·国家会计学院', 'next', { destZh: '蟠祥路·国家会计学院', isTerm: true });
  ok('2号线 西延 蟠祥路·国家会计学院 终到 next', pxNext.clip && pxNext.clip.f === '02号线/062_蟠祥路·国家会计学院_下一站.mp3' && pxNext.clip.flags === 'TL', pxNext);

  const pxArr = paPickClip('2', '蟠祥路·国家会计学院', 'arr', { destZh: '蟠祥路·国家会计学院', isTerm: true });
  ok('2号线 西延 蟠祥路·国家会计学院 终到 arr', pxArr.clip && pxArr.clip.f === '02号线/063_蟠祥路·国家会计学院_到站.mp3' && pxArr.clip.flags === 'TL', pxArr);

  const neccNext = paPickClip('2', '国家会展中心', 'next', { destZh: '浦东1号2号航站楼', isTerm: false });
  ok('2号线 国家会展中心 独立 next 实声', neccNext.clip && neccNext.clip.f === '02号线/064_国家会展中心_下一站.mp3' && neccNext.clip.flags === 'L', neccNext);

  const neccArr = paPickClip('2', '国家会展中心', 'arr', { destZh: '浦东1号2号航站楼', isTerm: false });
  ok('2号线 国家会展中心 独立 arr 实声', neccArr.clip && neccArr.clip.f === '02号线/065_国家会展中心_到站.mp3' && neccArr.clip.flags === 'L', neccArr);
}

/* 4. 4/10/11/16 号线专项 */
{
  const yslLoop = paPickClip('4', '宜山路', 'next', { destZh: '环线', isLoop: true, isTerm: false });
  ok('4号线 环线 宜山路 next 往环线', yslLoop.clip && yslLoop.clip.f.includes('往环线'), yslLoop);

  const yslShortArr = paPickClip('4', '宜山路', 'arr', { destZh: '宜山路', isTerm: true });
  ok('4号线 小交路 宜山路 终到到站', yslShortArr.clip && yslShortArr.clip.f.includes('往宜山路') && yslShortArr.clip.needTermSuffix === false, yslShortArr);

  const l10Short = paPickClip('10', '江湾体育场', 'arr', { destZh: '江湾体育场', isTerm: true });
  ok('10号线 江湾体育场 终到到站', l10Short.clip && l10Short.clip.f.includes('往江湾体育场') && l10Short.clip.flags.includes('T'), l10Short);

  const l11Sanlin = paPickClip('11', '三林', 'arr', { destZh: '三林', isTerm: true });
  ok('11号线 三林 终到到站', l11Sanlin.clip && l11Sanlin.clip.dir === '三林' && l11Sanlin.clip.flags.includes('T'), l11Sanlin);

  const l11NonTerm = paPickClip('11', '三林', 'arr', { destZh: '迪士尼', isTerm: false });
  ok('11号线 三林 非终到不选终到音', l11NonTerm.clip && !l11NonTerm.clip.flags.includes('T'), l11NonTerm);

  const l16Exp = paPickClip('16', '罗山路', 'next', { destZh: '滴水湖', isExpress: true });
  ok('16号线 大站车 罗山路 选中大站车预告', l16Exp.clip && l16Exp.clip.flags.includes('D') && l16Exp.clip.f.includes('大站车预告'), l16Exp);

  const l16Norm = paPickClip('16', '罗山路', 'next', { destZh: '滴水湖', isExpress: false });
  ok('16号线 普通车 罗山路 不播大站车预告', l16Norm.clip && !l16Norm.clip.flags.includes('D'), l16Norm);
}

/* 5. 有非终到录音的站点非终到时严禁误播 T 终到音，且 PA_DATA 全站跨方向均可命中真实 MP3 */
let leakedT = 0, missNext = 0, missArr = 0;
for (const [badge, stations] of Object.entries(PA_DATA)) {
  for (const [stZh, kinds] of Object.entries(stations)) {
    const hasNonTermArr = (kinds.arr || []).some(c => !(c[3] || '').includes('T'));
    const r = paPickClip(badge, stZh, 'arr', { destZh: '__other__', isTerm: false });
    if ((kinds.arr || []).length && !r.clip) missArr++;
    if (hasNonTermArr && r.clip && r.clip.flags.includes('T')) leakedT++;
    const rn = paPickClip(badge, stZh, 'next', { destZh: '__other__', isTerm: false });
    if ((kinds.next || []).length && !rn.clip) missNext++;
  }
}
ok('有非终到录音的站点非终到到站严禁误播含全体下车音', leakedT === 0, leakedT);
ok('PA_DATA 全站跨方向均可命中真实 next/arr MP3', missNext === 0 && missArr === 0, { missNext, missArr });

/* 6. 在完整 LINES/ROUTES 下验证大小交路构建与覆盖率 */
global.paNormStation = paNormStation;
global.paPickClip = paPickClip;
const ctx = { console };
vm.createContext(ctx);
for (const f of ['10_data.js', '12_network.js', '15_official.js']) {
  const code = fs.readFileSync(path.join(root, 'parts', f), 'utf8').replace(/^\s*import\s+[^;\n]+;?\s*$/mg, '');
  vm.runInContext(code, ctx);
}
vm.runInContext('this.LINES = LINES; this.ROUTES = ROUTES; this.OFFICIAL_RUN = typeof OFFICIAL_RUN !== "undefined" ? OFFICIAL_RUN : {}; this.OFFICIAL_RUN_NETWORK = typeof OFFICIAL_RUN_NETWORK !== "undefined" ? OFFICIAL_RUN_NETWORK : {};', ctx);
global.OFFICIAL_RUN = ctx.OFFICIAL_RUN;
global.OFFICIAL_RUN_NETWORK = ctx.OFFICIAL_RUN_NETWORK;
const ROUTES = ctx.ROUTES;
const LINES = ctx.LINES;

const full2 = ROUTES.find(r => r.id === 'full2');
const v2 = routeVariantsFor(full2);
ok('2号线包含大小交路方案', v2.some(v => v.id === 'std') && v2.some(v => v.id === 'short_gl'), v2.map(v => v.id));

const eff2Short = buildEffectiveRouteDef(full2, LINES[full2.line], 'short_gl', false, LINES);
ok('2号线 广兰路小交路起讫正确', eff2Short.serviceKind === '小交路' && eff2Short.line.stations[0].zh === '淞虹路' && eff2Short.line.stations[eff2Short.line.stations.length - 1].zh === '广兰路', eff2Short.def.title);
ok('2号线 小交路精确切片官方运行时分', Array.isArray(eff2Short.def.officialRunTimes) && eff2Short.def.officialRunTimes.length === 19 && eff2Short.def.officialRunTimes[0] === null, eff2Short.def.officialRunTimes);

const eff2Rev = buildEffectiveRouteDef(full2, LINES[full2.line], 'short_gl', true, LINES);
ok('2号线 反向小交路广兰路→淞虹路', eff2Rev.reverse === true && eff2Rev.line.stations[0].zh === '广兰路' && eff2Rev.line.stations[eff2Rev.line.stations.length - 1].zh === '淞虹路' && eff2Rev.def.officialRunTimes[0] === null, eff2Rev.def.title);

const full4 = ROUTES.find(r => r.id === 'full4');
const eff4Short = buildEffectiveRouteDef(full4, LINES[full4.line], 'short_ys', false, LINES);
ok('4号线 宜山路小交路退出环线并终到宜山路', eff4Short.def.loop === false && eff4Short.line.stations.length === 26 && eff4Short.line.stations[0].zh === '上海体育馆' && eff4Short.line.stations[25].zh === '宜山路', eff4Short.def.title);

const eff4LoopRev = buildEffectiveRouteDef(full4, LINES[full4.line], 'std', true, LINES);
ok('4号线 环线禁止直接倒序', eff4LoopRev.reverse === false && eff4LoopRev.def.loop === true);

const full11 = ROUTES.find(r => r.id === 'full11');
const v11 = routeVariantsFor(full11);
ok('11号线含嘉定北支线与三林/罗山路小交路', v11.some(v => v.id === 'main_jd') && v11.some(v => v.id === 'short_sl') && v11.some(v => v.id === 'short_ls'), v11.map(v => v.id));
const eff11Jd = buildEffectiveRouteDef(full11, LINES[full11.line], 'main_jd', false, LINES);
ok('11号线 嘉定北支线终点为嘉定北', eff11Jd.line.stations[eff11Jd.line.stations.length - 1].zh === '嘉定北', eff11Jd.def.title);

const full16 = ROUTES.find(r => r.id === 'full16');
const eff16Exp = buildEffectiveRouteDef(full16, LINES[full16.line], 'express', false, LINES);
ok('16号线 大站车 stopPlan 为 6 站', Array.isArray(eff16Exp.def.stopPlan) && eff16Exp.def.stopPlan.length === 6 && eff16Exp.serviceKind === '大站车', eff16Exp.def.stopPlan);

/* 7. 全路网 1~18 号线默认正向（std）实声覆盖率均 >= 80% */
let lowCov = [];
for (let li = 1; li <= 18; li++) {
  const r = ROUTES.find(x => x.id === 'full' + li);
  if (!r) continue;
  const l = LINES[r.line];
  const eff = buildEffectiveRouteDef(r, l, 'std', false, LINES);
  const cov = routePaCoverage(l.badge, eff.line.stations, { isLoop: !!eff.def.loop, isExpress: !!eff.def.stopPlan, stopPlan: eff.def.stopPlan });
  if (cov.total > 0 && (cov.nextHit / cov.total < 0.80 || cov.arrHit / cov.total < 0.80)) {
    lowCov.push({ id: r.id, next: `${cov.nextHit}/${cov.total}`, arr: `${cov.arrHit}/${cov.total}` });
  }
}
ok('全路网 1~18 号线默认正向实声报站覆盖率均 >= 80%', lowCov.length === 0, lowCov);
{
  const l2 = LINES[ROUTES.find(x => x.id === 'full2').line];
  const cov2Fwd = routePaCoverage(l2.badge, l2.stations, { isLoop: false });
  const cov2Rev = routePaCoverage(l2.badge, l2.stations.slice().reverse(), { isLoop: false });
  ok('2号线全线 31 站正反向非始发 30/30 实声全覆盖',
    l2.stations.length === 31 && cov2Fwd.total === 30 && cov2Fwd.nextHit === 30 && cov2Fwd.arrHit === 30 &&
    cov2Rev.total === 30 && cov2Rev.nextHit === 30 && cov2Rev.arrHit === 30, { cov2Fwd, cov2Rev });
}
{
  const jhToGucun = paPickClip('15', '景洪路', 'next', { destZh: '顾村公园', isTerm: false });
  ok('15号线 往顾村公园 景洪路 next 拼接顾村公园前导并跳过紫竹高新区终点播报',
    jhToGucun.reason === 'dir-intro-splice' && jhToGucun.clip &&
    jhToGucun.clip.f === '15号线/060_景洪路_下一站.mp3' &&
    jhToGucun.clip.startAt > 6 && jhToGucun.clip.prefixClip &&
    jhToGucun.clip.prefixClip.f === '15号线/001_顾村公园_下一站.mp3' &&
    jhToGucun.clip.prefixClip.endAt === 5.82, jhToGucun);

  const jhToZz = paPickClip('15', '景洪路', 'next', { destZh: '紫竹高新区', isTerm: false });
  ok('15号线 往紫竹高新区 景洪路 next 直播原声从 0 秒起',
    jhToZz.reason === 'dir-next-match' && jhToZz.clip &&
    jhToZz.clip.f === '15号线/060_景洪路_下一站.mp3' &&
    jhToZz.clip.startAt === 0 && !jhToZz.clip.prefixClip, jhToZz);

  const jhArr = paPickClip('15', '景洪路', 'arr', { destZh: '顾村公园', isTerm: false });
  ok('15号线 景洪路 到站 arr 命中独立实声 061',
    jhArr.clip && jhArr.clip.f === '15号线/061_景洪路_到站.mp3' && jhArr.clip.flags === 'L', jhArr);

  const jqToGc = paPickClip('15', '锦秋路', 'next', { destZh: '顾村公园', isTerm: false });
  const fxToGc = paPickClip('15', '丰翔路', 'next', { destZh: '顾村公园', isTerm: false });
  ok('15号线 锦秋路/丰翔路 修正 dir 为紫竹高新区并在往顾村公园方向拼接前导',
    jqToGc.reason === 'dir-intro-splice' && jqToGc.clip.dir === '紫竹高新区' && jqToGc.clip.startAt > 5.8 &&
    fxToGc.reason === 'dir-intro-splice' && fxToGc.clip.dir === '紫竹高新区' && fxToGc.clip.startAt > 5.8,
    { jqToGc, fxToGc });

  const jhShort = paPickClip('15', '景洪路', 'next', { destZh: '双柏路', isTerm: false });
  ok('15号线 小交路 景洪路 仅播叮咚前导不误播紫竹高新区',
    jhShort.reason === 'station-next-trimmed' && jhShort.clip && jhShort.clip.startAt > 6 &&
    jhShort.clip.prefixClip && jhShort.clip.prefixClip.f === '15号线/001_顾村公园_下一站.mp3' &&
    jhShort.clip.prefixClip.endAt === 1.75, jhShort);

  const gcTerm = paPickClip('15', '顾村公园', 'next', { destZh: '顾村公园', isTerm: true });
  const zzTerm = paPickClip('15', '紫竹高新区', 'next', { destZh: '紫竹高新区', isTerm: true });
  ok('15号线 两端终点站保留完整终到预告不切片',
    gcTerm.reason === 'term-next-match' && gcTerm.clip.f === '15号线/001_顾村公园_下一站.mp3' && gcTerm.clip.startAt === 0 && !gcTerm.clip.prefixClip &&
    zzTerm.reason === 'term-next-match' && zzTerm.clip.f === '15号线/059_紫竹高新区_下一站.mp3' && zzTerm.clip.startAt === 0 && !zzTerm.clip.prefixClip,
    { gcTerm, zzTerm });

  const l15 = LINES[ROUTES.find(x => x.id === 'full15').line];
  const inter = l15.stations.slice(1, -1);
  const badInter = inter.filter(s => {
    const r = paPickClip('15', s.zh, 'next', { destZh: '顾村公园', isTerm: false });
    return !(r.reason === 'dir-intro-splice' && r.clip && r.clip.startAt > 5.5 && r.clip.prefixClip && r.clip.prefixClip.f === '15号线/001_顾村公园_下一站.mp3');
  }).map(s => s.zh);
  const cov15Fwd = routePaCoverage('15', l15.stations, { isLoop: false });
  ok('15号线 全线 28 个中间站往顾村公园均拼接前导且正向 29/29 实声覆盖',
    inter.length === 28 && badInter.length === 0 && cov15Fwd.total === 29 && cov15Fwd.nextHit === 29 && cov15Fwd.arrHit === 29,
    { badInter, cov15Fwd });
}

/* 醉白池：两种事件分别使用重切后的完整片段，SHA 与可再生成回执一致。 */
const zuibaichiReceipt = JSON.parse(fs.readFileSync(path.join(root, 'assets/pa-overrides/9.json'), 'utf8'));
ok('醉白池仅覆盖本站，不冻结整条9号线清单', zuibaichiReceipt.scope === 'stations' && Object.keys(zuibaichiReceipt.stations).join() === '醉白池');
const zuibaichiRanges = zuibaichiReceipt.recuts['醉白池'].ranges;
ok('醉白池切点位于到站提示音之前的静音', zuibaichiRanges.next[0] === 44.78 && zuibaichiRanges.next[1] === 66.5 && zuibaichiRanges.arr[0] === 66.5 && zuibaichiRanges.arr[1] === 85.52);
for (const kind of ['next', 'arr']) {
  const expected = zuibaichiReceipt.stations['醉白池'][kind][0];
  const actual = PA_DATA['9']['醉白池'][kind][0];
  ok('醉白池清单与重切回执一致 ' + kind, JSON.stringify(actual) === JSON.stringify(expected));
  const bytes = fs.readFileSync(path.join(repoRoot, 'pa_audio', expected[0]));
  ok('醉白池重切音频SHA256一致 ' + kind, crypto.createHash('sha256').update(bytes).digest('hex') === zuibaichiReceipt.sha256[expected[0]]);
  const selected = paPickClip('9', '醉白池', kind, { destZh: '曹路', isTerm: false }).clip;
  ok('醉白池事件正确匹配完整左侧开门录音 ' + kind, selected && selected.f === expected[0] && selected.dur === expected[1] && selected.door === '左' && selected.startAt === 0 && !selected.endAt);
  const range = zuibaichiRanges[kind];
  ok('醉白池实际登记时长吻合新边界 ' + kind, Math.abs(expected[1] - (range[1] - range[0])) < 0.12);
}

/* 11号线新版：只命中已校验的86段人声分离录音，保留支线与小交路语义。 */
const l11Receipt = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'pa-overrides', '11.json'), 'utf8'));
ok('11号线清单与可再生成覆盖层完全一致', JSON.stringify(PA_DATA['11']) === JSON.stringify(l11Receipt.stations));
let l11Clips = 0, l11BadHashes = 0, l11BadPicks = 0;
for (const [station, kinds] of Object.entries(l11Receipt.stations)) {
  for (const kind of ['next', 'arr']) {
    for (const entry of kinds[kind]) {
      l11Clips++;
      const bytes = fs.readFileSync(path.join(repoRoot, 'pa_audio', entry[0]));
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== l11Receipt.sha256[entry[0]]) l11BadHashes++;
      const picked = paPickClip('11', station, kind, { destZh: entry[2], isTerm: entry[3].includes('T') });
      if (!picked.clip || picked.clip.f !== entry[0] || picked.clip.dur !== entry[1]) l11BadPicks++;
    }
  }
}
ok('11号线40站86段原始MP3与导入SHA256一致', Object.keys(PA_DATA['11']).length === 40 && l11Clips === 86 && l11BadHashes === 0, { l11Clips, l11BadHashes });
ok('11号线所有站点/类型/方向均命中新素材', l11BadPicks === 0, l11BadPicks);
for (const kind of ['next', 'arr']) {
  const kangheng = paPickClip('11', '康恒路', kind, { destZh: '嘉定北', isTerm: false });
  ok('康恒路新增真实录音 ' + kind, kangheng.clip && kangheng.clip.f.includes('/人声分离/') && kangheng.clip.f.includes('_康恒路_') && !kangheng.clip.flags.includes('T'), kangheng);
  for (const station of ['三林', '罗山路']) {
    const terminal = paPickClip('11', station, kind, { destZh: station, isTerm: true });
    const through = paPickClip('11', station, kind, { destZh: '嘉定北', isTerm: false });
    const reverse = paPickClip('11', station, kind, { destZh: '迪士尼', isTerm: false });
    ok(station + '小交路终点与双向普通停站分离 ' + kind,
      terminal.clip && terminal.clip.flags.includes('T') && terminal.clip.f.includes('【小交路】') &&
      through.clip && !through.clip.flags.includes('T') && !through.clip.f.includes('终点站清客') &&
      reverse.clip && reverse.clip.f === through.clip.f, { terminal, through, reverse });
  }
  for (const destZh of ['嘉定北', '花桥']) {
    const branch = paPickClip('11', '嘉定新城', kind, { destZh, isTerm: false });
    ok('嘉定新城按支线选新音频 ' + kind + ' ' + destZh, branch.clip && branch.clip.dir === destZh && branch.clip.f.includes('_往' + destZh), branch);
  }
}
const l11Route = ROUTES.find(r => r.id === 'full11');
for (const variant of routeVariantsFor(l11Route)) {
  for (const reverse of [false, true]) {
    const effective = buildEffectiveRouteDef(l11Route, LINES[l11Route.line], variant.id, reverse, LINES);
    const coverage = routePaCoverage('11', effective.line.stations, { isLoop: false });
    ok('11号线新版全交路覆盖 ' + variant.id + (reverse ? ' 反向' : ' 正向'),
      coverage.total > 0 && coverage.nextHit === coverage.total && coverage.arrHit === coverage.total, coverage);
  }
}

/* 8. AI 大小交路混跑元数据 */
const ai2 = { dir: 1, stops: true, s: 100 };
const sts2WithS = LINES[full2.line].stations.map((s, idx) => Object.assign({ stopS: (idx + 1) * 1200 }, s));
assignAiServiceMeta(ai2, LINES[full2.line], sts2WithS, 1);
ok('2号线 AI 奇数槽位分配广兰路小交路', ai2.serviceKind === '小交路' && ai2.destZh === '广兰路', ai2);

const ai16 = { dir: 1, stops: true, s: 100 };
assignAiServiceMeta(ai16, LINES[full16.line], LINES[full16.line].stations, 1);
ok('16号线 AI 奇数槽位分配大站车', ai16.serviceKind === '大站车', ai16);

const importerTests = require('child_process').spawnSync(process.env.PYTHON || 'python', [path.join(__dirname, 'pa_import.test.py')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
ok('报站导入器11项回归：完整配对/支线/终点/校验/再生成', importerTests.status === 0, { status: importerTests.status, error: String(importerTests.error || ''), stdout: importerTests.stdout, stderr: importerTests.stderr });

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }, null, 1));
process.exit(fail === 0 ? 0 : 1);

/* ------------------------------------------------------------------
   原声报站清单 + 大小交路/大站车/方向 单测（61_pa_manifest.js & 62_services.js）
   零浏览器依赖，可在 Node 直接运行。
   ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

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

/* 1. 验证清单中所有 1117 个 MP3 文件均已在 pa_audio/ 与 deploy/pa_audio/ 就位 */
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
ok('清单总条目等于 1117', totalEntries === 1117, totalEntries);
ok('pa_audio MP3 文件全部存在', missingMain === 0, missingMain);
ok('deploy/pa_audio MP3 文件全部存在', missingDeploy === 0, missingDeploy);
ok('MP3 时长均大于 0', badDur === 0, badDur);

/* 2. 站名别名与空格规范化 */
ok('2号线 浦东1号2号航站楼 别名映射', paNormStation('2', '浦东1号2号航站楼') === '浦东国际机场');
ok('2号线 浦东南路 别名映射', paNormStation('2', '浦东南路') === '东昌路');
ok('2号线 国家会展中心 别名映射', paNormStation('2', '国家会展中心') === '徐泾东');
ok('4号线 向城路 别名映射', paNormStation('4', '向城路') === '浦电路');
ok('9号线 上海松江站 别名映射', paNormStation('9', '上海松江站') === '松江南站');
ok('15号线 景洪路 别名映射', paNormStation('15', '景洪路') === '华泾西');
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

/* 8. AI 大小交路混跑元数据 */
const ai2 = { dir: 1, stops: true, s: 100 };
const sts2WithS = LINES[full2.line].stations.map((s, idx) => Object.assign({ stopS: (idx + 1) * 1200 }, s));
assignAiServiceMeta(ai2, LINES[full2.line], sts2WithS, 1);
ok('2号线 AI 奇数槽位分配广兰路小交路', ai2.serviceKind === '小交路' && ai2.destZh === '广兰路', ai2);

const ai16 = { dir: 1, stops: true, s: 100 };
assignAiServiceMeta(ai16, LINES[full16.line], LINES[full16.line].stations, 1);
ok('16号线 AI 奇数槽位分配大站车', ai16.serviceKind === '大站车', ai16);

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }, null, 1));
process.exit(fail === 0 ? 0 : 1);

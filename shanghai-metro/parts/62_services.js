/* =====================================================================
   大小交路 / 区间折返 / 大站车 / 开行方向方案（基于现有 39 条基线交路扩展）
   零 DOM/Three 依赖，可在 Node 单测；未传变体时严格保持原交路行为。
   ===================================================================== */
const SHORT_TURN_RULES = {
  full1: [
    { id: 'short_n', kind: '小交路', title: '上海南站 ↔ 富锦路', seg: '小交路', segEn: 'SHORT TURN', slice: [4, 27] },
    { id: 'short_s', kind: '小交路', title: '莘庄 ↔ 上海火车站', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 15] }
  ],
  full2: [
    { id: 'short_gl', kind: '小交路', title: '淞虹路 ↔ 广兰路', seg: '小交路', segEn: 'SHORT TURN', slice: [4, 22] }
  ],
  full3: [
    { id: 'short_cjn', kind: '小交路', title: '上海南站 ↔ 长江南路', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 20] }
  ],
  full4: [
    { id: 'short_ys', kind: '小交路', title: '上海体育馆 → 宜山路', seg: '小交路', segEn: 'SHORT TURN', loop: false, wrapFrom: 16, wrapEndIdx: 15 }
  ],
  l4full: [
    { id: 'short_ys', kind: '小交路', title: '上海体育馆 → 宜山路', seg: '小交路', segEn: 'SHORT TURN', loop: false, wrapFrom: 16, wrapEndIdx: 15 }
  ],
  full5: [
    { id: 'main_fx', kind: '主线', title: '奉贤新城 ↔ 莘庄', seg: '奉贤主线', segEn: 'MAIN LINE', pickIndices: [0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15, 16, 17, 18] },
    { id: 'branch_mh', kind: '支线', title: '闵行开发区 ↔ 东川路', seg: '闵行支线', segEn: 'BRANCH', slice: [8, 12] },
    { id: 'short_dcl', kind: '小交路', title: '东川路 ↔ 莘庄', seg: '小交路', segEn: 'SHORT TURN', slice: [12, 18] }
  ],
  full6: [
    { id: 'short_jf', kind: '小交路', title: '巨峰路 ↔ 高青路', seg: '小交路', segEn: 'SHORT TURN', slice: [10, 22] }
  ],
  full7: [
    { id: 'short_qh', kind: '小交路', title: '祁华路 ↔ 杨高南路', seg: '小交路', segEn: 'SHORT TURN', slice: [5, 28] }
  ],
  full8: [
    { id: 'short_yj', kind: '小交路', title: '延吉中路 ↔ 沈杜公路', seg: '小交路', segEn: 'SHORT TURN', slice: [4, 29] }
  ],
  full9: [
    { id: 'short_zc', kind: '小交路', title: '中春路 ↔ 杨高中路', seg: '小交路', segEn: 'SHORT TURN', slice: [9, 25] }
  ],
  full10: [
    { id: 'short_jwt', kind: '小交路', title: '虹桥火车站 ↔ 江湾体育场', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 24] },
    { id: 'short_xjwc', kind: '小交路', title: '虹桥火车站 ↔ 新江湾城', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 27] }
  ],
  full11: [
    { id: 'huaqiao', kind: '大交路', title: '罗山路 ↔ 花桥', seg: '花桥支线', segEn: 'HUAQIAO', slice: [3, 36] },
    { id: 'main_jd', kind: '大交路', title: '迪士尼 ↔ 嘉定北', seg: '嘉定主线', segEn: 'MAIN LINE', spliceJiading: true, startIdx: 0 },
    { id: 'short_sl', kind: '小交路', title: '三林 ↔ 嘉定北', seg: '小交路', segEn: 'SHORT TURN', spliceJiading: true, startIdx: 8 },
    { id: 'short_ls', kind: '小交路', title: '迪士尼 ↔ 罗山路', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 3] }
  ],
  full12: [
    { id: 'short_glg', kind: '小交路', title: '桂林公园 ↔ 金海路', seg: '小交路', segEn: 'SHORT TURN', slice: [6, 31] },
    { id: 'short_qs', kind: '小交路', title: '七莘路 ↔ 桂林公园', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 6] }
  ],
  full15: [
    { id: 'short_sb', kind: '小交路', title: '双柏路 ↔ 古浪路', seg: '小交路', segEn: 'SHORT TURN', slice: [3, 24] }
  ],
  full16: [
    { id: 'express', kind: '大站车', title: '龙阳路 → 滴水湖（大站车）', seg: '大站车', segEn: 'EXPRESS', start: '07:00:00', stopPlan: [0, 2, 6, 8, 11, 12],
      runTimes: [150, 140, 155, 155, 150, 155, 225, 225, 220, 270, 270, 154] },
    { id: 'short_hn', kind: '小交路', title: '龙阳路 ↔ 惠南', seg: '小交路', segEn: 'SHORT TURN', slice: [0, 8] }
  ],
  full18: [
    { id: 'short_cj', kind: '小交路', title: '航头 ↔ 长江南路', seg: '一期小交路', segEn: 'SHORT TURN', slice: [0, 25] }
  ]
};

/** 列出指定交路可选的大交路 / 小交路 / 大站车方案 */
function routeVariantsFor(def) {
  if (!def) return [];
  const stdKind = def.loop ? '环线' : def.stopPlan ? '大站车' : (def.seg === '支线' || def.seg === '嘉定支线') ? '支线' : (def.id.startsWith('full') ? '大交路' : def.seg || '标准');
  const out = [{
    id: 'std', kind: stdKind, seg: def.seg || stdKind, segEn: def.segEn || 'STANDARD',
    title: def.title, stopPlan: def.stopPlan || null, loop: !!def.loop
  }];
  /* The official combined Line 5 station source also contains the Minhang branch.
     A standard main-line journey must not detour into that dead-end branch. */
  if (def.id === 'full5') out[0].pickIndices = SHORT_TURN_RULES.full5[0].pickIndices;
  if (def.id === 'full11') { out[0].spliceJiading = true; out[0].startIdx = 0; out[0].title = '迪士尼 ↔ 嘉定北'; }
  const extras = SHORT_TURN_RULES[def.id] || [];
  for (const ex of extras) out.push(ex);
  return out;
}

function resolveBaseOfficialRun(def) {
  if (typeof OFFICIAL_RUN !== 'undefined' && OFFICIAL_RUN[def.id]) return OFFICIAL_RUN[def.id];
  if (typeof OFFICIAL_RUN_NETWORK !== 'undefined' && OFFICIAL_RUN_NETWORK[def.id]) return OFFICIAL_RUN_NETWORK[def.id];
  return null;
}

/**
 * 基于交路 + 变体 + 正反向，派生完整运行时定义（不污染原 ROUTES[i]）
 */
function buildEffectiveRouteDef(def, baseLine, variantId, reverse, linesArr) {
  const variants = routeVariantsFor(def);
  const chosen = variants.find(v => v.id === variantId) || variants[0];
  const srcStations = (def.stations || (baseLine && baseLine.stations) || []).map(s => Object.assign({}, s));
  let sts = srcStations;
  let stopPlan = def.stopPlan ? def.stopPlan.slice() : null;
  let isLoop = !!def.loop;
  let origRun = resolveBaseOfficialRun(def);
  let runTimes = origRun ? origRun.slice() : null;

  if (chosen && (chosen.id !== 'std' || chosen.pickIndices || chosen.spliceJiading)) {
    if (chosen.pickIndices) {
      sts = chosen.pickIndices.map(i => srcStations[i]).filter(Boolean);
      const supplied = typeof OPERATION_RUN_TIMES !== 'undefined' && OPERATION_RUN_TIMES[def.id + ':' + chosen.id];
      runTimes = supplied ? supplied.slice() : null;
      if (chosen.id === 'std') origRun = runTimes;
      stopPlan = null;
      isLoop = false;
    } else if (chosen.slice) {
      const [a, b] = chosen.slice;
      sts = srcStations.slice(a, b + 1);
      if (runTimes && runTimes.length > b) runTimes = [null, ...runTimes.slice(a + 1, b + 1)];
      else runTimes = null;
      stopPlan = null;
      isLoop = false;
    } else if (chosen.wrapFrom != null) {
      const w = chosen.wrapFrom;
      sts = [...srcStations.slice(w), ...srcStations.slice(0, w)];
      runTimes = null;
      stopPlan = null;
      isLoop = !!chosen.loop;
    } else if (chosen.spliceJiading) {
      /* 11 号线主线：0..29(嘉定新城) 接 10_data L11 前 3 站倒序 [白银路, 嘉定西, 嘉定北] */
      const L = linesArr || (typeof LINES !== 'undefined' ? LINES : []);
      const legacy11 = L.find(x => x && x.id === 'L11');
      const jdn = srcStations.findIndex(s => s.zh === '嘉定新城');
      const startI = chosen.startIdx || 0;
      const stem = jdn >= 0 ? srcStations.slice(startI, jdn + 1) : srcStations.slice(startI);
      const jdBranch = legacy11 ? [legacy11.stations[2], legacy11.stations[1], legacy11.stations[0]].filter(Boolean).map(s => Object.assign({}, s)) : [];
      sts = [...stem, ...jdBranch];
      if (origRun && jdn >= 0 && origRun.length >= jdn) {
        runTimes = [...origRun.slice(startI, jdn), 152, 212, 92];
      } else {
        runTimes = null;
      }
      stopPlan = null;
      isLoop = false;
    } else if (chosen.stopPlan) {
      stopPlan = chosen.stopPlan.slice();
      const supplied = typeof OPERATION_RUN_TIMES !== 'undefined' && OPERATION_RUN_TIMES[def.id + ':' + chosen.id];
      if (supplied) runTimes = supplied.slice();
      else if (chosen.runTimes) runTimes = chosen.runTimes.slice();
    }
  }

  /* 环线与大站车不直接倒序 */
  const allowReverse = !!reverse && !isLoop && !stopPlan;
  if (allowReverse) {
    sts = sts.slice().reverse().map(s => Object.assign({}, s));
    const reverseRun = typeof OPERATION_RUN_TIMES !== 'undefined' && OPERATION_RUN_TIMES[def.id + ':' + chosen.id + ':reverse'];
    if (reverseRun) runTimes = reverseRun.slice();
    else if (runTimes && runTimes.length === sts.length - 1) runTimes = runTimes.slice().reverse();
    else if (runTimes && runTimes.length === sts.length) runTimes = [null, ...runTimes.slice(1).reverse()];
    else runTimes = null;
  }

  if (chosen.id === 'std' && chosen.spliceJiading) origRun = runTimes;
  const effTitle = sts.length >= 2
    ? (isLoop ? `${sts[0].zh} → ${sts[0].zh}` : `${sts[0].zh} → ${sts[sts.length - 1].zh}`)
    : def.title;

  const effDef = Object.assign({}, def, {
    title: effTitle,
    seg: chosen.id === 'std' ? (allowReverse ? def.seg + '·返' : def.seg) : chosen.seg,
    segEn: chosen.id === 'std' ? def.segEn : chosen.segEn,
    start: (chosen && chosen.start) || def.start,
    loop: isLoop,
    stopPlan,
    stations: sts,
    serviceKind: chosen.kind,
    serviceVariantId: chosen.id,
    officialRunTimes: (chosen.id === 'std' && !allowReverse) ? origRun : runTimes
  });
  const effLine = Object.assign({}, baseLine, { stations: sts });
  if (typeof operatingOptionsFor === 'function' && typeof OPERATION_TIMES !== 'undefined') {
    effDef.operating = operatingOptionsFor(effDef, effLine, OPERATION_TIMES, def.operationWeekday == null ? 1 : def.operationWeekday);
    if (effDef.operating) effDef.start = ttOperationStart(effDef.start, effDef.operating);
  }
  return { def: effDef, line: effLine, reverse: allowReverse, serviceKind: chosen.kind, variant: chosen };
}

/** 统计当前选定交路+方向下真实 MP3 原声报站覆盖率（用于简报面板提示） */
function routePaCoverage(lineBadge, stations, opts = {}) {
  if (typeof paPickClip !== 'function' || !stations || !stations.length) return { nextHit: 0, arrHit: 0, total: 0 };
  const isLoop = !!opts.isLoop;
  const isExpress = !!opts.isExpress;
  const destZh = isLoop ? '环线' : stations[stations.length - 1].zh;
  const indices = opts.stopPlan ? opts.stopPlan : stations.map((_, i) => i);
  let nextHit = 0, arrHit = 0, total = 0;
  for (let k = 1; k < indices.length; k++) {
    const idx = indices[k];
    const st = stations[idx];
    if (!st) continue;
    total++;
    const isTerm = k === indices.length - 1 && !isLoop;
    const rn = paPickClip(lineBadge, st.zh, 'next', { destZh, isTerm, isLoop, isExpress });
    const ra = paPickClip(lineBadge, st.zh, 'arr', { destZh, isTerm, isLoop, isExpress });
    if (rn && rn.clip) nextHit++;
    if (ra && ra.clip) arrHit++;
  }
  return { nextHit, arrHit, total };
}

/** 为同线 AI 列车分配大交路 / 小交路 / 大站车运营标签，供 PIS 与调度面板展示 */
function assignAiServiceMeta(ai, lineObj, stations, slotIdx) {
  if (!ai || !stations || stations.length < 4) return;
  const badge = String((lineObj && lineObj.badge) || '');
  const endZh = ai.dir > 0 ? stations[stations.length - 1].zh : stations[0].zh;
  if (badge === '2' && ai.stops && slotIdx % 2 === 1) {
    const gl = stations.find(s => s.zh === '广兰路');
    if (gl && ai.dir > 0 && ai.s < gl.stopS) {
      ai.serviceKind = '小交路';
      ai.destZh = '广兰路';
      return;
    }
  }
  if (badge === '16' && ai.stops && slotIdx % 2 === 1) {
    ai.serviceKind = '大站车';
    ai.destZh = endZh;
    return;
  }
  if ((badge === '10' || badge === '11' || badge === '12') && ai.stops && slotIdx % 2 === 1) {
    const midHub = badge === '10' ? '新江湾城' : badge === '11' ? '罗山路' : '桂林公园';
    const hasHub = stations.some(s => s.zh === midHub);
    if (hasHub) {
      ai.serviceKind = '小交路';
      ai.destZh = midHub;
      return;
    }
  }
  ai.serviceKind = (lineObj && lineObj.loop) ? '环线' : '大交路';
  ai.destZh = endZh;
}

function ttOperationStart(start, operation) {
  const sec = operationClock(start);
  const adjusted = operatingNextStart(sec == null ? operation.first : sec, operation);
  const local = ((adjusted % 86400) + 86400) % 86400;
  return [Math.floor(local / 3600), Math.floor(local / 60) % 60, Math.floor(local) % 60].map(n => String(n).padStart(2, '0')).join(':');
}

/** The first page lists physical lines; route IDs remain stable for saves/ATS. */
function linePickerGroups(routes, lines) {
  const keys = Array.from({ length: 18 }, (_, i) => String(i + 1)).concat(['41', '51', 'CF']);
  return keys.map(key => {
    const routeIdx = routes.findIndex(r => r.id === 'full' + key);
    if (routeIdx < 0) return null;
    const routeIndices = [routeIdx];
    routes.forEach((r, i) => {
      const l = lines[r.line];
      if (i !== routeIdx && l && (String(l.lineNo) === key || (key === '3' && l.id === 'L34'))) routeIndices.push(i);
    });
    return { key, routeIdx, routeIndices };
  }).filter(Boolean);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SHORT_TURN_RULES, routeVariantsFor, buildEffectiveRouteDef, routePaCoverage, assignAiServiceMeta, linePickerGroups };
}

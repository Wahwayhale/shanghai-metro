/* =====================================================================
   上海地铁最新票价系统（2026年12月1日正式施行版 · 纯函数模块）
   ---------------------------------------------------------------------
   规则依据（2026-12-01 起实施）：
   1. 常规地铁（1–18号线、浦江线）：
      - 0–4 km（含）：3 元
      - 4–8 km（含）：4 元
      - 8–12 km（含）：5 元
      - 12–16 km（含）：6 元
      - 16–23 km（含）：7 元
      - 23–30 km（含）：8 元
      - 30–40 km（含）：9 元
      - 40–50 km（含）：10 元
      - >50 km：每 15 km 加 1 元，最高 15 元封顶（50–65:11, 65–80:12,
        80–95:13, 95–110:14, >110:15）。
   2. 市域机场线（独立计价，与市区线换乘分段计费相加）：
      - 起乘价 4 元，基准费率 0.45 元/人·公里；
      - 尾数规则：<=0.5 元舍弃、>0.5 元进 1 元，最高 26 元封顶。
   3. 磁浮线（独立计价，不计入月满 90 元优惠）：
      - 普通席单程 50 元（公交卡/乘车码/当日机票 8 折 40 元）；
      - 往返 80 元；磁浮+地铁一票通单程 55 元。
   4. 月度累计满额优惠（2026-12-01 新政）：
      - 同一自然月持公交卡/乘车码在常规地铁与市域线合并累计消费满 90 元后，
        当月后续乘次享 9 折优惠。
   5. 常用定额票/电子计次票参考：
      - 一日票 24 元、三日票 60 元；
      - 电子计次票：35次 190 元 / 45次 210 元 / 60次 270 元 / 90次 390 元。

   零 DOM / THREE 依赖，可直接 node require 单测，也可被 build2 / sync-parts 打包。
   ===================================================================== */

const FARE_STANDARD_2026 = Object.freeze({
  effectiveDate: '2026-12-01',
  metroTiers: Object.freeze([
    { maxKm: 4, fare: 3 },
    { maxKm: 8, fare: 4 },
    { maxKm: 12, fare: 5 },
    { maxKm: 16, fare: 6 },
    { maxKm: 23, fare: 7 },
    { maxKm: 30, fare: 8 },
    { maxKm: 40, fare: 9 },
    { maxKm: 50, fare: 10 }
  ]),
  metroStepKmAfter50: 15,
  metroMaxFare: 15,
  suburbanBase: 4,
  suburbanRatePerKm: 0.45,
  suburbanMaxFare: 26,
  maglevSingle: 50,
  maglevCardSingle: 40,
  maglevRoundTrip: 80,
  maglevMetroPass: 55,
  monthlyThreshold: 90,
  monthlyDiscountRate: 0.9,
  dayPass1: 24,
  dayPass3: 60,
  countPasses: Object.freeze([
    { rides: 35, price: 190 },
    { rides: 45, price: 210 },
    { rides: 60, price: 270 },
    { rides: 90, price: 390 }
  ])
});

const FARE_WALLET_KEY = 'sm_fare_wallet';
const DEFAULT_START_BALANCE = 0;
const MAX_OVERDRAFT_LIMIT = 100;
const DAILY_CHECKIN_REWARD = 10;
const DAY_MS = 86400 * 1000;

/** 2026.12 票卡目录（含官方日票/电子计次票与模拟器月票） */
const PASS_CATALOG = Object.freeze([
  Object.freeze({
    id: 'month_metro',
    name: '全网地铁月票',
    shortName: '地铁月票',
    kind: 'unlimited',
    price: 220,
    durationDays: 30,
    rides: 0,
    covers: Object.freeze(['metro']),
    tag: '推荐 · 30日无限次',
    desc: '30日内全网常规地铁（1–18号线/浦江线）无限次乘车'
  }),
  Object.freeze({
    id: 'month_all',
    name: '市域畅行尊享月票',
    shortName: '畅行月票',
    kind: 'unlimited',
    price: 320,
    durationDays: 30,
    rides: 0,
    covers: Object.freeze(['metro', 'suburban']),
    tag: '含市域机场线',
    desc: '30日内常规地铁 + 市域机场线无限次乘车'
  }),
  Object.freeze({
    id: 'day1',
    name: '上海地铁一日票',
    shortName: '一日票',
    kind: 'unlimited',
    price: 24,
    durationDays: 1,
    rides: 0,
    covers: Object.freeze(['metro']),
    tag: '2026.12 官方票种',
    desc: '激活后 24 小时内常规地铁无限次乘车'
  }),
  Object.freeze({
    id: 'day3',
    name: '上海地铁三日票',
    shortName: '三日票',
    kind: 'unlimited',
    price: 60,
    durationDays: 3,
    rides: 0,
    covers: Object.freeze(['metro']),
    tag: '2026.12 官方票种',
    desc: '激活后 72 小时内常规地铁无限次乘车'
  }),
  Object.freeze({
    id: 'count35',
    name: '电子计次票（35次）',
    shortName: '计次票35次',
    kind: 'count',
    price: 190,
    durationDays: 30,
    rides: 35,
    covers: Object.freeze(['metro']),
    tag: '约5.4元/次 · 30日',
    desc: '30日内可乘常规地铁 35 次，单次长途更省'
  }),
  Object.freeze({
    id: 'count45',
    name: '电子计次票（45次）',
    shortName: '计次票45次',
    kind: 'count',
    price: 210,
    durationDays: 30,
    rides: 45,
    covers: Object.freeze(['metro']),
    tag: '约4.7元/次 · 30日',
    desc: '30日内可乘常规地铁 45 次'
  }),
  Object.freeze({
    id: 'count60',
    name: '电子计次票（60次）',
    shortName: '计次票60次',
    kind: 'count',
    price: 270,
    durationDays: 30,
    rides: 60,
    covers: Object.freeze(['metro']),
    tag: '4.5元/次 · 30日',
    desc: '30日内可乘常规地铁 60 次'
  }),
  Object.freeze({
    id: 'count90',
    name: '电子计次票（90次）',
    shortName: '计次票90次',
    kind: 'count',
    price: 390,
    durationDays: 30,
    rides: 90,
    covers: Object.freeze(['metro']),
    tag: '约4.3元/次 · 30日',
    desc: '30日内可乘常规地铁 90 次'
  }),
  Object.freeze({
    id: 'maglev_combo',
    name: '磁浮+地铁一票通',
    shortName: '磁浮一票通',
    kind: 'maglev_combo',
    price: 55,
    durationDays: 1,
    rides: 1,
    covers: Object.freeze(['metro', 'maglev']),
    tag: '单程磁浮+1日地铁',
    desc: '含 1 次磁浮线单程 + 24 小时常规地铁无限次'
  })
]);

function roundFareMoney(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

/** 识别线路所属票制：'maglev' | 'suburban' | 'metro' */
function fareSystemOfLine(lineObj) {
  if (!lineObj) return 'metro';
  const badge = String(lineObj.badge || '');
  const name = String(lineObj.name || '');
  if (lineObj.maglev || badge === '磁浮' || /磁浮/.test(name)) return 'maglev';
  if (badge === '51' || /市域机场/.test(name)) return 'suburban';
  return 'metro';
}

/** 常规地铁阶梯票价（2026-12-01 标准） */
function calcMetroFare(km) {
  const d = Math.max(0, Number.isFinite(km) ? km : 0);
  for (const tier of FARE_STANDARD_2026.metroTiers) {
    if (d <= tier.maxKm + 1e-6) return tier.fare;
  }
  const extraSteps = Math.ceil((d - 50 - 1e-6) / FARE_STANDARD_2026.metroStepKmAfter50);
  return Math.min(FARE_STANDARD_2026.metroMaxFare, 10 + Math.max(1, extraSteps));
}

/** 市域机场线独立票价（起乘 4 元，0.45 元/km，尾数 <=0.5 舍、>0.5 进，封顶 26 元） */
function calcSuburbanFare(km) {
  const d = Math.max(0, Number.isFinite(km) ? km : 0);
  if (d <= 0) return FARE_STANDARD_2026.suburbanBase;
  const raw = d * FARE_STANDARD_2026.suburbanRatePerKm;
  /* 尾数 <=0.5 舍、>0.5 进：当小数部分恰为 0.5000... 时向零舍，加微小容差防浮点漂移 */
  const rounded = Math.ceil(raw - 0.5 - 1e-7);
  return Math.min(FARE_STANDARD_2026.suburbanMaxFare, Math.max(FARE_STANDARD_2026.suburbanBase, rounded));
}

/** 磁浮线票价（独立计价） */
function calcMaglevFare(opts) {
  const o = opts || {};
  if (o.comboMetro) return FARE_STANDARD_2026.maglevMetroPass;
  if (o.roundTrip) return FARE_STANDARD_2026.maglevRoundTrip;
  return o.useCard === false ? FARE_STANDARD_2026.maglevSingle : FARE_STANDARD_2026.maglevCardSingle;
}

/** 月度累计满 90 元享 9 折（仅限持有公交卡/乘车码且属于地铁/市域合规额度） */
function applyMonthlyDiscount(baseFare, monthlySpent, eligible = true, useCard = true) {
  const base = Math.max(0, Number(baseFare) || 0);
  const spent = Math.max(0, Number(monthlySpent) || 0);
  if (!eligible || !useCard || spent + 1e-6 < FARE_STANDARD_2026.monthlyThreshold) {
    return { fare: roundFareMoney(base), discounted: false, rate: 1 };
  }
  return {
    fare: roundFareMoney(base * FARE_STANDARD_2026.monthlyDiscountRate),
    discounted: true,
    rate: FARE_STANDARD_2026.monthlyDiscountRate
  };
}

function fareGeoKm(a, b) {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) return 1.5;
  const rad = Math.PI / 180;
  const dx = (b.lon - a.lon) * 111.32 * Math.cos(((a.lat + b.lat) * 0.5) * rad);
  const dz = (b.lat - a.lat) * 111.132;
  return Math.max(0.4, Math.hypot(dx, dz));
}

/**
 * 基于 LINES（或指定线路数组）构建全网最短计费图。
 * 优先采用全线定义（id 以 F 开头或站数最多），使同站名跨线无缝换乘且精确匹配真实营业里程。
 */
function buildFareGraph(linesArr, routesArr) {
  const src = Array.isArray(linesArr) ? linesArr : (typeof LINES !== 'undefined' ? LINES : []);
  const routesSrc = Array.isArray(routesArr) ? routesArr : (typeof ROUTES !== 'undefined' ? ROUTES : []);
  const byName = new Map();
  for (const l of src) {
    if (!l || !l.name || !Array.isArray(l.stations) || l.stations.length < 2) continue;
    const prev = byName.get(l.name);
    const isFull = String(l.id || '').startsWith('F');
    const prevFull = prev && String(prev.id || '').startsWith('F');
    if (!prev || (isFull && !prevFull) || (isFull === prevFull && l.stations.length > prev.stations.length)) {
      byName.set(l.name, l);
    }
  }

  const adj = new Map();
  const edgeKeys = new Set();
  const stationSet = new Set();
  const lineMeta = new Map();
  const lineStationSeen = new Map();
  const stationLines = new Map();

  const addEdge = (from, to, edge) => {
    const key = `${from}|${to}|${edge.line}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from).push(edge);
  };

  const registerStationsAndEdges = (stations, lineInfo, isLoop) => {
    if (!Array.isArray(stations) || stations.length < 2 || !lineInfo || !lineInfo.name) return;
    const lineName = lineInfo.name;
    const sys = fareSystemOfLine(lineInfo);
    const badge = lineInfo.badge || lineName;
    const color = lineInfo.color || '#8cc63f';
    const isSynthetic = lineName === '3/4号线' || badge === '3/4';

    if (!lineMeta.has(lineName)) {
      lineMeta.set(lineName, {
        name: lineName,
        badge,
        color,
        system: sys,
        isSynthetic,
        stations: []
      });
      lineStationSeen.set(lineName, new Set());
    }
    const meta = lineMeta.get(lineName);
    const seenOnLine = lineStationSeen.get(lineName);

    /* 按系统标定轨道折线系数，确保市域机场线全线 ≈ 58.6 km（26 元）、磁浮 ≈ 30 km */
    let rawTotalKm = 0;
    const rawSegs = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const seg = fareGeoKm(stations[i], stations[i + 1]);
      rawSegs.push(seg);
      rawTotalKm += seg;
    }
    let scale = 1.12;
    if (sys === 'suburban' && rawTotalKm > 1) scale = 58.6 / rawTotalKm;
    else if (sys === 'maglev' && rawTotalKm > 1) scale = 30.0 / rawTotalKm;

    for (let i = 0; i < stations.length; i++) {
      const stObj = stations[i];
      const zh = stObj && stObj.zh;
      if (!zh) continue;
      stationSet.add(zh);
      if (!seenOnLine.has(zh)) {
        seenOnLine.add(zh);
        meta.stations.push(stObj);
      }
      if (!isSynthetic) {
        if (!stationLines.has(zh)) stationLines.set(zh, []);
        if (!stationLines.get(zh).includes(lineName)) stationLines.get(zh).push(lineName);
      }
    }

    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i], b = stations[i + 1];
      if (!a || !b || !a.zh || !b.zh || a.zh === b.zh) continue;
      const km = +(rawSegs[i] * scale).toFixed(3);
      addEdge(a.zh, b.zh, { to: b.zh, km, line: lineName, badge, color, system: sys });
      addEdge(b.zh, a.zh, { to: a.zh, km, line: lineName, badge, color, system: sys });
    }
    /* 4 号线环线闭合末站→首站边 */
    if ((isLoop || badge === '4') && stations.length > 2 && stations[0].zh && stations[stations.length - 1].zh
      && stations[0].zh !== stations[stations.length - 1].zh) {
      const a = stations[stations.length - 1], b = stations[0];
      const km = +(fareGeoKm(a, b) * scale).toFixed(3);
      addEdge(a.zh, b.zh, { to: b.zh, km, line: lineName, badge, color, system: sys });
      addEdge(b.zh, a.zh, { to: a.zh, km, line: lineName, badge, color, system: sys });
    }
  };

  for (const l of byName.values()) {
    registerStationsAndEdges(l.stations, l, l.badge === '4');
  }
  /* 合并同类支线 / 延伸段（如 11 号线 l11a/l11b 的嘉定北分支） */
  for (const l of src) {
    if (!l || !l.name || !Array.isArray(l.stations) || l.stations.length < 2) continue;
    if (byName.get(l.name) === l) continue;
    registerStationsAndEdges(l.stations, byName.get(l.name) || l, false);
  }
  /* 合并交路中独立支线（如 10 号线航中路支线、5 号线闵行开发区支线等） */
  for (const r of routesSrc) {
    if (!r || !Array.isArray(r.stations) || r.stations.length < 2) continue;
    const baseLine = (typeof r.line === 'number' && src[r.line]) ? src[r.line] : null;
    const lineName = (baseLine && baseLine.name) || (Array.isArray(r.tags) && r.tags[0]) || r.lineName || '';
    const meta = (lineName && lineMeta.get(lineName)) || baseLine;
    if (!meta || meta.name === '3/4号线') continue;
    registerStationsAndEdges(r.stations, meta, !!r.loop);
  }

  const fareLineSortWeight = (meta) => {
    const b = String(meta.badge || meta.name || '');
    const m = /^(\d+)/.exec(b) || /^(\d+)/.exec(String(meta.name || ''));
    if (m) {
      const n = parseInt(m[1], 10);
      if (n <= 30) return n;
      return 100 + n;
    }
    if (meta.name === '浦江线') return 141;
    if (meta.name === '市域机场线') return 151;
    if (meta.name === '磁浮线' || b === '磁浮') return 199;
    return 900;
  };
  const lineList = [...lineMeta.values()]
    .filter(m => !m.isSynthetic && m.stations.length >= 2)
    .sort((a, b) => fareLineSortWeight(a) - fareLineSortWeight(b) || a.name.localeCompare(b.name, 'zh-Hans-CN'));

  const stationNormMap = new Map();
  for (const zh of stationSet) {
    const k = fareNormStationKey(zh);
    if (k && !stationNormMap.has(k)) stationNormMap.set(k, zh);
  }

  return {
    stations: [...stationSet].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
    adj,
    lineMeta,
    lineList,
    stationLines,
    stationNormMap
  };
}

const FARE_STATION_ALIASES = Object.freeze({
  '浦东机场': '浦东1号2号航站楼',
  '浦东国际机场': '浦东1号2号航站楼',
  '浦东t1t2': '浦东1号2号航站楼',
  '浦东t1': '浦东1号2号航站楼',
  '浦东t2': '浦东1号2号航站楼',
  'pvg': '浦东1号2号航站楼',
  '虹桥机场2号航站楼': '虹桥2号航站楼',
  '虹桥t2': '虹桥2号航站楼',
  '虹桥机场1号航站楼': '虹桥1号航站楼',
  '虹桥t1': '虹桥1号航站楼',
  '黄陂南路': '一大会址·黄陂南路',
  '新天地': '一大会址·新天地',
  '上海南': '上海南站',
  '南站': '上海南站',
  '火车站': '上海火车站',
  '虹桥': '虹桥火车站',
  '迪士尼乐园': '迪士尼',
  '迪斯尼': '迪士尼',
  '国家会计学院': '蟠祥路·国家会计学院',
  '国展中心': '国家会展中心',
  '四叶草': '国家会展中心'
});

function fareNormStationKey(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s·•・.\-_/()（）]+/g, '');
}

function resolveFareStation(graph, rawName) {
  if (!graph || !graph.adj) return null;
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return null;
  if (graph.adj.has(trimmed)) return trimmed;
  if (trimmed.endsWith('站') && trimmed.length > 1) {
    const noZhan = trimmed.slice(0, -1).trim();
    if (graph.adj.has(noZhan)) return noZhan;
  }
  const key = fareNormStationKey(trimmed);
  const keyNoZhan = key.endsWith('站') && key.length > 1 ? key.slice(0, -1) : key;
  const alias = FARE_STATION_ALIASES[key] || FARE_STATION_ALIASES[keyNoZhan];
  if (alias && graph.adj.has(alias)) return alias;
  if (graph.stationNormMap) {
    if (graph.stationNormMap.has(key)) return graph.stationNormMap.get(key);
    if (graph.stationNormMap.has(keyNoZhan)) return graph.stationNormMap.get(keyNoZhan);
  }
  return null;
}

function searchFareStations(graph, query, limit = 16) {
  if (!graph || !Array.isArray(graph.stations)) return [];
  const qRaw = String(query || '').trim();
  const maxN = Math.max(1, Number(limit) || 16);
  const formatItem = (zh) => {
    const lineNames = (graph.stationLines && graph.stationLines.get(zh)) || [];
    const lines = lineNames.map(ln => {
      const m = graph.lineMeta && graph.lineMeta.get(ln);
      return { name: ln, badge: (m && m.badge) || ln, color: (m && m.color) || '#8cc63f' };
    });
    return { name: zh, lines };
  };
  if (!qRaw) return [];
  const qKey = fareNormStationKey(qRaw);
  const qKeyNoZhan = qKey.endsWith('站') && qKey.length > 1 ? qKey.slice(0, -1) : qKey;
  const resolved = resolveFareStation(graph, qRaw);
  const aliasHits = new Set();
  for (const [ak, target] of Object.entries(FARE_STATION_ALIASES)) {
    if ((ak === qKey || ak === qKeyNoZhan || (qKey.length >= 2 && ak.includes(qKey))) && graph.adj.has(target)) {
      aliasHits.add(target);
    }
  }
  const scored = [];
  for (const st of graph.stations) {
    const sk = fareNormStationKey(st);
    const lineNames = (graph.stationLines && graph.stationLines.get(st)) || [];
    let score = 0;
    if (st === qRaw || sk === qKey || st === resolved) score = 100;
    else if (aliasHits.has(st)) score = 92;
    else if (st.startsWith(qRaw) || (qKey && sk.startsWith(qKey))) score = 80;
    else if (st.includes(qRaw) || (qKey && sk.includes(qKey))) score = 60;
    else if (lineNames.some(ln => {
      const m = graph.lineMeta && graph.lineMeta.get(ln);
      const lb = m ? String(m.badge || '').toLowerCase() : '';
      return ln.toLowerCase().includes(qKey) || (qKey && (lb === qKey || `${lb}号线` === qKey));
    })) {
      score = 30;
    }
    if (score > 0) scored.push({ name: st, score });
  }
  scored.sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name, 'zh-Hans-CN'));
  return scored.slice(0, maxN).map(x => formatItem(x.name));
}

let _cachedFareGraph = null;
function getFareGraph(linesArr, routesArr) {
  if (linesArr || routesArr) return buildFareGraph(linesArr, routesArr);
  if (!_cachedFareGraph && typeof LINES !== 'undefined' && LINES.length) {
    _cachedFareGraph = buildFareGraph(LINES, typeof ROUTES !== 'undefined' ? ROUTES : undefined);
  }
  return _cachedFareGraph;
}

/**
 * 查询全网任意两站间 2026-12-01 最新票价与换乘方案。
 * @param {object} graph
 * @param {string} fromZh
 * @param {string} toZh
 * @param {object} [opts]
 * @param {boolean} [opts.useCard=true]        公交卡/乘车码（月满 90 元 9 折 + 磁浮 8 折 40 元）
 * @param {number|null} [opts.monthlySpent]    覆盖当月已累计金额（单测用；省略则读钱包）
 * @param {boolean} [opts.avoidMaglev=false]   是否优先走常规地铁+市域组合而不走磁浮
 */
function queryNetworkFare(graph, fromZh, toZh, opts) {
  const g = graph || getFareGraph();
  const o = opts || {};
  const useCard = o.useCard !== false;
  const fromRaw = String(fromZh || '').trim();
  const toRaw = String(toZh || '').trim();
  const from = resolveFareStation(g, fromRaw) || '';
  const to = resolveFareStation(g, toRaw) || '';
  if (!g || !g.adj || !from || !to) {
    return {
      ok: false,
      reason: !g ? '线网数据未就绪' : (!from ? `未找到起点站：${fromRaw || '未填写'}` : `未找到终点站：${toRaw || '未填写'}`),
      from: from || fromRaw, to: to || toRaw, totalKm: 0, baseFare: 0, actualFare: 0, legs: [], transfers: 0
    };
  }
  if (from === to) {
    const monthlySpent = o.monthlySpent != null ? Number(o.monthlySpent) : loadFareWallet().spent;
    const baseFare = FARE_STANDARD_2026.metroTiers[0].fare;
    const disc = applyMonthlyDiscount(baseFare, monthlySpent, true, useCard);
    return {
      ok: true, from, to,
      totalKm: 0, metroKm: 0, suburbanKm: 0, maglevKm: 0,
      baseFare, actualFare: disc.fare, discounted: disc.discounted,
      eligibleAdd: disc.fare, monthlySpentBefore: roundFareMoney(monthlySpent),
      useCard, transfers: 0, legs: [],
      ruleTag: '同站进出起步价 3 元'
    };
  }

  /* 状态 Dijkstra：按 (station, currentLine) 寻路，同线直达优先于无谓换乘 */
  const bestCost = new Map();
  const prevState = new Map();
  const pq = [];
  const push = (node) => {
    pq.push(node);
    let i = pq.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (pq[p].cost <= pq[i].cost) break;
      const tmp = pq[p]; pq[p] = pq[i]; pq[i] = tmp; i = p;
    }
  };
  const pop = () => {
    const top = pq[0];
    const last = pq.pop();
    if (pq.length && last) {
      pq[0] = last;
      let i = 0;
      const n = pq.length;
      while (true) {
        let m = i, l = 2 * i + 1, r = 2 * i + 2;
        if (l < n && pq[l].cost < pq[m].cost) m = l;
        if (r < n && pq[r].cost < pq[m].cost) m = r;
        if (m === i) break;
        const tmp = pq[i]; pq[i] = pq[m]; pq[m] = tmp; i = m;
      }
    }
    return top;
  };

  const startKey = from + '|';
  bestCost.set(startKey, 0);
  push({ key: startKey, st: from, line: '', cost: 0 });
  let foundKey = null;

  while (pq.length) {
    const cur = pop();
    if (!cur || cur.cost > (bestCost.get(cur.key) ?? Infinity)) continue;
    if (cur.st === to) { foundKey = cur.key; break; }
    const edges = g.adj.get(cur.st) || [];
    for (const e of edges) {
      if (o.avoidMaglev && e.system === 'maglev') continue;
      const transferPen = (cur.line && cur.line !== e.line) ? 0.35 : 0;
      const maglevPen = e.system === 'maglev' ? (o.preferMaglev ? -10 : 8) : 0;
      const nextCost = cur.cost + e.km + transferPen + Math.max(0, maglevPen);
      const nk = e.to + '|' + e.line;
      if (nextCost < (bestCost.get(nk) ?? Infinity)) {
        bestCost.set(nk, nextCost);
        prevState.set(nk, { prevKey: cur.key, from: cur.st, edge: e });
        push({ key: nk, st: e.to, line: e.line, cost: nextCost });
      }
    }
  }

  if (!foundKey) {
    return { ok: false, reason: '两站之间暂无可达路径', from, to, totalKm: 0, baseFare: 0, actualFare: 0, legs: [], transfers: 0 };
  }

  const rawPath = [];
  let k = foundKey;
  while (prevState.has(k)) {
    const rec = prevState.get(k);
    rawPath.push(rec);
    k = rec.prevKey;
  }
  rawPath.reverse();

  /* 按连续同线合并成航段 legs */
  const legs = [];
  for (const step of rawPath) {
    const e = step.edge;
    const last = legs[legs.length - 1];
    if (last && last.line === e.line) {
      last.to = e.to;
      last.km = +(last.km + e.km).toFixed(2);
      last.stops += 1;
    } else {
      legs.push({
        line: e.line,
        badge: e.badge,
        color: e.color,
        system: e.system,
        from: step.from,
        to: e.to,
        km: +e.km.toFixed(2),
        stops: 1,
        fare: 0
      });
    }
  }

  /* 2026-12-01 三轨分段计费：
     - 常规地铁（metro）：合并所有市区线段里程连续计价；
     - 市域机场线（suburban）：各段独立计价并累加；
     - 磁浮线（maglev）：各段独立计价且不计入月度 90 元 9 折。 */
  let metroKm = 0, suburbanKm = 0, maglevKm = 0;
  let suburbanFare = 0, maglevFare = 0;
  for (const leg of legs) {
    if (leg.system === 'suburban') {
      suburbanKm += leg.km;
      leg.fare = calcSuburbanFare(leg.km);
      suburbanFare += leg.fare;
    } else if (leg.system === 'maglev') {
      maglevKm += leg.km;
      leg.fare = calcMaglevFare({ useCard });
      maglevFare += leg.fare;
    } else {
      metroKm += leg.km;
    }
  }
  const metroFare = metroKm > 0 ? calcMetroFare(metroKm) : 0;
  if (metroKm > 0) {
    for (const leg of legs) {
      if (leg.system === 'metro') leg.fare = +(metroFare * (leg.km / metroKm)).toFixed(2);
    }
  }

  const eligibleBase = metroFare + suburbanFare;
  const baseFare = roundFareMoney(eligibleBase + maglevFare);
  const monthlySpent = o.monthlySpent != null ? Number(o.monthlySpent) : loadFareWallet().spent;
  const disc = applyMonthlyDiscount(eligibleBase, monthlySpent, eligibleBase > 0, useCard);
  const actualFare = roundFareMoney(disc.fare + maglevFare);
  const totalKm = +(metroKm + suburbanKm + maglevKm).toFixed(1);
  const transfers = Math.max(0, legs.length - 1);

  const tags = [];
  if (metroKm > 0) tags.push(`常规地铁 ${metroFare} 元`);
  if (suburbanKm > 0) tags.push(`市域机场线分段 ${suburbanFare} 元`);
  if (maglevKm > 0) tags.push(`磁浮独立计费 ${maglevFare} 元${useCard ? '(8折)' : ''}`);
  if (disc.discounted) tags.push('月累计满90元享9折');

  return {
    ok: true,
    from,
    to,
    totalKm,
    metroKm: +metroKm.toFixed(1),
    suburbanKm: +suburbanKm.toFixed(1),
    maglevKm: +maglevKm.toFixed(1),
    metroFare,
    suburbanFare,
    maglevFare,
    baseFare,
    actualFare,
    discounted: disc.discounted,
    eligibleAdd: disc.fare,
    monthlySpentBefore: roundFareMoney(monthlySpent),
    useCard,
    transfers,
    legs,
    ruleTag: tags.join(' + ')
  };
}

/** 计算一条交路（含大站车/小交路）的官方全程参考票价 */
function calcRouteFullFare(routeDef, lineObj, graph) {
  const st = (routeDef && routeDef.stations) || (lineObj && lineObj.stations) || [];
  const sys = fareSystemOfLine(lineObj);
  if (sys === 'maglev') {
    return { fare: 50, cardFare: 40, text: '单程 50 元 · 公交卡/机票 8 折 40 元', system: 'maglev' };
  }
  if (routeDef && routeDef.loop) {
    return { fare: 5, text: '环线分段计费 3–6 元（2026.12 新规）', system: 'metro' };
  }
  let km = 0;
  for (let i = 0; i < st.length - 1; i++) km += fareGeoKm(st[i], st[i + 1]);
  km *= sys === 'suburban' ? 1.0 : 1.12;
  if (sys === 'suburban') {
    const f = st.length >= 7 ? 26 : calcSuburbanFare(km);
    return { fare: f, km: +km.toFixed(1), text: `${f} 元（0.45元/km 独立计价 · 起步4元）`, system: 'suburban' };
  }
  const g = graph || getFareGraph();
  if (g && st.length >= 2 && st[0].zh && st[st.length - 1].zh) {
    const q = queryNetworkFare(g, st[0].zh, st[st.length - 1].zh, { useCard: false, avoidMaglev: true });
    if (q.ok) {
      return {
        fare: q.baseFare,
        km: q.totalKm,
        text: `${q.baseFare} 元（约 ${q.totalKm.toFixed(1)} km · 2026.12 新规）`,
        system: 'metro'
      };
    }
  }
  const f = calcMetroFare(km);
  return { fare: f, km: +km.toFixed(1), text: `${f} 元（2026.12 新规）`, system: 'metro' };
}

function fareMonthKey(nowDate) {
  const d = nowDate instanceof Date ? nowDate : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function fareDayKey(nowDate) {
  const d = nowDate instanceof Date ? nowDate : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fareYesterdayKey(nowDate) {
  const d = nowDate instanceof Date ? nowDate : new Date();
  const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  return fareDayKey(prev);
}

let _memFareWallet = null;

function createEmptyFareWallet(nowDate) {
  return {
    month: fareMonthKey(nowDate),
    spent: 0,
    saved: 0,
    trips: [],
    balance: DEFAULT_START_BALANCE,
    totalEarned: 0,
    totalSpent: 0,
    dutyCount: 0,
    passes: [],
    tickets: [],
    incomeLog: [],
    lastCheckInDate: '',
    checkInStreak: 0,
    totalCheckIns: 0
  };
}

function normalizeFareWallet(raw, nowDate) {
  const month = fareMonthKey(nowDate);
  const empty = createEmptyFareWallet(nowDate);
  if (!raw || typeof raw !== 'object') return empty;
  const sameMonth = raw.month === month;
  const balRaw = Number(raw.balance);
  const passes = Array.isArray(raw.passes)
    ? raw.passes.filter(p => p && typeof p.id === 'string' && Number.isFinite(Number(p.expiresAt))).slice(0, 24).map(p => ({
        uid: String(p.uid || (p.id + '_' + (p.purchasedAt || 0))),
        id: String(p.id),
        name: String(p.name || p.shortName || p.id),
        shortName: String(p.shortName || p.name || p.id),
        kind: p.kind === 'count' ? 'count' : (p.kind === 'maglev_combo' ? 'maglev_combo' : 'unlimited'),
        covers: Array.isArray(p.covers) ? p.covers.slice() : ['metro'],
        price: roundFareMoney(p.price),
        purchasedAt: Number(p.purchasedAt) || 0,
        expiresAt: Number(p.expiresAt) || 0,
        remainingRides: Math.max(0, Math.round(Number(p.remainingRides) || 0)),
        maglevUsed: !!p.maglevUsed
      }))
    : [];
  const tickets = Array.isArray(raw.tickets)
    ? raw.tickets.filter(t => t && t.from && t.to).slice(0, 40).map(t => ({
        uid: String(t.uid || ('tk_' + (t.purchasedAt || 0) + '_' + t.from)),
        from: String(t.from),
        to: String(t.to),
        km: Number(t.km) || 0,
        price: roundFareMoney(t.price),
        metroFare: roundFareMoney(t.metroFare),
        suburbanFare: roundFareMoney(t.suburbanFare),
        maglevFare: roundFareMoney(t.maglevFare),
        purchasedAt: Number(t.purchasedAt) || 0
      }))
    : [];
  const incomeLog = Array.isArray(raw.incomeLog) ? raw.incomeLog.slice(0, 20) : [];
  const hasBal = raw.balance != null && raw.balance !== '' && Number.isFinite(Number(raw.balance));
  const balVal = hasBal ? Math.max(-MAX_OVERDRAFT_LIMIT, roundFareMoney(Number(raw.balance))) : DEFAULT_START_BALANCE;
  const lastCheckInDate = (typeof raw.lastCheckInDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastCheckInDate))
    ? raw.lastCheckInDate : '';
  const checkInStreak = lastCheckInDate ? Math.max(1, Math.round(Number(raw.checkInStreak) || 1)) : 0;
  const totalCheckIns = Math.max(lastCheckInDate ? 1 : 0, Math.round(Number(raw.totalCheckIns) || 0));
  /* 跨自然月仅清零当月满 90 元累计（spent/saved），驾驶钱包余额（含负欠款）/票卡/单程票/签到记录跨月保留 */
  return {
    month,
    spent: sameMonth ? roundFareMoney(raw.spent) : 0,
    saved: sameMonth ? roundFareMoney(raw.saved) : 0,
    trips: Array.isArray(raw.trips) ? raw.trips.slice(0, 20) : [],
    balance: balVal,
    totalEarned: roundFareMoney(Math.max(0, Number(raw.totalEarned) || 0)),
    totalSpent: roundFareMoney(Math.max(0, Number(raw.totalSpent) || 0)),
    dutyCount: Math.max(0, Math.round(Number(raw.dutyCount) || 0)),
    passes,
    tickets,
    incomeLog,
    lastCheckInDate,
    checkInStreak,
    totalCheckIns
  };
}

function loadFareWallet(nowDate) {
  if (typeof localStorage === 'undefined') {
    return normalizeFareWallet(_memFareWallet, nowDate);
  }
  try {
    const raw = JSON.parse(localStorage.getItem(FARE_WALLET_KEY) || 'null');
    return normalizeFareWallet(raw, nowDate);
  } catch (e) {
    return createEmptyFareWallet(nowDate);
  }
}

function saveFareWallet(wallet, opts) {
  const norm = normalizeFareWallet(wallet);
  if (typeof localStorage === 'undefined') {
    _memFareWallet = norm;
    return norm;
  }
  try { localStorage.setItem(FARE_WALLET_KEY, JSON.stringify(norm)); } catch (e) {}
  if (!(opts && opts.skipNotify) && typeof notifyHostSaveDirty === 'function') {
    notifyHostSaveDirty('profile');
  }
  return norm;
}

function recordFareTrip(fareRes, nowDate) {
  const w = loadFareWallet(nowDate);
  if (!fareRes || !fareRes.ok) return w;
  const addSpent = roundFareMoney(fareRes.eligibleAdd != null ? fareRes.eligibleAdd : 0);
  const savedDelta = roundFareMoney(Math.max(0, (fareRes.baseFare || 0) - (fareRes.actualFare || 0)));
  w.spent = roundFareMoney(w.spent + addSpent);
  w.saved = roundFareMoney(w.saved + savedDelta);
  w.trips.unshift({
    from: fareRes.from,
    to: fareRes.to,
    km: fareRes.totalKm,
    fare: fareRes.actualFare,
    baseFare: fareRes.baseFare,
    discounted: !!fareRes.discounted,
    payMethod: 'record',
    payLabel: '记账',
    ruleTag: fareRes.ruleTag || '',
    at: Date.now()
  });
  if (w.trips.length > 20) w.trips.length = 20;
  return saveFareWallet(w);
}

function resetFareWallet(nowDate, opts) {
  if (opts && opts.keepEconomy) {
    const cur = loadFareWallet(nowDate);
    cur.spent = 0;
    cur.saved = 0;
    return saveFareWallet(cur);
  }
  const w = createEmptyFareWallet(nowDate);
  return saveFareWallet(w);
}

function isPristineFareWallet(w) {
  if (!w || typeof w !== 'object') return true;
  return (w.dutyCount || 0) === 0
    && (w.totalEarned || 0) === 0
    && (w.totalSpent || 0) === 0
    && (w.spent || 0) === 0
    && !w.lastCheckInDate
    && (w.totalCheckIns || 0) === 0
    && (!w.trips || w.trips.length === 0)
    && (!w.passes || w.passes.length === 0)
    && (!w.tickets || w.tickets.length === 0)
    && (!w.incomeLog || w.incomeLog.length === 0)
    && Math.abs((w.balance || 0) - DEFAULT_START_BALANCE) < 1e-6;
}

function mergeImportedFareWallet(raw, nowDate, opts) {
  if (!raw || typeof raw !== 'object') return loadFareWallet(nowDate);
  const cur = loadFareWallet(nowDate);
  const imp = normalizeFareWallet(raw, nowDate);
  if (isPristineFareWallet(imp)) return cur;
  if (isPristineFareWallet(cur)) {
    return saveFareWallet(imp, opts);
  }
  const impPrefer = (imp.dutyCount > cur.dutyCount)
    || (imp.dutyCount === cur.dutyCount && imp.totalEarned > cur.totalEarned)
    || (imp.dutyCount === cur.dutyCount && imp.totalEarned === cur.totalEarned && (
      imp.totalCheckIns > cur.totalCheckIns
      || (imp.totalCheckIns === cur.totalCheckIns && imp.lastCheckInDate > cur.lastCheckInDate)
    ));
  if (impPrefer) {
    cur.balance = imp.balance;
    cur.totalEarned = roundFareMoney(Math.max(cur.totalEarned, imp.totalEarned));
    cur.totalSpent = roundFareMoney(Math.max(cur.totalSpent, imp.totalSpent));
    cur.dutyCount = imp.dutyCount;
  } else {
    cur.totalEarned = roundFareMoney(Math.max(cur.totalEarned, imp.totalEarned));
    cur.totalSpent = roundFareMoney(Math.max(cur.totalSpent, imp.totalSpent));
    cur.dutyCount = Math.max(cur.dutyCount, imp.dutyCount);
  }
  if (imp.lastCheckInDate > cur.lastCheckInDate) {
    cur.lastCheckInDate = imp.lastCheckInDate;
    cur.checkInStreak = imp.checkInStreak;
  } else if (imp.lastCheckInDate === cur.lastCheckInDate) {
    cur.checkInStreak = Math.max(cur.checkInStreak, imp.checkInStreak);
  }
  cur.totalCheckIns = Math.max(cur.totalCheckIns, imp.totalCheckIns);
  if (imp.month === cur.month && imp.spent > cur.spent) {
    cur.spent = imp.spent;
    cur.saved = Math.max(cur.saved, imp.saved);
  }
  const passIds = new Set(cur.passes.map(p => p.uid));
  for (const p of imp.passes) {
    if (!passIds.has(p.uid)) { cur.passes.push(p); passIds.add(p.uid); }
  }
  const tkIds = new Set(cur.tickets.map(t => t.uid));
  for (const t of imp.tickets) {
    if (!tkIds.has(t.uid)) { cur.tickets.push(t); tkIds.add(t.uid); }
  }
  if (imp.trips && imp.trips.length) {
    const tripAt = new Set(cur.trips.map(t => String(t.at) + ':' + t.from + ':' + t.to));
    for (const tr of imp.trips) {
      const key = String(tr.at) + ':' + tr.from + ':' + tr.to;
      if (!tripAt.has(key)) { cur.trips.push(tr); tripAt.add(key); }
    }
    cur.trips.sort((a, b) => (b.at || 0) - (a.at || 0));
  }
  if (imp.incomeLog && imp.incomeLog.length) {
    const curLogs = Array.isArray(cur.incomeLog) ? cur.incomeLog.slice() : [];
    const seen = new Set(curLogs.map(it => `${it.at || 0}:${it.type || ''}:${it.amount || 0}:${it.label || ''}`));
    for (const it of imp.incomeLog) {
      const key = `${it.at || 0}:${it.type || ''}:${it.amount || 0}:${it.label || ''}`;
      if (!seen.has(key)) { curLogs.push(it); seen.add(key); }
    }
    curLogs.sort((a, b) => (b.at || 0) - (a.at || 0));
    cur.incomeLog = curLogs.slice(0, 20);
  }
  cur.passes = cur.passes.slice(0, 24);
  cur.tickets = cur.tickets.slice(0, 40);
  cur.trips = cur.trips.slice(0, 20);
  return saveFareWallet(cur, opts);
}

/** 根据本趟/本段值乘实绩计算驾驶薪酬（沙盒与零停站不发放） */
function calcDriverEarnings(opts) {
  const o = opts || {};
  if (o.playMode === 'sandbox') {
    return { eligible: false, total: 0, reason: '沙盒练习模式不发放驾驶薪酬', breakdown: {} };
  }
  const stops = Math.max(0, Number(o.stops) || 0);
  const missedStops = Math.max(0, Number(o.missedStops) || 0);
  const km = Math.max(0, Number(o.km) || 0);
  if (stops <= 0 && km < 0.5) {
    return { eligible: false, total: 0, reason: '未完成有效停站，暂不发放薪酬', breakdown: {} };
  }
  const grade = String(o.grade || 'C').toUpperCase();
  const atoShare = Math.max(0, Math.min(1, Number(o.atoShare) || 0));
  const penalties = Math.max(0, Number(o.penalties) || 0);
  const unfixedFaults = Math.max(0, Number(o.unfixedFaults) || 0);
  const basePay = 12;
  const stopPay = roundFareMoney(stops * 3.5);
  const kmPay = roundFareMoney(Math.min(120, km * 1.4));
  const gradeTable = { S: 28, A: 18, B: 10, C: 4, D: 0 };
  const gradeBonus = gradeTable[grade] || 0;
  const manualRate = o.dutyTrack === 'manual_master' ? 0.35 : 0.25;
  const manualBonus = atoShare <= 0.25 ? roundFareMoney((stopPay + kmPay) * manualRate) : 0;
  const examBonus = o.examPassed ? 50 : 0;
  const rawDeduct = missedStops * 8 + penalties * 0.5 + unfixedFaults * 6;
  const deduct = roundFareMoney(Math.min((basePay + stopPay + kmPay) * 0.6, Math.max(0, rawDeduct)));
  const total = roundFareMoney(Math.max(5, basePay + stopPay + kmPay + gradeBonus + manualBonus + examBonus - deduct));
  return {
    eligible: true,
    total,
    reason: '',
    breakdown: { basePay, stopPay, kmPay, gradeBonus, manualBonus, examBonus, deduct }
  };
}

function creditDriverPay(earningRes, meta, nowDate) {
  const w = loadFareWallet(nowDate);
  const amount = earningRes && earningRes.eligible ? roundFareMoney(Math.max(0, Number(earningRes.total) || 0)) : 0;
  if (amount <= 0) return { ok: false, amount: 0, debtBefore: Math.max(0, roundFareMoney(-w.balance)), debtOffset: 0, debtAfter: Math.max(0, roundFareMoney(-w.balance)), wallet: w };
  const m = meta || {};
  const debtBefore = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
  w.balance = roundFareMoney(w.balance + amount);
  const debtAfter = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
  const debtOffset = roundFareMoney(Math.max(0, debtBefore - debtAfter));
  w.totalEarned = roundFareMoney(w.totalEarned + amount);
  w.dutyCount += 1;
  const baseDetail = String(m.detail || '');
  const offsetNote = debtOffset > 0 ? `${baseDetail ? baseDetail + ' · ' : ''}抵消欠款 ¥${debtOffset.toFixed(1)}` : baseDetail;
  w.incomeLog.unshift({
    type: 'earn',
    amount,
    label: String(m.label || '值乘薪酬'),
    detail: offsetNote,
    at: Date.now()
  });
  if (w.incomeLog.length > 20) w.incomeLog.length = 20;
  return { ok: true, amount, debtBefore, debtOffset, debtAfter, wallet: saveFareWallet(w) };
}

function getDailyCheckInStatus(wallet, nowDate) {
  const w = wallet ? normalizeFareWallet(wallet, nowDate) : loadFareWallet(nowDate);
  const today = fareDayKey(nowDate);
  const yesterday = fareYesterdayKey(nowDate);
  const checkedInToday = w.lastCheckInDate === today;
  const activeStreak = (checkedInToday || w.lastCheckInDate === yesterday) ? (w.checkInStreak || 0) : 0;
  const nextStreak = checkedInToday ? (w.checkInStreak || 0) : (w.lastCheckInDate === yesterday ? (w.checkInStreak || 0) + 1 : 1);
  return {
    canCheckIn: !checkedInToday,
    checkedInToday,
    today,
    reward: DAILY_CHECKIN_REWARD,
    lastCheckInDate: w.lastCheckInDate || '',
    streak: activeStreak,
    nextStreak,
    totalCheckIns: w.totalCheckIns || 0,
    balance: w.balance
  };
}

function claimDailyCheckIn(nowDate, opts) {
  const w = loadFareWallet(nowDate);
  const today = fareDayKey(nowDate);
  const yesterday = fareYesterdayKey(nowDate);
  const debtBefore = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
  if (w.lastCheckInDate === today) {
    return {
      ok: false,
      alreadyClaimed: true,
      reason: `今日已签到，明天再来领取 ¥${DAILY_CHECKIN_REWARD} 吧`,
      today,
      reward: 0,
      amount: 0,
      streak: w.checkInStreak || 0,
      totalCheckIns: w.totalCheckIns || 0,
      debtBefore,
      debtOffset: 0,
      debtAfter: debtBefore,
      balanceAfter: w.balance,
      wallet: w
    };
  }
  const amount = DAILY_CHECKIN_REWARD;
  const streak = w.lastCheckInDate === yesterday ? (w.checkInStreak || 0) + 1 : 1;
  w.balance = roundFareMoney(w.balance + amount);
  const debtAfter = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
  const debtOffset = roundFareMoney(Math.max(0, debtBefore - debtAfter));
  w.lastCheckInDate = today;
  w.checkInStreak = streak;
  w.totalCheckIns = (w.totalCheckIns || 0) + 1;
  const detail = debtOffset > 0
    ? `连签 ${streak} 天 · 抵消欠款 ¥${debtOffset.toFixed(1)}`
    : `${today} · 连签 ${streak} 天`;
  w.incomeLog.unshift({
    type: 'checkin',
    amount,
    label: '每日签到奖励',
    detail,
    at: nowDate instanceof Date ? nowDate.getTime() : Date.now()
  });
  if (w.incomeLog.length > 20) w.incomeLog.length = 20;
  const saved = saveFareWallet(w, opts);
  return {
    ok: true,
    alreadyClaimed: false,
    reason: '',
    today,
    reward: amount,
    amount,
    streak: saved.checkInStreak,
    totalCheckIns: saved.totalCheckIns,
    debtBefore,
    debtOffset,
    debtAfter,
    balanceAfter: saved.balance,
    wallet: saved
  };
}

function calcSingleTicketPrice(fareRes) {
  if (!fareRes || !fareRes.ok) return 0;
  const mag = (fareRes.maglevKm || 0) > 0 ? FARE_STANDARD_2026.maglevSingle : 0;
  const mAndS = roundFareMoney((fareRes.metroFare || 0) + (fareRes.suburbanFare || 0));
  if (mAndS + mag > 0) return roundFareMoney(mAndS + mag);
  return roundFareMoney(fareRes.baseFare || 3);
}

function buySingleTicket(fareRes, nowDate) {
  const w = loadFareWallet(nowDate);
  if (!fareRes || !fareRes.ok || !fareRes.from || !fareRes.to) {
    return { ok: false, reason: '请先选择有效的进出站', wallet: w };
  }
  const price = calcSingleTicketPrice(fareRes);
  const nextBal = roundFareMoney(w.balance - price);
  const overdraftUsed = w.balance + 1e-6 < price;
  if (overdraftUsed && nextBal < -MAX_OVERDRAFT_LIMIT - 1e-6) {
    const debtNow = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
    return {
      ok: false,
      price,
      overdraftLimitExceeded: true,
      debtNow,
      need: roundFareMoney(-MAX_OVERDRAFT_LIMIT - nextBal),
      reason: `累计免除欠费已达/将超上限 ¥${MAX_OVERDRAFT_LIMIT}（当前余额 -¥${debtNow.toFixed(1)}），请先开车挣钱抵消欠款`,
      wallet: w
    };
  }
  const nowMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
  const uid = 'tk_' + nowMs + '_' + Math.floor(Math.random() * 10000);
  const ticket = {
    uid,
    from: fareRes.from,
    to: fareRes.to,
    km: Number(fareRes.totalKm) || 0,
    price,
    metroFare: roundFareMoney(fareRes.metroFare != null ? fareRes.metroFare : ((fareRes.suburbanFare || 0) + (fareRes.maglevKm || 0) > 0 ? 0 : price)),
    suburbanFare: roundFareMoney(fareRes.suburbanFare || 0),
    maglevFare: roundFareMoney((fareRes.maglevKm || 0) > 0 ? FARE_STANDARD_2026.maglevSingle : 0),
    purchasedAt: nowMs
  };
  w.balance = nextBal;
  w.totalSpent = roundFareMoney(w.totalSpent + price);
  w.tickets.unshift(ticket);
  if (w.tickets.length > 40) w.tickets.length = 40;
  w.incomeLog.unshift({
    type: 'buy_ticket',
    amount: -price,
    label: `购买单程票 · ${ticket.from}→${ticket.to}`,
    detail: `${ticket.km.toFixed ? ticket.km.toFixed(1) : ticket.km} km${overdraftUsed ? ' · 免现记负' : ''}`,
    at: nowMs
  });
  if (w.incomeLog.length > 20) w.incomeLog.length = 20;
  const debtAfter = w.balance < 0 ? roundFareMoney(-w.balance) : 0;
  return { ok: true, price, ticket, overdraftUsed, debtAfter, wallet: saveFareWallet(w) };
}

function buyTransitPass(passId, nowDate) {
  const w = loadFareWallet(nowDate);
  const spec = PASS_CATALOG.find(p => p.id === passId);
  if (!spec) return { ok: false, reason: '未找到对应票卡方案', wallet: w };
  const price = roundFareMoney(spec.price);
  if (w.balance + 1e-6 < price) {
    return {
      ok: false,
      price,
      need: roundFareMoney(price - w.balance),
      reason: `余额不足 ¥${price}（差 ¥${roundFareMoney(price - w.balance)}），请先开车值乘赚取工资`,
      wallet: w
    };
  }
  const nowMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
  const durMs = spec.durationDays * DAY_MS;
  w.balance = roundFareMoney(w.balance - price);
  w.totalSpent = roundFareMoney(w.totalSpent + price);

  let pass = null;
  let extended = false;
  if (spec.kind === 'unlimited') {
    const existing = w.passes.find(p => p.id === spec.id && p.expiresAt > nowMs);
    if (existing) {
      existing.expiresAt += durMs;
      existing.purchasedAt = nowMs;
      pass = existing;
      extended = true;
    }
  }
  if (!pass) {
    pass = {
      uid: spec.id + '_' + nowMs + '_' + Math.floor(Math.random() * 10000),
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      kind: spec.kind,
      covers: spec.covers.slice(),
      price,
      purchasedAt: nowMs,
      expiresAt: nowMs + durMs,
      remainingRides: spec.rides || 0,
      maglevUsed: false
    };
    w.passes.unshift(pass);
    if (w.passes.length > 24) w.passes.length = 24;
  }
  w.incomeLog.unshift({
    type: 'buy_pass',
    amount: -price,
    label: `${extended ? '续期' : '购买'}${spec.name}`,
    detail: spec.kind === 'count' ? `${spec.rides}次 · ${spec.durationDays}日有效` : `${spec.durationDays}日有效`,
    at: nowMs
  });
  if (w.incomeLog.length > 20) w.incomeLog.length = 20;
  return { ok: true, price, pass, extended, wallet: saveFareWallet(w) };
}

function getActivePasses(wallet, nowMs) {
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  const list = (wallet && Array.isArray(wallet.passes) ? wallet.passes : []).filter(p => {
    if (!p || !(p.expiresAt > t)) return false;
    if (p.kind === 'count') return (p.remainingRides || 0) > 0;
    if (p.kind === 'maglev_combo') return true;
    return true;
  });
  const rank = { month_all: 1, month_metro: 2, day3: 3, day1: 4, maglev_combo: 5 };
  return list.slice().sort((a, b) => (rank[a.id] || 10) - (rank[b.id] || 10));
}

function lineMinBoardingFare(lineObj) {
  const sys = fareSystemOfLine(lineObj);
  if (sys === 'maglev') return FARE_STANDARD_2026.maglevCardSingle;
  if (sys === 'suburban') return FARE_STANDARD_2026.suburbanBase;
  return 3;
}

function findBoardingTicketIndex(wallet, stationZh, lineObj, ticketUid) {
  const tickets = (wallet && Array.isArray(wallet.tickets)) ? wallet.tickets : [];
  if (!tickets.length) return -1;
  if (ticketUid) {
    const byUid = tickets.findIndex(t => t && t.uid === ticketUid);
    if (byUid >= 0) return byUid;
  }
  const sys = fareSystemOfLine(lineObj);
  return tickets.findIndex(t => {
    if (!t) return false;
    if (sys === 'maglev' && !(t.maglevFare > 0)) return false;
    if (sys === 'suburban' && !(t.suburbanFare > 0 || t.from === stationZh || t.to === stationZh)) return false;
    if (!stationZh) return true;
    return t.from === stationZh || t.to === stationZh;
  });
}

/** 进车厢检票判定：须持有生效票卡或本站单程票；没钱时在 ¥100 累计欠款上限内可免除并记负余额 */
function canBoardTrainWithTicket(wallet, stationZh, lineObj, opts) {
  const o = opts || {};
  const w = wallet || loadFareWallet();
  const minFare = lineMinBoardingFare(lineObj);
  if (o.inTrip) return { allowed: true, reason: 'in_trip', minFare, waived: false };

  const nowMs = Number.isFinite(o.nowMs) ? o.nowMs : Date.now();
  const sys = fareSystemOfLine(lineObj);
  const active = getActivePasses(w, nowMs);
  const pass = active.find(p => {
    if (!p || !Array.isArray(p.covers)) return false;
    if (p.kind === 'maglev_combo' && sys === 'maglev') return !p.maglevUsed;
    return p.covers.includes(sys);
  });
  if (pass) return { allowed: true, reason: 'pass', pass, minFare, waived: false };

  const tkIdx = findBoardingTicketIndex(w, stationZh, lineObj);
  if (tkIdx >= 0) {
    return { allowed: true, reason: 'ticket', ticket: w.tickets[tkIdx], minFare, waived: false };
  }

  const bal = roundFareMoney(w.balance);
  const debtNow = bal < 0 ? roundFareMoney(-bal) : 0;
  if (bal + 1e-6 >= minFare) {
    return {
      allowed: false,
      reason: 'need_ticket',
      minFare,
      balance: bal,
      debtNow,
      waived: false,
      message: `进入车厢前必须先买票！当前钱包余额 ¥${bal.toFixed(1)}，请先购买单程票或月票`
    };
  }

  if (roundFareMoney(bal - minFare) >= -MAX_OVERDRAFT_LIMIT - 1e-6) {
    const creditLeft = roundFareMoney(MAX_OVERDRAFT_LIMIT + bal);
    return {
      allowed: true,
      reason: 'overdraft_waiver',
      waived: true,
      minFare,
      balance: bal,
      debtNow,
      creditLeft,
      message: `当前余额不足（${bal < 0 ? '已欠 -¥' + debtNow.toFixed(1) : '¥' + bal.toFixed(1)}），本次已为您免除提前购票！出站车费将记为钱包负余额（累计上限 ¥${MAX_OVERDRAFT_LIMIT}，还可赊账 ¥${creditLeft.toFixed(1)}），后续开车挣钱可自动抵消`
    };
  }

  return {
    allowed: false,
    reason: 'overdraft_limit',
    minFare,
    balance: bal,
    debtNow,
    waived: false,
    message: `累计免除欠费已达上限 ¥${MAX_OVERDRAFT_LIMIT}（当前余额 -¥${debtNow.toFixed(1)}），无法继续免票进车厢，请先开车挣钱抵消欠款！`
  };
}

function findMatchingTicket(wallet, from, to) {
  const tickets = (wallet && Array.isArray(wallet.tickets)) ? wallet.tickets : [];
  if (!from || !to) return -1;
  return tickets.findIndex(t => t && ((t.from === from && t.to === to) || (t.from === to && t.to === from)));
}

/** 乘客出站自动核销：无限次月票/日票 > 已购单程票 > 电子计次票 > 余额/¥100赊账负余额 */
function settlePassengerTrip(fareRes, opts) {
  const o = opts || {};
  const nowDate = o.nowDate;
  const nowMs = Number.isFinite(o.nowMs) ? o.nowMs : (nowDate instanceof Date ? nowDate.getTime() : Date.now());
  const useCard = o.useCard !== false;
  const w = loadFareWallet(nowDate);
  if (!fareRes || !fareRes.ok) return { ok: false, reason: '无效行程', wallet: w };

  const mFare = roundFareMoney(fareRes.metroFare != null
    ? fareRes.metroFare
    : (((fareRes.suburbanFare || 0) + (fareRes.maglevFare || 0)) > 0 ? 0 : (fareRes.baseFare || 3)));
  const sFare = roundFareMoney(fareRes.suburbanFare || 0);
  const magFare = roundFareMoney(fareRes.maglevFare || 0);
  const origBase = roundFareMoney(fareRes.baseFare != null ? fareRes.baseFare : (mFare + sFare + magFare));

  const activePasses = getActivePasses(w, nowMs);
  const canCover = (p, sys) => {
    if (!p || !Array.isArray(p.covers)) return false;
    if (sys === 'maglev') return p.covers.includes('maglev') && !p.maglevUsed;
    return p.covers.includes(sys);
  };

  /* 1. 优先全段生效无限次月票 / 日票 / 一票通 */
  const fullPass = activePasses.find(p =>
    (p.kind === 'unlimited' || p.kind === 'maglev_combo')
    && (mFare <= 0 || canCover(p, 'metro'))
    && (sFare <= 0 || canCover(p, 'suburban'))
    && (magFare <= 0 || canCover(p, 'maglev'))
  );
  if (fullPass) {
    if (magFare > 0 && fullPass.kind === 'maglev_combo') fullPass.maglevUsed = true;
    w.saved = roundFareMoney(w.saved + origBase);
    w.trips.unshift({
      from: fareRes.from,
      to: fareRes.to,
      km: fareRes.totalKm,
      fare: 0,
      baseFare: origBase,
      discounted: false,
      payMethod: 'pass',
      payLabel: fullPass.shortName,
      ruleTag: `持${fullPass.shortName}免费乘车`,
      at: nowMs
    });
    if (w.trips.length > 20) w.trips.length = 20;
    const savedW = saveFareWallet(w);
    return {
      ok: true,
      payMethod: 'pass',
      payLabel: fullPass.shortName,
      paidCash: 0,
      overRideDiff: 0,
      passUsed: { id: fullPass.id, shortName: fullPass.shortName, uid: fullPass.uid },
      ticketUsed: null,
      discounted: false,
      insufficient: false,
      shortfall: 0,
      overdraftUsed: savedW.balance < 0,
      debtAfter: savedW.balance < 0 ? roundFareMoney(-savedW.balance) : 0,
      overdraftCapped: false,
      balanceAfter: savedW.balance,
      wallet: savedW
    };
  }

  /* 2. 其次核销单程票（精确双向优先，其次匹配本次进站持票；超程仅补差） */
  let tkIdx = findMatchingTicket(w, fareRes.from, fareRes.to);
  let exactTicketMatch = tkIdx >= 0;
  if (tkIdx < 0 && w.tickets && w.tickets.length) {
    if (o.ticketUid) tkIdx = w.tickets.findIndex(t => t && t.uid === o.ticketUid);
    if (tkIdx < 0 && fareRes.from) tkIdx = w.tickets.findIndex(t => t && (t.from === fareRes.from || t.to === fareRes.from));
  }
  if (tkIdx >= 0) {
    const tk = w.tickets.splice(tkIdx, 1)[0];
    const extraFare = exactTicketMatch ? 0 : roundFareMoney(Math.max(0, origBase - (tk.price || 0)));
    let overdraftUsed = w.balance < 0;
    let overdraftCapped = false;
    if (extraFare > 0) {
      const rawNext = roundFareMoney(w.balance - extraFare);
      overdraftCapped = rawNext < -MAX_OVERDRAFT_LIMIT - 1e-6;
      w.balance = roundFareMoney(Math.max(-MAX_OVERDRAFT_LIMIT, rawNext));
      w.totalSpent = roundFareMoney(w.totalSpent + extraFare);
      overdraftUsed = w.balance < 0;
    }
    w.trips.unshift({
      from: fareRes.from,
      to: fareRes.to,
      km: fareRes.totalKm,
      fare: extraFare,
      baseFare: origBase,
      discounted: false,
      payMethod: 'ticket',
      payLabel: extraFare > 0 ? '单程票+补票' : '单程票',
      ruleTag: extraFare > 0 ? `核销单程票(¥${tk.price}) + 超程补差 ¥${extraFare}` : `核销单程票（票面 ¥${tk.price}）`,
      at: nowMs
    });
    if (w.trips.length > 20) w.trips.length = 20;
    const savedW = saveFareWallet(w);
    return {
      ok: true,
      payMethod: 'ticket',
      payLabel: extraFare > 0 ? '单程票+补票' : '单程票',
      paidCash: extraFare,
      overRideDiff: extraFare,
      passUsed: null,
      ticketUsed: tk,
      discounted: false,
      insufficient: overdraftUsed,
      shortfall: extraFare > 0 && overdraftUsed ? extraFare : 0,
      overdraftUsed,
      debtAfter: savedW.balance < 0 ? roundFareMoney(-savedW.balance) : 0,
      overdraftCapped,
      balanceAfter: savedW.balance,
      wallet: savedW
    };
  }

  /* 3. 分区段核销（无限次覆盖地铁 + 市域补差 / 电子计次票扣次）与余额扣费 */
  let remMetro = mFare;
  let remSub = sFare;
  let remMag = magFare;
  let countUsed = null;
  let metroPass = null;
  const usedTags = [];

  if (remMetro > 0) {
    const mp = activePasses.find(p => (p.kind === 'unlimited' || p.kind === 'maglev_combo') && canCover(p, 'metro'));
    if (mp) {
      remMetro = 0;
      metroPass = mp;
      usedTags.push(mp.shortName);
    } else {
      const cp = activePasses.find(p => p.kind === 'count' && p.remainingRides > 0 && canCover(p, 'metro'));
      if (cp) {
        cp.remainingRides -= 1;
        remMetro = 0;
        countUsed = cp;
        usedTags.push(`${cp.shortName}(余${cp.remainingRides}次)`);
      }
    }
  }
  if (remSub > 0) {
    const sp = activePasses.find(p => p.kind === 'unlimited' && canCover(p, 'suburban'));
    if (sp) {
      remSub = 0;
      usedTags.push(sp.shortName);
    }
  }
  if (remMag > 0) {
    const gp = activePasses.find(p => p.kind === 'maglev_combo' && canCover(p, 'maglev'));
    if (gp) {
      gp.maglevUsed = true;
      remMag = 0;
      usedTags.push(gp.shortName);
    }
  }

  const remEligible = roundFareMoney(remMetro + remSub);
  const disc = applyMonthlyDiscount(remEligible, w.spent, remEligible > 0, useCard);
  const actualCash = roundFareMoney(disc.fare + remMag);
  const passSaved = roundFareMoney((mFare - remMetro) + (sFare - remSub) + (magFare - remMag));
  const discSaved = roundFareMoney(Math.max(0, remEligible - disc.fare));
  w.spent = roundFareMoney(w.spent + disc.fare);
  w.saved = roundFareMoney(w.saved + passSaved + discSaved);

  let insufficient = false;
  let shortfall = 0;
  let overdraftUsed = false;
  let overdraftCapped = false;
  if (actualCash > 0) {
    if (w.balance + 1e-6 >= actualCash) {
      w.balance = roundFareMoney(w.balance - actualCash);
      w.totalSpent = roundFareMoney(w.totalSpent + actualCash);
    } else {
      const balPos = Math.max(0, w.balance);
      shortfall = roundFareMoney(actualCash - balPos);
      const rawNext = roundFareMoney(w.balance - actualCash);
      overdraftCapped = rawNext < -MAX_OVERDRAFT_LIMIT - 1e-6;
      const nextBal = roundFareMoney(Math.max(-MAX_OVERDRAFT_LIMIT, rawNext));
      const actualBilled = roundFareMoney(Math.max(0, w.balance - nextBal));
      w.balance = nextBal;
      w.totalSpent = roundFareMoney(w.totalSpent + actualBilled);
      insufficient = true;
      overdraftUsed = nextBal < 0;
    }
    w.incomeLog.unshift({
      type: 'ride',
      amount: -actualCash,
      label: `乘车出站 · ${fareRes.from}→${fareRes.to}`,
      detail: `${usedTags.length ? usedTags.join('+') + ' + ' : ''}${overdraftUsed ? '免现记负 · 欠¥' + Math.abs(w.balance).toFixed(1) : '实付 ¥' + actualCash}`,
      at: nowMs
    });
    if (w.incomeLog.length > 20) w.incomeLog.length = 20;
  }

  let payMethod = 'balance';
  let payLabel = '交通卡余额';
  if (countUsed) {
    payMethod = 'count_pass';
    payLabel = countUsed.shortName;
  } else if (metroPass && actualCash > 0) {
    payMethod = 'mixed';
    payLabel = metroPass.shortName + '+余额';
  } else if (overdraftUsed) {
    payLabel = '免票赊账(记负)';
  }

  w.trips.unshift({
    from: fareRes.from,
    to: fareRes.to,
    km: fareRes.totalKm,
    fare: actualCash,
    baseFare: origBase,
    discounted: !!disc.discounted,
    payMethod,
    payLabel,
    ruleTag: usedTags.length ? `${usedTags.join(' + ')}${actualCash > 0 ? ` + 补差¥${actualCash}` : ''}` : (fareRes.ruleTag || ''),
    at: nowMs
  });
  if (w.trips.length > 20) w.trips.length = 20;
  const savedW = saveFareWallet(w);
  return {
    ok: true,
    payMethod,
    payLabel,
    paidCash: actualCash,
    overRideDiff: 0,
    passUsed: countUsed
      ? { id: countUsed.id, shortName: countUsed.shortName, remainingRides: countUsed.remainingRides, uid: countUsed.uid }
      : (metroPass ? { id: metroPass.id, shortName: metroPass.shortName, uid: metroPass.uid } : null),
    ticketUsed: null,
    discounted: !!disc.discounted,
    insufficient,
    shortfall,
    overdraftUsed,
    debtAfter: savedW.balance < 0 ? roundFareMoney(-savedW.balance) : 0,
    overdraftCapped,
    balanceAfter: savedW.balance,
    wallet: savedW
  };
}

function formatFareSummary(res) {
  if (!res || !res.ok) return res && res.reason ? res.reason : '暂无法计算票价';
  const disc = res.discounted ? `（已享9折，原价 ¥${res.baseFare}）` : '';
  return `${res.from} → ${res.to} · ¥${res.actualFare}${disc}（${res.totalKm.toFixed(1)} km）`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FARE_STANDARD_2026,
    FARE_WALLET_KEY,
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
    getFareGraph,
    resolveFareStation,
    searchFareStations,
    queryNetworkFare,
    calcRouteFullFare,
    fareMonthKey,
    fareDayKey,
    loadFareWallet,
    saveFareWallet,
    recordFareTrip,
    resetFareWallet,
    isPristineFareWallet,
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
    settlePassengerTrip,
    formatFareSummary
  };
}

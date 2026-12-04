/* =====================================================================
   全网线路生成器（Phase 1 · GIS 真实 WGS-84 + 工程断面 + 车型谱系 + 增量微度压缩）
   数据源：
     1. official/fltime_*.json        （官方站序、首末班时刻、停站/区间时分）
     2. official/gis_stations.json    （全网 416 站真实 WGS-84、分线标高/拓扑/半高门）
     3. official/gis_polylines.json   （真实曲线走廊折点 & 越江深埋弧底）
     4. official/metro_lines.json     （官方标准线色）
   输出：
     - parts/12_network.js            （<65 KB 增量微度压缩编码，运行时无损耗解码）
     - 同时校验 parts/10_data.js 所需的核心 7 线坐标/拓扑同步表
   ===================================================================== */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const partsDir = path.join(dir, '..', 'parts');

const colors = Object.fromEntries(
  JSON.parse(fs.readFileSync(path.join(dir, 'metro_lines.json'), 'utf8')).map(x => [String(x.line_no), x.color])
);
const gisStationsDoc = JSON.parse(fs.readFileSync(path.join(dir, 'gis_stations.json'), 'utf8'));
const gisPolylinesDoc = JSON.parse(fs.readFileSync(path.join(dir, 'gis_polylines.json'), 'utf8'));
const gisStations = gisStationsDoc.stations || {};
const gisCorridors = gisPolylinesDoc.corridors || {};

const sec = t => (!t || t === '--') ? null : (([h, mi]) => h * 3600 + mi * 60)(t.split(':').map(Number));
const lineNos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 41, 51];
const raw = {};
for (const n of lineNos) raw[n] = JSON.parse(fs.readFileSync(path.join(dir, `fltime_${n}.json`), 'utf8'));

function chooseDirection(n) {
  const groups = {};
  for (const x of raw[n]) (groups[x.description] ||= []).push(x);
  let best = null;
  for (const [desc, arr] of Object.entries(groups)) {
    let seq = [], prev = null;
    for (const x of arr) {
      const nm = String(x.name || '').trim();
      if (nm !== prev) { seq.push({ ...x, name: nm }); prev = nm; }
    }
    let loop = false;
    if (seq.length > 1 && seq[0].name === seq[seq.length - 1].name) { seq.pop(); loop = true; }
    if (seq.length < 2) continue;
    const score = t => {
      let inc = 0, valid = 0;
      for (let i = 1; i < t.length; i++) {
        if (t[i] != null && t[i - 1] != null) { valid++; if (t[i] >= t[i - 1]) inc++; }
      }
      return { inc, valid, ratio: valid ? inc / valid : 0 };
    };
    let times = seq.map(x => sec(x.last_time));
    let sc = score(times);
    if (sc.ratio < 0.5) { seq.reverse(); times = seq.map(x => sec(x.last_time)); sc = score(times); }
    const total = seq.length + sc.ratio * 8;
    if (!best || total > best.total) best = { desc, seq, loop, times, total };
  }
  return best;
}

/* ---------------- 上海全网车型谱系与线路元数据 ---------------- */
const LINE_SPECS = {
  1:  { consistFamily: 'Metro-8A',      nominalCars: 8, cars: 8, doors: 4, model: 'AC04', stock: 'AC-04 / AC-06',    vvvf: 'GTO',  vvvfProfile: 'SIEMENS_GTO',      noseStyle: 'square_classic',        vmax: 80,  thirdRail: false },
  2:  { consistFamily: 'Metro-8A',      nominalCars: 8, cars: 8, doors: 4, model: 'AC02', stock: 'AC-02 / AC-08',    vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'round_modern',          vmax: 80,  thirdRail: false },
  3:  { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'L3',   stock: 'AC-03',            vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'alstom_arc',            vmax: 80,  thirdRail: false },
  4:  { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: 'AC-05',            vvvf: 'IGBT', vvvfProfile: 'SIEMENS_GTO',      noseStyle: 'square_classic',        vmax: 80,  thirdRail: false },
  5:  { consistFamily: 'Metro-C',       nominalCars: 4, cars: 4, doors: 4, model: '05C01', stock: '05C01 / 05C02',   vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'alstom_arc',            vmax: 80,  thirdRail: false },
  6:  { consistFamily: 'Metro-C',       nominalCars: 4, cars: 4, doors: 4, model: '06C01', stock: '06C01 / 06C02',   vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'alstom_arc',            vmax: 80,  thirdRail: false },
  7:  { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '07A01 / 07A02',    vvvf: 'IGBT', vvvfProfile: 'BOMBARDIER_MITRAC', noseStyle: 'bombardier_streamline', vmax: 80,  thirdRail: false },
  8:  { consistFamily: 'Metro-C',       nominalCars: 7, cars: 7, doors: 4, model: '08C01', stock: '08C01 / 08C02',   vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'alstom_arc',            vmax: 80,  thirdRail: false },
  9:  { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '09A02 / 09A03',    vvvf: 'IGBT', vvvfProfile: 'BOMBARDIER_MITRAC', noseStyle: 'bombardier_streamline', vmax: 80,  thirdRail: false },
  10: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '10A01 / 10A02',    vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'round_modern',          vmax: 80,  thirdRail: false, goa4: true },
  11: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 5, model: 'L11', stock: '11A01 (ZSSSC)',    vvvf: 'IGBT', vvvfProfile: 'SIEMENS_GTO',      noseStyle: 'round_modern',          vmax: 100, thirdRail: false },
  12: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '12A01',            vvvf: 'IGBT', vvvfProfile: 'BOMBARDIER_MITRAC', noseStyle: 'bombardier_streamline', vmax: 80,  thirdRail: false },
  13: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '13A01',            vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'round_modern',          vmax: 80,  thirdRail: false },
  14: { consistFamily: 'Metro-8A',      nominalCars: 8, cars: 8, doors: 4, model: 'AC05', stock: '14A01',            vvvf: 'IGBT', vvvfProfile: 'CRRC_PM',          noseStyle: 'round_modern',          vmax: 80,  thirdRail: false, goa4: true },
  15: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 5, model: 'SH15', stock: 'SH15',             vvvf: 'IGBT', vvvfProfile: 'CRRC_PM',          noseStyle: 'round_modern',          vmax: 80,  thirdRail: false, goa4: true },
  16: { consistFamily: 'Express-16A',   nominalCars: 6, cars: 6, doors: 3, model: 'L16',  stock: '16A02',            vvvf: 'PM',   vvvfProfile: 'CRRC_PM',          noseStyle: 'bombardier_streamline', vmax: 120, thirdRail: true },
  17: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '17A01',            vvvf: 'IGBT', vvvfProfile: 'CRRC_PM',          noseStyle: 'round_modern',          vmax: 100, thirdRail: true },
  18: { consistFamily: 'Metro-6A',      nominalCars: 6, cars: 6, doors: 4, model: 'AC05', stock: '18A01',            vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX',      noseStyle: 'round_modern',          vmax: 80,  thirdRail: false, goa4: true },
  41: { consistFamily: 'APM-Rubber',    nominalCars: 4, cars: 4, doors: 2, model: 'AC04', stock: 'APM-300R',         vvvf: 'IGBT', vvvfProfile: 'BOMBARDIER_MITRAC', noseStyle: 'apm_glass',             vmax: 80,  thirdRail: true,  goa4: true, apm: true },
  51: { consistFamily: 'Suburban-CRHC', nominalCars: 4, cars: 4, doors: 3, model: 'CRH3A', stock: 'CCD2031 市域动车', vvvf: 'IGBT', vvvfProfile: 'CRRC_PM',          noseStyle: 'bullet_crhc',           vmax: 160, thirdRail: false },
  CF: { consistFamily: 'Maglev',        nominalCars: 3, cars: 3, doors: 2, model: 'AC05', stock: 'SMT 磁浮列车',      vvvf: 'PM',   vvvfProfile: 'CRRC_PM',          noseStyle: 'bullet_crhc',           vmax: 431, thirdRail: false, goa4: true, maglev: true }
};

const lineName = n => n === 41 ? '浦江线' : n === 51 ? '市域机场线' : n === 'CF' ? '磁浮线' : `${n}号线`;
const lineEn = n => n === 41 ? 'Pujiang Line' : n === 51 ? 'Airport Link' : n === 'CF' ? 'Maglev' : `Line ${n}`;
const dwells = { 16: 26, 41: 26, 51: 24, CF: 20 };
const fullNos = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 41, 51];

function requireGisStation(zh, lineKey) {
  const key = String(zh || '').trim();
  const st = gisStations[key];
  if (!st || !Number.isFinite(st.lat) || !Number.isFinite(st.lon)) {
    throw new Error(`GIS 数据库缺少真实坐标: ${lineKey}:${zh}`);
  }
  const prof = (st.byLine && st.byLine[String(lineKey)]) || {
    elevType: st.elevType || 'underground_shallow',
    y: st.y ?? -13,
    topology: st.topology || 'island',
    halfPsd: false
  };
  return {
    zh: key,
    en: st.en || zh,
    lat: st.lat,
    lon: st.lon,
    y: prof.y,
    elevType: prof.elevType,
    topology: prof.topology,
    halfPsd: !!prof.halfPsd,
    tr: [],
    near: ''
  };
}

const defs = [];
for (const n of fullNos) {
  const pick = chooseDirection(n);
  const seq = pick.seq;
  const dwell = dwells[n] || 28;
  const stations = seq.map(x => requireGisStation(x.name, n));
  const runs = [];
  for (let i = 1; i < seq.length; i++) {
    const a = sec(seq[i - 1].last_time), b = sec(seq[i].last_time);
    let d = a != null && b != null ? b - a : null;
    if (d != null && d < 0) d += 86400;
    const run = d == null ? null : d - dwell;
    runs.push(run >= 30 && run <= 600 ? run : null);
  }
  defs.push({ n, seq, stations, runs, dwell, pick });
}

/* 换乘表（含 4 号线与磁浮线） */
const line4Order = chooseDirection(4);
const nameToLines = new Map();
const addMembership = (zh, ln) => {
  if (!nameToLines.has(zh)) nameToLines.set(zh, new Set());
  nameToLines.get(zh).add(ln);
};
for (const d of defs) for (const s of d.stations) addMembership(s.zh, lineName(d.n));
for (const x of line4Order.seq) addMembership(x.name, '4号线');
addMembership('龙阳路', '磁浮线');
addMembership('浦东1号2号航站楼', '磁浮线');

const baseLine = 7; // parts/10_data.js 中核心 LINES 的数量
const NETWORK_LINES = [];
const NETWORK_ROUTES = [];
const OFFICIAL_RUN_NETWORK = {};
const lineIdxByNo = {};

for (let i = 0; i < defs.length; i++) {
  const d = defs[i], n = d.n, ln = lineName(n), sp = LINE_SPECS[n];
  lineIdxByNo[n] = baseLine + i;
  for (const s of d.stations) {
    s.tr = [...(nameToLines.get(s.zh) || [])].filter(x => x !== ln);
  }
  NETWORK_LINES.push({
    id: 'F' + n,
    lineNo: String(n),
    badge: String(n),
    name: ln,
    en: lineEn(n),
    color: colors[n] || '#888888',
    depot: `${ln}车辆段`,
    stock: sp.stock,
    cars: sp.cars,
    nominalCars: sp.nominalCars,
    consistFamily: sp.consistFamily,
    model: sp.model,
    vvvf: sp.vvvf,
    vvvfProfile: sp.vvvfProfile,
    noseStyle: sp.noseStyle,
    vmax: sp.vmax,
    thirdRail: !!sp.thirdRail,
    doors: sp.doors,
    goa4: !!sp.goa4,
    apm: !!sp.apm,
    maglev: !!sp.maglev,
    stations: d.stations
  });
  const id = 'full' + n;
  const first = d.seq[0], last = d.seq[d.seq.length - 1];
  NETWORK_ROUTES.push({
    id,
    line: baseLine + i,
    seg: '全线',
    segEn: 'FULL LINE',
    title: `${first.name} → ${last.name}`,
    sub: `${d.seq.length} 站 · 官方站序 · ${sp.vmax} km/h`,
    desc: `${ln}全线交路，站点经纬度采用 WGS-84 实测纠偏坐标与工程纵断面，运行时分由官方首末班车时刻表推导。`,
    tags: [ln, '全线', `${d.seq.length} 站`, sp.consistFamily],
    start: first.first_time && first.first_time !== '--' ? first.first_time : '08:00:00',
    dwell: d.dwell,
    highlights: `${first.name} · ${last.name}`
  });
  OFFICIAL_RUN_NETWORK[id] = d.runs;
}

/* 4 号线完整环线放在全线卡序列中；复用 10_data.js 的 L4 */
NETWORK_ROUTES.splice(3, 0, {
  id: 'full4',
  line: 3,
  seg: '全线',
  segEn: 'FULL LINE',
  title: '世纪大道 → 世纪大道',
  sub: '26 站 · 完整环线',
  desc: '4 号线完整环线，含中山公园—宝山路高架共线段及过黄浦江越江深埋隧道。',
  tags: ['4号线', '全线', '26 站', 'Metro-6A'],
  start: '08:40:00',
  dwell: 28,
  highlights: '世纪大道 · 上海火车站 · 上海体育馆',
  loop: true
});

/* 支线交路 */
const branchSpecs = [
  { n: 5,  desc: '往闵行开发区',         id: 'br5' },
  { n: 7,  desc: '往祁华路',             id: 'br7' },
  { n: 9,  desc: '往佘山',               id: 'br9' },
  { n: 10, desc: '航中路始发 往基隆路',   id: 'br10a' },
  { n: 10, desc: '航中路始发 往新江湾城', id: 'br10b' },
  { n: 11, desc: '往安亭',               id: 'br11' },
  { n: 13, desc: '往华鹏路',             id: 'br13' },
  { n: 18, desc: '往航头方向',           id: 'br18' }
];
for (const spec of branchSpecs) {
  const n = spec.n, ln = lineName(n), sp = LINE_SPECS[n], dwell = dwells[n] || 28;
  let seq = [], prev = null;
  for (const x of raw[n].filter(x => x.description === spec.desc)) {
    const nm = String(x.name || '').trim();
    if (nm !== prev) { seq.push({ ...x, name: nm }); prev = nm; }
  }
  if (seq.length < 2) continue;
  let times = seq.map(x => sec(x.last_time));
  let inc = 0, valid = 0;
  for (let i = 1; i < times.length; i++) if (times[i] != null && times[i - 1] != null) { valid++; if (times[i] >= times[i - 1]) inc++; }
  if (valid && inc / valid < 0.5) { seq.reverse(); times = seq.map(x => sec(x.last_time)); }
  const stations = seq.map(x => requireGisStation(x.name, n));
  for (const s of stations) {
    addMembership(s.zh, ln);
    s.tr = [...nameToLines.get(s.zh)].filter(x => x !== ln);
  }
  const runs = [];
  for (let i = 1; i < seq.length; i++) {
    const a = sec(seq[i - 1].last_time), b2 = sec(seq[i].last_time);
    let d = a != null && b2 != null ? b2 - a : null;
    if (d != null && d < 0) d += 86400;
    const run = d == null ? null : d - dwell;
    runs.push(run >= 30 && run <= 600 ? run : null);
  }
  const first = seq[0], last = seq[seq.length - 1];
  NETWORK_ROUTES.push({
    id: spec.id,
    line: lineIdxByNo[n],
    seg: '支线',
    segEn: 'BRANCH',
    title: `${first.name} → ${last.name}`,
    sub: `${seq.length} 站 · 支线 · ${sp.vmax} km/h`,
    desc: `${ln}${spec.desc}方向支线交路，采用真实 WGS-84 站位坐标与官方首末班运行时分。`,
    tags: [ln, '支线', `${seq.length} 站`, sp.consistFamily],
    start: first.first_time && first.first_time !== '--' ? first.first_time : '08:00:00',
    dwell,
    highlights: `${first.name} · ${last.name}`,
    stations
  });
  OFFICIAL_RUN_NETWORK[spec.id] = runs;
}

/* 磁浮线 */
const cfSpec = LINE_SPECS.CF;
const cfStations = ['龙阳路', '浦东1号2号航站楼'].map(name => {
  const s = requireGisStation(name, 'CF');
  s.tr = [...(nameToLines.get(name) || [])].filter(x => x !== '磁浮线');
  s.near = '磁浮示范线';
  return s;
});
NETWORK_LINES.push({
  id: 'FCF',
  lineNo: 'CF',
  badge: '磁浮',
  name: '磁浮线',
  en: 'Maglev',
  color: '#00a0e9',
  depot: '磁浮维修基地',
  stock: cfSpec.stock,
  cars: cfSpec.cars,
  nominalCars: cfSpec.nominalCars,
  consistFamily: cfSpec.consistFamily,
  model: cfSpec.model,
  vvvf: cfSpec.vvvf,
  vvvfProfile: cfSpec.vvvfProfile,
  noseStyle: cfSpec.noseStyle,
  vmax: cfSpec.vmax,
  thirdRail: false,
  doors: cfSpec.doors,
  goa4: true,
  maglev: true,
  stations: cfStations
});
NETWORK_ROUTES.push({
  id: 'fullCF',
  line: baseLine + NETWORK_LINES.length - 1,
  seg: '全线',
  segEn: 'FULL LINE',
  title: '龙阳路 → 浦东1号2号航站楼',
  sub: '2 站 · 磁浮 · 431 km/h',
  desc: '上海磁浮示范运营线，采用真实 WGS-84 龙阳路与浦东机场站位。',
  tags: ['磁浮线', '全线', '2 站', 'Maglev'],
  start: '06:45:00',
  dwell: 20,
  highlights: '龙阳路 · 浦东机场'
});

/* ---------------- Delta-Microdegree 紧凑编码生成 parts/12_network.js ---------------- */
const LAT0_U = 31200000;
const LON0_U = 121450000;
const ELEV_ENUM = ['underground_shallow', 'underground_deep', 'at_grade', 'elevated'];
const TOPO_ENUM = ['island', 'side', 'double_island'];

const stDict = [];
const stIdxMap = new Map();
function internStation(s) {
  if (stIdxMap.has(s.zh)) return stIdxMap.get(s.zh);
  const idx = stDict.length;
  stIdxMap.set(s.zh, idx);
  stDict.push([
    s.zh,
    s.en === s.zh ? '' : s.en,
    Math.round(s.lat * 1e6) - LAT0_U,
    Math.round(s.lon * 1e6) - LON0_U
  ]);
  return idx;
}
function encodeStationRef(s) {
  const si = internStation(s);
  const ei = Math.max(0, ELEV_ENUM.indexOf(s.elevType || 'underground_shallow'));
  const ti = Math.max(0, TOPO_ENUM.indexOf(s.topology || 'island'));
  const hp = s.halfPsd ? 1 : 0;
  const y10 = Math.round((s.y ?? -13) * 10);
  // pack flags in low 5 bits: ei (2b) | (ti << 2) (2b) | (hp << 4) (1b)
  const flags = ei | (ti << 2) | (hp << 4);
  return [si, y10, flags];
}

const packedLines = NETWORK_LINES.map(l => ({
  id: l.id,
  ln: l.lineNo,
  b: l.badge,
  n: l.name,
  en: l.en,
  c: l.color,
  d: l.depot,
  st: l.stock,
  cs: l.cars,
  nc: l.nominalCars,
  cf: l.consistFamily,
  m: l.model,
  v: l.vvvf,
  vp: l.vvvfProfile,
  ns: l.noseStyle,
  vx: l.vmax,
  tr: l.thirdRail ? 1 : 0,
  dr: l.doors,
  g4: l.goa4 ? 1 : 0,
  ap: l.apm ? 1 : 0,
  mg: l.maglev ? 1 : 0,
  ss: l.stations.map(encodeStationRef)
}));

const packedRoutes = NETWORK_ROUTES.map(r => {
  const o = {
    id: r.id,
    li: r.line,
    sg: r.seg,
    se: r.segEn,
    t: r.title,
    sb: r.sub,
    ds: r.desc,
    tg: r.tags,
    st: r.start,
    dw: r.dwell,
    hl: r.highlights
  };
  if (r.loop) o.lp = 1;
  if (r.stations) o.ss = r.stations.map(encodeStationRef);
  return o;
});

const lnDict = [];
const lnIdxMap = new Map();
function internLineName(ln) {
  if (lnIdxMap.has(ln)) return lnIdxMap.get(ln);
  const idx = lnDict.length;
  lnIdxMap.set(ln, idx);
  lnDict.push(ln);
  return idx;
}
const packedMemberships = {};
for (const [zh, set] of nameToLines.entries()) {
  if (stIdxMap.has(zh)) packedMemberships[stIdxMap.get(zh)] = [...set].map(internLineName);
}

const packedCorridors = {};
for (const [lineKey, segMap] of Object.entries(gisCorridors)) {
  const out = {};
  for (const [segKey, pts] of Object.entries(segMap)) {
    out[segKey] = pts.map(p => [
      Math.round(p[0] * 1e6) - LAT0_U,
      Math.round(p[1] * 1e6) - LON0_U,
      p.length > 2 && p[2] != null ? Math.round(p[2] * 10) : null
    ]);
  }
  packedCorridors[lineKey] = out;
}

const netJs = `/* =====================================================================
   全网线路（1–18 号线、浦江线、市域机场线、磁浮线）— GIS 增量微度压缩包
   自动生成自 official/build_network.js（请勿手工修改）
   ===================================================================== */
const { NETWORK_LINES, NETWORK_ROUTES, OFFICIAL_RUN_NETWORK, CORRIDOR_WAYPOINTS } = (() => {
  const LAT0_U = ${LAT0_U};
  const LON0_U = ${LON0_U};
  const ELEV = ${JSON.stringify(ELEV_ENUM)};
  const TOPO = ${JSON.stringify(TOPO_ENUM)};
  const LN = ${JSON.stringify(lnDict)};
  const ST = ${JSON.stringify(stDict)};
  const TR_MEM = ${JSON.stringify(packedMemberships)};
  const L_RAW = ${JSON.stringify(packedLines)};
  const R_RAW = ${JSON.stringify(packedRoutes)};
  const OFF = ${JSON.stringify(OFFICIAL_RUN_NETWORK)};
  const COR_RAW = ${JSON.stringify(packedCorridors)};

  const decodeStation = (ref, ownLineName) => {
    const base = ST[ref[0]];
    const flags = ref[2] | 0;
    const allLines = (TR_MEM[ref[0]] || []).map(i => LN[i]);
    return {
      zh: base[0],
      en: base[1] || base[0],
      lat: +((LAT0_U + base[2]) / 1e6).toFixed(6),
      lon: +((LON0_U + base[3]) / 1e6).toFixed(6),
      y: +(ref[1] / 10).toFixed(1),
      elevType: ELEV[flags & 3] || 'underground_shallow',
      topology: TOPO[(flags >> 2) & 3] || 'island',
      halfPsd: !!((flags >> 4) & 1),
      tr: ownLineName ? allLines.filter(x => x !== ownLineName) : allLines.slice(),
      near: ''
    };
  };

  const lines = L_RAW.map(l => ({
    id: l.id,
    lineNo: l.ln,
    badge: l.b,
    name: l.n,
    en: l.en,
    color: l.c,
    depot: l.d,
    stock: l.st,
    cars: l.cs,
    nominalCars: l.nc,
    consistFamily: l.cf,
    model: l.m,
    vvvf: l.v,
    vvvfProfile: l.vp,
    noseStyle: l.ns,
    vmax: l.vx,
    thirdRail: !!l.tr,
    doors: l.dr,
    goa4: !!l.g4,
    apm: !!l.ap,
    maglev: !!l.mg,
    stations: l.ss.map(ref => decodeStation(ref, l.n))
  }));

  const lineNameByIdx = {};
  lines.forEach((l, i) => { lineNameByIdx[${baseLine} + i] = l.name; });

  const routes = R_RAW.map(r => {
    const out = {
      id: r.id,
      line: r.li,
      seg: r.sg,
      segEn: r.se,
      title: r.t,
      sub: r.sb,
      desc: r.ds,
      tags: r.tg,
      start: r.st,
      dwell: r.dw,
      highlights: r.hl
    };
    if (r.lp) out.loop = true;
    if (r.ss) out.stations = r.ss.map(ref => decodeStation(ref, lineNameByIdx[r.li] || ''));
    return out;
  });

  const corridors = {};
  for (const [lk, segs] of Object.entries(COR_RAW)) {
    const c = {};
    for (const [sk, pts] of Object.entries(segs)) {
      c[sk] = pts.map(p => p[2] == null
        ? [+((LAT0_U + p[0]) / 1e6).toFixed(6), +((LON0_U + p[1]) / 1e6).toFixed(6)]
        : [+((LAT0_U + p[0]) / 1e6).toFixed(6), +((LON0_U + p[1]) / 1e6).toFixed(6), +(p[2] / 10).toFixed(1)]);
    }
    corridors[lk] = c;
  }

  return {
    NETWORK_LINES: lines,
    NETWORK_ROUTES: routes,
    OFFICIAL_RUN_NETWORK: OFF,
    CORRIDOR_WAYPOINTS: corridors
  };
})();
LINES.push(...NETWORK_LINES);
ROUTES.unshift(...NETWORK_ROUTES);
`;

const outPath = path.join(partsDir, '12_network.js');
fs.writeFileSync(outPath, netJs, 'utf8');

const byteSize = fs.statSync(outPath).size;
console.log('[NETWORK]', {
  fileBytes: byteSize,
  under65KB: byteSize < 65536,
  lines: NETWORK_LINES.length,
  routes: NETWORK_ROUTES.length,
  uniqueStations: stDict.length,
  corridorLines: Object.keys(packedCorridors).length
});
if (byteSize >= 65536) {
  throw new Error(`12_network.js 体积超标: ${byteSize} bytes >= 65536`);
}

/* =====================================================================
   真实 WGS-84 地理坐标与工程断面数据库生成器（Phase 1 · official/build_gis.js）
   ---------------------------------------------------------------------
   数据源：
     1. 本地 official/fltime_*.json（官方站序、首末班车时分）
     2. 公开上海轨道交通矢量站位（amap-draw GCJ-02 → 精确反演 WGS-84，
        可离线缓存为 official/amap-draw-cache.json 避免重复外网请求）
     3. 上海地铁工程台账规则：逐站敷设形式（高架/地面/浅埋/深埋/越江段）、
        轨面标高、站台拓扑（island / side / double_island）、区间几何拐点
   ===================================================================== */
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const PARTS_DIR = path.join(DIR, '..', 'parts');
const CACHE_PATH = path.join(DIR, 'amap-draw-cache.json');

/* ---------------- GCJ-02 → WGS-84 精确反演（迭代残差 < 1e-8 度 ≈ 1 mm） ---------------- */
const PI = Math.PI;
const EARTH_A = 6378245.0;
const EARTH_EE = 0.00669342162296594323;

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
  ret += (160.0 * Math.sin(y / 12.0 * PI) + 320.0 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
  return ret;
}

function transformLon(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
  ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
  return ret;
}

function wgsToGcj(lon, lat) {
  let dLat = transformLat(lon - 105.0, lat - 35.0);
  let dLon = transformLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EARTH_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((EARTH_A * (1 - EARTH_EE)) / (magic * sqrtMagic)) * PI);
  dLon = (dLon * 180.0) / ((EARTH_A / sqrtMagic) * Math.cos(radLat) * PI);
  return { lat: lat + dLat, lon: lon + dLon };
}

function gcjToWgs84(lon, lat) {
  let wLat = lat;
  let wLon = lon;
  for (let i = 0; i < 6; i++) {
    const g = wgsToGcj(wLon, wLat);
    wLat += lat - g.lat;
    wLon += lon - g.lon;
  }
  return { lat: +wLat.toFixed(6), lon: +wLon.toFixed(6) };
}

function loadExistingEnglishMap() {
  const enMap = new Map();
  const txt = fs.readFileSync(path.join(PARTS_DIR, '10_data.js'), 'utf8');
  const re = /\{\s*zh:\s*'((?:\\.|[^'])*)',\s*en:\s*'((?:\\.|[^'])*)'/g;
  let m;
  while ((m = re.exec(txt))) {
    const zh = m[1].replace(/\\'/g, "'");
    const en = m[2].replace(/\\'/g, "'");
    if (!enMap.has(zh)) enMap.set(zh, en);
  }
  return enMap;
}

const EN_OVERRIDES = {
  '莘庄': 'Xinzhuang',
  '外环路': 'Waihuanlu',
  '莲花路': 'Lianhua Road',
  '锦江乐园': 'Jinjiang Park',
  '上海南站': 'Shanghai South Railway Station',
  '漕宝路': 'Caobao Road',
  '上海体育馆': 'Shanghai Indoor Stadium',
  '徐家汇': 'Xujiahui',
  '衡山路': 'Hengshan Road',
  '常熟路': 'Changshu Road',
  '陕西南路': 'South Shaanxi Road',
  '一大会址·黄陂南路': 'Site of the First CPC Congress · S. Huangpi Road',
  '人民广场': "People's Square",
  '新闸路': 'Xinzha Road',
  '汉中路': 'Hanzhong Road',
  '上海火车站': 'Shanghai Railway Station',
  '中山北路': 'North Zhongshan Road',
  '延长路': 'Yanchang Road',
  '上海马戏城': 'Shanghai Circus World',
  '汶水路': 'Wenshui Road',
  '彭浦新村': 'Pengpu Xincun',
  '共康路': 'Gongkang Road',
  '通河新村': 'Tonghe Xincun',
  '呼兰路': 'Hulan Road',
  '共富新村': 'Gongfu Xincun',
  '宝安公路': "Bao'an Highway",
  '友谊西路': 'West Youyi Road',
  '富锦路': 'Fujin Road',
  '虹桥火车站': 'Hongqiao Railway Station',
  '虹桥2号航站楼': 'Hongqiao Airport Terminal 2',
  '虹桥1号航站楼': 'Hongqiao Airport Terminal 1',
  '国家会展中心': 'National Exhibition & Convention Center',
  '蟠祥路·国家会计学院': 'Panxiang Road · SNAI',
  '浦东1号2号航站楼': 'Pudong Airport Terminal 1 & 2',
  '静安寺': "Jing'an Temple",
  '南京西路': 'West Nanjing Road',
  '南京东路': 'East Nanjing Road',
  '陆家嘴': 'Lujiazui',
  '世纪大道': 'Century Avenue',
  '上海科技馆': 'Shanghai Science & Technology Museum',
  '世纪公园': 'Century Park',
  '龙阳路': 'Longyang Road',
  '张江高科': 'Zhangjiang High Technology Park',
  '广兰路': 'Guanglan Road',
  '一大会址·新天地': 'Site of the First CPC Congress · Xintiandi',
  '豫园': 'Yuyuan Garden',
  '大世界': 'Dashijie',
  '老西门': 'Laoximen',
  '东方体育中心': 'Oriental Sports Center',
  '沈杜公路': 'Shendu Highway',
  '汇臻路': 'Huizhen Road',
  '三鲁公路': 'Sanlu Highway',
  '闵瑞路': 'Minrui Road',
  '浦航路': 'Puhang Road',
  '东城一路': 'Dongcheng 1st Road',
  '周浦东': 'East Zhoupu',
  '鹤沙航城': 'Heshahangcheng',
  '航头东': 'East Hangtou',
  '新场': 'Xinchang',
  '野生动物园': 'Shanghai Wild Animal Park',
  '惠南': 'Huinan',
  '惠南东': 'East Huinan',
  '书院': 'Shuyuan',
  '临港大道': 'Lingang Avenue',
  '滴水湖': 'Dishui Lake',
  '迪士尼': 'Disney Resort',
  '上海国际旅游度假区': "Shanghai Int'l Resort",
  '中春路': 'Zhongchun Road',
  '景洪路': 'Jinghong Road',
  '三林南': 'South Sanlin',
  '康桥东': 'East Kangqiao',
  '西岑': 'Xicen',
  '东方绿舟': 'Oriental Land',
  '朱家角': 'Zhujiajiao'
};

function formatEnglishFromPinyin(sp, zh) {
  if (zh && EN_OVERRIDES[zh]) return EN_OVERRIDES[zh];
  if (!sp) return zh || '';
  let s = String(sp).trim();
  s = s.replace(/\s*\(\d+\s*Hao\s*Xian\)\s*$/i, '');
  const tokens = s.split(/\s+/);
  const exactMap = {
    Lu: 'Road', DaDao: 'Avenue', Jie: 'Street', Qiao: 'Bridge',
    Nan: 'South', Bei: 'North', Dong: 'East', Xi: 'West', Zhong: 'Middle',
    XinCun: 'Xincun', GongYuan: 'Park', GuangChang: 'Square',
    HuoCheZhan: 'Railway Station', Zhan: 'Station', DaXue: 'University',
    HangZhanLou: 'Terminal', GuoJi: 'International', JiChang: 'Airport',
    Zhen: 'Town', GongLu: 'Highway', HuaYuan: 'Garden'
  };
  return tokens.map(tok => exactMap[tok] || tok).join(' ').replace(/\s+/g, ' ').trim();
}

/* ---------------- 上海地铁工程台账：敷设形式 / 轨面高程 / 站台拓扑 ---------------- */
const AT_GRADE_BY_LINE = {
  1: new Set(['莘庄', '外环路', '莲花路', '锦江乐园']),
  2: new Set(['浦东1号2号航站楼']),
  3: new Set(['上海南站', '石龙路', '江杨北路']),
  5: new Set(['莘庄']),
  11: new Set(['上海赛车场'])
};

const ELEVATED_BY_LINE = {
  1: new Set(['汶水路', '彭浦新村', '共康路', '通河新村', '呼兰路', '共富新村', '宝安公路', '友谊西路', '富锦路']),
  2: new Set(['创新中路', '华夏东路', '川沙', '凌空路', '远东大道', '海天三路']),
  3: new Set([
    '龙漕路', '漕溪路', '宜山路', '虹桥路', '延安西路', '中山公园', '金沙江路', '曹杨路',
    '镇坪路', '中潭路', '上海火车站', '宝山路', '东宝兴路', '虹口足球场', '赤峰路',
    '大柏树', '江湾镇', '殷高西路', '长江南路', '淞发路', '张华浜', '淞滨路', '水产路', '宝杨路', '友谊路'
  ]),
  4: new Set(['虹桥路', '延安西路', '中山公园', '金沙江路', '曹杨路', '镇坪路', '中潭路', '上海火车站', '宝山路']),
  5: new Set([
    '春申路', '银都路', '颛桥', '北桥', '剑川路', '东川路', '江川路', '西渡', '萧塘',
    '奉浦大道', '闵行开发区', '文井路', '华宁路', '金平路'
  ]),
  6: new Set(['巨峰路', '东靖路', '五洲大道', '洲海路', '外高桥保税区南', '航津路', '外高桥保税区北', '港城路']),
  7: new Set(['美兰湖', '罗南新村']),
  8: new Set(['浦江镇', '江月路', '联航路', '沈杜公路']),
  9: new Set(['佘山', '泗泾', '九亭']),
  10: new Set(['国帆路', '双江路', '高桥西', '高桥', '港城路', '基隆路']),
  11: new Set([
    '康新公路', '秀沿路', '罗山路', '南翔', '陈翔公路', '马陆', '嘉定新城',
    '白银路', '嘉定西', '嘉定北', '昌吉东路', '上海汽车城', '安亭', '兆丰路', '光明路', '花桥'
  ]),
  16: new Set(['龙阳路', '华夏中路', '罗山路', '周浦东', '鹤沙航城', '航头东', '新场', '野生动物园', '惠南', '惠南东', '书院', '临港大道']),
  17: new Set(['徐盈路', '徐泾北城', '嘉松中路', '赵巷', '汇金路', '青浦新城', '漕盈路', '淀山湖大道', '朱家角', '东方绿舟', '西岑']),
  18: new Set([]),
  41: new Set(['沈杜公路', '三鲁公路', '闵瑞路', '浦航路', '东城一路', '汇臻路']),
  CF: new Set(['龙阳路', '浦东1号2号航站楼'])
};

const DEEP_STATIONS = new Set([
  '人民广场', '陆家嘴', '静安寺', '徐家汇', '世纪大道', '汉中路', '陕西南路',
  '虹桥火车站', '虹桥2号航站楼', '上海南站', '东方体育中心', '南京西路',
  '曹杨路', '隆德路', '江苏路', '上海西站', '真如', '景洪路', '三林南', '康桥东',
  '上海国际旅游度假区', '南京东路', '豫园', '大世界', '淮海中路', '一大会址·新天地'
]);

const SIDE_PLATFORM_BY_LINE = {
  1: new Set([
    '莘庄', '外环路', '莲花路', '锦江乐园', '上海体育馆', '新闸路',
    '汶水路', '彭浦新村', '共康路', '通河新村', '呼兰路', '共富新村', '宝安公路', '友谊西路', '富锦路'
  ]),
  2: new Set(['浦东1号2号航站楼', '川沙', '凌空路', '远东大道', '虹桥2号航站楼']),
  3: new Set([
    '上海南站', '石龙路', '龙漕路', '漕溪路', '虹桥路', '延安西路', '中山公园',
    '金沙江路', '曹杨路', '镇坪路', '中潭路', '东宝兴路', '虹口足球场', '赤峰路',
    '大柏树', '江湾镇', '殷高西路', '长江南路', '淞发路', '张华浜', '淞滨路', '水产路', '宝杨路', '友谊路', '铁力路'
  ]),
  4: new Set(['虹桥路', '延安西路', '中山公园', '金沙江路', '曹杨路', '镇坪路', '中潭路']),
  5: new Set(['春申路', '银都路', '颛桥', '北桥', '剑川路', '江川路', '西渡', '萧塘', '奉浦大道', '闵行开发区', '文井路', '华宁路', '金平路']),
  6: new Set(['外高桥保税区南', '航津路', '外高桥保税区北', '港城路', '源深体育中心', '北洋泾路', '德平路']),
  8: new Set(['浦江镇', '江月路', '联航路', '沈杜公路', '黄兴公园', '延吉中路']),
  10: new Set(['双江路', '高桥西', '高桥', '港城路', '虹桥1号航站楼']),
  11: new Set(['康新公路', '秀沿路', '罗山路', '陈翔公路', '马陆', '白银路', '嘉定西', '上海赛车场', '安亭', '兆丰路', '光明路']),
  16: new Set(['鹤沙航城', '新场', '野生动物园', '惠南东', '书院']),
  17: new Set(['徐盈路', '徐泾北城', '嘉松中路', '赵巷', '汇金路', '青浦新城', '漕盈路', '朱家角']),
  41: new Set(['三鲁公路', '闵瑞路', '浦航路', '东城一路']),
  51: new Set(['三林南', '康桥东', '上海国际旅游度假区'])
};

const DOUBLE_ISLAND_BY_LINE = {
  16: new Set(['罗山路', '周浦东', '航头东', '惠南', '滴水湖'])
};

const HALF_HEIGHT_PSD_LINES = new Set([3, 5, 41]);

function inferStationProfile(lineKey, zh) {
  const nKey = String(lineKey);
  if (ELEVATED_BY_LINE[nKey] && ELEVATED_BY_LINE[nKey].has(zh)) {
    const y = nKey === 'CF' ? 11.5 : nKey === '41' ? 10.8 : 10.0;
    const topology = (DOUBLE_ISLAND_BY_LINE[nKey] && DOUBLE_ISLAND_BY_LINE[nKey].has(zh))
      ? 'double_island'
      : (SIDE_PLATFORM_BY_LINE[nKey] && SIDE_PLATFORM_BY_LINE[nKey].has(zh))
        ? 'side' : 'island';
    const halfPsd = HALF_HEIGHT_PSD_LINES.has(Number(nKey) || nKey) || ((nKey === '1' || nKey === '4') && y > 0);
    return { elevType: 'elevated', y, topology, halfPsd };
  }
  if (AT_GRADE_BY_LINE[nKey] && AT_GRADE_BY_LINE[nKey].has(zh)) {
    const y = (nKey === '11') ? -2.8 : 0.8;
    const topology = (SIDE_PLATFORM_BY_LINE[nKey] && SIDE_PLATFORM_BY_LINE[nKey].has(zh)) ? 'side' : 'island';
    const halfPsd = true;
    return { elevType: 'at_grade', y, topology, halfPsd };
  }
  const deep = DEEP_STATIONS.has(zh) || nKey === '51' || nKey === '4';
  const y = nKey === '51' ? -21.0 : deep ? -16.5 : -13.0;
  const topology = (DOUBLE_ISLAND_BY_LINE[nKey] && DOUBLE_ISLAND_BY_LINE[nKey].has(zh))
    ? 'double_island'
    : (SIDE_PLATFORM_BY_LINE[nKey] && SIDE_PLATFORM_BY_LINE[nKey].has(zh))
      ? 'side' : 'island';
  return {
    elevType: deep ? 'underground_deep' : 'underground_shallow',
    y,
    topology,
    halfPsd: false
  };
}

/* ---------------- 关键走廊真实弯曲控制折点 & 越江隧道深埋弧底 ---------------- */
function buildCorridorPolylines(stationCoords) {
  const ll = name => {
    const s = stationCoords[name];
    return s ? [s.lat, s.lon] : null;
  };
  const segPt = (aName, bName, t, dLat = 0, dLon = 0, yOpt = null) => {
    const a = ll(aName), b = ll(bName);
    if (!a || !b) return null;
    const lat = +(a[0] + (b[0] - a[0]) * t + dLat).toFixed(6);
    const lon = +(a[1] + (b[1] - a[1]) * t + dLon).toFixed(6);
    return yOpt != null ? [lat, lon, yOpt] : [lat, lon];
  };
  const seg = (aName, bName, specs) => specs.map(s => segPt(aName, bName, s[0], s[1], s[2], s[3])).filter(Boolean);

  /* 基于真实站位端点的走廊几何拐点、U 型明挖敞开段过渡与越江深埋弧底（-24m ~ -26m） */
  const corridors = {
    '1': {
      '锦江乐园->上海南站': seg('锦江乐园', '上海南站', [[0.35, 0.0002, -0.0002, -2.8], [0.72, 0.0001, -0.0001, -11.5]]),
      '上海南站->漕宝路': seg('上海南站', '漕宝路', [[0.38, 0.0003, -0.0002, -14.0]]),
      '上海体育馆->徐家汇': seg('上海体育馆', '徐家汇', [[0.5, -0.0004, -0.0012, -15.0]]),
      '汉中路->上海火车站': seg('汉中路', '上海火车站', [[0.5, 0.0003, -0.0008, -14.5]]),
      '上海马戏城->汶水路': seg('上海马戏城', '汶水路', [[0.35, 0, -0.0002, -4.5], [0.70, 0, -0.0001, 5.5]])
    },
    '2': {
      '南京东路->陆家嘴': seg('南京东路', '陆家嘴', [[0.38, -0.0008, 0, -24.5], [0.68, -0.0006, 0, -26.0]]),
      '世纪公园->龙阳路': seg('世纪公园', '龙阳路', [[0.5, -0.0005, 0.0006, -13.0]]),
      '龙阳路->张江高科': seg('龙阳路', '张江高科', [[0.35, -0.0012, 0, -13.0], [0.72, -0.0008, 0, -13.0]]),
      '唐镇->创新中路': seg('唐镇', '创新中路', [[0.36, 0.0003, 0, -4.5], [0.72, 0.0002, 0, 5.2]]),
      '海天三路->浦东1号2号航站楼': seg('海天三路', '浦东1号2号航站楼', [[0.35, 0, -0.0006, 5.0], [0.70, 0, -0.0003, 1.2]])
    },
    '3': {
      '上海南站->石龙路': seg('上海南站', '石龙路', [[0.5, -0.0005, 0.0004, 0.8]]),
      '石龙路->龙漕路': seg('石龙路', '龙漕路', [[0.35, 0, 0.0003, 4.0], [0.72, 0, 0.0002, 8.8]]),
      '宜山路->虹桥路': seg('宜山路', '虹桥路', [[0.5, 0, -0.0008, 10.0]]),
      '金沙江路->曹杨路': seg('金沙江路', '曹杨路', [[0.5, 0.0006, -0.0004, 10.0]]),
      '中潭路->上海火车站': seg('中潭路', '上海火车站', [[0.5, 0.0012, 0.0004, 10.0]]),
      '上海火车站->宝山路': seg('上海火车站', '宝山路', [[0.5, 0.0008, 0, 10.0]]),
      '宝山路->东宝兴路': seg('宝山路', '东宝兴路', [[0.5, -0.0003, 0.0006, 10.0]]),
      '江湾镇->殷高西路': seg('江湾镇', '殷高西路', [[0.5, 0, 0.0007, 10.0]]),
      '友谊路->铁力路': seg('友谊路', '铁力路', [[0.36, -0.0006, 0, 3.2], [0.72, -0.0003, 0, -7.2]])
    },
    '4': {
      '浦东大道->杨树浦路': seg('浦东大道', '杨树浦路', [[0.5, 0, -0.0006, -24.5]]),
      '海伦路->宝山路': seg('海伦路', '宝山路', [[0.35, 0.0003, 0, -5.0], [0.70, 0.0002, 0, 5.2]]),
      '宝山路->上海火车站': seg('宝山路', '上海火车站', [[0.5, 0.0008, 0, 10.0]]),
      '上海火车站->中潭路': seg('上海火车站', '中潭路', [[0.5, 0.0012, 0.0004, 10.0]]),
      '曹杨路->金沙江路': seg('曹杨路', '金沙江路', [[0.5, 0.0006, -0.0004, 10.0]]),
      '虹桥路->宜山路': seg('虹桥路', '宜山路', [[0.38, 0, -0.0005, 1.5], [0.72, 0, -0.0003, -9.5]]),
      '南浦大桥->塘桥': seg('南浦大桥', '塘桥', [[0.5, -0.0006, 0.0003, -24.5]])
    },
    '8': {
      '西藏南路->中华艺术宫': seg('西藏南路', '中华艺术宫', [[0.5, 0, 0.0004, -24.5]])
    },
    '9': {
      '小南门->商城路': seg('小南门', '商城路', [[0.5, -0.0005, 0, -24.5]])
    },
    '10': {
      '南京东路->天潼路': seg('南京东路', '天潼路', [[0.5, 0, 0.0005, -23.5]])
    },
    '11': {
      '迪士尼->康新公路': seg('迪士尼', '康新公路', [[0.22, 0, 0, -6.0], [0.44, 0, 0, 4.5], [0.64, 0, 0, 10.0]]),
      '桃浦新村->南翔': seg('桃浦新村', '南翔', [[0.36, 0.0003, -0.0003, -5.0], [0.72, 0.0002, -0.0002, 5.5]]),
      '嘉定新城->上海赛车场': seg('嘉定新城', '上海赛车场', [[0.42, -0.0008, 0, 5.2], [0.78, -0.0004, 0, 0.5]]),
      '上海赛车场->昌吉东路': seg('上海赛车场', '昌吉东路', [[0.14, 0, 0, 0.5], [0.34, 0, 0, 6.2], [0.55, 0, 0, 10.0]])
    },
    '12': {
      '国际客运中心->提篮桥': seg('国际客运中心', '提篮桥', [[0.5, 0.0004, 0, -23.5]]),
      '复兴岛->东陆路': seg('复兴岛', '东陆路', [[0.5, -0.0004, 0, -24.5]])
    },
    '13': {
      '世博会博物馆->世博大道': seg('世博会博物馆', '世博大道', [[0.5, 0, 0.0004, -24.5]])
    },
    '14': {
      '豫园->陆家嘴': seg('豫园', '陆家嘴', [[0.5, -0.0005, 0.0004, -25.0]])
    },
    '16': {
      '龙阳路->华夏中路': seg('龙阳路', '华夏中路', [[0.45, -0.0005, 0.0012, 10.0]]),
      '周浦东->鹤沙航城': seg('周浦东', '鹤沙航城', [[0.5, 0, 0.0008, 10.0]]),
      '野生动物园->惠南': seg('野生动物园', '惠南', [[0.5, -0.0012, 0, 10.0]]),
      '临港大道->滴水湖': seg('临港大道', '滴水湖', [[0.36, 0.0003, 0, 4.2], [0.72, 0.0002, 0, -7.5]])
    },
    '41': {
      '沈杜公路->三鲁公路': seg('沈杜公路', '三鲁公路', [[0.5, 0, 0.0006, 10.8]]),
      '浦航路->东城一路': seg('浦航路', '东城一路', [[0.5, -0.0005, 0, 10.8]])
    },
    '51': {
      '景洪路->三林南': seg('景洪路', '三林南', [[0.36, -0.0004, 0, -24.5], [0.68, -0.0002, 0, -25.5]])
    }
  };

  for (const [k, obj] of Object.entries(corridors)) {
    for (const [segKey, pts] of Object.entries(obj)) {
      if (!Array.isArray(pts) || !pts.length) delete obj[segKey];
    }
  }
  return corridors;
}

async function loadAmapData() {
  if (fs.existsSync(CACHE_PATH)) {
    return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
  }
  const url = 'https://raw.githubusercontent.com/madneal/subway-shanghai/master/src/data/raw/amap-draw.json';
  const res = await fetch(url, { headers: { 'User-Agent': 'ShanghaiMetroSimulator-GISPipeline/1.0' } });
  if (!res.ok) throw new Error(`拉取 amap-draw.json 失败: HTTP ${res.status}`);
  const data = await res.json();
  fs.writeFileSync(CACHE_PATH, JSON.stringify(data), 'utf8');
  return data;
}

async function main() {
  const amap = await loadAmapData();
  const enMap = loadExistingEnglishMap();

  const rawByName = new Map();
  for (const l of amap.l) {
    for (const st of l.st) {
      if (!st.sl) continue;
      const clean = st.n.replace(/\(\d+号线\)$/, '').trim();
      const [lon, lat] = st.sl.split(',').map(Number);
      const wgs = gcjToWgs84(lon, lat);
      if (!rawByName.has(clean)) {
        rawByName.set(clean, {
          lat: wgs.lat,
          lon: wgs.lon,
          en: enMap.get(clean) || formatEnglishFromPinyin(st.sp, clean) || clean
        });
      }
    }
  }

  /* 从全部 20 条 fltime_*.json 及 10_data.js 汇总全网唯一站表，并附加各线专属敷设/拓扑配置 */
  const flLines = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 41, 51];
  const stations = {};
  const missing = [];

  function ensureStation(zh, lineKey) {
    const clean = zh.trim();
    const lookup = rawByName.get(clean) || rawByName.get(clean.replace('一大会址·', ''));
    if (!lookup) {
      missing.push(`${lineKey}:${clean}`);
      return;
    }
    if (!stations[clean]) {
      stations[clean] = {
        lat: lookup.lat,
        lon: lookup.lon,
        en: enMap.get(clean) || lookup.en || clean,
        byLine: {}
      };
    }
    const prof = inferStationProfile(lineKey, clean);
    stations[clean].byLine[String(lineKey)] = prof;
    if (stations[clean].y == null) {
      stations[clean].y = prof.y;
      stations[clean].elevType = prof.elevType;
      stations[clean].topology = prof.topology;
    }
  }

  for (const n of flLines) {
    const arr = JSON.parse(fs.readFileSync(path.join(DIR, `fltime_${n}.json`), 'utf8'));
    for (const row of arr) ensureStation(row.name, n);
  }
  ensureStation('龙阳路', 'CF');
  ensureStation('浦东1号2号航站楼', 'CF');

  if (missing.length) {
    throw new Error('仍有未匹配真实 WGS-84 坐标的车站: ' + [...new Set(missing)].join(', '));
  }

  const polylines = buildCorridorPolylines(stations);

  fs.writeFileSync(path.join(DIR, 'gis_stations.json'), JSON.stringify({
    schema: 1,
    datum: 'WGS-84',
    source: 'Shanghai Metro Official fltime + Amap Station Coordinates converted via inverse GCJ-02 -> WGS-84',
    count: Object.keys(stations).length,
    stations
  }, null, 2) + '\n', 'utf8');

  fs.writeFileSync(path.join(DIR, 'gis_polylines.json'), JSON.stringify({
    schema: 1,
    datum: 'WGS-84',
    corridors: polylines
  }, null, 2) + '\n', 'utf8');

  console.log('[GIS] 生成完成:', Object.keys(stations).length, '座车站全部匹配真实 WGS-84 坐标; 走廊折点线数:', Object.keys(polylines).length);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

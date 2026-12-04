/* =====================================================================
   上海地铁 · 模拟驾驶  —  Shanghai Metro Driver Simulator
   单文件 WebGL 模拟器 / 非官方粉丝作品
   ===================================================================== */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ---------------------------------------------------------------- 工具 */
const PI = Math.PI, TAU = PI * 2, D2R = PI / 180;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const KMH = 1 / 3.6;

/* ---- 线路几何统一参数（岛式站台布置） ----
   站台居中，两条正线分列两侧：站台 -4.0~+4.0，屏蔽门 ±4.06，
   列车中心 ±5.72，单洞双线隧道半径 8.1。                        */
const PLAT_HALF = 4.0;      // 站台半宽
const PSD_X = 4.06;         // 屏蔽门位置（站台边缘外侧）
const TRACK_LAT = 5.72;     // 正线中心线横向偏移
const RAIL_HALF = 0.7175;   // 轨距 1.435 的一半
const TUNNEL_R = 8.1;       // 隧道半径
const pad2 = n => String(n).padStart(2, '0');
const fmtClock = sec => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600) % 24, m = Math.floor(sec / 60) % 60, s = sec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
};
const fmtClockShort = sec => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600) % 24, m = Math.floor(sec / 60) % 60;
  return `${pad2(h)}:${pad2(m)}`;
};
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const RNG = mulberry32(20240918);

/* ---------------------------------------------------------------- 线路数据
   坐标取自公开地图的近似位置，用于重建线路走向与站间距。
   高程 y 为轨面相对地面（m），负值为地下。                              */
const LINES = [
  {
    id: 'L2', lineNo: '2', badge: '2', name: '2号线', en: 'Line 2', color: '#8CC63F',
    depot: '龙阳路车辆段', stock: 'AC-02 / AC-08', cars: 8, nominalCars: 8, consistFamily: 'Metro-8A',
    model: 'AC02', vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX', noseStyle: 'round_modern', vmax: 80, doors: 4, thirdRail: false,
    stations: [
      { zh: '南京东路', en: 'East Nanjing Road', lat: 31.240057, lon: 121.480126, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['10号线'], near: '外滩 · 南京路步行街' },
      { zh: '陆家嘴', en: 'Lujiazui', lat: 31.240266, lon: 121.497689, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '东方明珠 · 上海中心' },
      { zh: '浦东南路', en: 'Pudong South Road', lat: 31.24057, lon: 121.508009, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '浦东南路' },
      { zh: '世纪大道', en: 'Century Avenue', lat: 31.230768, lon: 121.522863, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['4号线', '6号线', '9号线'], near: '世纪大道枢纽' },
      { zh: '上海科技馆', en: 'Shanghai Science & Technology Museum', lat: 31.220955, lon: 121.540144, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '上海科技馆' },
      { zh: '世纪公园', en: 'Century Park', lat: 31.211575, lon: 121.546633, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '世纪公园' },
      { zh: '龙阳路', en: 'Longyang Road', lat: 31.205746, lon: 121.553376, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: ['7号线', '16号线', '磁浮线'], near: '磁浮龙阳路站' },
      { zh: '张江高科', en: 'Zhangjiang High Technology Park', lat: 31.204082, lon: 121.583283, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '张江科学城' }
    ]
  },
  {
    id: 'L1', lineNo: '1', badge: '1', name: '1号线', en: 'Line 1', color: '#E4002B',
    model: 'AC04', vvvf: 'GTO', vvvfProfile: 'SIEMENS_GTO', noseStyle: 'square_classic', vmax: 80, doors: 4, thirdRail: false,
    depot: '梅陇车辆段', stock: 'AC-01 / AC-06', cars: 8, nominalCars: 8, consistFamily: 'Metro-8A',
    stations: [
      { zh: '徐家汇', en: 'Xujiahui', lat: 31.197384, lon: 121.431978, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['9号线', '11号线'], near: '徐家汇商圈' },
      { zh: '衡山路', en: 'Hengshan Road', lat: 31.206409, lon: 121.441816, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '衡山路历史风貌区' },
      { zh: '常熟路', en: 'Changshu Road', lat: 31.215406, lon: 121.444538, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: ['7号线'], near: '淮海中路' },
      { zh: '陕西南路', en: 'South Shaanxi Road', lat: 31.217048, lon: 121.454161, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['10号线', '12号线'], near: '环贸 iapm' },
      { zh: '一大会址·黄陂南路', en: 'Site of the First CPC Congress · S. Huangpi Road', lat: 31.225828, lon: 121.468364, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '新天地 · 一大会址' },
      { zh: '人民广场', en: "People's Square", lat: 31.234619, lon: 121.470575, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['2号线', '8号线'], near: '人民广场 · 上海博物馆' },
      { zh: '新闸路', en: 'Xinzha Road', lat: 31.240284, lon: 121.463596, y: -13, elevType: 'underground_shallow', topology: 'side', halfPsd: false, tr: [], near: '苏州河' },
      { zh: '汉中路', en: 'Hanzhong Road', lat: 31.243771, lon: 121.454117, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['12号线', '13号线'], near: '苏州河北岸' },
      { zh: '上海火车站', en: 'Shanghai Railway Station', lat: 31.251515, lon: 121.453354, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: ['3号线', '4号线'], near: '铁路上海站' }
    ]
  },
  {
    id: 'L3', lineNo: '3', badge: '3', name: '3号线', en: 'Line 3', color: '#FFD100',
    model: 'L3', vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX', vmax: 80, doors: 4, thirdRail: false,
    depot: '石龙路车辆段', stock: 'AC-03', cars: 6, nominalCars: 6, consistFamily: 'Metro-6A',
    stations: [
      { zh: '中山公园', en: 'Zhongshan Park', lat: 31.21979, lon: 121.411125, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['2号线', '4号线'], near: '中山公园' },
      { zh: '金沙江路', en: 'Jinshajiang Road', lat: 31.233981, lon: 121.40855, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['13号线'], near: '环球港' },
      { zh: '曹杨路', en: 'Caoyang Road', lat: 31.241135, lon: 121.413052, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['11号线'], near: '曹杨新村' },
      { zh: '镇坪路', en: 'Zhenping Road', lat: 31.248208, lon: 121.42514, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['7号线'], near: '苏州河湾' },
      { zh: '中潭路', en: 'Zhongtan Road', lat: 31.256417, lon: 121.436378, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '梦清园' },
      { zh: '上海火车站', en: 'Shanghai Railway Station', lat: 31.251515, lon: 121.453354, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['1号线', '4号线'], near: '铁路上海站' },
      { zh: '宝山路', en: 'Baoshan Road', lat: 31.25345, lon: 121.471767, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['4号线'], near: '虬江路' },
      { zh: '东宝兴路', en: 'Dongbaoxing Road', lat: 31.26182, lon: 121.475683, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '多伦路文化街' },
      { zh: '虹口足球场', en: 'Hongkou Football Stadium', lat: 31.273318, lon: 121.47463, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['8号线'], near: '虹口足球场' },
      { zh: '赤峰路', en: 'Chifeng Road', lat: 31.283178, lon: 121.477915, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '同济大学' },
      { zh: '大柏树', en: 'Dabaishu', lat: 31.291363, lon: 121.478704, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '曲阳路' },
      { zh: '江湾镇', en: 'Jiangwan Town', lat: 31.307495, lon: 121.480557, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '江湾体育场' }
    ]
  },
  {
    id: 'L4', lineNo: '4', badge: '4', name: '4号线', en: 'Line 4', color: '#5A2D82',
    model: 'AC05', vvvf: 'IGBT', vvvfProfile: 'SIEMENS_GTO', vmax: 80, doors: 4, thirdRail: false,
    depot: '蒲汇塘车辆段', stock: 'AC-05', cars: 6, nominalCars: 6, consistFamily: 'Metro-6A', loop: true,
    stations: [
      { zh: '世纪大道', en: 'Century Avenue', lat: 31.230768, lon: 121.522863, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['2号线', '6号线', '9号线'], near: '世纪大道枢纽' },
      { zh: '浦东大道', en: 'Pudong Avenue', lat: 31.242366, lon: 121.514923, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '浦东大道' },
      { zh: '杨树浦路', en: 'Yangshupu Road', lat: 31.253981, lon: 121.512823, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '杨浦滨江' },
      { zh: '大连路', en: 'Dalian Road', lat: 31.25997, lon: 121.508686, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['12号线'], near: '大连路隧道' },
      { zh: '临平路', en: 'Linping Road', lat: 31.262867, lon: 121.496248, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '瑞虹新城' },
      { zh: '海伦路', en: 'Hailun Road', lat: 31.261261, lon: 121.484207, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['10号线'], near: '音乐谷' },
      { zh: '宝山路', en: 'Baoshan Road', lat: 31.25345, lon: 121.471767, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['3号线'], near: '虬江路' },
      { zh: '上海火车站', en: 'Shanghai Railway Station', lat: 31.251515, lon: 121.453354, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['1号线', '3号线'], near: '铁路上海站' },
      { zh: '中潭路', en: 'Zhongtan Road', lat: 31.256417, lon: 121.436378, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '梦清园' },
      { zh: '镇坪路', en: 'Zhenping Road', lat: 31.248208, lon: 121.42514, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['7号线'], near: '苏州河湾' },
      { zh: '曹杨路', en: 'Caoyang Road', lat: 31.241135, lon: 121.413052, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['11号线'], near: '曹杨新村' },
      { zh: '金沙江路', en: 'Jinshajiang Road', lat: 31.233981, lon: 121.40855, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['13号线'], near: '环球港' },
      { zh: '中山公园', en: 'Zhongshan Park', lat: 31.21979, lon: 121.411125, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['2号线', '3号线'], near: '中山公园' },
      { zh: '延安西路', en: "West Yan'an Road", lat: 31.211462, lon: 121.412415, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: [], near: '上生新所' },
      { zh: '虹桥路', en: 'Hongqiao Road', lat: 31.199378, lon: 121.416171, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['3号线', '10号线'], near: '徐家汇公园' },
      { zh: '宜山路', en: 'Yishan Road', lat: 31.188581, lon: 121.422557, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['3号线', '9号线'], near: '宜山路商圈' },
      { zh: '上海体育馆', en: 'Shanghai Indoor Stadium', lat: 31.184691, lon: 121.432801, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['1号线'], near: '上海体育馆' },
      { zh: '上海体育场', en: 'Shanghai Stadium', lat: 31.187491, lon: 121.438917, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '上海体育场' },
      { zh: '东安路', en: "Dong'an Road", lat: 31.192723, lon: 121.45031, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['7号线'], near: '龙华医院' },
      { zh: '大木桥路', en: 'Damuqiao Road', lat: 31.195978, lon: 121.458712, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['12号线'], near: '枫林路' },
      { zh: '鲁班路', en: 'Luban Road', lat: 31.201169, lon: 121.470618, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '卢浦大桥' },
      { zh: '西藏南路', en: 'South Xizang Road', lat: 31.203954, lon: 121.485073, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['8号线'], near: '世博浦西园区' },
      { zh: '南浦大桥', en: 'Nanpu Bridge', lat: 31.210518, lon: 121.495278, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '南浦大桥' },
      { zh: '塘桥', en: 'Tangqiao', lat: 31.211832, lon: 121.514312, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '塘桥' },
      { zh: '蓝村路', en: 'Lancun Road', lat: 31.213767, lon: 121.52328, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['6号线'], near: '蓝村路' },
      { zh: '向城路', en: 'Xiangcheng Road', lat: 31.224387, lon: 121.527747, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '向城路' }
    ]
  },
  {
    id: 'L34', lineNo: '3', badge: '3/4', name: '3/4号线', en: 'Line 3 / 4', color: '#FFD100', color2: '#5A2D82',
    model: 'AC03', vvvf: 'IGBT', vvvfProfile: 'ALSTOM_ONIX', vmax: 80, doors: 4, thirdRail: false,
    depot: '石龙路车辆段', stock: 'AC-03 / AC-05', cars: 6, nominalCars: 6, consistFamily: 'Metro-6A', shared: true,
    stations: [
      { zh: '宝山路', en: 'Baoshan Road', lat: 31.25345, lon: 121.471767, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['4号线'], near: '虬江路' },
      { zh: '上海火车站', en: 'Shanghai Railway Station', lat: 31.251515, lon: 121.453354, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['1号线', '4号线'], near: '铁路上海站' },
      { zh: '中潭路', en: 'Zhongtan Road', lat: 31.256417, lon: 121.436378, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['4号线'], near: '梦清园' },
      { zh: '镇坪路', en: 'Zhenping Road', lat: 31.248208, lon: 121.42514, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['7号线', '4号线'], near: '苏州河湾' },
      { zh: '曹杨路', en: 'Caoyang Road', lat: 31.241135, lon: 121.413052, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['11号线', '4号线'], near: '曹杨新村' },
      { zh: '金沙江路', en: 'Jinshajiang Road', lat: 31.233981, lon: 121.40855, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['13号线', '4号线'], near: '环球港' },
      { zh: '中山公园', en: 'Zhongshan Park', lat: 31.21979, lon: 121.411125, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['2号线', '4号线'], near: '中山公园' },
      { zh: '延安西路', en: "West Yan'an Road", lat: 31.211462, lon: 121.412415, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['4号线'], near: '上生新所' },
      { zh: '虹桥路', en: 'Hongqiao Road', lat: 31.199378, lon: 121.416171, y: 10, elevType: 'elevated', topology: 'side', halfPsd: true, tr: ['4号线', '10号线'], near: '徐家汇公园' }
    ]
  },
  {
    id: 'L11', lineNo: '11', badge: '11', name: '11号线', en: 'Line 11', color: '#871c2b',
    model: 'L11', vvvf: 'IGBT', vvvfProfile: 'SIEMENS_GTO', vmax: 100, doors: 5, thirdRail: false,
    depot: '嘉定车辆段', stock: '11A01 (ZSSSC)', cars: 6, nominalCars: 6, consistFamily: 'Metro-6A',
    stations: [
      { zh: '嘉定北', en: 'North Jiading', lat: 31.393505, lon: 121.232906, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '嘉定老城' },
      { zh: '嘉定西', en: 'West Jiading', lat: 31.379059, lon: 121.223405, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '嘉定西' },
      { zh: '白银路', en: 'Baiyin Road', lat: 31.347333, lon: 121.240914, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '嘉定新城' },
      { zh: '嘉定新城', en: 'Jiading Xincheng', lat: 31.332043, lon: 121.24986, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '嘉定新城' },
      { zh: '马陆', en: 'Malu', lat: 31.32165, lon: 121.272459, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '马陆葡萄园' },
      { zh: '陈翔公路', en: 'Chenxiang Highway', lat: 31.308425, lon: 121.302294, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '陈翔公路' },
      { zh: '南翔', en: 'Nanxiang', lat: 31.298868, lon: 121.318614, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '南翔古镇' },
      { zh: '桃浦新村', en: 'Taopu Xincun', lat: 31.283475, lon: 121.345038, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '桃浦' },
      { zh: '武威路', en: 'Wuwei Road', lat: 31.278495, lon: 121.360063, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '武威路' },
      { zh: '祁连山路', en: 'Qilianshan Road', lat: 31.273486, lon: 121.371403, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '祁连山路' },
      { zh: '李子园', en: 'Liziyuan', lat: 31.270843, lon: 121.385321, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '李子园' },
      { zh: '上海西站', en: 'Shanghai West Railway Station', lat: 31.264514, lon: 121.396272, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['15号线'], near: '铁路上海西站' },
      { zh: '真如', en: 'Zhenru', lat: 31.252592, lon: 121.402566, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['14号线'], near: '真如寺' },
      { zh: '枫桥路', en: 'Fengqiao Road', lat: 31.24368, lon: 121.40675, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: [], near: '枫桥路' },
      { zh: '曹杨路', en: 'Caoyang Road', lat: 31.241135, lon: 121.413052, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['3号线', '4号线', '14号线'], near: '曹杨新村' },
      { zh: '隆德路', en: 'Longde Road', lat: 31.232349, lon: 121.418932, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['13号线'], near: '隆德路' },
      { zh: '江苏路', en: 'Jiangsu Road', lat: 31.222262, lon: 121.426006, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['2号线'], near: '愚园路' },
      { zh: '交通大学', en: 'Jiaotong University', lat: 31.204078, lon: 121.430625, y: -13, elevType: 'underground_shallow', topology: 'island', halfPsd: false, tr: ['10号线'], near: '上海交通大学' },
      { zh: '徐家汇', en: 'Xujiahui', lat: 31.197384, lon: 121.431978, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['1号线', '9号线'], near: '徐家汇商圈' }
    ]
  },
  {
    id: 'L16', lineNo: '16', badge: '16', name: '16号线', en: 'Line 16', color: '#6FC7B4',
    model: 'L16', vvvf: 'PM', vvvfProfile: 'CRRC_PM', noseStyle: 'bombardier_streamline', depot: '治北车辆段', stock: '16A02',
    cars: 6, nominalCars: 6, consistFamily: 'Express-16A', doors: 3, thirdRail: true, vmax: 120,
    stations: [
      { zh: '龙阳路', en: 'Longyang Road', lat: 31.205746, lon: 121.553376, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: ['2号线', '7号线', '磁浮线'], near: '磁浮龙阳路站' },
      { zh: '华夏中路', en: 'Middle Huaxia Road', lat: 31.177979, lon: 121.578899, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: ['13号线'], near: '华夏中路' },
      { zh: '罗山路', en: 'Luoshan Road', lat: 31.155497, lon: 121.588953, y: 10, elevType: 'elevated', topology: 'double_island', halfPsd: false, tr: ['11号线'], near: '罗山路' },
      { zh: '周浦东', en: 'East Zhoupu', lat: 31.1123, lon: 121.602704, y: 10, elevType: 'elevated', topology: 'double_island', halfPsd: false, tr: [], near: '周浦' },
      { zh: '鹤沙航城', en: 'Heshahangcheng', lat: 31.080076, lon: 121.60705, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '航头' },
      { zh: '航头东', en: 'East Hangtou', lat: 31.057207, lon: 121.613304, y: 10, elevType: 'elevated', topology: 'double_island', halfPsd: false, tr: [], near: '航头东' },
      { zh: '新场', en: 'Xinchang', lat: 31.047817, lon: 121.644755, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '新场古镇' },
      { zh: '野生动物园', en: 'Wild Animal Park', lat: 31.052487, lon: 121.6949, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '上海野生动物园' }
    ]
  }
];

const ROUTES = [
  {
    id: 'l2e', line: 0, seg: '浦东段', segEn: 'PUDONG',
    title: '南京东路 → 张江高科',
    sub: '越江深隧 · 陆家嘴 · 世纪大道 · 张江科学城',
    desc: '从南京路步行街下方出发，下潜穿越黄浦江底 -26m 越江隧道抵达陆家嘴，随后沿世纪大道东行经过世纪公园与龙阳路交通枢纽，终到张江高科站。过江纵坡与市区深埋衔接极具代表性。',
    tags: ['过江隧道', '陆家嘴', '深埋纵坡', '世纪大道'],
    start: '08:12:00', dwell: 30, highlights: '黄浦江底 · 陆家嘴 · 张江'
  },
  {
    id: 'l1c', line: 1, seg: '市区段', segEn: 'DOWNTOWN',
    title: '徐家汇 → 上海火车站',
    sub: '全线地下 · 站距短 · 停站密集',
    desc: '贯穿上海老城核心的地下干线。八座车站平均站距不足 900 米，站台紧邻隧道曲线，制动点判断与停站精度是这条交路的核心考验。',
    tags: ['全线隧道', '短站距', '曲线进站', '高密度'],
    start: '07:48:00', dwell: 28, highlights: '徐家汇 · 人民广场 · 苏州河'
  },
  {
    id: 'l3n', line: 2, seg: '北段', segEn: 'NORTH',
    title: '中山公园 → 江湾镇',
    sub: '全线高架 · 城市景观 · 长区间',
    desc: '沿苏州河北岸架设的高架线，从中山公园一路向北，跨过苏州河湾，经过上海火车站与虹口足球场。夜间行车时，整座城市的灯火都在车窗之外。',
    tags: ['全线高架', '苏州河', '城市天际线', '夜景观光'],
    start: '19:26:00', dwell: 30, highlights: '苏州河 · 虹口足球场 · 江湾'
  },
  {
    id: 'l4e', line: 3, seg: '环线东段', segEn: 'LOOP EAST',
    title: '世纪大道 → 上海火车站',
    sub: '环线东半圈 · 杨浦滨江 · 宝山路高架共线',
    desc: '4 号线环线的东半圈，从浦东世纪大道出发下穿黄浦江至杨浦滨江，经海伦路出地面坡道爬升至宝山路与上海火车站高架共线段，兼具越江深埋与高架转换特征。',
    tags: ['过江深隧', '出洞爬坡', '环线东段', '高架共线'],
    start: '09:04:00', dwell: 28, highlights: '杨浦滨江 · 宝山路 · 上海站',
    stations: [
      { zh: '世纪大道', en: 'Century Avenue', lat: 31.230768, lon: 121.522863, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['2号线', '6号线', '9号线'], near: '世纪大道枢纽' },
      { zh: '浦东大道', en: 'Pudong Avenue', lat: 31.242366, lon: 121.514923, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '浦东大道' },
      { zh: '杨树浦路', en: 'Yangshupu Road', lat: 31.253981, lon: 121.512823, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '杨浦滨江' },
      { zh: '大连路', en: 'Dalian Road', lat: 31.25997, lon: 121.508686, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['12号线'], near: '大连路隧道' },
      { zh: '临平路', en: 'Linping Road', lat: 31.262867, lon: 121.496248, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: [], near: '瑞虹新城' },
      { zh: '海伦路', en: 'Hailun Road', lat: 31.261261, lon: 121.484207, y: -16.5, elevType: 'underground_deep', topology: 'island', halfPsd: false, tr: ['10号线'], near: '音乐谷' },
      { zh: '宝山路', en: 'Baoshan Road', lat: 31.25345, lon: 121.471767, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['3号线'], near: '虬江路' },
      { zh: '上海火车站', en: 'Shanghai Railway Station', lat: 31.251515, lon: 121.453354, y: 10, elevType: 'elevated', topology: 'island', halfPsd: true, tr: ['1号线', '3号线'], near: '铁路上海站' }
    ]
  },
  {
    id: 'l4full', line: 3, seg: '完整环线', segEn: 'FULL LOOP',
    title: '世纪大道 → 世纪大道',
    sub: '环线一周 · 26 站 · 33.4 km',
    desc: '4 号线是全国少见的全地下环线。从世纪大道出发，沿杨浦滨江北上，绕过上海火车站折向西南，穿过曹杨、中山公园，再沿虹桥路、宜山路南下，经上海体育场转回浦东，最后回到世纪大道。一整圈 26 站，不设终点，回到起点才算跑完。',
    tags: ['完整闭环', '26 站', '全地下', '环线运行'],
    start: '08:40:00', dwell: 28, loop: true, highlights: '杨浦滨江 · 中山公园 · 世博园'
  },
  {
    id: 'l34', line: 4, seg: '共线段', segEn: 'SHARED',
    title: '宝山路 → 虹桥路',
    sub: '3/4 号线共线高架 · 9 站',
    desc: '3 号线与 4 号线在宝山路至虹桥路之间共用同一条高架桥。两线的列车在同一条正线上排队运行，站台上同时挂着两种线路色，是上海地铁最特殊的运营区段。',
    tags: ['两线共线', '全线高架', '苏州河', '共用站台'],
    start: '08:20:00', dwell: 26, highlights: '苏州河湾 · 曹杨 · 中山公园'
  },
  {
    id: 'l11a', line: 5, seg: '嘉定段', segEn: 'JIADING',
    title: '嘉定北 → 徐家汇',
    sub: '高架入城 · 19 站 · 跨嘉定与市区',
    desc: '11 号线北段从嘉定老城出发，一路高架南下，经南翔之后入地经桃浦新村进入市区，穿过隆德路、江苏路、交通大学抵达徐家汇。前半段是郊区高架的长区间，后半段是市区地下的密集停站。',
    tags: ['郊区高架', '长区间', '入地爬坡', '南翔古镇'],
    start: '07:32:00', dwell: 28, highlights: '嘉定老城 · 南翔 · 徐家汇'
  },
  {
    id: 'l11b', line: 5, seg: '嘉定支线', segEn: 'BRANCH',
    title: '嘉定北 → 花桥',
    sub: '支线分岔 · 11 站 · 跨省运营',
    desc: '11 号线支线在嘉定新城分岔，向西经上海赛车场、昌吉东路、上海汽车城，穿过安亭后继续向西，终到花桥。这是国内第一条跨省运营的城市轨道交通线路，也是全线唯一的支线交路。',
    tags: ['支线分岔', '跨省运营', '赛车场', '安亭'],
    start: '06:58:00', dwell: 26,
    stations: [
      { zh: '嘉定北', en: 'North Jiading', lat: 31.393505, lon: 121.232906, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '嘉定老城' },
      { zh: '嘉定西', en: 'West Jiading', lat: 31.379059, lon: 121.223405, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '嘉定西' },
      { zh: '白银路', en: 'Baiyin Road', lat: 31.347333, lon: 121.240914, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '嘉定新城' },
      { zh: '嘉定新城', en: 'Jiading Xincheng', lat: 31.332043, lon: 121.24986, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '嘉定新城' },
      { zh: '上海赛车场', en: 'Shanghai Circuit', lat: 31.333864, lon: 121.22165, y: -2.8, elevType: 'at_grade', topology: 'side', halfPsd: true, tr: [], near: '上海国际赛车场' },
      { zh: '昌吉东路', en: 'Changji East Road', lat: 31.295565, lon: 121.195902, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '昌吉东路' },
      { zh: '上海汽车城', en: 'Shanghai Automobile City', lat: 31.287316, lon: 121.176222, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '上海汽车城' },
      { zh: '安亭', en: 'Anting', lat: 31.290367, lon: 121.157427, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '安亭镇' },
      { zh: '兆丰路', en: 'Zhaofeng Road', lat: 31.290904, lon: 121.145735, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '兆丰路' },
      { zh: '光明路', en: 'Guangming Road', lat: 31.298025, lon: 121.112566, y: 10, elevType: 'elevated', topology: 'side', halfPsd: false, tr: [], near: '光明路' },
      { zh: '花桥', en: 'Huaqiao', lat: 31.3006, lon: 121.099784, y: 10, elevType: 'elevated', topology: 'island', halfPsd: false, tr: [], near: '花桥国际商务城' }
    ],
    highlights: '赛车场 · 汽车城 · 安亭'
  },
  {
    id: 'l16s', line: 6, seg: '南段', segEn: 'SOUTH',
    title: '龙阳路 → 野生动物园',
    sub: '三开门列车 · 第三轨 · 120 km/h',
    desc: '16 号线是上海地铁里最特别的一条：A 型车每节车厢只有三对车门，采用第三轨受流，最高运行速度 120 km/h。这条交路从龙阳路出发，沿浦东腹地向南，穿过罗山路、周浦东、航头东与新场古镇，终到野生动物园，站间距普遍在 3 公里以上。',
    tags: ['三开门', '第三轨', '120 km/h', '长站距'],
    start: '07:10:00', dwell: 26, highlights: '罗山路 · 周浦东 · 新场古镇'
  },
  {
    id: 'l16e', line: 6, seg: '大站车', segEn: 'EXPRESS',
    title: '龙阳路 → 野生动物园',
    sub: '跳停快车 · 6 站 · 120 km/h',
    desc: '16 号线大站车在龙阳路至野生动物园之间跳停鹤沙航城、航头东，只停靠华夏中路、罗山路、周浦东、新场等主要车站。列车与普通车共用同一条正线，最高运行速度 120 km/h；由于当前线路为单线几何，快车只做跳停运行，不模拟越行。',
    tags: ['大站车', '跳停', '120 km/h', '长站距'],
    start: '07:00:00', dwell: 26, highlights: '华夏中路 · 罗山路 · 新场',
    stopPlan: [0, 1, 2, 3, 6, 7]
  }
];

/* 沿线地标（用于生成城市天际线） */
const LANDMARKS = [
  { id: 'pearl', zh: '东方明珠', lat: 31.23967, lon: 121.49976, h: 468, kind: 'pearl' },
  { id: 'shanghai', zh: '上海中心', lat: 31.23365, lon: 121.50551, h: 632, kind: 'twist' },
  { id: 'swfc', zh: '环球金融中心', lat: 31.23526, lon: 121.50732, h: 492, kind: 'swfc' },
  { id: 'jinmao', zh: '金茂大厦', lat: 31.23673, lon: 121.50531, h: 421, kind: 'jinmao' },
  { id: 'bund', zh: '外滩', lat: 31.24010, lon: 121.49020, h: 40, kind: 'bund' },
  { id: 'stadium', zh: '虹口足球场', lat: 31.27055, lon: 121.47812, h: 45, kind: 'stadium' },
  { id: 'museum', zh: '上海科技馆', lat: 31.21950, lon: 121.54190, h: 32, kind: 'museum' },
  /* ---- P5-3 新增 7 个：把「一眼认出是上海」的锚点补全 ---- */
  { id: 'jingan', zh: '静安寺', lat: 31.22370, lon: 121.44530, h: 46, kind: 'temple' },
  { id: 'longhua', zh: '龙华塔', lat: 31.18170, lon: 121.45220, h: 41, kind: 'pagoda' },
  { id: 'xujiahui_church', zh: '徐家汇天主教堂', lat: 31.19300, lon: 121.43850, h: 50, kind: 'church' },
  { id: 'sports_center', zh: '东方体育中心', lat: 31.15260, lon: 121.47900, h: 58, kind: 'shells' },
  { id: 'south_station', zh: '上海南站', lat: 31.15450, lon: 121.42900, h: 47, kind: 'dome_station' },
  { id: 'wujiaochang', zh: '五角场彩蛋', lat: 31.30060, lon: 121.51460, h: 32, kind: 'egg' },
  { id: 'expo_axis', zh: '世博轴阳光谷', lat: 31.18770, lon: 121.49000, h: 41, kind: 'funnel' },
  /* ---- 浦江四桥：沿黄浦江跨江地标（双塔斜拉 + 卢浦钢拱） ---- */
  { id: 'yangpu_bridge', zh: '杨浦大桥', lat: 31.26020, lon: 121.54080, h: 208, kind: 'bridge_cable', span: 602 },
  { id: 'nanpu_bridge', zh: '南浦大桥', lat: 31.21340, lon: 121.49980, h: 154, kind: 'bridge_cable', span: 423 },
  { id: 'lupu_bridge', zh: '卢浦大桥', lat: 31.19040, lon: 121.48020, h: 100, kind: 'bridge_arch', span: 550 },
  { id: 'xupu_bridge', zh: '徐浦大桥', lat: 31.13250, lon: 121.46950, h: 172, kind: 'bridge_cable', span: 590 }
];

/* 黄浦江中心线（纬度, 经度） */
const RIVER_PATH = [
  [31.310, 121.501], [31.285, 121.499], [31.262, 121.496], [31.245, 121.4935],
  [31.230, 121.4918], [31.212, 121.4965], [31.196, 121.5035], [31.175, 121.5095],
  [31.150, 121.5155], [31.120, 121.5225]
];
const RIVER_WIDTH = 430;

/* 参考运行时分：与物理模型一致的牵引-制动曲线 */
const VMAX = 80;            // km/h
const ACC_MAX = 1.45;       // m/s^2 牵引（玩家手感偏强）
const POWER_V = 18.0;       // m/s 恒功率转折点（约 65 km/h）
const BRK_SRV = 1.0;        // m/s^2 常用制动
const BRK_EMG = 1.35;       // m/s^2 紧急制动
const JERK_LIMIT = 0.75;    // m/s^3 参考值
const CAR_LEN = 22.8;       // A 型车车长
const CAR_W = 3.0;          // 车宽
const CAR_GAP = 0.35;       // 车钩间隙
const CAR_PITCH = CAR_LEN + CAR_GAP;
const PLATFORM_HALF = 70;   // 站台半长，停车标位于 +70

/* ---------------- 多质点车钩动力学参数 ----------------
   每节车独立质量，车钩用「弹簧 + 阻尼 + 自由间隙」建模。
   直接产物：起动时后车滞后、制动时后车顶上来、坡道上车钩受力不均、
   停车时有真实的纵向冲动，而不是原来那条假的正弦 carLag。 */
const BODY = {
  n: 6,                     // 编组辆数
  mass: 38000,              // 单节车质量 kg（满载 A 型车量级）
  k: 1.5e6,                 // 车钩刚度 N/m（固有频率约 1.4 Hz）
  c: 1.2e5,                 // 车钩阻尼 N·s/m（约 0.35 临界阻尼）
  slack: 0.03,              // 车钩自由间隙 m（单侧），6 辆共约 0.15 m
  /* 间隙内的缓冲器阻尼：间隙内弹簧不起作用，但油压缓冲器仍有阻力，
     否则车辆会在间隙里无限自由蠕滑，停车后编组长度慢慢漂移 */
  cSlack: 4.5e4,            // N·s/m
  /* 动拖比 4 动 2 拖（平均为 1）：动车出力，拖车被拖动 → 产生真实车钩力 */
  motor: [1.5, 1.5, 0, 0, 1.5, 1.5],
  brakeBias: 0.06           // 前端制动力略高 → 制动时车钩受压、后车顶上来
};

/* ---------------- 六大制式车辆工程参数谱系 ---------------- */
const CONSIST_FAMILIES = {
  'Metro-8A': {
    label: 'A型 8节编组', stockType: 'A型车  定员 310',
    cars: 8, carLen: 22.8, carW: 3.0, carGap: 0.35, doors: 4, noseStyle: 'round_modern',
    tarePerCarKg: 36500, aw2PaxPerCar: 310, motorPattern: [0, 1, 1, 1, 1, 1, 1, 0],
    accMax: 0.90, v1: 9.8, v2: 18.0, brkSrv: 1.05, brkEmg: 1.35, vmax: 80,
    muDry: 0.33, blockage: 1.48, davisA: 0.015, davisB: 0.00038, davisC: 0.000058
  },
  'Metro-6A': {
    label: 'A型 6节编组', stockType: 'A型车  定员 310',
    cars: 6, carLen: 22.8, carW: 3.0, carGap: 0.35, doors: 4, noseStyle: 'round_modern',
    tarePerCarKg: 36500, aw2PaxPerCar: 310, motorPattern: [0, 1, 1, 1, 1, 0],
    accMax: 0.95, v1: 10.2, v2: 18.0, brkSrv: 1.10, brkEmg: 1.35, vmax: 80,
    muDry: 0.33, blockage: 1.48, davisA: 0.016, davisB: 0.00040, davisC: 0.000062
  },
  'Metro-C': {
    label: 'C型 窄体编组', stockType: 'C型车  定员 240',
    cars: 6, carLen: 19.4, carW: 2.6, carGap: 0.35, doors: 4, noseStyle: 'alstom_arc',
    tarePerCarKg: 31500, aw2PaxPerCar: 240, motorPattern: [0, 1, 1, 1, 1, 0],
    accMax: 0.98, v1: 10.0, v2: 17.5, brkSrv: 1.10, brkEmg: 1.35, vmax: 80,
    muDry: 0.33, blockage: 1.32, davisA: 0.017, davisB: 0.00042, davisC: 0.000066
  },
  'Express-16A': {
    label: '16号线 16A02 三开门市域A', stockType: '16A02  定员 260',
    cars: 6, carLen: 24, carW: 2.5125, carGap: 0.35, doors: 3, thirdRail: true, noseStyle: 'bombardier_streamline',
    tarePerCarKg: 38000, aw2PaxPerCar: 260, motorPattern: [0, 1, 1, 1, 1, 0],
    accMax: 0.98, v1: 13.5, v2: 24.5, brkSrv: 1.05, brkEmg: 1.35, vmax: 120,
    muDry: 0.33, blockage: 1.45, davisA: 0.014, davisB: 0.00032, davisC: 0.000046
  },
  'APM-Rubber': {
    label: '胶轮 APM 自动捷运', stockType: '浦江 APM',
    cars: 4, carLen: 12.6, carW: 2.5, carGap: 0.32, doors: 2, thirdRail: true, goa4: true, apm: true, noseStyle: 'apm_glass',
    tarePerCarKg: 19500, aw2PaxPerCar: 120, motorPattern: [1, 1, 1, 1],
    accMax: 1.25, v1: 8.8, v2: 15.5, brkSrv: 1.30, brkEmg: 1.55, vmax: 80,
    muDry: 0.65, blockage: 1.22, davisA: 0.024, davisB: 0.00055, davisC: 0.000072
  },
  'Suburban-CRHC': {
    label: 'CRHC 市域动车', stockType: '市域动车',
    cars: 4, carLen: 24.5, carW: 3.3, carGap: 0.40, doors: 3, noseStyle: 'bullet_crhc',
    tarePerCarKg: 48000, aw2PaxPerCar: 220, motorPattern: [0, 1, 1, 0],
    accMax: 0.78, v1: 18.0, v2: 33.0, brkSrv: 1.00, brkEmg: 1.30, vmax: 160,
    muDry: 0.32, blockage: 1.60, davisA: 0.011, davisB: 0.00024, davisC: 0.000032
  },
  'Maglev': {
    label: '常导高速磁浮', stockType: '高速磁浮',
    cars: 3, carLen: 24.7, carW: 3.7, carGap: 0.35, doors: 2, maglev: true, goa4: true, noseStyle: 'bullet_crhc',
    tarePerCarKg: 54000, aw2PaxPerCar: 180, motorPattern: [1, 0, 1],
    accMax: 1.28, v1: 42.0, v2: 95.0, brkSrv: 1.15, brkEmg: 1.50, vmax: 431,
    muDry: 0.90, blockage: 1.55, davisA: 0.008, davisB: 0.00018, davisC: 0.000024
  }
};

function lineConsistSpec(l) {
  const familyKey = (l && l.consistFamily) || (l && l.apm ? 'APM-Rubber' : l && l.maglev ? 'Maglev' : 'Metro-6A');
  const fam = CONSIST_FAMILIES[familyKey] || CONSIST_FAMILIES['Metro-6A'];
  const cars = Math.max(1, (l && (l.cars || l.nominalCars)) || fam.cars);
  const carLen = (l && l.carLen) || fam.carLen;
  const carW = (l && l.carW) || fam.carW;
  const carGap = (l && l.carGap) || fam.carGap;
  const pitch = carLen + carGap;
  const len = +(cars * carLen + (cars - 1) * carGap).toFixed(2);
  const platHalf = Math.max(70, Math.ceil((len + 6) / 2));
  const doors = (l && l.doors) || fam.doors;
  const noseStyle = (l && l.noseStyle) || fam.noseStyle;
  const goa4 = (l && l.goa4 != null) ? !!l.goa4 : !!fam.goa4;
  const apm = (l && l.apm != null) ? !!l.apm : !!fam.apm;
  const maglev = (l && l.maglev != null) ? !!l.maglev : !!fam.maglev;
  const thirdRail = (l && l.thirdRail != null) ? !!l.thirdRail : !!fam.thirdRail;
  const vmax = (l && l.vmax) || fam.vmax;
  const tareKg = cars * fam.tarePerCarKg;
  const aw2MassKg = tareKg + cars * fam.aw2PaxPerCar * 62;
  const pat = fam.motorPattern || [0, 1, 1, 1, 1, 0];
  const activeMask = [];
  for (let i = 0; i < cars; i++) {
    if (cars === 1) activeMask.push(1);
    else if (cars <= 4 && fam.motorPattern.length === cars) activeMask.push(pat[i]);
    else activeMask.push((i === 0 || i === cars - 1) ? pat[0] : (pat[Math.min(i, pat.length - 2)] ?? 1));
  }
  const motorCars = Math.max(1, activeMask.reduce((s, x) => s + (x > 0 ? 1 : 0), 0));
  const motorRatio = motorCars / cars;
  const motorWeights = activeMask.map(x => x > 0 ? +(cars / motorCars).toFixed(4) : 0);
  return {
    family: familyKey,
    label: fam.label,
    stockType: fam.stockType,
    cars,
    carLen,
    carW,
    carGap,
    pitch,
    len,
    platHalf,
    doors,
    noseStyle,
    goa4,
    apm,
    maglev,
    thirdRail,
    vmax,
    tarePerCarKg: fam.tarePerCarKg,
    tareKg,
    aw2MassKg,
    motorRatio,
    bodyCfg: {
      n: cars,
      mass: fam.tarePerCarKg,
      k: BODY.k,
      c: BODY.c,
      slack: BODY.slack,
      cSlack: BODY.cSlack,
      motor: motorWeights,
      brakeBias: BODY.brakeBias,
      pitch
    },
    dynCfg: {
      ACC_MAX: fam.accMax,
      POWER_V: fam.v1,
      V1: fam.v1,
      V2: fam.v2,
      BRK_SRV: fam.brkSrv,
      BRK_EMG: fam.brkEmg,
      VMAX: vmax,
      TARE_MASS: tareKg,
      AW2_MASS: aw2MassKg,
      MASS: tareKg + Math.round(cars * fam.aw2PaxPerCar * 0.45) * 62,
      MOTOR_RATIO: motorRatio,
      MU_DRY: fam.muDry,
      BLOCKAGE: fam.blockage,
      DAVIS_A: fam.davisA,
      DAVIS_B: fam.davisB,
      DAVIS_C: fam.davisC
    }
  };
}

function estimateRunTime(dist, vmaxKmh = VMAX, lineObj = null) {
  const sp = lineObj ? lineConsistSpec(lineObj).dynCfg : { ACC_MAX: 0.95, BRK_SRV: 1.05 };
  const acc = sp.ACC_MAX || ACC_MAX, brk = sp.BRK_SRV || BRK_SRV;
  const v = vmaxKmh * KMH;
  const da = v * v / (2 * acc), db = v * v / (2 * brk);
  if (da + db < dist) return v / acc + v / brk + (dist - da - db) / v;
  const vp = Math.sqrt(2 * dist * acc * brk / (acc + brk));
  return vp / acc + vp / brk;
}

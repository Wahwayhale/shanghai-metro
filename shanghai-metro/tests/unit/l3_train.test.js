/* ------------------------------------------------------------------
   3 号线列车数据（parts/51_l3_data.js + parts/51_l3.js）结构单测
   覆盖：车头/中间车/尾车数据、整体尺寸、4 门/侧 × 2 叶、贴图内联、绕向与法线一致性
   ------------------------------------------------------------------ */
const path = require('path');
const fs = require('fs');

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) { if (cond) pass++; else { fail++; failed.push({ name, detail }); } }

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'parts', '51_l3_data.js'), 'utf8');
const D = new Function('return ' + src.slice(src.indexOf('const L3_DATA = ') + 'const L3_DATA = '.length).trim().replace(/;$/, ''))();

ok('数据含 3 种车（freight/freibox/freiflat）', D.cars.length === 3 && D.cars.map(c => c.key).join(',') === 'freight,freibox, freiflat'.replace(' ', ''),
  D.cars.map(c => c.key));

const head = D.cars[0], mid = D.cars[1], flat = D.cars[2];

function bbox(car) {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const m of car.meshes) for (let i = 0; i < m.v.length; i += 3) {
    for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.v[i + k]); mx[k] = Math.max(mx[k], m.v[i + k]); }
  }
  return { mn, mx };
}
const bh = bbox(head);
ok('头车包围盒 ≈ 宽 3.0 / 高 4.1 / 长 22.8',
  Math.abs(bh.mx[0] - bh.mn[0] - 3.36) < 0.3 && Math.abs(bh.mx[2] - bh.mn[2] - 22.8) < 0.6 && bh.mx[1] > 3.5 && bh.mn[1] > -0.6,
  { w: +(bh.mx[0] - bh.mn[0]).toFixed(2), h: +(bh.mx[1] - bh.mn[1]).toFixed(2), l: +(bh.mx[2] - bh.mn[2]).toFixed(2), y0: +bh.mn[1].toFixed(2) });

function doors(car) {
  const out = new Map();
  for (const m of car.meshes) {
    if (!m.door) continue;
    const k = m.door.side + '|' + m.door.zc.toFixed(2);
    out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}
const dh = doors(head), dm = doors(mid);
ok('头车每侧 4 道门（左右共 8 道）', [...new Set([...dh.keys()].map(k => k.split('|')[0]))].length === 2 && dh.size === 8, [...dh.keys()]);
ok('中间车每侧 4 道门（左右共 8 道）', dm.size === 8, [...dm.keys()]);
const zs = [...new Set([...dh.keys()].map(k => +k.split('|')[1]))].sort((a, b) => a - b);
ok('门中心对称且间距 ≈5.2 m（对齐 doorOffsetsOf 4 门）',
  zs.length === 4 && Math.abs((zs[0] + zs[3]) / 2) < 0.1 &&
  Math.abs(zs[1] - zs[0] - 5.18) < 0.3 && Math.abs(zs[3] - zs[0] - 15.5) < 0.5,
  zs);

const texNames = Object.keys(D.tex);
ok('内联贴图 ≥ 20 张且含车身关键贴图', texNames.length >= 20 && texNames.includes('81-717') && texNames.includes('marsh'),
  texNames.length);
ok('贴图为 PNG base64 内联', texNames.every(n => typeof D.tex[n] === 'string' && D.tex[n].startsWith('iVBOR')));

/* 绕向与顶点法线一致性（>90% 应同向，剩下的是双面/薄片件） */
function windAgree(car) {
  let agree = 0, dis = 0;
  for (const m of car.meshes) {
    if (!m.n || m.n.length !== m.v.length) continue;
    for (let t = 0; t < m.f.length; t += 3) {
      const a = m.f[t] * 3, b = m.f[t + 1] * 3, d = m.f[t + 2] * 3;
      const e1 = [m.v[b] - m.v[a], m.v[b + 1] - m.v[a + 1], m.v[b + 2] - m.v[a + 2]];
      const e2 = [m.v[d] - m.v[a], m.v[d + 1] - m.v[a + 1], m.v[d + 2] - m.v[a + 2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const len = Math.hypot(cr[0], cr[1], cr[2]);
      if (len < 1e-9) continue;
      const n = [m.n[a] + m.n[b] + m.n[d], m.n[a + 1] + m.n[b + 1] + m.n[d + 1], m.n[a + 2] + m.n[b + 2] + m.n[d + 2]];
      if ((cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2]) / len > 0) agree++; else dis++;
    }
  }
  return agree / Math.max(1, agree + dis);
}
ok('车壳三角绕向与法线同向率 > 0.9', windAgree(head) > 0.9 && windAgree(mid) > 0.9, { head: +windAgree(head).toFixed(3), mid: +windAgree(mid).toFixed(3) });

ok('三角总量控制在 6 万以内（浏览器可承受）', head.meshes.reduce((a, m) => a + m.f.length / 3, 0) + mid.meshes.reduce((a, m) => a + m.f.length / 3, 0) < 60000,
  { head: head.meshes.reduce((a, m) => a + m.f.length / 3, 0), mid: mid.meshes.reduce((a, m) => a + m.f.length / 3, 0) });

/* 黑屏防复发：非贴图材质必须有有限颜色（NaN 颜色会让材质渲染成纯黑） */
let nanCol = 0;
for (const c of D.cars) for (const m of c.meshes) if (!m.tex && (!m.col || m.col.some(x => !Number.isFinite(x)))) nanCol++;
ok('非贴图材质颜色全部有限（无 NaN → 不会整片黑）', nanCol === 0, nanCol);

const rt = fs.readFileSync(path.join(root, 'parts', '51_l3.js'), 'utf8');
ok('运行时提供 l3BuildCar / l3UpdateDoors / l3Tex', /function l3BuildCar/.test(rt) && /function l3UpdateDoors/.test(rt) && /function l3Tex/.test(rt));
ok('运行时不再叠加项目通用内饰（注释与实现一致）', !/buildInterior\(/.test(rt));
/* 黑屏防复发：内饰自发光 + 车内点光 + 双面渲染（模型外壳单面时从车内看是透的/黑的） */
ok('内饰材质带自发光且车内有补光', /emissiveIntensity/.test(rt) && /PointLight/.test(rt) && /THREE\.DoubleSide/.test(rt));

ok('每辆车显式排除 GTA 远景替身，防止与精细车壳共面', D.cars.every(c => c.excludedLods && c.excludedLods.length === 2 && c.excludedLods.every(f => /^chassis_vlo#m[01]$/.test(f))));
ok('RwRGBA 小端颜色未颠倒红蓝（扶手保留橙色）', head.meshes.some(m => !m.tex && m.col.join(',') === '255,125,0'));

/* 使用真实 Three.js 执行装配，不能用源码里存在某个单词代替材质验证。 */
const vm = require('vm');
const THREE = require(path.join(root, 'node_modules', 'three', 'build', 'three.cjs'));
const runtime = { THREE, L3_DATA: D, Image: class {} };
vm.createContext(runtime);
vm.runInContext(rt + '\nthis.l3Runtime = { L3, l3Mat, l3CarGeos, l3BuildCar, l3UpdateDoors, l3AddInteriorLights, l3RepairNormals };', runtime);
const api = runtime.l3Runtime;
const headGeos = api.l3CarGeos(0, false);
ok('隐藏通用司机室后仍保留模型司机台贴图', headGeos.shells.some(s => s.mat.map === api.L3.tex['81-717']));
const headShell = new THREE.Group();
headGeos.shells.forEach(s => headShell.add(new THREE.Mesh(s.geo, s.mat)));
headShell.updateMatrixWorld(true);
for (const side of [-1, 1]) {
  const rc = new THREE.Raycaster(new THREE.Vector3(side * 4, 2.7, -6), new THREE.Vector3(-side, 0, 0));
  const hit = rc.intersectObjects(headShell.children)[0];
  ok('侧窗前无远景不透明车壳遮挡 side=' + side, hit && hit.object.material.transparent, hit && hit.distance);
}
const sourceColors = new Set(head.meshes.filter(m => !m.tex && m.alpha == null && !m.door && !m.cab).map(m => m.col.join(',')));
const builtColors = new Set(headGeos.shells.filter(s => !s.mat.map && !s.mat.transparent).map(s => {
  const c = s.mat.color.clone().convertLinearToSRGB();
  return [c.r, c.g, c.b].map(v => Math.round(v * 255)).join(',');
}));
ok('合并后的纯色材质保留源 RGB，不能退化成统一灰白', [...sourceColors].every(c => builtColors.has(c)), [...builtColors]);
const seatMat = api.l3Mat(null, [153, 67, 51], null, true);
const seatColor = new THREE.Color(0x994333);
ok('纯色材质与 sRGB 贴图使用一致色彩空间', seatMat.color.equals(seatColor), seatMat.color);
ok('内饰自发光沿用实际颜色', seatMat.emissive.equals(seatColor));
const cutout = api.l3Mat('invalid', null, null, false);
ok('贴图 alpha 独立于材质 opacity 执行裁切', cutout.alphaTest === 0.45 && !cutout.transparent && cutout.depthWrite);
const glass = api.l3Mat(null, [51, 51, 51], 150 / 255, false);
ok('玻璃保留深色及透明度且不写深度', glass.color.equals(new THREE.Color(0x333333)) && glass.transparent && glass.opacity === 150 / 255 && !glass.depthWrite);
for (const ci of [0, 1]) {
  const geos = api.l3CarGeos(ci, false);
  ok('运行时车壳/门叶无零或非有限法线 car=' + ci, geos.shells.concat(geos.leaves).every(s => {
    const n = s.geo.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      const length = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
      if (!Number.isFinite(length) || length < 1e-6) return false;
    }
    return true;
  }));
  ok('车体与门叶属性长度匹配 car=' + ci, geos.shells.concat(geos.leaves).every(s => {
    const a = s.geo.attributes;
    return a.normal.count === a.position.count && (!a.uv || a.uv.count === a.position.count);
  }));
}

const tailGeos = api.l3CarGeos(0, true);
ok('镜像尾车也修复异常法线且复用已修复缓存', tailGeos === api.l3CarGeos(0, true) && tailGeos.shells.concat(tailGeos.leaves).every(s => {
  const n = s.geo.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const length = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
    if (!Number.isFinite(length) || length < 1e-6) return false;
  }
  return true;
}));
const repairGeo = new THREE.BufferGeometry();
repairGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 2, 2], 3));
repairGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 0, 0.25, 0.5, 0.75, NaN, Infinity, 0, 0, 0, 0], 3));
repairGeo.setIndex([0, 1, 2]);
const originalNormal = repairGeo.attributes.normal;
api.l3RepairNormals(repairGeo);
ok('有效面零/非有限法线恢复几何方向', originalNormal.getZ(0) === 1 && originalNormal.getZ(2) === 1);
ok('保留原有效平滑法线与属性身份', repairGeo.attributes.normal === originalNormal && originalNormal.getX(1) === 0.25 && originalNormal.getY(1) === 0.5 && originalNormal.getZ(1) === 0.75);
ok('孤立或退化顶点使用有限单位兜底', originalNormal.getX(3) === 0 && originalNormal.getY(3) === 1 && originalNormal.getZ(3) === 0);
const repairedVersion = originalNormal.version;
api.l3RepairNormals(repairGeo);
ok('重复修补不再改写正常法线', originalNormal.version === repairedVersion);
repairGeo.deleteAttribute('normal');
api.l3RepairNormals(repairGeo);
ok('缺失法线时也能计算有效面并保护孤立顶点', repairGeo.attributes.normal.getZ(0) === 1 && repairGeo.attributes.normal.getY(3) === 1);
repairGeo.dispose();

const liteCar = new THREE.Group();
const liteBuild = api.l3BuildCar(liteCar, 0, 6, false);
const pointLightCount = g => { let n = 0; g.traverse(o => { if (o.isPointLight) n++; }); return n; };
ok('轻量 AI 车不向全场景注入点光', pointLightCount(liteCar) === 0);
api.l3AddInteriorLights(liteCar, true);
api.l3AddInteriorLights(liteCar, true);
ok('上车补光只安装一次（头车 3 灯）', pointLightCount(liteCar) === 3);
api.l3UpdateDoors(liteBuild.l3, 1, 1);
ok('开门只移动站台侧，另侧保持关闭', liteBuild.leaves.every(l => l.side === 1 ? Math.abs(l.mesh.position.z) === api.L3.DOOR_SLIDE : l.mesh.position.z === 0));
api.l3UpdateDoors(liteBuild.l3, 0, -1);
ok('关门后全部门叶复位', liteBuild.leaves.every(l => l.mesh.position.x === 0 && l.mesh.position.z === 0));

if (fail) { console.log(JSON.stringify({ passed: false, pass, fail, failed }, null, 1)); process.exit(1); }
console.log(JSON.stringify({ passed: true, pass, fail }));

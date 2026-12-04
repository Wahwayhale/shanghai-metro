/* ================================================================
   共享造型几何：圆角盒 / 圆柱 / 弧面玻璃 / 拱券门套 / 拱顶 / 圆环
   所有函数按尺寸缓存并返回共享几何，调用方不得修改其顶点；
   参数非法（非有限数）时回退为对应基础几何，不抛错。
   ================================================================ */
const SHAPE_CACHE = new Map();

function shapeCached(key, make) {
  let geo = SHAPE_CACHE.get(key);
  if (!geo) {
    geo = make();
    SHAPE_CACHE.set(key, geo);
  }
  return geo;
}
const shapeNum = v => typeof v === 'number' && Number.isFinite(v);
const shapePos = (v, dflt) => (shapeNum(v) && v > 0 ? v : dflt);
const shapeInt = (v, dflt, min) => (shapeNum(v) ? Math.max(min, Math.floor(v)) : dflt);

/* 圆角盒：r 自动夹紧到最小边一半以内，避免 RoundedBoxGeometry 退化；
   移动端收敛至 1 段倒角（108 三角 vs 2 段 300 / 3 段 588），大幅削减站内/车体几何峰值 */
function RBOX(w, h, d, r = 0.05, seg = 2) {
  const mobileCap = (typeof IS_MOBILE_GPU !== 'undefined' && IS_MOBILE_GPU) ? 1 : 99;
  const ss = Math.min(shapeInt(seg, 2, 1), mobileCap);
  const isFlat = shapeNum(r) && r <= 1e-4;
  return shapeCached(isFlat ? `BOX|${w}|${h}|${d}` : `RBOX|${w}|${h}|${d}|${r}|${ss}`, () => {
    if (![w, h, d].every(shapeNum) || w <= 0 || h <= 0 || d <= 0) {
      return new THREE.BoxGeometry(shapePos(w, 1), shapePos(h, 1), shapePos(d, 1));
    }
    if (isFlat) return new THREE.BoxGeometry(w, h, d);
    const rr = shapeNum(r) ? Math.max(0, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)) : 0.05;
    return new RoundedBoxGeometry(w, h, d, ss, rr);
  });
}

/* 圆柱（等半径）：井道立柱 / 环形吊顶 / 站台柱 */
function CYL(r, h, seg = 24, openEnded = false) {
  return shapeCached(`CYL|${r}|${h}|${seg}|${openEnded}`, () =>
    new THREE.CylinderGeometry(shapePos(r, 0.5), shapePos(r, 0.5), shapePos(h, 1), shapeInt(seg, 24, 3), 1, !!openEnded));
}

/* 开口弧面：圆形观光井道玻璃幕墙（默认整圈） */
function ARC_GLASS(r, h, start = 0, len = Math.PI * 2, seg = 32) {
  return shapeCached(`ARC|${r}|${h}|${start}|${len}|${seg}`, () =>
    new THREE.CylinderGeometry(
      shapePos(r, 0.5), shapePos(r, 0.5), shapePos(h, 1), shapeInt(seg, 32, 3), 1, true,
      shapeNum(start) ? start : 0, shapeNum(len) && len > 0 ? len : Math.PI * 2));
}

/* 拱券轮廓：直壁高 h，半宽 hw，半椭圆拱高 rise，底边 y=0 */
function archOutline(path, hw, h, rise) {
  path.moveTo(-hw, 0);
  path.lineTo(-hw, h);
  path.absellipse(0, h, hw, rise, Math.PI, 0, true);
  path.lineTo(hw, 0);
  path.closePath();
}

/* 拱形门套：外拱减内拱的环状截面，XY 平面、厚度沿 Z（居中），
   底边中点为原点；w/h 为门洞净宽与起拱高度，band 为门套厚度。 */
function ARCH_FRAME(w, h, d, rise = 0.8, band = 0.18) {
  return shapeCached(`ARCH|${w}|${h}|${d}|${rise}|${band}`, () => {
    if (![w, h, d].every(shapeNum) || w <= 0 || h <= 0 || d <= 0) {
      return new THREE.BoxGeometry(shapePos(w, 1), shapePos(h, 1), shapePos(d, 1));
    }
    const rr = shapePos(rise, 0.8), bb = shapePos(band, 0.18);
    const shape = new THREE.Shape();
    archOutline(shape, w / 2 + bb, h, rr + bb);
    const hole = new THREE.Path();
    archOutline(hole, w / 2, h, rr);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, -d / 2);
    return geo;
  });
}

/* 拱顶内表面：半椭圆柱面，底边沿 X 展开（宽 w）、长度沿 Z（len），
   拱顶朝 +Y，底缘 y=0，开口朝下（双面由材质决定），附带柱面 UV 以便贴图/法线平滑平铺。 */
function VAULT(w, len, rise = 0.8, seg = 20) {
  return shapeCached(`VAULT|${w}|${len}|${rise}|${seg}`, () => {
    if (![w, len].every(shapeNum) || w <= 0 || len <= 0) {
      return new THREE.BoxGeometry(shapePos(w, 1), shapePos(rise, 0.8), shapePos(len, 1));
    }
    const rr = shapePos(rise, 0.8);
    const n = shapeInt(seg, 20, 4);
    const pos = [], uv = [], idx = [];
    const uSpan = Math.max(1, w / 3.2), vSpan = Math.max(1, len / 3.2);
    for (let j = 0; j <= 1; j++) {
      const z = (j - 0.5) * len;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI;
        pos.push(Math.cos(a) * w / 2, Math.sin(a) * rr, z);
        uv.push((i / n) * uSpan, j * vSpan);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = i, b = i + 1, c = n + 1 + i, d = n + 2 + i;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  });
}

/* 圆环：环形钢梁 / 环形灯带（XY 平面，需水平时由调用方旋转） */
function TORUS(r, tube, seg = 32, tubeSeg = 8) {
  return shapeCached(`TORUS|${r}|${tube}|${seg}|${tubeSeg}`, () =>
    new THREE.TorusGeometry(shapePos(r, 0.5), shapePos(tube, 0.05), shapeInt(tubeSeg, 8, 3), shapeInt(seg, 32, 3)));
}

/* 胶囊体：用于圆润乘客四肢、圆柱形拉手及端头回转 */
function CAPSULE(r = 0.08, len = 0.4, capSeg = 3, radSeg = 8) {
  return shapeCached(`CAP|${r}|${len}|${capSeg}|${radSeg}`, () =>
    new THREE.CapsuleGeometry(shapePos(r, 0.08), shapePos(len, 0.4), shapeInt(capSeg, 3, 1), shapeInt(radSeg, 8, 4)));
}

/* 半圆柱拱帽：用于自动扶梯鹅颈端头与圆形罩帽（默认轴沿 Y，半径 r，厚 thick） */
function HALF_CYL(r = 0.44, thick = 0.12, seg = 16) {
  return shapeCached(`HCYL|${r}|${thick}|${seg}`, () =>
    new THREE.CylinderGeometry(shapePos(r, 0.44), shapePos(r, 0.44), shapePos(thick, 0.12), shapeInt(seg, 16, 6), 1, false, 0, Math.PI));
}

/* 拱形桁架肋：空心半椭圆拱肋（XY 平面，净跨 w，起拱于 y=0，拱高 rise，厚 thick，沿 Z 居中 depth） */
function VAULT_RIB(w, rise = 0.8, depth = 0.12, thick = 0.14, seg = 20) {
  return shapeCached(`VRIB|${w}|${rise}|${depth}|${thick}|${seg}`, () => {
    if (![w, depth].every(shapeNum) || w <= 0 || depth <= 0) {
      return new THREE.BoxGeometry(shapePos(w, 1), shapePos(thick, 0.14), shapePos(depth, 0.12));
    }
    const rr = shapePos(rise, 0.8), tt = shapePos(thick, 0.14), n = shapeInt(seg, 20, 6);
    const hw = w / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw - tt, 0);
    shape.absellipse(0, 0, hw + tt, rr + tt, Math.PI, 0, true);
    shape.lineTo(hw, 0);
    shape.absellipse(0, 0, hw, rr, 0, Math.PI, false);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: n });
    geo.translate(0, 0, -depth / 2);
    return geo;
  });
}
/* RTM v1.51: original OBJ shells, interiors, PNG atlases and bound door parts.
   Simulation/model identifiers stay unchanged; the optional rtmStock=false
   override retains each previous visual implementation for diagnostics. */
const RTM_SHANGHAI = { geometries: new Map(), textures: new Map(), materials: new Map(), alphaMasks: new Map(), pendingAlpha: new Map() };
function rtmShanghaiProfile(line) {
  if (!line || line.rtmStock === false) return null;
  if (typeof RTM_SHANGHAI_DATA === 'undefined' || !RTM_SHANGHAI_DATA || !RTM_SHANGHAI_DATA.profiles) return null;
  const key = line.lineNo != null ? 'L' + line.lineNo : line.id;
  return RTM_SHANGHAI_DATA.profiles[key] || null;
}
function rtmShanghaiUnpack(encoded, byteLength) {
  const text = atob(encoded), input = new Uint8Array(text.length);
  for (let k=0;k<text.length;k++) input[k]=text.charCodeAt(k);
  const decoded = RTM_SHANGHAI_INFLATE(input);
  if(decoded.length!==byteLength)throw new Error('RTM block size mismatch');
  return decoded;
}

function rtmShanghaiGeometry(key) {
  if(RTM_SHANGHAI.geometries.has(key))return RTM_SHANGHAI.geometries.get(key);
  const d=RTM_SHANGHAI_DATA.geometries[key];
  if(!d)throw new Error('Missing RTM mesh: '+key);
  const bytes=rtmShanghaiUnpack(d.packed,d.byteLength), view=new DataView(bytes.buffer);
  let offset=0;
  const read=(stride,scale)=>{const a=new Float32Array(d.vertices*stride);for(let axis=0;axis<stride;axis++){let previous=0;for(let vertex=0;vertex<d.vertices;vertex++){previous=(previous+view.getUint16(offset,true))<<16>>16;offset+=2;a[vertex*stride+axis]=previous/scale;}}return a;};
  const position=read(3,2000), normal=read(3,32767), uv=read(2,8192);
  const index=d.indexBytes===2?new Uint16Array(d.triangles*3):new Uint32Array(d.triangles*3);
  let previousIndex=0;
  for(let k=0;k<index.length;k++){const delta=d.indexBytes===2?view.getUint16(offset,true):view.getUint32(offset,true);previousIndex=d.indexBytes===2?(previousIndex+delta)&65535:(previousIndex+delta)>>>0;index[k]=previousIndex;offset+=d.indexBytes;}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(position,3));geo.setAttribute('normal',new THREE.BufferAttribute(normal,3));geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));geo.setIndex(new THREE.BufferAttribute(index,1));
  geo.computeBoundingBox();geo.computeBoundingSphere();
  RTM_SHANGHAI.geometries.set(key,geo);return geo;
}
function rtmBuildAlphaSat(img) {
  if (typeof document === 'undefined' || !img || !(img.width > 0) || !(img.height > 0)) return null;
  try {
    const w = img.width | 0, h = img.height | 0;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    const stride = w + 1;
    const satSemi = new Uint32Array(stride * (h + 1));
    const satLow = new Uint32Array(stride * (h + 1));
    const satHi = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSemi = 0, rowLow = 0, rowHi = 0;
      const prevOff = y * stride, curOff = (y + 1) * stride;
      for (let x = 0; x < w; x++) {
        const a = data[(y * w + x) * 4 + 3];
        if (a > 1 && a < 252) rowSemi++;
        if (a < 252) rowLow++;
        if (a > 1) rowHi++;
        satSemi[curOff + x + 1] = satSemi[prevOff + x + 1] + rowSemi;
        satLow[curOff + x + 1] = satLow[prevOff + x + 1] + rowLow;
        satHi[curOff + x + 1] = satHi[prevOff + x + 1] + rowHi;
      }
    }
    return { w, h, sat: satSemi, satSemi, satLow, satHi };
  } catch (_) {
    return null;
  }
}
function rtmSatWrapRanges(a, b, mod) {
  if (b - a + 1 >= mod) return [[0, mod - 1]];
  const s = ((a % mod) + mod) % mod, e = ((b % mod) + mod) % mod;
  return s <= e ? [[s, e]] : [[s, mod - 1], [0, e]];
}
function rtmSatHasSemi(satObj, minU, maxU, minV, maxV) {
  if (!satObj) return true;
  if (maxU - minU >= 1 || maxV - minV >= 1) return true;
  const { w, h } = satObj, stride = w + 1;
  const px0 = Math.floor(minU * w) - 4, px1 = Math.ceil(maxU * w) + 4;
  const py0 = Math.floor((1 - maxV) * h) - 4, py1 = Math.ceil((1 - minV) * h) + 4;
  const rx = rtmSatWrapRanges(px0, px1, w), ry = rtmSatWrapRanges(py0, py1, h);
  const boxSum = satArr => {
    let total = 0;
    for (let i = 0; i < ry.length; i++) {
      const y0 = ry[i][0], y1 = ry[i][1] + 1;
      for (let j = 0; j < rx.length; j++) {
        const x0 = rx[j][0], x1 = rx[j][1] + 1;
        total += satArr[y1 * stride + x1] - satArr[y0 * stride + x1] - satArr[y1 * stride + x0] + satArr[y0 * stride + x0];
      }
    }
    return total;
  };
  const semiArr = satObj.satSemi || satObj.sat;
  if (semiArr && boxSum(semiArr) > 0) return true;
  if (satObj.satLow && satObj.satHi && boxSum(satObj.satLow) > 0 && boxSum(satObj.satHi) > 0) return true;
  return false;
}
function rtmShanghaiAlphaGeometry(geoKey, texName, satObj) {
  const alphaKey = geoKey + ':alpha:' + texName;
  if (RTM_SHANGHAI.geometries.has(alphaKey)) return RTM_SHANGHAI.geometries.get(alphaKey);
  const baseGeo = rtmShanghaiGeometry(geoKey);
  if (!satObj || !baseGeo.index) return baseGeo;
  const uv = baseGeo.getAttribute('uv').array, idx = baseGeo.index.array;
  const triCount = Math.floor(idx.length / 3), kept = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3], i1 = idx[t * 3 + 1], i2 = idx[t * 3 + 2];
    const u0 = uv[i0 * 2], u1 = uv[i1 * 2], u2 = uv[i2 * 2];
    const v0 = uv[i0 * 2 + 1], v1 = uv[i1 * 2 + 1], v2 = uv[i2 * 2 + 1];
    const minU = u0 < u1 ? (u0 < u2 ? u0 : u2) : (u1 < u2 ? u1 : u2);
    const maxU = u0 > u1 ? (u0 > u2 ? u0 : u2) : (u1 > u2 ? u1 : u2);
    const minV = v0 < v1 ? (v0 < v2 ? v0 : v2) : (v1 < v2 ? v1 : v2);
    const maxV = v0 > v1 ? (v0 > v2 ? v0 : v2) : (v1 > v2 ? v1 : v2);
    if (rtmSatHasSemi(satObj, minU, maxU, minV, maxV)) kept.push(i0, i1, i2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', baseGeo.getAttribute('position'));
  geo.setAttribute('normal', baseGeo.getAttribute('normal'));
  geo.setAttribute('uv', baseGeo.getAttribute('uv'));
  const arr = baseGeo.index.array instanceof Uint32Array ? new Uint32Array(kept) : new Uint16Array(kept);
  geo.setIndex(new THREE.BufferAttribute(arr, 1));
  if (!kept.length) geo.userData.emptyAlpha = true;
  if (baseGeo.boundingBox) geo.boundingBox = baseGeo.boundingBox.clone();
  if (baseGeo.boundingSphere) geo.boundingSphere = baseGeo.boundingSphere.clone();
  RTM_SHANGHAI.geometries.set(alphaKey, geo);
  return geo;
}
function rtmShanghaiMaterial(name, translucent = false) {
  const key = name + (translucent ? ':blend' : ':opaque');
  if(RTM_SHANGHAI.materials.has(key))return RTM_SHANGHAI.materials.get(key);
  if (translucent) {
    const opaque = rtmShanghaiMaterial(name), mat = opaque.clone();
    mat.transparent = true; mat.depthWrite = false; mat.alphaTest = 0.01; mat.forceSinglePass = true;
    mat.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (diffuseColor.a >= 0.98) discard;'); };
    mat.customProgramCacheKey = () => 'rtm-source-alpha-blend-v1';
    RTM_SHANGHAI.materials.set(key,mat); return mat;
  }
  const image=new Image(), map=new THREE.Texture(image);
  image.onload=()=>{
    map.needsUpdate=true;
    if (!RTM_SHANGHAI.alphaMasks.has(name)) {
      const sat = rtmBuildAlphaSat(image);
      if (sat) RTM_SHANGHAI.alphaMasks.set(name, sat);
    }
    const sat = RTM_SHANGHAI.alphaMasks.get(name);
    const list = RTM_SHANGHAI.pendingAlpha.get(name);
    if (list) {
      RTM_SHANGHAI.pendingAlpha.delete(name);
      if (sat) {
        for (let k = 0; k < list.length; k++) {
          const item = list[k], ag = rtmShanghaiAlphaGeometry(item.geoKey, name, sat);
          if (ag.userData && ag.userData.emptyAlpha) item.mesh.visible = false;
          else item.mesh.geometry = ag;
        }
      }
    }
  };
  image.src='data:image/png;base64,'+RTM_SHANGHAI_DATA.textures[name];
  map.name='rtm-shanghai-original-atlas:'+name;map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,alphaTest:0.98,roughness:0.62,metalness:0.12,emissive:0xffffff,emissiveMap:map,emissiveIntensity:0.20});
  RTM_SHANGHAI.textures.set(name,map);RTM_SHANGHAI.materials.set(key,mat);return mat;
}
function rtmShanghaiBuildCar(train, group, index) {
  const profile=train._rtmProfile, tail=index===train.carCount-1&&index>0;
  const role=index===0||tail?'HD':(index===1||index===train.carCount-2?'MC':'M');
  const def=profile.roles[role], root=new THREE.Group();
  root.name='rtm-'+profile.stock+'-'+role;root.userData.noMerge=true;root.userData.rtmStock=profile.stock;
  if(tail)root.rotation.y=Math.PI;
  const mat=rtmShanghaiMaterial(def.texture);
  const add=(key,material,withAlpha=true)=>{
    const mesh=new THREE.Mesh(rtmShanghaiGeometry(key),material);mesh.userData.noMerge=true;mesh.matrixAutoUpdate=false;
    if (withAlpha) {
      // Two complementary alpha ranges keep solid metal in the depth pass and
      // preserve original glass transparency without sorting the entire car shell.
      const textureName=[...RTM_SHANGHAI.textures].find(([,map])=>map===material.map)[0];
      const sat = RTM_SHANGHAI.alphaMasks.get(textureName);
      const alphaGeo = sat ? rtmShanghaiAlphaGeometry(key, textureName, sat) : mesh.geometry;
      const glass=new THREE.Mesh(alphaGeo,rtmShanghaiMaterial(textureName,true));
      glass.name='rtm-source-alpha';glass.userData.noMerge=true;glass.matrixAutoUpdate=false;
      if (!train._rtmAlphaMeshes) train._rtmAlphaMeshes = [];
      train._rtmAlphaMeshes.push(glass);
      if (alphaGeo.userData && alphaGeo.userData.emptyAlpha) glass.visible = false;
      if (!sat) {
        let q = RTM_SHANGHAI.pendingAlpha.get(textureName);
        if (!q) RTM_SHANGHAI.pendingAlpha.set(textureName, q = []);
        q.push({ mesh: glass, geoKey: key });
      }
      mesh.add(glass);
    }
    root.add(mesh);return mesh;
  };
  const shell=add(def.body,mat,true);shell.userData.carShell=true;
  const leaves=def.moving.map(part=>({mesh:add(part.key,mat,true),side:part.side*(tail?-1:1),delta:part.delta}));
  for(const bogie of def.bogies){const mesh=add(bogie.key,rtmShanghaiMaterial(bogie.texture),false);mesh.position.fromArray(bogie.position);mesh.updateMatrix();}
  group.add(root);
  /* seats 为车厢组坐标系下的运行时座位网格 [x, z, side, 座垫顶面 y, 过道侧 |x|, 墙侧 |x|]；
     尾车整车绕 Y 轴翻转 180°，x/z/side 随之取反，高度与 |x| 量不变。 */
  const seats=(def.seats||[]).map(s=>tail?[-s[0],-s[1],-s[2],s[3],s[4],s[5]]:s.slice());
  return {root,leaves,tail,role,eye:def.eye,floor:def.floor,deck:def.deck,seats};
}
function rtmShanghaiUpdateDoors(set,t,doorSide) {
  const pose=set._doorPose;
  if(pose&&pose.t===t&&pose.side===doorSide&&pose.leaves===set.leaves&&pose.count===set.leaves.length)return;
  set._doorPose=null;
  for(const leaf of set.leaves){const open=leaf.side===doorSide?t:0;leaf.mesh.position.set(leaf.delta[0]*open,leaf.delta[1]*open,leaf.delta[2]*open);leaf.mesh.updateMatrix();}
  set._doorPose={t,side:doorSide,leaves:set.leaves,count:set.leaves.length};
}
// Retain the previous logical passenger mass independently of imported artwork.
// This is a compatibility template, not a measured capacity of these vehicles.
function rtmShanghaiLegacyLoads(train,profile) {
  const line=Object.assign({},train.line,{rtmStock:false}),sp=train.spec,L=sp.carLen,W=sp.carW;
  const half=L/2,doors=doorOffsetsOf(line).slice().sort((a,b)=>a-b),ws=W/3,ls=L/22.8;
  const stands=[[-.68,-6.78],[.68,-3.52],[-.68,3.52],[.68,6.78],[.56,-9.6],[-.54,-5.2],[.52,-.4],[-.54,.8],[.56,5.2],[-.52,9.4],[.18,-6.1],[-.20,-2.1],[.20,2.1],[-.18,6.1]];
  return Array.from({length:train.carCount},(_,car)=>{
    const z1=car===0?half-(sp.goa4?2.65:4.55):half-.85,segs=[];let cur=-(half-.25)+.35;
    for(const door of doors){const end=Math.min(z1-.25,door-.95);if(end-cur>=1.1)segs.push([cur,end]);cur=Math.max(cur,door+.95);}
    if(z1-.25-cur>=1.1)segs.push([cur,z1-.25]);
    let seated=0,standing=0,slot=0;
    for(const side of [-1,1])for(const [a,b] of segs){if(b>z1-.15)continue;const count=Math.max(2,Math.floor((b-a)/.68));for(let k=0;k<count;k++){slot++;if(((car*13+slot*7+(side>0?3:0))%20)/20<profile.seatRate)seated++;}}
    stands.forEach((s,k)=>{const z=s[1]*ls;if(z<=z1-.8&&doors.every(d=>Math.abs(z-d)>.92)&&((car*7+k*11+5)%20)/20<profile.standRate)standing++;});
    return {seated,standing,total:seated+standing};
  });
}

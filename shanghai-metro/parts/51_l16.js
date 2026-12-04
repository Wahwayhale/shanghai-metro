/* 16A02 MTR/Blockbench runtime. Source and atlas bytes are preserved by convert-l16.js.
 * Car-local axes: +Y up, +Z leading cab, +X platform-left. The same transform applies to slots in every car.
 * Model has its own floor, seats, driver room and ceiling; the cab adds equipment only.
 */
/* Source wheel bottom is -15/16 m; project rail head is y=0.24 m. */
const L16 = { SX: 1, SY: 1, SZ: 1, YF: 0.24 + 15/16, railTop: 0.24, tex: {}, mats: {}, geoCache: {} };
const L16_FACES = ['north','east','south','west','up','down'];
function l16TransformPoint(point, carIndex, carCount) {
  return [-point[0] * L16.SX, point[1] * L16.SY + L16.YF, -point[2] * L16.SZ];
}
function l16GlobalMatrix() {
  return new THREE.Matrix4().makeRotationY(Math.PI).multiply(new THREE.Matrix4().makeTranslation(0,L16.YF,0))
    .multiply(new THREE.Matrix4().makeScale(L16.SX/16,L16.SY/16,L16.SZ/16));
}
/* %N[+A] has strength 2; explicit indices strength 3. Blacklist only wins a strict strength comparison.
 * MTR 3.x DynamicTrainModel.matchesFilter / iterateParts, including negative end indices.
 * https://github.com/Minecraft-Transit-Railway/Minecraft-Transit-Railway/blob/3.x.x/common/src/main/java/mtr/client/DynamicTrainModel.java
 */
function l16FilterStrength(expression, k, n) {
  let strength = 0;
  for (const item of String(expression || '').split(',')) {
    const token = item.trim();
    const modulo = /^%([0-9]+)(?:\+([0-9]+))?$/.exec(token);
    if (modulo) { const divisor = Number(modulo[1]); if (divisor > 0 && (k + Number(modulo[2] || 0)) % divisor === 0) strength = Math.max(strength,2); }
    else if (/^-?[0-9]+$/.test(token)) { const number = Number(token); if (number === k || number === k - n - 1) return 3; }
  }
  return strength;
}
function l16PartOn(part, k, n) {
  return l16FilterStrength(part.blacklisted_cars,k,n) <= l16FilterStrength(part.whitelisted_cars,k,n);
}
function l16Variant(train) {
  const route = train && train.route, def = route && (route.def || route);
  /* An explicit per-train serviceKind wins over route metadata shared by ordinary AI and express players. */
  const kind = train && train.serviceKind;
  if (kind) return kind === '大站车' || kind === 'express' ? 'e' : 'n';
  const state = typeof G !== 'undefined' ? G : null;
  const id = def && def.id || route && route.id || state && state.routeId;
  const variant = def && (def.variant || def.stopPlan) || state && (state.routeVariant || state.variant);
  return id === 'l16e' || (id === 'full16' && variant === 'express') || (def && def.serviceKind === '大站车') ? 'e' : 'n';
}
function l16Texture(variant) {
  if (L16.tex[variant]) return L16.tex[variant];
  const image = new Image(), texture = new THREE.Texture(image);
  image.onload = () => { texture.needsUpdate = true; };
  image.src = 'data:image/png;base64,' + L16_TEX_B64[variant];
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.name = 'l16-' + variant + '-original-atlas';
  L16.tex[variant] = texture;
  return texture;
}
function l16Materials(variant) {
  if (L16.mats[variant]) return L16.mats[variant];
  const map = l16Texture(variant);
  const mats = {
    ext: new THREE.MeshStandardMaterial({ map, color: 0xffffff, alphaTest: 0.5, roughness: 0.52, metalness: 0.12, side: THREE.DoubleSide }),
    int: new THREE.MeshBasicMaterial({ map, color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }),
    light: new THREE.MeshBasicMaterial({ map, color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }),
    outsideLight: new THREE.MeshBasicMaterial({ map, color: 0xffffff, alphaTest: 0.5, side: THREE.FrontSide, toneMapped: false })
  };
  /* The front atlas is an exterior decal, not an interior dashboard. Preserve its outside
   * exactly; on the reverse retain the source alpha/window aperture with a neutral lining. */
  mats.cabShell=mats.ext.clone();mats.cabShell.side=THREE.FrontSide;
  mats.cabShell.onBeforeCompile=shader=>{
    shader.vertexShader='varying float l16CabInward;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nl16CabInward = dot(normal, vec3(position.x, 0.0, position.z));');
    shader.fragmentShader='varying float l16CabInward;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nif (l16CabInward < -0.01) diffuseColor.rgb = vec3(0.20, 0.23, 0.24);')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nif (l16CabInward < -0.01) totalEmissiveRadiance = vec3(0.075, 0.085, 0.09);');
  };
  mats.cabShell.customProgramCacheKey=()=> 'l16-cab-neutral-atlas-reverse-v1';
  return L16.mats[variant] = mats;
}
function l16Rotation(origin, degrees) {
  const euler = new THREE.Euler(degrees[0]*Math.PI/180,degrees[1]*Math.PI/180,degrees[2]*Math.PI/180,'ZYX');
  return new THREE.Matrix4().makeTranslation(...origin).multiply(new THREE.Matrix4().makeRotationFromEuler(euler))
    .multiply(new THREE.Matrix4().makeTranslation(-origin[0],-origin[1],-origin[2]));
}
function l16CubeMatrix(cube, place) {
  const matrix = place.clone();
  for (const group of cube.g || []) matrix.multiply(l16Rotation(group.slice(0,3),group.slice(3)));
  if (cube.r) matrix.multiply(l16Rotation(cube.o,cube.r));
  return matrix;
}
function l16PartMatrix(part, position) {
  const result = l16GlobalMatrix().multiply(new THREE.Matrix4().makeTranslation(position[0],0,position[1]));
  if (part.mirror) result.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  return result;
}
const l16Accumulator = () => ({ position: [], normal: [], uv: [], index: [], cubeIds: [] });
function l16CubeCorners(cube) {
  const [x0,y0,z0] = cube.f, [x1,y1,z1] = cube.t;
  return [
    [[x1,y1,z0],[x0,y1,z0],[x1,y0,z0],[x0,y0,z0]],
    [[x1,y1,z1],[x1,y1,z0],[x1,y0,z1],[x1,y0,z0]],
    [[x0,y1,z1],[x1,y1,z1],[x0,y0,z1],[x1,y0,z1]],
    [[x0,y1,z0],[x0,y1,z1],[x0,y0,z0],[x0,y0,z1]],
    [[x0,y1,z0],[x1,y1,z0],[x0,y1,z1],[x1,y1,z1]],
    [[x0,y0,z1],[x1,y0,z1],[x0,y0,z0],[x1,y0,z0]]
  ];
}
function l16CubeBounds(cube, place, bounds) {
  const matrix = l16CubeMatrix(cube,place), point = new THREE.Vector3();
  for (const x of [cube.f[0],cube.t[0]]) for (const y of [cube.f[1],cube.t[1]]) for (const z of [cube.f[2],cube.t[2]]) {
    point.set(x,y,z).applyMatrix4(matrix); bounds.expandByPoint(point);
  }
  return bounds;
}
function l16Cube(cube, place, accumulator, exteriorEnd = 0) {
  const matrix = l16CubeMatrix(cube,place), normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const corners = l16CubeCorners(cube), normals = [[0,0,-1],[1,0,0],[0,0,1],[-1,0,0],[0,1,0],[0,-1,0]];
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const width = L16_DATA.res.width, height = L16_DATA.res.height;
  accumulator.cubeIds.push(cube.id);
  for (let face=0;face<6;face++) {
    const rectangle = cube.u[face]; if (!rectangle) continue;
    const [tl,tr,bl,br] = corners[face];
    const a = new THREE.Vector3(...tr).sub(new THREE.Vector3(...tl));
    const b = new THREE.Vector3(...bl).sub(new THREE.Vector3(...tl));
    if (a.cross(b).lengthSq() < 1e-20) continue; // only zero-area faces; all source cubes remain in data
    const [u0,v0,u1,v1] = rectangle;
    const uvCorners = [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
    const turns = ((cube.ur[face] || 0)/90 % 4 + 4) % 4;
    const index = accumulator.position.length/3;
    normal.set(...normals[face]).applyMatrix3(normalMatrix).normalize();
    if (exteriorEnd && normal.z*exteriorEnd <= 0) continue; // source zero-thickness decals include inward quads too
    for (const [corner,uvIndex] of [[tl,0],[bl,3],[tr,1],[br,2]]) {
      point.set(...corner).applyMatrix4(matrix);
      const uv = uvCorners[(uvIndex+turns)%4];
      accumulator.position.push(point.x,point.y,point.z); accumulator.normal.push(normal.x,normal.y,normal.z);
      accumulator.uv.push(uv[0]/width,1-uv[1]/height);
    }
    accumulator.index.push(index,index+1,index+2,index+2,index+1,index+3);
  }
}
function l16Geometry(accumulator) {
  if (!accumulator.position.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(accumulator.position,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(accumulator.normal,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(accumulator.uv,2));
  geometry.setIndex(accumulator.index); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  geometry.userData.l16CubeIds = accumulator.cubeIds;
  return geometry;
}
function l16DoorOffsets() { return L16_DATA.doorOffsets.map(z => z*L16.SZ); }
function l16CarGeos(k, n = 6) {
  const key = k + ':' + n;
  if (L16.geoCache[key]) return L16.geoCache[key];
  const buckets = {}, leaves = {}, instances = [], displays = [];
  const offsets = l16DoorOffsets();
  L16_DATA.parts.forEach((part,partIndex) => {
    if (!l16PartOn(part,k,n)) return;
    const cubes = L16_DATA.models[part.name];
    const interior = part.stage === 'INTERIOR' || part.stage === 'LIGHTS' || /_in_|displayin/.test(part.name);
    const light = part.stage === 'LIGHTS' || part.stage === 'ALWAYS_ON_LIGHTS';
    const isLeaf = part.door_offset && part.door_offset !== 'NONE';
    const cabShell=part.name==='head_exterior';
    const outsideLight=!interior && /^(headdd|taillll|head_display_train_kind)$/.test(part.name);
    for (const position of part.positions) {
      const place = l16PartMatrix(part,position), bounds = new THREE.Box3();
      for (const cube of cubes) l16CubeBounds(cube,place,bounds);
      const center = bounds.getCenter(new THREE.Vector3()), side = Math.sign(center.x) || (part.mirror ? 1 : -1);
      let doorIdx=0; for(let d=1;d<offsets.length;d++) if(Math.abs(center.z-offsets[d])<Math.abs(center.z-offsets[doorIdx]))doorIdx=d;
      const dir = Math.sign(center.z-offsets[doorIdx]);
      const condition = part.render_condition || 'ALL';
      let entry;
      if (part.display) {
        displays.push({partIndex,position,int:interior,condition,side,name:part.name});
        instances.push({part:part.name,partIndex,position,stage:part.stage,int:interior,leaf:false,display:part.display,condition,side,dir,doorIdx,doorZ:offsets[doorIdx],bounds:bounds.clone(),cubes:cubes.length});
        continue; // MTR display marker cubes are replaced by dynamic text, never merged into the atlas shell.
      }
      if (isLeaf) {
        if (!dir) throw new Error('L16 door leaf has no geometric direction: '+part.name);
        const id = side+':'+dir+':'+doorIdx+':'+interior;
        entry = leaves[id] || (leaves[id]={acc:l16Accumulator(),int:interior,side,dir,doorIdx,doorZ:offsets[doorIdx],names:[]});
        entry.names.push(part.name);
      } else {
        const id = part.stage+':'+condition+':'+interior+':'+(condition.includes('DOOR_')?side:0)+':'+cabShell+':'+outsideLight;
        entry = buckets[id] || (buckets[id]={acc:l16Accumulator(),int:interior,light,cabShell,outsideLight,condition,side,names:[]});
        entry.names.push(part.name);
      }
      for (const cube of cubes) l16Cube(cube,place,entry.acc,outsideLight?Math.sign(center.z):0);
      instances.push({part:part.name,partIndex,position,stage:part.stage,int:interior,leaf:!!isLeaf,condition,side,dir,doorIdx,doorZ:offsets[doorIdx],bounds:bounds.clone(),cubes:cubes.length});
    }
  });
  const geos={k,n,slide:L16_DATA.doorMax*L16.SZ/16,offsets,instances,displays,
    static:Object.values(buckets).map(b=>({...b,geo:l16Geometry(b.acc),acc:undefined})).filter(b=>b.geo),
    leaves:Object.values(leaves).map(b=>({...b,geo:l16Geometry(b.acc),acc:undefined})).filter(b=>b.geo)};
  return L16.geoCache[key]=geos;
}
function l16Mesh(parent, geometry, material, shell) {
  const mesh = new THREE.Mesh(geometry,material);
  mesh.userData.noMerge = true; mesh.userData.l16 = true;
  if (shell) mesh.userData.carShell = true;
  mesh.castShadow = false; mesh.receiveShadow = false;
  parent.add(mesh); return mesh;
}
function l16AttachSection(built, interior) {
  const mats = l16Materials(built.variant);
  for (const entry of built.geos.static) {
    if (entry.int !== interior) continue;
    const mesh = l16Mesh(built.group,entry.geo,entry.cabShell?mats.cabShell:entry.outsideLight?mats.outsideLight:entry.light?mats.light:entry.int?mats.int:mats.ext,!entry.int&&!entry.light);
    const item={mesh,condition:entry.condition,side:entry.side,names:entry.names};
    built.meshes.push(mesh); built.conditions.push(item);
    if (/^DOOR_/.test(entry.condition)) built.dlights.push(item);
  }
  for (const leaf of built.geos.leaves) {
    if (leaf.int !== interior) continue;
    const mesh = l16Mesh(built.group,leaf.geo,interior?mats.int:mats.ext,false);
    built.meshes.push(mesh);
    built.leaves.push({mesh,side:leaf.side,dir:leaf.dir,doorIdx:leaf.doorIdx,doorZ:leaf.doorZ,int:leaf.int,slide:built.geos.slide,names:leaf.names});
  }
}
function l16BuildCar(train, group, i, options = {}) {
  const built={group,i,variant:l16Variant(train),geos:l16CarGeos(i+1,train.carCount||6),leaves:[],dlights:[],conditions:[],meshes:[],hasInterior:false};
  group.userData.noMerge=true;
  l16AttachSection(built,false);
  if (!options.liteInterior) { l16AttachSection(built,true); built.hasInterior=true; }
  if (!train._l16Built) train._l16Built=[];
  train._l16Built[i]=built;
  l16AttachDestination(train,built,false);
  if (built.hasInterior) l16AttachDestination(train,built,true);
  l16UpdateDoors(train,built,train.doorT||0);
  return built;
}
function l16AddInterior(train, i) {
  const built=train.doorSets && train.doorSets[i] && train.doorSets[i].l16 || train._l16Built && train._l16Built[i];
  if (!built || built.hasInterior) return false;
  l16AttachSection(built,true); built.hasInterior=true;
  l16AttachDestination(train,built,true);
  l16UpdateDoors(train,built,train.doorT||0); return true;
}
/* Exact normalized MTR PLUG_FAST (source value=normalized t*0.5): 1u pop, 14u sin(pi*t/2) slide.
 * Original 0.01u shut offset remains; x pop is already complete at normalized t=0.1.
 */
function l16DoorMotion(t) {
  t=Math.max(0,Math.min(1,Number.isFinite(t)?t:0));
  return {pop:(0.01+Math.min(1,t*10))*L16.SX/16,slide:Math.sin(Math.PI*t/2)*L16_DATA.doorMax*L16.SZ/16};
}
function l16ConditionVisible(condition, train, side, t) {
  const active=side===(train.doorSide||1), moving=active&&t>0;
  if (/^DOOR_(LEFT|RIGHT)_OPEN$/.test(condition)) return moving;
  if (/^DOOR_(LEFT|RIGHT)_CLOSED$/.test(condition)) return !moving;
  /* Train.update rotates car0 to the running heading for BOTH route directions. */
  const forwards=train.head1IsFront!==false;
  if (condition==='MOVING_FORWARDS') return forwards;
  if (condition==='MOVING_BACKWARDS') return !forwards;
  if (condition==='DOORS_OPEN') return t>0;
  if (condition==='DOORS_CLOSED') return t===0;
  return true;
}
function l16UpdateDoors(train, doorSet, t) {
  const built=doorSet && (doorSet.l16||doorSet); if(!built||!built.leaves)return;
  const amount=Math.max(0,Math.min(1,Number.isFinite(t)?t:0));
  for(const leaf of built.leaves) {
    const motion=l16DoorMotion(leaf.side===(train.doorSide||1)?amount:0);
    leaf.mesh.position.set(leaf.side*motion.pop,0,leaf.dir*motion.slide);
  }
  for(const entry of built.conditions) entry.mesh.visible=l16ConditionVisible(entry.condition,train,entry.side,amount);
}
/* The source cab only supplies floor/bulkhead/side walls, not a driving desk.
 * Keep its 10.75..12.6875 m room and add equipment only; never transplant the generic room.
 */
function l16CabEye(train) { return new THREE.Vector3(0, 2.60, 11.50); }
function l16BuildCab(train) {
  const group=new THREE.Group(); group.name='l16-cab-equipment';
  const desk=new THREE.MeshStandardMaterial({color:0x596b71,roughness:.72,metalness:.08,emissive:0x273238,emissiveIntensity:.3});
  const bezel=new THREE.MeshStandardMaterial({color:0x171f24,roughness:.7,emissive:0x11171b,emissiveIntensity:.3});
  const box=(w,h,d,material,x,y,z,parent=group)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
  /* Top stays below the source windshield. All equipment stays inside x=+-1.125, z<12.6875. */
  box(2.02,.12,.70,desk,0,2.05,12.15);
  box(1.94,.67,.12,desk,0,1.655,11.86);
  const pod=new THREE.Group();pod.position.set(0,2.30,12.30);pod.rotation.x=.25;group.add(pod);
  train.cabControls=[];train._cabCtrlMap=Object.create(null);
  const register=(id,label,mesh,baseEmissive=.3)=>{mesh.userData.cabCtrlId=id;mesh.userData.cabCtrlLabel=label;const item={id,label,mesh,baseEmissive};train.cabControls.push(item);train._cabCtrlMap[id]=item;return mesh;};
  const screens=[];
  for(const [i,x] of [-.55,0,.55].entries()) {
    box(.535,.348,.055,bezel,x,0,.018,pod);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(.50,.3125),new THREE.MeshBasicMaterial({map:train.cabDisplay['t'+(i+1)],toneMapped:false}));
    mesh.position.set(x,0,-.012);mesh.rotation.y=Math.PI;mesh.name='l16-cab-'+['ATP','HMI','TCMS'][i];pod.add(mesh);screens.push(mesh);
    if(i===2){train.tcmsScreenMesh=mesh;register('TCMS_SCREEN','TCMS 触摸屏（点击切换页签 / 隔离故障）',mesh,0);}
  }
  const button=(id,label,x,z,color)=>{
    const mat=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.3,roughness:.55});
    return register(id,label,box(.060,.028,.060,mat,x,2.132,z));
  };
  const knob=(id,label,x,z,color)=>{
    const pivot=new THREE.Group();pivot.position.set(x,2.13,z);group.add(pivot);
    box(.075,.018,.075,bezel,0,0,0,pivot);
    const mat=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.28,roughness:.5});
    const pointer=box(.023,.040,.065,mat,0,.026,0,pivot);register(id,label,pointer,.28);train._cabCtrlMap[id].pivot=pivot;return pivot;
  };
  train._cabReverserKnob=knob('REVERSER','方向手柄 (前/零/后)',-.42,11.98,0x90a4ae);
  train._cabModeKnob=knob('MODE_KNOB','驾驶模式开关 (OFF/RM/SM/AM/NRM)',-.55,11.98,0x4fc3f7);
  train._cabWiperKnob=knob('WIPER_KNOB','雨刷三档旋钮',-.69,11.98,0xcfd8dc);
  train._cabPantoBtn=button('PANTO_BTN','升弓 / 降弓',-.55,12.12,0xffb020);
  train._cabHscbBtn=button('HSCB_BTN','HSCB 复位闭合',-.69,12.12,0x26c6da);
  train._cabAtoBtnL=button('ATO_BTN_L','ATO 启动按钮 (左)',-.17,11.98,0x2ecc71);
  train._cabAtoBtnR=button('ATO_BTN_R','ATO 启动按钮 (右)',-.04,11.98,0x2ecc71);
  train._cabConfirmBtn=button('DISPATCH_CONFIRM','发车前指差确认',.10,11.98,0xa3e635);
  train._cabRadioBtn=button('RADIO_CALL','呼叫行调台',.24,11.98,0x38bdf8);
  train._cabDoorOpenL=button('DOOR_OPEN_L','开启左侧车门',.39,11.98,0x22c55e);
  train._cabDoorOpenR=button('DOOR_OPEN_R','开启右侧车门',.51,11.98,0x22c55e);
  train._cabDoorClose=button('DOOR_CLOSE','关闭客室车门',.63,11.98,0xf59e0b);
  train._cabDoorReopen=button('DOOR_REOPEN','车门再开闭防夹解锁',.75,11.98,0x06b6d4);
  train._cabHeadSw=button('HEADLIGHT_SW','列车头灯开关',.39,12.12,0xfef08a);
  train._cabLampSw=button('CABLAMP_SW','司机室灯开关',.51,12.12,0xfde68a);
  train._cabDoorBypassKnob=knob('DOOR_BYPASS','车门关好旁路',.87,11.98,0xff5a4a);
  const cover=new THREE.Group();cover.position.set(.87,2.15,12.03);group.add(cover);
  const coverMat=new THREE.MeshStandardMaterial({color:0xffe082,transparent:true,opacity:.45,roughness:.18,metalness:.05,side:THREE.DoubleSide,depthWrite:false});
  register('BYPASS_COVER','车门旁路透明铅封盖',box(.105,.012,.098,coverMat,0,.015,-.045,cover),.15);train._cabBypassCoverPivot=cover;
  train.ebButton=button('EB_BTN','紧急制动蘑菇按钮',.91,12.18,0xc4231f);train._cabEbRestY=train.ebButton.position.y;
  const lever=new THREE.Group();lever.position.set(-.88,2.11,11.96);group.add(lever);
  box(.17,.045,.25,bezel,0,0,0,lever);box(.033,.18,.033,desk,0,.10,0,lever);box(.13,.065,.075,bezel,0,.21,0,lever);train.leverPivot=lever;
  train.eyePos=l16CabEye(train);
  return {group,screens};
}
/* Verified standing anchors in the three original vestibules; avoid the centre grab pole and seats. */
function l16StandingAnchors() {
  return l16DoorOffsets().flatMap(z => [-1,1].flatMap(side => [-0.45,0.45].map(dz => ({x:side*0.32,y:L16.YF,z:z+dz}))));
}
/* MTR part.display: the original hidden marker face becomes ONE dynamic mesh.
 * Position/normal/index/uv remain the exact cube output; l16DisplayUv selects the local Canvas image.
 * All Canvas, material and geometry resources below belong to one train, never to L16's shared cache.
 */
function l16DestinationGeometry(cube, place, display = {}) {
  const acc=l16Accumulator(); l16Cube(cube,place,acc);
  const geometry=l16Geometry(acc); if(!geometry)return null;
  const local=[],positions=[],p=geometry.attributes.position;
  const rawWidth=Math.abs(cube.t[0]-cube.f[0])/16,rawHeight=Math.abs(cube.t[1]-cube.f[1])/16;
  const ws=(rawWidth-(display.x_padding||0))/rawWidth,hs=(rawHeight-(display.y_padding||0))/rawHeight;
  for(let q=0;q<p.count/4;q++) {
    local.push(0,1,0,0,1,1,1,0);
    const tl=new THREE.Vector3().fromBufferAttribute(p,q*4),bl=new THREE.Vector3().fromBufferAttribute(p,q*4+1),tr=new THREE.Vector3().fromBufferAttribute(p,q*4+2);
    const a=tr.clone().sub(tl),b=bl.clone().sub(tl),center=tl.clone().addScaledVector(a,.5).addScaledVector(b,.5);
    for(const [u,v] of [[0,0],[0,1],[1,0],[1,1]])positions.push(...center.clone().addScaledVector(a,(u-.5)*ws).addScaledVector(b,(v-.5)*hs).toArray());
  }
  geometry.setAttribute('l16DisplayUv',new THREE.Float32BufferAttribute(local,2));
  geometry.setAttribute('l16DisplayPosition',new THREE.Float32BufferAttribute(positions,3));
  geometry.userData.l16OriginalUv=Array.from(geometry.attributes.uv.array);
  geometry.userData.l16Destination=true;
  return geometry;
}
function l16DestinationFontReady(token,report) {
  const train=token.owner; token.owner=null;
  const state=train && train._l16Destination;
  if(!state||state.disposed||state.fontToken!==token)return;
  state.fontStatus=report.status; state.fontFailures=(report.failures||[]).slice();
  l16UpdateDestination(train);
}
function l16DestinationState(train) {
  if(train._l16Destination && !train._l16Destination.disposed)return train._l16Destination;
  const state={screens:new Map(),meshes:[],time:0,acc:0,key:'',paintCount:0,disposed:false,fontStatus:'fallback',fontToken:{owner:train}};
  train._l16Destination=state;
  if(typeof L16_LCD!=='undefined' && L16_LCD.ensureFonts) {
    state.fontStatus='loading';
    L16_LCD.ensureFonts().then(l16DestinationFontReady.bind(null,state.fontToken));
  } else state.fontToken.owner=null;
  return state;
}
function l16DestinationScreen(state,part,cube) {
  const width=Math.abs(cube.t[0]-cube.f[0])/16,height=Math.abs(cube.t[1]-cube.f[1])/16;
  const exterior=part.stage!=='INTERIOR' && !/_in_|displayin/.test(part.name);
  const key=JSON.stringify([width,height,part.display,exterior]);
  if(state.screens.has(key))return state.screens.get(key);
  const canvas=document.createElement('canvas');
  const availableWidth=width-(part.display.x_padding||0),availableHeight=height-(part.display.y_padding||0);
  canvas.height=64; canvas.width=Math.max(64,Math.round(64*availableWidth/availableHeight));
  const context=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;
  texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
  const material=new THREE.MeshBasicMaterial({map:texture,color:0xffffff,side:THREE.FrontSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 l16DisplayUv;\nattribute vec3 l16DisplayPosition;\nvarying float l16DisplayInward;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = l16DisplayUv;\n#endif').replace('#include <begin_vertex>','vec3 transformed = vec3(l16DisplayPosition);\nl16DisplayInward = dot(normal, vec3(position.x, 0.0, position.z));');
    if(exterior && shader.fragmentShader)shader.fragmentShader='varying float l16DisplayInward;\n'+shader.fragmentShader.replace('#include <map_fragment>','if (l16DisplayInward < -0.01) discard;\n#include <map_fragment>');
  };
  material.customProgramCacheKey=()=> 'l16-original-display-uv-padding-v3-'+exterior;
  const screen={canvas,context,texture,material,display:part.display,width,height,availableWidth,availableHeight,tokens:[],text:'',scrollOffset:0,paintCount:0};
  state.screens.set(key,screen);return screen;
}
function l16AttachDestination(train,built,interior) {
  const definitions=built.geos.displays.filter(d=>d.int===interior);
  if(!definitions.length)return;
  const state=l16DestinationState(train);
  if(!built.destinations)built.destinations=[];
  for(const definition of definitions) {
    if(built.destinations.some(d=>d.definition===definition))continue;
    const part=L16_DATA.parts[definition.partIndex],place=l16PartMatrix(part,definition.position);
    for(const cube of L16_DATA.models[part.name]) {
      const geometry=l16DestinationGeometry(cube,place,part.display);if(!geometry)continue;
      const screen=l16DestinationScreen(state,part,cube),mesh=l16Mesh(built.group,geometry,screen.material,false);
      mesh.name='l16-display-'+part.name;mesh.userData.l16Destination=true;mesh.userData.l16DisplayType=part.display.type;
      const item={mesh,screen,built,definition,condition:definition.condition,side:definition.side,names:[part.name],destination:true};
      built.meshes.push(mesh);built.conditions.push(item);built.destinations.push(item);state.meshes.push(item);
    }
  }
  l16UpdateDestination(train);
}
function l16DisplayName(station) {
  if(typeof station==='string') {
    const parts=station.split('|').filter(Boolean);return {zh:parts[0]||'',en:parts[1]||''};
  }
  return {zh:String(station && (station.zh||station.stationName||station.name)||''),en:String(station && (station.en||station.nameEn)||'')};
}
function l16DestinationSnapshot(train) {
  let lcd=null;
  if(typeof L16_LCD!=='undefined'&&L16_LCD.routeSnapshot&&train.line)lcd=L16_LCD.routeSnapshot(train);
  const stations=train.route && train.route.stations || [];
  const endpoint=stations[train.dir===-1?0:stations.length-1];
  const info=lcd && lcd.routeInfo, list=info && info.stationInfoList;
  const next=list && list[lcd.nextIndex];
  return {destination:l16DisplayName(train.destination||info && info.destination||endpoint),
    route:l16DisplayName(info && info.routeName||train.line && (train.line.nameZh||train.line.name)||'16号线'),
    next:l16DisplayName(next && next.stationName||train.nextStation||stations[Number.isInteger(train.targetIdx)?train.targetIdx:0]),
    arrived:lcd?lcd.status==='arrived':!!(train.doorOpen||train.doorT>0),
    interchange:next && next.interchangeInfo||[],nextRoute:info && info.nextRouteInfo||train.l16NextRouteInfo||null};
}
function l16DestinationTokens(snapshot,display) {
  const dest=snapshot.destination,next=snapshot.next,route=snapshot.route;
  let zh=dest.zh,en=dest.en;
  if(display.type==='NEXT_STATION_UK') {
    /* Upstream ModelTrainBase.java @2525e231, lines 224-251: terminal text also appears in transit. */
    const terminating=!!(next.zh && next.zh===dest.zh && !snapshot.nextRoute);
    zh=terminating?'':'欢迎乘坐'+route.zh+'列车 本次列车终点站：'+dest.zh+'。 ';
    en=terminating?'':'Welcome to '+(route.en||route.zh)+' This train is bound for '+(dest.en||dest.zh)+'. ';
    zh+=snapshot.arrived?next.zh+' 到了。上下车当心缝隙，请注意脚下安全。门灯闪烁时，请勿上下车。':'下一站：'+next.zh+'。';
    en+=snapshot.arrived?'This station is '+(next.en||next.zh)+'.':'The next station is '+(next.en||next.zh)+'.';
    if(snapshot.interchange.length) {
      const names=snapshot.interchange.map(i=>l16DisplayName(i.name||i));
      zh+=' 可换乘'+names.map(n=>n.zh).join('、')+'。请注意换乘列车的首末班车时间。';
      en+=' You can transfer to '+names.map(n=>n.en||n.zh).join(', ')+'.';
    }
    if(terminating){zh+=' 终点站到了，上下车当心缝隙，请注意脚下安全。门灯闪烁时，请勿上下车，请全体乘客下车。';en+=' This train terminates here.Please get off';}
  }
  if(display.force_upper_case){zh=zh.toUpperCase();en=en.toUpperCase();}
  if(display.force_single_line){zh=zh.replace(/[|\n]+/g,' ');en=en.replace(/[|\n]+/g,' ');}
  return [{text:zh,color:'#'+display.color_cjk,cjk:true},{text:en?'   '+en:'',color:'#'+display.color,cjk:false}];
}
function l16PaintDestination(screen,tokens,time) {
  const c=screen.context,w=screen.canvas.width,h=screen.canvas.height;
  c.clearRect(0,0,w,h);c.fillStyle='#000000';c.fillRect(0,0,w,h);
  c.textAlign='left';c.textBaseline='middle';
  const fontSize=Math.round(h*.82),ratio=screen.display.cjk_size_ratio||0;
  const font=token=>(token.cjk?fontSize*(ratio<0?1/(1-ratio):1+ratio):fontSize)+'px "'+(token.cjk?'L16SourceHanSansCN':'L16Roboto')+'", sans-serif';
  const widths=tokens.map(token=>{c.font=font(token);return c.measureText(token.text).width;});
  const total=widths.reduce((a,b)=>a+b,0);
  /* Original ScrollingText advances 4 image pixels per 20-Hz game tick, always right-to-left. */
  const offset=screen.display.should_scroll?Math.round(time*80)%(w+total):0;
  let x=screen.display.should_scroll?w-offset:Math.max(0,(w-total)/2);
  screen.scrollOffset=offset;screen.tokens=tokens;screen.text=tokens.map(t=>t.text).join('');
  screen.drawPositions=[];
  for(let i=0;i<tokens.length;i++) {const token=tokens[i];c.font=font(token);c.fillStyle=token.color;c.fillText(token.text,x,h/2);screen.drawPositions.push(x);x+=widths[i];}
  screen.texture.needsUpdate=true;screen.paintCount++;
}
function l16UpdateDestination(train) {
  const state=train && train._l16Destination;if(!state||state.disposed)return false;
  const snapshot=l16DestinationSnapshot(train),key=JSON.stringify(snapshot);
  if(state.key!==key){state.time=0;state.key=key;}state.snapshot=snapshot;
  for(const screen of state.screens.values())l16PaintDestination(screen,l16DestinationTokens(snapshot,screen.display),state.time);
  state.paintCount++;return true;
}
function l16TickDestination(train,dt) {
  const state=train && train._l16Destination;if(!state||state.disposed)return false;
  dt=Number.isFinite(dt)?Math.max(0,dt):0;state.time+=dt;state.acc+=dt;
  /* Lights are local to car0; train.dir has already changed the world basis in Train.update. */
  for(const ds of train.doorSets||[])if(ds.l16)for(const item of ds.l16.conditions)item.mesh.visible=l16ConditionVisible(item.condition,train,item.side,train.doorT||0);
  if(state.acc<.1)return false;state.acc%=.1;return l16UpdateDestination(train);
}
function l16DisposeDestination(train) {
  const state=train && train._l16Destination;if(!state||state.disposed)return;
  state.disposed=true;state.fontToken.owner=null;
  for(const item of state.meshes) {
    item.mesh.removeFromParent();item.mesh.geometry.dispose();
    const built=item.built;
    built.meshes=built.meshes.filter(m=>m!==item.mesh);built.conditions=built.conditions.filter(c=>c!==item);
    built.destinations=built.destinations.filter(d=>d!==item);
  }
  for(const screen of state.screens.values()){screen.material.dispose();screen.texture.dispose();screen.canvas.width=1;screen.canvas.height=1;}
  state.meshes.length=0;state.screens.clear();train._l16Destination=null;
}


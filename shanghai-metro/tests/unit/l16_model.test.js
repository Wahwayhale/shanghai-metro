/* L16 source fidelity + numerical geometry/UV/door clearance regression. No browser or build needed.
 * node tests/unit/l16_model.test.js [--inspect]
 */
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm'), crypto=require('crypto');
const THREE=require('three');
const {convertPack,generatedText,sourceManifest,DEFAULT_SOURCE}=require('../../scripts/convert-l16.js');
const root=path.resolve(__dirname,'../..'), result=convertPack();
const source=JSON.parse(fs.readFileSync(path.join(DEFAULT_SOURCE,'assets/mtr/16a02/16a02.bbmodel'),'utf8'));
const originalParts=JSON.parse(fs.readFileSync(path.join(DEFAULT_SOURCE,'assets/mtr/16a02/16a02.json'),'utf8')).parts;
const images=[];
class FakeImage { constructor(){images.push(this);} set src(value){this._src=value;if(this.onload)this.onload();} get src(){return this._src;} }
const canvases=[];
class FakeCanvas {
  constructor(){this.width=300;this.height=150;this.calls=[];this.context={canvas:this,clearRect:()=>{this.calls.length=0;},fillRect:()=>{},measureText:text=>({width:Array.from(text).length*30}),fillText:(text,x,y)=>this.calls.push({text,x,y,color:this.context.fillStyle,font:this.context.font})};canvases.push(this);}
  getContext(){return this.context;}
}
const ctx=vm.createContext({THREE,Image:FakeImage,console,document:{createElement:tag=>new FakeCanvas()},WORLD_UP:new THREE.Vector3(0,1,0)});
const trainSource=fs.readFileSync(path.join(root,'parts/50_train.js'),'utf8');
vm.runInContext(trainSource.slice(trainSource.indexOf('const BOGIE_HALF =')),ctx);
vm.runInContext(fs.readFileSync(path.join(root,'parts/51_l16_data.js'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(root,'parts/51_l16.js'),'utf8'),ctx);
const get=name=>vm.runInContext(name,ctx), L16=get('L16');
const geos=get('l16CarGeos'), build=get('l16BuildCar'), update=get('l16UpdateDoors'), addInterior=get('l16AddInterior');
const transform=get('l16TransformPoint'), partOn=get('l16PartOn'), variant=get('l16Variant');
const round=value=>Number(value.toFixed(6));
const boxData=b=>({min:b.min.toArray().map(round),max:b.max.toArray().map(round)});
function carBounds(r){const b=new THREE.Box3();for(const e of [...r.static,...r.leaves])b.union(e.geo.boundingBox);return b;}
const summary={source:result.data.source,cubes:source.elements.length,groups:result.data.groups.length,models:Object.keys(result.data.models).length,
  resolution:result.data.res,textures:result.data.textureInfo,doorOffsets:result.data.doorOffsets,railTop:L16.railTop,YF:L16.YF,cars:[]};
for(let k=1;k<=6;k++){const g=geos(k,6);summary.cars.push({k,bounds:boxData(carBounds(g)),leaves:g.leaves.length,triangles:[...g.static,...g.leaves].reduce((n,e)=>n+e.geo.index.count/3,0),
  hardware:g.instances.filter(p=>['shabi','shabi2','head','window','window2','chegou'].includes(p.part)).map(p=>({part:p.part,position:p.position,bounds:boxData(p.bounds)}))});}
if(process.argv.includes('--inspect')) {
  const first=geos(1,6);
  summary.headCubes=first.instances.filter(p=>p.part==='head').flatMap(p=>result.data.models.head.map(c=>({name:c.n,rotation:c.r,from:c.f,to:c.t,bounds:boxData(get('l16CubeBounds')(c,get('l16PartMatrix')(originalParts[p.partIndex],p.position),new THREE.Box3()))})));
  summary.wheelCubes=result.data.models.shabi.map(c=>({name:c.n,rotation:c.r,bounds:boxData(get('l16CubeBounds')(c,new THREE.Matrix4(),new THREE.Box3()))}));
  summary.displayCubes=Object.fromEntries([...new Set(originalParts.filter(p=>p.display).map(p=>p.name))].map(name=>[name,result.data.models[name]]));
  console.log(JSON.stringify(summary,null,2));process.exit(0);
}
let pass=0;const failures=[];
function ok(name,condition,detail){if(condition)pass++;else failures.push({name,detail});}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const near=(a,b,tol=1e-6)=>Math.abs(a-b)<=tol;
function sourcePoint(p,origin,rotation){let [x,y,z]=p.map((v,i)=>v-origin[i]);for(let a=0;a<3;a++){const angle=(rotation[a]||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);if(a===0)[y,z]=[y*c-z*s,y*s+z*c];if(a===1)[x,z]=[x*c+z*s,-x*s+z*c];if(a===2)[x,y]=[x*c-y*s,x*s+y*c];}return [x+origin[0],y+origin[1],z+origin[2]];}
function expectedPoint(c,p,position,mirror){let v=sourcePoint(p,c.o,c.r||[0,0,0]);for(const g of [...c.g].reverse())v=sourcePoint(v,g.slice(0,3),g.slice(3));if(mirror)v=[-v[0],v[1],-v[2]];return [-(v[0]+position[0])/16,v[1]/16+L16.YF,-(v[2]+position[1])/16];}
function expectedBounds(k){const b=new THREE.Box3();for(const part of result.data.parts){if(!partOn(part,k,6))continue;for(const pos of part.positions)for(const c of result.data.models[part.name])for(const x of [c.f[0],c.t[0]])for(const y of [c.f[1],c.t[1]])for(const z of [c.f[2],c.t[2]])b.expandByPoint(new THREE.Vector3(...expectedPoint(c,[x,y,z],pos,part.mirror)));}return b;}
ok('all 78 supplied source files have a manifest entry',result.manifest.files.length===78);
ok('all 545 original cubes retained',Object.values(result.data.models).flat().length===545);
ok('all 93 original groups retained',result.data.groups.length===93);
ok('all 118 raw parts and lists retained verbatim',eq(result.data.parts,originalParts)&&originalParts.length===118);
ok('original source-tree hash pinned',result.data.source.treeSha256==='7dea7bc44b94ccb0ea70823c17c3edbb9f3e1877dcc493a2d1c05b238781e60c');
ok('generated data is deterministic and current',fs.readFileSync(path.join(root,'parts/51_l16_data.js'),'utf8')===generatedText(result));
ok('recorded manifest matches each current source byte',eq(JSON.parse(fs.readFileSync(path.join(DEFAULT_SOURCE,'manifest.json'),'utf8')),sourceManifest(DEFAULT_SOURCE)));
ok('model remains unscaled',L16.SX===1&&L16.SY===1&&L16.SZ===1&&result.data.length===24);
ok('floor lift follows measured wheel bottom and real rail top',near(L16.YF,1.1775)&&summary.cars.every(c=>near(c.bounds.min[1],.24)));
ok('door offsets derive from original parts and slots',eq(result.data.doorOffsets,[-8.125,0,8.125])&&result.data.slots.slots.every(s=>eq(s.offsets.map(o=>o[2]),[-8.125,0,8.125])));
const expectedTextureHashes={n:'e1dd44dec07cbe47e18f3a759f3f22d74102a7833b92a8a2f189620af64bc75d',e:'5f45b12e6eea9d579caeafbb20560e6c676e77eaa9ad5a3c0e188b028c6fa8a5',d:'5b617b542b38084f68e6be4ae50440fb8c828a682c30e717276a98ed1c9e4ec2'};
for(const id of ['n','e','d']){const bytes=Buffer.from(result.textures[id],'base64');ok('original '+id+' 4096 atlas bytes',crypto.createHash('sha256').update(bytes).digest('hex')===expectedTextureHashes[id]&&result.data.textureInfo[id].width===4096&&result.data.textureInfo[id].height===4096);}
const byId=new Map(source.elements.map(e=>[e.uuid,e]));
const faces=['north','east','south','west','up','down'];
for(const cubes of Object.values(result.data.models))for(const c of cubes){const o=byId.get(c.id),inf=o.inflate||0;ok('cube '+c.id+' coordinates and UV retain source precision',eq(c.f,o.from.map(v=>v-inf))&&eq(c.t,o.to.map(v=>v+inf))&&c.u.every((u,i)=>eq(u,o.faces[faces[i]]?.texture==null?null:o.faces[faces[i]].uv)));}
/* UV test uses a synthetic non-square atlas region and 90-degree face rotation to catch flips/rotation loss. */
const cubeFn=get('l16Cube'), accFn=get('l16Accumulator');
for(const degrees of [0,90,180,270]){const c={id:'uv-probe',f:[0,0,0],t:[1,1,1],o:[0,0,0],r:[0,0,0],g:[],u:[[10,20,40,60],null,null,null,null,null],ur:[degrees,0,0,0,0,0]};const a=accFn();cubeFn(c,new THREE.Matrix4(),a);const uv=[[10,20],[40,20],[40,60],[10,60]],order=[0,3,1,2],turn=degrees/90;const expected=order.flatMap(i=>[uv[(i+turn)%4][0]/320,1-uv[(i+turn)%4][1]/320]);ok('UV rotation '+degrees+' exact expected face coordinates',eq(Array.from(a.uv),expected));}
const strength=get('l16FilterStrength');
ok('modulo car filter retained',strength('%2+1',1,6)===2&&strength('%2+1',2,6)===0&&strength('-1',6,6)===3);
ok('explicit whitelist beats modulo blacklist',partOn({whitelisted_cars:'1,2,-1,-2',blacklisted_cars:'%1'},1,6)&&!partOn({whitelisted_cars:'1,2,-1,-2',blacklisted_cars:'%1'},3,6));
ok('explicit blacklist beats modulo whitelist',!partOn({whitelisted_cars:'%1',blacklisted_cars:'-1'},6,6)&&partOn({whitelisted_cars:'%1',blacklisted_cars:'-1'},5,6));
ok('ordinary AI overrides an express parent route',variant({serviceKind:'普通车',route:{def:{id:'full16',stopPlan:'express',serviceKind:'大站车'}}})==='n');
ok('only explicit express route and kind select e',variant({route:{def:{id:'l16e'}}})==='e'&&variant({route:{def:{id:'full16',variant:'express'}}})==='e'&&variant({serviceKind:'大站车'})==='e'&&variant({route:{def:{id:'full16',variant:'main'}}})==='n');
ok('direct d never silently introduced',variant({serviceKind:'直达车',route:{def:{id:'full16',variant:'direct'}}})==='n');
for(let k=1;k<=6;k++){
  const r=geos(k,6), actual=carBounds(r), expected=expectedBounds(k);
  ok('car'+k+' independently transformed full bounds',actual.min.distanceTo(expected.min)<2e-6&&actual.max.distanceTo(expected.max)<2e-6,{actual:boxData(actual),expected:boxData(expected)});
  ok('car'+k+' has 24 leaves including inside panels',r.leaves.length===24,r.leaves.length);
  for(const side of [-1,1])for(let d=0;d<3;d++){
    const all=r.leaves.filter(l=>l.side===side&&l.doorIdx===d);
    ok('car'+k+' side'+side+' door'+d+' inner and outer paired leaves',all.length===4&&all.filter(l=>l.int).length===2&&all.filter(l=>l.dir===1).length===2&&all.filter(l=>l.dir===-1).length===2);
    for(const leaf of all){const b=leaf.geo.boundingBox,zc=(b.min.z+b.max.z)/2;ok('car'+k+' door'+d+' geometric slide direction away from opening',Math.sign(zc-leaf.doorZ)===leaf.dir);ok('car'+k+' door'+d+' full-open central 1.6m clear',b.max.z+leaf.dir*r.slide<=leaf.doorZ-0.8||b.min.z+leaf.dir*r.slide>=leaf.doorZ+0.8,{bounds:boxData(b),slide:leaf.dir*r.slide});}
  }
  for(const entry of [...r.static,...r.leaves]){
    const g=entry.geo,attrs=['position','normal','uv'];ok('car'+k+' geometry numeric and fully indexed',attrs.every(a=>Array.from(g.attributes[a].array).every(Number.isFinite))&&g.index.count%3===0&&Math.max(...g.index.array)<g.attributes.position.count);
    let correct=0,total=0;const p=g.attributes.position,n=g.attributes.normal;
    for(let i=0;i<g.index.count;i+=3){const ai=g.index.getX(i),bi=g.index.getX(i+1),ci=g.index.getX(i+2),a=new THREE.Vector3().fromBufferAttribute(p,ai),b=new THREE.Vector3().fromBufferAttribute(p,bi),c=new THREE.Vector3().fromBufferAttribute(p,ci),normal=new THREE.Vector3().fromBufferAttribute(n,ai);const cross=b.sub(a).cross(c.sub(a));if(cross.lengthSq()>1e-16){total++;if(cross.normalize().dot(normal)>.999)correct++;}}
    ok('car'+k+' triangle winding agrees with normals',correct===total,{correct,total});
  }
}
function makeTrain(serviceKind='普通车',lite=false){const train={carCount:6,serviceKind,doorT:0,doorSide:1,doorSets:[],cars:[]};for(let i=0;i<6;i++){const group=new THREE.Group(),built=build(train,group,i,{liteInterior:lite});train.cars.push({group});train.doorSets.push({l16:built});}return train;}
const train=makeTrain();
ok('only chosen atlas lazily allocated',images.length===1&&Object.keys(L16.tex).join(',')==='n');
const again=makeTrain();ok('same variant player and AI reuse atlas',images.length===1&&train.doorSets[0].l16.meshes[0].material.map===again.doorSets[0].l16.meshes[0].material.map);
const express=makeTrain('大站车');ok('express allocates one additional original atlas only',images.length===2&&Object.keys(L16.tex).sort().join(',')==='e,n'&&!L16.tex.d);
const motion=get('l16DoorMotion');ok('original PLUG_FAST early pop and 14u full travel',near(motion(0).pop,.01/16)&&near(motion(.1).pop,1.01/16)&&near(motion(1).slide,14/16)&&near(motion(.1).slide,14/16*Math.sin(Math.PI*.05)));
const blockers=[];
for(const side of [-1,1]){
  train.doorSide=side;
  for(let i=0;i<6;i++){
    const built=train.doorSets[i].l16;
    update(train,train.doorSets[i],1);built.group.updateMatrixWorld(true);
    for(const leaf of built.leaves)ok('car'+i+' side'+side+' inner/outer leaves track selected side',near(leaf.mesh.position.z,leaf.side===side?leaf.dir*.875:0)&&near(leaf.mesh.position.x,leaf.side*(leaf.side===side?1.01:.01)/16));
    for(const z of result.data.doorOffsets)for(const dz of [-.45,0,.45])for(const height of [.7,1.25,1.7]){
      const ray=new THREE.Raycaster(new THREE.Vector3(side*2.8,L16.YF+height,z+dz),new THREE.Vector3(-side,0,0),0,1.9);
      const meshes=built.meshes.filter(m=>m.visible),hits=ray.intersectObjects(meshes,false);
      if(hits.length)blockers.push({car:i,side,z:z+dz,height,points:hits.slice(0,2).map(h=>h.point.toArray().map(round))});
      ok('car'+i+' side'+side+' door'+z+' open aperture clear at '+dz+'/'+height,hits.length===0,hits.slice(0,2).map(h=>h.point.toArray().map(round)));
    }
    update(train,train.doorSets[i],0);built.group.updateMatrixWorld(true);
    for(const z of result.data.doorOffsets){const ray=new THREE.Raycaster(new THREE.Vector3(side*2.8,L16.YF+1.25,z+.25),new THREE.Vector3(-side,0,0),0,1.9);ok('car'+i+' side'+side+' door'+z+' closed leaves occupy aperture',ray.intersectObjects(built.leaves.map(l=>l.mesh),false).length>0);}
  }
}
const pose=get('trainBogiePose');
const straight={length:1000,poseAt:s=>({pos:new THREE.Vector3(s,0,0),tan:new THREE.Vector3(1,0,0),right:new THREE.Vector3(0,0,-1)}),cantAt:()=>0};
for(const direction of [1,-1]){
  train.dir=direction;
  const running=new THREE.Vector3(direction,0,0);
  for(const ds of train.doorSets){
    const outPos=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(),tan=new THREE.Vector3();
    pose(straight,500-direction*(12+ds.l16.i*24.35),0,direction,outPos,right,up,tan,false,7.4);
    ds.l16.group.position.copy(outPos);ds.l16.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,tan));
    ds.l16.group.updateMatrixWorld(true);update(train,ds,.6);
    ok('actual Train pose keeps local +Z facing running direction '+direction,new THREE.Vector3(0,0,1).applyQuaternion(ds.l16.group.quaternion).dot(running)>.999);
    for(const item of ds.l16.conditions){
      if(item.condition==='MOVING_FORWARDS')ok('front/taillight follows already rotated head1 '+direction,item.mesh.visible,{car:ds.l16.i,names:item.names});
      if(item.condition==='MOVING_BACKWARDS')ok('backwards alternate hidden after car rotation '+direction,!item.mesh.visible,{car:ds.l16.i,names:item.names});
      if(/^DOOR_/.test(item.condition))ok('door indicator follows selected physical side',item.mesh.visible===(item.condition.endsWith('OPEN')?item.side===train.doorSide:item.side!==train.doorSide));
      if(item.names.includes('headdd')&&item.mesh.visible){const center=item.mesh.geometry.boundingBox.getCenter(new THREE.Vector3()),world=ds.l16.group.localToWorld(center);ok('visible headlamp is ahead of rotated running cab '+direction,ds.l16.i===0&&world.clone().sub(ds.l16.group.position).dot(running)>0);}
      if(item.names.includes('taillll')&&item.mesh.visible){const center=item.mesh.geometry.boundingBox.getCenter(new THREE.Vector3()),world=ds.l16.group.localToWorld(center);ok('visible tail is on trailing cab '+direction,ds.l16.i===5&&world.clone().sub(ds.l16.group.position).dot(running)<0);}
    }
  }
}
for(const ds of train.doorSets){ds.l16.group.position.set(0,0,0);ds.l16.group.quaternion.identity();ds.l16.group.updateMatrixWorld(true);}
const cond=get('l16ConditionVisible');
ok('explicit head1IsFront remains supported',cond('MOVING_FORWARDS',{dir:-1,head1IsFront:true},1,0)&&!cond('MOVING_FORWARDS',{dir:1,head1IsFront:false},1,0)&&cond('MOVING_BACKWARDS',{dir:1,head1IsFront:false},1,0));
const {disposeSceneResources}=require('../../parts/69_resources.js');
const sharedGeo=again.doorSets[0].l16.leaves[0].mesh.geometry;
let disposedShared=false;sharedGeo.addEventListener('dispose',()=>{disposedShared=true;});
get('l16DisposeDestination')(again);
const disposal=disposeSceneResources(again.cars[0].group,[L16]);
ok('scene release keeps shared L16 atlas and geometry alive',!disposedShared&&disposal.disposed===0&&disposal.retained>0,disposal);
const lite=makeTrain('普通车',true);lite.doorT=.7;
for(let i=0;i<6;i++){const built=lite.doorSets[i].l16;ok('lite car'+i+' contains exterior leaves only',built.leaves.length===12&&!built.hasInterior);ok('upgrade car'+i+' adds original interior once',addInterior(lite,i)&&built.hasInterior&&built.leaves.length===24);const count=built.group.children.length;ok('upgrade car'+i+' is idempotent',!addInterior(lite,i)&&built.group.children.length===count);ok('upgrade car'+i+' synchronizes moving inside panels',built.leaves.filter(l=>l.int&&l.side===1).every(l=>near(l.mesh.position.z,l.dir*motion(.7).slide)));}
for(let i=0;i<6;i++)ok('all cars share slot/model coordinate contract',eq(Array.from(transform([.6725319,2.120468,-8.687],i,6)),[-.6725319,2.120468+L16.YF,8.687]));
const eye=get('l16CabEye')(train), cab=train.doorSets[0].l16;
cab.group.updateMatrixWorld(true);
ok('cab eye is a seated viewpoint inside the source room',near(eye.x,0)&&near(eye.y,2.60)&&near(eye.z,11.50)&&eye.z>10.75&&eye.z<12.6875);
const eyeHits=new THREE.Raycaster(eye,new THREE.Vector3(0,0,1),0,.35).intersectObjects(cab.meshes.filter(m=>m.visible),false);
ok('cab eye near forward volume clear',eyeHits.length===0,eyeHits.map(h=>h.point.toArray()));
/* Original cab is a room shell: retain its walls/floor; add equipment in its measured free volume. */
const originalHead=geos(1,6).instances.find(i=>i.part==='head'),headPlace=get('l16PartMatrix')(originalParts[originalHead.partIndex],originalHead.position);
const headBoxes=result.data.models.head.map(c=>({name:c.n,box:get('l16CubeBounds')(c,headPlace,new THREE.Box3())}));
ok('source rear bulkhead plane stays z10.75',headBoxes.some(c=>c.name==='driver_wall_1'&&near(c.box.min.z,10.75)&&near(c.box.max.z,10.75)));
ok('source cab floor remains y1.1775 ending at z12.6875',headBoxes.some(c=>near(c.box.max.y,L16.YF)&&near(c.box.max.z,12.6875)));
const cabTrain={cabDisplay:{t1:new THREE.Texture(),t2:new THREE.Texture(),t3:new THREE.Texture()}},equipment=get('l16BuildCab')(cabTrain);
cab.group.add(equipment.group);cab.group.updateMatrixWorld(true);
const equipmentBounds=new THREE.Box3().setFromObject(equipment.group);
ok('cab equipment only fits original room without generic floor/roof/walls',equipmentBounds.min.x>=-1.125&&equipmentBounds.max.x<=1.125&&equipmentBounds.min.z>10.75&&equipmentBounds.max.z<12.6875&&equipmentBounds.min.y>L16.YF&&equipmentBounds.max.y<2.55,boxData(equipmentBounds));
ok('cab exposes existing independent ATP HMI TCMS canvas textures',equipment.screens.length===3&&equipment.screens.every((m,i)=>m.material.map===cabTrain.cabDisplay['t'+(i+1)]));
ok('TCMS remains a real registered touch control',cabTrain.tcmsScreenMesh===equipment.screens[2]&&cabTrain._cabCtrlMap.TCMS_SCREEN.mesh===equipment.screens[2]);
ok('cab keeps all existing physical control action ids', ['REVERSER','MODE_KNOB','PANTO_BTN','HSCB_BTN','WIPER_KNOB','ATO_BTN_L','ATO_BTN_R','DISPATCH_CONFIRM','RADIO_CALL','DOOR_OPEN_L','DOOR_OPEN_R','DOOR_CLOSE','DOOR_REOPEN','HEADLIGHT_SW','CABLAMP_SW','DOOR_BYPASS','BYPASS_COVER','EB_BTN'].every(id=>cabTrain._cabCtrlMap[id]));
const driverCamera=new THREE.PerspectiveCamera(62,16/9,.05,100);driverCamera.position.copy(eye);driverCamera.quaternion.setFromEuler(new THREE.Euler(0,Math.PI,0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.02,0,0,'YXZ')));driverCamera.updateMatrixWorld(true);
for(const screen of equipment.screens){
 const bounds=[];for(let j=0;j<screen.geometry.attributes.position.count;j++)bounds.push(screen.localToWorld(new THREE.Vector3().fromBufferAttribute(screen.geometry.attributes.position,j)).project(driverCamera));
 ok(screen.name+' entire canvas readable in default desktop frustum',bounds.every(p=>Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z>-1&&p.z<1),bounds.map(p=>p.toArray()));
 const center=screen.getWorldPosition(new THREE.Vector3()),dir=center.clone().sub(eye).normalize(),ray=new THREE.Raycaster(eye,dir);const hits=ray.intersectObject(equipment.group,true);
 ok(screen.name+' center ray reaches screen before desk/bezel',hits.length>0&&hits[0].object===screen,hits.slice(0,2).map(h=>({name:h.object.name,point:h.point.toArray()})));
}
const mats=get('l16Materials')('n'),shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <emissivemap_fragment>'};mats.cabShell.onBeforeCompile(shader);
ok('head reverse neutralizes exterior RGB only after source alpha sample',shader.fragmentShader.indexOf('#include <map_fragment>')<shader.fragmentShader.indexOf('if (l16CabInward < -0.01) diffuseColor.rgb')&&shader.fragmentShader.includes('if (l16CabInward < -0.01) totalEmissiveRadiance'));
ok('head outside retains original atlas alpha and physical shading',mats.cabShell.map===mats.ext.map&&mats.cabShell.alphaTest===mats.ext.alphaTest&&mats.cabShell.roughness===mats.ext.roughness&&mats.cabShell.side===THREE.FrontSide);
for(const entry of cab.conditions.filter(e=>e.names.some(n=>/^(headdd|taillll|head_display_train_kind)$/.test(n)))){
 ok('exterior cab lamp/route badge is front-face only',entry.mesh.material===mats.outsideLight&&entry.mesh.material.side===THREE.FrontSide,entry.names);
 const g=entry.mesh.geometry,p=new THREE.Vector3().fromBufferAttribute(g.attributes.position,0),n=new THREE.Vector3().fromBufferAttribute(g.attributes.normal,0);
 p.add(new THREE.Vector3().fromBufferAttribute(g.attributes.position,3)).multiplyScalar(.5);
 ok('cab cannot see reversed external lamp/badge',new THREE.Raycaster(p.clone().addScaledVector(n,-.2),n,0,.4).intersectObject(entry.mesh,false).length===0,entry.names);
 ok('outside still sees original external lamp/badge',new THREE.Raycaster(p.clone().addScaledVector(n,.2),n.clone().negate(),0,.4).intersectObject(entry.mesh,false).length>0,entry.names);
}
const modelCab=geos(1,6).static.filter(e=>e.cabShell);ok('only original head exterior gets neutral reverse and separate bucket',modelCab.length===1&&modelCab[0].names.every(n=>n==='head_exterior'));
ok('Train dispatches L16 before generic room construction',trainSource.includes("if (model === 'L16') return l16BuildCab(this);"));
const viewSource=fs.readFileSync(path.join(root,'parts/75_view.js'),'utf8');ok('camera toggles equipment for driver and hides in exterior/free/walk modes',viewSource.includes("train.line.model !== 'L11' && train.line.model !== 'L16'")&&viewSource.includes('syncL11Cab(true)')&&viewSource.split('syncL11Cab(false)').length-1===3);
const visibilityBody=viewSource.slice(viewSource.indexOf('const syncL11Cab ='),viewSource.indexOf('  const pBoost ='));
for(const model of ['L16','L11']){const observed=vm.runInNewContext(visibilityBody+"syncL11Cab(true);const driving=train.cab.group.visible;syncL11Cab(false);({driving,external:train.cab.group.visible,extInterior:train.l11ExtInt.visible});",{train:{line:{model},cab:{group:{visible:false}},l11ExtInt:{visible:true}}});ok(model+' actual camera synchronizer shows driver equipment and hides exterior equipment',observed.driving===true&&observed.external===false&&observed.extInterior===true);}
summary.cabEquipment={bounds:boxData(equipmentBounds),screens:equipment.screens.map(m=>({name:m.name,position:m.getWorldPosition(new THREE.Vector3()).toArray()})),controls:cabTrain.cabControls.length};
cab.group.remove(equipment.group);
const anchors=get('l16StandingAnchors')();
for(let k=1;k<=6;k++)for(const anchor of anchors){
  const body=new THREE.Box3(new THREE.Vector3(anchor.x-.16,anchor.y+.12,anchor.z-.16),new THREE.Vector3(anchor.x+.16,anchor.y+1.75,anchor.z+.16));
  const overlaps=[];
  for(const inst of geos(k,6).instances){if(!inst.int||inst.leaf||inst.stage==='LIGHTS')continue;const part=originalParts[inst.partIndex],place=get('l16PartMatrix')(part,inst.position);for(const c of result.data.models[inst.part]){const box=get('l16CubeBounds')(c,place,new THREE.Box3());if(body.intersectsBox(box))overlaps.push({part:inst.part,cube:c.n,bounds:boxData(box)});}}
  ok('car'+k+' original vestibule standing body clears seats/poles',overlaps.length===0,{anchor,overlaps});
}
const destination=train._l16Destination,updateDestination=get('l16UpdateDestination'),tickDestination=get('l16TickDestination'),disposeDestination=get('l16DisposeDestination');
const expectedDisplays=[];for(let k=1;k<=6;k++)for(const part of originalParts)if(part.display&&partOn(part,k,6))for(const position of part.positions)expectedDisplays.push({k,part,position});
ok('every original display marker replaced exactly once',destination.meshes.length===expectedDisplays.length,{actual:destination.meshes.length,expected:expectedDisplays.length});
ok('both original display types present',destination.meshes.some(d=>d.screen.display.type==='DESTINATION')&&destination.meshes.some(d=>d.screen.display.type==='NEXT_STATION_UK'));
const sourceDisplayIds=new Set(originalParts.filter(p=>p.display).flatMap(p=>result.data.models[p.name].map(c=>c.id)));
for(let k=1;k<=6;k++)ok('car'+k+' display markers excluded from static atlas merge',geos(k,6).static.every(e=>e.geo.userData.l16CubeIds.every(id=>!sourceDisplayIds.has(id))));
for(const item of destination.meshes){
  const def=item.definition,part=originalParts[def.partIndex],cube=result.data.models[part.name][0],acc=accFn();
  cubeFn(cube,get('l16PartMatrix')(part,def.position),acc);
  const g=item.mesh.geometry;
  ok('display '+part.name+' preserves source vertex positions normals UV and winding',eq(Array.from(g.attributes.position.array),Array.from(new Float32Array(acc.position)))&&eq(Array.from(g.attributes.uv.array),Array.from(new Float32Array(acc.uv)))&&eq(Array.from(g.index.array),acc.index));
  ok('display '+part.name+' is private to this train',!Object.values(L16.geoCache).some(cache=>cache.static.some(e=>e.geo===g))&&g.userData.l16Destination);
  ok('display '+part.name+' honors original colors and scroll metadata',item.screen.display===part.display||eq(item.screen.display,part.display));
  const shader={vertexShader:'#include <uv_vertex>\n#include <begin_vertex>'};item.mesh.material.onBeforeCompile(shader);ok('display original UV uses exact separate canvas coordinate shader',shader.vertexShader.includes('vMapUv = l16DisplayUv;')&&shader.vertexShader.includes('transformed = vec3(l16DisplayPosition)')&&g.attributes.l16DisplayUv.count===g.attributes.uv.count);
  const pad=part.display.y_padding||0,sourceHeight=new THREE.Vector3().fromBufferAttribute(g.attributes.position,0).distanceTo(new THREE.Vector3().fromBufferAttribute(g.attributes.position,1));
  const displayHeight=new THREE.Vector3().fromBufferAttribute(g.attributes.l16DisplayPosition,0).distanceTo(new THREE.Vector3().fromBufferAttribute(g.attributes.l16DisplayPosition,1));
  ok('display '+part.name+' follows original height padding on rotated face',near(displayHeight,sourceHeight-pad,2e-6));
}
train.destination={zh:'滴水湖',en:'Dishui Lake'};train.line={name:'16号线'};train.route={stations:[{zh:'龙阳路',en:'Longyang Road'},{zh:'滴水湖',en:'Dishui Lake'}]};train.nextStation={zh:'惠南',en:'Huinan'};train.dir=1;
updateDestination(train);tickDestination(train,1);
const before=new Map([...destination.screens].map(([key,s])=>[key,{text:s.text,x:s.drawPositions[0],scroll:s.scrollOffset}]));
ok('destination text and original CJK/non-CJK colors painted',Array.from(destination.screens.values()).filter(s=>s.display.type==='DESTINATION').every(s=>s.text.includes('滴水湖')&&s.tokens[0].color==='#'+s.display.color_cjk&&s.tokens[1].color==='#FF0000'));
ok('next-station UK uses original language template',Array.from(destination.screens.values()).filter(s=>s.display.type==='NEXT_STATION_UK').every(s=>s.text.includes('下一站：惠南。')&&s.text.includes('The next station is Huinan.')));
tickDestination(train,.5);ok('original scrolling moves left with elapsed simulation time',Array.from(destination.screens).every(([key,s])=>s.drawPositions[0]<before.get(key).x&&s.scrollOffset>before.get(key).scroll));
train.destination={zh:'龙阳路',en:'Longyang Road'};updateDestination(train);ok('setDestination refresh resets content and scroll',Array.from(destination.screens.values()).filter(s=>s.display.type==='DESTINATION').every(s=>s.text.includes('龙阳路')&&!s.text.includes('滴水湖')&&s.scrollOffset===0));
train.doorOpen=true;train.nextStation={zh:'罗山路',en:'Luoshan Road'};updateDestination(train);ok('arrived next-station state refreshes interior text',Array.from(destination.screens.values()).filter(s=>s.display.type==='NEXT_STATION_UK').every(s=>s.text.includes('罗山路 到了')&&s.text.includes('This station is Luoshan Road.')));
ok('matching size/color displays share only within this train',destination.screens.size<destination.meshes.length&&!Array.from(destination.screens.values()).some(s=>Array.from(express._l16Destination.screens.values()).some(e=>e.texture===s.texture||e.material===s.material)));
let disposedGeometries=0,disposedTextures=0,disposedMaterials=0;
for(const item of destination.meshes)item.mesh.geometry.addEventListener('dispose',()=>disposedGeometries++);
for(const screen of destination.screens.values()){screen.texture.addEventListener('dispose',()=>disposedTextures++);screen.material.addEventListener('dispose',()=>disposedMaterials++);}
const expectedMeshes=destination.meshes.length,expectedScreens=destination.screens.size;
disposeDestination(train);disposeDestination(train);ok('destination disposal releases each owned resource once',disposedGeometries===expectedMeshes&&disposedTextures===expectedScreens&&disposedMaterials===expectedScreens&&destination.fontToken.owner===null&&train._l16Destination===null);
ok('disposed display tick cannot revive resources',!tickDestination(train,.5)&&!updateDestination(train)&&train._l16Destination===null);
const terminalDisplay=originalParts.find(p=>p.display && p.display.type==='NEXT_STATION_UK').display;
/* Fixed upstream ModelTrainBase.java @2525e231c97a973af6272ff8a125606b64a5ace6 L224-L251.
 * In-transit terminal instructions are an original-pack quirk, intentionally preserved.
 */
const originalLang=JSON.parse(fs.readFileSync(path.join(DEFAULT_SOURCE,'assets/mtr/lang/zh_cn.json'),'utf8'));
function upstreamNextUk(snapshot){
  const station=snapshot.next,last=snapshot.destination;
  const isTerminating=!!(last && station.zh===last.zh && snapshot.nextRoute==null);
  const output=[];
  for(const [cjk,suffix] of [[true,'_cjk'],[false,'']]){
    const names=cjk?[snapshot.route.zh,last.zh,station.zh]:[snapshot.route.en,last.en,station.en];
    const format=(name,args)=>{let index=0;return originalLang['gui.mtr.london_train_'+name+'_announcement'+suffix].replace(/%s/g,()=>args[index++]);};
    const messages=[];
    if(!isTerminating)messages.push(format('route',names.slice(0,2)));
    messages.push(format(snapshot.arrived?'this_station':'next_station',[names[2]]));
    if(isTerminating)messages.push(format('terminating',[names[2]]));
    output.push((cjk?'':'   ')+messages.join(' '));
  }
  return output;
}
for(const arrived of [false,true])for(const terminal of [false,true])for(const nextRoute of [null,{routeName:'接续交路'}]){
  const snapshot={destination:{zh:'滴水湖',en:'Dishui Lake'},next:terminal?{zh:'滴水湖',en:'Dishui Lake'}:{zh:'惠南',en:'Huinan'},route:{zh:'16号线',en:'Line 16'},arrived,interchange:[],nextRoute};
  const actual=Array.from(get('l16DestinationTokens')(snapshot,terminalDisplay),t=>t.text),expected=upstreamNextUk(snapshot);
  ok('NEXT_UK matches fixed upstream algorithm arrived='+arrived+' terminal='+terminal+' nextRoute='+!!nextRoute,eq(actual,expected),{actual,expected});
}
const waiting=[];ctx.L16_LCD={ensureFonts:()=>({then:callback=>waiting.push(callback)})};
const retired={},retiredState=get('l16DestinationState')(retired),retiredToken=retiredState.fontToken;
ok('pending original font owns only detachable token',retiredToken.owner===retired&&waiting.length===1);
disposeDestination(retired);waiting.shift()({status:'loaded',failures:[]});
ok('font completion after disposal cannot restore retired train',retiredToken.owner===null&&retired._l16Destination===null&&retiredState.paintCount===0);
const active={},activeState=get('l16DestinationState')(active);waiting.shift()({status:'loaded',failures:[]});
ok('font completion repaints active train and releases owner',activeState.fontStatus==='loaded'&&activeState.paintCount===1&&activeState.fontToken.owner===null);
disposeDestination(active);delete ctx.L16_LCD;
summary.destination={meshes:expectedMeshes,screens:expectedScreens,types:expectedDisplays.reduce((out,d)=>(out[d.part.display.type]=(out[d.part.display.type]||0)+1,out),{})};
summary.cabEye=eye.toArray();summary.standingAnchors=Array.from(anchors);summary.openRayCount=324;
console.log(JSON.stringify({pass,fail:failures.length,failures:failures.slice(0,45),blockers:blockers.slice(0,24),summary},null,2));
process.exit(failures.length?1:0);

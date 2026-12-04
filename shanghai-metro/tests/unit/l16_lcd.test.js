/* Original shLCD rendering/route/resource tests.
 * node tests/unit/l16_lcd.test.js
 * node tests/unit/l16_lcd.test.js --browser  (also native Canvas + source fonts; no build) */
'use strict';
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const crypto=require('crypto');
const THREE=require('three');
const root=path.resolve(__dirname,'../..');
const runtime=fs.readFileSync(path.join(root,'parts/51_l16_lcd.js'),'utf8');
const generated=fs.readFileSync(path.join(root,'parts/51_l16_lcd_data.js'),'utf8');
let pass=0; const failed=[];
function check(name,fn) {try{fn();pass++;}catch(e){failed.push({name,error:e.stack});}}
function mockContext() {
  const operations=[];
  const c={font:'12px sans-serif',fillStyle:'black',strokeStyle:'black',operations,
    measureText(text){const size=Number((this.font.match(/([\d.]+)px/)||[])[1])||12;return {width:Array.from(String(text)).reduce((sum,ch)=>sum+(/[\u2e80-\u9fff]/.test(ch)?size:size*0.53),0),fontBoundingBoxAscent:size*0.9,fontBoundingBoxDescent:size*0.23};},
    getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:0};}
  };
  for(const name of ['fillText','fillRect','beginPath','moveTo','lineTo','closePath','fill','stroke','ellipse','quadraticCurveTo','transform','setTransform']) c[name]=function(...args){
    for(const n of args) if(typeof n==='number') assert(Number.isFinite(n),name+' has nonfinite coordinate');
    operations.push({name,args,color:this.fillStyle,font:this.font});
  };
  return c;
}
function fixture(extra={}) {
  const stations=[
    {zh:'龙阳路',en:'Longyang Road',stopS:0,tr:['2','7','18']},
    {zh:'华夏中路',en:'Huaxia Middle Road',stopS:1000,tr:['13']},
    {zh:'罗山路',en:'Luoshan Road',stopS:2000,tr:['11']},
    {zh:'周浦东',en:'Zhoupu East',stopS:3000,tr:[]},
    {zh:'滴水湖',en:'Dishui Lake',stopS:4000,tr:[]}
  ];
  return Object.assign({line:{model:'L16',badge:'16',name:'16号线',color:0x98d1c0},route:{def:{id:'full16',dwell:30},stations},destination:stations[4],carCount:6,cars:[],dir:1,doorSide:1,doorT:0,_l16Motion:{s:500,v:12}},extra);
}
function setup(options={}) {
  const canvases=[],fonts=[],warnings=[],pending=[];
  class FakeFont {constructor(family,url,config){this.family=family;this.url=url;this.config=config;fonts.push(this);}load(){
    if(options.deferred) return new Promise((resolve,reject)=>pending.push({resolve:()=>resolve(this),reject}));
    return options.failFonts?Promise.reject(new Error('deliberate font failure')):Promise.resolve(this);
  }}
  const sandbox={THREE,Promise,LINES:[{badge:'2',name:'2号线',en:'Line 2',color:'#8CC63F'},{badge:'16',name:'16号线',en:'Line 16',color:'#6FC7B4'},{badge:'CF',name:'磁浮线',en:'Maglev',color:'#008187'}],console:{warn:x=>warnings.push(x)},G:{targetIdx:1,stopState:'run',s:500,v:12,ato:false},
    document:{createElement:()=>{const ctx=mockContext();const canvas={width:0,height:0,getContext:()=>ctx};canvases.push(canvas);return canvas;},fonts:{add:()=>{}}},
    l16TransformPoint:p=>[-p[0],p[1]+0.42,-p[2]]};
  if(!options.noFontApi) sandbox.FontFace=FakeFont;
  const context=vm.createContext(sandbox);
  // Match filename sort order: runtime precedes the data file.
  vm.runInContext(runtime,context,{filename:'51_l16_lcd.js'});
  vm.runInContext(generated,context,{filename:'51_l16_lcd_data.js'});
  return {context,api:vm.runInContext('L16_LCD',context),data:vm.runInContext('L16_LCD_DATA',context),canvases,fonts,warnings,pending};
}
const texts=(d,side=0)=>d.screens[side].ctx.operations.filter(x=>x.name==='fillText');
const clear=d=>d.screens.forEach(s=>s.ctx.operations.length=0);
const includes=(d,text,side=0)=>texts(d,side).some(op=>op.args[0]===text);
const state=d=>[d.left.parts[d.left.index][0],d.right && d.right.parts[d.right.index][0],d.map && d.map.parts[d.map.index][0]];
async function main() {
  const s=setup({deferred:true}),t=fixture({isPlayer:true}),a=s.api;
  check('data declarations do not decode fonts or allocate canvases',()=>assert.deepStrictEqual([s.fonts.length,s.canvases.length],[0,0]));
  check('non-L16 train cannot allocate displays',()=>{assert.strictEqual(a.build(fixture({line:{model:'L3'}}),new THREE.Group(),0),null);assert.strictEqual(s.fonts.length,0);});
  for(let i=0;i<6;i++) {const g=new THREE.Group();t.cars.push({group:g});a.build(t,g,i);}
  const d=t._l16Displays;
  check('six coaches share exactly two textures and two canvases',()=>{assert.strictEqual(s.canvases.length,2);assert.strictEqual(new Set([...d.cars.values()].flatMap(c=>c.meshes.map(m=>m.material.map))).size,2);});
  check('font loading is lazy and uses all four embedded original files',()=>{assert.strictEqual(s.fonts.length,4);assert(s.fonts.every(f=>f.url.startsWith('url("data:font/')));});
  check('both screens use native original dimensions',()=>assert.deepStrictEqual(Array.from(d.screens,x=>[x.width,x.height,x.canvas.width,x.canvas.height]).flat(),[1692,282.75204,1692,283,1692,282.75204,1692,283]));
  check('original drawScreen paints bilingual upcoming screen and attribution',()=>{assert(includes(d,'即将到达'));assert(includes(d,'Coming next'));assert(includes(d,'华夏中路'));assert(includes(d,'V2024.5'));assert(includes(d,'Code by Jeffreyg1228 & Design by Lyt'));});
  check('original route panel retains source colors and source font sizes',()=>{assert(texts(d).some(x=>x.args[0]==='华夏中路' && x.font.includes('62px')));assert(d.screens[0].ctx.operations.some(x=>x.name==='fillRect' && x.color==='rgba(152,209,192,1)' && x.args[2]===564));});
  check('route interchange data reads actual project tr field',()=>assert.strictEqual(d.snapshot.routeInfo.stationInfoList[0].interchangeInfo.length,3));
  check('transfer labels preserve catalog names and sRGB colors',()=>{const routes=d.snapshot.routeInfo.stationInfoList[0].interchangeInfo;assert.strictEqual(routes[0].name,'2号线|Line 2');assert.strictEqual(routes[0].color.css(),'rgba(140,198,63,1)');});
  check('non-numbered interchange and current-line exclusion use catalog identity',()=>{const tr=fixture();tr.route.stations[0].tr=['磁浮线','16号线'];const routes=a.routeSnapshot(tr).routeInfo.stationInfoList[0].interchangeInfo;assert.strictEqual(routes.length,1);assert.strictEqual(routes[0].name,'磁浮线|Maglev');});
  check('station platform number is never invented',()=>assert(d.snapshot.routeInfo.stationInfoList.every(x=>x.platformName==='')));
  for(const [side,slot] of s.data.slots.slots.entries()) {
    const mesh=d.cars.get(0).meshes[side],p=mesh.geometry.attributes.position;
    check('side '+side+' preserves all three original sloped slot quads',()=>{
      assert.strictEqual(p.count,12);assert.strictEqual(mesh.geometry.index.count,18);
      const normals=mesh.geometry.attributes.normal;
      slot.offsets.forEach((offset,j)=>slot.pos[0].forEach((v,k)=>{
        const vertex=j*4+k, expected=[-(v[0]+offset[0]),v[1]+offset[1]+0.42,-(v[2]+offset[2])];
        expected.forEach((x,axis)=>{const n=normals.getComponent(vertex,axis);assert(Math.abs(p.array[vertex*3+axis]-(x+n*0.002))<1e-6);});
      }));
      assert(Math.abs(p.getY(0)-p.getY(1))>0.13);
    });
    check('side '+side+' original UV order is not mirrored',()=>assert.deepStrictEqual(Array.from(mesh.geometry.attributes.uv.array.slice(0,8)),[0,1,0,0,1,0,1,1]));
    check('side '+side+' uses cabin-facing winding, one-sided rendering and robust depth separation',()=>{
      assert.strictEqual(mesh.material.side,THREE.FrontSide);assert.strictEqual(mesh.material.polygonOffset,true);
      for(let quad=0;quad<3;quad++) {
        const start=quad*4,center=new THREE.Vector3(),normal=new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.normal,start);
        for(let k=0;k<4;k++)center.add(new THREE.Vector3().fromBufferAttribute(p,start+k));center.multiplyScalar(0.25);
        assert(Math.abs(normal.length()-1)<1e-6);assert(normal.x*(-Math.sign(center.x))>0.5);
        for(const tri of [[start,start+1,start+2],[start,start+2,start+3]]) {
          const [ia,ib,ic]=tri,a=new THREE.Vector3().fromBufferAttribute(p,ia),b=new THREE.Vector3().fromBufferAttribute(p,ib),c=new THREE.Vector3().fromBufferAttribute(p,ic);
          const winding=b.sub(a).cross(c.sub(a)).normalize();assert(winding.dot(normal)>0.999);
        }
        const inward=new THREE.Vector3(-Math.sign(center.x),0,0),insideOrigin=center.clone().addScaledVector(normal,0.25),outsideOrigin=center.clone().addScaledVector(normal,-0.25);
        const front=new THREE.Raycaster(insideOrigin,normal.clone().negate(),0.01,0.5).intersectObject(mesh,false);
        const back=new THREE.Raycaster(outsideOrigin,normal,0.01,0.5).intersectObject(mesh,false);
        assert(normal.dot(inward)>0);assert(front.length>0);assert.strictEqual(back.length,0);
      }
    });
  }
  check('repeat build is idempotent',()=>{const count=t.cars[0].group.children.length;a.build(t,t.cars[0].group,0);assert.strictEqual(t.cars[0].group.children.length,count);});
  check('dt=0 freezes cycle state and avoids repaint',()=>{const before=d.paintCount,old=state(d);a.tick(t,0);assert.deepStrictEqual(state(d),old);assert.strictEqual(d.paintCount,before);});
  check('unchanged display is not uploaded every frame',()=>{const before=d.paintCount;for(let i=0;i<100;i++) a.tick(t,0.01);assert.strictEqual(d.paintCount,before);});
  clear(d);a.tick(t,4.01);
  check('5s switches left English and right full map',()=>{assert.deepStrictEqual(state(d),[false,'full_route_map',true]);assert(includes(d,'Bound for'));assert(!includes(d,'Coming next'));assert(includes(d,'华'));});
  clear(d);a.tick(t,5);
  check('full map CJK cycle switches independently after 5s',()=>{assert.deepStrictEqual(state(d),[true,'full_route_map',false]);assert(includes(d,'Huaxia Middle Road'));assert(d.screens[0].ctx.operations.some(x=>x.name==='transform'));});
  clear(d);a.tick(t,5);
  check('15s right cycle returns to upcoming screen',()=>{assert.strictEqual(state(d)[1],'coming_next');assert(includes(d,'Coming next'));});
  const u=fixture();a.build(u,new THREE.Group(),0);a.tick(u,11.2);
  const v=fixture();a.build(v,new THREE.Group(),0);for(let i=0;i<112;i++) a.tick(v,0.1);
  check('one large dt equals many small ticks including map-entry phase',()=>{assert.deepStrictEqual(state(u._l16Displays),state(v._l16Displays));assert(Math.abs(u._l16Displays.map.time-v._l16Displays.map.time)<1e-7);});
  s.context.G.targetIdx=2;s.context.G.s=2000;s.context.G.v=0;s.context.G.stopState='dwell';t.doorT=1;clear(d);a.tick(t,0.21);
  check('arrived state fixes right screen and shows next station on left',()=>{assert.strictEqual(d.snapshot.status,'arrived');assert.strictEqual(d.right,null);assert(includes(d,'已到达'));assert(includes(d,'This station'));assert(includes(d,'Luoshan Road'));assert(texts(d).some(x=>x.args[0]==='Zhoupu East' && x.args[1]<564));});
  check('real platform identifier is preserved if provided',()=>{t.route.stations[2].platformName='4';a.update(t);assert(includes(d,'4'));assert.strictEqual(d.snapshot.routeInfo.stationInfoList[2].platformName,'4');});
  check('whole unused door side produces no false warning',()=>{assert.deepStrictEqual(Array.from(a.doorWarnings(Object.assign({},t,{doorLeftOpen:[true,true,true,true,true,true],doorRightOpen:[false,false,false,false,false,false]}))),[]);});
  t.doorLeftOpen=[true,false,true,true,true,true];t.doorRightOpen=[false,false,false,false,false,false];clear(d);a.update(t);
  check('original partial-car door warning renders Chinese and English',()=>{assert.deepStrictEqual(Array.from(d.snapshot.doorOpenInfo),[1,false]);assert(texts(d).some(x=>x.args[0].includes('2(左)')));assert(texts(d).some(x=>x.args[0].includes('2(Left)')));});
  check('project isolated-door identifiers map to open side',()=>assert.deepStrictEqual(Array.from(a.doorWarnings(fixture({doorSide:-1}),{isolatedDoors:['3-2','3-1','6-1']})),[2,true,5,true]));
  const express=fixture({stopPlan:[0,2,4]});express.route.stations[1].served=false;express.route.stations[3].served=false;
  check('express skips unserved stations and remaps upcoming index',()=>{const snap=a.routeSnapshot(express);assert.deepStrictEqual(Array.from(snap.routeInfo.stationInfoList,x=>x.sourceIndex),[0,2,4]);assert.strictEqual(snap.nextIndex,1);});
  express.ai={idx:1,s:500,v:12,dir:1,state:'run',serviceKind:'普通车',service:{served:[0,1,2,3,4]}};
  check('ordinary AI ignores player route express plan',()=>{const snap=a.routeSnapshot(express);assert.deepStrictEqual(Array.from(snap.routeInfo.stationInfoList,x=>x.sourceIndex),[0,1,2,3,4]);});
  express.ai.serviceKind='大站车';express.ai.service.served=[0,2,4];
  check('AI express uses its own timetable served indices',()=>assert.deepStrictEqual(Array.from(a.routeSnapshot(express).routeInfo.stationInfoList,x=>x.sourceIndex),[0,2,4]));
  function asPlayer(tr,fields) {
    const oldG=s.context.G,oldPlayer=tr.isPlayer,oldAi=tr.ai;
    s.context.G=Object.assign({targetIdx:1,stopState:'run',s:500,v:12,ato:false},fields);tr.isPlayer=true;tr.ai=null;
    try {return a.routeSnapshot(tr);} finally {s.context.G=oldG;tr.isPlayer=oldPlayer;tr.ai=oldAi;}
  }
  const indices=snapshot=>Array.from(snapshot.routeInfo.stationInfoList,st=>st.sourceIndex);
  const takeover=fixture({serviceKind:'大交路'});takeover.route.stations=takeover.route.stations.slice(0,4);takeover.destination=takeover.route.stations[3];
  takeover.route.def.stopPlan=[0,2,3];takeover.route.stations[1].served=false;
  const ordinaryService={served:[0,1,2,3],stops:[0,1,2,3].map(idx=>({idx,dwell:40}))};
  takeover.ai={idx:1,s:500,v:12,dir:1,state:'run',serviceKind:'普通车',service:ordinaryService};
  const beforeTakeover=a.routeSnapshot(takeover);
  const afterTakeover=asPlayer(takeover,{targetIdx:1,activeService:ordinaryService,stopPlan:new Set([0,2,3]),serviceKind:'普通车'});
  check('same ordinary AI train retains complete stationInfoList after player takeover on express route',()=>{assert.deepStrictEqual(indices(afterTakeover),[0,1,2,3]);assert.strictEqual(JSON.stringify(afterTakeover.routeInfo.stationInfoList),JSON.stringify(beforeTakeover.routeInfo.stationInfoList));});
  check('ordinary AI takeover preserves next index and destination',()=>{assert.strictEqual(beforeTakeover.nextIndex,1);assert.strictEqual(afterTakeover.nextIndex,beforeTakeover.nextIndex);assert.strictEqual(afterTakeover.routeInfo.destination,beforeTakeover.routeInfo.destination);});
  check('current-service stops restore positive dwell at route-level skipped stations',()=>assert.strictEqual(afterTakeover.routeInfo.stationInfoList[1].platformDwellTime,40));
  check('ordinary player service without a legacy plan ignores express route fallback',()=>assert.deepStrictEqual(indices(asPlayer(takeover,{stopPlan:null,activeService:null,serviceKind:'普通车'})),[0,1,2,3]));
  check('current player Set stopPlan is honored and keeps station zero',()=>{const plan=new Set([0,2,3]);const snap=asPlayer(takeover,{targetIdx:0,stopPlan:plan});assert.deepStrictEqual(indices(snap),[0,2,3]);assert.strictEqual(snap.nextIndex,0);assert.deepStrictEqual(Array.from(plan),[0,2,3]);});
  check('current service Set plan overrides stale route and player plans',()=>assert.deepStrictEqual(indices(asPlayer(express,{activeService:{served:new Set([0,1,4])},stopPlan:new Set([0,2,4])})),[0,1,4]));
  check('current service boolean mask restores explicitly served route-level skips',()=>assert.deepStrictEqual(indices(asPlayer(express,{activeService:{served:[true,true,false,true,false]},stopPlan:new Set([0,2,4])})),[0,1,3]));
  check('legacy player boolean mask uses exact true membership',()=>assert.deepStrictEqual(indices(asPlayer(express,{stopPlan:[true,false,false,true,false]})),[0,3]));
  check('explicit empty current-service array remains no_route',()=>assert.strictEqual(asPlayer(express,{activeService:{served:[]},stopPlan:new Set([0,2,4])}).status,'no_route'));
  check('explicit empty current-service Set remains no_route',()=>assert.strictEqual(asPlayer(express,{activeService:{served:new Set()},stopPlan:[0,2,4]}).routeInfo,null));
  check('explicit empty legacy player Set remains no_route',()=>assert.strictEqual(asPlayer(express,{stopPlan:new Set()}).routeInfo,null));
  check('current timetable stops are authoritative when served field is absent',()=>assert.deepStrictEqual(indices(asPlayer(express,{activeService:{stops:[{idx:0,dwell:0},{idx:1,dwell:32},{idx:4,dwell:40}]},stopPlan:new Set([0,2,4])})),[0,1,4]));
  check('express player uses actual service rather than old array or route served flags',()=>assert.deepStrictEqual(indices(asPlayer(express,{serviceKind:'大站车',activeService:{served:[0,3,4]},stopPlan:new Set([0,2,4])})),[0,3,4]));
  const reverseService=fixture({dir:-1,destination:null});reverseService.destination=reverseService.route.stations[0];
  check('descending actual-service plan is reversed exactly once',()=>{const snap=asPlayer(reverseService,{targetIdx:2,s:2500,activeService:{dir:-1,served:[4,2,0]},stopPlan:new Set([0,1,4])});assert.deepStrictEqual(indices(snap),[4,2,0]);assert.strictEqual(snap.nextIndex,1);assert.strictEqual(snap.routeInfo.destination,'龙阳路|Longyang Road');});
  check('forward current-service destination changes truncate actual served stations',()=>{const tr=fixture();tr.destination=tr.route.stations[2];const snap=asPlayer(tr,{targetIdx:0,activeService:{served:[0,1,2,3,4]},stopPlan:new Set([0,4])});assert.deepStrictEqual(indices(snap),[0,1,2]);assert.strictEqual(snap.nextIndex,0);assert.strictEqual(snap.routeInfo.destination,'罗山路|Luoshan Road');});
  check('reverse current-service destination changes do not reorder or omit zero',()=>{reverseService.destination=reverseService.route.stations[2];assert.deepStrictEqual(indices(asPlayer(reverseService,{targetIdx:2,activeService:{served:[4,3,2,1,0]}})),[4,3,2]);reverseService.destination=reverseService.route.stations[0];assert.deepStrictEqual(indices(asPlayer(reverseService,{targetIdx:0,activeService:{served:[4,3,2,1,0]}})),[4,3,2,1,0]);});
  check('normalizing service plans never mutates source order or route served flags',()=>{assert.deepStrictEqual(ordinaryService.served,[0,1,2,3]);assert.strictEqual(takeover.route.stations[1].served,false);assert.deepStrictEqual(takeover.route.def.stopPlan,[0,2,3]);});
  const reversed=fixture({dir:-1,destination:null,idx:3,_l16Motion:{s:3500,v:12}});
  check('reverse train destination and station order are reversed',()=>{const snap=a.routeSnapshot(reversed);assert.deepStrictEqual(Array.from(snap.routeInfo.stationInfoList,x=>x.sourceIndex),[4,3,2,1,0]);assert.strictEqual(snap.routeInfo.destination,'龙阳路|Longyang Road');assert.strictEqual(snap.nextIndex,1);});
  check('AI does not inherit player target, arrival or driving mode',()=>{const snap=a.routeSnapshot(u);assert.strictEqual(snap.status,'on_route');assert.strictEqual(snap.nextIndex,1);});
  check('short-turn destination truncates at the chosen terminal',()=>{const short=fixture();short.destination=short.route.stations[2];assert.strictEqual(a.routeSnapshot(short).routeInfo.stationInfoList.length,3);});
  const rightNames=side=>texts(d,side).filter(x=>x.args[0].length===1 && /[\u4e00-\u9fff]/.test(x.args[0])).map(x=>x.args[0]);
  t.l16Status='waiting_for_departure';clear(d);a.update(t);
  check('waiting state uses full map with opposite reading directions on each side',()=>{assert.strictEqual(d.right,null);assert(d.map);assert.notDeepStrictEqual(rightNames(0),rightNames(1));});
  t.l16Status='returning_to_depot';clear(d);a.update(t);
  check('returning-to-depot state preserves original tip',()=>assert(texts(d).some(x=>x.args[0].includes('回库车') || x.args[0].includes('returning to depot'))));
  const empty=fixture({route:{stations:[],def:{}}});a.build(empty,new THREE.Group(),0);
  check('no route renders original blue error screen',()=>{assert(includes(empty._l16Displays,':('));assert(empty._l16Displays.screens[0].ctx.operations.some(x=>x.name==='fillRect' && x.color==='rgba(0,0,170,1)'));});
  check('returning-to-depot snapshot retains original terminal/depot-only route',()=>{assert.strictEqual(d.snapshot.nextIndex,1);assert.deepStrictEqual(Array.from(d.snapshot.routeInfo.stationInfoList,x=>x.stationName),['滴水湖|Dishui Lake','车厂|Depot']);});
  check('converter defaults to archived repository source and reproduces output byte-for-byte',()=>{const converter=require('../../scripts/convert-l16-lcd');assert.strictEqual(converter.DEFAULT_SOURCE,path.join(root,'assets/l16-source'));assert.strictEqual(converter.render().code,generated);});
  check('generated source hashes verify original full font bytes',()=>{for(const f of s.data.fonts){const rel='assets/mtr/shlcd/fonts/'+f.file;const bytes=Buffer.from(f.url.split(',')[1],'base64');assert.strictEqual(bytes.length,f.bytes);assert.strictEqual(crypto.createHash('sha256').update(bytes).digest('hex'),s.data.sourceHashes[rel]);}});
  check('generated drawScreen retains whole original function body after Java syntax adaptation',()=>{const converter=require('../../scripts/convert-l16-lcd');const raw=fs.readFileSync(path.join(root,'assets/l16-source/assets/mtr/shlcd/draw.js'),'utf8');const expected=converter.javaToJs(raw);const start=expected.indexOf('function drawScreen('),end=expected.indexOf(String.fromCharCode(10)+'function drawLeftPart(',start);assert.strictEqual(a.source().drawScreen.toString().trim(),expected.slice(start,end).trim());});
  check('LCD conversion removes source formatting whitespace but preserves string contents',()=>{
    const converter=require('../../scripts/convert-l16-lcd');
    const input='/**\r\n * @param {Number} x \r\n */\r\n \t\r\nfunction value(){return " keep  ";}\r';
    const converted=converter.javaToJs(input);
    assert(!/[\r]/.test(converted));assert(!/[ \t]+$/m.test(converted));
    assert.strictEqual(vm.runInNewContext(input+'\nvalue()'),vm.runInNewContext(converted+'\nvalue()'));
    assert(!/[\r]/.test(generated));assert(!/[ \t]+$/m.test(generated));
  });
  const beforeFont=d.paintCount;s.pending.forEach(x=>x.resolve());await a.ensureFonts();await Promise.resolve();
  check('asynchronous font completion forces live display redraw',()=>{assert.strictEqual(d.fontStatus,'loaded');assert(d.paintCount>beforeFont);});
  const second=u._l16Displays,firstTextures=d.screens.map(x=>x.texture);let disposed=0;firstTextures.forEach(x=>x.addEventListener('dispose',()=>disposed++));let otherDisposed=0;second.screens.forEach(x=>x.texture.addEventListener('dispose',()=>otherDisposed++));
  const geos=[...d.cars.values()].flatMap(c=>c.meshes.map(m=>m.geometry));let geoDisposed=0;geos.forEach(g=>g.addEventListener('dispose',()=>geoDisposed++));a.dispose(t);a.dispose(t);
  check('dispose is idempotent and releases own geometry/textures',()=>{assert.strictEqual(disposed,2);assert.strictEqual(geoDisposed,12);assert.strictEqual(t._l16Displays,null);assert(t.cars.every(c=>c.group.children.length===0));});
  check('disposing one train leaves another scene texture intact',()=>{assert.strictEqual(otherDisposed,0);assert.notStrictEqual(firstTextures[0],second.screens[0].texture);a.tick(u,0.2);});
  const delayed=setup({deferred:true}),retired=fixture();delayed.api.build(retired,new THREE.Group(),0);const old=retired._l16Displays;const pendingPaint=old.paintCount;delayed.api.dispose(retired);
  check('retired train is detached while fonts are still pending',()=>assert.strictEqual(old.fontToken.owner,null));delayed.pending.forEach(x=>x.resolve());await delayed.api.ensureFonts();await Promise.resolve();
  check('pending font completion cannot redraw disposed scene',()=>assert.strictEqual(old.paintCount,pendingPaint));
  const failure=setup({failFonts:true}),fallback=fixture();failure.api.build(fallback,new THREE.Group(),0);await failure.api.ensureFonts();await Promise.resolve();
  check('font failures are visible and fallback still renders',()=>{assert.strictEqual(fallback._l16Displays.fontStatus,'fallback');assert.strictEqual(fallback._l16Displays.fontFailures.length,4);assert(failure.warnings.some(x=>x.includes('Original font load failed')));assert(includes(fallback._l16Displays,'Coming next'));});
  const noapi=setup({noFontApi:true}),nofont=fixture();noapi.api.build(nofont,new THREE.Group(),0);await noapi.api.ensureFonts();await Promise.resolve();
  check('missing FontFace reports explicit fallback',()=>{assert.strictEqual(noapi.api.getFontReport().status,'fallback');assert.strictEqual(noapi.warnings.length,1);});
  for(const tr of [u,v,empty,express,reversed]) a.dispose(tr);failure.api.dispose(fallback);noapi.api.dispose(nofont);
  if(process.argv.includes('--browser')) await browserCheck();
  console.log(JSON.stringify({pass,fail:failed.length,failed},null,2));if(failed.length) process.exitCode=1;
}
async function browserCheck() {
  const puppeteer=require('puppeteer-core'),T=require('../testenv');
  const browser=await puppeteer.launch({executablePath:T.CHROME,headless:'new',args:T.launchArgs(),defaultViewport:{width:1692,height:1200}});
  try {
    const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#ddd"></body>');
    await page.addScriptTag({content:fs.readFileSync(require.resolve('three'),'utf8').replace(/exports\./g,'window.THREE.') .replace(/^/,'window.THREE={};\n')});
    await page.addScriptTag({content:runtime});await page.addScriptTag({content:generated});
    const report=await page.evaluate(async()=>{
      const a=L16_LCD;await a.ensureFonts();
      const route={stations:[{zh:'龙阳路',en:'Longyang Road',stopS:0,tr:['2','7','18']},{zh:'华夏中路',en:'Huaxia Middle Road',stopS:1000,tr:['13']},{zh:'罗山路',en:'Luoshan Road',stopS:2000,tr:['11']},{zh:'周浦东',en:'Zhoupu East',stopS:3000,tr:[]},{zh:'滴水湖',en:'Dishui Lake',stopS:4000,tr:[]}],def:{id:'full16'}};
      const t={line:{model:'L16',badge:'16',name:'16号线',color:0x98d1c0},route,carCount:6,dir:1,_l16Motion:{s:500,v:12}};
      const snap=a.routeSnapshot(t),rows=[];
      for(const [label,status,cjk,mapCjk,screen,reversed] of [['即将到达','on_route',true,true,'coming_next',false],['全线中文','on_route',false,true,'full_route_map',false],['全线英文反向','on_route',false,false,'full_route_map',true],['已到达','arrived',true,true,null,false]]) {
        const canvas=document.createElement('canvas');canvas.width=1692;canvas.height=283;document.body.append(canvas);
        const ctx=canvas.getContext('2d');ctx.scale(1,283/282.75204);
        a.source().drawScreen(1692,282.75204,new a.Graphics(ctx),snap.routeInfo,[2,false],1,status,cjk,mapCjk,screen,reversed,true,false);
        const image=ctx.getImageData(0,0,1692,283);let ink=0;for(let i=0;i<image.data.length;i+=4) if(image.data[i]<245 || image.data[i+1]<245 || image.data[i+2]<245) ink++;
        rows.push({label,ink,ratio:ink/(1692*283)});
      }
      route.def.stopPlan=[0,2,3,4];route.stations[1].served=false;t.serviceKind='大交路';
      const service={served:[0,1,2,3,4],stops:[0,1,2,3,4].map(idx=>({idx,dwell:40}))};
      t.ai={idx:1,s:500,v:12,dir:1,state:'run',serviceKind:'普通车',service};
      const before=a.routeSnapshot(t);t.isPlayer=true;t.ai=null;
      window.G={targetIdx:1,s:500,v:12,stopState:'run',ato:false,activeService:service,stopPlan:new Set([0,2,3,4]),serviceKind:'普通车'};
      const after=a.routeSnapshot(t),takeoverCanvas=document.createElement('canvas');takeoverCanvas.width=1692;takeoverCanvas.height=283;
      const ctx=takeoverCanvas.getContext('2d'),drawn=[],fillText=ctx.fillText.bind(ctx);ctx.fillText=(text,...args)=>{drawn.push(String(text));fillText(text,...args);};
      a.source().drawScreen(1692,282.75204,new a.Graphics(ctx),after.routeInfo,null,after.nextIndex,after.status,true,true,'coming_next',false,true,true);
      const takeover={sameStations:JSON.stringify(before.routeInfo.stationInfoList)===JSON.stringify(after.routeInfo.stationInfoList),indices:after.routeInfo.stationInfoList.map(st=>st.sourceIndex),sameDestination:before.routeInfo.destination===after.routeInfo.destination,nextIndex:after.nextIndex,renderedUpcoming:drawn.includes('华夏中路')&&drawn.includes('Huaxia Middle Road')};delete window.G;
      return {fonts:a.getFontReport(),rows,takeover,loaded:document.fonts.check('bold 48px L16SourceHanSansCN') && document.fonts.check('normal 24px L16Roboto')};
    });
    const output=path.join(T.SHOTS,'l16-lcd-original-canvas.png');await page.screenshot({path:output,fullPage:true});
    check('native Canvas renders four original screen states with actual source fonts',()=>{assert.deepStrictEqual(errors,[]);assert.strictEqual(report.fonts.status,'loaded');assert.strictEqual(report.loaded,true);assert(report.rows.every(x=>x.ratio>0.3 && x.ratio<0.95));});
    check('native Canvas retains ordinary-AI route and renders restored next stop after takeover',()=>{assert.strictEqual(report.takeover.sameStations,true);assert.deepStrictEqual(report.takeover.indices,[0,1,2,3,4]);assert.strictEqual(report.takeover.sameDestination,true);assert.strictEqual(report.takeover.nextIndex,1);assert.strictEqual(report.takeover.renderedUpcoming,true);});
    console.log(JSON.stringify({nativeCanvas:report,screenshot:output}));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});

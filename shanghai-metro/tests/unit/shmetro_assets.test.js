'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const C = require('../../scripts/convert-shmetro');
const A = require('../../scripts/shmetro-assets');
const { validateShmetroGeometry } = require('../../scripts/shmetro-validation');
const ROOT = path.resolve(__dirname,'../..');
let pass = 0; const failed = [];
function test(name, fn) { try { fn(); pass++; } catch(e) { failed.push({name,reason:e.stack||e.message}); } }
function approx(a,b) { assert.ok(Math.abs(a-b)<1e-7, a+' != '+b); }
function mapOf(entries) { return new Map(Object.entries(entries).map(([k,v])=>[k,Buffer.from(JSON.stringify(v))])); }
function model(elements,textures={all:'mtr:black'}) { return {elements,textures}; }
function cube(from=[0,0,0],to=[16,16,16]) { const faces={}; for(const d of ['down','up','north','south','west','east'])faces[d]={texture:'#all',uv:[0,0,16,16]}; return {from,to,faces}; }
function ctx(map=new Map()) { return {map,batches:{},materials:JSON.parse(JSON.stringify(C.PROJECT_MATERIALS)),textures:{},textureAliases:{},missing:[],excludedFaces:[],sourceRefs:new Set()}; }
function oneAsset(map,id='test:block/cube') { return C.convertAsset({id:'fixture',category:'fixture',model:id,sourceType:'block-model'},map); }
function dataFor(result) { return {schema:1,units:'metres',axis:'Y_UP',assets:{fixture:result.asset},materials:result.materials,textures:result.textures}; }

test('parent inheritance merges aliases and replaces elements',()=>{const map=mapOf({'assets/test/models/block/base.json':model([cube()],{all:'mtr:black',metal:'mtr:metal'}),'assets/test/models/block/child.json':{parent:'test:block/base',textures:{all:'#metal'}}});const r=oneAsset(map,'test:block/child');assert.equal(r.asset.triangles,12);assert.ok(r.asset.batches.every(b=>b.material==='project:shmetro-metal'));assert.equal(r.asset.sourceDependencies.length,2);});
test('child elements override parent',()=>{const map=mapOf({'assets/test/models/block/base.json':model([cube()]),'assets/test/models/block/cube.json':{parent:'test:block/base',elements:[{from:[0,0,0],to:[16,16,16],faces:{north:{texture:'#all'}}}]}});assert.equal(oneAsset(map).asset.triangles,2);});
test('model inheritance cycle fails',()=>{const map=mapOf({'assets/test/models/a.json':{parent:'test:b'},'assets/test/models/b.json':{parent:'test:a'}});assert.throws(()=>C.resolveModel(map,'test:a'),/循环/);});
test('texture alias cycle fails',()=>{const map=mapOf({'assets/test/models/block/cube.json':model([cube()],{all:'#other',other:'#all'})});assert.throws(()=>oneAsset(map),/cycle/);});
test('unqualified namespaces use minecraft',()=>{const map=mapOf({'assets/minecraft/models/block/base.json':model([cube()]),'assets/test/models/block/cube.json':{parent:'block/base'}});assert.equal(oneAsset(map).asset.triangles,12);});
test('mtr namespace model aliases are explicit source paths',()=>{const map=mapOf({'assets/shmetro/models/block/cube.json':model([cube()])});assert.equal(oneAsset(map,'mtr:block/cube').asset.triangles,12);});
test('builtin cube_all expands six faces',()=>{const map=mapOf({'assets/test/models/block/cube.json':{parent:'minecraft:block/cube_all',textures:{all:'mtr:blue'}}});assert.equal(oneAsset(map).asset.triangles,12);});
test('unknown texture excludes resource with explicit reason',()=>{const map=mapOf({'assets/test/models/block/cube.json':model([cube()],{all:'unknown:not-here'})});const r=oneAsset(map);assert.equal(r.asset.status,'excluded');assert.ok(r.asset.excludedFaces.every(f=>f.reason==='unmapped-material'));assert.ok(r.asset.reason);});
test('missing source model explicitly excluded',()=>{const r=oneAsset(new Map());assert.equal(r.asset.status,'excluded');assert.ok(r.asset.reason);});
test('item icon cannot masquerade as three-dimensional device',()=>{const map=mapOf({'assets/test/models/item/cube.json':{parent:'item/generated',textures:{layer0:'mtr:black'}}});assert.equal(oneAsset(map,'test:item/cube').asset.status,'excluded');});
test('known black blue metal transparent psd_top and #missing map individually',()=>{for(const ref of ['mtr:block/black','mtr:block/blue','mtr:block/metal','mtr:block/transparent','mtr:block/psd_top','#missing']){const x=ctx();const id=C.resolveTexture(ref,x);assert.ok(id.startsWith('project:'));assert.ok(x.missing[0].mapping);}});
test('empty source directory fails hard',()=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shmetro-empty-'));try{assert.throws(()=>C.buildData(tmp),/Empty/);}finally{fs.rmSync(tmp,{recursive:true,force:true});}});

test('blockstates selects supplied variant and one weighted alternative',()=>{const m=mapOf({'assets/test/blockstates/switch.json':{variants:{'facing=north':[{model:'test:block/a',weight:1},{model:'test:block/b',weight:2}],'facing=south':{model:'test:block/c',y:180}}}});const s=C.parseBlockstates(m,'test:switch',{facing:'south'});assert.equal(s.models.length,1);assert.equal(s.models[0].model,'test:block/c');assert.equal(s.models[0].y,180);assert.equal(C.parseBlockstates(m,'test:switch',{facing:'north'}).models.length,1);});
test('multipart conditions OR AND and pipe values',()=>{assert.equal(C.stateMatches({AND:[{powered:'true'},{OR:[{facing:'north|south'},{open:'yes'}]}]},{powered:'true',facing:'south'}),true);assert.equal(C.stateMatches({powered:'true'},{powered:'false'}),false);});
test('blockstate rotations affect geometry around block centre',()=>{const m=mapOf({'assets/test/models/block/a.json':model([cube([0,0,0],[4,8,16])]),'assets/test/blockstates/a.json':{variants:{'':{model:'test:block/a',y:90}}}});const r=C.convertAsset({id:'a',category:'fixture',model:'test:block/a',blockstate:'test:a'},m);approx(r.asset.bounds.max[0]-r.asset.bounds.min[0],1);approx(r.asset.bounds.max[2]-r.asset.bounds.min[2],.25);});
test('element rotation preserves normals and winding',()=>{const e=cube([0,0,0],[4,8,16]);e.rotation={origin:[8,8,8],axis:'z',angle:22.5};const d=dataFor(oneAsset(mapOf({'assets/test/models/block/cube.json':model([e])})));assert.equal(validateShmetroGeometry(d).ok,true);});
test('Minecraft coordinates remain right-handed Y up in metres',()=>{const r=oneAsset(mapOf({'assets/test/models/block/cube.json':model([cube()])}));assert.deepEqual(r.asset.bounds,{min:[0,0,0],max:[1,1,1]});assert.equal(validateShmetroGeometry(dataFor(r)).ok,true);});
test('faceUV and rotations are normalized without changing source',()=>{const original=[0,0,8,16],uv=C.faceUV(original,[16,16]);assert.deepEqual(uv,[[0,0],[.5,0],[.5,1],[0,1]]);assert.deepEqual(C.rotateUv(uv,90),[uv[1],uv[2],uv[3],uv[0]]);assert.deepEqual(original,[0,0,8,16]);assert.throws(()=>C.rotateUv(uv,45),/90/);});
test('bbmodel boxUV unfolds distinct atlas regions and respects offset',()=>{const c={from:[0,0,0],to:[4,6,2],uv_offset:[3,5]};assert.deepEqual(C.bbFaceUV(null,c,'north',true,32,32),[[5/32,19/32],[9/32,19/32],[9/32,25/32],[5/32,25/32]]);assert.notDeepEqual(C.bbFaceUV(null,c,'east',true,32,32),C.bbFaceUV(null,c,'west',true,32,32));});
test('bbmodel nested rotations and own rotation preserve geometry contract',()=>{const raw={resolution:{width:64,height:64},textures:[],elements:[Object.assign(cube([0,0,0],[4,8,12]),{uuid:'e',rotation:[15,30,45],origin:[0,0,0],box_uv:true,faces:Object.fromEntries(['down','up','north','south','west','east'].map(face=>[face,{}]))})],outliner:[{uuid:'g1',origin:[0,0,0],rotation:[20,10,5],children:[{uuid:'g2',origin:[4,4,4],rotation:[0,45,0],children:['e']}]}]};const x=ctx();C.convertBbmodel(raw,x);const batches=Object.values(x.batches);assert.equal(batches.reduce((n,b)=>n+b.indices.length/3,0),12);for(const b of batches)for(let i=0;i<b.normals.length;i+=3)approx(Math.hypot(...b.normals.slice(i,i+3)),1);});
test('zero-area faces recorded precisely without dropping visible faces',()=>{const e=cube([0,0,0],[0,16,16]);const r=oneAsset(mapOf({'assets/test/models/block/cube.json':model([e])}));assert.equal(r.asset.triangles,4);assert.equal(r.asset.excludedFaces.length,4);assert.ok(r.asset.excludedFaces.every(x=>x.reason==='mathematically-zero-area'&&x.face));});

test('uvlock is preserved and explicitly excluded until adapted',()=>{const m=mapOf({'assets/test/models/block/a.json':model([cube()]),'assets/test/blockstates/a.json':{variants:{'':{model:'test:block/a',y:90,uvlock:true}}}});assert.equal(C.parseBlockstates(m,'test:a').models[0].uvlock,true);const r=C.convertAsset({id:'a',category:'fixture',model:'test:block/a',blockstate:'test:a'},m);assert.equal(r.asset.status,'excluded');assert.ok(r.asset.missing.some(x=>x.reason==='uvlock-not-adapted'));});
test('rotation rescale is explicitly excluded rather than flattened incorrectly',()=>{const e=cube();e.rotation={axis:'y',angle:22.5,origin:[8,8,8],rescale:true};const r=oneAsset(mapOf({'assets/test/models/block/cube.json':model([e])}));assert.equal(r.asset.status,'excluded');assert.ok(r.asset.missing.some(x=>x.reason==='rotation-rescale-not-adapted'));});
test('non-cube bbmodel excluded with reason',()=>{const m=mapOf({'assets/shmetro/models/dynamic/fixture.bbmodel':{elements:[{type:'mesh',uuid:'mesh'}],textures:[]}});const r=C.convertAsset({id:'mesh',category:'fixture',bbmodel:'shmetro:models/dynamic/fixture.bbmodel'},m);assert.equal(r.asset.status,'excluded');assert.ok(r.asset.missing.some(x=>x.reason==='non-cube-bbmodel-not-adapted'));});
test('embedded PNG texture retains exact base64 bytes and hash',()=>{const data=A.loadGenerated().data;const texture=Object.values(data.textures)[0];const x=ctx();const id=C.resolveTexture(texture.dataUri,x);assert.equal(x.textures[x.materials[id].texture].dataUri,texture.dataUri);assert.equal(x.textures[x.materials[id].texture].sha256,texture.sha256);});

const sourceDir=path.join(ROOT,'assets','shmetro-source'), raw=path.join(sourceDir,'raw');
test('real source manifest and representative geometry pass strict check',()=>{const check=A.checkData(ROOT);assert.equal(check.sourceFiles,713);assert.equal(check.retainedFiles,710);assert.equal(check.excludedFiles,3);assert.equal(check.validation.stats.assets,69);assert.ok(check.warnings.some(x=>/do not publish/i.test(x)));});
test('real raw generation repeats complete identical bytes',()=>{const a=C.generatedText(C.buildData(raw).data),b=C.generatedText(C.buildData(raw).data);assert.equal(a,b);assert.equal(a,fs.readFileSync(path.join(ROOT,'parts','33_shmetro_data.js'),'utf8'));});
test('frozen representative selection stays on original block/bbmodel sources',()=>{const d=A.loadGenerated().data;for(const id of d.selected){const a=d.assets[id];assert.ok(a.sourcePaths.every(p=>p.includes('/block/')||p.endsWith('.bbmodel')));assert.ok(a.sourceHash);assert.ok(a.sourceDependencies.length);assert.ok(a.triangles>0);}assert.equal(d.assets.security_machine.triangles,1232);});
test('original Java renderer boxes, source atlases, mounts, and stationary lamps are explicit',()=>{const d=A.loadGenerated().data,p=d.psd,renderer='com/xhg78999/shmetro/render/RenderShanghaiPSDDoor.class',nested='com/xhg78999/shmetro/render/RenderShanghaiPSDDoor$ModelSingleCube.class';assert.equal(p.schema,1);assert.equal(p.source.renderer,renderer);assert.equal(p.renderer.sourceHash,p.source.sourceHash);assert.equal(p.source.sourcePaths.includes('com/xhg78999/shmetro/render/RenderShanghaiPSDTop.class'),true);for(const half of ['bottom','top'])for(const side of ['left','right']){const a=d.assets[p.moving[half][side]];assert.equal(a.sourceType,'java-renderer');assert.deepEqual(a.javaBox.box,[36,18,0,0,0,16,16,2]);assert.equal(a.mount.front,'-Z');assert.equal(a.mount.widthAxis,'X');assert.ok([renderer,nested,'assets/shmetro/textures/block/sh_psd_door_'+half+'_'+side+'_1.png'].every(x=>a.sourcePaths.includes(x)));const expected=side==='left'?[[20,18,0,0,0,8,16,2],[20,18,8,0,2,8,16,2]]:[[20,18,8,0,0,8,16,2],[20,18,0,0,2,8,16,2]];for(const [layer,box] of [['layer1',expected[0]],['layer2',expected[1]]]){const e=d.assets[p.moving.end[half][side][layer]];assert.deepEqual(e.javaBox.box,box);}}const body=d.assets[p.moving.bottom.left];for(const side of ['left','right'])for(const state of ['on','off']){const lamp=d.assets[p.lights.assets[side][state]];assert.equal(lamp.javaBox.box[0],16);assert.deepEqual(lamp.mount.referenceBounds,body.bounds);assert.ok(lamp.sourcePaths.includes('assets/mtr/textures/block/light_'+state+'.png'));const size=[0,1,2].map(i=>lamp.bounds.max[i]-lamp.bounds.min[i]);assert.ok(size.every(x=>Math.abs(x-1/16)<1e-7));if(state==='on')assert.ok(lamp.batches.every(b=>d.materials[b.material].unlit===true));}assert.match(p.lights.sourceRule,/closed base matrix before any leaf travel/);});
/* Independent ModelBox/TexturedQuad oracle: Java uses Y-down and assigns
   (U2,V1),(U1,V1),(U1,V2),(U2,V2), before the renderer's Rx180.
   This must not call the block-model faceUV/corner helpers under test. */
function assertJavaBoxAtlas(asset) {
 const [tw,th,x,y,z,w,h,d]=asset.javaBox.box;
 const x0=x-8,y0=y-16,z0=z-8,x1=x0+w,y1=y0+h,z1=z0+d;
 const v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],
  [x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
 const faces=[
  ['north',2,[1,0,3,2],[d,d,d+w,d+h]],
  ['south',3,[4,5,6,7],[2*d+w,d,2*d+2*w,d+h]],
  ['west',4,[0,4,7,3],[0,d,d,d+h]],
  ['east',5,[5,1,2,6],[d+w,d,2*d+w,d+h]],
  ['down',0,[5,4,0,1],[d,0,d+w,d]],
  ['up',1,[2,3,7,6],[d+w,d,d+2*w,0]]
 ];
 const b=asset.batches[0];assert.equal(asset.batches.length,1);
 for(const [name,face,ids,[u1,v1,u2,v2]] of faces){
  const expectedUv=[[u2/tw,1-v1/th],[u1/tw,1-v1/th],[u1/tw,1-v2/th],[u2/tw,1-v2/th]];
  ids.forEach((id,j)=>{
   const p=[v[id][0]/16,-v[id][1]/16,-v[id][2]/16];
   const corner=[0,1,2,3].find(k=>p.every((n,axis)=>Math.abs(n-b.positions[(face*4+k)*3+axis])<1e-7));
   assert.notEqual(corner,undefined,asset.id+':'+name+' Java source vertex missing');
   for(let axis=0;axis<2;axis++)assert.ok(Math.abs(b.uvs[(face*4+corner)*2+axis]-expectedUv[j][axis])<1e-7,
    asset.id+':'+name+' source vertex '+id+' UV '+axis+' must follow Java TexturedQuad');
  });
 }
}
test('all Java PSD leaf and lamp faces preserve source vertex-to-atlas orientation',()=>{
 const assets=Object.values(A.loadGenerated().data.assets).filter(a=>a.sourceType==='java-renderer');
 assert.equal(assets.length,16);assets.forEach(assertJavaBoxAtlas);
});
test('asymmetric Java box uses original cap rectangles and source UV order independently of block faces',()=>{
 const PSD=require('../../scripts/shmetro-psd'),texturePath='assets/shmetro/textures/block/sh_psd_door_top_left_1.png';
 const paths=[...PSD.JAVA_SOURCES,texturePath],map=new Map(paths.map(p=>[p,fs.readFileSync(path.join(raw,p))]));
 const a=PSD.javaBoxAsset({id:'asymmetric-java-box',category:'fixture',texturePath,box:[64,32,3,5,7,11,13,4]},map,C,{},{});
 assertJavaBoxAtlas(a);
});
test('source PSD multipart header, static states, and original RMG PNG dependencies are complete',()=>{const d=A.loadGenerated().data,p=d.psd;assert.equal(d.assets.psd_header_source.triangles,120);assert.deepEqual(d.assets.psd_header_source.mount,{front:'+X',up:'+Y',widthAxis:'Z',baseY:d.assets.psd_header_source.bounds.min[1],sourceOrigin:[0,0,0],referenceBounds:{min:[0,0,0],max:[1,1,1]}});assert.deepEqual(d.assets.psd_header_source.sourcePaths,['assets/mtr/models/block/psd_top_left_edge.json','assets/mtr/models/block/psd_top_right.json']);assert.deepEqual(p.header.referenceBounds,{min:[0,0,0],max:[1,1,1]});for(const name of ['body','leftEnd','rightEnd']){const a=d.assets[p.header.variants[name]];assert.ok(a.sourceDependencies.includes('assets/shmetro/blockstates/psd_top.json'));assert.ok(a.sourcePaths.length>=2);}for(const half of ['bottom','top']){for(const side of ['left','middle','right','single']){const a=d.assets[p.fixed[half][side]];assert.equal(a.status,'adapted');assert.equal(a.stateSelection.state.facing,'west');assert.equal(a.mount.front,'+X');assert.equal(a.mount.widthAxis,'Z');}for(const variant of ['single','left','middle','right','both','left_air','right_air','left_door','right_door'])assert.equal(d.assets[p.end[half][variant]].status,'adapted');}for(const [sourcePath,id]of Object.entries(p.displays.textureIds)){const t=d.textures[id];assert.equal(t.sourcePath,sourcePath);assert.equal(t.dataUri,'data:image/png;base64,'+fs.readFileSync(path.join(raw,sourcePath)).toString('base64'));}const envelope=JSON.parse(fs.readFileSync(path.join(sourceDir,'upstream-mtr-3.json'),'utf8'));const PSD=require('../../scripts/shmetro-psd'),Cctx=ctx(PSD.fullMap(C.readSource(raw),PSD.verifyEnvelope(envelope)));const originalRaw=fs.readFileSync(path.join(raw,'assets/shmetro/textures/block/psd_side_light.png'));const mtrLight=C.resolveTexture('mtr:block/psd_side_light',Cctx),mtrTex=Cctx.textures[Cctx.materials[mtrLight].texture];assert.equal(mtrTex.sourcePath,'assets/mtr/textures/block/psd_side_light.png');assert.equal(mtrTex.sha256,PSD.sha256(Buffer.from(envelope.files.find(x=>x.path==='assets/mtr/textures/block/psd_side_light.png').base64,'base64')));const shmetroCtx=ctx(PSD.fullMap(C.readSource(raw),PSD.verifyEnvelope(envelope))),shmetroLight=C.resolveTexture('shmetro:block/psd_side_light',shmetroCtx),shmetroTex=shmetroCtx.textures[shmetroCtx.materials[shmetroLight].texture];assert.equal(shmetroTex.sourcePath,'assets/shmetro/textures/block/psd_side_light.png');assert.equal(shmetroTex.sha256,C.sha256(originalRaw));const sourceTop=Object.values(d.textures).find(x=>x.sourcePath==='assets/mtr/textures/block/psd_top.png');assert.ok(sourceTop);assert.equal(sourceTop.dataUri,'data:image/png;base64,'+Buffer.from(envelope.files.find(x=>x.path==='assets/mtr/textures/block/psd_top.png').base64,'base64').toString('base64'));assert.equal(p.source.upstream.commit,envelope.commit);assert.equal(p.source.upstream.fileCount,15);assert.equal(require('../../scripts/shmetro-psd').verifyEnvelope(envelope).fileCount,15);const damaged=JSON.parse(JSON.stringify(envelope));damaged.files[0].base64+='A';assert.throws(()=>require('../../scripts/shmetro-psd').verifyEnvelope(damaged),/hash/);});
test('font license exclusion retains hashes but no font bytes',()=>{const m=JSON.parse(fs.readFileSync(path.join(sourceDir,'source-manifest.json'),'utf8'));for(const f of m.files.filter(x=>!x.retained)){assert.ok(f.sha256);assert.equal(fs.existsSync(path.join(raw,f.path)),false);assert.equal(f.status,'excluded-license-unconfirmed');}});
for(const [name,mutate,pattern] of [
 ['UV tampering',d=>{Object.values(d.assets)[0].batches[0].uvs[0]=2;},/UV/],
 ['winding tampering',d=>{const b=Object.values(d.assets)[0].batches[0];[b.indices[1],b.indices[2]]=[b.indices[2],b.indices[1]];},/winding/],
 ['bounds tampering',d=>{Object.values(d.assets)[0].bounds.max[0]+=1;},/bounds/],
 ['normal tampering',d=>{Object.values(d.assets)[0].batches[0].normals[0]=2;},/normal/]
])test(name+' rejected',()=>{const d=JSON.parse(JSON.stringify(A.loadGenerated().data));mutate(d);const v=validateShmetroGeometry(d);assert.equal(v.ok,false);assert.ok(v.errors.some(x=>pattern.test(x)));});
test('budget tightening cannot silently pass',()=>{const r=validateShmetroGeometry(A.loadGenerated().data,{budgets:{maxTrianglesTotal:1}});assert.equal(r.ok,false);assert.ok(r.errors.some(x=>/budget/.test(x)));});

test('original bytes, generated output and receipt tampering rejected without changing workspace',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shmetro-integrity-'));
 try{
  fs.mkdirSync(path.join(tmp,'parts'),{recursive:true});fs.mkdirSync(path.join(tmp,'assets'),{recursive:true});
  fs.cpSync(sourceDir,path.join(tmp,'assets','shmetro-source'),{recursive:true});
  const output=path.join(tmp,'parts','33_shmetro_data.js');fs.copyFileSync(path.join(ROOT,'parts','33_shmetro_data.js'),output);
  assert.equal(A.checkData(tmp).ok,true);
  const manifest=JSON.parse(fs.readFileSync(path.join(sourceDir,'source-manifest.json'),'utf8'));
  const first=manifest.files.find(x=>x.retained&&x.kind==='json');const orig=path.join(tmp,'assets','shmetro-source','raw',first.path),bytes=fs.readFileSync(orig);
  fs.writeFileSync(orig,Buffer.concat([bytes,Buffer.from(' ')]));assert.throws(()=>A.checkData(tmp),/SHA-256 mismatch/);assert.throws(()=>C.buildData(path.join(tmp,'assets','shmetro-source','raw')),/SHA-256 mismatch/);fs.writeFileSync(orig,bytes);
  const out=fs.readFileSync(output,'utf8');fs.writeFileSync(output,out+'\n');assert.throws(()=>A.checkData(tmp),/identically|receipt/);fs.writeFileSync(output,out);
  const receipt=path.join(tmp,'assets','shmetro-source','derivation.json'),saved=fs.readFileSync(receipt,'utf8'),value=JSON.parse(saved);value.converterSha256='0'.repeat(64);fs.writeFileSync(receipt,JSON.stringify(value));assert.throws(()=>A.checkData(tmp),/Converter changed/);
  const validatorValue=JSON.parse(saved);validatorValue.validatorSha256='0'.repeat(64);fs.writeFileSync(receipt,JSON.stringify(validatorValue));assert.throws(()=>A.checkData(tmp),/Validator changed/);
  for(const key of ['stats','budgets','exclusions','adaptations']){const tampered=JSON.parse(saved);tampered[key]={};fs.writeFileSync(receipt,JSON.stringify(tampered));assert.throws(()=>A.checkData(tmp),/receipt.*mismatch/);}
 }finally{assert.ok(path.basename(tmp).startsWith('shmetro-integrity-'));fs.rmSync(tmp,{recursive:true,force:true});}
});

test('P1/P2/P3 selections remain intact beside two source PSD panels',()=>{
 const d=A.loadGenerated().data;
 assert.deepEqual(d.selected,C.SELECTED.map(item=>item.id));assert.equal(new Set(d.selected).size,22);
 assert.deepEqual(Object.keys(d.assets).filter(id=>id.startsWith('tvm_')),['tvm_line1','tvm_line2','tvm_line3','tvm_line4','tvm_line9']);
 assert.equal(d.version,'shmetro-converter-p4-v2');assert.ok(d.assets.sign_shell);assert.ok(d.assets.surface_wall);assert.ok(d.assets.surface_floor);
 /* Half-height erailing source keeps its own lower panels; no upper half is invented. */
 for(const id of ['psd_erailing_bottom_left','psd_erailing_bottom_right']){const a=d.assets[id];assert.equal(a.status,'adapted');assert.equal(a.triangles,220);assert.equal(a.batches.length,2);assert.deepEqual(a.sourcePaths,['assets/shmetro/models/block/erailing_glass_bottom_'+id.split('_').pop()+'.json']);assert.equal(a.stateSelection.state.side,id.split('_').pop());assert.equal(a.stateSelection.state.half,'lower');}
});
test('all frozen 22 selected assets retain pre-P4 geometry and material bytes',()=>{const d=A.loadGenerated().data,map=C.readSource(raw);for(const item of C.SELECTED){const before=C.convertAsset({...item,state:item.state||null},map).asset,after=d.assets[item.id];assert.equal(JSON.stringify(after.batches),JSON.stringify(before.batches),item.id);assert.deepEqual(after.bounds,before.bounds,item.id);assert.equal(after.triangles,before.triangles,item.id);}});
test('P1 six assets retain source geometry and exact model choices',()=>{
 const d=A.loadGenerated().data,map=C.readSource(raw);
 for(const [id,triangles] of Object.entries({sign_exit:168,tvm_line1:82,ticket_barrier_closed:432,security_machine:1232,psd_glass_railmap:20,security_pole_bbmodel:28})){
  const item=C.SELECTED.find(item=>item.id===id),original=C.convertAsset({...item,state:null},map).asset;
  assert.equal(d.assets[id].triangles,triangles);assert.equal(JSON.stringify(d.assets[id].batches),JSON.stringify(original.batches));assert.equal(JSON.stringify(d.assets[id].bounds),JSON.stringify(original.bounds));
 }
});
test('all five TVMs pin source orientation and preserve real operating-front textures',()=>{
 const d=A.loadGenerated().data,heights={1:1.9375,2:1.9375,3:1.6875,4:1.875,9:1.875};
 for(const line of [1,2,3,4,9]){
  const a=d.assets['tvm_line'+line];assert.equal(a.status,'adapted');assert.deepEqual(a.stateSelection.state,{facing:'east',half:'lower'});
  assert.deepEqual(a.mount,{front:'-X',up:'+Y',widthAxis:'Z',baseY:0});approx(a.bounds.min[1],0);approx(a.bounds.max[1],heights[line]);approx(a.bounds.max[2]-a.bounds.min[2],1);
  const textureId='tex_shmetro_block_tm_line'+line,materialId='material_'+textureId;
  assert.ok(a.batches.some(b=>b.material===materialId&&b.normals.some((n,i)=>i%3===0&&n<-.8)));
  const t=d.textures[textureId],bytes=fs.readFileSync(path.join(raw,t.sourcePath));
  assert.equal(t.dataUri,'data:image/png;base64,'+bytes.toString('base64'));assert.equal(t.sha256,C.sha256(bytes));assert.match(t.sourcePath,/textures\/block\/tm_line[12349]\.png$/);
 }
});
test('sign shell retains original black housing without static station text',()=>{
 const d=A.loadGenerated().data,a=d.assets.sign_shell;assert.equal(a.triangles,156);assert.equal(a.batches.length,1);assert.equal(a.excludedFaces.length,0);
 assert.deepEqual(a.sourcePaths,['assets/shmetro/models/block/railway_sign_middle.json']);
 const t=d.textures[d.materials[a.batches[0].material].texture];assert.equal(t.sourcePath,'assets/shmetro/textures/block/sign_black.png');assert.equal(t.width,16);assert.equal(t.height,16);
 assert.deepEqual(a.mount.roles,['direction','station-name']);approx(a.bounds.max[0]-a.bounds.min[0],1);
});
test('sign dynamic mounts match source sloping faces and are offset one millimetre outward',()=>{
 const faces=A.loadGenerated().data.assets.sign_shell.mount.dynamicFaces;
 for(const [key,z,angle] of [['front',6.75,-22.5],['back',9.25,22.5]]){
  const f=faces[key],origin=key==='front'?[0,0,0]:[0,0,16],center=C.rotatePoint([8,1.5,z],origin,'x',angle).map(v=>v/16);
  for(let i=0;i<3;i++)approx(f.position[i]-f.normal[i]*.001,center[i]);
  approx(f.width,.98);approx(f.height,.5046875);approx(f.rotation[0],angle*Math.PI/180);assert.equal(f.sourceFace.face,key==='front'?'north':'south');
 }
 assert.ok(faces.front.normal[2]<0&&faces.back.normal[2]>0);
});
test('direct wall and floor surfaces resolve real block geometry, source PNG and metre UV contract',()=>{
 const d=A.loadGenerated().data;assert.deepEqual(Object.keys(d.surfaces),['wall','floor']);
 for(const [id,s] of Object.entries(d.surfaces)){
  const a=d.assets[s.assetId],m=d.materials[s.materialId],t=d.textures[s.textureId];
  assert.equal(s.id,id);assert.equal(s.repeat,true);assert.deepEqual(s.tileSizeMetres,[1,1]);assert.equal(s.scaleStatus,'project-mapping-not-surveyed');assert.equal(a.triangles,12);assert.deepEqual(a.bounds,{min:[0,0,0],max:[1,1,1]});
  assert.equal(m.texture,s.textureId);assert.ok(a.batches.every(b=>b.material===s.materialId));assert.match(t.sourcePath,/textures\/block\//);assert.equal(t.width,128);assert.equal(t.height,128);
  const bytes=fs.readFileSync(path.join(raw,t.sourcePath));assert.equal(t.dataUri,'data:image/png;base64,'+bytes.toString('base64'));assert.equal(t.sha256,C.sha256(bytes));
 }
});
test('complete P3 library remains under unchanged independent budgets',()=>{
 const v=validateShmetroGeometry(A.loadGenerated().data);assert.equal(v.ok,true);
 assert.deepEqual(v.stats,{assets:69,excluded:0,triangles:9224,vertices:18448,batches:137,textures:56,embeddedBytes:1447795});
 assert.deepEqual(v.budgets,{maxTrianglesPerAsset:6000,maxMaterialBatchesPerAsset:32,maxTrianglesTotal:20000,maxTextures:64,maxTexturePixels:16777216,maxEmbeddedBytes:8388608});
});

test('P3 imports only the three complete source side cabinets and two auxiliary devices after P4 source panels',()=>{
 const d=A.loadGenerated().data;
 assert.deepEqual(d.selected.slice(17),['gate_2000_side','gate_2010_side','gate_2020_side','platform_monitor_shell','aed']);
 assert.deepEqual(C.P3_GATES.map(item=>item.id),['gate_2000_side','gate_2010_side','gate_2020_side']);
 for(const year of [2000,2010,2020]){assert.equal(d.assets['gate_'+year+'_open'],undefined);assert.equal(d.assets['gate_'+year+'_closed'],undefined);}
});
test('P3 side cabinets retain original PNG, source origin, inflate geometry and exact measured bounds',()=>{
 const d=A.loadGenerated().data,rows=[
  [2000,12,0,[-.6250156108140942,0,-.8070655752075537],[-.3750156108140942,1.0625,.6929344247924463]],
  [2010,876,0,[-.6234374523162844,-3.725290284584126e-10,-.6921875483289551],[-.3703124403953548,1.0667298997420824,.6921875483289551]],
  [2020,3876,96,[-.5921874999999996,-1.1944205846603495e-8,-.9426472310135668],[-.4015624999999996,1.1250000007450582,.9426472310135668]]
 ];
 for(const [year,triangles,excluded,min,max] of rows){
  const a=d.assets['gate_'+year+'_side'],p='assets/shmetro/models/dynamic/passing_'+year+'_side.bbmodel',t='assets/shmetro/textures/block/passing_'+year+'_entrance_open.png';
  assert.equal(a.status,'adapted');assert.equal(a.triangles,triangles);assert.equal(a.excludedFaces.length,excluded);assert.equal(a.batches.length,1);
  assert.deepEqual(a.sourcePaths,[p]);assert.ok([p,t,C.GATE_RENDERER].every(p=>a.sourceDependencies.includes(p)));
  for(let i=0;i<3;i++){approx(a.bounds.min[i],min[i]);approx(a.bounds.max[i],max[i]);}
  assert.ok(a.bounds.max[0]<0);assert.equal(a.mount.passageAxis,'Z');assert.equal(a.mount.geometryRole,'side-only');assert.equal(a.mount.staticState,'open');assert.equal(a.mount.supportsAnimation,false);assert.deepEqual(a.mount.sourceOrigin,[0,0,0]);approx(a.mount.baseY,min[1]);
  const texture=d.textures[d.materials[a.batches[0].material].texture],bytes=fs.readFileSync(path.join(raw,t));
  assert.equal(texture.sourcePath,t);assert.equal(texture.dataUri,'data:image/png;base64,'+bytes.toString('base64'));assert.equal(texture.sha256,C.sha256(bytes));assert.equal(a.sourceBinding.inflate,true);assert.equal(a.sourceBinding.rendererPath,C.GATE_RENDERER);
  assert.ok(a.excludedFaces.every(f=>f.model===p&&f.element&&f.face&&f.reason==='mathematically-zero-area'));
 }
});
test('BB inflate expands flat source cubes before group rotation without changing source UV or input',()=>{
 const e=Object.assign(cube([0,0,0],[0,16,16]),{uuid:'flat',inflate:1});for(const face of Object.values(e.faces))delete face.texture;const source={elements:[e],textures:[],outliner:[{origin:[0,0,0],rotation:[0,0,90],children:['flat']}]},saved=JSON.stringify(source);
 const plain=ctx(),inflated=ctx();C.convertBbmodel(source,plain);C.convertBbmodel(source,inflated,{applyInflate:true});
 assert.equal(Object.values(plain.batches).reduce((n,b)=>n+b.indices.length/3,0),4);assert.equal(plain.excludedFaces.length,4);
 const batch=Object.values(inflated.batches)[0];assert.equal(batch.indices.length/3,12);assert.equal(inflated.excludedFaces.length,0);assert.equal(JSON.stringify(source),saved);
 const min=[0,1,2].map(i=>Math.min(...batch.positions.filter((_,j)=>j%3===i))),max=[0,1,2].map(i=>Math.max(...batch.positions.filter((_,j)=>j%3===i)));
 for(let i=0;i<3;i++){approx(min[i],[-17/16,-1/16,-1/16][i]);approx(max[i],[1/16,1/16,17/16][i]);}
 assert.deepEqual(batch.uvs.slice(0,8),C.faceUV(e.faces.down.uv,[16,16]).flat());
 for(let i=0;i<batch.normals.length;i+=3)approx(Math.hypot(...batch.normals.slice(i,i+3)),1);
});
test('BB negative inflate records truly collapsed faces and never silently drops visible faces',()=>{
 const e=Object.assign(cube([0,0,0],[2,4,4]),{uuid:'shrink',inflate:-1});for(const face of Object.values(e.faces))delete face.texture;const source={elements:[e],textures:[]},x=ctx();C.convertBbmodel(source,x,{applyInflate:true,sourceModel:'fixture.bbmodel'});
 assert.equal(Object.values(x.batches)[0].indices.length/3,4);assert.equal(x.excludedFaces.length,4);assert.ok(x.excludedFaces.every(f=>f.model==='fixture.bbmodel'&&f.element==='shrink'&&f.reason==='mathematically-zero-area'));
});
test('missing explicit BB source atlas excludes the entire asset instead of using metal',()=>{
 const e=Object.assign(cube(),{uuid:'gate'});for(const face of Object.values(e.faces))delete face.texture;const p='assets/shmetro/models/dynamic/gate.bbmodel',m=mapOf({[p]:{elements:[e],textures:[]}}),r=C.convertAsset({id:'gate',category:'fixture',bbmodel:'shmetro:models/dynamic/gate.bbmodel',bbTexture:'shmetro:block/not_present',bbInflate:true},m);
 assert.equal(r.asset.status,'excluded');assert.equal(r.asset.triangles,0);assert.deepEqual(r.asset.batches,[]);assert.ok(r.asset.missing.every(v=>v.reason==='unmapped-external-texture-excluded'));
});
test('monitor shell retains all source geometry but replaces exactly the static camera face',()=>{
 const d=A.loadGenerated().data,a=d.assets.platform_monitor_shell,m=C.readSource(raw),original=C.convertAsset({id:'original',model:'shmetro:block/platform_monitor'},m).asset;
 assert.equal(a.triangles,108);assert.deepEqual(a.bounds,original.bounds);assert.equal(a.excludedFaces.length,12);assert.equal(a.mount.screenMode,'inactive');
 assert.deepEqual(a.faceMaterialOverrides.map(v=>[v.model,v.element,v.face,v.material]),[['shmetro:block/platform_monitor',2,'north','project:shmetro-inactive-screen']]);
 const dark=a.batches.find(b=>b.material==='project:shmetro-inactive-screen');assert.equal(dark.indices.length/3,2);assert.equal(d.materials[dark.material].texture,null);assert.equal(d.materials[dark.material].source,'project-owned inactive screen');
 const positionSet=batches=>batches.flatMap(b=>Array.from({length:b.positions.length/3},(_,i)=>JSON.stringify(b.positions.slice(i*3,i*3+3)))).sort();assert.deepEqual(positionSet(a.batches),positionSet(original.batches));
 assert.equal(a.batches.reduce((n,b)=>n+(b.material===dark.material?0:b.indices.length/3),0),106);
});
test('AED uses original cabinet and side notice geometry and real source atlas',()=>{
 const d=A.loadGenerated().data,a=d.assets.aed;assert.equal(a.triangles,16);assert.equal(a.excludedFaces.length,4);assert.deepEqual(a.sourcePaths,['assets/shmetro/models/block/aed.json']);assert.deepEqual(a.bounds,{min:[-.75,0,.625],max:[.875,1,1]});
 assert.ok(a.batches.every(b=>d.textures[d.materials[b.material].texture].sourcePath==='assets/shmetro/textures/block/aed.png'));assert.equal(a.mount.front,'-Z');assert.equal(a.mount.baseY,0);
});

console.log(JSON.stringify({pass,fail:failed.length,failed},null,2));if(failed.length)process.exitCode=1;

'use strict';
const assert=require('assert/strict');
const crypto=require('crypto');
const {validateShmetroGeometry,DEFAULT_SHMETRO_BUDGETS}=require('../../scripts/shmetro-validation');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=','base64');
function fixture(){return {schema:1,units:'metres',axis:'Y_UP',assets:{panel:{status:'adapted',triangles:1,vertexCount:3,bounds:{min:[0,0,0],max:[1,1,0]},batches:[{material:'panel',positions:[0,0,0,1,0,0,0,1,0],normals:[0,0,1,0,0,1,0,0,1],uvs:[0,0,1,0,0,1],indices:[0,1,2]}]}},materials:{panel:{color:[1,1,1],texture:'atlas',side:'front',opacity:1}},textures:{atlas:{dataUri:'data:image/png;base64,'+png.toString('base64'),width:1,height:1,sha256:crypto.createHash('sha256').update(png).digest('hex')}}};}
let pass=0;
function valid(name,change=()=>{},options){const d=fixture();change(d);const r=validateShmetroGeometry(d,options);assert.equal(r.ok,true,name+': '+r.errors.join('; '));pass++;}
function invalid(name,change,pattern,options){const d=fixture();change(d);const r=validateShmetroGeometry(d,options);assert.equal(r.ok,false,name);assert(r.errors.some(e=>pattern.test(e)),name+': '+r.errors.join('; '));pass++;}
valid('valid indexed geometry and real PNG');
valid('valid non-indexed geometry',d=>delete d.assets.panel.batches[0].indices);
valid('explicit excluded resources remain separate',d=>{d.assets.unavailable={status:'excluded',reason:'external parent unavailable',batches:[]};});
invalid('schema contract',d=>d.axis='Z_UP',/schema/);
invalid('empty asset catalog',d=>d.assets={},/empty/);
invalid('excluded requires reason',d=>{d.assets.extra={status:'excluded'};},/reason/);
invalid('finite coordinates',d=>d.assets.panel.batches[0].positions[0]=NaN,/finite/);
invalid('normal array length',d=>d.assets.panel.batches[0].normals.pop(),/buffers/);
invalid('unit normal',d=>d.assets.panel.batches[0].normals[2]=2,/unit length/);
invalid('UV array length',d=>d.assets.panel.batches[0].uvs.pop(),/buffers/);
invalid('UV upper bounds',d=>d.assets.panel.batches[0].uvs[0]=1.01,/UV/);
invalid('UV lower bounds',d=>d.assets.panel.batches[0].uvs[0]=-.01,/UV/);
invalid('index range',d=>d.assets.panel.batches[0].indices[0]=3,/indices/);
invalid('index integer',d=>d.assets.panel.batches[0].indices[0]=.2,/indices/);
invalid('index triangles',d=>d.assets.panel.batches[0].indices.pop(),/indices/);
invalid('wrong winding',d=>d.assets.panel.batches[0].indices=[0,2,1],/winding/);
invalid('degenerate triangle',d=>d.assets.panel.batches[0].indices=[0,0,2],/degenerate/);
invalid('metadata triangle count',d=>d.assets.panel.triangles=2,/triangle count/);
invalid('metadata vertex count',d=>d.assets.panel.vertexCount=4,/vertex count/);
invalid('bbox overflow',d=>d.assets.panel.bounds.max[0]=2,/bounds/);
invalid('bbox inverted',d=>d.assets.panel.bounds.min[0]=2,/bounds/);
invalid('bbox finite',d=>d.assets.panel.bounds.max[0]=Infinity,/bounds/);
invalid('missing material',d=>delete d.materials.panel,/material/);
invalid('missing texture',d=>delete d.textures.atlas,/texture/);
invalid('invalid material color',d=>d.materials.panel.color=[255,1,1],/color/);
invalid('invalid material side',d=>d.materials.panel.side='both',/side/);
invalid('invalid opacity',d=>d.materials.panel.opacity=-.1,/opacity/);
invalid('unparseable texture data',d=>d.textures.atlas.dataUri='data:image/png;base64,AA==',/PNG/);
invalid('wrong texture hash',d=>d.textures.atlas.sha256='0'.repeat(64),/SHA-256/);
invalid('wrong texture dimensions',d=>d.textures.atlas.width=2,/dimensions/);
invalid('partial PNG',d=>d.textures.atlas.dataUri='data:image/png;base64,'+png.subarray(0,40).toString('base64'),/PNG/);
invalid('material-batch budget',d=>{d.assets.panel.batches.push({...d.assets.panel.batches[0]});d.assets.panel.triangles=2;d.assets.panel.vertexCount=6;},/batch budget/,{budgets:{maxMaterialBatchesPerAsset:1}});
invalid('per-asset triangle budget',d=>{d.assets.panel.batches[0].indices=[0,1,2,0,1,2];d.assets.panel.triangles=2;},/triangle budget/,{budgets:{maxTrianglesPerAsset:1}});
invalid('total triangle budget',d=>{d.assets.extra=JSON.parse(JSON.stringify(d.assets.panel));},/total triangle budget/,{budgets:{maxTrianglesTotal:1}});
invalid('embedded byte budget',()=>{},/byte budget/,{budgets:{maxEmbeddedBytes:1}});
invalid('cannot loosen hard caps',()=>{},/tighten/,{budgets:{maxTrianglesPerAsset:DEFAULT_SHMETRO_BUDGETS.maxTrianglesPerAsset+1}});
invalid('cannot add unknown caps',()=>{},/tighten/,{budgets:{unchecked:1}});
invalid('all assets excluded cannot pass the P1 library gate',d=>{d.assets.panel.status='excluded';d.assets.panel.reason='not imported';},/no adapted/);
assert.equal(validateShmetroGeometry(null).ok,false);pass++;

function withSurface(d){
 const p='assets/shmetro/models/block/floor.json',t='assets/shmetro/textures/block/floor.png';
 Object.assign(d.assets.panel,{sourceType:'block-model',sourcePaths:[p],sourceDependencies:[p,t]});d.textures.atlas.sourcePath=t;
 d.surfaces={floor:{id:'floor',assetId:'panel',materialId:'panel',textureId:'atlas',sourceModel:'shmetro:block/floor',tileSizeMetres:[1,1],repeat:true}};
}
function withMount(d){
 const p='assets/shmetro/models/block/railway_sign_middle.json';d.assets.panel.sourceDependencies=[p];
 const common={width:1,height:1,offsetMetres:.001,sourceFace:{model:'shmetro:block/railway_sign_middle',element:2,face:'north'}};
 d.assets.panel.mount={front:'+Z',up:'+Y',widthAxis:'X',dynamicFaces:{front:{...common,position:[.5,.5,.001],rotation:[0,0,0],normal:[0,0,1]},back:{...common,position:[.5,.5,-.001],rotation:[0,Math.PI,0],normal:[0,0,-1]}}};
}
valid('real block surface mapping',withSurface);
valid('opposing project dynamic face mounts',withMount);
for(const [name,change,pattern] of [
 ['non-object surface catalog',d=>d.surfaces=[],/surface catalog/],
 ['surface null record',d=>d.surfaces.floor=null,/surface/],
 ['surface wrong identity',d=>d.surfaces.floor.id='wall',/mapping/],
 ['surface missing asset',d=>d.surfaces.floor.assetId='missing',/mapping/],
 ['surface missing material',d=>d.surfaces.floor.materialId='missing',/mapping/],
 ['surface missing texture',d=>d.surfaces.floor.textureId='missing',/mapping/],
 ['surface mismatched material texture',d=>{d.textures.other={...d.textures.atlas};d.surfaces.floor.textureId='other';},/mapping/],
 ['surface material not used by corresponding asset',d=>{d.materials.other={...d.materials.panel};d.surfaces.floor.materialId='other';},/mapping/],
 ['surface zero metre scale',d=>d.surfaces.floor.tileSizeMetres=[1,0],/tile size/],
 ['surface negative metre scale',d=>d.surfaces.floor.tileSizeMetres=[-1,1],/tile size/],
 ['surface infinite metre scale',d=>d.surfaces.floor.tileSizeMetres=[Infinity,1],/tile size/],
 ['surface NaN metre scale',d=>d.surfaces.floor.tileSizeMetres=[1,NaN],/tile size/],
 ['surface wrong metre tuple',d=>d.surfaces.floor.tileSizeMetres=[1],/tile size/],
 ['surface string repeat',d=>d.surfaces.floor.repeat='true',/repeat/],
 ['surface item model forbidden',d=>d.surfaces.floor.sourceModel='shmetro:item/floor',/source block/],
 ['surface PNG not in source dependencies',d=>d.assets.panel.sourceDependencies.pop(),/source block/],
 ['surface malformed batch list fails closed',d=>d.assets.panel.batches='broken',/mapping/],
 ['surface item PNG forbidden',d=>d.textures.atlas.sourcePath='assets/shmetro/textures/item/floor.png',/source block/],
 ['surface source model mismatch',d=>d.surfaces.floor.sourceModel='shmetro:block/wall_brick_white',/source block/],
 ['surface icon source type forbidden',d=>d.assets.panel.sourceType='item-icon',/source block/],
 ['surface inline PNG required',d=>d.textures.atlas.dataUri='https://example.invalid/floor.png',/PNG/],
 ['surface PNG SHA required',d=>delete d.textures.atlas.sha256,/SHA|PNG/]
])invalid(name,d=>{withSurface(d);change(d);},pattern);
for(const [name,change,pattern] of [
 ['mount invalid axes',d=>d.assets.panel.mount.front='north',/axes/],
 ['mount parallel axes forbidden',d=>d.assets.panel.mount.up='+Z',/axes/],
 ['mount nonarray source dependencies',d=>d.assets.panel.sourceDependencies='broken',/provenance/],
 ['mount array catalog',d=>d.assets.panel.mount.dynamicFaces=[],/object/],
 ['mount null face',d=>d.assets.panel.mount.dynamicFaces.front=null,/mount/],
 ['mount non-finite position',d=>d.assets.panel.mount.dynamicFaces.front.position[0]=NaN,/mount/],
 ['mount non-finite rotation',d=>d.assets.panel.mount.dynamicFaces.front.rotation[1]=Infinity,/mount/],
 ['mount wrong position tuple',d=>d.assets.panel.mount.dynamicFaces.front.position=[0,0],/mount/],
 ['mount zero width',d=>d.assets.panel.mount.dynamicFaces.front.width=0,/mount/],
 ['mount negative height',d=>d.assets.panel.mount.dynamicFaces.front.height=-1,/mount/],
 ['mount infinite height',d=>d.assets.panel.mount.dynamicFaces.front.height=Infinity,/mount/],
 ['mount invalid offset',d=>d.assets.panel.mount.dynamicFaces.front.offsetMetres=-1,/mount/],
 ['mount nonunit source normal',d=>d.assets.panel.mount.dynamicFaces.front.normal=[0,0,2],/normal/],
 ['mount rotation disagrees with source normal',d=>d.assets.panel.mount.dynamicFaces.front.rotation=[0,Math.PI,0],/normal/],
 ['mount front and back swapped',d=>d.assets.panel.mount.front='-Z',/wrong direction/],
 ['mount source element invalid',d=>d.assets.panel.mount.dynamicFaces.front.sourceFace={model:'shmetro:block/railway_sign_middle',element:-1,face:'north'},/provenance/],
 ['mount source face invalid',d=>d.assets.panel.mount.dynamicFaces.front.sourceFace={model:'shmetro:block/railway_sign_middle',element:2,face:'towards'},/provenance/],
 ['mount source dependency absent',d=>d.assets.panel.sourceDependencies=[],/provenance/]
])invalid(name,d=>{withMount(d);change(d);},pattern);

function withGate(d){
 const a=d.assets.panel,p='assets/shmetro/models/dynamic/passing_2020_side.bbmodel',t='assets/shmetro/textures/block/passing_2020_entrance_open.png',r='com/xhg78999/shmetro/render/RenderSpecialPassing.class';
 d.assets={gate_2020_side:a};Object.assign(a,{sourceType:'bbmodel',sourcePaths:[p],sourceDependencies:[p,t,r],mount:{front:'-Z',up:'+Y',widthAxis:'X',passageAxis:'Z',sourceOrigin:[0,0,0],staticState:'open',geometryRole:'side-only',supportsAnimation:false,baseY:0},sourceBinding:{texture:'shmetro:block/passing_2020_entrance_open',texturePath:t,rendererPath:r,inflate:true,reason:'Original renderer atlas binding'}});d.textures.atlas.sourcePath=t;
}
function withMonitor(d){
 const a=d.assets.panel,p='assets/shmetro/models/block/platform_monitor.json';d.assets={platform_monitor_shell:a};
 Object.assign(a,{sourcePaths:[p],sourceDependencies:[p],mount:{front:'-Z',up:'+Y',widthAxis:'X',baseY:0,sourceOrigin:[0,0,0],screenMode:'inactive'},faceMaterialOverrides:[{model:'shmetro:block/platform_monitor',element:2,face:'north',material:'project:shmetro-inactive-screen',reason:'Retain source housing; blank archived camera face'}]});
 d.materials['project:shmetro-inactive-screen']={color:[.01,.01,.01],texture:null,side:'front',source:'project-owned inactive screen'};a.batches[0].material='project:shmetro-inactive-screen';
}
valid('complete P3 source atlas and static-open side contract',withGate);
valid('P3 monitor housing has only a blank project screen',withMonitor);
for(const [name,change,pattern] of [
 ['gate binding absent',a=>delete a.sourceBinding,/binding provenance/],
 ['gate binding invalid shape',a=>a.sourceBinding=[],/binding provenance/],
 ['gate source texture is an item icon',a=>a.sourceBinding.texturePath='assets/shmetro/textures/item/passing_entrance_2020.png',/binding provenance/],
 ['gate incorrect year atlas',a=>a.sourceBinding.texture='shmetro:block/passing_2010_entrance_open',/binding provenance/],
 ['gate inflate omitted',a=>a.sourceBinding.inflate=false,/binding provenance/],
 ['gate source binding reason omitted',a=>a.sourceBinding.reason='',/binding provenance/],
 ['gate renderer evidence omitted',a=>a.sourceBinding.rendererPath='unknown.class',/binding provenance/],
 ['gate renderer evidence missing dependency',a=>a.sourceDependencies.pop(),/binding provenance/],
 ['gate source model missing dependency',a=>a.sourceDependencies.shift(),/binding provenance/],
 ['gate source model is closed',a=>a.sourcePaths[0]='assets/shmetro/models/dynamic/passing_2020_close.bbmodel',/binding provenance/],
 ['gate source model malformed',a=>a.sourcePaths='broken',/binding provenance/],
 ['gate metal fallback forbidden',a=>a.batches[0].material='untextured',/real source atlas/],
 ['gate mount absent',a=>delete a.mount,/static-open side mount/],
 ['gate mount passage wrong axis',a=>a.mount.passageAxis='X',/static-open side mount/],
 ['gate closed state unsupported',a=>a.mount.staticState='closed',/static-open side mount/],
 ['gate animation claim unsupported',a=>a.mount.supportsAnimation=true,/static-open side mount/],
 ['gate complete pair claim unsupported',a=>a.mount.geometryRole='paired-cabinets',/static-open side mount/],
 ['gate origin rebased',a=>a.mount.sourceOrigin=[1,0,0],/static-open side mount/],
 ['gate base nonfinite',a=>a.mount.baseY=NaN,/static-open side mount/],
 ['gate base differs from actual bounds',a=>a.mount.baseY=.1,/static-open side mount/]
])invalid(name,d=>{withGate(d);change(d.assets.gate_2020_side);},pattern);
invalid('gate source atlas not actually bound',d=>{withGate(d);d.textures.atlas.sourcePath='assets/shmetro/textures/block/wrong.png';},/real source atlas/);
for(const [name,change,pattern] of [
 ['monitor source face diagnostics absent',a=>delete a.faceMaterialOverrides,/inactive source screen/],
 ['monitor source face diagnostics empty',a=>a.faceMaterialOverrides=[],/nonempty array|inactive source screen/],
 ['monitor source face diagnostics malformed',a=>a.faceMaterialOverrides={},/nonempty array|inactive source screen/],
 ['monitor static video claimed',a=>a.mount.screenMode='live',/inactive source screen/],
 ['monitor wrong screen face blanked',a=>a.faceMaterialOverrides[0].face='south',/inactive source screen/],
 ['monitor wrong source element blanked',a=>a.faceMaterialOverrides[0].element=3,/inactive source screen/],
 ['monitor override missing reason',a=>a.faceMaterialOverrides[0].reason='',/override provenance/],
 ['monitor override model absent',a=>a.faceMaterialOverrides[0].model='shmetro:block/unavailable',/override provenance/],
 ['monitor override no source dependencies',a=>a.sourceDependencies=[],/override provenance/],
 ['monitor override unbound material',a=>a.batches[0].material='panel',/override provenance/],
 ['monitor override invalid element',a=>a.faceMaterialOverrides[0].element=-1,/override provenance/],
 ['monitor override null record',a=>a.faceMaterialOverrides=[null],/override provenance|inactive source screen/]
])invalid(name,d=>{withMonitor(d);change(d.assets.platform_monitor_shell);},pattern);
invalid('monitor blank material cannot carry archived static texture',d=>{withMonitor(d);d.materials['project:shmetro-inactive-screen'].texture='atlas';},/override provenance/);
invalid('monitor blank material must be project-owned',d=>{withMonitor(d);d.materials['project:shmetro-inactive-screen'].source='archived camera image';},/override provenance/);

console.log(JSON.stringify({pass,fail:0}));

'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createShmetroAssetLibrary } = require('../../parts/34_shmetro_assets');
const { resolveStationAssets, shmetroStationIdentity } = require('../../parts/35_shmetro_profiles');

(async () => {
  const THREE = await import('three');
  let pass = 0;
  const test = (name, run) => { run(); pass++; };
  const triangle = { material: 'panel', positions: [0,0,0,1,0,0,0,1,0], normals: [0,0,1,0,0,1,0,0,1], uvs: [0,0,1,0,0,1] };
  const fixture = () => ({ schema: 1, units: 'metres', axis: 'Y_UP', assets: { panel: { status: 'adapted', batches: [JSON.parse(JSON.stringify(triangle))] } }, materials: { panel: { color: [1,1,1], texture: null } }, textures: {} });
  test('reject invalid source schema', () => assert.throws(() => createShmetroAssetLibrary({}, THREE)));
  const data = fixture(), lib = createShmetroAssetLibrary(data, THREE);
  test('cold cache is empty', () => assert.deepEqual(lib.getStatus().cache, { geometries:0, materials:0, textures:0 }));
  const first = lib.assemble('panel', [{x:1}, {x:2,rotationY:Math.PI/2}]);
  test('uses instanced material batches', () => { assert.equal(first.children.length,1); assert(first.children[0].isInstancedMesh); assert.equal(first.children[0].count,2); assert.equal(first.userData.shmetro.status,'assembled'); });
  test('placement matrix uses actual caller anchors', () => { const m=new THREE.Matrix4(); first.children[0].getMatrixAt(1,m); assert.equal(m.elements[12],2); assert(Math.abs(m.elements[0])<1e-6); });
  const second = lib.assemble('panel');
  test('geometry and material share across groups', () => { assert.equal(first.children[0].geometry,second.children[0].geometry); assert.equal(first.children[0].material,second.children[0].material); assert.equal(lib.getStatus().decodeCount,1); });
  test('cannot clear resources while used', () => { assert.equal(lib.clearCache().cleared,false); assert.equal(lib.getStatus().activeGroups,2); });
  let disposedGeo=0, disposedMat=0;
  first.children[0].geometry.addEventListener('dispose',()=>disposedGeo++); first.children[0].material.addEventListener('dispose',()=>disposedMat++);
  test('release preserves shared geometry/material', () => { assert.equal(lib.release(first).released,true); assert.equal(lib.release(first).released,false); assert.equal(disposedGeo,0); assert.equal(disposedMat,0); });
  const canvas={width:64,height:32};
  const face=lib.setDynamicFace(second,'name',canvas,{contentKey:'3:同名站:forward',width:.5,height:.25,x:1});
  let faceDisposals=0; for(const resource of [face.geometry,face.material,face.material.map])resource.addEventListener('dispose',()=>faceDisposals++);
  test('dynamic faces belong to each assembly', () => { assert.equal(lib.getStatus().dynamicFaces,1); const before=face.material.map.version; assert.equal(lib.setDynamicFace(second,'name',canvas,{contentKey:'3:同名站:forward'}),face); assert.equal(face.material.map.version,before); lib.setDynamicFace(second,'name',canvas,{contentKey:'4:同名站:reverse'}); assert(face.material.map.version>before); });
  test('release destroys dynamic resources exactly once', () => { lib.release(second); assert.equal(faceDisposals,3); assert.equal(lib.getStatus().dynamicFaces,0); });
  test('ten assembly/release cycles reach cache plateau', () => { const before=lib.getStatus().cache; for(let i=0;i<10;i++){const g=lib.assemble('panel'); lib.release(g);} assert.deepEqual(lib.getStatus().cache,before); assert.equal(lib.getStatus().activeGroups,0); assert.equal(lib.getStatus().decodeCount,1); });
  test('explicit cache clear releases resources', () => { assert.equal(lib.clearCache().cleared,true); assert.equal(disposedGeo,1); assert.equal(disposedMat,1); assert.deepEqual(lib.getStatus().cache,{geometries:0,materials:0,textures:0}); });
  test('missing resource uses caller legacy fallback', () => { let reason; const child=new THREE.Group();const g=lib.assemble('missing',[{}],{fallback:info=>{reason=info.reason;return child;}});assert.equal(g.userData.shmetro.status,'fallback');assert(reason.includes('asset-unavailable'));assert.equal(g.children[0],child);lib.release(g); });
  test('disabled category performs no decode', () => { const before=lib.getStatus().decodeCount;const g=lib.assemble('panel',[{}],{enabled:false});assert.equal(g.userData.shmetro.fallbackReason,'category-disabled');assert.equal(lib.getStatus().decodeCount,before);lib.release(g); });
  test('nonfinite placements fail before allocating assets', () => { const g=lib.assemble('panel',[{x:NaN}]);assert.equal(g.userData.shmetro.status,'fallback');assert.equal(lib.getStatus().cache.geometries,0);lib.release(g); });
  test('incomplete material data is never called assembled', () => {const broken=fixture();delete broken.materials.panel;const l=createShmetroAssetLibrary(broken,THREE);const g=l.assemble('panel');assert.equal(g.userData.shmetro.status,'fallback');assert.equal(l.getStatus().cache.geometries,0);l.release(g);});
  test('texture decode is lazy, shared and failure falls back', () => {
    const textured=fixture();textured.materials.panel.texture='atlas';textured.textures.atlas={dataUri:'data:image/png;base64,AA=='};
    let calls=0,fail;const l=createShmetroAssetLibrary(textured,THREE,{loadTexture:(_src,_ok,onError)=>{calls++;fail=onError;return new THREE.Texture();}});
    assert.equal(calls,0);const a=l.assemble('panel'),b=l.assemble('panel');assert.equal(calls,1);assert.equal(l.getStatus().pendingTextures,1);fail();assert.equal(a.userData.shmetro.status,'fallback');assert.equal(b.userData.shmetro.status,'fallback');assert.equal(l.getStatus().errors.length,1);l.release(a);l.release(b);l.clearCache();
  });
  test('scene disposal releases owned assemblies and preserves library roots', () => {
    const l=createShmetroAssetLibrary(fixture(),THREE), scene=new THREE.Group(),g=l.assemble('panel');scene.add(g);
    const context={module:{exports:{}},releaseShmetroAssemblies:target=>l.releaseUnder(target),ArrayBuffer,Map,Set};
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../parts/69_resources.js'),'utf8'),context);
    context.module.exports.disposeSceneResources(scene,l.sharedResources());assert.equal(l.getStatus().activeGroups,0);assert.equal(l.getStatus().cache.geometries,1);assert.equal(scene.children.length,0);assert.equal(l.clearCache().cleared,true);
  });
  test('static identity distinguishes transfer lines and shared services', () => {
    const base={station:'同名站',templateId:'underground_colonnade'};
    const a=shmetroStationIdentity({...base,line:{lineNo:'3',id:'L3'}}),b=shmetroStationIdentity({...base,line:{lineNo:'4',id:'L4'}});
    assert.notEqual(a.stationKey,b.stationKey);const c=shmetroStationIdentity({...base,line:{id:'L34',lineNo:'3'},service:{lineNo:'4',dir:-1}});assert.deepEqual(c.lineNos,['3','4']);assert.equal(c.service.dir,-1);
  });
  test('P1 default keeps every existing category', () => {const result=resolveStationAssets({line:{lineNo:'1'},station:'人民广场'});assert(Object.values(result.assets).every(a=>a.status==='retained-existing'&&a.fallbackReason));});
  test('station rules override line, template and global rules', () => {
    const rules={defaults:{tvm:'default'},lines:{'1':{tvm:'line'}},templates:{underground:{tvm:'template'}},lineTemplates:{'1:underground':{tvm:'combined'}},stations:{'1:人民广场':{tvm:'station'}}};
    const r=resolveStationAssets({line:{lineNo:'1'},station:'人民广场',templateId:'underground'},{enabled:true,rules,catalog:{station:{}}});assert.equal(r.assets.tvm.sourceAssetId,'station');assert.equal(r.assets.tvm.selectedBy,'station');
  });
  test('missing assets and explicit category opt-out retain old appearance', () => {const r=resolveStationAssets({line:'2',station:'陆家嘴'},{enabled:true,rules:{defaults:{tvm:'absent',gate:'gate'}},catalog:{gate:{}},disabledCategories:['gate']});assert.equal(r.assets.tvm.fallbackReason,'asset-unavailable');assert.equal(r.assets.gate.fallbackReason,'phase-disabled');});
  test('special door contracts and concourse placement remain explicit', () => {for(const n of ['41','51','CF']){const r=resolveStationAssets({line:n,station:'样本站'},{enabled:true,rules:{defaults:{psd:'door'}},catalog:{door:{}}});assert.equal(r.assets.psd.status,'retained-existing');assert.equal(r.assets.psd.fallbackReason,'existing-door-layout-contract');assert.equal(r.assets.gate.placement,'concourse-only');}});
  test('higher-priority station rule can restore a disabled lower rule', () => { const r=resolveStationAssets({line:'1',station:'人民广场'},{enabled:true,catalog:{panel:{}},rules:{defaults:{tvm:false},stations:{'1:人民广场':{tvm:'panel'}}}});assert.equal(r.assets.tvm.sourceAssetId,'panel'); });
  test('excluded catalog entries remain fallbacks', () => { const r=resolveStationAssets({line:'1',station:'人民广场'},{enabled:true,catalog:{panel:{status:'excluded'}},rules:{defaults:{tvm:'panel'}}});assert.equal(r.assets.tvm.status,'retained-existing'); });
  test('fallback disposal follows caller legacy ownership', () => { let count=0;const l=createShmetroAssetLibrary(fixture(),THREE,{disposeFallback:()=>count++});const g=l.assemble('absent',[{}],{fallback:()=>new THREE.Group()});l.release(g);l.release(g);assert.equal(count,1); });
  test('fallback callback errors retain an inspectable group', () => { const g=lib.assemble('absent',[{}],{fallback:()=>{throw new Error('legacy failed');}});assert.equal(g.userData.shmetro.fallbackError,'legacy failed');lib.release(g); });
  test('every current line-station profile executes the same rule entrypoint', () => {
    const {buildNetworkBaseline}=require('../../scripts/shmetro-network');
    const baseline=buildNetworkBaseline(),types=new Map(baseline.stationTypes.map(t=>[t.id,t]));
    let visited=0; for(const station of baseline.stations){ const template=types.get(station.stationTypeIds[0]); const result=resolveStationAssets({line:{lineNo:station.lineNo},station:station.name,templateId:template.templateId});assert.equal(result.stationKey,station.lineNo+':'+station.name);assert(Object.values(result.assets).every(item=>item.status==='retained-existing'&&item.fallbackReason));visited++; }
    assert.equal(visited,baseline.summary.lineStationCount);assert.equal(visited,532);assert.equal(baseline.coverage.unrepresentedStationIds.length,0);
  });
  test('synchronous texture failure never leaves newly assembled meshes', () => { const d=fixture();d.materials.panel.texture='atlas';d.textures.atlas={dataUri:'data:image/png;base64,AA=='};const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_s,_ok,error)=>{error();return new THREE.Texture();}});const g=l.assemble('panel');assert.equal(g.userData.shmetro.status,'fallback');assert.equal(g.children.length,0);l.release(g);assert.equal(l.clearCache().cleared,true); });
  test('unknown prototype asset ids cannot break later texture failure', () => { const d=fixture();d.materials.panel.texture='atlas';d.textures.atlas={dataUri:'data:image/png;base64,AA=='};let fail;const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_s,_ok,error)=>{fail=error;return new THREE.Texture();}});const missing=l.assemble('constructor'),real=l.assemble('panel');assert.doesNotThrow(()=>fail());assert.equal(real.userData.shmetro.status,'fallback');l.release(missing);l.release(real);l.clearCache(); });
  test('new shared service metadata requires no hardcoded line whitelist', () => {const value=shmetroStationIdentity({line:{id:'NEW_SHARED',lineNo:'7',shared:true,badge:'7/9'},station:'未来换乘站'});assert.deepEqual(value.lineNos,['7','9']);assert.equal(value.stationKey,'7/9:未来换乘站');assert.throws(()=>shmetroStationIdentity({line:{lineNo:'7',shared:true},station:'未来站'}));});
  test('partial fallback assets cannot appear assembled', () => {const d=fixture();d.assets.panel.status='fallback';const l=createShmetroAssetLibrary(d,THREE),g=l.assemble('panel');assert.equal(g.userData.shmetro.status,'fallback');assert.equal(l.getStatus().decodeCount,0);l.release(g);});
  test('malformed fallback material cannot break other texture errors', () => {const d=fixture();d.assets.broken={batches:[{...triangle,material:'missing'}]};d.materials.panel.texture='atlas';d.textures.atlas={dataUri:'data:image/png;base64,AA=='};let fail;const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_s,_ok,error)=>{fail=error;return new THREE.Texture();}});const broken=l.assemble('broken'),real=l.assemble('panel');assert.doesNotThrow(()=>fail());l.release(broken);l.release(real);l.clearCache();});
  test('two asynchronous texture failures preserve the same legacy fallback', () => {
    const d=fixture();d.assets.panel.batches.push({...triangle,material:'other'});d.materials.panel.texture='one';d.materials.other={color:[1,1,1],texture:'two'};d.textures.one={dataUri:'data:image/png;base64,AA=='};d.textures.two={dataUri:'data:image/png;base64,AQ=='};
    const handlers=new Map(),legacy=new THREE.Group();legacy.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));let fallbackCount=0;const {disposeSceneResources}=require('../../parts/69_resources');const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(source,_ok,error)=>{handlers.set(source.dataUri,error);return new THREE.Texture();},disposeFallback:group=>disposeSceneResources(group)});
    const group=l.assemble('panel',[{}],{fallback:()=>{fallbackCount++;return legacy;}});handlers.get(d.textures.one.dataUri)();assert.equal(fallbackCount,1);assert.equal(legacy.children.length,1);handlers.get(d.textures.two.dataUri)();assert.equal(fallbackCount,1);assert.equal(legacy.children.length,1);l.release(group);assert.equal(legacy.children.length,0);l.clearCache();
  });
  test('disabled groups are not rebuilt by another group texture failure', () => {const d=fixture();d.materials.panel.texture='atlas';d.textures.atlas={dataUri:'data:image/png;base64,AA=='};let fail,count=0;const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_s,_ok,error)=>{fail=error;return new THREE.Texture();}});const disabled=l.assemble('panel',[{}],{enabled:false,fallback:()=>{count++;return new THREE.Group();}}),real=l.assemble('panel');assert.equal(count,1);fail();assert.equal(count,1);assert.equal(disabled.userData.shmetro.fallbackReason,'category-disabled');l.release(disabled);l.release(real);l.clearCache();});
  test('synchronous onError followed by loader throw keeps the first legacy fallback', () => {const d=fixture();d.assets.panel.batches.push({...triangle,material:'other'});d.materials.panel.texture='one';d.materials.other={color:[1,1,1],texture:'two'};d.textures.one={dataUri:'data:image/png;base64,AA=='};d.textures.two={dataUri:'data:image/png;base64,AQ=='};let calls=0,fallbackCalls=0;const legacy=new THREE.Group();legacy.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));const {disposeSceneResources}=require('../../parts/69_resources');const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_s,_ok,error)=>{calls++;if(calls===1){error();return new THREE.Texture();}throw new Error('second decoder threw');},disposeFallback:group=>disposeSceneResources(group)});const g=l.assemble('panel',[{}],{fallback:()=>{fallbackCalls++;return legacy;}});assert.equal(calls,2);assert.equal(fallbackCalls,1);assert.equal(legacy.children.length,1);assert.equal(g.userData.shmetro.fallbackReason,'texture-load-failed:one');l.release(g);assert.equal(legacy.children.length,0);l.clearCache();});
  test('custom loaders retain the declared V-up PNG upload convention', () => {const d=fixture();d.materials.panel.texture='atlas';d.textures.atlas={dataUri:'data:image/png;base64,AA=='};const l=createShmetroAssetLibrary(d,THREE,{loadTexture:(_source,loaded)=>{const texture=new THREE.Texture();texture.flipY=false;loaded();return texture;}});const g=l.assemble('panel');assert.equal(g.userData.shmetro.status,'assembled');assert.equal(g.children[0].material.map.flipY,true);assert.equal(l.getStatus().pendingTextures,0);l.release(g);l.clearCache();});
  console.log(JSON.stringify({pass,fail:0}));
})().catch(error=>{console.error(error);process.exitCode=1;});

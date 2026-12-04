'use strict';
const crypto = require('crypto');

// Separate P1 library caps; the existing Blender station-kit limits are unchanged.
const DEFAULT_SHMETRO_BUDGETS = Object.freeze({
  maxTrianglesPerAsset: 6000, maxMaterialBatchesPerAsset: 32,
  maxTrianglesTotal: 20000, maxTextures: 64,
  maxTexturePixels: 16777216, maxEmbeddedBytes: 8388608
});

function validateShmetroInterfaces(data) {
  const errors=[],assets=data&&data.assets||{},materials=data&&data.materials||{},textures=data&&data.textures||{};
  const finite=v=>typeof v==='number'&&Number.isFinite(v);
  const tuple=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
  const catalog=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const sourcePath=id=>typeof id==='string'&&/^shmetro:block\/[a-z0-9_/-]+$/.test(id)?'assets/shmetro/models/'+id.slice(8)+'.json':null;
  if(data&&data.surfaces!=null&&!catalog(data.surfaces))errors.push('surface catalog must be an object');
  for(const [id,surface] of Object.entries(catalog(data&&data.surfaces)?data.surfaces:{})){
    const asset=surface&&assets[surface.assetId],material=surface&&materials[surface.materialId],texture=surface&&textures[surface.textureId];
    if(!catalog(surface)||surface.id!==id||!asset||asset.status!=='adapted'||!material||material.texture!==surface.textureId||!texture||!Array.isArray(asset.batches)||!asset.batches.some(b=>b&&b.material===surface.materialId)) errors.push('surface '+id+': unavailable asset/material/texture mapping');
    if(!surface||typeof surface.repeat!=='boolean'||!Array.isArray(surface.tileSizeMetres)||surface.tileSizeMetres.length!==2||surface.tileSizeMetres.some(n=>!finite(n)||n<=0)) errors.push('surface '+id+': invalid repeat or metre tile size');
    const path=surface&&sourcePath(surface.sourceModel);
    if(!path||!asset||asset.sourceType!=='block-model'||!Array.isArray(asset.sourcePaths)||!asset.sourcePaths.includes(path)||!Array.isArray(asset.sourceDependencies)||!asset.sourceDependencies.includes(path)||!texture||!asset.sourceDependencies.includes(texture.sourcePath)||!/^assets\/shmetro\/textures\/block\/[a-z0-9_/-]+\.png$/.test(texture.sourcePath||'')) errors.push('surface '+id+': must use corresponding source block model and PNG');
    if(texture&&(!/^data:image\/png;base64,[A-Za-z0-9+/]*={0,2}$/.test(texture.dataUri||'')||!texture.sha256))errors.push('surface '+id+': real inline source PNG required');
  }
  // P3 uses complete original side cabinets with explicitly bound source atlases.
  // A generic gray material or an animated/closed gate must not impersonate this contract.
  for(const [id,asset] of Object.entries(assets)){
    if(!asset||['excluded','fallback'].includes(asset.status))continue;
    const gate=/^gate_(2000|2010|2020)_side$/.exec(id);
    if(gate||asset.sourceBinding!=null){
      const binding=asset.sourceBinding,year=gate&&gate[1],model='assets/shmetro/models/dynamic/passing_'+year+'_side.bbmodel';
      const texturePath='assets/shmetro/textures/block/passing_'+year+'_entrance_open.png',renderer='com/xhg78999/shmetro/render/RenderSpecialPassing.class';
      if(!gate||!catalog(binding)||binding.texture!=='shmetro:block/passing_'+year+'_entrance_open'||binding.texturePath!==texturePath||binding.rendererPath!==renderer||binding.inflate!==true||typeof binding.reason!=='string'||!binding.reason.trim()||asset.sourceType!=='bbmodel'||!Array.isArray(asset.sourcePaths)||asset.sourcePaths.length!==1||asset.sourcePaths[0]!==model||!Array.isArray(asset.sourceDependencies)||![model,texturePath,renderer].every(p=>asset.sourceDependencies.includes(p)))errors.push(id+': invalid P3 source atlas binding provenance');
      if(!Array.isArray(asset.batches)||!asset.batches.length||asset.batches.some(batch=>{const material=batch&&materials[batch.material],texture=material&&textures[material.texture];return !texture||texture.sourcePath!==texturePath;}))errors.push(id+': P3 side cabinet requires its real source atlas');
      const mount=asset.mount;
      if(!catalog(mount)||mount.front!=='-Z'||mount.up!=='+Y'||mount.widthAxis!=='X'||mount.passageAxis!=='Z'||mount.staticState!=='open'||mount.geometryRole!=='side-only'||mount.supportsAnimation!==false||!tuple(mount.sourceOrigin)||mount.sourceOrigin.some(n=>n!==0)||!finite(mount.baseY)||!asset.bounds||!tuple(asset.bounds.min)||Math.abs(mount.baseY-asset.bounds.min[1])>1e-7)errors.push(id+': invalid P3 static-open side mount');
    }
    if(asset.faceMaterialOverrides!=null){
      if(!Array.isArray(asset.faceMaterialOverrides)||!asset.faceMaterialOverrides.length){errors.push(id+': source face material overrides must be a nonempty array');continue;}
      for(const override of asset.faceMaterialOverrides){
        const path=override&&sourcePath(override.model),material=override&&materials[override.material];
        if(!catalog(override)||!path||!Number.isSafeInteger(override.element)||override.element<0||!['down','up','north','south','west','east'].includes(override.face)||typeof override.reason!=='string'||!override.reason.trim()||!Array.isArray(asset.sourcePaths)||!asset.sourcePaths.includes(path)||!Array.isArray(asset.sourceDependencies)||!asset.sourceDependencies.includes(path)||!material||material.texture||!/^project-owned /.test(material.source||'')||!Array.isArray(asset.batches)||!asset.batches.some(batch=>batch&&batch.material===override.material))errors.push(id+': invalid source face material override provenance');
      }
    }
    if(id==='platform_monitor_shell'){
      const overrides=asset.faceMaterialOverrides,mount=asset.mount;
      if(!catalog(mount)||mount.screenMode!=='inactive'||!Array.isArray(overrides)||overrides.length!==1||!overrides[0]||overrides[0].model!=='shmetro:block/platform_monitor'||overrides[0].element!==2||overrides[0].face!=='north'||overrides[0].material!=='project:shmetro-inactive-screen')errors.push(id+': monitor housing requires the inactive source screen face');
    }
  }
  const directions={'+X':[1,0,0],'-X':[-1,0,0],'+Y':[0,1,0],'-Y':[0,-1,0],'+Z':[0,0,1],'-Z':[0,0,-1]};
  for(const [id,asset] of Object.entries(assets)){
    if(!asset||asset.mount==null)continue;
    const mount=asset.mount;
    if(!catalog(mount)||!directions[mount.front]||!directions[mount.up]||!['X','Y','Z'].includes(mount.widthAxis)||new Set([String(mount.front).slice(-1),String(mount.up).slice(-1),mount.widthAxis]).size!==3)errors.push(id+': invalid mount axes');
    if(mount.dynamicFaces!=null&&!catalog(mount.dynamicFaces)){errors.push(id+': dynamic face mounts must be an object');continue;}
    for(const [key,face] of Object.entries(mount.dynamicFaces||{})){
      if(!catalog(face)||!tuple(face.position)||!tuple(face.rotation)||!tuple(face.normal)||!finite(face.width)||face.width<=0||!finite(face.height)||face.height<=0||!finite(face.offsetMetres)||face.offsetMetres<=0){errors.push(id+' '+key+': invalid dynamic face mount');continue;}
      // Three.js Euler XYZ: a PlaneGeometry's +Z is transformed by Rz, Ry, then Rx.
      const [x,y]=face.rotation,expected=[Math.sin(y),-Math.sin(x)*Math.cos(y),Math.cos(x)*Math.cos(y)];
      if(Math.abs(Math.hypot(...face.normal)-1)>1e-5||face.normal.some((n,i)=>Math.abs(n-expected[i])>1e-5))errors.push(id+' '+key+': dynamic face rotation and source normal disagree');
      const direction=directions[mount.front],dot=direction&&face.normal.reduce((sum,n,i)=>sum+n*direction[i],0);
      if(direction&&((key==='front'&&dot<=0)||(key==='back'&&dot>=0)))errors.push(id+' '+key+': front/back mount faces wrong direction');
      const source=face.sourceFace,path=source&&sourcePath(source.model);
      if(!path||!Number.isSafeInteger(source.element)||source.element<0||!['down','up','north','south','west','east'].includes(source.face)||!Array.isArray(asset.sourceDependencies)||!asset.sourceDependencies.includes(path))errors.push(id+' '+key+': missing dynamic source face provenance');
    }
  }
  const psd=data&&data.psd;
  if(psd!=null){
    const upstream=psd.source&&psd.source.upstream, renderer='com/xhg78999/shmetro/render/RenderShanghaiPSDDoor.class', nested='com/xhg78999/shmetro/render/RenderShanghaiPSDDoor$ModelSingleCube.class', top='com/xhg78999/shmetro/render/RenderShanghaiPSDTop.class';
    if(psd.schema!==1||!catalog(psd.source)||psd.source.renderer!==renderer||psd.source.topRenderer!==top||JSON.stringify(psd.renderer)!==JSON.stringify(psd.source)||!Array.isArray(psd.source.sourcePaths)||!psd.source.sourcePaths.includes(renderer)||!psd.source.sourcePaths.includes(top)||!/^([a-f0-9]{64})$/.test(psd.source.sourceHash||''))errors.push('PSD source renderer provenance is invalid');
    if(!catalog(upstream)||upstream.commit!=='2525e231c97a973af6272ff8a125606b64a5ace6'||upstream.fileCount!==15||!Array.isArray(upstream.files)||upstream.files.length!==15||!String(upstream.license||'').includes('MIT')||!/^([a-f0-9]{64})$/.test(upstream.envelopeSha256||''))errors.push('PSD independent MTR dependency envelope is invalid');
    if(Array.isArray(upstream&&upstream.files)){const paths=new Set();for(const f of upstream.files){if(!catalog(f)||typeof f.path!=='string'||paths.has(f.path)||!/^([a-f0-9]{64})$/.test(f.sha256||'')||!/^([a-f0-9]{40})$/.test(f.gitBlobSha||'')||!Number.isSafeInteger(f.bytes)||f.bytes<1)errors.push('PSD upstream file provenance is invalid');paths.add(f&&f.path);}}
    if(!Array.isArray(psd.assetIds)||new Set(psd.assetIds).size!==psd.assetIds.length)errors.push('PSD asset id catalog is invalid');
    for(const id of psd.assetIds||[])if(!assets[id]||assets[id].status!=='adapted')errors.push('PSD required asset unavailable: '+id);
    const box=(id,expected)=>{const a=assets[id];if(!a||a.sourceType!=='java-renderer'||!catalog(a.javaBox)||JSON.stringify(a.javaBox.box)!==JSON.stringify(expected)||a.javaBox.mirror!==false||!Array.isArray(a.sourcePaths)||!a.sourcePaths.includes(renderer)||!a.sourcePaths.includes(nested)||!Array.isArray(a.sourceDependencies)||!a.sourceDependencies.includes(renderer)||!a.sourceDependencies.includes(nested))errors.push('PSD Java cube source/geometry contract invalid: '+id);};
    const moving=psd.moving||{};
    for(const half of ['bottom','top'])for(const side of ['left','right']){
      const id=moving[half]&&moving[half][side];box(id,[36,18,0,0,0,16,16,2]);
      const mount=assets[id]&&assets[id].mount;if(!catalog(mount)||mount.front!=='-Z'||mount.widthAxis!=='X')errors.push('PSD moving body mount invalid: '+id);
      const expected=side==='left'?[[20,18,0,0,0,8,16,2],[20,18,8,0,2,8,16,2]]:[[20,18,8,0,0,8,16,2],[20,18,0,0,2,8,16,2]];for(const [layer,exp] of [['layer1',expected[0]],['layer2',expected[1]]]){const eid=moving.end&&moving.end[half]&&moving.end[half][side]&&moving.end[half][side][layer];box(eid,exp);}
    }
    for(const half of ['bottom','top'])for(const side of ['left','right'])for(const state of ['on','off']){const id=psd.lights&&psd.lights.assets&&psd.lights.assets[side]&&psd.lights.assets[side][state];box(id,[16,16,side==='left'?0:15,-1,5,1,1,1]);const a=assets[id],m=a&&a.mount;if(!catalog(m)||!catalog(m.referenceBounds)||JSON.stringify(m.referenceBounds)!==JSON.stringify(psd.lights.referenceBounds))errors.push('PSD lamp must fit against the normal body reference bounds: '+id);if(state==='on'&&a&&!a.batches.some(b=>materials[b.material]&&materials[b.material].unlit===true))errors.push('PSD on-lamp material must be unlit: '+id);}
    for(const family of ['fixed','end'])for(const half of ['bottom','top'])for(const side of family==='fixed'?['left','middle','right','single']:['single','left','middle','right','both','left_air','right_air','left_door','right_door']){const id=psd[family]&&psd[family][half]&&psd[family][half][side],a=id&&assets[id];if(!a||a.sourceType!=='block-model'||!a.sourcePaths||!a.sourcePaths.length)errors.push('PSD static source variant unavailable: '+family+':'+half+':'+side);const mount=a&&a.mount,front=family==='fixed'?'+X':'+Z',widthAxis=family==='fixed'?'Z':'X';if(a&&(!catalog(mount)||mount.front!==front||mount.widthAxis!==widthAxis))errors.push('PSD static source canonical axes invalid: '+family+':'+half+':'+side);if(family==='fixed'&&a&&(!a.stateSelection||!a.stateSelection.state||a.stateSelection.state.facing!=='west'))errors.push('PSD fixed panes must use canonical west source state: '+id);}
    const header=psd.header||{};if(header.assetId!=='psd_header_source'||!catalog(header.variants)||header.variants.body!=='psd_header_source'||header.variants.leftEnd!=='psd_header_left_end'||header.variants.rightEnd!=='psd_header_right_end'||JSON.stringify(header.referenceBounds)!==JSON.stringify({min:[0,0,0],max:[1,1,1]}))errors.push('PSD header multipart variants/reference bounds invalid');
    for(const name of ['body','leftEnd','rightEnd']){const a=assets[header.variants&&header.variants[name]],mount=a&&a.mount;if(!a||a.sourceType!=='block-model'||!a.sourceDependencies.some(p=>p.endsWith('/blockstates/psd_top.json'))||!catalog(mount)||mount.front!=='+X'||mount.widthAxis!=='Z')errors.push('PSD header must retain original multipart blockstate/canonical axes: '+name);}
    const light=psd.lights;if(!catalog(light)||light.available!==true||light.sourceRule!=='upper half only; queued from copied closed base matrix before any leaf travel; on state uses unlit material')errors.push('PSD source lamp behavior contract missing');
    for(const key of ['destination','railmap']){const display=psd.displays&&psd.displays[key];if(!display||display.bottom!==psd.fixed.bottom.middle||display.top!==psd.fixed.top.middle||display.sourceBlockstate!=='shmetro:psd_glass_'+key)errors.push('PSD '+key+' display must route through fixed middle assets and source blockstate');}for(const p of ['assets/shmetro/textures/rendering/arrow_left.png','assets/shmetro/textures/rendering/arrow_right.png','assets/shmetro/textures/rendering/loopline_left.png','assets/shmetro/textures/rendering/loopline_right.png']){const id=psd.displays&&psd.displays.textureIds&&psd.displays.textureIds[p],t=id&&textures[id];if(!t||t.sourcePath!==p)errors.push('PSD original RMG texture missing: '+p);}
  }
  return errors;
}

function validateShmetroGeometry(data, options = {}) {
  const errors = [], budgets = { ...DEFAULT_SHMETRO_BUDGETS };
  let errorCount = 0;
  const fail = message => { errorCount++; if (errors.length < 100) errors.push(message); };
  for (const [key, value] of Object.entries(options.budgets || {})) {
    if (!(key in budgets) || !Number.isSafeInteger(value) || value < 1 || value > budgets[key]) fail('budget override must tighten a known cap: ' + key);
    else budgets[key] = value;
  }
  const own = (value, key) => value && Object.prototype.hasOwnProperty.call(value, key);
  const tuple = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  const arrays = value => Array.isArray(value) && value.every(Number.isFinite);
  const near = (a, b) => Math.abs(a - b) <= 1e-5;
  const stats = { assets:0, excluded:0, triangles:0, vertices:0, batches:0, textures:0, embeddedBytes:0 };
  if (!data || typeof data !== 'object') return { ok:false, errors:['SHMETRO data is missing'], errorCount:1, stats, budgets };
  if (data.schema !== 1 || data.units !== 'metres' || data.axis !== 'Y_UP') fail('schema/units/axis contract mismatch');
  const assets = data.assets || {}, materials = data.materials || {}, textures = data.textures || {};
  if (!Object.keys(assets).length) fail('asset catalog is empty');
  for (const [id, asset] of Object.entries(assets)) {
    if (!asset || typeof asset !== 'object') { fail(id + ': invalid asset'); continue; }
    if (['excluded','fallback'].includes(asset.status)) {
      stats.excluded++;
      if (typeof asset.reason !== 'string' || !asset.reason.trim()) fail(id + ': excluded asset requires an explicit reason');
      continue;
    }
    stats.assets++;
    const batches = asset.batches;
    if (!Array.isArray(batches) || !batches.length) { fail(id + ': geometry batches are missing'); continue; }
    if (batches.length > budgets.maxMaterialBatchesPerAsset) fail(id + ': material batch budget exceeded');
    const actualMin = [Infinity,Infinity,Infinity], actualMax = [-Infinity,-Infinity,-Infinity];
    let triangles = 0, vertices = 0;
    for (let bi = 0; bi < batches.length; bi++) {
      const batch = batches[bi], label = id + '[' + bi + ']';
      stats.batches++;
      if (!batch || !own(materials, batch.material)) fail(label + ': material is unavailable');
      if (!batch || !arrays(batch.positions) || !batch.positions.length || batch.positions.length % 3 || !arrays(batch.normals) || batch.normals.length !== batch.positions.length || !arrays(batch.uvs) || batch.uvs.length * 3 !== batch.positions.length * 2) { fail(label + ': invalid finite position/normal/UV buffers'); continue; }
      const p = batch.positions, n = batch.normals, uv = batch.uvs, count = p.length / 3;
      vertices += count;
      for (let i=0;i<p.length;i+=3) for (let axis=0;axis<3;axis++) { actualMin[axis]=Math.min(actualMin[axis],p[i+axis]); actualMax[axis]=Math.max(actualMax[axis],p[i+axis]); }
      for (let i=0;i<n.length;i+=3) if (Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)>1e-4) fail(label + ': normals must be unit length');
      if (uv.some(v=>v < -1e-6 || v > 1+1e-6)) fail(label + ': UV is outside normalized texture bounds');
      const indices = batch.indices == null ? Array.from({length:count},(_,i)=>i) : batch.indices;
      if (!Array.isArray(indices) || !indices.length || indices.length % 3 || indices.some(i=>!Number.isInteger(i)||i<0||i>=count)) { fail(label + ': invalid triangle indices'); continue; }
      triangles += indices.length / 3;
      for (let i=0;i<indices.length;i+=3) {
        const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
        const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
        const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx,length=Math.hypot(cx,cy,cz);
        if (!(length>1e-12)) { fail(label + ': degenerate triangle'); continue; }
        for (const v of [a,b,c]) if ((cx*n[v]+cy*n[v+1]+cz*n[v+2])/length < .999) fail(label + ': triangle winding and normal disagree');
      }
    }
    if (!Number.isInteger(asset.triangles) || asset.triangles !== triangles) fail(id + ': triangle count metadata mismatch');
    if (!Number.isInteger(asset.vertexCount) || asset.vertexCount !== vertices) fail(id + ': vertex count metadata mismatch');
    if (triangles > budgets.maxTrianglesPerAsset) fail(id + ': triangle budget exceeded');
    if (!asset.bounds || !tuple(asset.bounds.min) || !tuple(asset.bounds.max) || asset.bounds.min.some((v,i)=>v>asset.bounds.max[i]||!near(v,actualMin[i])||!near(asset.bounds.max[i],actualMax[i]))) fail(id + ': bounds do not match actual geometry');
    stats.triangles += triangles; stats.vertices += vertices;
  }
  if (!stats.assets) fail('no adapted asset geometry is available');
  if (stats.triangles > budgets.maxTrianglesTotal) fail('total triangle budget exceeded');
  for (const [id, material] of Object.entries(materials)) {
    if (!material || typeof material !== 'object') { fail(id + ': invalid material'); continue; }
    if (!tuple(material.color) || material.color.some(v=>v<0||v>1)) fail(id + ': material color must be linear RGB in [0,1]');
    if (material.texture && !own(textures, material.texture)) fail(id + ': texture is unavailable');
    if (material.side != null && !['front','back','double'].includes(material.side)) fail(id + ': invalid material side');
    for (const key of ['opacity','alphaTest','metalness','roughness']) if (material[key] != null && (!Number.isFinite(material[key])||material[key]<0||material[key]>1)) fail(id + ': invalid material ' + key);
  }
  stats.textures=Object.keys(textures).length;
  if (stats.textures>budgets.maxTextures) fail('texture count budget exceeded');
  for (const [id, texture] of Object.entries(textures)) {
    if (!texture || !/^data:image\/png;base64,[A-Za-z0-9+/]*={0,2}$/.test(texture.dataUri || '')) { fail(id + ': expected a complete inline PNG'); continue; }
    const raw=Buffer.from(texture.dataUri.slice(texture.dataUri.indexOf(',')+1),'base64'); stats.embeddedBytes+=raw.length;
    if (raw.length<45 || raw.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || raw.subarray(12,16).toString()!=='IHDR' || raw.subarray(raw.length-8,raw.length-4).toString()!=='IEND') { fail(id + ': invalid PNG structure'); continue; }
    const width=raw.readUInt32BE(16),height=raw.readUInt32BE(20);
    if (!width||!height||texture.width!==width||texture.height!==height) fail(id + ': PNG dimensions mismatch');
    if (width*height>budgets.maxTexturePixels) fail(id + ': texture pixel budget exceeded');
    if (texture.sha256!==crypto.createHash('sha256').update(raw).digest('hex')) fail(id + ': embedded texture SHA-256 mismatch');
  }
  if (stats.embeddedBytes>budgets.maxEmbeddedBytes) fail('embedded texture byte budget exceeded');
  for(const error of validateShmetroInterfaces(data))fail(error);
  return { ok:errorCount===0, errors, errorCount, stats, budgets };
}

module.exports = { DEFAULT_SHMETRO_BUDGETS, validateShmetroGeometry, validateShmetroInterfaces };

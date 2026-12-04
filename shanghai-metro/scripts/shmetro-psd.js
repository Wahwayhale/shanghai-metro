'use strict';
const crypto = require('crypto');
const path = require('path');
const RENDERER = 'com/xhg78999/shmetro/render/RenderShanghaiPSDDoor.class';
const TOP_RENDERER = 'com/xhg78999/shmetro/render/RenderShanghaiPSDTop.class';
const MODEL_SINGLE = 'com/xhg78999/shmetro/render/RenderShanghaiPSDDoor$ModelSingleCube.class';
const COMMIT = '2525e231c97a973af6272ff8a125606b64a5ace6';
const JAVA_SOURCES = [RENDERER, MODEL_SINGLE];
const BODY_BOUNDS = { min: [-.5, 0, .375], max: [.5, 1, .5] };
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function sha1(value) { return crypto.createHash('sha1').update(value).digest('hex'); }
function gitBlobSha(bytes) { return sha1(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes])); }
function verifyEnvelope(envelope) {
  const errors = [];
  if (!envelope || envelope.schema !== 1 || envelope.commit !== COMMIT || envelope.upstream !== 'Minecraft-Transit-Railway/Minecraft-Transit-Railway') errors.push('upstream MTR envelope identity/commit mismatch');
  if (!envelope || !Array.isArray(envelope.files) || envelope.files.length !== 15) errors.push('upstream MTR envelope must contain 15 pinned files');
  const seen = new Set(), decoded = new Map();
  for (const file of envelope && Array.isArray(envelope.files) ? envelope.files : []) {
    if (!file || typeof file.path !== 'string' || file.path.startsWith('/') || file.path.split('/').includes('..') || seen.has(file.path)) { errors.push('unsafe or duplicate upstream path'); continue; }
    seen.add(file.path);
    let bytes;
    try { bytes = Buffer.from(String(file.base64 || ''), 'base64'); } catch (_) { bytes = Buffer.alloc(0); }
    if (!bytes.length || bytes.toString('base64') !== file.base64 || bytes.length !== file.bytes || sha256(bytes) !== file.sha256 || gitBlobSha(bytes) !== file.gitBlobSha) errors.push('upstream envelope content hash/length mismatch: ' + file.path);
    else decoded.set(file.path, bytes);
    if (file.url && !file.url.includes('ref=' + COMMIT)) errors.push('upstream URL is not pinned to the declared commit: ' + file.path);
  }
  const must = ['assets/mtr/models/block/psd_glass_left_base.json','assets/mtr/models/block/psd_glass_middle_base.json','assets/mtr/models/block/psd_glass_right_base.json','assets/mtr/models/block/psd_top_left.json','assets/mtr/models/block/psd_top_right.json','assets/mtr/models/block/psd_top_left_edge.json','assets/mtr/models/block/psd_top_right_edge.json','assets/mtr/models/block/psd_top_left_base.json','assets/mtr/models/block/psd_top_right_base.json','assets/mtr/textures/block/psd_top.png','assets/mtr/textures/block/psd_top_edge.png','assets/mtr/textures/block/psd_side_light.png','assets/mtr/textures/block/light_on.png','assets/mtr/textures/block/light_off.png','LICENSE'];
  for (const p of must) if (!decoded.has(p)) errors.push('upstream envelope dependency missing: ' + p);
  if (!String(envelope && envelope.license || '').includes('MIT')) errors.push('upstream original license evidence missing');
  if (errors.length) { const e = new Error('Invalid upstream MTR envelope: ' + errors.slice(0, 8).join('; ')); e.errors = errors; throw e; }
  return { files: decoded, fileCount: decoded.size, bytes: [...decoded.values()].reduce((n, b) => n + b.length, 0), envelopeSha256: sha256(Buffer.from(JSON.stringify(envelope))), commit: envelope.commit, upstream: envelope.upstream, license: envelope.license };
}
function fullMap(rawMap, verified) {
  const map = new Map(rawMap), origins = new Map();
  const addExact = (target, bytes, origin) => { map.set(target, bytes); origins.set(target, origin); };
  for (const [sourcePath, bytes] of verified.files) {
    addExact(sourcePath, bytes, sourcePath);
    if (sourcePath.startsWith('assets/mtr/')) { const fallback=sourcePath.replace(/^assets\/mtr\//, 'assets/shmetro/'); if(!map.has(fallback)) addExact(fallback,bytes,sourcePath); }
  }
  map.originForPath = name => origins.get(name) || name;
  map.exactNamespaces = true;
  map.upstreamPaths = new Set(verified.files.keys());
  map.upstreamEnvelope = verified;
  return map;
}
function sourceHash(paths, map) {
  const sorted = [...new Set(paths)].sort();
  return sha256(sorted.map(name => { const bytes = map.get(name); if (!bytes) throw new Error('PSD source dependency missing: ' + name); return name + '\0' + sha256(bytes); }).join('\n'));
}
function javaBoxAsset(options, map, converter, materials, textures) {
  const { id, category, texturePath, textureWidth, textureHeight, box } = options;
  const [texW, texH, x, y, z, w, h, d] = box;
  const png = map.get(texturePath);
  if (!png || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('PSD Java source atlas missing/invalid: ' + texturePath);
  const textureId = 'tex_' + texturePath.replace(/^assets\//, '').replace(/[^a-zA-Z0-9_.-]+/g, '_').replace(/\.png$/i, '');
  const materialId = 'material_' + textureId;
  textures[textureId] = { dataUri: 'data:image/png;base64,' + png.toString('base64'), width: png.readUInt32BE(16), height: png.readUInt32BE(20), sha256: sha256(png), sourcePath: texturePath, status: 'source-local-only' };
  materials[materialId] = { color: [1,1,1], texture: textureId, transparent: true, opacity: 1, alphaTest: .01, side: 'double', source: texturePath };
  const ctx = { map, batches: {}, materials: {}, textures: {}, textureAliases: {}, missing: [], excludedFaces: [], sourceRefs: new Set(), preferSourceTextures: true };
  // The audited ModelSingleCube constructor delegates to ModelRenderer.addBox(..., mirror=false).
  const from = [x - 8, y - 16, z - 8], to = [from[0] + w, from[1] + h, from[2] + d];
  const depth = d, width = w, height = h, u = 0, v = 0;
  const rects = {
    west: [u, v + depth, u + depth, v + depth + height],
    north: [u + depth, v + depth, u + depth + width, v + depth + height],
    east: [u + depth + width, v + depth, u + 2 * depth + width, v + depth + height],
    south: [u + 2 * depth + width, v + depth, u + 2 * depth + 2 * width, v + depth + height],
    down: [u + depth, v, u + depth + width, v + depth],
    up: [u + depth + width, v + depth, u + depth + 2 * width, v]
  };
  const transforms = [{ axis: 'x', angle: 180, origin: [0,0,0] }];
  const faces = ['down','up','north','south','west','east'];
  const corners = {
    down:(a,b,c,e,f,g)=>[[e,b,g],[a,b,g],[a,b,c],[e,b,c]], up:(a,b,c,e,f,g)=>[[e,f,c],[a,f,c],[a,f,g],[e,f,g]],
    north:(a,b,c,e,f,g)=>[[e,b,c],[a,b,c],[a,f,c],[e,f,c]], south:(a,b,c,e,f,g)=>[[a,b,g],[e,b,g],[e,f,g],[a,f,g]],
    west:(a,b,c,e,f,g)=>[[a,b,c],[a,b,g],[a,f,g],[a,f,c]], east:(a,b,c,e,f,g)=>[[e,b,g],[e,b,c],[e,f,c],[e,f,g]]
  };
  const batch = { material: materialId, positions: [], normals: [], uvs: [], indices: [] };
  for (const face of faces) {
    // ModelBox/TexturedQuad uses Java Y-down corners, not block-model faceUV.
    // Preserve its (U2,V1),(U1,V1),(U1,V2),(U2,V2) order, then convert V-up.
    const [u1, v1, u2, v2] = rects[face];
    const uv = [[u2 / texW, 1 - v1 / texH], [u1 / texW, 1 - v1 / texH], [u1 / texW, 1 - v2 / texH], [u2 / texW, 1 - v2 / texH]];
    if (!converter.appendQuad(batch, corners[face](...from, ...to), uv, transforms, 16)) throw new Error('PSD Java box has degenerate face ' + id + ':' + face);
  }
  const sourcePaths = [...JAVA_SOURCES, texturePath].sort();
  for (const p of sourcePaths) if (!map.has(p)) throw new Error('PSD Java renderer evidence missing: ' + p);
  const all = { positions: batch.positions };
  const bounds = { min:[0,1,2].map(i=>Math.min(...all.positions.filter((_,j)=>j%3===i))), max:[0,1,2].map(i=>Math.max(...all.positions.filter((_,j)=>j%3===i))) };
  const asset = { id, category, sourceType:'java-renderer', textureConvention:'original ModelSingleCube atlas UV; PNG origin top-left; runtime flipY=true', status:'adapted', sourcePaths:sourcePaths.slice(), sourceDependencies:sourcePaths.slice(), sourceHash:sourceHash(sourcePaths,map), batches:[batch], bounds, triangles:batch.indices.length/3, vertexCount:batch.positions.length/3, missing:[], excludedFaces:[], javaBox:{textureSize:[texW,texH],texOffs:[0,0],box:box.slice(),constructorBox:[...from,...to],mirror:false,rendererTransform:'north-facing Rx180; coordinates/16; Y_UP'} };
  asset.mount = { front:'-Z', up:'+Y', widthAxis:'X', baseY:bounds.min[1], sourceOrigin:[0,0,0] };
  return asset;
}
function addPsdAssets(data, rawMap, envelope, converter) {
  const verified = verifyEnvelope(envelope), map = fullMap(rawMap, verified);
  const baseMaterials = JSON.parse(JSON.stringify(data.materials)), baseTextures = JSON.parse(JSON.stringify(data.textures));
  const assets = JSON.parse(JSON.stringify(data.assets)), materials = baseMaterials, textures = baseTextures;
  const psdMap = fullMap(rawMap, verified);
  const merge = result => { const asset = result.asset || result; assets[asset.id] = asset; Object.assign(materials, result.materials || {}); Object.assign(textures, result.textures || {}); return asset.id; };
  const mountFor = (front, widthAxis) => ({ front, up:'+Y', widthAxis, baseY:0, sourceOrigin:[0,0,0] });
  const moving = { bottom:{}, top:{}, end:{bottom:{},top:{}} };
  for (const half of ['bottom','top']) for (const side of ['left','right']) {
    const tex = 'assets/shmetro/textures/block/sh_psd_door_' + half + '_' + side + '_1.png';
    const id = 'psd_door_' + half + '_' + side;
    assets[id] = javaBoxAsset({ id,category:'psd-moving-door',texturePath:tex,textureWidth:36,textureHeight:18,box:[36,18,0,0,0,16,16,2] }, psdMap, converter, materials, textures);
    moving[half][side] = id;
    const layerBoxes=side==='left'?[[20,18,0,0,0,8,16,2],[20,18,8,0,2,8,16,2]]:[[20,18,8,0,0,8,16,2],[20,18,0,0,2,8,16,2]];
    for (const [layer, box] of [['layer1',layerBoxes[0]],['layer2',layerBoxes[1]]]) {
      const t = 'assets/shmetro/textures/block/sh_psd_door_end_' + half + '_' + side + '_' + (layer==='layer1'?'1':'2') + '_1.png';
      const eid = 'psd_door_end_' + half + '_' + side + '_' + (layer==='layer1'?'1':'2');
      assets[eid] = javaBoxAsset({ id:eid,category:'psd-moving-door-end',texturePath:t,textureWidth:20,textureHeight:18,box }, psdMap, converter, materials, textures);
      moving.end[half][side] ||= {}; moving.end[half][side][layer] = eid;
    }
  }
  const fixed = { bottom:{}, top:{} }, end = { bottom:{}, top:{} };
  for (const half of ['bottom','top']) {
    const sourceHalf = half==='bottom'?'lower':'upper';
    for (const side of ['left','middle','right','single']) {
      const id='psd_fixed_'+half+'_'+side;
      merge(converter.convertAsset({id,category:'psd-fixed',model:'shmetro:block/psd_glass_'+half+'_'+side+'_1',blockstate:'shmetro:psd_glass_blank',state:{facing:'west',side,half:sourceHalf},sourceType:'block-model',sourceBlockstateDependency:true,mount:mountFor('+X','Z')},psdMap));
      fixed[half][side]=id;
    }
    for (const variant of ['single','left','middle','right','both','left_air','right_air','left_door','right_door']) {
      const [touching_left,touching_right] = ({single:['none','none'],left:['none','none'],middle:['none','none'],right:['none','none'],both:['air','air'],left_air:['air','none'],right_air:['none','air'],left_door:['door','none'],right_door:['none','door']})[variant];
      const side = ['left','right','middle','single'].includes(variant)?variant:'single';
      const id='psd_end_'+half+'_'+variant;
      const result=converter.convertAsset({id,category:'psd-static-end',model:'shmetro:block/psd_glass_end_'+half+'_'+variant+'_1',blockstate:'shmetro:psd_end',state:{facing:'north',touching_left,touching_right,side,half:sourceHalf},sourceType:'block-model',sourceBlockstateDependency:true,mount:mountFor('+Z','X')},psdMap);
      merge(result); end[half][variant]=id;
    }
  }
  // Preserve original top end assets and the exact source multipart composition for body/end variants.
  const headerVariants={};
  for (const [name,state] of [['body',{side:'left',air_left:'false',air_right:'false'}],['leftEnd',{side:'left',air_left:'true',air_right:'false'}],['rightEnd',{side:'right',air_left:'false',air_right:'true'}]]) {
    const id=name==='body'?'psd_header_source':'psd_header_'+(name==='leftEnd'?'left_end':'right_end');
    const result=converter.convertAsset({id,category:'psd-header',blockstate:'shmetro:psd_top',state:Object.assign({facing:'west',persistent:'route'},state),sourceType:'block-model',sourceBlockstateDependency:true,mount:mountFor('+X','Z'),preferSourceTextures:true},psdMap);
    const assetId=merge(result); assets[assetId].mount.referenceBounds={min:[0,0,0],max:[1,1,1]};
    headerVariants[name]=id;
  }
  for (const [id, model] of [['psd_top_left_end_source','shmetro:block/psd_top_left_end'],['psd_top_right_end_source','shmetro:block/psd_top_right_end']]) {
    const result=converter.convertAsset({id,category:'psd-header-original-end',model,sourceType:'block-model',mount:mountFor('+Z','X'),preferSourceTextures:true},psdMap); merge(result);
  }
  const bodyBounds=assets.psd_door_bottom_left.bounds;
  for (const side of ['left','right']) for (const state of ['on','off']) {
    const tex='assets/mtr/textures/block/light_'+state+'.png';
    const id='psd_door_light_'+side+'_'+state;
    const box=side==='left'?[16,16,0,-1,5,1,1,1]:[16,16,15,-1,5,1,1,1];
    assets[id]=javaBoxAsset({id,category:'psd-door-light',texturePath:tex,textureWidth:16,textureHeight:16,box},psdMap,converter,materials,textures);
    assets[id].mount.referenceBounds=JSON.parse(JSON.stringify(bodyBounds));
    if(state==='on') for(const b of assets[id].batches) materials[b.material].unlit=true;
  }
  const iconIds={};
  for(const name of ['arrow_left','arrow_right','loopline_left','loopline_right']){
    const p='assets/shmetro/textures/rendering/'+name+'.png', png=rawMap.get(p);
    if(!png||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new Error('Original SHMETRO rendering PNG missing: '+p);
    const id='tex_shmetro_rendering_'+name;
    textures[id]={dataUri:'data:image/png;base64,'+png.toString('base64'),width:png.readUInt32BE(16),height:png.readUInt32BE(20),sha256:sha256(png),sourcePath:p,status:'source-local-only'};iconIds[p]=id;
  }
  const sourcePaths=[RENDERER,MODEL_SINGLE,TOP_RENDERER];
  const source={renderer:RENDERER,topRenderer:TOP_RENDERER,sourcePaths,sourceHash:sha256(sourcePaths.slice().sort().map(p=>p+'\0'+sha256(rawMap.get(p))).join('\n')),sourceType:'original SHMETRO Java renderer bytecode plus original PNG atlases',rendererTransform:'north-facing renderer translates block center, rotates facing then Rx180; java boxes divided by 16 to Y_UP',upstream:{upstream:verified.upstream,commit:verified.commit,compatibility:envelope.compatibility,license:envelope.license,envelopeSha256:verified.envelopeSha256,fileCount:verified.fileCount,bytes:verified.bytes,files:[...envelope.files].map(f=>({path:f.path,upstreamPath:f.upstreamPath,url:f.url,sha256:f.sha256,gitBlobSha:f.gitBlobSha,bytes:f.bytes}))}};
  const allPsdIds=['psd_glass_bottom_single','psd_glass_top_single','psd_glass_railmap',...Object.values(moving.bottom),...Object.values(moving.top),...Object.values(moving.end.bottom).flatMap(x=>Object.values(x)),...Object.values(moving.end.top).flatMap(x=>Object.values(x)),...Object.values(fixed.bottom),...Object.values(fixed.top),...Object.values(end.bottom),...Object.values(end.top),...Object.values(headerVariants),'psd_top_left_end_source','psd_top_right_end_source',...['left','right'].flatMap(side=>['on','off'].map(state=>'psd_door_light_'+side+'_'+state))];
  const psd={schema:1,source,renderer:source,mount:mountFor('-Z','X'),assetIds:[...new Set(allPsdIds)],moving,fixed,end,header:{assetId:'psd_header_source',variants:headerVariants,assetIds:{body:'psd_header_source',leftEnd:'psd_header_left_end',rightEnd:'psd_header_right_end',sourceLeftEnd:'psd_top_left_end_source',sourceRightEnd:'psd_top_right_end_source'},referenceBounds:{min:[0,0,0],max:[1,1,1]}},lights:{available:true,assets:{left:{on:'psd_door_light_left_on',off:'psd_door_light_left_off'},right:{on:'psd_door_light_right_on',off:'psd_door_light_right_off'}},referenceBounds:bodyBounds,sourceRule:'upper half only; queued from copied closed base matrix before any leaf travel; on state uses unlit material'},displays:{destination:{bottom:fixed.bottom.middle,top:fixed.top.middle,sourceBlockstate:'shmetro:psd_glass_destination'},railmap:{bottom:fixed.bottom.middle,top:fixed.top.middle,sourceBlockstate:'shmetro:psd_glass_railmap'},sourceBlockstates:{destination:'assets/shmetro/blockstates/psd_glass_destination.json',railmap:'assets/shmetro/blockstates/psd_glass_railmap.json'},textureIds:iconIds},renderAdaptation:{javaGeometry:'source ModelSingleCube is reconstructed from original constructor/UV atlas; no fake JSON model',header:'multipart composition from original psd_top blockstate; fixed unit-block reference bounds shared across body/end variants',endLayerTravel:'original ModelSingleCube end layer1 translates by full t; layer2 translates by t/2; left/right are local-X opposite directions',upstream:'pinned parent models and PNGs independently verified from upstream-mtr-3.json; addon declarations do not establish installed MTR version',lights:'source door light is stationary on the closed upper-leaf base matrix and does not move with opening door',displays:'four original RMG icon PNGs embedded; dynamic text/rail map remains project-owned Canvas adaptation',missingPureTextures:'black/blue/metal/transparent missing-only textures remain explicit project semantic mappings; no missing geometry guessed'}};
  Object.assign(data,{assets,materials,textures,psd});
  data.generatedHash=null;
  return {data, map:psdMap, upstream:verified};
}
module.exports={RENDERER,TOP_RENDERER,MODEL_SINGLE,JAVA_SOURCES,COMMIT,BODY_BOUNDS,sha256,sha1,gitBlobSha,verifyEnvelope,fullMap,javaBoxAsset,addPsdAssets};

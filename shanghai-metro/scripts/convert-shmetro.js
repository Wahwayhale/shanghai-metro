'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DOWNLOAD_SOURCE = path.join(process.env.USERPROFILE || process.env.HOME || '', 'Downloads', 'MTR-Shanghai-Metro-fabric-1.19.4-1.0.0.jar');
const SOURCE_DIR = path.join(ROOT, 'assets', 'shmetro-source');
const RAW_SOURCE = path.join(SOURCE_DIR, 'raw');
const DEFAULT_SOURCE = process.env.SHMETRO_SOURCE || (fs.existsSync(RAW_SOURCE) ? RAW_SOURCE : DOWNLOAD_SOURCE);
const SOURCE_JAR_NAME = 'MTR-Shanghai-Metro-fabric-1.19.4-1.0.0.jar';
const SOURCE_SHA256 = 'eef0f91aff78b11100106a0d73692d1b0a175d75f43b6497ebdab11b86152915';
const VERSION = 'shmetro-converter-p4-v2';
const FACE_DIRS = ['down', 'up', 'north', 'south', 'west', 'east'];
const PROJECT_MATERIAL = 'project:shmetro-missing-surface';
const PROJECT_MATERIALS = {
  [PROJECT_MATERIAL]: { color:[0.32,0.34,0.38], texture:null, transparent:false, opacity:1, alphaTest:0, side:'front', source:'explicit mapping for source #missing', mappingReason:'source face marks missing; project-owned neutral surface preserves face' },
  'project:shmetro-black': { color:[0.03,0.03,0.03], texture:null, transparent:false, opacity:1, alphaTest:0, side:'front', source:'project-owned mapping', mappingReason:'mtr:black' },
  'project:shmetro-blue': { color:[0.04,0.16,0.55], texture:null, transparent:false, opacity:1, alphaTest:0, side:'front', source:'project-owned mapping', mappingReason:'mtr:blue' },
  'project:shmetro-metal': { color:[0.42,0.45,0.5], texture:null, transparent:false, opacity:1, alphaTest:0, side:'front', source:'project-owned mapping', mappingReason:'mtr:metal' },
  'project:shmetro-glass': { color:[0.2,0.65,0.85], texture:null, transparent:true, opacity:0.42, alphaTest:0.01, side:'double', source:'project-owned glass mapping', mappingReason:'mtr:transparent/mtr:psd_top' },
  'project:shmetro-inactive-screen': { color:[0.012,0.018,0.024], texture:null, transparent:false, opacity:1, alphaTest:0, side:'front', source:'project-owned inactive screen', mappingReason:'P3 monitor housing: source static camera image is not a live video feed' }
};
const EXPLICIT_TEXTURE_MAP = { '#missing':PROJECT_MATERIAL, 'mtr:black':'project:shmetro-black', 'shmetro:black':'project:shmetro-black', 'mtr:blue':'project:shmetro-blue', 'shmetro:blue':'project:shmetro-blue', 'mtr:metal':'project:shmetro-metal', 'shmetro:metal':'project:shmetro-metal', 'mtr:transparent':'project:shmetro-glass', 'shmetro:transparent':'project:shmetro-glass', 'mtr:psd_top':'project:shmetro-glass', 'shmetro:psd_top':'project:shmetro-glass' };
// A one-metre repeat is a project mapping scale, not a surveyed station dimension.
const SURFACES = [
  { id:'wall', category:'wall', assetId:'surface_wall', model:'shmetro:block/wall_brick_white', texture:'shmetro:block/wall_brick_white', tileSizeMetres:[1,1] },
  { id:'floor', category:'floor', assetId:'surface_floor', model:'shmetro:block/floor', texture:'shmetro:block/floor', tileSizeMetres:[1,1] }
];
// These are the original negative-X end cabinets, not a pair of cabinets or a gate leaf.
// Keep all source cubes, including faces made visible by Blockbench inflate.
const GATE_RENDERER = 'com/xhg78999/shmetro/render/RenderSpecialPassing.class';
const P3_GATES = [2000,2010,2020].map(year=>({
  id:'gate_'+year+'_side', category:'gate', sourceType:'bbmodel',
  bbmodel:'shmetro:models/dynamic/passing_'+year+'_side.bbmodel',
  bbTexture:'shmetro:block/passing_'+year+'_entrance_open', bbInflate:true,
  bindingSource:GATE_RENDERER, mount:{front:'-Z',up:'+Y',widthAxis:'X',passageAxis:'Z',sourceOrigin:[0,0,0],staticState:'open',geometryRole:'side-only',supportsAnimation:false}
}));
const SELECTED = [
  { id: 'sign_exit', category: 'sign', model: 'shmetro:block/railway_sign_end_zero', blockstate: 'shmetro:railway_sign_end_zero', sourceType: 'block-model' },
  // Pin the P1 orientation: the operating front is -X, width is along Z, base is Y=0.
  ...[1,2,3,4,9].map(line => ({ id:'tvm_line'+line, category:'tvm', model:'shmetro:block/ticket_machine_line'+line, blockstate:'shmetro:ticket_machine_line'+line, state:{facing:'east',half:'lower'}, sourceType:'block-model' })),
  { id: 'ticket_barrier_closed', category: 'gate', model: 'shmetro:block/ticketbarrier_close', blockstate: 'shmetro:ticketbarrier_close', sourceType: 'block-model' },
  { id: 'security_machine', category: 'security', model: 'shmetro:block/security_check_machine', blockstate: 'shmetro:security_check_machine', sourceType: 'block-model' },
  { id: 'psd_glass_railmap', category: 'psd', model: 'shmetro:block/psd_glass_top_single_1', sourceType: 'block-model' },
  // Full-height moving leaves use the actual two source sections; animate both through the existing door state.
  { id: 'psd_glass_bottom_single', category: 'psd', model: 'shmetro:block/psd_glass_bottom_single_1', sourceType: 'block-model' },
  { id: 'psd_glass_top_single', category: 'psd', model: 'shmetro:block/psd_glass_top_single_1', sourceType: 'block-model' },
  // Half-height safety doors: erailing_glass_1 is the only real half-height glass source.
  // Only the lower half exists in the source; the upper half stays open exactly as the source leaves it.
  // left/right are the two source variants of one opening, not a vertical split of the panel.
  { id: 'psd_erailing_bottom_left', category: 'psd', model: 'shmetro:block/erailing_glass_bottom_left', blockstate: 'shmetro:erailing_glass_1', state: { facing: 'west', side: 'left', half: 'lower' }, sourceType: 'block-model' },
  { id: 'psd_erailing_bottom_right', category: 'psd', model: 'shmetro:block/erailing_glass_bottom_right', blockstate: 'shmetro:erailing_glass_1', state: { facing: 'west', side: 'right', half: 'lower' }, sourceType: 'block-model' },
  { id: 'security_pole_bbmodel', category: 'security', bbmodel: 'shmetro:models/dynamic/security_check_pole.bbmodel', sourceType: 'bbmodel' },
  // The source middle section is a genuinely modelled, text-free sign housing.
  // Source elements 2/3 are the opposing sloping display faces; retain all geometry.
  { id:'sign_shell', category:'sign', model:'shmetro:block/railway_sign_middle', sourceType:'block-model', dynamicFaces:{
    front:{element:2,face:'north',rotation:[-Math.PI/8,Math.PI,0]},
    back:{element:3,face:'south',rotation:[Math.PI/8,0,0]}
  } },
  ...SURFACES.map(surface => ({id:surface.assetId,category:'surface-'+surface.category,model:surface.model,sourceType:'block-model'})),
  ...P3_GATES,
  {id:'platform_monitor_shell',category:'monitor',model:'shmetro:block/platform_monitor',sourceType:'block-model',
    mount:{front:'-Z',up:'+Y',widthAxis:'X',sourceOrigin:[0,0,0],screenMode:'inactive'},
    faceMaterialOverrides:[{model:'shmetro:block/platform_monitor',element:2,face:'north',material:'project:shmetro-inactive-screen',reason:'Retain the source monitor housing and screen geometry without displaying the archived static camera image'}]},
  {id:'aed',category:'aed',model:'shmetro:block/aed',sourceType:'block-model',mount:{front:'-Z',up:'+Y',widthAxis:'X',sourceOrigin:[0,0,0]}}
];

function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function stable(value) { return JSON.stringify(value); }
function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function safeName(value) { return String(value).replace(/[^a-zA-Z0-9_.-]+/g, '_'); }
function asArray(value) { return Array.isArray(value) ? value : []; }
function numberOr(value, fallback) { return finite(Number(value)) ? Number(value) : fallback; }
function vec3(v, fallback = [0, 0, 0]) { return Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map(n => numberOr(n, fallback[0])) : fallback.slice(); }

function zipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 0xffff - 22); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效ZIP/JAR：缺少EOCD');
  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const out = new Map();
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP中央目录损坏');
    const method = buffer.readUInt16LE(p + 10);
    const compressed = buffer.readUInt32LE(p + 20);
    const uncompressed = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = buffer.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const compressedData = buffer.subarray(start, start + compressed);
    let data;
    if (method === 0) data = Buffer.from(compressedData);
    else if (method === 8) data = zlib.inflateRawSync(compressedData);
    else throw new Error('不支持的ZIP压缩方法 ' + method + ': ' + name);
    if (data.length !== uncompressed) throw new Error('ZIP解压长度不符: ' + name);
    if (!name.endsWith('/')) out.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function readSource(source) {
  if (source instanceof Map) return source;
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    const map = new Map();
    function walk(dir) {
      for (const name of fs.readdirSync(dir).sort()) {
        const abs = path.join(dir, name);
        const st = fs.statSync(abs);
        if (st.isDirectory()) walk(abs);
        else map.set(path.relative(source, abs).replace(/\\/g, '/'), fs.readFileSync(abs));
      }
    }
    walk(source);
    return map;
  }
  return zipEntries(fs.readFileSync(source));
}
function text(map, name) { const b = map.get(name); return b ? b.toString('utf8') : null; }
function json(map, name) { const raw = text(map, name); if (!raw) return null; try { return JSON.parse(raw); } catch (error) { throw new Error('JSON解析失败 ' + name + ': ' + error.message); } }
function findEntry(map, name) {
  if (map.has(name)) return name;
  const noExt = name.replace(/\.json$/i, '');
  for (const ext of ['.json', '.bbmodel']) if (map.has(noExt + ext)) return noExt + ext;
  return null;
}
function nsId(id, defaultNs = 'minecraft') {
  const value = String(id || '').replace(/^#/, '');
  return value.includes(':') ? value : defaultNs + ':' + value;
}
function modelPath(id) {
  const [rawNs, rest] = nsId(id).split(':');
  const ns = rawNs === 'mtr' ? 'shmetro' : rawNs;
  return 'assets/' + ns + '/models/' + rest.replace(/^models\//, '') + '.json';
}
function blockstatePath(id) {
  const [rawNs, rest] = nsId(id).split(':');
  const ns = rawNs === 'mtr' ? 'shmetro' : rawNs;
  return 'assets/' + ns + '/blockstates/' + rest + '.json';
}
function texturePath(id) {
  const [rawNs, rest] = nsId(id).split(':');
  const ns = rawNs === 'mtr' ? 'shmetro' : rawNs;
  return 'assets/' + ns + '/textures/' + rest.replace(/\.(png|jpg|jpeg)$/i, '') + '.png';
}
function resourcePath(map, id, kind) {
  const [rawNs, rawRest] = nsId(id).split(':');
  const rest = kind === 'model' ? rawRest.replace(/^models\//, '') : kind === 'texture' ? rawRest.replace(/\.(png|jpg|jpeg)$/i, '') : rawRest;
  const suffix = kind === 'model' ? '/models/' + rest + '.json' : kind === 'texture' ? '/textures/' + rest + '.png' : '/' + kind + '/' + rest + '.json';
  const exact = 'assets/' + rawNs + suffix;
  if (map && map.exactNamespaces && rawNs === 'mtr' && findEntry(map, exact)) return findEntry(map, exact);
  return kind === 'model' ? findEntry(map, modelPath(id)) : kind === 'texture' ? findEntry(map, texturePath(id)) : findEntry(map, blockstatePath(id));
}

function mergeModels(parent, child) {
  const merged = clone(parent || {});
  for (const [key, value] of Object.entries(child || {})) {
    if (key === 'textures') merged.textures = Object.assign({}, parent && parent.textures || {}, value || {});
    else if (key === 'elements') merged.elements = value;
    else if (key !== 'parent') merged[key] = value;
  }
  if (Array.isArray(merged.elements) && merged.elements.length) delete merged.__missingModel;
  return merged;
}
function resolveModel(map, id, stack = []) {
  const key = nsId(id);
  if (stack.includes(key)) throw new Error('模型继承循环: ' + stack.concat(key).join(' -> '));
  const entry = resourcePath(map, key, 'model');
  const raw = entry ? json(map, entry) : null;
  if (!raw) {
    if(key==='minecraft:block/cube_all'||key==='minecraft:block/cube'){const faces={};for(const face of FACE_DIRS)faces[face]={texture:key.endsWith('cube_all')?'#all':'#'+face};return{textures:{},elements:[{from:[0,0,0],to:[16,16,16],faces}]};}
    if (key==='minecraft:block/block'||key==='minecraft:item/generated'||key==='minecraft:block/air') return{textures:{},elements:[]};
    return { textures: {}, elements: [], __missingModel: key };
  }
  const parent = raw.parent ? resolveModel(map, raw.parent.includes(':') ? raw.parent : 'minecraft:' + raw.parent, stack.concat(key)) : {};
  const result=mergeModels(parent,raw);result.__sourcePaths=[...new Set((parent.__sourcePaths||[]).concat(entry))].sort();return result;
}
function stateMatches(condition, state) {
  if(!condition)return true;
  if(condition.OR)return condition.OR.some(c=>stateMatches(c,state));
  if(condition.AND)return condition.AND.every(c=>stateMatches(c,state));
  return Object.entries(condition).every(([k,v])=>String(v).split('|').includes(String(state[k])));
}
function parseBlockstates(map, id, state = null) {
  const entry=findEntry(map,blockstatePath(id));
  if(!entry)return{id:nsId(id),models:[],missing:true,availableVariants:[]};
  const raw=json(map,entry)||{}, variants=raw.variants||{}, keys=Object.keys(variants).sort(), out=[];
  const selectedState=Object.assign({},state||{});
  if(!state&&keys.length)for(const term of keys[0].split(',')){const parts=term.split('=');if(parts.length===2)selectedState[parts[0]]=parts[1];}
  const convert=(value,selector)=>({model:nsId(value.model),x:numberOr(value.x,0),y:numberOr(value.y,0),uvlock:!!value.uvlock,selector});
  for(const key of keys){const terms={};for(const term of key.split(',')){const p=term.split('=');if(p.length===2)terms[p[0]]=p[1];}if(!stateMatches(terms,selectedState))continue;const values=Array.isArray(variants[key])?variants[key]:[variants[key]];const value=values.find(v=>v&&v.model);if(value)out.push(convert(value,key));break;}
  for(const part of raw.multipart||[]){if(!stateMatches(part.when,selectedState))continue;const values=Array.isArray(part.apply)?part.apply:[part.apply];const value=values.find(v=>v&&v.model);if(value)out.push(convert(value,'multipart'));}
  return{id:nsId(id),models:out,missing:false,state:selectedState,availableVariants:keys};
}

function rotatePoint(p, origin, axis, degrees) {
  const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const q = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  let r;
  if (axis === 'x') r = [q[0], q[1] * c - q[2] * s, q[1] * s + q[2] * c];
  else if (axis === 'y') r = [q[0] * c + q[2] * s, q[1], -q[0] * s + q[2] * c];
  else r = [q[0] * c - q[1] * s, q[0] * s + q[1] * c, q[2]];
  return [r[0] + origin[0], r[1] + origin[1], r[2] + origin[2]];
}
function transformPoint(p, transforms) { let out = p.slice(); for (const t of transforms) out = rotatePoint(out, t.origin, t.axis, t.angle); return out; }
function norm(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const d = Math.hypot(...n); return d > 1e-12 ? n.map(x => x / d) : [0,0,0];
}
const BASE_CORNERS = {
  down: (x0,y0,z0,x1,y1,z1) => [[x0,y0,z1],[x0,y0,z0],[x1,y0,z0],[x1,y0,z1]],
  up: (x0,y0,z0,x1,y1,z1) => [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
  north: (x0,y0,z0,x1,y1,z1) => [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],
  south: (x0,y0,z0,x1,y1,z1) => [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],
  west: (x0,y0,z0,x1,y1,z1) => [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],
  east: (x0,y0,z0,x1,y1,z1) => [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]]
};
function faceUV(uv, dim) {
  const a = Array.isArray(uv) && uv.length >= 4 ? uv : [0, 0, dim[0], dim[1]];
  const w = dim[0] || 16, h = dim[1] || 16;
  return [[a[0]/w,1-a[3]/h],[a[2]/w,1-a[3]/h],[a[2]/w,1-a[1]/h],[a[0]/w,1-a[1]/h]];
}
function appendQuad(batch, corners, uv, transforms = [], scale = 1) {
  const p = corners.map(point => transformPoint(point, transforms).map(n => n / scale));
  const u = uv;
  const n = norm(p[0], p[1], p[2]);
  if (Math.hypot(...n) < 0.5) return false;
  const base = batch.positions.length / 3;
  for (const q of p) batch.positions.push(...q);
  for (let i = 0; i < 4; i++) batch.normals.push(...n);
  for (const q of u) batch.uvs.push(...q);
  batch.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  return true;
}
function materialFor(ref, ctx) {
  const original = String(ref || '');
  let resolved = original;
  const visited = new Set();
  while (resolved.startsWith('#') && Object.prototype.hasOwnProperty.call(ctx.textureAliases, resolved.slice(1))) { if (visited.has(resolved)) throw new Error('Texture alias cycle: ' + original); visited.add(resolved); resolved=String(ctx.textureAliases[resolved.slice(1)]); }
  const mapKey=resolved.replace(':block/', ':');
  const sourceEntry=resourcePath(ctx.map,resolved,'texture');
  const explicit=EXPLICIT_TEXTURE_MAP[mapKey];
  if (explicit && !(ctx.preferSourceTextures && sourceEntry)) { ctx.missing.push({ref:original,resolved,reason:'explicit-project-material-map',mappedTo:explicit,mapping:PROJECT_MATERIALS[explicit].mappingReason}); return explicit; }
  if (resolved.startsWith('#') || !resolved) {
    ctx.missing.push({ ref: original || '#missing', reason: 'unknown-alias-excluded', mappedTo:'excluded' });
    return null;
  }
  if(resolved.startsWith('data:image/png;base64,')){
    const bytes=Buffer.from(resolved.slice(resolved.indexOf(',')+1),'base64');if(bytes.length<24||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new Error('Invalid embedded BB PNG');
    const hash=sha256(bytes),tid='embedded_'+hash;ctx.textures[tid]={dataUri:resolved,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),sha256:hash,status:'embedded-source-local-only'};
    ctx.materials['material_'+tid]={color:[1,1,1],texture:tid,transparent:false,opacity:1,alphaTest:0.01,side:'front',source:'embedded bbmodel PNG'};return 'material_'+tid;
  }
  const id = nsId(resolved);
  const entry = resourcePath(ctx.map, id, 'texture');
  if (!entry) {
    ctx.missing.push({ ref:id, reason:'unmapped-external-texture-excluded', mappedTo:'excluded' });
    return null;
  }
  if(ctx.sourceRefs)ctx.sourceRefs.add(ctx.map.originForPath ? ctx.map.originForPath(entry) : entry);
  const sourcePath=ctx.map.originForPath ? ctx.map.originForPath(entry) : entry;
  const tid = ctx.map.exactNamespaces && id.startsWith('mtr:') && sourcePath.startsWith('assets/mtr/') ? 'tex_upstream_' + safeName(id) : 'tex_' + safeName(id);
  if (!ctx.textures[tid]) {
    const data = ctx.map.get(entry);
    ctx.textures[tid] = { dataUri: 'data:image/png;base64,' + data.toString('base64'), width: data.readUInt32BE(16), height: data.readUInt32BE(20), sha256: sha256(data), sourcePath, status: 'source-local-only' };
    ctx.materials['material_' + tid] = { color: [1, 1, 1], texture: tid, transparent: false, opacity: 1, alphaTest: 0.01, side: 'front', source: id };
  }
  return 'material_' + tid;
}
function modelToBatches(map, id, ctx, transforms = []) {
  const model = resolveModel(map,id);
  for(const rel of model.__sourcePaths||[]) if(ctx.sourceRefs)ctx.sourceRefs.add(ctx.map.originForPath ? ctx.map.originForPath(rel) : rel);
  const aliases = Object.assign({}, model.textures || {});
  const local = Object.assign({}, ctx.textureAliases, aliases);
  const next = Object.assign({}, ctx, { textureAliases: local });
  if (model.__missingModel) {
    const intentionalEmpty = model.__missingModel === 'minecraft:block/air';
    ctx.missing.push({ ref: id, reason: intentionalEmpty ? 'intentional-empty-variant' : 'missing-model', mappedTo: intentionalEmpty ? 'project:empty' : 'excluded' });
    if (!intentionalEmpty) return;
  }
  const modelTextureSize = Array.isArray(model.texture_size) ? model.texture_size : [16, 16];
  for (const element of asArray(model.elements)) {
    const from = vec3(element.from), to = vec3(element.to, [16, 16, 16]);
    const rotation = element.rotation;
    if(rotation&&rotation.rescale){ctx.missing.push({ref:id,reason:'rotation-rescale-not-adapted',mappedTo:'excluded'});continue;}
    const ts = (rotation && rotation.axis ? [{origin:vec3(rotation.origin),axis:rotation.axis,angle:numberOr(rotation.angle,0)}] : []).concat(transforms);
    for (const face of FACE_DIRS) {
      const spec = element.faces && element.faces[face]; if (!spec) continue;
      const override=(ctx.faceMaterialOverrides||[]).find(value=>value.model===id&&value.element===asArray(model.elements).indexOf(element)&&value.face===face);
      const mat = override ? override.material : materialFor(spec.texture, next); if (!mat) { ctx.excludedFaces.push({model:id,element:asArray(model.elements).indexOf(element),face,reason:'unmapped-material'}); continue; } const batch = ctx.batches[mat] || (ctx.batches[mat] = { material: mat, positions: [], normals: [], uvs: [], indices: [] });
      if (!appendQuad(batch, BASE_CORNERS[face](from[0],from[1],from[2],to[0],to[1],to[2]), rotateUv(faceUV(spec.uv, [16,16]),spec.rotation), ts, 16)) ctx.excludedFaces.push({model:id,element:asArray(model.elements).indexOf(element),face,reason:'mathematically-zero-area'});
    }
  }
}
function rotateUv(uv, degrees=0) { const steps=((Number(degrees)/90)%4+4)%4; if(!Number.isInteger(steps)) throw new Error('UV rotation must be a multiple of 90'); return uv.map((_,i)=>uv[(i+steps)%4]); }
function eulerTransforms(rotation,origin) { return ['x','y','z'].map((axis,i)=>({axis,angle:vec3(rotation)[i],origin:vec3(origin)})).filter(t=>t.angle); }
function bbmodelTransforms(raw) {
  const parent = new Map();
  const nodes = new Map();
  function walk(nodesIn, inherited) {
    for (const node of asArray(nodesIn)) {
      if (typeof node === 'string') { parent.set(node, inherited); continue; }
      const own = eulerTransforms(node.rotation,node.origin).concat(inherited);
      if (node.uuid) { nodes.set(node.uuid, node); parent.set(node.uuid, own); }
      walk(node.children, own);
    }
  }
  walk(raw.outliner, []); return { parent, nodes };
}
function bbFaceUV(uv,cube,face,boxUv,width,height) {
  if(!boxUv&&Array.isArray(uv)&&uv.length>=4)return faceUV(uv,[width,height]);
  const [u,v]=asArray(cube.uv_offset).length?cube.uv_offset:[0,0];
  const x=cube.to[0]-cube.from[0], y=cube.to[1]-cube.from[1], z=cube.to[2]-cube.from[2];
  const rects={west:[u,v+z,u+z,v+z+y],north:[u+z,v+z,u+z+x,v+z+y],east:[u+z+x,v+z,u+2*z+x,v+z+y],south:[u+2*z+x,v+z,u+2*z+2*x,v+z+y],up:[u+z,v,u+z+x,v+z],down:[u+z+x,v,u+z+2*x,v+z]};
  let rect=rects[face]||[u,v,u+x,v+y];if(cube.mirror_uv)rect=[rect[2],rect[1],rect[0],rect[3]];
  return faceUV(rect,[width,height]);
}

function convertBbmodel(raw, ctx, options = {}) {
  const dims = [numberOr(raw.resolution && raw.resolution.width,numberOr(raw.texture_width,16)),numberOr(raw.resolution && raw.resolution.height,numberOr(raw.texture_height,16))];
  const { parent } = bbmodelTransforms(raw); const elements = asArray(raw.elements);
  for (const cube of elements) {
    if(cube.type&&cube.type!=='cube'){ctx.missing.push({ref:cube.uuid,reason:'non-cube-bbmodel-not-adapted',mappedTo:'excluded'});continue;}
    const inflate=options.applyInflate ? numberOr(cube.inflate,0) : 0;
    // Inflate expands source coordinates before cube/group rotations; UV uses original dimensions.
    const from = vec3(cube.from).map(n=>n-inflate), to = vec3(cube.to, [16,16,16]).map(n=>n+inflate);
    const transforms = eulerTransforms(cube.rotation,cube.origin).concat(parent.get(cube.uuid)||[]);
    for (const face of FACE_DIRS) {
      const spec = cube.faces && cube.faces[face]; if (!spec) continue;
      let ref = spec.texture == null && options.texture ? options.texture : spec.texture;
      if (typeof ref === 'number' && raw.textures && raw.textures[ref]) ref = raw.textures[ref].source || raw.textures[ref].name;
      if (!ref && raw.textures && raw.textures[0]) ref = raw.textures[0].source || raw.textures[0].name;
      if (ref && !String(ref).includes(':') && String(ref).includes('/')) ref = 'mtr:' + String(ref).replace(/^.*?textures[\\/]/, '').replace(/\\/g, '/').replace(/\.png$/i, '');
      const untextured = !options.texture && !asArray(raw.textures).length && spec.texture == null;
      const mat = untextured ? 'project:shmetro-metal' : materialFor(ref,ctx); if (!mat) { ctx.excludedFaces.push({model:'bbmodel',element:cube.uuid,face,reason:'unmapped-material'}); continue; } const batch = ctx.batches[mat] || (ctx.batches[mat] = { material: mat, positions: [], normals: [], uvs: [], indices: [] });
      if (!appendQuad(batch, BASE_CORNERS[face](from[0],from[1],from[2],to[0],to[1],to[2]), rotateUv(bbFaceUV(spec.uv,cube,face,!!cube.box_uv,dims[0],dims[1]),spec.rotation),transforms,16)) ctx.excludedFaces.push({model:options.sourceModel||'bbmodel',element:cube.uuid,face,reason:'mathematically-zero-area'});
    }
  }
}
function boundsOf(batches) {
  const all = Object.values(batches).flatMap(batch => batch.positions);
  if (!all.length) return { min: [0,0,0], max: [0,0,0] };
  return { min: [0,1,2].map(i => Math.min(...all.filter((_,j)=>j%3===i))), max: [0,1,2].map(i => Math.max(...all.filter((_,j)=>j%3===i))) };
}
function inventoryDependencies(map) {
  const refs=new Map();
  function add(reference,kind,sourcePath){if(typeof reference!=='string')return;const key=kind+'|'+reference;if(!refs.has(key))refs.set(key,{reference,kind,sourcePaths:[]});refs.get(key).sourcePaths.push(sourcePath);}
  for(const [name,bytes] of map){
    if(!/\.(json|bbmodel)$/.test(name))continue;
    let value;try{value=JSON.parse(bytes.toString('utf8'));}catch(_){continue;}
    if(value.parent)add(value.parent,'model',name);
    if(value.textures && !Array.isArray(value.textures))for(const ref of Object.values(value.textures))add(ref,'texture',name);
    for(const e of value.elements||[])for(const face of Object.values(e.faces||{}))if(face.texture==='#missing')add('#missing','texture',name);
  }
  return [...refs.values()].sort((a,b)=>(a.kind+'|'+a.reference).localeCompare(b.kind+'|'+b.reference)).map(d=>{
    const key=d.reference.replace(':block/',':'); const mapping=EXPLICIT_TEXTURE_MAP[key];
    const candidate=d.kind==='texture'?texturePath(d.reference):modelPath(d.reference.includes(':')?d.reference:'minecraft:'+d.reference);
    d.sourcePaths=[...new Set(d.sourcePaths)].sort();
    if(mapping){d.classification='project-owned-material-mapping';d.mappedTo=mapping;d.reason=PROJECT_MATERIALS[mapping].mappingReason;}
    else if(map.has(candidate)){d.classification='archive-resource';d.targetPath=candidate;d.reason='resource present in same read-only archive';}
    else if(d.kind==='model' && ['block/block','minecraft:block/block','item/generated','minecraft:item/generated'].includes(d.reference)){d.classification='builtin-semantic';d.reason='Minecraft base model; no copyrighted external bytes copied';}
    else{d.classification='excluded-unavailable-dependency';d.reason='external dependency absent or texture alias requires local model context; not silently substituted';}
    return d;
  });
}
function sourceManifest(map, sourceJar) {
  const files = [...map.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([name, data]) => ({ path: name, bytes: data.length, sha256: sha256(data), kind: path.extname(name).slice(1).toLowerCase() || 'none', license: 'UNCONFIRMED', status: /font|\\.(ttf|otf|woff2?)$/i.test(name) ? 'excluded-license-unconfirmed' : 'source-local-only' }));
  const metadata = {};
  for (const key of ['fabric.mod.json','META-INF/mods.toml','META-INF/neoforge.mods.toml']) if (map.has(key)) metadata[key] = text(map,key);
  const author = (metadata['fabric.mod.json'] && (() => { try { const x=JSON.parse(metadata['fabric.mod.json']); return x.author || x.authors || x.contributors || null; } catch (_) { return null; } })()) || 'unknown (archive metadata not verified)';
  const license = (metadata['fabric.mod.json'] && (() => { try { return JSON.parse(metadata['fabric.mod.json']).license || null; } catch (_) { return null; } })()) || 'UNCONFIRMED';
  const jarHash=sourceJar ? sha256(fs.readFileSync(sourceJar)) : null;
  if(jarHash && jarHash!==SOURCE_SHA256) throw new Error('Source JAR SHA-256 mismatch');
  const dependencies=inventoryDependencies(map);
  for(const file of files){file.author=author;file.license=license;file.retained=!/font|\.(ttf|otf|woff2?)$/i.test(file.path);file.status=file.retained?'archived-local-only':'excluded-license-unconfirmed';file.dependencies=dependencies.filter(d=>d.sourcePaths.includes(file.path)).map(d=>d.reference);}
  return {schema:1,jarName:SOURCE_JAR_NAME,jarSha256:jarHash,jarBytes:sourceJar?fs.statSync(sourceJar).size:null,bytes:files.reduce((n,x)=>n+x.bytes,0),fileCount:files.length,author,license,status:'local-development-only-unconfirmed-license',publishable:false,dependencies,files,excluded:files.filter(x=>!x.retained).map(x=>({path:x.path,reason:'font/license not confirmed; not copied or inlined'}))};
}
function copySelected(map, outDir, data) {
  const wanted = new Set();
  for (const name of map.keys()) if (!/font|\.(ttf|otf|woff2?)$/i.test(name)) wanted.add(name);
  for (const item of SELECTED) {
    if (item.model) wanted.add(modelPath(item.model));
    if (item.blockstate) wanted.add(blockstatePath(item.blockstate));
    if (item.bbmodel) wanted.add(item.bbmodel.replace(/^shmetro:/, 'assets/shmetro/'));
  }
  for (const texture of Object.values(data && data.textures || {})) if (texture.sourcePath) wanted.add(texture.sourcePath);
  for (const name of [...wanted]) {
    const entry = findEntry(map,name); if (!entry) continue;
    const dest = path.join(outDir, 'raw', entry); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, map.get(entry));
  }
}
function sourceFaceMount(map, modelId, spec) {
  const model = resolveModel(map,modelId), element = asArray(model.elements)[spec.element];
  if (!element || !element.faces || !element.faces[spec.face] || !BASE_CORNERS[spec.face]) throw new Error('Dynamic mount source face is unavailable: '+modelId);
  const from=vec3(element.from),to=vec3(element.to),r=element.rotation;
  if (r && r.rescale) throw new Error('Dynamic mount cannot use a rescaled source face');
  const transforms=r&&r.axis?[{origin:vec3(r.origin),axis:r.axis,angle:numberOr(r.angle,0)}]:[];
  const corners=BASE_CORNERS[spec.face](...from,...to).map(p=>transformPoint(p,transforms).map(v=>v/16));
  const normal=norm(corners[0],corners[1],corners[2]);
  const length=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  if (Math.hypot(...normal)<.5) throw new Error('Dynamic mount source face has zero area');
  return {position:[0,1,2].map(i=>corners.reduce((sum,p)=>sum+p[i],0)/4+normal[i]*.001),rotation:spec.rotation.slice(),width:length(corners[0],corners[1])*.98,height:length(corners[1],corners[2])*.95,normal,sourceFace:{model:modelId,element:spec.element,face:spec.face},offsetMetres:.001};
}
function convertAsset(item, map, source) {
  const ctx = { map, batches:{}, materials:clone(PROJECT_MATERIALS), textures:{}, textureAliases:{}, missing:[], excludedFaces:[],sourceRefs:new Set(),faceMaterialOverrides:item.faceMaterialOverrides||[], preferSourceTextures:item.preferSourceTextures===true };
  const refs = [];
  if (item.bbmodel) {
    const entry = findEntry(map, item.bbmodel.replace(/^shmetro:/, 'assets/shmetro/')); if (!entry) return { id:item.id, category:item.category, status:'excluded', reason:'bbmodel not found', batches:[], bounds:{min:[0,0,0],max:[0,0,0]}, missing:[item.bbmodel] };
    convertBbmodel(json(map,entry),ctx,{texture:item.bbTexture,applyInflate:item.bbInflate,sourceModel:entry});refs.push(entry);ctx.sourceRefs.add(entry);
    if(item.bindingSource){if(!map.has(item.bindingSource))throw new Error('Source BB texture binding evidence missing: '+item.bindingSource);ctx.sourceRefs.add(item.bindingSource);}
  } else {
    const block = item.blockstate ? parseBlockstates(map,item.blockstate,item.state||null) : {models:[{model:item.model}],missing:false};
    if(item.sourceBlockstateDependency && item.blockstate){const statePath=findEntry(map,blockstatePath(item.blockstate));if(statePath)ctx.sourceRefs.add(map.originForPath?map.originForPath(statePath):statePath);}
    if (block.missing && item.model) ctx.missing.push({ref:item.blockstate,reason:'blockstate-not-found',mappedTo:'model'});
    const models = block.models.length ? block.models : [{model:item.model}];
    for (const model of models) { refs.push(resourcePath(map,model.model,'model') || modelPath(model.model)); if(model.uvlock){ctx.missing.push({ref:model.model,reason:'uvlock-not-adapted',mappedTo:'excluded'});continue;} const rotations=[{axis:'x',angle:-numberOr(model.x,0),origin:[8,8,8]},{axis:'y',angle:-numberOr(model.y,0),origin:[8,8,8]}].filter(t=>t.angle); modelToBatches(map,model.model,ctx,rotations); }
    ctx.stateSelection=block;
  }
  const batches = Object.values(ctx.batches).filter(b=>b.indices.length).sort((a,b)=>a.material.localeCompare(b.material));
  const hasExcluded = ctx.missing.some(x=>x.mappedTo==='excluded');
  const asset = { id:item.id, category:item.category, sourceType:item.sourceType, stateSelection:ctx.stateSelection||null, textureConvention:'u-right-v-up; PNG origin top-left; runtime flipY=true', excludedFaces:ctx.excludedFaces, status:batches.length&&!hasExcluded?'adapted':'excluded', sourcePaths:[...new Set(refs)].sort(), sourceDependencies:[...ctx.sourceRefs].sort(),sourceHash:sha256([...ctx.sourceRefs].sort().map(rel=>rel+'\0'+sha256(map.get(rel))).join('\n')), batches, bounds:boundsOf(ctx.batches), triangles:batches.reduce((n,b)=>n+b.indices.length/3,0), vertexCount:batches.reduce((n,b)=>n+b.positions.length/3,0), missing:ctx.missing };
  if(item.mount) asset.mount=Object.assign(clone(item.mount),{baseY:asset.bounds.min[1]});
  if(item.bbTexture) asset.sourceBinding={texture:item.bbTexture,texturePath:texturePath(item.bbTexture),rendererPath:item.bindingSource,reason:'Original renderer atlas bound explicitly to texture-less source BB model; static entrance-open art only',inflate:item.bbInflate===true};
  if(item.faceMaterialOverrides) asset.faceMaterialOverrides=clone(item.faceMaterialOverrides);
  if(item.category==='tvm') asset.mount={front:'-X',up:'+Y',widthAxis:'Z',baseY:0};
  if(item.dynamicFaces) asset.mount={front:'-Z',up:'+Y',widthAxis:'X',roles:['direction','station-name'],dynamicFaces:Object.fromEntries(Object.entries(item.dynamicFaces).map(([key,spec])=>[key,sourceFaceMount(map,item.model,spec)]))};
  if(hasExcluded){asset.reason='unknown source dependency explicitly excluded; no runtime placeholder';asset.sourceGeometryTriangles=asset.triangles;asset.batches=[];asset.triangles=0;asset.vertexCount=0;asset.bounds={min:[0,0,0],max:[0,0,0]};}
  if (!asset.batches.length) { asset.status = 'excluded'; asset.reason = asset.missing[0] && asset.missing[0].reason || 'no geometry'; }
  return { asset, materials:ctx.materials, textures:ctx.textures };
}
function validateData(data) {
  const errors = [], seen = new Set();
  if (!data || data.schema !== 1 || data.units !== 'metres' || data.axis !== 'Y_UP') errors.push('schema/units/axis contract mismatch');
  for (const [id, asset] of Object.entries(data.assets || {})) {
    for (const batch of asset.batches || []) {
      if (!data.materials[batch.material]) errors.push(id + ': missing material ' + batch.material);
      if (batch.positions.length % 3 || batch.normals.length !== batch.positions.length || batch.uvs.length / 2 !== batch.positions.length / 3) errors.push(id + ': geometry array lengths mismatch');
      for (const n of batch.positions.concat(batch.normals, batch.uvs)) if (!finite(n)) errors.push(id + ': non-finite geometry');
      for (let i=0;i<batch.indices.length;i++) if (!Number.isInteger(batch.indices[i]) || batch.indices[i] < 0 || batch.indices[i] >= batch.positions.length / 3) errors.push(id + ': index out of range');
      if (seen.has(batch.material) && !data.materials[batch.material]) errors.push(id + ': material registry mismatch'); seen.add(batch.material);
    }
  }
  for (const [id, mat] of Object.entries(data.materials || {})) if (mat.texture && !data.textures[mat.texture]) errors.push('material ' + id + ': missing texture ' + mat.texture);
  return errors.concat(require('./shmetro-validation').validateShmetroGeometry(data).errors);
}
function verifySourceMap(map,manifest) {
  const known=new Set(manifest.files.map(f=>f.path));
  for(const file of manifest.files){if(file.retained===false)continue;const bytes=map.get(file.path);if(!bytes||bytes.length!==file.bytes||sha256(bytes)!==file.sha256)throw new Error('Original source SHA-256 mismatch: '+file.path);}
  for(const name of map.keys())if(!known.has(name))throw new Error('Unmanifested source bytes: '+name);
}
function buildData(sourcePath) {
  const map=readSource(sourcePath); if(!map.size) throw new Error('Empty source archive/raw directory');
  const manifestFile=typeof sourcePath==='string' && fs.statSync(sourcePath).isDirectory() ? path.join(path.dirname(sourcePath),'source-manifest.json') : null;
  const manifest=manifestFile && fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile,'utf8')) : sourceManifest(map, typeof sourcePath==='string' && fs.statSync(sourcePath).isFile()?sourcePath:null);
  verifySourceMap(map,manifest);
  const assets = {}, materials = {}, textures = {}, missing = [], coverage = {};
  for (const item of SELECTED) {
    const result = convertAsset(item,map,sourcePath); const asset=result.asset || result; assets[item.id]=asset; Object.assign(materials,result.materials||{}); Object.assign(textures,result.textures||{}); missing.push(...(asset.missing||[]));
    coverage[item.category] = { assetId:item.id, status:asset.status, sourcePaths:asset.sourcePaths||[], reason:asset.reason || null };
  }
  const surfaces=Object.fromEntries(SURFACES.map(surface=>{
    const asset=assets[surface.assetId],textureId='tex_'+safeName(surface.texture),materialId='material_'+textureId;
    if (!asset || asset.status!=='adapted' || !asset.batches.some(batch=>batch.material===materialId) || !textures[textureId]) throw new Error('Surface requires real source block geometry and PNG: '+surface.id);
    return [surface.id,{id:surface.id,category:surface.category,assetId:surface.assetId,materialId,textureId,tileSizeMetres:surface.tileSizeMetres.slice(),repeat:true,sourceModel:surface.model,scaleStatus:'project-mapping-not-surveyed',textureConvention:asset.textureConvention}];
  }));
  const data = { schema:1, units:'metres', axis:'Y_UP', version:VERSION, manifestHash:sha256(JSON.stringify(manifest)), source:{jarName:manifest.jarName, jarSha256:manifest.jarSha256 || SOURCE_SHA256, author:manifest.author, license:manifest.license, status:manifest.status, dependencies:manifest.dependencies, fileCount:manifest.fileCount, bytes:manifest.bytes}, assets, materials, textures, surfaces, coverage, missing:missing.sort((a,b)=>stable(a).localeCompare(stable(b))), selected:SELECTED.map(x=>x.id), generatedHash:null };
  const sourceDir=manifestFile?path.dirname(manifestFile):SOURCE_DIR;
  const upstreamEnvelope=JSON.parse(fs.readFileSync(path.join(sourceDir,'upstream-mtr-3.json'),'utf8'));
  require('./shmetro-psd').addPsdAssets(data,map,upstreamEnvelope,module.exports);
  data.generatedHash = sha256(stable(Object.assign({},data,{generatedHash:null})));
  return { data, manifest, map };
}
function generatedText(data) { return '/* Generated by scripts/convert-shmetro.js; source bytes remain read-only. */\nconst SHMETRO_DATA = ' + JSON.stringify(data) + ';\nif (typeof module !== \'undefined\' && module.exports) module.exports = { SHMETRO_DATA };\n'; }
function outputPath() { return path.join(ROOT,'parts','33_shmetro_data.js'); }
function run(sourcePath, mode = 'generate') {
  if (!sourcePath) sourcePath = DEFAULT_SOURCE;
  if (!fs.existsSync(sourcePath)) throw new Error('找不到源JAR/目录: ' + sourcePath);
  const result=buildData(sourcePath);if(result.manifest.jarSha256!==SOURCE_SHA256)throw new Error('Verified source JAR provenance required'); const errors=validateData(result.data);
  if (errors.length) throw new Error('数据校验失败:\n' + errors.join('\n'));
  const out = outputPath();
  if (mode === 'generate') {
    fs.writeFileSync(out, generatedText(result.data), 'utf8');
    const sourceDir = path.join(ROOT,'assets','shmetro-source'); fs.mkdirSync(sourceDir,{recursive:true});
    if (!fs.existsSync(path.join(sourceDir,'source-manifest.json')) || fs.statSync(sourcePath).isFile()) fs.writeFileSync(path.join(sourceDir,'source-manifest.json'),JSON.stringify(result.manifest,null,2)+'\n','utf8');
    if(fs.statSync(sourcePath).isFile())copySelected(result.map,sourceDir,result.data);
    const validation=require('./shmetro-validation').validateShmetroGeometry(result.data);
    const receipt={schema:1,converterSha256:sha256(fs.readFileSync(__filename)),validatorSha256:sha256(fs.readFileSync(path.join(__dirname,'shmetro-validation.js'))),manifestSha256:sha256(JSON.stringify(result.manifest)),generatedTextSha256:sha256(generatedText(result.data)),generatedHash:result.data.generatedHash,budgets:validation.budgets,stats:validation.stats,exclusions:Object.fromEntries(Object.entries(result.data.assets).map(([id,a])=>[id,a.excludedFaces||[]])),adaptations:Object.fromEntries(Object.entries(result.data.assets).filter(([,a])=>a.sourceBinding||a.faceMaterialOverrides).map(([id,a])=>[id,{sourceBinding:a.sourceBinding||null,faceMaterialOverrides:a.faceMaterialOverrides||[]}]))};
    fs.writeFileSync(path.join(sourceDir,'derivation.json'),JSON.stringify(receipt,null,2)+'\n','utf8');
  } else if (mode === 'check') {
    if (!fs.existsSync(out) || fs.readFileSync(out,'utf8') !== generatedText(result.data)) throw new Error('生成输出与当前转换结果不一致，请运行 generate');
  } else if (mode !== 'inspect') {
    throw new Error('未知模式: ' + mode);
  }
  return { data:result.data, manifest:result.manifest, errors, assets:Object.keys(result.data.assets).map(id=>({id,status:result.data.assets[id].status,triangles:result.data.assets[id].triangles,missing:(result.data.assets[id].missing||[]).length})), output:out };
}
module.exports={DEFAULT_SOURCE,SOURCE_SHA256,SELECTED,SURFACES,P3_GATES,GATE_RENDERER,sourceFaceMount,PROJECT_MATERIALS,EXPLICIT_TEXTURE_MAP,sha256,zipEntries,readSource,parseStaticJson:JSON.parse,parseBlockstates,stateMatches,resolveModel,resolveTexture:materialFor,convertStaticModel:modelToBatches,convertAsset,convertBbmodel,faceUV,bbFaceUV,rotateUv,rotatePoint,transformPoint,appendQuad,BASE_CORNERS,resourcePath,buildData,verifySourceMap,validateData,generatedText,run};
if (require.main === module) {
  const args = process.argv.slice(2); const mode = args.includes('check') ? 'check' : args.includes('inspect') ? 'inspect' : 'generate';
  const source = args.find(x => !x.startsWith('--') && x !== 'generate' && x !== 'check' && x !== 'inspect') || DEFAULT_SOURCE;
  try { const result=run(path.resolve(source), mode); console.log(JSON.stringify({mode,source,jarSha256:result.manifest.jarSha256,files:result.manifest.fileCount,assets:result.assets,missing:result.data.missing.length,generatedHash:result.data.generatedHash},null,2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode=1; }
}


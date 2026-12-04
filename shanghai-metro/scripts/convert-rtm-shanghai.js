/* RTM Shanghai v1.51 OBJ/JSON adapter. Archive first; all later builds are local. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets', 'rtm-shanghai-source');
const STOCKS = { 'AC-01': 'L1', 'AC-02': 'L2', 'AC-05': 'L4', 'AC-09': 'L7', 'AC-10': 'L9', 'AC-09B': 'L12', 'AC-18': 'L13' };
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const slash = s => s.replace(/\\/g, '/');
function filesIn(root) {
  return fs.readdirSync(root, { withFileTypes: true }).flatMap(e => e.isDirectory() ? filesIn(path.join(root, e.name)) : [path.join(root, e.name)]);
}
function archive(pack) {
  const minecraft = path.join(pack, 'assets', 'minecraft');
  const keep = new Set(['readme.txt']);
  const missing = new Set();
  for (const file of filesIn(path.join(minecraft, 'models', 'json')).filter(f => /^ModelTrain_AC-/.test(path.basename(f)))) {
    keep.add(slash(path.relative(pack, file)));
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const model of [d.trainModel2, ...(d.bogieModel3 || [])]) {
      keep.add('assets/minecraft/models/' + model.modelFile);
      for (const row of model.textures) keep.add('assets/minecraft/' + row[1]);
    }
    if (d.rollsignTexture) keep.add('assets/minecraft/' + d.rollsignTexture);
  }
  const entries = [];
  for (const rel of [...keep].sort()) {
    const source = path.join(pack, rel);
    if (!fs.existsSync(source)) { missing.add(rel); continue; }
    const bytes = fs.readFileSync(source), target = path.join(SOURCE, 'raw', rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (fs.existsSync(target) && sha(fs.readFileSync(target)) !== sha(bytes)) throw new Error('Archive differs: ' + rel);
    fs.writeFileSync(target, bytes);
    entries.push({ path: rel, bytes: bytes.length, sha256: sha(bytes) });
  }
  fs.writeFileSync(path.join(SOURCE, 'source-manifest.json'), JSON.stringify({ schema: 1, source: 'User-provided Shanghai Metro pack v1.51 (RTM)', permission: 'Local integration requested by user; public redistribution license not supplied.', stocks: STOCKS, retainedMissingStock: 'AC-03: existing GTA L3 retained because original atlas is absent', missing: [...missing].sort(), files: entries }, null, 2) + '\n');
}
function verifyArchive() {
  const manifest = JSON.parse(fs.readFileSync(path.join(SOURCE, 'source-manifest.json'), 'utf8'));
  for (const f of manifest.files) {
    const bytes = fs.readFileSync(path.join(SOURCE, 'raw', f.path));
    if (bytes.length !== f.bytes || sha(bytes) !== f.sha256) throw new Error('Source hash mismatch: ' + f.path);
  }
  return manifest;
}
function parseObj(text) {
  const positions = [null], normals = [null], uvs = [null], groups = new Map();
  let name = 'default';
  const index = (token, array) => { const n = Number(token); return n < 0 ? array.length + n : n; };
  for (const line of text.split(/\r?\n/)) {
    const a = line.trim().split(/\s+/), kind = a.shift();
    if (kind === 'v') positions.push(a.slice(0, 3).map(Number));
    else if (kind === 'vn') normals.push(a.slice(0, 3).map(Number));
    else if (kind === 'vt') uvs.push(a.slice(0, 2).map(Number));
    else if (kind === 'g' || kind === 'o') name = a.join(' ') || 'default';
    else if (kind === 'f') {
      let group = groups.get(name); if (!group) { group = []; groups.set(name, group); }
      const refs = a.map(token => { const t = token.split('/'); return [index(t[0], positions), t[1] ? index(t[1], uvs) : 0, t[2] ? index(t[2], normals) : 0]; });
      for (let i = 1; i < refs.length - 1; i++) group.push([refs[0], refs[i], refs[i + 1]]);
    }
  }
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const group of groups.values()) for (const tri of group) for (const ref of tri) {
    const v = positions[ref[0]]; if (!v || !v.every(Number.isFinite)) throw new Error('Invalid OBJ vertex');
    v.forEach((x, i) => { box[0][i] = Math.min(box[0][i], x); box[1][i] = Math.max(box[1][i], x); });
  }
  return { positions, normals, uvs, groups, box };
}
function doorCenters(obj) {
  const zs = [];
  for (const [name, tris] of obj.groups) if (/^door_[LR][FB]$/.test(name)) {
    for (const tri of tris) for (const ref of tri) zs.push(obj.positions[ref[0]][2]);
  }
  zs.sort((a, b) => a - b);
  const clusters = [];
  for (const z of zs) { const c = clusters[clusters.length - 1]; if (!c || z - c[1] > 0.9) clusters.push([z, z]); else c[1] = z; }
  if (clusters.length !== 5) throw new Error('Expected five source doorways, got ' + clusters.length);
  return clusters.map(c => (c[0] + c[1]) / 2);
}
function floatBytes(values) { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b.toString('base64'); }
function intBytes(values, width) { const b = Buffer.alloc(values.length * width); values.forEach((v, i) => width === 2 ? b.writeUInt16LE(v, i * 2) : b.writeUInt32LE(v, i * 4)); return b.toString('base64'); }
function packDeflate(bytes) { return require('zlib').deflateRawSync(bytes, { level: 9 }).toString('base64'); }
function meshData(obj, tris, transform) {
  const v = [], n = [], uv = [], indices = [], seen = new Map(); let skipped = 0;
  for (const tri of tris) {
    const points = tri.map(ref => transform(obj.positions[ref[0]]));
    const a = points[0], b = points[1], c = points[2];
    const cross = [(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]), (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]), (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
    const len = Math.hypot(...cross); if (len < 1e-12) { skipped++; continue; }
    // Face normals after the non-uniform adaptation prevent zero/NaN Bloom inputs.
    tri.forEach((ref, i) => {
      const sourceNormal = obj.normals[ref[2]];
      let nn = sourceNormal && sourceNormal.every(Number.isFinite) && Math.hypot(...sourceNormal) > 1e-8 ? (transform.normal ? transform.normal(obj.positions[ref[0]], sourceNormal) : sourceNormal) : cross;
      const nl = Math.hypot(...nn);
      const normal = nn.map(x => Math.round(x / nl * 32767));
      const tex = obj.uvs[ref[1]] || [0, 0];
      const key = ref.join('/') + '/' + normal.join(',');
      let id = seen.get(key);
      if (id === undefined) { id = v.length / 3; seen.set(key, id); v.push(...points[i]); n.push(...normal); uv.push(...tex); }
      indices.push(id);
    });
  }
  const nb = Buffer.alloc(n.length * 2); n.forEach((x,i)=>nb.writeInt16LE(x,i*2));
  const width = v.length / 3 > 65535 ? 4 : 2;
  const count=v.length/3, bytes=Buffer.alloc(count*16+indices.length*width);
  let offset=0;
  for(const [list,stride,scale] of [[v,3,2000],[n,3,1],[uv,2,8192]])for(let axis=0;axis<stride;axis++) {
    let previous=0;
    for(let vertex=0;vertex<count;vertex++) {
      const x=Math.round(list[vertex*stride+axis]*scale);
      if(!Number.isFinite(x)||x < -32768 || x>32767)throw new Error('Quantized coordinate overflow');
      bytes.writeUInt16LE((x-previous)&65535,offset);previous=x;offset+=2;
    }
  }
  let previousIndex=0;
  indices.forEach(x=>{if(width===2)bytes.writeUInt16LE((x-previousIndex)&65535,offset);else bytes.writeUInt32LE((x-previousIndex)>>>0,offset);previousIndex=x;offset+=width;});
  return { packed: packDeflate(bytes), byteLength: bytes.length, indexBytes: width, vertices: count, triangles: indices.length / 3, zeroAreaSourceFaces: skipped };
}
/* Interior surfaces of one role in runtime coordinates (door leaves excluded). */
function interiorFaces(obj, transform, skip) {
  const faces = [];
  for (const [name, tris] of obj.groups) {
    if (skip && skip.has(name)) continue;
    for (const tri of tris) {
      const p = tri.map(ref => transform(obj.positions[ref[0]]));
      const a = p[0], b = p[1], c = p[2];
      const nx = (b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
      const ny = (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
      const nz = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const len = Math.hypot(nx, ny, nz); if (len < 1e-12) continue;
      faces.push({ ny: ny/len, x0: Math.min(a[0],b[0],c[0]), x1: Math.max(a[0],b[0],c[0]), y0: Math.min(a[1],b[1],c[1]), z0: Math.min(a[2],b[2],c[2]), z1: Math.max(a[2],b[2],c[2]), area: len/2 });
    }
  }
  return faces;
}
/* Largest horizontal level that spans the aisle and the saloon: the interior deck. */
function interiorDeck(faces, yMin, yMax) {
  const levels = new Map();
  for (const f of faces) {
    if (Math.abs(f.ny) < 0.9 || f.y0 < yMin || f.y0 > yMax) continue;
    const key = f.y0.toFixed(2);
    const cur = levels.get(key) || { area: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    cur.area += f.area; cur.x0 = Math.min(cur.x0, f.x0); cur.x1 = Math.max(cur.x1, f.x1); cur.z0 = Math.min(cur.z0, f.z0); cur.z1 = Math.max(cur.z1, f.z1);
    levels.set(key, cur);
  }
  const best = [...levels].filter(([, v]) => v.x0 <= -0.5 && v.x1 >= 0.5 && v.z0 <= -6 && v.z1 >= 6).sort((a, b) => b[1].area - a[1].area)[0];
  return best ? +best[0] : null;
}
/* Cushion under one source seat anchor: top height plus aisle-side and wall-side edge. */
function seatCushion(faces, deck, x, z, side) {
  /* front/back 是相对车厢中心线的正量；左右两侧都用 |x| 比较，否则左侧座位永远匹配不到。 */
  /* 只认朝上的座垫顶面：座垫下沿/踢脚板是朝下或朝过道的面，混进来会把高度取低。
     锚点可能落在座椅隔板边缘，所以 z 向放宽到一个座椅开间。 */
  const ax = Math.abs(x);
  let best = null;
  for (const f of faces) {
    if (f.ny < 0.7 || f.y0 < deck + 0.2 || f.y0 > deck + 0.6) continue;
    if (z < f.z0 - 0.35 || z > f.z1 + 0.35) continue;
    const lo = side > 0 ? f.x0 : -f.x1, hi = side > 0 ? f.x1 : -f.x0;
    if (lo < 0.3 || hi > 1.45 || lo > ax + 0.15 || hi < ax - 0.15) continue;
    const extent = (hi - lo) * (f.z1 - f.z0);
    if (!best || extent > best.extent) best = { extent, top: f.y0, front: lo, back: hi };
  }
  return best;
}
function median(values) { const s = values.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }
function resolveConfigFile(directory, requested) {
  const matches=fs.readdirSync(directory).filter(name=>name.toLowerCase()===requested.toLowerCase());
  if(matches.length!==1)throw new Error('Missing or ambiguous RTM configuration: '+requested);
  return path.join(directory,matches[0]);
}
function convert() {
  const manifest = verifyArchive(), base = path.join(SOURCE, 'raw', 'assets', 'minecraft');
  const geometries = {}, textures = {}, profiles = {}, parsed = new Map();
  const readObj = file => { if (!parsed.has(file)) parsed.set(file, parseObj(fs.readFileSync(path.join(base, 'models', file), 'utf8'))); return parsed.get(file); };
  const addTex = rel => { if (!textures[rel]) textures[rel] = fs.readFileSync(path.join(base, rel)).toString('base64'); return rel; };
  for (const [stock, line] of Object.entries(STOCKS)) {
    const configs = {};
    for (const role of ['HD', 'M', 'MC', ...(stock === 'AC-18' ? ['HD2'] : [])]) configs[role] = JSON.parse(fs.readFileSync(resolveConfigFile(path.join(base, 'models', 'json'), 'ModelTrain_' + stock + role + '.json'), 'utf8'));
    const mid = readObj(configs.M.trainModel2.modelFile), midDoors = doorCenters(mid);
    const zScale = 22.8 / (mid.box[1][2] - mid.box[0][2]), zCenter = (mid.box[1][2] + mid.box[0][2]) / 2;
    const doors = midDoors.map(z => +(zScale * (z-zCenter)).toFixed(5));
    const roles = {};
    for (const [role, cfg] of Object.entries(configs)) {
      const obj = readObj(cfg.trainModel2.modelFile), centers = doorCenters(obj);
      const bogie = readObj(cfg.bogieModel3[0].modelFile);
      const sy = 1, yOffset = 0.24 - bogie.box[0][1];
      const sx = 3 / (mid.box[1][0] - mid.box[0][0]), cx = (mid.box[1][0]+mid.box[0][0])/2;
      const from = [obj.box[0][2], ...centers, obj.box[1][2]], to = [-11.4, ...doors, 11.4];
      const mapZ = z => { let k=0; while(k<from.length-2 && z>from[k+1])k++; return to[k]+(z-from[k])/(from[k+1]-from[k])*(to[k+1]-to[k]); };
      const transform = v => [(v[0]-cx)*sx, v[1]*sy+yOffset, mapZ(v[2])];
      transform.normal = (v,n) => { let k=0; while(k<from.length-2 && v[2]>from[k+1])k++; const sz=(to[k+1]-to[k])/(from[k+1]-from[k]); return [n[0]/sx,n[1]/sy,n[2]/sz]; };
      const bindings = new Map();
      for (const side of ['left', 'right']) for (const part of cfg['door_' + side] || []) {
        if (!part.transform || part.transform.length !== 1 || part.transform[0].length !== 3 || (part.childParts || []).length) throw new Error('Unsupported source door transform');
        for (const name of part.objects) bindings.set(name, part.transform[0]);
      }
      const body = [], moving = [];
      const prefix = cfg.trainModel2.modelFile + ':' + role;
      for (const [name, tris] of obj.groups) {
        if (!bindings.has(name)) body.push(...tris);
        else {
          const key = prefix + ':' + name;
          geometries[key] = meshData(obj, tris, transform);
          const meanX = tris.reduce((a,t)=>a+t.reduce((b,r)=>b+obj.positions[r[0]][0],0)/3,0)/tris.length;
          const delta = bindings.get(name);
          moving.push({ key, name, side: Math.sign(meanX), delta: [delta[0]*sx, delta[1]*sy, delta[2]*zScale] });
        }
      }
      const key = prefix + ':body'; geometries[key] = meshData(obj, body, transform);
      const bogies = [];
      cfg.bogieModel3.forEach((bc, i) => {
        const bo = readObj(bc.modelFile), bk = bc.modelFile + ':' + sx + ':' + yOffset;
        if (!geometries[bk]) geometries[bk] = meshData(bo, [...bo.groups.values()].flat(), v => [(v[0]-cx)*sx, v[1]+yOffset, v[2]*zScale]);
        bogies.push({ key: bk, texture: addTex(bc.textures[0][1]), position: [cfg.bogiePos[i][0]*sx, cfg.bogiePos[i][1], mapZ(cfg.bogiePos[i][2])] });
      });
      const pos = cfg.playerPos && cfg.playerPos[0] || [0, 0.22, 8.5];
      /* 源包 seatPos 是玩家就座锚点（1/16 米，x/z 相对车厢中心，y 为脚下高度）。
         这里用与车体相同的 transform 换算成运行时坐标，运行时据此生成可视座位网格与占座。 */
      /* 运行时座位网格：源 seatPos 锚点 + 实测座垫（顶面高度、过道侧/墙侧边缘）。deck 是实测车厢地板，
         不是转向架基准 floor；两者相差 0.17–0.35 m，站立与就座高度都以 deck 为准。 */
      const faces = interiorFaces(obj, transform, new Set(bindings.keys()));
      const deck = interiorDeck(faces, yOffset + 0.02, yOffset + 0.9);
      if (deck == null) throw new Error('RTM interior deck not found: ' + stock + role);
      const found = (cfg.seatPos || []).map(s => { const v = transform([s[0] / 16, s[1] / 16, s[2] / 16]); return { x: v[0], z: v[2], side: Math.sign(s[0]), cushion: seatCushion(faces, deck, v[0], v[2], Math.sign(s[0])) }; });
      const hit = found.filter(s => s.cushion);
      if (hit.length < 14) throw new Error('RTM seat cushions not found: ' + stock + role + ' ' + hit.length);
      const fb = { top: median(hit.map(s => s.cushion.top)), front: median(hit.map(s => s.cushion.front)), back: median(hit.map(s => s.cushion.back)) };
      const seats = found.map(s => { const c = s.cushion || fb; return [+s.x.toFixed(4), +s.z.toFixed(4), s.side, +c.top.toFixed(4), +c.front.toFixed(4), +c.back.toFixed(4)]; });
      roles[role] = { body: key, texture: addTex(cfg.trainModel2.textures[0][1]), moving, bogies, floor: yOffset, deck, eye: [pos[0]*sx, yOffset+1.62, mapZ(pos[2])], seats, sourceModel: cfg.trainModel2.modelFile };
    }
    profiles[line] = { stock, doors, roles };
  }
  const data = { schema: 1, sourceManifestSha256: sha(fs.readFileSync(path.join(SOURCE,'source-manifest.json'))), profiles, textures, geometries };
  const output = path.join(ROOT, 'parts', '51_rtm_data.js');
  fs.writeFileSync(output, '/* Generated by scripts/convert-rtm-shanghai.js; original PNG bytes, no runtime OBJ requests. */\nconst RTM_SHANGHAI_DATA = ' + JSON.stringify(data) + ';\n');
  fs.writeFileSync(path.join(SOURCE, 'generated-manifest.json'), JSON.stringify({ generatorSha256: sha(fs.readFileSync(__filename)), sourceManifestSha256: data.sourceManifestSha256, outputSha256: sha(fs.readFileSync(output)), bytes: fs.statSync(output).size }, null, 2) + '\n');
  console.log(JSON.stringify({ profiles: Object.keys(profiles), meshes: Object.keys(geometries).length, textures: Object.keys(textures).length, bytes: fs.statSync(output).size, archived: manifest.files.length, missing: manifest.missing }));
  return data;
}
function checkGenerated() {
  verifyArchive();
  const receipt=JSON.parse(fs.readFileSync(path.join(SOURCE,'generated-manifest.json'),'utf8'));
  const output=fs.readFileSync(path.join(ROOT,'parts/51_rtm_data.js'));
  if(sha(fs.readFileSync(__filename))!==receipt.generatorSha256 || sha(fs.readFileSync(path.join(SOURCE,'source-manifest.json')))!==receipt.sourceManifestSha256 || sha(output)!==receipt.outputSha256 || output.length!==receipt.bytes)throw new Error('RTM source/generator/output changed; run npm run assets:rtm');
  return receipt;
}
if (require.main === module) { if(process.argv.includes('--check')){checkGenerated();console.log('RTM archive and generated data verified');}else{if(process.argv[2])archive(path.resolve(process.argv[2]));convert();} }
module.exports = { STOCKS, resolveConfigFile, checkGenerated, parseObj, doorCenters, meshData, packDeflate, archive, verifyArchive, convert };

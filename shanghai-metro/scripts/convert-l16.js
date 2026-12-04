/* 上海地铁16号线16A02：MTR/Blockbench原包 → 离线数据（唯一生成入口）。
 * node scripts/convert-l16.js [source-pack] [--inspect]
 * 默认读本仓库 assets/l16-source；不缩放、不减面、不重采样、不舍弃列表/UV旋转。
 * 原始来源目录只读；唯一额外文件 manifest.json 为逐文件SHA-256清单。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const DEFAULT_SOURCE = path.resolve(__dirname, '../assets/l16-source');
const FACES = ['north', 'east', 'south', 'west', 'up', 'down'];
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
function sourceFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name, 'en')).flatMap(e => {
    const sub = (rel ? rel + '/' : '') + e.name;
    if (e.isSymbolicLink()) throw new Error('Source may not contain links: ' + sub);
    return e.isDirectory() ? sourceFiles(root, sub) : (sub === 'manifest.json' ? [] : [sub]);
  });
}
function sourceManifest(root) {
  const files = sourceFiles(root).map(file => { const bytes = fs.readFileSync(path.join(root, file)); return { path: file, bytes: bytes.length, sha256: sha256(bytes) }; });
  return { format: 1, source: 'shLCD-16A02-16号线', policy: 'Original bytes; all supplied files retained. Only bundled font licenses were supplied; no train-model license was included.',
    treeSha256: sha256(files.map(f => f.path + '\0' + f.sha256 + '\n').join('')), files };
}
function convertPack(root = DEFAULT_SOURCE) {
  const dir = path.join(root, 'assets/mtr/16a02');
  const bb = JSON.parse(fs.readFileSync(path.join(dir, '16a02.bbmodel'), 'utf8'));
  const props = JSON.parse(fs.readFileSync(path.join(dir, '16a02.json'), 'utf8'));
  const resources = JSON.parse(fs.readFileSync(path.join(root, 'assets/mtr/mtr_custom_resources.json'), 'utf8'));
  const slots = JSON.parse(fs.readFileSync(path.join(dir, 'slots.json'), 'utf8'));
  const byId = new Map(bb.elements.map(e => [e.uuid, e]));
  const used = new Set(), models = {}, groups = [];
  function cube(id, chain) {
    const e = byId.get(id);
    if (!e) throw new Error('Unresolved Blockbench element ' + id);
    if (e.type && e.type !== 'cube') throw new Error('Unsupported element type ' + e.type);
    used.add(id);
    const inf = e.inflate || 0;
    return { id, n: e.name, f: e.from.map(v => v - inf), t: e.to.map(v => v + inf), o: e.origin || [0,0,0], r: e.rotation || [0,0,0],
      g: chain, u: FACES.map(fn => { const f = e.faces && e.faces[fn]; return f && f.texture != null && f.uv ? f.uv : null; }),
      ur: FACES.map(fn => (e.faces && e.faces[fn] && e.faces[fn].rotation) || 0),
      tx: FACES.map(fn => e.faces && e.faces[fn] ? e.faces[fn].texture : null), visible: e.visibility !== false,
      metadata: Object.fromEntries(Object.entries(e).filter(([k]) => !['uuid','name','from','to','origin','rotation','faces','inflate'].includes(k))) };
  }
  function walk(node, chain, out) {
    if (typeof node === 'string') { out.push(cube(node, chain)); return; }
    const rot = [...(node.origin || [0,0,0]), ...(node.rotation || [0,0,0])];
    const next = chain.concat([rot]);
    groups.push({ id: node.uuid, name: node.name, origin: node.origin || [0,0,0], rotation: node.rotation || [0,0,0], parentDepth: chain.length, visible: node.visibility !== false });
    for (const child of node.children || []) walk(child, next, out);
  }
  for (const node of bb.outliner || []) {
    const name = typeof node === 'string' ? '__root__' : node.name;
    if (!models[name]) models[name] = [];
    walk(node, [], models[name]);
  }
  for (const e of bb.elements) if (!used.has(e.uuid)) (models.__unreferenced__ || (models.__unreferenced__ = [])).push(cube(e.uuid, []));
  const missing = props.parts.filter(p => !models[p.name]).map(p => p.name);
  if (missing.length) throw new Error('Parts missing from bbmodel: ' + missing.join(', '));
  const manifest = sourceManifest(root), textures = {}, textureInfo = {};
  for (const variant of ['n','e','d']) {
    const rel = 'assets/mtr/16a02/16a02_' + variant + '.png';
    const png = fs.readFileSync(path.join(root, rel));
    if (png.subarray(1,4).toString('ascii') !== 'PNG') throw new Error('Invalid PNG: ' + rel);
    textures[variant] = png.toString('base64');
    textureInfo[variant] = { path: rel, width: png.readUInt32BE(16), height: png.readUInt32BE(20), bytes: png.length, sha256: sha256(png) };
  }
  const doorPart = props.parts.find(p => p.door_offset && p.door_offset !== 'NONE');
  const doorOffsets = [...new Set(doorPart.positions.map(p => p[1] / 16))].sort((a,b) => a-b);
  const data = { format: 1, res: bb.resolution, length: props.length, width: props.width, doorMax: props.door_max, cars: 6,
    meta: bb.meta || {}, groups, models, parts: props.parts, properties: Object.fromEntries(Object.entries(props).filter(([k]) => k !== 'parts')),
    doorOffsets, resources, slots, textureInfo, source: { treeSha256: manifest.treeSha256, files: manifest.files.length } };
  const stats = { elements: bb.elements.length, cubes: Object.values(models).reduce((n,a) => n+a.length, 0), groups: groups.length,
    models: Object.fromEntries(Object.entries(models).map(([name,cubes]) => [name, { cubes: cubes.length, rotatedGroups: cubes.filter(c => c.g.some(g => g.slice(3).some(Boolean))).length, uvRotations: cubes.reduce((n,c) => n+c.ur.filter(Boolean).length,0),
      rawBounds: cubes.length ? [0,1,2].map(i => [Math.min(...cubes.map(c => c.f[i])),Math.max(...cubes.map(c => c.t[i]))]) : [] }])),
    parts: props.parts.length, length: props.length, doorMax: props.door_max, doorOffsets, textureInfo, source: data.source,
    conditions: [...new Set(props.parts.map(p => p.render_condition))], stages: [...new Set(props.parts.map(p => p.stage))] };
  return { data, textures, manifest, stats };
}
function generatedText(result) {
  return '/* 由 scripts/convert-l16.js 从仓库 assets/l16-source 生成，勿手改。全部原始贴图与模型精度保留。 */\n' +
    'const L16_DATA = ' + JSON.stringify(result.data) + ';\nconst L16_TEX_B64 = ' + JSON.stringify(result.textures) + ';\n';
}
if (require.main === module) {
  const arg = process.argv.slice(2).find(a => !a.startsWith('--'));
  const result = convertPack(arg ? path.resolve(arg) : DEFAULT_SOURCE);
  if (!process.argv.includes('--inspect')) {
    fs.writeFileSync(path.resolve(__dirname, '../parts/51_l16_data.js'), generatedText(result));
    fs.writeFileSync(path.join(DEFAULT_SOURCE, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n');
  }
  console.log(JSON.stringify(result.stats, null, 2));
}
module.exports = { DEFAULT_SOURCE, FACES, sourceManifest, convertPack, generatedText };

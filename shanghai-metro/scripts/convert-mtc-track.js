/* MTC2 Bedrock track: archive the verified source and derive one reusable cell.
   Only JSON/PNG are read. No addon code is evaluated. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const THREE = require('three');
const { zipEntries } = require('./convert-shmetro');
const ROOT = path.resolve(__dirname, '..');
const ARCHIVE_SHA = '7523c784627d9a72e36dfdec5ac560b0f3cdd11886a793a092f6206b8538335a';
const MODEL = 'R/models/entity/rail_1435wu4.json';
const PNG = 'R/textures/entity/1435rail1.png';
const SOURCE_FILES = [MODEL, PNG, 'R/entity/rail_1435wu4.json', 'R/manifest.json', 'R/texts/en_US.lang'];
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const sourceDir = root => path.join(root, 'assets', 'mtc-track-source');
const output = root => path.join(root, 'parts', '39_mtc_track_data.js');
const round = value => { const n = Math.round(value * 1e6) / 1e6; return Object.is(n, -0) ? 0 : n; };

function importArchive(archive, root = ROOT) {
  const bytes = fs.readFileSync(archive);
  if (sha256(bytes) !== ARCHIVE_SHA) throw new Error('MTC archive SHA-256 does not match the assessed source');
  const entries = zipEntries(bytes), directory = sourceDir(root), hashes = {};
  for (const name of SOURCE_FILES) {
    const raw = entries.get(name);
    if (!raw) throw new Error('Missing source: ' + name);
    const dest = path.join(directory, 'raw', name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, raw);
    hashes[name] = sha256(raw);
  }
  const manifest = {
    schema: 1, archive: path.basename(archive), archiveSha256: ARCHIVE_SHA,
    author: '一个很普通的铁锭', resource: 'MTC2 1435准轨轨道追加3.0',
    permission: 'User-provided local development source; public redistribution permission is unconfirmed.',
    files: hashes
  };
  fs.writeFileSync(path.join(directory, 'source-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}
function readSource(root = ROOT) {
  const directory = sourceDir(root);
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'source-manifest.json'), 'utf8'));
  if (manifest.archiveSha256 !== ARCHIVE_SHA) throw new Error('Source archive provenance mismatch');
  const raw = new Map();
  for (const name of SOURCE_FILES) {
    const bytes = fs.readFileSync(path.join(directory, 'raw', name));
    if (sha256(bytes) !== manifest.files[name]) throw new Error('Source content hash mismatch: ' + name);
    raw.set(name, bytes);
  }
  return { raw, manifest };
}
function extractCell(model) {
  const geometry = model['minecraft:geometry']?.[0];
  if (!geometry || geometry.description.identifier !== 'geometry.mtc_rail_1435wu4') throw new Error('Unexpected MTC geometry');
  const bones = geometry.bones;
  if (!Array.isArray(bones) || bones.some(b => (b.rotation || []).some(v => v !== 0))) throw new Error('Unexpected bone transforms');
  const groups = bones.filter(b => /^g1435pc_/.test(b.name));
  if (groups.length !== 32) throw new Error('Expected 32 repeated track cells');
  const signatures = groups.map(group => {
    const children = bones.filter(b => b.parent === group.name);
    const normalized = children.flatMap(b => (b.cubes || []).map(cube => {
      const copy = JSON.parse(JSON.stringify(cube));
      for (const key of ['origin', 'pivot']) if (copy[key]) copy[key] = copy[key].map((v, i) => round(v - group.pivot[i]));
      return JSON.stringify(copy);
    })).sort();
    return sha256(normalized.join('\n'));
  });
  if (new Set(signatures).size !== 1) throw new Error('Track cells are not equivalent after translation');
  const group = groups[0], children = bones.filter(b => b.parent === group.name);
  const sleeper = children.find(b => /^pc/.test(b.name));
  const rails = children.filter(b => /^rs/.test(b.name));
  if (sleeper?.cubes?.length !== 9 || rails.length !== 2 || rails.some(b => b.cubes.length !== 46)) throw new Error('Unexpected cell partition');
  const clips = rails.flatMap(b => b.cubes.filter(c => c.size[2] !== 10).map(c => ({ ...c, railSign: b.cubes[0].origin[0] > 0 ? -1 : 1 })));
  if (clips.length !== 36) throw new Error('Unexpected fastening partition');
  return { geometry, group, sleeper: sleeper.cubes, clips, repeatedCells: groups.length, signature: signatures[0] };
}
// Blockbench v4.12.4 Bedrock import conventions: reflect source X, negate X/Y
// Euler angles, retain Z; reverse up/down UV endpoints. Source rotations are
// single-axis, so the explicitly specified ZYX order is unambiguous here.
function cubeMesh(cube, textureSize) {
  const origin = cube.origin, size = cube.size;
  if (![origin, size].every(a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) || size.some(v => v <= 0)) throw new Error('Invalid source cube');
  const rotation = cube.rotation || [0, 0, 0];
  if (rotation.filter(v => v !== 0).length > 1) throw new Error('Multi-axis source cube needs a verified transform contract');
  const pivot = cube.pivot || [0, 0, 0];
  const center = new THREE.Vector3(-origin[0] - size[0] / 2, origin[1] + size[1] / 2, origin[2] + size[2] / 2);
  const p = new THREE.Vector3(-pivot[0], pivot[1], pivot[2]);
  const euler = new THREE.Euler(-rotation[0] * Math.PI / 180, -rotation[1] * Math.PI / 180, rotation[2] * Math.PI / 180, 'ZYX');
  const matrix = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(euler))
    .multiply(new THREE.Matrix4().makeTranslation(center.x - p.x, center.y - p.y, center.z - p.z));
  const mesh = new THREE.BoxGeometry(...size).toNonIndexed();
  mesh.applyMatrix4(matrix);
  const uv = mesh.getAttribute('uv'), keys = ['east', 'west', 'up', 'down', 'south', 'north'];
  for (let face = 0; face < 6; face++) {
    const f = cube.uv?.[keys[face]];
    if (!f || !f.uv?.every(Number.isFinite) || !f.uv_size?.every(Number.isFinite)) throw new Error('Missing per-face UV');
    let [u0, v0] = f.uv, u1 = u0 + f.uv_size[0], v1 = v0 + f.uv_size[1];
    if (face === 2 || face === 3) { [u0, u1] = [u1, u0]; [v0, v1] = [v1, v0]; }
    for (let i = face * 6; i < face * 6 + 6; i++) {
      uv.setXY(i, (u0 + (u1 - u0) * uv.getX(i)) / textureSize[0], 1 - (v0 + (v1 - v0) * (1 - uv.getY(i))) / textureSize[1]);
    }
  }
  return mesh;
}
function bounds(cubes, size) {
  const box = new THREE.Box3();
  for (const cube of cubes) { const geometry = cubeMesh(cube, size); geometry.computeBoundingBox(); box.union(geometry.boundingBox); geometry.dispose(); }
  return { min: box.min.toArray(), max: box.max.toArray() };
}
function deriveMesh(cubes, size, mapPoint) {
  const positions = [], uvs = [];
  for (const cube of cubes) {
    const geometry = cubeMesh(cube, size), pos = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const point = mapPoint([pos.getX(i), pos.getY(i), pos.getZ(i)], cube);
      positions.push(...point.map(round)); uvs.push(round(uv.getX(i)), round(uv.getY(i)));
    }
    geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  const normals = Array.from(merged.getAttribute('normal').array, round); merged.dispose();
  if (![...positions, ...normals, ...uvs].every(Number.isFinite)) throw new Error('Non-finite derived mesh');
  return { cubes: cubes.length, triangles: positions.length / 9, positions, normals, uvs };
}
function buildData(root = ROOT) {
  const { raw, manifest } = readSource(root);
  const cell = extractCell(JSON.parse(raw.get(MODEL).toString('utf8')));
  const png = raw.get(PNG);
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Expected PNG texture');
  const textureSize = [cell.geometry.description.texture_width, cell.geometry.description.texture_height];
  if (textureSize[0] !== 16 || textureSize[1] !== 16) throw new Error('Unexpected logical texture dimensions');
  const bb = bounds(cell.sleeper, textureSize), center = bb.min.map((v, i) => (v + bb.max[i]) / 2);
  const scale = [2.5, 0.16, 0.26].map((v, i) => v / (bb.max[i] - bb.min[i]));
  const sleeperPoint = p => p.map((v, i) => (v - center[i]) * scale[i]);
  const clipPoint = (p, c) => [c.railSign * 0.7175 + (p[0] - c.railSign * 12) / 16, 0.08 + (p[1] - bb.max[1]) * scale[1], (p[2] - cell.group.pivot[2]) / 16];
  const smallSleeper = cell.sleeper.filter((_, i) => [0, 2, 4].includes(i));
  const pads = cell.clips.filter(c => c.size[0] === 1 && c.size[1] === 0.2 && c.size[2] === 2);
  if (pads.length !== 4) throw new Error('Expected four mobile fastening pads');
  const data = {
    schema: 1, author: manifest.author, sourceArchiveSha256: ARCHIVE_SHA, sourceFiles: manifest.files,
    repeatedCells: cell.repeatedCells, sourceCellSignature: cell.signature,
    adaptation: { sourceSleeperBounds: bb, sleeperScale: scale.map(round), sleeperEnvelope: [2.5, 0.16, 0.26], railHalf: 0.7175, sourceRailCenters: [-12, 12], sourceCellPivot: cell.group.pivot, pngSize: [png.readUInt32BE(16), png.readUInt32BE(20)], logicalTextureSize: textureSize, excluded: '56 longitudinal rail cubes per cell; continuous project rails are retained', permission: manifest.permission },
    texture: 'data:image/png;base64,' + png.toString('base64'),
    meshes: {
      sleeper: deriveMesh(cell.sleeper, textureSize, sleeperPoint),
      fasteners: deriveMesh(cell.clips, textureSize, clipPoint),
      mobileSleeper: deriveMesh(smallSleeper, textureSize, sleeperPoint),
      mobileFasteners: deriveMesh(pads, textureSize, clipPoint)
    }
  };
  data.generatedHash = sha256(JSON.stringify(data));
  return data;
}
function generatedText(data) {
  return '/* Generated by scripts/convert-mtc-track.js from archived MTC2 source; do not edit. */\nconst MTC_TRACK_DATA = ' + JSON.stringify(data) + ';\nif (typeof module !== \'undefined\' && module.exports) { module.exports = { MTC_TRACK_DATA }; }\n';
}
function checkGenerated(root = ROOT) {
  const data = buildData(root);
  if (fs.readFileSync(output(root), 'utf8') !== generatedText(data)) throw new Error('MTC generated data is stale; run npm run assets:mtc-track');
  return { generatedHash: data.generatedHash, triangles: Object.fromEntries(Object.entries(data.meshes).map(([k, v]) => [k, v.triangles])) };
}
module.exports = { ARCHIVE_SHA, MODEL, PNG, SOURCE_FILES, sha256, importArchive, readSource, extractCell, cubeMesh, buildData, generatedText, checkGenerated };
if (require.main === module) {
  try {
    const args = process.argv.slice(2), at = args.indexOf('--import');
    if (at >= 0) { if (!args[at + 1]) throw new Error('--import requires the source archive path'); importArchive(path.resolve(args[at + 1])); }
    if (!args.includes('--check')) fs.writeFileSync(output(ROOT), generatedText(buildData()));
    console.log(JSON.stringify(checkGenerated()));
  } catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}

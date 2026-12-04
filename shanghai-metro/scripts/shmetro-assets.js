'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const converter = require('./convert-shmetro');
const { validateShmetroGeometry } = require('./shmetro-validation');
const ROOT = path.resolve(__dirname, '..');
function sha256(v) { return crypto.createHash('sha256').update(v).digest('hex'); }
function loadGenerated(file = path.join(ROOT, 'parts', '33_shmetro_data.js')) {
  const text = fs.readFileSync(file, 'utf8');
  const prefix = 'const SHMETRO_DATA = ', start = text.indexOf(prefix), end = text.lastIndexOf(';\nif (typeof module');
  if (start < 0 || end < start) throw new Error('Missing complete SHMETRO_DATA output');
  return { text, data: JSON.parse(text.slice(start + prefix.length, end)) };
}
function sourceFiles(root = ROOT) {
  const sourceDir = path.join(root, 'assets', 'shmetro-source');
  const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, 'source-manifest.json'), 'utf8'));
  const raw = path.join(sourceDir, 'raw');
  const errors = [];
  let upstream = null;
  try { upstream = require('./shmetro-psd').verifyEnvelope(JSON.parse(fs.readFileSync(path.join(sourceDir,'upstream-mtr-3.json'),'utf8'))); }
  catch (error) { errors.push('Independent upstream PSD envelope failed: ' + error.message); }
  if (manifest.schema !== 1 || manifest.fileCount !== 713 || manifest.files.length !== manifest.fileCount) errors.push('Source file inventory must contain 713 actual files');
  if (manifest.jarSha256 !== converter.SOURCE_SHA256 || manifest.jarBytes !== 15033233) errors.push('Source JAR provenance mismatch');
  if (manifest.publishable !== false || manifest.status !== 'local-development-only-unconfirmed-license') errors.push('Unconfirmed source cannot be public-release ready');
  const map = new Map();
  for (const file of manifest.files) {
    const abs = path.resolve(raw, file.path);
    if (!abs.startsWith(path.resolve(raw) + path.sep) || file.path.includes('..')) { errors.push('Unsafe manifest source path: ' + file.path); continue; }
    if (!file.sha256 || !file.author || !file.license || !file.status || !Array.isArray(file.dependencies)) errors.push('Incomplete source attribution/status: ' + file.path);
    const font = /\.(ttf|otf|woff2?)$/i.test(file.path) || /\/fonts?\//i.test(file.path);
    if (font && file.retained) errors.push('Unconfirmed font must not be retained: ' + file.path);
    if (!file.retained) { if (fs.existsSync(abs)) errors.push('Excluded source bytes unexpectedly retained: ' + file.path); continue; }
    if (!fs.existsSync(abs)) { errors.push('Original source file missing: ' + file.path); continue; }
    const bytes = fs.readFileSync(abs);
    if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) errors.push('Original source SHA-256 mismatch: ' + file.path);
    map.set(file.path, bytes);
  }
  const actual = converter.readSource(raw);
  for (const name of actual.keys()) if (!map.has(name)) errors.push('Unmanifested raw source file: ' + name);
  if (!map.size) errors.push('Retained raw source is empty');
  return { manifest, raw, map, errors, upstream };
}
function checkData(root = ROOT) {
  const generated = loadGenerated(path.join(root, 'parts', '33_shmetro_data.js'));
  const source = sourceFiles(root), data = generated.data;
  const errors = source.errors.slice();
  const validation = validateShmetroGeometry(data);
  errors.push(...validation.errors);
  const computedHash = sha256(JSON.stringify(Object.assign({}, data, { generatedHash: null })));
  if (computedHash !== data.generatedHash) errors.push('Generated data payload hash mismatch');
  let regenerated;
  if (!source.errors.length) {
    regenerated = converter.buildData(source.raw);
    if (converter.generatedText(regenerated.data) !== generated.text) errors.push('Retained original bytes do not regenerate the complete output identically');
  }
  if (data.source.jarSha256 !== source.manifest.jarSha256 || data.source.fileCount !== source.manifest.fileCount) errors.push('Generated provenance does not match original inventory');
  if (!source.upstream || !data.psd || !data.psd.source || !data.psd.source.upstream || data.psd.source.upstream.envelopeSha256 !== source.upstream.envelopeSha256 || data.psd.source.upstream.fileCount !== source.upstream.fileCount) errors.push('Generated PSD provenance does not match independent upstream envelope');
  const manifestHash = sha256(JSON.stringify(source.manifest));
  if (data.manifestHash !== manifestHash) errors.push('Full source manifest hash mismatch');
  const receipt = JSON.parse(fs.readFileSync(path.join(root,'assets','shmetro-source','derivation.json'),'utf8'));
  if (receipt.converterSha256 !== sha256(fs.readFileSync(path.join(__dirname,'convert-shmetro.js')))) errors.push('Converter changed without regenerating derived receipt');
  if (receipt.validatorSha256 !== sha256(fs.readFileSync(path.join(__dirname,'shmetro-validation.js')))) errors.push('Validator changed without regenerating derived receipt');
  if (receipt.manifestSha256 !== manifestHash || receipt.generatedTextSha256 !== sha256(generated.text) || receipt.generatedHash !== data.generatedHash) errors.push('Derived output receipt hash mismatch');
  const exclusions=Object.fromEntries(Object.entries(data.assets||{}).map(([id,a])=>[id,a.excludedFaces||[]]));
  const adaptations=Object.fromEntries(Object.entries(data.assets||{}).filter(([,a])=>a.sourceBinding||a.faceMaterialOverrides).map(([id,a])=>[id,{sourceBinding:a.sourceBinding||null,faceMaterialOverrides:a.faceMaterialOverrides||[]}]));
  if(JSON.stringify(receipt.budgets)!==JSON.stringify(validation.budgets)||JSON.stringify(receipt.stats)!==JSON.stringify(validation.stats))errors.push('Derived receipt budget/statistics mismatch');
  if(JSON.stringify(receipt.exclusions)!==JSON.stringify(exclusions)||JSON.stringify(receipt.adaptations)!==JSON.stringify(adaptations))errors.push('Derived receipt source face/adaptation diagnostics mismatch');
  const assets = Object.values(data.assets || {});
  if (!assets.length || assets.every(a => ['excluded','fallback'].includes(a.status))) errors.push('No adapted representative assets');
  const warnings = ['Local development only: model/texture/font redistribution permission has not been confirmed; do not publish these resources.'];
  const summary = { ok: errors.length === 0, errors, warnings, sourceFiles: source.manifest.fileCount, retainedFiles: source.map.size, excludedFiles: source.manifest.files.filter(f => !f.retained).length, sourceJarSha256: source.manifest.jarSha256, generatedHash: data.generatedHash, generatedBytes: Buffer.byteLength(generated.text), validation, assets: assets.map(a => ({ id:a.id,sourcePaths:a.sourcePaths,status:a.status,triangles:a.triangles,excludedFaces:(a.excludedFaces||[]).length,mappings:(a.missing||[]).length })) };
  if (errors.length) { const error = new Error('SHMETRO asset check failed: ' + errors.slice(0, 12).join('; ')); error.summary = summary; throw error; }
  return summary;
}
if (require.main === module) { try { console.log(JSON.stringify(checkData(), null, 2)); } catch (e) { console.error(e.stack || e.message); process.exitCode = 1; } }
module.exports = { loadGenerated, sourceFiles, checkData, checkShmetro:checkData, sha256 };

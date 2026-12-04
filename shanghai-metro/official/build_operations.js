/* Turn user-reference times and frozen official rows into numeric game data. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = __dirname;
function sourceManifest() { return JSON.parse(fs.readFileSync(path.join(root, 'operating-tables/source-manifest.json'), 'utf8')); }
function generateOperations() {
  const manifest = sourceManifest();
  const rules = JSON.parse(fs.readFileSync(path.join(root, 'operating-tables/service-rules.json'), 'utf8')).rules;
  const data = {};
  for (const item of manifest.items) {
    let rows = [];
    if (item.lineNo === 'CF') rows = [
      { name: '龙阳路', description: '往浦东1号2号航站楼', first_time: '06:45', last_time: '21:40' },
      { name: '浦东1号2号航站楼', description: '往龙阳路', first_time: '07:02', last_time: '21:42' }
    ];
    else rows = JSON.parse(fs.readFileSync(path.join(root, 'fltime_' + item.lineNo + '.json'), 'utf8'));
    data[item.lineNo] = { name: item.name, vmax: item.vmax, headways: rules[item.lineNo], rows: rows.map(r => {
      let adjust = null;
      if (r.last_time_desc) { try { adjust = JSON.parse(r.last_time_desc).weekday || null; } catch (_) {} }
      return { station: String(r.name).trim(), description: r.description, first: r.first_time, last: r.last_time,
        firstArrival: !!r.firstarrival_time, lastArrival: !!r.lastarrival_time, adjust };
    }) };
  }
  const branch = new Set(['闵行开发区', '文井路', '华宁路', '金平路']);
  const rows5 = data['5'].rows;
  const seconds = s => { const a = s.split(':').map(Number); return a[0] * 3600 + a[1] * 60; };
  const run = rows => rows.slice(1).map((r, i) => { const t = (seconds(r.last) - seconds(rows[i].last) + 86400) % 86400 - 28; if (!(t >= 30 && t <= 600)) throw new Error('Invalid Line5 running time'); return t; });
  const forward = rows5.filter(r => r.description === '往莘庄' && !branch.has(r.station)).reverse();
  const reverse = rows5.filter(r => r.description === '往奉贤新城');
  if (forward.length !== 15 || reverse.length !== 15) throw new Error('Unexpected Line5 main-line station count');
  const runs = { 'full5:std': run(forward), 'full5:main_fx': run(forward), 'full5:std:reverse': run(reverse), 'full5:main_fx:reverse': run(reverse) };
  const ex = rules['16'].special.express;
  const expressRuns = [];
  for (let k = 1; k < ex.stopIndices.length; k++) {
    const count = ex.stopIndices[k] - ex.stopIndices[k - 1];
    const duration = ex.departureOffsets[k] - ex.departureOffsets[k - 1] - (k === ex.stopIndices.length - 1 ? 0 : 26);
    for (let j = 0; j < count; j++) expressRuns.push(Math.floor(duration / count) + (j < duration % count ? 1 : 0));
  }
  runs['full16:express'] = expressRuns;
  return '/* Generated numeric operation windows/headways; no reference images are shipped. */\n'
    + 'const OPERATION_TIMES = ' + JSON.stringify(data) + ';\n'
    + 'const OPERATION_RUN_TIMES = ' + JSON.stringify(runs) + ';\n';
}
function verifyOperationSources() {
  const manifest = sourceManifest();
  if (manifest.items.length !== 21) throw new Error('Expected21 reference sources');
  for (const item of manifest.items) {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'operating-tables', item.file))).digest('hex');
    if (hash !== item.sha256) throw new Error('Reference source mismatch: ' + item.file);
  }
  if (fs.readFileSync(path.join(root, '../parts/13_operations.js'), 'utf8') !== generateOperations()) throw new Error('Operation data drift; run node official/build_operations.js');
  return true;
}
const checkOperations = verifyOperationSources;
if (require.main === module) {
  if (process.argv.includes('--check')) { verifyOperationSources(); console.log('21 numeric operation profiles and reference hashes verified'); }
  else { const text = generateOperations(); fs.writeFileSync(path.join(root, '../parts/13_operations.js'), text); console.log('Generated numeric operation data:', Buffer.byteLength(text), 'bytes'); }
}
module.exports = { generateOperations, verifyOperationSources, checkOperations };

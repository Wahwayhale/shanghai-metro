const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function readStationKit(root = path.resolve(__dirname, '..')) {
  const assetDir = path.join(root, 'assets', 'station-kit');
  const manifest = JSON.parse(fs.readFileSync(path.join(assetDir, 'manifest.json'), 'utf8'));
  const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (manifest.schema !== 1 || manifest.generator !== 'scripts/build-station-kit.py'
    || digest(path.join(root, manifest.generator)) !== manifest.generatorSha256) {
    throw new Error('Blender 生成器已变化，请重新生成 station-kit');
  }
  for (const name of ['station-kit.blend', 'station-kit.glb', 'station-kit.json']) {
    if (digest(path.join(assetDir, name)) !== manifest.sha256[name]) {
      throw new Error('Blender 资产哈希不匹配：' + name);
    }
  }
  const data = JSON.parse(fs.readFileSync(path.join(assetDir, 'station-kit.json'), 'utf8'));
  if (data.schema !== 1 || data.units !== 'metres' || data.axis !== 'Y_UP') throw new Error('车站构件坐标约定错误');
  for (const name of ['column', 'bench_seats', 'bench_frame', 'ceiling_baffle']) {
    if (!data.meshes[name]) throw new Error('缺少必需车站构件：' + name);
  }
  for (const [name, mesh] of Object.entries(data.meshes)) {
    if (!mesh || mesh.triangles > 1600 || mesh.triangles !== manifest.triangles[name]
      || mesh.positions.length !== mesh.triangles * 9 || mesh.normals.length !== mesh.positions.length
      || !mesh.positions.every(Number.isFinite) || !mesh.normals.every(Number.isFinite)) {
      throw new Error('车站构件网格无效或超出预算：' + name);
    }
  }
  return data;
}

if (require.main === module) {
  const data = readStationKit();
  console.log(JSON.stringify(Object.fromEntries(Object.entries(data.meshes).map(([name, mesh]) => [name, mesh.triangles]))));
}
module.exports = { readStationKit };

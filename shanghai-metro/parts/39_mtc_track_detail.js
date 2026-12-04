/* Scene-owned MTC2 sleeper/fastening details. Native LOD selects near detail or
   the existing box sleeper. The renderer updates LOD even while paused. */
function mtcTrackPolicy(quality, mobile) {
  if (quality === 'low') return { distance: 0, chunkLength: 96 };
  return { distance: mobile ? (quality === 'high' ? 64 : 48) : (quality === 'high' ? 144 : 96), chunkLength: 96 };
}
function mtcTrackFirstSample(start, origin = 0.5, step = 1.75) {
  if (![start, origin, step].every(Number.isFinite) || step <= 0) return Infinity;
  return origin + Math.max(0, Math.ceil((start - origin) / step)) * step;
}
function createMtcTrackDetailFactory(three, data, options = {}) {
  const mobile = !!options.mobile;
  const names = mobile ? ['mobileSleeper', 'mobileFasteners'] : ['sleeper', 'fasteners'];
  if (!data || data.schema !== 1 || data.adaptation?.railHalf !== options.railHalf || typeof data.texture !== 'string' || !data.texture.startsWith('data:image/png;base64,')) return null;
  for (const name of names) {
    const m = data.meshes?.[name];
    if (!m || !Array.isArray(m.positions) || m.positions.length === 0 || m.positions.length % 9 || m.normals?.length !== m.positions.length || m.uvs?.length * 3 !== m.positions.length * 2) return null;
    if (![m.positions, m.normals, m.uvs].every(a => a.every(Number.isFinite))) return null;
  }
  let assets = null;
  function getAssets() {
    if (assets) return assets;
    const geometry = name => {
      const raw = data.meshes[name], g = new three.BufferGeometry();
      g.setAttribute('position', new three.Float32BufferAttribute(raw.positions, 3));
      g.setAttribute('normal', new three.Float32BufferAttribute(raw.normals, 3));
      g.setAttribute('uv', new three.Float32BufferAttribute(raw.uvs, 2));
      g.computeBoundingBox(); g.computeBoundingSphere();
      g.userData.mtcTrack = { sourceHash: data.generatedHash, variant: name };
      return g;
    };
    const texture = options.loadTexture ? options.loadTexture(data.texture) : new three.TextureLoader().load(data.texture);
    texture.colorSpace = three.SRGBColorSpace;
    texture.userData.mtcTrack = { sourceHash: data.generatedHash, ownership: 'scene' };
    const sleeperMaterial = new three.MeshStandardMaterial({ map: texture, color: 0xffffff, roughness: 0.9, metalness: 0.03 });
    const fasteningMaterial = new three.MeshStandardMaterial({ map: texture, color: 0xffffff, roughness: 0.62, metalness: 0.55 });
    sleeperMaterial.name = 'mtc-track-concrete'; fasteningMaterial.name = 'mtc-track-fasteners';
    assets = { sleeper: geometry(names[0]), fasteners: geometry(names[1]), sleeperMaterial, fasteningMaterial };
    return assets;
  }
  return {
    chunkLength: 96,
    wrap(baseMesh, center) {
      const a = getAssets(), near = new three.Group(), lod = new three.LOD();
      near.name = 'mtc-track-near'; baseMesh.name = 'mtc-track-far';
      const make = (geometry, material, name) => {
        const mesh = new three.InstancedMesh(geometry, material, baseMesh.count);
        mesh.instanceMatrix.array.set(baseMesh.instanceMatrix.array.subarray(0, baseMesh.count * 16));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.position.copy(center).multiplyScalar(-1);
        mesh.name = name; mesh.frustumCulled = true;
        mesh.computeBoundingSphere(); near.add(mesh);
      };
      make(a.sleeper, a.sleeperMaterial, 'mtc-track-sleeper');
      make(a.fasteners, a.fasteningMaterial, 'mtc-track-fasteners');
      baseMesh.position.copy(center).multiplyScalar(-1);
      lod.name = 'mtc-track-lod'; lod.position.copy(center);
      lod.addLevel(near, 0);
      lod.addLevel(baseMesh, mtcTrackPolicy('medium', mobile).distance, 0.1);
      lod.userData.mtcTrack = {
        schema: 1, mobile, instances: baseMesh.count, sourceHash: data.generatedHash,
        nearTrianglesPerInstance: data.meshes[names[0]].triangles + data.meshes[names[1]].triangles
      };
      lod.update = function(camera) {
        const quality = typeof options.getQuality === 'function' ? options.getQuality() : options.quality;
        this.levels[1].distance = mtcTrackPolicy(quality, mobile).distance;
        three.LOD.prototype.update.call(this, camera);
      };
      return lod;
    }
  };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { mtcTrackPolicy, mtcTrackFirstSample, createMtcTrackDetailFactory };
}

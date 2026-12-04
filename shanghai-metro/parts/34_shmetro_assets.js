/* Shared P1 asset library. No texture/GPU allocation occurs until explicit assembly. */
'use strict';

function createShmetroAssetLibrary(data, three, options = {}) {
  if (!data || data.schema !== 1 || data.units !== 'metres' || data.axis !== 'Y_UP') throw new Error('Invalid SHMETRO data contract');
  const geometries = new Map(), materials = new Map(), textures = new Map();
  const decoded = new Map(), groups = new Map(), pending = new Set(), failures = new Map();
  const surfaceOwners = new WeakMap();
  let decodeCount = 0, generation = 0;
  const own = (value, key) => value && Object.prototype.hasOwnProperty.call(value, key);
  const finite = values => Array.isArray(values) && values.every(Number.isFinite);

  function disposeInstances(group) {
    group.traverse(object => { if (object.isInstancedMesh && object.dispose) object.dispose(); });
  }
  function releaseFaces(record) {
    for (const face of record.faces.values()) {
      face.mesh.removeFromParent(); if (face.mesh.isInstancedMesh && face.mesh.dispose) face.mesh.dispose();
      face.mesh.geometry.dispose(); face.mesh.material.dispose(); face.texture.dispose();
    }
    record.faces.clear();
  }
  function releaseSurfaces(record) {
    for (const swap of record.surfaces || []) {
      if (swap.mesh.geometry === swap.geometry) swap.mesh.geometry = swap.originalGeometry;
      if (swap.mesh.material === swap.material) swap.mesh.material = swap.originalMaterial;
      delete swap.mesh.userData.shmetroSurface; surfaceOwners.delete(swap.mesh);
      swap.geometry.dispose();
    }
    record.surfaces = [];
  }
  function releaseFallback(record) {
    if (record.fallbackNode && typeof record.disposeFallback === 'function') record.disposeFallback(record.fallbackNode);
    record.fallbackNode = null;
  }
  function fallback(record, reason) {
    if (record.group.userData.shmetro.status === 'fallback') return;
    // Mark the transition before callbacks/disposal so sync and async failures agree.
    record.group.userData.shmetro.status = 'fallback';
    record.group.userData.shmetro.fallbackReason = reason;
    record.instances = 0;
    releaseFaces(record); releaseSurfaces(record); releaseFallback(record); disposeInstances(record.group); record.group.clear();
    if (typeof record.fallback === 'function') {
      try {
        const replacement = record.fallback({ assetId: record.assetId, reason });
        if (replacement && replacement.isObject3D && replacement !== record.group) { record.group.add(replacement); record.fallbackNode = replacement; }
      } catch (error) { record.group.userData.shmetro.fallbackError = error.message || String(error); }
    }
  }
  function failTexture(id, reason) {
    pending.delete(id); failures.set(id, reason);
    for (const record of groups.values()) {
      if (record.group.userData.shmetro.status !== 'assembled') continue;
      const source = own(data.assets, record.assetId) ? data.assets[record.assetId] : null;
      if ((record.textureIds || []).includes(id) || source && Array.isArray(source.batches) && source.batches.some(batch => batch && own(data.materials, batch.material) && data.materials[batch.material].texture === id)) fallback(record, 'texture-load-failed:' + id);
    }
  }
  function getTexture(id) {
    if (textures.has(id)) return textures.get(id);
    if (!own(data.textures, id)) throw new Error('texture-unavailable:' + id);
    const source = data.textures[id];
    if (!source.dataUri || !/^data:image\/(png|jpeg|webp);base64,/.test(source.dataUri)) throw new Error('texture-not-inline:' + id);
    const epoch = generation;
    pending.add(id);
    const onLoad = () => { if (generation === epoch) pending.delete(id); };
    const onError = () => { if (generation === epoch) failTexture(id, 'decode-failed'); };
    let texture;
    try {
      texture = options.loadTexture ? options.loadTexture(source, onLoad, onError) : new three.TextureLoader().load(source.dataUri, onLoad, undefined, onError);
      if (!texture || !texture.isTexture) throw new Error('texture-loader-invalid:' + id);
      texture.name = 'shmetro:' + id;
      texture.colorSpace = three.SRGBColorSpace;
      texture.flipY = true; // Source UV uses V-up; retain the original PNG bytes.
      texture.magFilter = three.NearestFilter;
      texture.minFilter = three.LinearMipmapLinearFilter;
      texture.wrapS = three.ClampToEdgeWrapping; texture.wrapT = three.ClampToEdgeWrapping;
      textures.set(id, texture);
      return texture;
    } catch (error) { pending.delete(id); throw error; }
  }
  function getMaterial(id) {
    if (materials.has(id)) return materials.get(id);
    if (!own(data.materials, id)) throw new Error('material-unavailable:' + id);
    const source = data.materials[id];
    if (source.texture && failures.has(source.texture)) throw new Error('texture-load-failed:' + source.texture);
    const config = {
      color: Array.isArray(source.color) ? new three.Color().setRGB(...source.color) : source.color == null ? 0xffffff : source.color,
      roughness: source.roughness == null ? .8 : source.roughness,
      metalness: source.metalness == null ? 0 : source.metalness,
      transparent: !!source.transparent, opacity: source.opacity == null ? 1 : source.opacity,
      alphaTest: source.alphaTest || 0,
      side: source.side === 'double' ? three.DoubleSide : source.side === 'back' ? three.BackSide : three.FrontSide
    };
    if (source.texture) config.map = getTexture(source.texture);
    if (source.emissive) config.emissive = Array.isArray(source.emissive) ? new three.Color().setRGB(...source.emissive) : source.emissive;
    const material = source.unlit === true
      ? new three.MeshBasicMaterial({ color: config.color, map: config.map, transparent: config.transparent, opacity: config.opacity, alphaTest: config.alphaTest, side: config.side, toneMapped: false })
      : new three.MeshStandardMaterial(config);
    material.name = 'shmetro:' + id;
    materials.set(id, material); return material;
  }
  function validateAsset(id) {
    const source = own(data.assets, id) && data.assets[id];
    if (!source || ['excluded', 'fallback'].includes(source.status) || !Array.isArray(source.batches) || !source.batches.length) throw new Error('asset-unavailable:' + id);
    for (const batch of source.batches) {
      if (!finite(batch.positions) || !batch.positions.length || batch.positions.length % 3 || !finite(batch.normals) || batch.normals.length !== batch.positions.length || !finite(batch.uvs) || batch.uvs.length * 3 !== batch.positions.length * 2) throw new Error('invalid-geometry:' + id);
      if (batch.indices ? !Array.isArray(batch.indices) || !batch.indices.length || batch.indices.length % 3 || !batch.indices.every(i => Number.isInteger(i) && i >= 0 && i < batch.positions.length / 3) : batch.positions.length % 9) throw new Error('invalid-indices:' + id);
      if (!own(data.materials, batch.material)) throw new Error('material-unavailable:' + batch.material);
      const textureId = data.materials[batch.material].texture;
      if (textureId && !own(data.textures, textureId)) throw new Error('texture-unavailable:' + textureId);
      if (textureId && failures.has(textureId)) throw new Error('texture-load-failed:' + textureId);
    }
    return source;
  }
  function getAsset(id) {
    // Recheck async texture failure even when geometry was decoded earlier.
    const source = validateAsset(id);
    if (decoded.has(id)) return decoded.get(id);
    const batches = [];
    try {
      for (let i = 0; i < source.batches.length; i++) {
        const batch = source.batches[i], key = id + ':' + i;
        let geometry = geometries.get(key);
        if (!geometry) {
          geometry = new three.BufferGeometry();
          geometry.setAttribute('position', new three.Float32BufferAttribute(batch.positions, 3));
          geometry.setAttribute('normal', new three.Float32BufferAttribute(batch.normals, 3));
          geometry.setAttribute('uv', new three.Float32BufferAttribute(batch.uvs, 2));
          if (batch.indices) geometry.setIndex(batch.indices);
          geometry.computeBoundingBox(); geometry.computeBoundingSphere();
          geometry.name = 'shmetro:' + key; geometries.set(key, geometry);
        }
        batches.push({ geometry, material: getMaterial(batch.material), materialId: batch.material });
      }
    } catch (error) {
      for (let i = 0; i < source.batches.length; i++) { const key = id + ':' + i, geometry = geometries.get(key); if (geometry) { geometry.dispose(); geometries.delete(key); } }
      throw error;
    }
    decoded.set(id, batches); decodeCount++; return batches;
  }
  function placementMatrix(placement) {
    if (!placement || typeof placement !== 'object') throw new Error('invalid-placement');
    if (placement.matrix) {
      if (!finite(placement.matrix) || placement.matrix.length !== 16) throw new Error('invalid-placement-matrix');
      const matrix = new three.Matrix4().fromArray(placement.matrix);
      if (!(matrix.determinant() > 0) || [3, 7, 11].some(i => Math.abs(placement.matrix[i]) > 1e-9) || Math.abs(placement.matrix[15] - 1) > 1e-9) throw new Error('invalid-placement-matrix');
      return matrix;
    }
    const position = ['x', 'y', 'z'].map(key => placement[key] == null ? 0 : placement[key]);
    const rotation = ['rotationX', 'rotationY', 'rotationZ'].map(key => placement[key] == null ? 0 : placement[key]);
    const scale = ['scaleX', 'scaleY', 'scaleZ'].map(key => placement[key] == null ? 1 : placement[key]);
    if (![...position, ...rotation, ...scale].every(Number.isFinite) || scale.some(v => v <= 0)) throw new Error('invalid-placement');
    return new three.Matrix4().compose(new three.Vector3(...position), new three.Quaternion().setFromEuler(new three.Euler(...rotation)), new three.Vector3(...scale));
  }
  function assemble(assetId, placements = [{}], opts = {}) {
    const group = new three.Group(); group.name = 'shmetro-assembly:' + assetId;
    group.userData.shmetro = { assetId, status: 'assembled', fallbackReason: null };
    const record = { group, assetId, fallback: opts.fallback, disposeFallback: opts.disposeFallback || options.disposeFallback, fallbackNode: null, faces: new Map(), surfaces: [], instances: 0 };
    groups.set(group, record);
    try {
      if (opts.enabled === false) throw new Error('category-disabled');
      if (!Array.isArray(placements) || !placements.length) throw new Error('invalid-placement');
      const matrices = placements.map(placementMatrix);
      const batches = getAsset(assetId);
      if (group.userData.shmetro.status === 'fallback') return group;
      for (const batch of batches) {
        const mesh = new three.InstancedMesh(batch.geometry, batch.material, matrices.length);
        matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
        mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = !!opts.castShadow; mesh.receiveShadow = opts.receiveShadow !== false;
        mesh.name = group.name + ':' + batch.materialId; mesh.userData.shmetroAssetId = assetId; mesh.userData.noMerge = true;
        mesh.computeBoundingSphere(); group.add(mesh);
      }
      record.instances = matrices.length;
    } catch (error) { fallback(record, error.message || String(error)); }
    return group;
  }
  function setDynamicFace(group, key, canvas, opts = {}) {
    const record = groups.get(group);
    if (!record || group.userData.shmetro.status !== 'assembled') throw new Error('assembly-not-active');
    if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) throw new Error('invalid-dynamic-canvas');
    const existing = record.faces.get(key);
    if (existing) {
      if (opts.contentKey == null || existing.contentKey !== opts.contentKey || existing.texture.image !== canvas) {
        existing.texture.image = canvas; existing.texture.needsUpdate = true; existing.contentKey = opts.contentKey;
      }
      return existing.mesh;
    }
    const width = opts.width == null ? 1 : opts.width, height = opts.height == null ? 1 : opts.height;
    if (![width, height].every(v => Number.isFinite(v) && v > 0)) throw new Error('invalid-dynamic-size');
    const matrix = placementMatrix(opts);
    const placements = opts.placements;
    const matrices = Array.isArray(placements) && placements.length ? placements.map(placementMatrix) : null;
    const texture = new three.CanvasTexture(canvas); texture.colorSpace = three.SRGBColorSpace;
    const faceConfig = { map: texture, color: opts.color == null ? 0xffffff : opts.color, transparent: true, side: opts.side == null ? three.DoubleSide : opts.side, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 };
    const material = opts.lit ? new three.MeshStandardMaterial({ ...faceConfig, roughness: .8, metalness: 0 }) : new three.MeshBasicMaterial(faceConfig);
    const geometry = new three.PlaneGeometry(width, height);
    let mesh;
    if (matrices) {
      mesh = new three.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((value, index) => mesh.setMatrixAt(index, value));
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    } else { mesh = new three.Mesh(geometry, material); mesh.applyMatrix4(matrix); }
    mesh.name = 'shmetro-dynamic:' + key; mesh.userData.noMerge = true;
    mesh.userData.shmetroDynamic = { kind: key, contentKey: opts.contentKey || null }; group.add(mesh);
    record.faces.set(key, { mesh, texture, contentKey: opts.contentKey }); return mesh;
  }
  function release(group) {
    const record = groups.get(group);
    if (!record) return { released: false };
    releaseFaces(record); releaseSurfaces(record); releaseFallback(record); disposeInstances(group); group.clear(); group.removeFromParent(); groups.delete(group);
    group.userData.shmetro.status = 'released';
    return { released: true };
  }
  function releaseUnder(target) {
    if (!target || !target.traverse) return 0;
    const owned = []; target.traverse(object => { if (groups.has(object)) owned.push(object); });
    owned.forEach(release); return owned.length;
  }
  function applySurface(surfaceId, entries, opts = {}) {
    const group = new three.Group(); group.name = 'shmetro-surface:' + surfaceId;
    const surface = own(data.surfaces, surfaceId) ? data.surfaces[surfaceId] : null;
    const assetId = opts.assetId || surface && surface.assetId;
    group.userData.shmetro = { assetId, surfaceId, status: 'assembled', fallbackReason: null };
    const record = { group, assetId, faces: new Map(), surfaces: [], instances: 0, textureIds: [], fallback: opts.fallback };
    groups.set(group, record);
    try {
      if (opts.enabled === false) throw new Error('category-disabled');
      if (!surface || !assetId || surface.assetId !== assetId) throw new Error('surface-unavailable:' + surfaceId);
      validateAsset(assetId);
      const tile = surface.tileSizeMetres;
      if (!finite(tile) || tile.length !== 2 || tile.some(n => n <= 0) || surface.repeat !== true) throw new Error('surface-scale-unavailable:' + surfaceId);
      if (!Array.isArray(entries) || !entries.length) throw new Error('no-applicable-surfaces');
      const base = getMaterial(surface.materialId);
      if (group.userData.shmetro.status !== 'assembled') return group;
      if (!base.map) throw new Error('surface-texture-unavailable:' + surfaceId);
      if (base.map.wrapS !== three.RepeatWrapping || base.map.wrapT !== three.RepeatWrapping) {
        base.map.wrapS = three.RepeatWrapping; base.map.wrapT = three.RepeatWrapping; base.map.needsUpdate = true;
      }
      record.textureIds = [surface.textureId || data.materials[surface.materialId].texture];
      for (const entry of entries) {
        const mesh = entry.mesh, size = entry.size;
        if (!mesh || !mesh.isMesh || !finite(size) || size.length !== 3 || size.some(n => n <= 0)) throw new Error('invalid-surface-placement');
        const originalMaterial = mesh.material, originalGeometry = mesh.geometry;
        const tint = originalMaterial.color ? originalMaterial.color.getHexString() : 'ffffff';
        const key = 'surface:' + surface.materialId + ':' + tint;
        let material = materials.get(key);
        if (!material) {
          material = base.clone(); material.color.multiply(new three.Color('#' + tint));
          material.name = 'shmetro:' + surface.materialId;
          material.userData.shmetroSurface = { surfaceId, sourceAssetId: assetId, materialId: surface.materialId, tileMeters: tile.slice() };
          materials.set(key, material);
        }
        const geometry = originalGeometry.clone(), pos = geometry.attributes.position, normal = geometry.attributes.normal;
        const projection = new three.Matrix4().compose(mesh.position, mesh.quaternion, new three.Vector3(...size));
        if (opts.root && mesh.parent) {
          opts.root.updateWorldMatrix(true, false); mesh.parent.updateWorldMatrix(true, false);
          projection.premultiply(new three.Matrix4().copy(opts.root.matrixWorld).invert().multiply(mesh.parent.matrixWorld));
        }
        const normalMatrix = new three.Matrix3().getNormalMatrix(projection);
        const point = new three.Vector3(), direction = new three.Vector3();
        const uvs = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).applyMatrix4(projection);
          if (normal) direction.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix); else direction.set(0, 0, 1);
          const nx = Math.abs(direction.x), ny = Math.abs(direction.y), nz = Math.abs(direction.z);
          uvs[i * 2] = (nx > ny && nx > nz ? point.z : point.x) / tile[0];
          uvs[i * 2 + 1] = (ny > nx && ny > nz ? point.z : point.y) / tile[1];
        }
        geometry.setAttribute('uv', new three.Float32BufferAttribute(uvs, 2));
        const swap = { mesh, originalMaterial, originalGeometry, geometry, material };
        record.surfaces.push(swap); surfaceOwners.set(mesh, { record, swap });
        mesh.geometry = geometry; mesh.material = material;
        mesh.userData.shmetroSurface = material.userData.shmetroSurface;
      }
    } catch (error) { fallback(record, error.message || String(error)); }
    return group;
  }
  function surfaceOriginal(mesh) { const owner = surfaceOwners.get(mesh); return owner && owner.swap.originalGeometry; }
  function rebindSurfaceMeshes(items, mesh, originalGeometry) {
    const owners = items.map(item => surfaceOwners.get(item)).filter(Boolean);
    if (!owners.length || owners.length !== items.length || owners.some(owner => owner.record !== owners[0].record)) return false;
    const record = owners[0].record, removed = new Set(owners.map(owner => owner.swap));
    record.surfaces = record.surfaces.filter(swap => !removed.has(swap));
    for (const owner of owners) { owner.swap.geometry.dispose(); surfaceOwners.delete(owner.swap.mesh); }
    const swap = { mesh, originalMaterial: owners[0].swap.originalMaterial, originalGeometry, geometry: mesh.geometry, material: mesh.material };
    record.surfaces.push(swap); surfaceOwners.set(mesh, { record, swap });
    mesh.userData.shmetroSurface = mesh.material.userData.shmetroSurface;
    return true;
  }
  function clearCache() {
    if (groups.size) return { cleared: false, reason: 'active-assemblies', activeGroups: groups.size };
    generation++;
    for (const value of geometries.values()) value.dispose();
    for (const value of materials.values()) value.dispose();
    for (const value of textures.values()) value.dispose();
    geometries.clear(); materials.clear(); textures.clear(); decoded.clear(); pending.clear(); failures.clear();
    return { cleared: true };
  }
  function getStatus() {
    return { decodedAssetIds: [...decoded.keys()].sort(), cache: { geometries: geometries.size, materials: materials.size, textures: textures.size }, activeGroups: groups.size, decodeCount,
      instances: [...groups.values()].reduce((n, record) => n + record.instances, 0),
      dynamicFaces: [...groups.values()].reduce((n, record) => n + record.faces.size, 0), pendingTextures: pending.size,
      errors: [...failures].map(([id, reason]) => ({ id, reason })) };
  }
  return { assemble, release, releaseUnder, clearCache, getStatus, setDynamicFace, applySurface, surfaceOriginal, rebindSurfaceMeshes, sharedResources: () => [geometries, materials, textures] };
}

let shmetroRuntimeLibrary = null;
function shmetroLibrary() {
  if (!shmetroRuntimeLibrary) shmetroRuntimeLibrary = createShmetroAssetLibrary(SHMETRO_DATA, THREE, {
    // Legacy constructors retain their shared MAT/texture ownership conventions.
    disposeFallback: group => disposeSceneResources(group, sharedRenderRoots())
  });
  return shmetroRuntimeLibrary;
}
function shmetroAssemble(assetId, placements, options) { return shmetroLibrary().assemble(assetId, placements, options); }
function shmetroRelease(group) { return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.release(group) : { released: false }; }
function shmetroCacheStatus() {
  return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.getStatus() : { decodedAssetIds: [], cache: { geometries: 0, materials: 0, textures: 0 }, activeGroups: 0, decodeCount: 0, instances: 0, dynamicFaces: 0, pendingTextures: 0, errors: [] };
}
function clearShmetroCache() {
  const result = shmetroRuntimeLibrary ? shmetroRuntimeLibrary.clearCache() : { cleared: true };
  if (result.cleared && typeof clearShmetroP4DisplayImages === 'function' && typeof SHMETRO_DATA !== 'undefined' && SHMETRO_DATA) clearShmetroP4DisplayImages(SHMETRO_DATA);
  return result;
}
function shmetroSharedResources() { return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.sharedResources() : []; }
function releaseShmetroAssemblies(target) { return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.releaseUnder(target) : 0; }
function shmetroSetDynamicFace(group, key, canvas, options) { return shmetroLibrary().setDynamicFace(group, key, canvas, options); }
function shmetroApplySurface(surfaceId, entries, options) { return shmetroLibrary().applySurface(surfaceId, entries, options); }
function shmetroSurfaceOriginal(mesh) { return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.surfaceOriginal(mesh) : null; }
function shmetroRebindSurfaceMeshes(items, mesh, geometry) { return shmetroRuntimeLibrary ? shmetroRuntimeLibrary.rebindSurfaceMeshes(items, mesh, geometry) : false; }

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createShmetroAssetLibrary, shmetroAssemble, shmetroRelease, shmetroCacheStatus, clearShmetroCache, shmetroSharedResources, releaseShmetroAssemblies, shmetroSetDynamicFace, shmetroApplySurface, shmetroSurfaceOriginal, shmetroRebindSurfaceMeshes };
}

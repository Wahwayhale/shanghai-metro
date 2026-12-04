function collectRenderResources(value, resources = new Set(), visited = new Set()) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value)) return resources;
  visited.add(value);
  if (value.isBufferGeometry || value.isTexture) {
    resources.add(value);
    return resources;
  }
  if (value.isMaterial) resources.add(value);
  if (value.isObject3D) {
    value.traverse(object => {
      collectRenderResources(object.geometry, resources, visited);
      collectRenderResources(object.material, resources, visited);
    });
    collectRenderResources(value.environment, resources, visited);
    collectRenderResources(value.background, resources, visited);
    return resources;
  }
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return resources;
  const children = value instanceof Map || value instanceof Set ? value.values() : Object.values(value);
  for (const child of children) collectRenderResources(child, resources, visited);
  return resources;
}

function disposeSceneResources(target, sharedRoots = []) {
  if (!target) return { disposed: 0, retained: 0 };
  if (typeof releaseShmetroP4PlayerDoorLock === 'function') releaseShmetroP4PlayerDoorLock(target);
  if (typeof releaseShmetroAssemblies === 'function') releaseShmetroAssemblies(target);
  const shared = collectRenderResources(sharedRoots);
  const owned = collectRenderResources(target);
  let disposed = 0, retained = 0;
  for (const resource of owned) {
    if (shared.has(resource)) retained++;
    else { resource.dispose(); disposed++; }
  }
  target.traverse(object => {
    if (object.isInstancedMesh && object.dispose) object.dispose();
    if (object.shadow && object.shadow.dispose) object.shadow.dispose();
  });
  target.clear();
  return { disposed, retained };
}

function disposeComposerResources(target, keepRenderPass = false) {
  if (!target) return;
  const removed = target.passes.splice(keepRenderPass ? 1 : 0);
  for (const pass of new Set(removed)) if (pass.dispose) pass.dispose();
  if (!keepRenderPass) target.dispose();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { collectRenderResources, disposeSceneResources, disposeComposerResources };
}

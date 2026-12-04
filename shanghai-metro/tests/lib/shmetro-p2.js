'use strict';

const assert = require('assert/strict');
const Network = require('../../scripts/shmetro-network');

// Data coverage and rendered coverage are different evidence. This planner only
// chooses work; a station is visited after inspectP2Route observes its real scene.
function planP2Coverage(baseline = Network.buildNetworkBaseline()) {
  const expected = baseline.stations.map(st => st.id).sort();
  const remaining = new Set(expected), byCase = new Map();
  for (const row of baseline.matrix) {
    if (row.reverse || row.variantId !== 'std') continue;
    const key = row.routeId + ':' + row.variantId + ':' + row.direction;
    if (!byCase.has(key)) byCase.set(key, { key, routeId: row.routeId, variantId: row.variantId,
      reverse: false, direction: row.direction, rows: [], purpose: ['532-config-and-built-stations'] });
    byCase.get(key).rows.push(row);
  }
  const selected = [];
  while (remaining.size) {
    const candidates = [...byCase.values()].map(item => ({ item, gain: new Set(item.rows.flatMap(r => r.stationIds).filter(id => remaining.has(id))).size }))
      .sort((a, b) => b.gain - a.gain || a.item.key.localeCompare(b.item.key));
    assert(candidates[0] && candidates[0].gain, 'Standard forward routes cannot represent every current line-station');
    const next = candidates[0].item;
    selected.push(next); byCase.delete(next.key);
    next.rows.flatMap(row => row.stationIds).forEach(id => remaining.delete(id));
  }
  const add = (row, reason) => {
    if (!row) throw new Error('Missing representative: ' + reason);
    const key = row.routeId + ':' + row.variantId + ':' + row.direction;
    let item = selected.find(value => value.key === key);
    if (!item) {
      item = { key, routeId: row.routeId, variantId: row.variantId, reverse: row.reverse,
        direction: row.direction, rows: baseline.matrix.filter(r => r.routeId === row.routeId && r.variantId === row.variantId && r.direction === row.direction), purpose: [] };
      selected.push(item);
    }
    if (!item.purpose.includes(reason)) item.purpose.push(reason);
  };
  add(baseline.matrix.find(row => row.routeId === 'l34' && !row.reverse && row.variantId === 'std'), 'shared-3-4');
  add(baseline.matrix.find(row => row.routeId === 'full1' && row.reverse && row.variantId === 'std'), 'reverse-terminal');
  const templates = new Map(baseline.stationTypes.map(t => [t.id, t.templateId]));
  for (const template of [...new Set(templates.values())].sort()) {
    const existing = selected.flatMap(item => item.rows).find(row => row.stationTypeIds.some(id => templates.get(id) === template));
    const rep = baseline.representatives.find(rep => templates.get(rep.stationTypeId) === template);
    add(existing || baseline.matrix.find(row => row.id === rep.matrixId), 'template:' + template);
  }
  for (const name of ['branch-only', 'longest-station-name', 'interchange', 'express-stop', 'loop-closure']) {
    const rep = baseline.representativeCases.find(item => item.id === name);
    if (rep) add(baseline.matrix.find(row => row.id === rep.matrixId), name);
  }
  return { expected, expectedLineNos: baseline.lineGroups.map(l => l.lineNo).sort(),
    templates: [...new Set(templates.values())].sort(), cases: selected,
    p5MatrixEntries: baseline.matrix.length,
    scope: 'P2: all current line-station configurations and actual builds; selected direction/service representatives, not the complete P5 matrix' };
}

async function waitP2Assets(page) {
  await page.waitForFunction(() => window.__sim && window.__sim.shmetro && window.__sim.shmetro.getStatus().pendingTextures === 0, { timeout: 45000 });
  return page.evaluate(() => {
    const status = window.__sim.shmetro.getStatus();
    if (status.errors.length) throw new Error('SHMETRO texture errors: ' + JSON.stringify(status.errors));
    return status;
  });
}

// Self contained: Puppeteer serializes this function without the Node closure.
function inspectP2RouteInPage(input) {
  const S = window.__sim, G = S.G, api = S.shmetro;
  const V = S.camera.position.constructor, M = S.camera.matrix.constructor;
  const checks = [], failures = [], stations = [], visited = [];
  const expect = (ok, label, detail) => { if (ok) checks.push(label); else failures.push({ label, detail: detail == null ? null : detail }); };
  const near = (a, b, eps = 0.0005) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const finite = a => Array.isArray(a) && a.length > 0 && a.every(Number.isFinite);
  const routeStations = S.path.stations;
  const identity = so => api.inspect(so);
  const snapshotContract = so => JSON.stringify({ stopZ: so.stopZ, platHalf: so.platHalf,
    nav: { platformY: so.nav.platformY, areas: so.nav.areas, escalators: so.nav.escalators,
      lift: so.nav.lift && { x: so.nav.lift.x, z: so.nav.lift.z, to: so.nav.lift.to }, tvms: so.nav.tvms, solids: so.nav.solids },
    obstacles: so.obstacles, openings: ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].map(key => so[key] && { x: so[key].x, height: so[key].height, openings: so[key].openings }) });
  const saved = { walk: G.walk, s: G.s, mode: G.mode, paused: G.paused, freeCam: G.freeCam };
  expect(typeof S.walkNearestTvm === 'function', 'walkNearestTvm is public');
  expect(typeof S.walkLevelAt === 'function', 'Native walk-level classifier is public');
  expect(typeof S.walkPlatformSpawnLocal === 'function', 'Native platform walk entry is public');
  expect(S.routeDef.id === input.routeId && G.serviceVariantId === input.variantId && !!G.reverse === !!input.reverse,
    'buildService kept requested stable route/variant/direction', { id: S.routeDef.id, variant: G.serviceVariantId, reverse: G.reverse });
  const realNames = routeStations.filter(st => !st.synthetic).map(st => st.zh);
  for (const row of input.rows) {
    const expectedNames = row.stationIds.map(id => decodeURIComponent(id.slice(id.lastIndexOf(':') + 1)));
    expect(equal(realNames, expectedNames), 'Actual station order: ' + row.id, { actual: realNames, expected: expectedNames });
  }
  function onPlatform(so, p) {
    const ph = so.platHalf;
    if (p.z < -(ph - 1) || p.z > ph - 1) return false;
    if (so.topology === 'side' || so.topology === 'double_island') {
      return Math.abs(p.x) >= so.sidePsdX + .34 && Math.abs(p.x) <= so.outerCx + 1.50;
    }
    return Math.abs(p.x) <= so.platHalfW - .28;
  }
  function clear(so, p, level, floorY) {
    if (level === 'concourse') {
      if (!so.nav.areas.some(a => Math.abs(a.y - floorY) < 1.2 && p.x >= a.xMin && p.x <= a.xMax && p.z >= a.zMin && p.z <= a.zMax)) return false;
    } else if (!onPlatform(so, p)) return false;
    for (const b of (level === 'concourse' ? so.nav.solids : so.obstacles) || []) {
      if (level === 'concourse' && b.y != null && Math.abs(b.y - floorY) > 1.2) continue;
      const r = level === 'concourse' ? .30 : .24;
      if (b.kind === 'circle') { if (Math.hypot(p.x - b.cx, p.z - b.cz) < b.r + r + .005) return false; }
      else if (p.x > b.x0 - r - .005 && p.x < b.x1 + r + .005 && p.z > b.z0 - r - .005 && p.z < b.z1 + r + .005) return false;
    }
    return true;
  }
  function roots(so, level, floorY) {
    const list = [...(so.nav.escalators || []), ...(so.nav.lift ? [so.nav.lift] : [])];
    const candidates = list.map(f => level === 'concourse' ? f.to : f).filter(Boolean);
    if (level !== 'concourse') {
      const index = S.stationObjs.indexOf(so);
      const eye = prepareWalk(index, S.walkPlatformSpawnLocal(routeStations[index], so, S.playerDirection()), 'platform');
      const spawn = { x: eye.x, y: eye.y - 1.7, z: eye.z, source: 'native-walk-entry' };
      const facilities = candidates.filter(p => p.y == null || Math.abs(p.y - floorY) < 1.2);
      return Math.abs(spawn.y - floorY) < 1.2 && clear(so, spawn, level, floorY) ? [...facilities, spawn] : facilities;
    }
    // Classify exactly as the completed native stair ride, then let the real
    // walk clamp choose its actual floor (including overlapping upper areas).
    const index = S.stationObjs.indexOf(so);
    return candidates.filter(p => typeof S.walkLevelAt === 'function' && S.walkLevelAt(so.nav, p) === 'concourse').map(p => {
      const eye = prepareWalk(index, { x: p.x, y: p.y + 1.7, z: p.z }, 'concourse');
      return { x: eye.x, y: eye.y - 1.7, z: eye.z };
    }).filter(p => Math.abs(p.y - floorY) < 1.2);
  }
  // Multi-source flood fill starts at actual native platform entry or vertical
  // transport arrival. Radius offsets retain the existing staircase-lip handling.
  function reachable(so, level, floorY) {
    const step = .30, seed = roots(so, level, floorY), seen = new Map(), queue = [];
    let x0, x1, z0, z1;
    if (level === 'concourse') {
      const areas = so.nav.areas.filter(a => Math.abs(a.y - floorY) < 1.2);
      x0 = Math.min(...areas.map(a => a.xMin)); x1 = Math.max(...areas.map(a => a.xMax));
      z0 = Math.min(...areas.map(a => a.zMin)); z1 = Math.max(...areas.map(a => a.zMax));
    } else { x0 = -so.outerCx - 1.5; x1 = so.outerCx + 1.5; z0 = -so.platHalf + 1; z1 = so.platHalf - 1; }
    const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1;
    if (![nx, nz].every(Number.isFinite) || nx * nz > 180000) return () => null;
    const point = (ix, iz) => ({ x: x0 + ix * step, z: z0 + iz * step });
    const enqueue = (ix, iz, distance) => {
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return;
      const key = iz * nx + ix;
      if (seen.has(key) || !clear(so, point(ix, iz), level, floorY)) return;
      seen.set(key, distance); queue.push([ix, iz]);
    };
    for (const root of seed) {
      if (root.source === 'native-walk-entry') {
        const ix = Math.round((root.x - x0) / step), iz = Math.round((root.z - z0) / step);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          const q = point(ix + dx, iz + dz), distance = Math.hypot(q.x - root.x, q.z - root.z);
          if (distance >= .46) continue;
          const steps = Math.max(1, Math.ceil(distance / .05)); let connected = true;
          for (let n = 0; n <= steps; n++) if (!clear(so, { x: root.x + (q.x - root.x) * n / steps, z: root.z + (q.z - root.z) * n / steps }, level, floorY)) { connected = false; break; }
          if (connected) enqueue(ix + dx, iz + dz, distance);
        }
      } else for (const radius of [0, .45, .9, 1.35, 1.65]) for (let angle = 0; angle < 8; angle++) {
        enqueue(Math.round((root.x + Math.cos(angle * Math.PI / 4) * radius - x0) / step),
          Math.round((root.z + Math.sin(angle * Math.PI / 4) * radius - z0) / step), radius);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const [ix, iz] = queue[head], distance = seen.get(iz * nx + ix) + step;
      enqueue(ix + 1, iz, distance); enqueue(ix - 1, iz, distance); enqueue(ix, iz + 1, distance); enqueue(ix, iz - 1, distance);
    }
    return p => {
      const ix = Math.round((p.x - x0) / step), iz = Math.round((p.z - z0) / step);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const q = point(ix + dx, iz + dz), d = seen.get((iz + dz) * nx + ix + dx);
        const distance = Math.hypot(q.x - p.x, q.z - p.z);
        if (d != null && distance < .46) {
          const steps = Math.max(1, Math.ceil(distance / .05)); let connected = true;
          for (let step = 1; step <= steps; step++) if (!clear(so, { x: q.x + (p.x - q.x) * step / steps, z: q.z + (p.z - q.z) * step / steps }, level, floorY)) { connected = false; break; }
          if (connected) return d + distance;
        }
      }
      return null;
    };
  }
  function prepareWalk(index, p, level) {
    const st = routeStations[index], f = st.frame;
    G.walk = { active: true, station: index, direction: S.playerDirection(),
      pos: f.pos.clone().addScaledVector(f.right, p.x).addScaledVector(f.up, p.y).addScaledVector(f.tan, p.z),
      yaw: 0, pitch: 0, tip: false, tpHidden: false, awayTimer: 0, inTrain: null, level, ride: null, prompt: null, nearDoor: null };
    G.s = S.playerStopPos(st); G.mode = 'driving'; G.paused = true; G.freeCam = null;
    S.clampWalk();
    const rel = G.walk.pos.clone().sub(f.pos);
    return { x: rel.dot(f.right), y: rel.dot(f.up), z: rel.dot(f.tan) };
  }
  try {
    for (let index = 0; index < routeStations.length; index++) {
      const st = routeStations[index], so = S.stationObjs[index];
      if (st.synthetic) { expect(!so, 'Synthetic closure has no duplicate scene'); continue; }
      const label = input.routeId + '/' + index + '/' + st.zh;
      if (!so || !so.group || !so.nav) { expect(false, label + ': actual station scene exists'); continue; }
      const beforeContract = snapshotContract(so), p2 = identity(so), profile = p2.profile || {}, id = p2.identity || profile.identity || profile;
      const entry = { index, station: st.zh, template: so.template, stationKeys: [], passed: false, tvms: [], sourceAssetId: p2.tvm && p2.tvm.sourceAssetId };
      const beforeFailures = failures.length;
      expect(so.shmetro === so.group.userData.shmetro && so.shmetro.schema === 2, label + ': station and group own the same structured record');
      expect(p2.schema === 2 && p2.phase === 'P2' && profile.phase === 'P2', label + ': valid P2 profile', p2);
      const actualNos = id.lineNos || profile.lineNos || [];
      expect(input.rows.every(row => actualNos.includes(row.lineNo)), label + ': separate service-line identities', actualNos);
      for (const row of input.rows) {
        const stationId = row.stationIds[index];
        if (stationId) { visited.push(stationId); entry.stationKeys.push(stationId); }
      }
      expect(near(so.stopZ, S.path.platHalf || S.train.spec.platHalf) && near(so.stopZ, so.platHalf), label + ': stopZ stays at existing platform half');
      const spec = S.train.spec, l = S.line;
      // RTM keeps source-authored door centers; use that declarative profile as the independent oracle,
      // rather than inferring door count from the shared car-length family.
      const rtmDoorSpec = S.train._rtmProfile;
      const offsets = rtmDoorSpec ? rtmDoorSpec.doors.slice() : spec.apm ? [-3.1, 3.1] : spec.carLen <= 19.6 ? [-6.5, -2.2, 2.2, 6.5]
        : l.model === 'L16' ? [-8.125, 0, 8.125] : l.model === 'CRH3A' ? [-8.08, 0, 8.08]
          : spec.carLen >= 24.2 ? [-6.8, 6.8] : l.model === 'L11' ? [-9.3, -4.65, 0, 4.65, 9.3]
            : l.doors === 5 ? [-9.5, -4.75, 0, 4.75, 9.5] : l.doors === 3 ? [-7.6, 0, 7.6] : [-7.6, -2.6, 2.6, 7.6];
      const openings = [];
      for (let car = 0; car < spec.cars; car++) for (const off of offsets) openings.push(so.platHalf - spec.carLen / 2 - car * spec.pitch + off);
      for (const key of ['psdL', 'psdR', 'psdLOuter', 'psdROuter']) if (so[key]) {
        const psd = so[key];
        expect(psd.openings.length === openings.length && psd.openings.every((x, i) => near(x, openings[i])), label + ': independent door formula ' + key);
        expect(near(psd.height, !(st.y < -2 && !(st.elevType === 'at_grade' && st.y < -.5)) && st.halfPsd ? 1.48 : 2), label + ': existing door height ' + key);
      }
      expect(so.pis && so.pis.tex && so.pis.c && so.pis.info && so.pis.group, label + ': dynamic PIS retained');
      const expectedDirection = routeStations[index >= routeStations.length - 1 ? index - 1 : index + 1].zh;
      const sign = p2.signage || {};
      expect(sign.status === 'assembled' && sign.count > 0 && Array.isArray(sign.dynamic) && sign.dynamic.length > 0, label + ': actual signage assembled', sign);
      for (const d of sign.dynamic || []) {
        expect(d.station === st.zh && (!st.en || d.stationEn === st.en), label + ': dynamic current station', d);
        expect(d.direction === expectedDirection, label + ': dynamic route direction', { actual: d.direction, expected: expectedDirection });
        expect(Array.isArray(d.lineNos) && actualNos.every(no => d.lineNos.includes(no)), label + ': dynamic shared lines', d.lineNos);
        expect(d.service && d.service.routeId === input.routeId && d.service.variantId === input.variantId && !!d.service.reverse === !!input.reverse, label + ': dynamic service identity', d.service);
      }
      let dynamicMeshes = 0, surfaceMaterials = new Set();
      const uvProjection = { vertices: 0, maxPhaseError: 0 };
      so.group.traverse(o => {
        if (o.name && o.name.startsWith('shmetro-dynamic:')) { dynamicMeshes++; expect(o.userData.noMerge === true, label + ': dynamic face keeps assembly ownership'); }
        if (o.isMesh) for (const mat of Array.isArray(o.material) ? o.material : [o.material]) if (mat) surfaceMaterials.add(mat.name);
      });
      expect(dynamicMeshes > 0, label + ': real dynamic face meshes exist');
      const surfaces = p2.surfaces || {};
      expect(surfaces.status === 'assembled', label + ': surface replacement assembled', surfaces);
      for (const kind of ['wall', 'floor']) {
        const surface = surfaces[kind];
        expect(surface && surface.sourceAssetId && surface.materialId && Array.isArray(surface.meshes) && surface.meshes.length > 0, label + ': applied ' + kind + ' material', surface);
        if (!surface) continue;
        expect(surfaceMaterials.has('shmetro:' + surface.materialId), label + ': real cached ' + kind + ' material is used', [...surfaceMaterials]);
        for (const mesh of surface.meshes || []) expect(finite(mesh.uvRepeat) && mesh.uvRepeat.every(v => v > 0) && finite(mesh.size), label + ': finite world-scaled ' + kind + ' UV', mesh);
        let applied = 0;
        so.group.traverse(o => {
          if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.userData.shmetroSurface || o.material.userData.shmetroSurface.materialId !== surface.materialId) return;
          applied++;
          const uv = o.geometry.getAttribute('uv'), map = o.material.map;
          expect(uv && uv.count === o.geometry.getAttribute('position').count && map && map.wrapS === 1000 && map.wrapT === 1000, label + ': actual repeating ' + kind + ' texture and UV attribute');
          if (uv) {
            let maxU = -Infinity, minU = Infinity, maxV = -Infinity, minV = Infinity;
            for (let u = 0; u < uv.count; u++) { const x = uv.getX(u), y = uv.getY(u); minU = Math.min(minU, x); maxU = Math.max(maxU, x); minV = Math.min(minV, y); maxV = Math.max(maxV, y); }
            expect([minU, maxU, minV, maxV].every(Number.isFinite) && Math.max(maxU - minU, maxV - minV) > 1, label + ': actual world UV repeats instead of stretched 0-1 tile');
            so.group.updateMatrixWorld(true);
            const matrix = new M().copy(so.group.matrixWorld).invert().multiply(o.matrixWorld);
            const normalMatrix = matrix.clone().invert().transpose();
            const positions = o.geometry.getAttribute('position'), normals = o.geometry.getAttribute('normal');
            const tile = o.material.userData.shmetroSurface.tileMeters, point = new V(), normal = new V();
            let maximumError = 0;
            for (let vertex = 0; vertex < positions.count; vertex++) {
              point.fromBufferAttribute(positions, vertex).applyMatrix4(matrix);
              normal.fromBufferAttribute(normals, vertex).transformDirection(normalMatrix);
              const nx = Math.abs(normal.x), ny = Math.abs(normal.y), nz = Math.abs(normal.z);
              const metricU = (nx > ny && nx > nz ? point.z : point.x) / tile[0];
              const metricV = (ny > nx && ny > nz ? point.z : point.y) / tile[1];
              const deltaU = uv.getX(vertex) - metricU, deltaV = uv.getY(vertex) - metricV;
              maximumError = Math.max(maximumError, Math.abs(deltaU - Math.round(deltaU)), Math.abs(deltaV - Math.round(deltaV)));
            }
            uvProjection.vertices += positions.count; uvProjection.maxPhaseError = Math.max(uvProjection.maxPhaseError, maximumError);
            expect(Number.isFinite(maximumError) && maximumError < .002, label + ': actual ' + kind + ' UV phases share the station-local metre origin across split/merged surfaces', { maximumError, vertices: positions.count });
          }
        });
        expect(applied > 0, label + ': actual ' + kind + ' surface meshes remain owned after merging');
      }
      entry.uvProjection = uvProjection;
      expect(p2.budget && p2.budget.target === 8 && p2.budget.addedDrawCalls <= 8, label + ': stated station draw-call budget', p2.budget);
      const tvm = p2.tvm || {}, anchors = so.nav.tvms || [], placements = tvm.placements || [];
      expect(tvm.status === 'assembled' && anchors.length > 0 && tvm.count === anchors.length && placements.length === anchors.length, label + ': every old TVM anchor has real assembly', tvm);
      const meshes = [];
      so.group.traverse(o => { if (o.isInstancedMesh && o.userData.shmetroAssetId === tvm.sourceAssetId) meshes.push(o); });
      expect(meshes.length > 0 && meshes.every(m => m.count === anchors.length), label + ': actual TVM instancing matches anchor count', meshes.map(m => ({ name: m.name, count: m.count })));
      so.group.updateMatrixWorld(true);
      const inv = so.group.matrixWorld.clone().invert(), reachByFloor = new Map();
      for (let i = 0; i < anchors.length; i++) {
        const anchor = anchors[i], placement = placements[i];
        if (!placement) continue;
        const alabel = label + ': TVM ' + i;
        expect(['x', 'y', 'z'].every(k => near(anchor[k], placement[k])) && anchor.level === placement.level && anchor.label === placement.label, alabel + ' retains original nav anchor');
        const c = Math.abs(Math.cos(placement.rotY)), sn = Math.abs(Math.sin(placement.rotY));
        const hx = c * .38 + sn * .24, hz = sn * .38 + c * .24;
        const envelope = { x0: anchor.x - hx, x1: anchor.x + hx, z0: anchor.z - hz, z1: anchor.z + hz };
        expect(placement.envelope && Object.keys(envelope).every(k => near(envelope[k], placement.envelope[k])), alabel + ' retains original rotated collision envelope', placement.envelope);
        expect((anchor.level === 'concourse' ? so.nav.solids : so.obstacles).some(b => b.tag === 'tvm' && Object.keys(envelope).every(k => near(b[k], envelope[k]))), alabel + ' existing collision registered');
        const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        for (const mesh of meshes) {
          const inst = new M(); mesh.getMatrixAt(i, inst);
          const matrix = new M().multiplyMatrices(inv, mesh.matrixWorld).multiply(inst);
          // Source front is independently established from the original TVM texture:
          // -X, not the runtime metadata. Existing project TVM front is +Z.
          const front = new V(-1, 0, 0).transformDirection(matrix);
          expect(front.dot(new V(Math.sin(placement.rotY), 0, Math.cos(placement.rotY))) > .99999, alabel + ' actual source front maps to old +Z front');
          if (placement.matrix) expect(placement.matrix.length === 16 && matrix.elements.every((v, k) => near(v, placement.matrix[k])), alabel + ' actual instance matrix matches inspection');
          const attr = mesh.geometry.getAttribute('position'), p = new V();
          for (let v = 0; v < attr.count; v++) {
            p.fromBufferAttribute(attr, v).applyMatrix4(matrix);
            [p.x, p.y, p.z].forEach((n, axis) => { bounds.min[axis] = Math.min(bounds.min[axis], n); bounds.max[axis] = Math.max(bounds.max[axis], n); });
          }
        }
        expect(bounds.min.every(Number.isFinite) && bounds.min[0] >= envelope.x0 - .001 && bounds.max[0] <= envelope.x1 + .001 && bounds.min[2] >= envelope.z0 - .001 && bounds.max[2] <= envelope.z1 + .001 && near(bounds.min[1], anchor.y, .002) && bounds.max[1] - bounds.min[1] >= 1.5, alabel + ' real vertices fit original collision with ground anchor', bounds);
        const fkey = anchor.level + ':' + anchor.y.toFixed(2);
        if (!reachByFloor.has(fkey)) reachByFloor.set(fkey, reachable(so, anchor.level, anchor.y));
        const getReach = reachByFloor.get(fkey), rootPts = roots(so, anchor.level, anchor.y);
        let standing = null;
        for (const distance of [.85, 1.05, 1.3, 1.6, 1.9, 2.2]) {
          for (const side of [0, -.15, .15, -.30, .30]) {
            const p = { x: anchor.x + Math.sin(placement.rotY) * distance + Math.cos(placement.rotY) * side,
              y: anchor.y + 1.7, z: anchor.z + Math.cos(placement.rotY) * distance - Math.sin(placement.rotY) * side };
            if (!clear(so, p, anchor.level, anchor.y) || rootPts.some(root => root.source !== 'native-walk-entry' && Math.hypot(p.x - root.x, p.z - root.z) < 1.65)) continue;
            const pathDistance = getReach(p);
            if (pathDistance == null) continue;
            const clamped = prepareWalk(index, p, anchor.level);
            if (Math.hypot(clamped.x - p.x, clamped.z - p.z) > .02) continue;
            const nearest = typeof S.walkNearestTvm === 'function' && S.walkNearestTvm(so.nav, clamped, anchor.level === 'concourse' ? 3.2 : 2.8, anchor.level);
            if (nearest !== anchor) continue;
            standing = { ...clamped, level: anchor.level, pathDistance }; break;
          }
          if (standing) break;
        }
        expect(!!standing, alabel + ' has collision-free front standing point connected to native walk entry or vertical transport');
        if (standing && input.exerciseInteractions !== false) {
          S.fare.closeFareModal();
          const handled = S.walkInteractE();
          const opened = !document.getElementById('fareModal').classList.contains('hidden');
          const from = document.getElementById('fareFrom').value;
          expect(handled === true && opened && from === st.zh, alabel + ' public walkInteractE opens current-station fare modal', { handled, opened, from });
          S.fare.closeFareModal();
          entry.tvms.push({ index: i, level: anchor.level, standing, from, opened });
        }
      }
      expect(snapshotContract(so) === beforeContract, label + ': interaction preserves navigation/doors/stopZ');
      entry.passed = failures.length === beforeFailures;
      stations.push(entry);
    }
  } finally {
    if (S.fare) S.fare.closeFareModal();
    Object.assign(G, saved);
  }
  return { routeId: input.routeId, variantId: input.variantId, reverse: input.reverse,
    passed: failures.length === 0, checks: checks.length, failures, stations, visited: [...new Set(visited)].sort(),
    templates: [...new Set(stations.map(st => st.template))].sort(), cache: api.getStatus() };
}

async function inspectP2Route(page, item) {
  await waitP2Assets(page);
  return page.evaluate(inspectP2RouteInPage, item);
}

async function configurationCoverage(page, expected) {
  const result = await page.evaluate(async () => {
    if (typeof window.__METRO_ENSURE_DATA__ === 'function') await window.__METRO_ENSURE_DATA__(['SHMETRO_DATA']);
    const S = window.__sim, api = S.shmetro, entries = new Map(), failures = [];
    const add = (line, list) => {
      const lineNos = line.shared ? String(line.badge).split('/').map(n => n.trim()) : [String(line.lineNo)];
      for (const station of list) for (const no of lineNos) {
        const key = 'station:' + encodeURIComponent(no) + ':' + encodeURIComponent(station.zh);
        const profile = api.resolveP2StationAssets({ line, station, templateId: station.__template || 'unspecified', service: null });
        const assets = profile.assets || {};
        if (profile.phase !== 'P2' || !['signage', 'tvm', 'surfaces'].every(category => assets[category] && assets[category].sourceAssetId && assets[category].status === 'imported')) failures.push({ key, profile });
        entries.set(key, { key, station: station.zh, lineNo: no, status: failures.some(f => f.key === key) ? 'failed' : 'passed' });
      }
    };
    for (const line of S.lines) add(line, line.stations);
    for (const route of S.routes) if (route.stations) add(S.lines[route.line], route.stations);
    return { entries: [...entries.values()].sort((a, b) => a.key.localeCompare(b.key)), failures };
  });
  result.expected = expected.length; result.visited = result.entries.length;
  result.missing = expected.filter(id => !result.entries.some(entry => entry.key === id));
  result.unexpected = result.entries.map(entry => entry.key).filter(id => !expected.includes(id));
  result.passed = !result.failures.length && !result.missing.length && !result.unexpected.length;
  return result;
}

async function prepareRealInteraction(page, stationIndex, anchorIndex) {
  return page.evaluate(({ stationIndex, anchorIndex }) => {
    const S = window.__sim, cache = window.__p2LatestRoute;
    const entry = cache.stations.find(st => st.index === stationIndex), tvm = entry.tvms.find(t => t.index === anchorIndex);
    if (!tvm || !tvm.standing) throw new Error('Validated standing point missing');
    const st = S.path.stations[stationIndex], f = st.frame, p = tvm.standing;
    S.fare.closeFareModal();
    for (const id of ['results', 'menu', 'loading', 'onboard', 'pauseMenu']) { const e = document.getElementById(id); if (e) e.classList.add('hidden'); }
    const hud = document.getElementById('hud'); if (hud) hud.classList.add('on');
    S.G.s = S.playerStopPos(st); S.G.mode = 'driving'; S.G.paused = true; S.G.freeCam = null;
    S.G.walk = { active: true, station: stationIndex, direction: S.playerDirection(),
      pos: f.pos.clone().addScaledVector(f.right, p.x).addScaledVector(f.up, p.y).addScaledVector(f.tan, p.z),
      yaw: 0, pitch: 0, inTrain: null, level: p.level, ride: null, tip: false, tpHidden: false, awayTimer: 0 };
    S.clampWalk(); S.advance(0); S.snapCam();
    const action = document.getElementById('hudAction'), text = document.getElementById('hudActionText');
    return { station: st.zh, prompt: S.G.walk.prompt, touch: S.G.touchMode,
      hudVisible: !!action && action.classList.contains('on'), hudText: text && text.textContent };
  }, { stationIndex, anchorIndex });
}

async function realInteraction(page, routeResult, mobile) {
  await page.evaluate(result => { window.__p2LatestRoute = result; }, routeResult);
  const station = routeResult.stations.find(st => st.tvms.some(tvm => tvm.opened));
  assert(station, 'No previously validated TVM standing point for actual input');
  const tvm = station.tvms.find(t => t.opened), prepared = await prepareRealInteraction(page, station.index, tvm.index);
  assert(prepared.prompt && /售票机/.test(prepared.prompt.text) && prepared.hudVisible && /售票机/.test(prepared.hudText), 'Real input must start with the actual visible TVM HUD prompt');
  if (mobile) {
    assert.equal(prepared.touch, true, 'Mobile interaction requires actual touch mode');
    const rect = await page.$eval('#hudAction', el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height }; });
    assert(rect.width > 0 && rect.height > 0, 'Native touch action must be visible');
    await page.evaluate(() => { window.__sim.G.paused = false; });
    try { await page.touchscreen.tap(rect.x, rect.y); }
    finally { await page.evaluate(() => { window.__sim.G.paused = true; }); }
  } else await page.keyboard.press('KeyE');
  const result = await page.evaluate(() => {
    const open = !document.getElementById('fareModal').classList.contains('hidden'), from = document.getElementById('fareFrom').value;
    window.__sim.fare.closeFareModal(); return { open, from };
  });
  assert.equal(result.open, true, 'Actual input did not open fare modal');
  assert.equal(result.from, prepared.station, 'Actual input used the wrong station');
  return { kind: mobile ? 'native-touchscreen-tap' : 'native-keyboard-E', station: prepared.station, ...result };
}

async function watchPrivateDisposal(page) {
  return page.evaluate(() => {
    const S = window.__sim, resources = new Set(), shared = new Set(), records = [];
    const watch = (resource, name, expected) => {
      if (!resource || resources.has(resource)) return; resources.add(resource);
      const record = { name, expected, count: 0, resource, listener: null };
      record.listener = () => record.count++; resource.addEventListener('dispose', record.listener); records.push(record);
    };
    for (const root of S.shmetro.sharedResources()) if (root instanceof Map) for (const resource of root.values()) shared.add(resource);
    for (const resource of shared) watch(resource, 'shared:' + resource.uuid, 0);
    for (const so of S.stationObjs) if (so) {
      watch(so.pis && so.pis.tex, 'pis:' + so.station.zh, 1);
      so.group.traverse(o => {
        if (o.name === 'shmetro-dynamic-owner') for (const material of o.material || []) {
          watch(material, 'dynamic-source-material:' + so.station.zh, 1);
          for (const texture of [material.map, material.emissiveMap]) if (texture && texture.name.startsWith('shmetro-dynamic:')) watch(texture, 'dynamic-source-texture:' + so.station.zh, 1);
        }
        if (o.isInstancedMesh && (o.userData.shmetroAssetId || o.name.startsWith('shmetro-dynamic:'))) watch(o, 'instance-buffer:' + o.name, 1);
        if (o.isMesh && o.name.startsWith('shmetro-dynamic:')) {
          watch(o.geometry, o.name + ':geometry', 1); watch(o.material, o.name + ':material', 1); watch(o.material.map, o.name + ':texture', 1);
        }
        if (o.isMesh && o.material && o.material.userData.shmetroSurface) watch(o.geometry, 'surface-geometry:' + so.station.zh + ':' + o.uuid, 1);
      });
    }
    window.__p2DisposalWatch = records;
    return { privateResources: records.filter(r => r.expected === 1).length, sharedResources: shared.size };
  });
}
async function collectPrivateDisposal(page) {
  return page.evaluate(() => {
    const records = window.__p2DisposalWatch || [];
    const result = records.map(r => ({ name: r.name, expected: r.expected, count: r.count }));
    for (const r of records) r.resource.removeEventListener('dispose', r.listener);
    delete window.__p2DisposalWatch;
    return { passed: result.length > 0 && result.every(r => r.count === r.expected), records: result };
  });
}

async function renderP2Representative(page, index, kind) {
  return page.evaluate(({ index, kind }) => {
    const S = window.__sim, so = S.stationObjs[index], inspect = S.shmetro.inspect(so), V = S.camera.position.constructor;
    if (!so) throw new Error('Screenshot scene missing');
    const parent = so.group.parent, childIndex = parent ? parent.children.indexOf(so.group) : -1, visible = so.group.visible;
    const stage = new S.scene.constructor(); stage.environment = S.scene.environment;
    S.scene.traverse(o => { if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) {
      const light = o.clone(false); light.visible = true; light.castShadow = false; stage.add(light);
    } });
    stage.add(so.group); so.group.visible = true; so.group.updateMatrixWorld(true);
    const camera = S.camera.clone(), p = inspect.tvm.placements.find(p => p.level === 'platform') || inspect.tvm.placements[0];
    let eye, aim;
    if (kind === 'tvm') {
      eye = new V(p.x + Math.sin(p.rotY) * 2.5 + Math.cos(p.rotY) * .35, p.y + 1.52, p.z + Math.cos(p.rotY) * 2.5 - Math.sin(p.rotY) * .35);
      aim = new V(p.x, p.y + 1.05, p.z);
    } else { eye = new V(so.topology === 'island' ? 2.5 : so.outerCx, 2.76, -34); aim = new V(so.topology === 'island' ? 0 : so.outerCx, 4.1, -27); }
    camera.fov = 60; camera.zoom = 1; camera.filmOffset = 0;
    camera.aspect = S.renderer.domElement.width / S.renderer.domElement.height;
    const cameraContract = { eye: eye.toArray(), aim: aim.toArray(), fov: camera.fov, aspect: camera.aspect,
      stationPosition: so.group.position.toArray(), stationQuaternion: so.group.quaternion.toArray() };
    const lighting = stage.children.filter(o => o.isLight).map(o => ({ type: o.type, intensity: o.intensity,
      color: o.color.getHex(), position: o.position.toArray() }));
    camera.position.copy(so.group.localToWorld(eye)); camera.up.copy(so.station.frame.up);
    camera.lookAt(so.group.localToWorld(aim)); camera.near = .02; camera.far = 1200; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    const drawn = []; const hooks = [];
    so.group.traverse(o => { if (o.isMesh && ((o.userData && o.userData.shmetroAssetId) || o.name.startsWith('shmetro-dynamic:'))) {
      hooks.push([o, o.onBeforeRender]); o.onBeforeRender = function(...args) { drawn.push(this.name); const fn = hooks.find(h => h[0] === this)[1]; if (fn) fn.apply(this, args); };
    } });
    let calls, triangles, pngDataUri;
    try {
      S.renderer.info.reset(); stage.updateMatrixWorld(true); S.renderer.render(stage, camera);
      calls = S.renderer.info.render.calls; triangles = S.renderer.info.render.triangles;
      pngDataUri = S.renderer.domElement.toDataURL('image/png');
    } finally {
      hooks.forEach(([o, fn]) => { o.onBeforeRender = fn; }); so.group.removeFromParent();
      if (parent) { parent.add(so.group); const now = parent.children.indexOf(so.group); parent.children.splice(now, 1); parent.children.splice(childIndex, 0, so.group); }
      so.group.visible = visible; so.group.updateMatrixWorld(true); stage.clear();
    }
    if (kind === 'tvm' && inspect.tvm.status === 'assembled' && !drawn.some(name => name.includes(inspect.tvm.sourceAssetId))) throw new Error('Representative TVM never reached an actual draw');
    return { station: so.station.zh, kind, calls, triangles, pngDataUri, cameraContract, lighting, drawn: [...new Set(drawn)], cache: S.shmetro.getStatus() };
  }, { index, kind });
}

module.exports = { planP2Coverage, waitP2Assets, inspectP2RouteInPage, inspectP2Route,
  configurationCoverage, realInteraction, watchPrivateDisposal, collectPrivateDisposal, renderP2Representative };

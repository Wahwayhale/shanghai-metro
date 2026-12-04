'use strict';

const assert = require('assert/strict');
const vm = require('vm');
const P2 = require('./shmetro-p2');

const CATEGORIES = ['gate', 'security', 'monitor', 'aed'];
const GATE_ASSETS = ['gate_2000_side', 'gate_2010_side', 'gate_2020_side'];

function planP3Coverage() {
  const plan = P2.planP2Coverage();
  assert.equal(plan.expected.length, 532, 'Review changed network coverage explicitly');
  return { ...plan, categories: CATEGORIES.slice(), gateAssets: GATE_ASSETS.slice(),
    scope: 'P3: all 532 configurations and actual station builds; original P2 checks unchanged; selected service/direction representatives, not the complete P5 matrix' };
}

// Consume exactly the already-reviewed P2 collision/BFS/native-spawn helpers.
// A deliberate boundary check fails closed if that source is reorganized.
function p2NavigationSource() {
  const source = P2.inspectP2RouteInPage.toString();
  const start = source.indexOf('  function onPlatform(');
  const end = source.indexOf('\n  try {\n    for (let index', start);
  assert(start >= 0 && end > start, 'Reviewed P2 navigation helper boundaries changed');
  return source.slice(start, end);
}

function inspectP3RouteBody(input) {
  const S = window.__sim, G = S.G, api = S.shmetro.p3, routeStations = S.path.stations;
  const V = S.camera.position.constructor, M = S.camera.matrix.constructor;
  const checks = [], failures = [], stations = [], visited = [];
  const expect = (ok, label, detail) => { if (ok) checks.push(label); else failures.push({ label, detail: detail == null ? null : detail }); };
  const near = (a, b, e = .0005) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
  const finiteBox = b => b && ['min', 'max'].every(k => Array.isArray(b[k]) && b[k].length === 3 && b[k].every(Number.isFinite)) && b.min.every((v, i) => v <= b.max[i]);
  const overlap = (a, b) => [0, 1, 2].every(i => a.max[i] > b.min[i] + .00001 && a.min[i] < b.max[i] - .00001);
  const saved = { walk: G.walk, s: G.s, mode: G.mode, paused: G.paused, freeCam: G.freeCam };
  const wallet = JSON.stringify(S.fare.loadFareWallet()), trip = JSON.stringify(G.fareTrip);
  const transferPanel = document.getElementById('transferPanel'), transferPanelClass = transferPanel && transferPanel.className;
  /* P2_NAVIGATION_HELPERS */
  const frontPoint = (index, so, anchor, level, floorY, getReach, verb) => {
    for (const radius of [.45, .9, 1.35, 1.55]) for (let a = 0; a < 16; a++) {
      const p = { x: anchor.x + Math.cos(a * Math.PI / 8) * radius, y: floorY + 1.7, z: anchor.z + Math.sin(a * Math.PI / 8) * radius };
      if (!clear(so, p, level, floorY)) continue;
      const distance = getReach(p); if (distance == null) continue;
      const actual = prepareWalk(index, p, level);
      if (Math.hypot(actual.x - p.x, actual.z - p.z) > .02) continue;
      if (!G.walk.prompt || !verb.test(G.walk.prompt.text)) continue;
      return { ...actual, distance, prompt: G.walk.prompt.text };
    }
    return null;
  };
  // Transfer corridors lie outside the platform-only P2 grid. Start inside that
  // unchanged grid, then sample the actual native clamp every <=5 cm. Door hits
  // are avoided so this geometric probe cannot initiate a route switch.
  function transferApproach(index, so, door, getReach) {
    const pass = so.trPass, floorY = so.nav.platformY;
    const target = { x: door.x, z: door.z };
    if (door.dir === 'W') target.x += 1.5;
    else if (door.dir === 'E') target.x -= 1.5;
    else if (door.dir === 'S') target.z += 1.4;
    else target.z -= 1.4;
    // Original StationCrowd uses xOff +/- .86 to pass centerline columns.
    const xs = pass.outerPlat ? [pass.xOff, pass.xOff + .86, pass.xOff - .86] : [1.35, -1.35, 2.1, -2.1];
    for (const x of xs) {
      const start = { x, z: so.platHalf - 1.2, y: floorY + 1.7 };
      const distance = getReach(start); if (distance == null) continue;
      let valid = true, samples = 0, last = start;
      for (const end of [{ x, z: target.z }, target]) {
        const n = Math.max(1, Math.ceil(Math.hypot(end.x - last.x, end.z - last.z) / .05));
        for (let j = 0; j <= n; j++) {
          const p = { x: last.x + (end.x - last.x) * j / n, z: last.z + (end.z - last.z) * j / n, y: floorY + 1.7 };
          if (so.obstacles.some(b => b.kind === 'circle' ? Math.hypot(p.x - b.cx, p.z - b.cz) < b.r + .245 : p.x > b.x0 - .245 && p.x < b.x1 + .245 && p.z > b.z0 - .245 && p.z < b.z1 + .245)) { valid = false; break; }
          const actual = prepareWalk(index, p, 'platform'); samples++;
          if (Math.hypot(actual.x - p.x, actual.z - p.z) > .02 || !near(actual.y, floorY + 1.7, .002)) { valid = false; break; }
        }
        if (!valid) break; last = { ...end, y: floorY + 1.7 };
      }
      if (valid && G.walk.nearDoor && G.walk.nearDoor.line === door.line) return { start, target, distance, samples, line: door.line };
    }
    return null;
  }
  try {
    for (let index = 0; index < routeStations.length; index++) {
      const st = routeStations[index], so = S.stationObjs[index];
      if (st.synthetic) continue;
      const label = input.routeId + '/' + index + '/' + st.zh, before = failures.length;
      if (!so || !so.group || !so.nav) { expect(false, label + ': actual station required'); continue; }
      const record = api.inspect(so), placements = record.placements || [];
      const entry = { index, station: st.zh, template: so.template, stationKeys: [], applicable: record.applicable,
        status: record.status, reason: record.reason, placements: [], skipped: record.skipped || [], gateLanes: [], vertical: [], transfers: [], passed: false };
      for (const row of input.rows) if (row.stationIds[index]) { visited.push(row.stationIds[index]); entry.stationKeys.push(row.stationIds[index]); }
      expect(record.schema === 1 && record.phase === 'P3', label + ': independent P3 inspection schema', record);
      expect(typeof record.applicable === 'boolean' && typeof record.status === 'string', label + ': explicit applicability');
      expect(Array.isArray(record.skipped) && record.skipped.every(s => s.reason), label + ': explicit category skip reasons', record.skipped);
      if (!record.applicable) expect(!!record.reason && placements.length === 0, label + ': inapplicable station has no forced devices', record);
      expect(so.crowd && so.crowd.obstacles === so.obstacles, label + ': NPC and player keep the same platform collision source');
      const rootsById = new Map(); so.group.traverse(o => rootsById.set(o.uuid, o));
      so.group.updateMatrixWorld(true); const inv = so.group.matrixWorld.clone().invert();
      const centers = [-5.72, 5.72];
      if (so.topology === 'double_island') centers.push(-(2 * so.outerCx - 5.72), 2 * so.outerCx - 5.72);
      const halfWidth = S.train.spec.carW / 2 + .25;
      const tracks = centers.map(x => ({ min: [x - halfWidth, -.5, -so.platHalf], max: [x + halfWidth, 5.2, so.platHalf] }));
      const seenIds = new Set();
      for (const p of placements) {
        const plabel = label + ': ' + p.category + '/' + p.id;
        expect(p.id && !seenIds.has(p.id), plabel + ': unique placement identity'); seenIds.add(p.id);
        expect(['gate', 'security', 'monitor', 'aed'].includes(p.category), plabel + ': declared facility category');
        expect(p.status === 'assembled' || !!p.reason, plabel + ': fallback reason is explicit', p);
        const root = rootsById.get(p.rootId);
        expect(!!root && root.userData.shmetroP3 && (root.userData.shmetroP3.placementId === p.id || (root.userData.shmetroP3.placementIds || []).includes(p.id)), plabel + ': owned real scene root', p.rootId);
        expect(finiteBox(p.bounds), plabel + ': finite inspected bounds', p.bounds);
        const actual = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        let vertices = 0, sourceMeshes = 0, fallbackMeshes = 0;
        if (root) root.traverse(mesh => {
          if (!mesh.isMesh) return;
          if (mesh.userData.shmetroAssetId === p.assetId) {
            sourceMeshes++;
            const asset = S.shmetro.data.assets[p.assetId];
            const position = mesh.geometry.getAttribute('position');
            expect(asset && asset.batches.some(b => b.positions.length === position.array.length && b.positions.every((v, i) => near(v, position.array[i], .000002))), plabel + ': actual geometry equals an original converted source batch');
          } else fallbackMeshes++;
          const count = mesh.isInstancedMesh ? mesh.count : 1;
          const attr = mesh.geometry.getAttribute('position'), point = new V();
          const indices = mesh.isInstancedMesh ? [p.instanceIndex] : [0];
          expect(!mesh.isInstancedMesh || Number.isInteger(p.instanceIndex) && p.instanceIndex >= 0 && p.instanceIndex < count, plabel + ': actual batch instance index');
          for (const instance of indices) {
            if (instance == null || instance < 0 || instance >= count) continue;
            const matrix = new M().multiplyMatrices(inv, mesh.matrixWorld);
            if (mesh.isInstancedMesh) { const local = new M(); mesh.getMatrixAt(instance, local); matrix.multiply(local); }
            if (p.matrix && mesh.userData.shmetroAssetId === p.assetId) expect(matrix.elements.every((v, i) => near(v, p.matrix[i])), plabel + ': real instance matrix');
            for (let vertex = 0; vertex < attr.count; vertex++) {
              point.fromBufferAttribute(attr, vertex).applyMatrix4(matrix); vertices++;
              [point.x, point.y, point.z].forEach((v, i) => { actual.min[i] = Math.min(actual.min[i], v); actual.max[i] = Math.max(actual.max[i], v); });
            }
          }
        });
        expect(vertices > 0 && finiteBox(actual), plabel + ': real rendered vertices exist', { vertices });
        if (p.status === 'assembled') expect(sourceMeshes > 0 && fallbackMeshes === 0, plabel + ': source model assembled without placeholder replacement');
        else expect(fallbackMeshes > 0, plabel + ': actual fallback geometry exists');
        expect(finiteBox(actual) && !tracks.some(t => overlap(actual, t)), plabel + ': zero three-dimensional track-clearance intrusion', { actual, tracks });
        expect(finiteBox(actual) && so.nav.areas.some(a => actual.min[0] >= a.xMin - .002 && actual.max[0] <= a.xMax + .002 && actual.min[2] >= a.zMin - .002 && actual.max[2] <= a.zMax + .002 && Math.abs(p.anchor.y - a.y) < 1.2), plabel + ': actual geometry fits an existing concourse');
        expect(Array.isArray(p.collisions) && p.collisions.length > 0, plabel + ': every entity has registered collisions');
        const collisions = so.nav.solids.filter(c => c.facilityId === p.id || c.placementId === p.id);
        expect(collisions.length === (p.collisions || []).length && collisions.length > 0, plabel + ': inspection matches live nav.solids');
        for (const c of collisions) expect(Number.isFinite(c.y) && c.x0 <= actual.min[0] + .002 && c.x1 >= actual.max[0] - .002 && c.z0 <= actual.min[2] + .002 && c.z1 >= actual.max[2] - .002, plabel + ': collision encloses actual geometry', { collision: c, actual });
        if (p.status === 'assembled' && finiteBox(p.bounds) && finiteBox(actual)) expect(['min', 'max'].every(k => p.bounds[k].every((v, i) => near(v, actual[k][i], .002))), plabel + ': inspected bounds reflect actual vertices', { inspected: p.bounds, actual });
        entry.placements.push({ id: p.id, category: p.category, assetId: p.assetId, status: p.status, reason: p.reason || null, vertices, sourceMeshes, fallbackMeshes, bounds: actual, collisions: collisions.length });
      }
      expect(record.animations === false && record.gateMode === 'static-open' && record.fareSemantics === 'existing-unchanged', label + ': source side bodies keep static-open and old fare semantics');
      const reachByFloor = new Map();
      const reachAt = (level, floorY) => { const key = level + ':' + floorY.toFixed(2); if (!reachByFloor.has(key)) reachByFloor.set(key, reachable(so, level, floorY)); return reachByFloor.get(key); };
      const bankZs = [...new Set(placements.filter(p => p.category === 'gate').map(p => p.anchor.z))];
      for (const z of bankZs) {
        const bank = placements.filter(p => p.category === 'gate' && p.anchor.z === z).sort((a, b) => a.anchor.x - b.anchor.x);
        expect(bank.length === 6, label + ': original six-cabinet gate bank');
        if (bank.length !== 6) continue;
        const floor = bank[0].collisions[0].y, x = (bank[4].anchor.x + bank[5].anchor.x) / 2;
        let wide = true;
        for (let n = 0; n <= 84; n++) { const p = { x, y: floor + 1.7, z: z - 2.1 + n * .05 }, actual = prepareWalk(index, p, 'concourse'); if (!clear(so, p, 'concourse', floor) || Math.hypot(actual.x - p.x, actual.z - p.z) > .02) { wide = false; break; } }
        const hallReach = reachAt('concourse', floor), endsReachable = [-2.1, 2.1].every(dz => hallReach({ x, z: z + dz }) != null);
        expect(wide && endsReachable, label + ': existing 0.90m wide gate lane admits native player at <=5cm sampling with both ends reachable', { z, x, wide, endsReachable });
        const narrow = [];
        for (let n = 0; n < 4; n++) {
          const nx = (bank[n].anchor.x + bank[n + 1].anchor.x) / 2;
          let laneOk = true;
          for (let j = 0; j <= 24; j++) { const p = { x: nx, y: floor + 1.7, z: z - 1.2 + j * .10 }, actual = prepareWalk(index, p, 'concourse'); if (Math.hypot(actual.x - p.x, actual.z - p.z) > .02) { laneOk = false; break; } }
          narrow.push(laneOk); expect(laneOk, label + ': 0.55m standard gate lane admits native player at <=10cm sampling', { z, nx, laneOk });
        }
        const cabinetsSolid = [];
        for (let k = 0; k < 6; k++) {
          const cx = bank[k].anchor.x, p = { x: cx, y: floor + 1.7, z }, actual = prepareWalk(index, p, 'concourse');
          const solid = Math.hypot(actual.x - cx, actual.z - z) > .05;
          cabinetsSolid.push(solid); expect(solid, label + ': gate cabinet remains solid', { z, cx, actual });
        }
        entry.gateLanes.push({ z, x, wide, endsReachable, narrow, cabinetsSolid });
      }
      const floorY = so.nav.platformY, platformReach = reachAt('platform', floorY);
      const facilities = [...(so.nav.escalators || []), ...(so.nav.lift ? [so.nav.lift] : [])];
      for (let n = 0; n < facilities.length; n++) {
        const f = facilities[n], operation = frontPoint(index, so, f, 'platform', floorY, platformReach, /扶梯|楼梯|电梯/);
        expect(!!operation, label + ': vertical transport ' + n + ' has a reachable native platform operation point', f);
        let arrival = null, returning = null;
        if (f.to && S.walkLevelAt(so.nav, f.to) === 'concourse') {
          arrival = prepareWalk(index, { x: f.to.x, y: f.to.y + 1.7, z: f.to.z }, 'concourse');
          const fy = arrival.y - 1.7;
          expect(clear(so, arrival, 'concourse', fy), label + ': vertical arrival remains collision-free', { f, arrival });
          returning = frontPoint(index, so, f.to, 'concourse', fy, reachAt('concourse', fy), /扶梯|楼梯|电梯/);
          expect(!!returning, label + ': vertical transport ' + n + ' retains a reachable return operation point', { f, arrival });
        }
        entry.vertical.push({ kind: f.kind || 'lift', operation, arrival, returning });
      }
      for (const door of (so.trPass && so.trPass.doors) || []) if (door.routeIdx >= 0) {
        const path = transferApproach(index, so, door, platformReach);
        expect(!!path, label + ': native player/NPC collision route reaches transfer portal ' + door.line, door);
        entry.transfers.push({ line: door.line, path });
      }
      entry.passed = failures.length === before; stations.push(entry);
    }
    expect(JSON.stringify(S.fare.loadFareWallet()) === wallet && JSON.stringify(G.fareTrip) === trip, 'P3 traversal never charges wallet or starts a fare trip');
  } finally { S.fare.closeFareModal(); Object.assign(G, saved); if (transferPanel) transferPanel.className = transferPanelClass; }
  return { passed: failures.length === 0, checks: checks.length, failures, stations, visited: [...new Set(visited)].sort(),
    applicability: { applicable: stations.filter(s => s.applicable).length, skipped: stations.filter(s => !s.applicable).length,
      placements: stations.reduce((n, s) => n + s.placements.length, 0), categorySkips: stations.reduce((n, s) => n + s.skipped.length, 0) } };
}

const inspectP3RouteInPage = vm.runInNewContext('(' + inspectP3RouteBody.toString().replace('/* P2_NAVIGATION_HELPERS */', p2NavigationSource()) + ')');

async function inspectP3Route(page, item) {
  await P2.waitP2Assets(page);
  const before = await fareSnapshot(page);
  const p2 = await P2.inspectP2Route(page, item);
  const p3 = await page.evaluate(inspectP3RouteInPage, item);
  assert.deepEqual(await fareSnapshot(page), before, 'Facility and original TVM probes must not alter ticket state');
  return { ...p3, p2, passed: p2.passed && p3.passed };
}
async function fareSnapshot(page) {
  return page.evaluate(() => { const S = window.__sim; return { wallet: S.fare.loadFareWallet(), trip: S.G.fareTrip == null ? null : S.G.fareTrip }; });
}
async function options(page, value) { return page.evaluate(value => { const a = window.__sim.shmetro.p3; a.setOptions(value); return a.getOptions(); }, value); }
async function configurationCoverage(page, expected) {
  const result = await page.evaluate(async () => {
    if (typeof window.__METRO_ENSURE_DATA__ === 'function') await window.__METRO_ENSURE_DATA__(['SHMETRO_DATA']);
    const S = window.__sim, entries = new Map(), failures = [];
    const add = (line, list) => { for (const station of list) for (const no of line.shared ? String(line.badge).split('/').map(n => n.trim()) : [String(line.lineNo)]) {
      const key = 'station:' + encodeURIComponent(no) + ':' + encodeURIComponent(station.zh);
      const p = S.shmetro.p3.resolve({ line, station, templateId: station.__template || 'unspecified', service: null });
      if (p.phase !== 'P3' || !p.assets || !['gate', 'security', 'monitor', 'aed'].every(k => p.assets[k] && (p.assets[k].sourceAssetId || p.assets[k].fallbackReason))) failures.push({ key, profile: p });
      entries.set(key, { key, station: station.zh, lineNo: no, profile: p });
    } };
    for (const line of S.lines) add(line, line.stations);
    for (const route of S.routes) if (route.stations) add(S.lines[route.line], route.stations);
    return { entries: [...entries.values()].sort((a, b) => a.key.localeCompare(b.key)), failures };
  });
  result.expected = expected.length; result.visited = result.entries.length;
  result.missing = expected.filter(key => !result.entries.some(e => e.key === key));
  result.unexpected = result.entries.map(e => e.key).filter(key => !expected.includes(key));
  result.passed = !result.failures.length && !result.missing.length && !result.unexpected.length;
  return result;
}

// Only P3 collisions may be added. All pre-existing anchors/obstacles/doors,
// transfer portals, P2 ownership and ticket fields remain exact contracts.
async function contracts(page) {
  return page.evaluate(() => window.__sim.stationObjs.filter(Boolean).map(so => ({ station: so.station.zh,
    stopZ: so.stopZ, template: so.template, nav: { areas: so.nav.areas, escalators: so.nav.escalators,
      tvms: so.nav.tvms, solids: so.nav.solids.filter(c => !c.facilityId && !c.placementId),
      lift: so.nav.lift && { x: so.nav.lift.x, z: so.nav.lift.z, to: so.nav.lift.to } }, obstacles: so.obstacles,
    transfer: so.trPass, psd: ['psdL', 'psdR', 'psdLOuter', 'psdROuter'].map(k => so[k] && { x: so[k].x, height: so[k].height, openings: so[k].openings }) })));
}

async function renderP3Representative(page, stationIndex, placementId) {
  return page.evaluate(({ stationIndex, placementId }) => {
    const S = window.__sim, so = S.stationObjs[stationIndex], r = S.shmetro.p3.inspect(so);
    const p = r.placements.find(p => p.id === placementId); if (!p) throw new Error('Actual P3 placement missing');
    const V = S.camera.position.constructor, parent = so.group.parent, at = parent.children.indexOf(so.group), visible = so.group.visible;
    const stage = new S.scene.constructor(); stage.environment = S.scene.environment;
    S.scene.traverse(o => { if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) { const light = o.clone(false); light.visible = true; light.castShadow = false; stage.add(light); } });
    const camera = S.camera.clone(), b = p.bounds, cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const extent = Math.max(...b.max.map((v, i) => v - b.min[i]), .7);
    const front = Array.isArray(p.frontAxis) ? p.frontAxis : [0, 0, 1];
    const eye = new V(cx + front[0] * extent * 2.8 + front[2] * extent * .4, cy + extent * .35, cz + front[2] * extent * 2.8 - front[0] * extent * .4), aim = new V(cx, cy, cz);
    const cameraContract = { eye: eye.toArray(), aim: aim.toArray(), frontAxis: front, stationPosition: so.group.position.toArray(), stationQuaternion: so.group.quaternion.toArray() };
    const hooks = [], drawn = []; const root = so.group.getObjectByProperty('uuid', p.rootId);
    if (!root) throw new Error('P3 ownership root missing');
    root.traverse(o => { if (o.isMesh) { const fn = o.onBeforeRender; hooks.push([o, fn]); o.onBeforeRender = function(...args) { drawn.push(this.name); if (fn) fn.apply(this, args); }; } });
    let pngDataUri, calls, triangles;
    try {
      stage.add(so.group); so.group.visible = true; stage.updateMatrixWorld(true);
      camera.position.copy(so.group.localToWorld(eye)); camera.up.copy(so.station.frame.up); camera.lookAt(so.group.localToWorld(aim));
      camera.fov = 50; camera.aspect = S.renderer.domElement.width / S.renderer.domElement.height; camera.near = .02; camera.far = 1200; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      S.renderer.info.reset(); S.renderer.render(stage, camera); calls = S.renderer.info.render.calls; triangles = S.renderer.info.render.triangles;
      pngDataUri = S.renderer.domElement.toDataURL('image/png');
    } finally {
      for (const [o, fn] of hooks) o.onBeforeRender = fn;
      so.group.removeFromParent(); parent.add(so.group); const now = parent.children.indexOf(so.group); parent.children.splice(now, 1); parent.children.splice(at, 0, so.group);
      so.group.visible = visible; so.group.updateMatrixWorld(true); stage.clear();
    }
    if (!drawn.length || !calls || !triangles) throw new Error('P3 representative did not reach the actual renderer');
    return { stationIndex, station: so.station.zh, placementId, category: p.category, assetId: p.assetId, status: p.status, calls, triangles, drawn: [...new Set(drawn)], cameraContract, pngDataUri };
  }, { stationIndex, placementId });
}

module.exports = { CATEGORIES, GATE_ASSETS, planP3Coverage, p2NavigationSource, inspectP3RouteInPage, inspectP3Route,
  fareSnapshot, options, configurationCoverage, contracts, renderP3Representative };

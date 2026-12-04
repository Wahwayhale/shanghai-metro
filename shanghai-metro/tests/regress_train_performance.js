/* Lossless train hot-path regression. Optional --capture/--compare reports are
   local evidence, never an automatic update of the game's golden JSON files. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { T, launch, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');
const miniapp = process.argv.includes('--miniapp');
function arg(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; }
const capture = arg('--capture'), compare = arg('--compare');
const viewport = miniapp ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const percentile = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.ceil(a.length * p) - 1)];
async function main() {
  const parent = path.join(T.SHOTS, 'ignored'); fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, 'train-performance-' + (miniapp ? 'miniapp-' : 'ordinary-')));
  const report = { passed: false, miniapp, viewport, routes: [], errors: [], limitations: ['Desktop SwiftShader and emulated mobile viewport, no real phone or Heybox GPU', 'CPU timings describe deterministic debug advance calls, not end-to-end FPS'] };
  const before = artifactBaseline(); let browser, server, diagnostics;
  try {
    let url = T.PAGE_URL;
    if (miniapp) { server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(viewport); const page = await browser.newPage();
    if (miniapp) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    await page.evaluateOnNewDocument(() => {
      let seed = 6261130;
      Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => callback.name === 'loop' ? 0 : raf(callback);
    });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim?.renderer, { timeout: 60000 });
    assert.equal(await page.evaluate(() => window.__sim.isMobileGpu), miniapp);
    for (const id of ['full1', 'full3', 'full11', 'full16', 'full1']) {
      console.log('[train-performance] ' + (miniapp ? 'miniapp ' : 'ordinary ') + id);
      const load = await loadRoute(page, id, { quality: 'medium', seed: 6261130 });
      await page.evaluate(() => document.getElementById('menu').classList.add('hidden'));
      await page.waitForFunction(() => {
        const S = window.__sim, errors = [];
        S.scene.traverse(o => { for (const m of [o.material].flat().filter(Boolean)) for (const key of ['map', 'emissiveMap', 'alphaMap']) {
          const image = m[key]?.image; if (image && (image.complete === false || image.width === 0)) errors.push(key);
        } });
        return errors.length === 0 && S.shmetro.getStatus().pendingTextures === 0;
      }, { timeout: 60000 });
      const row = await page.evaluate(({ capture }) => {
        const S = window.__sim, G = S.G;
        G.camMode = 2; G.orbit = { az: -.5, dist: 35, el: .22 }; S.snapTrain(); S.snapCam();
        S.scene.updateMatrixWorld(true); S.camera.updateMatrixWorld(true); S.renderer.render(S.scene, S.camera);
        const content = { quality: G.quality, pixels: S.renderPx, pr: S.renderPR,
          memory: { ...S.renderer.info.memory }, draw: { calls: S.renderer.info.render.calls, triangles: S.renderer.info.render.triangles },
          carPoses: S.train.cars.map(c => [c.group.position.toArray(), c.group.quaternion.toArray(), c.group.matrixWorld.toArray()]) };
        let writes = 0, leaves = 0; const originals = [], poses = [];
        try {
          for (const tr of [S.train, ...S.aiTrains.filter(ai => !ai.dead).map(ai => ai.train)]) {
            for (const side of [-1, 1]) for (const t of [0, .25, .5, .75, 1, .5, 0]) {
              tr.doorSide = side; tr.setDoorT(t);
              poses.push(tr.doorSets.map(set => set.list ? [set.mesh, set.panel, set.glass].filter(Boolean).map(m => Array.from(m.instanceMatrix.array)) : []));
            }
            tr.doorSide = 1; tr.setDoorT(0);
            for (const set of tr.doorSets) if (set.list) for (const mesh of [set.mesh, set.panel, set.glass].filter(Boolean)) {
              leaves += mesh.count; const method = mesh.setMatrixAt;
              originals.push(() => { mesh.setMatrixAt = method; });
              mesh.setMatrixAt = function(...args) { writes++; return method.apply(this, args); };
            }
            for (let i = 0; i < 50; i++) tr.setDoorT(0);
          }
          if (!capture && leaves) { if (writes !== 0) throw new Error('Unchanged doors rewrote ' + writes + ' instance matrices'); }
        } finally { originals.forEach(restore => restore()); }
        G.paused = false; const timings = [];
        for (let i = 0; i < 120; i++) { const start = performance.now(); S.advance(1 / 60); if (i >= 20) timings.push(performance.now() - start); }
        G.paused = true;
        S.scene.updateMatrixWorld(true); S.renderer.render(S.scene, S.camera);
        for (const tr of [S.train, ...S.aiTrains.filter(ai => !ai.dead).map(ai => ai.train)]) for (const car of tr.cars) {
          for (const child of car.group.children) {
            const expected = car.group.matrixWorld.clone().multiply(child.matrix);
            if (!child.matrixWorld.equals(expected)) throw new Error('Stale rendered child world matrix');
          }
        }
        return { content, poses, writes, leaves, timings, state: { s: G.s, v: G.v, clock: G.clock, doors: G.doorT, stop: G.stopState, target: G.targetIdx, ai: S.aiTrains.length } };
      }, { capture: !!capture });
      await page.evaluate(id => window.__metroGlDiagnostics.checkpoint('train-performance:' + id), id);
      const poseHash = hash(JSON.stringify(row.poses)); delete row.poses;
      row.id = id; row.load = load; row.poseHash = poseHash;
      row.cpu = { samples: row.timings.length, median: percentile(row.timings, .5), p95: percentile(row.timings, .95) }; delete row.timings;
      const image = path.join(output, 'scene-' + report.routes.length + '-' + id + '.png');
      await page.screenshot({ path: image }); row.screenshot = image;
      report.routes.push(row);
    }
    if (compare) {
      const reference = JSON.parse(fs.readFileSync(path.resolve(compare), 'utf8'));
      assert.equal(reference.miniapp, miniapp); assert.equal(reference.routes.length, report.routes.length);
      for (let i = 0; i < report.routes.length; i++) {
        const row = report.routes[i], old = reference.routes[i];
        assert.equal(row.id, old.id); assert.equal(row.poseHash, old.poseHash, 'Exact door matrices must stay unchanged');
        assert.deepEqual(row.content, old.content, 'Quality, pixels, geometry, texture, draw calls, triangles and car poses must stay unchanged');
        assert.deepEqual(row.state, old.state, 'Simulation state must stay unchanged');
      }
      report.comparedTo = path.resolve(compare);
    }
    const gl = await diagnostics.snapshot(); report.gl = gl;
    assert.equal(gl.driverErrorCount, 0); assert.equal(gl.errorCount, 0);
    assert.deepEqual(report.errors, []); assert.deepEqual(artifactBaseline(), before, 'Regression must not mutate built artifacts');
    report.passed = true;
  } catch (e) { report.failure = e.stack; process.exitCode = 1; }
  finally {
    if (diagnostics) report.gl = await diagnostics.snapshot();
    if (browser) await browser.close(); if (server) server.close();
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    if (capture) fs.writeFileSync(path.resolve(capture), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, output, failure: report.failure, routes: report.routes.map(r => ({ id: r.id, writes: r.writes, leaves: r.leaves, cpu: r.cpu })) }, null, 2));
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });

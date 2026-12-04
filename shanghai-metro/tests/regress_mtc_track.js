/* Read-only artifact regression: native LOD, real scene poses, renderer cost,
   quality transitions and exact per-resource disposal on repeated route changes. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');
const { MTC_TRACK_DATA } = require('../parts/39_mtc_track_data');
const miniapp = process.argv.includes('--miniapp');
const viewport = miniapp ? { width: 844, height: 475, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };
async function main() {
  const parent = path.join(T.SHOTS, 'ignored'); fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, 'mtc-track-' + (miniapp ? 'miniapp-' : 'ordinary-')));
  const report = { passed: false, complete: false, miniapp, viewport, sourceHash: MTC_TRACK_DATA.generatedHash, checks: [], lifecycle: [], errors: [], failures: [], shots: [], limitations: ['Desktop SwiftShader; actual mobile GPU / Heybox host not tested', 'Timing is synchronized direct scene rendering; excludes postprocessing/UI and is not an FPS promise', 'Public redistribution permission for the user-provided source remains unconfirmed'] };
  const before = artifactBaseline(); let browser, server, diagnostics;
  try {
    let url = T.PAGE_URL;
    if (miniapp) { server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(viewport); const page = await browser.newPage();
    if (miniapp) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('response', r => { if (r.status() >= 400) report.errors.push('HTTP ' + r.status() + ': ' + r.url()); });
    page.on('console', m => { if (m.type() === 'error' || /GL_INVALID_|INVALID_OPERATION|INVALID_FRAMEBUFFER_OPERATION|CONTEXT_LOST_WEBGL/.test(m.text())) report.errors.push(m.text()); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim?.renderer, { timeout: 60000 });
    assert.equal(await page.evaluate(() => window.__sim.isMobileGpu), miniapp, 'The artifact must execute the intended platform branch');
    await page.evaluate(() => {
      window.__mtcWatch = []; window.__mtcInstanceWatch = [];
      window.__mtcLods = () => { const a = []; window.__sim.scene.traverse(o => { if (o.name === 'mtc-track-lod') a.push(o); }); return a; };
      window.__mtcRender = () => { const S = window.__sim; S.scene.updateMatrixWorld(true); S.camera.updateMatrixWorld(true); S.renderer.render(S.scene, S.camera); };
      window.__mtcView = () => {
        const S = window.__sim, V = S.camera.position.constructor, stations = S.path.stations;
        const at = (stations[0].s + stations[1].s) / 2, f = S.path.frameAt(at), target = f.pos.clone().addScaledVector(f.right, -5.72);
        const lods = window.__mtcLods(); if (!lods.length) throw new Error('No MTC track LOD in the built artifact');
        const selected = lods.slice().sort((a, b) => a.position.distanceTo(f.pos) - b.position.distanceTo(f.pos))[0];
        S.camera.fov = 55; S.camera.near = 0.08; S.camera.updateProjectionMatrix();
        S.camera.position.copy(target).addScaledVector(f.up, 1.1).addScaledVector(f.right, -1.3).addScaledVector(f.tan, -5.5);
        S.camera.lookAt(target.clone().addScaledVector(f.up, -0.1).addScaledVector(f.tan, 7));
        window.__mtcSelected = selected; window.__mtcRender();
        return { at, trackY: f.pos.y, camera: S.camera.position.toArray(), lodCenter: selected.getWorldPosition(new V()).toArray(), lods: lods.length };
      };
    });
    for (const [round, route] of ['full1', 'fullCF', 'full1', 'fullCF', 'full1'].entries()) {
      await loadRoute(page, route, { quality: 'medium', seed: 161602 });
      const previous = await page.evaluate(() => {
        const watch = window.__mtcWatch;
        return { resources: watch.length, instances: window.__mtcInstanceWatch.length, notOnce: watch.concat(window.__mtcInstanceWatch).filter(r => r.count !== 1).map(r => ({ kind: r.kind, count: r.count })) };
      });
      if (round) { assert(previous.resources > 0 || route === 'full1'); assert.deepEqual(previous.notOnce, [], 'Each prior scene resource must be disposed once'); }
      const count = await page.evaluate(() => window.__mtcLods().length);
      if (route === 'fullCF') {
        assert.equal(count, 0, 'Maglev must retain its dedicated beam');
        report.lifecycle.push({ round, route, previous, memory: await page.evaluate(() => ({ ...window.__sim.renderer.info.memory })) });
        await page.evaluate(() => { window.__mtcWatch = []; window.__mtcInstanceWatch = []; window.__mtcSelected = null; });
        continue;
      }
      assert(count > 0);
      await page.waitForFunction(() => {
        const lods = window.__mtcLods(); return lods.length > 0 && lods.every(lod => { const map = lod.levels[0].object.children[0].material.map, image = map && map.image; return image && image.width > 0 && image.complete !== false; });
      }, { timeout: 60000 });
      const view = await page.evaluate(() => window.__mtcView());
      if (round === 0) {
        const poses = await page.evaluate(({ mobile, sourceHash }) => {
          const S = window.__sim, lods = window.__mtcLods(), errors = [], M = S.camera.matrix.constructor, V = S.camera.position.constructor;
          let instances = 0, maxVerticalDotError = 0;
          for (const lod of lods) {
            const meta = lod.userData.mtcTrack, near = lod.levels[0].object.children[0], far = lod.levels[1].object;
            if (meta.mobile !== mobile || meta.sourceHash !== sourceHash || meta.nearTrianglesPerInstance !== (mobile ? 84 : 540)) errors.push('metadata');
            if (near.count !== far.count || meta.instances !== far.count) errors.push('instance count');
            instances += far.count;
            for (const i of [0, far.count - 1]) {
              const a = new M(), b = new M(); near.getMatrixAt(i, a); far.getMatrixAt(i, b); a.premultiply(near.matrixWorld); b.premultiply(far.matrixWorld);
              if (a.elements.some((v, k) => !Number.isFinite(v) || Math.abs(v - b.elements[k]) > 1e-4)) errors.push('near/far pose');
              const up = new V().setFromMatrixColumn(a, 1); maxVerticalDotError = Math.max(maxVerticalDotError, Math.abs(up.length() - 1));
            }
            for (const mesh of lod.levels[0].object.children) {
              for (const attribute of ['position', 'normal', 'uv']) if (!Array.from(mesh.geometry.getAttribute(attribute).array).every(Number.isFinite)) errors.push(attribute);
            }
          }
          return { errors, instances, chunks: lods.length, maxVerticalDotError };
        }, { mobile: miniapp, sourceHash: MTC_TRACK_DATA.generatedHash });
        assert.deepEqual(poses.errors, []); assert(poses.instances > 0); assert(poses.maxVerticalDotError < 1e-5);
        report.checks.push({ kind: 'poses-and-source', ...poses, view });
        const transitions = await page.evaluate(() => {
          const S = window.__sim, selected = window.__mtcSelected, result = [];
          for (const quality of ['low', 'medium', 'high', 'low', 'medium']) {
            const button = document.querySelector('#qualGroup [data-v="' + quality + '"]'); if (!button) throw new Error('Missing quality button'); button.click();
            window.__mtcRender();
            result.push({ quality, near: selected.levels[0].object.visible, far: selected.levels[1].object.visible, cutoff: selected.levels[1].distance });
          }
          const original = S.camera.position.clone(); S.camera.position.copy(selected.position).addScalar(1000); window.__mtcRender();
          result.push({ quality: 'distant', near: selected.levels[0].object.visible, far: selected.levels[1].object.visible });
          S.camera.position.copy(original); window.__mtcRender();
          return result;
        });
        for (const state of transitions) { assert.equal(state.near, state.quality !== 'low' && state.quality !== 'distant', JSON.stringify(state)); assert.equal(state.far, !state.near); }
        report.checks.push({ kind: 'live-quality-and-distance', transitions });
        for (const quality of ['low', 'medium']) {
          const capture = await page.evaluate(quality => {
            const S = window.__sim; S.G.quality = quality; window.__mtcRender();
            const gl = S.renderer.getContext(); gl.finish();
            const times = []; for (let i = 0; i < 8; i++) { const t = performance.now(); window.__mtcRender(); gl.finish(); times.push(performance.now() - t); }
            times.sort((a, b) => a - b);
            return { quality, render: { ...S.renderer.info.render }, memory: { ...S.renderer.info.memory }, scenePassMs: { p50: times[3], p95: times[7], samples: times.length }, png: S.renderer.domElement.toDataURL('image/png').split(',')[1] };
          }, quality);
          const file = path.join(output, quality + '.png'); fs.writeFileSync(file, Buffer.from(capture.png, 'base64')); delete capture.png;
          report.shots.push({ quality, file }); report.checks.push({ kind: 'scene-pass-cost', ...capture });
        }
        const costs = report.checks.filter(c => c.kind === 'scene-pass-cost'), extra = costs[1].render.triangles - costs[0].render.triangles;
        assert(extra > 0 && extra < (miniapp ? 60000 : 400000), 'Near geometry must have a bounded actual draw cost: ' + extra);
        report.triangleDelta = extra;
      }
      const watched = await page.evaluate(() => {
        const S = window.__sim; S.G.quality = 'medium'; window.__mtcRender();
        const resources = new Set();
        S.scene.traverse(o => { if (o.geometry?.userData?.mtcTrack) resources.add(o.geometry); const materials = Array.isArray(o.material) ? o.material : [o.material]; for (const m of materials) if (m?.name?.startsWith('mtc-track-')) { resources.add(m); if (m.map) resources.add(m.map); } });
        window.__mtcInstanceWatch = [];
        S.scene.traverse(o => { if (o.isInstancedMesh && o.name.startsWith('mtc-track-')) { const record = { kind: 'instance', count: 0 }; o.addEventListener('dispose', () => record.count++); window.__mtcInstanceWatch.push(record); } });
        window.__mtcWatch = Array.from(resources, resource => { const record = { kind: resource.isTexture ? 'texture' : resource.isMaterial ? 'material' : 'geometry', count: 0 }; resource.addEventListener('dispose', () => record.count++); return record; });
        return { resources: resources.size, memory: { ...S.renderer.info.memory } };
      });
      assert.equal(watched.resources, 5, 'One scene must own 2 geometries, 2 materials and 1 texture');
      report.lifecycle.push({ round, route, previous, view, ...watched });
      console.log(JSON.stringify({ round, route, chunks: count, memory: watched.memory }));
    }
    const warm = report.lifecycle.filter(r => r.route === 'full1').slice(1);
    assert(warm[1].memory.geometries <= warm[0].memory.geometries, 'Warmed geometry count must plateau');
    assert(warm[1].memory.textures <= warm[0].memory.textures, 'Warmed texture count must plateau');
    // One final real route transition proves disposal of the last observed scene.
    await loadRoute(page, 'fullCF', { quality: 'low', seed: 161602 });
    const finalDisposal = await page.evaluate(() => ({ resources: window.__mtcWatch.map(r => ({ ...r })), instances: window.__mtcInstanceWatch.map(r => ({ ...r })) }));
    assert(finalDisposal.resources.length === 5 && finalDisposal.resources.every(r => r.count === 1)); assert(finalDisposal.instances.length > 0 && finalDisposal.instances.every(r => r.count === 1)); report.finalDisposal = finalDisposal;
    await page.evaluate(() => window.__metroGlDiagnostics.checkpoint('mtc:complete'));
    const gl = await diagnostics.snapshot();
    assert.equal(gl.errorCount, 0); assert.equal(gl.driverErrorCount, 0); report.gl = gl;
    assert.deepEqual(report.errors, []);
    assert.deepEqual(artifactBaseline(), before, 'Regression must not alter either released artifact'); report.artifactsUnchanged = true;
    report.complete = true; report.passed = true;
  } catch (error) { report.failures.push(error.stack || error.message); throw error; }
  finally {
    if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve));
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ passed: report.passed, complete: report.complete, miniapp, triangleDelta: report.triangleDelta, errors: report.errors, report: path.join(output, 'report.json') }));
  }
}
main().catch(e => { console.error(e.stack || e.message); process.exitCode = 1; });

'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, loadRoute } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');

const miniapp = process.argv.includes('--miniapp');
const mobile = miniapp || process.argv.includes('--mobile');
const trace = process.argv.includes('--trace-gl');
const viewport = mobile ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 960, height: 540, dpr: 1 };

async function main() {
  const report = { passed: false, miniapp, mobile, trace, stages: [], resizes: [], failures: [], browserErrors: [] };
  const output = path.join(T.SHOTS, 'ignored'); fs.mkdirSync(output, { recursive: true });
  const directory = fs.mkdtempSync(path.join(output, 'webgl-lifecycle-'));
  let browser, server, diagnostics;
  try {
    let url = T.PAGE_URL;
    if (miniapp) {
      server = createServer();
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
      url = 'http://127.0.0.1:' + server.address().port + '/';
    }
    browser = await launch(viewport);
    const page = await browser.newPage();
    if (mobile) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics = await attachGlDiagnostics(page, { trace });
    page.on('pageerror', error => report.browserErrors.push(error.stack || error.message));
    page.on('console', message => {
      if (message.type() === 'error' || /GL_INVALID_|INVALID_OPERATION|INVALID_FRAMEBUFFER_OPERATION|CONTEXT_LOST_WEBGL/.test(message.text())) report.browserErrors.push(message.text());
    });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout: 60000 });
    const check = async label => {
      const result = await page.evaluate(label => {
        const S = window.__sim, D = window.__metroGlDiagnostics;
        D.setStage(label);
        const codes = D.checkpoint(label), snapshot = D.snapshot();
        return { label, codes, totalErrors: snapshot.errorCount, memory: { ...S.renderer.info.memory }, programs: S.renderer.info.programs.length, contextLost: S.renderer.getContext().isContextLost() };
      }, label);
      report.stages.push(result); console.log(JSON.stringify(result));
      assert.deepEqual(result.codes, [], label + ': GL errors');
      assert.equal(result.totalErrors, 0, label + ': cumulative GL errors');
      assert.equal(result.contextLost, false, label + ': context lost');
    };
    await check('menu');
    assert.equal(await page.evaluate(() => window.__sim.isMobileGpu), mobile);
    report.renderer = await page.evaluate(() => {
      const gl = window.__sim.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      return { backend: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), attributes: gl.getContextAttributes() };
    });
    if (/SwiftShader|llvmpipe|softpipe|Software Rasterizer|Microsoft Basic Render Driver/i.test(report.renderer.backend)) {
      assert.equal(report.renderer.attributes.antialias, false, 'Software backend must avoid native MSAA resolve');
    }
    for (const [index, route] of ['full16', 'fullCF', 'full16'].entries()) {
      await loadRoute(page, route, { quality: 'low' });
      await check('route:' + index + ':' + route);
      for (const quality of ['low', 'medium', 'high', 'medium', 'low']) {
        await page.evaluate(async quality => {
          const S = window.__sim, G = S.G, D = window.__metroGlDiagnostics;
          D.setStage('quality:' + quality); G.quality = quality; G.autoDRS = false; G.autoQuality = false;
          S.applyRenderScale(); S.rebuildPostChain();
          for (let frame = 0; frame < 2; frame++) {
            if (S.usePostComposer() && S.composer) S.composer.render(); else S.renderer.render(S.scene, S.camera);
            await new Promise(requestAnimationFrame);
          }
        }, quality);
        await check('route:' + index + ':quality:' + quality);
      }
      const sizes = await page.evaluate(async () => {
        const S = window.__sim, previous = { autoDRS: S.G.autoDRS, renderScale: S.G.renderScale }, sizes = [];
        try {
          S.G.autoDRS = true;
          for (const scale of [0.82, 0.94, 1]) {
            S.G.renderScale = scale; S.applyRenderScale(false);
            const target = S.usePostComposer() && S.composer ? S.composer.readBuffer : null, gl = S.renderer.getContext();
            sizes.push({ scale, width: target ? target.width : gl.drawingBufferWidth, height: target ? target.height : gl.drawingBufferHeight });
            if (S.usePostComposer() && S.composer) S.composer.render(); else S.renderer.render(S.scene, S.camera);
            await new Promise(requestAnimationFrame);
          }
        } finally {
          S.G.autoDRS = previous.autoDRS; S.G.renderScale = previous.renderScale; S.applyRenderScale(false);
        }
        return sizes;
      });
      assert(sizes[0].width < sizes[1].width && sizes[1].width < sizes[2].width, 'DRS must resize the actual drawing target');
      assert(sizes[0].height < sizes[1].height && sizes[1].height < sizes[2].height, 'DRS must resize target height');
      report.resizes.push({ route, sizes });
      await check('route:' + index + ':resize');
    }
    await page.evaluate(async () => {
      const S = window.__sim, D = window.__metroGlDiagnostics;
      // Keep the real P2 stations alive while this separate library cycles cold.
      if (typeof S.shmetro.createLibrary !== 'function') throw new Error('Independent asset-library factory missing');
      const api = S.shmetro.createLibrary();
      const stage = new S.scene.constructor(), camera = S.camera.clone(), V = camera.position.constructor;
      stage.environment = S.scene.environment;
      S.scene.traverse(object => { if (object.isHemisphereLight || object.isAmbientLight || object.isDirectionalLight) { const light = object.clone(false); light.castShadow = false; light.visible = true; stage.add(light); } });
      camera.fov = 42; camera.near = 0.005; camera.far = 100; camera.position.set(3, 2, 4); camera.lookAt(new V(0, 0.5, 0)); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      for (let round = 0; round < 3; round++) {
        D.setStage('asset-lifecycle:' + round);
        for (const id of ['sign_exit', 'tvm_line1']) {
          let group;
          try {
            group = api.assemble(id, [{}], { enabled: true }); stage.add(group);
            const started = performance.now();
            while (api.getStatus().pendingTextures && performance.now() - started < 30000) await new Promise(resolve => setTimeout(resolve, 25));
            if (api.getStatus().pendingTextures || api.getStatus().errors.length || group.userData.shmetro.status !== 'assembled') throw new Error('Asset did not load: ' + id);
            const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 16; canvas.getContext('2d').fillRect(0, 0, 64, 16);
            api.setDynamicFace(group, 'lifecycle', canvas);
            let draws = 0; group.traverse(object => { if (object.isMesh) object.onBeforeRender = () => draws++; });
            stage.updateMatrixWorld(true); S.renderer.render(stage, camera);
            if (!draws) throw new Error('Asset never drew: ' + id);
            const errors = D.checkpoint(id + ':draw:' + round); if (errors.length) throw new Error('Asset GL error: ' + errors);
          } finally { if (group) api.release(group); }
        }
        const result = api.clearCache(); if (!result.cleared || api.getStatus().activeGroups) throw new Error('Asset cache did not clear');
        const errors = D.checkpoint('asset-release:' + round); if (errors.length) throw new Error('Release GL error: ' + errors);
      }
    });
    await check('asset-lifecycle:complete');
    report.screenshot = path.join(directory, 'final.png');
    await page.screenshot({ path: report.screenshot });
  } catch (error) { report.failures.push(error.stack || String(error)); }
  finally {
    if (diagnostics) { try { report.gl = await diagnostics.snapshot(); } catch (error) { report.failures.push(String(error)); } }
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
  report.passed = report.failures.length === 0 && report.browserErrors.length === 0 && !!report.gl && !report.gl.hasErrors && report.stages.length === 23;
  const file = path.join(directory, 'report.json'); fs.writeFileSync(file, JSON.stringify(report, null, 2) + String.fromCharCode(10));
  console.log(JSON.stringify({ passed: report.passed, stages: report.stages.length, failures: report.failures, browserErrors: report.browserErrors, gl: report.gl && report.gl.errors, report: file }));
  if (!report.passed) process.exitCode = 1;
}
main().catch(error => { console.error(error.stack || String(error)); process.exitCode = 1; });

'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, loadRoute, waitForRuntime, artifactBaseline } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');

const miniapp = process.argv.includes('--miniapp');
const viewport = miniapp
  ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true }
  : { width: 1280, height: 720, dpr: 1 };

async function main() {
  const parent = path.join(T.SHOTS, 'ignored');
  fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, 'tunnel-reflection-' + (miniapp ? 'miniapp-' : 'ordinary-')));
  const report = { passed: false, miniapp, viewport, routes: [], envSwap: null, errors: [] };
  const before = artifactBaseline();
  let browser, server, diagnostics;
  try {
    let url = T.PAGE_URL;
    if (miniapp) {
      server = createServer();
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      url = 'http://127.0.0.1:' + server.address().port + '/';
    }
    browser = await launch(viewport);
    const page = await browser.newPage();
    if (miniapp) {
      await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36');
    }
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    await page.evaluateOnNewDocument(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => cb.name === 'loop' ? 0 : raf(cb);
    });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await waitForRuntime(page);

    for (const id of ['full1', 'full10', 'full16']) {
      console.log('[tunnel-reflection] ' + (miniapp ? 'miniapp ' : 'ordinary ') + id);
      await loadRoute(page, id, { quality: 'medium', seed: 6261201 });
      await page.evaluate(() => document.getElementById('menu').classList.add('hidden'));

      const row = await page.evaluate(async id => {
        const S = window.__sim, G = S.G;
        // Find a deep tunnel midpoint >= 120 m away from stations
        let tunnelS = null;
        for (let s = 80; s < S.path.length - 80; s += 20) {
          const y = S.path.frameAt(s).pos.y;
          const nearSt = S.path.stations.some(st => Math.abs(st.s - s) < 130);
          if (y < -4 && !nearSt) { tunnelS = s; break; }
        }
        if (tunnelS == null) {
          for (let s = 80; s < S.path.length - 80; s += 20) {
            if (S.path.frameAt(s).pos.y < -4) { tunnelS = s; break; }
          }
        }
        if (tunnelS == null) throw new Error('No tunnel section found on ' + id);

        G.camMode = 0;
        G.walk = null;
        G.freeCam = null;
        G.paused = false;
        G.s = tunnelS;
        G.v = 22;
        G.lever = 0;
        G.stopState = 'run';
        S.snapTrain();
        S.snapCam();

        const renderOnce = () => {
          if (S.usePostComposer() && S.composer) S.composer.render();
          else S.renderer.render(S.scene, S.camera);
        };
        const gl = S.renderer.getContext();
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const sampleCabStats = () => {
          const pw = Math.min(240, Math.floor(w * 0.45));
          const ph = Math.min(180, Math.floor(h * 0.45));
          const px = Math.floor((w - pw) * 0.5);
          const py = Math.floor(h * 0.25);
          const buf = new Uint8Array(pw * ph * 4);
          gl.readPixels(px, py, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          let sumL = 0, maxL = 0, bright = 0;
          const n = pw * ph;
          for (let i = 0; i < buf.length; i += 4) {
            const lum = 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
            sumL += lum;
            if (lum > maxL) maxL = lum;
            if (lum > 235) bright++;
          }
          return { meanLum: sumL / n, maxLum: maxL, brightRatio: bright / n };
        };

        const lightMinDists = [];
        const relStepDeltas = [];
        const lumSamples = [];
        let prevRel = null;
        let programsStart = null;
        for (let f = 0; f < 24; f++) {
          G.v = 22;
          S.updateGame(1 / 60);
          renderOnce();
          if (programsStart == null) programsStart = S.renderer.info.programs.length;
          const lights = S.tunnelLights;
          if (lights.length !== 2) throw new Error('Expected 2 tunnel lights');
          const camPos = S.camera.position;
          const rel = [];
          let minD = Infinity;
          for (const L of lights) {
            const d = L.position.distanceTo(camPos);
            if (L.intensity > 0 && d < minD) minD = d;
            rel.push(L.position.clone().sub(camPos));
          }
          lightMinDists.push(minD);
          if (prevRel) {
            let maxStep = 0;
            for (let i = 0; i < rel.length; i++) {
              const step = rel[i].distanceTo(prevRel[i]);
              if (step > maxStep) maxStep = step;
            }
            relStepDeltas.push(maxStep);
          }
          prevRel = rel;
          if (f >= 4) lumSamples.push(sampleCabStats());
        }
        const programsEnd = S.renderer.info.programs.length;
        const means = lumSamples.map(x => x.meanLum);
        const lumRange = Math.max(...means) - Math.min(...means);
        const maxBright = Math.max(...lumSamples.map(x => x.brightRatio));
        return {
          id,
          tunnelS,
          lightCount: S.tunnelLights.length,
          minLightDist: Math.min(...lightMinDists),
          maxRelStepDelta: Math.max(...relStepDeltas),
          lumRange,
          meanLumAvg: means.reduce((a, b) => a + b, 0) / means.length,
          maxBrightRatio: maxBright,
          programsStart,
          programsEnd
        };
      }, id);

      assert.equal(row.lightCount, 2);
      assert(row.minLightDist >= 14.0, `${id}: active tunnel light too close to cab (${row.minLightDist} m)`);
      assert(row.maxRelStepDelta < 0.8, `${id}: tunnel light jumped relative to cab (${row.maxRelStepDelta} m)`);
      assert(row.lumRange < 12.0, `${id}: cab luminance flickered across consecutive tunnel frames (range=${row.lumRange})`);
      assert.equal(row.programsStart, row.programsEnd, `${id}: shader programs recompiled during tunnel drive`);

      const shotPath = path.join(output, `cab-tunnel-${id}.png`);
      await page.screenshot({ path: shotPath });
      row.screenshot = shotPath;
      report.routes.push(row);
    }

    // Verify zero-recompilation environment swap on full16 (underground -> elevated -> underground, plus pure env swap at fixed pose)
    report.envSwap = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      let outS = null, inS = null;
      for (let s = 60; s < S.path.length - 60; s += 20) {
        const y = S.path.frameAt(s).pos.y;
        if (y > 3 && outS == null) outS = s;
        if (y < -4 && inS == null) inS = s;
      }
      const renderOnce = () => {
        if (S.usePostComposer() && S.composer) S.composer.render();
        else S.renderer.render(S.scene, S.camera);
      };
      G.camMode = 0; G.paused = false; G.v = 10;
      const envIds = [];
      const progCounts = [];
      for (const s of [inS, outS, inS, outS]) {
        G.s = s;
        S.snapTrain(); S.snapCam();
        S.updateGame(1 / 60);
        renderOnce();
        envIds.push(S.scene.environment ? S.scene.environment.uuid : null);
        progCounts.push(S.renderer.info.programs.length);
      }
      // After both locations' frustum meshes are compiled, repeated swaps must compile zero programs
      const swapProgBefore = S.renderer.info.programs.length;
      for (const s of [inS, outS, inS, outS]) {
        G.s = s;
        S.snapTrain(); S.snapCam();
        S.updateGame(1 / 60);
        renderOnce();
      }
      const swapProgAfter = S.renderer.info.programs.length;
      return { outS, inS, envIds, progCounts, swapProgBefore, swapProgAfter };
    });
    assert(report.envSwap.envIds[0] && report.envSwap.envIds[1]);
    assert.notEqual(report.envSwap.envIds[0], report.envSwap.envIds[1], 'Underground and outdoor must use distinct cached PMREMs');
    assert.equal(report.envSwap.envIds[0], report.envSwap.envIds[2], 'Cached underground PMREM must be reused');
    assert.equal(report.envSwap.envIds[1], report.envSwap.envIds[3], 'Cached outdoor PMREM must be reused');
    assert.equal(report.envSwap.swapProgBefore, report.envSwap.swapProgAfter, 'PMREM env swap must cause zero shader program recompiles');

    const gl = await diagnostics.snapshot();
    report.gl = gl;
    assert.equal(gl.driverErrorCount, 0);
    assert.equal(gl.errorCount, 0);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(artifactBaseline(), before, 'Regression must not mutate built artifacts');
    report.passed = true;
  } catch (e) {
    report.failure = e.stack || String(e);
    process.exitCode = 1;
  } finally {
    if (diagnostics) report.gl = await diagnostics.snapshot();
    if (browser) await browser.close();
    if (server) server.close();
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, output, routes: report.routes, envSwap: report.envSwap, failure: report.failure }, null, 2));
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });

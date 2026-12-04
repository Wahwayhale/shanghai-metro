/* ------------------------------------------------------------------
   楼梯/扶梯顶踏出站厅过渡回归（tests/regress_stair_transition.js）
   验证：
   1. 从站台加速奔跑上梯、踏出梯口、越过井口范围再折返的全程，Scene 内
      SpotLight / PointLight 数量恒定，WebGL 着色器程序数（programs.length）
      零重编译增长（progsAfterWell === progsBeforeWell）；
   2. 梯顶冲刺位移单调顺滑，无梯顶回拽倒退（dz <= 0.001）；
   3. 站厅贴图预热生效后，梯口与站厅过渡帧耗时平稳无卡死尖峰。

   用法：
     node tests/regress_stair_transition.js
     node tests/regress_stair_transition.js --miniapp
   ------------------------------------------------------------------ */
'use strict';
const assert = require('assert/strict');
const { T, launch, loadRoute } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');

const miniapp = process.argv.includes('--miniapp');

async function main() {
  const report = { passed: false, miniapp, routes: [], failures: [], errors: [] };
  let browser, server, diagnostics;
  const check = (cond, msg, detail) => {
    if (!cond) {
      report.failures.push({ msg, detail });
      console.error('[FAIL]', msg, detail ? JSON.stringify(detail) : '');
    }
  };

  try {
    let url = T.PAGE_URL;
    if (miniapp) {
      server = createServer();
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      url = 'http://127.0.0.1:' + server.address().port + '/';
    }
    browser = await launch({ width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });

    await page.evaluateOnNewDocument(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => cb.name === 'loop' ? 0 : raf(cb);
    });

    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout: 60000 });

    for (const id of ['full2', 'full1', 'full3']) {
      console.log(`[stair-transition] ${miniapp ? 'miniapp ' : 'ordinary '}${id}`);
      await loadRoute(page, id, { quality: 'medium', seed: 6261130 });
      await page.evaluate(() => document.getElementById('menu').classList.add('hidden'));
      await page.waitForFunction(() => !window.__sim.shmetro || window.__sim.shmetro.getStatus().pendingTextures === 0, { timeout: 60000 });

      const res = await page.evaluate(() => {
        const S = window.__sim, G = S.G;
        G.paused = false;
        document.getElementById('tWalk')?.click();
        S.advance(0.05);

        const st = S.path.stations[G.walk.station];
        const f = st.frame;
        const setLocal = (lx, ly, lz) => {
          G.walk.pos.copy(f.pos).addScaledVector(f.right, lx).addScaledVector(f.up, ly).addScaledVector(f.tan, lz);
        };
        const getLocal = () => {
          const m = S.scene.matrixWorld.clone().makeBasis(f.right, f.up, f.tan).invert();
          return G.walk.pos.clone().sub(f.pos).applyMatrix4(m);
        };
        const countLights = () => {
          let spot = 0, point = 0;
          function walk(o) {
            if (!o.visible) return;
            if (o.isSpotLight) spot++;
            else if (o.isPointLight) point++;
            if (o.children) for (let i = 0; i < o.children.length; i++) walk(o.children[i]);
          }
          walk(S.scene);
          return { spot, point };
        };

        const fwdWorld = f.tan.clone().multiplyScalar(-1);
        const so = S.stationObjs[G.walk.station];
        const ramp = so && so.nav && Array.isArray(so.nav.ramps)
          ? (so.nav.ramps.find(r => r.zBottom > 0 && r.zTop < r.zBottom && r.kind === 'stairs')
            || so.nav.ramps.find(r => r.zBottom > 0 && r.zTop < r.zBottom)
            || so.nav.ramps[0])
          : null;
        if (!ramp) throw new Error('No ramp found for station ' + st.zh);
        const startX = (ramp.x0 + ramp.x1) * 0.5;
        const dirSign = Math.sign(ramp.zTop - ramp.zBottom) || -1;
        const aimTan = f.tan.clone().multiplyScalar(dirSign);
        G.walk.yaw = Math.atan2(-aimTan.x, -aimTan.z);
        G.walk.pitch = 0;
        G.walk.level = ramp.bottomLevel || 'platform';
        G.walk.rampId = null;
        setLocal(startX, (ramp.yBottom != null ? ramp.yBottom : 1.06) + 1.7, ramp.zBottom - dirSign * 1.3);

        // Warm up on platform for 14 frames (~0.23s walk time so concourse textures pre-init)
        S.touchWalkStick.x = 0;
        S.touchWalkStick.y = 0;
        for (let w = 0; w < 14; w++) {
          S.updateGame(1 / 60);
        }
        S.renderer.render(S.scene, S.camera);

        // Now sprint continuously toward zTop and well past it into concourse
        S.touchWalkStick.x = 0;
        S.touchWalkStick.y = 1.0;

        // Hook render briefly to inspect during sampled transition frames
        const origRender = S.renderer.render.bind(S.renderer);
        let curLightSnap = countLights();
        let curRenderMs = 0;
        S.renderer.render = function (sc, cam) {
          curLightSnap = countLights();
          const t0 = performance.now();
          const out = origRender(sc, cam);
          curRenderMs = performance.now() - t0;
          return out;
        };

        const frames = [];
        let prevZ = getLocal().z;
        try {
          for (let i = 0; i < 420; i++) {
            S.updateGame(1 / 60);
            const loc = getLocal();
            const nearTrans = Math.abs(loc.z - ramp.zTop) < 3.5;
            if (i === 0 || (nearTrans && i % 4 === 0) || i % 25 === 0) {
              S.renderer.render(S.scene, S.camera);
            }
            const signedDz = (loc.z - prevZ) * dirSign; // positive means moving toward zTop -> past zTop
            prevZ = loc.z;
            frames.push({
              i,
              z: +loc.z.toFixed(3),
              y: +loc.y.toFixed(3),
              signedDz: +signedDz.toFixed(4),
              lv: G.walk.level,
              progs: S.renderer.info.programs ? S.renderer.info.programs.length : 0,
              spot: curLightSnap.spot,
              point: curLightSnap.point,
              renderMs: +curRenderMs.toFixed(2)
            });
            if ((loc.z - ramp.zTop) * dirSign > 8.0) break;
          }
        } finally {
          S.renderer.render = origRender;
          S.touchWalkStick.x = 0;
          S.touchWalkStick.y = 0;
        }
        return { stZh: st.zh, rampId: ramp.id, topLevel: ramp.topLevel, frames };
      });

      const minSignedDz = Math.min(...res.frames.map(r => r.signedDz));
      const exitedToTop = res.frames.some(r => r.lv === res.topLevel);
      const spotSet = Array.from(new Set(res.frames.map(r => r.spot)));
      const pointSet = Array.from(new Set(res.frames.map(r => r.point)));
      const row = {
        id,
        stZh: res.stZh,
        rampId: res.rampId,
        frameCount: res.frames.length,
        exitedToTop,
        minSignedDz,
        spotSet,
        pointSet,
        lastProgs: res.frames[res.frames.length - 1]?.progs
      };
      report.routes.push(row);
      check(exitedToTop, `${id} sprinted cleanly up ${res.rampId} to ${res.topLevel}`, row);
      check(minSignedDz >= -0.001, `${id} zero backward snap along sprint direction (minSignedDz=${minSignedDz})`, row);
      check(spotSet.length === 1 && spotSet[0] >= 1, `${id} constant SpotLight count`, row);
      check(pointSet.length === 1, `${id} constant PointLight count`, row);
    }

    /* Real rAF loop check on full2 (un-mocked rAF) across z = 36.2 -> 35.75 -> 31.5 -> 35.75 -> 28.0:
       Verifies real beginRenderOcclusion() + endRenderOcclusion() in loop()! */
    const realPage = await browser.newPage();
    await realPage.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148');
    realPage.on('pageerror', e => report.errors.push(e.stack || e.message));
    realPage.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    await realPage.goto(url, { waitUntil: 'load', timeout: 180000 });
    await realPage.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout: 60000 });
    await loadRoute(realPage, 'full2', { quality: 'medium', seed: 6261130 });
    await realPage.evaluate(() => document.getElementById('menu').classList.add('hidden'));
    await realPage.waitForFunction(() => !window.__sim.shmetro || window.__sim.shmetro.getStatus().pendingTextures === 0, { timeout: 60000 });

    const realTrace = await realPage.evaluate(async () => {
      const S = window.__sim, G = S.G;
      G.paused = false;
      document.getElementById('tWalk')?.click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const st = S.path.stations[G.walk.station];
      const f = st.frame;
      const setLocal = (lx, ly, lz) => {
        G.walk.pos.copy(f.pos).addScaledVector(f.right, lx).addScaledVector(f.up, ly).addScaledVector(f.tan, lz);
      };
      const fwdWorld = f.tan.clone().multiplyScalar(-1);
      G.walk.yaw = Math.atan2(-fwdWorld.x, -fwdWorld.z);
      G.walk.pitch = 0;

      // Warm 14 frames on platform so concourse textures pre-init incrementally
      setLocal(0, 1.06 + 1.7, 50.5);
      for (let i = 0; i < 14; i++) {
        await new Promise(r => requestAnimationFrame(r));
      }

      const origRender = S.renderer.render.bind(S.renderer);
      const countLights = () => {
        let spot = 0, point = 0;
        function walk(o) {
          if (!o.visible) return;
          if (o.isSpotLight) spot++;
          else if (o.isPointLight) point++;
          if (o.children) for (let i = 0; i < o.children.length; i++) walk(o.children[i]);
        }
        walk(S.scene);
        return { spot, point };
      };

      const pts = [];
      let captureNext = null;
      S.renderer.render = function (sc, cam) {
        if (captureNext) {
          const lights = countLights();
          const t0 = performance.now();
          origRender(sc, cam);
          const renderMs = +(performance.now() - t0).toFixed(1);
          pts.push({
            label: captureNext,
            renderMs,
            progs: S.renderer.info.programs ? S.renderer.info.programs.length : 0,
            calls: S.renderer.info.render.calls,
            tris: S.renderer.info.render.triangles,
            ...lights
          });
          captureNext = null;
          return;
        }
        return origRender(sc, cam);
      };

      try {
        for (const [label, lv, rid, y, z] of [
          ['ramp_top_z36.3', 'ramp', 'stair_mid_1', 9.75, 36.3],
          ['conc_well_z35.5', 'concourse', null, 9.75, 35.5],
          ['conc_past_well_z32.0', 'concourse', null, 9.75, 32.0],
          ['conc_mid_z26.0', 'concourse', null, 9.75, 26.0],
          ['conc_back_well_z35.5', 'concourse', null, 9.75, 35.5]
        ]) {
          G.walk.level = lv;
          G.walk.rampId = rid;
          setLocal(0, y, z);
          captureNext = label;
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
      } finally {
        S.renderer.render = origRender;
      }
      return pts;
    });
    await realPage.close();

    report.realLoopTrace = realTrace;
    const rampProgs = realTrace.find(p => p.label === 'ramp_top_z36.3')?.progs;
    const concProgs = realTrace.find(p => p.label === 'conc_past_well_z32.0')?.progs;
    const maxConcMs = Math.max(...realTrace.filter(p => p.label.startsWith('conc_')).map(p => p.renderMs));
    const spotCounts = Array.from(new Set(realTrace.map(p => p.spot)));
    const pointCounts = Array.from(new Set(realTrace.map(p => p.point)));
    const maxTrisPastWell = Math.max(...realTrace.filter(p => p.label.includes('past_well') || p.label.includes('mid_z26')).map(p => p.tris));

    check(rampProgs > 0 && rampProgs === concProgs,
      `zero shader recompile across stair well exit (before=${rampProgs}, after=${concProgs})`, realTrace);
    check(spotCounts.length === 1 && spotCounts[0] === 1,
      `SpotLight preserved across well boundary (${JSON.stringify(spotCounts)})`, realTrace);
    check(pointCounts.length === 1 && pointCounts[0] === 4,
      `PointLight count preserved across well boundary (${JSON.stringify(pointCounts)})`, realTrace);
    check(maxConcMs < 400,
      `no shader/texture stall exiting stair well (maxConcRenderMs=${maxConcMs})`, realTrace);
    check(maxTrisPastWell < 400000,
      `past-well concourse triangle count stays culled (tris=${maxTrisPastWell})`, realTrace);

    if (diagnostics) {
      const gl = await diagnostics.snapshot();
      report.gl = { errorCount: gl.errorCount, driverErrorCount: gl.driverErrorCount };
      check(gl.driverErrorCount === 0 && gl.errorCount === 0, 'WebGL diagnostics clean', report.gl);
    }
    report.passed = report.errors.length === 0 && report.failures.length === 0;
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(r => server.close(r));
  }

  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exit(1);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});

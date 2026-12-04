/* ------------------------------------------------------------------
   全线 21 条线路性能预算 + 多机型手机屏幕比例与防"UI偏下"回归测试
   用法：
     node tests/regress_perf_all_lines_and_phones.js
     node tests/regress_perf_all_lines_and_phones.js --miniapp
   ------------------------------------------------------------------ */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { T, launch, loadRoute, sleep, percentile } = require('./lib/shmetro-browser');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const { createServer } = require('./regress_gl_startup_probe');

const miniapp = process.argv.includes('--miniapp');
const linesOnly = process.argv.includes('--lines-only');
const phonesOnly = process.argv.includes('--phones-only');

const SHOTS_DIR = path.join(T.SHOTS, 'ignored', 'perf_phones');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

function rectsOverlap(a, b, pad = 1) {
  if (!a || !b || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return !(a.right - pad <= b.left || b.right - pad <= a.left || a.bottom - pad <= b.top || b.bottom - pad <= a.top);
}

const PHONE_PROFILES = [
  { id: 'se1_320x568_port', w: 320, h: 568, dpr: 2, sa: { top: 20, right: 0, bottom: 0, left: 0 }, shot: true },
  { id: 'and_360x740_port', w: 360, h: 740, dpr: 2, sa: { top: 24, right: 0, bottom: 16, left: 0 } },
  { id: 'se3_375x667_port', w: 375, h: 667, dpr: 2, sa: { top: 20, right: 0, bottom: 0, left: 0 } },
  { id: 'ip14_390x844_port', w: 390, h: 844, dpr: 3, sa: { top: 47, right: 0, bottom: 34, left: 0 }, shot: true },
  { id: 'px_393x873_port', w: 393, h: 873, dpr: 3, sa: { top: 44, right: 0, bottom: 24, left: 0 } },
  { id: 'and_412x915_port', w: 412, h: 915, dpr: 2.5, sa: { top: 36, right: 0, bottom: 20, left: 0 } },
  { id: 'ipmax_430x932_port', w: 430, h: 932, dpr: 3, sa: { top: 59, right: 0, bottom: 34, left: 0 }, shot: true },
  { id: 'se_667x375_land', w: 667, h: 375, dpr: 2, sa: { top: 0, right: 0, bottom: 0, left: 0 } },
  { id: 'ip14_844x390_land', w: 844, h: 390, dpr: 2, sa: { top: 0, right: 44, bottom: 21, left: 44 }, shot: true },
  { id: 'and_915x412_land', w: 915, h: 412, dpr: 2.5, sa: { top: 0, right: 0, bottom: 16, left: 36 } },
  { id: 'ipmax_932x430_land', w: 932, h: 430, dpr: 3, sa: { top: 0, right: 59, bottom: 21, left: 59 }, shot: true },
  { id: 'miniapp_mismatch_390x756', w: 390, h: 844, hostH: 756, dpr: 3, sa: { top: 24, right: 0, bottom: 20, left: 0 }, shot: true }
];

async function applySimulatedHostEnv(page, prof) {
  await page.setViewport({
    width: prof.w,
    height: prof.h,
    deviceScaleFactor: prof.dpr,
    isMobile: true,
    hasTouch: true
  });
  await page.evaluate((p) => {
    const r = document.documentElement;
    r.style.setProperty('--hb-safe-top', p.sa.top + 'px');
    r.style.setProperty('--hb-safe-right', p.sa.right + 'px');
    r.style.setProperty('--hb-safe-bottom', p.sa.bottom + 'px');
    r.style.setProperty('--hb-safe-left', p.sa.left + 'px');
    if (p.hostH) {
      window.__METRO_HOST_WINDOW__ = {
        width: p.w, height: p.hostH,
        windowWidth: p.w, windowHeight: p.hostH,
        ts: Date.now()
      };
    } else {
      window.__METRO_HOST_WINDOW__ = null;
    }
    window.dispatchEvent(new Event('resize'));
    if (typeof window.__sim?.advance === 'function') window.__sim.advance(0.02);
  }, prof);
  await sleep(160);
}

async function main() {
  const report = {
    passed: false,
    miniapp,
    lines: [],
    phones: [],
    failures: [],
    errors: []
  };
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
    await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148');
    diagnostics = await attachGlDiagnostics(page);
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });

    await page.evaluateOnNewDocument(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => cb.name === 'loop' ? 0 : raf(cb);
    });

    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer && window.__sim.routes && window.__sim.routes.length >= 21, { timeout: 60000 });

    /* ---------------- Part A: All 21 Lines Performance ---------------- */
    if (!phonesOnly) {
      const routeIds = await page.evaluate(() => {
        const seen = new Set();
        const out = [];
        for (const r of window.__sim.routes) {
          const lineObj = window.__sim.lines[r.line];
          const lineKey = lineObj ? String(lineObj.id || r.line) : String(r.line);
          if (!seen.has(lineKey)) {
            seen.add(lineKey);
            out.push({ id: r.id, line: lineKey });
          }
        }
        return out;
      });
      console.log(`[perf-all-lines] testing ${routeIds.length} unique lines...`);
      for (const { id, line } of routeIds) {
        await loadRoute(page, id, { quality: 'medium', seed: 6261130 });
        await page.evaluate(() => document.getElementById('menu').classList.add('hidden'));
        await page.waitForFunction(() => {
          const S = window.__sim;
          return !S.shmetro || S.shmetro.getStatus().pendingTextures === 0;
        }, { timeout: 60000 });

        const metrics = await page.evaluate(() => {
          const S = window.__sim, G = S.G;
          G.camMode = 0; G.paused = false;
          S.snapTrain(); S.snapCam();
          const stepMs = [];
          for (let i = 0; i < 45; i++) {
            const t0 = performance.now();
            S.advance(1 / 60);
            if (i >= 10) stepMs.push(performance.now() - t0);
          }
          G.paused = true;
          S.scene.updateMatrixWorld(true);
          S.camera.updateMatrixWorld(true);
          S.renderer.render(S.scene, S.camera);
          let activeLights = 0;
          S.scene.traverse(o => { if (o.isLight && o.intensity > 0) activeLights++; });
          let trackTotal = 0, trackVis = 0;
          const tw = S.scene.getObjectByName('track-world');
          if (tw) {
            tw.traverse(o => {
              if (o.isMesh) {
                trackTotal++;
                if (o.visible) trackVis++;
              }
            });
          }
          return {
            calls: S.renderer.info.render.calls,
            tris: S.renderer.info.render.triangles,
            programs: S.renderer.info.programs ? S.renderer.info.programs.length : 0,
            activeLights,
            trackTotal,
            trackVis,
            stepMs
          };
        });
        const avgStepMs = +(metrics.stepMs.reduce((a, b) => a + b, 0) / metrics.stepMs.length).toFixed(2);
        const p95StepMs = +percentile(metrics.stepMs, 95).toFixed(2);
        const row = {
          id, line,
          calls: metrics.calls,
          tris: metrics.tris,
          activeLights: metrics.activeLights,
          trackVis: metrics.trackVis,
          trackTotal: metrics.trackTotal,
          avgStepMs, p95StepMs
        };
        report.lines.push(row);
        console.log(`  [${id}/${line}] calls=${row.calls} tris=${row.tris} lights=${row.activeLights} track=${row.trackVis}/${row.trackTotal} avgMs=${row.avgStepMs} p95Ms=${row.p95StepMs}`);
        check(row.calls <= 360, `${id} drawCalls <= 360`, row);
        check(row.tris <= 750000, `${id} triangles <= 750k`, row);
        check(row.activeLights <= 12, `${id} activeLights <= 12`, row);
        check(row.avgStepMs <= 16, `${id} avgStepMs <= 16`, row);
      }
    }

    /* ---------------- Part B: Multi-Phone UI & Anti-"UI偏下" ---------------- */
    if (!linesOnly) {
      await loadRoute(page, 'full1', { quality: 'medium', seed: 6261130 });
      for (const prof of PHONE_PROFILES) {
        const prefix = miniapp ? 'mini_' : 'ord_';
        /* Menu check */
        await page.evaluate(() => {
          window.__sim.G.mode = 'menu';
          document.getElementById('menu').classList.remove('hidden');
          document.getElementById('hud')?.classList.add('hidden');
          document.querySelectorAll('.toast-area').forEach(el => { el.innerHTML = ''; });
          document.getElementById('orientHint')?.classList.remove('show');
        });
        await applySimulatedHostEnv(page, prof);
        const menuRes = await page.evaluate(() => {
          const rect = sel => {
            const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
            if (!el) return null;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') return null;
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const appR = document.getElementById('app').getBoundingClientRect();
          const menuEl = document.getElementById('menu');
          return {
            appH: Math.round(appR.height),
            innerH: window.innerHeight,
            overflowX: menuEl.scrollWidth - menuEl.clientWidth,
            startBtn: rect('#startBtn'),
            routeList: rect('.route-list'),
            menuBottom: rect('.menu-bottom')
          };
        });
        const visH = prof.hostH || prof.h;
        check(Math.abs(menuRes.appH - visH) <= 2, `${prof.id} #app matches visible height ${visH}`, menuRes);
        check(menuRes.overflowX <= 1, `${prof.id} Menu zero horizontal overflow`, menuRes);
        check(menuRes.routeList && menuRes.routeList.height >= 96, `${prof.id} route-list height >= 96`, menuRes);
        check(menuRes.startBtn && menuRes.startBtn.bottom <= visH - 4, `${prof.id} #startBtn inside visible viewport`, menuRes);
        check(!rectsOverlap(menuRes.routeList, menuRes.menuBottom, 0), `${prof.id} route-list not overlapped by .menu-bottom`, menuRes);
        if (prof.shot) {
          await page.screenshot({ path: path.join(SHOTS_DIR, `${prefix}${prof.id}_menu.png`) });
        }

        /* Driving HUD check */
        await page.evaluate(() => {
          document.getElementById('menu').classList.add('hidden');
          document.getElementById('hud')?.classList.remove('hidden');
          const S = window.__sim;
          S.G.mode = 'driving';
          S.G.paused = false;
          if (S.G.walk) S.G.walk.active = false;
          if (typeof S.setTouchMode === 'function') S.setTouchMode(true);
          if (typeof S.syncViewportClasses === 'function') S.syncViewportClasses();
        });
        await applySimulatedHostEnv(page, prof);
        await page.evaluate(() => {
          const S = window.__sim;
          S.snapTrain(); S.snapCam();
          S.scene.updateMatrixWorld(true); S.camera.updateMatrixWorld(true);
          S.renderer.render(S.scene, S.camera);
        });
        const driveRes = await page.evaluate(() => {
          const rect = sel => {
            const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
            if (!el) return null;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return null;
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          return {
            appH: Math.round(document.getElementById('app').getBoundingClientRect().height),
            isPortrait: document.body.classList.contains('is-portrait'),
            linePill: rect('.line-pill'),
            touchTools: rect('#touchTools'),
            clock: rect('.hud-clock'),
            hudLeft: rect('.hud-left'),
            hudPa: rect('#hudPa'),
            touch: rect('#touch'),
            touchCtx: rect('#touchCtx')
          };
        });
        const minBottomClearance = driveRes.isPortrait
          ? Math.max(18, prof.sa.bottom + 10)
          : Math.max(10, prof.sa.bottom + 3);
        const actualClearance = visH - (driveRes.touch ? driveRes.touch.bottom : visH);
        check(driveRes.touch && actualClearance >= minBottomClearance,
          `${prof.id} #touch lifted off bottom >= ${minBottomClearance}px (got ${actualClearance.toFixed(1)}px)`, driveRes.touch);
        check(!rectsOverlap(driveRes.linePill, driveRes.touchTools), `${prof.id} linePill vs touchTools no overlap`, driveRes);
        check(!rectsOverlap(driveRes.hudLeft, driveRes.touch), `${prof.id} hudLeft vs #touch no overlap`, driveRes);
        check(!rectsOverlap(driveRes.hudLeft, driveRes.hudPa), `${prof.id} hudLeft vs #hudPa no overlap`, driveRes);
        if (driveRes.isPortrait) {
          check(!rectsOverlap(driveRes.touchTools, driveRes.hudLeft), `${prof.id} touchTools vs hudLeft no overlap`, driveRes);
        }
        if (prof.shot) {
          await page.screenshot({ path: path.join(SHOTS_DIR, `${prefix}${prof.id}_drive.png`) });
        }

        /* Walking HUD spot check on representative profiles */
        if (prof.shot) {
          await page.evaluate(() => {
            const S = window.__sim;
            if (!(S.G.walk && S.G.walk.active)) document.getElementById('tWalk')?.click();
            S.advance(0.05);
            S.scene.updateMatrixWorld(true); S.camera.updateMatrixWorld(true);
            S.renderer.render(S.scene, S.camera);
          });
          await sleep(180);
          const walkRes = await page.evaluate(() => {
            const rect = sel => {
              const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
              if (!el) return null;
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden') return null;
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            };
            return {
              walking: !!(window.__sim.G.walk && window.__sim.G.walk.active),
              pad: rect('#touchWalkPad'),
              bar: rect('#walkHudBar')
            };
          });
          if (walkRes.walking) {
            check(walkRes.pad && walkRes.pad.width >= 70, `${prof.id} walk pad >= 70px`, walkRes);
            check(!rectsOverlap(walkRes.pad, walkRes.bar), `${prof.id} walk pad vs bar no overlap`, walkRes);
            await page.screenshot({ path: path.join(SHOTS_DIR, `${prefix}${prof.id}_walk.png`) });
            await page.evaluate(() => {
              document.getElementById('wbActCab')?.click();
              window.__sim.advance(0.05);
            });
            await sleep(80);
          }
        }
        report.phones.push({ id: prof.id, appH: menuRes.appH, visH, actualClearance: +actualClearance.toFixed(1) });
      }
    }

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

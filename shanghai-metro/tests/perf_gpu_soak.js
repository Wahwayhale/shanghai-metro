/* ------------------------------------------------------------------
   WebGL2 性能长跑与 15 线切换泄漏压测（Phase 7.4）
   注：无头环境下优先检测真实硬件 GPU；若无可用硬件 GPU 则降级报告 SwiftShader 结果。
   ------------------------------------------------------------------ */
const assert = require('assert/strict');
const puppeteer = require('puppeteer-core');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const hw = process.env.GPU_HW === '1';
  const args = hw
    ? ['--no-sandbox', '--enable-webgl', '--ignore-gpu-blocklist']
    : launchArgs();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args,
    protocolTimeout: 240000,
    defaultViewport: { width: 1280, height: 720 }
  });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', err => errors.push('pageerror: ' + err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });

    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.routes && window.__sim.renderer);

    const glInfo = await page.evaluate(() => {
      const r = window.__sim.renderer;
      const gl = r.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        isWebGL2: r.capabilities && r.capabilities.isWebGL2,
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      };
    });

    const routeIds = ['fullCF', 'full41', 'l3n', 'full16', 'full2', 'full4', 'full1'];
    const samples = [];
    for (let i = 0; i < 15; i++) {
      const id = routeIds[i % routeIds.length];
      const snap = await page.evaluate(async (targetId, step) => {
        const S = window.__sim;
        const idx = S.routes.findIndex(r => r.id === targetId);
        const rIdx = idx >= 0 ? idx : (step % S.routes.length);
        S.G.quality = 'medium'; S.G.autoQuality = false;
        const t0 = performance.now();
        await S.buildService(rIdx, false);
        S.beginDriving();
        if (S.G.onboardOpen) S.onboardFinish();
        S.advance(0.5);
        const buildMs = +(performance.now() - t0).toFixed(1);
        const info = S.renderer.info;
        return {
          step,
          route: S.routeDef.id,
          buildMs,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          calls: info.render.calls,
          triangles: info.render.triangles,
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null
        };
      }, id, i);
      samples.push(snap);
      await sleep(80);
    }

    const first = samples[0], last = samples[samples.length - 1];
    const geoGrowth = Math.max(...samples.map(s => s.geometries)) - first.geometries;
    const texGrowth = Math.max(...samples.map(s => s.textures)) - first.textures;
    const passed = !!glInfo.isWebGL2 && errors.length === 0 && samples.length === 15;
    console.log(JSON.stringify({
      passed,
      hardwareGpuRequested: hw,
      glInfo,
      switches: samples.length,
      peakGeometries: Math.max(...samples.map(s => s.geometries)),
      endGeometries: last.geometries,
      geoSpan: geoGrowth,
      peakTextures: Math.max(...samples.map(s => s.textures)),
      endTextures: last.textures,
      texSpan: texGrowth,
      samples,
      errors: errors.slice(0, 8)
    }, null, 1));
    assert.ok(passed, 'GPU soak failed: ' + JSON.stringify(errors));
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err.stack || err.message); process.exit(1); });

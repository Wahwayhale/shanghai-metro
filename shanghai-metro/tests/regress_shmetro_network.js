'use strict';
const assert = require('assert/strict');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
const fs = require('fs');
const path = require('path');
const { T, artifactBaseline, sleep, launch, waitForRuntime, loadRoute, sampleMetrics, runShmetroApiChecks } = require('./lib/shmetro-browser');

const BASELINE = path.join(T.SM, 'assets', 'shmetro-source', 'performance-baseline.json');
const REPORT = path.join(T.SHOTS, 'ignored', 'regress_shmetro_network.report.json');
const RECORD = process.argv.includes('--record-baseline');
const P1 = !process.argv.includes('--record-baseline') || process.argv.includes('--p1');
const ROUTES = (process.argv.find(x => x.startsWith('--routes=')) || '--routes=full1,full3,full16,fullCF,full41,full51').slice(9).split(',').filter(Boolean);
const seed = 161602;
const viewport = { width:1280, height:720, dpr:1, quality:'low', camera:'fixed via snapTrain/snapCam' };

(async () => {
  const report = {
    passed:false, complete:false, mode: RECORD ? 'record-baseline' : 'check-only',
    generatedAt:new Date().toISOString(), seed, viewport,
    rendering:{backend:'Chromium headless SwiftShader software rendering', hardwareGpu:false, note:'Not a hardware-GPU performance claim'},
    sampling:{routes:ROUTES, rationale:'full1地下、full3高架、full16代表长线；fullCF/full41/full51为机场/APM/磁浮等特殊线代表，若运行时分类不同以line.name记录；未作全站/全线路穷举。'},
    artifactBefore:artifactBaseline(), routes:[], p1:null, failures:[], limitations:['软件渲染环境仅用于同环境前后对比，不代表真实GPU/设备宿主性能','普通版未重新构建；该报告锁定当前正式HTML与当前miniapp/dist包体哈希']
  };
  let browser, diagnostics;
  try {
    browser = await launch(viewport);
    const page = await browser.newPage();
    diagnostics = await attachGlDiagnostics(page, {trace:process.argv.includes('--trace-gl')});
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(T.PAGE_URL, { waitUntil:'load', timeout:120000 });
    await waitForRuntime(page);
    for (const id of ROUTES) {
      const entry = { id, passed:false };
      try {
        const load = await loadRoute(page, id, { seed, quality:'low' });
        await sleep(500);
        const metrics = await sampleMetrics(page, { durationMs:1800 });
        entry.load = load; entry.metrics = metrics;
        assert.equal(metrics.viewport.width,1280); assert.equal(metrics.viewport.height,720); assert.equal(metrics.viewport.dpr,1);
        assert.ok(metrics.frameSamples>0 && Number.isFinite(metrics.frameTimeMs.p95),'No valid raw frame samples');
        assert.ok(metrics.renderer && metrics.renderer.calls>0 && metrics.renderer.triangles>0,'No real renderer counters');
        entry.passed = true;
      } catch (e) { entry.error = e.stack || String(e); report.failures.push({ route:id, error:entry.error }); }
      report.routes.push(entry);
    }
    if (P1) report.p1 = await runShmetroApiChecks(page, { requireApi:true, maxAssets:6, isolateRender:process.argv.includes('--isolate-p1'), screenshotPath:path.join(T.SHOTS, 'ignored', 'regress_shmetro_network_p1.png') });
    else report.p1 = { skipped:true, reason:'run with --p1 after __sim.shmetro is present' };
    report.browserErrors = errors;
    if (errors.length) report.failures.push({ scope:'browser', errors:errors.slice(0,20) });
  } catch (e) { report.failures.push({ scope:'fatal', error:e.stack || String(e) }); }
  finally {
    if(diagnostics){
      try{report.gl=await diagnostics.snapshot();if(!report.gl||report.gl.contextCount<1||report.gl.hasErrors)report.failures.push({scope:'webgl',diagnostics:report.gl});}
      catch(e){report.failures.push({scope:'webgl-diagnostics',error:e.stack||String(e)});}
    }
    if (browser) await browser.close();
  }
  report.artifactAfter = artifactBaseline();
  report.artifactsUnchanged = report.artifactAfter.ordinaryHtml.sha256===report.artifactBefore.ordinaryHtml.sha256 && report.artifactAfter.miniappDist.sha256===report.artifactBefore.miniappDist.sha256;
  if(!report.artifactsUnchanged) report.failures.push({scope:'artifacts',error:'Ordinary HTML or miniapp dist changed during regression'});
  report.complete = report.routes.length === ROUTES.length;
  report.passed = report.complete && report.routes.length > 0 && report.routes.every(x=>x.passed) && report.failures.length === 0 && (!P1 || report.p1 && report.p1.passed);
  fs.mkdirSync(path.dirname(REPORT), { recursive:true });
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
  if (RECORD) {
    fs.mkdirSync(path.dirname(BASELINE), { recursive:true });
    fs.writeFileSync(BASELINE, JSON.stringify({ schema:1, kind:'shmetro-p0-performance-baseline', ...report, reportPath:REPORT }, null, 2) + '\n');
  }
  console.log(JSON.stringify({passed:report.passed,complete:report.complete,mode:report.mode,report:REPORT,baseline:RECORD?BASELINE:null,artifacts:{ordinaryHtml:report.artifactBefore.ordinaryHtml,miniappDist:{sha256:report.artifactBefore.miniappDist.sha256,bytes:report.artifactBefore.miniappDist.bytes,fileCount:report.artifactBefore.miniappDist.fileCount}},routes:report.routes.map(r=>({id:r.id,passed:r.passed,buildMs:r.load&&r.load.buildMs,renderer:r.metrics&&r.metrics.renderer,frameTimeMs:r.metrics&&r.metrics.frameTimeMs,frameSamples:r.metrics&&r.metrics.frameSamples,jsHeap:r.metrics&&r.metrics.jsHeap,error:r.error})),p1:report.p1&&{available:report.p1.available,passed:report.p1.passed,failures:report.p1.failures,visualEvidence:report.p1.visualEvidence,shots:report.p1.shots},failures:report.failures},null,2));
  if (!report.passed) process.exitCode = 1;
})().catch(e => { console.error(e.stack || String(e)); process.exitCode = 1; });

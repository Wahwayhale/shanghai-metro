'use strict';
const assert = require('assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { T, sha256File, hashTree, sleep, launch, waitForRuntime, loadRoute, sampleMetrics, runShmetroApiChecks } = require('./lib/shmetro-browser');
const DIST = path.resolve(T.ROOT, 'miniapp', 'dist');
const ENTRY = path.join(DIST, 'index.html');
const REPORT = path.join(T.SHOTS, 'ignored', 'regress_shmetro_miniapp.report.json');
function previewHtml(html) {
  html = html.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '');
  html = html.replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '');
  return html.replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/, (_, src) => '<script type="module" src="' + src + '"></script>');
}
function startServer() {
  const server = http.createServer((req,res) => {
    try {
      const u = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (u === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const file = path.resolve(DIST, '.' + (u === '/' ? '/index.html' : u));
      if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      const ext = path.extname(file); const mime = { '.html':'text/html; charset=utf-8', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml' };
      res.writeHead(200, {'Content-Type':mime[ext] || 'application/octet-stream'});
      if (file === ENTRY) res.end(previewHtml(fs.readFileSync(file,'utf8'))); else fs.createReadStream(file).pipe(res);
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return server;
}
const coldArg = process.argv.find(arg => arg.startsWith('--cold-runs='));
const COLD_RUNS = coldArg ? Number(coldArg.slice('--cold-runs='.length)) : 1;
const TRACE_GL = process.argv.includes('--trace-gl');
const ISOLATE_P1 = process.argv.includes('--isolate-p1');
assert(Number.isInteger(COLD_RUNS) && COLD_RUNS >= 1 && COLD_RUNS <= 10, '--cold-runs must be an integer from 1 to 10');
const { attachGlDiagnostics } = require('./lib/webgl-diagnostics');
async function runCold(url, index) {
  const run = { index, passed:false, complete:false, runtime:null, checks:null, failures:[] };
  const errors=[], bad=[];let browser, diagnostics;
  try {
    browser = await launch({width:844,height:390,dpr:2,isMobile:true,hasTouch:true});
    const page = await browser.newPage();diagnostics = await attachGlDiagnostics(page, {trace:TRACE_GL});
    await page.setViewport({width:844,height:390,deviceScaleFactor:2,isMobile:true,hasTouch:true});
    await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)bad.push(r.status()+' '+r.url());});
    await page.goto(url,{waitUntil:'load',timeout:180000});await waitForRuntime(page,60000);
    const env=await page.evaluate(()=>({innerWidth,innerHeight,dpr:devicePixelRatio,isMobile:!!window.__sim.isMobileGpu}));
    assert.equal(env.innerWidth,844);assert.equal(env.innerHeight,390);assert.equal(env.dpr,2);assert.equal(env.isMobile,true,'Actual miniapp must use the mobile rendering branch');
    const load=await loadRoute(page,'full16',{seed:161602,quality:'low'});await sleep(500);
    const metrics=await sampleMetrics(page,{durationMs:1500});run.runtime={env,load,metrics};
    const suffix=COLD_RUNS===1?'':'_run'+index;
    run.checks=await runShmetroApiChecks(page,{requireApi:true,maxAssets:6,isolateRender:ISOLATE_P1,screenshotPath:path.join(T.SHOTS,'ignored','regress_shmetro_miniapp_p1'+suffix+'.png')});
    if(!run.checks.passed)run.failures.push({scope:'p1',failures:run.checks.failures});
  }catch(e){run.failures.push({scope:'fatal',error:e.stack||String(e)});}
  finally{
    if(diagnostics){try{
      run.gl=await diagnostics.snapshot();
      if(!run.gl||run.gl.contextCount<1)run.failures.push({scope:'webgl',error:'GL diagnostics did not observe the renderer context'});
      else if(run.gl.hasErrors)run.failures.push({scope:'webgl',errorCount:run.gl.errorCount,errors:run.gl.errors,driverErrorCount:run.gl.driverErrorCount,driverErrors:run.gl.driverErrors});
    }catch(e){run.failures.push({scope:'webgl-diagnostics',error:e.stack||String(e)});}}
    run.browserErrors=errors;run.badResponses=bad;
    if(errors.length||bad.length)run.failures.push({scope:'browser',errors,bad});
    if(browser)await browser.close();
  }
  run.complete=!!run.runtime&&!!run.checks;run.passed=run.complete&&run.failures.length===0&&run.checks.passed;return run;
}
(async () => {
  assert(fs.existsSync(ENTRY), 'miniapp/dist/index.html missing; run existing build before this regression');
  const report={passed:false,complete:false,generatedAt:new Date().toISOString(),viewport:{width:844,height:390,dpr:2},coldRuns:COLD_RUNS,traceGl:TRACE_GL,isolateP1:ISOLATE_P1,rendering:{backend:'Chromium headless SwiftShader software rendering',hardwareGpu:false,note:'Desktop browser emulating mobile viewport; diagnostics are not performance measurements'},artifact:{entry:ENTRY,gateSha256Before:sha256File(ENTRY),dist:hashTree(DIST)},runs:[],failures:[],limitations:['Gate is stripped only in HTTP response memory; miniapp/dist remains byte-for-byte unchanged','This is browser emulation, not a real Heybox host or device GPU','Passing cold starts cannot prove the historical intermittent GL1282 root cause is fixed']};
  let server;
  try{
    server=startServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+'/';
    for(let index=1;index<=COLD_RUNS;index++){
      // Each run gets a fresh browser process, GL context, caches and storage; failures are never overwritten.
      const run=await runCold(url,index);report.runs.push(run);
      if(!run.passed)report.failures.push({run:index,failures:run.failures});
    }
  }catch(e){report.failures.push({scope:'fatal',error:e.stack||String(e)});}
  finally{if(server)await new Promise(resolve=>server.close(resolve));}
  report.artifact.gateSha256After=sha256File(ENTRY);report.artifact.gateUnchanged=report.artifact.gateSha256Before===report.artifact.gateSha256After;report.artifact.distAfter=hashTree(DIST);
  const last=report.runs[report.runs.length-1];report.runtime=last&&last.runtime;report.checks=last&&last.checks;
  report.complete=report.runs.length===COLD_RUNS&&report.runs.every(run=>run.complete);
  report.passed=report.complete&&report.failures.length===0&&report.runs.every(run=>run.passed)&&report.artifact.gateUnchanged&&report.artifact.dist.sha256===report.artifact.distAfter.sha256;
  fs.mkdirSync(path.dirname(REPORT),{recursive:true});fs.writeFileSync(REPORT,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:report.passed,complete:report.complete,report:REPORT,gateUnchanged:report.artifact.gateUnchanged,coldRuns:COLD_RUNS,traceGl:TRACE_GL,isolateP1:ISOLATE_P1,runs:report.runs.map(run=>({index:run.index,passed:run.passed,complete:run.complete,gl:run.gl&&{errorCount:run.gl.errorCount,errors:run.gl.errors,checkpoints:run.gl.checkpoints.length,contextCount:run.gl.contextCount,callCount:run.gl.callCount},p1:run.checks&&{passed:run.checks.passed,visualEvidence:run.checks.visualEvidence,shots:run.checks.shots},failures:run.failures})),failures:report.failures},null,2));
  if(!report.passed)process.exitCode=1;
})().catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});

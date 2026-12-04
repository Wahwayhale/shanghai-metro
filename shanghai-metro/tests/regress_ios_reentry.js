'use strict';
// Desktop Chromium exercises the iOS branch; this is not a physical WebKit/Jetsam test.
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const {T,launch,artifactBaseline}=require('./lib/shmetro-browser');
const {createServer}=require('./regress_gl_startup_probe');
const {sessionFromSave}=require('../parts/65_session');
const miniapp=process.argv.includes('--miniapp');
const KEY='sm_startup_recovery_v1';
const UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
async function main(){
 const dir=fs.mkdtempSync(path.join(T.SHOTS,'ignored','ios-reentry-'+(miniapp?'miniapp-':'ordinary-')));
 const report={passed:false,miniapp,checks:[],memory:[],errors:[],expectedFailures:[],limitations:['Chromium/SwiftShader with iPhone UA and 3x DPR; actual iOS/Heybox process termination not reproduced on a device.']};
 const before=artifactBaseline();let browser,server;
 const check=(name,run)=>{run();report.checks.push(name);console.log('IOS_OK '+name);};
 try{
  let url=T.PAGE_URL;
  if(miniapp){server=createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});url='http://127.0.0.1:'+server.address().port+'/';}
  browser=await launch({width:844,height:390,dpr:3,isMobile:true,hasTouch:true});
  const page=await browser.newPage();await page.setUserAgent(UA);
  page.on('error',e=>report.errors.push('page-crash: '+e.message));
  page.on('pageerror',e=>report.errors.push(e.stack||e.message));
  const consoleReads=[];
  page.on('console',m=>{if(m.type()==='error')consoleReads.push((async()=>{
    let text=m.text();
    try { text=(await Promise.all(m.args().map(arg=>arg.evaluate(v=>v instanceof Error?v.message:String(v))))).join(' '); } catch (_) {}
    if(text.includes('IOS_REENTRY_EXPECTED_RETRY'))report.expectedFailures.push(text);else report.errors.push(text);
  })());});
  await page.evaluateOnNewDocument(()=>{
   const getContext=HTMLCanvasElement.prototype.getContext;
   window.__iosProbeContexts=[];
   HTMLCanvasElement.prototype.getContext=function(type,...args){const gl=getContext.call(this,type,...args);if(/^webgl/.test(type)&&gl&&this.id!=='scene')window.__iosProbeContexts.push(gl);return gl;};
   if(!localStorage.getItem('ios_reentry_seeded')){
    localStorage.setItem('sm_settings',JSON.stringify({quality:'high',qualityManual:true,voice:'on'}));
    localStorage.setItem('sm_career',JSON.stringify({full1:{score:81,runs:1}}));
    localStorage.setItem('sm_onboarded','1');localStorage.setItem('ios_reentry_seeded','1');
   }
  });
  async function ready(){await page.waitForFunction(()=>window.__sim?.renderer,{timeout:60000});await page.evaluate(()=>{window.__sim.G.autoQuality=false;window.__sim.G.autoDRS=false;});}
  async function driving(){await page.waitForFunction(()=>window.__sim?.G.mode==='driving',{timeout:120000});await page.waitForFunction(()=>window.__sim.startupRecovery.phase==='ready',{timeout:15000});}
  async function snapshot(label){const data=await page.evaluate(()=>{const S=window.__sim;return {startup:S.startupRecovery,quality:S.G.quality,stored:S.loadSettings().quality,post:S.usePostComposer(),composer:!!S.composer,pixels:S.renderer.domElement.width*S.renderer.domElement.height,attributes:S.renderer.getContext().getContextAttributes(),memory:{...S.renderer.info.memory},probes:window.__iosProbeContexts.map(gl=>gl.isContextLost()),route:S.routes[S.G.routeIdx]?.id};});report.memory.push({label,...data});return data;}
  async function select(id){await page.click('.route-card[data-line="'+id+'"]');await page.click('#startBtn');}
  await page.goto(url,{waitUntil:'load',timeout:180000});await ready();
  await page.waitForFunction(()=>window.__iosProbeContexts.length===1&&window.__iosProbeContexts.every(gl=>gl.isContextLost()),{timeout:10000});
  const menu=await snapshot('stored-high-menu');
  check('stored high iOS uses bounded direct rendering and releases its probe',()=>{assert.equal(menu.startup.ios,true);assert.equal(menu.stored,'high');assert.equal(menu.post,false);assert.equal(menu.composer,false);assert(menu.pixels<=2101000);assert.deepEqual(menu.probes,[true]);});
  const career=await page.evaluate(()=>localStorage.getItem('sm_career'));
  await select('1');await page.$eval('#brGo',b=>{b.click();b.click();});await driving();
  const first=await snapshot('first-driving');
  check('double start creates one service and commits only after rendered frames',()=>{assert.equal(first.route,'full1');assert.equal(first.startup.attempts,1);assert.equal(first.startup.pending,false);assert.equal(first.post,false);assert(first.pixels<=2101000);});
  const saved=await page.evaluate(()=>{const S=window.__sim;S.G.sessionSeed=424242;S.sessionStart(S.G.routeIdx);S.sessionSave(true);return localStorage.getItem('sm_session');});
  const parsedSave=sessionFromSave(saved);
  check('real day snapshot is valid before simulating process interruption',()=>assert.equal(parsedSave.ok,true,parsedSave.reason));
  await page.evaluate(({KEY,saved})=>{localStorage.setItem(KEY,JSON.stringify({version:1,pending:true,compatibility:false,attempts:1,routeId:'full1',phase:'building'}));localStorage.setItem('sm_session_v1',saved);localStorage.removeItem('sm_session');},{KEY,saved});
  await page.reload({waitUntil:'load',timeout:180000});await ready();
  const recovered=await snapshot('interrupted-reopen');
  const persisted=await page.evaluate(()=>({career:localStorage.getItem('sm_career'),session:localStorage.getItem('sm_session')}));
  check('reopen automatically recovers without clearing settings, career or session',()=>{assert.equal(recovered.startup.compatibility,true);assert.equal(recovered.attributes.antialias,false);assert.equal(recovered.stored,'high');assert(recovered.pixels<=901000);assert.equal(persisted.career,career);assert.equal(persisted.session,saved);});
  const hostRestore=await page.evaluate(saved=>{const S=window.__sim;localStorage.removeItem(S.sessionStorageKey);const result=S.applyExternalSaveSnapshot(null,saved);return {key:S.sessionStorageKey,restored:result.restoredSession||result.changed,raw:localStorage.getItem(S.sessionStorageKey)};},saved);
  check('host backup and runtime use one canonical session slot',()=>{assert.equal(hostRestore.key,'sm_session');assert.equal(hostRestore.restored,true);assert.equal(hostRestore.raw,saved);});
  await page.click('#resumeDay');await driving();
  const resumed=await page.evaluate(()=>{const S=window.__sim;S.advance(0.05);return {route:S.G.session.routeId,variant:S.G.serviceVariantId,position:S.G.s,phase:S.startupRecovery.phase,compatible:S.startupRecovery.compatibility};});
  check('actual saved service resumes and advances in compatibility mode',()=>{assert.equal(resumed.route,'full1');assert.equal(resumed.variant,'std');assert(Number.isFinite(resumed.position));assert.equal(resumed.phase,'ready');assert.equal(resumed.compatible,true);});
  await page.screenshot({path:path.join(dir,'resumed.png')});
  await page.evaluate(()=>window.__sim.renderer.forceContextLoss());
  await page.waitForFunction(()=>window.__sim.G._glLost,{timeout:10000});
  const lostReceipt=await page.evaluate(KEY=>({lost:window.__sim.G._glLost,receipt:JSON.parse(localStorage.getItem(KEY))}),KEY);
  check('context loss is retained as a recovery receipt',()=>{assert.equal(lostReceipt.lost,true);assert.equal(lostReceipt.receipt.phase,'failed');assert.equal(lostReceipt.receipt.compatibility,true);});
  await page.evaluate(()=>window.__sim.renderer.forceContextRestore());
  await page.waitForFunction(()=>!window.__sim.G._glLost,{timeout:15000});
  const loss=await snapshot('context-restored');
  check('restored context keeps direct pipeline and bounded targets',()=>{assert.equal(loss.post,false);assert.equal(loss.startup.compatibility,true);assert(loss.pixels<=901000);});
  await page.reload({waitUntil:'load',timeout:180000});await ready();
  const beforeFailure=await page.evaluate(()=>({career:localStorage.getItem('sm_career'),session:localStorage.getItem('sm_session')}));
  const injectFailure=()=>page.evaluate(()=>{const audio=window.__sim.audio,init=audio.init;audio.init=function(...args){this.init=init;throw Error('IOS_REENTRY_EXPECTED_RETRY');};});
  await select('17');await injectFailure();await page.click('#brGo');
  await page.waitForSelector('#loadActions:not(.hidden)',{timeout:10000});
  await page.screenshot({path:path.join(dir,'retry.png')});
  const failedState=await page.evaluate(()=>({mode:window.__sim.G.mode,enabled:!document.getElementById('brGo').disabled,phase:window.__sim.startupRecovery.phase}));
  check('synchronous start failure exposes retry instead of a stuck spinner',()=>{assert.equal(failedState.mode,'menu');assert.equal(failedState.enabled,true);assert.equal(failedState.phase,'failed');});
  await page.click('#loadBack');await page.waitForSelector('#menu:not(.hidden)');
  await select('17');await injectFailure();await page.click('#brGo');
  await page.waitForSelector('#loadActions:not(.hidden)');await page.click('#loadRetry');await driving();
  const retried=await snapshot('retried-line17');
  await Promise.all(consoleReads);
  const afterFailure=await page.evaluate(()=>({career:localStorage.getItem('sm_career'),session:localStorage.getItem('sm_session')}));
  check('real return/select/retry loads line 17 and preserves existing saves',()=>{assert.equal(retried.route,'full17');assert.deepEqual(afterFailure,beforeFailure);assert.equal(report.expectedFailures.length,2);});
  await page.screenshot({path:path.join(dir,'retried.png')});
  const after=artifactBaseline();check('regression does not mutate either built artifact',()=>{assert.equal(after.ordinaryHtml.sha256,before.ordinaryHtml.sha256);assert.equal(after.miniappDist.sha256,before.miniappDist.sha256);});
  assert.deepEqual(report.errors,[]);report.passed=true;
 }catch(error){report.failure=error.stack||String(error);console.error(report.failure);}
 finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,miniapp,checks:report.checks.length,errors:report.errors,failure:report.failure,output:dir}));}
 if(!report.passed)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1;});

/* Native inputs, retained service identities, original tables and real paths. */
'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const { T, launch, loadRoute, artifactBaseline } = require('./lib/shmetro-browser');
const { createServer } = require('./regress_gl_startup_probe');
const miniapp = process.argv.includes('--miniapp');
const viewport = miniapp ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, dpr: 1 };
async function main() {
  const parent = path.join(T.SHOTS, 'ignored'); fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, 'line-picker-' + (miniapp ? 'miniapp-' : 'ordinary-')));
  const report = { passed: false, complete: false, miniapp, checks: [], errors: [], failures: [], shots: [], limitations: ['Desktop SwiftShader; actual Heybox/device not tested', 'Reference images are verification sources only and are not shipped in the game'] };
  const before = artifactBaseline(); let server, browser;
  try {
    let url = T.PAGE_URL;
    if (miniapp) { server = createServer(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); url = 'http://127.0.0.1:' + server.address().port + '/'; }
    browser = await launch(viewport); const page = await browser.newPage();
    if (miniapp) await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    page.on('pageerror', e => report.errors.push(e.stack || e.message));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) report.errors.push('HTTP ' + r.status() + ': ' + r.url()); });
    await page.goto(url, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim?.renderer, { timeout: 60000 });
    const keys = await page.evaluate(() => [...document.querySelectorAll('.route-card')].map(c => c.dataset.line));
    assert.deepEqual(keys, Array.from({ length: 18 }, (_, i) => String(i + 1)).concat(['41', '51', 'CF']));
    assert.equal(await page.evaluate(() => window.__sim.routes.length), 39);
    assert.equal(await page.$eval('#statRoutes', e => e.textContent), '21');
    assert.equal(await page.evaluate(() => window.__sim.isMobileGpu), miniapp);
    const menuShot = path.join(output, 'menu.png'); await page.screenshot({ path: menuShot }); report.shots.push(menuShot);
    const covered = new Set();
    for (const key of keys) {
      await page.$eval('.route-card[data-line="' + key + '"]', c => c.click());
      await page.waitForFunction(() => !document.getElementById('briefing').classList.contains('hidden'));
      const options = await page.$eval('#brRouteSelect', e => [...e.options].map(o => o.value));
      for (const value of options) {
        await page.select('#brRouteSelect', value);
        const state = await page.evaluate(() => { const S = window.__sim, G = S.G; return { id: S.routes[G.routeIdx].id, idx: G.routeIdx, value: Number(document.getElementById('brRouteSelect').value), variants: [...document.querySelectorAll('#brServiceGroup button')].map(b => b.dataset.v), variant: G.briefVariant, reverse: G.briefReverse, chosen: [...document.querySelectorAll('.route-card.on')].map(c => c.dataset.line) }; });
        assert.equal(state.idx, Number(value)); assert.equal(state.value, state.idx);
        assert(state.variants.includes(state.variant)); assert.equal(state.reverse, false); assert.deepEqual(state.chosen, [key]); covered.add(state.id);
      }
      await page.select('#brRouteSelect', options[0]);
      const state = await page.evaluate(() => { const r=document.querySelector('#briefing .modal').getBoundingClientRect();return {hours:document.getElementById('brOperatingHours').textContent,stock:document.getElementById('brStock').textContent,hasReferenceImage:!!document.getElementById('brOperationTable'),fits:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,overflow:document.documentElement.scrollWidth>innerWidth};});
      assert(!state.hasReferenceImage);assert(state.hours.includes('–'));assert(state.fits);assert(!state.overflow);
      const vmax=key==='CF'?431:key==='51'?160:key==='16'?120:['11','17'].includes(key)?100:80;
      assert(state.stock.includes('最高 '+vmax+' km/h'));
      if(['5','11','16'].includes(key)){const file=path.join(output,'selection-'+key+'.png');await page.screenshot({path:file});report.shots.push(file);}
      await page.click('#brBack');
      report.checks.push({name:'line',key,options:options.length,...state});
    }
    assert.equal(covered.size, 39);
    await page.type('#routeSearch', '闵行开发区');
    await page.waitForFunction(() => document.querySelectorAll('.route-card').length === 1);
    assert.equal(await page.$eval('.route-card', e => e.dataset.line), '5');
    await page.click('#routeSearch'); await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelectorAll('.route-card').length === 21);
    await page.click('.route-card[data-line="5"]');
    await page.click('#brDirGroup button[data-v="rev"]'); await page.click('#brGo');
    await page.waitForFunction(() => window.__sim.G.mode === 'driving', { timeout: 180000 });
    const mainLine = await page.evaluate(() => {
      const S = window.__sim, G = S.G; G.paused = true;
      if (G.onboardOpen) S.onboardFinish();
      Math.random = () => 1;
      for (let i = 0; i < 30; i++) S.advance(1 / 120);
      return { route: S.routeDef.id, variant: S.routeDef.serviceVariantId, reverse: G.briefReverse, names: S.path.stations.map(st => st.zh), runCount: S.routeDef.officialRunTimes.length, finite: Number.isFinite(G.s) && Number.isFinite(G.v) && Number.isFinite(G.clock) };
    });
    assert.equal(mainLine.route, 'full5'); assert.equal(mainLine.variant, 'std'); assert(mainLine.reverse); assert(mainLine.finite);
    assert.equal(mainLine.names.length, 15); assert.equal(mainLine.names[0], '莘庄'); assert.equal(mainLine.names.at(-1), '奉贤新城'); assert.equal(mainLine.runCount, 14); assert(!mainLine.names.includes('闵行开发区'));
    report.checks.push({ name: 'actual-main-line', ...mainLine });
    const mainWindow=await page.evaluate(()=>{const S=window.__sim;return {operation:S.routeDef.operating,outside:S.path.timetable.services.filter(s=>s.startSec<S.routeDef.operating.first||s.startSec>S.routeDef.operating.last).length};});
    assert.equal(mainWindow.outside,0);report.checks.push({name:'main-line-window',...mainWindow});
    await loadRoute(page,'full51');
    const airport=await page.evaluate(()=>{const S=window.__sim,services=S.path.timetable.services;return {first:S.routeDef.operating.first,last:S.routeDef.operating.last,gaps:services.slice(1).map((s,i)=>s.startSec-services[i].startSec),hours:document.getElementById('brOperatingHours').textContent};});
    assert.equal(airport.first,21600);assert.equal(airport.last,80100);assert(airport.gaps.length>4&&airport.gaps.every(g=>g===900));report.checks.push({name:'airport-15-minute-services',...airport});
    const reserved=await page.evaluate(()=>{const S=window.__sim,G=S.G;G.paused=true;G.clock=8*3600;G.s=S.path.stations[3].stopS;G.v=0;G.stopState='dwell';for(const ai of S.aiTrains)ai.dead=true;S.path.aiNextDeparture[1]=G.clock+120;S.path.aiNextDeparture[-1]=G.clock+900;S.advance(1/120);const ai=S.aiTrains.find(a=>!a.dead&&a.dir===1&&a.entryGap!=null);if(!ai)return {reserved:false};const slot=S.path.aiNextDeparture[1],no=ai.carNo;S.advance(60);return {reserved:true,no,same:S.aiTrains.filter(a=>!a.dead&&a.dir===1&&a.entryGap!=null).map(a=>a.carNo),state:ai.state,entryGap:ai.entryGap,slot,after:S.path.aiNextDeparture[1],earliest:ai.service.stops[0].dep,clock:G.clock};});
    assert(reserved.reserved);assert.deepEqual(reserved.same,[reserved.no]);assert(reserved.entryGap!=null);assert.equal(reserved.state,'dwell');assert.equal(reserved.after,reserved.slot);assert(reserved.earliest>=reserved.slot);assert(reserved.clock<reserved.slot);report.checks.push({name:'real-ai-reserved-without-early-or-duplicate-departure',...reserved});
    await loadRoute(page,'full16',{variant:'express'});
    const express=await page.evaluate(()=>{const S=window.__sim;return {departures:S.routeDef.operating.departures,stops:S.path.playerService.stops.map(st=>({idx:st.idx,arr:st.arr,dep:st.dep})),table:S.path.timetable.services.map(s=>s.startSec)};});
    assert(!express.departures.includes(7*3600+30*60));assert.equal(express.stops.at(-1).arr,7*3600+46*60);assert(express.table.every(t=>express.departures.includes(t)));report.checks.push({name:'actual-express-timetable',...express});
    const closed=await page.evaluate(()=>{const S=window.__sim,G=S.G;G.clock=22*3600;G.paused=true;const before=S.path.aiNextNo;for(const ai of S.aiTrains)ai.dead=true;S.advance(1);return {before,after:S.path.aiNextNo};});
    assert.equal(closed.before,closed.after);report.checks.push({name:'no-ai-origin-dispatch-after-last',...closed});
    const after = artifactBaseline();
    assert.equal(after.ordinaryHtml.sha256, before.ordinaryHtml.sha256); assert.equal(after.miniappDist.sha256, before.miniappDist.sha256);
    report.artifactsUnchanged = true; assert.deepEqual(report.errors, []);
    report.complete = true; report.passed = true;
  } catch (error) { report.failures.push(error.stack || String(error)); }
  finally {
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, complete: report.complete, miniapp, checks: report.checks.length, errors: report.errors, failures: report.failures, output }));
  }
  if (!report.passed) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });

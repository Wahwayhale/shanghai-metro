/* Run after miniapp/npm run build. Runtime gate is stripped in HTTP responses only. */
'use strict';
const assert = require('assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const DIST = path.resolve(T.ROOT, 'miniapp/dist');
const ENTRY = path.join(DIST, 'index.html');
const hash = () => crypto.createHash('sha256').update(fs.readFileSync(ENTRY)).digest('hex');
function previewHtml(html) {
  html = html.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '');
  html = html.replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '');
  return html.replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/,
    (_, src) => '<script type="module" src="' + src + '"></script>');
}
(async () => {
  const before = hash(), errors = [], bad = [], warnings = [];
  let browser;
  const server = http.createServer((req, res) => {
    try {
      const u = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      // Chrome probes favicon even though the miniapp intentionally has no browser icon link.
      if(u === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const file = path.resolve(DIST, '.' + (u === '/' ? '/index.html' : u));
      if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      const ext = path.extname(file);
      const mime = { '.html':'text/html; charset=utf-8', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml' };
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      if (file === ENTRY) res.end(previewHtml(fs.readFileSync(file, 'utf8')));
      else fs.createReadStream(file).pipe(res);
    } catch (error) { res.writeHead(500); res.end(String(error)); }
  });
  try {
    assert(fs.existsSync(ENTRY), 'Build the miniapp before running its artifact regression');
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new', args: T.launchArgs(['--autoplay-policy=no-user-gesture-required']), protocolTimeout: 240000 });
    const page = await browser.newPage();
    await page.setViewport({ width:844, height:390, deviceScaleFactor:2, isMobile:true, hasTouch:true });
    await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); else if (message.type() === 'warning') warnings.push(message.text()); });
    page.on('response', response => { if(response.status() >= 400) bad.push(response.status() + ' ' + response.url()); });
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil:'load', timeout:180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout:60000 });
    await page.evaluate(async () => {
      const S=window.__sim, G=S.G;
      G.singleSeed=161602; G.autoQuality=false; G.autoDRS=false; G.quality='low'; G.playMode='single'; G.dutyLocked=false; G.mode='loading'; G.paused=true;
      await S.buildService(S.routes.findIndex(r=>r.id==='full16'), false, {variantId:'std'});
      S.beginDriving(); if(G.onboardOpen) S.onboardFinish(); G.paused=true;
      S.snapTrain(); S.snapCam();
    });
    await page.waitForFunction(() => {
      const tr=window.__sim.train; let ready=true;
      tr.group.traverse(o=>{if(o.material && o.material.map && o.material.map.name.endsWith('-original-atlas')) { const image=o.material.map.image; if(!image || !image.width || image.complete===false)ready=false; }});
      return ready && tr._l16Displays && tr._l16Displays.fontStatus==='loaded' && tr._l16Destination && tr._l16Destination.fontStatus==='loaded';
    }, { timeout:60000 });
    const checks = await page.evaluate(() => {
      const S=window.__sim, tr=S.train, lcd=tr._l16Displays, destination=tr._l16Destination;
      const expect=(ok,message)=>{if(!ok)throw new Error(message);};
      expect(S.isMobileGpu, 'The actual miniapp must use its mobile rendering branch');
      expect(tr.line.model==='L16' && tr.cars.length===6 && tr.spec.carLen===24 && tr.spec.carW===2.5125, 'Original model/dimensions missing in miniapp');
      expect(lcd.screens.length===2 && lcd.cars.size===6, 'LCD ownership/count differs in miniapp');
      const atlas=new Set(); tr.group.traverse(o=>{if(o.material && o.material.map && o.material.map.name.endsWith('-original-atlas'))atlas.add(o.material.map);});
      expect(atlas.size===1 && [...atlas].every(t=>t.image.width===4096 && t.image.height===4096), 'Original atlas was resampled or duplicated');
      const types=[...new Set(destination.meshes.map(item=>item.mesh.userData.l16DisplayType))];
      expect(types.includes('DESTINATION') && types.includes('NEXT_STATION_UK'), 'Original destination/next-station display types missing');
      const ink=canvas=>{const p=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let n=0;for(let i=0;i<p.length;i+=4)if(p[i]>120 && p[i]>p[i+2]+60)n++;return n;};
      // Long scrolling messages can start outside the clipped panel; sample their actual animation.
      const inkPeaks=new Map([...destination.screens.values()].map(screen=>[screen,0]));
      for(let sample=0;sample<24;sample++){tr.update(S.G.s,S.G.v,.25);for(const screen of destination.screens.values())inkPeaks.set(screen,Math.max(inkPeaks.get(screen)||0,ink(screen.canvas)));}
      expect([...inkPeaks.values()].every(count=>count>10), 'Blank original dynamic display across its scrolling cycle');
      const original=tr.destination, before=[...destination.screens.values()].map(screen=>screen.text).join('|');
      tr.setDestination(tr.route.stations[0]);
      const changed=[...destination.screens.values()].map(screen=>screen.text).join('|');
      expect(before!==changed, 'setDestination did not refresh dynamic displays'); tr.setDestination(original);
      const leaves=tr.doorSets.flatMap(ds=>ds.l16.leaves); tr.doorSide=1; tr.setDoorT(1);
      expect(leaves.filter(l=>l.side===1).every(l=>Math.abs(Math.abs(l.mesh.position.z)-.875)<1e-6), 'Mobile original door leaves do not open');
      expect(leaves.filter(l=>l.side===-1).every(l=>Math.abs(l.mesh.position.z)<1e-6), 'Mobile opens the wrong door side');
      S.renderer.render(S.scene,S.camera); expect(S.renderer.getContext().getError()===0, 'Mobile shader/UV compilation failed');
      return {model:tr.line.model,cars:tr.cars.length,carLen:tr.spec.carLen,carW:tr.spec.carW,mobile:S.isMobileGpu,post:S.usePostComposer(),font:lcd.fontStatus,slots:[...lcd.cars.values()].reduce((n,c)=>n+c.meshes.reduce((m,o)=>m+o.geometry.index.count/6,0),0),atlas:[...atlas].map(t=>[t.image.width,t.image.height]),displayTypes:types,displayCount:destination.meshes.length,ink:[...destination.screens.values()].map(s=>ink(s.canvas)),destinationChanged:before!==changed};
    });
    const audio = await page.evaluate(async () => {
      const S=window.__sim, a=S.audio; a.init(); a.pausePA(false); if(a.ctx.state==='suspended')await a.ctx.resume();
      const st={stockModel:'L16',stockKey:S.train.group.uuid,speed:8,traction:.7,brake:0,vvvfProfile:'CRRC_PM',s:0};
      const audioDeadline=performance.now()+40*120+600;
      for(let i=0;i<40;i++){a.update(1/60,st);await new Promise(r=>setTimeout(r,120));const d=S.l16AudioStatus();if(d.failed)throw new Error(d.diag);if(d.active && d.voices>0)break;}
      // Gain automation follows the audio clock, which may lag wall time at startup.
      // Keep the original decode + settle wall budget and the strict gain threshold.
      const settleStart=a.ctx.currentTime, settleWallStart=performance.now();
      while(a.ctx.currentTime-settleStart<.6){
        if(performance.now()>=audioDeadline)throw new Error('Audio clock did not advance through the 600ms gain settle: '+JSON.stringify({state:a.ctx.state,audioSeconds:a.ctx.currentTime-settleStart,wallMs:performance.now()-settleWallStart}));
        await new Promise(r=>setTimeout(r,20));
      }
      const settled={state:a.ctx.state,audioSeconds:a.ctx.currentTime-settleStart,wallMs:performance.now()-settleWallStart};
      const active=S.l16AudioStatus();
      if(!active.active || !active.voices || active.failed)throw new Error('No decoded original Vorbis voice: '+JSON.stringify(active));
      if(a.motorGain.gain.value>.001 || a._legacyBus.gain.value>.001)throw new Error('Original samples overlap synthetic motors '+JSON.stringify({motor:a.motorGain.gain.value,legacy:a._legacyBus.gain.value,settled}));
      a.pausePA(true); await new Promise(r=>setTimeout(r,180));const stopped=S.l16AudioStatus();
      if(stopped.voices!==0 || stopped.active)throw new Error('Mobile pause left original sample voices alive');
      return {active,stopped,legacy:a._legacyBus.gain.value,motor:a.motorGain.gain.value,settled};
    });
    await page.screenshot({path:path.join(T.SHOTS,'l16_miniapp_regress.png')});
    assert.deepEqual(errors, [], 'Miniapp browser errors: '+JSON.stringify({bad,warnings})); assert.deepEqual(bad, [], 'Miniapp resource failures'); assert.equal(hash(), before, 'The test modified the released runtime gate');
    console.log(JSON.stringify({passed:true,viewport:[844,390,2],checks,audio,errors,bad,warnings,gateUnchanged:true,host:'desktop Chrome emulating Android; not a real Heybox host'},null,2));
  } finally { if(browser)await browser.close(); await new Promise(resolve=>server.close(resolve)); assert.equal(hash(),before,'Released HTML changed during test'); }
})().catch(error=>{console.error(error.stack||String(error));process.exitCode=1;});

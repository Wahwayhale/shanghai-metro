const puppeteer=require('puppeteer-core');const path=require('path');
const EDGE = require('./testenv').CHROME;
const base = require('./testenv').ROOT;
const file='file:///'+path.resolve(base+'/上海地铁模拟驾驶.html').replace(/\\/g,'/');
(async()=>{
const b=await puppeteer.launch({executablePath:EDGE,headless:'new',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'],defaultViewport:{width:1280,height:720}});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(file,{waitUntil:'load',timeout:90000});
await new Promise(r=>setTimeout(r,2000));
await p.click('#startBtn');await new Promise(r=>setTimeout(r,400));await p.click('#brGo');
for(let i=0;i<90;i++){await new Promise(r=>setTimeout(r,1200));if(await p.evaluate(()=>window.__sim.G.mode)==='driving')break;}
await new Promise(r=>setTimeout(r,1500));
await p.evaluate(()=>{ const S=window.__sim; if(S.G.onboardOpen) S.onboardFinish(); });
// 站台中央看向列车
await p.evaluate(()=>{
  const S=window.__sim;const V=S.camera.position.constructor;
  const g=S.stationObjs[0].group; g.updateMatrixWorld(true);
  const pos=g.localToWorld(new V(1.6,2.3,-16));
  const look=g.localToWorld(new V(-5.7,2.0,4));
  S.setFreeCam([pos.x,pos.y,pos.z],[look.x,look.y,look.z],62);
});
await new Promise(r=>setTimeout(r,2600));
await p.screenshot({path:base+'/shanghai-metro/shots/is_platform_optimized.png'});
// 站台扶梯与站厅天井全景
await p.evaluate(()=>{
  const S=window.__sim;const V=S.camera.position.constructor;
  const g=S.stationObjs[0].group; g.updateMatrixWorld(true);
  const pos=g.localToWorld(new V(2.1,2.5,33));
  const look=g.localToWorld(new V(-0.6,3.2,52));
  S.setFreeCam([pos.x,pos.y,pos.z],[look.x,look.y,look.z],66);
});
await new Promise(r=>setTimeout(r,2400));
await p.screenshot({path:base+'/shanghai-metro/shots/is_wide_optimized.png'});
console.log('ERR',JSON.stringify(errs.slice(0,4)));
await b.close();})().catch(e=>{console.error('FATAL',e.message);process.exit(1)});

const http=require('http'),fs=require('fs'),path=require('path'),puppeteer=require('puppeteer-core');
const DIST=process.argv[2];
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]);const f=path.join(DIST,u==='/'?'index.html':u);
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end('nf');return;}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 await new Promise(r=>server.listen(0,r));const port=server.address().port;
 const b=await puppeteer.launch({executablePath:process.argv[3],headless:'new',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
 const p=await b.newPage();await p.setViewport({width:1280,height:800});
 const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,300)));
 await p.goto('http://127.0.0.1:'+port+'/',{waitUntil:'load',timeout:60000});
 await wait(7000);
 await p.evaluate(()=>{const btn=document.querySelector('#startBtn')||[...document.querySelectorAll('button')].find(x=>/开始值乘/.test(x.textContent));btn&&btn.click();});
 await wait(2500);
 const step2=await p.evaluate(()=>{const btns=[...document.querySelectorAll('#brief button, .modal button, button')].filter(x=>/开始值乘/.test(x.textContent));if(!btns.length)return {found:0};btns[btns.length-1].click();return {found:btns.length,id:btns[btns.length-1].id};});
 await wait(12000);
 const st=await p.evaluate(()=>({
   menuHidden:document.querySelector('#menu')?.classList.contains('hidden'),
   onboardOpen:document.querySelector('#onboard')?!document.querySelector('#onboard').classList.contains('hidden'):null,
   hud:!!document.querySelector('#hud')&&!document.querySelector('#hud').classList.contains('hidden'),
   speed:window.__metro?window.__metro.state().v:null,
   fps:window.__metro?window.__metro.fps:null,
 }));
 await p.screenshot({path:process.argv[4]});
 await b.close();server.close();
 console.log(JSON.stringify({step2,st,errs:errs.slice(0,6)},null,1));
})().catch(e=>{console.error('FATAL',e.message);process.exit(1);});
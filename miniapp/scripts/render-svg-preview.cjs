const fs=require('fs'),path=require('path'),puppeteer=require('puppeteer-core');
const svgPath=process.argv[2], outPath=process.argv[3], size=Number(process.argv[4]||400);
(async()=>{
  const svg=fs.readFileSync(svgPath,'utf8');
  const html='<!doctype html><html><body style="margin:0;background:#1b1f24;display:flex;align-items:center;justify-content:center;width:'+size+'px;height:'+size+'px">'+svg+'</body></html>';
  const b=await puppeteer.launch({executablePath:process.argv[5],headless:'new',args:['--no-sandbox','--force-device-scale-factor=2']});
  const p=await b.newPage();
  await p.setViewport({width:size,height:size,deviceScaleFactor:2});
  await p.setContent(html,{waitUntil:'load'});
  await new Promise(r=>setTimeout(r,300));
  await p.screenshot({path:outPath,omitBackground:true});
  await b.close();
  console.log('rendered',outPath,fs.statSync(outPath).size,'B');
})().catch(e=>{console.error('FATAL',e.message);process.exit(1)});
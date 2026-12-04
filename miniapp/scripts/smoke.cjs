const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const DIST = process.argv[2];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(DIST, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await puppeteer.launch({ executablePath: process.argv[3], headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  const bad = [], errs = [];
  page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 160)); });
  page.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'load', timeout: 60000 });
  await new Promise(r => setTimeout(r, 9000));
  const state = await page.evaluate(() => ({
    canvasSize: (() => { const c = document.querySelector('canvas'); return c ? [c.width, c.height] : null; })(),
    menuVisible: !!document.querySelector('#menu') && !document.querySelector('#menu').classList.contains('hidden'),
    startBtn: !!document.querySelector('#startDrive, [data-start]'),
    fps: window.__metro && window.__metro.fps,
    hb: !!window.__HB_SDK__,
  }));
  await page.screenshot({ path: path.join(process.env.OUT || DIST, 'smoke.png') });
  await browser.close(); server.close();
  console.log(JSON.stringify({ state, bad: bad.slice(0, 6), errs: errs.slice(0, 5) }, null, 1));
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

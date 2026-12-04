/* 本地冒烟用：移除 runtime gate，改为普通 module 脚本，便于在浏览器直开 dist */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
const p = join(dir, 'index.html');
let h = readFileSync(p, 'utf8');
h = h.replace(/<script data-heybox-runtime-gate="[^"]*"[\s\S]*?<\/script>/, '');
h = h.replace(/<style data-heybox-runtime-gate="[^"]*"[^>]*>[\s\S]*?<\/style>/, '');
h = h.replace(/<script type="text\/heybox-runtime-gated"[^>]*data-heybox-runtime-gate-src="([^"]+)"[^>]*><\/script>/,
  (m, src) => `<script type="module" src="${src}"></script>`);
writeFileSync(p, h);
console.log('[strip] gate removed, module script present:', /<script type="module" src="\.\/assets\//.test(h));

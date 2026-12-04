/* 生成小程序图标与封面（无第三方依赖，纯 PNG 编码） */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'assets');
mkdirSync(out, { recursive: true });

const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = buf => {
  let c = -1;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const LINE = [140, 198, 63];   // 1 号线主题绿
const INK = [10, 18, 6];

function draw(w, h, paint) {
  const buf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y, w, h);
    const i = (y * w + x) * 3;
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
  }
  return buf;
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));

/* 图标：200×200，深色底 + 线路圆环 + 贯穿线 */
const icon = png(200, 200, draw(200, 200, (x, y, w, h) => {
  const cx = w / 2, cy = h / 2;
  const r = Math.hypot(x - cx, y - cy);
  const bg = mix([6, 9, 12], [16, 26, 20], (x / w) * 0.6 + (y / h) * 0.4);
  if (Math.abs(r - 52) < 7) return LINE;
  if (Math.abs(y - cy) < 5 && Math.abs(x - cx) < 74) return LINE;
  if (Math.abs(x - cx) < 6 && Math.abs(y - cy) < 74) return LINE;
  if (r > 96) return mix(bg, INK, 0.4);
  return bg;
}));

/* 封面：1280×720，路线图风格 */
const cover = png(1280, 720, draw(1280, 720, (x, y, w, h) => {
  const t = x / w;
  const bg = mix([4, 7, 9], [12, 20, 26], t * 0.8);
  const grid = (x % 64 < 1 || y % 64 < 1) ? 6 : 0;
  // 一条斜向线路 + 站点
  const y0 = h * 0.62 - x * 0.18;
  const d = Math.abs(y - y0);
  if (d < 6) return LINE;
  for (let i = 0; i < 6; i++) {
    const sx = 180 + i * 190, sy = h * 0.62 - sx * 0.18;
    if (Math.hypot(x - sx, y - sy) < 13) return Math.abs(Math.hypot(x - sx, y - sy) - 9) < 4 ? [10, 18, 6] : [235, 245, 230];
  }
  return bg.map(v => Math.min(255, v + grid));
}));

writeFileSync(join(out, 'icon.png'), icon);
writeFileSync(join(out, 'cover.png'), cover);
console.log('[assets] icon.png', icon.length, 'B | cover.png', cover.length, 'B');

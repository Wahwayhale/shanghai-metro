'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadRuntimeData, buildNetworkBaseline } = require('../../scripts/shmetro-network');

const source = fs.readFileSync(path.resolve(__dirname, '../../parts/30_materials.js'), 'utf8');
const begin = source.indexOf('function texStationSign('), end = source.indexOf('function texLineDiagram(', begin);
assert(begin >= 0 && end > begin, 'Station sign function boundaries must exist');
let pass = 0;
const test = (name, run) => { try { run(); pass++; } catch (error) { error.message = name + ': ' + error.message; throw error; } };
const cache = new Map();
const widthOf = (text, font) => {
  const size = Number((font.match(/([\d.]+)px/) || [])[1]);
  return [...String(text)].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : .62), 0) * size;
};
const context = vm.createContext({
  TEX_CACHE: cache, TAU: Math.PI * 2, mobileTexScale: () => 1,
  cv2d: (width, height) => {
    const canvas = { width, height, texts: [] };
    const state = { font: '10px sans-serif', textAlign: 'start',
      measureText(text) { return { width: widthOf(text, this.font) }; },
      fillText(text, x, y, maxWidth) { canvas.texts.push({ text: String(text), x, y, maxWidth, font: this.font, align: this.textAlign, measured: widthOf(text, this.font) }); },
      createLinearGradient() { return { addColorStop() {} }; }
    };
    const ctx = new Proxy(state, { get(target, key) { return key in target ? target[key] : () => {}; } });
    return [canvas, ctx];
  },
  toTex: image => ({ image })
});
vm.runInContext(source.slice(begin, end), context);
const render = (station, line, direction) => { cache.clear(); return context.texStationSign(station, line, direction).image.texts; };
const bounds = text => {
  const width = Number.isFinite(text.maxWidth) ? Math.min(text.measured, text.maxWidth) : text.measured;
  const left = text.align === 'center' ? text.x - width / 2 : text.align === 'right' ? text.x - width : text.x;
  return { left, right: left + width };
};
const runtime = loadRuntimeData(), baseline = buildNetworkBaseline(runtime);
let visited = 0;
test('all 532 current line-station names and translations fit their original columns', () => {
  for (const entry of baseline.stations) {
    const matchesLine = item => String(item.lineNo) === entry.lineNo;
    const line = runtime.lines.find(item => matchesLine(item) && item.stations.some(st => st.zh === entry.name)) || runtime.lines.find(matchesLine);
    assert(line, entry.id);
    const station = line.stations.find(item => item.zh === entry.name) || runtime.routes.filter(route => matchesLine(runtime.lines[route.line])).flatMap(route => route.stations || []).find(item => item.zh === entry.name);
    assert(station, entry.id);
    const texts = render(station, line, '虹桥2号航站楼');
    const zh = texts.find(item => item.x === 268), en = texts.find(item => item.x === 272);
    assert.equal(zh.text, station.zh); assert.equal(en.text, (station.en || station.zh).toUpperCase());
    for (const text of [zh, en]) { assert(Number.isFinite(text.maxWidth)); assert(bounds(text).left >= 268); assert(bounds(text).right <= 1036 + 1e-6, entry.id + ' overlaps direction'); }
    assert(texts.every(item => Number.isFinite(item.measured) && item.measured >= 0));
    visited++;
  }
  assert.equal(visited, 532);
});
test('shared, APM, suburban and maglev badges remain complete within the left column', () => {
  for (const line of runtime.lines) {
    const texts = render(line.stations[0], line, '长方向测试站');
    for (const text of texts.filter(item => item.x === 110)) { assert(bounds(text).left >= 12 - 1e-6); assert(bounds(text).right <= 208 + 1e-6); }
    assert.equal(texts.find(item => item.y === 195).text, line.badge);
  }
});
const sample = runtime.lines[0], station = { zh: '上海超长车站名称完整显示测试', en: 'A VERY LONG INTERNATIONAL AIRPORT TERMINAL INTERCHANGE STATION' };
test('long destination is fitted without deleting characters or covering the arrow', () => {
  const direction = '浦东国际机场超长终点方向测试';
  const texts = render(station, sample, direction), text = texts.find(item => item.y === 198);
  assert.equal(text.text, direction); assert(bounds(text).left >= 1096 - 1e-6); assert(bounds(text).right <= 1388);
  assert(Number((text.font.match(/([\d.]+)px/) || [])[1]) < 54);
});
test('long bilingual names reduce their font size and remain complete', () => {
  const texts = render(station, sample, '莘庄');
  const zh = texts.find(item => item.x === 268), en = texts.find(item => item.x === 272);
  assert.equal(zh.text, station.zh); assert.equal(en.text, station.en);
  assert(zh.measured <= zh.maxWidth && en.measured <= en.maxWidth);
});
test('a sign without direction uses its wider station column', () => {
  const withDirection = render(station, sample, '莘庄').find(item => item.x === 268);
  const without = render(station, sample, null), name = without.find(item => item.x === 268);
  assert(name.maxWidth > withDirection.maxWidth); assert(bounds(name).right <= 1496); assert(!without.some(item => item.y === 198));
});
test('same content reuses the texture but a changed direction has its own content', () => {
  cache.clear();
  const a = context.texStationSign(station, sample, '莘庄');
  assert.equal(context.texStationSign(station, sample, '莘庄'), a);
  const b = context.texStationSign(station, sample, '富锦路');
  assert.notEqual(a, b); assert(b.image.texts.some(item => item.text === '富锦路'));
});
console.log(JSON.stringify({ pass, fail: 0, stations: visited, lineRecords: runtime.lines.length }));

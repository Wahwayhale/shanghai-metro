/* SHMETRO Java2D RMG -> Canvas 2D port. This file owns no scene objects or shared textures.
 * Source commands are transcribed from archived class bytecode; source fonts are NOT embedded.
 * Runtime route/platform data, font rasterization and bounded bitmap resolution are explicit adapters.
 */
'use strict';

const SHMETRO_P4_SOURCE_RMG_SPEC = Object.freeze({
  schema: 1,
  sourceRoot: 'assets/shmetro-source/raw/com/xhg78999/shmetro/',
  classes: Object.freeze({
    top: Object.freeze({ path: 'render/RenderShanghaiPSDTop.class', sha256: '305b49efc567e4d793aa9b74e4de84bb84ce88e74489843b594b5b3fba1b97b1', methods: ['render', 'getTextureNumber', 'getRenderType', 'getShadingColor', 'lambda$render$2'] }),
    blockTop: Object.freeze({ path: 'blocks/BlockShanghaiPSDTop.class', sha256: '3c9ddcdd1138ffb18b0575a0fa0ea46394f202454bf96343363e6bf164ca8187', methods: ['getActualState', 'setState'] }),
    glass: Object.freeze({ path: 'blocks/BlockShanghaiPSDGlass.class', sha256: '942e82674ee1dd60ac6e7a51dc0d2923326359b9aa00cbc60f0ee065c35ab311', methods: ['<init>', 'method_8389'] }),
    route: Object.freeze({ path: 'rmg/RMGMain.class', sha256: 'd26fcf7449e3c599cd016e61418d332fb32ce36858c78727adaf119ddc5e5132', methods: ['getRunin', 'getDestination', 'getRailMap', 'getRuninCache', 'getDestinationCache', 'getRailMapCache'] }),
    runin: Object.freeze({ path: 'rmg/generator/SHRunin.class', sha256: 'c50edbe55dfc6f0cb827b54d91e9b6c22f9aeb56c6b96c78369b0e0b01d5168b', methods: ['generate', 'drawGeneralStation', 'drawCurrentText', 'drawPrevStn', 'drawNextStn'] }),
    destination: Object.freeze({ path: 'rmg/generator/SHDestination.class', sha256: 'ae5e0536acfe12abd0face5df6102e3636335ae9db781c4ef507cbdc7dcb9a45', methods: ['generate', 'draw', 'drawLineBig', 'drawPlatformId'] }),
    railmap: Object.freeze({ path: 'rmg/generator/SHRouteMap.class', sha256: '16a5599468fc87a2721d809e6d93faa1a3a54e28e8316c4f739e6f0853a7670a', methods: ['generate', 'drawMap', 'drawStationBricks', 'drawStation', 'drawTransferBricks', 'calculateInterval'] }),
    loop: Object.freeze({ path: 'rmg/generator/SHRouteMapLoopline.class', sha256: '2389e97df1938b24d70a48f10f9d22ea5a4d421119ab7a66e1bfe6e4c460fdad', methods: ['generate', 'drawMap', 'drawStationBricks', 'drawSubGraphics', 'drawStationVLeft', 'drawStationVRight', 'drawStation', 'drawTransferBricks', 'getLeftAndRight', 'calculateIntervalUp'] }),
    graphicsHelper: Object.freeze({ path: 'resource/GraphicsHelper.class', sha256: '87520bccd11f1152ccd2f5fd9173c9c3538ebd8222edc5f41043488b3a5f417a', methods: ['pasteImage', 'drawImageTextAlign', 'measureImageText', 'foreground'] }),
    stringUtil: Object.freeze({ path: 'utils/StringUtil.class', sha256: 'c63851a47ff3e03e3061892f0a4df2f7d38ca21e2b6f17e44c5d19f67177c90b', methods: ['getCjkMain', 'getEngMain'] }),
    cache: Object.freeze({ path: 'resource/GraphicsCache.class', sha256: '79061f3c34c5e3d520e1dbf3588ea2cf132b445739169fc6be3be98744b9d65a', methods: ['getResource', 'lambda$getResource$2', 'reloadDynamic'] })
  }),
  bitmap: Object.freeze({ height: 400, runinWidth: 1816, background: 'transparent ARGB (BufferedImage type 2)', nativeWidth: 'RUNIN:1816; destination/railmap:(int)((L+R+1-2/128)/(7/16)*400)', defaultMaxWidth: 1536 }),
  topFace: Object.freeze({ topPadding: .46875, bottomPadding: .09375, sidePadding: .0078125, z: .121875, transformedY: [.09375, .53125], transformedCenterY: .3125, height: .4375, quadsPerBlock: 1, blankAndSingleSuppressed: true, queue: 'EXTERIOR', scheduleBoolean: false, light: 'render packed-light argument', normal: 'facing.opposite', transparentWhiteFieldUnused: true }),
  unusedTopConstants: Object.freeze({ COLOR_STRIP_START: .90625, COLOR_STRIP_END: .9375, END_FRONT_OFFSET: '1/(MathHelper.field_15724*16)', BOTTOM_DIAGONAL_OFFSET: '((float)Math.sqrt(3)-1)/32', ROOT_TWO_SCALED: 'MathHelper.field_15724/16', BOTTOM_END_DIAGONAL_OFFSET: 'END_FRONT_OFFSET-BOTTOM_DIAGONAL_OFFSET/MathHelper.field_15724', renderUse: 'none: these constants do not generate extra Top geometry' }),
  direction: Object.freeze({ a: '(property & 1)>0: left-facing artwork', b: 'property>1: source station-order bit', destinationFirst: 'a===b', linearReverse: '!b', loopReverse: '!b (generate negates b before drawMap)', sourceDefaultProperty: 0, canvasDefault: 'a=false; b derived from actual travel direction and the provided station-order basis' }),
  quirks: Object.freeze({ rotation: 'Source Graphics2D.rotate receives literal +/-45.0 RADIANS; Canvas uses the same literal, not PI/4.', foreground: '0.299*R+0.587*G+0.514*B < 0.5 ? black : white; channels are not normalized.', runinNullGates: 'Original drawPrevStn/drawNextStn gates and per-side station selection are retained.', topColorBand: 'Bands are texture pixels, not COLOR_STRIP_* geometry.' }),
  images: Object.freeze(['shmetro:textures/rendering/arrow_left.png', 'shmetro:textures/rendering/arrow_right.png', 'shmetro:textures/rendering/loopline_left.png', 'shmetro:textures/rendering/loopline_right.png']),
  imageSources: Object.freeze({
    'shmetro:textures/rendering/arrow_left.png': '7b1824d90e4c5a340824b7b1bb24a180ba7c4d4ca4e6b8a3149c03f868ef8646',
    'shmetro:textures/rendering/arrow_right.png': '2288f69c867462dfb7f59895ee6bf80257c0e6bdfff41e1af52d02a0758662af',
    'shmetro:textures/rendering/loopline_left.png': '69eb95af42b32667310b6a355f6db2e93ba061f34fb62a31c3c7078480318065',
    'shmetro:textures/rendering/loopline_right.png': 'f3cab36dc121cfb3b4458d7fdbb84d1fa7cba59f233725bf4392025ea3591df1'
  }),
  drawing: Object.freeze({
    runin: Object.freeze({ currentCjk: [908,250,112], currentLatin: [908,300,36], neighborCjk: [273,48], neighborLatin: [301,24], neighborTitleY: 215, leftX: 30, rightX: 1786, titleCjkSize: 22, titleLatinSize: 12, colorBandY: 353, colorBandHeight: 12 }),
    destination: Object.freeze({ directionCjkY: 277, directionCjkSize: 70, directionLatinY: 310, directionLatinSize: 25, arrowLeft: [162,223], arrowRight: ['width-289',223], lineBadgeY: 190, platformTranslate: ['width/2-102',180], platformOval: [-60,20,120,120] }),
    linear: Object.freeze({ markerY: 341, markerSize: [12,24], stationTagY: 383, firstMarkerX: [188,176], spacing: '(width-370)/(stationCount-1), integer division', labelBitmap: [353,28], literalRotationRadians: [-45,45] }),
    loop: Object.freeze({ strokeWidth: 12, cap: 'square', join: 'round', sideCount: '(int)max(stationCount*0.15f,1f)', sideStep: 'round(150f/(sideCount+1))', topStep: '(width-674)/(stationCount-2*sideCount+1), integer division', labelBitmap: [200,28], sourceClosingStopRemoved: true })
  }),
  timing: Object.freeze({ source: 'per-platform cache, no time/doorT/ETA animation', cacheKeys: ['rmg_runin_%s_%s_%s', 'rmg_destination_%s_%s_%s_%s', 'rmg_railmap_%s_%s_%s_%s'], firstMiss: 'async generation; transparent MTR placeholder until ready', invalidation: 'reloadDynamic clears cache; no TTL in these classes' })
});

/** Return a transparent canvas. Its shmetroP4SourceRecord reports every runtime adaptation.
 * sourceStations may preserve original route order; stations is current service travel order.
 * Optional a/b/property/arrowDirection override the source orientation bits. images contains
 * already decoded CanvasImageSource values keyed by the full source texture identifier.
 */
function shmetroP4SourceCanvas(kind, content = {}, createCanvas, options = {}) {
  if (!['runin', 'destination', 'railmap', 'blank'].includes(kind)) throw new Error('p4-source-canvas-kind:' + kind);
  const canvas = createCanvas ? createCanvas() : typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!canvas || typeof canvas.getContext !== 'function') throw new Error('p4-source-canvas-unavailable');
  const requestedWidth = Number(options.nativeWidth);
  const widthFallback = kind !== 'runin' && !(Number.isFinite(requestedWidth) && requestedWidth > 0);
  const nativeWidth = kind === 'runin' ? 1816 : widthFallback ? 1816 : Math.max(1, Math.trunc(requestedWidth));
  const maxWidth = Number.isFinite(Number(options.maxWidth)) && Number(options.maxWidth) > 0 ? Math.max(1, Math.trunc(Number(options.maxWidth))) : 1536;
  canvas.width = Math.max(1, Math.min(nativeWidth, maxWidth));
  const scale = canvas.width / nativeWidth;
  canvas.height = Math.max(1, Math.ceil(400 * scale));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('p4-source-context-unavailable');
  const record = { schema: 1, kind, nativeWidth, nativeHeight: 400, width: canvas.width, height: canvas.height, scale,
    resolutionAdaptation: scale < 1 ? 'uniform-downsample-native-coordinates' : 'native', transparentBottomPaddingPixels: canvas.height - 400 * scale,
    nativeWidthFallback: widthFallback, background: 'transparent', fontAdaptation: 'project/system fonts; original arial.ttf and simhei.ttf excluded',
    dataAdaptation: 'project live service replaces MTR platform/route/station cache', sourceOrder: Array.isArray(content.sourceStations) ? 'sourceStations' : 'service-ordered-stations',
    missingImages: [], failedImages: [], missingFields: [], unresolvedTransfers: [], sourceQuirks: ['literal-45-radians', 'unnormalized-foreground-threshold', 'original-runin-null-gates'] };
  canvas.shmetroP4SourceRecord = record;
  const missing = (key) => { if (!record.missingFields.includes(key)) record.missingFields.push(key); };
  if (widthFallback) missing('nativeWidth');
  const trunc = Math.trunc;
  const rawProperty = options.property ?? options.arrowDirection ?? content.property ?? content.arrowDirection;
  const property = Number.isInteger(rawProperty) && rawProperty >= 0 && rawProperty <= 3 ? rawProperty : null;
  const explicitA = typeof options.a === 'boolean' ? options.a : typeof options.arrowLeft === 'boolean' ? options.arrowLeft : typeof content.arrowLeft === 'boolean' ? content.arrowLeft : null;
  const a = explicitA === null ? property === null ? false : (property & 1) > 0 : explicitA;
  const ordered = Array.isArray(content.stations) ? content.stations.filter(Boolean).slice() : [];
  const hasSourceOrder = Array.isArray(content.sourceStations);
  const b = typeof options.b === 'boolean' ? options.b : property !== null ? property > 1 : hasSourceOrder && content.direction < 0 ? a : !a;
  record.direction = { property, a, b, derivation: property === null && typeof options.b !== 'boolean' ? 'live-service-order-to-source-bits' : 'explicit-source-bits' };
  let route = (hasSourceOrder ? content.sourceStations.filter(Boolean) : ordered).slice();
  const splitName = value => String(value ?? '').split('||')[0].split('|');
  const station = value => {
    if (value == null) return null;
    if (typeof value === 'string') { const p = splitName(value); return { zh: p[0], en: p[1] || '', transfer: [] }; }
    const p = splitName(value.name ?? value.zh ?? '');
    return { ...value, zh: value.zh ?? p[0], en: value.en ?? p[1] ?? '', transfer: value.transfer || [] };
  };
  route = route.map(station);
  const current = station({ zh: content.station || '', en: content.stationEn || '', current: true });
  let currentIndex = route.findIndex(s => s.current);
  if (currentIndex < 0) currentIndex = route.findIndex(s => s.zh === current.zh);
  if (content.loop && route.length && route[0].zh !== route[route.length - 1].zh) {
    route.push({ ...route[0], current: false }); record.loopClosureAdaptation = 'append-first-stop-to-source-closed-route';
  }
  const fonts = { cjk: options.fonts && options.fonts.cjk || '"Microsoft YaHei",sans-serif', latin: options.fonts && options.fonts.latin || 'Arial,sans-serif' };
  const rgb = value => {
    if (typeof value === 'number' && Number.isFinite(value)) return value & 0xffffff;
    const s = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return parseInt(s.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(s)) return parseInt(s.slice(1).split('').map(c => c + c).join(''), 16);
    return null;
  };
  const css = value => { const n = rgb(value); return n === null ? '#000000' : '#' + n.toString(16).padStart(6, '0'); };
  const color = css(content.color);
  if (rgb(content.color) === null) missing('route.color');
  const foreground = value => { const n = rgb(value) || 0; return ((n >> 16 & 255) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .514) < .5 ? '#000000' : '#ffffff'; };
  const setFont = (size, cjk) => { g.font = size + 'px ' + (cjk ? fonts.cjk : fonts.latin); };
  const measure = (value, size, cjk) => { setFont(size, cjk); return Math.round(g.measureText(String(value ?? '')).width); };
  const text = (value, x, y, size, cjk = true, fill = '#000000', align = 'left') => {
    value = String(value ?? ''); setFont(size, cjk); g.fillStyle = fill;
    const w = Math.round(g.measureText(value).width);
    const tx = align === 'right' ? trunc(x - w) : align === 'middle' ? trunc(x - w / 2) : x;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(value, tx, y);
  };
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const polygon = (points, fill, stroke) => {
    g.beginPath(); points.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  };
  const line = (x1, y1, x2, y2, stroke) => { g.strokeStyle = stroke; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const image = (name, x, y) => {
    const id = 'shmetro:textures/rendering/' + name + '.png';
    const images = options.images, value = images && (typeof images.get === 'function' ? images.get(id) : images[id]);
    const img = value && (value.image || value);
    if (!img || img.complete === false || img.naturalWidth === 0) { if (!record.missingImages.includes(id)) record.missingImages.push(id); return; }
    try { g.drawImage(img, x, y); } catch (error) { record.failedImages.push({ id, reason: error && error.message || String(error) }); }
  };
  const clip = (w, h, paint) => { g.save(); try { g.beginPath(); g.rect(0, 0, w, h); g.clip(); paint(); } finally { g.restore(); } };
  const transformed = (x, y, angle, paint) => { g.save(); try { g.translate(x, y); if (angle) g.rotate(angle); paint(); } finally { g.restore(); } };
  const lineNameParts = splitName(content.lineName || '');
  const lineName = lineNameParts[0];
  const lineEn = content.lineNameEn ?? lineNameParts[1] ?? '';
  if (!lineEn && kind === 'destination') missing('route.name.english');
  const isDigitLine = name => String(name).includes('号线');
  const digitLine = name => String(name).split('号线').join('');
  const transfers = st => {
    const source = Array.isArray(st.transfer) ? st.transfer : st.transfer == null ? [] : [st.transfer];
    const catalog = content.transferLines || options.transferLines || {};
    return source.map(value => {
      const raw = typeof value === 'object' && value ? value : catalog[String(value)] || catalog[String(value).replace(/^L/i, '')];
      if (!raw || rgb(raw.color) === null) { record.unresolvedTransfers.push({ station: st.zh, id: typeof value === 'object' ? value.lineNo || value.id || null : value }); return null; }
      const p = splitName(raw.name || raw.zh || (raw.lineNo ? raw.lineNo + '号线' : ''));
      return { name: p[0], color: raw.color };
    }).filter(Boolean);
  };
  const transferBricks = (items, leftward, width) => {
    let x = leftward ? width : 0;
    const list = leftward ? items.slice().reverse() : items;
    list.forEach(item => {
      const digit = isDigitLine(item.name), w = digit ? 20 : measure(item.name, 14, true) + 8;
      rect(leftward ? x - w : x, 7, w, 21, css(item.color));
      text(digit ? digitLine(item.name) : item.name, leftward ? x - trunc(w / 2) : x + trunc(w / 2), 24, 14, !digit, foreground(item.color), 'middle');
      x += (leftward ? -1 : 1) * (w + 5);
    });
  };
  const subLabel = (st, leftward, w, active, passed, loopLabel) => {
    const fill = active ? '#ff0000' : passed ? '#808080' : '#000000';
    clip(w, 28, () => {
      const x = leftward ? 6 : loopLabel ? 200 : 347, align = leftward ? 'left' : 'right';
      text(st.zh, x, 16, 16, true, fill, align); text(st.en, x, 26, 8, false, fill, align);
      const list = transfers(st);
      if (list.length) { g.lineWidth = 1; line(0, 27, w, 28, !loopLabel && passed ? '#808080' : '#000000'); transferBricks(list, leftward, w); }
    });
  };
  const band = w => {
    rect(a ? 162 : 150, 353, w - 312, 12, color);
    polygon(a ? [[150, 365], [162, 365], [162, 353]] : [[w - 162, 353], [w - 162, 365], [w - 150, 365]], color);
  };
  const runin = () => {
    rect(a ? 18 : 908, 353, 890, 12, color);
    polygon(a ? [[6, 365], [18, 365], [18, 353]] : [[1798, 353], [1798, 365], [1810, 365]], color);
    rect(a ? 908 : 6, 353, 902, 12, '#808080');
    text(current.zh, 908, 250, 112, true, '#000000', 'middle'); text(current.en, 908, 300, 36, false, '#000000', 'middle');
    let next = currentIndex < 0 ? null : route[currentIndex + 1] || null;
    let past = currentIndex < 0 ? null : route[currentIndex - 1] || null;
    if (content.loop) { if (!past) past = route[route.length - 2] || null; if (!next) next = route[1] || null; }
    // SHRunin drawPrevStn/drawNextStn use b-only null gates, even when a selects the other station.
    const neighbor = (prev) => {
      if (!(prev ? b ? past : next : b ? next : past)) return;
      const st = (prev ? a ? b ? next : past : b ? past : next : a ? b ? past : next : b ? next : past) || { zh: '', en: '' };
      const right = prev ? a : !a, x = right ? 1786 : 30, enX = right ? 1716 : 100, align = right ? 'right' : 'left', fill = prev ? '#808080' : '#000000';
      text(prev ? '上一站' : '下一站', x, 215, 22, true, fill, align);
      text(prev ? 'Past stop' : 'Next stop', enX, 215, 12, false, fill, align);
      text(st.zh, x, 273, 48, true, fill, align); text(st.en, x, 301, 24, false, fill, align);
    };
    neighbor(true); neighbor(false);
  };
  const destination = () => {
    band(nativeWidth); image(a ? 'arrow_left' : 'arrow_right', a ? 162 : nativeWidth - 289, 223);
    const endpoint = (a === b ? route[0] : route[route.length - 1]) || { zh: '', en: '' };
    const dest = content.destination != null ? content.destination : endpoint.zh;
    const destEn = content.destinationEn != null ? content.destinationEn : endpoint.en;
    const x = a ? 313 : nativeWidth - 291, align = a ? 'left' : 'right';
    text('往' + dest, x, 277, 70, true, '#000000', align); text('To ' + destEn, x, 310, 25, false, '#000000', align);
    const numeric = isDigitLine(lineName);
    // The non-numeric width measure intentionally uses CJK 30, as in drawLineBig.
    const badgeW = numeric ? 262 : Math.max(measure(lineName, 68, true), measure(lineEn, 30, true)) + 10;
    transformed(a ? nativeWidth - 150 - badgeW : 150, 190, 0, () => {
      if (numeric) {
        rect(0, 0, 108, 120, color); text(digitLine(lineName), 54, 100, 96, false, foreground(content.color), 'middle');
        text('号线', 120, 68, 68); text(lineEn, 120, 110, 30, false);
      } else {
        rect(0, 0, badgeW, 120, color); text(lineName, trunc(badgeW / 2), 68, 68, true, foreground(content.color), 'middle');
        text(lineEn, trunc(badgeW / 2), 110, 30, false, foreground(content.color), 'middle');
      }
    });
    if (content.platformName == null || content.platformName === '') missing('platform.name');
    transformed(trunc(nativeWidth / 2) - 102, 180, 0, () => {
      g.lineWidth = 2; g.strokeStyle = '#000000'; g.beginPath(); g.ellipse(0, 80, 60, 60, 0, 0, Math.PI * 2); g.stroke();
      text('站台', 67, 120, 100); text(content.platformName || '', 0, 130, 120, false, '#000000', 'middle');
    });
  };
  const linearMap = () => {
    band(nativeWidth);
    const list = b ? route.slice() : route.slice().reverse();
    const idx = b ? currentIndex : list.length - currentIndex - 1;
    const interval = list.length > 1 ? trunc((nativeWidth - 370) / (list.length - 1)) : 0;
    list.forEach((st, i) => {
      const x = (a ? 188 : 176) + i * interval, active = i === idx, passed = a ? i > idx : i < idx;
      if (active) {
        text('本站', x, 383, 17, true, '#ff0000', 'middle');
        rect(a ? x : 150, 353, a ? nativeWidth - x - 150 : x - 150, 12, '#808080');
      }
      rect(x - 6, 341, 12, 24, passed ? '#808080' : color);
      const anchor = a ? x - 6 : x + 6;
      transformed(a ? anchor - 6 : anchor - 162, a ? 321 : 31, a ? -45 : 45, () => subLabel(st, a, 353, active, passed, false));
      if (active && !a) text('本站', x, 383, 17, true, '#ff0000', 'middle');
    });
  };
  const loopMap = () => {
    if (route.length <= 3) return; // Source returns before drawing even the line for this case.
    g.lineWidth = 12; g.lineCap = 'square'; g.lineJoin = 'round';
    polygon(a ? [[262,353],[412,272],[nativeWidth-262,272],[nativeWidth-412,353],[262,353]] : [[412,353],[262,272],[nativeWidth-412,272],[nativeWidth-262,353],[412,353]], null, color);
    image(a ? 'loopline_left' : 'loopline_right', a ? 330 : 500, 347);
    image(a ? 'loopline_right' : 'loopline_left', nativeWidth - (a ? 450 : 500), 266);
    const list = route.slice(); let idx = currentIndex;
    if (!b) { list.reverse(); if (idx !== 0) idx = list.length - idx - 2; }
    record.sourceLoopHighlightIndex = idx;
    list.pop();
    // Project closed-route identity adapter; the external MTR list/index contract is not inferred.
    const currentStop = route[currentIndex] || current;
    let liveIdx = list.findIndex(st => st.current === true);
    if (liveIdx < 0) liveIdx = list.findIndex(st => st.zh === currentStop.zh && st.en === currentStop.en);
    record.liveLoopHighlightIndex = liveIdx;
    if (liveIdx !== idx) record.loopHighlightAdaptation = 'live-current-identity-after-loop-closure';
    const n = list.length, sides = trunc(Math.max(Math.fround(n * Math.fround(.15)), 1));
    const step = Math.round(Math.fround(150 / (sides + 1))), topStep = trunc((nativeWidth - 674) / (n - 2 * sides + 1));
    list.forEach((st, i) => {
      const active = i === liveIdx;
      if (i < sides || i >= n - sides) {
        const left = i < sides, t = (left ? i + 1 : n - i) * step;
        const sx = left ? a ? 228 + t : 378 - t : a ? nativeWidth - 412 + t : nativeWidth - 262 - t;
        if (active && a) text('本站', left ? 292 + t : nativeWidth - 442 + t, trunc(359 - t * .54), 17, true, '#ff0000', left ? 'left' : 'right');
        rect(sx, trunc(347 - t * .54), 34, 12, color);
        const tx = left ? a ? 20 + t : 162 - t : a ? nativeWidth - 377 + t : nativeWidth - 222 - t;
        transformed(tx, trunc(332 - t * .54), 0, () => subLabel(st, !left, 200, active, false, true));
      } else {
        const x = 412 + i * topStep;
        if (active) text('本站', x, 297, 17, true, '#ff0000', 'middle');
        rect(x - 6, 244, 12, 24, color);
        transformed(a ? x - 16 : x - 92, a ? 230 : 60, a ? -45 : 45, () => subLabel(st, a, 200, active, false, true));
      }
    });
  };
  g.save();
  try {
    g.clearRect(0, 0, canvas.width, canvas.height); g.scale(scale, scale);
    g.imageSmoothingEnabled = true; g.lineWidth = 1; g.lineCap = 'square'; g.lineJoin = 'miter';
    if (kind === 'runin') runin();
    else if (kind === 'destination') destination();
    else if (kind === 'railmap') content.loop ? loopMap() : linearMap();
  } finally { g.restore(); }
  return canvas;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SHMETRO_P4_SOURCE_RMG_SPEC, shmetroP4SourceCanvas };
}

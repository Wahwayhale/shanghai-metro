/* Numeric operation rules. Pure functions; calendar defaults to the game's workday. */
'use strict';
function operationClock(text) {
  if (typeof text !== 'string' || !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(text)) return null;
  const a = text.split(':').map(Number); return a[0] * 3600 + a[1] * 60 + (a[2] || 0);
}
function operatingOptionsFor(def, line, data, weekday = 1) {
  const key = line && (line.id === 'L34' ? '3' : String(line.lineNo));
  const entry = data && data[key];
  const names = (def.stations || line.stations || []).map(s => s.zh);
  if (!entry || names.length < 2) return null;
  const origin = names[0], destination = names[names.length - 1], next = names[1];
  const groups = new Map();
  for (const row of entry.rows) { if (!groups.has(row.description)) groups.set(row.description, []); groups.get(row.description).push(row); }
  const candidates = entry.rows.filter(r => r.station === origin).map(row => {
    const group = groups.get(row.description), following = group.find(r => r.station === next);
    const a = operationClock(row.last), b = following && operationClock(following.last);
    const delta = a != null && b != null ? (b - a + 86400) % 86400 : null;
    let score = !def.loop && row.description.includes(destination) ? 1000 : 0;
    if (delta != null) score += delta > 0 && delta < 1800 ? 500 : -2000;
    if (row.firstArrival || row.lastArrival) score -= 4000;
    return { row, score };
  }).sort((a, b) => b.score - a.score);
  const firstRow = candidates.find(c => !c.row.firstArrival && operationClock(c.row.first) != null);
  const lastRow = candidates.find(c => !c.row.lastArrival && operationClock(c.row.last) != null);
  if (!firstRow || !lastRow) return null;
  const first = operationClock(firstRow.row.first);
  let last = operationClock(lastRow.row.last) + Number(lastRow.row.adjust && lastRow.row.adjust[weekday] || 0) * 60;
  if (last < first) last += 86400;
  const sections = entry.headways.sections.map(([from, to], i) => {
    if (from === to) return { index: i, forward: firstRow.row.description.includes('内') };
    let segment = null;
    for (const rows of groups.values()) {
      const a = rows.findIndex(r => r.station === from), b = rows.findIndex(r => r.station === to);
      if (a >= 0 && b >= 0) { segment = rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r.station); break; }
    }
    if (!segment) return null;
    const covered = names.filter(n => segment.includes(n));
    if (covered.length < 2) return null;
    const a = segment.indexOf(covered[0]), b = segment.indexOf(covered[covered.length - 1]);
    // Orient section bounds independently from the API row's station order.
    const orderForward = segment[0] === from;
    return { index: i, forward: (b > a) === orderForward };
  }).filter(Boolean);
  const special = entry.headways.special && entry.headways.special[def.serviceVariantId];
  let departures = null;
  if (special) {
    const forward = origin === '龙阳路';
    const weekend = weekday === 0 || weekday === 6;
    departures = special[weekend ? (forward ? 'weekendForward' : 'weekendReverse') : (forward ? 'forward' : 'reverse')].map(operationClock);
  }
  return { lineNo: key, first: departures ? departures[0] : first, last: departures ? departures[departures.length - 1] : last, departures, weekday, origin, destination, sourceDirection: firstRow.row.description,
    sections: sections.length ? sections : entry.headways.sections.map((_, index) => ({ index, forward: true })), headways: entry.headways };
}
function operatingHeadwayRangeAt(sec, operation) {
  if (!operation) return null;
  let time = ((sec % 86400) + 86400) % 86400;
  if (time < 4 * 3600) time += 86400;
  const weekend = operation.weekday === 0 || operation.weekday === 6;
  let values = (weekend && operation.headways.weekendNormal) || operation.headways.normal;
  for (const period of operation.headways.periods) {
    if (period.days.includes(operation.weekday) && time >= operationClock(period.from) && time < operationClock(period.to)) values = period.values;
  }
  const ranges = operation.sections.map(s => {
    let value = values[s.index];
    if (value && value.forward != null) value = s.forward ? value.forward : value.reverse;
    if (value == null) return null;
    return typeof value === 'number' ? [value, value] : value.range;
  }).filter(Boolean);
  if (!ranges.length) return null;
  return [Math.max(...ranges.map(r => r[0])), Math.max(...ranges.map(r => r[1]))];
}
function operatingHeadwayAt(sec, operation) {
  const range = operatingHeadwayRangeAt(sec, operation);
  return range ? Math.round((range[0] + range[1]) / 2) : null;
}
function operatingWindowAt(sec, operation) {
  if (!operation) return null;
  let day = Math.floor(sec / 86400);
  const local = sec - day * 86400;
  if (operation.last >= 86400 && local <= operation.last - 86400) day--;
  return { first: day * 86400 + operation.first, last: day * 86400 + operation.last };
}
function operatingNextStart(sec, operation) {
  if (!operation) return sec;
  const window = operatingWindowAt(sec, operation);
  if (sec < window.first) return window.first;
  if (sec > window.last) return window.first + 86400;
  if (operation.departures) {
    const day = Math.floor(window.first / 86400);
    const next = operation.departures.find(t => day * 86400 + t >= sec - 1e-6);
    return next == null ? window.first + 86400 : day * 86400 + next;
  }
  return sec;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { operationClock, operatingOptionsFor, operatingHeadwayRangeAt, operatingHeadwayAt, operatingWindowAt, operatingNextStart };
}

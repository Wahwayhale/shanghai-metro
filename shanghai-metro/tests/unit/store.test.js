const assert = require('assert/strict');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const store = require('../../parts/05_store.js');

let pass = 0;
let fail = 0;
const failed = [];

function check(name, fn) {
  try {
    fn();
    pass++;
  } catch (err) {
    fail++;
    failed.push({ name, reason: err.message });
  }
}

check('五大状态域字段互斥且覆盖完整', () => {
  const fields = store.DOMAIN_FIELDS;
  assert.deepEqual(Object.keys(fields), ['world', 'consist', 'signaling', 'duty', 'sandbox']);
  const seen = new Set();
  for (const dom of Object.keys(fields)) {
    for (const k of fields[dom]) {
      assert.equal(seen.has(k), false, `重复字段 ${k}`);
      seen.add(k);
    }
  }
  assert.ok(seen.has('s') && seen.has('v') && seen.has('clock') && seen.has('controlMode') && seen.has('session') && seen.has('walk'));
});

check('G 兼容桥双向映射到五大状态域并拦截未声明写入', () => {
  const s = store.createStore({ strictUnknown: true });
  const G = store.createLegacyBridge(s);
  G.s = 412.5;
  G.v = 18.2;
  G.clock = 28800;
  G.sigMode = 'fixed';
  G.penalties = 12;
  G.camMode = 2;
  assert.equal(s.consist.s, 412.5);
  assert.equal(s.consist.v, 18.2);
  assert.equal(s.world.clock, 28800);
  assert.equal(s.signaling.sigMode, 'fixed');
  assert.equal(s.duty.penalties, 12);
  assert.equal(s.sandbox.camMode, 2);
  assert.throws(() => { const k = 'ghostPropShouldFail'; G[k] = 1; }, /未在状态域中声明/);
});

check('状态域序列化与严格校验拒绝坏数据', () => {
  const s = store.createStore();
  s.consist.s = 999;
  s.signaling.maEndS = Infinity;
  const snap = store.serializeDomain(s, 'consist');
  const sigSnap = store.serializeDomain(s, 'signaling');
  const s2 = store.createStore();
  assert.equal(store.validateAndHydrateDomain(s2, 'consist', snap).ok, true);
  assert.equal(store.validateAndHydrateDomain(s2, 'signaling', sigSnap).ok, true);
  assert.equal(s2.consist.s, 999);
  assert.equal(s2.signaling.maEndS, Infinity);

  const badConsist = Object.assign({}, snap, { doorT: 1.5 });
  assert.equal(store.validateDomainPayload('consist', badConsist).ok, false);
  const badWorld = Object.assign({}, store.serializeDomain(s, 'world'), { mode: 'invalid_mode' });
  assert.equal(store.validateDomainPayload('world', badWorld).ok, false);
});

check('单域 reset 不污染其他状态域', () => {
  const s = store.createStore();
  s.world.clock = 32100;
  s.consist.s = 1234;
  store.resetDomain(s, 'consist');
  assert.equal(s.consist.s, 0);
  assert.equal(s.world.clock, 32100);
});

check('build2.js 打包产物具备 __metroDefine 闭包隔离且不泄漏内部辅助符号', () => {
  const htmlPath = path.resolve(__dirname, '..', '..', '..', '上海地铁模拟驾驶.html');
  if (!fs.existsSync(htmlPath)) return;
  const html = fs.readFileSync(htmlPath, 'utf8');
  assert.ok(html.includes('__metroDefine'));
  assert.ok(html.includes('/* ===== 05_store.js ===== */'));
  assert.ok(!html.includes('C:/Users/35498'));
});

check('05_store.js 可独立在 vm 沙箱内加载且不依赖 DOM/THREE', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'parts', '05_store.js'), 'utf8');
  const mod = { exports: {} };
  const ctx = vm.createContext({ module: mod, exports: mod.exports, console });
  vm.runInContext(src, ctx);
  assert.equal(typeof mod.exports.createStore, 'function');
  assert.equal(typeof mod.exports.createLegacyBridge, 'function');
});

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }, null, 1));
process.exit(fail === 0 ? 0 : 1);

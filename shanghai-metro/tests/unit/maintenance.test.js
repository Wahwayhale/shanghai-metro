const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DOCUMENTS, LESSONS, SOLUTIONS, LOG, changedFiles, checkMaintenance, recordMaintenance } = require('../../scripts/check-maintenance');

let pass = 0;
const failed = [];

function write(root, relative, text) {
  const absolute = path.join(root, relative);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, 'utf8');
}

function append(root, relative, text) {
  fs.appendFileSync(path.join(root, relative), text, 'utf8');
}

function updateDocs(root, entry = 'MAINT-20261120-02') {
  append(root, LESSONS, '\n本轮更新根因与防复发规则。\n');
  append(root, SOLUTIONS, '\n本轮更新处理过程与验收证据。\n');
  append(root, LOG, '\n## ' + entry + ' 新维护\n\n记录处理与验证结果。\n');
}

function project(callback) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-maintenance-'));
  try {
    for (const relative of DOCUMENTS) write(root, relative, '# 测试文档\n');
    write(root, 'AGENTS.md', '# 协作规则\n');
    const issue = '# 问题记录\n\n## L001 测试问题\n\n- 状态：待修复\n- 更新：2026-11-20\n';
    write(root, LESSONS, issue);
    write(root, SOLUTIONS, issue);
    write(root, LOG, '# 维护记录\n\n## MAINT-20261120-01 初始维护\n\n记录初始证据。\n');
    write(root, 'shanghai-metro/parts/example.js', 'const value = 1;\n');
    callback(root);
  } finally {
    if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith('metro-maintenance-')) {
      throw new Error('拒绝清理非测试临时目录');
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function test(name, callback) {
  try {
    project(callback);
    pass++;
  } catch (error) {
    failed.push({ name, reason: error.message });
  }
}

test('缺少基线时拒绝通过', root => {
  assert.throws(() => checkMaintenance(root), /缺少维护基线/);
});

test('初始化后未变化可通过且重复记录幂等', root => {
  const first = recordMaintenance(root, 'MAINT-20261120-01');
  assert.equal(checkMaintenance(root).entry, first.entry);
  assert.equal(recordMaintenance(root, first.entry).recordedAt, first.recordedAt);
});

test('源码变化在没有 Git 的目录中仍被检测', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'shanghai-metro/parts/example.js', 'const next = 2;\n');
  assert.throws(() => checkMaintenance(root), /维护基线未同步/);
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-01'), /同时实质更新/);
});

test('只更新教训不能为源码变化记录基线', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'shanghai-metro/parts/example.js', 'const next = 2;\n');
  append(root, LESSONS, '\n新的问题证据。\n');
  append(root, LOG, '\n## MAINT-20261120-02 新维护\n');
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-02'), /同时实质更新/);
});

test('源码变化要求新的维护 ID', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'shanghai-metro/parts/example.js', 'const next = 2;\n');
  append(root, LESSONS, '\n新证据。\n');
  append(root, SOLUTIONS, '\n新处理。\n');
  append(root, LOG, '\n补充旧记录。\n');
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-01'), /必须新增维护记录 ID/);
});

test('同步教训解决方法和新维护记录后通过', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'shanghai-metro/parts/example.js', 'const next = 2;\n');
  updateDocs(root);
  recordMaintenance(root, 'MAINT-20261120-02');
  assert.equal(checkMaintenance(root).entry, 'MAINT-20261120-02');
});

test('新增和删除源码都被检测', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  write(root, 'shanghai-metro/tests/new.test.js', 'const added = true;\n');
  assert.throws(() => checkMaintenance(root), /new\.test\.js/);
  fs.unlinkSync(path.join(root, 'shanghai-metro/tests/new.test.js'));
  fs.unlinkSync(path.join(root, 'shanghai-metro/parts/example.js'));
  assert.throws(() => checkMaintenance(root), /example\.js/);
  assert.deepEqual(changedFiles({ old: 'hash' }, { added: 'hash' }), ['added', 'old']);
});

test('文档独立变化仍须记入维护记录', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'docs/ENGINEERING.md', '\n新的规则。\n');
  assert.throws(() => checkMaintenance(root), /维护基线未同步/);
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-01'), /必须更新 MAINTENANCE/);
});

test('只补充当前轮验证结果可沿用当前 ID', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, LOG, '\n补充真实通过结果。\n');
  recordMaintenance(root, 'MAINT-20261120-01');
  assert.equal(checkMaintenance(root).entry, 'MAINT-20261120-01');
});

test('不能复用历史维护 ID', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'shanghai-metro/parts/example.js', 'const next = 2;\n');
  updateDocs(root);
  recordMaintenance(root, 'MAINT-20261120-02');
  append(root, LOG, '\n试图复用旧记录。\n');
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-01'), /不能复用历史维护记录 ID/);
});

test('CRLF 与 LF 不产生内容误报', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  const relative = 'shanghai-metro/parts/example.js';
  const text = fs.readFileSync(path.join(root, relative), 'utf8');
  write(root, relative, text.replace(/\n/g, '\r\n'));
  assert.equal(checkMaintenance(root).entry, 'MAINT-20261120-01');
});

test('缺文档和失效本地链接均拒绝', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'README.md', '\n[不存在](missing.md)\n');
  assert.throws(() => checkMaintenance(root), /本地链接失效/);
  write(root, 'README.md', '# 文档\n');
  fs.unlinkSync(path.join(root, SOLUTIONS));
  assert.throws(() => checkMaintenance(root), /缺少必需文档/);
});

test('问题编号状态日期必须对应且不可重复', root => {
  recordMaintenance(root, 'MAINT-20261120-01');
  const original = fs.readFileSync(path.join(root, SOLUTIONS), 'utf8');
  write(root, SOLUTIONS, original.replace('L001', 'L002'));
  assert.throws(() => checkMaintenance(root), /编号不对应/);
  write(root, SOLUTIONS, original.replace('待修复', '已解决'));
  assert.throws(() => checkMaintenance(root), /状态或日期不一致/);
  write(root, SOLUTIONS, original.replace('2026-11-20', '2026-11-21'));
  assert.throws(() => checkMaintenance(root), /状态或日期不一致/);
  write(root, SOLUTIONS, original + '\n## L001 重复\n- 状态：待修复\n- 更新：2026-11-20\n');
  assert.throws(() => checkMaintenance(root), /编号重复/);
});

test('维护 ID 格式和对应标题必须存在', root => {
  assert.throws(() => recordMaintenance(root, 'wrong'), /需要合法的/);
  assert.throws(() => recordMaintenance(root, 'MAINT-20261120-99'), /不存在对应标题/);
});

test('全网接入活跃计划和双端同步脚本不能漏出维护门禁', root => {
  write(root, 'miniapp/scripts/sync-parts.mjs', 'const sync = 1;\n');
  recordMaintenance(root, 'MAINT-20261120-01');
  append(root, 'docs/SHMETRO_INTEGRATION_PLAN.md', '\nP1验收调整。\n');
  assert.throws(() => checkMaintenance(root), /SHMETRO_INTEGRATION_PLAN/);
  updateDocs(root); recordMaintenance(root, 'MAINT-20261120-02');
  append(root, 'miniapp/scripts/sync-parts.mjs', 'const check = 2;\n');
  assert.throws(() => checkMaintenance(root), /sync-parts/);
});

console.log(JSON.stringify({ passed: failed.length === 0, pass, fail: failed.length, failed }, null, 1));
process.exitCode = failed.length ? 1 : 0;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const BASELINE = 'docs/maintenance-baseline.json';
const LESSONS = 'docs/LESSONS.md';
const SOLUTIONS = 'docs/SOLUTIONS.md';
const LOG = 'docs/MAINTENANCE.md';
const DOCUMENTS = [
  'README.md',
  'docs/ENGINEERING.md',
  'docs/FILE_LAYOUT.md',
  'docs/SHMETRO_INTEGRATION_PLAN.md',
  LESSONS,
  SOLUTIONS,
  LOG,
  'shanghai-metro/DEPLOY.md',
  'shanghai-metro/tests/README.md'
];
const SOURCE_FILES = [
  'android/README.md',
  'android/AndroidManifest.xml',
  'android/res/values/styles.xml',
  'android/res/drawable/ic_launcher.png',
  'android/src/com/metro/simulator/offline/LocalAssets.java',
  'android/src/com/metro/simulator/offline/MainActivity.java',
  '.gitattributes',
  '.gitignore',
  'AGENTS.md',
  'shanghai-metro/build2.js',
  'shanghai-metro/package.json',
  'shanghai-metro/package-lock.json',
  'miniapp/scripts/sync-parts.mjs'
];
const SOURCE_DIRS = [
  '.github',
  'shanghai-metro/parts',
  'shanghai-metro/assets',
  'shanghai-metro/official',
  'shanghai-metro/scripts',
  'shanghai-metro/tests'
];
const EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.html', '.json', '.py', '.css', '.svg', '.glsl', '.vert', '.frag', '.yaml', '.yml', '.blend', '.glb']);

function readText(root, relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8').replace(/\r\n/g, '\n');
}

function fingerprint(root, relative) {
  const binary = /\.(blend|glb|png)$/.test(relative);
  return crypto.createHash('sha256').update(binary ? fs.readFileSync(path.join(root, relative)) : readText(root, relative)).digest('hex');
}

function sourcePaths(root) {
  const paths = new Set(SOURCE_FILES.filter(relative => fs.existsSync(path.join(root, relative))));
  function walk(relative) {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      const child = relative + '/' + entry.name;
      if (entry.isSymbolicLink()) throw new Error('源码目录不允许链接：' + child);
      if (entry.isDirectory()) walk(child);
      else if (EXTENSIONS.has(path.extname(entry.name))) paths.add(child);
    }
  }
  SOURCE_DIRS.forEach(walk);
  return [...paths].sort();
}

function issueRecords(text, filename) {
  const headings = [...text.matchAll(/^## (L\d{3})[^\n]*$/gm)];
  if (!headings.length) throw new Error(filename + ' 缺少 Lxxx 教训编号');
  const records = Object.create(null);
  headings.forEach((heading, index) => {
    const id = heading[1];
    if (records[id]) throw new Error(filename + ' 编号重复：' + id);
    const section = text.slice(heading.index, headings[index + 1] ? headings[index + 1].index : text.length);
    const status = section.match(/^- 状态：(待修复|待验证|已解决|规则已落地)\s*$/m);
    const date = section.match(/^- 更新：(\d{4}-\d{2}-\d{2})\s*$/m);
    if (!status || !date) throw new Error(filename + ' 缺少合法状态或更新日期：' + id);
    if (Number.isNaN(Date.parse(date[1])) || new Date(date[1]).toISOString().slice(0, 10) !== date[1]) {
      throw new Error(filename + ' 更新日期不合法：' + id);
    }
    records[id] = { status: status[1], date: date[1] };
  });
  return records;
}

function validateDocumentation(root) {
  for (const relative of DOCUMENTS.concat('AGENTS.md')) {
    if (!fs.existsSync(path.join(root, relative))) throw new Error('缺少必需文档：' + relative);
    const text = readText(root, relative);
    for (const link of text.matchAll(/\[[^\]\n]*\]\(([^\s)]+)\)/g)) {
      if (/^(?:[a-z]+:|#)/i.test(link[1])) continue;
      const target = decodeURIComponent(link[1].split('#')[0]);
      if (target && !fs.existsSync(path.resolve(root, path.dirname(relative), target))) {
        throw new Error(relative + ' 本地链接失效：' + target);
      }
    }
  }
  const lessons = issueRecords(readText(root, LESSONS), LESSONS);
  const solutions = issueRecords(readText(root, SOLUTIONS), SOLUTIONS);
  const ids = new Set([...Object.keys(lessons), ...Object.keys(solutions)]);
  for (const id of ids) {
    if (!lessons[id] || !solutions[id]) throw new Error('教训与解决方法编号不对应：' + id);
    if (lessons[id].status !== solutions[id].status || lessons[id].date !== solutions[id].date) {
      throw new Error('教训与解决方法状态或日期不一致：' + id);
    }
  }
  const entries = [...readText(root, LOG).matchAll(/^## (MAINT-\d{8}-\d{2,}) .+$/gm)].map(heading => heading[1]);
  if (!entries.length || new Set(entries).size !== entries.length) throw new Error('维护记录缺少合法标题或 ID 重复');
}

function createSnapshot(root) {
  const sources = Object.fromEntries(sourcePaths(root).map(relative => [relative, fingerprint(root, relative)]));
  const documents = Object.fromEntries(DOCUMENTS.map(relative => [relative, fingerprint(root, relative)]));
  return { sources, documents };
}

function changedFiles(previous, current) {
  const paths = new Set([...Object.keys(previous), ...Object.keys(current)]);
  return [...paths].filter(relative => previous[relative] !== current[relative]).sort();
}

function readBaseline(root) {
  const absolute = path.join(root, BASELINE);
  if (!fs.existsSync(absolute)) return null;
  const baseline = JSON.parse(fs.readFileSync(absolute, 'utf8'));
  if (!baseline || baseline.version !== 1 || !baseline.sources || !baseline.documents || !baseline.entry) {
    throw new Error('维护基线格式损坏，请审阅后恢复，不要绕过检查');
  }
  return baseline;
}

function checkMaintenance(root) {
  validateDocumentation(root);
  const baseline = readBaseline(root);
  if (!baseline) throw new Error('缺少维护基线：先补齐文档并运行 docs:record -- --entry <记录ID>');
  const current = createSnapshot(root);
  const changed = changedFiles(baseline.sources, current.sources).concat(changedFiles(baseline.documents, current.documents));
  if (changed.length) {
    throw new Error('维护基线未同步：\n' + changed.map(relative => '  ' + relative).join('\n') + '\n请更新教训、解决方法和维护记录，再执行 docs:record');
  }
  return { entry: baseline.entry, sources: Object.keys(current.sources).length, documents: DOCUMENTS.length };
}

function recordMaintenance(root, entry) {
  if (!/^MAINT-\d{8}-\d{2,}$/.test(entry || '')) throw new Error('需要合法的 --entry MAINT-YYYYMMDD-NN');
  validateDocumentation(root);
  const log = readText(root, LOG);
  if (!new RegExp('^## ' + entry + ' .+$', 'm').test(log)) throw new Error('维护记录中不存在对应标题：' + entry);
  const previous = readBaseline(root);
  const current = createSnapshot(root);
  if (previous) {
    const sourceChanges = changedFiles(previous.sources, current.sources);
    const docChanges = changedFiles(previous.documents, current.documents);
    if (!sourceChanges.length && !docChanges.length && entry === previous.entry) return previous;
    if (sourceChanges.length) {
      if (!docChanges.includes(LESSONS) || !docChanges.includes(SOLUTIONS)) {
        throw new Error('源码已变化，必须同时实质更新 LESSONS.md 与 SOLUTIONS.md 后才能记录');
      }
      if (entry === previous.entry) throw new Error('源码已变化，必须新增维护记录 ID，不能复用上一条');
    }
    if (!docChanges.includes(LOG)) throw new Error('必须更新 MAINTENANCE.md 的实际处理与验证记录');
    if (entry !== previous.entry && (previous.entries || []).includes(entry)) {
      throw new Error('不能复用历史维护记录 ID：' + entry);
    }
  }
  const baseline = {
    version: 1,
    recordedAt: new Date().toISOString(),
    entry,
    ...current,
    entries: [...log.matchAll(/^## (MAINT-\d{8}-\d{2,}) .+$/gm)].map(heading => heading[1])
  };
  fs.writeFileSync(path.join(root, BASELINE), JSON.stringify(baseline, null, 2) + '\n', 'utf8');
  return baseline;
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--record')) {
      const entryIndex = args.indexOf('--entry');
      const baseline = recordMaintenance(ROOT, entryIndex < 0 ? null : args[entryIndex + 1]);
      console.log('[maintenance] 已记录：' + baseline.entry);
    } else {
      const result = checkMaintenance(ROOT);
      console.log('[maintenance] 通过：' + result.sources + ' 个源码/配置文件，' + result.documents + ' 份活跃文档；记录 ' + result.entry);
    }
  } catch (error) {
    console.error('[maintenance] ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { BASELINE, DOCUMENTS, LESSONS, SOLUTIONS, LOG, changedFiles, issueRecords, validateDocumentation, createSnapshot, checkMaintenance, recordMaintenance };

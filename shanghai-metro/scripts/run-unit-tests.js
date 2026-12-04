/* ------------------------------------------------------------------
   精简单元测试汇总运行器（scripts/run-unit-tests.js）
   顺序执行全套单元测试：通过时每套只输出一行摘要，避免大段 JSON 刷屏；
   任意用例失败时完整输出对应 stdout/stderr 并以非零码退出。
   参数：
     --no-maintenance  跳过 maintenance.test.js（供 pretest 已执行时复用）
     --verbose         同时输出每套测试原始 stdout
   ------------------------------------------------------------------ */
const path = require('path');
const { spawnSync } = require('child_process');

const SM = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const skipMaint = args.has('--no-maintenance');
const verbose = args.has('--verbose');

const SUITES = [
  'tests/unit/maintenance.test.js',
  'tests/unit/store.test.js',
  'tests/unit/android_host.test.js',
  'tests/unit/android_audio.test.js',
  'tests/unit/shmetro_network.test.js',
  'tests/unit/shmetro_assets.test.js',
  'tests/unit/shmetro_validation.test.js',
  'tests/unit/shmetro_runtime.test.js',
  'tests/unit/shmetro_station.test.js',
  'tests/unit/shmetro_psd_full.test.js',
  'tests/unit/shmetro_facilities.test.js',
  'tests/unit/station_sign_text.test.js',
  'tests/unit/webgl_diagnostics.test.js',
  'tests/unit/render_caps.test.js',
  'tests/unit/startup_recovery.test.js',
  'tests/unit/operations.test.js',
  'tests/unit/repairs.test.js',
  'tests/unit/bodychain.test.js',
  'tests/unit/cbtc.test.js',
  'tests/unit/fare.test.js',
  'tests/unit/concourse.test.js',
  'tests/unit/timetable.test.js',
  'tests/unit/schedule.test.js',
  'tests/unit/session.test.js',
  'tests/unit/routes.test.js',
  'tests/unit/line_picker.test.js',
  'tests/unit/crh3a_doors.test.js',
  'tests/unit/train_performance.test.js',
  'tests/unit/l3_train.test.js',
  'tests/unit/rtm_shanghai.test.js',
  'tests/unit/l16_model.test.js',
  'tests/unit/l16_load.test.js',
  'tests/unit/l16_lcd.test.js',
  'tests/unit/l16_audio.test.js',
  'tests/unit/crowd.test.js',
  'tests/unit/tunnel_clearance.test.js',
  'tests/unit/tunnel_lighting.test.js',
  'tests/unit/mtc_track.test.js',
  'tests/unit/dynamics.test.js',
  'tests/unit/ai.test.js',
  'tests/unit/ats.test.js',
  'tests/unit/pa.test.js',
  'tests/unit/pa_timing.test.js',
  'tests/unit/audio.test.js',
  'tests/unit/fuzz.test.js',
  'tests/unit/fuzz_timestep.test.js',
  'tests/unit/perf_ui_budget.test.js'
].filter(s => !(skipMaint && s.endsWith('maintenance.test.js')));

function parseSummary(stdout) {
  const txt = String(stdout || '').trim();
  if (!txt) return null;
  const start = txt.lastIndexOf('{');
  if (start < 0) return null;
  try {
    const obj = JSON.parse(txt.slice(start));
    if (obj && typeof obj === 'object') return obj;
  } catch (e) { /* ignore */ }
  return null;
}

let totalSuitesPass = 0;
let totalAssertions = 0;
const failures = [];
const tAll = Date.now();

for (const rel of SUITES) {
  const full = path.join(SM, rel);
  const name = path.basename(rel);
  const t0 = Date.now();
  const res = spawnSync(process.execPath, [full], { cwd: SM, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const ms = Date.now() - t0;
  const parsed = parseSummary(res.stdout);
  const ok = res.status === 0 && (!parsed || parsed.passed !== false);

  if (ok) {
    totalSuitesPass++;
    const passN = parsed && typeof parsed.pass === 'number' ? parsed.pass : null;
    if (passN != null) totalAssertions += passN;
    const countTag = passN != null ? `pass=${passN}` : 'ok';
    console.log(`[PASS] ${name.padEnd(26)} ${countTag.padEnd(10)} (${ms} ms)`);
    if (verbose && res.stdout) process.stdout.write(res.stdout);
  } else {
    failures.push(name);
    console.error(`[FAIL] ${name} (exit=${res.status}, ${ms} ms)`);
    if (res.stdout) process.stderr.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
  }
}

const totalMs = Date.now() - tAll;
console.log(`UNIT SUMMARY: ${totalSuitesPass}/${SUITES.length} suites passed, assertions=${totalAssertions}, failed=${failures.length} (${totalMs} ms)`);
if (failures.length) {
  console.error('FAILED SUITES: ' + failures.join(', '));
  process.exit(1);
}

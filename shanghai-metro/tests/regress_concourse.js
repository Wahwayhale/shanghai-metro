/* ------------------------------------------------------------------
   全站型站厅连通、斜坡扶梯、付费区闸机检票闭环浏览器端到端回归（tests/regress_concourse.js）
   支持：
     node tests/regress_concourse.js          普通版
     node tests/regress_concourse.js --miniapp 小黑盒版
   ------------------------------------------------------------------ */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { T, launch, waitForRuntime, loadRoute } = require('./lib/shmetro-browser');
const { createServer } = require('./regress_gl_startup_probe');

const MOBILE = process.argv.includes('--miniapp');
const VIEWPORT = MOBILE
  ? { width: 844, height: 390, dpr: 2, isMobile: true, hasTouch: true }
  : { width: 1280, height: 720, dpr: 1 };
const SHOTS_DIR = path.join(T.SHOTS, 'ignored', 'concourse-verify' + (MOBILE ? '-miniapp' : ''));
const REPORT_FILE = path.join(SHOTS_DIR, 'report.json');

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function snapStationView(page, stationIdx, eyeLocal, aimLocal, filename) {
  const res = await page.evaluate((idx, eyeArr, aimArr) => {
    const S = window.__sim;
    const so = S.stationObjs[idx];
    if (!so || !so.group) return { ok: false, reason: 'missing stationObj ' + idx };
    const V = S.camera.position.constructor;
    const prevVis = so.group.visible;
    const prevCamPos = S.camera.position.clone();
    const prevCamQuat = S.camera.quaternion.clone();
    const prevFov = S.camera.fov;
    so.group.visible = true;
    so.group.updateMatrixWorld(true);
    S.camera.position.copy(so.group.localToWorld(new V(eyeArr[0], eyeArr[1], eyeArr[2])));
    S.camera.up.copy(so.station.frame.up);
    S.camera.lookAt(so.group.localToWorld(new V(aimArr[0], aimArr[1], aimArr[2])));
    S.camera.fov = 76;
    S.camera.updateProjectionMatrix();
    S.camera.updateMatrixWorld(true);
    S.renderer.render(S.scene, S.camera);
    const pngDataUri = S.renderer.domElement.toDataURL('image/png');
    S.camera.position.copy(prevCamPos);
    S.camera.quaternion.copy(prevCamQuat);
    S.camera.fov = prevFov;
    S.camera.updateProjectionMatrix();
    so.group.visible = prevVis;
    return {
      ok: true,
      station: so.station.zh,
      mode: so.concourseLayout && so.concourseLayout.mode,
      topology: so.topology,
      calls: S.renderer.info.render.calls,
      pngDataUri
    };
  }, stationIdx, eyeLocal, aimLocal);
  assert(res.ok, 'Snapshot failed: ' + res.reason);
  const outPath = path.join(SHOTS_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(res.pngDataUri.split(',')[1], 'base64'));
  return { station: res.station, mode: res.mode, topology: res.topology, calls: res.calls, file: outPath };
}

(async () => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  let browser = null, server = null;
  let targetUrl = T.PAGE_URL;
  const errors = [];
  const report = { mobile: MOBILE, url: null, cases: [], shots: [] };
  try {
    if (MOBILE) {
      server = createServer();
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      targetUrl = 'http://127.0.0.1:' + server.address().port + '/';
    }
    report.url = targetUrl;
    browser = await launch(VIEWPORT);
    const page = await browser.newPage();
    if (MOBILE) {
      await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
    }
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(targetUrl, { waitUntil: 'load', timeout: 180000 });
    await waitForRuntime(page);

    /* ---- 1. 1号线全站型覆盖（莘庄 high elevated side + 人民广场 underground island + 闸机闭环） ---- */
    await loadRoute(page, 'full1');
    await sleep(300);

    const l1Audit = await page.evaluate(() => {
      const S = window.__sim;
      S.fare.resetFareWallet();
      S.G.paused = false;
      const summary = [];
      for (let i = 0; i < S.stationObjs.length; i++) {
        const so = S.stationObjs[i];
        if (!so) continue;
        summary.push({
          idx: i,
          zh: so.station.zh,
          y: so.station.y,
          topology: so.topology,
          template: so.template,
          mode: so.concourseLayout ? so.concourseLayout.mode : null,
          kind: so.nav ? so.nav.concourseKind : null,
          ramps: so.nav && so.nav.ramps ? so.nav.ramps.length : 0,
          gates: so.nav && so.nav.gateLines ? so.nav.gateLines.length : 0,
          hasService: !!(so.nav && so.nav.serviceCenters && so.nav.serviceCenters.length),
          drawCallsCrowd: so.crowd ? so.crowd.N : 0
        });
      }
      return summary;
    });

    const xinzhuang = l1Audit.find(s => s.zh === '莘庄');
    const wenshui = l1Audit.find(s => s.zh === '汶水路');
    const renmin = l1Audit.find(s => s.zh === '人民广场');
    assert(renmin && renmin.mode === 'underground_hall' && renmin.ramps === 6 && renmin.gates === 2, '人民广场应具备完整地下站厅与6坡道/2闸机线');
    assert(xinzhuang && xinzhuang.mode === 'overhead_bridge' && xinzhuang.kind === 'bridge', '地面站莘庄应保持天桥连接 overhead_bridge');
    assert(wenshui && wenshui.mode === 'elevated_under_hall' && wenshui.kind === 'hall' && wenshui.gates === 2, '高架站汶水路(y=10)应升级为桥下真站厅 elevated_under_hall');
    report.cases.push({ name: 'L1 station typology audit', renmin, xinzhuang, wenshui });

    // 验证步行扶梯平滑爬升 + 有钱未购票被拒 -> 购单程票过闸(fromGate:true) -> 下车保留行程 -> 终点出闸扣费结算
    const flowCheck = await page.evaluate(() => {
      const S = window.__sim;
      S.G.paused = false;
      const rmIdx = S.stationObjs.findIndex(so => so && so.station.zh === '人民广场');
      const so = S.stationObjs[rmIdx];
      const f = so.station.frame;
      const pt = so.nav.platformY || 1.06;

      // 1) 人民广场站台上南侧上行扶梯底口 (x = -0.98, z = 49.2)
      S.G.walk = S.G.walk || {};
      Object.assign(S.G.walk, {
        active: true, station: rmIdx, direction: 1, yaw: 0, pitch: 0,
        inTrain: null, ride: null, level: 'platform', rampId: null, concourseZone: null,
        pos: f.pos.clone().addScaledVector(f.right, -0.98).addScaledVector(f.up, pt + 1.7).addScaledVector(f.tan, 49.2)
      });
      S.clampWalk();
      const enteredRamp = S.G.walk.level === 'ramp' && S.G.walk.rampId === 'esc_up_1';

      for (let k = 0; k < 28; k++) {
        S.advance(1.0);
        S.clampWalk();
        if (S.G.walk.level === 'concourse') break;
      }
      const arrivedConcourse = S.G.walk.level === 'concourse';
      const initialZone = S.G.walk.concourseZone;

      // 2) 出站到南侧非付费区（无行程触发 exit_free）
      S.G.walk.pos.copy(f.pos).addScaledVector(f.right, -3.63).addScaledVector(f.up, so.nav.areas[0].y + 1.7).addScaledVector(f.tan, 48.2);
      S.clampWalk();
      const walkedOutUnpaid = S.G.walk.concourseZone === 'unpaid';

      // 3) 钱包有余额(¥50)但未买票，强行通过南闸机 -> 应按 L031 被拒止并弹回 unpaid (z > 47)
      S.fare.resetFareWallet();
      const wal = S.fare.loadFareWallet();
      wal.balance = 50; wal.tickets = []; wal.passes = [];
      S.fare.saveFareWallet(wal);
      S.G.fareTrip = null;
      S.G.walk.pos.copy(f.pos).addScaledVector(f.right, -3.63).addScaledVector(f.up, so.nav.areas[0].y + 1.7).addScaledVector(f.tan, 46.2);
      S.clampWalk();
      const deniedStayedUnpaid = S.G.walk.concourseZone === 'unpaid' && !S.G.fareTrip;

      // 4) 购买人民广场->徐家汇单程票后通过南闸机进站 -> 应入付费区并建立 fromGate: true 行程
      const fareQ = S.fare.queryNetworkFare(S.fare.getFareGraph(), '人民广场', '徐家汇');
      S.fare.buySingleTicket(fareQ);
      S.G.walk.pos.copy(f.pos).addScaledVector(f.right, -3.63).addScaledVector(f.up, so.nav.areas[0].y + 1.7).addScaledVector(f.tan, 46.0);
      S.clampWalk();
      const acceptedPaid = S.G.walk.concourseZone === 'paid' && !!(S.G.fareTrip && S.G.fareTrip.fromGate && S.G.fareTrip.originZh === '人民广场');

      // 5) 在目的站徐家汇站厅走出闸机 -> 应触发结算核销单程票并清空 fareTrip
      const xjhIdx = S.stationObjs.findIndex(s => s && s.station.zh === '徐家汇');
      const xso = S.stationObjs[xjhIdx];
      const xf = xso.station.frame;
      Object.assign(S.G.walk, {
        station: xjhIdx, level: 'concourse', concourseZone: 'paid',
        pos: xf.pos.clone().addScaledVector(xf.right, -3.63).addScaledVector(xf.up, xso.nav.areas[0].y + 1.7).addScaledVector(xf.tan, 48.2)
      });
      S.clampWalk();
      const exitedAndSettled = S.G.walk.concourseZone === 'unpaid' && S.G.fareTrip === null;

      return { enteredRamp, arrivedConcourse, initialZone, walkedOutUnpaid, deniedStayedUnpaid, acceptedPaid, exitedAndSettled };
    });
    assert(flowCheck.enteredRamp, '走进扶梯口必须进入 ramp 连续运动模式');
    assert(flowCheck.arrivedConcourse && flowCheck.initialZone === 'paid', '扶梯升顶后必须到达站厅付费区');
    assert(flowCheck.walkedOutUnpaid, '走出闸机后 concourseZone 必须变为 unpaid');
    assert(flowCheck.deniedStayedUnpaid, '未购票跨闸机必须被拒止回退到 unpaid');
    assert(flowCheck.acceptedPaid, '购买单程票后跨闸机必须通过并建立 fromGate: true 行程');
    assert(flowCheck.exitedAndSettled, '目的站站厅出闸必须完成票价核销并清空 fareTrip');
    report.cases.push({ name: 'Escalator ramp + fare gate cycle', ...flowCheck });

    // 验证莘庄地面侧式净空 + 地下/高架站厅售票机固体碰撞推离与最小净空
    const geometryCheck = await page.evaluate((rmI, wsI, xzI) => {
      const S = window.__sim;
      const checkSolidAndClear = idx => {
        const so = S.stationObjs[idx];
        const f = so.station.frame;
        const area = so.nav.areas[0];
        const sb = so.nav.solids[0];
        const cx = (sb.x0 + sb.x1) * 0.5, cz = (sb.z0 + sb.z1) * 0.5;
        S.G.walk = {
          active: true, station: idx, direction: 1, yaw: 0, pitch: 0,
          inTrain: null, ride: null, level: 'concourse',
          pos: f.pos.clone().addScaledVector(f.right, cx).addScaledVector(f.up, area.y + 1.7).addScaledVector(f.tan, cz)
        };
        S.clampWalk();
        const rel = S.G.walk.pos.clone().sub(f.pos);
        const lx = rel.dot(f.right), lz = rel.dot(f.tan);
        const pushed = lx <= sb.x0 || lx >= sb.x1 || lz <= sb.z0 || lz >= sb.z1;
        let minClear = Infinity;
        for (const t of (so.nav.tvms || [])) {
          if (t.level !== 'concourse') continue;
          for (const e of (so.nav.escalators || [])) {
            if (!e.to) continue;
            minClear = Math.min(minClear, Math.hypot(t.x - e.to.x, t.z - e.to.z));
          }
        }
        return { pushed, minClear: +minClear.toFixed(2) };
      };
      const xzSo = S.stationObjs[xzI];
      const stairsObs = (xzSo.obstacles || []).filter(o => o.tag === 'stairs');
      const xzWalkway = stairsObs.reduce((mn, o) => Math.min(mn, Math.min(Math.abs(o.x0), Math.abs(o.x1)) - xzSo.sidePsdX), Infinity);
      return { rm: checkSolidAndClear(rmI), ws: checkSolidAndClear(wsI), xzWalkway: +xzWalkway.toFixed(2) };
    }, renmin.idx, wenshui.idx, xinzhuang.idx);
    assert(geometryCheck.rm.pushed && geometryCheck.rm.minClear >= 2.5, '人民广场站厅碰撞与净空失败: ' + JSON.stringify(geometryCheck.rm));
    assert(geometryCheck.ws.pushed && geometryCheck.ws.minClear >= 2.5, '汶水路桥下站厅碰撞与净空失败: ' + JSON.stringify(geometryCheck.ws));
    assert(geometryCheck.xzWalkway >= 2.2, '莘庄侧式楼梯内侧通行净空不足 2.2 m: ' + geometryCheck.xzWalkway);
    report.cases.push({ name: 'Concourse collisions & walkway clearance', ...geometryCheck });

    // 拍摄地下标准站厅 + 站台仰视扶梯井视角
    const rmIdx = renmin.idx;
    const rmHallY = await page.evaluate(i => window.__sim.stationObjs[i].concourseLayout.hallFloorY, rmIdx);
    report.shots.push(await snapStationView(page, rmIdx, [-3.6, rmHallY + 1.7, 52.8], [1.2, rmHallY + 1.4, 22], '01_ug_island_unpaid_to_gate.png'));
    report.shots.push(await snapStationView(page, rmIdx, [0, rmHallY + 1.7, 30], [0, rmHallY + 1.2, 46], '02_ug_island_paid_escalator_well.png'));
    report.shots.push(await snapStationView(page, rmIdx, [0, 2.76, 52.2], [0, 5.2, 38], '03_ug_island_plat_looking_up_well.png'));

    // 拍摄高架侧式汶水路站桥下二层站厅与高架站台楼梯口 + 地面天桥莘庄站
    const wsIdx = wenshui.idx;
    const wsHallY = await page.evaluate(i => window.__sim.stationObjs[i].concourseLayout.hallFloorY, wsIdx);
    report.shots.push(await snapStationView(page, wsIdx, [-3.6, wsHallY + 1.7, 52.8], [1.5, wsHallY + 1.4, 20], '04_elevated_side_under_hall.png'));
    report.shots.push(await snapStationView(page, wsIdx, [-8.7, 2.76, 52.6], [-10.4, 1.4, 41], '05_elevated_side_plat_stair_well.png'));
    report.shots.push(await snapStationView(page, xinzhuang.idx, [-8.6, 2.76, 30], [-9.2, 4.6, 46.5], '09_at_grade_overhead_bridge.png'));

    // 2. 加载含地面/下沉天桥站与单拱地下站路线（full11 含上海赛车场下沉露天站、马陆/嘉定高架、地下站）
    await loadRoute(page, 'full11');
    await sleep(300);
    const l11Check = await page.evaluate(() => {
      const S = window.__sim;
      const circuit = S.stationObjs.findIndex(so => so && so.template === 'open_cut_sunken');
      const vault = S.stationObjs.findIndex(so => so && so.template === 'underground_vault');
      const elevIsl = S.stationObjs.findIndex(so => so && so.concourseLayout && so.concourseLayout.mode === 'elevated_under_hall' && so.topology === 'island');
      return {
        circuitIdx: circuit,
        circuitMode: circuit >= 0 ? S.stationObjs[circuit].concourseLayout.mode : null,
        vaultIdx: vault,
        vaultHallY: vault >= 0 ? S.stationObjs[vault].concourseLayout.hallFloorY : null,
        elevIslIdx: elevIsl,
        elevIslHallY: elevIsl >= 0 ? S.stationObjs[elevIsl].concourseLayout.hallFloorY : null
      };
    });
    if (l11Check.vaultIdx >= 0) {
      report.shots.push(await snapStationView(page, l11Check.vaultIdx, [0, 2.76, 52], [0, 5.8, 37], '06_ug_vault_well_open.png'));
    }
    if (l11Check.elevIslIdx >= 0) {
      const hY = l11Check.elevIslHallY;
      report.shots.push(await snapStationView(page, l11Check.elevIslIdx, [-3.5, hY + 1.7, 52.8], [0.5, hY + 1.5, 25], '07_elevated_island_under_hall.png'));
      report.shots.push(await snapStationView(page, l11Check.elevIslIdx, [2.6, 2.76, 53.2], [0, 1.4, 41], '08_elevated_island_plat_well.png'));
    }
    if (l11Check.circuitIdx >= 0) {
      report.shots.push(await snapStationView(page, l11Check.circuitIdx, [8.6, 2.76, 30], [8.5, 5.2, 47], '09_open_cut_overhead_bridge.png'));
    }
    report.cases.push({ name: 'L11 multi-typology check', ...l11Check });

    assert.equal(errors.length, 0, 'Page/console errors detected: ' + errors.join(' | '));
    report.passed = true;
    fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ok: true, mobile: MOBILE, shots: report.shots.length, cases: report.cases.length }));
  } catch (err) {
    report.passed = false;
    report.error = err && err.stack ? err.stack : String(err);
    fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n');
    console.error(err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
})();

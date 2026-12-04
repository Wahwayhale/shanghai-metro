/* ------------------------------------------------------------------
   站台客流边界与避障单测（44_crowd.js）
   验证：
   1. 侧式/双岛换乘站客流严格锁定在外侧站台与 -X 换乘廊，绝不踏入正线轨行区 |x| < 7.4 m
   2. 岛式站与宽体磁浮站台严格收束在屏蔽门内侧，且换乘大厅/走廊不侵入正线包络
   3. 圆形电梯、立柱、扶梯/楼梯井、长椅、换乘中柱与分流护栏推离有效且不把人推出站台
   ------------------------------------------------------------------ */
const path = require('path');
const {
  crowdWalkableXBounds,
  crowdPointHitsObstacle,
  crowdResolvePoint
} = require(path.join(__dirname, '..', '..', 'parts', '44_crowd.js'));

let pass = 0, fail = 0;
const failed = [];
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; failed.push({ name, detail }); }
}

/* ========== 1. 侧式换乘站（如 1 号线莘庄）绝不允许进入轨道区 ========== */
{
  const sideCfg = {
    topology: 'side',
    zPlat: 96,
    zMid: 110,
    zEnd: 120,
    platHalfW: 4.0,
    sidePsdX: 7.38,
    outerCx: 9.32,
    hasTransfer: true,
    trPass: { outerPlat: true, xOff: -9.32, corrHalfW: 1.78, hallHalfW: 1.78, zM: 110, zB: 120 },
    obstacles: [
      { kind: 'box', x0: -10.50, x1: -8.14, z0: 42.9, z1: 51.1, tag: 'stairs' },
      { kind: 'circle', cx: -9.32, cz: 10, r: 0.42, tag: 'column' },
      { kind: 'box', x0: -9.68, x1: -8.96, z0: 14.62, z1: 17.38, tag: 'bench' }
    ]
  };
  const [lMin, lMax] = crowdWalkableXBounds(sideCfg, -1, 0, false);
  const [rMin, rMax] = crowdWalkableXBounds(sideCfg, 1, 0, false);
  ok('侧式 -X 站台边界严格位于屏蔽门外侧（|x| >= 7.84）', lMax <= -7.80 && lMin >= -10.80, [lMin, lMax]);
  ok('侧式 +X 站台边界严格位于屏蔽门外侧（x >= 7.84）', rMin >= 7.80 && rMax <= 10.80, [rMin, rMax]);

  const [trMin, trMax] = crowdWalkableXBounds(sideCfg, -1, 108, false);
  ok('侧式换乘通道边界位于 -X 外侧延伸段，绝不落在轨道区 [-7.4,+7.4]', trMax <= -7.80 && trMin >= -10.80, [trMin, trMax]);

  // 试图把人放在轨道中央 (x = 0 / x = -5.72 / x = +5.72) 必须立刻推回所属站台
  const pTrackCenter = crowdResolvePoint({ x: 0, z: 85 }, sideCfg, -1, true);
  ok('侧式 -X 乘客落入轨行区中央会被强制推回 -X 站台', pTrackCenter.x <= -7.80, pTrackCenter);
  const pTrackRight = crowdResolvePoint({ x: 5.72, z: 30 }, sideCfg, 1, false);
  ok('侧式 +X 乘客落入 +5.72 钢轨会被强制推回 +X 站台', pTrackRight.x >= 7.80, pTrackRight);
  const pRightPastEnd = crowdResolvePoint({ x: 9.3, z: 108 }, sideCfg, 1, true);
  ok('侧式 +X 乘客不得走出站台端头进入无走廊区', pRightPastEnd.z <= 94.7, pRightPastEnd);

  // 避障推离：楼梯井 / 立柱 / 长椅
  const pStair = crowdResolvePoint({ x: -9.32, z: 47 }, sideCfg, -1, false);
  ok('侧式楼梯井中心乘客被推出且仍留在站台内（未掉轨）',
    !crowdPointHitsObstacle(pStair.x, pStair.z, sideCfg.obstacles, 0.26) && pStair.x <= -7.80, pStair);
  const pCol = crowdResolvePoint({ x: -9.32, z: 10 }, sideCfg, -1, false);
  ok('侧式立柱重叠乘客被推出且未掉轨',
    !crowdPointHitsObstacle(pCol.x, pCol.z, sideCfg.obstacles, 0.26) && pCol.x <= -7.80, pCol);
  const pBench = crowdResolvePoint({ x: -9.32, z: 16 }, sideCfg, -1, false);
  ok('侧式长椅重叠乘客被推出且未掉轨',
    !crowdPointHitsObstacle(pBench.x, pBench.z, sideCfg.obstacles, 0.26) && pBench.x <= -7.80, pBench);
}

/* ========== 2. 岛式站与宽体磁浮站台 + 岛式换乘大厅净空 ========== */
{
  const maglevCfg = {
    topology: 'island',
    zPlat: 70,
    zMid: 91,
    zEnd: 103,
    platHalfW: 3.65,
    sidePsdX: 7.73,
    outerCx: 9.67,
    hasTransfer: true,
    trPass: { outerPlat: false, xOff: 0, corrHalfW: 3.2, hallHalfW: 3.6, zM: 91, zB: 103 },
    obstacles: [
      { kind: 'circle', cx: 0, cz: 0, r: 1.48, tag: 'lift' },
      { kind: 'box', x0: -1.60, x1: 1.60, z0: 40.8, z1: 53.2, tag: 'escalator' },
      { kind: 'box', x0: -0.18, x1: 0.18, z0: 72.2, z1: 88.8, tag: 'tr_divider' },
      { kind: 'box', x0: -0.68, x1: 0.68, z0: 95.9, z1: 97.3, tag: 'tr_totem' }
    ]
  };
  const [mMin, mMax] = crowdWalkableXBounds(maglevCfg, -1, 0, false);
  ok('宽体磁浮岛式站台边界收束在 3.65 m 屏蔽门安全内侧', mMin >= -3.20 && mMax <= 3.20, [mMin, mMax]);

  const [hMin, hMax] = crowdWalkableXBounds(maglevCfg, -1, 96, false);
  ok('岛式换乘大厅客流边界远小于 ±4.22 m 列车净空包络', hMin >= -3.25 && hMax <= 3.25, [hMin, hMax]);

  const pLift = crowdResolvePoint({ x: 0.1, z: 0.2 }, maglevCfg, -1, false);
  ok('岛式中央圆形电梯内乘客被推至电梯玻璃井外且未越过屏蔽门',
    !crowdPointHitsObstacle(pLift.x, pLift.z, maglevCfg.obstacles, 0.26) && Math.abs(pLift.x) <= 3.20, pLift);
  const pEsc = crowdResolvePoint({ x: 0.2, z: 47 }, maglevCfg, -1, false);
  ok('岛式扶梯井内乘客被推离且未越过屏蔽门',
    !crowdPointHitsObstacle(pEsc.x, pEsc.z, maglevCfg.obstacles, 0.26) && Math.abs(pEsc.x) <= 3.20, pEsc);
  const pDiv = crowdResolvePoint({ x: 0, z: 80 }, maglevCfg, -1, true);
  ok('换乘走廊中央玻璃护栏处乘客被推离不穿栏',
    !crowdPointHitsObstacle(pDiv.x, pDiv.z, maglevCfg.obstacles, 0.26) && Math.abs(pDiv.x) <= 3.25, pDiv);
  const pTotem = crowdResolvePoint({ x: 0.1, z: 96.6 }, maglevCfg, -1, true);
  ok('换乘大厅中央导向立柱处乘客被推离不穿柱',
    !crowdPointHitsObstacle(pTotem.x, pTotem.z, maglevCfg.obstacles, 0.26) && Math.abs(pTotem.x) <= 3.25, pTotem);
}

/* ========== 3. 门前存在实体障碍时 12s 内完成上下车（绝不死锁或永留剩余人数） ========== */
{
  const THREE = require(path.join(__dirname, '..', '..', 'node_modules', 'three', 'build', 'three.cjs'));
  global.THREE = THREE;
  if (global.PI == null) global.PI = Math.PI;
  if (global.TAU == null) global.TAU = Math.PI * 2;
  if (!global.performance) global.performance = { now: () => 0 };
  if (!global.mulberry32) {
    global.mulberry32 = a => () => { let t = a += 0x6D2B79F5; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const crowdPath = require.resolve(path.join(__dirname, '..', '..', 'parts', '44_crowd.js'));
  delete require.cache[crowdPath];
  const { StationCrowd } = require(crowdPath);
  const obstacles = [
    { kind: 'circle', cx: -2.2, cz: 0, r: 0.9, tag: 'lift' },
    { kind: 'box', x0: -2.8, x1: -1.4, z0: 8, z1: 12, tag: 'bench' },
    { kind: 'box', x0: -2.8, x1: -1.4, z0: -12, z1: -8, tag: 'bench' }
  ];
  const doorsZ = [-36, -24, -12, 0, 12, 24, 36];
  const sc = new StationCrowd(new THREE.Group(), { index: 1, topology: 'island', tr: [] }, true, 1.06, doorsZ, {
    topology: 'island', platHalf: 70, platHalfW: 4.0, obstacles
  });
  sc.startExchange(-1);
  for (let i = 0; i < 240; i++) sc.update(0.05, 1.0, false, -1);
  const st = sc.exchangeStatus();
  ok('门前有障碍物时 12 秒内所有乘客完成乘降（remaining=0, done=true）',
    st.active === true && st.remaining === 0 && st.done === true, st);
}

const out = { passed: fail === 0, pass, fail, failed };
console.log(JSON.stringify(out, null, 1));
process.exit(out.passed ? 0 : 1);

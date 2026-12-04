const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SM = path.resolve(__dirname, '../..');
const worldSrc = fs.readFileSync(path.join(SM, 'parts/40_world.js'), 'utf8');
const sigSrc = fs.readFileSync(path.join(SM, 'parts/48_signals.js'), 'utf8');

const ctx = {
  Math, Number, Object, Array, Set, Map, JSON, console,
  TRACK_LAT: 5.72,
  RAIL_HALF: 0.7175,
  PLAT_HALF: 4.0,
  PSD_X: 4.06,
  CAR_W: 3.0,
  PLATFORM_HALF: 70,
  TUNNEL_R: 8.1,
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v)
};
vm.createContext(ctx);
vm.runInContext(worldSrc, ctx);
vm.runInContext(sigSrc, ctx);

let pass = 0;
function check(cond, msg) {
  assert.strictEqual(!!cond, true, msg);
  pass++;
}

function makeMockRoute(carW) {
  const N = 400;
  const ds = 10;
  const S = new Float32Array(N + 1);
  const P = [];
  for (let i = 0; i <= N; i++) {
    S[i] = i * ds;
    // 0..800m at-grade(0.8), 810..2600m underground(-14), 2610..4000m elevated(10)
    const y = i * ds < 810 ? 0.8 : (i * ds <= 2600 ? -14 : 10);
    P.push({ x: 0, y, z: i * ds });
  }
  const stations = [
    { zh: '地面侧式站', s: 400, y: 0.8, topology: 'side', platformLen: 140 },
    { zh: '地下岛式站', s: 1700, y: -14, topology: 'island', platformLen: 140 },
    { zh: '高架侧式站', s: 3300, y: 10, topology: 'side', platformLen: 140 }
  ];
  const route = {
    N, ds, length: N * ds, S, P, stations,
    platHalf: 70,
    spec: { carW },
    frameAt(s) {
      const idx = Math.max(0, Math.min(N, Math.round(s / ds)));
      return {
        pos: { x: 0, y: P[idx].y, z: s },
        tan: { x: 0, y: 0, z: 1 },
        right: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        cant: 0
      };
    }
  };
  route._tunnelRuns = ctx.tunnelRanges(route);
  return route;
}

const SIG_BOX_W = 0.38;
const SIG_BOX_Y = 2.42;
const MAX_CANT = 0.08;
const CANT_SWAY_AT_SIG = SIG_BOX_Y * Math.sin(MAX_CANT); // ~0.193 m

for (const fam of [
  { name: 'Metro-C', carW: 2.6, underground: true },
  { name: 'Metro-6A', carW: 3.0, underground: true },
  { name: 'Suburban-CRHC', carW: 3.3, underground: true },
  { name: 'Maglev', carW: 3.7, underground: false }
]) {
  const route = makeMockRoute(fam.carW);
  const spec = ctx.tunnelGeometrySpec(route);
  const halfCar = fam.carW * 0.5;

  if (fam.underground) {
    // 1. 盾构双洞不碰撞、底板对称且显著宽于钢轨、拱顶高过地下短吊弦(5.70 m)
    check(ctx.TRACK_LAT - spec.boreR >= 1.85, `${fam.name} twin bores must keep >=1.85m pillar`);
    const boreFootX = Math.sqrt(spec.boreR * spec.boreR - Math.pow(spec.floorY - spec.boreCy, 2));
    check(boreFootX - ctx.RAIL_HALF >= 1.45, `${fam.name} bore right floor margin past outer rail >=1.45m`);
    check(spec.boreCy + spec.boreR >= 5.95, `${fam.name} bore crown clears underground catenary droppers`);

    // 2. 圆形盾构内信号灯：短壁挂横臂紧贴右壁 + 列车满超高净空 >= 1.10m + 右壁间距合理(0.20..0.42m)
    const wallAtSig = Math.sqrt(spec.boreR * spec.boreR - Math.pow(SIG_BOX_Y - spec.boreCy, 2));
    for (const dir of [1, -1]) {
      const pl = ctx.signalPlacementFor(route, 1200, dir);
      check(pl.kind === 'bore', `${fam.name} dir=${dir} s=1200 detected as bore`);
      check(pl.mount === 'wall_bracket', `${fam.name} dir=${dir} bore signal uses wall_bracket`);
      check(pl.bracketLen >= 0.30 && pl.bracketLen <= 0.55, `${fam.name} dir=${dir} compact wall bracket ${pl.bracketLen}`);
      const offFromTrack = Math.abs(pl.lat) - ctx.TRACK_LAT;
      const innerEdge = offFromTrack - SIG_BOX_W * 0.5;
      const outerEdge = offFromTrack + SIG_BOX_W * 0.5;
      check(innerEdge >= halfCar + CANT_SWAY_AT_SIG + 1.10,
        `${fam.name} dir=${dir} bore signal clears train+cant by >=1.10m: inner=${innerEdge.toFixed(3)} vs ${(halfCar + CANT_SWAY_AT_SIG).toFixed(3)}`);
      const wallGap = wallAtSig - outerEdge;
      check(wallGap >= 0.20 && wallGap <= 0.42,
        `${fam.name} dir=${dir} bore signal tucked near right wall (0.20..0.42m): gap=${wallGap.toFixed(3)}`);
    }

    // 3. 明挖矩形箱涵内信号灯（洞口与站端咽喉）：落地立柱 + 充足双侧净空
    check(ctx.isTunnelBoxAtS(route, 830, route._tunnelRuns) === true, `${fam.name} portal throat is box`);
    check(ctx.isTunnelBoxAtS(route, 1200, route._tunnelRuns) === false, `${fam.name} mid-tunnel is circular bore`);
    const plBox = ctx.signalPlacementFor(route, 1580, 1);
    check(plBox.kind === 'box' && plBox.mount === 'pole', `${fam.name} throat signal is box pole`);
    const boxRightClear = (spec.boxHalfW - ctx.TRACK_LAT) - (Math.abs(plBox.lat) - ctx.TRACK_LAT + SIG_BOX_W * 0.5);
    check(boxRightClear >= 0.60, `${fam.name} box wall clear past signal >=0.60m (got ${boxRightClear.toFixed(3)})`);

    // 4. 岛式车站内信号灯位于外侧且不碰站墙(9.9m)与列车
    const plIsl = ctx.signalPlacementFor(route, 1700, 1);
    check(plIsl.kind === 'station_island', `${fam.name} island station detected`);
    check(Math.abs(plIsl.lat) - ctx.TRACK_LAT - SIG_BOX_W * 0.5 >= halfCar + 1.2, `${fam.name} island station signal clears train`);
    check(Math.abs(plIsl.lat) + SIG_BOX_W * 0.5 < 9.5, `${fam.name} island station signal inside outer wall`);

    // 4b. 明挖洞口 U 型槽与洞口下坡段自动生成地面开洞（延伸至隧道顶板完全沉入地面以下）
    route.R = route.P.map(() => ({ x: 1, y: 0, z: 0 }));
    const cutouts = ctx.collectPortalGroundCutouts(route);
    check(cutouts.length === 2, `${fam.name} collects 2 portal ground cutouts (got ${cutouts.length})`);
    check(cutouts.every(poly => poly.length >= 4), `${fam.name} portal cutouts have valid polygons`);
    // 模拟真实 3% 下坡洞口：验证开洞沿洞内覆盖整个 y + boxH >= -0.25 区段
    const slopeRoute = makeMockRoute(fam.carW);
    for (let i = 75; i <= 115; i++) {
      slopeRoute.P[i].y = 0.8 - (i - 75) * 0.35; // 810m 处 y=-1.3, 830m 处 y=-2.0 (洞口), 980m 处 y=-7.25
    }
    for (let i = 116; i <= 255; i++) slopeRoute.P[i].y = -14;
    slopeRoute._tunnelRuns = ctx.tunnelRanges(slopeRoute);
    slopeRoute.R = slopeRoute.P.map(() => ({ x: 1, y: 0, z: 0 }));
    const slopeCuts = ctx.collectPortalGroundCutouts(slopeRoute);
    const zs0 = slopeCuts[0].map(pt => pt[1]);
    check(Math.max(...zs0) >= 960, `${fam.name} sloped portal ground cutout clears descending tunnel crown (maxZ=${Math.max(...zs0)})`);
  }

  // 5. 侧式站台信号灯避让至双线中央，绝不侵入 7.38m 屏蔽门与站台板
  const plSide = ctx.signalPlacementFor(route, 400, 1);
  check(plSide.kind === 'station_outer', `${fam.name} side station detected`);
  check(Math.abs(plSide.lat) < ctx.TRACK_LAT - 1.5, `${fam.name} side station signal avoids outer PSD`);
  check(ctx.TRACK_LAT - Math.abs(plSide.lat) - SIG_BOX_W * 0.5 >= halfCar + 0.25, `${fam.name} side station inner signal clears train`);

  // 6. 地面与高架明线信号灯：不侵入列车且地面段在 8.50m 声屏障以内
  const plAt = ctx.signalPlacementFor(route, 200, 1);
  check(plAt.kind === 'atgrade', `${fam.name} atgrade detected`);
  const atInner = Math.abs(plAt.lat) - ctx.TRACK_LAT - SIG_BOX_W * 0.5;
  check(atInner >= halfCar + 0.35, `${fam.name} atgrade signal clears train`);
  if (fam.carW <= 3.3) {
    check(Math.abs(plAt.lat) + SIG_BOX_W * 0.5 <= 8.45, `${fam.name} atgrade signal stays inside 8.50m sound barrier`);
  }
}

// 7. 源码静态校验：整体道床顶宽 >= 7.20m 完整承托外轨承轨台(6.64m)，有砟道床顶宽 >= 7.00m 承托轨枕(6.97m)
check(/\[-7\.24,\s*-0\.29\]/.test(worldSrc) && /\[7\.24,\s*-0\.29\]/.test(worldSrc), 'slabProfile flat top covers outer rail plinth');
check(/\[-7\.05,\s*-0\.27\]/.test(worldSrc) && /\[7\.05,\s*-0\.27\]/.test(worldSrc), 'bedProfile flat top covers outer sleepers');
check(/Math\.ceil\(\(i1 - i0\) \/ step\)/.test(worldSrc), 'extrudeAlongChunk reaches exact i1 endpoint');

console.log(JSON.stringify({ passed: true, pass }));

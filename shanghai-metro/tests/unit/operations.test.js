const assert = require('assert/strict');
const { aiUpdate, aiDwellStep, aiSafeSpeed, AI_DEFAULTS } = require('../../parts/54_aibody');
const { readStationKit } = require('../../scripts/station-assets');

let checks = 0;
function check(name, test) {
  test();
  checks++;
}
function dwelling(overrides = {}) {
  return Object.assign({ state: 'dwell', idx: 1, dir: 1, dwellT: 0, dwellNeed: 26,
    holdT: 0, doorT: 0, doorPhaseT: 0 }, overrides);
}
function dwellFor(self, seconds, leader = null, policy = {}) {
  const events = [];
  for (let step = 0; step < seconds * 120 && self.state === 'dwell'; step++) {
    aiDwellStep(self, 1 / 120, leader, { ...AI_DEFAULTS, ...policy }, events);
  }
  return events;
}

check('车门完整阶段、警示与闭锁先于发车', () => {
  const self = dwelling();
  const events = dwellFor(self, 28);
  assert.deepEqual(events, ['doors:boarding', 'doors:warning', 'doors:closing', 'doors:locked', 'station:depart']);
  assert.equal(self.doorT, 0);
  assert.equal(self.idx, 2);
});
check('最短办客时间不能由缩短 dwellNeed 绕过', () => {
  const self = dwelling({ dwellNeed: 0 });
  dwellFor(self, 16);
  assert.equal(self.state, 'dwell');
  dwellFor(self, 4);
  assert.equal(self.state, 'run');
});
check('扣车跨过关门点仍开门办客，解除后重新警示闭锁', () => {
  const self = dwelling({ holdT: 60 });
  dwellFor(self, 40);
  assert.equal(self.doorT, 1);
  assert.equal(self.doorPhase, 'boarding');
  self.holdT = 0;
  dwellFor(self, 4);
  assert.equal(self.state, 'dwell');
  dwellFor(self, 4);
  assert.equal(self.state, 'run');
});
check('关门过程中收到扣车重新开门', () => {
  const self = dwelling({ doorPhase: 'closing', doorT: 0.4, dwellT: 24 });
  self.holdT = 10;
  dwellFor(self, 3);
  assert.equal(self.doorT, 1);
  assert.equal(self.state, 'dwell');
});
check('屏蔽门未闭锁不得发车', () => {
  const self = dwelling({ doorPhase: 'locked', doorT: 0, dwellT: 30 });
  dwellFor(self, 4, null, { departureAllowed: false });
  assert.equal(self.state, 'dwell');
  dwellFor(self, 1);
  assert.equal(self.state, 'run');
});
check('前方占用时禁止发车，清空后正常运行', () => {
  const self = dwelling();
  dwellFor(self, 50, { gap: 20, v: 0 });
  assert.equal(self.doorT, 1);
  assert.equal(self.state, 'dwell');
  dwellFor(self, 8);
  assert.equal(self.state, 'run');
});
check('早到等待超过300秒也不得提前发车', () => {
  const self = dwelling({ dwellNeed: 400 });
  dwellFor(self, 330);
  assert.equal(self.state, 'dwell');
  assert.equal(self.doorT, 1);
  dwellFor(self, 72);
  assert.equal(self.state, 'run');
});
check('追踪速度满足反应距离、制动距离和安全余量不变量', () => {
  for (const gap of [0, 30, 55, 60, 150, 420, 1000, 3000]) {
    const speed = aiSafeSpeed(gap, 0.95, 1.2, 55);
    assert.ok(speed * 1.2 + speed * speed / 1.9 <= Math.max(0, gap - 55) + 1e-9);
  }
});
check('超出420米仍提前约束高速列车', () => {
  assert.ok(aiSafeSpeed(600, 0.95, 1.2, 55) < 120 / 3.6);
});
check('异常近距离不推进越过安全余量，正反向一致', () => {
  for (const direction of [-1, 1]) {
    const self = { state: 'run', idx: 1, dir: direction, s: 1000, v: 30, vmax: 120,
      vmaxMs: 120 / 3.6, stops: false, phase: 0, holdT: 0,
      path: { stations: [{ stopS: 100 }, { stopS: 4000 }], length: 6000, atpLimit: () => 120 },
      gapToStop: () => 3000 };
    const result = aiUpdate(self, 1 / 120, { gap: 55.01, v: 0 });
    assert.ok(Math.abs(self.s - 1000) <= 0.010001);
    assert.equal(self.v, 0);
    assert.ok(result.events.includes('protection:stop'));
  }
});
check('Blender来源、网格预算与Y向上坐标可核验', () => {
  const data = readStationKit();
  const column = data.meshes.column;
  const heights = column.positions.filter((value, index) => index % 3 === 1);
  assert.equal(Math.min(...heights), -0.5);
  assert.equal(Math.max(...heights), 0.5);
  assert.ok(Object.values(data.meshes).reduce((total, mesh) => total + mesh.triangles, 0) <= 2200);
});
console.log(JSON.stringify({ passed: true, checks }));

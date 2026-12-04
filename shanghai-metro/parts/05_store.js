/* =====================================================================
   分域状态中心（Phase 0 · 05_store.js）
   ---------------------------------------------------------------------
   将原全局上帝对象 G 拆分为 5 个职责清晰、可校验、可序列化的状态域：
     1. world     — 时钟、天气/时段、画质、当前线网与渲染性能统计
     2. consist   — 列车实例状态（本务与 AI 列车同构共享契约）
     3. signaling — 驾驶模式（OFF/RM/SM/AM/NRM）、ATP 包络、CBTC/计轴、ATO
     4. duty      — 执勤值乘、运营日任务、驾照考试、折返与违章考核
     5. sandbox   — 漫游步行、相机视角、候车/乘车引用、跨线换乘与 ATS 干预

   向后兼容桥（createLegacyBridge）：
     在迁移期通过 Object.defineProperty + Proxy 将 G.<prop> 透明路由到
     所属状态域，消除一处重置另一处残留的状态漂移，并检测未声明字段写入。
   ===================================================================== */

const STORE_SCHEMA = 1;

const GAME_MODES = ['menu', 'loading', 'driving', 'paused', 'turnback', 'results'];
const DIFF_LEVELS = ['easy', 'normal', 'hard'];
const QUALITY_LEVELS = ['low', 'medium', 'high'];
const CONTROL_MODES = ['OFF', 'RM', 'SM', 'AM', 'NRM'];
const SIG_INFRA_MODES = ['cbtc', 'fixed'];
const PLAY_MODES = ['single', 'day', 'sandbox'];
const DUTY_TRACKS = ['manual_master', 'standard_duty', 'sandbox'];
const STOP_STATES = ['run', 'stop', 'dwell'];
const NOTCH_MODES = ['notch', 'smooth'];

function cloneDefaultValue(val) {
  if (Array.isArray(val)) return val.map(cloneDefaultValue);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val)) out[k] = cloneDefaultValue(val[k]);
    return out;
  }
  return val;
}

function makeDefaults(template) {
  const out = {};
  for (const k of Object.keys(template)) out[k] = cloneDefaultValue(template[k]);
  return out;
}

/** @returns {import('../types/metro').WorldState & Record<string, any>} */
function createDefaultWorld() {
  return {
    mode: 'menu',
    paused: false,
    ready: false,
    clock: 0,
    routeIdx: 0,
    tod: 'dusk',
    weather: 'clear',
    diff: 'normal',
    voice: 'on',
    timeScale: 1,
    quality: 'medium',
    autoQuality: true,
    autoDRS: true,
    renderScale: 1,
    renderPR: 1,
    renderPx: 0,
    msaa: 0,
    shakeOn: true,
    shakeAmp: 0.0022,
    hudMinimal: false,
    touchMode: false,
    onboardOpen: false,
    onboardStep: 0,
    runSeed: null,
    singleSeed: null,
    activeService: null,
    serviceKind: '大交路',
    serviceVariantId: 'std',
    destZh: '',
    briefVariant: 'std',
    briefReverse: false,
    reverse: false,
    stopPlan: null,
    ttStats: null,
    aiSched: null,
    culledCount: 0,
    cityStats: null,
    roadRuns: 0,
    roadStats: null,
    lampCount: 0,
    landmarks: 0,
    treeCount: 0,
    resourceDisposal: null,
    diagIdx: 0,
    fps: 0,
    fpsProvisional: false,
    frameMs: 0,
    gamepad: null,
    /* 运行期内部节流与渲染状态 */
    _bloomAt: 0,
    _bloomPending: null,
    _glLost: false,
    _shadowDirty: false,
    _shadowForce: false,
    _shadowQuality: null,
    _shadowS: null,
    _shadowSun: null,
    _shadowTheme: null,
    _shadowUnderground: false,
    _lightT: 0,
    _tunnelLit: null,
    _wasInTunnel: false,
    _portalFlash: 0,
    _crowdT: 0,
    _logT: 0,
    _pisT: 0,
    _ttT: 0,
    _fpsBuf: null,
    _fpsCooldown: 0,
    _fpsSum: 0,
    _frames: 0,
    _slowStreak: 0,
    _drsFastN: 0,
    _drsLastAt: 0,
    _drsSlowN: 0,
    _diagHalf: false,
    _dialT: 0,
    _hudMinimalBound: false,
    _interiorTick: 0,
    _tpUiBound: false,
    _wbBound: false,
    aiT: 0
  };
}

/**
 * 列车实例状态（本务与 AI 列车同构契约）。
 * @param {Partial<import('../types/metro').ConsistState>} [overrides]
 */
function createConsistState(overrides) {
  const base = {
    carNo: '02014',
    consistFamily: 'Metro-6A',
    cars: 6,
    s: 0,
    v: 0,
    a: 0,
    dir: 1,
    lateral: -5.72,
    notch: 0,
    lever: 0,
    notchMode: 'notch',
    eb: false,
    holdingBrake: false,
    doorsOpen: false,
    doorSide: 'L',
    doorT: 0,
    _doorOpenClock: 0,
    doorWarned: false,
    drive: null,
    _driveResponse: null,
    _drivePrevA: 0,
    _driveComfort: null,
    slipping: false,
    _slipWarned: false,
    loadAw: 1,
    paxCount: 0,
    totalMassKg: 230000,
    energy: 0,
    energyTraction: 0,
    regen: 0,
    regenOn: false,
    coupler: null,
    couplerPeak: { tension: 0, compression: 0 },
    fault: null,
    faultCount: 0,
    speedLog: [],
    announced: {},
    depFromS: 0,
    stopState: 'run',
    stopErr: 0,
    stopScore: 0,
    targetIdx: 0,
    crowdStatus: null,
    _crowdStatusT: 0,
    doorAt: {},
    results: [],
    puncDelay: 0,
    finishTimer: -1,
    autoLimit: false,
    reverser: 1,
    pantoUp: true,
    hscbClosed: true,
    catenaryV: 1500,
    doorBypass: false,
    doorBypassCoverOpen: false,
    wiperMode: 0,
    headlightOn: true,
    cabLampOn: false,
    tcmsTab: 0,
    isolatedDoors: [],
    radioLog: null
  };
  return overrides ? Object.assign(base, overrides) : base;
}

/** @returns {import('../types/metro').SignalingState & Record<string, any>} */
function createDefaultSignaling() {
  return {
    controlMode: 'SM',
    sigMode: 'cbtc',
    atpWarn: false,
    atpBrake: false,
    atpSbi: false,
    atpEbi: false,
    atpViol: 0,
    ebCount: 0,
    rollbackRefS: null,
    rollbackTriggered: false,
    maEndS: Infinity,
    vTarget: 0,
    vPermitted: 80,
    vWarn: 83,
    vSbi: 82,
    vEbi: 85,
    limit: 80,
    leaderGap: null,
    leaderNo: '',
    autoEntryGap: null,
    atpBeepT: null,
    ato: false,
    atoState: 'run',
    atoTimer: 0,
    aiTakeover: false,
    aiTakeoverDelay: 60,
    slowzone: null,
    interlockLocks: [],
    occupiedAxles: [],
    cbtcBadge: 'SM-C',
    maDist: 1000,
    logTargetBar: 1,
    limitReason: '',
    atpSbiLatch: false,
    doorEnable: true,
    respotNeeded: false,
    reverseAuth: false,
    stopStatus: 'dwell'
  };
}

/** @returns {import('../types/metro').DutyState & Record<string, any>} */
function createDefaultDuty() {
  return {
    playMode: 'single',
    dutyTrack: 'standard_duty',
    session: null,
    sessionSeed: null,
    sessionMinutes: 120,
    sessionLegs: null,
    exam: false,
    examTasks: [],
    examDone: 0,
    turnback: null,
    penalties: 0,
    atoTime: 0,
    driveTime: 0,
    dutyLocked: false,
    dutyTrackExplicit: '',
    cabCheckConfirmed: true,
    wrongDoorSideCount: 0,
    turnbackQuickCount: 0,
    dutyPaid: false,
    lastDutyPay: null,
    _faultRng: null
  };
}

/** @returns {import('../types/metro').SandboxState & Record<string, any>} */
function createDefaultSandbox() {
  return {
    walk: null,
    freeCam: null,
    camMode: 0,
    yaw: 0,
    pitch: -0.02,
    orbit: { az: 0.7, el: 0.26, dist: 34 },
    dragging: false,
    lastX: 0,
    lastY: 0,
    _bumpDir: 1,
    _bumpNextS: null,
    _bumpPrevS: null,
    _bumpSeed: 1,
    _bumpT: -1,
    _cabFov: 58,
    _camFollowAnchor: null,
    _camLastMode: -1,
    _lastShakeOff: 0,
    nextTrainRef: null,
    nextTrainNo: null,
    nextTrainEta: null,
    rideTrainId: null,
    transferPending: null,
    atsActions: [],
    cabHover: null,
    roamingAutoEnter: false,
    fareTrip: null
  };
}

const DOMAIN_FACTORIES = {
  world: createDefaultWorld,
  consist: createConsistState,
  signaling: createDefaultSignaling,
  duty: createDefaultDuty,
  sandbox: createDefaultSandbox
};

const DOMAIN_FIELDS = Object.freeze({
  world: Object.freeze(Object.keys(createDefaultWorld())),
  consist: Object.freeze(Object.keys(createConsistState())),
  signaling: Object.freeze(Object.keys(createDefaultSignaling())),
  duty: Object.freeze(Object.keys(createDefaultDuty())),
  sandbox: Object.freeze(Object.keys(createDefaultSandbox()))
});

const FIELD_TO_DOMAIN = Object.create(null);
for (const domainName of Object.keys(DOMAIN_FIELDS)) {
  for (const field of DOMAIN_FIELDS[domainName]) {
    if (FIELD_TO_DOMAIN[field]) {
      throw new Error(`状态域字段冲突：${field} 同时存在于 ${FIELD_TO_DOMAIN[field]} 与 ${domainName}`);
    }
    FIELD_TO_DOMAIN[field] = domainName;
  }
}

/** 创建完整五域状态中心 */
function createStore(opts) {
  const store = {
    schema: STORE_SCHEMA,
    world: createDefaultWorld(),
    consist: createConsistState(),
    signaling: createDefaultSignaling(),
    duty: createDefaultDuty(),
    sandbox: createDefaultSandbox(),
    undeclaredWrites: [],
    strictUnknown: !!(opts && opts.strictUnknown)
  };
  return store;
}

function resetDomain(store, domainName, overrides) {
  const factory = DOMAIN_FACTORIES[domainName];
  if (!factory) throw new Error('未知状态域：' + domainName);
  const fresh = factory();
  if (overrides) Object.assign(fresh, overrides);
  store[domainName] = fresh;
  return fresh;
}

function serializeDomain(store, domainName) {
  const obj = store && store[domainName];
  if (!obj) throw new Error('未知状态域：' + domainName);
  const out = { _schema: STORE_SCHEMA, _domain: domainName };
  for (const key of DOMAIN_FIELDS[domainName]) {
    if (key.startsWith('_')) continue;
    const val = obj[key];
    if (key === 'nextTrainRef' || key === 'atpBeepT') continue;
    if (typeof val === 'function') continue;
    if (val === Infinity) { out[key] = '__INF__'; continue; }
    out[key] = cloneDefaultValue(val);
  }
  return out;
}

function validateDomainPayload(domainName, raw) {
  if (!DOMAIN_FACTORIES[domainName]) return { ok: false, reason: '未知状态域：' + domainName };
  if (!raw || typeof raw !== 'object') return { ok: false, reason: '状态载荷不是对象' };

  const defaults = DOMAIN_FACTORIES[domainName]();
  const next = makeDefaults(defaults);

  for (const key of DOMAIN_FIELDS[domainName]) {
    if (!(key in raw) || key.startsWith('_')) continue;
    let val = raw[key];
    if (val === '__INF__') val = Infinity;
    const defVal = defaults[key];

    if (typeof defVal === 'number') {
      if (val === Infinity && key === 'maEndS') { next[key] = Infinity; continue; }
      if (!Number.isFinite(val)) return { ok: false, reason: `${domainName}.${key} 非有限数值` };
      next[key] = val;
    } else if (typeof defVal === 'boolean') {
      if (typeof val !== 'boolean') return { ok: false, reason: `${domainName}.${key} 应为布尔值` };
      next[key] = val;
    } else if (typeof defVal === 'string') {
      if (typeof val !== 'string') return { ok: false, reason: `${domainName}.${key} 应为字符串` };
      next[key] = val;
    } else if (Array.isArray(defVal)) {
      if (!Array.isArray(val)) return { ok: false, reason: `${domainName}.${key} 应为数组` };
      next[key] = cloneDefaultValue(val);
    } else {
      next[key] = val == null ? null : cloneDefaultValue(val);
    }
  }

  /* 域内关键不变量校验 */
  if (domainName === 'world') {
    if (!GAME_MODES.includes(next.mode)) return { ok: false, reason: '非法 mode: ' + next.mode };
    if (!DIFF_LEVELS.includes(next.diff)) return { ok: false, reason: '非法 diff: ' + next.diff };
    if (!QUALITY_LEVELS.includes(next.quality)) return { ok: false, reason: '非法 quality: ' + next.quality };
  } else if (domainName === 'consist') {
    if (![1, -1].includes(next.dir)) return { ok: false, reason: '非法 dir: ' + next.dir };
    if (!STOP_STATES.includes(next.stopState)) return { ok: false, reason: '非法 stopState: ' + next.stopState };
    if (!NOTCH_MODES.includes(next.notchMode)) return { ok: false, reason: '非法 notchMode: ' + next.notchMode };
    if (next.doorT < 0 || next.doorT > 1) return { ok: false, reason: 'doorT 越界: ' + next.doorT };
  } else if (domainName === 'signaling') {
    if (!CONTROL_MODES.includes(next.controlMode)) return { ok: false, reason: '非法 controlMode: ' + next.controlMode };
    if (!SIG_INFRA_MODES.includes(next.sigMode)) return { ok: false, reason: '非法 sigMode: ' + next.sigMode };
  } else if (domainName === 'duty') {
    if (!PLAY_MODES.includes(next.playMode)) return { ok: false, reason: '非法 playMode: ' + next.playMode };
    if (!DUTY_TRACKS.includes(next.dutyTrack)) return { ok: false, reason: '非法 dutyTrack: ' + next.dutyTrack };
  }
  return { ok: true, data: next };
}

function validateAndHydrateDomain(store, domainName, raw) {
  const chk = validateDomainPayload(domainName, raw);
  if (!chk.ok) return chk;
  store[domainName] = chk.data;
  return { ok: true, data: store[domainName] };
}

/**
 * 构建向后兼容桥 G：
 * 所有读写按字段归属自动映射至 store.world / consist / signaling / duty / sandbox，
 * 消灭全局游离字段；未声明字段写入在开发/测试期被捕获。
 */
function createLegacyBridge(store, opts) {
  const target = {};
  const strict = !!(opts && opts.strictUnknown) || !!store.strictUnknown;
  const extra = Object.create(null);

  for (const field of Object.keys(FIELD_TO_DOMAIN)) {
    const domain = FIELD_TO_DOMAIN[field];
    Object.defineProperty(target, field, {
      enumerable: true,
      configurable: true,
      get() {
        return store[domain][field];
      },
      set(v) {
        store[domain][field] = v;
      }
    });
  }

  return new Proxy(target, {
    get(obj, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(obj, prop, receiver);
      if (prop === '__store') return store;
      if (Object.prototype.hasOwnProperty.call(FIELD_TO_DOMAIN, prop)) {
        return store[FIELD_TO_DOMAIN[prop]][prop];
      }
      return extra[prop];
    },
    set(obj, prop, value) {
      if (typeof prop === 'symbol') return Reflect.set(obj, prop, value);
      if (Object.prototype.hasOwnProperty.call(FIELD_TO_DOMAIN, prop)) {
        store[FIELD_TO_DOMAIN[prop]][prop] = value;
        return true;
      }
      const rec = String(prop);
      if (!store.undeclaredWrites.includes(rec)) store.undeclaredWrites.push(rec);
      if (strict) {
        throw new Error(`禁止向 G 写入未在状态域中声明的字段：G.${rec}`);
      }
      if (typeof console !== 'undefined' && console.warn) {
        console.warn(`[store] 未声明的状态写入 G.${rec}（请补充至 05_store.js 状态域）`);
      }
      extra[prop] = value;
      return true;
    },
    has(obj, prop) {
      return Object.prototype.hasOwnProperty.call(FIELD_TO_DOMAIN, prop) || Object.prototype.hasOwnProperty.call(extra, prop);
    },
    ownKeys() {
      return [...Object.keys(FIELD_TO_DOMAIN), ...Object.keys(extra)];
    },
    getOwnPropertyDescriptor(obj, prop) {
      if (Object.prototype.hasOwnProperty.call(FIELD_TO_DOMAIN, prop)) {
        return { enumerable: true, configurable: true, writable: true, value: store[FIELD_TO_DOMAIN[prop]][prop] };
      }
      if (Object.prototype.hasOwnProperty.call(extra, prop)) {
        return { enumerable: true, configurable: true, writable: true, value: extra[prop] };
      }
      return undefined;
    }
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    STORE_SCHEMA,
    GAME_MODES,
    DIFF_LEVELS,
    QUALITY_LEVELS,
    CONTROL_MODES,
    SIG_INFRA_MODES,
    PLAY_MODES,
    DUTY_TRACKS,
    DOMAIN_FIELDS,
    FIELD_TO_DOMAIN,
    createDefaultWorld,
    createConsistState,
    createDefaultSignaling,
    createDefaultDuty,
    createDefaultSandbox,
    createStore,
    resetDomain,
    serializeDomain,
    validateDomainPayload,
    validateAndHydrateDomain,
    createLegacyBridge
  };
}

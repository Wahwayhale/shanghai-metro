/* ================================================================
   核心状态 / 渲染基础设施 / 主循环
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */
const $ = id => document.getElementById(id);
const STORE = (typeof require === 'function' ? require('./05_store.js') : null)?.createStore
  ? (typeof require === 'function' ? require('./05_store.js') : { createStore, createLegacyBridge }).createStore()
  : createStore();
const G = createLegacyBridge(STORE);

function nearestNotch(lever) {
  const value = clamp(Number.isFinite(lever) ? lever : 0, -1, 1);
  return value < 0 ? Math.round(value * 7) : Math.round(value * 4);
}

function setManualLever(lever) {
  if (G.ato) return false;
  const value = clamp(Number.isFinite(lever) ? lever : 0, -1, 1);
  if (G.notchMode === 'smooth') {
    G.lever = value;
  } else {
    G.notch = nearestNotch(value);
    G.lever = notchToLever(G.notch);
  }
  return true;
}

function stepManualNotch(direction) {
  if (G.ato || G.notchMode === 'smooth') return false;
  const current = Number.isFinite(G.notch) ? Math.round(G.notch) : 0;
  G.notch = clamp(current + Math.sign(direction), -7, 4);
  G.lever = notchToLever(G.notch);
  return true;
}

let renderer, camera, scene, composer, bloomPass, fxaaPass, sun, skyMesh, hemi;
let path = null, line = null, routeDef = null, theme = THEMES.dusk;
let train = null, aiTrains = [], stationObjs = [], worldGroup = null, stationLights = [];
let tunnelLights = [];   // 隧道照明跟随灯（建模提升）
const SL_OFF = [[-8.2, 4.6, -40], [8.2, 4.6, -40], [-8.2, 4.6, 40], [8.2, 4.6, 40]];
let hero = null;
let clock = new THREE.Clock();
let matInited = false;
/* ---------------------------------------------------------------- 初始化 */
/* ---------------- 渲染分辨率与像素预算 ----------------
   性能目标硬件：780M 核显 + 2K 屏（2560×1440），要求 60 fps。
   核显的瓶颈是填充率与内存带宽，不是顶点。所以像素数必须显式控制。

   关键换算（2K 屏）：
     pixelRatio 1.80 → 4608×2592 = 11.9 MP（当前默认，是 1080p 的 5.8 倍）
     pixelRatio 1.00 → 2560×1440 =  3.7 MP
     pixelRatio 0.75 → 1920×1080 =  2.1 MP  ← 「1080p 画质」的等价点

   因此把画质档位改为「目标像素预算」，而不是 pixelRatio 倍数：
   低 = 1.4 MP（约 720p）、中 = 2.1 MP（1080p）、高 = 3.7 MP（原生 2K）。
   这样同一档在不同屏幕上表现一致，换屏不用重调。 */
const PIXEL_BUDGET = {
  low: 1.4e6,
  medium: 2.1e6,
  high: 3.7e6
};

/** 按目标像素预算算 pixelRatio。
 *  three.js 里 setPixelRatio(pr) 的效果是「绘制缓冲 = CSS 尺寸 × pr」，
 *  所以要达到目标像素数，pr = sqrt(预算 / CSS 像素数)。
 *
 *  上限必须取 devicePixelRatio，不能用 1.0：
 *  Windows 显示缩放 150% 时，window.innerWidth 是 **CSS 像素**
 *  （2560 物理宽 → 1707 CSS 宽），pr=1.0 意味着绘制缓冲只有 1707×960，
 *  被拉伸到 2560×1440 显示 —— 所有 3D 里的文字（站名牌、PIS、
 *  目的地屏）都会明显发虚。这正是「字体不清晰」的主因。
 *  取 dpr 就正好落在原生物理分辨率上。 */
function pixelRatioForBudget(budget) {
  const cssPx = window.innerWidth * window.innerHeight;
  if (cssPx <= 0) return 1;
  const dpr = window.devicePixelRatio || 1;
  const raw = Math.sqrt(budget / cssPx);
  return clamp(raw, 0.5, Math.max(1, dpr));
}

function applyRenderScale(resizeCanvas = true) {
  if (!renderer) return;
  const baseBudget = PIXEL_BUDGET[G.quality] || PIXEL_BUDGET.medium;
  const budget = G._diagHalf ? baseBudget * 0.25 : baseBudget;
  const rscale = G.autoDRS === false ? 1 : (G.renderScale == null ? 1 : G.renderScale);
  const basePr = pixelRatioForBudget(budget);
  const pr = basePr * rscale;
  /* 有 EffectComposer 时保持屏幕 canvas 像素尺寸不变，只缩离屏合成 target，
     避免动态分辨率调整触发 renderer.setSize() 重建/清空主画布导致的闪烁 */
  if (resizeCanvas || !composer || G.quality === 'low') {
    const canvasPr = (!composer || G.quality === 'low') ? pr : basePr;
    renderer.setPixelRatio(canvasPr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  if (composer && composer.setPixelRatio) composer.setPixelRatio(pr);
  G.renderPR = pr;
  const w = Math.max(1, Math.floor(window.innerWidth * pr));
  const h = Math.max(1, Math.floor(window.innerHeight * pr));
  G.renderPx = w * h;
  if (composer && composer.setSize) {
    composer.setSize(window.innerWidth, window.innerHeight);
    /* Bloom 始终保持半分辨率，防止 composer.setSize 将其意外拉回全分辨率 */
    if (bloomPass) {
      const bw = Math.max(1, Math.floor(w * 0.5));
      const bh = Math.max(1, Math.floor(h * 0.5));
      if (bloomPass.resolution) bloomPass.resolution.set(bw, bh);
      if (bloomPass.setSize) bloomPass.setSize(bw, bh);
    }
  }
  /* FXAA 的采样步长按绘制缓冲尺寸算，换档/缩放后必须同步，否则抗锯齿失效 */
  if (fxaaPass && fxaaPass.material && fxaaPass.material.uniforms.resolution) {
    fxaaPass.material.uniforms.resolution.value.set(1 / w, 1 / h);
  }
}

function initRenderer() {
  const canvas = $('scene');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.12, 2900);
  camera.position.set(0, 3, 10);
  /* 初始按「中」档（1080p 画质）定像素预算，之后 applySettings 会按用户档位覆盖 */
  G.quality = 'medium';
  applyRenderScale(true);
  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyRenderScale(true);
}

function makeComposer(targetScene, deferBloom = false) {
  if (composer) { disposeComposerResources(composer); composer = null; }
  bloomPass = null;
  fxaaPass = null;
  G._bloomAt = 0;
  G._bloomPending = null;
  if (G.quality === 'low') return;
  const MSAA = { high: 0, medium: 0, low: 0 };
  const samples = MSAA[G.quality] != null ? MSAA[G.quality] : 2;
  const pr = G.renderPR || 1;
  const w = Math.max(1, Math.floor(window.innerWidth * pr));
  const h = Math.max(1, Math.floor(window.innerHeight * pr));
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, samples
  });
  G.msaa = samples;
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(targetScene, camera));
  G._bloomPending = targetScene;
  if (!deferBloom) installBloomChain();
}

function setComposerScene(targetScene) {
  if (!targetScene) return;
  if (G.quality === 'low') {
    if (composer) { disposeComposerResources(composer); composer = null; }
    bloomPass = null; fxaaPass = null; G._bloomPending = null;
    return;
  }
  if (composer && composer.passes && composer.passes.length > 1 && composer.passes[0] && 'scene' in composer.passes[0]) {
    composer.passes[0].scene = targetScene;
    composer.passes[0].camera = camera;
    if (bloomPass && typeof theme !== 'undefined' && theme) bloomPass.strength = theme.bloom * 0.20;
    G._bloomPending = null;
    return;
  }
  makeComposer(targetScene, false);
}

/* 真正把 Bloom + 暗角 + 输出 装上去。由 updateGame 在首帧后调用一次。 */
function installBloomChain() {
  const targetScene = G._bloomPending;
  G._bloomPending = null;
  if (!targetScene || G.quality === 'low') return;
  if (!composer) { makeComposer(targetScene); return; }
  /* 移除除 RenderPass 之外的旧 pass（重复调用时保持幂等） */
  disposeComposerResources(composer, true);
  bloomPass = null;
  fxaaPass = null;
  /* Bloom 只在「中/高」档启用。
     中档把 bloom 分辨率再降一半：UnrealBloomPass 内部 5 级 mip 都是
     从这张基准分辨率继续减半，所以基准减半等于整条链路的像素成本降到 1/4，
     而泛光本身是低频效果，减半肉眼几乎看不出。
     低档直接跳过整个 composer。 */
  if (G.quality === 'medium' || G.quality === 'high') {
    const pr = G.renderPR || 1;
    const w = Math.max(1, Math.floor(window.innerWidth * pr));
    const h = Math.max(1, Math.floor(window.innerHeight * pr));
    /* 泛光一律半分辨率：UnrealBloomPass 内部是 5 级 mip + 双向模糊，
       整体片元量约为主画面的 1.33 倍。精细档原来用全分辨率，
       在 3.69 MP 下这一项就要吃掉近 5 MP 的片元工作量 —— 是
       「原生 2K 只有 40fps」的主要来源之一。
       泛光本身是低频效果，半分辨率肉眼几乎看不出差别。 */
    const bScale = 0.5;
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(w * bScale), Math.floor(h * bScale)),
      theme.bloom * 0.20, 0.60, 1.35
    );
    composer.addPass(bloomPass);
  } else {
    bloomPass = null;
  }
  /* 暗角（vignette）不再单独占一个 pass：全屏 pass 在 3.69MP 下每个
     就是 3.69 MP 的片元工作量，而暗角只是一次亮度乘法。
     把它并到 FXAA 的着色器末尾，等于白拿 3.7 MP 的预算。 */
  composer.addPass(new OutputPass());

  /* FXAA 放在 OutputPass 之后：抗锯齿在 sRGB 空间做效果最好。
     resolution 传的是「1 / 绘制缓冲尺寸」，resize 与换档时都要更新。 */
  /* 把 FXAA 的输出改写成「先算颜色，再乘暗角」。
     锚点用正则匹配，避免三份 three.js 源码的缩进差异导致替换失败。 */
  const vigFrag = FXAAShader.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform float vigStrength;')
    /* FxaaPixelShader 返回的是 vec4，不是 vec3 */
    .replace(/gl_FragColor\s*=\s*FxaaPixelShader\(/, 'vec4 fxaaRgba = FxaaPixelShader(')
    .replace(/invEdgeDetectionQuality\s*\)\s*;/,
      'invEdgeDetectionQuality);\n' +
      '\t\t\tvec2 vp = vUv - 0.5;\n' +
      '\t\t\tfloat vv = smoothstep(0.85, 0.18, length(vp) * 1.25);\n' +
      '\t\t\tfxaaRgba.rgb *= mix(1.0 - vigStrength * 0.55, 1.0, vv);\n' +
      '\t\t\tgl_FragColor = fxaaRgba;');
  if (vigFrag === FXAAShader.fragmentShader) {
    console.warn('[fxaa] 暗角注入未生效，保持原样');
  }
  const fxaaShader = {
    uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) }, vigStrength: { value: 0.55 } },
    vertexShader: FXAAShader.vertexShader,
    fragmentShader: vigFrag
  };
  fxaaPass = new ShaderPass(fxaaShader);
  const prNow = G.renderPR || 1;
  fxaaPass.material.uniforms.resolution.value.set(
    1 / Math.max(1, window.innerWidth * prNow),
    1 / Math.max(1, window.innerHeight * prNow)
  );
  composer.addPass(fxaaPass);
}

/* 切换画质档位后重建后期链路。
   低档要彻底拆掉 composer（走 renderer.render 直出），
   中/高档重新建 RT 并把 bloom 挂上。 */
/* ---------------- 动态分辨率（DRS） ----------------
   每 1.2 秒看一次最近的平均帧时间：
     超过 17.0 ms（< 59fps）-> 缩放 -0.06
     低于 13.5 ms（> 74fps）-> 缩放 +0.03
   其它区间不动（死区，避免来回抖）。
   只在分辨率变化时重建 render target，不重编译着色器，所以代价很低。 */
const DRS_TARGET = 16.67;
const DRS_SLOW = 20.5;        // 避开 60Hz VSync 抖动边界，连续偏慢才缩放
const DRS_FAST = 13.0;        // 充足余量才升回，防止临界反复切换
const DRS_MIN = 0.62;
const DRS_MAX = 1.0;

function tuneDRS(avgMs) {
  if (G.autoDRS === false) return;
  const now = performance.now();
  if (G._drsLastAt && now - G._drsLastAt < 3500) return;
  let s = G.renderScale == null ? 1 : G.renderScale;
  let next = s;
  if (avgMs > DRS_SLOW) {
    G._drsSlowN = (G._drsSlowN || 0) + 1;
    G._drsFastN = 0;
    if (G._drsSlowN >= 2) next = s - 0.08;
  } else if (avgMs < DRS_FAST) {
    G._drsFastN = (G._drsFastN || 0) + 1;
    G._drsSlowN = 0;
    if (G._drsFastN >= 2) next = s + 0.06;
  } else {
    G._drsSlowN = 0;
    G._drsFastN = 0;
  }
  next = clamp(next, DRS_MIN, DRS_MAX);
  if (Math.abs(next - s) < 0.04) return;
  G._drsSlowN = 0;
  G._drsFastN = 0;
  G._drsLastAt = now;
  G.renderScale = next;
  applyRenderScale(false);
  G._fpsBuf = null;
  G._fpsSum = 0;
}

/* ---------------- F4 逐项诊断 ----------------
   当「减掉 40% 片元量却完全没变化」时，说明瓶颈不在我以为的地方。
   与其继续猜，不如把这台机器上的各项开销逐个关掉实测：
     正常 -> 关泛光 -> 关阴影 -> 半分辨率 -> 关阴影+半分辨率
   按 F4 循环，徽章会显示当前模式；对比各模式的 fps 就能定位。 */
const DIAG_MODES = ['正常', '关泛光', '关阴影', '半分辨率', '关阴影+半分辨率'];
function cycleDiag() {
  G.diagIdx = ((G.diagIdx || 0) + 1) % DIAG_MODES.length;
  applyDiag();
  toast('诊断模式：' + DIAG_MODES[G.diagIdx], 'info', 1800);
}

function applyDiag() {
  const i = G.diagIdx || 0;
  const noBloom = i === 1;
  const noShadow = i === 2 || i === 4;
  const halfRes = i === 3 || i === 4;

  if (bloomPass) bloomPass.enabled = !noBloom;
  if (sun && sun.shadow) sun.castShadow = (G.quality !== 'low') && !noShadow;
  /* 开关阴影后必须强制重画一次，否则 autoUpdate 关闭时贴图会停留在旧状态 */
  G._shadowForce = true;

  if (!!G._diagHalf !== halfRes) {
    G._diagHalf = halfRes;
    if (typeof applyRenderScale === 'function') applyRenderScale();
    G._fpsCooldown = 1.5;
    G._fpsBuf = null; G._fpsSum = 0; G.fps = 0; G.frameMs = 0;
  }
}

function rebuildPostChain() {
  const targetScene = (G.mode === 'menu' && hero) ? hero.scene : scene;
  if (!targetScene) return;
  if (G.quality === 'low') {
    if (composer) { disposeComposerResources(composer); composer = null; }
    bloomPass = null;
    G._bloomPending = null;
    return;
  }
  makeComposer(targetScene);
  installBloomChain();
}
function activeRideTrain() {
  if (!G.walk || !G.walk.active) {
    return train ? { trainRef: train, aiRef: null, isPlayerStock: true } : null;
  }
  const it = G.walk.inTrain;
  if (!it) return null;
  const ai = it.aiRef && !it.aiRef.dead ? it.aiRef : null;
  const tr = it.trainRef || (ai ? ai.train : train);
  return tr ? { trainRef: tr, aiRef: ai, isPlayerStock: !ai && tr === train } : null;
}

function activeObserverS() {
  if (!G.walk || !G.walk.active) return G.s;
  const ride = activeRideTrain();
  if (ride) {
    const baseS = ride.aiRef ? ride.aiRef.s : G.s;
    const dir = (ride.trainRef && ride.trainRef.dir < 0) ? -1 : 1;
    const carOff = ((G.walk.inTrain.carIdx || 0) + 0.5) * CAR_PITCH;
    const maxLen = path ? path.length : Math.max(0, baseS);
    return clamp(baseS - dir * carOff, 0, maxLen);
  }
  const wst = path && path.stations ? path.stations[G.walk.station] : null;
  if (wst) return Number.isFinite(wst.s) ? wst.s : wst.stopS;
  return G.s;
}

function updateStationCulling() {
  if (!stationObjs || !stationObjs.length) return;
  const NEAR = 260, FAR = 420;
  const obsS = activeObserverS();
  const ride = activeRideTrain();
  const rideTargetIdx = ride ? (ride.aiRef ? ride.aiRef.idx : G.targetIdx) : null;
  const rideTargetSo = rideTargetIdx != null && typeof stationObjFor === 'function' ? stationObjFor(rideTargetIdx) : (rideTargetIdx != null ? stationObjs[rideTargetIdx] : null);
  const walkSo = G.walk && G.walk.active && G.walk.station != null
    ? (typeof stationObjFor === 'function' ? stationObjFor(G.walk.station) : stationObjs[G.walk.station])
    : null;
  let hidden = 0;
  for (let i = 0; i < stationObjs.length; i++) {
    const so = stationObjs[i];
    if (!so || !so.group) continue;
    const stRef = path && path.stations ? path.stations[i] : null;
    const routeD = Math.min(
      Math.abs((so.s || 0) - obsS),
      stRef && Number.isFinite(stRef.s) ? Math.abs(stRef.s - obsS) : 1e9
    );
    const camD = (camera && stRef && stRef.frame) ? camera.position.distanceTo(stRef.frame.pos) : 1e9;
    const d = Math.min(routeD, camD);
    const mustShow = (rideTargetSo && so === rideTargetSo && d < 480)
      || (walkSo && so === walkSo)
      || camD < FAR;
    const vis = mustShow || d < NEAR ? true : d > FAR ? false : so.group.visible;
    if (so.group.visible !== vis) so.group.visible = vis;
    if (!so.group.visible) hidden++;
  }
  G.culledCount = hidden;
  if (typeof aiTrains !== 'undefined' && aiTrains && aiTrains.length) {
    const riddenAi = ride ? ride.aiRef : null;
    for (const ai of aiTrains) {
      if (!ai || ai.dead || !ai.train || !ai.train.group) continue;
      if (ai === riddenAi) { ai.train.group.visible = true; continue; }
      const rs = Math.abs((ai.s || 0) - obsS);
      let cd = rs;
      if (camera && ai.train.cars && ai.train.cars[0]) {
        cd = camera.position.distanceTo(ai.train.cars[0].group.position);
      }
      const aiVis = rs < 760 || cd < 820;
      if (ai.train.group.visible !== aiVis) ai.train.group.visible = aiVis;
    }
  }
}

/* ---------------------------------------------------------------- 主循环 */
function advanceSimulation(seconds) {
  const steps = Math.max(1, Math.ceil(Math.max(0, seconds) * 120));
  const step = Math.max(0, seconds) / steps;
  for (let index = 0; index < steps; index++) {
    physics(step);
    if (G.walk?.active && !G.walk.inTrain && G.walk.ride && typeof walkRideTick === 'function') {
      walkRideTick(G.walk, step);
    }
    if (G.walk?.active && G.walk.inTrain && G.walk.inTrain.enterT > 0 && typeof stepWalkBoard === 'function') {
      stepWalkBoard(G.walk, step);
    }
    if (step > 0) updateAiDispatch();
    for (const ai of aiTrains) ai.update(step, false);
    if (typeof updateSignals === 'function') updateSignals(step);
    updateAiPsd();
    if (typeof updateRiddenAiPa === 'function') updateRiddenAiPa();
    G.clock += step;
    G.aiT = (G.aiT || 0) + step;
    if (typeof sessionTick === 'function') sessionTick();
    if (G.finishTimer > 0) {
      G.finishTimer -= step;
      if (G.finishTimer <= 0) { finishService(); break; }
    }
  }
  for (const ai of aiTrains) ai.syncVisual();
  if (G.walk?.active && !G.walk.inTrain) refreshPassengerConnection();
}

function syncCabDisplay(force = false, dt = 0) {
  if (!train || !train.cabDisplay || !path || !path.stations) return;
  if (G.walk?.active && !force) return;
  const st = path.stations[G.targetIdx] || path.stations[0];
  if (!st) return;
  const plan = planStopOf(G.targetIdx);
  const planArr = plan.arr, planDep = plan.dep;
  const sig = nextSignalAhead();
  const dir = typeof playerDirection === 'function' ? playerDirection() : 1;
  const fromSt = path.stations[dir > 0 ? 0 : path.stations.length - 1];
  const s0 = path.stations[0].stopS, s1 = path.stations[path.stations.length - 1].stopS;
  train.cabDisplay.update(dt, {
    signal: sig ? sig.state : 2,
    signalDist: sig ? Math.max(0, sig.gap) : 0,
    speedKmh: G.v * 3.6,
    limit: G.limit || 80,
    distToStop: Math.max(0, stationDist()),
    doorOpen: G.doorT > 0.1,
    doorT: G.doorT,
    eb: G.eb,
    traction: G.eb ? 0 : Math.max(0, G.lever),
    brake: G.eb ? 1 : Math.max(0, -G.lever),
    regenOn: !!G.regenOn,
    fault: G.fault ? G.fault.type : null,
    faultName: G.fault ? G.fault.name : null,
    faultObj: G.fault || null,
    tcmsTab: G.tcmsTab | 0,
    hscbClosed: G.hscbClosed !== false,
    pantoUp: G.pantoUp !== false,
    catenaryV: G.catenaryV != null ? G.catenaryV : 1500,
    doorBypass: !!G.doorBypass,
    doorBypassCoverOpen: !!G.doorBypassCoverOpen,
    isolatedDoors: G.isolatedDoors || [],
    wiperMode: G.wiperMode | 0,
    headlightOn: G.headlightOn !== false,
    cabLampOn: !!G.cabLampOn,
    radioLog: G.radioLog || null,
    cars: train.carCount || 6,
    atpWarn: !!G.atpWarn,
    atpSbi: !!G.atpSbi,
    atpEbi: !!G.atpEbi,
    overSpeed: !!G.atpWarn,
    ato: G.ato,
    sigMode: G.sigMode,
    controlMode: G.controlMode || (G.ato ? 'AM' : 'SM'),
    cbtcBadge: G.cbtcBadge || (G.ato ? 'AM-C' : 'SM-C'),
    vPermitted: G.vPermitted != null ? G.vPermitted : (G.limit || 80),
    vSbi: G.vSbi != null ? G.vSbi : ((G.limit || 80) + 2),
    maDist: G.maDist != null ? G.maDist : 1000,
    logTargetBar: G.logTargetBar != null ? G.logTargetBar : 1,
    doorEnable: G.doorEnable !== false,
    respotNeeded: !!G.respotNeeded,
    reverseAuth: !!G.reverseAuth,
    coupler: G.coupler || null,
    lineColor: line.color,
    lineBadge: line.badge,
    lineName: line.name,
    nextZh: st.zh, nextEn: st.en,
    schArr: planArr, schDep: planDep,
    clock: G.clock,
    delay: G.puncDelay != null ? G.puncDelay : currentDelay(),
    depLeft: G.doorT > 0.1 || G.stopState === 'stop' ? (planDep - G.clock) : null,
    progress: clamp((G.s - s0) / Math.max(1, s1 - s0), 0, 1),
    fromZh: fromSt ? fromSt.zh : '', toZh: G.destZh
  }, force);
  if (typeof train.syncCabControls === 'function') {
    train.syncCabControls(G, G.cabHover && G.cabHover.id);
  }
}

function updateGame(dt) {
  if (!G.ready || G.mode !== 'driving') return;
  if (G.paused) return;
  if (G.onboardOpen) return;   // 新手引导期间冻结世界（P4-2）
  dt = Math.max(0, Math.min(dt, 0.1));
  advanceSimulation(dt);
  /* 本帧线路姿态按当前观察者位置求值一次，音频、太阳跟随、站台/隧道灯按同一份复用 */
  const obsS = activeObserverS();
  const ride = activeRideTrain();
  const frame = path.frameAt(obsS);
  /* 运营日事件时间轴：到点触发故障/客流/限速/调度指令（P2-2） */
  // 手柄速率控制 / 站内步行与车厢内走动
  if (G.walk && G.walk.active) {
    if (!G.ato && !G.aiTakeover) G.lever = 0;
    const fwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const str = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    if (fwd || str) {
      const spd = (keys['ShiftLeft'] || keys['ShiftRight'] ? 4.2 : 2.4) * dt;
      const sy = Math.sin(G.walk.yaw), cy = Math.cos(G.walk.yaw);
      const dx = -sy * fwd + cy * str;
      const dz = -cy * fwd - sy * str;
      const len = Math.hypot(dx, dz) || 1;
      const wx = (dx / len) * spd, wz = (dz / len) * spd;
      if (G.walk.inTrain) {
        const it = G.walk.inTrain;
        if (!it.seated) {
          const tr = it.trainRef || train;
          const car = tr.cars[clamp(it.carIdx | 0, 0, tr.cars.length - 1)];
          const carRight = new THREE.Vector3(1, 0, 0).applyQuaternion(car.group.quaternion);
          const carFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
          const moveVec = new THREE.Vector3(wx, 0, wz);
          it.lx += moveVec.dot(carRight);
          it.lz += moveVec.dot(carFwd);
        }
      } else {
        G.walk.pos.x += wx;
        G.walk.pos.z += wz;
      }
    }
  } else {
    const up = keys['KeyW'] || keys['ArrowUp'];
    const dn = keys['KeyS'] || keys['ArrowDown'];
    if (G.notchMode === 'smooth' && !G.ato) {
      if (up && !dn) G.lever = clamp(G.lever + dt * 1.15, -1, 1);
      if (dn && !up) G.lever = clamp(G.lever - dt * 1.15, -1, 1);
      if (!up && !dn && Math.abs(G.lever) < 0.02) G.lever = 0;
    }
  }

  train.setLever(G.lever);
  train.update(G.s, G.v, dt);
  /* 延后补装后期管线：首帧先让玩家能动，之后再把 Bloom 装上。
     放在这里而不是 buildService 末尾，是因为那时玩家还在看加载条，
     现在至少画面已经在动了。
     按「时间」而不是「帧数」判定：软件渲染下帧率可能只有 1–2 fps，
     按帧数会让 Bloom 迟迟不出现；500 ms 后必然装上。 */
  if (G._bloomPending) {
    if (!G._bloomAt) G._bloomAt = performance.now();
    if (performance.now() - G._bloomAt > 500) installBloomChain();
  }
  G._frames = (G._frames || 0) + 1;
  /* 手柄轮询（P3-2）：无手柄时立即返回，开销可忽略 */
  if (typeof window !== 'undefined' && window.__pollGamepad) window.__pollGamepad(dt);
  if (G.walk && G.walk.active) clampWalk();
  /* AI 车停靠玩家所在车站、且玩家在步行（可能透过车窗看进去）时，
     把它的轻量内饰升级成完整内饰（座椅 + 乘客）。只做一次，之后保持。 */
  if (G.walk && G.walk.active && G._interiorTick !== Math.floor(G.clock / 2)) {
    G._interiorTick = Math.floor(G.clock / 2);
    const wst = path.stations[G.walk.station];
    for (const ai of aiTrains) {
      if (!ai || ai.dead || !ai.train) continue;
      const nearStation = wst && Math.abs(ai.gapToStop(G.walk.station)) <= 90;
      const nearStopped = Math.abs(ai.v) < 3 && Math.abs(ai.s - obsS) <= 220;
      if (!nearStation && !nearStopped) continue;
      if (typeof ai.train.ensureFullInterior === 'function') {
        ai.train.ensureFullInterior({ clock: G.clock, surge: !!(G.session && G.session.crowdStation >= 0) });
      }
    }
  }
  updateCamera(dt);
  updateHUD();
  syncCabDisplay(false, dt);
  if (AUDIO.ready) {
    let audioSpeed = 0, audioTraction = 0, audioBrake = 0;
    if (ride) {
      if (ride.aiRef) {
        const ai = ride.aiRef;
        const acc = ai._audioAcc || 0;
        audioSpeed = ai.v || 0;
        audioTraction = acc > 0.05 ? clamp(acc / 1.45, 0, 1) : 0;
        audioBrake = acc < -0.05 ? clamp(-acc / 1.0, 0, 1) : 0;
      } else {
        audioSpeed = G.v;
        audioTraction = G.eb ? 0 : Math.max(0, G.lever);
        audioBrake = G.eb ? 1 : Math.max(0, -G.lever);
      }
    }
    AUDIO.update(dt, {
      speed: audioSpeed,
      traction: audioTraction,
      brake: audioBrake,
      vvvfProfile: (line && (line.vvvfProfile || line.vvvf)) || 'ALSTOM_ONIX',
      vmaxKmh: (line && line.vmax) || 80,
      s: obsS,
      dir: (ride && ride.aiRef) ? (ride.aiRef.dir || 1) : (typeof playerDirection === 'function' ? playerDirection() : 1),
      curvature: (path && typeof path.curvatureAt === 'function') ? path.curvatureAt(obsS) : 0,
      turnouts: (typeof IX !== 'undefined' && IX.turnouts) ? IX.turnouts : null,
      aiTrains: (typeof aiTrains !== 'undefined') ? aiTrains : null,
      bogieHalf: (train && train.bogieHalf) || 7.4,
      inTunnel: frame.pos.y < -2,
      nearStation: path.stations.some(s => Math.abs(s.s - obsS) < 130)
    });
    if (!G.walk?.active && G.atpWarn && !G.atpBeepT) { AUDIO.beep(); G.atpBeepT = setTimeout(() => { G.atpBeepT = null; }, 1800); }
  }
  // 阳光跟随 + 地下/地上光照过渡
  /* 灯位跟随降到 10 Hz：位置重算按 G._lightT 节流，强度仍逐帧求值 */
  G._lightT = (G._lightT || 0) + dt;
  const lightMove = G._lightT >= 0.1;
  if (lightMove) G._lightT = 0;
  if (sun) {
    const indoor = frame.pos.y < -2.4 && !(G.walk && G.walk.active && G.walk.pos && G.walk.pos.y > -1.0);
    const k = Math.min(1, dt * 1.6);
    sun.intensity = lerp(sun.intensity, indoor ? 0.03 : theme.sunI, k);
    hemi.intensity = lerp(hemi.intensity, indoor ? theme.hemi * 0.55 : theme.hemi, k);
    /* 阴影贴图按需重画：地下段日照几乎归零（receiveShadow=false 且隧道密闭），跳过每 12 m 的
       ShadowMap 离屏重绘并在出洞或强制刷新时立刻补绘一次。 */
    const darkUnderground = indoor && sun.intensity <= 0.045;
    if (darkUnderground) {
      if (!G._shadowUnderground && sun.shadow) {
        G._shadowUnderground = true;
        sun.shadow.needsUpdate = true;
      }
      if (G._shadowForce || G._shadowTheme !== theme || G._shadowQuality !== G.quality) {
        G._shadowDirty = true;
      }
    } else {
      const moved = G._shadowS == null || G._shadowSun !== sun || Math.abs(obsS - G._shadowS) > 20;
      if (G._shadowUnderground || G._shadowDirty || moved || G._shadowForce || G._shadowTheme !== theme || G._shadowQuality !== G.quality) {
        G._shadowUnderground = false;
        G._shadowDirty = false;
        G._shadowS = obsS;
        G._shadowSun = sun;
        G._shadowTheme = theme;
        G._shadowQuality = G.quality;
        G._shadowForce = false;
        /* 按阴影纹素步长量化目标点，防止每移动一段距离阴影边缘剧烈游走闪烁 */
        const snap = 0.5;
        sun.target.position.set(
          Math.round(frame.pos.x / snap) * snap,
          Math.round(frame.pos.y / snap) * snap,
          Math.round(frame.pos.z / snap) * snap
        );
        sun.position.copy(sun.target.position).addScaledVector(theme.sunDir.clone().normalize(), 220);
        sun.target.updateMatrixWorld();
        if (sun.shadow) sun.shadow.needsUpdate = true;
      }
    }
    // 站台补光
    let ns = null, nd = 1e9;
    for (const st of path.stations) {
      const d = Math.abs(st.s - obsS);
      if (d < nd) { nd = d; ns = st; }
    }
    const near = ns ? clamp(1 - (nd - 30) / 70, 0, 1) : 0;
    stationLights.forEach((L, i) => {
      if (!ns) { L.intensity = 0; return; }
      if (lightMove) {
        const off = SL_OFF[i];
        L.position.copy(ns.frame.pos)
          .addScaledVector(ns.frame.right, off[0])
          .addScaledVector(ns.frame.tan, off[2])
          .addScaledVector(ns.frame.up, off[1]);
      }
      /* 620 是「为了让地下站台亮起来」拍脑袋定的，实际 4 盏灯挂在 4.6 m 高处、
         离站台只有几米，反平方衰减后地面被推到接近纯白（实测站台截图 p90=222）。
         降到 260，配合已经调低的材质自发光，站台恢复明暗层次。 */
      /* 260 仍然偏亮：4 盏灯在 4.6 m 高处、距站台中心 8 m，反平方后地面照度很高。
         再降到 150，并把衰减指数交给 PointLight 的 distance=85 / decay=2（已是物理值），
         站台就能看出「灯下亮、远处暗」的层次，而不是整片均匀发白。 */
      const stUnder = ns.frame.pos.y < -2;
      L.intensity = (stUnder ? 85 : G.tod === 'night' ? 95 : 22) * near;
    });
  }
  /* 列车停站与步行巡检时自动切为近光示廓灯，防止强光聚光灯直射站台端换乘厅墙壁造成一片白曝 */
  if (train && train.headlight) {
    const dockedOrWalk = (G.walk && G.walk.active) || (G.stopState !== 'run' && G.v < 1.5);
    const on = G.headlightOn !== false;
    const baseI = on ? 26 * clamp(theme ? theme.headlight : 1, 0.55, 1.35) : 0;
    const tgtLow = !on ? 0 : (G.walk && G.walk.active) ? 14 : dockedOrWalk ? 14 : baseI;
    const highBase = G.tod === 'night' ? 68 : (typeof underground !== 'undefined' && underground) ? 54 : 18;
    const tgtHigh = !on ? 0 : (G.walk && G.walk.active) ? 0 : dockedOrWalk ? 0 : highBase * clamp(theme ? theme.headlight : 1, 0.55, 1.35);
    const hk = dt > 0 ? Math.min(1, dt * 8) : 1;
    if (train.headSpot) train.headSpot.intensity = lerp(train.headSpot.intensity, tgtLow, hk);
    if (train.headSpotHigh) train.headSpotHigh.intensity = lerp(train.headSpotHigh.intensity, tgtHigh, hk);
    if (train.headBeams) {
      const showBeam = on && G.camMode !== 0 && !(G.walk && G.walk.active) && G.tod === 'night';
      for (const bm of train.headBeams) bm.visible = showBeam;
    }
  }
  if (skyMesh) skyMesh.position.copy(camera.position);
  /* 城市 LOD：只遍历约 25 个块，不做矩阵运算，开销可忽略 */
  if (typeof updateCityLOD === 'function') updateCityLOD(camera.position);

  // 洞口明暗自适应曝光过渡（隧道内提亮 ~1.38，出洞瞬间高曝并随 0.9s 平滑回落）
  {
    const inTunnelNow = frame.pos.y < -2;
    const wasIn = !!G._wasInTunnel;
    if (wasIn && !inTunnelNow && !(G.walk && G.walk.active)) G._portalFlash = 0.90;
    G._wasInTunnel = inTunnelNow;
    const extExp = theme ? theme.exposure : 0.96;
    const tunExp = Math.max(1.38, extExp * 1.45);
    let tgtExp = inTunnelNow ? tunExp : extExp;
    if (G._portalFlash > 0) {
      G._portalFlash = Math.max(0, G._portalFlash - Math.max(0, dt));
      const f = G._portalFlash / 0.90;
      tgtExp = lerp(extExp, Math.min(2.05, extExp * 1.92), f * f);
    }
    const ek = dt > 0 ? Math.min(1, dt * 4.5) : 1;
    renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, tgtExp, ek);
  }

  /* ---- 隧道照明跟随（建模提升）----
     3 盏灯放在玩家前/中/后各一盏（间隔 22 m，与 buildTunnels 的灯具间距一致），
     沿隧道拱顶布置。出隧道后立刻熄灭，不占无谓预算。
     位置按里程取 frameAt，所以弯道里灯也会沿着洞顶走。 */
  if (tunnelLights.length) {
    const inTunnel = frame.pos.y < -2;
    /* 进出隧道的那一刻强制对齐位置，其余时间跟灯位节流一起走 */
    const tunnelMove = lightMove || G._tunnelLit !== inTunnel;
    G._tunnelLit = inTunnel;
    for (let i = 0; i < tunnelLights.length; i++) {
      const L = tunnelLights[i];
      if (!inTunnel) { L.intensity = 0; continue; }
      const off = (i - 1) * 22;                 // 前 / 当前位置 / 后
      if (tunnelMove) {
        const ss = clamp(obsS + off, 0, path.length - 1);
        const tf = path.frameAt(ss);
        L.position.copy(tf.pos).addScaledVector(tf.up, TUNNEL_R - 0.7);
      }
      /* three.js r155+ 的 PointLight 用物理单位（坎德拉），衰减为 1/d²。
         站台补光用的是 620，这里按洞顶到洞壁约 6–8 m 换算，
         取 420 才能让洞壁出现明显亮斑。距离越远越暗，避免照亮洞口外的空气。 */
      L.intensity = 115 * clamp(1 - Math.abs(off) / 60, 0, 1);
    }
  }

  /* ---- 车站距离剔除（P1-2）----
     按里程把远处车站整组隐藏（阈值 260/420 m，下站常驻上限 1000 m）。 */
  updateStationCulling();

  // 乘客乘降与换乘通道客流
  G._crowdT = (G._crowdT || 0) + dt;
  if (G._crowdT > 1 / 30) {
    const h = Math.min(0.12, G._crowdT);
    G._crowdT = 0;
    let best = null, bd = 210;
    for (const so of stationObjs) {
      if (!so) continue;
      const dd = Math.abs((so.s || 0) - obsS);
      if (dd < bd) { bd = dd; best = so; }
    }
    const tgtIdx = ride ? (ride.aiRef ? ride.aiRef.idx : G.targetIdx) : null;
    const tgtSt = tgtIdx != null ? path.stations[tgtIdx] : null;
    if (tgtSt && tgtSt.synthetic) best = stationObjFor(tgtIdx) || best;
    const openSideOf = soObj => {
      const lOpen = (soObj?.psdL?.t || 0) > 0.15 || (soObj?.psdLOuter?.t || 0) > 0.15;
      const rOpen = (soObj?.psdR?.t || 0) > 0.15 || (soObj?.psdROuter?.t || 0) > 0.15;
      if (lOpen && !rOpen) return -1;
      if (rOpen && !lOpen) return 1;
      return ride && ride.trainRef ? (Math.sign(ride.trainRef.lateral) || -1) : -1;
    };
    const crowdDoorT = ride
      ? (ride.aiRef ? ride.aiRef.doorT : G.doorT)
      : Math.max(best?.psdL?.t || 0, best?.psdR?.t || 0);
    if (best && best.crowd) best.crowd.update(h, crowdDoorT, false, openSideOf(best));
    if (G.walk && G.walk.active && G.walk.station != null) {
      const wso = stationObjFor(G.walk.station);
      if (wso && wso !== best && wso.crowd) {
        const wDoorT = Math.max(wso.psdL?.t || 0, wso.psdR?.t || 0);
        wso.crowd.update(h, wDoorT, false, openSideOf(wso));
      }
    }
  }
  // 速度曲线采样（每 1.5 秒）
  G._logT = (G._logT || 0) + dt;
  if (G._logT > 1.5) {
    G._logT = 0;
    (G.speedLog || (G.speedLog = [])).push([G.s, G.v * 3.6]);
    if (G.speedLog.length > 900) G.speedLog.shift();
  }
  // 每秒刷新时刻表
  G._ttT = (G._ttT || 0) + dt;
  if (G._ttT > 0.5) { G._ttT = 0; updateTimetable(); }
  updateSignals(dt);
  IX.update(dt);
  updateWeather(dt);
  if (typeof ATS !== 'undefined') ATS.update(dt);
  // PIS 屏：每秒刷新当前与下一站
  G._pisT = (G._pisT || 0) + dt;
  if (G._pisT > 1.0) { G._pisT = 0; updatePisDisplays(); }
}
let lastFrame = 0;
/* ---------------- 帧率探针与自适应降档 ----------------
   目标硬件 780M + 2K 屏要求 60 fps（16.67 ms/帧）。
   没有真实帧率数据时，所有画质取舍都是盲猜，所以这个必须做。

   实现要点：
   - 用性能计数器环形缓冲统计最近 N 帧的平均帧时间，避免瞬时抖动误判
   - 只在 driving 模式下计入（菜单/加载的帧意义不同）
   - 自适应只降不升：自动升档容易在临界点来回抖，体验更差 */
const FPS_SAMPLE = 60;                 // 取 60 帧窗口
const FPS_TARGET_MS = 1000 / 60;       // 60 fps

function sampleFrame(dt) {
  if (G.mode !== 'driving') { G._fpsBuf = null; return; }
  /* 降档后必须先冷却：切换档位会重建 composer，触发一批着色器编译，
     那一两帧会形成几百毫秒的长任务。如果不冷却，这个假尖峰会被
     当成「还是很慢」，于是继续降档 —— 这正是「39fps 一路降到流畅」
     的成因。冷却期内不采样、不判定。 */
  if (G._fpsCooldown > 0) { G._fpsCooldown -= dt; G._fpsBuf = null; G._fpsSum = 0; return; }
  if (!G._fpsBuf) { G._fpsBuf = []; G._fpsSum = 0; }
  const ms = dt * 1000;
  G._fpsBuf.push(ms);
  G._fpsSum += ms;
  if (G._fpsBuf.length > FPS_SAMPLE) G._fpsSum -= G._fpsBuf.shift();
  /* 12 帧就开始估算：低帧率设备（或软件渲染）等不到 60 帧，
     那样探针会永远显示 0，起不到诊断作用。 */
  const MIN_SAMPLE = 12;
  if (G._fpsBuf.length < MIN_SAMPLE) { updatePerfBadge(); return; }
  const avg = G._fpsSum / G._fpsBuf.length;
  G.frameMs = avg;
  G.fps = 1000 / avg;
  G.fpsProvisional = G._fpsBuf.length < FPS_SAMPLE;
  updatePerfBadge();
  /* 每满一个采样窗口尝试调一次渲染缩放（内部有死区与步长限制） */
  if (G._fpsBuf.length >= FPS_SAMPLE) tuneDRS(avg);
  /* 自适应降档（最后手段）：
     1) 必须先让动态分辨率（DRS）缩到下限仍然跑不动，才允许降档 —— 以前 DRS 与降档
        同时起作用，分辨率被缩、档位又被降，叠加后画质惨不忍睹；
     2) 最低只降到「标准」，绝不自动降到「流畅」（流畅档会拆掉泛光/抗锯齿后期链路）；
     3) 只影响本次游戏，不写入存档 —— 以前一次卡顿就把「流畅」永久存进设置，
        之后每次启动都是最低画质。 */
  const rsNow = G.renderScale == null ? 1 : G.renderScale;
  if (G.autoQuality !== false && G.quality === 'high' && rsNow <= DRS_MIN + 0.011 && avg > FPS_TARGET_MS * 1.3) {
    G._slowStreak = (G._slowStreak || 0) + 1;
    if (G._slowStreak >= 3) {
      G._slowStreak = 0;
      const fpsBefore = G.fps;
      G.quality = 'medium';
      G.renderScale = 1.0;
      /* 档位变化会改阴影开关/尺寸，强制重画一次贴图 */
      G._shadowForce = true;
      if (typeof applyRenderScale === 'function') applyRenderScale();
      if (typeof rebuildPostChain === 'function') rebuildPostChain();
      /* 冷却 2.5 秒，跳过切换引起的编译尖峰 */
      G._fpsCooldown = 2.5;
      G._fpsBuf = null;
      G._fpsSum = 0;
      G.fps = 0;
      toast(`帧率偏低（${fpsBefore.toFixed(0)} fps）· 本次游戏临时降到「标准」`, 'warn', 4200);
    }
  } else {
    G._slowStreak = 0;
  }
}

/* 性能徽章：F3 开关。显示 fps / 帧时间 / 渲染分辨率 / 档位，
   让玩家（和我）能直接判断当前设备是否达到 60 fps 目标。 */
/* 分辨率 + 档位文案，徽章里多处用到 */
function res0() {
  const w = Math.round(window.innerWidth * (G.renderPR || 1));
  const h = Math.round(window.innerHeight * (G.renderPR || 1));
  const names = { high: '精细', medium: '标准', low: '流畅' };
  const dm = (typeof DIAG_MODES !== 'undefined' && G.diagIdx) ? '  [' + DIAG_MODES[G.diagIdx] + ']' : '';
  const rs = G.renderScale == null ? 1 : G.renderScale;
  const rsTxt = rs < 0.995 ? '  缩放 ' + rs.toFixed(2) : '';
  return w + '×' + h + '  ' + (names[G.quality] || G.quality) + rsTxt + dm;
}

function updatePerfBadge() {
  const el = $('perfBadge');
  if (!el || !el.classList.contains('on')) return;
  /* 换档后的冷却期：明确提示「预热中」，而不是显示一个看起来像
     「0 fps」的采样进度，避免误以为性能掉了。 */
  if (G._fpsCooldown > 0) {
    el.innerHTML = '<b style="color:#7f939f">预热中…</b>  ' + G._fpsCooldown.toFixed(1) + 's\n' + res0();
    return;
  }
  const n = G._fpsBuf ? G._fpsBuf.length : 0;
  const w = Math.round(window.innerWidth * (G.renderPR || 1));
  const h = Math.round(window.innerHeight * (G.renderPR || 1));
  const names = { high: '精细', medium: '标准', low: '流畅' };
  const res = `${w}×${h}  ${names[G.quality] || G.quality}`;
  if (!G.fps || n < 12) {
    el.innerHTML = `<b style="color:#7f939f">采样中…</b>  ${n}/12\n${res}`;
    return;
  }
  const fps = G.fps;
  const ms = G.frameMs;
  const color = fps >= 55 ? '#c9f07a' : fps >= 40 ? '#ffb020' : '#ff6b5a';
  const mark = G.fpsProvisional ? '~' : '';
  el.innerHTML =
    `<b style="color:${color}">${mark}${fps.toFixed(0)} fps</b>  ${ms.toFixed(1)} ms\n${res}`;
}

function togglePerfBadge() {
  const el = $('perfBadge');
  if (!el) return;
  el.classList.toggle('on');
  if (el.classList.contains('on')) updatePerfBadge();
}

function loop() {
  requestAnimationFrame(loop);
  const rawDt = clock.getDelta();
  if (document.hidden) { G._fpsBuf = null; return; }
  const dt = Math.min(0.06, rawDt);
  sampleFrame(rawDt);
  if (G.mode === 'menu') {
    if (hero) {
      updateHero(dt);
      if (composer && G.quality !== 'low') composer.render(); else renderer.render(hero.scene, camera);
    }
    return;
  }
  if (G.mode === 'loading') {
    return;
  }
  if (G.mode === 'turnback') {
    updateTurnback(dt);
    if (composer && G.quality !== 'low') composer.render(); else renderer.render(scene, camera);
    return;
  }
  if (G.mode === 'driving' || G.mode === 'paused' || G.mode === 'results') {
    updateGame(dt);
    if (composer && G.quality !== 'low') composer.render(); else renderer.render(scene, camera);
  }
}
const keys = {};
document.addEventListener('visibilitychange', () => {
  clock.getDelta();
  G._fpsBuf = null;
  G._fpsSum = 0;
  if (document.hidden) AUDIO.pausePA(true);
  else if (G.mode === 'driving' && !G.paused) AUDIO.pausePA(false);
});
function togglePause(on) {
  if (G.mode === 'driving' && on) {
    G.mode = 'paused';
    $('pause').classList.remove('hidden');
    $('pauseSub').textContent = `${line.name} · ${routeDef.seg} · ${path.stations[G.targetIdx].zh}`;
    const saveBtn = $('pSaveQuit');
    if (saveBtn) saveBtn.classList.toggle('hidden', !(typeof sessionActive === 'function' && sessionActive()));
    if (typeof AUDIO !== 'undefined' && AUDIO.pausePA) AUDIO.pausePA(true);
  } else if (G.mode === 'paused' && !on) {
    G.mode = 'driving';
    $('pause').classList.add('hidden');
    if (typeof AUDIO !== 'undefined' && AUDIO.pausePA) AUDIO.pausePA(false);
    clock.getDelta();
  }
}

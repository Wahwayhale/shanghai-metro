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

let renderer = null, camera = null, scene = null, composer = null, bloomPass = null, fxaaPass = null, sun = null, skyMesh = null, hemi = null;
let IS_MOBILE_GPU = false;
const STARTUP_RECOVERY = createStartupRecovery((() => { try { return window.localStorage; } catch (_) { return null; } })(), {
  ios: detectIOSRuntime(typeof navigator !== 'undefined' ? navigator : {})
});
let _lastHeroRenderAt = 0;

function detectMobileGpu() {
  if (typeof window === 'undefined') return false;
  if (window.__METRO_HOST_DISPLAY__ && window.__METRO_HOST_DISPLAY__.isMobileHost) return true;
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if (/Android|iPhone|iPad|iPod|HarmonyOS|OpenHarmony|Mobile/i.test(ua)) return true;
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (coarse) return true;
  const hasTouch = ('ontouchstart' in window) || ((typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0) > 0;
  const maxDim = Math.max(window.innerWidth || 1280, window.innerHeight || 720);
  const minDim = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
  return hasTouch && maxDim < 980 && minDim < 540;
}

function usePostComposer() {
  /* iOS keeps native antialiasing without the high-quality HalfFloat/Bloom target stack. */
  if (STARTUP_RECOVERY.ios) return false;
  const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
  if (android && !android.render.postprocessing) return false;
  return IS_MOBILE_GPU ? G.quality === 'high' : G.quality !== 'low';
}

function viewportSize() {
  const canvas = $('scene');
  const cw = canvas ? canvas.clientWidth : 0;
  const ch = canvas ? canvas.clientHeight : 0;
  return {
    w: Math.max(1, Math.round(cw || window.innerWidth || 1280)),
    h: Math.max(1, Math.round(ch || window.innerHeight || 720))
  };
}
let path = null, line = null, routeDef = null, theme = THEMES.dusk;
let train = null, aiTrains = [], stationObjs = [], worldGroup = null, surfaceWorldGroup = null, trackWorldGroup = null, stationLights = [];
let tunnelLights = [];   // 隧道照明跟随灯（建模提升）
const SL_OFF = [[-8.2, 4.6, -40], [8.2, 4.6, -40], [-8.2, 4.6, 40], [8.2, 4.6, 40]];
const SL_OFF_MOBILE = [[0, 4.8, -36], [0, 4.8, 36]];
let _stationLightRef = null;
let _stationLightMode = null;
let _envIndoorApplied = null;
let _tlFrameScratch = null;
let _sunDirScratch = null;
let _trackCullItems = [];
let _trackCullLastX = Infinity;
let _trackCullLastZ = Infinity;
let _trackCullLastSealed = null;
let _aiOccVScratch = null;
function resetSceneRuntimeCaches() {
  _stationLightRef = null;
  _stationLightMode = null;
  _envIndoorApplied = null;
  _trackCullItems = [];
  _trackCullLastX = Infinity;
  _trackCullLastZ = Infinity;
  _trackCullLastSealed = null;
}
function _coreAiOccVec() {
  if (!_aiOccVScratch) _aiOccVScratch = new THREE.Vector3();
  return _aiOccVScratch;
}
function buildTrackWorldCullIndex(root) {
  _trackCullItems = [];
  _trackCullLastX = Infinity;
  _trackCullLastZ = Infinity;
  _trackCullLastSealed = null;
  if (!root || typeof root.traverse !== 'function') return 0;
  root.updateMatrixWorld(true);
  const c = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh) return;
    if (o.name && o.name.startsWith('mtc-track-')) return;
    let p = o.parent;
    while (p && p !== root) {
      if (p.name && p.name.startsWith('mtc-track-')) return;
      p = p.parent;
    }
    const g = o.geometry;
    if (!o.boundingSphere && g && !g.boundingSphere && typeof g.computeBoundingSphere === 'function') {
      g.computeBoundingSphere();
    }
    const bs = o.boundingSphere || (g && g.boundingSphere);
    if (!bs || !Number.isFinite(bs.radius)) return;
    c.copy(bs.center).applyMatrix4(o.matrixWorld);
    const sx = o.matrixWorld.elements[0], sy = o.matrixWorld.elements[1], sz = o.matrixWorld.elements[2];
    const scaleEst = Math.max(1, Math.hypot(sx, sy, sz));
    const r = bs.radius * scaleEst;
    const isDetail = !!(o.isInstancedMesh && r < 650);
    _trackCullItems.push({ obj: o, cx: c.x, cy: c.y, cz: c.z, r, isDetail });
  });
  return _trackCullItems.length;
}
function updateTrackWorldCulling(camPos, sealedUnderground, force = false) {
  if (!_trackCullItems.length || !camPos) return;
  const dxMove = camPos.x - _trackCullLastX;
  const dzMove = camPos.z - _trackCullLastZ;
  if (!force && _trackCullLastSealed === sealedUnderground && (dxMove * dxMove + dzMove * dzMove) < 144) {
    return;
  }
  _trackCullLastX = camPos.x;
  _trackCullLastZ = camPos.z;
  _trackCullLastSealed = sealedUnderground;
  const detailMax = sealedUnderground ? (IS_MOBILE_GPU ? 280 : 380) : (IS_MOBILE_GPU ? 460 : 680);
  const majorMax = sealedUnderground ? (IS_MOBILE_GPU ? 380 : 520) : (IS_MOBILE_GPU ? 1150 : 1900);
  for (let i = 0; i < _trackCullItems.length; i++) {
    const it = _trackCullItems[i];
    const distEdge = Math.hypot(it.cx - camPos.x, it.cz - camPos.z) - it.r;
    const lim = it.isDetail ? detailMax : majorMax;
    const vis = it.obj.visible ? (distEdge <= lim + 35) : (distEdge <= lim);
    if (it.obj.visible !== vis) it.obj.visible = vis;
  }
}
function _coreTlFrame() {
  if (!_tlFrameScratch) {
    _tlFrameScratch = {
      pos: new THREE.Vector3(), tan: new THREE.Vector3(),
      right: new THREE.Vector3(), up: new THREE.Vector3(), cant: 0
    };
  }
  return _tlFrameScratch;
}
function _coreSunDir() {
  if (!_sunDirScratch) _sunDirScratch = new THREE.Vector3();
  return _sunDirScratch;
}
function computeTunnelLightPlan(opts) {
  const count = opts && opts.count > 0 ? opts.count | 0 : 2;
  const obsS = opts && Number.isFinite(opts.obsS) ? opts.obsS : 0;
  const inTunnel = !!(opts && opts.inTunnel);
  const pathLength = opts && opts.pathLength > 0 ? opts.pathLength : 0;
  if (!inTunnel || pathLength <= 0) {
    return Array.from({ length: count }, () => ({ s: obsS, intensity: 0 }));
  }
  const dirSign = opts && opts.dir < 0 ? -1 : 1;
  const stationFade = clamp(1 - (opts.stationNear || 0) * 0.78, 0.22, 1);
  const isCab = opts.camMode === 0 && !opts.walking;
  const offsets = isCab ? [18, 42] : [18, -18];
  const baseIntensities = isCab ? [72, 58] : [68, 62];
  const maxS = Math.max(0, pathLength - 1);
  const out = [];
  for (let i = 0; i < count; i++) {
    const off = (offsets[i] != null ? offsets[i] : (18 + i * 24)) * dirSign;
    const baseI = baseIntensities[i] != null ? baseIntensities[i] : 52;
    const ss = clamp(obsS + off, 0, maxS);
    const actualDist = Math.abs(ss - obsS);
    const endFade = clamp((actualDist - 8) / 8, 0, 1);
    out.push({ s: ss, intensity: baseI * stationFade * endFade });
  }
  return out;
}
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
  const vp = viewportSize();
  const cssPx = vp.w * vp.h;
  if (cssPx <= 0) return 1;
  const rawDpr = window.devicePixelRatio || 1;
  let dpr = rawDpr;
  if (IS_MOBILE_GPU || G.touchMode) {
    const cap = G.quality === 'high' ? 3.0 : G.quality === 'low' ? 1.5 : 2.0;
    dpr = Math.min(rawDpr, cap);
  }
  const raw = Math.sqrt(budget / cssPx);
  return clamp(raw, 0.5, Math.max(1, dpr));
}

function applyRenderScale(resizeCanvas = true) {
  if (!renderer) return;
  const vp = viewportSize();
  let baseBudget = PIXEL_BUDGET[G.quality] || PIXEL_BUDGET.medium;
  const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
  if (android) baseBudget = Math.min(baseBudget, android.render.pixelBudget[G.quality] || android.render.pixelBudget.medium);
  if (STARTUP_RECOVERY.ios) baseBudget = Math.min(baseBudget, STARTUP_RECOVERY.compatibility ? 0.9e6 : 2.1e6);
  const budget = G._diagHalf ? baseBudget * 0.25 : baseBudget;
  const rscale = G.autoDRS === false ? 1 : (G.renderScale == null ? 1 : G.renderScale);
  const basePr = pixelRatioForBudget(budget);
  const pr = basePr * rscale;
  const withComposer = !!(composer && usePostComposer());
  /* 有 EffectComposer 时保持屏幕 canvas 像素尺寸不变，只缩离屏合成 target，
     避免动态分辨率调整触发 renderer.setSize() 重建/清空主画布导致的闪烁 */
  if (resizeCanvas || !withComposer) {
    const canvasPr = withComposer ? basePr : pr;
    renderer.setPixelRatio(canvasPr);
    renderer.setSize(vp.w, vp.h, false);
  }
  if (withComposer && composer.setPixelRatio) composer.setPixelRatio(pr);
  G.renderPR = pr;
  const w = Math.max(1, Math.floor(vp.w * pr));
  const h = Math.max(1, Math.floor(vp.h * pr));
  G.renderPx = w * h;
  if (withComposer && composer.setSize) {
    composer.setSize(vp.w, vp.h);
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

/* Software backends can fail while resolving the default multisampled framebuffer.
   Read the existing boot probe before creating the real context: antialias cannot
   be changed afterwards. Unknown and hardware backends retain native mobile MSAA. */
function nativeAntialiasFor(mobile, capabilityContext, compatibility = false) {
  if (!mobile || compatibility) return false;
  if (!capabilityContext) return true;
  try {
    const info = capabilityContext.getExtension('WEBGL_debug_renderer_info');
    const backend = info ? capabilityContext.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    return !/SwiftShader|llvmpipe|softpipe|Software Rasterizer|Microsoft Basic Render Driver/i.test(String(backend));
  } catch (_) { return true; }
}

function initRenderer(capabilityContext = null) {
  const canvas = $('scene');
  IS_MOBILE_GPU = detectMobileGpu();
  /* 移动端 Tile-Based GPU（Adreno/Mali/Apple GPU）禁用 logarithmicDepthBuffer 以恢复硬件 Early-Z/HSR，
     并开启原生硬件 MSAA 直出（替代 14-pass HalfFloat EffectComposer+FXAA，兼顾流畅帧率与锐利清晰度）。 */
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: nativeAntialiasFor(IS_MOBILE_GPU, capabilityContext, STARTUP_RECOVERY.ios && STARTUP_RECOVERY.compatibility),
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: !IS_MOBILE_GPU
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = IS_MOBILE_GPU ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const vp = viewportSize();
  camera = new THREE.PerspectiveCamera(60, vp.w / vp.h, IS_MOBILE_GPU ? 0.22 : 0.12, IS_MOBILE_GPU ? 1600 : 2900);
  camera.position.set(0, 3, 10);
  /* 初始按「中」档（1080p 画质）定像素预算，之后 applySettings 会按用户档位覆盖 */
  G.quality = 'medium';
  applyRenderScale(true);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => {
    onResize();
    setTimeout(onResize, 120);
    setTimeout(onResize, 320);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onResize);
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    G._glLost = true;
    STARTUP_RECOVERY.failed();
    console.warn('[webgl] context lost');
    if (typeof toast === 'function') toast('图形上下文暂时中断，正在尝试恢复…', 'warn', 5000);
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    G._glLost = false;
    console.info('[webgl] context restored');
    applyRenderScale(true);
    if (sun && sun.shadow) sun.shadow.needsUpdate = true;
    if (typeof toast === 'function') toast('图形上下文已恢复', 'good', 2600);
  }, false);
}

function onResize() {
  if (typeof syncAppViewportMetrics === 'function') syncAppViewportMetrics();
  if (typeof syncViewportClasses === 'function') syncViewportClasses();
  if (!renderer) return;
  const vp = viewportSize();
  camera.aspect = vp.w / vp.h;
  camera.updateProjectionMatrix();
  applyRenderScale(true);
  if (typeof syncRouteScroll === 'function') syncRouteScroll();
}

function releasePostChain() {
  if (composer) disposeComposerResources(composer);
  composer = null; bloomPass = null; fxaaPass = null;
  G._bloomAt = 0; G._bloomPending = null;
}
function makeComposer(targetScene, deferBloom = false) {
  releasePostChain();
  if (!usePostComposer()) return;
  const MSAA = { high: 0, medium: 0, low: 0 };
  const samples = MSAA[G.quality] != null ? MSAA[G.quality] : 2;
  const pr = G.renderPR || 1;
  const vp = viewportSize();
  const w = Math.max(1, Math.floor(vp.w * pr));
  const h = Math.max(1, Math.floor(vp.h * pr));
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
  if (!usePostComposer()) {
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
  if (!targetScene || !usePostComposer()) return;
  if (!composer) { makeComposer(targetScene); return; }
  /* 移除除 RenderPass 之外的旧 pass（重复调用时保持幂等） */
  disposeComposerResources(composer, true);
  bloomPass = null;
  fxaaPass = null;
  if (usePostComposer()) {
    const pr = G.renderPR || 1;
    const vp = viewportSize();
    const w = Math.max(1, Math.floor(vp.w * pr));
    const h = Math.max(1, Math.floor(vp.h * pr));
    const bScale = 0.5;
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(w * bScale), Math.floor(h * bScale)),
      theme.bloom * 0.20, 0.60, 1.35
    );
    composer.addPass(bloomPass);
  } else {
    bloomPass = null;
  }
  composer.addPass(new OutputPass());

  const vigFrag = FXAAShader.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform float vigStrength;')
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
  const vpNow = viewportSize();
  fxaaPass.material.uniforms.resolution.value.set(
    1 / Math.max(1, vpNow.w * prNow),
    1 / Math.max(1, vpNow.h * prNow)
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

function drsMinScale() { return IS_MOBILE_GPU ? 0.8 : DRS_MIN; }

function tuneDRS(avgMs) {
  if (G.autoDRS === false) return;
  const now = performance.now();
  const drsCooldownMs = IS_MOBILE_GPU ? 2200 : 3500;
  if (G._drsLastAt && now - G._drsLastAt < drsCooldownMs) return;
  const slowMs = IS_MOBILE_GPU ? 25.0 : DRS_SLOW;
  const fastMs = IS_MOBILE_GPU ? 17.5 : DRS_FAST;
  const minScale = drsMinScale();
  let s = G.renderScale == null ? 1 : G.renderScale;
  let next = s;
  if (avgMs > slowMs) {
    G._drsSlowN = (G._drsSlowN || 0) + 1;
    G._drsFastN = 0;
    if (G._drsSlowN >= 2) next = s - 0.06;
  } else if (avgMs < fastMs) {
    G._drsFastN = (G._drsFastN || 0) + 1;
    G._drsSlowN = 0;
    if (G._drsFastN >= 2) next = s + 0.06;
  } else {
    G._drsSlowN = 0;
    G._drsFastN = 0;
  }
  next = clamp(next, minScale, DRS_MAX);
  // Only the standalone APK accepts the final short step; preserve other hosts' policy.
  const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
  if (Math.abs(next - s) < 0.0001) return;
  if (Math.abs(next - s) < 0.04 && !(android && (next === minScale || next === DRS_MAX))) return;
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
  if (!usePostComposer()) {
    if (composer) { disposeComposerResources(composer); composer = null; }
    bloomPass = null;
    fxaaPass = null;
    G._bloomPending = null;
    applyRenderScale(true);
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

const _occlHidden = [];
const _occlLocal = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _occlProbeOffsets = [-320, -160, 0, 160, 320];
const _occlProbeYs = [0, 0, 0, 0, 0];
let _occlProbeFrame = null;

function evaluateSealedUnderground(input) {
  const camY = Number.isFinite(input && input.camY) ? input.camY : 0;
  const walkActive = !!(input && input.walkActive);
  const walkLevel = input && input.walkLevel;
  const walkLocalX = input && input.walkLocalX;
  const walkLocalZ = input && input.walkLocalZ;
  const lay = input && input.concourseLayout;
  let sealedUnderground = false;
  let inUndergroundConcourse = false;
  let inElevatedUnderHallConcourse = false;

  if (walkActive && lay) {
    if (lay.underground) {
      const side = Number.isFinite(lay.SIDE) ? lay.SIDE : 9.9;
      const nearExit3 = (walkLevel === 'concourse' || walkLevel === 'ramp')
        && Number.isFinite(walkLocalX) && Number.isFinite(walkLocalZ)
        && walkLocalX > (side - 1.8) && walkLocalZ > 46.5 && walkLocalZ < 50.5;
      sealedUnderground = camY < -0.5 && !nearExit3;
      inUndergroundConcourse = sealedUnderground && walkLevel === 'concourse' && lay.mode === 'underground_hall';
    } else if (lay.mode === 'elevated_under_hall' && walkLevel === 'concourse') {
      inElevatedUnderHallConcourse = true;
    }
  } else if (!walkActive && camY < -2.0 && Array.isArray(input && input.probeYs) && input.probeYs.length) {
    const nearOpenCut = !!(input && input.nearOpenCut);
    if (!nearOpenCut && input.probeYs.every(y => Number.isFinite(y) && y < -2.4)) {
      sealedUnderground = true;
    }
  }
  return { sealedUnderground, inUndergroundConcourse, inElevatedUnderHallConcourse };
}

function isNearConcourseWell(lay, lx, lz) {
  if (!lay || !Number.isFinite(lx) || !Number.isFinite(lz)) return true;
  if (Array.isArray(lay.wells) && lay.wells.length) {
    for (let i = 0; i < lay.wells.length; i++) {
      const w = lay.wells[i];
      if (!w) continue;
      if (lx >= w.x0 - 2.6 && lx <= w.x1 + 2.6 && lz >= w.zOpenMin - 3.0 && lz <= w.zOpenMax + 3.0) {
        return true;
      }
    }
    return false;
  }
  return Math.abs(lz) >= 28 && Math.abs(lz) <= 51;
}

function isSealedUndergroundObserver(obsS, walkSo) {
  const walkActive = !!(G.walk && G.walk.active && !G.walk.inTrain);
  const camY = camera ? camera.position.y : 0;
  let walkLocalX = NaN, walkLocalZ = NaN;
  if (walkActive && walkSo && walkSo.group && camera && _occlLocal) {
    walkSo.group.worldToLocal(_occlLocal.copy(camera.position));
    walkLocalX = _occlLocal.x;
    walkLocalZ = _occlLocal.z;
  }
  let nearOpenCut = false;
  let probeYs = null;
  if (!walkActive && camY < -2.0 && path && typeof path.frameAtInto === 'function') {
    if (!_occlProbeFrame) {
      _occlProbeFrame = {
        pos: new THREE.Vector3(), tan: new THREE.Vector3(),
        right: new THREE.Vector3(), up: new THREE.Vector3(), cant: 0
      };
    }
    const maxS = Math.max(0, path.length || 0);
    for (let i = 0; i < _occlProbeOffsets.length; i++) {
      const ps = clamp((Number.isFinite(obsS) ? obsS : 0) + _occlProbeOffsets[i], 0, maxS);
      path.frameAtInto(ps, _occlProbeFrame);
      _occlProbeYs[i] = _occlProbeFrame.pos.y;
    }
    probeYs = _occlProbeYs;
    if (path.stations && path.stations.length) {
      const sRef = Number.isFinite(obsS) ? obsS : 0;
      for (let i = 0; i < path.stations.length; i++) {
        const st = path.stations[i];
        if (!st) continue;
        const stS = Number.isFinite(st.s) ? st.s : (st.stopS || 0);
        if (Math.abs(stS - sRef) <= 220 && ((st.elevType === 'at_grade' && st.y < -0.5) || st.__template === 'open_cut_sunken')) {
          nearOpenCut = true;
          break;
        }
      }
    }
  }
  return evaluateSealedUnderground({
    camY,
    walkActive,
    walkLevel: G.walk && G.walk.level,
    walkLocalX,
    walkLocalZ,
    concourseLayout: walkSo && walkSo.concourseLayout,
    nearOpenCut,
    probeYs
  });
}

function hideForRender(obj) {
  if (obj && obj.visible) {
    obj.visible = false;
    _occlHidden.push(obj);
  }
}

function subtreeHasLights(obj) {
  if (!obj) return false;
  if (obj.isLight) return true;
  const ch = obj.children;
  if (!ch || !ch.length) return false;
  for (let i = 0; i < ch.length; i++) {
    if (subtreeHasLights(ch[i])) return true;
  }
  return false;
}

function hideGroupKeepLights(obj) {
  if (!obj || !obj.visible || obj.isLight) return;
  if (!subtreeHasLights(obj)) {
    hideForRender(obj);
    return;
  }
  const ch = obj.children;
  for (let i = 0; i < ch.length; i++) {
    hideGroupKeepLights(ch[i]);
  }
}

function warmStationConcourseTextures(walkSo, budget = 2) {
  if (!walkSo || walkSo._concTexDone || !renderer || typeof renderer.initTexture !== 'function') return;
  const cItems = walkSo._occl && walkSo._occl.concourseItems;
  if (!cItems || !cItems.length) { walkSo._concTexDone = true; return; }
  if (!walkSo._concTexQueue) {
    const q = [];
    const seen = new Set();
    const pushTex = t => {
      if (!t || !t.isTexture || seen.has(t)) return;
      seen.add(t);
      q.push(t);
    };
    for (let i = 0; i < cItems.length; i++) {
      const root = cItems[i];
      if (!root || typeof root.traverse !== 'function') continue;
      root.traverse(o => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (let mi = 0; mi < mats.length; mi++) {
          const m = mats[mi];
          if (!m) continue;
          pushTex(m.map);
          pushTex(m.emissiveMap);
          pushTex(m.alphaMap);
          pushTex(m.roughnessMap);
        }
      });
    }
    walkSo._concTexQueue = q;
    walkSo._concTexIdx = 0;
  }
  const q = walkSo._concTexQueue;
  let idx = walkSo._concTexIdx || 0;
  const end = Math.min(q.length, idx + Math.max(1, budget | 0));
  while (idx < end) {
    try { renderer.initTexture(q[idx]); } catch (_) {}
    idx++;
  }
  walkSo._concTexIdx = idx;
  if (idx >= q.length) walkSo._concTexDone = true;
}

function beginRenderOcclusion() {
  _occlHidden.length = 0;
  if (!scene || !camera) return;
  const obsS = activeObserverS();
  const walkSo = G.walk && G.walk.active && !G.walk.inTrain && G.walk.station != null
    ? (typeof stationObjFor === 'function' ? stationObjFor(G.walk.station) : stationObjs[G.walk.station])
    : null;
  const updatingShadow = !!(sun && sun.castShadow && sun.shadow && sun.shadow.needsUpdate && sun.intensity > 0.045);
  const occl = isSealedUndergroundObserver(obsS, walkSo);
  if (occl.sealedUnderground && !updatingShadow) {
    hideForRender(surfaceWorldGroup);
    hideForRender(skyMesh);
  }
  if (occl.inUndergroundConcourse) {
    // Only hide trackWorldGroup (and trains below the concrete slab) when away from actual escalator/stair well openings
    const nearWell = isNearConcourseWell(
      walkSo && walkSo.concourseLayout,
      _occlLocal ? _occlLocal.x : NaN,
      _occlLocal ? _occlLocal.z : NaN
    );
    if (!nearWell) {
      hideForRender(trackWorldGroup);
      if (!(G.walk && G.walk.inTrain)) {
        if (train && train.group) hideGroupKeepLights(train.group);
        if (typeof aiTrains !== 'undefined' && aiTrains && aiTrains.length) {
          for (let i = 0; i < aiTrains.length; i++) {
            const ai = aiTrains[i];
            if (ai && ai.train && ai.train.group) hideGroupKeepLights(ai.train.group);
          }
        }
      }
    }
    const tItems = walkSo && walkSo._occl && walkSo._occl.transferItems;
    if (tItems) for (let i = 0; i < tItems.length; i++) hideForRender(tItems[i]);
  }
  if (occl.inElevatedUnderHallConcourse && !updatingShadow && walkSo && walkSo._occl) {
    const fItems = walkSo._occl.elevFloorItems;
    if (fItems) for (let i = 0; i < fItems.length; i++) hideForRender(fItems[i]);
    if (_occlLocal && Math.abs(_occlLocal.z) < 26) {
      const hItems = walkSo._occl.elevHighItems;
      if (hItems) for (let i = 0; i < hItems.length; i++) hideForRender(hItems[i]);
    }
  }
  const walkingOnConc = !!(G.walk && G.walk.active && !G.walk.inTrain
    && (G.walk.level === 'concourse' || G.walk.level === 'ramp' || G.walk.level === 'moving'));
  if (!updatingShadow && stationObjs && stationObjs.length) {
    for (let i = 0; i < stationObjs.length; i++) {
      const so = stationObjs[i];
      if (!so || !so.group || !so.group.visible || !so._occl || !so._occl.concourseItems) continue;
      if (walkingOnConc && walkSo === so) continue;
      const lay = so.concourseLayout;
      if (!lay) continue;
      let hideConc = false;
      if (lay.underground) {
        hideConc = true;
      } else if (lay.mode === 'elevated_under_hall') {
        hideConc = (G.camMode === 0 && !(G.walk && G.walk.active))
          || !!(G.walk && G.walk.active && (G.walk.inTrain || G.walk.level === 'platform'));
      }
      const nearPlatStair = !!(G.walk && G.walk.active && !G.walk.inTrain && walkSo === so && G.walk.level === 'platform'
        && _occlLocal && Math.abs(_occlLocal.z) >= 28 && Math.abs(_occlLocal.z) <= 62);
      if (hideConc && !nearPlatStair) {
        const cItems = so._occl.concourseItems;
        for (let k = 0; k < cItems.length; k++) hideForRender(cItems[k]);
      }
    }
  }
  if (!updatingShadow && train && train.group && train._culledByDist) {
    hideGroupKeepLights(train.group);
  }
  /* 司机室前视遮挡：camMode===0 且水平视野未回看车厢后部时，隐藏 1..N-1 节后车及头车客室乘客；
     对可见 AI 列车隐藏远距客室乘客并在 >55/85m 隐藏 RTM 透明玻璃，削减每帧数万三角面与 alpha-discard */
  const inCabForward = G.mode === 'driving' && G.camMode === 0 && !(G.walk && G.walk.active) && train && train.cars && train.cars.length > 1;
  const halfHFov = Math.atan(Math.tan(((camera && camera.fov) || 60) * Math.PI / 360) * ((camera && camera.aspect) || 1.78));
  if (inCabForward && !updatingShadow && (Math.abs(G.yaw || 0) + halfHFov) < 1.48) {
    for (let i = 1; i < train.cars.length; i++) {
      if (train.cars[i] && train.cars[i].group) hideGroupKeepLights(train.cars[i].group);
    }
    if (train.cars[0] && train.cars[0].paxGroup) hideForRender(train.cars[0].paxGroup);
  } else if (train && train.cars && !updatingShadow) {
    const rideCar = (G.walk && G.walk.active && G.walk.inTrain && !G.walk.inTrain.aiRef) ? (G.walk.inTrain.carIdx | 0) : -1;
    const occV = _coreAiOccVec();
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (!car || !car.paxGroup || !car.group || i === rideCar) continue;
      car.group.getWorldPosition(occV);
      if (occV.distanceTo(camera.position) > 48) hideForRender(car.paxGroup);
    }
  }
  if (!updatingShadow && typeof aiTrains !== 'undefined' && aiTrains && aiTrains.length) {
    const riddenAi = (G.walk && G.walk.active && G.walk.inTrain) ? G.walk.inTrain.aiRef : null;
    const rtmAlphaMax = occl.sealedUnderground ? 55 : 85;
    const occV = _coreAiOccVec();
    for (let i = 0; i < aiTrains.length; i++) {
      const ai = aiTrains[i];
      if (!ai || ai.dead || ai === riddenAi || !ai.train || !ai.train.group || !ai.train.group.visible) continue;
      if (ai._culledByDist) {
        hideGroupKeepLights(ai.train.group);
        continue;
      }
      let dAi = Math.abs((ai.s || 0) - obsS);
      if (ai.train.cars && ai.train.cars[0] && ai.train.cars[0].group) {
        ai.train.cars[0].group.getWorldPosition(occV);
        dAi = Math.min(dAi, occV.distanceTo(camera.position));
      }
      if (dAi > 48 && ai.train.cars) {
        for (let ci = 0; ci < ai.train.cars.length; ci++) {
          const pg = ai.train.cars[ci] && ai.train.cars[ci].paxGroup;
          if (pg) hideForRender(pg);
        }
      }
      if (dAi > rtmAlphaMax && ai.train._rtmAlphaMeshes) {
        const meshes = ai.train._rtmAlphaMeshes;
        for (let k = 0; k < meshes.length; k++) hideForRender(meshes[k]);
      }
    }
  }
}

function endRenderOcclusion() {
  for (let i = _occlHidden.length - 1; i >= 0; i--) {
    _occlHidden[i].visible = true;
  }
  _occlHidden.length = 0;
}

function updateStationCulling() {
  if (!stationObjs || !stationObjs.length) return;
  const NEAR = IS_MOBILE_GPU ? 190 : 260;
  const FAR = IS_MOBILE_GPU ? 310 : 420;
  const obsS = activeObserverS();
  const ride = activeRideTrain();
  const rideTargetIdx = ride ? (ride.aiRef ? ride.aiRef.idx : G.targetIdx) : null;
  const rideTargetSo = rideTargetIdx != null && typeof stationObjFor === 'function' ? stationObjFor(rideTargetIdx) : (rideTargetIdx != null ? stationObjs[rideTargetIdx] : null);
  const walkSo = G.walk && G.walk.active && G.walk.station != null
    ? (typeof stationObjFor === 'function' ? stationObjFor(G.walk.station) : stationObjs[G.walk.station])
    : null;
  const occlState = isSealedUndergroundObserver(obsS, !G.walk?.inTrain ? walkSo : null);
  const walkUnderground = !!(G.walk && G.walk.active && !G.walk.inTrain && occlState.sealedUnderground);
  const AI_RS = (occlState.inUndergroundConcourse || walkUnderground) ? 140 : occlState.sealedUnderground ? (IS_MOBILE_GPU ? 240 : 340) : (IS_MOBILE_GPU ? 520 : 760);
  const AI_CD = (occlState.inUndergroundConcourse || walkUnderground) ? 160 : occlState.sealedUnderground ? (IS_MOBILE_GPU ? 280 : 380) : (IS_MOBILE_GPU ? 580 : 820);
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
  if (train && train.group) {
    if (!train.group.visible) train.group.visible = true;
    if (!(G.walk && G.walk.active) || (ride && ride.isPlayerStock)) {
      train._culledByDist = false;
    } else {
      const pRs = Math.abs((G.s || 0) - obsS);
      let pCd = pRs;
      if (camera && train.cars && train.cars[0]) {
        pCd = camera.position.distanceTo(train.cars[0].group.position);
      }
      const pVis = pRs < AI_RS || pCd < AI_CD;
      train._culledByDist = !pVis;
    }
  }
  if (typeof aiTrains !== 'undefined' && aiTrains && aiTrains.length) {
    const riddenAi = ride ? ride.aiRef : null;
    const pArr = path && path.P;
    const pN = path && path.N ? path.N : 0;
    const pDs = path && path.ds > 0 ? path.ds : 1;
    for (const ai of aiTrains) {
      if (!ai || ai.dead || !ai.train || !ai.train.group) continue;
      if (ai === riddenAi) {
        ai.train.group.visible = true;
        ai._culledByDist = false;
        if (ai._visualDirty && typeof ai.syncVisual === 'function') ai.syncVisual(true);
        continue;
      }
      const rs = Math.abs((ai.s || 0) - obsS);
      let cd = rs;
      if (camera && pArr && pN > 0) {
        const pi = clamp(Math.round((ai.s || 0) / pDs), 0, pN);
        const pt = pArr[pi];
        if (pt) cd = Math.hypot(pt.x - camera.position.x, pt.y - camera.position.y, pt.z - camera.position.z);
      } else if (camera && ai.train.cars && ai.train.cars[0] && !ai._visualDirty) {
        cd = camera.position.distanceTo(ai.train.cars[0].group.position);
      }
      const aiVis = rs < AI_RS || cd < AI_CD;
      const hasLights = subtreeHasLights(ai.train.group);
      if (hasLights) {
        if (!ai.train.group.visible) ai.train.group.visible = true;
        ai._culledByDist = !aiVis;
      } else {
        ai._culledByDist = false;
        if (ai.train.group.visible !== aiVis) ai.train.group.visible = aiVis;
      }
      if (aiVis) {
        if (ai._visualDirty && typeof ai.syncVisual === 'function') ai.syncVisual(true);
        if (ai.train._bellowDirty && typeof ai.train.updateBellowBridge === 'function') {
          ai.train.updateBellowBridge();
          ai.train._bellowDirty = false;
        }
      }
    }
  }
  if (camera) updateTrackWorldCulling(camera.position, occlState.sealedUnderground);
}

/* ---------------------------------------------------------------- 主循环 */
function advanceSimulation(seconds) {
  const steps = Math.max(1, Math.ceil(Math.max(0, seconds) * 120));
  const step = Math.max(0, seconds) / steps;
  let aiAcc = 0;
  for (let index = 0; index < steps; index++) {
    physics(step);
    if (G.walk?.active && !G.walk.inTrain && G.walk.ride && typeof walkRideTick === 'function') {
      walkRideTick(G.walk, step);
    }
    if (G.walk?.active && !G.walk.inTrain && G.walk.level === 'ramp' && typeof walkRampTick === 'function') {
      walkRampTick(G.walk, step);
    }
    if (G.walk?.active && G.walk.inTrain && G.walk.inTrain.enterT > 0 && typeof stepWalkBoard === 'function') {
      stepWalkBoard(G.walk, step);
    }
    G.clock += step;
    G.aiT = (G.aiT || 0) + step;
    aiAcc += step;
    if (aiAcc >= 0.032 || index === steps - 1) {
      const aiStep = aiAcc;
      aiAcc = 0;
      if (aiStep > 0) updateAiDispatch();
      for (const ai of aiTrains) ai.update(aiStep, false);
      if (typeof updateSignals === 'function') updateSignals(aiStep);
      updateAiPsd();
      if (typeof updateRiddenAiPa === 'function') updateRiddenAiPa();
    }
    if (typeof sessionTick === 'function') sessionTick();
    if (G.finishTimer > 0) {
      G.finishTimer -= step;
      if (G.finishTimer <= 0) { finishService(); break; }
    }
  }
  for (const ai of aiTrains) ai.syncVisual();
  if (typeof tickConcourseAnimations === 'function') tickConcourseAnimations(seconds, stationObjs, !!G.paused);
  if (G.walk?.active && !G.walk.inTrain) refreshPassengerConnection();
}

function syncCabDisplay(force = false, dt = 0) {
  if (!train || !train.cabDisplay || !path || !path.stations) return;
  if (G.walk?.active && !force) return;
  const cabVisible = !!(train.cab && train.cab.group && train.cab.group.visible && G.camMode === 0 && !(G.walk && G.walk.active));
  if (!force && !cabVisible) {
    train._cabDisplayDirty = true;
    if (typeof train.syncCabControls === 'function') {
      train.syncCabControls(G, null);
    }
    return;
  }
  let effectiveForce = force;
  if (cabVisible && train._cabDisplayDirty) {
    effectiveForce = true;
    train._cabDisplayDirty = false;
  }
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
  }, effectiveForce);
  if (typeof train.syncCabControls === 'function') {
    train.syncCabControls(G, G.cabHover && G.cabHover.id);
  }
}

function setTimeScale(scale, silent = false) {
  const next = scale === 4 ? 4 : scale === 2 ? 2 : 1;
  G.timeScale = next;
  const label = `${next}×`;
  const btn = $('hudSpeedToggle');
  if (btn) {
    btn.textContent = label;
    btn.classList.toggle('fast', next > 1);
    btn.setAttribute('aria-pressed', String(next > 1));
  }
  const wbBtn = $('wbSpeedToggle');
  if (wbBtn) {
    wbBtn.textContent = `倍速 ${label}`;
    wbBtn.classList.toggle('fast', next > 1);
  }
  if (!silent && typeof toast === 'function') {
    toast(next > 1 ? `仿真倍速已切换为 ${label}（手动进站自动回落 1×）` : '仿真倍速已恢复 1× 实时', 'info', 2200);
  }
  return next;
}

function cycleTimeScale() {
  const order = [1, 2, 4];
  const cur = order.indexOf(G.timeScale === 2 || G.timeScale === 4 ? G.timeScale : 1);
  return setTimeScale(order[(cur + 1) % order.length], false);
}

function updateGame(dt) {
  if (!G.ready || G.mode !== 'driving') return;
  if (G.paused) return;
  if (G.onboardOpen) return;   // 新手引导期间冻结世界（P4-2）
  dt = Math.max(0, Math.min(dt, 0.1));
  const inFreeWalk = !!(G.walk && G.walk.active && !G.walk.inTrain);
  const rawScale = (!inFreeWalk && (G.timeScale === 2 || G.timeScale === 4)) ? G.timeScale : 1;
  if (!inFreeWalk && !G.ato && G.stopState === 'run' && G.v > 2 && rawScale > 1
    && typeof stationDist === 'function' && path && path.stations && path.stations[G.targetIdx]) {
    const dLeft = stationDist();
    if (dLeft > 0 && dLeft < 260 && !G.announced['tsDrop_' + G.targetIdx]) {
      G.announced['tsDrop_' + G.targetIdx] = true;
      setTimeScale(1, true);
      if (typeof playerCabToast === 'function') playerCabToast('临近车站 · 手动驾驶已自动切回 1× 便于精准对标', 'info', 2800);
    }
  }
  const effectiveScale = (!inFreeWalk && (G.timeScale === 2 || G.timeScale === 4)) ? G.timeScale : 1;
  const simDt = dt * effectiveScale;
  advanceSimulation(simDt);
  /* 本帧线路姿态按当前观察者位置求值一次，音频、太阳跟随、站台/隧道灯按同一份复用 */
  const obsS = activeObserverS();
  const ride = activeRideTrain();
  const frame = path.frameAt(obsS);
  /* 运营日事件时间轴：到点触发故障/客流/限速/调度指令（P2-2） */
  // 手柄速率控制 / 站内步行与车厢内走动
  if (G.walk && G.walk.active) {
    if (!G.ato && !G.aiTakeover) G.lever = 0;
    const keyFwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const keyStr = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const fwd = clamp(keyFwd + (touchWalkStick.y || 0), -1, 1);
    const str = clamp(keyStr + (touchWalkStick.x || 0), -1, 1);
    const mag = Math.hypot(fwd, str);
    if (mag > 0.04) {
      const stickSprint = !keyFwd && !keyStr && mag > 0.86;
      const baseRate = (keys['ShiftLeft'] || keys['ShiftRight'] || stickSprint) ? 4.0 : 2.4;
      const spd = baseRate * clamp(mag, 0, 1) * dt;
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
  train.update(G.s, G.v, simDt);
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
  if (G.walk && G.walk.active && !G.walk.inTrain && renderer && typeof renderer.initTexture === 'function') {
    const wSo = typeof stationObjFor === 'function' ? stationObjFor(G.walk.station) : (stationObjs && stationObjs[G.walk.station]);
    if (wSo) warmStationConcourseTextures(wSo, 2);
  }
  /* AI 车停靠玩家所在车站且玩家在站台/车厢内时，把轻量内饰升级成完整内饰；位于站厅/梯道时不触发 */
  if (G.walk && G.walk.active && (G.walk.inTrain || G.walk.level === 'platform') && G._interiorTick !== Math.floor(G.clock / 2)) {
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
  let ns = null, nsIdx = -1, nd = 1e9;
  if (path && path.stations) {
    for (let i = 0; i < path.stations.length; i++) {
      const st = path.stations[i];
      const d = Math.abs(st.s - obsS);
      if (d < nd) { nd = d; ns = st; nsIdx = i; }
    }
  }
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
    const vvvfId = (typeof resolveLineVvvfProfile === 'function' && line)
      ? resolveLineVvvfProfile(line).id
      : ((line && (line.vvvfProfile || line.vvvf)) || 'ALSTOM_ONIX');
    AUDIO.update(dt, {
      speed: audioSpeed,
      traction: audioTraction,
      brake: audioBrake,
      vvvfProfile: vvvfId,
      stockModel: ((ride && ride.trainRef && ride.trainRef.line) || line || {}).model,
      stockKey: ((ride && ride.trainRef) || train)?.group?.uuid || null,
      vmaxKmh: (line && line.vmax) || 80,
      s: obsS,
      dir: (ride && ride.aiRef) ? (ride.aiRef.dir || 1) : (typeof playerDirection === 'function' ? playerDirection() : 1),
      curvature: (path && typeof path.curvatureAt === 'function') ? path.curvatureAt(obsS) : 0,
      turnouts: (typeof IX !== 'undefined' && IX.turnouts) ? IX.turnouts : null,
      aiTrains: (typeof aiTrains !== 'undefined') ? aiTrains : null,
      bogieHalf: (train && train.bogieHalf) || 7.4,
      inTunnel: frame.pos.y < -2,
      elevated: frame.pos.y > 2.5,
      maglev: !!(line && line.maglev),
      apm: !!(line && line.apm),
      exterior: !!(G.walk && G.walk.active && !G.walk.inTrain) || G.camMode !== 0,
      nearStation: nd < 130
    });
    if (!G.walk?.active && G.atpWarn && !G.atpBeepT) { AUDIO.beep(); G.atpBeepT = setTimeout(() => { G.atpBeepT = null; }, 1800); }
  }
  // 阳光跟随 + 地下/地上光照过渡
  const walkSo = (G.walk && G.walk.active && !G.walk.inTrain && typeof stationObjFor === 'function')
    ? stationObjFor(G.walk.station)
    : null;
  const walkInUndergroundConc = !!(walkSo && walkSo.concourseLayout && walkSo.concourseLayout.underground
    && (G.walk.level === 'concourse' || G.walk.level === 'ramp'));
  const indoor = frame.pos.y < -2.4 && (walkInUndergroundConc || !(G.walk && G.walk.active && G.walk.pos && G.walk.pos.y > -1.0));
  const near = ns ? clamp(1 - (nd - 30) / 70, 0, 1) : 0;
  if (sun) {
    const k = Math.min(1, dt * 1.6);
    if (walkInUndergroundConc && indoor && sun.intensity > 0.045) {
      sun.intensity = 0.03;
    } else {
      sun.intensity = lerp(sun.intensity, indoor ? 0.03 : theme.sunI, k);
    }
    hemi.intensity = lerp(hemi.intensity, indoor ? theme.hemi * 0.55 : theme.hemi, k);
    /* 阴影贴图按需重画：地下段日照几乎归零（receiveShadow=false 且隧道密闭），跳过每 12 m 的
       ShadowMap 离屏重绘并在出洞或强制刷新时立刻补绘一次。 */
    const darkUnderground = indoor && (sun.intensity <= 0.045 || walkInUndergroundConc);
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
        sun.position.copy(sun.target.position).addScaledVector(_coreSunDir().copy(theme.sunDir).normalize(), 220);
        sun.target.updateMatrixWorld();
        if (sun.shadow) sun.shadow.needsUpdate = true;
      }
    }
    // 站台/站厅补光：仅在最近站台或楼层层级切换时更新位置，避免每帧/定时重复计算
    const nsObj = nsIdx >= 0 && typeof stationObjFor === 'function' ? stationObjFor(nsIdx) : null;
    const nsConc = nsObj && nsObj.concourseLayout;
    const walkConcMode = (G.walk && G.walk.active && !G.walk.inTrain
      && (G.walk.level === 'concourse' || G.walk.level === 'ramp')
      && nsConc && nsConc.concourseKind === 'hall')
      ? 'hall'
      : 'plat';
    const posDirty = _stationLightRef !== ns || _stationLightMode !== walkConcMode;
    const stOffs = (IS_MOBILE_GPU && typeof SL_OFF_MOBILE !== 'undefined') ? SL_OFF_MOBILE : SL_OFF;
    const stIntMul = (IS_MOBILE_GPU && typeof SL_OFF_MOBILE !== 'undefined') ? 1.24 : 1.0;
    stationLights.forEach((L, i) => {
      if (!ns) { L.intensity = 0; return; }
      if (posDirty) {
        const off = stOffs[i] || stOffs[0];
        const lyOff = walkConcMode === 'hall' ? (nsConc.hallFloorY + 3.2) : off[1];
        L.position.copy(ns.frame.pos)
          .addScaledVector(ns.frame.right, off[0])
          .addScaledVector(ns.frame.tan, off[2])
          .addScaledVector(ns.frame.up, lyOff);
      }
      const stUnder = ns.frame.pos.y < -2 || (walkConcMode === 'hall' && !!nsConc?.isElevatedHall);
      L.intensity = (stUnder ? 85 : G.tod === 'night' ? 95 : 22) * stIntMul * near;
    });
    _stationLightRef = ns;
    _stationLightMode = walkConcMode;
  }
  /* 列车停站与步行巡检时自动切为近光示廓灯，防止强光聚光灯直射站台端换乘厅墙壁造成一片白曝 */
  if (train && train.headlight) {
    const dockedOrWalk = (G.walk && G.walk.active) || (G.stopState !== 'run' && G.v < 1.5);
    const on = G.headlightOn !== false;
    const baseI = on ? 26 * clamp(theme ? theme.headlight : 1, 0.55, 1.35) : 0;
    const tgtLow = !on ? 0 : (G.walk && G.walk.active) ? 14 : dockedOrWalk ? 14 : baseI;
    const highBase = G.tod === 'night' ? 68 : frame.pos.y < -2 ? 54 : 18;
    const tgtHigh = !on ? 0 : (G.walk && G.walk.active) ? 0 : dockedOrWalk ? 0 : highBase * clamp(theme ? theme.headlight : 1, 0.55, 1.35);
    const hk = dt > 0 ? Math.min(1, dt * 8) : 1;
    if (train.headSpot) {
      const combTarget = tgtLow + tgtHigh * 0.85;
      train.headSpot.intensity = lerp(train.headSpot.intensity, combTarget, hk);
      const highMix = clamp(tgtHigh / 54, 0, 1);
      train.headSpot.distance = lerp(95, 175, highMix);
      train.headSpot.angle = lerp(0.34, 0.24, highMix);
      train.headSpot.penumbra = lerp(0.85, 0.78, highMix);
      if (train.headSpot.target) {
        const zH = train.headSpotZHead || 11.76;
        train.headSpot.target.position.set(0, lerp(0.58, 1.25, highMix), zH + lerp(48, 118, highMix));
      }
    }
    if (train.headSpotHigh) train.headSpotHigh.intensity = lerp(train.headSpotHigh.intensity, tgtHigh, hk);
    if (train.headBeams) {
      const showBeam = on && G.camMode !== 0 && !(G.walk && G.walk.active) && G.tod === 'night';
      for (const bm of train.headBeams) bm.visible = showBeam;
    }
  }
  if (skyMesh) skyMesh.position.copy(camera.position);
  /* 城市 LOD：只遍历约 25 个块，封闭地下视角跳过更新 */
  const sealedCitySkip = isSealedUndergroundObserver(obsS, !G.walk?.inTrain ? walkSo : null).sealedUnderground;
  if (!sealedCitySkip && typeof updateCityLOD === 'function') updateCityLOD(camera.position);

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

  // 隧道内外 PMREM 环境贴图切换（均使用 CubeUVReflectionMapping 缓存纹理，零着色器重编译）
  {
    const envIndoor = frame.pos.y < -2.0 && (walkInUndergroundConc || !(G.walk && G.walk.active && G.walk.pos && G.walk.pos.y > -1.0));
    if (scene && _envIndoorApplied !== envIndoor) {
      const targetEnv = envIndoor
        ? (typeof envTextureUnderground === 'function' ? envTextureUnderground() : null)
        : (typeof envTextureFor === 'function' ? envTextureFor(theme) : null);
      if (targetEnv && scene.environment !== targetEnv) scene.environment = targetEnv;
      _envIndoorApplied = envIndoor;
    }
  }

  /* ---- 隧道照明跟随（每帧平滑更新 + 远离驾驶室 ≥18 m，根除 10 Hz 闪烁与穿顶反光）---- */
  if (tunnelLights.length) {
    const inTunnel = frame.pos.y < -2;
    const obsLat = (ride && ride.aiRef)
      ? (Number.isFinite(ride.aiRef.lateral) ? ride.aiRef.lateral : (ride.aiRef.dir < 0 ? TRACK_LAT : -TRACK_LAT))
      : (train && Number.isFinite(train.lateral) ? train.lateral : -TRACK_LAT);
    const dirSign = (ride && ride.aiRef) ? (ride.aiRef.dir || 1) : (typeof playerDirection === 'function' ? playerDirection() : 1);
    const plan = computeTunnelLightPlan({
      inTunnel,
      obsS,
      dir: dirSign,
      pathLength: path ? path.length : 0,
      camMode: G.camMode,
      walking: !!(G.walk && G.walk.active),
      stationNear: near,
      count: tunnelLights.length
    });
    const tSpec = typeof tunnelGeometrySpec === 'function' ? tunnelGeometrySpec(path) : null;
    const lampY = tSpec ? (tSpec.boreCy + tSpec.boreR - 0.85) : 5.18;
    const tlFrame = _coreTlFrame();
    const hasInto = typeof path.frameAtInto === 'function';
    for (let i = 0; i < tunnelLights.length; i++) {
      const L = tunnelLights[i];
      const item = plan[i];
      if (!item || item.intensity <= 0) { L.intensity = 0; continue; }
      const tf = hasInto ? path.frameAtInto(item.s, tlFrame) : path.frameAt(item.s);
      L.position.copy(tf.pos).addScaledVector(tf.right, obsLat).addScaledVector(tf.up, lampY);
      L.intensity = item.intensity;
    }
  }

  /* ---- 车站距离剔除（P1-2）----
     按里程把远处车站整组隐藏（阈值 260/420 m，下站常驻上限 1000 m）。 */
  updateStationCulling();

  // 乘客乘降与换乘通道客流（按 simDt 同步倍速并以 <=0.08s 子步推进）
  G._crowdT = (G._crowdT || 0) + simDt;
  const crowdStep = IS_MOBILE_GPU ? 1 / 18 : 1 / 30;
  if (G._crowdT > crowdStep) {
    let rem = Math.min(0.45, G._crowdT);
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
    const wso = (G.walk && G.walk.active && G.walk.station != null) ? stationObjFor(G.walk.station) : null;
    const wDoorT = wso ? Math.max(wso.psdL?.t || 0, wso.psdR?.t || 0) : 0;
    while (rem > 1e-4) {
      const h = Math.min(0.08, rem);
      rem -= h;
      if (best && best.crowd) best.crowd.update(h, crowdDoorT, false, openSideOf(best));
      if (wso && wso !== best && wso.crowd) {
        wso.crowd.update(h, wDoorT, false, openSideOf(wso));
      }
    }
  }
  // 速度曲线采样（每 1.5 秒）
  G._logT = (G._logT || 0) + simDt;
  if (G._logT > 1.5) {
    G._logT = 0;
    (G.speedLog || (G.speedLog = [])).push([G.s, G.v * 3.6]);
    if (G.speedLog.length > 900) G.speedLog.shift();
  }
  // 每秒刷新时刻表
  G._ttT = (G._ttT || 0) + simDt;
  if (G._ttT > 0.5) { G._ttT = 0; updateTimetable(); }
  updateSignals(dt);
  IX.update(simDt);
  updateWeather(dt);
  if (typeof ATS !== 'undefined') ATS.update(dt);
  // PIS 屏：每秒刷新当前与下一站
  G._pisT = (G._pisT || 0) + simDt;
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
  const android = typeof window !== 'undefined' && window.__METRO_ANDROID__;
  const qualityFloor = android ? drsMinScale() : DRS_MIN;
  if (G.autoQuality !== false && G.quality === 'high' && rsNow <= qualityFloor + 0.011 && avg > FPS_TARGET_MS * 1.3) {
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
  const vp = viewportSize();
  const w = Math.round(vp.w * (G.renderPR || 1));
  const h = Math.round(vp.h * (G.renderPR || 1));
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
  const vp = viewportSize();
  const w = Math.round(vp.w * (G.renderPR || 1));
  const h = Math.round(vp.h * (G.renderPR || 1));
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
  if (document.hidden || G._glLost) { G._fpsBuf = null; return; }
  const dt = Math.min(0.06, rawDt);
  sampleFrame(rawDt);
  if (G.mode === 'menu') {
    const modalOpen = ($('briefing') && !$('briefing').classList.contains('hidden'))
      || ($('fareModal') && !$('fareModal').classList.contains('hidden'))
      || ($('saveCodeModal') && !$('saveCodeModal').classList.contains('hidden'));
    if (hero && !modalOpen) {
      updateHero(dt);
      const nowMs = performance.now();
      if (!IS_MOBILE_GPU || !_lastHeroRenderAt || nowMs - _lastHeroRenderAt >= 45) {
        _lastHeroRenderAt = nowMs;
        if (composer && usePostComposer()) composer.render(); else renderer.render(hero.scene, camera);
      }
    }
    return;
  }
  if (G.mode === 'loading') {
    return;
  }
  if (G.mode === 'turnback') {
    updateTurnback(dt);
    if (composer && usePostComposer()) composer.render(); else renderer.render(scene, camera);
    return;
  }
  if (G.mode === 'driving' || G.mode === 'paused' || G.mode === 'results') {
    updateGame(dt);
    const hasOccl = typeof beginRenderOcclusion === 'function' && typeof endRenderOcclusion === 'function';
    if (hasOccl) beginRenderOcclusion();
    try {
      if (composer && usePostComposer()) composer.render(); else renderer.render(scene, camera);
    } finally {
      if (hasOccl) endRenderOcclusion();
    }
    if (!renderer.getContext().isContextLost()) STARTUP_RECOVERY.rendered(performance.now());
  }
}
const keys = {};
const touchWalkStick = { x: 0, y: 0 };
document.addEventListener('visibilitychange', () => {
  clock.getDelta();
  G._fpsBuf = null;
  G._fpsSum = 0;
  if (document.hidden) {
    if (G.mode === 'driving') AUDIO.pausePA(true);
  } else if (!G.paused) {
    AUDIO.pausePA(false);
    if (typeof AUDIO.unlockPA === 'function') AUDIO.unlockPA();
  }
});
const _wakeAudioOnGesture = () => {
  if (typeof AUDIO === 'undefined' || typeof AUDIO.unlockPA !== 'function') return;
  if (!AUDIO._paUnlocked || AUDIO._paPendingPlay || (AUDIO.ctx && AUDIO.ctx.state === 'suspended')) {
    AUDIO.unlockPA();
  }
};
window.addEventListener('pointerdown', _wakeAudioOnGesture, { passive: true });
window.addEventListener('touchstart', _wakeAudioOnGesture, { passive: true });
window.addEventListener('keydown', _wakeAudioOnGesture, { passive: true });
function togglePause(on) {
  if (G.mode === 'driving' && on) {
    G.mode = 'paused';
    touchWalkStick.x = 0; touchWalkStick.y = 0;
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

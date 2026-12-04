/* 小程序入口：先以轻量入口完成小黑盒 SDK 握手，再动态加载核心运行分片（静态大数据在选定线路后按需加载） */
import hbSDK, { HbMiniProgramSDKError } from '@heybox/hb-sdk';

const MOBILE_OS = new Set(['android', 'ios', 'ohos']);
/* 赞赏码仅 Android / iOS 客户端支持；以下平台明确不支持，直接隐藏入口 */
const NON_APPRECIATION_OS = new Set(['windows', 'macos', 'ohos', 'linux']);
const STORAGE_PROFILE_KEY = 'metro_profile_v1';
const STORAGE_SESSION_KEY = 'metro_session_v1';
function getSessionLocalKey() {
  const SESSION_LOCAL_KEY = window.__sim?.sessionStorageKey || 'sm_session';
  return SESSION_LOCAL_KEY;
}
const CLOUD_MAX_BYTES = 15200;

const displayState = {
  isMiniapp: true,
  isMobileHost: false,
  os: 'unknown',
  runtimeMode: 'unknown',
  appVersion: null,
  orientation: 'portrait',
  fullscreen: false,
  supported: null,
  confirmed: false,
};

const syncState = {
  hostStorage: 'idle',
  cloudStatus: 'idle',
  lastSyncAt: 0,
  lastError: null,
  syncing: false,
  hydrated: false,
};

let resolveGameReady;
const gameReadyPromise = new Promise(resolve => { resolveGameReady = resolve; });

let hostDirtyTimer = null;
let cloudDirtyTimer = null;
let pendingProfileDirty = false;
let pendingSessionDirty = false;
let pendingSessionCleared = false;

let appreciationAvailable = false;
let appreciationBusy = false;

function setSupportEntriesVisible(show) {
  appreciationAvailable = !!show;
  document.querySelectorAll('[data-support="1"]').forEach(el => {
    el.classList.toggle('hidden', !appreciationAvailable);
  });
}

function showGameToast(msg, kind = 'info', ms = 2800) {
  if (window.__sim && typeof window.__sim.toast === 'function') {
    window.__sim.toast(msg, kind, ms);
  }
}

/* 实验性 API：仅由真实用户点击直接触发，不传参数；不支持或停用时自动隐藏入口 */
async function openAppreciation() {
  if (appreciationBusy) return { ok: false, reason: 'BUSY' };
  if (!hbSDK.user || typeof hbSDK.user.showAppreciation !== 'function') {
    setSupportEntriesVisible(false);
    return { ok: false, unsupported: true, code: 'METHOD_NOT_FOUND' };
  }
  appreciationBusy = true;
  try {
    await hbSDK.user.showAppreciation();
    return { ok: true };
  } catch (err) {
    const isSdkErr = err instanceof HbMiniProgramSDKError;
    const code = (isSdkErr || (err && typeof err.code === 'string')) ? String(err.code) : 'REQUEST_FAILED';
    console.warn('[hb-sdk] user.showAppreciation failed:', code, err && err.message ? err.message : err);
    if (code === 'REQUEST_UNSUPPORTED' || code === 'METHOD_NOT_FOUND') {
      const isBrowserPreview = (displayState.runtimeMode === 'preview' || displayState.runtimeMode === 'development')
        && !displayState.appVersion;
      setSupportEntriesVisible(false);
      showGameToast(
        isBrowserPreview
          ? '浏览器预览器不支持赞赏码，请用小黑盒 Android/iOS 真机扫码测试'
          : `当前客户端暂不支持赞赏码（${displayState.os} / ${displayState.runtimeMode}）`,
        isBrowserPreview ? 'warn' : 'info',
        isBrowserPreview ? 4200 : 3200
      );
      return { ok: false, unsupported: true, code };
    }
    const msg = code === 'USER_GESTURE_REQUIRED'
      ? '请直接点击按钮打开赞赏码'
      : code === 'INVALID_STATE'
        ? '当前预览缺少小程序绑定信息，请在已绑定环境下测试'
        : '赞赏码加载失败，请稍后重试';
    showGameToast(msg, 'warn', 3000);
    return { ok: false, unsupported: false, code };
  } finally {
    appreciationBusy = false;
  }
}

function dispatchResizeSettled() {
  window.dispatchEvent(new Event('resize'));
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
  setTimeout(() => window.dispatchEvent(new Event('resize')), 320);
}

function applyWindowInfo(info) {
  if (!info || typeof info !== 'object') return;
  const w = Number(info.windowWidth) || window.innerWidth || 0;
  const h = Number(info.windowHeight) || window.innerHeight || 0;
  const screenW = Number(info.screenWidth) || 0;
  const screenH = Number(info.screenHeight) || 0;
  const statusH = Math.max(0, Number(info.statusBarHeight) || 0);
  window.__METRO_HOST_WINDOW__ = {
    width: w,
    height: h,
    windowWidth: w,
    windowHeight: h,
    screenWidth: screenW,
    screenHeight: screenH,
    statusBarHeight: statusH,
    ts: Date.now()
  };
  const root = document.documentElement;
  const sa = info.safeArea;
  if (sa && typeof sa === 'object') {
    const refW = w || window.innerWidth || 0;
    const refH = h || window.innerHeight || 0;
    const rawTop = Math.max(0, Number(sa.top) || 0);
    const rawLeft = Math.max(0, Number(sa.left) || 0);
    const rawRight = Math.max(0, w > 0 && Number.isFinite(sa.right) ? w - sa.right : 0);
    const rawBottom = Math.max(0, h > 0 && Number.isFinite(sa.bottom) ? h - sa.bottom : 0);
    const top = refH > 0 ? Math.min(rawTop, Math.round(refH * 0.16)) : Math.min(rawTop, 96);
    const bottom = refH > 0 ? Math.min(rawBottom, Math.round(refH * 0.14)) : Math.min(rawBottom, 64);
    const left = refW > 0 ? Math.min(rawLeft, Math.round(refW * 0.16)) : Math.min(rawLeft, 96);
    const right = refW > 0 ? Math.min(rawRight, Math.round(refW * 0.16)) : Math.min(rawRight, 96);
    root.style.setProperty('--hb-safe-top', `${top}px`);
    root.style.setProperty('--hb-safe-right', `${right}px`);
    root.style.setProperty('--hb-safe-bottom', `${bottom}px`);
    root.style.setProperty('--hb-safe-left', `${left}px`);
  }
  const innerW = window.innerWidth || 0;
  const innerH = window.innerHeight || 0;
  const vvH = window.visualViewport && Number.isFinite(window.visualViewport.height) && window.visualViewport.height > 0
    ? Number(window.visualViewport.height)
    : 0;
  const hostSameOrient = w > 0 && h > 0 && (innerW === 0 || innerH === 0 || (w >= h) === (innerW >= innerH));
  const hCandidates = [innerH, vvH, hostSameOrient ? h : 0].filter((v) => v > 0);
  if (hCandidates.length) {
    root.style.setProperty('--app-h', `${Math.round(Math.min(...hCandidates))}px`);
  }
  dispatchResizeSettled();
}

async function refreshWindowInfo() {
  try {
    const info = await hbSDK.viewport.getWindowInfo();
    applyWindowInfo(info);
    return info;
  } catch (err) {
    console.warn('[hb-sdk] viewport.getWindowInfo failed:', err && err.code ? err.code : err);
    return null;
  }
}

async function requestDisplay(wantLandscape) {
  const payload = wantLandscape
    ? { orientation: 'landscape', fullscreen: true }
    : { orientation: 'portrait', fullscreen: false };
  try {
    const res = await hbSDK.viewport.setDisplay(payload);
    /* 过渡期兼容：SDK 0.9.x 返回 { supported: boolean }，SDK 1.0.0 计划改为 Promise<void>。
       先判对象存在再读 supported，不直接解构，也不把空返回值当失败。 */
    if (res && typeof res === 'object' && 'supported' in res && res.supported === false) {
      displayState.supported = false;
      displayState.confirmed = false;
      window.dispatchEvent(new CustomEvent('metro:displaychange', { detail: { ...displayState } }));
      return { ok: false, supported: false };
    }
    displayState.supported = true;
    displayState.confirmed = true;
    displayState.orientation = payload.orientation;
    displayState.fullscreen = payload.fullscreen;
    await refreshWindowInfo();
    window.dispatchEvent(new CustomEvent('metro:displaychange', { detail: { ...displayState } }));
    return { ok: true, supported: true };
  } catch (err) {
    const code = err && err.code ? String(err.code) : 'ORIENTATION_FAILED';
    console.warn('[hb-sdk] viewport.setDisplay failed:', code, err && err.message ? err.message : err);
    return { ok: false, supported: true, reason: code };
  }
}

window.__METRO_HOST_DISPLAY__ = {
  isMiniapp: true,
  get isMobileHost() { return displayState.isMobileHost; },
  getState: () => ({ ...displayState }),
  setLandscape: wantLandscape => requestDisplay(!!wantLandscape),
  refreshWindowInfo,
};

window.__METRO_HOST_APPRECIATION__ = {
  open: openAppreciation,
  isAvailable: () => appreciationAvailable,
  setVisible: setSupportEntriesVisible,
};

function sdkErrCode(err) {
  return (err && typeof err.code === 'string') ? String(err.code) : 'REQUEST_FAILED';
}

function isCloudUnsupportedCode(code) {
  return code === 'METHOD_NOT_FOUND' || code === 'METHOD_FORBIDDEN'
    || code === 'PERMISSION_NOT_IN_SNAPSHOT' || code === 'PERMISSION_DENIED'
    || code === 'REQUEST_UNSUPPORTED';
}

async function copyTextHost(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (s.length <= 10000 && hbSDK.device && typeof hbSDK.device.setClipboard === 'function') {
    try {
      await hbSDK.device.setClipboard({ text: s });
      return true;
    } catch (err) {
      console.warn('[hb-sdk] device.setClipboard failed:', sdkErrCode(err));
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(s);
      return true;
    } catch (err) {}
  }
  return false;
}

function buildCompactProfileString() {
  if (window.__sim && typeof window.__sim.buildCompactSavePayload === 'function') {
    return window.__sim.buildCompactSavePayload({ maxBytes: CLOUD_MAX_BYTES });
  }
  if (window.__sim && typeof window.__sim.exportSave === 'function') {
    return window.__sim.exportSave();
  }
  return '';
}

function parseJsonSafe(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function hasMeaningfulLocalProgress() {
  try {
    const career = JSON.parse(localStorage.getItem('sm_career') || '{}');
    if (career && Object.keys(career).length > 0) return true;
    const w = JSON.parse(localStorage.getItem('sm_fare_wallet') || 'null');
    if (w && ((w.dutyCount || 0) > 0 || (w.totalEarned || 0) > 0 || (w.totalCheckIns || 0) > 0 || !!w.lastCheckInDate || (w.passes && w.passes.length) || (w.tickets && w.tickets.length) || (w.balance && w.balance !== 0))) {
      return true;
    }
    if (localStorage.getItem(getSessionLocalKey())) return true;
  } catch (e) {}
  return false;
}

async function writeHostLocalSaves({ writeProfile = true, writeSession = true } = {}) {
  if (!window.__HB_READY__) return false;
  if (!hbSDK.storage || typeof hbSDK.storage.setStorage !== 'function') {
    syncState.hostStorage = 'unsupported';
    return false;
  }
  try {
    if (writeProfile) {
      const p = parseJsonSafe(buildCompactProfileString());
      if (p) await hbSDK.storage.setStorage({ key: STORAGE_PROFILE_KEY, data: p });
    }
    if (writeSession) {
      let sess = null;
      try { sess = localStorage.getItem(getSessionLocalKey()); } catch (e) {}
      await hbSDK.storage.setStorage({ key: STORAGE_SESSION_KEY, data: sess || null });
    }
    syncState.hostStorage = 'ready';
    return true;
  } catch (err) {
    const code = sdkErrCode(err);
    console.warn('[hb-sdk] storage.setStorage failed:', code);
    if (isCloudUnsupportedCode(code)) syncState.hostStorage = 'unsupported';
    syncState.lastError = code;
    return false;
  }
}

async function writeCloudSingleKey(key, valueStr) {
  if (!window.__HB_READY__) return false;
  if (!hbSDK.cloud || !hbSDK.cloud.storage || typeof hbSDK.cloud.storage.setStorage !== 'function') {
    syncState.cloudStatus = 'unsupported';
    return false;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (valueStr == null) {
        await hbSDK.cloud.storage.removeItem(key);
      } else {
        await hbSDK.cloud.storage.setStorage(key, valueStr);
      }
      syncState.cloudStatus = 'ready';
      syncState.lastSyncAt = Date.now();
      syncState.lastError = null;
      return true;
    } catch (err) {
      const code = sdkErrCode(err);
      if (code === 'UNAUTHORIZED') {
        syncState.cloudStatus = 'unauthorized';
        return false;
      }
      if (isCloudUnsupportedCode(code)) {
        syncState.cloudStatus = 'unsupported';
        return false;
      }
      if (code === 'VERSION_CONFLICT' && attempt === 0 && key === STORAGE_PROFILE_KEY) {
        try {
          const remoteStr = await hbSDK.cloud.storage.getStorage(key);
          const remoteObj = parseJsonSafe(remoteStr);
          if (remoteObj && window.__sim && typeof window.__sim.applyExternalSaveSnapshot === 'function') {
            window.__sim.applyExternalSaveSnapshot(remoteObj, null);
          }
          valueStr = buildCompactProfileString();
          continue;
        } catch (e2) {}
      }
      console.warn('[hb-sdk] cloud.storage write failed:', key, code);
      syncState.cloudStatus = 'error';
      syncState.lastError = code;
      return false;
    }
  }
  return false;
}

async function flushHostSaves({ forceAll = false } = {}) {
  if (hostDirtyTimer) { clearTimeout(hostDirtyTimer); hostDirtyTimer = null; }
  if (cloudDirtyTimer) { clearTimeout(cloudDirtyTimer); cloudDirtyTimer = null; }
  const doProfile = forceAll || pendingProfileDirty;
  const doSession = forceAll || pendingSessionDirty || pendingSessionCleared;
  const doSessionClear = pendingSessionCleared;
  pendingProfileDirty = false;
  pendingSessionDirty = false;
  pendingSessionCleared = false;
  if (!doProfile && !doSession) return { hostOk: syncState.hostStorage === 'ready', cloudOk: syncState.cloudStatus === 'ready', cloudStatus: syncState.cloudStatus };

  syncState.syncing = true;
  const hostOk = await writeHostLocalSaves({ writeProfile: doProfile, writeSession: doSession });
  let cloudOk = false;
  if (syncState.cloudStatus !== 'unsupported') {
    let okP = true, okS = true;
    if (doProfile) {
      const prof = buildCompactProfileString();
      if (prof) okP = await writeCloudSingleKey(STORAGE_PROFILE_KEY, prof);
    }
    if (doSession) {
      let sessStr = null;
      if (!doSessionClear) {
        try { sessStr = localStorage.getItem(getSessionLocalKey()); } catch (e) {}
      }
      if (sessStr && sessStr.length < CLOUD_MAX_BYTES) {
        okS = await writeCloudSingleKey(STORAGE_SESSION_KEY, sessStr);
      } else if (doSessionClear) {
        okS = await writeCloudSingleKey(STORAGE_SESSION_KEY, null);
      }
    }
    cloudOk = okP && okS;
  }
  syncState.syncing = false;
  return { hostOk, cloudOk, cloudStatus: syncState.cloudStatus };
}

function scheduleSaveFlush(kind) {
  if (kind === 'session_clear') {
    pendingSessionCleared = true;
    pendingSessionDirty = false;
  } else if (kind === 'session') {
    pendingSessionDirty = true;
    pendingSessionCleared = false;
  } else {
    pendingProfileDirty = true;
  }
  if (hostDirtyTimer) clearTimeout(hostDirtyTimer);
  hostDirtyTimer = setTimeout(() => {
    void writeHostLocalSaves({ writeProfile: pendingProfileDirty, writeSession: pendingSessionDirty || pendingSessionCleared });
  }, 350);
  if (cloudDirtyTimer) clearTimeout(cloudDirtyTimer);
  cloudDirtyTimer = setTimeout(() => {
    void flushHostSaves();
  }, 1200);
}

async function hydrateHostSaves() {
  const gameOk = await gameReadyPromise;
  if (!gameOk) return;
  const applyFn = window.__sim && window.__sim.applyExternalSaveSnapshot;
  if (typeof applyFn !== 'function') return;

  let hostProfile = null, hostSession = null;
  if (hbSDK.storage && typeof hbSDK.storage.getStorage === 'function') {
    try {
      const r1 = await hbSDK.storage.getStorage({ key: STORAGE_PROFILE_KEY });
      const r2 = await hbSDK.storage.getStorage({ key: STORAGE_SESSION_KEY });
      hostProfile = parseJsonSafe(r1 && r1.data);
      hostSession = (r2 && typeof r2.data === 'string') ? r2.data : null;
      syncState.hostStorage = 'ready';
    } catch (err) {
      const code = sdkErrCode(err);
      if (isCloudUnsupportedCode(code)) syncState.hostStorage = 'unsupported';
      console.warn('[hb-sdk] storage.getStorage failed:', code);
    }
  } else {
    syncState.hostStorage = 'unsupported';
  }

  let cloudProfile = null, cloudSession = null;
  let restoredFromCloud = false;
  if (hbSDK.cloud && hbSDK.cloud.storage && typeof hbSDK.cloud.storage.getStorage === 'function') {
    try {
      const c1 = await hbSDK.cloud.storage.getStorage(STORAGE_PROFILE_KEY);
      const c2 = await hbSDK.cloud.storage.getStorage(STORAGE_SESSION_KEY);
      cloudProfile = parseJsonSafe(c1);
      cloudSession = typeof c2 === 'string' && c2 ? c2 : null;
      syncState.cloudStatus = 'ready';
      syncState.lastSyncAt = Date.now();
    } catch (err) {
      const code = sdkErrCode(err);
      if (code === 'UNAUTHORIZED') syncState.cloudStatus = 'unauthorized';
      else if (isCloudUnsupportedCode(code)) syncState.cloudStatus = 'unsupported';
      else syncState.cloudStatus = 'error';
      syncState.lastError = code;
      console.info('[hb-sdk] cloud.storage.getStorage status:', code);
    }
  } else {
    syncState.cloudStatus = 'unsupported';
  }

  const hostApplied = (hostProfile || hostSession) ? applyFn(hostProfile, hostSession) : { changed: false };
  const cloudApplied = (cloudProfile || cloudSession) ? applyFn(cloudProfile, cloudSession) : { changed: false };
  restoredFromCloud = !!cloudApplied.changed;
  syncState.hydrated = true;

  if (restoredFromCloud) {
    showGameToast('已从小黑盒云存档恢复进度（成绩与钱包已合并）', 'good', 3600);
  } else if (hostApplied.changed) {
    showGameToast('已从本机隔离备份恢复存档进度', 'info', 3000);
  }

  if (hasMeaningfulLocalProgress()) {
    await flushHostSaves({ forceAll: true });
  }
}

window.__METRO_HOST_STORAGE__ = {
  isMiniapp: true,
  markDirty: scheduleSaveFlush,
  syncNow: () => flushHostSaves({ forceAll: true }),
  copyText: copyTextHost,
  getStatus: () => ({ ...syncState }),
};

let hostInitialized = false;
async function initHostViewport() {
  if (hostInitialized) return;
  hostInitialized = true;

  /* 深色游戏界面统一采用浅色状态栏/关闭按钮前景 */
  try {
    await hbSDK.viewport.setNavigationBarStyle({ foregroundStyle: 'light' });
  } catch (err) {
    console.warn('[hb-sdk] setNavigationBarStyle skipped:', err && err.code ? err.code : err);
  }

  let osName = 'unknown';
  let runtimeMode = 'unknown';
  let appVersion = null;
  try {
    const env = await hbSDK.environment.getInfo();
    osName = (env && env.operatingSystem && env.operatingSystem.name) || 'unknown';
    runtimeMode = (env && env.runtime && env.runtime.mode) || 'unknown';
    appVersion = (env && env.host && env.host.appVersion) || null;
  } catch (err) {
    console.warn('[hb-sdk] environment.getInfo failed:', err && err.code ? err.code : err);
  }

  displayState.os = osName;
  displayState.runtimeMode = runtimeMode;
  displayState.appVersion = appVersion;
  displayState.isMobileHost = MOBILE_OS.has(osName);

  /* 赞赏码目前仅开放 Android / iOS 客户端（>= 1.3.390）。
     Windows / macOS / OHOS 明确隐藏；osName 未知（如浏览器预览器、旧宿主）时保留入口，
     由首次调用失败后的降级提示说明原因，避免「点了完全没反应」。 */
  const canAppreciate = !NON_APPRECIATION_OS.has(osName)
    && !!(hbSDK.user && typeof hbSDK.user.showAppreciation === 'function');
  setSupportEntriesVisible(canAppreciate);
  console.info('[hb-sdk] appreciation gate:', JSON.stringify({
    os: osName, runtimeMode, appVersion,
    hasMethod: !!(hbSDK.user && typeof hbSDK.user.showAppreciation === 'function'),
    visible: canAppreciate,
  }));

  await refreshWindowInfo();
  void hydrateHostSaves();

  if (displayState.isMobileHost) {
    if (window.__sim && typeof window.__sim.setTouchMode === 'function') {
      window.__sim.setTouchMode(true);
    }
    /* 移动端自动尝试进入原生横屏全屏；不支持或被取消时回落响应式布局 */
    await requestDisplay(true);
  }
}

hbSDK.on('viewport_change', info => {
  applyWindowInfo(info);
});

hbSDK.on('display_change', payload => {
  if (payload && typeof payload === 'object') {
    if (payload.orientation === 'landscape' || payload.orientation === 'portrait') {
      displayState.orientation = payload.orientation;
      displayState.confirmed = true;
    }
    if (typeof payload.fullscreen === 'boolean') {
      displayState.fullscreen = payload.fullscreen;
    }
  }
  void refreshWindowInfo();
  window.dispatchEvent(new CustomEvent('metro:displaychange', { detail: { ...displayState } }));
});

hbSDK.on('hide', () => {
  void flushHostSaves({ forceAll: true });
  if (window.__sim && window.__sim.G && window.__sim.G.mode === 'driving') {
    if (typeof window.__sim.togglePause === 'function') window.__sim.togglePause(true);
    if (window.__sim.audio && typeof window.__sim.audio.pausePA === 'function') {
      window.__sim.audio.pausePA(true);
    }
  }
});

hbSDK.on('show', () => {
  void refreshWindowInfo();
  if (syncState.hydrated && syncState.cloudStatus === 'unauthorized') {
    void hydrateHostSaves();
  }
  if (window.__sim && window.__sim.audio) {
    if (window.__sim.G && !window.__sim.G.paused && typeof window.__sim.audio.pausePA === 'function') {
      window.__sim.audio.pausePA(false);
    }
    if (typeof window.__sim.audio.unlockPA === 'function') {
      window.__sim.audio.unlockPA();
    }
  }
});

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void flushHostSaves({ forceAll: true });
    }
  });
}

const HANDSHAKE_WAIT_MS = 2500;
let gameBootStarted = false;
let handshakeGateTimer = null;

function setBootSplashStatus(text) {
  const sub = typeof document !== 'undefined' ? document.querySelector('#bootSplash .bs-sub') : null;
  if (sub && text) sub.textContent = text;
}

function renderBundleLoadError(err) {
  if (typeof document === 'undefined') return;
  const splash = document.getElementById('bootSplash');
  if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:#05080a;color:#dbe6ed;font:13px/1.9 system-ui;padding:48px;z-index:999';
  const title = document.createElement('b');
  title.style.fontSize = '16px';
  title.textContent = '模拟引擎加载失败';
  const msg = document.createElement('div');
  msg.style.marginTop = '10px';
  msg.textContent = String(err && err.message ? err.message : err);
  const tip = document.createElement('div');
  tip.style.cssText = 'margin-top:12px;color:#8fa2ae';
  tip.textContent = '网络波动或运行分片未完整加载，请点击重新加载重试。';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '重新加载';
  btn.style.cssText = 'margin-top:18px;padding:9px 18px;border:0;border-radius:8px;background:#8CC63F;color:#0a1206;font:700 13px system-ui;cursor:pointer';
  btn.addEventListener('click', () => {
    if (window.__HB_READY__ && hbSDK.navigation && typeof hbSDK.navigation.reload === 'function') {
      void hbSDK.navigation.reload().catch(() => {
        if (typeof location !== 'undefined' && location.reload) location.reload();
      });
      return;
    }
    if (typeof location !== 'undefined' && location.reload) location.reload();
  });
  el.append(title, msg, tip, btn);
  document.body.appendChild(el);
}

function triggerGameBoot() {
  if (gameBootStarted) return;
  gameBootStarted = true;
  setBootSplashStatus('正在加载模拟引擎…');
  setTimeout(() => {
    import('./parts.bundle.js')
      .then(() => {
        resolveGameReady(true);
        setSupportEntriesVisible(appreciationAvailable);
        if (displayState.isMobileHost && window.__sim && typeof window.__sim.setTouchMode === 'function') {
          window.__sim.setTouchMode(true);
        }
      })
      .catch(err => {
        console.error('[miniapp] parts.bundle.js load failed:', err);
        resolveGameReady(false);
        renderBundleLoadError(err);
      });
  }, 0);
}

function handleHandshakeState(s) {
  console.log('[hb-sdk] handshake', s && s.status);
  if (s && s.status === 'ready') {
    window.__HB_READY__ = true;
    if (handshakeGateTimer) { clearTimeout(handshakeGateTimer); handshakeGateTimer = null; }
    void initHostViewport();
    triggerGameBoot();
  } else if (s && s.status === 'failed') {
    if (handshakeGateTimer) { clearTimeout(handshakeGateTimer); handshakeGateTimer = null; }
    triggerGameBoot();
  }
}

window.__HB_SDK__ = hbSDK;
setBootSplashStatus('正在连接运行环境…');
hbSDK.onHandshakeStateChange(handleHandshakeState);
if (hbSDK.getHandshakeState().status === 'connecting') {
  handshakeGateTimer = setTimeout(() => {
    handshakeGateTimer = null;
    triggerGameBoot();
  }, HANDSHAKE_WAIT_MS);
}
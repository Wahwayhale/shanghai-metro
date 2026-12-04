/* Local graphics-startup receipt only: never part of career, wallet or cloud saves. */
const STARTUP_RECOVERY_KEY = 'sm_startup_recovery_v1';
function detectIOSRuntime(env = {}) {
  return env.os === 'ios' || /iPhone|iPad|iPod/i.test(env.userAgent || '')
    || (/Mac/i.test(env.platform || '') && Number(env.maxTouchPoints) > 1);
}
function createStartupRecovery(storage, options = {}) {
  const ios = !!options.ios;
  let prior = null;
  try { prior = ios && storage ? JSON.parse(storage.getItem(STARTUP_RECOVERY_KEY) || 'null') : null; } catch (_) {}
  if (!prior || prior.version !== 1 || typeof prior.pending !== 'boolean' || typeof prior.compatibility !== 'boolean') prior = null;
  let compatibility = ios && !!(prior && (prior.pending || prior.compatibility));
  let pending = false, frames = 0, firstFrame = null;
  let attempts = prior && Number.isInteger(prior.attempts) && prior.attempts >= 0 ? Math.min(prior.attempts, 1000) : 0;
  let routeId = '', phase = prior && prior.pending ? 'interrupted' : 'idle';
  const persist = () => {
    try { if (ios && storage) storage.setItem(STARTUP_RECOVERY_KEY, JSON.stringify({ version: 1, pending, compatibility, attempts, routeId, phase })); } catch (_) {}
  };
  return {
    get ios() { return ios; },
    get compatibility() { return compatibility; },
    begin(id) { pending = true; frames = 0; firstFrame = null; attempts = Math.min(1000, attempts + 1); routeId = String(id || '').slice(0, 80); phase = 'building'; persist(); },
    failed() { pending = false; compatibility = ios; phase = 'failed'; persist(); },
    rendered(now) {
      if (!pending || !Number.isFinite(now)) return false;
      if (firstFrame === null) firstFrame = now;
      frames++;
      if (frames < 3 || now - firstFrame < 3000) return false;
      pending = false; phase = 'ready'; persist(); return true;
    },
    snapshot() { return { ios, compatibility, pending, attempts, routeId, phase }; }
  };
}
function releaseWebGLProbe(context) {
  try {
    const extension = context && context.getExtension('WEBGL_lose_context');
    if (extension && typeof extension.loseContext === 'function') { extension.loseContext(); return true; }
  } catch (_) {}
  return false;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { STARTUP_RECOVERY_KEY, detectIOSRuntime, createStartupRecovery, releaseWebGLProbe };

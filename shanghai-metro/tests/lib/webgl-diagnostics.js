'use strict';

// Keep this browser function self-contained: Puppeteer serializes it before navigation.
function installWebglDiagnostics(options = {}) {
  const root = window;
  if (root.__metroGlDiagnostics) return;
  const trace = options.trace === true;
  const MAX_ERRORS = 200, MAX_CHECKPOINTS = 100, MAX_READS = 16;
  const contexts = [], known = new WeakMap(), errors = [], checkpoints = [], retirements = [];
  let stage = 'boot', errorCount = 0, callCount = 0;
  const text = (value, limit = 240) => String(value).slice(0, limit);
  function argument(value) {
    if (value == null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
    if (typeof value === 'string') return text(value);
    try {
      const result = { type: text(value.constructor && value.constructor.name || typeof value, 64) };
      if (typeof value.length === 'number') result.length = value.length;
      if (typeof value.byteLength === 'number') result.byteLength = value.byteLength;
      if (typeof value.width === 'number') result.width = value.width;
      if (typeof value.height === 'number') result.height = value.height;
      return result;
    } catch (_) { return { type: 'uninspectable' }; }
  }
  function record(context, code, method, args, reason) {
    errorCount++;
    if (context) context.unexpectedCodes.add(code);
    if (errors.length >= MAX_ERRORS) return;
    errors.push({
      contextId: context ? context.id : null, code, stage, method,
      args: Array.from(args || []).slice(0, 8).map(argument),
      stack: text(new Error().stack || '', 3000),
      ...(reason ? { reason: text(reason) } : {})
    });
  }
  // Native flags are counted once here; replaying a flag never creates another event.
  function drain(context, method, args, receive) {
    for (let i = 0; i < MAX_READS; i++) {
      let code;
      try { code = Reflect.apply(context.rawGetError, context.gl, []); }
      catch (error) { record(context, null, method, args, 'getError failed: ' + error); return false; }
      if (code === 0) return false;
      if (typeof code !== 'number' || !Number.isFinite(code)) {
        record(context, null, method, args, 'getError returned a nonnumeric value'); return false;
      }
      // Only an explicitly retired probe owns this expected loss flag.
      // Earlier losses and every other native error remain cumulative failures.
      if (!(context.retired && code === 37442)) record(context, code, method, args);
      receive(code);
    }
    return true; // Do not perform a seventeenth read and accidentally discard its error.
  }
  function capture(context, method, args) {
    drain(context, method, args, code => context.pending.add(code));
  }
  function wrapFunctions(context, target, prefix, extension = false) {
    if (context.wrapped.has(target)) return;
    context.wrapped.add(target);
    const names = new Set();
    for (let proto = target; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, name);
        if (name !== 'constructor' && descriptor && typeof descriptor.value === 'function') names.add(name);
      }
    }
    for (const name of names) {
      const original = target[name], method = prefix + name;
      let wrapped;
      if (extension && name === 'loseContext' && context.probe) {
        wrapped = function (...args) {
          if (this !== target) return Reflect.apply(original, this, args);
          callCount++;
          // Preserve every error that existed before an owned probe is explicitly retired.
          capture(context, method + ':before-retire', args);
          try {
            const result = Reflect.apply(original, this, args);
            context.retired = true;
            retirements.push({ contextId: context.id, role: 'capability-probe', stage, method });
            return result;
          } catch (error) { capture(context, method, args); throw error; }
        };
      } else if (!extension && name === 'getError') {
        wrapped = function (...args) {
          if (this !== target) return Reflect.apply(original, this, args);
          callCount++;
          capture(context, 'getError', args);
          const next = context.pending.values().next();
          if (next.done) return 0;
          context.pending.delete(next.value); return next.value;
        };
      } else {
        wrapped = function (...args) {
          if (this !== target) return Reflect.apply(original, this, args);
          callCount++;
          try {
            const result = Reflect.apply(original, this, args);
            if (!extension && name === 'getExtension' && result && typeof result === 'object') {
              wrapFunctions(context, result, text(args[0], 80) + '.', true);
            }
            return result;
          } finally { capture(context, method, args); }
        };
      }
      try {
        const descriptor = Object.getOwnPropertyDescriptor(target, name);
        Object.defineProperty(target, name, { configurable: true, enumerable: descriptor ? descriptor.enumerable : false, writable: true, value: wrapped });
      } catch (error) { record(context, null, method, [], 'Cannot trace method: ' + error); }
    }
  }
  function register(gl, kind, canvas) {
    if (!gl || typeof gl.getError !== 'function' || known.has(gl)) return;
    const probe = canvas?.dataset?.metroGlRole === 'capability-probe' && canvas.id !== 'scene';
    const context = { id: contexts.length + 1, gl, rawGetError: gl.getError, pending: new Set(), wrapped: new WeakSet(), unexpectedCodes: new Set(), probe, retired: false };
    known.set(gl, context); contexts.push(context);
    if (trace) {
      capture(context, 'getContext', [kind]);
      wrapFunctions(context, gl, '');
    } else if (probe) {
      // Default mode remains checkpoint-only for live rendering. The sole extra
      // checkpoint is before an explicitly released, tagged capability probe.
      const getExtension = gl.getExtension;
      gl.getExtension = function (...args) {
        if (this !== gl) return Reflect.apply(getExtension, this, args);
        const result = Reflect.apply(getExtension, this, args);
        if (args[0] === 'WEBGL_lose_context' && result) wrapFunctions(context, result, 'WEBGL_lose_context.', true);
        return result;
      };
    }
  }
  root.__metroGlDiagnostics = {
    setStage(label) { stage = text(label, 160); },
    // The label describes this sample; only setStage changes the active stage.
    checkpoint(label) {
      const codes = []; let limitReached = false;
      for (const context of contexts) {
        const current = new Set(context.pending); context.pending.clear();
        limitReached = drain(context, 'checkpoint', [label], code => current.add(code)) || limitReached;
        codes.push(...Array.from(current).filter(code => !(context.retired && code === 37442 && !context.unexpectedCodes.has(code))));
      }
      if (checkpoints.length >= MAX_CHECKPOINTS) checkpoints.shift();
      checkpoints.push({ label: text(label, 160), stage, codes: codes.slice(0, 64), codeCount: codes.length, limitReached });
      return codes;
    },
    snapshot() {
      return JSON.parse(JSON.stringify({ trace, stage, errorCount, errors, checkpoints, contextCount: contexts.length, activeContextCount: contexts.filter(context => !context.retired).length, retirements, callCount }));
    }
  };
  const prototype = root.HTMLCanvasElement && root.HTMLCanvasElement.prototype;
  if (!prototype || typeof prototype.getContext !== 'function') {
    record(null, null, 'getContext', [], 'HTMLCanvasElement.getContext unavailable'); return;
  }
  const getContext = prototype.getContext;
  prototype.getContext = function (...args) {
    const result = Reflect.apply(getContext, this, args);
    if (['webgl', 'experimental-webgl', 'webgl2'].includes(args[0])) register(result, args[0], this);
    return result;
  };
}

function isWebglFailureMessage(text) {
  return /GL_INVALID_|INVALID_OPERATION|INVALID_ENUM|INVALID_VALUE|INVALID_FRAMEBUFFER_OPERATION|CONTEXT_LOST_WEBGL|OUT_OF_MEMORY|GL128[0-9]/.test(String(text));
}

async function attachGlDiagnostics(page, { trace = false } = {}) {
  const messages = [], driverErrors = [];
  let driverErrorCount = 0;
  const onConsole = message => {
    const type = message.type();
    if (type !== 'warn' && type !== 'warning' && type !== 'error') return;
    let location = {};
    try { location = message.location() || {}; } catch (_) {}
    if (messages.length >= 100) messages.shift();
    const entry = { type, text: String(message.text()).slice(0, 2000), location: {
      url: String(location.url || '').slice(0, 1000),
      lineNumber: Number.isFinite(location.lineNumber) ? location.lineNumber : null,
      columnNumber: Number.isFinite(location.columnNumber) ? location.columnNumber : null
    } };
    messages.push(entry);
    if (isWebglFailureMessage(entry.text)) {
      driverErrorCount++;
      if (driverErrors.length < 100) driverErrors.push(entry);
    }
  };
  page.on('console', onConsole);
  try { await page.evaluateOnNewDocument(installWebglDiagnostics, { trace }); }
  catch (error) { if (typeof page.off === 'function') page.off('console', onConsole); throw error; }
  return { snapshot: async () => {
    const browserSnapshot = await page.evaluate(() => {
      if (!window.__metroGlDiagnostics) throw new Error('WebGL diagnostics were not installed before navigation');
      return window.__metroGlDiagnostics.snapshot();
    });
    const copy = message => ({ ...message, location: { ...message.location } });
    return { ...browserSnapshot, hasErrors: browserSnapshot.errorCount > 0 || driverErrorCount > 0, driverErrorCount, driverErrors: driverErrors.map(copy), messages: messages.map(copy) };
  } };
}

module.exports = { installWebglDiagnostics, attachGlDiagnostics, isWebglFailureMessage };

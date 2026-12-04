'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../parts/70_core.js'), 'utf8');
const start = source.indexOf('function nativeAntialiasFor(');
assert(start >= 0, 'Native antialias capability policy must exist');
const context = vm.createContext({});
vm.runInContext(source.slice(start, source.indexOf('function initRenderer(', start)), context);
const policy = context.nativeAntialiasFor;
const gl = backend => ({ getExtension: name => { assert.equal(name, 'WEBGL_debug_renderer_info'); return { UNMASKED_RENDERER_WEBGL: 37446 }; }, getParameter: key => { assert.equal(key, 37446); return backend; } });
let pass = 0;
for (const backend of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM)', 'softpipe', 'Software Rasterizer', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)']) {
  assert.equal(policy(true, gl(backend)), false, backend + ' must avoid the default MSAA resolve path'); pass++;
}
for (const backend of ['ANGLE (Qualcomm, Adreno 740)', 'ANGLE (ARM, Mali-G715)', 'Apple GPU', 'ANGLE (AMD, Radeon 780M)', 'ANGLE (NVIDIA, RTX)', 'WebKit WebGL']) {
  assert.equal(policy(true, gl(backend)), true, backend + ' must preserve native mobile antialiasing'); pass++;
}
assert.equal(policy(true, null), true); pass++;
assert.equal(policy(true, { getExtension: () => null }), true); pass++;
assert.equal(policy(true, { getExtension: () => { throw new Error('unavailable'); } }), true); pass++;
assert.equal(policy(false, { getExtension: () => { throw new Error('desktop must not query'); } }), false); pass++;
const boot = fs.readFileSync(path.resolve(__dirname, '../../parts/80_ui.js'), 'utf8');
assert(boot.includes('initRenderer(capabilityContext)')); pass++;
console.log(JSON.stringify({ pass, fail: 0 }));

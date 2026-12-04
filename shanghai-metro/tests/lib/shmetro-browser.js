'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const puppeteer = require('puppeteer-core');
const T = require('../testenv');

function sha256File(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function hashTree(root) {
  const files = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p); else if (ent.isFile()) files.push(p);
    }
  }
  if (fs.existsSync(root)) walk(root);
  files.sort((a,b)=>a.localeCompare(b));
  const aggregate = crypto.createHash('sha256'); let bytes = 0;
  const entries = files.map(file => {
    const data = fs.readFileSync(file); const rel = path.relative(root, file).replace(/\\/g, '/');
    bytes += data.length; aggregate.update(rel + '\0'); aggregate.update(data);
    return { path: rel, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  });
  return { root, files: entries, fileCount: entries.length, bytes, sha256: aggregate.digest('hex') };
}
function artifactBaseline() {
  const miniRoot = path.resolve(T.ROOT, 'miniapp', 'dist');
  const html = fs.readFileSync(T.HTML);
  return {
    ordinaryHtml: { path: T.HTML, bytes: html.length, sha256: crypto.createHash('sha256').update(html).digest('hex') },
    miniappDist: hashTree(miniRoot),
  };
}
function percentile(values, p) {
  const a = values.filter(Number.isFinite).slice().sort((x,y)=>x-y);
  if (!a.length) return null;
  const index = Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1));
  return a[index];
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function launch(viewport) {
  const browser = await puppeteer.launch({
    executablePath: T.CHROME,
    headless: 'new',
    args: T.launchArgs(['--enable-precise-memory-info']),
    protocolTimeout: 240000,
    defaultViewport: { width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.dpr || 1, isMobile: !!viewport.isMobile, hasTouch: !!viewport.hasTouch }
  });
  return browser;
}
async function waitForRuntime(page, timeout = 120000) {
  await page.waitForFunction(() => window.__sim && window.__sim.renderer, { timeout });
  await page.evaluate(() => {
    const diagnostics = window.__metroGlDiagnostics, renderer = window.__sim.renderer;
    if (!diagnostics) return;
    diagnostics.setStage('menu'); diagnostics.checkpoint('runtime-ready');
    if (renderer.__metroGlObserved) return;
    renderer.__metroGlObserved = true;
    const render = renderer.render;
    renderer.render = function(...args) {
      const stage = diagnostics.snapshot().stage, inP1 = stage.startsWith('p1:');
      // Explicit P1 cameras have their own checks; retain and identify original-camera rAF interleaving.
      if (inP1 && args[1] !== window.__sim.camera) return render.apply(this, args);
      if (inP1) diagnostics.setStage(stage + ':original-scene');
      diagnostics.checkpoint('render:before');
      try { return render.apply(this, args); } finally {
        diagnostics.checkpoint('render:after');
        if (inP1) diagnostics.setStage(stage);
      }
    };
  });
}
async function configure(page, { seed = 161602, quality = 'low' } = {}) {
  await page.evaluate(({ seed, quality }) => {
    const S = window.__sim, G = S.G;
    G.singleSeed = seed; G.autoQuality = false; G.autoDRS = false; G.quality = quality;
    G.tod = 'day'; G.weather = 'clear'; G.playMode = 'single'; G.dutyLocked = false;
    G.mode = 'loading'; G.paused = true;
  }, { seed, quality });
}
async function loadRoute(page, id, { seed = 161602, quality = 'low', variant = 'std', reverse = false } = {}) {
  return page.evaluate(async ({ id, seed, quality, variant, reverse }) => {
    const S = window.__sim, G = S.G;
    const diagnostics = window.__metroGlDiagnostics;
    if (diagnostics) { diagnostics.setStage('route:' + id + ':build'); diagnostics.checkpoint('build:before'); }
    const idx = (S.routes || []).findIndex(r => r.id === id);
    if (idx < 0) throw new Error('Missing route: ' + id);
    G.singleSeed = seed; G.autoQuality = false; G.autoDRS = false; G.quality = quality;
    G.tod = 'day'; G.weather = 'clear'; G.playMode = 'single'; G.dutyLocked = false;
    G.mode = 'loading'; G.paused = true;
    const started = performance.now();
    await S.buildService(idx, reverse, { variantId: variant });
    const buildMs = performance.now() - started;
    if (diagnostics) { diagnostics.checkpoint('build:after'); diagnostics.setStage('route:' + id + ':frames'); }
    if (typeof S.beginDriving === 'function') S.beginDriving();
    if (G.onboardOpen && typeof S.onboardFinish === 'function') S.onboardFinish();
    G.paused = true;
    if (typeof S.snapTrain === 'function') S.snapTrain();
    if (typeof S.snapCam === 'function') S.snapCam();
    return {
      buildMs,
      mode: G.mode,
      route: S.routeDef ? { id, title: S.routeDef.title, loop: !!S.routeDef.loop } : { id },
      line: S.line ? { name: S.line.name, id: S.line.id } : null,
      stations: S.path && S.path.stations ? S.path.stations.length : null,
      sceneChildren: S.scene && S.scene.children ? S.scene.children.length : null,
      stationObjects: Array.isArray(S.stationObjs) ? S.stationObjs.filter(Boolean).length : null
    };
  }, { id, seed, quality, variant, reverse });
}
async function sampleMetrics(page, { durationMs = 1800 } = {}) {
  const sample = await page.evaluate(async duration => {
    const S = window.__sim, renderer = S && S.renderer;
    const percentile = (values, p) => { const a = values.filter(Number.isFinite).slice().sort((x,y)=>x-y); if (!a.length) return null; return a[Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1))]; };
    const info = renderer && renderer.info;
    if (info && typeof info.reset === 'function') info.reset();
    const frames = [];
    const started = performance.now(); let previous = started;
    await new Promise(resolve => {
      const tick = now => {
        frames.push(now - previous); previous = now;
        if (now - started >= duration) resolve(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const memory = performance.memory ? {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
      jsHeapSizeLimit: performance.memory.jsHeapSizeLimit
    } : null;
    return {
      frameSamples: frames.length,
      frameTimeMs: { p50: percentile(frames, 50), p95: percentile(frames, 95), max: frames.length ? Math.max(...frames) : null },
      renderer: info ? {
        calls: info.render ? info.render.calls : null,
        triangles: info.render ? info.render.triangles : null,
        points: info.render ? info.render.points : null,
        lines: info.render ? info.render.lines : null,
        memory: info.memory ? { geometries: info.memory.geometries, textures: info.memory.textures } : null,
        programs: info.programs ? info.programs.length : null
      } : null,
      jsHeap: memory,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      webgl: renderer && renderer.getContext ? { renderer: renderer.getContext().getParameter(renderer.getContext().RENDERER), vendor: renderer.getContext().getParameter(renderer.getContext().VENDOR) } : null
    };
  }, durationMs);
  return sample;
}
// Browser-evaluated functions below must not close over Node variables.
async function runShmetroApiChecks(page, { requireApi = true, maxAssets = 6, screenshotPath = null, isolateRender = false } = {}) {
  const result = await page.evaluate(async ({ requireApi, isolateRender }) => {
    const S = window.__sim, worldApi = S && S.shmetro;
    if (!worldApi) return { available:false, passed:!requireApi, failures:['window.__sim.shmetro missing'] };
    if (typeof worldApi.createLibrary !== 'function') return { available:true, passed:false, failures:['Isolated SHMETRO library factory missing'] };
    // P2 stations own live assemblies in the world library. Exercise the full P1
    // cold/warm/release contract independently without dismantling those stations.
    const api = { ...worldApi, ...worldApi.createLibrary(), data:worldApi.data };
    const checks=[], failures=[], captures=[], visualEvidence=[], rounds=[];
    const expect=(ok,message,detail) => { checks.push({passed:!!ok,message,detail}); if(!ok) failures.push({message,detail}); };
    const statusShape=s=>!!s && Array.isArray(s.decodedAssetIds) && !!s.cache && ['geometries','materials','textures'].every(k=>Number.isInteger(s.cache[k])&&s.cache[k]>=0) && ['activeGroups','decodeCount','instances','dynamicFaces','pendingTextures'].every(k=>Number.isInteger(s[k])&&s[k]>=0) && Array.isArray(s.errors);
    const status=()=>{ const s=api.getStatus(); if(!statusShape(s)) throw new Error('Invalid getStatus schema: '+JSON.stringify(s)); return s; };
    const settle=async()=>{ const start=performance.now(); let s=status(); while(s.pendingTextures && performance.now()-start<30000){ await new Promise(r=>setTimeout(r,25)); s=status(); } expect(s.pendingTextures===0&&s.errors.length===0,'Texture decoding must finish without errors',s); return s; };
    const meshList=group=>{ const list=[]; group.traverse(o=>{if(o.isMesh)list.push(o);}); return list; };
    const cacheKey=s=>[s.cache.geometries,s.cache.materials,s.cache.textures,s.activeGroups,s.instances,s.dynamicFaces,s.pendingTextures].join(':');
    const diagnostics=window.__metroGlDiagnostics;
    const glErrors=label=>{
      if(diagnostics)return diagnostics.checkpoint(label);
      const gl=S.renderer.getContext(),errors=[];
      for(let i=0;i<16;i++){const error=gl.getError();if(error===gl.NO_ERROR)break;errors.push(error);}
      return errors;
    };
    if(diagnostics)diagnostics.setStage('p1:entry');
    const priorErrors=glErrors('before-p1');
    expect(priorErrors.length===0&&(!diagnostics||diagnostics.snapshot().errorCount===0),'Startup and original scene must be GL error free before P1',{errors:priorErrors,diagnostics:diagnostics&&diagnostics.snapshot()});
    const png=id=>{
      const gl=S.renderer.getContext(), w=gl.drawingBufferWidth,h=gl.drawingBufferHeight, pixels=new Uint8Array(w*h*4);
      const beforeRead=glErrors(id+':before-readPixels');
      expect(beforeRead.length===0,'No pending GL error before readPixels',{id,errors:beforeRead});
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels); const errors=glErrors(id+':after-readPixels');
      expect(errors.length===0,'Immediate readPixels must succeed',{id,error:errors[0]||0,errors,w,h});
      const cv=document.createElement('canvas');cv.width=w;cv.height=h;const ctx=cv.getContext('2d'),image=ctx.createImageData(w,h);
      for(let y=0;y<h;y++)image.data.set(pixels.subarray((h-y-1)*w*4,(h-y)*w*4),y*w*4);
      ctx.putImageData(image,0,0);return cv.toDataURL().split(',')[1];
    };
    const Group=S.train.group.constructor;
    const fallback=()=>new Group();
    const required=['assemble','release','clearCache','getStatus','sharedResources','setDynamicFace','resolveStationAssets'];
    expect(required.every(k=>typeof api[k]==='function'),'Every public P1 method must exist',required.filter(k=>typeof api[k]!=='function'));
    if(!required.every(k=>typeof api[k]==='function'))return{available:true,passed:false,checks,failures};
    const data=api.data;
    expect(data&&data.schema===1&&data.units==='metres'&&data.axis==='Y_UP','Source data coordinate/schema contract',data&&{schema:data.schema,units:data.units,axis:data.axis});
    const assets=data&&data.assets||{},materials=data&&data.materials||{},textures=data&&data.textures||{};
    const ids=['sign_exit','tvm_line1','ticket_barrier_closed','security_machine','psd_glass_railmap','security_pole_bbmodel'];
    const eligible=Object.keys(assets).filter(id=>assets[id].status!=='excluded'&&Array.isArray(assets[id].batches)&&assets[id].batches.length);
    expect(ids.every(id=>eligible.includes(id)),'All six converter representatives must be eligible',{expected:ids,eligible});
    for(const id of ids){
      const a=assets[id];if(!a)continue;
      expect(a.bounds&&['min','max'].every(k=>Array.isArray(a.bounds[k])&&a.bounds[k].length===3&&a.bounds[k].every(Number.isFinite)),'Finite XYZ bounds arrays',id);
      expect(Number.isInteger(a.triangles)&&a.triangles>0,'Positive triangle count',id);
      for(const [i,b]of(a.batches||[]).entries()){
        const position=b.positions,normal=b.normals,uv=b.uvs;
        const finite=v=>Array.isArray(v)&&v.every(Number.isFinite);
        expect(finite(position)&&position.length>0&&position.length%3===0&&finite(normal)&&normal.length===position.length&&finite(uv)&&uv.length*3===position.length*2,'Aligned finite positions/normals/UVs',{id,batch:i});
        expect(!!materials[b.material],'Batch material must resolve',{id,batch:i,material:b.material});
        const mat=materials[b.material];if(mat&&mat.texture)expect(!!textures[mat.texture]&&/^data:image\/(png|jpeg|webp);base64,/.test(textures[mat.texture].dataUri),'Texture must be inline and resolved',{id,texture:mat.texture});
        if(b.indices)expect(Array.isArray(b.indices)&&b.indices.length%3===0&&b.indices.every(n=>Number.isInteger(n)&&n>=0&&n<position.length/3),'Indices must address real vertices',{id,batch:i});
      }
    }
    const coverage=data.coverage||{};
    expect(Object.keys(coverage).length>0,'Converter coverage must be present',Object.keys(coverage));
    const statusBefore=status();
    expect(statusBefore.activeGroups===0,'New isolated P1 library must have no assemblies',statusBefore);
    expect(statusBefore.decodedAssetIds.length===0&&cacheKey(statusBefore)==='0:0:0:0:0:0:0','Independent library must remain undecoded before first use',statusBefore);
    // The staging renders use the actual game scene, original imported materials and a cloned camera.
    // Original children, background and fog are restored even when a representative fails.
    const scene=S.scene,originalChildren=scene.children.map(o=>({object:o,visible:o.visible})),originalBackground=scene.background,originalFog=scene.fog,originalMode=S.G.mode;
    const lights=[];scene.traverse(o=>{if(o.isHemisphereLight||o.isAmbientLight||o.isDirectionalLight){const c=o.clone(false);c.visible=true;c.intensity=Math.max(1,o.intensity||0);c.castShadow=false;lights.push(c);}});
    const Vec=S.camera.position.constructor;
    let staged=null;
    try{
      // Keep the historical async rAF timing by default. Isolation is an explicit diagnostic control only.
      if(isolateRender)S.G.mode='loading';
      originalChildren.forEach(item=>{item.object.visible=false;});scene.background=null;scene.fog=null;lights.forEach(l=>scene.add(l));
      expect(lights.length>0,'Staged imported resources must use real scene lighting',{lights:lights.length});
      for(const id of ids){
        if(!eligible.includes(id))continue;
        try{
          if(diagnostics)diagnostics.setStage('p1:'+id);
          const beforeAssembly=glErrors(id+':before-assembly');
          expect(beforeAssembly.length===0,'No pending GL error before representative assembly',{id,errors:beforeAssembly});
          const before=status();staged=api.assemble(id,[{}],{enabled:true,fallback});scene.add(staged);
          const settled=await settle();const meta=staged.userData.shmetro;
          expect(meta.status==='assembled','Enabled representative must be assembled',{id,meta});
          expect(settled.decodedAssetIds.includes(id)&&settled.decodeCount===before.decodeCount+1,'First representative use must decode exactly once',{id,before,after:settled});
          let renders=0;const meshes=meshList(staged);meshes.forEach(o=>{const old=o.onBeforeRender;o.onBeforeRender=function(...args){renders++;if(old)old.apply(this,args);};});
          const a=assets[id],center=new Vec(...a.bounds.min).add(new Vec(...a.bounds.max)).multiplyScalar(.5),size=new Vec(...a.bounds.max).sub(new Vec(...a.bounds.min));
          const span=Math.max(size.x,size.y,size.z,.1),camera=S.camera.clone();camera.fov=42;camera.near=.005;camera.far=Math.max(100,span*30);
          camera.position.copy(center).add(new Vec(span*1.2,span*.7,span*1.9));camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          lights.filter(l=>l.isDirectionalLight).forEach(l=>{l.position.copy(center).add(new Vec(span*2,span*4,span*3));});
          const beforeRender=glErrors(id+':before-render');
          expect(beforeRender.length===0,'Representative decoding must not leave a GL error',{id,errors:beforeRender});
          const errorCount=diagnostics?diagnostics.snapshot().errorCount:0;
          scene.updateMatrixWorld(true);S.renderer.setRenderTarget(null);S.renderer.render(scene,camera);
          const errors=glErrors(id+':after-render'),error=errors[0]||0;
          expect(errors.length===0&&(!diagnostics||diagnostics.snapshot().errorCount===errorCount),'Imported representative GPU commands must have no GL error',{id,error,errors});
          expect(renders>0&&meshes.length===a.batches.length,'Imported meshes must reach onBeforeRender in the actual scene',{id,renders,meshCount:meshes.length,batches:a.batches.length});
          captures.push({id,png:png(id)});visualEvidence.push({id,status:meta.status,onBeforeRender:renders,batches:meshes.length,triangles:a.triangles,glError:error,cache:settled.cache});
          const second=api.assemble(id,[{x:0},{x:2}],{enabled:true,fallback});
          try{
            const repeated=status(),secondMeshes=meshList(second);
            expect(second.userData.shmetro.status==='assembled','Repeated representative must stay assembled',id);
            expect(secondMeshes.length===meshes.length&&meshes.every((o,i)=>o.geometry===secondMeshes[i].geometry&&o.material===secondMeshes[i].material),'Repeated assemblies must share every geometry and material',id);
            expect(secondMeshes.every(o=>o.isInstancedMesh&&o.count===2),'Placements must use two shared instances per material batch',id);
            expect(repeated.decodeCount===settled.decodeCount&&JSON.stringify(repeated.cache)===JSON.stringify(settled.cache),'Repeated instances must not decode or allocate shared assets',id);
            const blocked=api.clearCache();expect(blocked.cleared===false&&blocked.reason==='active-assemblies','clearCache must reject active assemblies',blocked);
          }finally{api.release(second);}
        }catch(e){failures.push({message:'representative failed',id,error:e.stack||String(e)});}
        finally{if(staged){api.release(staged);staged=null;}}
      }
    }finally{
      try { if(staged)api.release(staged); } finally {
        if(staged)scene.remove(staged);
        lights.forEach(l=>scene.remove(l));scene.background=originalBackground;scene.fog=originalFog;
        originalChildren.forEach(item=>{item.object.visible=item.visible;});S.G.mode=originalMode;
      }
    }
    // All six resources stay cached throughout the ten rounds; only per-group resources are released.
    if(diagnostics)diagnostics.setStage('p1:lifecycle');
    let warm=status();
    for(let i=0;i<10;i++){
      const groups=[];
      try{
        for(const id of ids)if(eligible.includes(id))groups.push(api.assemble(id,[{}, {x:2}],{enabled:true,fallback}));
        const loaded=await settle();expect(groups.every(g=>g.userData.shmetro.status==='assembled'),'All ten-round groups must assemble',i+1);
        expect(loaded.decodeCount===warm.decodeCount&&JSON.stringify(loaded.cache)===JSON.stringify(warm.cache),'Warm ten-round cycles must preserve cache/decode count',{iteration:i+1,loaded,warm});
        // A dynamic face is private to one group and must dispose once on release.
        if(groups.length){const canvas=document.createElement('canvas');canvas.width=64;canvas.height=16;canvas.getContext('2d').fillRect(0,0,64,16);const face=api.setDynamicFace(groups[0],'qa-label',canvas,{contentKey:'stable'});let disposed=0;
          [face.geometry,face.material,face.material.map].forEach(r=>r.addEventListener('dispose',()=>disposed++));
          expect(api.setDynamicFace(groups[0],'qa-label',canvas,{contentKey:'stable'})===face,'Unchanged dynamic face must reuse its mesh',i+1);
          api.release(groups[0]);api.release(groups[0]);expect(disposed===3,'Private face geometry/material/texture must dispose exactly once',{iteration:i+1,disposed});}
      }catch(e){failures.push({message:'ten-round lifecycle failed',iteration:i+1,error:e.stack||String(e)});}
      finally{groups.forEach(g=>{api.release(g);api.release(g);});}
      const after=status();expect(after.activeGroups===0&&after.instances===0&&after.dynamicFaces===0&&after.pendingTextures===0&&after.errors.length===0,'Released groups must leave no activity',after);rounds.push({iteration:i+1,status:after});
    }
    expect(rounds.length===10&&rounds.every(r=>cacheKey(r.status)===cacheKey(rounds[0].status)),'Ten released rounds must retain an unchanged nonempty cache',rounds.map(r=>cacheKey(r.status)));
    const cleared=api.clearCache(),empty=status();expect(cleared.cleared===true&&empty.decodedAssetIds.length===0&&cacheKey(empty)==='0:0:0:0:0:0:0','Explicit cache clear after idle must dispose all shared entries',{cleared,empty});
    // P1 keeps all gameplay equipment in its existing scene. Disabling a category must preserve it.
    const worldSignature=()=>{let objects=0,meshes=0;scene.traverse(o=>{objects++;if(o.isMesh)meshes++;});return{objects,meshes,children:scene.children.map(o=>o.uuid),route:S.routeDef&&S.routeDef.id,s:S.G.s,doors:S.G.doorT};};
    const beforeWorld=worldSignature();let invoked=0;const retained=api.assemble(ids[0],[{}],{enabled:false,fallback:()=>{invoked++;return fallback();}});
    scene.add(retained);expect(retained.userData.shmetro.status==='fallback'&&retained.userData.shmetro.fallbackReason==='category-disabled'&&invoked===1,'Disabled assembly must invoke fallback exactly once',retained.userData.shmetro);
    api.release(retained);api.release(retained);const afterWorld=worldSignature();expect(JSON.stringify(beforeWorld)===JSON.stringify(afterWorld),'Disabled fallback must preserve original world and gameplay state',{beforeWorld,afterWorld});
    const input={line:S.line,station:S.path.stations[0],templateId:'qa-original-world',service:{routeId:S.routeDef.id,variantId:'std',reverse:false}},inputBefore=JSON.stringify(input);
    const resolved=api.resolveStationAssets(input,{enabled:false,catalog:assets,rules:{}});
    expect(resolved.schema===1&&resolved.phase==='P1'&&Object.values(resolved.assets).every(a=>a.status==='retained-existing'&&a.sourceAssetId===null&&!!a.fallbackReason),'Disabled selector must retain every original category',resolved);
    expect(JSON.stringify(input)===inputBefore,'Station selector must not mutate gameplay input');
    if(diagnostics)diagnostics.setStage('p1:restore-world');
    S.renderer.render(scene,S.camera);
    const restoredErrors=glErrors('restore-world:after-render');
    expect(restoredErrors.length===0&&(!diagnostics||diagnostics.snapshot().errorCount===0),'Original scene must still render after fallback and release',{errors:restoredErrors,diagnostics:diagnostics&&diagnostics.snapshot()});
    if(diagnostics)diagnostics.setStage('complete');
    const final=status();expect(final.activeGroups===0&&final.instances===0&&final.dynamicFaces===0&&final.pendingTextures===0&&final.errors.length===0,'Final API state must be idle and error free',final);
    return{available:true,passed:failures.length===0,checks,failures,checkedAssetIds:ids,coverageKeys:Object.keys(coverage),statusBefore,statusAfter:final,visualEvidence,lifecycle:{rounds,cleared},captures,cacheBasis:'getStatus().cache counts SHMETRO entries. renderer.info.memory is a separate object count, never bytes.',limitations:['These staged renders verify an isolated P1 asset library; actual P2 placement has its own station regression','The old P0 artifact has no public private-cache entry counters; P0 renderer memory is recorded separately']};
  }, { requireApi, isolateRender });
  result.shots=[];
  for(const capture of result.captures||[]){
    if(screenshotPath){const ext=path.extname(screenshotPath),file=screenshotPath.slice(0,-ext.length)+'_'+capture.id+ext;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(capture.png,'base64'));result.shots.push({id:capture.id,path:file});}
  }
  delete result.captures;
  return result;
}
module.exports = { T, sha256File, hashTree, artifactBaseline, percentile, sleep, launch, waitForRuntime, configure, loadRoute, sampleMetrics, runShmetroApiChecks };

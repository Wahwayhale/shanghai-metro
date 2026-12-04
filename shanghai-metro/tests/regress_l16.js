/* 16A02 browser integration. No build/golden writes; evidence stays in testenv.SHOTS.
 * Gameplay captures use the real scene; shell-only QA clones original meshes/materials,
 * inherits scene.environment and adds white light. All captures use immediate readPixels.
 * Run alone under SwiftShader: node tests/regress_l16.js [--core]
 */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');
const crypto = require('crypto');
const sourceAtlas = variant => crypto.createHash('sha256').update(fs.readFileSync(path.join(T.SM,'assets/l16-source/assets/mtr/16a02/16a02_'+variant+'.png'))).digest('hex');
const artifact = fs.readFileSync(T.HTML);
const CORE = process.argv.includes('--core');
const report = { passed: false, complete: false, mode: CORE ? 'core (partial)' : 'desktop regression', seed: 161602, artifact: {path:T.HTML,bytes:artifact.length,sha256:crypto.createHash('sha256').update(artifact).digest('hex')}, steps: [], failures: [], uncovered: [], errors: [], shots: [], limitations:['Software-rendered Chromium only; not a hardware GPU or real miniapp-host claim','This focused regression does not run full-route ATO/golden or human perceptual audio fidelity'] };
let browser, page;
async function step(name, run) {
  try { const result = await run(); report.steps.push({ name, passed: true, result }); console.error('L16_OK ' + name); return result; }
  catch (e) { const error = e.stack || String(e); report.failures.push({ name, error }); console.error('L16_FAIL ' + name + ': ' + error); return null; }
}
async function load(id, variant = 'std', reverse = false, quality = 'medium') {
  await page.evaluate(async ({id, variant, reverse, quality}) => {
    const S = window.__sim, G = S.G, idx = S.routes.findIndex(r => r.id === id);
    if (idx < 0) throw new Error('Missing route: ' + id);
    G.autoQuality = false; G.autoDRS = false; G.quality = quality; G.singleSeed = 161602;
    G.tod = 'day'; G.weather = 'clear'; G.playMode = 'single'; G.dutyLocked = false; G.mode = 'loading'; G.paused = true;
    await S.buildService(idx, reverse, { variantId: variant });
    S.beginDriving(); if (G.onboardOpen) S.onboardFinish(); G.paused = true;
    if (!window.__l16RafStopped) {
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = callback => callback && callback.name === 'loop' ? 0 : raf(callback);
      window.__l16RafStopped = true;
    }
    S.snapTrain(); S.snapCam();
  }, {id, variant, reverse, quality});
  await page.waitForFunction(() => {
    const tr = window.__sim.train; let ready = true;
    tr.group.traverse(o => { const m = o.material; if (o.userData.l16 && m && m.map) {
      const im = m.map.image; if (!im || !im.width || im.complete === false) ready = false;
    }});
    return ready && (!tr._l16Displays || tr._l16Displays.fontStatus !== 'loading') && (!tr._l16Destination || tr._l16Destination.fontStatus !== 'loading');
  }, {timeout: 60000});
}
async function saveCapture(view, suffix = 'std') {
  const data = await page.evaluate(view => {
    const S = window.__sim, tr = S.train, V = tr.group.position.constructor;
    const c = S.camera.clone(), car = tr.cars[view === 'shell' ? 0 : 1].group;
    c.fov = 60; c.near = .05; c.aspect = 960/540; c.updateProjectionMatrix();
    if (view === 'driver') {
      S.G.walk = null; S.G.camMode = 0; S.snapCam();
      const hit = S.pickCenter(1)[0];
      if (hit && hit.d < .6) throw new Error('Driver forward view blocked closer than .6m: ' + JSON.stringify(hit));
      c.copy(S.camera); c.aspect = 960/540; c.updateProjectionMatrix();
    } else {
      const poses = {
        shell: [[-6, 4.7, 20], [0, 2.1, 2]],
        interior: [[.25, 2.76, 5.4], [.15, 2.5, -8]],
        closed: [[3.2, 2.3, .5], [0, 2.3, 0]],
        open: [[3.2, 2.3, .5], [0, 2.3, 0]]
      };
      const [from, to] = poses[view];
      c.position.copy(car.localToWorld(new V(...from))); c.lookAt(car.localToWorld(new V(...to)));
    }
    c.updateMatrixWorld(true); S.scene.updateMatrixWorld(true);
    const r = S.renderer; r.setPixelRatio(1); r.setSize(960,540,false); r.setRenderTarget(null); r.autoClear=true; r.clear(); r.render(S.scene,c);
    const gl = r.getContext(), px = new Uint8Array(960*540*4);
    gl.readPixels(0,0,960,540,gl.RGBA,gl.UNSIGNED_BYTE,px);
    if (gl.getError()) throw new Error('readPixels failed');
    const cv=document.createElement('canvas'); cv.width=960; cv.height=540;
    const ctx=cv.getContext('2d'), im=ctx.createImageData(960,540); let sum=0,dark=0,white=0;
    for(let y=0;y<540;y++) im.data.set(px.subarray((539-y)*960*4,(540-y)*960*4),y*960*4);
    for(let i=0;i<px.length;i+=4) {const v=(px[i]+px[i+1]+px[i+2])/3; sum+=v; if(v<10)dark++; if(v>250)white++;}
    ctx.putImageData(im,0,0);
    return {mean:sum/(960*540),dark:dark/(960*540),white:white/(960*540),png:cv.toDataURL().split(',')[1]};
  }, view);
  const file=path.join(T.SHOTS,'l16_'+view+'_'+suffix+'_regress.png');
  fs.writeFileSync(file,Buffer.from(data.png,'base64')); delete data.png;
  report.shots.push({view,suffix,file,...data});
  assert.ok(data.mean>15 && data.dark<.75, view+' black frame: '+JSON.stringify(data));
  return data;
}
async function modelCheck(expected) {
  const r = await page.evaluate(async ({expected,expectedHash}) => {
    const S=window.__sim,tr=S.train; const bad=[],geos=new Set(),materials=new Set(),maps=new Set(),dynamic=new Set();
    if(tr.line.model!=='L16') throw new Error('Wrong model '+tr.line.model);
    if(tr.cars.length!==6 || tr.doorSets.length!==6) throw new Error('Not a six-car consist');
    tr.group.traverse(o=>{if(!o.userData.l16)return; const g=o.geometry;if(g){geos.add(g);for(const [key,a] of Object.entries(g.attributes))for(const n of a.array)if(!Number.isFinite(n)){bad.push(key);break;}}
      if(o.material){materials.add(o.material);if(o.material.map){if(o.userData.l16Destination){if(!o.material.map.isCanvasTexture)throw new Error('Dynamic display is not its own CanvasTexture');dynamic.add(o.material.map);}else maps.add(o.material.map);}}});
    if(bad.length)throw new Error('Nonfinite original geometry/UV '+bad.join(','));
    const cars=tr.doorSets.map((ds,i)=>{
      const b=ds.l16;if(!b || !b.hasInterior)throw new Error('Car '+i+' missing original full interior');
      if(b.variant!==expected)throw new Error('Wrong atlas variant '+b.variant+' expected '+expected);
      if(b.leaves.length!==24)throw new Error('Car '+i+' original inner/outer leaves '+b.leaves.length);
      const offs=tr.spec.doorOffsets || b.geos.offsets;
      for(const side of [-1,1])for(let d=0;d<3;d++)for(const interior of [false,true]) {
        const l=b.leaves.filter(x=>x.side===side && x.doorIdx===d && x.int===interior);
        if(l.length!==2 || !l.some(x=>x.dir===-1) || !l.some(x=>x.dir===1))throw new Error('Missing door pair '+[i,side,d,interior]);
        if(l.some(x=>Math.abs(x.doorZ-offs[d])>1e-7))throw new Error('Door offset differs from consist '+[i,d]);
      }
      return {i,variant:b.variant,leaves:b.leaves.length,offsets:b.geos.offsets};
    });
    if(maps.size!==1)throw new Error('Exactly one original n/e atlas required, got '+maps.size);
    const textures=[];for(const map of maps){const im=map.image;if(!im||im.width!==4096||im.height!==4096)throw new Error('Original atlas not decoded at 4096²');if(map.name!=='l16-'+expected+'-original-atlas')throw new Error('Wrong original atlas '+map.name);const raw=atob(im.src.split(',')[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==expectedHash)throw new Error('Original atlas bytes differ from retained source '+map.name);textures.push({name:map.name,w:im.width,h:im.height,sha256:hash});}
    return {model:tr.line.model,cars,geometries:geos.size,materials:materials.size,textures,dynamicTextures:dynamic.size,spec:{carLen:tr.spec.carLen,carW:tr.spec.carW},route:S.routeDef.id,service:S.G.serviceKind,reverse:S.G.reverse};
  }, {expected,expectedHash:sourceAtlas(expected)});
  assert.equal(r.spec.carLen,24); assert.equal(r.spec.carW,2.5125); return r;
}
async function operationalPassengerLoadCheck() {
  return page.evaluate(() => {
    const S = window.__sim, tr = S.train, G = S.G;
    const expected = [10, 14, 15, 11, 12, 14];
    if (G.clock !== 5 * 3600 + 49 * 60 + 30) throw new Error('Unexpected deterministic full16 load clock ' + G.clock);
    const operational = tr.cars.map(car => car.operationalPaxCount);
    const visible = tr.cars.reduce((sum, car) => sum + (car.passengerCount ? car.passengerCount.total : 0), 0);
    if (JSON.stringify(operational) !== JSON.stringify(expected)) throw new Error('L16 physical load differs from the legacy deterministic policy ' + JSON.stringify({ expected, operational }));
    const total = operational.reduce((sum, value) => sum + value, 0);
    const expectedMass = tr.spec.tarePerCarKg * tr.carCount + total * 62;
    if (tr.totalPaxCount() !== total || Math.abs(tr.totalMassKg() - expectedMass) > 1e-6) throw new Error('Operational load did not drive mass independently ' + JSON.stringify({ total, pax: tr.totalPaxCount(), mass: tr.totalMassKg(), expectedMass }));
    if (visible === total) throw new Error('Visual passenger sample unexpectedly replaced the separate operational census');
    const before = operational.join(',');
    tr.refreshCarPassengers({ clock: G.clock, surge: false });
    const after = tr.cars.map(car => car.operationalPaxCount).join(',');
    if (after !== before) throw new Error('Visual passenger redraw changed physical load snapshot ' + JSON.stringify({ before, after }));
    return { clock: G.clock, visible, operational, total, mass: tr.totalMassKg() };
  });
}
async function lcdCheck() {
  const r=await page.evaluate(()=>{
    const S=window.__sim,tr=S.train,d=tr._l16Displays;if(!d)throw new Error('No original LCD');
    if(d.screens.length!==2 || d.cars.size!==6)throw new Error('LCD per-train ownership/count differs');
    if(d.fontStatus!=='loaded')throw new Error('Original font not ready '+JSON.stringify({status:d.fontStatus,failures:d.fontFailures}));
    const maps=new Set(),sizes=[];let quads=0;
    for(const [i,car]of d.cars) {if(car.meshes.length!==2)throw new Error('Wrong LCD meshes car '+i);for(const mesh of car.meshes){
      const g=mesh.geometry;if(g.attributes.position.count!==12 || g.index.count!==18)throw new Error('Not original three-slot mesh');
      quads+=g.index.count/6;maps.add(mesh.material.map);for(const a of Object.values(g.attributes))if([...a.array].some(x=>!Number.isFinite(x)))throw new Error('LCD nonfinite geometry/UV');
    }}
    for(const screen of d.screens){const cv=screen.canvas,px=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let white=0,dark=0,min=255,max=0;
      for(let i=0;i<px.length;i+=4){const v=(px[i]+px[i+1]+px[i+2])/3;if(v>250)white++;if(v<60)dark++;min=Math.min(min,v);max=Math.max(max,v);}
      const n=px.length/4;if(white/n>.99 || max-min<50 || dark/n<.001)throw new Error('LCD white/blank canvas');
      sizes.push({w:cv.width,h:cv.height,white:white/n,dark:dark/n});
    }
    if(maps.size!==2 || quads!==36)throw new Error('Not exactly two textures/36 source slots');
    return {font:d.fontStatus,paintCount:d.paintCount,quads,textures:maps.size,sizes,snapshot:d.snapshot,pngs:d.screens.map(s=>s.canvas.toDataURL().split(',')[1])};
  });
  r.pngs.forEach((png,i)=>{const file=path.join(T.SHOTS,'l16_lcd_'+i+'_regress.png');fs.writeFileSync(file,Buffer.from(png,'base64'));report.shots.push({view:'lcd_'+i,file});}); delete r.pngs; return r;
}
async function doorCheck() {
  return page.evaluate(()=>{
    const S=window.__sim,tr=S.train,originalSide=tr.doorSide,originalT=tr.doorT, V=tr.group.position.constructor;
    const result=[];try{for(const side of [-1,1]) {
      tr.doorSide=side;tr.setDoorT(0);const closed=tr.doorSets.map(ds=>ds.l16.leaves.map(l=>l.mesh.position.clone()));
      tr.setDoorT(1);for(let i=0;i<6;i++){const b=tr.doorSets[i].l16;for(let j=0;j<b.leaves.length;j++){
        const l=b.leaves[j],pos=l.mesh.position,old=closed[i][j],selected=l.side===side;
        if(Math.abs(pos.z-(selected?l.dir*.875:0))>1e-9 || Math.abs(pos.x-l.side*(selected?.063125:.000625))>1e-9)throw new Error('Wrong original door displacement '+[side,i,j]);
        if(selected && pos.distanceTo(old)<.875)throw new Error('Door mesh did not actually move');
      }}result.push({side,cars:6,movingLeaves:72});
    }}finally{tr.doorSide=originalSide;tr.setDoorT(originalT===0?1:0);tr.setDoorT(originalT);}return result;
  });
}
async function audioCheck() {
  return page.evaluate(async()=>{
    const S=window.__sim,a=S.audio;
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    a.init();if(!a.ctx)throw new Error('AudioContext missing');await a.ctx.resume();a.pausePA(false);a.setVolume(.5);
    // init() installs the real Worklet asynchronously; wait before wrapping its port.
    for(let i=0;i<100 && !a._dqSynth && !a._dqNode;i++)await wait(20);
    if(!a._dqSynth && !a._dqNode)throw new Error('Real dq engine did not initialize');
    const decode=a.ctx.decodeAudioData.bind(a.ctx),create=a.ctx.createBufferSource.bind(a.ctx),decoded=[],sources=[],dq=[];
    a.ctx.decodeAudioData=(buffer,ok,fail)=>{const bytes=new Uint8Array(buffer);const evidence={ogg:String.fromCharCode(...bytes.slice(0,4)),bytes:bytes.length};decoded.push(evidence);return decode(buffer,value=>{evidence.duration=value.duration;evidence.channels=value.numberOfChannels;ok&&ok(value);},fail);};
    a.ctx.createBufferSource=()=>{const source=create(),item={started:0,stopped:0,disconnected:0};sources.push(item);const start=source.start.bind(source),stop=source.stop.bind(source),disc=source.disconnect.bind(source);source.start=(...x)=>{item.started++;item.loop=source.loop;item.duration=source.buffer&&source.buffer.duration;return start(...x);};source.stop=(...x)=>{item.stopped++;return stop(...x);};source.disconnect=(...x)=>{item.disconnected++;return disc(...x);};return source;};
    let restoreDq=null;if(a._dqSynth){const fn=a._dqSynth.setState.bind(a._dqSynth);a._dqSynth.setState=st=>{dq.push(st);return fn(st);};restoreDq=()=>a._dqSynth.setState=fn;}
    else if(a._dqNode&&a._dqNode.port){const port=a._dqNode.port,fn=port.postMessage.bind(port);port.postMessage=st=>{dq.push(st);return fn(st);};restoreDq=()=>port.postMessage=fn;}
    const st={stockModel:'L16',stockKey:S.train.group.uuid,speed:8.8,traction:.9,brake:0,vvvfProfile:a.vvvfProfile,vmaxKmh:120,dir:1,s:100,aiTrains:[],inTunnel:false};
    try{
      a.update(.2,st);for(let i=0;i<80 && !sources.some(s=>s.started);i++){await wait(25);a.update(.2,st);}
      await wait(600);a.update(.2,st);
      if(!decoded.length || !decoded.some(d=>d.ogg==='OggS'&&d.duration>0))throw new Error('No actual native Ogg Vorbis decode '+JSON.stringify(decoded));
      if(!sources.some(s=>s.started&&s.duration>0))throw new Error('Decoded samples never reached real buffer sources');
      if(a.motorGain.gain.value>.001 || a._legacyBus.gain.value>.001)throw new Error('Original+synthetic motors overlap '+JSON.stringify({motor:a.motorGain.gain.value,legacy:a._legacyBus.gain.value}));
      if(!dq.length || dq.some(x=>x.speedMs!==0||x.traction!==0||x.brake!==0))throw new Error('dq still drives synthetic motor '+JSON.stringify(dq.slice(-2)));
      const bands=[];
      if(typeof S.l16AudioStatus!=='function')throw new Error('Minimal read-only S.l16AudioStatus export missing from built artifact');
      for(const mode of ['acceleration','deceleration'])for(let i=0;i<27;i++){
        st.speed=(i+1)*.8;st.traction=mode==='acceleration'?.9:0;st.brake=mode==='deceleration'?.9:0;
        const key=mode+':'+i;a.update(.2,st);let status=S.l16AudioStatus();
        for(let retry=0;retry<100&&status.key!==key&&!status.failed;retry++){await wait(15);a.update(.2,st);status=S.l16AudioStatus();}
        if(status.failed||status.key!==key||!status.active||status.voices<1||status.voices>4||status.buffers>8||status.pending>4)throw new Error('Original 27-band playback/bounds mismatch '+JSON.stringify({key,status}));
        bands.push({key,voices:status.voices,buffers:status.buffers,pending:status.pending});
      }
      await wait(600);a.update(.2,st);
      if(a.motorGain.gain.value>.001||a._legacyBus.gain.value>.001||dq.some(x=>x.speedMs!==0||x.traction!==0||x.brake!==0))throw new Error('A band mixed original and synthetic motor');
      const beforeSwap=sources.filter(s=>s.started&&s.loop);st.stockKey+='-other-entity';a.update(.2,st);
      if(beforeSwap.some(s=>!s.stopped||!s.disconnected))throw new Error('Same-model entity switch retained old original source');
      a.pausePA(true);const playing=sources.filter(s=>s.started&&s.loop);const paused=S.l16AudioStatus();
      if(playing.some(s=>!s.stopped||!s.disconnected)||paused.active||paused.voices||paused.key!==null)throw new Error('Pause did not stop/disconnect original samples');
      a.pausePA(false);a.update(.2,st);if(!S.l16AudioStatus().active)throw new Error('Original source did not resume after pause');a.setVolume(0);const muted=S.l16AudioStatus();
      if(muted.active||muted.voices||muted.key!==null)throw new Error('Mute retained original motor source');
      return {context:a.ctx.state,decoded,bandCount:bands.length,bands,sourceCount:playing.length,motor:a.motorGain.gain.value,legacy:a._legacyBus.gain.value,dqFrames:dq.length,paused,muted,entitySwitchStopped:true,stopped:playing.every(s=>s.stopped&&s.disconnected)};
    } finally{a.ctx.decodeAudioData=decode;a.ctx.createBufferSource=create;if(restoreDq)restoreDq();a.pausePA(true);}
  });
}
async function apertureCheck() {
  if(!await page.evaluate(()=>!!window.THREE))await page.addScriptTag({path:path.join(T.SM,'node_modules/three/build/three.min.js')});
  return page.evaluate(()=>{
    const S=window.__sim,tr=S.train,saved={side:tr.doorSide,t:tr.doorT};
    let openRays=0,closedRays=0; const blockers=[];
    const lcd=new Set(tr._l16Displays?[...tr._l16Displays.cars.values()].flatMap(c=>c.meshes):[]);
    const pax=new Set(tr.cars.map(c=>c.paxGroup).filter(Boolean));
    const allowed=o=>{let p=o;while(p){if(!p.visible||pax.has(p)||lcd.has(p))return false;p=p.parent;}return true;};
    const hitSummary=h=>({name:h.object.name,int:!!h.object.userData.l16,point:h.point.toArray(),distance:h.distance});
    const ray=(car,side,z,height)=>{
      const from=car.group.localToWorld(new THREE.Vector3(side*2.8,1.1775+height,z));
      const to=car.group.localToWorld(new THREE.Vector3(side*.9,1.1775+height,z));
      const rc=new THREE.Raycaster(from,to.clone().sub(from).normalize(),0,from.distanceTo(to));
      // All real train meshes participate, including solid original inner panels.
      return rc.intersectObject(car.group,true).filter(h=>allowed(h.object));
    };
    try{for(const side of [-1,1]){
      tr.doorSide=side;tr.setDoorT(1);S.scene.updateMatrixWorld(true);
      for(const car of tr.cars)for(const z of [-8.125,0,8.125])for(const dz of [-.45,0,.45])for(const h of [.7,1.25,1.7]){
        const hits=ray(car,side,z+dz,h);openRays++;if(hits.length)blockers.push({car:car.index,side,z:z+dz,h,hits:hits.slice(0,3).map(hitSummary)});
      }
      tr.setDoorT(0);S.scene.updateMatrixWorld(true);
      for(const car of tr.cars)for(const z of [-8.125,0,8.125]){closedRays++;if(!ray(car,side,z+.25,1.25).length)throw new Error('Closed door has no real leaf hit '+[car.index,side,z]);}
    }}finally{tr.doorSide=saved.side;tr.setDoorT(saved.t);}
    if(blockers.length)throw new Error('Open aperture blocked (LCD+pax excluded only): '+JSON.stringify(blockers.slice(0,12)));
    return {openRays,closedRays,blockers};
  });
}
async function lcdChanges() {
  return page.evaluate(()=>{
    const S=window.__sim,G=S.G,tr=S.train,d=tr._l16Displays;
    const saved={s:G.s,v:G.v,targetIdx:G.targetIdx,stopState:G.stopState,doorsOpen:G.doorsOpen,doorT:G.doorT,dir:tr.dir,destination:tr.destination};
    const hash=()=>d.screens.map(s=>{const px=s.ctx.getImageData(0,0,s.canvas.width,s.canvas.height).data;let h=2166136261;for(let i=0;i<px.length;i+=4)h=Math.imul(h^px[i]^px[i+1]<<8^px[i+2]<<16,16777619);return h>>>0;});
    const snap=()=>({status:d.snapshot.status,reversed:d.snapshot.reversed,nextIndex:d.snapshot.nextIndex,names:d.snapshot.routeInfo.stationInfoList.map(s=>s.stationName),hash:hash(),left:d.left.index,paintCount:d.paintCount});
    try{
      G.targetIdx=1;G.s=S.path.stations[1].stopS-100;G.v=10;G.stopState='run';G.doorsOpen=false;G.doorT=0;tr.setDoorT(0);tr.update(G.s,G.v,.3);
      const run=snap();tr.update(G.s,G.v,5.01);const english=snap();
      if(run.status!=='on_route'||run.nextIndex!==1||run.names.length!==13)throw new Error('Wrong ordinary next-station snapshot '+JSON.stringify(run));
      if(run.left===english.left||JSON.stringify(run.hash)===JSON.stringify(english.hash))throw new Error('Actual original CJK/English pixels did not cycle');
      G.s=S.path.stations[1].stopS;G.v=0;G.stopState='dwell';G.doorsOpen=true;G.doorT=1;tr.setDoorT(1);tr.update(G.s,0,.3);const arrived=snap();
      if(arrived.status!=='arrived'||JSON.stringify(arrived.hash)===JSON.stringify(english.hash))throw new Error('Arrival LCD did not change');
      if(!run.names.every(n=>n.includes('|')&&/[A-Za-z]/.test(n)))throw new Error('Chinese/English route names missing');
      tr.dir=-1;tr.setDestination(S.path.stations[0]);tr.update(G.s,0,.3);const reverse=snap();
      if(!reverse.reversed||!reverse.names[0].startsWith('滴水湖|')||!reverse.names.at(-1).startsWith('龙阳路|'))throw new Error('True train reversal did not reverse LCD route '+JSON.stringify(reverse));
      return {run,english,arrived,reverse};
    }finally{Object.assign(G,{s:saved.s,v:saved.v,targetIdx:saved.targetIdx,stopState:saved.stopState,doorsOpen:saved.doorsOpen,doorT:saved.doorT});tr.dir=saved.dir;tr.setDestination(saved.destination);tr.setDoorT(saved.doorT);S.snapTrain();}
  });
}
async function aiUpgradeAndIsolation() {
  return page.evaluate(()=>{
    const S=window.__sim,G=S.G,player=S.train;
    const ai=S.aiTrains.find(a=>!a.dead&&a.state!=='turnback'&&a.train&&a.train._liteInterior&&a.serviceKind!=='大站车');
    if(!ai)throw new Error('No real ordinary lightweight AI');const tr=ai.train;
    const originalExterior=tr.doorSets.map(ds=>ds.l16.meshes.filter(m=>ds.l16.leaves.every(l=>l.mesh!==m||!l.int)).map(m=>m.uuid));
    if(tr._l16Displays)throw new Error('Lite AI already allocated original LCD');
    if(!tr.ensureFullInterior()||tr.ensureFullInterior())throw new Error('ensureFullInterior is not first-true / second-false');
    const d=tr._l16Displays,meshIds=tr.cars.map(c=>c.group.children.map(o=>o.uuid).join(',')),screenIds=d.screens.map(s=>s.texture.uuid);
    if(d.screens.length!==2||d.cars.size!==6||tr.doorSets.some(ds=>ds.l16.leaves.length!==24||!ds.l16.hasInterior))throw new Error('AI full interior missing original panels/screens');
    tr.ensureFullInterior();if(JSON.stringify(meshIds)!==JSON.stringify(tr.cars.map(c=>c.group.children.map(o=>o.uuid).join(',')))||JSON.stringify(screenIds)!==JSON.stringify(d.screens.map(s=>s.texture.uuid)))throw new Error('Repeated upgrade duplicated interior/LCD');
    for(let i=0;i<6;i++)if(originalExterior[i].some(id=>!tr.doorSets[i].l16.meshes.some(m=>m.uuid===id)))throw new Error('Upgrade recreated original exterior');
    tr.update(ai.s,ai.v,.3);const before=JSON.stringify(d.snapshot),paint=d.paintCount;
    const state={targetIdx:G.targetIdx,v:G.v,s:G.s,stopState:G.stopState};
    G.targetIdx=S.path.stations.length-1;G.v=19;G.s=S.path.stations.at(-1).stopS-50;G.stopState='run';player.update(G.s,G.v,.3);tr.update(ai.s,ai.v,.3);
    if(JSON.stringify(d.snapshot)!==before)throw new Error('Player G leaked into AI LCD');Object.assign(G,state);player.update(G.s,G.v,.3);
    if(d.screens.some((s,i)=>s.texture===player._l16Displays.screens[i].texture))throw new Error('AI/player LCD texture ownership shared');
    return {carNo:ai.carNo,service:ai.serviceKind,dir:ai.dir,cars:d.cars.size,textures:d.screens.length,paintBefore:paint,paintAfter:d.paintCount,names:d.snapshot.routeInfo.stationInfoList.map(s=>s.stationName)};
  });
}
async function ordinaryTakeoverOnExpress() {
  return page.evaluate(()=>{
    const S=window.__sim,G=S.G,ai=S.aiTrains.find(a=>!a.dead&&a.state!=='turnback'&&a.train&&a.serviceKind!=='大站车'&&a.dir>0);
    if(!ai)throw new Error('No real ordinary AI on express route');
    ai.train.ensureFullInterior();ai.train.update(ai.s,ai.v,.3);
    const selected=ai.train,before=selected._l16Displays.snapshot.routeInfo.stationInfoList.map(s=>s.stationName),uuid=selected.group.uuid;
    if(before.length!==S.path.stations.length)throw new Error('Ordinary AI inherits express skipped stops before takeover '+before.length);
    G.paused=false;G.dutyLocked=false;if(!S.takeOverTrain(ai))throw new Error('Real takeOverTrain rejected ordinary AI');G.paused=true;
    if(S.train!==selected||S.train.group.uuid!==uuid)throw new Error('Takeover rebuilt/moved to a different train');
    S.train.update(G.s,G.v,.3);const after=S.train._l16Displays.snapshot.routeInfo.stationInfoList.map(s=>s.stationName);
    if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Ordinary stops lost on real express-page takeover '+JSON.stringify({before,after}));
    return {uuid,service:G.serviceKind,before,after,legacyExpressPlan:G.stopPlan&&[...G.stopPlan],activeServiceStops:G.activeService&&G.activeService.served};
  });
}
async function markOwnedResources() {
  return page.evaluate(()=>{
    const S=window.__sim,tr=S.train,d=tr._l16Displays,shared=new Set(),privateItems=new Set();
    for(const ds of tr.doorSets)for(const m of ds.l16.meshes){if(m.material.map&&m.material.map.name.includes('original-atlas')){shared.add(m.geometry);shared.add(m.material);shared.add(m.material.map);}}
    for(const c of d.cars.values())for(const m of c.meshes){privateItems.add(m.geometry);privateItems.add(m.material);}for(const screen of d.screens)privateItems.add(screen.texture);
    const dest=tr._l16Destination;if(!dest)throw new Error('No dynamic destination ownership to validate');
    for(const item of dest.meshes)privateItems.add(item.mesh.geometry);for(const screen of dest.screens.values()){privateItems.add(screen.material);privateItems.add(screen.texture);}
    const held={tr,d,dest,sharedCount:shared.size,privateCount:privateItems.size,sharedDisposed:0,privateDisposed:0,texturesDisposed:0,destTexturesDisposed:0,destTextureCount:dest.screens.size,oldScreens:d.screens.slice()};
    shared.forEach(o=>o.addEventListener('dispose',()=>held.sharedDisposed++));privateItems.forEach(o=>o.addEventListener('dispose',()=>held.privateDisposed++));d.screens.forEach(s=>s.texture.addEventListener('dispose',()=>held.texturesDisposed++));
    dest.screens.forEach(s=>s.texture.addEventListener('dispose',()=>held.destTexturesDisposed++));
    window.__l16Held=held;return {shared:shared.size,private:privateItems.size,destinationTextures:held.destTextureCount};
  });
}
async function checkRetiredResources() {
  return page.evaluate(()=>{
    const h=window.__l16Held;if(!h)throw new Error('No lifecycle ownership probe');
    if(h.sharedDisposed)throw new Error('Shared original cache disposed '+h.sharedDisposed);
    if(!h.d.disposed||h.tr._l16Displays!==null||h.d.cars.size||h.d.screens.length||h.d.fontToken.owner!==null)throw new Error('Retired original LCD retains owner or scene');
    if(h.texturesDisposed!==2||h.privateDisposed!==h.privateCount)throw new Error('Retired LCD GPU objects not disposed exactly once '+JSON.stringify({private:h.privateDisposed,expected:h.privateCount,textures:h.texturesDisposed}));
    if(!h.dest.disposed||h.tr._l16Destination!==null||h.dest.meshes.length||h.dest.screens.size||h.dest.fontToken.owner!==null||h.destTexturesDisposed!==h.destTextureCount)throw new Error('Retired dynamic LEDs retained or failed to dispose '+JSON.stringify({disposed:h.destTexturesDisposed,expected:h.destTextureCount}));
    const result={shared:h.sharedCount,sharedDisposed:h.sharedDisposed,privateDisposed:h.privateDisposed,texturesDisposed:h.texturesDisposed,destinationTexturesDisposed:h.destTexturesDisposed,memory:{...window.__sim.renderer.info.memory}};delete window.__l16Held;return result;
  });
}
async function routeMatrix() {
  const results=[];
  for(const [id,variant,reverse,atlas,count]of [['full16','express',false,'e',6],['full16','std',true,'n',13],['l16s','std',false,'n',8],['l16e','std',false,'e',6]]){
    await load(id,variant,reverse);const model=await modelCheck(atlas);
    const lcd=await page.evaluate(()=>{const S=window.__sim,d=S.train._l16Displays;S.train.update(S.G.s,S.G.v,.3);return {names:d.snapshot.routeInfo.stationInfoList.map(s=>s.stationName),source:d.snapshot.routeInfo.stationInfoList.map(s=>s.sourceIndex),status:d.snapshot.status,reverse:S.G.reverse,atlas:S.train.doorSets[0].l16.variant};});
    assert.equal(lcd.names.length,count,id+' displayed stop count');if(reverse)assert.ok(lcd.names[0].startsWith('滴水湖|')&&lcd.names.at(-1).startsWith('龙阳路|'),'Reverse service station order');
    if(id==='full16'&&variant==='express')assert.deepEqual(lcd.source,[0,2,6,8,11,12],'full16 express skip-stop snapshot');
    if(id==='l16e')assert.deepEqual(lcd.source,[0,1,2,3,6,7],'l16e legacy skip-stop snapshot');
    results.push({id,variant,reverse,model:model.model,atlas:model.textures,lcd});
    if(id==='full16'&&variant==='express'){await step('isolated original shell q34 e',()=>isolatedShell('e'));await step('ordinary AI takeover keeps ordinary stops on express page',ordinaryTakeoverOnExpress);}
  }
  return results;
}
async function lifecycle() {
  const result=[];
  await load('full16');await saveCapture('shell','lifecycle_warm');
  await markOwnedResources();await load('fullCF');result.push({phase:'L16 to other',...await checkRetiredResources()});
  await load('full16');await saveCapture('shell','lifecycle_return');
  for(const quality of ['low','medium','medium','medium']){
    const owned=await markOwnedResources();await load('full16','std',false,quality);await saveCapture('interior','lifecycle_'+result.length);
    result.push({phase:'L16 repeated '+quality,owned,...await checkRetiredResources()});
  }
  const tail=result.slice(-2).map(x=>x.memory.textures);assert.ok(tail[1]<=tail[0]+2,'Repeated same-quality LCD reload grows textures '+JSON.stringify(result));
  return result;
}
async function isolatedShell(suffix) {
  if(!await page.evaluate(()=>!!window.THREE))await page.addScriptTag({path:path.join(T.SM,'node_modules/three/build/three.min.js')});
  const shot=await page.evaluate(()=>{
    const S=window.__sim,tr=S.train,original=tr.cars[0].group;
    S.scene.updateMatrixWorld(true);const scene=new THREE.Scene();scene.environment=S.scene.environment;
    scene.add(new THREE.HemisphereLight(0xffffff,0x808080,2.2));const light=new THREE.DirectionalLight(0xffffff,2.4);light.position.set(40,60,30);scene.add(light);
    const root=new THREE.Group(),inv=original.matrixWorld.clone().invert();scene.add(root);let meshes=0;
    original.traverse(o=>{if(!o.isMesh||!o.userData.l16)return;let p=o;while(p&&p!==original){if(!p.visible)return;p=p.parent;}const copy=o.clone(false);copy.matrix.copy(inv.clone().multiply(o.matrixWorld));copy.matrix.decompose(copy.position,copy.quaternion,copy.scale);copy.matrixAutoUpdate=true;copy.updateMatrix();root.add(copy);meshes++;});
    root.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    if(meshes<20||size.z<24||size.z>28||size.x<2.5)throw new Error('Isolated clone is not original 16A02 head car '+JSON.stringify({meshes,size}));
    const c=new THREE.PerspectiveCamera(24,1280/640,.05,500);c.position.copy(center).add(new THREE.Vector3(-20,8,27));c.lookAt(center);c.updateMatrixWorld(true);
    const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(0,0),c);if(!rc.intersectObject(root,true).length)throw new Error('Shell capture center misses original train');
    // Only real original meshes enter this scene: non-background pixels are the train itself.
    const r=S.renderer,oldColor=r.getClearColor(new THREE.Color()),oldAlpha=r.getClearAlpha(),oldSize=r.getSize(new THREE.Vector2());
    const pixels=new Uint8Array(1280*640*4);let occupied=0,sum=0;
    try{r.setPixelRatio(1);r.setSize(1280,640,false);r.setRenderTarget(null);r.setClearColor(0x20313d,1);r.clear();r.render(scene,c);const gl=r.getContext();gl.readPixels(0,0,1280,640,gl.RGBA,gl.UNSIGNED_BYTE,pixels);if(gl.getError())throw new Error('Isolated readPixels failed');}
    finally{r.setClearColor(oldColor,oldAlpha);r.setSize(oldSize.x,oldSize.y,false);root.clear();scene.clear();}
    for(let i=0;i<pixels.length;i+=4){sum+=(pixels[i]+pixels[i+1]+pixels[i+2])/3;if(Math.abs(pixels[i]-32)+Math.abs(pixels[i+1]-49)+Math.abs(pixels[i+2]-61)>12)occupied++;}
    const cv=document.createElement('canvas');cv.width=1280;cv.height=640;const x=cv.getContext('2d'),im=x.createImageData(1280,640);for(let y=0;y<640;y++)im.data.set(pixels.subarray((639-y)*1280*4,(640-y)*1280*4),y*1280*4);x.putImageData(im,0,0);
    return {meshes,box:{min:box.min.toArray(),max:box.max.toArray()},occupied:occupied/(1280*640),mean:sum/(1280*640),png:cv.toDataURL().split(',')[1]};
  });
  const file=path.join(T.SHOTS,'l16_shell_q34_'+suffix+'_regress.png');fs.writeFileSync(file,Buffer.from(shot.png,'base64'));delete shot.png;report.shots.push({view:'isolated original shell q34',suffix,file,...shot});assert.ok(shot.occupied>.12&&shot.occupied<.9,'Shell does not occupy a useful image area '+JSON.stringify(shot));return shot;
}
async function dynamicDisplays() {
  const result=await page.evaluate(()=>{
    const S=window.__sim,G=S.G,tr=S.train,d=tr._l16Destination;if(!d||d.disposed||!d.screens.size||!d.meshes.length)throw new Error('Original part.display not integrated');
    if(d.fontStatus!=='loaded')throw new Error('Dynamic LED original fonts not loaded '+d.fontStatus);
    if(d.meshes.length!==62||d.screens.size!==6||d.meshes.filter(m=>m.screen.display.type==='DESTINATION').length!==26||d.meshes.filter(m=>m.screen.display.type==='NEXT_STATION_UK').length!==36)throw new Error('Original dynamic display count differs from source');
    const saved={s:G.s,v:G.v,targetIdx:G.targetIdx,stopState:G.stopState,doorsOpen:G.doorsOpen,doorT:G.doorT,destination:tr.destination};
    const hash=s=>{const p=s.context.getImageData(0,0,s.canvas.width,s.canvas.height).data;let h=2166136261,ink=0;for(let i=0;i<p.length;i+=4){h=Math.imul(h^p[i]^p[i+1]<<8^p[i+2]<<16,16777619);if(p[i]+p[i+1]+p[i+2]>60)ink++;}return {hash:h>>>0,ink};};
    const snap=()=>[...d.screens.values()].map(s=>({type:s.display.type,text:s.text,scroll:s.scrollOffset,...hash(s)}));
    const checkColors=()=>{for(const s of d.screens.values()){if(s.tokens.length!==2||s.tokens[0].color.toUpperCase()!=='#'+s.display.color_cjk.toUpperCase()||s.tokens[1].color.toUpperCase()!=='#'+s.display.color.toUpperCase())throw new Error('Original LED colors lost');}};
    try{
      G.targetIdx=1;G.s=S.path.stations[1].stopS-100;G.v=10;G.stopState='run';G.doorsOpen=false;G.doorT=0;tr.setDoorT(0);tr.setDestination(S.path.stations.at(-1));tr.update(G.s,G.v,.3);tr.update(G.s,G.v,2);const first=snap();checkColors();
      if(first.some(s=>s.ink<8)||!first.some(s=>s.type==='DESTINATION')||!first.some(s=>s.type==='NEXT_STATION_UK'))throw new Error('Dynamic destination/next-station blank or missing after original scroll '+JSON.stringify(first));
      if(!first.filter(s=>s.type==='DESTINATION').every(s=>s.text.includes('滴水湖')))throw new Error('Real setDestination not painted');
      tr.setDestination(S.path.stations[8]);if(![...d.screens.values()].filter(s=>s.display.type==='DESTINATION').every(s=>s.text.includes('惠南')))throw new Error('setDestination does not immediately change LED content');tr.update(G.s,G.v,2);const destination=snap();
      if(first.filter(s=>s.type==='DESTINATION').some((s,i)=>s.hash===destination.filter(x=>x.type==='DESTINATION')[i].hash))throw new Error('setDestination changed metadata but not actual canvas pixels');
      G.targetIdx=2;G.s=S.path.stations[2].stopS-100;tr.update(G.s,G.v,.3);tr.update(G.s,G.v,2);let next=snap();
      if(!next.filter(s=>s.type==='NEXT_STATION_UK').every(s=>s.text.includes('下一站：罗山路。')&&s.text.toUpperCase().includes('THE NEXT STATION IS LUOSHAN ROAD.')))throw new Error('Original NEXT_STATION_UK does not follow actual next station '+JSON.stringify(next));
      G.s=S.path.stations[2].stopS;G.v=0;G.stopState='dwell';G.doorsOpen=true;G.doorT=1;tr.setDoorT(1);tr.update(G.s,0,.3);tr.update(G.s,0,2);let arrived=snap();
      if(!arrived.filter(s=>s.type==='NEXT_STATION_UK').every(s=>s.text.includes('罗山路 到了')&&s.text.toUpperCase().includes('THIS STATION IS LUOSHAN ROAD.')))throw new Error('Original next-station arrival text missing');
      // At 2s the original rolling display still shows the shared welcome prefix.
      // Measure that prefix with each ORIGINAL font/size, then compare equal scroll phases
      // once the changed next/arrival sentence is actually inside the Canvas viewport.
      const nextScreens=[...d.screens.values()].filter(s=>s.display.type==='NEXT_STATION_UK');
      const runInfo=next.filter(s=>s.type==='NEXT_STATION_UK'),arrivalInfo=arrived.filter(s=>s.type==='NEXT_STATION_UK');
      const phases=nextScreens.map((screen,i)=>{
        const a=runInfo[i].text,b=arrivalInfo[i].text;let count=0;while(count<a.length&&count<b.length&&a[count]===b[count])count++;
        const ratio=screen.display.cjk_size_ratio||0,fontSize=Math.round(screen.canvas.height*.82),size=fontSize*(ratio<0?1/(1-ratio):1+ratio);
        screen.context.save();screen.context.font=size+'px "L16SourceHanSansCN", sans-serif';const width=screen.context.measureText(a.slice(0,count)).width;screen.context.restore();
        return {prefixChars:count,prefixWidth:width,canvasWidth:screen.canvas.width,phase:(screen.canvas.width*.55+width)/80};
      });
      let sampledPhase=Math.max(2,...phases.map(p=>p.phase));
      for(let sample=0;sample<8;sample++){
        G.s=S.path.stations[2].stopS-100;G.v=10;G.stopState='run';G.doorsOpen=false;G.doorT=0;tr.setDoorT(0);tr.update(G.s,G.v,.3);tr.update(G.s,G.v,sampledPhase);next=snap();
        G.s=S.path.stations[2].stopS;G.v=0;G.stopState='dwell';G.doorsOpen=true;G.doorT=1;tr.setDoorT(1);tr.update(G.s,0,.3);tr.update(G.s,0,sampledPhase);arrived=snap();
        if(next.filter(s=>s.type==='NEXT_STATION_UK').every((s,i)=>s.hash!==arrived.filter(x=>x.type==='NEXT_STATION_UK')[i].hash))break;
        if(sample<7)sampledPhase+=.5;
      }
      if(next.filter(s=>s.type==='NEXT_STATION_UK').some((s,i)=>s.hash===arrived.filter(x=>x.type==='NEXT_STATION_UK')[i].hash))throw new Error('Arrival LED pixel hash unchanged');
      const pngs=[...d.screens.values()].map(s=>({type:s.display.type,png:s.canvas.toDataURL().split(',')[1]}));
      return {meshes:d.meshes.length,textures:d.screens.size,first,destination,next,arrived,scrollSampling:{phases,sampledPhase,maxExtraPhases:8},pngs};
    }finally{Object.assign(G,{s:saved.s,v:saved.v,targetIdx:saved.targetIdx,stopState:saved.stopState,doorsOpen:saved.doorsOpen,doorT:saved.doorT});tr.setDestination(saved.destination);tr.setDoorT(saved.doorT);S.snapTrain();}
  });
  result.pngs.forEach(({type,png},i)=>{const file=path.join(T.SHOTS,'l16_led_'+type.toLowerCase()+'_'+i+'_regress.png');fs.writeFileSync(file,Buffer.from(png,'base64'));report.shots.push({view:type,file});});delete result.pngs;return result;
}
async function worldFacingLamps() {
  return page.evaluate(()=>{
    const S=window.__sim,tr=S.train,saved=tr.dir,results=[];
    try{for(const dir of [1,-1]){tr.dir=dir;tr.chain.reset(S.G.s,0,dir);tr.chainOffsets=null;tr.update(S.G.s,0,.2);S.scene.updateMatrixWorld(true);const before=tr.cars[0].group.getWorldPosition(new THREE.Vector3());
      tr.update(S.G.s+dir*.5,0,.2);S.scene.updateMatrixWorld(true);const travel=tr.cars[0].group.getWorldPosition(new THREE.Vector3()).sub(before).normalize();let head=0,tail=0;
      for(const ds of tr.doorSets){const b=ds.l16,car=b.group,origin=car.getWorldPosition(new THREE.Vector3());for(const item of b.conditions){
        if(item.condition==='MOVING_FORWARDS'&&!item.mesh.visible)throw new Error('Local head1 lamp incorrectly reversed again for world dir '+dir);
        if(item.condition==='MOVING_BACKWARDS'&&item.mesh.visible)throw new Error('Backwards alternate lamp visible for already-rotated stock '+dir);
        if(item.mesh.visible&&(item.names.includes('headdd')||item.names.includes('taillll'))){item.mesh.geometry.computeBoundingBox();const point=item.mesh.localToWorld(item.mesh.geometry.boundingBox.getCenter(new THREE.Vector3())),dot=point.sub(origin).dot(travel);
          if(item.names.includes('headdd')){head++;if(b.i!==0||dot<=0)throw new Error('Visible headlight not ahead of world-facing cab '+JSON.stringify({dir,car:b.i,dot}));}
          if(item.names.includes('taillll')){tail++;if(b.i!==5||dot>=0)throw new Error('Visible taillight not on world trailing cab '+JSON.stringify({dir,car:b.i,dot}));}
        }
      }}if(!head||!tail)throw new Error('No actual original head/tail lamp found');results.push({dir,head,tail,worldTravel:travel.toArray()});
    }}finally{tr.dir=saved;tr.chain.reset(S.G.s,S.G.v,saved);tr.chainOffsets=null;S.snapTrain();S.snapCam();}return results;
  });
}
async function main(){
  browser=await puppeteer.launch({executablePath:T.CHROME,headless:'new',args:T.launchArgs(['--autoplay-policy=no-user-gesture-required']),protocolTimeout:240000,defaultViewport:{width:960,height:540}});
  page=await browser.newPage();page.setDefaultTimeout(60000);page.on('pageerror',e=>report.errors.push('pageerror: '+e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push('console: '+m.text());});
  const prior=path.join(T.SHOTS,'l16_regress_report.json');if(fs.existsSync(prior)){const bytes=fs.readFileSync(prior),archive=path.join(T.SHOTS,'l16_regress_report_previous_'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.json');if(!fs.existsSync(archive))fs.writeFileSync(archive,bytes);report.previousReport=archive;}
  await page.goto(T.PAGE_URL,{waitUntil:'load',timeout:180000});await page.waitForFunction(()=>window.__sim&&window.__sim.renderer);
  await step('startup full16',()=>load('full16'));
  await step('six original cars / atlas / finite UV',()=>modelCheck('n'));
  await step('visible passenger samples stay separate from physical load',operationalPassengerLoadCheck);
  await step('original fonts / two LCD textures / 36 slots',lcdCheck);
  await step('actual inner+outer door displacements',doorCheck);
  for(const view of ['shell','interior','driver'])await step('capture '+view,()=>saveCapture(view));
  await step('capture closed+open doors',async()=>{await page.evaluate(()=>{const tr=window.__sim.train;tr.doorSide=1;tr.setDoorT(0);});const closed=await saveCapture('closed');await page.evaluate(()=>window.__sim.train.setDoorT(1));const open=await saveCapture('open');return {closed,open};});
  await step('native Vorbis decode / motor exclusivity / pause',audioCheck);
  if(CORE)report.uncovered.push('core mode: remaining route variants, raycast clearance, AI ownership, destination/end lamps and repeated lifecycle are not run');
  else {
    await step('324 world-space open-door rays / 36 closed-door hits',apertureCheck);
    await step('isolated original shell q34 n',()=>isolatedShell('n'));
    await step('original destination / next-station LED content and pixels',dynamicDisplays);
    await step('world-facing original head and tail lamps dir +/-1',worldFacingLamps);
    await step('LCD next / CJK-English / arrival / actual reverse pixels',lcdChanges);
    await step('real AI lazy upgrade and player state isolation',aiUpgradeAndIsolation);
    await step('full16 express / reverse / l16s / l16e route matrix',routeMatrix);
    await step('L16-other-L16 / repeated quality / GPU ownership',lifecycle);
    // Default mode has no silent implementation-pending pass; every required group above is fail-preserving.
  }
  if(report.errors.length)report.failures.push({name:'browser errors',errors:report.errors});
  report.complete=report.failures.length===0&&report.uncovered.length===0;
  report.passed=report.failures.length===0&&(CORE||report.complete);
}
(async()=>{try{await main();}catch(e){report.failures.push({name:'fatal',error:e.stack||String(e)});}finally{if(browser)await browser.close();report.complete=report.failures.length===0&&report.uncovered.length===0;report.passed=report.failures.length===0&&(CORE||report.complete);report.finishedAt=new Date().toISOString();const out=path.join(T.SHOTS,'l16_regress_report.json'),archive=path.join(T.SHOTS,'l16_regress_report_'+Date.now()+'_'+(CORE?'core':'desktop')+'.json');report.reportFile=archive;fs.writeFileSync(archive,JSON.stringify(report,null,2));fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));process.exitCode=report.passed?0:1;}})();

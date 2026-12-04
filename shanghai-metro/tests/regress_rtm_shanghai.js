'use strict';
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const {T,launch,loadRoute,artifactBaseline,waitForRuntime}=require('./lib/shmetro-browser');
const {attachGlDiagnostics}=require('./lib/webgl-diagnostics');
const {createServer}=require('./regress_gl_startup_probe');
const miniapp=process.argv.includes('--miniapp');
const stocks=[['full1','AC-01'],['full2','AC-02'],['full4','AC-05'],['full7','AC-09'],['full9','AC-10'],['full12','AC-09B'],['full13','AC-18']];
(async()=>{
  const output=path.join(T.SHOTS,'ignored','rtm-'+(miniapp?'miniapp':'ordinary'));fs.mkdirSync(output,{recursive:true});
  const report={passed:false,miniapp,routes:[],errors:[],limitations:['Desktop SwiftShader; mobile viewport simulation, no physical phone/Heybox host','AC-03 source atlas missing; existing L3 retained','Existing traction/audio simulation retained; source sound scripts are not executed']};
  const before=artifactBaseline();let browser,server,diagnostics;
  try{
    let url=T.PAGE_URL;if(miniapp){server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port+'/';}
    browser=await launch(miniapp?{width:844,height:390,dpr:2,isMobile:true,hasTouch:true}:{width:1280,height:720,dpr:1});const page=await browser.newPage();
    if(miniapp)await page.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36');
    diagnostics=await attachGlDiagnostics(page);page.on('pageerror',e=>report.errors.push(e.stack||e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
    await page.goto(url,{waitUntil:'load',timeout:180000});await waitForRuntime(page);
    for(const [id,stock] of [...stocks,['full1','AC-01']]){
      await loadRoute(page,id,{quality:'medium',seed:162601});
      await page.waitForFunction(()=>{let ready=true;window.__sim.train.group.traverse(o=>{const map=o.material&&o.material.map;if(map&&map.name.startsWith('rtm-shanghai-')){const im=map.image;if(!im||!im.width||im.complete===false)ready=false;}});return ready;},{timeout:60000});
      const row=await page.evaluate(({id,stock})=>{
        const S=window.__sim,t=S.train,expect=(b,m)=>{if(!b)throw new Error(m);};
        expect(t._rtmProfile&&t._rtmProfile.stock===stock,'Stock mismatch '+id);
        expect(t.cars.length===t.spec.cars,'Consist changed');expect(t.doorSets.every(s=>s.rtm&&s.rtm.leaves.length>=4),'Source doors missing');
        expect(t.doorSets.at(-1).rtm.tail,'Tail not reversed');
        expect(t.cars.every(c=>Number.isSafeInteger(c.operationalPaxCount)&&c.operationalPaxCount>=0),'Logical load missing');
        // L081：运行时座位网格来自源 seatPos + 实测座垫；每节「空位 + 已占座」必须等于源座位数。
        expect(t.doorSets.every(s=>Number.isFinite(s.rtm.deck)&&Array.isArray(s.rtm.seats)&&s.rtm.seats.length===16),'Deck/seat metadata missing');
        expect(t.cars.every(c=>Array.isArray(c.seatSpots)&&c.seatSpots.length+c.passengerCount.seated===t.doorSets[c.index].rtm.seats.length),'Runtime seat grid does not cover the source seats');
        expect(t.cars.every(c=>c.seatSpots.every(s=>Number.isFinite(s.bodyX)&&Number.isFinite(s.top)&&Math.abs(s.x)>0.5&&Math.sign(s.x)===s.side)),'Seat spot without measured cushion');
        const mass=t.totalMassKg(),total=t.totalPaxCount();
        for(const side of [-1,1])for(const amount of [0,.5,1,0]){t.doorSide=side;t.setDoorT(amount);for(const s of t.doorSets)for(const leaf of s.rtm.leaves){const wanted=leaf.side===side?amount:0;expect(Math.abs(leaf.mesh.position.z-leaf.delta[2]*wanted)<1e-7,'Wrong side/distance');}}
        expect(t.totalMassKg()===mass&&t.totalPaxCount()===total,'Door animation changed physical load');
        const ai=S.aiTrains.find(a=>!a.dead&&a.train&&a.train._rtmProfile&&a.train._liteInterior);
        if(ai){const t2=ai.train,root=t2.cars[0].group.children[0],count=t2.cars[0].group.children.length;expect(t2.ensureFullInterior(),'AI promotion failed');expect(!t2.ensureFullInterior(),'AI interior duplicated');expect(t2.cars[0].group.children[0]===root,'AI shell replaced');expect(t2.cars[0].group.children.length===count+1,'Generic interior overlaid');}
        const retained=[];t.group.traverse(o=>{if(o.material&&o.material.map&&o.material.map.name.startsWith('rtm-shanghai-'))retained.push(o.geometry,o.material,o.material.map);});
        window.__rtmDisposed=window.__rtmDisposed||0;for(const r of new Set(retained))r.addEventListener('dispose',()=>window.__rtmDisposed++);
        expect(window.__rtmDisposed===0,'Shared geometry/material/texture disposed on route switch');
        const car=t.cars[0].group,cam=S.camera.clone();
        // Station walls can cover the entire exterior camera. Render a clone of
        // the actual built car with the original environment and scene lights.
        const exteriorView=()=>{
          const scene=new S.scene.constructor();scene.environment=S.scene.environment;scene.background=S.scene.fog?S.scene.fog.color.clone():S.scene.background;
          for(const light of S.scene.children.filter(o=>o.isLight))scene.add(light.clone());
          const visual=car.clone(true);visual.position.set(0,0,0);visual.quaternion.identity();visual.scale.set(1,1,1);visual.updateMatrix();scene.add(visual);scene.updateMatrixWorld(true);
          cam.position.set(6.7,3.5,16.8);cam.lookAt(0,2.1,2.8);cam.updateMatrixWorld();S.renderer.render(scene,cam);
          const png=S.renderer.domElement.toDataURL('image/png').split(',')[1];scene.traverse(o=>{if(o.isLight&&o.shadow&&o.shadow.dispose)o.shadow.dispose();});scene.clear();return png;
        };
        const exterior=exteriorView();t.doorSide=1;t.setDoorT(1);const open=exteriorView();t.setDoorT(0);
        const eye=t.doorSets[0].rtm.eye,V2=car.position.clone().fromArray(eye),aim=V2.clone().add(car.position.clone().set(0,-.15,4));car.localToWorld(V2);car.localToWorld(aim);cam.position.copy(V2);cam.lookAt(aim);cam.updateMatrixWorld();
        S.renderer.render(S.scene,cam);const cab=S.renderer.domElement.toDataURL('image/png').split(',')[1];
        return{id,stock,mass,total,cars:t.cars.length,doorways:t._rtmProfile.doors,aiUpgraded:!!ai,disposed:window.__rtmDisposed,renderer:S.renderer.info.memory,exterior,open,cab};
      },{id,stock});
      // L081：玩家在 RTM 车厢内可就座、站起（源座位网格已接入）。
      const sit=await page.evaluate(()=>{const S=window.__sim,G=S.G;const wasPaused=G.paused;G.paused=false;G.s=S.path.stations[0].stopS;G.v=0;G.doorsOpen=true;G.doorT=1;G.stopState='dwell';S.advance(0.05);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyF'}));S.advance(0.05);const walked=!!(G.walk&&G.walk.active);const entered=walked&&S.walkInteractE()&&!!G.walk.inTrain;const sat=entered&&S.walkInteractE();const satState=entered?{seated:!!G.walk.inTrain.seated,side:G.walk.inTrain.seatSide,top:G.walk.inTrain.seatTop}:null;const stood=entered&&S.walkInteractE();G.walk=null;G.paused=wasPaused;return{walked,entered,sat,satState,stood};});
      assert.equal(sit.walked,true,id+' player cannot leave the cab on the platform');
      assert.equal(sit.entered,true,id+' player cannot enter the RTM car');assert.equal(sit.sat,true,id+' player cannot sit in the RTM car');assert.equal(sit.satState.seated,true,id+' seated state');assert.equal(sit.stood,true,id+' player cannot stand up');row.sit=sit;
      for(const view of ['exterior','open','cab']){const f=path.join(output,id+'-'+report.routes.length+'-'+view+'.png');fs.writeFileSync(f,Buffer.from(row[view],'base64'));delete row[view];row[view+'File']=f;}
      report.routes.push(row);console.log('[PASS] '+id+' '+stock+' mass='+row.mass);
    }
    // Unmapped existing imports remain available after repeated cache reuse.
    for(const id of ['full3','full16']){await loadRoute(page,id,{quality:'low'});assert.equal(await page.evaluate(()=>window.__sim.train._rtmProfile),null);}
    report.gl=await diagnostics.snapshot();assert.equal(report.gl.errorCount,0);assert.equal(report.gl.driverErrorCount,0);assert.deepEqual(report.errors,[]);assert.deepEqual(artifactBaseline(),before);report.passed=true;
  }catch(e){report.failure=e.stack;process.exitCode=1;}
  finally{if(diagnostics)report.gl=await diagnostics.snapshot();if(browser)await browser.close();if(server)server.close();fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,miniapp,output,failure:report.failure,routes:report.routes.length}));}
})();

/* shLCD V2024.5, Jeffreyg1228 / Lyt — AWT→Canvas host adapter.
 * The original drawing functions live in generated 51_l16_lcd_data.js.
 * A train owns exactly two canvases/textures; no GPU object crosses train/scenes.
 * No timers, event listeners or active-train registry. Simulation dt drives cycles. */
const L16_LCD = (function () {
  'use strict';
  let original = null, fontPromise = null;
  let fontReport = { status: 'not_loaded', failures: [] };

  class LcdColor {
    constructor(r, g, b, a) {
      if (b == null) {
        const n = Number(r) >>> 0;
        this.r = n >>> 16 & 255; this.g = n >>> 8 & 255; this.b = n & 255;
        this.a = g === true ? (n >>> 24 & 255) / 255 : 1;
      } else {
        this.r = Math.round(r * 255); this.g = Math.round(g * 255); this.b = Math.round(b * 255);
        this.a = a == null ? 1 : a;
      }
    }
    getRed() { return this.r; }
    getGreen() { return this.g; }
    getBlue() { return this.b; }
    css() { return 'rgba(' + this.r + ',' + this.g + ',' + this.b + ',' + this.a + ')'; }
  }
  for (const [name, hex] of Object.entries({ WHITE:0xffffff, BLACK:0, GRAY:0x808080, LIGHT_GRAY:0xc0c0c0, DARK_GRAY:0x404040, RED:0xff0000 })) LcdColor[name] = new LcdColor(hex);

  class LcdFont {
    constructor(family, weight, size = 12) { this.family = family; this.weight = weight; this.size = size; }
    deriveFont(size) { return new LcdFont(this.family, this.weight, size); }
    css() { return this.weight + ' ' + this.size + 'px "' + this.family + '", sans-serif'; }
  }
  const TextUtil = {
    getNonExtraParts: s => String(s == null ? '' : s).split('||')[0],
    getExtraParts: s => String(s == null ? '' : s).split('||').slice(1).join('||'),
    isCjk: s => /[\u2e80-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/.test(String(s)),
    getCjkParts(s) { return this.getNonExtraParts(s).split('|').filter(x => this.isCjk(x)).join(' '); },
    getNonCjkParts(s) { return this.getNonExtraParts(s).split('|').filter(x => !this.isCjk(x)).join(' '); }
  };
  class LcdTransform {
    setToRotation(angle, x, y) {
      const c = Math.cos(angle), s = Math.sin(angle);
      this.values = [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
    }
  }
  class Graphics {
    constructor(ctx) { this.ctx = ctx; this.font = new LcdFont('L16Roboto', 'normal'); }
    setColor(c) { this.ctx.fillStyle = this.ctx.strokeStyle = c.css(); }
    setFont(f) { this.font = f; this.ctx.font = f.css(); }
    getFont() { return this.font; }
    getFontMetrics(f = this.font) {
      const ctx = this.ctx, previous = ctx.font;
      ctx.font = f.css();
      const m = ctx.measureText('Hg国');
      ctx.font = previous;
      const ascent = m.fontBoundingBoxAscent || m.emHeightAscent || f.size * 0.9;
      const descent = m.fontBoundingBoxDescent || m.emHeightDescent || f.size * 0.23;
      const measure = text => { const old = ctx.font; ctx.font = f.css(); const w = ctx.measureText(String(text == null ? '' : text)).width; ctx.font = old; return w; };
      return { getAscent: () => ascent, getDescent: () => descent, getHeight: () => ascent + descent, stringWidth: measure, charWidth: measure };
    }
    fillRect(x,y,w,h) { this.ctx.fillRect(x,y,w,h); }
    drawString(text,x,y) { this.ctx.fillText(String(text == null ? '' : text),x,y); }
    fillPolygon(xs,ys,n) {
      const c=this.ctx; c.beginPath(); c.moveTo(xs[0],ys[0]);
      for(let i=1;i<n;i++) c.lineTo(xs[i],ys[i]); c.closePath(); c.fill();
    }
    fillOval(x,y,w,h) { const c=this.ctx; c.beginPath(); c.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2); c.fill(); }
    drawLine(x,y,u,v) { const c=this.ctx; c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke(); }
    roundPath(x,y,w,h,aw,ah) {
      const c=this.ctx, rx=Math.min(aw/2,w/2), ry=Math.min(ah/2,h/2);
      c.beginPath(); c.moveTo(x+rx,y); c.lineTo(x+w-rx,y); c.quadraticCurveTo(x+w,y,x+w,y+ry);
      c.lineTo(x+w,y+h-ry); c.quadraticCurveTo(x+w,y+h,x+w-rx,y+h);
      c.lineTo(x+rx,y+h); c.quadraticCurveTo(x,y+h,x,y+h-ry);
      c.lineTo(x,y+ry); c.quadraticCurveTo(x,y,x+rx,y); c.closePath();
    }
    fillRoundRect(...a) { this.roundPath(...a); this.ctx.fill(); }
    drawRoundRect(...a) { this.roundPath(...a); this.ctx.stroke(); }
    getTransform() { return this.ctx.getTransform(); }
    transform(at) { this.ctx.transform(...at.values); }
    setTransform(at) { this.ctx.setTransform(at); }
  }
  function drawLongText(g,str,x,y,breakWidth) {
    const fm=g.getFontMetrics(), tokens=String(str).match(/[\u2e80-\u9fff\uf900-\ufaff]|[^\S\n]+|[^\s\u2e80-\u9fff\uf900-\ufaff]+|\n/g)||[];
    const lines=[]; let line='';
    for(const token of tokens) {
      if(token==='\n') { lines.push(line); line=''; continue; }
      if(line && fm.stringWidth(line+token)>breakWidth) { lines.push(line.trimEnd()); line=token.trimStart(); }
      else line+=token;
    }
    if(line || !lines.length) lines.push(line);
    lines.forEach((text,i)=>g.drawString(text,x,y+i*fm.getAscent()));
    return fm.getDescent()+(lines.length-1)*fm.getAscent();
  }
  function source() {
    if(!original) original=l16CreateOriginalLcd({ Color:LcdColor, TextUtil, AffineTransform:LcdTransform, drawLongText, Resources:{
      idr: x=>x, readFont: file=>new LcdFont(file.includes('roboto/')?'L16Roboto':'L16SourceHanSansCN',file.includes('-bold.')?'bold':'normal'),
      getMTRVersion: ()=>'Canvas2D port', getNTEVersion: ()=>'AWT adapter', getNTEVersionInt: ()=>402
    }});
    return original;
  }

  function ensureFonts() {
    if(fontPromise) return fontPromise;
    fontReport={status:'loading',failures:[]};
    if(typeof FontFace==='undefined' || typeof document==='undefined' || !document.fonts) {
      fontReport={status:'fallback',failures:['FontFace API unavailable; using sans-serif fallback']};
      if(typeof console!=='undefined') console.warn('[L16 LCD] '+fontReport.failures[0]);
      return fontPromise=Promise.resolve(fontReport);
    }
    fontPromise=Promise.all(L16_LCD_DATA.fonts.map(async item=>{
      try { const face=await new FontFace(item.family,'url("'+item.url+'")',{weight:item.weight}).load(); document.fonts.add(face); return null; }
      catch(error) { return item.file+': '+String(error && error.message || error); }
    })).then(results=>{
      const failures=results.filter(Boolean); fontReport={status:failures.length?'fallback':'loaded',failures};
      if(failures.length && typeof console!=='undefined') console.warn('[L16 LCD] Original font load failed; fallback active: '+failures.join('; '));
      return fontReport;
    });
    return fontPromise;
  }
  function isL16(train) { return !!(train && train.line && train.line.model==='L16'); }
  function color(value) {
    if(value instanceof LcdColor) return value;
    if(value && value.isColor) { const c=value.clone(); if(c.convertLinearToSRGB) c.convertLinearToSRGB(); return new LcdColor(c.getHex()); }
    if(typeof value==='string') return new LcdColor(parseInt(value.replace(/^#/,''),16)||0);
    return new LcdColor(Number(value)||0);
  }
  function stationName(st) { return typeof st==='string'?st:String(st && (st.stationName || st.zh || st.name) || '未知车站') + (st && st.en?'|'+st.en:''); }
  // An explicit current-service plan is authoritative, even when it is empty.
  // Normalize to membership only; station travel order is applied exactly once below.
  function stopMembership(plan,count) {
    let values;
    if(Array.isArray(plan)) {
      if(plan.every(value=>typeof value==='boolean')) return new Set(plan.flatMap((value,index)=>value && index<count?[index]:[]));
      values=plan;
    } else if(Object.prototype.toString.call(plan)==='[object Set]') values=Array.from(plan);
    else return null;
    return new Set(values.filter(index=>Number.isInteger(index) && index>=0 && index<count));
  }
  function serviceMembership(service,count) {
    if(!service) return null;
    const served=stopMembership(service.served,count);
    if(served!==null) return served;
    return Array.isArray(service.stops)?stopMembership(service.stops.map(stop=>stop.idx),count):null;
  }
  function routeSnapshot(train) {
    const route=train.route||{}, def=route.def||{}, stations=route.stations||[];
    // Never project the player's global G onto an AI train.
    const player=train.isPlayer && typeof G!=='undefined'?G:null;
    const ai=!train.isPlayer?train.ai||null:null;
    const motion=train._l16Motion||{};
    const state=player||ai||train;
    const service=player?player.activeService:ai?ai.service:train.activeService||train.service;
    const direction=Number(ai && ai.dir || train.dir || service && service.dir || 1);
    const reverse=direction<0;
    const kind=player && player.serviceKind || ai && ai.serviceKind || train.serviceKind;
    const ordinary=!!(kind && kind!=='大站车');
    let plan=serviceMembership(service,stations.length);
    if(plan===null && player) plan=stopMembership(player.stopPlan,stations.length);
    if(plan===null && !ordinary) plan=stopMembership(train.stopPlan,stations.length);
    if(plan===null && ordinary) plan=new Set(stations.map((_,index)=>index));
    if(plan===null) plan=stopMembership(def.stopPlan,stations.length);
    let selected=stations.map((st,index)=>({st,index})).filter(({st,index})=>plan===null?st.served!==false:plan.has(index));
    if(reverse) selected.reverse();
    let destination=train.destination || ai && (ai.destZh || ai.dest) || player && player.destZh;
    if(destination) {
      const name=typeof destination==='string'?destination:destination.zh||destination.stationName||destination.name;
      const end=selected.findIndex(({st})=>(st.zh||st.stationName||st.name)===name);
      if(end>=0) selected=selected.slice(0,end+1);
    }
    if(!selected.length) return {routeInfo:null,status:'no_route',nextIndex:0,reversed:reverse,doorOpenInfo:null,manualAllowed:true,manual:!player || !player.ato};
    const s=Number.isFinite(state.s)?state.s:Number(motion.s)||0;
    const v=Number.isFinite(state.v)?Math.abs(state.v):Math.abs(Number(motion.v)||0);
    let target=Number.isInteger(state.targetIdx)?state.targetIdx:Number.isInteger(state.idx)?state.idx:null;
    if(target==null) {
      const found=selected.find(({st})=>Number.isFinite(st.stopS) && direction*(st.stopS-s)>=-5);
      target=(found||selected[selected.length-1]).index;
    }
    let nextIndex=selected.findIndex(item=>item.index===target);
    if(nextIndex<0) {
      nextIndex=selected.findIndex(item=>reverse?item.index<=target:item.index>=target);
      if(nextIndex<0) nextIndex=selected.length-1;
    }
    const stop=selected[nextIndex].st;
    const near=Number.isFinite(stop.stopS) && Math.abs(stop.stopS-s)<8;
    const stopped=['stop','dwell','opening','boarding','warning','closing','locked'].includes(state.stopState||state.state||'');
    let status=train.l16Status || (v<0.5 && (stopped || near)?'arrived':'on_route');
    if(state.state==='originQueue') status='waiting_for_departure';
    const info={
      routeName:(train.line.nameZh || train.line.name || '16号线')+'|'+(train.line.nameEn||'Line 16')+'||{16}',
      routeColor:color(train.line.color||0x98d1c0),
      destination:stationName(destination && typeof destination==='object'?destination:selected[selected.length-1].st),
      lastRouteDestination:null, nextRouteInfo:train.l16NextRouteInfo||null, circularState:'NONE',
      depotName:train.depotName||'车厂|Depot',
      stationInfoList:selected.map(({st,index})=>({
        stationName:stationName(st), interchangeInfo:interchanges(st,train.line),
        platformName:st.platformName!=null?String(st.platformName):st.platformNumber!=null?String(st.platformNumber):'',
        platformDwellTime:service && Array.isArray(service.stops) && service.stops.some(stop=>stop.idx===index && Number.isFinite(stop.dwell))?service.stops.find(stop=>stop.idx===index).dwell:st.dwell||def.dwell||30, reverseAtPlatform:!!st.reverseAtPlatform, sourceIndex:index
      }))
    };
    if(status==='returning_to_depot') {
      info.stationInfoList=[info.stationInfoList[info.stationInfoList.length-1],{stationName:info.depotName,interchangeInfo:[],platformName:'',platformDwellTime:0}];
      nextIndex=1;
    } else if(status==='waiting_for_departure' || status==='leaving_depot') nextIndex=0;
    const opening=!!(state.doorsOpen || train.doorOpen || train.doorT>0.01);
    const doorOpenInfo=opening?doorWarnings(train,state):null;
    return {routeInfo:info,status,nextIndex,reversed:reverse,doorOpenInfo,manualAllowed:train.manualAllowed!==false,manual:player?!player.ato:!!train.isCurrentlyManual};
  }
  function interchanges(st,line) {
    const raw=st.interchangeInfo || st.tr || st.transfer || st.transfers || [];
    return (Array.isArray(raw)?raw:[]).map(item=>{
      if(item && typeof item==='object') return {name:(item.name||item.zh)?(item.name||item.zh)+(item.en?'|'+item.en:''):(item.badge+'号线|Line '+item.badge),color:color(item.color||0x808080),isConnectingStation:!!item.isConnectingStation};
      const label=String(item),badge=label.replace(/号线$/,'');
      let other=null;
      if(typeof LINES!=='undefined') {
        const lines=Array.isArray(LINES)?LINES:Object.values(LINES);
        other=lines.find(x=>String(x.badge)===badge || x.name===label || x.name===badge);
      }
      const name=other?(other.name||label)+'|'+(other.en||other.nameEn||other.name||label):/^\d+$/.test(badge)?badge+'号线|Line '+badge:label;
      return {name,color:color(other && other.color||0x808080),isConnectingStation:false};
    }).filter(item=>TextUtil.getCjkParts(item.name)!==TextUtil.getCjkParts(line.name||'16号线'));
  }
  // Original mtr_util.getDoorOpenInfo semantics: a wholly closed side is normal.
  function doorWarnings(train,state = train) {
    const n=train.carCount||train.cars && train.cars.length||0;
    if(!Array.isArray(train.doorLeftOpen) || !Array.isArray(train.doorRightOpen)) {
      const ids=(state.isolatedDoors || train.isolatedDoors || []).slice();
      if(state.fault && state.fault.caseId==='door_jam' && state.fault.doorId) ids.push(state.fault.doorId);
      const cars=[...new Set(ids.map(id=>Number(String(id).split('-')[0])-1).filter(index=>Number.isInteger(index) && index>=0 && index<n))].sort((a,b)=>a-b);
      return cars.length?cars.flatMap(index=>[index,train.doorSide<0]):null;
    }
    let both=[],left=[],right=[];
    for(let i=0;i<n;i++) {
      if(!train.doorLeftOpen[i]) {left.push(i,false);both.push(i,false);}
      if(!train.doorRightOpen[i]) {right.push(i,true);both.push(i,true);}
    }
    if(left.length===n*2 && right.length===n*2) return null;
    if(left.length===n*2) return right;
    if(right.length===n*2) return left;
    return both;
  }
  function cycle(parts) { return {parts,index:0,time:0}; }
  function tickCycle(c,dt) {
    if(!c) return; c.time+=dt;
    const total=c.parts.reduce((n,p)=>n+p[1],0); if(total>0 && c.time>=total) c.time%=total;
    let guard=0; while(c.time>=c.parts[c.index][1] && guard++<c.parts.length+1) {c.time-=c.parts[c.index][1];c.index=(c.index+1)%c.parts.length;}
  }
  function value(c) { return c?c.parts[c.index][0]:null; }
  function setTrackers(d,snapshot) {
    const cfg=L16_LCD_DATA.config;
    if(['arrived','waiting_for_departure','returning_to_depot','no_route'].includes(snapshot.status)) d.right=null;
    else if(!d.right) d.right=cycle([['coming_next',cfg.rightPartScreenCycle.comingNext],['full_route_map',cfg.rightPartScreenCycle.fullRouteMap]]);
    if((!d.right && snapshot.status!=='waiting_for_departure') || (d.right && value(d.right)!=='full_route_map')) d.map=null;
    else if(!d.map) d.map=cycle([[true,cfg.fullRouteMapCjkCycle.cjk],[false,cfg.fullRouteMapCjkCycle.nonCjk]]);
  }
  function advanceTrackers(d,dt,snapshot) {
    setTrackers(d,snapshot);
    // Split at actual boundaries so one large dt agrees with many small ticks,
    // including the independent CJK cycle started when the map first appears.
    const cfg=L16_LCD_DATA.config;
    const periods=[cfg.leftPartCjkCycle.cjk+cfg.leftPartCjkCycle.nonCjk,cfg.rightPartScreenCycle.comingNext+cfg.rightPartScreenCycle.fullRouteMap,cfg.fullRouteMapCjkCycle.cjk+cfg.fullRouteMapCjkCycle.nonCjk];
    if(periods.every(p=>Number.isFinite(p) && p>0) && dt>60 && periods[0]===10 && periods[1]===15 && periods[2]===10) dt=30+dt%30;
    while(dt>1e-9) {
      const active=[d.left,d.right,d.map].filter(Boolean);
      const step=Math.min(dt,...active.map(c=>c.parts[c.index][1]-c.time));
      if(step<=0) break;
      active.forEach(c=>tickCycle(c,step)); dt-=step; setTrackers(d,snapshot);
    }
  }
  function paint(d,snapshot,force) {
    if(d.disposed) return false;
    const key=JSON.stringify([snapshot,value(d.left),value(d.right),value(d.map)]);
    if(!force && key===d.paintKey) return false;
    const draw=source().drawScreen;
    for(let side=0;side<d.screens.length;side++) {
      const screen=d.screens[side], canvas=screen.canvas, c=screen.ctx;
      c.setTransform(canvas.width/screen.width,0,0,canvas.height/screen.height,0,0);
      c.textBaseline='alphabetic'; c.textAlign='left';
      draw(screen.width,screen.height,new Graphics(c),snapshot.routeInfo,snapshot.doorOpenInfo,snapshot.nextIndex,snapshot.status,value(d.left),value(d.map),value(d.right),side===0?snapshot.reversed:!snapshot.reversed,snapshot.manualAllowed,snapshot.manual);
      screen.texture.needsUpdate=true;
    }
    d.paintKey=key; d.paintCount++; d.snapshot=snapshot; return true;
  }
  function makeScreen(slot) {
    const canvas=document.createElement('canvas'), width=slot.texArea[2], height=slot.texArea[3];
    canvas.width=Math.ceil(width); canvas.height=Math.ceil(height);
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('L16 LCD needs Canvas2D');
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace; texture.minFilter=THREE.LinearFilter; texture.magFilter=THREE.LinearFilter; texture.generateMipmaps=false;
    return {canvas,ctx,texture,width,height};
  }
  function createDisplays(train) {
    const cfg=L16_LCD_DATA.config;
    const d={screens:L16_LCD_DATA.slots.slots.map(makeScreen),cars:new Map(),left:cycle([[true,cfg.leftPartCjkCycle.cjk],[false,cfg.leftPartCjkCycle.nonCjk]]),right:null,map:null,acc:0,dirty:true,disposed:false,paintCount:0,fontStatus:fontReport.status};
    train._l16Displays=d;
    // The Promise holds only this detachable token. dispose clears its owner,
    // so even a stalled FontFace load cannot retain a retired train/scene.
    const token={owner:train}; d.fontToken=token;
    ensureFonts().then(finishFontLoad.bind(null,token)); d.fontStatus=fontReport.status;
    return d;
  }
  function finishFontLoad(token,report) {
    const active=token.owner; token.owner=null;
    const d=active && active._l16Displays;
    if(!d || d.disposed || d.fontToken!==token) return;
    d.fontStatus=report.status; d.fontFailures=report.failures.slice(); d.dirty=true;
    const snapshot=routeSnapshot(active); setTrackers(d,snapshot); paint(d,snapshot,true); d.dirty=false;
  }
  function slotGeometry(slot,carIndex,carCount) {
    const positions=[],uvs=[],indices=[];
    const transform=typeof l16TransformPoint==='function'?p=>l16TransformPoint(p,carIndex,carCount):null;
    if(!transform) throw new Error('l16TransformPoint is required to align original LCD slots with 16A02 model');
    for(const offset of slot.offsets) for(const quad of slot.pos) {
      const start=positions.length/3;
      for(const p of quad) {
        const q=transform([p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]]);
        positions.push(...(Array.isArray(q)?q:[q.x,q.y,q.z]));
      }
      // NTE DisplayHelper quad order: upper-left, lower-left, lower-right, upper-right.
      uvs.push(0,1,0,0,1,0,1,1); indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3)); geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2)); geo.setIndex(indices); geo.computeVertexNormals();
    // The original atlas panel and this live overlay share the source plane. Move it 2mm into the cabin so depth no longer depends on polygonOffset alone.
    const position=geo.attributes.position, normal=geo.attributes.normal, clearance=0.002;
    for(let i=0;i<position.count;i++) position.setXYZ(i,position.getX(i)+normal.getX(i)*clearance,position.getY(i)+normal.getY(i)*clearance,position.getZ(i)+normal.getZ(i)*clearance);
    position.needsUpdate=true; geo.computeBoundingBox(); geo.computeBoundingSphere(); return geo;
  }
  function build(train,g,i) {
    if(!isL16(train)) return null;
    const d=train._l16Displays && !train._l16Displays.disposed?train._l16Displays:createDisplays(train);
    if(d.cars.has(i)) return d.cars.get(i);
    const meshes=L16_LCD_DATA.slots.slots.map((slot,index)=>{
      // The source winding faces the cabin; do not draw a second, reversed copy through the zero-thickness panel.
      const material=new THREE.MeshBasicMaterial({map:d.screens[index].texture,side:THREE.FrontSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
      const mesh=new THREE.Mesh(slotGeometry(slot,i,train.carCount||train.cars.length),material);
      mesh.name='l16_'+slot.name+'_'+i; mesh.userData.noMerge=true; g.add(mesh); return mesh;
    });
    const car={meshes}; d.cars.set(i,car); update(train); return car;
  }
  function update(train) {
    if(!isL16(train) || !train._l16Displays || train._l16Displays.disposed) return false;
    const d=train._l16Displays, snapshot=routeSnapshot(train);
    setTrackers(d,snapshot); const painted=paint(d,snapshot,true); d.dirty=false; return painted;
  }
  function tick(train,dt) {
    if(!isL16(train) || !train._l16Displays || train._l16Displays.disposed) return false;
    const d=train._l16Displays; dt=Number.isFinite(dt)?Math.max(0,dt):0;
    advanceTrackers(d,dt,d.snapshot);
    d.acc+=dt; if(!d.dirty && d.acc<0.2) return false; d.acc%=0.2;
    const snapshot=routeSnapshot(train); setTrackers(d,snapshot);
    const painted=paint(d,snapshot,d.dirty); d.dirty=false; return painted;
  }
  function dispose(train) {
    const d=train && train._l16Displays; if(!d || d.disposed) return;
    d.disposed=true; d.fontToken.owner=null;
    for(const car of d.cars.values()) for(const mesh of car.meshes) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
    for(const screen of d.screens) { screen.texture.dispose(); screen.canvas.width=1; screen.canvas.height=1; }
    d.cars.clear(); d.screens.length=0; train._l16Displays=null;
  }
  return {build,tick,update,dispose,routeSnapshot,doorWarnings,Graphics,source,ensureFonts,getFontReport:()=>fontReport};
})();
function l16BuildDisplays(train,g,i) { return L16_LCD.build(train,g,i); }
function l16TickDisplays(train,dt) { return L16_LCD.tick(train,dt); }
function l16UpdateDisplayRoute(train) { return L16_LCD.update(train); }
function l16DisposeDisplays(train) { return L16_LCD.dispose(train); }

/* 生成无 eval / 无 Function() / 无 WASM 的纯 JS libopus 1.4 Ogg Opus 解码器（public/assets/opus-dec.js）
   —— 用于小黑盒严苛 CSP 下 iOS / 鸿蒙等不支持原生 WebAudio Ogg Opus decodeAudioData 的宿主兜底 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const miniappRoot = path.resolve(here, '..');
const nasmPath = path.join(miniappRoot, 'node_modules', 'opusscript', 'build', 'opusscript_native_nasm.js');
const outRel = 'assets/opus-dec.js';
const outPath = path.join(miniappRoot, 'public', outRel);

if (!fs.existsSync(nasmPath)) {
  throw new Error('未找到 opusscript/build/opusscript_native_nasm.js，请先在 miniapp/ 执行 npm install');
}
if (Buffer.byteLength(outRel, 'utf8') > 28) {
  throw new Error(`短路径超长：${outRel}`);
}

let nasm = fs.readFileSync(nasmPath, 'utf8');

const zbStart = nasm.indexOf('function zb(a,b,c,d,e,f){');
const zbEnd = zbStart >= 0 ? nasm.indexOf('function Ab(a,b){', zbStart) : -1;
if (zbStart < 0 || zbEnd <= zbStart) {
  throw new Error('未定位到 Emscripten craftInvokerFunction zb()，opusscript 版本可能不匹配');
}
const staticZb =
  'function zb(a,b,c,d,e,f){' +
  'var k=b.length;2>k&&M("argTypes array size mismatch!");' +
  'var h=null!==b[1]&&null!==c,l=!1;' +
  'for(var i=1;i<k;++i)if(null!==b[i]&&void 0===b[i].N){l=!0;break}' +
  'var n="void"!==b[0].name,exp=k-2;' +
  'return function(){' +
  'if(arguments.length!==exp)M("function "+a+" called with "+arguments.length+" arguments, expected "+exp+" args!");' +
  'var dtors=l?[]:null,wArgs=[e];' +
  'if(h)wArgs.push(b[1].toWireType(dtors,this));' +
  'for(var j=0;j<exp;++j)wArgs.push(b[j+2].toWireType(dtors,arguments[j]));' +
  'var rv=d.apply(null,wArgs);' +
  'if(l)xb(dtors);else{var wi=1;for(var j=h?1:2;j<k;++j){var wv=wArgs[wi++];null!==b[j].N&&b[j].N(wv)}}' +
  'if(n)return b[0].fromWireType(rv)' +
  '}}';
nasm = nasm.slice(0, zbStart) + staticZb + nasm.slice(zbEnd);

const ybStart = nasm.indexOf('function yb(a){var b=Function;');
const ybEnd = ybStart >= 0 ? nasm.indexOf('function zb(', ybStart) : -1;
if (ybStart >= 0 && ybEnd > ybStart) {
  nasm = nasm.slice(0, ybStart) + 'function yb(){throw new Error("csp-no-eval");}' + nasm.slice(ybEnd);
}

if (/var\s+b\s*=\s*Function\b/.test(nasm) || /new\s+Function\b/.test(nasm) || /\beval\s*\(/.test(nasm)) {
  throw new Error('CSP 安全检查失败：修补后仍存在动态代码生成调用');
}

const bundle = `(function(global){
var module={exports:{}},exports=module.exports,process=undefined,require=undefined;
${nasm}
var factory=module.exports;
var mod=null,inPtr=0,outPtr=0,outU16=null;
var MAX_PKT=4096,MAX_SAMPLES=24000*60/1000;
function ensureMem(){
  if(mod) return;
  mod=factory();
  inPtr=mod._malloc(MAX_PKT);
  outPtr=mod._malloc(MAX_SAMPLES*4);
  outU16=mod.HEAPU16.subarray(outPtr>>1,(outPtr>>1)+MAX_SAMPLES*2);
}
function parseOggOpus(bytes){
  var packets=[],cur=[],curLen=0,i=0,preSkip=0,channels=1,gainDb=0,lastGp=-1;
  while(i+27<=bytes.length){
    if(bytes[i]!==0x4f||bytes[i+1]!==0x67||bytes[i+2]!==0x67||bytes[i+3]!==0x53) break;
    var lo=(bytes[i+6]|(bytes[i+7]<<8)|(bytes[i+8]<<16)|(bytes[i+9]<<24))>>>0;
    var hi=(bytes[i+10]|(bytes[i+11]<<8)|(bytes[i+12]<<16)|(bytes[i+13]<<24))>>>0;
    var gp=(hi===0xffffffff&&lo===0xffffffff)?-1:(hi*4294967296+lo);
    var segCount=bytes[i+26],segStart=i+27,bodyPos=segStart+segCount;
    var hasAudioPkt=false;
    for(var s=0;s<segCount;s++){
      var sl=bytes[segStart+s];
      if(sl>0){cur.push(bytes.subarray(bodyPos,bodyPos+sl));curLen+=sl;bodyPos+=sl;}
      if(sl<255){
        var pkt=new Uint8Array(curLen),off=0;
        for(var c=0;c<cur.length;c++){pkt.set(cur[c],off);off+=cur[c].length;}
        cur=[];curLen=0;
        if(pkt.length>=8&&pkt[0]===0x4f&&pkt[1]===0x70&&pkt[2]===0x75&&pkt[3]===0x73&&pkt[4]===0x48&&pkt[5]===0x65&&pkt[6]===0x61&&pkt[7]===0x64){
          channels=pkt[9]||1;preSkip=pkt[10]|(pkt[11]<<8);
          var gRaw=pkt[16]|(pkt[17]<<8);gainDb=(gRaw>=32768?gRaw-65536:gRaw)/256;
        }else if(pkt.length>=8&&pkt[0]===0x4f&&pkt[1]===0x70&&pkt[2]===0x75&&pkt[3]===0x73&&pkt[4]===0x54&&pkt[5]===0x61&&pkt[6]===0x67&&pkt[7]===0x73){
        }else if(pkt.length>0){packets.push(pkt);hasAudioPkt=true;}
      }
    }
    if(hasAudioPkt&&gp>=0) lastGp=gp;
    i=bodyPos;
  }
  return {packets:packets,channels:channels,preSkip:preSkip,gainDb:gainDb,lastGp:lastGp};
}
global.__METRO_OPUS_DECODE_OGG__=function(bytes){
  ensureMem();
  var parsed=parseOggOpus(bytes);
  if(!parsed.packets.length) throw new Error('empty-ogg-opus');
  var gain=parsed.gainDb?Math.pow(10,parsed.gainDb/20):1;
  var scale=gain/32768;
  var handler=new mod.OpusScriptHandler(24000,1,2048);
  var chunks=[],total=0;
  try{
    for(var p=0;p<parsed.packets.length;p++){
      var pkt=parsed.packets[p];
      if(pkt.length>MAX_PKT) continue;
      mod.HEAPU8.set(pkt,inPtr);
      var n=handler._decode(inPtr,pkt.length,outPtr);
      if(n<=0) continue;
      var f32=new Float32Array(n);
      for(var k=0;k<n;k++){
        var v=(outU16[k*2]&255)|((outU16[k*2+1]&255)<<8);
        if(v>=32768) v-=65536;
        f32[k]=v*scale;
      }
      chunks.push(f32);total+=n;
    }
  }finally{
    mod.OpusScriptHandler.destroy_handler(handler);
  }
  var skip=Math.round(parsed.preSkip*24000/48000);
  var outLen=Math.max(0,total-skip);
  if(parsed.lastGp>=0){
    var maxOut=Math.max(0,Math.round(parsed.lastGp*24000/48000)-skip);
    if(maxOut>0&&maxOut<outLen) outLen=maxOut;
  }
  var pcm=new Float32Array(outLen);
  var wp=0,skipped=0;
  for(var c=0;c<chunks.length&&wp<outLen;c++){
    var ch=chunks[c];
    if(skipped+ch.length<=skip){skipped+=ch.length;continue;}
    var st=Math.max(0,skip-skipped);
    skipped+=st;
    var avail=Math.min(ch.length-st,outLen-wp);
    pcm.set(ch.subarray(st,st+avail),wp);
    wp+=avail;
  }
  return {pcm:pcm,sampleRate:24000,channels:1};
};
})(typeof window!=='undefined'?window:globalThis);
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const tmpPath = outPath + '.tmp.js';
fs.writeFileSync(tmpPath, bundle, 'utf8');
fs.renameSync(tmpPath, outPath);
const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`[opus-dec] wrote ${outRel} (${kb} KB, CSP-safe pure-JS libopus 1.4)`);

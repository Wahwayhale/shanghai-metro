/* ------------------------------------------------------------------
   端到端回归：真声报站 + 时机不截断 + 大小交路/大站车/方向选择
   over file:/// in headless Chromium
   ------------------------------------------------------------------ */
const assert = require('assert');
const puppeteer = require('puppeteer-core');
const path = require('path');
const { CHROME, ROOT } = require('./testenv');

const FILE_URL = 'file:///' + path.resolve(ROOT, '上海地铁模拟驾驶.html').replace(/\\/g, '/');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: 1280, height: 720 }
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__ttsCalls = 0;
    try {
      if (window.speechSynthesis && typeof window.speechSynthesis.speak === 'function') {
        const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
        window.speechSynthesis.speak = (...args) => {
          window.__ttsCalls++;
          return orig(...args);
        };
      }
    } catch (e) {}
  });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errs.push('console.error: ' + msg.text());
  });

  await page.goto(FILE_URL, { waitUntil: 'load', timeout: 120000 });
  await new Promise(r => setTimeout(r, 1800));

  const waitDriving = async () => {
    for (let i = 0; i < 90; i++) {
      await new Promise(r => setTimeout(r, 400));
      if (await page.evaluate(() => window.__sim && window.__sim.G.mode === 'driving')) return;
    }
    throw new Error('timeout waiting driving');
  };

  /* 场景 A：2号线全线简报展示大小交路 + 方向选择 + 启动小交路反向 */
  const full2Idx = await page.evaluate(() => window.__sim.routes.findIndex(r => r.id === 'full2'));
  assert(full2Idx >= 0, 'full2 route present');
  await page.evaluate(i => {
    document.querySelector(`.route-card[data-i="${i}"]`).click();
  }, full2Idx);
  await new Promise(r => setTimeout(r, 200));
  await page.click('#startBtn');
  await new Promise(r => setTimeout(r, 250));

  const briefInit = await page.evaluate(() => ({
    svcBtns: [...document.querySelectorAll('#brServiceGroup button')].map(b => b.dataset.v),
    dirBtns: [...document.querySelectorAll('#brDirGroup button')].map(b => b.dataset.v),
    paHint: document.getElementById('brPaHint').textContent,
    stopsStd: document.getElementById('brStops').textContent
  }));
  assert(briefInit.svcBtns.includes('std') && briefInit.svcBtns.includes('short_gl'), '2号线简报应含大/小交路: ' + JSON.stringify(briefInit));
  assert(briefInit.dirBtns.includes('fwd') && briefInit.dirBtns.includes('rev'), '2号线简报应含正反方向');
  assert(briefInit.paHint.includes('真声 MP3'), '简报应提示真声 MP3 覆盖: ' + briefInit.paHint);

  /* 点选小交路 + 反向，校验里程与停站数实时刷新，并进入驾驶 */
  await page.click('#brServiceGroup button[data-v="short_gl"]');
  await page.click('#brDirGroup button[data-v="rev"]');
  await new Promise(r => setTimeout(r, 150));
  const briefShort = await page.evaluate(() => ({
    sub: document.getElementById('brSub').textContent,
    stops: document.getElementById('brStops').textContent
  }));
  assert(briefShort.sub.includes('小交路') && briefShort.sub.includes('广兰路 → 淞虹路'), '小交路反向起讫: ' + briefShort.sub);
  assert(briefShort.stops === '18 站', '广兰路↔淞虹路应为 18 站间: ' + briefShort.stops);

  await page.click('#brGo');
  await waitDriving();
  await new Promise(r => setTimeout(r, 500));

  const shortDriven = await page.evaluate(() => {
    const S = window.__sim;
    return {
      serviceKind: S.G.serviceKind,
      reverse: S.G.reverse,
      st0: S.path.stations[0].zh,
      stLast: S.path.stations[S.path.stations.length - 1].zh,
      hudService: document.getElementById('hudService').textContent
    };
  });
  assert(shortDriven.serviceKind === '小交路' && shortDriven.reverse === true);
  assert(shortDriven.st0 === '广兰路' && shortDriven.stLast === '淞虹路');

  /* 验证出站后报站时机（关门耗时 3.03s + 加速至 >= 4.2m/s 或移动 >= 16m，约需 10~12s） */
  await page.keyboard.press('KeyP');
  const revRunDep = await page.evaluate(() => {
    const S = window.__sim;
    S.G.notch = 4; S.G.lever = 1; S.G.eb = false;
    S.advance(12);
    return {
      afterDep: S.audio.lastPa ? Object.assign({}, S.audio.lastPa) : null,
      debugState: { s: S.G.s, depFromS: S.G.depFromS, v: S.G.v, doorT: S.G.doorT, doorsOpen: S.G.doorsOpen, stopState: S.G.stopState, targetIdx: S.G.targetIdx },
      hudPaVisible: document.getElementById('hudPa').classList.contains('on'),
      hudPaText: document.getElementById('hudPaTxt').textContent
    };
  });
  const revRunArr = await page.evaluate(() => {
    const S = window.__sim;
    /* 推进至临近下一站金科路，触发非终到实声到站 MP3 */
    const nextStopS = S.path.stations[1].stopS;
    S.G.s = nextStopS - 110; S.G.v = 12; S.G.notch = 0; S.G.lever = 0;
    S.advance(2);
    return { onArr: S.audio.lastPa ? Object.assign({}, S.audio.lastPa) : null };
  });
  const revRun = Object.assign({}, revRunDep, revRunArr);
  assert(revRun.afterDep && revRun.afterDep.kind === 'next' && revRun.afterDep.station === '金科路', '出站后应报下一站金科路: ' + JSON.stringify(revRun));
  assert(revRun.afterDep.clipOk === true && revRun.afterDep.src === 'mp3' && revRun.afterDep.file.includes('金科路_下一站'), '反向小交路出站也应直接播报该站真声 MP3: ' + JSON.stringify(revRun.afterDep));
  assert(revRun.hudPaVisible && revRun.hudPaText.includes('金科路'), 'HUD 广播字幕条应点亮');
  assert(revRun.onArr.kind === 'arr' && revRun.onArr.clipOk === true && revRun.onArr.file.includes('金科路_到站'), '反向到达中间站应触发真实 MP3: ' + JSON.stringify(revRun.onArr));
  assert(revRun.onArr.needTermSuffix === false);

  /* 校验 2 号线 国家会展中心（原徐泾东）真实 MP3 加载 */
  const l2AliasRes = await page.evaluate(async () => {
    const a = window.__sim.audio;
    a.stopPA();
    const m = a.playStationPA('next', { zh: '国家会展中心' }, { lineBadge: '2', destZh: '浦东1号2号航站楼', isTerm: false });
    const el = a._paAudio;
    let err = null;
    if (el) {
      if (el.readyState < 1) {
        await new Promise(res => {
          const done = () => res();
          el.addEventListener('loadedmetadata', done, { once: true });
          el.addEventListener('error', done, { once: true });
          setTimeout(done, 4000);
        });
      }
      err = el.error ? el.error.code : null;
    }
    const dur = el ? el.duration : 0;
    a.stopPA();
    return { m, hasAudio: !!el, err, dur };
  });
  assert(l2AliasRes.m && l2AliasRes.m.clipOk && l2AliasRes.m.file === '02号线/001_徐泾东_下一站.mp3', '2号线 国家会展中心 应命中 001_徐泾东_下一站.mp3: ' + JSON.stringify(l2AliasRes));
  assert(l2AliasRes.hasAudio && !l2AliasRes.err && l2AliasRes.dur > 0, '2号线 国家会展中心 MP3 应成功加载: ' + JSON.stringify(l2AliasRes));

  /* 验证音频元件真正加载且持续播放中，暂停键同步暂停/恢复 MP3，不截断 */
  await page.evaluate(() => {
    const a = window.__sim.audio;
    a.playStationPA('arr', { zh: '金科路' }, { lineBadge: '2', destZh: '浦东国际机场', isTerm: false });
  });
  await new Promise(r => setTimeout(r, 900));
  const audioBefore = await page.evaluate(() => {
    const a = window.__sim.audio;
    const el = a._paAudio;
    return el ? { src: el.src, paused: el.paused, err: el.error, busy: a.isPaBusy(), dur: el.duration } : null;
  });
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }));
  });
  const pausedState = await page.evaluate(() => {
    const a = window.__sim.audio;
    return a._paAudio ? a._paAudio.paused : null;
  });
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }));
  });
  const resumedState = await page.evaluate(() => window.__sim.audio._paPaused);
  const audioCheck = { beforePause: audioBefore, pausedState, resumedState };
  assert(audioCheck.beforePause && audioCheck.beforePause.src.includes('.mp3'), '应创建真实的 <audio> 播放 MP3');
  assert(!audioCheck.beforePause.err, 'file:/// 加载 MP3 不应产生 media error');
  assert(audioCheck.pausedState === true && audioCheck.resumedState === false, 'Esc 暂停应同步暂停并恢复报站 MP3');

  /* 验证正在播 next MP3 时触发 arr 会入队而不粗暴打断 */
  const queueCheck = await page.evaluate(() => {
    const a = window.__sim.audio;
    a.stopPA();
    const first = a.playStationPA('next', { zh: '张江高科' }, { lineBadge: '2', destZh: '浦东国际机场', isTerm: false });
    const playingFile = a._paAudio ? decodeURIComponent(a._paAudio.src) : '';
    const second = a.playStationPA('arr', { zh: '张江高科' }, { lineBadge: '2', destZh: '浦东国际机场', isTerm: false });
    const afterFile = a._paAudio ? decodeURIComponent(a._paAudio.src) : '';
    const qLen = a._paQueue.length;
    a.stopPA();
    return { first, playingFile, second, afterFile, qLen };
  });
  assert(queueCheck.playingFile.includes('张江高科_下一站') && queueCheck.afterFile.includes('张江高科_下一站'), '正在播报的下一站 MP3 不应被到站广播打断');
  assert(queueCheck.qLen === 1 && queueCheck.second.queued === true, '到站广播应平稳排队等待下一段播完');

  /* 验证语音开关关闭立即停播，测完后恢复开启以免影响后续场景存档 */
  await page.evaluate(() => {
    const a = window.__sim.audio;
    a.playStationPA('arr', { zh: '世纪大道' }, { lineBadge: '2', destZh: '浦东国际机场', isTerm: false });
    document.querySelector('#voiceGroup button[data-v="off"]').click();
  });
  const afterVoiceOff = await page.evaluate(() => ({
    busy: window.__sim.audio.isPaBusy(),
    voiceOn: window.__sim.audio.voiceOn
  }));
  assert(afterVoiceOff.voiceOn === false && afterVoiceOff.busy === false, '关闭车载语音应立即停止播报');
  await page.evaluate(() => {
    document.querySelector('#voiceGroup button[data-v="on"]').click();
  });

  /* 场景 B：重新加载后验证 16号线 大站车（罗山路播 D 标志《大站车预告》，且正线混合 AI 带大站车标签） */
  await page.goto(FILE_URL, { waitUntil: 'load', timeout: 120000 });
  await new Promise(r => setTimeout(r, 1500));
  const full16Idx = await page.evaluate(() => window.__sim.routes.findIndex(r => r.id === 'full16'));
  assert(full16Idx >= 0, 'full16 present');
  await page.evaluate(i => document.querySelector(`.route-card[data-i="${i}"]`).click(), full16Idx);
  await page.click('#startBtn');
  await new Promise(r => setTimeout(r, 200));
  await page.click('#brServiceGroup button[data-v="express"]');
  await page.click('#brGo');
  await waitDriving();
  await new Promise(r => setTimeout(r, 400));

  await page.keyboard.press('KeyP');
  const expRes = await page.evaluate(() => {
    const S = window.__sim;
    const aiKinds = S.aiTrains.map(a => a.serviceKind);
    S.G.notch = 4; S.G.lever = 1; S.G.eb = false;
    S.advance(12);
    return {
      targetIdx: S.G.targetIdx,
      nextZh: S.path.stations[S.G.targetIdx].zh,
      lastPa: S.audio.lastPa,
      aiKinds
    };
  });
  assert(expRes.targetIdx === 2 && expRes.nextZh === '罗山路', '16号线大站车应越过华夏中路直指罗山路: ' + JSON.stringify(expRes));
  assert(expRes.lastPa && expRes.lastPa.file.includes('大站车预告'), '16号线大站车出龙阳路应触发大站车预告录音: ' + JSON.stringify(expRes.lastPa));
  assert(expRes.aiKinds.includes('大站车'), '16号线 AI 列车应含大站车混跑: ' + JSON.stringify(expRes.aiKinds));

  /* 场景 C：3 号线全程正向（上海南站 → 石龙路），验证非 1 号线也能直接用真声 MP3 报站且零 TTS 调用 */
  await page.goto(FILE_URL, { waitUntil: 'load', timeout: 120000 });
  await new Promise(r => setTimeout(r, 1500));
  const full3Idx = await page.evaluate(() => window.__sim.routes.findIndex(r => r.id === 'full3'));
  assert(full3Idx >= 0, 'full3 present');
  await page.evaluate(i => document.querySelector(`.route-card[data-i="${i}"]`).click(), full3Idx);
  await page.click('#startBtn');
  await new Promise(r => setTimeout(r, 200));
  await page.click('#brGo');
  await waitDriving();
  await new Promise(r => setTimeout(r, 400));

  await page.keyboard.press('KeyP');
  const l3Res = await page.evaluate(async () => {
    const S = window.__sim;
    S.G.notch = 4; S.G.lever = 1; S.G.eb = false;
    S.advance(12);
    const el = S.audio._paAudio;
    if (el && el.readyState < 1) {
      await new Promise(res => {
        const done = () => res();
        el.addEventListener('loadedmetadata', done, { once: true });
        el.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      });
    }
    return {
      nextZh: S.path.stations[S.G.targetIdx].zh,
      lastPa: S.audio.lastPa,
      hasAudio: !!el,
      audioErr: el && el.error ? el.error.code : null,
      audioDur: el ? el.duration : 0,
      ttsCalls: window.__ttsCalls || 0
    };
  });
  assert(l3Res.nextZh === '石龙路', '3号线出上海南站下一站应为石龙路: ' + JSON.stringify(l3Res));
  assert(l3Res.lastPa && l3Res.lastPa.clipOk === true && l3Res.lastPa.src === 'mp3' && l3Res.lastPa.file === '03号线/055_石龙路_下一站.mp3', '3号线出站应播放石龙路真声 MP3: ' + JSON.stringify(l3Res));
  assert(l3Res.hasAudio && !l3Res.audioErr && l3Res.audioDur > 0, '3号线石龙路 MP3 应正常加载: ' + JSON.stringify(l3Res));
  assert(l3Res.ttsCalls === 0, '全流程不应调用任何语音合成 speechSynthesis.speak: ttsCalls=' + l3Res.ttsCalls);

  assert(errs.length === 0, '不应有任何 pageerror 或 console.error: ' + JSON.stringify(errs));

  console.log(JSON.stringify({
    passed: true,
    briefShort,
    revRun,
    l2AliasFile: l2AliasRes.m.file,
    l3File: l3Res.lastPa.file,
    ttsCalls: l3Res.ttsCalls,
    audioDur: audioCheck.beforePause.dur,
    queueCheck: { qLen: queueCheck.qLen, file: queueCheck.first.file },
    expFile: expRes.lastPa.file,
    errors: errs
  }, null, 1));

  await browser.close();
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });

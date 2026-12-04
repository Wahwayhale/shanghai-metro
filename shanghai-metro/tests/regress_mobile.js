/* ------------------------------------------------------------------
   移动端横竖屏与触控完整回归（tests/regress_mobile.js）

   覆盖场景：
   1. 手机横屏 844×390（含刘海/手势条安全区模拟）：
      - 主菜单无横向溢出、开始值乘首屏直达、切横屏按钮可用
      - 简报弹窗展示触屏提示、无裁切
      - 驾驶态 #touch / #touchTools / #touchCtx 真实 pointer-events 命中校验
      - 顶栏 / 左卡片 / 底部触控盘 / 安全区零重叠
      - 级位 ± 按钮、视角切换、ATS 抽屉、暂停菜单、情境动作（故障处置/视角回正）全链路
      - 步行态虚拟摇杆 #touchWalkPad 推动移动、与 #walkHudBar 零重叠、顶部暂停/横屏按钮保留
   2. 小屏手机横屏 667×375：顶栏与底部控件零重叠
   3. 手机竖屏 390×844：
      - 主菜单零横向溢出、竖屏建议横屏提示条可见且可关闭
      - 驾驶态竖屏 FOV 自动加宽、HUD 零重叠、ATS 抽屉宽度充足、宿主横屏桥调用校验

   退出码 0 = 通过。
   ------------------------------------------------------------------ */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const { PAGE_URL, CHROME, launchArgs } = require('./testenv');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOTS_DIR = path.join(__dirname, '..', 'shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

async function waitDriving(p) {
  for (let k = 0; k < 2400; k++) {
    if (await p.evaluate(() => window.__sim && window.__sim.G.mode) === 'driving') return true;
    await sleep(100);
  }
  return false;
}

function rectsOverlap(a, b, pad = 1) {
  if (!a || !b || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return !(a.right - pad <= b.left || b.right - pad <= a.left || a.bottom - pad <= b.top || b.bottom - pad <= a.top);
}

async function measureDrivingLayout(page) {
  return page.evaluate(() => {
    const rect = sel => {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!el) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const hitCheck = id => {
      const el = document.getElementById(id);
      if (!el) return { id, ok: false, reason: 'missing' };
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return { id, ok: false, reason: 'zero-size' };
      const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const ok = !!(topEl && (topEl === el || el.contains(topEl)));
      return { id, ok, hit: topEl ? (topEl.id || topEl.className || topEl.tagName) : null };
    };
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      touchMode: document.body.classList.contains('touch-mode'),
      isPortrait: document.body.classList.contains('is-portrait'),
      isLandscape: document.body.classList.contains('is-landscape'),
      touchPointerEvents: getComputedStyle(document.getElementById('touch')).pointerEvents,
      fov: window.__sim && window.__sim.camera ? +window.__sim.camera.fov.toFixed(1) : null,
      rects: {
        linePill: rect('.line-pill'),
        touchTools: rect('#touchTools'),
        clock: rect('.hud-clock'),
        hudLeft: rect('.hud-left'),
        touch: rect('#touch'),
        touchCtx: rect('#touchCtx'),
        orientHint: rect('#orientHint'),
      },
      hudMaVisible: !!rect('#hudMaDist'),
      hudDoorEnableVisible: !!rect('#hudDoorEnable'),
      hits: ['tDoor', 'tAto', 'tEb', 'tTrack', 'tCam', 'tWalk', 'tAts', 'tOrient', 'tPause'].map(hitCheck)
    };
  });
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: launchArgs(),
    defaultViewport: { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
  });
  const errors = [];
  const fails = [];
  const check = (cond, msg, detail) => {
    if (!cond) fails.push(detail !== undefined ? `${msg} (${JSON.stringify(detail)})` : msg);
  };

  try {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 180000 });
    await sleep(2600);

    /* 模拟 iPhone 横屏安全区（左/右刘海 44px，底部手势条 21px） */
    await page.evaluate(() => {
      const r = document.documentElement;
      r.style.setProperty('--hb-safe-top', '0px');
      r.style.setProperty('--hb-safe-right', '44px');
      r.style.setProperty('--hb-safe-bottom', '21px');
      r.style.setProperty('--hb-safe-left', '44px');
      window.dispatchEvent(new Event('resize'));
    });
    await sleep(300);

    /* ---- 1. 横屏主菜单 ---- */
    await page.evaluate(() => window.__sim.toast('菜单全局提示可达校验', 'info', 2400));
    await sleep(380);
    const menuLand = await page.evaluate(() => {
      const gl = window.__sim.renderer.getContext(), gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererBackend = gpuInfo ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      const menu = document.getElementById('menu');
      const start = document.getElementById('startBtn');
      const sr = start.getBoundingClientRect();
      const lr = document.getElementById('routeList').getBoundingClientRect();
      const toastArea = document.getElementById('toastArea');
      const toastEl = toastArea ? toastArea.lastElementChild : null;
      const toastAreaStyle = toastArea ? getComputedStyle(toastArea) : null;
      const toastElRect = toastEl ? toastEl.getBoundingClientRect() : null;
      const menuZ = parseInt(getComputedStyle(menu).zIndex, 10) || 0;
      const toastZ = toastAreaStyle ? (parseInt(toastAreaStyle.zIndex, 10) || 0) : 0;
      const toastInHud = !!(toastArea && document.getElementById('hud').contains(toastArea));
      const toastOpacity = toastEl ? parseFloat(getComputedStyle(toastEl).opacity) : 0;
      const toastVisibleOnMenu = !!(toastEl && !toastInHud && toastZ > menuZ && toastAreaStyle.pointerEvents === 'none'
        && parseFloat(toastAreaStyle.opacity) > 0.9 && toastOpacity >= 0.8 && toastElRect && toastElRect.height > 10);
      return {
        touchMode: document.body.classList.contains('touch-mode'),
        isLandscape: document.body.classList.contains('is-landscape'),
        isMobileGpu: window.__sim.isMobileGpu,
        usePostComposer: window.__sim.usePostComposer(),
        composerNull: window.__sim.composer === null,
        rendererBackend,
        antialias: !!(window.__sim.renderer && window.__sim.renderer.getContextAttributes && window.__sim.renderer.getContextAttributes().antialias),
        renderPR: window.__sim.renderPR,
        qualityDefault: window.__sim.G.quality,
        supportHiddenByDefault: document.getElementById('supportBtn').classList.contains('hidden'),
        toastVisibleOnMenu,
        toastZ,
        toastOpacity: +toastOpacity.toFixed(2),
        menuScrollW: menu.scrollWidth,
        vw: window.innerWidth,
        vh: window.innerHeight,
        routeCount: document.querySelectorAll('.route-card').length,
        startInView: sr.bottom <= window.innerHeight + 2 && sr.right <= window.innerWidth + 2 && sr.top >= 0,
        startRect: { left: Math.round(sr.left), top: Math.round(sr.top), right: Math.round(sr.right), bottom: Math.round(sr.bottom) },
        routeListHeight: Math.round(lr.height),
        orientHintVisible: getComputedStyle(document.getElementById('orientHint')).display !== 'none',
        menuOrientVisible: getComputedStyle(document.getElementById('menuOrientBtn')).display !== 'none'
      };
    });
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_menu_land.png') });
    check(menuLand.touchMode, '横屏主菜单应开启 touch-mode');
    check(menuLand.isLandscape, '横屏应设置 is-landscape');
    const softwareBackend = /SwiftShader|llvmpipe|softpipe|Software Rasterizer|Microsoft Basic Render Driver/i.test(menuLand.rendererBackend);
    check(menuLand.isMobileGpu && !menuLand.usePostComposer && menuLand.composerNull && menuLand.antialias === !softwareBackend, '移动端标准档直出：硬件保留原生MSAA，软件后端避开反馈环', menuLand);
    check(menuLand.renderPR >= 1.99, '移动端 2× DPR 下默认分辨率应保持清晰原倍', menuLand.renderPR);
    check(menuLand.qualityDefault === 'medium', '移动端无存档默认画质应为 medium', menuLand.qualityDefault);
    check(menuLand.supportHiddenByDefault, '独立网页默认应隐藏小黑盒赞赏码入口');
    check(menuLand.toastVisibleOnMenu, '主菜单与弹窗上方应可见全局 #toastArea（不被 #hud opacity:0 或 z-index 遮挡）', { toastVisibleOnMenu: menuLand.toastVisibleOnMenu, toastZ: menuLand.toastZ });
    check(menuLand.menuScrollW <= menuLand.vw + 2, '横屏主菜单不应横向溢出', menuLand);
    check(menuLand.routeCount === 21 && menuLand.routeListHeight >= 100, '横屏主菜单应显示21条可滚动线路，交路在二级页选择', menuLand);
    check(menuLand.startInView, '横屏主菜单开始值乘按钮应首屏可见', menuLand.startRect);
    check(!menuLand.orientHintVisible, '横屏下不应显示竖屏横屏提示条');
    check(menuLand.menuOrientVisible, '触屏模式主菜单应展示横屏切换按钮');

    /* 通过物理线路入口进入磁浮简报，不将基础交路索引用作线路卡片索引。 */
    await page.click('.route-card[data-line="CF"]');
    await page.evaluate(() => {
      const S = window.__sim;
      if (S.routes[S.G.routeIdx]?.id !== 'fullCF') throw new Error('磁浮线路入口未选择 fullCF 交路');
      localStorage.setItem('sm_onboarded', '1');
      document.getElementById('startBtn').click();
    });
    await sleep(300);
    const briefLand = await page.evaluate(() => {
      const go = document.getElementById('brGo').getBoundingClientRect();
      return {
        open: !document.getElementById('briefing').classList.contains('hidden'),
        touchTips: getComputedStyle(document.getElementById('briefTouchTips')).display !== 'none',
        keysHidden: getComputedStyle(document.querySelector('#briefing .keys-grid')).display === 'none',
        goInView: go.bottom <= window.innerHeight + 2 && go.top >= 0
      };
    });
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_brief_land.png') });
    check(briefLand.open && briefLand.touchTips && briefLand.keysHidden && briefLand.goInView, '横屏简报弹窗应显示触屏指引且底部按钮可见', briefLand);

    /* ---- 2. 进入横屏驾驶态 ---- */
    await page.evaluate(() => document.getElementById('brGo').click());
    if (!await waitDriving(page)) throw new Error('未进入驾驶模式');
    await sleep(400);

    const driveLand = await measureDrivingLayout(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_drive_land.png') });
    check(driveLand.touchPointerEvents === 'auto', '#touch 必须启用 pointer-events: auto', driveLand.touchPointerEvents);
    check(driveLand.hudMaVisible && driveLand.hudDoorEnableVisible, '横屏 .hud-left 必须保留目标距离 MA 与门安全回路行', { ma: driveLand.hudMaVisible, door: driveLand.hudDoorEnableVisible });
    check(driveLand.hits.every(h => h.ok), '横屏触控与顶部工具按钮必须可真实点击命中', driveLand.hits.filter(h => !h.ok));
    const rL = driveLand.rects;
    check(!rectsOverlap(rL.linePill, rL.touchTools), '横屏 .line-pill 与 #touchTools 不应重叠', { a: rL.linePill, b: rL.touchTools });
    check(!rectsOverlap(rL.touchTools, rL.clock), '横屏 #touchTools 与 .hud-clock 不应重叠', { a: rL.touchTools, b: rL.clock });
    check(!rectsOverlap(rL.linePill, rL.hudLeft), '横屏 .line-pill 与 .hud-left 不应重叠', { a: rL.linePill, b: rL.hudLeft });
    check(!rectsOverlap(rL.hudLeft, rL.touch), '横屏 .hud-left 与 #touch 不应重叠', { a: rL.hudLeft, b: rL.touch });
    check(!rectsOverlap(rL.touchCtx, rL.touch), '横屏 #touchCtx 与 #touch 不应重叠', { a: rL.touchCtx, b: rL.touch });
    check(rL.touch.left >= 43 && rL.touch.right <= 844 - 43 && rL.touch.bottom <= 390 - 20, '横屏 #touch 必须避让左右刘海与底部手势条安全区', rL.touch);

    /* 验证级位 ±、视角切换、ATS 抽屉、暂停菜单、情境按钮 */
    const driveActions = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      // 关门后测试 + / - 级位步进
      document.getElementById('tDoor').click();
      S.advance(4);
      document.querySelector('button[data-touch="notch-up"]').click();
      const notch1 = G.notch;
      const notchLabel = document.getElementById('tNotch').textContent;
      document.querySelector('button[data-touch="notch-down"]').click();
      const notch0 = G.notch;
      // 视角切换
      const cam0 = G.camMode;
      document.getElementById('tCam').click();
      const cam1 = G.camMode;
      document.getElementById('tCam').click();
      document.getElementById('tCam').click();
      document.getElementById('tCam').click();
      const camBack = G.camMode;
      // ATS 抽屉
      document.getElementById('tAts').click();
      const atsOpen = document.getElementById('ats').classList.contains('on');
      const atsW = Math.round(document.getElementById('ats').getBoundingClientRect().width);
      const atsSubH = Math.round(document.getElementById('atsSub').getBoundingClientRect().height);
      const atsListH = Math.round(document.getElementById('atsList').getBoundingClientRect().height);
      document.getElementById('atsClose').click();
      const atsClosed = !document.getElementById('ats').classList.contains('on');
      // 情境胶囊（视角偏转 -> 回正视角）
      G.yaw = 0.65;
      S.advance(0.1);
      const recBtn = document.querySelector('#touchCtx button[data-tctx="recenter"]');
      const hasRecenter = !!recBtn;
      if (recBtn) recBtn.click();
      const yawAfter = Math.abs(G.yaw);
      // 暂停菜单 + 模拟小黑盒赞赏码入口展示与点击触发
      let supportClicks = 0;
      window.__METRO_HOST_APPRECIATION__ = { open: async () => { supportClicks++; return { ok: true }; } };
      document.querySelectorAll('[data-support="1"]').forEach(el => el.classList.remove('hidden'));
      document.getElementById('tPause').click();
      const pausedMode = G.mode;
      const resumeRect = document.getElementById('pResume').getBoundingClientRect();
      const resumeInView = resumeRect.bottom <= window.innerHeight + 2 && resumeRect.top >= 0;
      const pSupRect = document.getElementById('pSupportBtn').getBoundingClientRect();
      const supportInView = pSupRect.width > 40 && pSupRect.bottom <= window.innerHeight + 2;
      const pVoiceOn = !!document.querySelector('#pVoiceGroup button[data-v="on"].on');
      document.getElementById('pSupportBtn').click();
      document.getElementById('pResume').click();
      const resumedMode = G.mode;
      document.querySelectorAll('[data-support="1"]').forEach(el => el.classList.add('hidden'));
      return { notch1, notchLabel, notch0, cam0, cam1, camBack, atsOpen, atsW, atsSubH, atsListH, atsClosed, hasRecenter, yawAfter, pausedMode, resumeInView, supportInView, pVoiceOn, supportClicks, resumedMode };
    });
    check(driveActions.notch1 > 0 && driveActions.notchLabel === 'P1' && driveActions.notch0 === 0, '触屏 + / - 级位按钮应能即时增减级位与标签', driveActions);
    check(driveActions.cam0 === 0 && driveActions.cam1 === 1 && driveActions.camBack === 0, '触屏视角按钮应循环切换机位', driveActions);
    check(driveActions.atsOpen && driveActions.atsW >= 300 && driveActions.atsSubH >= 12 && driveActions.atsListH >= 80 && driveActions.atsClosed, '横屏 ATS 抽屉应可开关、副标题不裁切且列车列表可见', driveActions);
    check(driveActions.hasRecenter && driveActions.yawAfter < 0.05, '偏转视角时应出现回正按钮并可回正', driveActions);
    check(driveActions.pausedMode === 'paused' && driveActions.resumeInView && driveActions.supportInView && driveActions.pVoiceOn && driveActions.supportClicks === 1 && driveActions.resumedMode === 'driving', '触屏暂停菜单（含语音报站开关与赞赏码入口）应可正常显示、点击触发并继续驾驶', driveActions);

    /* 截图审阅 ATS 抽屉与暂停弹窗 */
    await page.evaluate(() => document.getElementById('tAts').click());
    await sleep(350);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_ats_land.png') });
    await page.evaluate(() => { document.getElementById('atsClose').click(); document.getElementById('tPause').click(); });
    await sleep(300);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_pause_land.png') });
    await page.evaluate(() => document.getElementById('pResume').click());
    await sleep(200);

    /* ---- 3. 横屏步行态 & 虚拟摇杆 ---- */
    const walkStart = await page.evaluate(() => {
      const S = window.__sim, G = S.G;
      S.openDoors();
      S.advance(3.5);
      document.getElementById('tWalk').click();
      S.advance(0.1);
      const pad = document.getElementById('touchWalkPad');
      const bar = document.getElementById('walkHudBar');
      const pr = pad.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      const pauseHit = (() => {
        const el = document.getElementById('tPause');
        const r = el.getBoundingClientRect();
        const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(topEl && (topEl === el || el.contains(topEl)));
      })();
      const x0 = G.walk.pos.x, z0 = G.walk.pos.z;
      const cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2;
      pad.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true, pointerId: 21, pointerType: 'touch' }));
      pad.dispatchEvent(new PointerEvent('pointermove', { clientX: cx, clientY: cy - 30, bubbles: true, pointerId: 21, pointerType: 'touch' }));
      return {
        walking: !!(G.walk && G.walk.active),
        padRect: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, width: pr.width, height: pr.height },
        barRect: { left: br.left, top: br.top, right: br.right, bottom: br.bottom, width: br.width, height: br.height },
        pauseHit,
        stickY: S.touchWalkStick.y,
        x0, z0, cx, cy
      };
    });
    /* 等待真实 rAF 帧循环驱动 updateGame(dt) 步行移动 */
    await sleep(1400);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_walk_land.png') });
    const walkEnd = await page.evaluate(({ x0, z0, cx, cy }) => {
      const S = window.__sim, G = S.G;
      const pad = document.getElementById('touchWalkPad');
      const moved = Math.hypot(G.walk.pos.x - x0, G.walk.pos.z - z0);
      pad.dispatchEvent(new PointerEvent('pointerup', { clientX: cx, clientY: cy - 30, bubbles: true, pointerId: 21, pointerType: 'touch' }));
      const stickReset = S.touchWalkStick.x === 0 && S.touchWalkStick.y === 0;
      return { moved: +moved.toFixed(2), stickReset };
    }, walkStart);
    const walkLand = Object.assign({}, walkStart, walkEnd);
    check(walkLand.walking && walkLand.padRect.width >= 70, '触屏步行态应显示虚拟摇杆', walkLand);
    check(walkLand.barRect.height <= 46, '横屏步行操作栏应单行紧凑不折行', walkLand.barRect);
    check(!rectsOverlap(walkLand.padRect, walkLand.barRect), '步行虚拟摇杆与步行操作栏不应重叠', { pad: walkLand.padRect, bar: walkLand.barRect });
    check(walkLand.pauseHit, '步行态顶部暂停按钮仍应可点击');
    check(walkLand.stickY > 0.7 && walkLand.moved > 0.3 && walkLand.stickReset, '虚拟摇杆推前应驱动步行移动且松手回零', walkLand);

    /* 返回驾驶态 */
    await page.evaluate(() => { document.getElementById('wbActCab').click(); window.__sim.advance(0.1); });

    /* ---- 4. 小屏横屏 667×375 ---- */
    await page.setViewport({ width: 667, height: 375, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page.evaluate(() => {
      const r = document.documentElement;
      r.style.setProperty('--hb-safe-right', '0px');
      r.style.setProperty('--hb-safe-left', '0px');
      r.style.setProperty('--hb-safe-bottom', '0px');
      window.dispatchEvent(new Event('resize'));
    });
    await sleep(300);
    const driveSE = await measureDrivingLayout(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_se_land.png') });
    const rSE = driveSE.rects;
    check(!rectsOverlap(rSE.linePill, rSE.touchTools) && !rectsOverlap(rSE.touchTools, rSE.clock), '667×375 小屏横屏顶栏三段不应重叠', rSE);
    check(!rectsOverlap(rSE.hudLeft, rSE.touch) && !rectsOverlap(rSE.linePill, rSE.hudLeft), '667×375 小屏横屏左卡片与顶/底栏不应重叠', rSE);

    /* ---- 5. 手机竖屏 390×844（含安全区模拟 + 宿主横屏桥验证） ---- */
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page.evaluate(() => {
      const r = document.documentElement;
      r.style.setProperty('--hb-safe-top', '44px');
      r.style.setProperty('--hb-safe-bottom', '34px');
      window.dispatchEvent(new Event('resize'));
      window.__sim.advance(0.05);
    });
    await sleep(350);
    const drivePort = await measureDrivingLayout(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile_drive_port.png') });
    const rP = drivePort.rects;
    check(drivePort.isPortrait, '390×844 应设置 is-portrait');
    check(drivePort.fov > 70, '竖屏驾驶相机 FOV 应自动放宽避免窄缝视角', drivePort.fov);
    check(drivePort.hits.every(h => h.ok), '竖屏触控与顶部工具按钮应全部可命中', drivePort.hits.filter(h => !h.ok));
    check(!rectsOverlap(rP.orientHint, rP.linePill), '竖屏 #orientHint 与 .line-pill 不应重叠', { a: rP.orientHint, b: rP.linePill });
    check(!rectsOverlap(rP.orientHint, rP.clock), '竖屏 #orientHint 与 .hud-clock 不应重叠', { a: rP.orientHint, b: rP.clock });
    check(!rectsOverlap(rP.linePill, rP.hudLeft), '竖屏 .line-pill 与 .hud-left 不应重叠', { a: rP.linePill, b: rP.hudLeft });
    check(!rectsOverlap(rP.clock, rP.hudLeft), '竖屏 .hud-clock 与 .hud-left 不应重叠', { a: rP.clock, b: rP.hudLeft });
    check(!rectsOverlap(rP.touchTools, rP.hudLeft), '竖屏 #touchTools 与 .hud-left 不应重叠', { a: rP.touchTools, b: rP.hudLeft });
    check(!rectsOverlap(rP.hudLeft, rP.touch), '竖屏 .hud-left 与 #touch 不应重叠', { a: rP.hudLeft, b: rP.touch });
    check(!rectsOverlap(rP.touchCtx, rP.touch), '竖屏 #touchCtx 与 #touch 不应重叠', { a: rP.touchCtx, b: rP.touch });

    /* 竖屏 ATS 抽屉宽度 + 竖屏横屏提示条 + 宿主横屏桥测试 */
    const portExtras = await page.evaluate(async () => {
      document.getElementById('tAts').click();
      const atsW = Math.round(document.getElementById('ats').getBoundingClientRect().width);
      document.getElementById('atsClose').click();
      const hintShow = getComputedStyle(document.getElementById('orientHint')).display !== 'none';
      let hostCalled = null;
      window.__METRO_HOST_DISPLAY__ = {
        isMiniapp: true,
        isMobileHost: true,
        getState: () => ({ orientation: 'portrait', fullscreen: false, confirmed: true }),
        setLandscape: async want => { hostCalled = want; return { ok: true, supported: true }; }
      };
      await window.__sim.requestLandscapeToggle();
      document.getElementById('orientPromptClose').click();
      const hintAfterClose = getComputedStyle(document.getElementById('orientHint')).display !== 'none';
      return { atsW, hintShow, hostCalled, hintAfterClose };
    });
    check(portExtras.atsW >= 320, '竖屏 390px 下 ATS 抽屉应足够宽', portExtras.atsW);
    check(portExtras.hintShow && !portExtras.hintAfterClose, '竖屏建议横屏提示条应展示且可关闭', portExtras);
    check(portExtras.hostCalled === true, '竖屏点击横屏切换应调用宿主 setLandscape(true)', portExtras.hostCalled);

    /* ---- 6. 竖屏主菜单截图与溢出校验 ---- */
    const page2 = await browser.newPage();
    page2.on('pageerror', e => errors.push('page2: ' + e.message));
    await page2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page2.goto(PAGE_URL, { waitUntil: 'load', timeout: 180000 });
    await sleep(2200);
    await page2.evaluate(() => {
      const r = document.documentElement;
      r.style.setProperty('--hb-safe-top', '44px');
      r.style.setProperty('--hb-safe-bottom', '34px');
      window.dispatchEvent(new Event('resize'));
    });
    await sleep(250);
    const menuPort = await page2.evaluate(() => {
      const menu = document.getElementById('menu');
      const ps = document.getElementById('pickerStock').getBoundingClientRect();
      const oh = document.getElementById('orientHint').getBoundingClientRect();
      const bt = document.querySelector('.brand-top-row').getBoundingClientRect();
      return {
        scrollW: menu.scrollWidth,
        vw: window.innerWidth,
        pickerStockRight: Math.round(ps.right),
        hintShow: getComputedStyle(document.getElementById('orientHint')).display !== 'none',
        hintBottom: Math.round(oh.bottom),
        brandTop: Math.round(bt.top)
      };
    });
    await page2.screenshot({ path: path.join(SHOTS_DIR, 'mobile_menu_port.png') });
    check(menuPort.scrollW <= menuPort.vw + 2 && menuPort.pickerStockRight <= menuPort.vw + 2, '竖屏主菜单及车型标签不应横向溢出', menuPort);
    check(menuPort.hintShow && menuPort.hintBottom <= menuPort.brandTop + 2, '竖屏主菜单应显示非阻塞横屏提示条且不遮挡品牌栏', menuPort);

    check(errors.length === 0, '全程零页面/控制台错误', errors.slice(0, 6));

    const passed = fails.length === 0;
    console.log(JSON.stringify({
      passed,
      menuLand,
      driveActions,
      walkLand,
      driveSE_vw: driveSE.vw,
      drivePort_fov: drivePort.fov,
      portExtras,
      menuPort,
      fails,
      errors: errors.slice(0, 6)
    }, null, 2));
    await browser.close();
    process.exit(passed ? 0 : 1);
  } catch (e) {
    await browser.close();
    throw e;
  }
})().catch(e => {
  console.error('FATAL', e.stack || e.message);
  process.exit(1);
});

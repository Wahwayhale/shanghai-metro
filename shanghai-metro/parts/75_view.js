/* ================================================================
   相机与输入
   （由 70_game.js 拆分而来，逻辑未改动）
   ================================================================ */
/* ---------------------------------------------------------------- 相机 */
const qFlip = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PI, 0));

function portraitFovBoost() {
  if (!camera || !Number.isFinite(camera.aspect) || camera.aspect >= 1) return 0;
  return clamp((1 - camera.aspect) * 34, 0, 20);
}

function updateCamera(dt, snap = false) {
  if (!train) return;
  const syncL11Cab = (inCab) => {
    if (!train.line || (train.line.model !== 'L11' && train.line.model !== 'L16')) return;
    if (train.cab && train.cab.group) train.cab.group.visible = !!inCab;
    if (train.l11ExtInt) train.l11ExtInt.visible = !inCab;
  };
  const pBoost = portraitFovBoost();
  if (G.walk && G.walk.active) {
    syncL11Cab(false);
    G._camFollowAnchor = null;
    G._camLastMode = -1;
    camera.position.copy(G.walk.pos);
    camera.quaternion.setFromEuler(new THREE.Euler(G.walk.pitch, G.walk.yaw, 0, 'YXZ'));
    const nextFov = 60 + pBoost;
    if (snap || Math.abs(camera.fov - nextFov) > 1e-6) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    return;
  }
  if (G.freeCam) {
    syncL11Cab(false);
    G._camFollowAnchor = null;
    G._camLastMode = -1;
    camera.position.copy(G.freeCam.pos);
    camera.lookAt(G.freeCam.look);
    const nextFov = G.freeCam.fov || 55;
    if (snap || Math.abs(camera.fov - nextFov) > 1e-6) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    if (train.noseGlass) train.noseGlass.visible = true;
    if (train.noseCabMasks) for (const m of train.noseCabMasks) m.visible = true;
    if (train.noseWipers) for (const w of train.noseWipers) w.visible = true;
    return;
  }
  const car = train.cars[0];
  const dir = playerDirection();
  if (G.camMode === 0) {
    syncL11Cab(true);
    const eyeLocal = train.eyePos.clone();
    if (snap || G._bumpDir !== dir || G._bumpNextS == null || (G._bumpNextS - G.s) * dir > 260 || (G._bumpPrevS != null && (G.s - G._bumpPrevS) * dir < -1)) {
      G._bumpT = -1;
      G._bumpDir = dir;
      G._bumpNextS = G.s + dir * 115;
      G._bumpSeed = 1;
    }
    G._bumpPrevS = G.s;
    const BUMP_DUR = 0.42;
    if (G.shakeOn && G.v > 3.5 && !G.paused) {
      if (G._bumpT < 0 && (G.s - G._bumpNextS) * dir >= 0) {
        G._bumpT = 0;
        G._bumpSeed = (Math.round(G.s * 7) % 2 === 0) ? 1 : -1;
        G._bumpNextS = G.s + dir * (105 + (Math.abs(Math.round(G.s * 13)) % 75));
      }
      if (G._bumpT >= 0) {
        const u = clamp(G._bumpT / BUMP_DUR, 0, 1);
        const env = Math.sin(Math.PI * u) * (1 - 0.35 * u);
        const spd = clamp((G.v - 3.0) / 15, 0.25, 1);
        const baseAmp = (G.shakeAmp || 0.0022) * 0.34 * spd;
        eyeLocal.y += Math.sin(u * Math.PI * 4) * env * baseAmp;
        eyeLocal.x += Math.sin(u * Math.PI * 2 + 0.4) * env * baseAmp * 0.35 * (G._bumpSeed || 1);
        G._bumpT += Math.max(0, dt);
        if (G._bumpT >= BUMP_DUR) G._bumpT = -1;
      }
    } else {
      G._bumpT = -1;
    }
    G._lastShakeOff = eyeLocal.distanceTo(train.eyePos);
    const eye = car.group.localToWorld(eyeLocal);
    camera.position.copy(eye);
    const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(G.pitch, G.yaw, 0, 'YXZ'));
    camera.quaternion.copy(car.group.quaternion).multiply(qFlip).multiply(look);
    const speedRatio = clamp(G.v / Math.max(1, path.vmax * KMH), 0, 1);
    const targetFov = 62 + speedRatio * 2.2 + pBoost;
    if (snap || !Number.isFinite(G._cabFov)) G._cabFov = targetFov;
    else G._cabFov += (targetFov - G._cabFov) * (1 - Math.exp(-5 * Math.max(0.001, dt)));
    if (snap || Math.abs(camera.fov - G._cabFov) > 1e-6) {
      camera.fov = G._cabFov;
      camera.updateProjectionMatrix();
    }
    if (train.noseGlass) train.noseGlass.visible = false;
    if (train.noseCabMasks) for (const m of train.noseCabMasks) m.visible = false;
    if (train.noseWipers) for (const w of train.noseWipers) w.visible = false;
    if (train.headBeams) for (const bm of train.headBeams) bm.visible = false;
    G._camFollowAnchor = null;
    G._camLastMode = 0;
  } else {
    syncL11Cab(false);
    const k = snap ? 1 : 1 - Math.exp(-7 * Math.max(0.001, dt));
    if (train.noseGlass) train.noseGlass.visible = true;
    if (train.noseCabMasks) for (const m of train.noseCabMasks) m.visible = true;
    const nose = path.poseAt(G.s, train.lateral || 0);
    if (dir < 0) { nose.tan = nose.tan.clone().negate(); nose.right = nose.right.clone().negate(); }
    const underground = nose.pos.y < -2;
    const canCarry = !snap && G._camLastMode === G.camMode && G._camFollowAnchor &&
      G._camFollowAnchor.distanceToSquared(nose.pos) < 100;
    let targetPos, lookY = 2.0, fov = 50, followTrain = false;
    if (G.camMode === 1) {
      const openSide = (train && train.lateral >= 0) ? -7.2 : 7.2;
      const stHalf = (train && train.spec && train.spec.platHalf) || 73;
      const nearSt = path.stations && path.stations.find(s => Math.abs(G.s - s.stopS) < stHalf + 18);
      if (underground) {
        targetPos = nose.pos.clone().addScaledVector(nose.tan, 13).add(new THREE.Vector3(0, 2.0, 0));
        lookY = 2.0;
        fov = 66;
      } else if (nearSt) {
        targetPos = nose.pos.clone().addScaledVector(nose.tan, 15).addScaledVector(nose.right, openSide * 0.62).add(new THREE.Vector3(0, 2.8, 0));
        lookY = 1.9;
        fov = 56;
      } else {
        targetPos = nose.pos.clone().addScaledVector(nose.tan, 22).addScaledVector(nose.right, openSide * 1.15).add(new THREE.Vector3(0, 5.6, 0));
        lookY = 2.3;
        fov = 52;
      }
      followTrain = true;
    } else if (G.camMode === 2) {
      const o = G.orbit;
      if (underground) {
        targetPos = nose.pos.clone().addScaledVector(nose.tan, 9).addScaledVector(nose.right, 3.6).add(new THREE.Vector3(0, 3.4, 0));
        lookY = 1.9;
        fov = 68;
      } else {
        targetPos = nose.pos.clone()
          .addScaledVector(nose.tan, Math.cos(o.az) * o.dist)
          .addScaledVector(nose.right, Math.sin(o.az) * o.dist)
          .add(new THREE.Vector3(0, o.el * o.dist, 0));
        lookY = 2.2;
        fov = 45;
      }
      followTrain = true;
    } else {
      const st = path.stations[Math.min(G.targetIdx, path.stations.length - 1)];
      targetPos = st.frame.pos.clone()
        .addScaledVector(st.frame.right, train.lateral > 0 ? 2.0 : -2.0)
        .addScaledVector(st.frame.up, 2.72)
        .addScaledVector(st.frame.tan, -36 * dir);
    }
    if (followTrain && canCarry) camera.position.add(nose.pos).sub(G._camFollowAnchor);
    camera.position.lerp(targetPos, k);
    camera.lookAt(nose.pos.clone().add(new THREE.Vector3(0, lookY, 0)));
    const nextFov = fov + pBoost * 0.75;
    G._camFollowAnchor = followTrain ? nose.pos.clone() : null;
    G._camLastMode = G.camMode;
    if (snap || Math.abs(camera.fov - nextFov) > 1e-6) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }
}
/* ---------------- 触屏手柄（P4-1）与手机横竖屏适配 ---------------- */
let _orientHintDismissed = false;
let _lastTouchCtxKey = '';

function resumeTouchAudio() {
  if (typeof AUDIO !== 'undefined' && AUDIO.ctx && AUDIO.ctx.state === 'suspended') {
    AUDIO.ctx.resume().catch(() => {});
  }
}

function isLandscapeViewport() {
  const hostState = typeof window !== 'undefined' && window.__METRO_HOST_DISPLAY__ && typeof window.__METRO_HOST_DISPLAY__.getState === 'function'
    ? window.__METRO_HOST_DISPLAY__.getState()
    : null;
  if (hostState && hostState.confirmed && hostState.orientation) {
    return hostState.orientation === 'landscape';
  }
  return window.innerWidth >= window.innerHeight;
}

function syncAppViewportMetrics() {
  const root = document.documentElement;
  if (!root || !root.style) return;
  const innerW = Math.max(0, Number(window.innerWidth) || root.clientWidth || 0);
  const innerH = Math.max(0, Number(window.innerHeight) || root.clientHeight || 0);
  const vv = window.visualViewport;
  const vvH = (vv && Number.isFinite(vv.height) && vv.height > 0) ? Number(vv.height) : 0;
  const vvW = (vv && Number.isFinite(vv.width) && vv.width > 0) ? Number(vv.width) : 0;
  const hw = window.__METRO_HOST_WINDOW__;
  const hwW = (hw && Number.isFinite(hw.width) && hw.width > 0) ? Number(hw.width) : 0;
  const hwH = (hw && Number.isFinite(hw.height) && hw.height > 0) ? Number(hw.height) : 0;
  const effW = (vvW > 0 && innerW > 0) ? Math.min(innerW, vvW) : (innerW || vvW || hwW || 390);
  const hostSameOrient = hwW > 0 && hwH > 0 && (innerW === 0 || innerH === 0 || (hwW >= hwH) === (innerW >= innerH));
  const hCandidates = [innerH, vvH, hostSameOrient ? hwH : 0].filter((v) => v > 0);
  if (hCandidates.length) {
    root.style.setProperty('--app-h', `${Math.round(Math.min(...hCandidates))}px`);
  }
  const refH = hCandidates.length ? Math.min(...hCandidates) : (innerH || 390);
  const shortSide = Math.max(240, Math.min(effW || 390, refH || 390));
  const mobScale = Math.max(0.86, Math.min(1.12, +(shortSide / 390).toFixed(3)));
  root.style.setProperty('--mob-scale', String(mobScale));
}

function syncViewportClasses() {
  syncAppViewportMetrics();
  const portrait = window.innerHeight > window.innerWidth;
  document.body.classList.toggle('is-portrait', portrait);
  document.body.classList.toggle('is-landscape', !portrait);
  document.body.classList.toggle('in-driving', G.mode === 'driving' || G.mode === 'paused');
  const showHint = !!(G.touchMode && portrait && !_orientHintDismissed);
  const hint = $('orientHint');
  if (hint) hint.classList.toggle('show', showHint);
  document.body.classList.toggle('orient-hint-on', showHint);
  const land = isLandscapeViewport();
  const tOrient = $('tOrient');
  if (tOrient) {
    tOrient.textContent = land ? '竖屏' : '横屏';
    tOrient.classList.toggle('on', land);
  }
  const mOrient = $('menuOrientBtn');
  if (mOrient) mOrient.textContent = land ? '退出横屏' : '切换横屏';
}

async function requestLandscapeToggle(forceLandscape) {
  resumeTouchAudio();
  const wantLandscape = typeof forceLandscape === 'boolean' ? forceLandscape : !isLandscapeViewport();
  const host = typeof window !== 'undefined' ? window.__METRO_HOST_DISPLAY__ : null;
  if (host && typeof host.setLandscape === 'function') {
    try {
      const res = await host.setLandscape(wantLandscape);
      syncViewportClasses();
      if (res && res.supported === false) {
        toast('当前客户端不支持自动旋转，请开启手机自动旋转并横持设备', 'info', 3400);
        return false;
      }
      if (res && res.ok) {
        if (wantLandscape) _orientHintDismissed = false;
        return true;
      }
      if (res && res.reason && res.reason !== 'ORIENTATION_SUPERSEDED') {
        toast('横屏切换未生效，可旋转手机自动横屏', 'info', 3000);
      }
      return false;
    } catch (e) {
      toast('横屏切换失败，请旋转手机自动横屏', 'info', 3000);
      return false;
    }
  }
  try {
    if (wantLandscape) {
      const root = document.documentElement;
      if (!document.fullscreenElement) {
        const reqFs = root.requestFullscreen || root.webkitRequestFullscreen;
        if (reqFs) {
          try { await reqFs.call(root); } catch (e) { /* iOS Safari 等环境忽略 */ }
        }
      }
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
        syncViewportClasses();
        toast('已切换横屏显示', 'good', 2000);
        return true;
      }
    } else {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        try { screen.orientation.unlock(); } catch (e) {}
      }
      if (document.fullscreenElement && document.exitFullscreen) {
        try { await document.exitFullscreen(); } catch (e) {}
      }
      syncViewportClasses();
      return true;
    }
  } catch (e) { /* 浏览器阻止自动锁屏时提示用户手动横持 */ }
  syncViewportClasses();
  if (wantLandscape && window.innerHeight > window.innerWidth) {
    toast('当前浏览器不支持自动锁横屏，请开启手机自动旋转并横持设备', 'info', 3600);
  }
  return false;
}

function setTouchMode(on) {
  G.touchMode = !!on;
  document.body.classList.toggle('touch-mode', G.touchMode);
  syncViewportClasses();
  if (G.touchMode && typeof updateTouchUI === 'function') updateTouchUI();
}

function updateTouchUI() {
  if (!G.touchMode) return;
  syncViewportClasses();
  const walkPad = $('touchWalkPad');
  if (walkPad) {
    const seated = !!(G.walk && G.walk.active && G.walk.inTrain && G.walk.inTrain.seated);
    walkPad.classList.toggle('hidden', seated);
    if (seated && (touchWalkStick.x || touchWalkStick.y)) {
      touchWalkStick.x = 0; touchWalkStick.y = 0;
      const wk = $('touchWalkKnob');
      if (wk) wk.style.transform = '';
    }
  }
  const tAts = $('tAts');
  if (tAts && typeof ATS !== 'undefined') tAts.classList.toggle('on', !!ATS.on);
  if (G.walk && G.walk.active) return;

  const knob = $('tKnob'), fill = $('tFill'), txt = $('tLeverTxt');
  if (!knob || !fill) return;
  const lv = clamp(Number.isFinite(G.lever) ? G.lever : 0, -1, 1);
  const pct = (lv + 1) / 2;
  knob.style.left = (pct * 100).toFixed(1) + '%';
  if (lv >= 0) {
    fill.style.left = '50%';
    fill.style.width = ((pct - 0.5) * 100).toFixed(1) + '%';
    fill.style.background = 'rgba(140,198,63,.55)';
  } else {
    fill.style.left = (pct * 100).toFixed(1) + '%';
    fill.style.width = ((0.5 - pct) * 100).toFixed(1) + '%';
    fill.style.background = 'rgba(255,107,90,.55)';
  }
  if (txt) txt.textContent = G.eb ? '紧急制动' : lv > 0.005 ? `牵引 ${Math.round(lv * 100)}%`
    : lv < -0.005 ? `制动 ${Math.round(-lv * 100)}%` : '0%';
  const tn = $('tNotch');
  if (tn) {
    const liveNotch = (G.ato || G.notchMode === 'smooth')
      ? (typeof nearestNotch === 'function' ? nearestNotch(lv) : (G.drive ? G.drive.notch : 0))
      : (Number.isFinite(G.notch) ? Math.round(G.notch) : 0);
    tn.textContent = (typeof notchLabel === 'function')
      ? notchLabel(liveNotch, G.eb)
      : (G.eb ? 'EB' : liveNotch > 0 ? 'P' + liveNotch : liveNotch < 0 ? 'B' + (-liveNotch) : 'N');
  }
  const tc = $('tCbtc');
  if (tc) {
    const badge = G.cbtcBadge || (G.sigMode === 'fixed' ? (G.ato ? 'AM-I' : 'SM-I') : (G.ato ? 'AM-C' : 'SM-C'));
    tc.textContent = badge;
    tc.className = 'touch-cbtc-tag' + ((badge === 'NRM' || badge === 'OFF') ? ' nrm' : (badge.endsWith('-I') || badge === 'RM') ? ' warn' : '');
  }
  const d = $('tDoor');
  if (d) {
    d.textContent = G.doorsOpen ? '关门' : '开门';
    d.classList.toggle('open', !!G.doorsOpen);
  }
  const a = $('tAto');
  if (a) a.classList.toggle('on', !!G.ato);
  const e = $('tEb');
  if (e) {
    e.classList.toggle('on', !!G.eb);
    e.textContent = (G.eb && G.v < 0.1) ? '缓解' : '紧急';
  }
  const s = $('tSpeed'), l = $('tLimit');
  if (s) s.textContent = Math.round(G.v * 3.6);
  if (l) l.textContent = Math.round(G.vPermitted != null ? G.vPermitted : (G.limit || 80));

  /* 情境操作胶囊：按需显示故障处置/退行授权/指差确认/控车模式/回正视角 */
  const ctxBox = $('touchCtx');
  if (ctxBox) {
    const items = [];
    if (G.fault) items.push(['fault', 'warn', '处置故障']);
    if (G.stopStatus === 'overshoot_auth' && !G.reverseAuth && Math.abs(G.v) <= 0.15 && !G.doorsOpen) {
      items.push(['reverse', 'warn', '授权退行 (B)']);
    } else if (G.reverseAuth) {
      items.push(['reverse-active', 'ok', '退行中 ≤5km/h']);
    } else if (G.respotNeeded) {
      items.push(['respot-tip', 'warn', '欠标·轻推+前移']);
    }
    if (G.cabCheckConfirmed === false) items.push(['confirm', 'ok', '指差确认']);
    if (G.controlMode && G.controlMode !== 'SM') items.push(['mode', '', `模式 ${G.controlMode}`]);
    if (G.camMode === 0 && (Math.abs(G.yaw) > 0.18 || Math.abs(G.pitch + 0.02) > 0.18)) {
      items.push(['recenter', '', '回正视角']);
    }
    const key = items.map(x => x.join(':')).join('|');
    if (key !== _lastTouchCtxKey) {
      _lastTouchCtxKey = key;
      ctxBox.innerHTML = items.map(([act, cls, label]) =>
        `<button type="button" data-tctx="${act}"${cls ? ` class="${cls}"` : ''}>${label}</button>`
      ).join('');
      ctxBox.classList.toggle('has-items', items.length > 0);
    }
  }
}

function bindTouch() {
  const box = $('touch');
  if (!box) return;
  const track = $('tTrack');
  let dragging = false;
  let trackPointerId = null;
  const setFromX = clientX => {
    if (G.mode !== 'driving' || G.paused || (G.walk && G.walk.active)) return;
    const r = track.getBoundingClientRect();
    if (r.width <= 0) return;
    const t = clamp((clientX - r.left) / r.width, 0, 1);
    setManualLever((t - 0.5) * 2);
    updateTouchUI();
  };
  if (track) {
    track.addEventListener('pointerdown', e => {
      if (G.mode !== 'driving' || G.paused || (G.walk && G.walk.active)) return;
      resumeTouchAudio();
      dragging = true;
      trackPointerId = e.pointerId;
      try { track.setPointerCapture(e.pointerId); } catch (err) { /* 部分浏览器不支持 */ }
      setFromX(e.clientX);
      e.preventDefault();
    });
    track.addEventListener('pointermove', e => {
      if (!dragging || (trackPointerId != null && e.pointerId !== trackPointerId)) return;
      setFromX(e.clientX);
      e.preventDefault();
    });
    const end = e => {
      if (e && trackPointerId != null && e.pointerId !== trackPointerId) return;
      dragging = false;
      trackPointerId = null;
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('lostpointercapture', () => { dragging = false; trackPointerId = null; });
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-touch]');
    if (!b) return;
    resumeTouchAudio();
    if (G.mode !== 'driving' || G.paused || (G.walk && G.walk.active)) return;
    const k = b.dataset.touch;
    if (k === 'door') { if (G.ato) toggleATO(false); if (G.doorsOpen) closeDoors(); else openDoors(); }
    else if (k === 'ato') toggleATO();
    else if (k === 'horn') AUDIO.horn();
    else if (k === 'eb') { if (G.eb) releaseEB(); else triggerEB('触屏紧急制动'); }
    else if (k === 'zero') setManualLever(0);
    else if (k === 'notch-up') stepManualNotch(1);
    else if (k === 'notch-down') stepManualNotch(-1);
    updateTouchUI();
    e.preventDefault();
  });

  /* 顶部快捷工具栏：视角 / 下车 / ATS / 横屏 / 暂停 */
  const tools = $('touchTools');
  if (tools) {
    tools.addEventListener('click', e => {
      const b = e.target.closest('button[data-ttool]');
      if (!b) return;
      resumeTouchAudio();
      const act = b.dataset.ttool;
      if (act === 'pause') {
        if (G.mode === 'driving') togglePause(true);
        else if (G.mode === 'paused') togglePause(false);
      } else if (act === 'orient') {
        requestLandscapeToggle();
      } else if (act === 'ats') {
        if (typeof ATS !== 'undefined') ATS.toggle();
      } else if (act === 'cam') {
        if (G.mode === 'driving' && !(G.walk && G.walk.active)) {
          G.camMode = (G.camMode + 1) % 4;
          toast(['司机室视角', '追车视角', '自由环绕', '站台视角'][G.camMode], 'info', 1600);
          updateCamera(0, true);
        }
      } else if (act === 'walk') {
        if (G.mode === 'driving') toggleWalk();
      }
      updateTouchUI();
      e.preventDefault();
    });
  }

  /* 情境操作胶囊 */
  const ctxBox = $('touchCtx');
  if (ctxBox) {
    ctxBox.addEventListener('click', e => {
      const b = e.target.closest('button[data-tctx]');
      if (!b || G.mode !== 'driving' || G.paused) return;
      resumeTouchAudio();
      const act = b.dataset.tctx;
      if (act === 'fault') clearFault(true);
      else if (act === 'reverse') authorizeReverseSpot();
      else if (act === 'reverse-active') toast('退行授权生效中 · 点【+】或右拖滑条慢速倒回标内，停稳即可开门', 'info', 3400);
      else if (act === 'respot-tip') toast('当前为欠标 · 无需退行，轻点【+】推一小格牵引前移对标即可', 'info', 3200);
      else if (act === 'confirm') confirmCabDispatch();
      else if (act === 'recenter') { G.yaw = 0; G.pitch = -0.02; }
      else if (act === 'mode') {
        const order = ['SM', 'RM', 'NRM'];
        const cur = order.indexOf(G.controlMode);
        setControlMode(order[(cur + 1) % order.length]);
      }
      updateTouchUI();
      e.preventDefault();
    });
  }

  /* 步行模式虚拟摇杆 */
  const walkPad = $('touchWalkPad');
  const walkKnob = $('touchWalkKnob');
  if (walkPad && walkKnob) {
    let stickPid = null;
    const setStick = (clientX, clientY) => {
      const r = walkPad.getBoundingClientRect();
      if (r.width <= 0) return;
      const knobW = walkKnob.offsetWidth || 38;
      const maxR = Math.max(18, (r.width - knobW) * 0.52);
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      walkKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      touchWalkStick.x = clamp(dx / maxR, -1, 1);
      touchWalkStick.y = clamp(-dy / maxR, -1, 1);
    };
    const resetStick = () => {
      stickPid = null;
      walkPad.classList.remove('active');
      walkKnob.style.transform = '';
      touchWalkStick.x = 0;
      touchWalkStick.y = 0;
    };
    walkPad.addEventListener('pointerdown', e => {
      if (G.mode !== 'driving' || G.paused || !(G.walk && G.walk.active)) return;
      resumeTouchAudio();
      stickPid = e.pointerId;
      walkPad.classList.add('active');
      try { walkPad.setPointerCapture(e.pointerId); } catch (err) {}
      setStick(e.clientX, e.clientY);
      e.preventDefault();
    });
    walkPad.addEventListener('pointermove', e => {
      if (stickPid == null || e.pointerId !== stickPid) return;
      setStick(e.clientX, e.clientY);
      e.preventDefault();
    });
    walkPad.addEventListener('pointerup', e => { if (e.pointerId === stickPid) resetStick(); });
    walkPad.addEventListener('pointercancel', e => { if (e.pointerId === stickPid) resetStick(); });
    walkPad.addEventListener('lostpointercapture', resetStick);
    window.addEventListener('blur', resetStick);
  }

  /* 触屏点击设施交互提示栏（替代按 E） */
  const hudAct = $('hudAction');
  if (hudAct) {
    hudAct.addEventListener('click', e => {
      if (!G.touchMode || G.mode !== 'driving' || G.paused || !(G.walk && G.walk.active)) return;
      resumeTouchAudio();
      walkInteractE();
      e.preventDefault();
    });
  }

  /* 主菜单横屏按钮与竖屏横屏提示条 */
  const menuOrientBtn = $('menuOrientBtn');
  if (menuOrientBtn) menuOrientBtn.addEventListener('click', () => requestLandscapeToggle());
  const promptBtn = $('orientPromptBtn');
  if (promptBtn) promptBtn.addEventListener('click', () => requestLandscapeToggle(true));
  const promptClose = $('orientPromptClose');
  if (promptClose) promptClose.addEventListener('click', () => { _orientHintDismissed = true; syncViewportClasses(); });

  window.addEventListener('metro:displaychange', () => {
    syncViewportClasses();
    if (typeof onResize === 'function') onResize();
  });
  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', () => {
      syncViewportClasses();
      if (typeof onResize === 'function') onResize();
    });
  }

  /* 自动识别：粗指针 / 移动系统 / 手机尺寸触摸屏（避免把带触屏的 Windows 笔记本误判为手机）。?touch=1 / ?touch=0 可显式覆写 */
  const forcedOn = /(?:\?|&)touch=1/.test(location.search);
  const forcedOff = /(?:\?|&)touch=0/.test(location.search);
  const isMobileEnv = typeof detectMobileGpu === 'function'
    ? detectMobileGpu()
    : !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  setTouchMode(!forcedOff && (forcedOn || isMobileEnv));
}

function bindInput() {
  bindTouch();
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'Escape') {
      const sm = $('saveCodeModal');
      if (sm && !sm.classList.contains('hidden')) {
        if (typeof closeSaveCodeModal === 'function') closeSaveCodeModal();
        else sm.classList.add('hidden');
        return;
      }
      const fm = $('fareModal');
      if (fm && !fm.classList.contains('hidden')) {
        if (typeof closeFareModal === 'function') closeFareModal();
        else fm.classList.add('hidden');
        return;
      }
    }
    keys[e.code] = true;
    if (G.mode === 'driving') {
      if (G.walk && G.walk.active) {
        if (e.code === 'KeyF') toggleWalk();
        if (e.code === 'KeyX') { alightPassengerTrain(); return; }
        /* E：车厢内就座/站起；站台上就近进入开门列车 */
        if (e.code === 'KeyE') { walkInteractE(); return; }
        /* G：接管任意列车（打开面板，列车进站后可直接接管） */
        if (e.code === 'KeyG') { toggleTakeoverPanel(); return; }
        if (e.code === 'KeyT' && G.walk.inTrain && typeof cycleTimeScale === 'function') { cycleTimeScale(); return; }
        if (e.code === 'Escape') {
          const tp = $('takeoverPanel');
          if (tp && !tp.classList.contains('hidden')) { hideTakeoverPanel(); return; }
          togglePause(true);
        }
        return;
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') stepManualNotch(1);
      if (e.code === 'KeyS' || e.code === 'ArrowDown') stepManualNotch(-1);
      if (e.code === 'KeyF') toggleWalk();
      if (e.code === 'KeyO') {
        if (G.ato) toggleATO(false);
        openDoors(e.shiftKey ? 'R' : 'L');
      }
      if (e.code === 'KeyP') { if (G.ato) toggleATO(false); closeDoors(); }
      if (e.code === 'KeyA') toggleATO();
      if (e.code === 'KeyT' && typeof cycleTimeScale === 'function') cycleTimeScale();
      if (e.code === 'KeyY') confirmCabDispatch();
      if (e.code === 'KeyH') AUDIO.horn();
      if (e.code === 'KeyL') clearFault(true);
      if (e.code === 'KeyK') toggleSignalMode();
      if (e.code === 'KeyB') authorizeReverseSpot();
      if (e.code === 'KeyN') {
        const order = ['SM', 'RM', 'NRM'];
        const cur = order.indexOf(G.controlMode);
        setControlMode(order[(cur + 1) % order.length]);
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (G.eb) releaseEB(); else triggerEB('司机手动施加');
      }
      if (e.code === 'KeyR') {
        if (G.eb) releaseEB();
        else { G.yaw = 0; G.pitch = -0.02; }
      }
      if (e.code === 'KeyC') { G.camMode = (G.camMode + 1) % 4; toast(['司机室视角', '追车视角', '自由环绕', '站台视角'][G.camMode], 'info', 1600); updateCamera(0, true); }
      if (e.code === 'Tab') {
        e.preventDefault();
        ATS.toggle();
      }
      if (e.code === 'F1') {
        e.preventDefault();
        $('hud').classList.toggle('on');
      }
      if (e.code === 'F3') {
        e.preventDefault();
        togglePerfBadge();
      }
      /* F4：逐项关效果做性能诊断（正常/关泛光/关阴影/半分辨率） */
      if (e.code === 'F4') {
        e.preventDefault();
        if (!$('perfBadge').classList.contains('on')) togglePerfBadge();
        cycleDiag();
      }
      if (e.code === 'Escape') togglePause(true);
    } else if (G.mode === 'paused') {
      if (e.code === 'Escape') togglePause(false);
    }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  /* ---------------- 手柄支持（P3-2）----------------
     左摇杆 Y 轴 → 手柄牵引/制动。这是模拟量最自然的输入，
     比键盘的点按更接近真实司控器。
       A(0)  → ATO 开关
       B(1)  → 开/关车门（按停站状态自动判断）
       X(2)  → 鸣笛
       Y(3)  → 视角循环
       LB(4) → 紧急制动施加/缓解
       RB(5) → 切换固定闭塞
     每帧轮询一次；没有手柄时开销可忽略（navigator.getGamepads 返回长度 0）。 */
  G.gamepad = { idx: -1, prev: {}, axis: 0 };
  window.__pollGamepad = (dt) => {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad = null;
    for (const p of pads) { if (p && p.connected) { pad = p; break; } }
    G.gamepad.connected = !!pad;
    if (!pad) return;
    if (G.mode !== 'driving' || G.paused || (G.walk && G.walk.active)) return;

    /* 左摇杆 Y：-1 = 推向上（牵引），+1 = 拉向下（制动）。死区 0.12 */
    const ax = pad.axes[1] != null ? pad.axes[1] : 0;
    const dead = Math.abs(ax) < 0.12 ? 0 : ax;
    if (dead !== 0) {
      /* 摇杆是绝对位置；级位模式吸附到最近级位，无级模式保留连续映射。 */
      if (setManualLever(-dead)) G.gamepad.axis = G.lever;
    } else if (G.gamepad.axis !== 0) {
      /* 摇杆回中 → 手柄归零。不回零会让列车一直带着上次的牵引/制动。 */
      if (setManualLever(0)) G.gamepad.axis = 0;
    }

    /* 按钮：只在按下沿触发一次 */
    const btn = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const edge = (i) => {
      const now = btn(i);
      const was = !!G.gamepad.prev[i];
      G.gamepad.prev[i] = now;
      return now && !was;
    };
    if (edge(0)) toggleATO();
    if (edge(1)) {
      if (G.doorsOpen) closeDoors();
      else openDoors();
    }
    if (edge(2)) AUDIO.horn();
    if (edge(3)) {
      G.camMode = (G.camMode + 1) % 4;
      toast(['司机室视角', '追车视角', '自由环绕', '站台视角'][G.camMode], 'info', 1600);
      updateCamera(0, true);
    }
    if (edge(4)) { if (G.eb) releaseEB(); else triggerEB('手柄施加'); }
    if (edge(5)) toggleSignalMode();
  };

  const transferList = $('transferList');
  if (transferList) transferList.addEventListener('click', e => {
    const b = e.target.closest('button[data-line]');
    if (b) performTransfer(b.dataset.line);
  });
  const transferBack = $('transferBack');
  if (transferBack) transferBack.addEventListener('click', () => {
    if (G.walk) G.walk.tpHidden = true;
    hideTransferPanel();
  });

  const canvas = $('scene');
  let cabRay = null, cabPointer = null;
  let pointerStartX = 0, pointerStartY = 0, dragTravel = 0;
  const activePointers = new Map();
  let primaryPointerId = null;
  let pinchDist = 0;

  const pickCabControl = (clientX, clientY) => {
    if (G.mode !== 'driving' || G.camMode !== 0 || (G.walk && G.walk.active) || !train || !train.cabControls || !train.cabControls.length) {
      return null;
    }
    if (typeof THREE === 'undefined' || !THREE.Raycaster || !THREE.Vector2) return null;
    if (!cabRay) { cabRay = new THREE.Raycaster(); cabPointer = new THREE.Vector2(); }
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    cabPointer.x = ((clientX - r.left) / r.width) * 2 - 1;
    cabPointer.y = -((clientY - r.top) / r.height) * 2 + 1;
    cabRay.setFromCamera(cabPointer, camera);
    const meshes = train.cabControls.map(c => c.mesh);
    const hits = cabRay.intersectObjects(meshes, false);
    return hits.length ? hits[0] : null;
  };

  const clearCanvasPointers = () => {
    activePointers.clear();
    primaryPointerId = null;
    pinchDist = 0;
    G.dragging = false;
  };

  canvas.addEventListener('pointerdown', e => {
    resumeTouchAudio();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      primaryPointerId = e.pointerId;
      G.dragging = true;
      G.lastX = e.clientX; G.lastY = e.clientY;
      pointerStartX = e.clientX; pointerStartY = e.clientY;
      dragTravel = 0;
      pinchDist = 0;
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragTravel = 999;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        if (G.mode === 'driving' && G.camMode === 2 && !(G.walk && G.walk.active)) {
          const pts = [...activePointers.values()];
          const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (pinchDist > 0 && d > 0) {
            G.orbit.dist = clamp(G.orbit.dist - (d - pinchDist) * 0.22, 12, 140);
          }
          pinchDist = d;
        }
        return;
      }
      if (G.dragging && e.pointerId === primaryPointerId) {
        if (G.mode !== 'driving') return;
        const dx = e.clientX - G.lastX, dy = e.clientY - G.lastY;
        dragTravel += Math.hypot(dx, dy);
        G.lastX = e.clientX; G.lastY = e.clientY;
        const sens = e.pointerType === 'touch' ? 1.35 : 1.0;
        if (G.walk && G.walk.active) {
          G.walk.yaw -= dx * 0.0032 * sens;
          G.walk.pitch = clamp(G.walk.pitch - dy * 0.0028 * sens, -1.1, 1.1);
          return;
        }
        if (G.camMode === 0) {
          G.yaw = clamp(G.yaw - dx * 0.0032 * sens, -1.65, 1.65);
          G.pitch = clamp(G.pitch - dy * 0.0028 * sens, -0.95, 0.45);
        } else if (G.camMode === 2) {
          G.orbit.az -= dx * 0.006 * sens;
          G.orbit.el = clamp(G.orbit.el + dy * 0.004 * sens, 0.02, 1.1);
        }
        return;
      }
    }
    if (e.pointerType === 'touch') return;
    // 司机室悬停高光与提示（仅鼠标指针）
    const hit = pickCabControl(e.clientX, e.clientY);
    if (hit && hit.object && hit.object.userData.cabCtrlId) {
      const id = hit.object.userData.cabCtrlId;
      G.cabHover = {
        id,
        label: hit.object.userData.cabCtrlLabel || id,
        state: typeof describeCabControlState === 'function' ? describeCabControlState(id) : ''
      };
      canvas.style.cursor = 'pointer';
    } else {
      if (G.cabHover) G.cabHover = null;
      canvas.style.cursor = '';
    }
  });
  const endCanvasPointer = (e, allowClick) => {
    const clickTol = e.pointerType === 'touch' ? 12 : 6;
    const wasClick = allowClick && G.dragging && e.pointerId === primaryPointerId && dragTravel < clickTol && (e.pointerType === 'touch' || e.button === 0);
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      const [id, pt] = activePointers.entries().next().value;
      primaryPointerId = id;
      G.lastX = pt.x; G.lastY = pt.y;
      pinchDist = 0;
    } else if (activePointers.size === 0) {
      clearCanvasPointers();
    }
    if (wasClick) {
      const hit = pickCabControl(e.clientX, e.clientY);
      if (hit && hit.object && hit.object.userData.cabCtrlId && typeof handleCabControlClick === 'function') {
        handleCabControlClick(hit.object.userData.cabCtrlId, hit.uv);
      }
    }
  };
  canvas.addEventListener('pointerup', e => endCanvasPointer(e, true));
  canvas.addEventListener('pointercancel', e => endCanvasPointer(e, false));
  canvas.addEventListener('lostpointercapture', e => endCanvasPointer(e, false));
  canvas.addEventListener('wheel', e => {
    if (G.mode !== 'driving') return;
    if (G.camMode === 2) G.orbit.dist = clamp(G.orbit.dist + e.deltaY * 0.03, 12, 140);
  }, { passive: true });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); G.yaw = 0; G.pitch = -0.02; });

  window.addEventListener('blur', () => { clearCanvasPointers(); if (G.mode === 'driving') togglePause(true); });
}

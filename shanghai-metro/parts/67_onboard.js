/* =====================================================================
   新手引导（P4-2）
   ---------------------------------------------------------------------
   首次进入驾驶时给出 3 步操作指引：起步 / 制动对位 / 开门。
   引导打开期间冻结主循环，避免玩家还在读字车就动了。
   `sm_onboarded` 记录已看过；暂停菜单可随时重看。
   ===================================================================== */

const ONBOARD_KEY = 'sm_onboarded';

function onboardStepText(i) {
  const touch = !!G.touchMode;
  const sp = (typeof train !== 'undefined' && train && train.spec)
    ? train.spec
    : (typeof lineConsistSpec === 'function' && typeof line !== 'undefined' && line ? lineConsistSpec(line) : null);
  const goa4 = !!(sp && sp.goa4);
  const tol = (typeof difficultyProfile === 'function')
    ? difficultyProfile(G.diff).stopFullTol.toFixed(2)
    : '0.35';
  if (i === 0) {
    if (touch) {
      return goa4
        ? '本线支持 GoA4 自动运行：可点左下「ATO」自动启停，或拖动底部手柄向右进入「牵引」区手动接管。'
        : '拖动底部触屏手柄向右进入「牵引」区即可起动，松手保持当前级位。';
    }
    if (goa4) {
      return '本线为 GoA4 全自动驾驶：按 A 启用自动运行与停站，也可随时按 W/S 手动接管牵引与制动。';
    }
    if (G.ato) {
      return '当前已开启 ATO 自动运行：可继续交由 ATO 驾驶，或随时按 A 退回人工模式后用 W/S 控车。';
    }
    return '按 W 给牵引（松开后保持级位），按 S 回零或制动，注意前方信号与限速。';
  }
  if (i === 1) {
    return touch
      ? `看左上角「停车标」的距离。提前把圆钮向左拖到「制动」区，让列车在停车标前停稳；偏差 ${tol} m 内满分。`
      : `看左上角「停车标」的距离。提前按 S 制动，让列车在停车标前停稳；偏差 ${tol} m 内满分。`;
  }
  return touch
    ? '停稳后点「开门」。车门打开后才能办理乘降；关门后牵引联锁才会解除。'
    : '停稳后按 O 开门、按 P 关门。车门未关闭时牵引会被联锁锁定。';
}

function onboardRender() {
  const i = Math.max(0, Math.min(2, G.onboardStep || 0));
  const title = ['起步', '制动对位', '开门办客'][i];
  $('obTitle').textContent = `${i + 1} / 3 · ${title}`;
  $('obText').textContent = onboardStepText(i);
  const dots = $('obDots');
  if (dots) [...dots.children].forEach((d, k) => d.classList.toggle('on', k <= i));
  $('obNext').textContent = i >= 2 ? '开始值乘' : '下一步';
}

function onboardShow(force) {
  if (!force && (G.exam || G.playMode === 'sandbox' || (G.walk && G.walk.active))) return false;
  if (!force) {
    try { if (localStorage.getItem(ONBOARD_KEY)) return false; } catch (e) { /* 忽略 */ }
  }
  if (G.mode !== 'driving' && !force) return false;
  G.onboardStep = 0;
  G.onboardOpen = true;
  onboardRender();
  $('onboard').classList.remove('hidden');
  return true;
}

function onboardFinish() {
  G.onboardOpen = false;
  $('onboard').classList.add('hidden');
  try {
    localStorage.setItem(ONBOARD_KEY, '1');
    if (typeof notifyHostSaveDirty === 'function') notifyHostSaveDirty('profile');
  } catch (e) { /* 忽略 */ }
  if (G.mode === 'driving') { clock.getDelta(); }
}

function onboardNext() {
  G.onboardStep = (G.onboardStep || 0) + 1;
  if (G.onboardStep >= 3) { onboardFinish(); return; }
  onboardRender();
}

function bindOnboard() {
  const next = $('obNext'), skip = $('obSkip');
  if (next) next.addEventListener('click', () => { AUDIO.beep(); onboardNext(); });
  if (skip) skip.addEventListener('click', () => onboardFinish());
  const guide = $('pGuide');
  if (guide) guide.addEventListener('click', () => {
    $('pause').classList.add('hidden');
    G.mode = 'driving';
    clock.getDelta();
    onboardShow(true);
  });
}

/* 首次进入驾驶时调用；force 时无视 sm_onboarded 重播 */
function maybeShowOnboard(force) {
  return onboardShow(!!force);
}

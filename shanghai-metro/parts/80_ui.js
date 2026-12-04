/* ================================================================
   界面接线 / 启动
   ================================================================ */
function routeTT(route) {
  // 站间距离按经纬度近似累加
  let d = 0;
  const st = route.stations || LINES[route.line].stations;
  const seg = (a, b) => {
    const dx = (b.lon - a.lon) * 111320 * Math.cos(a.lat * D2R);
    const dz = (b.lat - a.lat) * 111132;
    return Math.hypot(dx, dz);
  };
  for (let i = 0; i < st.length - 1; i++) d += seg(st[i], st[i + 1]);
  if (route.loop) d += seg(st[st.length - 1], st[0]);
  return d / 1000;
}

function routeMapSVG(route) {
  const allSt = route.stations || LINES[route.line].stations;
  const st = route.stopPlan ? allSt.filter((_, i) => route.stopPlan.includes(i)) : allSt;
  const l = LINES[route.line];
  const W = 190, H = 64, pad = 10;
  const lats = st.map(s => s.lat), lons = st.map(s => s.lon);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const spanX = (maxLon - minLon) || 1, spanY = (maxLat - minLat) || 1;
  const k = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
  const pts = st.map(s => {
    const x = pad + (s.lon - minLon) * k + (W - pad * 2 - spanX * k) / 2;
    const y = H - pad - (s.lat - minLat) * k - (H - pad * 2 - spanY * k) / 2;
    return [x, y];
  });
  let d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  if (route.loop) d += ' Z';
  const dots = pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4" fill="#0b0f12" stroke="${l.color}" stroke-width="1.6"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}">
    <path d="${d}" fill="none" stroke="${l.color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
    ${dots}
    <circle cx="${pts[0][0].toFixed(1)}" cy="${pts[0][1].toFixed(1)}" r="4.2" fill="${l.color}"/>
    <circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="4.2" fill="${l.color}"/>
  </svg>`;
}

/* ---------------- 生涯进度（本地存档，按线路分层） ----------------
   存储结构：
     sm_career  { routeId: {score, grade}, routeId:rev: {...} }   逐交路最高分
   导出结构（带版本与时间戳，便于跨设备迁移）：
     { v:1, at:<ISO>, routes:{...}, settings:{...} }
   分层目的：用户换电脑/清缓存后能带走成绩，不再「一清就没」。 */
let _hostSaveSuppressed = false;
function notifyHostSaveDirty(kind) {
  if (_hostSaveSuppressed) return;
  const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
  if (host && typeof host.markDirty === 'function') {
    try { host.markDirty(kind || 'profile'); } catch (e) {}
  }
}

function loadCareer() {
  try { return JSON.parse(localStorage.getItem('sm_career') || '{}'); } catch (e) { return {}; }
}
function saveCareer(id, score, grade) {
  const c = loadCareer();
  if (!c[id] || score > c[id].score) c[id] = { score, grade };
  try {
    localStorage.setItem('sm_career', JSON.stringify(c));
    notifyHostSaveDirty('profile');
  } catch (e) { console.warn('[career] 存档写入失败', e); }
}

/** 按线路分组，供菜单显示「本线已完成几个交路」 */
function careerByLine() {
  const c = loadCareer();
  const out = {};
  for (const id in c) {
    const base = id.replace(/:rev$|:day$/, '');
    const r = (typeof ROUTES !== 'undefined') ? ROUTES.find(x => x.id === base) : null;
    if (!r) continue;
    const l = LINES[r.line];
    if (!l) continue;
    const key = l.name;
    if (!out[key]) out[key] = { name: key, badge: l.badge, color: l.color, done: 0, total: 0, best: null };
    out[key].done++;
    if (!out[key].best || c[id].score > out[key].best.score) out[key].best = { score: c[id].score, grade: c[id].grade };
  }
  /* 分母：该线路在 ROUTES 里的交路数 */
  for (const r of ROUTES) {
    const l = LINES[r.line];
    if (!l) continue;
    if (!out[l.name]) out[l.name] = { name: l.name, badge: l.badge, color: l.color, done: 0, total: 0, best: null };
    out[l.name].total++;
  }
  return Object.values(out).sort((a, b) => (parseInt(a.badge) || 99) - (parseInt(b.badge) || 99));
}

function utf8ByteLength(str) {
  const s = String(str || '');
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return unescape(encodeURIComponent(s)).length;
}

/** 构造紧凑存档载荷，并按 maxBytes 预算自适应裁剪流水以适配云端 16KB 限制 */
function buildCompactSavePayload(opts) {
  const onboarded = (() => {
    try { return typeof localStorage !== 'undefined' && !!localStorage.getItem('sm_onboarded'); } catch (e) { return false; }
  })();
  const wallet = typeof loadFareWallet === 'function' ? loadFareWallet() : undefined;
  const payload = {
    v: 1,
    updatedAt: Date.now(),
    at: new Date().toISOString(),
    routes: loadCareer(),
    settings: loadSettings(),
    fareWallet: wallet,
    onboarded
  };
  const maxBytes = opts && Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : 0;
  if (!maxBytes) return JSON.stringify(payload, null, 2);

  let json = JSON.stringify(payload);
  if (utf8ByteLength(json) <= maxBytes || !payload.fareWallet) return json;

  payload.fareWallet = JSON.parse(JSON.stringify(payload.fareWallet));
  if (Array.isArray(payload.fareWallet.incomeLog)) payload.fareWallet.incomeLog = payload.fareWallet.incomeLog.slice(0, 6);
  if (Array.isArray(payload.fareWallet.trips)) payload.fareWallet.trips = payload.fareWallet.trips.slice(0, 6);
  json = JSON.stringify(payload);
  if (utf8ByteLength(json) <= maxBytes) return json;

  payload.fareWallet.incomeLog = [];
  payload.fareWallet.trips = [];
  json = JSON.stringify(payload);
  if (utf8ByteLength(json) <= maxBytes) return json;

  if (Array.isArray(payload.fareWallet.tickets)) {
    payload.fareWallet.tickets = payload.fareWallet.tickets.slice(0, 12);
    json = JSON.stringify(payload);
  }
  return json;
}

/** 导出存档为可下载的 JSON 字符串 */
function exportSave() {
  const payload = {
    v: 1,
    updatedAt: Date.now(),
    at: new Date().toISOString(),
    routes: loadCareer(),
    settings: loadSettings(),
    fareWallet: typeof loadFareWallet === 'function' ? loadFareWallet() : undefined
  };
  return JSON.stringify(payload, null, 2);
}

/** 导入存档。返回 {ok, routes, added, settings, wallet, reason} */
function importSave(text, opts) {
  const o = opts || {};
  let data;
  try { data = JSON.parse(text); } catch (e) {
    return { ok: false, reason: '不是合法的 JSON' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: '内容为空' };
  if (data.v !== 1) return { ok: false, reason: `不支持的存档版本：${data.v}` };

  const clean = {};
  if (data.routes && typeof data.routes === 'object') {
    for (const id in data.routes) {
      const v = data.routes[id];
      if (!v || typeof v.score !== 'number' || typeof v.grade !== 'string') continue;
      clean[id] = { score: Math.round(v.score), grade: String(v.grade).slice(0, 2) };
    }
  }
  const hasRoutes = Object.keys(clean).length > 0;
  const hasWallet = !!(data.fareWallet && typeof data.fareWallet === 'object');
  const hasSettings = !!(data.settings && typeof data.settings === 'object');
  if (!hasRoutes && !hasWallet && !hasSettings) return { ok: false, reason: '没有可用的成绩或钱包记录' };

  const cur = loadCareer();
  let added = 0;
  let upgraded = 0;
  for (const id in clean) {
    if (!cur[id]) { cur[id] = clean[id]; added++; }
    else if (clean[id].score > cur[id].score) { cur[id] = clean[id]; upgraded++; }
  }
  try { localStorage.setItem('sm_career', JSON.stringify(cur)); } catch (e) {
    return { ok: false, reason: '写入失败：' + e.message };
  }
  if (hasSettings) {
    try {
      const hadLocal = !!localStorage.getItem(SETTINGS_KEY);
      if (!o.fromHostSync || !hadLocal) {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign(loadSettings(), data.settings)));
      }
    } catch (e) { /* 设置写入失败不影响成绩 */ }
  }
  if (hasWallet && typeof mergeImportedFareWallet === 'function') {
    try {
      mergeImportedFareWallet(data.fareWallet, undefined, { skipNotify: !!o.fromHostSync });
      if (typeof refreshWalletUi === 'function') refreshWalletUi();
    } catch (e) {}
  }
  if (data.onboarded) {
    try { localStorage.setItem('sm_onboarded', '1'); } catch (e) {}
  }
  if (!o.fromHostSync) notifyHostSaveDirty('profile');
  return { ok: true, routes: Object.keys(clean).length, added, upgraded, settings: hasSettings, wallet: hasWallet };
}

/** 供小黑盒小程序合并云存档/本地隔离存储并刷新界面 */
function applyExternalSaveSnapshot(profileObj, sessionStr) {
  let routesAdded = 0;
  let restoredWallet = false;
  let restoredSession = false;
  _hostSaveSuppressed = true;
  try {
    if (profileObj && typeof profileObj === 'object') {
      const txt = JSON.stringify(profileObj);
      const r = importSave(txt, { fromHostSync: true });
      if (r.ok) {
        routesAdded = (r.added || 0) + (r.upgraded || 0);
        restoredWallet = !!r.wallet;
      }
    }
    if (typeof sessionStr === 'string' && sessionStr.trim() && typeof sessionFromSave === 'function') {
      const existing = (() => {
        try { return localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
      })();
      if (!existing && sessionFromSave(sessionStr).ok) {
        try {
          localStorage.setItem(SESSION_KEY, sessionStr);
          restoredSession = true;
        } catch (e) {}
      }
    }
  } finally {
    _hostSaveSuppressed = false;
  }
  const changed = routesAdded > 0 || restoredWallet || restoredSession;
  if (changed) {
    if (typeof renderRouteCards === 'function') renderRouteCards();
    if (typeof applySettings === 'function') applySettings();
    if (typeof refreshWalletUi === 'function') refreshWalletUi();
    if (restoredSession && typeof sessionResumePrompt === 'function') sessionResumePrompt();
  }
  return { changed, routesAdded, restoredWallet, restoredSession };
}

/* ---------------- 设置持久化 ----------------
   之前时段/天气/难度/画质/音量/震动每次重开页面都重置，是线上使用时最刺眼的
   体验问题之一（每开一次要重设一遍）。这里统一存 sm_settings。 */
const SETTINGS_KEY = 'sm_settings';
const SETTINGS_DEFAULTS = {
  tod: 'dusk', weather: 'clear', diff: 'normal',
  quality: 'high', voice: 'on', shakeOn: true, volume: 0.7,
  hudMinimal: false,
  /* 自动限速（ATP 超速防护）：默认关闭 —— 玩家要求「取消自动限速」，
     想按真实限速自己控速的人可以在这里打开。 */
  autoLimit: false
};

function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) {
    console.warn('[settings] 读取失败，使用默认值', e);
  }
  /* 逐字段校验：存档可能来自旧版本或被手改，脏值一律回退默认 */
  const out = Object.assign({}, SETTINGS_DEFAULTS);
  if (THEMES[s.tod]) out.tod = s.tod;
  if (typeof WEATHER !== 'undefined' && WEATHER[s.weather]) out.weather = s.weather;
  if (['easy', 'normal', 'hard'].includes(s.diff)) out.diff = s.diff;
  if (['high', 'medium', 'low'].includes(s.quality)) {
    out.quality = s.quality;
  } else if (typeof detectMobileGpu === 'function' && detectMobileGpu()) {
    out.quality = 'medium';
  }
  /* 旧版本的「帧率偏低自动降档」会把「流畅」永久写进存档。没有「手动选择」标记的 low 一律视为
     自动降档遗留，回到标准档；用户手动选的流畅（带 qualityManual 标记）则保留。 */
  if (out.quality === 'low' && !s.qualityManual) out.quality = SETTINGS_DEFAULTS.quality === 'low' ? 'medium' : SETTINGS_DEFAULTS.quality;
  if (s.qualityManual) out.qualityManual = true;
  /* v1.0 无随包原声或横屏窄栏误触会把 voice:'off' 永久留在同源 localStorage 中，导致升级后一直显示「静音字幕」。
     比照上方 qualityManual：仅带 voiceManual 显式标记的 off 才保留，旧遗留无标记 off 自动恢复默认开启。 */
  if (s.voice === 'on') out.voice = 'on';
  else if (s.voice === 'off' && s.voiceManual) out.voice = 'off';
  if (s.voiceManual) out.voiceManual = true;
  if (typeof s.shakeOn === 'boolean') out.shakeOn = s.shakeOn;
  if (typeof s.hudMinimal === 'boolean') out.hudMinimal = s.hudMinimal;
  if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) out.volume = s.volume;
  return out;
}

function saveSettings(patch) {
  const cur = loadSettings();
  const next = Object.assign(cur, patch || {});
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    notifyHostSaveDirty('profile');
  } catch (e) {
    console.warn('[settings] 写入失败', e);
  }
  return next;
}

/** 把设置灌进 G 与 UI 的选中态（启动时调用一次） */
function applySettings() {
  const s = loadSettings();
  G.tod = s.tod;
  G.weather = s.weather;
  G.diff = s.diff;
  G.quality = s.quality;
  G.voice = s.voice;
  G.shakeOn = s.shakeOn;
  G.hudMinimal = !!s.hudMinimal;
  G.autoLimit = false;
  theme = THEMES[G.tod];

  /* 关键：读档后必须按新档位重算像素预算。
     不重算的后果 —— initRenderer 里先用 'medium'（2.1 MP）建好渲染器，
     之后 applySettings 把 G.quality 改成用户存的 'high'，但 renderer
     的 pixelRatio 一直是 medium 的值。表现是：设置里选「精细」，
     实际仍按 1930×1086 渲染再拉伸到 2K/4K 屏，所有 3D 文字都发虚。
     这正是「字体不清晰」的第二个主因。 */
  if (typeof applyRenderScale === 'function') applyRenderScale();

  /* 回填按钮选中态：分组按钮用 data-v 与设置值比对 */
  const mark = (groupId, val) => {
    const box = $(groupId);
    if (!box) return;
    [...box.children].forEach(b => b.classList.toggle('on', b.dataset.v === String(val)));
  };
  mark('todGroup', s.tod);
  mark('weatherGroup', s.weather);
  mark('diffGroup', s.diff);
  mark('qualGroup', s.quality);
  mark('voiceGroup', s.voice);
  mark('pVoiceGroup', s.voice);
  mark('shakeGroup', s.shakeOn ? 'on' : 'off');
  const vol = $('volRange');
  if (vol) vol.value = Math.round(s.volume * 100);
  return s;
}

/** 交路检索：线路名称/编号、交路名、方向、车型与途经站名全部参与匹配 */
function routeMatchQuery(r, q) {
  if (!q) return true;
  const l = LINES[r.line] || {};
  const parts = [l.name, l.badge, r.seg, r.segEn, r.title, r.sub, r.desc, r.start, String(l.lineNo) === '51' ? '机场联络线' : ''];
  const st = r.stations || l.stations || [];
  for (const s of st) parts.push(s.zh, s.en);
  if (r.stopPlan && l.stations) {
    for (const i of r.stopPlan) { const s = l.stations[i]; if (s) parts.push(s.zh, s.en); }
  }
  return parts.some(p => p != null && String(p).toLowerCase().includes(q));
}

function renderRouteCards() {
  const box = $('routeList');
  if (!box) return;
  const career = loadCareer();
  const searchEl = $('routeSearch');
  const q = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
  const emptyEl = $('routeEmpty');
  const groups = linePickerGroups(ROUTES, LINES);
  $('statRoutes') && ($('statRoutes').textContent = groups.length);
  box.innerHTML = '';
  let shown = 0;
  groups.forEach(group => {
    const i = group.routeIdx, base = ROUTES[i];
    if (!group.routeIndices.some(idx => routeMatchQuery(ROUTES[idx], q))) return;
    const r = buildEffectiveRouteDef(base, LINES[base.line], 'std', false, LINES).def;
    if (base.id === 'full5' || base.id === 'full11') r.sub = `${r.stations.length} 站 · 标准主线 · ${LINES[base.line].vmax} km/h`;
    shown++;
    const l = LINES[r.line];
    const km = routeTT(r);
    const card = document.createElement('div');
    card.className = 'route-card';
    card.style.setProperty('--rc', l.color);
    card.style.setProperty('--rc-ink', typeof contrastInk === 'function' ? contrastInk(l.color) : '#08110a');
    if (l.color2) {
      card.classList.add('dual');
      card.style.setProperty('--rc2', l.color2);
    }
    card.dataset.i = i;
    card.dataset.line = group.key;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${l.name}，选择交路与方向`);
    card.classList.toggle('on', group.routeIndices.includes(G.routeIdx));
    const best = career[r.id], rev = career[r.id + ':rev'], day = career[r.id + ':day'];
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(l) : { label: l.stock, cars: l.cars, vmax: l.vmax || 80 };
    card.innerHTML = `
      <div>
        <div class="rc-line"><span class="rc-badge">${l.badge}</span><span class="rc-seg">${String(l.lineNo) === '51' ? '机场联络线' : l.name} · 选择交路与方向</span>${best ? `<span class="rc-career">${best.grade} · ${best.score}</span>` : ''}${rev ? `<span class="rc-career rev">反 ${rev.grade} · ${rev.score}</span>` : ''}${day ? `<span class="rc-career day">日 ${day.grade} · ${day.score}</span>` : ''}</div>
        <div class="rc-title">${r.title}<small>${r.sub}</small></div>
        <div class="rc-meta"><span><i>里程</i> ${km.toFixed(1)} km</span><span><i>车底</i> ${l.stock}</span><span><i>编组</i> ${sp.cars} 辆</span><span><i>最高时速</i> ${sp.vmax} km/h</span></div>
        <div class="rc-desc">${r.desc}</div>
      </div>
      <div class="rc-map">${routeMapSVG(r)}</div>`;
    const open = () => { selectRoute(i); $('startBtn').click(); };
    card.addEventListener('click', open);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
    box.appendChild(card);
  });
  if (emptyEl) emptyEl.classList.toggle('on', shown === 0);
  syncRouteScroll();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncRouteScroll);
}

function syncRouteScroll() {
  const box = $('routeList'), thumb = $('rlScrollThumb');
  if (!box || !thumb) return;
  const track = thumb.parentElement;
  if (!track) return;
  const sh = box.scrollHeight || 1, ch = box.clientHeight || 1;
  if (sh <= ch + 1) { track.style.opacity = '0'; return; }
  track.style.opacity = '1';
  const trackH = track.clientHeight || ch;
  const th = Math.max(28, Math.round((ch / sh) * trackH));
  const maxScroll = Math.max(1, sh - ch);
  const ty = Math.round((box.scrollTop / maxScroll) * Math.max(0, trackH - th));
  thumb.style.height = th + 'px';
  thumb.style.transform = `translateY(${ty}px)`;
}
if ($('routeList')) $('routeList').addEventListener('scroll', syncRouteScroll, { passive: true });

function selectRoute(i) {
  G.routeIdx = i;
  const def = ROUTES[i];
  const l = LINES[def.line];
  line = l;
  const group = linePickerGroups(ROUTES, LINES).find(g => g.routeIndices.includes(i));
  document.querySelectorAll('.route-card').forEach(c => c.classList.toggle('on', !!group && c.dataset.line === group.key));
  const display = buildEffectiveRouteDef(def, l, 'std', false, LINES).def;
  $('statDist').textContent = routeTT(display).toFixed(1);
  $('statStops').textContent = display.stopPlan ? display.stopPlan.length : display.stations.length;
  document.documentElement.style.setProperty('--line', l.color);
  document.documentElement.style.setProperty('--line-ink', typeof contrastInk === 'function' ? contrastInk(l.color) : '#0a1206');
  document.documentElement.style.setProperty('--line-glow', l.color + '66');
  if ($('pickerStock')) {
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(l) : { label: l.stock, cars: l.cars, vmax: l.vmax || 80 };
    const fam = typeof CONSIST_FAMILIES !== 'undefined' ? CONSIST_FAMILIES[sp.family] : null;
    const cap = sp.cars * (fam ? fam.aw2PaxPerCar : 310);
    $('pickerStock').textContent = `${l.name} · ${sp.label} · 定员 ${cap} 人 · 最高 ${sp.vmax} km/h`;
  }
  theme = THEMES[G.tod];
  rebuildHero();
}

function rebuildHero() {
  if (hero) {
    const heroScene = hero.scene;
    if (typeof disposeSceneResources === 'function' && typeof sharedRenderRoots === 'function') {
      disposeSceneResources(heroScene, sharedRenderRoots().filter(r => r !== heroScene));
    }
    hero = null;
  }
  try {
    buildHero();
    if (typeof setComposerScene === 'function') setComposerScene(hero.scene);
    else makeComposer(hero.scene);
  } catch (err) {
    hero = null;
    console.warn('[hero] 预览场景初始化降级', err);
  }
}

function bindMenu() {
  const searchEl = $('routeSearch');
  if (searchEl) {
    let timer = 0;
    searchEl.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(renderRouteCards, 120);
    });
    searchEl.addEventListener('keydown', e => {
      if (e.key === 'Escape') { searchEl.value = ''; renderRouteCards(); }
    });
  }
  $('todGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.tod = b.dataset.v;
    saveSettings({ tod: G.tod });
    [...$('todGroup').children].forEach(x => x.classList.toggle('on', x === b));
    theme = THEMES[G.tod];
    rebuildHero();
  });
  $('weatherGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.weather = b.dataset.v;
    saveSettings({ weather: G.weather });
    [...$('weatherGroup').children].forEach(x => x.classList.toggle('on', x === b));
    applyWeather(G.weather, scene);
    toast('天气 · ' + (WEATHER[G.weather] || WEATHER.clear).name, 'info', 1600);
  });
  const applyPlayMode = (v, silent = false) => {
    G.playMode = v === 'day' ? 'day' : v === 'sandbox' ? 'sandbox' : 'single';
    G.exam = v === 'exam';
    if (v === 'day') {
      G.dutyTrack = 'standard_duty';
      G.dutyTrackExplicit = 'standard_duty';
      G.dutyLocked = true;
    } else if (v === 'manual_master') {
      G.dutyTrack = 'manual_master';
      G.dutyTrackExplicit = 'manual_master';
      G.dutyLocked = true;
    } else if (v === 'sandbox') {
      G.dutyTrack = 'sandbox';
      G.dutyTrackExplicit = 'sandbox';
      G.dutyLocked = false;
    } else {
      G.dutyTrack = 'standard_duty';
      G.dutyTrackExplicit = '';
      G.dutyLocked = false;
    }
    [...$('modeGroup').children].forEach(x => x.classList.toggle('on', x.dataset.v === v));
    const menuMg = $('menuModeGroup');
    if (menuMg) [...menuMg.children].forEach(x => x.classList.toggle('on', x.dataset.v === v));
    if ($('brShiftRow')) $('brShiftRow').style.display = G.playMode === 'day' ? '' : 'none';
    if (!silent) {
      const label = v === 'day' ? '标准正线值乘 / 运营日 · 合规 ATO 可冲 S 级'
        : v === 'manual_master' ? '手动控车大师赛 · 锁定 SM 禁用 ATO，精度/冲击/电制动冲 S≥94'
          : v === 'sandbox' ? '全网漫游 & ATS 沙盒 · 自由跨线换乘与模拟添乘接管'
            : v === 'exam' ? '执照考试 · 五项考核全部达标才算通过'
              : '单趟执勤';
      toast(label, 'info', 2600);
    }
  };
  $('modeGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    applyPlayMode(b.dataset.v);
  });
  if ($('menuModeGroup')) $('menuModeGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    applyPlayMode(b.dataset.v);
  });
  const shiftGroup = $('shiftGroup');
  if (shiftGroup) shiftGroup.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.sessionMinutes = Number(b.dataset.v) || 120;
    [...shiftGroup.children].forEach(x => x.classList.toggle('on', x === b));
    if ($('brDay')) $('brDay').textContent = G.playMode === 'day'
      ? `运营日 · 约 ${G.sessionMinutes / 60} 小时 · 按图行车`
      : '单趟值乘';
  });

  $('diffGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.diff = b.dataset.v;
    saveSettings({ diff: G.diff });
    [...$('diffGroup').children].forEach(x => x.classList.toggle('on', x === b));
  });
  function setVoiceSetting(val, fromHudPill = false) {
    G.voice = val === 'off' ? 'off' : 'on';
    saveSettings({ voice: G.voice, voiceManual: true });
    AUDIO.voiceOn = G.voice === 'on';
    ['voiceGroup', 'pVoiceGroup'].forEach(id => {
      const box = $(id);
      if (!box) return;
      [...box.children].forEach(x => x.classList.toggle('on', x.dataset.v === G.voice));
    });
    if (!AUDIO.voiceOn) {
      if (typeof AUDIO.stopPA === 'function') AUDIO.stopPA();
    } else if (fromHudPill) {
      AUDIO.init();
      if (typeof AUDIO.unlockPA === 'function') AUDIO.unlockPA();
      const replayed = typeof AUDIO.replayLastMutedPA === 'function' && AUDIO.replayLastMutedPA();
      if (!replayed) {
        const box = $('hudPa');
        if (box) box.classList.remove('muted');
      }
      if (typeof toast === 'function') toast('已开启语音报站', 'good', 2400);
    }
  }
  ['voiceGroup', 'pVoiceGroup'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      setVoiceSetting(b.dataset.v, false);
    });
  });
  const hudPaEl = $('hudPa');
  if (hudPaEl) {
    hudPaEl.addEventListener('click', () => {
      if (!AUDIO.voiceOn) setVoiceSetting('on', true);
    });
  }
  const paMountBtn = $('paMountBtn'), paDirInput = $('paDirInput'), paMountStatus = $('paMountStatus');
  if (paMountBtn && paDirInput) {
    paMountBtn.addEventListener('click', () => paDirInput.click());
    paDirInput.addEventListener('change', () => {
      const files = paDirInput.files;
      if (!files || !files.length || typeof AUDIO.mountPaFiles !== 'function') return;
      const res = AUDIO.mountPaFiles(files);
      if (paMountStatus) paMountStatus.textContent = res.count ? `已挂载 ${res.count} 条音频` : '未识别到音频';
      if (typeof toast === 'function') toast(res.count ? `已挂载 ${res.count} 条本地报站音频` : '所选目录中未包含 MP3/音频文件', res.count ? 'good' : 'warn', 3600);
      paDirInput.value = '';
    });
  }

  function refreshBriefing() {
    const def = ROUTES[G.routeIdx];
    const l = LINES[def.line];
    const group = linePickerGroups(ROUTES, LINES).find(g => g.routeIndices.includes(G.routeIdx));
    const routeSelect = $('brRouteSelect');
    if (routeSelect && group) {
      routeSelect.replaceChildren(...group.routeIndices.map(idx => {
        const r = ROUTES[idx], option = document.createElement('option');
        option.value = String(idx);
        const legacy = !r.id.startsWith('full') && !r.id.startsWith('br');
        const title = buildEffectiveRouteDef(r, LINES[r.line], 'std', false, LINES).def.title;
        option.textContent = `${legacy ? '训练区段 · ' : ''}${r.seg} · ${title}`;
        option.selected = idx === G.routeIdx;
        return option;
      }));
    }
    const variants = (typeof routeVariantsFor === 'function')
      ? routeVariantsFor(def)
      : [{ id: 'std', kind: def.loop ? '环线' : (def.stopPlan ? '大站车' : '大交路'), title: def.title, seg: def.seg, segEn: def.segEn }];
    if (!variants.some(v => v.id === G.briefVariant)) G.briefVariant = variants[0].id;

    const svcGroup = $('brServiceGroup');
    if (svcGroup) {
      svcGroup.innerHTML = variants.map(v => {
        const endName = v.title ? v.title.split(/\s+/).pop() : '';
        const lbl = v.id === 'std' ? v.kind : `${v.kind}·${endName}`;
        return `<button type="button" data-v="${v.id}" title="${v.title || v.kind}" class="${v.id === G.briefVariant ? 'on' : ''}">${lbl}</button>`;
      }).join('');
    }

    const fwdEff = (typeof buildEffectiveRouteDef === 'function')
      ? buildEffectiveRouteDef(def, l, G.briefVariant, false, LINES)
      : { def, line: l, reverse: false, serviceKind: def.loop ? '环线' : '大交路' };
    const canRev = !(fwdEff.def.loop || fwdEff.def.stopPlan);
    if (!canRev) G.briefReverse = false;

    const fwdSt = fwdEff.def.stations || l.stations;
    const revEff = (canRev && typeof buildEffectiveRouteDef === 'function')
      ? buildEffectiveRouteDef(def, l, G.briefVariant, true, LINES)
      : null;
    const fwdCov = (typeof routePaCoverage === 'function')
      ? routePaCoverage(l.badge, fwdSt, { isLoop: fwdEff.def.loop, isExpress: !!fwdEff.def.stopPlan, stopPlan: fwdEff.def.stopPlan })
      : null;
    const revCov = (revEff && typeof routePaCoverage === 'function')
      ? routePaCoverage(l.badge, revEff.def.stations, { isLoop: false, isExpress: false })
      : null;

    const dirGroup = $('brDirGroup');
    if (dirGroup) {
      if (!canRev) {
        dirGroup.innerHTML = `<button type="button" data-v="fwd" class="on">${fwdEff.def.loop ? '环线正向' : '正向'}</button>`;
      } else {
        const s0 = fwdSt[0] ? fwdSt[0].zh : '', s1 = fwdSt[fwdSt.length - 1] ? fwdSt[fwdSt.length - 1].zh : '';
        const fwdFull = fwdCov && fwdCov.total > 0 && fwdCov.nextHit / fwdCov.total >= 0.8;
        const revFull = revCov && revCov.total > 0 && revCov.nextHit / revCov.total >= 0.8;
        dirGroup.innerHTML = `<button type="button" data-v="fwd" class="${!G.briefReverse ? 'on' : ''}">正向 (${s0}→${s1}${fwdFull && !revFull ? ' ★全原音' : ''})</button>`
          + `<button type="button" data-v="rev" class="${G.briefReverse ? 'on' : ''}">反向 (${s1}→${s0}${revFull && !fwdFull ? ' ★全原音' : ''})</button>`;
      }
    }

    const eff = G.briefReverse && revEff ? revEff : fwdEff;
    const st = eff.def.stations || l.stations;
    $('brTitle').textContent = '出乘简报';
    $('brSub').textContent = `${l.name} · ${eff.serviceKind} · ${eff.def.title}`;
    $('brTrain').textContent = l.badge + '014';
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(l) : { label: l.stock, cars: l.cars, vmax: l.vmax || 80 };
    const fam = typeof CONSIST_FAMILIES !== 'undefined' ? CONSIST_FAMILIES[sp.family] : null;
    const cap = sp.cars * (fam ? fam.aw2PaxPerCar : 310);
    if ($('brStock')) $('brStock').textContent = `${sp.label} · 定员 ${cap} 人 · 最高 ${sp.vmax} km/h`;
    if ($('brAtoHint')) $('brAtoHint').textContent = sp.goa4 ? 'GoA4 全自动驾驶（FAO 自动折返运行 · 支持手动接管）' : 'ATO 自动运行 · 自动停站开门（按 A）';
    if ($('brShiftRow')) $('brShiftRow').style.display = G.playMode === 'day' ? '' : 'none';
    $('brDepart').textContent = eff.def.start;
    if ($('brOperatingHours')) {
      const op = eff.def.operating;
      $('brOperatingHours').textContent = op ? `${ttFormatClock(op.first)}–${ttFormatClock(op.last)} · 工作日` : '训练交路 · 不套用未核实首末班';
    }
    const hasOfficial = eff.def.officialRunTimes
      || (G.briefVariant === 'std' && !eff.reverse && (
        (typeof OFFICIAL_RUN !== 'undefined' && OFFICIAL_RUN[def.id])
        || (typeof OFFICIAL_RUN_NETWORK !== 'undefined' && OFFICIAL_RUN_NETWORK[def.id])));
    $('brTimes').textContent = hasOfficial ? '官方首末班车推导' : '物理曲线估算';
    $('brDay').textContent = G.playMode === 'day'
      ? `运营日 · 约 ${G.sessionMinutes / 60} 小时 · 按图行车`
      : '单趟值乘';
    $('brDist').textContent = routeTT(eff.def).toFixed(1) + ' km';
    $('brStops').textContent = (eff.def.stopPlan ? eff.def.stopPlan.length - 1 : (st.length - 1 + (eff.def.loop ? 1 : 0))) + ' 站';
    $('brShift').textContent = 'SHIFT ' + (l.badge === '1' ? '0118' : l.badge === '3' ? '0306' : '0214');
    const paHint = $('brPaHint');
    if (paHint && typeof routePaCoverage === 'function') {
      const cov = routePaCoverage(l.badge, st, { isLoop: eff.def.loop, isExpress: !!eff.def.stopPlan, stopPlan: eff.def.stopPlan });
      const mutedSuffix = G.voice !== 'on' ? ' · 当前已关闭语音（仅静音字幕）' : '';
      paHint.textContent = ((cov.nextHit > 0 || cov.arrHit > 0)
        ? `真声 MP3：下站 ${cov.nextHit}/${cov.total} · 到站 ${cov.arrHit}/${cov.total}${cov.nextHit === cov.total && cov.arrHit === cov.total ? '（全程原声）' : '（缺录站仅显示字幕）'}`
        : '暂无该线原声录音（仅显示字幕）') + mutedSuffix;
    }
    const brFare = $('brFare');
    if (brFare && typeof calcRouteFullFare === 'function') {
      const fr = calcRouteFullFare(eff.def, eff.line, typeof getFareGraph === 'function' ? getFareGraph() : null);
      brFare.textContent = (fr && fr.text) || '—';
    }
  }

  const brRouteSelect = $('brRouteSelect');
  if (brRouteSelect) brRouteSelect.addEventListener('change', () => {
    const idx = Number(brRouteSelect.value);
    const group = linePickerGroups(ROUTES, LINES).find(g => g.routeIndices.includes(G.routeIdx));
    if (!group || !group.routeIndices.includes(idx)) return;
    selectRoute(idx);
    G.briefVariant = 'std'; G.briefReverse = false;
    refreshBriefing();
  });
  const brSvcGroup = $('brServiceGroup');
  if (brSvcGroup) brSvcGroup.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    G.briefVariant = b.dataset.v;
    refreshBriefing();
  });
  const brDirGroup = $('brDirGroup');
  if (brDirGroup) brDirGroup.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    G.briefReverse = b.dataset.v === 'rev';
    refreshBriefing();
  });

  $('startBtn').addEventListener('click', () => {
    AUDIO.init();
    AUDIO.setVolume(AUDIO.volume);
    AUDIO.voiceOn = G.voice === 'on';
    theme = THEMES[G.tod];
    G.briefVariant = 'std';
    G.briefReverse = false;
    refreshBriefing();
    $('briefing').classList.remove('hidden');
  });
  $('brBack').addEventListener('click', () => $('briefing').classList.add('hidden'));
  const startSelectedService = async () => {
    if ($('brGo').disabled || G.mode === 'loading') return;
    $('brGo').disabled = true;
    $('loadActions').classList.add('hidden');
    $('briefing').classList.add('hidden');
    $('menu').classList.add('hidden');
    $('hud').classList.remove('on');
    $('loading').classList.remove('hidden');
    G.mode = 'loading';
    G.session = null;
    try {
      AUDIO.init();
      if (typeof AUDIO.unlockPA === 'function') AUDIO.unlockPA();
      await buildService(G.routeIdx, !!G.briefReverse, { variantId: G.briefVariant });
      /* 运营日：建时段编排与事件时间轴；单趟/考试保持原流程 */
      if (G.playMode === 'day' && !G.exam && typeof sessionStart === 'function') {
        sessionStart(G.routeIdx);
      }
      $('loading').classList.add('hidden');
      beginDriving();
    } catch (err) {
      console.error(err);
      $('loadStep').textContent = '构建失败：' + (err && err.message ? err.message : err);
      STARTUP_RECOVERY.failed();
      G.mode = 'menu'; G.ready = false;
      $('loadPct').textContent = '进度已保留，可重试或返回选线';
      $('loadActions').classList.remove('hidden');
    } finally {
      $('brGo').disabled = false;
    }
  };
  $('brGo').addEventListener('click', startSelectedService);
  $('loadRetry').addEventListener('click', startSelectedService);
  $('loadBack').addEventListener('click', () => {
    if (G.mode === 'loading') return;
    $('loading').classList.add('hidden');
    $('menu').classList.remove('hidden');
    G.mode = 'menu';
  });

  // 暂停
  $('pResume').addEventListener('click', () => togglePause(false));
  $('pRestart').addEventListener('click', () => {
    $('pause').classList.add('hidden');
    G.mode = 'driving';
    clock.getDelta();
    resetService();
    /* 运营日：重开本段而不是整局（已完成段不丢），事件时间轴从本段开头重放 */
    if (typeof sessionActive === 'function' && sessionActive()) {
      sessionBeginLeg(G.session.legIndex);
      toast(`第 ${G.session.legIndex + 1} 段重新开始`, 'info', 3200);
    }
  });
  $('pQuit').addEventListener('click', () => location.reload());
  $('volRange').addEventListener('input', e => {
    AUDIO.setVolume(e.target.value / 100);
    saveSettings({ volume: e.target.value / 100 });
  });

  $('qualGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.quality = b.dataset.v;
    saveSettings({ quality: G.quality, qualityManual: true });
    [...$('qualGroup').children].forEach(x => x.classList.toggle('on', x === b));
    if (sun) { sun.castShadow = G.quality !== 'low'; G._shadowForce = true; }
    /* 换档要立刻重算像素预算与后期管线，否则要等下一次 resize 才生效 */
    if (typeof applyRenderScale === 'function') applyRenderScale();
    if (typeof applyQualityEffects === 'function') applyQualityEffects();
    if (typeof rebuildPostChain === 'function') rebuildPostChain();
    /* 换档会重建后处理管线并编译着色器，前后几帧是几百毫秒的长任务。
       必须冷却，否则会被自动降档逻辑误判成「还是很慢」而继续降档
       —— 这就是「显示 0 fps 然后一档一档降到流畅」的成因。
       同时，用户手动选了档位就是对画质的明确取舍，自动降档应当停手。 */
    G.autoQuality = false;
    /* 换档是重新选上限，把动态分辨率重置回 1.0 再重新收敛 */
    G.renderScale = 1.0;
    G._fpsCooldown = 3.0;
    G._fpsBuf = null;
    G._fpsSum = 0;
    G.fps = 0;
    G.frameMs = 0;
    G._slowStreak = 0;
  });
  $('shakeGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.shakeOn = b.dataset.v === 'on';
    saveSettings({ shakeOn: G.shakeOn });
    [...$('shakeGroup').children].forEach(x => x.classList.toggle('on', x === b));
  });
  $('resAgain').addEventListener('click', () => {
    G.singleSeed = null;
    $('results').classList.add('hidden');
    $('hud').classList.add('on');
    G.mode = 'driving';
    clock.getDelta();
    resetService();
  });
  $('resReplaySeed') && $('resReplaySeed').addEventListener('click', () => {
    G.singleSeed = G.runSeed;
    $('results').classList.add('hidden');
    $('hud').classList.add('on');
    G.mode = 'driving';
    clock.getDelta();
    resetService();
  });
  $('resReverse') && $('resReverse').addEventListener('click', () => {
    if (typeof sessionActive === 'function' && sessionActive() && G.session.phase === 'intermission') {
      sessionNextLeg();
    } else {
      startTurnback();
    }
  });
  $('resMenu').addEventListener('click', () => {
    if (typeof sessionActive === 'function' && sessionActive() && G.session.phase === 'intermission') {
      sessionFinishEarly();       // 段间提前收工：按已完成段结算
    } else {
      location.reload();
    }
  });
  /* 运营日中途保存（P2-3）：保存当前段快照后退出，下次从菜单继续 */
  const saveQuit = $('pSaveQuit');
  if (saveQuit) saveQuit.addEventListener('click', () => {
    if (!(typeof sessionActive === 'function' && sessionActive())) return;
    sessionSave(true);
    toast('运营日已保存 · 下次可从菜单继续', 'good', 3200);
    setTimeout(() => location.reload(), 400);
  });

  /* ---------------- 存档导出 / 导入（桌面 JSON + 小程序存档码与云同步） ---------------- */
  initSaveCodeModalUi();
  const expBtn = $('saveExport');
  if (expBtn) expBtn.addEventListener('click', async () => {
    const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
    if (host && host.isMiniapp) {
      if (typeof host.markDirty === 'function') host.markDirty('profile');
      const compact = buildCompactSavePayload({ maxBytes: 9800 });
      openSaveCodeModal('export', compact);
      if (typeof host.copyText === 'function') {
        const copied = await host.copyText(compact);
        toast(copied ? '存档码已复制到剪贴板 · 可跨设备粘贴恢复' : '已生成存档码 · 可点击复制保存', copied ? 'good' : 'info', 3400);
      }
      return;
    }
    const text = exportSave();
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    a.href = url;
    a.download = `地铁驾驶存档-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const n = Object.keys(loadCareer()).length;
    toast(`已导出 ${n} 条成绩与钱包记录`, 'good', 3000);
  });

  const impBtn = $('saveImport');
  const fileEl = $('saveFile');
  if (impBtn && fileEl) {
    impBtn.addEventListener('click', () => {
      const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
      if (host && host.isMiniapp) {
        openSaveCodeModal('import', '');
        return;
      }
      fileEl.click();
    });
    fileEl.addEventListener('change', () => {
      const f = fileEl.files && fileEl.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const r = importSave(String(rd.result || ''));
        if (r.ok) {
          toast(`导入成功 · ${r.added} 条新成绩（共 ${r.routes} 条）`, 'good', 4000);
          if (typeof renderRouteCards === 'function') renderRouteCards();
          if (typeof applySettings === 'function') applySettings();
          if (typeof refreshWalletUi === 'function') refreshWalletUi();
          closeSaveCodeModal();
        } else {
          toast('导入失败 · ' + r.reason, 'bad', 5000);
        }
        fileEl.value = '';
      };
      rd.onerror = () => toast('导入失败 · 文件读取错误', 'bad', 4000);
      rd.readAsText(f);
    });
  }

  /* ---------------- 小黑盒赞赏码入口（仅受支持小程序宿主显式显示，直接由点击触发） ---------------- */
  document.querySelectorAll('[data-support="1"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const api = typeof window !== 'undefined' ? window.__METRO_HOST_APPRECIATION__ : null;
      if (api && typeof api.open === 'function') {
        void api.open();
      }
    });
  });

  /* ---------------- 2026.12 上海地铁全网票价与售票中心弹窗 ---------------- */
  initFareCenterUi();

  window.addEventListener('beforeunload', () => {
    if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
  });
}

function updateSaveSyncPill() {
  const pill = $('saveSyncStatus');
  if (!pill) return;
  const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
  if (!host || !host.isMiniapp) {
    pill.className = 'save-sync-pill';
    pill.textContent = '当前为独立网页版 · 自动保存于浏览器本地存储，可通过下方存档码导出备份';
    return;
  }
  const st = typeof host.getStatus === 'function' ? host.getStatus() : {};
  const cloudTxt = st.cloudStatus === 'ready'
    ? '云存档已开启（换设备登录同账号自动同步）'
    : st.cloudStatus === 'unauthorized'
      ? '云存档未登录（仅本机已自动备份 · 登录小黑盒后可同步）'
      : '本机隔离存储已自动备份';
  pill.className = 'save-sync-pill ' + (st.cloudStatus === 'ready' ? 'good' : (st.cloudStatus === 'unauthorized' ? 'warn' : ''));
  pill.textContent = st.syncing ? `${cloudTxt} · 正在同步…` : cloudTxt;
}

function openSaveCodeModal(mode, prefillText) {
  const modal = $('saveCodeModal');
  if (!modal) return false;
  const isExport = mode !== 'import';
  const ta = $('saveCodeText');
  const title = $('saveCodeTitle');
  const sub = $('saveCodeSub');
  const copyBtn = $('saveCodeCopy');
  const applyBtn = $('saveCodeApply');
  const cloudBtn = $('saveCodeCloudSync');
  const fileBtn = $('saveCodeFileBtn');
  if (title) title.textContent = isExport ? '导出存档 · 存档码与云备份' : '导入存档 · 粘贴存档码';
  if (sub) sub.textContent = isExport
    ? '已包含成绩、驾驶钱包、月票/单程票与偏好设置'
    : '粘贴之前复制的 JSON 存档码（高分成绩与票卡将智能合并，不会覆盖更优记录）';
  if (ta) {
    ta.readOnly = isExport;
    ta.value = prefillText != null ? String(prefillText) : (isExport ? buildCompactSavePayload({ maxBytes: 9800 }) : '');
  }
  if (copyBtn) copyBtn.classList.toggle('hidden', !isExport);
  if (applyBtn) applyBtn.classList.toggle('hidden', isExport);
  if (fileBtn) fileBtn.classList.toggle('hidden', isExport);
  const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
  if (cloudBtn) cloudBtn.classList.toggle('hidden', !(host && host.isMiniapp && typeof host.syncNow === 'function'));
  updateSaveSyncPill();
  modal.classList.remove('hidden');
  return true;
}

function closeSaveCodeModal() {
  const modal = $('saveCodeModal');
  if (!modal) return false;
  modal.classList.add('hidden');
  return true;
}

function initSaveCodeModalUi() {
  const modal = $('saveCodeModal');
  if (!modal) return;
  if ($('saveCodeClose')) $('saveCodeClose').addEventListener('click', closeSaveCodeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeSaveCodeModal(); });
  if ($('saveCodeCopy')) $('saveCodeCopy').addEventListener('click', async () => {
    const ta = $('saveCodeText');
    const txt = ta ? ta.value : buildCompactSavePayload({ maxBytes: 9800 });
    const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
    let ok = false;
    if (host && typeof host.copyText === 'function') ok = await host.copyText(txt);
    else if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {}
    }
    if (!ok && ta) {
      try { ta.select(); ok = document.execCommand('copy'); } catch (e) {}
    }
    toast(ok ? '存档码已复制！请妥善保存' : '自动复制受限，请全选文本框内容手动复制', ok ? 'good' : 'warn', 3400);
  });
  if ($('saveCodeApply')) $('saveCodeApply').addEventListener('click', () => {
    const ta = $('saveCodeText');
    const r = importSave(ta ? ta.value : '');
    if (r.ok) {
      toast(`导入成功 · 新增 ${r.added} 条成绩${r.wallet ? ' · 钱包票卡已合并' : ''}`, 'good', 4000);
      if (typeof renderRouteCards === 'function') renderRouteCards();
      if (typeof applySettings === 'function') applySettings();
      if (typeof refreshWalletUi === 'function') refreshWalletUi();
      closeSaveCodeModal();
    } else {
      toast('导入失败 · ' + r.reason, 'bad', 4500);
    }
  });
  if ($('saveCodeFileBtn') && $('saveFile')) {
    $('saveCodeFileBtn').addEventListener('click', () => $('saveFile').click());
  }
  if ($('saveCodeCloudSync')) $('saveCodeCloudSync').addEventListener('click', async () => {
    const host = typeof window !== 'undefined' ? window.__METRO_HOST_STORAGE__ : null;
    if (!host || typeof host.syncNow !== 'function') return;
    updateSaveSyncPill();
    const res = await host.syncNow();
    updateSaveSyncPill();
    if (res && res.cloudOk) {
      toast('云存档同步成功！登录同账号的设备均可自动恢复进度', 'good', 3800);
    } else if (res && res.cloudStatus === 'unauthorized') {
      toast('请先登录小黑盒账号后再试，当前已写入本机隔离备份', 'warn', 4200);
    } else {
      toast(res && res.hostOk ? '本机隔离备份已更新（云端暂不可用）' : '同步未完成，请稍后重试', 'info', 3400);
    }
  });
}

let _fareUseCard = true;
let _fareTab = 'single';
let _fareLastRes = null;
let _fareStationsPopulated = false;
let _farePickTarget = 'to';
let _farePickLine = '';
let _fareSuggestField = null;
let _fareLinePriceCache = { key: '', map: new Map() };

function refreshWalletUi() {
  if (typeof loadFareWallet !== 'function') return;
  const wal = loadFareWallet();
  const active = typeof getActivePasses === 'function' ? getActivePasses(wal) : [];
  const topPass = active[0];
  const isDebt = wal.balance < 0;
  const debtAbs = Math.abs(wal.balance);
  const maxDebt = typeof MAX_OVERDRAFT_LIMIT !== 'undefined' ? MAX_OVERDRAFT_LIMIT : 100;
  const fareBtn = $('fareQueryBtn');
  if (fareBtn) {
    const tag = topPass
      ? (topPass.kind === 'count' ? `${topPass.shortName}(${topPass.remainingRides}次)` : topPass.shortName)
      : '';
    if (tag) {
      fareBtn.textContent = isDebt
        ? `购票/月票 · ${tag} · 欠-¥${debtAbs.toFixed(0)}`
        : `购票/月票 · ${tag} · ¥${wal.balance.toFixed(0)}`;
    } else {
      fareBtn.textContent = isDebt
        ? `购票/月票 · 欠款 -¥${debtAbs.toFixed(1)}`
        : `购票/月票 · 余额 ¥${wal.balance.toFixed(1)}`;
    }
  }
  if ($('fareBalVal')) {
    $('fareBalVal').textContent = isDebt ? `-¥${debtAbs.toFixed(1)}（欠款）` : `¥${wal.balance.toFixed(1)}`;
    $('fareBalVal').classList.toggle('debt', isDebt);
  }
  if ($('fareEarnedVal')) {
    $('fareEarnedVal').textContent = isDebt
      ? `赊账 ¥${debtAbs.toFixed(1)} / ¥${maxDebt} · 开车挣钱自动抵消`
      : `累计薪酬 ¥${(wal.totalEarned || 0).toFixed(1)} · 执勤 ${wal.dutyCount || 0} 次`;
  }
  const pillsBox = $('fareAcctPills');
  if (pillsBox) {
    const nowMs = Date.now();
    const pills = active.map(p => {
      if (p.kind === 'count') return `<span class="fare-pill">${p.shortName} · 余${p.remainingRides}次</span>`;
      const hrs = Math.max(1, Math.ceil((p.expiresAt - nowMs) / 3600000));
      const timeTxt = hrs >= 24 ? `余${Math.ceil(hrs / 24)}天` : `余${hrs}小时`;
      return `<span class="fare-pill">${p.shortName} · ${timeTxt}</span>`;
    });
    if (wal.tickets && wal.tickets.length) {
      pills.push(`<span class="fare-pill">单程票 ×${wal.tickets.length}</span>`);
    }
    if (!pills.length) pills.push('<span class="fare-pill dim">暂无生效票卡</span>');
    pillsBox.innerHTML = pills.join('');
  }
  const st = typeof getDailyCheckInStatus === 'function' ? getDailyCheckInStatus(wal) : null;
  const syncCiBtn = (btn) => {
    if (!btn || !st) return;
    btn.classList.toggle('avail', st.canCheckIn);
    btn.classList.toggle('done', !st.canCheckIn);
    if (st.canCheckIn) {
      btn.textContent = `每日签到 +¥${st.reward}`;
      btn.title = `每日签到领取 ¥${st.reward} 乘车金（累计已签 ${st.totalCheckIns} 天）`;
    } else {
      btn.textContent = `今日已签 · 连签${st.streak}天`;
      btn.title = `今日已签到（连签 ${st.streak} 天 · 累计 ${st.totalCheckIns} 天），明天再来领 ¥${st.reward}`;
    }
  };
  syncCiBtn($('dailyCheckInBtn'));
  syncCiBtn($('fareCheckInBtn'));
}

function renderFarePassGrid() {
  const grid = $('farePassGrid');
  if (!grid || typeof PASS_CATALOG === 'undefined' || typeof loadFareWallet !== 'function') return;
  const wal = loadFareWallet();
  const active = typeof getActivePasses === 'function' ? getActivePasses(wal) : [];
  const nowMs = Date.now();
  grid.innerHTML = PASS_CATALOG.map(spec => {
    const owned = active.find(p => p.id === spec.id);
    let statusTxt = '';
    if (owned) {
      if (owned.kind === 'count') statusTxt = `已持有（余 ${owned.remainingRides} 次）`;
      else {
        const hrs = Math.max(1, Math.ceil((owned.expiresAt - nowMs) / 3600000));
        statusTxt = `生效中（${hrs >= 24 ? '余' + Math.ceil(hrs / 24) + '天' : '余' + hrs + '小时'}）`;
      }
    }
    const canBuy = wal.balance + 1e-6 >= spec.price;
    const btnTxt = (owned && spec.kind === 'unlimited') ? `续期 ¥${spec.price}` : `购买 ¥${spec.price}`;
    return `<div class="fare-pass-card${owned ? ' active' : ''}">`
      + `<div><div class="fare-pass-top"><b>${spec.name}</b><span class="fare-pass-tag">${statusTxt || spec.tag}</span></div>`
      + `<div class="fare-pass-desc" style="margin-top:4px">${spec.desc}</div></div>`
      + `<div class="fare-pass-foot"><span class="fare-pass-price">¥${spec.price}</span>`
      + `<button type="button" class="fare-pass-btn" data-buy-pass="${spec.id}">${canBuy ? btnTxt : `余额差 ¥${(spec.price - wal.balance).toFixed(0)}`}</button></div>`
      + `</div>`;
  }).join('');
}

function renderFareWalletDetail() {
  const box = $('fareWalletDetail');
  if (!box || typeof loadFareWallet !== 'function') return;
  const wal = loadFareWallet();
  const active = typeof getActivePasses === 'function' ? getActivePasses(wal) : [];
  const nowMs = Date.now();
  const passesHtml = active.length
    ? active.map(p => {
        const detail = p.kind === 'count'
          ? `剩余 ${p.remainingRides} 次`
          : (p.kind === 'maglev_combo' ? (p.maglevUsed ? '磁浮已用 · 地铁无限次' : '含磁浮1次 + 地铁无限次') : `剩余 ${Math.max(1, Math.ceil((p.expiresAt - nowMs) / 3600000))} 小时`);
        return `<div class="fare-log-row"><span>${p.name}</span><span class="amt pos">${detail}</span></div>`;
      }).join('')
    : '<div style="font-size:11px;color:#8fa6b5">暂无生效月票/日票/计次卡，可在「月票 / 计次卡」页签购买。</div>';
  const ticketsHtml = (wal.tickets && wal.tickets.length)
    ? wal.tickets.map(t => `<div class="fare-log-row"><span>${t.from} ⇄ ${t.to}（${(t.km || 0).toFixed(1)} km）</span><span class="amt pos">¥${t.price} · 待核销</span></div>`).join('')
    : '<div style="font-size:11px;color:#8fa6b5">暂无单程票库存，可在「单程票 &amp; 查价」页签用驾驶工资购买。</div>';
  const logHtml = (wal.incomeLog && wal.incomeLog.length)
    ? wal.incomeLog.slice(0, 8).map(it => {
        const pos = it.amount >= 0;
        const amt = pos ? `+¥${Number(it.amount).toFixed(1)}` : `-¥${Math.abs(Number(it.amount)).toFixed(1)}`;
        const sub = it.detail ? `（${it.detail}）` : '';
        return `<div class="fare-log-row"><span>${it.label}${sub}</span><span class="amt ${pos ? 'pos' : 'neg'}">${amt}</span></div>`;
      }).join('')
    : '<div style="font-size:11px;color:#8fa6b5">完成一趟驾驶值乘或乘车出站后，流水将显示在这里。</div>';
  box.innerHTML = `<div class="fare-wallet-sec"><h6>生效中的月票 / 日票 / 计次卡</h6>${passesHtml}</div>`
    + `<div class="fare-wallet-sec"><h6>已购买单程票（${(wal.tickets || []).length} 张）</h6>${ticketsHtml}</div>`
    + `<div class="fare-wallet-sec"><h6>最近收支与乘车流水（累计驾驶收入 ¥${(wal.totalEarned || 0).toFixed(1)} · 累计签到 ${wal.totalCheckIns || 0} 天）</h6>${logHtml}</div>`;
}

function syncFareTargetUi() {
  const grp = $('fareTargetGroup');
  if (grp) [...grp.children].forEach(b => b.classList.toggle('on', b.dataset.target === _farePickTarget));
  if ($('fareFromField')) $('fareFromField').classList.toggle('active-target', _farePickTarget === 'from');
  if ($('fareToField')) $('fareToField').classList.toggle('active-target', _farePickTarget === 'to');
}

function setFarePickTarget(target) {
  _farePickTarget = target === 'from' ? 'from' : 'to';
  syncFareTargetUi();
  renderFareModalAll();
}

function pickFareStation(stationName, targetOverride) {
  const name = String(stationName || '').trim();
  if (!name) return;
  const target = (targetOverride === 'from' || targetOverride === 'to') ? targetOverride : _farePickTarget;
  _fareSuggestField = null;
  if (target === 'from') {
    if ($('fareFrom')) $('fareFrom').value = name;
    _farePickTarget = 'to';
  } else {
    if ($('fareTo')) $('fareTo').value = name;
    _farePickTarget = 'to';
  }
  renderFareModalAll();
}

function renderFareSuggestions(g) {
  const box = $('fareSuggest');
  if (!box) return;
  if (!_fareSuggestField || typeof searchFareStations !== 'function') {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const input = _fareSuggestField === 'from' ? $('fareFrom') : $('fareTo');
  const q = input ? input.value.trim() : '';
  const list = q ? searchFareStations(g, q, 14) : [];
  if (!list.length || (list.length === 1 && list[0].name === q)) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.innerHTML = list.map(item => {
    const badges = item.lines.slice(0, 4).map(l => {
      const ink = typeof contrastInk === 'function' ? contrastInk(l.color) : '#08110a';
      return `<span class="fare-sug-b" style="background:${l.color};color:${ink}">${l.badge}</span>`;
    }).join('');
    return `<button type="button" class="fare-sug-btn" data-station="${item.name}"><span>${item.name}</span><span class="fare-sug-badges">${badges}</span></button>`;
  }).join('');
  box.classList.remove('hidden');
}

function renderFareLinePicker(g, fromRaw, toRaw, wal) {
  const lineBar = $('fareLineBar');
  const grid = $('fareStationGrid');
  if (!lineBar || !grid || !g) return;
  const lines = Array.isArray(g.lineList) ? g.lineList : [...(g.lineMeta ? g.lineMeta.values() : [])];
  if (!lines.length) return;
  const fromCanon = typeof resolveFareStation === 'function' ? (resolveFareStation(g, fromRaw) || '') : fromRaw;
  const toCanon = typeof resolveFareStation === 'function' ? (resolveFareStation(g, toRaw) || '') : toRaw;
  if (!_farePickLine || !lines.some(l => l.name === _farePickLine)) {
    const curRouteLine = (typeof G !== 'undefined' && typeof ROUTES !== 'undefined' && typeof LINES !== 'undefined' && ROUTES[G.routeIdx]) ? LINES[ROUTES[G.routeIdx].line] : null;
    const curLineObj = (typeof line !== 'undefined' && line) || curRouteLine;
    const curLineName = curLineObj && curLineObj.name ? curLineObj.name : '';
    const fromFirst = fromCanon && g.stationLines && g.stationLines.get(fromCanon) && g.stationLines.get(fromCanon)[0];
    if (curLineName && lines.some(l => l.name === curLineName)) _farePickLine = curLineName;
    else if (fromFirst && lines.some(l => l.name === fromFirst)) _farePickLine = fromFirst;
    else _farePickLine = lines[0].name;
  }
  const activeMeta = g.lineMeta.get(_farePickLine) || lines[0];
  lineBar.innerHTML = lines.map(l => {
    const on = l.name === activeMeta.name;
    const ink = typeof contrastInk === 'function' ? contrastInk(l.color) : '#08110a';
    const style = on ? `background:${l.color};color:${ink};border-color:transparent` : '';
    const dotStyle = on ? `background:${ink}` : `background:${l.color}`;
    return `<button type="button" class="fare-line-btn${on ? ' on' : ''}" data-line="${l.name}" style="${style}"><span class="dot" style="${dotStyle}"></span>${l.name}</button>`;
  }).join('');

  const anchor = _farePickTarget === 'to' ? fromCanon : toCanon;
  const cacheKey = `${activeMeta.name}|${anchor}|${_farePickTarget}|${_fareUseCard ? 1 : 0}|${wal.month || ''}|${(wal.spent || 0).toFixed(2)}`;
  if (_fareLinePriceCache.key !== cacheKey) {
    const priceMap = new Map();
    if (anchor) {
      for (const st of activeMeta.stations) {
        if (!st || !st.zh || priceMap.has(st.zh)) continue;
        const r = _farePickTarget === 'to'
          ? queryNetworkFare(g, anchor, st.zh, { useCard: _fareUseCard })
          : queryNetworkFare(g, st.zh, anchor, { useCard: _fareUseCard });
        if (r && r.ok) priceMap.set(st.zh, { fare: r.actualFare, km: r.totalKm });
      }
    }
    _fareLinePriceCache = { key: cacheKey, map: priceMap };
  }
  const prices = _fareLinePriceCache.map;
  grid.innerHTML = activeMeta.stations.map(st => {
    const zh = st && st.zh;
    if (!zh) return '';
    const isFrom = zh === fromCanon;
    const isTo = zh === toCanon;
    const cls = ['fare-st-btn', isFrom ? 'from' : '', isTo ? 'to' : ''].filter(Boolean).join(' ');
    const tagTxt = isFrom && isTo ? '同站' : isFrom ? '进' : isTo ? '出' : '';
    const tagHtml = tagTxt ? `<span class="fare-st-tag">${tagTxt}</span>` : '';
    const info = prices.get(zh);
    const fareHtml = info ? `<span class="fare-st-fare">¥${info.fare}</span>` : '';
    const tip = info ? `点击设为${_farePickTarget === 'from' ? '进站' : '出站'} · ¥${info.fare}（${info.km.toFixed(1)} km）` : `点击设为${_farePickTarget === 'from' ? '进站' : '出站'}`;
    return `<button type="button" class="${cls}" data-station="${zh}" title="${tip}">${tagHtml}<span class="fare-st-name">${zh}</span>${fareHtml}</button>`;
  }).join('');
  if ($('farePickerMeta')) {
    const actTxt = _farePickTarget === 'from' ? '正在选进站' : '正在选出站';
    $('farePickerMeta').textContent = `${activeMeta.name}（${activeMeta.stations.length}站）· 全网 ${lines.length} 线 ${g.stations.length} 站 · ${actTxt}`;
  }
  const focusBtn = grid.querySelector(_farePickTarget === 'from' ? '.fare-st-btn.from' : '.fare-st-btn.to')
    || grid.querySelector('.fare-st-btn.to, .fare-st-btn.from');
  if (focusBtn) grid.scrollTop = Math.max(0, focusBtn.offsetTop - grid.offsetTop - 26);
  syncFareTargetUi();
}

function renderFareModalAll() {
  if (typeof queryNetworkFare !== 'function' || typeof getFareGraph !== 'function') return;
  if (!_fareStationsPopulated) {
    _fareStationsPopulated = true;
    const g0 = getFareGraph();
    const dl = $('fareStationList');
    if (g0 && dl) dl.innerHTML = g0.stations.map(s => `<option value="${s}">`).join('');
  }
  refreshWalletUi();
  const g = getFareGraph();
  const from = $('fareFrom') ? $('fareFrom').value.trim() : '';
  const to = $('fareTo') ? $('fareTo').value.trim() : '';
  const resBox = $('fareResult');
  const wal = loadFareWallet();
  if ($('fareWalletTxt')) {
    const left = Math.max(0, 90 - wal.spent).toFixed(1);
    $('fareWalletTxt').textContent = wal.spent + 1e-6 >= 90
      ? `当月累计 ¥${wal.spent.toFixed(1)}（已满90元 · 常规/市域享9折 · 已省 ¥${wal.saved.toFixed(1)}）`
      : `当月累计 ¥${wal.spent.toFixed(1)} / ¥90.0（再乘 ¥${left} 即享9折）`;
  }
  renderFareSuggestions(g);
  renderFareLinePicker(g, from, to, wal);
  const res = queryNetworkFare(g, from, to, { useCard: _fareUseCard });
  _fareLastRes = res && res.ok ? res : null;
  if (resBox) {
    if (!res || !res.ok) {
      resBox.innerHTML = `<div style="color:#ff9f43;font-size:12px">${(res && res.reason) || '请输入或点选有效车站'}</div>`;
    } else {
      const discBadge = res.discounted
        ? `<span style="font-size:11px;color:#3ddc97;margin-left:6px">9折优惠 · 原价 ¥${res.baseFare}</span>`
        : '';
      const legsHtml = res.legs.length
        ? `<div class="fare-legs">${res.legs.map(lg => {
            const ink = typeof contrastInk === 'function' ? contrastInk(lg.color) : '#08110a';
            const sysNote = lg.system === 'maglev' ? '磁浮独立计价' : lg.system === 'suburban' ? `市域独立 ¥${lg.fare}` : `${lg.km} km`;
            return `<div class="fare-leg"><b style="background:${lg.color};color:${ink}">${lg.badge}</b><span>${lg.from} → ${lg.to}（${lg.stops}站 · ${sysNote}）</span></div>`;
          }).join('')}</div>`
        : '<div class="fare-legs"><div class="fare-leg"><span>同站进出起步计费</span></div></div>';
      resBox.innerHTML = `<div class="fare-price-row"><div><span class="fp-num">¥${res.actualFare}</span>${discBadge}</div><span class="fp-meta">${res.from} → ${res.to} · ${res.totalKm.toFixed(1)} km · 换乘 ${res.transfers} 次 · ${res.ruleTag}</span></div>${legsHtml}`;
    }
  }
  const buyBtn = $('fareBuyTicketBtn');
  const buyHint = $('fareBuyHint');
  if (buyBtn && typeof calcSingleTicketPrice === 'function') {
    const price = _fareLastRes ? calcSingleTicketPrice(_fareLastRes) : 0;
    const maxDebt = typeof MAX_OVERDRAFT_LIMIT !== 'undefined' ? MAX_OVERDRAFT_LIMIT : 100;
    const needOd = _fareLastRes && wal.balance + 1e-6 < price;
    const overCap = needOd && (wal.balance - price < -maxDebt - 1e-6);
    buyBtn.disabled = !_fareLastRes || price <= 0 || overCap;
    if (!_fareLastRes) buyBtn.textContent = '请先输入或点选有效起讫站';
    else if (overCap) buyBtn.textContent = `欠款达 ¥${maxDebt} 上限，无法赊账购票`;
    else if (needOd) buyBtn.textContent = `免现赊账购单程票（¥${price} · 记负余额）`;
    else buyBtn.textContent = `用余额购买此单程票（¥${price}）`;
    if (buyHint) {
      if (_fareLastRes && overCap) {
        buyHint.textContent = `当前欠款 -¥${Math.abs(wal.balance).toFixed(1)}，累计上限 ¥${maxDebt} · 请先开车挣钱抵消`;
      } else if (needOd) {
        buyHint.textContent = `余额不足支持免现赊账出票（记负余额，上限 ¥${maxDebt}，开车挣钱自动抵消）`;
      } else {
        buyHint.textContent = `上车前须先购票，出站优先自动核销 · 当前余额 ¥${wal.balance.toFixed(1)}`;
      }
    }
  }
  renderFarePassGrid();
  renderFareWalletDetail();
}

function setFareTab(tab) {
  _fareTab = (tab === 'passes' || tab === 'wallet') ? tab : 'single';
  const tabs = $('fareTabs');
  if (tabs) [...tabs.children].forEach(b => b.classList.toggle('on', b.dataset.tab === _fareTab));
  if ($('farePanelSingle')) $('farePanelSingle').classList.toggle('hidden', _fareTab !== 'single');
  if ($('farePanelPasses')) $('farePanelPasses').classList.toggle('hidden', _fareTab !== 'passes');
  if ($('farePanelWallet')) $('farePanelWallet').classList.toggle('hidden', _fareTab !== 'wallet');
}

function openFareModal(opts) {
  const modal = $('fareModal');
  if (!modal) return false;
  const o = opts || {};
  _fareSuggestField = null;
  if (o.from && $('fareFrom')) $('fareFrom').value = o.from;
  if (o.to && $('fareTo')) $('fareTo').value = o.to;
  if (o.from && !o.to) _farePickTarget = 'to';
  else if (o.to && !o.from) _farePickTarget = 'from';
  const curRouteLine = (typeof G !== 'undefined' && typeof ROUTES !== 'undefined' && typeof LINES !== 'undefined' && ROUTES[G.routeIdx]) ? LINES[ROUTES[G.routeIdx].line] : null;
  const curLineObj = (typeof line !== 'undefined' && line) || curRouteLine;
  if (o.line) _farePickLine = o.line;
  else if (curLineObj && curLineObj.name) _farePickLine = curLineObj.name;
  if (o.tab) setFareTab(o.tab);
  const nEl = $('fareGateNotice');
  if (nEl) {
    if (o.notice) { nEl.textContent = o.notice; nEl.classList.remove('hidden'); }
    else { nEl.textContent = ''; nEl.classList.add('hidden'); }
  }
  renderFareModalAll();
  modal.classList.remove('hidden');
  return true;
}

function closeFareModal() {
  const modal = $('fareModal');
  if (!modal) return false;
  modal.classList.add('hidden');
  return true;
}

function handleDailyCheckIn() {
  if (typeof claimDailyCheckIn !== 'function') return null;
  const res = claimDailyCheckIn();
  const fareModal = $('fareModal');
  if (fareModal && !fareModal.classList.contains('hidden')) renderFareModalAll();
  else refreshWalletUi();
  if (res.ok) {
    if (res.debtOffset > 0 && res.debtAfter > 0) {
      toast(`签到成功 +¥${res.amount} · 已抵消欠款 ¥${res.debtOffset.toFixed(1)}（余欠 -¥${res.debtAfter.toFixed(1)} · 连签 ${res.streak} 天）`, 'good', 4200);
    } else if (res.debtOffset > 0) {
      toast(`签到成功 +¥${res.amount} · 已抵消全部欠款 ¥${res.debtOffset.toFixed(1)}，当前余额 ¥${res.balanceAfter.toFixed(1)}（连签 ${res.streak} 天）`, 'good', 4200);
    } else {
      toast(`签到成功 +¥${res.amount} · 当前余额 ¥${res.balanceAfter.toFixed(1)}（连签 ${res.streak} 天）`, 'good', 3600);
    }
  } else {
    toast(`今日已签到（连签 ${res.streak} 天 · 累计 ${res.totalCheckIns} 天），明天再来领 ¥10`, 'info', 2800);
  }
  return res;
}

function initFareCenterUi() {
  const fareBtn = $('fareQueryBtn');
  const fareModal = $('fareModal');
  if (typeof refreshWalletUi === 'function') refreshWalletUi();
  if ($('dailyCheckInBtn')) $('dailyCheckInBtn').addEventListener('click', handleDailyCheckIn);
  if ($('fareCheckInBtn')) $('fareCheckInBtn').addEventListener('click', handleDailyCheckIn);
  if (!fareModal || typeof queryNetworkFare !== 'function' || typeof getFareGraph !== 'function') return;
  if (fareBtn) fareBtn.addEventListener('click', () => openFareModal({ tab: 'single' }));
  if ($('fareClose')) $('fareClose').addEventListener('click', closeFareModal);
  fareModal.addEventListener('click', e => { if (e.target === fareModal) closeFareModal(); });
  if ($('fareTabs')) $('fareTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    setFareTab(b.dataset.tab);
    renderFareModalAll();
  });
  if ($('fareFrom')) {
    $('fareFrom').addEventListener('focus', () => { _farePickTarget = 'from'; syncFareTargetUi(); });
    $('fareFrom').addEventListener('input', () => { _farePickTarget = 'from'; _fareSuggestField = 'from'; renderFareModalAll(); });
  }
  if ($('fareTo')) {
    $('fareTo').addEventListener('focus', () => { _farePickTarget = 'to'; syncFareTargetUi(); });
    $('fareTo').addEventListener('input', () => { _farePickTarget = 'to'; _fareSuggestField = 'to'; renderFareModalAll(); });
  }
  if ($('fareFromClear')) $('fareFromClear').addEventListener('click', () => {
    if ($('fareFrom')) { $('fareFrom').value = ''; $('fareFrom').focus(); }
    _farePickTarget = 'from';
    _fareSuggestField = null;
    renderFareModalAll();
  });
  if ($('fareToClear')) $('fareToClear').addEventListener('click', () => {
    if ($('fareTo')) { $('fareTo').value = ''; $('fareTo').focus(); }
    _farePickTarget = 'to';
    _fareSuggestField = null;
    renderFareModalAll();
  });
  if ($('fareSuggest')) $('fareSuggest').addEventListener('click', e => {
    const b = e.target.closest('button[data-station]');
    if (!b) return;
    pickFareStation(b.dataset.station, _fareSuggestField || _farePickTarget);
  });
  if ($('fareTargetGroup')) $('fareTargetGroup').addEventListener('click', e => {
    const b = e.target.closest('button[data-target]');
    if (b) setFarePickTarget(b.dataset.target);
  });
  if ($('fareLineBar')) $('fareLineBar').addEventListener('click', e => {
    const b = e.target.closest('button[data-line]');
    if (!b) return;
    _farePickLine = b.dataset.line;
    renderFareModalAll();
  });
  if ($('fareStationGrid')) $('fareStationGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-station]');
    if (b) pickFareStation(b.dataset.station, _farePickTarget);
  });
  if ($('fareSwap')) $('fareSwap').addEventListener('click', () => {
    const f = $('fareFrom'), t = $('fareTo');
    _fareSuggestField = null;
    if (f && t) { const tmp = f.value; f.value = t.value; t.value = tmp; renderFareModalAll(); }
  });
  if ($('farePayGroup')) $('farePayGroup').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    _fareUseCard = b.dataset.v !== 'ticket';
    [...$('farePayGroup').children].forEach(x => x.classList.toggle('on', x === b));
    renderFareModalAll();
  });
  if ($('fareBuyTicketBtn')) $('fareBuyTicketBtn').addEventListener('click', () => {
    if (!_fareLastRes || typeof buySingleTicket !== 'function') { renderFareModalAll(); return; }
    const res = buySingleTicket(_fareLastRes);
    const nEl = $('fareGateNotice');
    if (res.ok && nEl) { nEl.textContent = ''; nEl.classList.add('hidden'); }
    renderFareModalAll();
    if (res.ok) {
      const balStr = res.wallet.balance < 0 ? `-¥${Math.abs(res.wallet.balance).toFixed(1)}` : `¥${res.wallet.balance.toFixed(1)}`;
      if (res.overdraftUsed) {
        toast(`已免现赊账出票：${res.ticket.from}→${res.ticket.to}（¥${res.price}）· 钱包负余额 ${balStr}（上限¥100，开车挣钱可抵消）`, 'warn', 4400);
      } else {
        toast(`已购单程票：${res.ticket.from}→${res.ticket.to}（¥${res.price}）· 余额 ${balStr}`, 'good', 3400);
      }
    } else toast(res.reason || '购买失败', 'warn', 3800);
  });
  if ($('farePassGrid')) $('farePassGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-buy-pass]');
    if (!b || typeof buyTransitPass !== 'function') return;
    const res = buyTransitPass(b.dataset.buyPass);
    renderFareModalAll();
    if (res.ok) {
      toast(`${res.extended ? '已续期' : '已开通'} ${res.pass.name}（¥${res.price}）· 余额 ¥${res.wallet.balance.toFixed(1)}`, 'good', 3600);
    } else {
      toast(res.reason || '余额不足，请先开车值乘挣取薪酬', 'warn', 3800);
    }
  });
  if ($('fareChargeBtn')) $('fareChargeBtn').addEventListener('click', () => {
    if (!_fareLastRes) { renderFareModalAll(); return; }
    const wal = recordFareTrip(_fareLastRes);
    renderFareModalAll();
    toast(`已模拟记账 ¥${_fareLastRes.actualFare} · 当月累计 ¥${wal.spent.toFixed(1)}`, 'good', 2600);
  });
  if ($('fareResetBtn')) $('fareResetBtn').addEventListener('click', () => {
    resetFareWallet(undefined, { keepEconomy: true });
    renderFareModalAll();
    toast('已清空当月累计乘车金额（余额与票卡已保留）', 'info', 2200);
  });
}

/* 换乘面板只在玩家点击「换乘通道」时打开，页面加载不再自动弹出；
   线路按钮触发换乘，关闭按钮收起面板。 */
function bindTransferPanelUI() {
  if (G._tpUiBound) return;
  G._tpUiBound = true;
  const list = $('transferList');
  if (list) list.addEventListener('click', e => {
    const b = e.target.closest('button[data-line]');
    if (b) performTransfer(b.dataset.line);
  });
  const back = $('transferBack');
  if (back) back.addEventListener('click', () => { if (typeof hideTransferPanel === 'function') hideTransferPanel(); });
}

/* ---------------------------------------------------------------- 启动 */
function dismissBootSplash() {
  const splash = $('bootSplash');
  if (!splash) return;
  splash.classList.add('hidden');
  if (splash.parentNode) splash.parentNode.removeChild(splash);
}

function boot() {
  const canvas = $('scene');
  // WebGL 检测；复用探针选择软件后端的抗锯齿兼容策略。
  let capabilityContext = null;
  try {
    const test = document.createElement('canvas');
    test.dataset.metroGlRole = 'capability-probe';
    const probeAttributes = { powerPreference: 'high-performance' };
    capabilityContext = test.getContext('webgl2', probeAttributes) || test.getContext('webgl', probeAttributes)
      || test.getContext('webgl2') || test.getContext('webgl');
    if (!capabilityContext) throw new Error('no webgl');
  } catch (e) {
    dismissBootSplash();
    document.body.innerHTML = '<div style="color:#fff;font:14px system-ui;padding:40px;line-height:2">当前浏览器或客户端未启用 WebGL，无法运行本模拟器。<br>请升级客户端、在设置中开启硬件加速，或稍后重试。</div>';
    return;
  }
  try { initRenderer(capabilityContext); }
  finally { releaseWebGLProbe(capabilityContext); capabilityContext = null; }
  G.quality = 'high';
  G.mode = 'menu';
  line = LINES[ROUTES[0].line];
  /* 设置持久化：在 bindMenu 之前应用，按钮选中态才能对齐已存设置。
     G.quality 不能只硬编码 'high'——低画质用户重开页面会被改回去。 */
  const saved = (typeof applySettings === 'function') ? applySettings() : null;
  if (typeof syncViewportClasses === 'function') syncViewportClasses();
  theme = THEMES[G.tod];
  initMaterials(renderer, theme);
  renderRouteCards();
  bindMenu();
  if (typeof sessionResumePrompt === 'function') sessionResumePrompt();
  if (typeof bindOnboard === 'function') bindOnboard();
  bindInput();
  ATS.init();
  IX.init();
  bindTransferPanelUI();
  /* 音量在 AUDIO.init 之前只是记下数值；真正出声要等首次点击（浏览器自动播放策略） */
  if (saved && typeof AUDIO !== 'undefined') {
    AUDIO.volume = saved.volume;
    AUDIO.voiceOn = saved.voice === 'on';
  }
  selectRoute(0);
  loop();
  dismissBootSplash();
}

try { boot(); } catch (e) {
  console.error(e);
  dismissBootSplash();
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:#05080a;color:#dbe6ed;font:13px/1.9 system-ui;padding:48px;z-index:999';
  const title = document.createElement('b');
  title.style.fontSize = '16px';
  title.textContent = '启动失败';
  const msg = document.createElement('div');
  msg.style.marginTop = '10px';
  msg.textContent = String(e && e.message ? e.message : e);
  const tip = document.createElement('div');
  tip.style.cssText = 'margin-top:12px;color:#8fa2ae';
  tip.textContent = '请刷新页面或重新打开小程序重试。';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '重新加载';
  btn.style.cssText = 'margin-top:18px;padding:9px 18px;border:0;border-radius:8px;background:#8CC63F;color:#0a1206;font:700 13px system-ui;cursor:pointer';
  btn.addEventListener('click', () => { if (typeof location !== 'undefined' && location.reload) location.reload(); });
  el.append(title, msg, tip, btn);
  document.body.appendChild(el);
}

/* 调试接口（便于自动化测试） */
window.__sim = {
  G,
  store: STORE,
  get world() { return STORE.world; },
  get consist() { return STORE.consist; },
  get signaling() { return STORE.signaling; },
  get duty() { return STORE.duty; },
  get sandbox() { return STORE.sandbox; },
  get path() { return path; }, get train() { return train; }, get stationObjs() { return stationObjs; },
  get tunnelLights() { return tunnelLights; },
  computeTunnelLightPlan,
  updateGame,
  get renderer() { return renderer; }, get scene() { return scene; }, get hero() { return hero; },
  get composer() { return composer; }, get bloomPass() { return bloomPass; },
  get line() { return line; }, get routeDef() { return routeDef; }, get camera() { return camera; },
  get aiTrains() { return aiTrains; },
  get audio() { return AUDIO; },
  l16AudioStatus: () => typeof l16AudioGetStatus === 'function' ? l16AudioGetStatus(AUDIO) : null,
  get routes() { return ROUTES; },
  get lines() { return LINES; },
  shmetro: {
    get data() { return SHMETRO_DATA; },
    getStatus: shmetroCacheStatus, assemble: shmetroAssemble, release: shmetroRelease,
    clearCache: clearShmetroCache, sharedResources: shmetroSharedResources,
    setDynamicFace: shmetroSetDynamicFace, resolveStationAssets, resolveP2StationAssets,
    createLibrary: () => createShmetroAssetLibrary(SHMETRO_DATA, THREE),
    getOptions: getShmetroP2Options, setOptions: setShmetroP2Options,
    inspect: station => inspectShmetroStation(typeof station === 'number' ? stationObjs[station] : station || stationObjs[G.targetIdx] || stationObjs[0]),
    p3: {
      getOptions: getShmetroP3Options, setOptions: setShmetroP3Options,
      resolve: (input, options) => resolveP3StationAssets(input, options || getShmetroP3Options()),
      inspect: station => inspectShmetroFacilities(typeof station === 'number' ? stationObjs[station] : station || stationObjs[G.targetIdx] || stationObjs[0])
    },
    p4: {
      getOptions: getShmetroP4Options, setOptions: setShmetroP4Options,
      fullLayout: input => shmetroP4FullLayout(input, SHMETRO_DATA),
      topFaceSpan: shmetroP4TopFaceSpan, endVariant: shmetroP4EndVariant,
      displayContent: shmetroP4DisplayContent, sourceRmgSpec: SHMETRO_P4_SOURCE_RMG_SPEC,
      resolve: (input, options) => resolveP4StationAssets(input, options || getShmetroP4Options()),
      setLocked: (station, locked, reason) => setShmetroP4DoorLock(typeof station === 'number' ? stationObjs[station] : station || stationObjs[G.targetIdx] || stationObjs[0], locked, reason),
      inspect: station => inspectShmetroP4Doors(typeof station === 'number' ? stationObjs[station] : station || stationObjs[G.targetIdx] || stationObjs[0])
    }
  },
  showTransferPanel, clampWalk, walkNearestTvm, walkLevelAt, walkPlatformSpawnLocal,
  walkInteractE, alightPassengerTrain, enterTrainCar, takeOverTrain, findOpenTrainsAtStation,
  concourse: {
    evaluateConcourseZone: (...args) => typeof evaluateConcourseZone === 'function' ? evaluateConcourseZone(...args) : null,
    evaluateGateCrossing: (...args) => typeof evaluateGateCrossing === 'function' ? evaluateGateCrossing(...args) : null,
    stepRampMovement: (...args) => typeof stepRampMovement === 'function' ? stepRampMovement(...args) : null
  },
  get signals() { return signals; },
  get IX() { return IX; },
  get interlockTable() { return IX.table || null; },
  get interlockLocks() { return IX.locks || []; },
  interlockCheck(id) {
    if (!IX.table || typeof checkRouteRequest !== 'function') return { ok: false, reason: '无进路表' };
    const rid = IX.routeTableId(id);
    return rid ? checkRouteRequest(IX.table, rid, IX.locks || [], IX.occupiedRes || [])
      : { ok: false, reason: '未知进路' };
  },
  get sigMeshes() { return sigLampMeshes; },
  snapCam() { updateCamera(0, true); },
  /* 调试：从相机沿视线打射线，返回前几个命中物体的概要（用于排查「看不到窗外」等遮挡问题） */
  pickCenter(n = 8, nx = 0, ny = 0) {
    if (renderer && scene && camera) { camera.updateMatrixWorld(true); }
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
    return rc.intersectObjects(scene.children, true).filter(h => {
      let cur = h.object;
      while (cur) { if (!cur.visible) return false; cur = cur.parent; }
      return true;
    }).slice(0, n).map(h => {
      const o = h.object, m = o.material || {};
      return {
        d: +h.distance.toFixed(2), type: o.type, geo: o.geometry ? o.geometry.type : '',
        pt: h.point ? [+h.point.x.toFixed(2), +h.point.y.toFixed(2), +h.point.z.toFixed(2)] : null,
        col: m.color && m.color.getHexString ? m.color.getHexString() : null,
        em: m.emissive && m.emissive.getHexString ? m.emissive.getHexString() : null,
        emI: m.emissiveIntensity,
        map: !!m.map, at: m.alphaTest || 0, tr: !!m.transparent, side: m.side,
        inst: !!o.isInstancedMesh, parent: o.parent ? (o.parent.name || o.parent.type) : '',
        uv: h.uv ? [+h.uv.x.toFixed(3), +h.uv.y.toFixed(3)] : null
      };
    });
  },
  snapTrain() { if (train) { if (train.chain) train.chain.reset(G.s, G.v, playerDirection()); train.chainOffsets = null; train.update(G.s, G.v, 0); } },
  refreshPis: updatePisDisplays,
  updateStationCulling,
  advance(sec) {
    advanceSimulation(Number.isFinite(sec) ? Math.max(0, sec) : 0);
    train.update(G.s, G.v, 0); updateCamera(0, true); updateHUD(true); return { s: G.s, v: G.v, state: G.stopState, target: G.targetIdx, doors: G.doorT };
  },
  setLever(v) { setManualLever(v); },
  setTouchMode, maybeShowOnboard, onboardNext, onboardFinish, togglePause, toast,
  get isMobileGpu() { return typeof IS_MOBILE_GPU !== 'undefined' ? !!IS_MOBILE_GPU : false; },
  get startupRecovery() { return STARTUP_RECOVERY.snapshot(); },
  usePostComposer: () => typeof usePostComposer === 'function' ? usePostComposer() : false,
  get touchWalkStick() { return touchWalkStick; },
  requestLandscapeToggle: () => typeof requestLandscapeToggle === 'function' ? requestLandscapeToggle() : Promise.resolve(false),
  openDoors, closeDoors, finishService, clearFault, releaseEB, triggerEB, toggleATO, syncCabDisplay,
  setTimeScale, cycleTimeScale,
  fare: (typeof calcMetroFare === 'function')
    ? {
        DEFAULT_START_BALANCE, MAX_OVERDRAFT_LIMIT, DAILY_CHECKIN_REWARD, PASS_CATALOG, calcMetroFare, calcSuburbanFare, calcMaglevFare, applyMonthlyDiscount,
        getFareGraph, resolveFareStation, searchFareStations, queryNetworkFare, calcRouteFullFare, fareDayKey, loadFareWallet, saveFareWallet, recordFareTrip,
        resetFareWallet, mergeImportedFareWallet, calcDriverEarnings, creditDriverPay, getDailyCheckInStatus, claimDailyCheckIn, calcSingleTicketPrice,
        buySingleTicket, buyTransitPass, getActivePasses, lineMinBoardingFare, canBoardTrainWithTicket,
        findMatchingTicket, settlePassengerTrip, formatFareSummary, openFareModal, closeFareModal, refreshWalletUi
      }
    : null,
  setControlMode, authorizeReverseSpot, toggleSignalMode,
  triggerFaultCase, stepFaultAction, handleCabControlClick, handleTcmsCanvasClick, setTcmsTab,
  toggleDoorBypassCover, toggleDoorBypass, togglePantograph, closeHscb, callDispatcherRadio, confirmCabDispatch,
  cycleReverser, cycleWiperMode, toggleHeadlight, toggleCabLamp,
  cbtcBadgeOf, logTargetBarRatio, tailClearStaticLimit, computeAxleBlocks, computeAtpEnvelope, evaluateStopSpot,
  carLoadProfile, refreshTrainPassengerLoads, difficultyProfile, calcSingleRunScore, stopPrecisionScore,
  playerDirection, playerStopPos, stationDist, playerPlatformPsd, planStopOf, currentDelay,
  installBloomChain, makeComposer,
  startTurnback, performTransfer,
  advanceTurnback(sec) {
    const n = Math.round(sec / 0.02);
    for (let i = 0; i < n; i++) updateTurnback(0.02);
    return { mode: G.mode, s: G.s, tb: G.turnback };
  },
  getKeys() { return { ...keys }; },
  /* 存档与设置：暴露给自动化测试与小程序宿主云/本地同步桥 */
  exportSave, importSave, buildCompactSavePayload, applyExternalSaveSnapshot,
  openSaveCodeModal, closeSaveCodeModal, loadCareer, careerByLine,
  loadSettings, saveSettings, applySettings,
  get gamepad() { return G.gamepad; },
  get fps() { return G.fps || 0; },
  get frameMs() { return G.frameMs || 0; },
  get renderPx() { return G.renderPx || 0; },
  get renderPR() { return G.renderPR || 1; },
  applyRenderScale, rebuildPostChain, tuneDRS, applyDiag, cycleDiag,
  get ttStats() { return G.ttStats || null; },
  get timetable() { return path && path.timetable ? path.timetable : null; },
  get playerService() { return G.activeService || (path && path.playerService) || null; },
  /* 运营日（P2）：调试与回归入口 */
  get session() { return G.session; },
  sessionStorageKey: SESSION_KEY,
  sessionStart, sessionSave, sessionResume, sessionResumePrompt, sessionTick,
  sessionNextLeg, sessionFinishEarly, sessionCommitLeg, sessionShowFinal,
  sessionReadSave, sessionClearSave, buildSessionPlan, scoreSession,
  ensureRouteData: ensureRouteDataLoaded, buildService, beginDriving,
  get renderScale() { return G.renderScale == null ? 1 : G.renderScale; },
  get autoDRS() { return G.autoDRS !== false; },
  pollGamepad(dt) { if (window.__pollGamepad) window.__pollGamepad(dt); },
  setFreeCam(pos, look, fov) { G.freeCam = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov } : null; }
};

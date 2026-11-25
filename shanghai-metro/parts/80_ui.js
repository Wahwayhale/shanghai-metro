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
function loadCareer() {
  try { return JSON.parse(localStorage.getItem('sm_career') || '{}'); } catch (e) { return {}; }
}
function saveCareer(id, score, grade) {
  const c = loadCareer();
  if (!c[id] || score > c[id].score) c[id] = { score, grade };
  try { localStorage.setItem('sm_career', JSON.stringify(c)); } catch (e) { console.warn('[career] 存档写入失败', e); }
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

/** 导出存档为可下载的 JSON 字符串 */
function exportSave() {
  const payload = {
    v: 1,
    at: new Date().toISOString(),
    routes: loadCareer(),
    settings: loadSettings()
  };
  return JSON.stringify(payload, null, 2);
}

/** 导入存档。返回 {ok, routes, settings, reason} */
function importSave(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) {
    return { ok: false, reason: '不是合法的 JSON' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: '内容为空' };
  if (data.v !== 1) return { ok: false, reason: `不支持的存档版本：${data.v}` };
  if (!data.routes || typeof data.routes !== 'object') return { ok: false, reason: '缺少成绩数据' };

  /* 只接受结构正确的条目，脏数据丢弃而不是整包失败 */
  const clean = {};
  for (const id in data.routes) {
    const v = data.routes[id];
    if (!v || typeof v.score !== 'number' || typeof v.grade !== 'string') continue;
    clean[id] = { score: Math.round(v.score), grade: String(v.grade).slice(0, 2) };
  }
  if (!Object.keys(clean).length) return { ok: false, reason: '没有可用的成绩记录' };

  /* 与现有成绩合并，取高分，不覆盖更优记录 */
  const cur = loadCareer();
  let added = 0;
  for (const id in clean) {
    if (!cur[id] || clean[id].score > cur[id].score) { cur[id] = clean[id]; added++; }
  }
  try { localStorage.setItem('sm_career', JSON.stringify(cur)); } catch (e) {
    return { ok: false, reason: '写入失败：' + e.message };
  }
  if (data.settings) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign(loadSettings(), data.settings))); } catch (e) { /* 设置写入失败不影响成绩 */ }
  }
  return { ok: true, routes: Object.keys(clean).length, added, settings: !!data.settings };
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
  if (['high', 'medium', 'low'].includes(s.quality)) out.quality = s.quality;
  /* 旧版本的「帧率偏低自动降档」会把「流畅」永久写进存档。没有「手动选择」标记的 low 一律视为
     自动降档遗留，回到标准档；用户手动选的流畅（带 qualityManual 标记）则保留。 */
  if (out.quality === 'low' && !s.qualityManual) out.quality = SETTINGS_DEFAULTS.quality === 'low' ? 'medium' : SETTINGS_DEFAULTS.quality;
  if (s.qualityManual) out.qualityManual = true;
  if (['on', 'off'].includes(s.voice)) out.voice = s.voice;
  if (typeof s.shakeOn === 'boolean') out.shakeOn = s.shakeOn;
  if (typeof s.hudMinimal === 'boolean') out.hudMinimal = s.hudMinimal;
  if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) out.volume = s.volume;
  return out;
}

function saveSettings(patch) {
  const cur = loadSettings();
  const next = Object.assign(cur, patch || {});
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch (e) {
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
  mark('shakeGroup', s.shakeOn ? 'on' : 'off');
  const vol = $('volRange');
  if (vol) vol.value = Math.round(s.volume * 100);
  return s;
}

/** 交路检索：线路名称/编号、交路名、方向、车型与途经站名全部参与匹配 */
function routeMatchQuery(r, q) {
  if (!q) return true;
  const l = LINES[r.line] || {};
  const parts = [l.name, l.badge, r.seg, r.segEn, r.title, r.sub, r.desc, r.start];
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
  $('statRoutes') && ($('statRoutes').textContent = ROUTES.length);
  box.innerHTML = '';
  let shown = 0;
  ROUTES.forEach((r, i) => {
    if (!routeMatchQuery(r, q)) return;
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
    card.classList.toggle('on', i === G.routeIdx);
    const best = career[r.id], rev = career[r.id + ':rev'], day = career[r.id + ':day'];
    const sp = typeof lineConsistSpec === 'function' ? lineConsistSpec(l) : { label: l.stock, cars: l.cars, vmax: l.vmax || 80 };
    card.innerHTML = `
      <div>
        <div class="rc-line"><span class="rc-badge">${l.badge}</span><span class="rc-seg">${l.name} · ${r.seg} · ${r.segEn}</span>${best ? `<span class="rc-career">${best.grade} · ${best.score}</span>` : ''}${rev ? `<span class="rc-career rev">反 ${rev.grade} · ${rev.score}</span>` : ''}${day ? `<span class="rc-career day">日 ${day.grade} · ${day.score}</span>` : ''}</div>
        <div class="rc-title">${r.title}<small>${r.sub}</small></div>
        <div class="rc-meta"><span><i>里程</i> ${km.toFixed(1)} km</span><span><i>车底</i> ${l.stock}</span><span><i>编组</i> ${sp.cars} 辆</span><span><i>限速</i> ${sp.vmax} km/h</span></div>
        <div class="rc-desc">${r.desc}</div>
      </div>
      <div class="rc-map">${routeMapSVG(r)}</div>`;
    card.addEventListener('click', () => selectRoute(i));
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
  /* 检索过滤后卡片序号与 ROUTES 下标不再连续，选中态按 dataset.i 比对 */
  document.querySelectorAll('.route-card').forEach(c => c.classList.toggle('on', Number(c.dataset.i) === i));
  $('statDist').textContent = routeTT(def).toFixed(1);
  $('statStops').textContent = def.stopPlan ? def.stopPlan.length : (def.stations || l.stations).length;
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
    hero.train.group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    hero.scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== UNIT_BOX) o.geometry.dispose(); });
    hero = null;
  }
  buildHero();
  if (typeof setComposerScene === 'function') setComposerScene(hero.scene);
  else makeComposer(hero.scene);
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
  $('voiceGroup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    G.voice = b.dataset.v;
    saveSettings({ voice: G.voice });
    AUDIO.voiceOn = G.voice === 'on';
    if (!AUDIO.voiceOn && typeof AUDIO.stopPA === 'function') AUDIO.stopPA();
    [...$('voiceGroup').children].forEach(x => x.classList.toggle('on', x === b));
  });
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
      paHint.textContent = (cov.nextHit > 0 || cov.arrHit > 0)
        ? `真声 MP3：下站 ${cov.nextHit}/${cov.total} · 到站 ${cov.arrHit}/${cov.total}${cov.nextHit === cov.total && cov.arrHit === cov.total ? '（全程原声）' : '（缺录站仅显示字幕）'}`
        : '暂无该线原声录音（仅显示字幕）';
    }
  }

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
  $('brGo').addEventListener('click', async () => {
    $('briefing').classList.add('hidden');
    $('menu').classList.add('hidden');
    $('hud').classList.remove('on');
    $('loading').classList.remove('hidden');
    G.mode = 'loading';
    G.session = null;
    try {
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
      $('loadPct').textContent = '请刷新页面重试';
    }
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
    if (sun) sun.castShadow = G.quality !== 'low';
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

  /* ---------------- 存档导出 / 导入（P3-3）---------------- */
  const expBtn = $('saveExport');
  if (expBtn) expBtn.addEventListener('click', () => {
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
    toast(`已导出 ${n} 条成绩记录`, 'good', 3000);
  });

  const impBtn = $('saveImport');
  const fileEl = $('saveFile');
  if (impBtn && fileEl) {
    impBtn.addEventListener('click', () => fileEl.click());
    fileEl.addEventListener('change', () => {
      const f = fileEl.files && fileEl.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const r = importSave(String(rd.result || ''));
        if (r.ok) {
          toast(`导入成功 · ${r.added} 条新成绩（共 ${r.routes} 条）`, 'good', 4000);
          /* 重新渲染卡片以显示新成绩 */
          if (typeof renderRouteCards === 'function') renderRouteCards();
          if (typeof applySettings === 'function') applySettings();
        } else {
          toast('导入失败 · ' + r.reason, 'bad', 5000);
        }
        fileEl.value = '';       // 允许重复导入同一文件
      };
      rd.onerror = () => toast('导入失败 · 文件读取错误', 'bad', 4000);
      rd.readAsText(f);
    });
  }

  window.addEventListener('beforeunload', () => {
    if (typeof AUDIO !== 'undefined' && AUDIO.stopPA) AUDIO.stopPA();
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
function boot() {
  const canvas = $('scene');
  // WebGL 检测
  try {
    const test = document.createElement('canvas');
    if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
  } catch (e) {
    document.body.innerHTML = '<div style="color:#fff;font:14px system-ui;padding:40px;line-height:2">当前浏览器未启用 WebGL，无法运行本模拟器。<br>请使用最新版 Chrome / Edge，并在设置中开启硬件加速。</div>';
    return;
  }
  initRenderer();
  G.quality = 'high';
  G.mode = 'menu';
  line = LINES[ROUTES[0].line];
  /* 设置持久化：在 bindMenu 之前应用，按钮选中态才能对齐已存设置。
     G.quality 不能只硬编码 'high'——低画质用户重开页面会被改回去。 */
  const saved = (typeof applySettings === 'function') ? applySettings() : null;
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
}

try { boot(); } catch (e) {
  console.error(e);
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:#05080a;color:#dbe6ed;font:13px/1.9 system-ui;padding:48px;z-index:999';
  el.innerHTML = '<b style="font-size:16px">启动失败</b><br>' + (e && e.message ? e.message : e) + '<br><br>请确认网络可访问 cdn.jsdelivr.net（Three.js 由此加载）。';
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
  get renderer() { return renderer; }, get scene() { return scene; }, get hero() { return hero; },
  get composer() { return composer; }, get bloomPass() { return bloomPass; },
  get line() { return line; }, get routeDef() { return routeDef; }, get camera() { return camera; },
  get aiTrains() { return aiTrains; },
  get audio() { return AUDIO; },
  get routes() { return ROUTES; },
  get lines() { return LINES; },
  showTransferPanel, clampWalk,
  walkInteractE, alightPassengerTrain, enterTrainCar, takeOverTrain, findOpenTrainsAtStation,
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
  setTouchMode, maybeShowOnboard, onboardNext, onboardFinish,
  openDoors, closeDoors, finishService, clearFault, releaseEB, triggerEB, toggleATO, syncCabDisplay,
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
  /* 存档与设置：暴露给自动化测试，也方便在控制台里手动导出 */
  exportSave, importSave, loadCareer, careerByLine,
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
  sessionStart, sessionSave, sessionResume, sessionResumePrompt, sessionTick,
  sessionNextLeg, sessionFinishEarly, sessionCommitLeg, sessionShowFinal,
  sessionReadSave, sessionClearSave, buildSessionPlan, scoreSession,
  buildService, beginDriving,
  get renderScale() { return G.renderScale == null ? 1 : G.renderScale; },
  get autoDRS() { return G.autoDRS !== false; },
  pollGamepad(dt) { if (window.__pollGamepad) window.__pollGamepad(dt); },
  setFreeCam(pos, look, fov) { G.freeCam = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov } : null; }
};

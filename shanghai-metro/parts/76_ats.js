/* =====================================================================
   ATS 调度台：全线列车监视 + 调度命令（双向真实股道 + 越行侧线/折返存车线）
   ===================================================================== */
const ATS = {
  on: false,
  t: 0,
  listT: 0,
  canvas: null,
  ctx: null,

  init() {
    this.canvas = $('atsCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    $('atsBtn').addEventListener('click', () => this.toggle());
    $('atsClose').addEventListener('click', () => this.toggle(false));
    $('atsList').addEventListener('click', e => {
      const b = e.target.closest('button[data-cmd]');
      if (!b) return;
      const no = b.dataset.no, cmd = b.dataset.cmd;
      const ai = aiTrains.find(a => a.carNo === no);
      if (!ai) return;
      /* 命令语义来自 59_atslog.js，避免秒数/文案散落在 UI 里 */
      const act = atsCommand(cmd);
      if (!act) return;
      ai.command(act.cmd, act.secs);
      AUDIO.beep();
      toast(act.text(no), act.level, 2800);
      this.renderList(true);
    });
  },

  toggle(force) {
    this.on = force === undefined ? !this.on : !!force;
    $('ats').classList.toggle('on', this.on);
    $('atsBtn').classList.toggle('on', this.on);
    if ($('tAts')) $('tAts').classList.toggle('on', this.on);
    if (this.on) { this.renderList(true); this.draw(); }
  },

  update(dt) {
    if (!this.on) return;
    this.t += dt;
    if (this.t > 0.1) { this.t = 0; this.draw(); }
    this.listT += dt;
    if (this.listT > 0.7) { this.listT = 0; this.renderList(); }
  },

  /* ---------------- 线路图 ---------------- */
  draw() {
    const cv = this.canvas, ctx = this.ctx;
    if (!cv || !ctx || !path) return;
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);

    const padL = 56, padR = 34;
    const x0 = padL, x1 = W - padR;
    const yU = 104, yD = 192;
    const L = path.length || 1;
    const X = s => x0 + (clamp(s, 0, L) / L) * (x1 - x0);

    // 主股道
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = 10;
    for (const y of [yU, yD]) {
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    }

    // 越行站双岛四线侧线（Passing Loops）
    const sidings = path.sidingRanges || [];
    if (sidings.length) {
      ctx.strokeStyle = 'rgba(120,210,255,.28)';
      ctx.lineWidth = 4;
      for (const sr of sidings) {
        const xe0 = X(sr.sEnter0), xe1 = X(sr.sEnter1), xx0 = X(sr.sExit0), xx1 = X(sr.sExit1);
        for (const [yBase, yOff] of [[yU, -24], [yD, 24]]) {
          ctx.beginPath();
          ctx.moveTo(xe0, yBase);
          ctx.lineTo(xe1, yBase + yOff);
          ctx.lineTo(xx0, yBase + yOff);
          ctx.lineTo(xx1, yBase);
          ctx.stroke();
        }
      }
    }

    // 首末站折返渡线 / 存车线标识（IX.turnouts）
    if (typeof IX !== 'undefined' && IX.turnouts && IX.turnouts.length) {
      ctx.strokeStyle = 'rgba(255,205,110,.36)';
      ctx.lineWidth = 3;
      for (const t of IX.turnouts) {
        const tx = X(t.s);
        ctx.beginPath();
        ctx.moveTo(tx - 10, yU); ctx.lineTo(tx + 10, yD);
        ctx.stroke();
      }
    }

    // 计轴占用的红光带区段（固定闭塞或 CBTC 计轴诊断可见）
    if (typeof signals !== 'undefined' && signals.length && Array.isArray(G.occupiedAxles)) {
      ctx.strokeStyle = 'rgba(255,82,82,.58)';
      ctx.lineWidth = 5;
      for (const idx of G.occupiedAxles) {
        const sg = signals[idx];
        if (!sg) continue;
        const xb0 = X(sg.s);
        const xb1 = X(sg.s + (sg.dir > 0 ? SIG_SPACING : -SIG_SPACING));
        const yb = sg.dir > 0 ? yU : yD;
        ctx.beginPath(); ctx.moveTo(xb0, yb); ctx.lineTo(xb1, yb); ctx.stroke();
      }
    }

    // 股道标签（居中于股道左侧留白区，不与起点本务/车次号重叠）
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 15px "Microsoft YaHei",sans-serif';
    ctx.fillStyle = 'rgba(150,175,190,.62)';
    ctx.fillText('上行', 6, yU);
    ctx.fillText('下行', 6, yD);

    // 车站（长线使用斜排站名 + 稠密步进避让，杜绝 30+ 站逐字重叠）
    const sts = path.stations;
    const stCount = sts.length;
    const avgGap = (x1 - x0) / Math.max(1, stCount - 1);
    const labelStep = avgGap < 20 ? 2 : 1;
    let lastLabelX = -1e9;
    sts.forEach((st, i) => {
      const x = X(st.stopS);
      const here = i === G.targetIdx;
      const mustShow = here || i === 0 || i === stCount - 1;
      ctx.strokeStyle = here ? 'rgba(201,240,122,.65)' : 'rgba(255,255,255,.18)';
      ctx.lineWidth = here ? 3 : 1.8;
      ctx.beginPath(); ctx.moveTo(x, yU - 16); ctx.lineTo(x, yD + 16); ctx.stroke();
      const canShow = mustShow || ((i % labelStep === 0) && (x - lastLabelX >= 22));
      if (!canShow) return;
      lastLabelX = x;
      const rawName = String(st.zh || '');
      const label = rawName.length > 6 ? rawName.slice(0, 5) + '…' : rawName;
      ctx.save();
      ctx.translate(x, yD + 26);
      ctx.rotate(-0.62);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = here ? '700 15px "Microsoft YaHei",sans-serif' : '500 13.5px "Microsoft YaHei",sans-serif';
      ctx.fillStyle = here ? '#c9f07a' : 'rgba(176,198,212,.72)';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    });

    const onPassingSiding = (s, useSiding) => {
      if (!useSiding || !sidings.length) return false;
      for (const sr of sidings) {
        if (s >= sr.sEnter1 && s <= sr.sExit0) return true;
      }
      return false;
    };

    // 收集并按 X 排序各股道列车，对邻近车次号做错行避让（彻底消除“0414104139…”挤字）
    const blocks = [];
    for (const ai of aiTrains) {
      if (ai.dead) continue;
      const col = ai.holdT > 0 ? '#ff4d4f' : ai.state === 'dwell' ? '#ffb020' : '#5f9be0';
      blocks.push({ s: ai.s, dir: ai.dir, color: col, label: String(ai.carNo || ''), me: false, useSiding: !!ai.usesPassingLoop });
    }
    if (train) {
      const c = line ? line.color : '#8cc63f';
      const pDir = typeof playerDirection === 'function' ? playerDirection() : (G.dir || 1);
      blocks.push({ s: G.s, dir: pDir, color: c, label: '本务', me: true, useSiding: !!train.usesPassingLoop });
    }
    blocks.forEach(b => {
      b.x = X(b.s);
      const baseY = b.dir > 0 ? yU : yD;
      b.y = onPassingSiding(b.s, b.useSiding) ? baseY + (b.dir > 0 ? -24 : 24) : baseY;
    });
    // 先画全部列车块，再画带错行避让的车次标签（本务优先占近行）
    const bw = 34, bh = 16;
    for (const b of blocks) {
      ctx.beginPath();
      ctx.roundRect(b.x - bw / 2, b.y - bh / 2, bw, bh, 4);
      ctx.fillStyle = b.color;
      ctx.fill();
      if (b.me) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
    for (const trackDir of [1, -1]) {
      const rowItems = blocks.filter(b => (b.dir > 0 ? 1 : -1) === trackDir).sort((a, b) => a.x - b.x);
      const yOffsets = trackDir > 0 ? [-17, -36, -54] : [-17, -36, 20];
      const laneRight = [42, 42, 42];
      ctx.font = '700 15px ui-monospace,monospace';
      for (const b of rowItems) {
        const lw = Math.max(44, ctx.measureText(b.label).width + 10);
        const drawX = Math.max(x0, b.x);
        let lane = 0;
        for (let r = 0; r < yOffsets.length; r++) {
          if (drawX - lw * 0.5 >= laneRight[r]) { lane = r; break; }
          lane = r;
        }
        laneRight[lane] = drawX + lw * 0.5 + 4;
        const ly = clamp(b.y + yOffsets[lane], 44, H - 14);
        if (Math.abs(ly - b.y) > 22) {
          ctx.strokeStyle = b.me ? 'rgba(255,255,255,.55)' : 'rgba(180,205,220,.38)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y + (ly < b.y ? -bh / 2 : bh / 2));
          ctx.lineTo(drawX, ly + (ly < b.y ? 6 : -6));
          ctx.stroke();
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = b.me ? '#ffffff' : 'rgba(226,238,245,.90)';
        ctx.fillText(b.label, drawX, ly);
      }
    }

    // 图例（置顶 y=16 与上方错行车次标签 ly>=44 留足间距，避免重叠）
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '500 15px "Microsoft YaHei",sans-serif';
    ctx.fillStyle = '#5f9be0'; ctx.fillText('● 运行', 42, 16);
    ctx.fillStyle = '#ffb020'; ctx.fillText('● 停站', 124, 16);
    ctx.fillStyle = '#ff4d4f'; ctx.fillText('● 扣车', 206, 16);
    ctx.fillStyle = line ? line.color : '#8cc63f'; ctx.fillText('● 本务', 288, 16);
  },

  /* ---------------- 列车列表 ---------------- */
  renderList(force) {
    const box = $('atsList');
    if (!box || !path) return;
    const now = G.clock || 0;
    $('atsClock').textContent = fmtClock(now);
    /* 文案与行数据来自 59_atslog.js（纯逻辑，可单测）；这里只拼 HTML */
    $('atsSub').textContent = atsSubtitle({
      line, aiCount: aiTrains.length, pathLen: path.length
    });

    const rows = atsRows({ G, aiTrains, stations: path.stations });

    box.innerHTML = rows.map(r => {
      const { tag, cls } = atsTag(r);
      const dev = atsDelay(r.delay);
      /* 本务行没有 ops；AI 行按 ops 里的命令名生成按钮 */
      const opsHtml = r.ops === null
        ? '<span style="font-size:9px;color:#5f7280">值乘中</span>'
        : r.ops.map(cmd => {
          const label = cmd === 'hold' ? '扣车' : cmd === 'go' ? '放行' : '跳停';
          const extra = cmd === 'hold' ? ' hold' : cmd === 'skip' ? ' skip' : '';
          return `<button class="ats-btn${extra}" data-no="${r.no}" data-cmd="${cmd}">${label}</button>`;
        }).join('');
      return `<div class="ats-row${r.me ? ' me' : ''}">
        <div class="ats-no">${r.no}<i>${r.sub}${r.serviceKind ? '·' + r.serviceKind : ''}</i></div>
        <div class="ats-mid"><b>${r.from} → ${r.to}${r.destZh ? '（往' + r.destZh + '）' : ''}</b><span>${Math.round(r.v)} km/h · <span class="ats-tag ${cls}">${tag}</span></span></div>
        <div class="ats-dev ${dev.cls}">${dev.text}</div>
        <div class="ats-ops">${opsHtml}</div>
      </div>`;
    }).join('');
    if (force) this.draw();
  }
};

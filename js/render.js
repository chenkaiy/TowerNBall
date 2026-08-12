// ============================================================
//  战场渲染（Canvas）：上半场 AI · 下半场玩家 · 弹幕海
// ============================================================
const Render = {
  canvas: null,
  ctx: null,
  dpr: 1,
  stars: [],
  glowCache: {},   // 预渲染发光精灵图：大量弹幕的性能关键

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = Array.from({ length: 46 }, () => ({
      x: Math.random(), y: Math.random(),
      s: rand(0.6, 1.8), ph: rand(0, Math.PI * 2),
    }));
  },

  glowSprite(color) {
    let sp = this.glowCache[color];
    if (sp) return sp;
    const size = 24;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.25, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    this.glowCache[color] = cv;
    return cv;
  },

  fit() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    Game.resize(rect.width, rect.height);
  },

  draw() {
    const ctx = this.ctx, s = Game.state;
    if (!ctx || !s) return;
    const W = Game.W, H = Game.H;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#241019');
    bg.addColorStop(0.5, '#0c1020');
    bg.addColorStop(1, '#101a30');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    for (const st of this.stars) {
      ctx.globalAlpha = 0.12 + 0.12 * Math.sin(s.time * 1.5 + st.ph);
      ctx.fillStyle = '#9db8ff';
      ctx.fillRect(st.x * W, st.y * H, st.s, st.s);
    }
    ctx.globalAlpha = 1;

    ctx.save();
    if (s.shake > 0.2) ctx.translate(rand(-s.shake, s.shake) * 0.5, rand(-s.shake, s.shake) * 0.5);

    this.drawLanes(ctx, W, s);
    this.drawZonePreview(ctx, s);
    this.drawRift(ctx, W, s);
    this.drawCastle(ctx, W, H, s.p);
    this.drawCastle(ctx, W, H, s.e);
    this.drawBricks(ctx, s.p, s);
    this.drawBricks(ctx, s.e, s);
    this.drawFx(ctx, s);
    this.drawBullets(ctx, s.p);
    this.drawBullets(ctx, s.e);
    this.drawBalls(ctx, s.p);
    this.drawBalls(ctx, s.e);
    this.drawComets(ctx, s);
    this.drawTexts(ctx, s);
    this.drawStatus(ctx, W, H, s);

    ctx.restore();
  },

  // 5 路兵线参考线（很淡）
  drawLanes(ctx, W, s) {
    const lw = Game.laneW();
    ctx.strokeStyle = 'rgba(150, 170, 220, .06)';
    ctx.lineWidth = 1;
    for (let i = 1; i < CFG.GRID_COLS; i++) {
      const x = i * lw;
      ctx.beginPath();
      ctx.moveTo(x, s.e.yMin + 20);
      ctx.lineTo(x, s.e.yMax);
      ctx.moveTo(x, s.p.yMin);
      ctx.lineTo(x, s.p.yMax - 20);
      ctx.stroke();
    }
  },

  // 选中/拖动球时高亮它的防区（哪一路 + 前排/后排）
  drawZonePreview(ctx, s) {
    const slot = s.previewSlot;
    if (slot == null) return;
    const side = s.p;
    const cell = side.grid[slot];
    const col = slot % CFG.GRID_COLS;
    const row = Math.floor(slot / CFG.GRID_COLS);
    const lw = Game.laneW();
    const h = side.yMax - side.yMin;
    const bandY = row === 0 ? side.yMin : side.yMin + h * 0.5;
    const bandH = h * 0.5;
    const color = cell && cell.kind === 'ball' ? CFG.BALL_TYPES[cell.type].color : '#8fa3c8';

    ctx.globalAlpha = 0.10 + 0.04 * Math.sin(s.time * 5);
    ctx.fillStyle = color;
    ctx.fillRect(col * lw, bandY, lw, bandH);
    ctx.globalAlpha = 0.5;
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(col * lw + 1.5, bandY + 1.5, lw - 3, bandH - 3);
    ctx.setLineDash([]);
    // 巡逻锚点
    const zp = Game.zonePoint(side, slot);
    ctx.beginPath();
    ctx.arc(zp.x, zp.y, 5 + 2 * Math.sin(s.time * 5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  },

  drawRift(ctx, W, s) {
    const mid = Game.midY();
    const pulse = 0.55 + 0.25 * Math.sin(s.time * 4);
    const grad = ctx.createLinearGradient(0, mid - 10, 0, mid + 10);
    grad.addColorStop(0, 'rgba(160, 90, 255, 0)');
    grad.addColorStop(0.5, `rgba(170, 110, 255, ${0.32 * pulse})`);
    grad.addColorStop(1, 'rgba(160, 90, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, mid - 10, W, 20);

    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = `rgba(190, 140, 255, ${pulse})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
    ctx.globalAlpha = 1;

    const pw = (s.p.meter / CFG.METER_MAX) * W;
    const ew = (s.e.meter / CFG.METER_MAX) * W;
    ctx.fillStyle = 'rgba(255, 210, 60, .85)';
    ctx.fillRect(0, mid + 3, pw, 3);
    ctx.fillStyle = 'rgba(255, 90, 122, .85)';
    ctx.fillRect(W - ew, mid - 6, ew, 3);
  },

  drawCastle(ctx, W, H, side) {
    const isP = side.key === 'p';
    const dy = side.dangerY;
    ctx.strokeStyle = isP ? 'rgba(120, 180, 255, .4)' : 'rgba(255, 90, 90, .4)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(6, dy);
    ctx.lineTo(W - 6, dy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isP) {
      ctx.font = '26px serif';
      ctx.fillText('🏯', W / 2, H - 18);
      ctx.font = '12px serif';
      ctx.fillText('👶', W / 2 + 15, H - 28);
    } else {
      ctx.font = '26px serif';
      ctx.fillText('🏯', W / 2, 18);
      ctx.font = '12px serif';
      ctx.fillText('🤖', W / 2 + 15, 29);
    }

    const pct = clamp(side.castleHp / CFG.CASTLE_HP, 0, 1);
    const bw = 76, bx = W / 2 - bw / 2;
    const by = isP ? H - 38 : 34;
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(bx, by, bw, 5);
    ctx.fillStyle = pct > 0.5 ? '#57e88c' : pct > 0.25 ? '#ffb020' : '#ff5a5a';
    ctx.fillRect(bx, by, bw * pct, 5);
  },

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  drawBricks(ctx, side, s) {
    const colors = { normal: '#3d4e75', elite: '#6a45c2', boss: '#a82f23' };
    const edge = { normal: '#5b6f9e', elite: '#9a74e8', boss: '#e05a4a' };
    for (const k of side.bricks) {
      const born = clamp(k.spawnT / 0.25, 0, 1);
      ctx.globalAlpha = born;
      ctx.fillStyle = colors[k.tier];
      this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
      ctx.fill();
      ctx.strokeStyle = edge[k.tier];
      ctx.lineWidth = 1;
      ctx.stroke();

      if (k.flash > 0) {
        ctx.globalAlpha = born * k.flash * 0.75;
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
        ctx.globalAlpha = born;
      }
      if (k.slowUntil > s.time) {
        ctx.globalAlpha = born * 0.4;
        ctx.fillStyle = '#7fd4ff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
        ctx.globalAlpha = born;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (k.tier === 'boss') {
        ctx.font = '18px serif';
        ctx.fillText('👿', k.x + k.w / 2, k.y + k.h / 2 - 10);
        ctx.font = '900 14px system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(String(Math.ceil(k.hp)), k.x + k.w / 2, k.y + k.h / 2 + 11);
      } else {
        ctx.font = '900 11px system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(String(Math.ceil(k.hp)), k.x + k.w / 2, k.y + k.h / 2 + 0.5);
      }
      ctx.font = '8px serif';
      if (k.slowUntil > s.time) ctx.fillText('❄️', k.x + 7, k.y + 7);
      if (k.poison && k.poison.until > s.time) ctx.fillText('☠️', k.x + k.w - 7, k.y + 7);
      ctx.globalAlpha = 1;
    }
  },

  // 弹幕：发光精灵图 drawImage + 速度方向拖尾，撑得起满屏光弹
  drawBullets(ctx, side) {
    for (const bu of side.bullets) {
      const sp = this.glowSprite(bu.color);
      const sz = bu.r * 4.6;
      // 拖尾：沿速度反方向画 3 个渐隐残影
      const tx = bu.vx * 0.045, ty = bu.vy * 0.045;
      for (let i = 3; i >= 1; i--) {
        const f = i / 3;
        ctx.globalAlpha = 0.14 + 0.1 * (1 - f);
        const ssz = sz * (1 - f * 0.45);
        ctx.drawImage(sp, bu.x - tx * f - ssz / 2, bu.y - ty * f - ssz / 2, ssz, ssz);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(sp, bu.x - sz / 2, bu.y - sz / 2, sz, sz);
    }
  },

  drawBalls(ctx, side) {
    for (const b of side.balls) {
      const color = CFG.BALL_TYPES[b.type].color;
      for (let i = 0; i < b.trail.length; i++) {
        const t = b.trail[i];
        const f = (i + 1) / b.trail.length;
        ctx.globalAlpha = f * 0.22;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, b.r * f * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 13;
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.15, b.x, b.y, b.r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, color);
      g.addColorStop(1, this.shade(color, -0.35));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (b.lvl >= 5) {
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.font = `900 ${Math.max(9, b.r * 0.95)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.strokeText(String(b.lvl), b.x, b.y + 0.5);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(b.lvl), b.x, b.y + 0.5);
    }
  },

  drawComets(ctx, s) {
    for (const c of s.comets) {
      const f = clamp(c.t / c.life, 0, 1);
      const x = c.x0 + (c.x1 - c.x0) * f;
      const y = c.y0 + (c.y1 - c.y0) * f - Math.sin(f * Math.PI) * 30;
      ctx.save();
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.4;
      for (let i = 1; i <= 3; i++) {
        const ff = clamp(f - i * 0.07, 0, 1);
        const tx = c.x0 + (c.x1 - c.x0) * ff;
        const ty = c.y0 + (c.y1 - c.y0) * ff - Math.sin(ff * Math.PI) * 30;
        ctx.beginPath();
        ctx.arc(tx, ty, 5.5 - i * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  },

  drawFx(ctx, s) {
    for (const bo of s.bolts) {
      ctx.globalAlpha = 1 - bo.t / bo.life;
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bo.pts[0].x, bo.pts[0].y);
      for (const p of bo.pts) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    for (const r of s.rings) {
      const f = r.t / r.life;
      ctx.globalAlpha = (1 - f) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + (r.max - r.r) * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of s.parts) {
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  },

  drawTexts(ctx, s) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of s.texts) {
      const f = t.t / t.life;
      ctx.globalAlpha = 1 - f * f;
      ctx.font = `900 ${t.size}px system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.strokeText(t.txt, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  },

  drawStatus(ctx, W, H, s) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mid = Game.midY();

    if (s.phase === 'countdown') {
      const n = Math.ceil(s.countdownT);
      const f = 1 - (s.countdownT - Math.floor(s.countdownT));
      ctx.globalAlpha = 0.9;
      ctx.font = `900 ${44 + f * 14}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffd23c';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.strokeText(String(n), W / 2, H / 2 - 44);
      ctx.fillText(String(n), W / 2, H / 2 - 44);
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#c9d6f5';
      ctx.fillText('球放哪列就守哪路 · 先打崩对面就赢！', W / 2, H / 2 + 40);
      ctx.globalAlpha = 1;
      return;
    }

    if (s.phase === 'battle') {
      const label = s.inGap ? `下一波 ${Math.ceil(s.gapT)}s` : `第 ${s.wave} 波`;
      ctx.font = '900 11px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 18;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#1a1430';
      this.roundRect(ctx, W / 2 - tw / 2, mid - 9, tw, 18, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190, 140, 255, .6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = s.inGap ? '#ffd23c' : '#c9b8ff';
      ctx.fillText(label, W / 2, mid + 0.5);
      ctx.globalAlpha = 1;
    }
  },

  shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = clamp(Math.round(r * (1 + amt)), 0, 255);
    g = clamp(Math.round(g * (1 + amt)), 0, 255);
    b = clamp(Math.round(b * (1 + amt)), 0, 255);
    return `rgb(${r},${g},${b})`;
  },
};

// ============================================================
//  战场渲染（Canvas）：上半场 AI · 下半场玩家 · 板子 · 蓄能
// ============================================================
const Render = {
  canvas: null,
  ctx: null,
  dpr: 1,
  stars: [],
  glowCache: {},

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = Array.from({ length: 46 }, () => ({
      x: Math.random(), y: Math.random(),
      s: rand(0.6, 1.8), ph: rand(0, Math.PI * 2),
    }));
  },

  // 预渲染发光精灵图：蓄能光晕用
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

    this.drawZones(ctx, s);
    this.drawRift(ctx, W, s);
    this.drawCastle(ctx, W, H, s.p);
    this.drawCastle(ctx, W, H, s.e);
    this.drawBricks(ctx, s.p, s);
    this.drawBricks(ctx, s.e, s);
    this.drawFx(ctx, s);
    this.drawPaddleShots(ctx, s.p);
    this.drawPaddleShots(ctx, s.e);
    this.drawPaddle(ctx, s.e, s);
    this.drawPaddle(ctx, s.p, s);
    this.drawBalls(ctx, s.p, s);
    this.drawBalls(ctx, s.e, s);
    this.drawComets(ctx, s);
    this.drawTexts(ctx, s);
    this.drawStatus(ctx, W, H, s);
    this.drawCombo(ctx, W, H, s);

    ctx.restore();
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

  drawPaddleShots(ctx, side) {
    ctx.fillStyle = '#c9d6f0';
    for (const sh of side.shots) {
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  // 板子：接球瞬间发光，磁力场用虚线显示判定范围
  drawPaddle(ctx, side, s) {
    const p = side.paddle;
    const w = Game.paddleW(side), h = CFG.PADDLE_H;
    const x = p.x - w / 2, y = side.paddleY - h / 2;
    const mag = Game.magnetPx(side);
    const main = side.isAI ? '#ff7a8f' : '#5ec8ff';
    const lit = side.isAI ? '#ffd0d8' : '#d8f2ff';

    if (mag > 0) {
      ctx.globalAlpha = 0.22 + 0.08 * Math.sin(s.time * 4);
      ctx.strokeStyle = '#c47bff';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      this.roundRect(ctx, x - mag, y - 3, w + mag * 2, h + 6, 6);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.shadowColor = main;
    ctx.shadowBlur = 10 + p.flash * 18;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, lit);
    g.addColorStop(1, main);
    ctx.fillStyle = g;
    this.roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.restore();

    // 板心（完美接球判定区）
    const cw = w * CFG.PERFECT_ZONE;
    ctx.globalAlpha = 0.55 + p.flash * 0.45;
    ctx.fillStyle = '#ffd23c';
    this.roundRect(ctx, p.x - cw / 2, y + 2, cw, h - 4, (h - 4) / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },

  drawZones(ctx, s) {
    for (const z of s.zones) {
      const left = z.until - s.time;
      const fade = clamp(left / 1.2, 0, 1) * clamp(z.t / 0.2, 0, 1);
      const pulse = 0.7 + 0.3 * Math.sin(s.time * 7);
      const g = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
      g.addColorStop(0, `rgba(255, 180, 60, ${0.34 * fade})`);
      g.addColorStop(0.6, `rgba(255, 96, 30, ${0.22 * fade})`);
      g.addColorStop(1, 'rgba(255, 60, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5 * fade * pulse;
      ctx.strokeStyle = '#ff8a3c';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  },

  drawCastle(ctx, W, H, side) {
    const isP = side.key === 'p';
    const dy = side.dangerY;
    ctx.strokeStyle = isP ? 'rgba(120, 180, 255, .35)' : 'rgba(255, 90, 90, .35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(6, dy);
    ctx.lineTo(W - 6, dy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '11px serif';
    ctx.fillText(isP ? '👶' : '🤖', isP ? 18 : 18, isP ? H - 12 : 12);

    const pct = clamp(side.castleHp / CFG.CASTLE_HP, 0, 1);
    const bw = 70, bx = W - bw - 10;
    const by = isP ? H - 14 : 11;
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = pct > 0.5 ? '#57e88c' : pct > 0.25 ? '#ffb020' : '#ff5a5a';
    ctx.fillRect(bx, by, bw * pct, 4);
  },

  roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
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
        ctx.globalAlpha = born * 0.35;
        ctx.fillStyle = '#7fd4ff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
        ctx.globalAlpha = born;
      }
      if (k.vuln && k.vuln.until > s.time) {
        ctx.globalAlpha = born * 0.8;
        ctx.strokeStyle = '#b6ff5e';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([3, 3]);
        this.roundRect(ctx, k.x - 1.5, k.y - 1.5, k.w + 3, k.h + 3, 7);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = born;
      }
      if (k.stunUntil > s.time) {
        ctx.globalAlpha = born * (0.5 + 0.4 * Math.sin(s.time * 22));
        ctx.strokeStyle = '#7ecbff';
        ctx.lineWidth = 2;
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.stroke();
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
      if (k.poison && k.poison.until > s.time) {
        ctx.fillText(k.poison.stacks > 1 ? '☠️' + k.poison.stacks : '☠️', k.x + k.w - 8, k.y + 7);
      }
      if (k.stunUntil > s.time) ctx.fillText('💫', k.x + k.w / 2, k.y + 7);
      ctx.globalAlpha = 1;
    }
  },

  drawBalls(ctx, side, s) {
    for (const b of side.balls) {
      const info = CFG.BALL_TYPES[b.type];
      const color = info.color;
      const cf = b.charge / CFG.CHARGE_MAX;

      for (let i = 0; i < b.trail.length; i++) {
        const t = b.trail[i];
        const f = (i + 1) / b.trail.length;
        ctx.globalAlpha = f * (0.2 + cf * 0.2);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, b.r * f * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 蓄能光晕：越满越亮越大
      if (cf > 0) {
        const sp = this.glowSprite(color);
        const halo = b.r * (3.2 + cf * 2.2);
        ctx.globalAlpha = 0.18 + cf * 0.32;
        ctx.drawImage(sp, b.x - halo / 2, b.y - halo / 2, halo, halo);
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 + cf * 16;
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.15, b.x, b.y, b.r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, color);
      g.addColorStop(1, this.shade(color, -0.35));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 蓄能进度环
      if (cf > 0) {
        ctx.strokeStyle = cf >= 1 ? '#ffd23c' : '#ffffff';
        ctx.globalAlpha = cf >= 1 ? 0.95 : 0.7;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 3.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cf);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // 融合球：外圈双环标识
      if (info.tier === 2) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(s.time * 5);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.font = `900 ${Math.max(9, b.r * 0.9)}px system-ui, sans-serif`;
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
      ctx.fillText('滑动屏幕移动板子 · 接球积蓄能', W / 2, H / 2 + 40);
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

  // 连杀：贴在己方半场左下的小徽章，不挡视线
  drawCombo(ctx, W, H, s) {
    if (s.phase !== 'battle') return;
    const p = s.p;
    const remain = CFG.COMBO_WINDOW - (s.time - p.lastKillT);
    if (p.combo < 2 || remain <= 0) return;
    const fade = clamp(remain / 0.28, 0, 1);
    const pulse = 1 + p.comboPulse * 0.12;
    const x = 10, y = H - 56, w = 72, h = 22;
    ctx.save();
    ctx.globalAlpha = 0.88 * fade;
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(x + w / 2), -(y + h / 2));
    ctx.fillStyle = 'rgba(18, 22, 40, .82)';
    this.roundRect(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 210, 60, .45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillStyle = '#8fa3c8';
    ctx.fillText('COMBO', x + 8, y + h / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('×' + p.combo, x + w - 8, y + h / 2 + 0.5);
    ctx.restore();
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

// ============================================================
//  战场渲染（Canvas）
//  上半场 = 对手（简化渲染，只留能读懂胜负的信息）
//  下半场 = 玩家（炮口行 / 专注条 / 三心 / 战势槽）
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
    this.stars = Array.from({ length: 42 }, () => ({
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

    this.drawArenaTint(ctx, s.e, s);
    this.drawArenaTint(ctx, s.p, s);
    this.drawDangerLine(ctx, s.e, s);
    this.drawDangerLine(ctx, s.p, s);
    this.drawBricks(ctx, s.e, s, CFG.AI_DETAIL);
    this.drawBricks(ctx, s.p, s, 1);
    this.drawFx(ctx, s);
    this.drawPaddle(ctx, s.e, s);
    this.drawPaddle(ctx, s.p, s);
    this.drawProjectiles(ctx, s.e, s, CFG.AI_DETAIL);
    this.drawProjectiles(ctx, s.p, s, 1);
    this.drawRift(ctx, W, s);
    this.drawComets(ctx, s);
    this.drawTexts(ctx, s);

    this.drawTopBar(ctx, W, s);
    this.drawBottomBar(ctx, W, H, s);
    this.drawFlyers(ctx, s);
    this.drawBanner(ctx, W, H, s);

    ctx.restore();
  },

  // ---------- 半场底色：准备阶段压暗、濒危闪红 ----------
  drawArenaTint(ctx, side, s) {
    const W = Game.W;
    const h = side.yMax - side.yMin;
    if (s.phase === 'prepare') {
      ctx.fillStyle = 'rgba(6, 10, 22, .45)';
      ctx.fillRect(0, side.yMin, W, h);
    }
    if (side.hearts === 1 && s.phase !== 'over') {
      const a = 0.1 + 0.09 * Math.sin(s.time * 6);
      ctx.strokeStyle = `rgba(255, 70, 90, ${a * 3})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, side.yMin + 1.5, W - 3, h - 3);
    }
    if (s.time < side.invulnUntil) {
      ctx.fillStyle = `rgba(255, 90, 110, ${0.1 * ((side.invulnUntil - s.time) / CFG.BREACH_INVULN)})`;
      ctx.fillRect(0, side.yMin, W, h);
    }
  },

  drawDangerLine(ctx, side, s) {
    const W = Game.W;
    const isP = !side.isAI;
    ctx.strokeStyle = isP ? 'rgba(255, 110, 130, .4)' : 'rgba(255, 200, 90, .3)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(4, side.dangerY);
    ctx.lineTo(W - 4, side.dangerY);
    ctx.stroke();
    ctx.setLineDash([]);
  },

  // ---------- 裂隙：回合标签 + 战斗计时 ----------
  drawRift(ctx, W, s) {
    const mid = Game.midY();
    const pulse = 0.55 + 0.25 * Math.sin(s.time * 4);
    const grad = ctx.createLinearGradient(0, mid - 10, 0, mid + 10);
    grad.addColorStop(0, 'rgba(160, 90, 255, 0)');
    grad.addColorStop(0.5, `rgba(170, 110, 255, ${0.3 * pulse})`);
    grad.addColorStop(1, 'rgba(160, 90, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, mid - 10, W, 20);

    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = `rgba(190, 140, 255, ${pulse})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
    ctx.globalAlpha = 1;

    // 战斗剩余时间条
    if (s.phase === 'combat') {
      const f = clamp(s.combatT / CFG.COMBAT_TIME, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,.1)';
      ctx.fillRect(0, mid - 1.5, W, 3);
      ctx.fillStyle = f < 0.25 ? '#ff8d5a' : '#8fd0ff';
      ctx.fillRect(W / 2 - (W / 2) * f, mid - 1.5, W * f, 3);
    }

    const label = s.phase === 'prepare'
      ? (s.round > CFG.ROUND_LIMIT ? '骤死' : `第 ${s.round} 回合 · 选球`)
      : s.phase === 'resolve' ? '攻势结算'
      : s.phase === 'combat' ? `第 ${s.round} 回合 · ${Math.ceil(s.combatT)}s`
      : '';
    if (!label) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 11px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 20;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#1a1430';
    this.roundRect(ctx, W / 2 - tw / 2, mid - 9, tw, 18, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 140, 255, .6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = s.phase === 'prepare' ? '#ffd23c' : '#c9b8ff';
    ctx.fillText(label, W / 2, mid + 0.5);
    ctx.globalAlpha = 1;
  },

  // ---------- 顶部：对手三心 / 战势 / 炮口 ----------
  drawTopBar(ctx, W, s) {
    const e = s.e;
    ctx.fillStyle = 'rgba(10, 14, 26, .82)';
    ctx.fillRect(0, 0, W, CFG.TOP_BAR);
    ctx.strokeStyle = 'rgba(255, 110, 130, .22)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, CFG.TOP_BAR); ctx.lineTo(W, CFG.TOP_BAR); ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = '11px serif';
    ctx.fillText('🤖', 8, 11);
    this.drawHearts(ctx, 24, 11, e.hearts, s);
    this.drawMeter(ctx, W - 8, 11, e, '#ff8d8d', true);
    this.drawCannons(ctx, e, s);
  },

  // ---------- 底部：己方炮口 / 专注 / 三心 / 战势 ----------
  drawBottomBar(ctx, W, H, s) {
    const p = s.p;
    const y0 = H - CFG.BOT_BAR;
    ctx.fillStyle = 'rgba(10, 14, 26, .82)';
    ctx.fillRect(0, y0, W, CFG.BOT_BAR);
    ctx.strokeStyle = 'rgba(120, 180, 255, .22)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke();

    const sy = y0 + 11;
    ctx.textBaseline = 'middle';
    this.drawHearts(ctx, 8, sy, p.hearts, s);
    this.drawMeter(ctx, W - 8, sy, p, '#ffd23c', true);

    // 专注条
    const bx = 8 + 3 * 15 + 8, bw = W - bx - 98;
    const f = p.focus / CFG.FOCUS_MAX;
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    this.roundRect(ctx, bx, sy - 4, bw, 8, 4);
    ctx.fill();
    if (f > 0) {
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, '#3fa9ff');
      g.addColorStop(1, f > 0.85 ? '#ffd23c' : '#7fe8ff');
      ctx.fillStyle = g;
      this.roundRect(ctx, bx, sy - 4, Math.max(6, bw * f), 8, 4);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.font = '900 8.5px system-ui, sans-serif';
    ctx.fillStyle = f > 0.85 ? '#ffd23c' : '#8fa3c8';
    ctx.fillText('专注 ' + Math.round(p.focus), bx + 4, sy + 0.5);

    this.drawCannons(ctx, p, s);
  },

  drawHearts(ctx, x, y, n, s) {
    ctx.textAlign = 'left';
    for (let i = 0; i < CFG.HEARTS; i++) {
      const alive = i < n;
      const danger = alive && n === 1;
      ctx.globalAlpha = alive ? 1 : 0.22;
      const sz = danger ? 13 + Math.sin(s.time * 7) * 1.6 : 11;
      ctx.font = `${sz}px serif`;
      ctx.fillText(alive ? '❤️' : '🖤', x + i * 15, y);
    }
    ctx.globalAlpha = 1;
  },

  drawMeter(ctx, xRight, y, side, color, showLabel) {
    const n = CFG.METER_MAX, r = 2.6, gap = 6.4;
    const w = (n - 1) * gap;
    const x0 = xRight - w;
    const warn = side.raidWarnT > 0;
    for (let i = 0; i < n; i++) {
      const on = i < side.meter;
      ctx.beginPath();
      ctx.arc(x0 + i * gap, y, r, 0, Math.PI * 2);
      ctx.fillStyle = warn ? '#ff5a5a' : on ? color : 'rgba(255,255,255,.16)';
      ctx.fill();
    }
    if (showLabel) {
      ctx.textAlign = 'right';
      ctx.font = '900 8.5px system-ui, sans-serif';
      ctx.fillStyle = warn ? '#ff8d8d' : 'rgba(160,180,215,.75)';
      ctx.fillText(warn ? '战势满!' : '战势', x0 - 6, y + 0.5);
    }
  },

  // ---------- 炮口行 ----------
  drawCannons(ctx, side, s) {
    const R = Game.cannonR(side);
    const prep = s.phase === 'prepare' && !side.isAI;
    for (let i = 0; i < CFG.CORES; i++) {
      const pos = Game.cannonPos(side, i);
      const core = side.cores[i];
      const pulse = core && core.pulse > 0 ? core.pulse : 0;
      const r = R * (prep ? 1.15 : 1) * (1 + Math.min(0.35, pulse * 0.25));

      // 合成蓄光：图标变大 + 冲击环，取代原来的拖拽反馈
      if (pulse > 0) {
        const f = 1 - Math.min(1, pulse / 1.6);
        ctx.globalAlpha = Math.min(1, pulse) * 0.8;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + 4 + f * 18, 0, Math.PI * 2);
        ctx.strokeStyle = CFG.BALL_TYPES[core.type].color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 机械凹槽底座
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = core ? 'rgba(26, 34, 56, .95)' : 'rgba(20, 26, 44, .7)';
      ctx.fill();
      ctx.lineWidth = core ? 2 : 1.4;
      if (core) {
        const info = CFG.BALL_TYPES[core.type];
        ctx.strokeStyle = info.color;
        ctx.shadowColor = info.color;
        ctx.shadowBlur = CFG.isCapstone(core) ? 12 : 5;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 终极球：外圈旋转双环
        if (CFG.isCapstone(core)) {
          ctx.globalAlpha = 0.7;
          for (let k = 0; k < 2; k++) {
            const a = s.time * (k ? -1.4 : 1.9);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r + 3 + k * 2.4, a, a + Math.PI * 1.2);
            ctx.strokeStyle = info.color;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(r * 1.15)}px serif`;
        ctx.fillText(info.emoji, pos.x, pos.y + 0.5);

        // 阶位标签
        const lab = CFG.isBase(core.type) ? CFG.coreLabel(core) : '★';
        ctx.font = `900 ${side.isAI ? 8 : 9.5}px system-ui, sans-serif`;
        ctx.fillStyle = '#0d1220';
        const lw = ctx.measureText(lab).width + 7;
        this.roundRect(ctx, pos.x + r - lw + 2, pos.y + r - 9, lw, 11, 5.5);
        ctx.fillStyle = CFG.isCapstone(core) ? '#ffd23c' : '#9db8ff';
        ctx.fill();
        ctx.fillStyle = '#0d1220';
        ctx.fillText(lab, pos.x + r - lw / 2 + 2, pos.y + r - 3);
      } else {
        ctx.strokeStyle = 'rgba(120, 150, 210, .35)';
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!side.isAI) {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '10px system-ui, sans-serif';
          ctx.fillStyle = 'rgba(140, 165, 215, .5)';
          ctx.fillText('空', pos.x, pos.y + 0.5);
        }
      }

      // 发射瞬间的炮口闪光
      if (s.launchT > 0 && core) {
        ctx.globalAlpha = (s.launchT / CFG.LAUNCH_FLASH) * 0.85;
        const sp = this.glowSprite(CFG.BALL_TYPES[core.type].color);
        const hs = r * 4;
        ctx.drawImage(sp, pos.x - hs / 2, pos.y - hs / 2, hs, hs);
        ctx.globalAlpha = 1;
      }
    }
  },

  // ---------- 敌人 ----------
  drawBricks(ctx, side, s, detail) {
    const colors = { normal: '#3d4e75', elite: '#6a45c2', boss: '#a82f23' };
    const edge = { normal: '#5b6f9e', elite: '#9a74e8', boss: '#e05a4a' };
    for (const k of side.bricks) {
      const born = clamp(k.spawnT / 0.25, 0, 1);
      ctx.globalAlpha = born * (detail < 1 ? 0.82 : 1);
      ctx.fillStyle = k.isRaid ? '#7a3a1e' : colors[k.tier];
      this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
      ctx.fill();
      ctx.strokeStyle = k.isRaid ? '#ff9a4a' : edge[k.tier];
      ctx.lineWidth = k.isRaid ? 1.8 : 1;
      ctx.stroke();

      if (k.flash > 0) {
        ctx.globalAlpha = born * k.flash * 0.7;
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
        ctx.globalAlpha = born;
      }
      if (k.slowUntil > s.time) {
        ctx.globalAlpha = born * 0.32;
        ctx.fillStyle = '#7fd4ff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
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
        ctx.font = '17px serif';
        ctx.fillText('👿', k.x + k.w / 2, k.y + k.h / 2 - 9);
        ctx.font = '900 13px system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(String(Math.ceil(k.hp)), k.x + k.w / 2, k.y + k.h / 2 + 10);
      } else {
        ctx.font = '900 10.5px system-ui, sans-serif';
        ctx.fillStyle = k.isRaid ? '#ffd6a8' : '#fff';
        ctx.fillText(String(Math.ceil(k.hp)), k.x + k.w / 2, k.y + k.h / 2 + 0.5);
      }
      // 突袭单位必须一眼可辨，玩家要知道它来自对手的表现
      if (k.isRaid) {
        ctx.font = '9px serif';
        ctx.fillText('⚔️', k.x + 8, k.y + 6);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ---------- 板子 ----------
  drawPaddle(ctx, side, s) {
    if (s.phase === 'prepare' || s.phase === 'menu') return;
    const p = side.paddle;
    const w = Game.paddleW(), h = CFG.PADDLE_H;
    const x = p.x - w / 2, y = side.paddleY - h / 2;
    const main = side.isAI ? '#ff7a8f' : '#5ec8ff';
    const lit = side.isAI ? '#ffd0d8' : '#d8f2ff';

    ctx.save();
    ctx.shadowColor = main;
    ctx.shadowBlur = 9 + p.flash * 18;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, lit);
    g.addColorStop(1, main);
    ctx.fillStyle = g;
    this.roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.restore();

    const cw = w * CFG.PERFECT_ZONE;
    ctx.globalAlpha = 0.5 + p.flash * 0.5;
    ctx.fillStyle = '#ffd23c';
    this.roundRect(ctx, p.x - cw / 2, y + 2, cw, h - 4, (h - 4) / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },

  // ---------- 弹珠：按元素给出不同形状，不只靠颜色区分 ----------
  drawProjectiles(ctx, side, s, detail) {
    for (const b of side.projectiles) {
      const info = CFG.BALL_TYPES[b.type];
      const color = info.color;
      const sc = b.dockScale != null ? b.dockScale : 1;
      const r = b.r * sc;
      if (r < 0.6) continue;

      if (detail >= 1) {
        for (let i = 0; i < b.trail.length; i++) {
          const t = b.trail[i];
          const f = (i + 1) / b.trail.length;
          ctx.globalAlpha = f * 0.26;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, r * f * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.shadowColor = color;
      ctx.shadowBlur = (10 + b.lvl * 3) * detail;

      const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.15, 0, 0, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, this.shade(color, -0.35));
      ctx.fillStyle = grad;

      if (info.shape === 'crystal') {
        this.polygon(ctx, 6, r, b.spin * 0.5);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      if (info.shape === 'spiky') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.85;
        const spikes = 3 + b.lvl * 2;
        ctx.beginPath();
        for (let i = 0; i < spikes; i++) {
          const a = b.spin + (i / spikes) * Math.PI * 2;
          ctx.moveTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
          ctx.lineTo(Math.cos(a) * (r + 3.5), Math.sin(a) * (r + 3.5));
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (info.shape === 'bolt') {
        ctx.strokeStyle = '#fff8c8';
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        for (let i = 0; i <= 5; i++) {
          const a = b.spin * 2 + (i / 5) * Math.PI * 1.6;
          const rr = r + 3 + (i % 2 ? 1.8 : -1.2);
          const fn = i === 0 ? 'moveTo' : 'lineTo';
          ctx[fn](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (info.shape === 'crystal') {
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = b.spin * 0.5 + (i / 3) * Math.PI;
          ctx.moveTo(-Math.cos(a) * r * 0.7, -Math.sin(a) * r * 0.7);
          ctx.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
        }
        ctx.stroke();
      } else {
        // 融合终极：反向旋转双环
        ctx.globalAlpha = 0.85;
        for (let k = 0; k < 2; k++) {
          const a = b.spin * (k ? -1.5 : 2.1);
          ctx.beginPath();
          ctx.arc(0, 0, r + 3.5 + k * 2.6, a, a + Math.PI * 1.15);
          ctx.strokeStyle = k ? '#ffffff' : color;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // 三级：额外一圈光环，等级不看数字也能读出来
      if (b.lvl === 3 && detail >= 1) {
        ctx.globalAlpha = 0.35 + 0.2 * Math.sin(s.time * 5);
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  },

  polygon(ctx, n, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      const fn = i === 0 ? 'moveTo' : 'lineTo';
      ctx[fn](Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
  },

  // 球牌飞入炮口：把"我选的球去哪了"直接演出来
  drawFlyers(ctx, s) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of s.flyers) {
      const p = clamp(f.t / f.life, 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      const x = f.x0 + (f.x1 - f.x0) * ease;
      const y = f.y0 + (f.y1 - f.y0) * ease;
      ctx.save();
      ctx.globalAlpha = 1 - p * p * 0.5;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 14;
      ctx.font = `${Math.round(24 - p * 10)}px serif`;
      ctx.fillText(f.emoji, x, y);
      ctx.restore();
    }
  },

  drawComets(ctx, s) {
    for (const c of s.comets) {
      const f = clamp(c.t / c.life, 0, 1);
      const x = c.x0 + (c.x1 - c.x0) * f;
      const y = c.y0 + (c.y1 - c.y0) * f;
      ctx.save();
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x, y, 5.5 * (1 - f * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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

  // ---------- 突袭因果横幅：让"这批怪是对手打出来的"被看见 ----------
  drawBanner(ctx, W, H, s) {
    let txt = null, color = '#ff5a5a';
    if (s.e.raidWarnT > 0) {
      txt = '⚠ 对手战势已满 · 下一轮遭遇突袭';
    } else if (s.p.pendingRaid > 0 && s.phase !== 'combat') {
      txt = `⚠ 突袭部队将在本回合抵达 ×${s.p.pendingRaid}`;
    } else if (s.p.raidWarnT > 0) {
      txt = '⚔️ 你的攻势将在下一轮抵达对面';
      color = '#ffd23c';
    } else if (s.e.pendingRaid > 0 && s.phase !== 'combat') {
      txt = `⚔️ 你的突袭正在冲向对手 ×${s.e.pendingRaid}`;
      color = '#ffd23c';
    }
    if (!txt) return;
    const y = Game.midY() + (color === '#ffd23c' ? -34 : 34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 11.5px system-ui, sans-serif';
    const tw = ctx.measureText(txt).width + 22;
    const a = 0.75 + 0.25 * Math.sin(s.time * 8);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(14, 10, 22, .92)';
    this.roundRect(ctx, W / 2 - tw / 2, y - 11, tw, 22, 11);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(txt, W / 2, y + 0.5);
    ctx.globalAlpha = 1;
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

  shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = clamp(Math.round(r * (1 + amt)), 0, 255);
    g = clamp(Math.round(g * (1 + amt)), 0, 255);
    b = clamp(Math.round(b * (1 + amt)), 0, 255);
    return `rgb(${r},${g},${b})`;
  },
};

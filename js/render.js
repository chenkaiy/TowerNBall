// ============================================================
//  战场渲染（Canvas）V3
//  上半场 = 对手（简化） / 下半场 = 玩家
//  中央发射器、瞄准预览、共享战势、回收线、回合结算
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
    this.drawReturnLine(ctx, s.e);
    this.drawReturnLine(ctx, s.p);
    this.drawDangerLine(ctx, s.e);
    this.drawDangerLine(ctx, s.p);
    this.drawBricks(ctx, s.e, s, CFG.AI_DETAIL);
    this.drawBricks(ctx, s.p, s, 1);
    this.drawFx(ctx, s);
    this.drawBeams(ctx, s);
    this.drawLauncher(ctx, s.e, s);
    this.drawLauncher(ctx, s.p, s);
    if (s.phase === 'aim') this.drawAimPreview(ctx, s.p, s);
    this.drawProjectiles(ctx, s.e, s, CFG.AI_DETAIL);
    this.drawProjectiles(ctx, s.p, s, 1);
    this.drawRift(ctx, W, s);
    this.drawComets(ctx, s);
    this.drawTexts(ctx, s);
    this.drawRoundResult(ctx, W, H, s);

    this.drawTopBar(ctx, W, s);
    this.drawBottomBar(ctx, W, H, s);
    this.drawFlyers(ctx, s);
    this.drawBanner(ctx, W, H, s);
    this.drawAimHint(ctx, W, H, s);

    ctx.restore();
  },

  drawArenaTint(ctx, side, s) {
    const W = Game.W;
    const h = side.yMax - side.yMin;
    if (s.phase === 'prepare') {
      ctx.fillStyle = 'rgba(6, 10, 22, .45)';
      ctx.fillRect(0, side.yMin, W, h);
    }
    if ((s.phase === 'execute' || s.phase === 'recall') && side.volleyDone) {
      ctx.fillStyle = 'rgba(6, 10, 22, .38)';
      ctx.fillRect(0, side.yMin, W, h);
    }
    if (side.hearts === 1 && s.phase !== 'over') {
      const a = 0.1 + 0.09 * Math.sin(s.time * 6);
      ctx.strokeStyle = `rgba(255, 70, 90, ${a * 3})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, side.yMin + 1.5, W - 3, h - 3);
    }
  },

  drawDangerLine(ctx, side) {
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

  drawReturnLine(ctx, side) {
    const W = Game.W;
    ctx.strokeStyle = 'rgba(140, 190, 255, .22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(10, side.returnY);
    ctx.lineTo(W - 10, side.returnY);
    ctx.stroke();
    ctx.setLineDash([]);
  },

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

    this.drawSharedMomentum(ctx, W, mid, s);

    const label = this.phaseLabel(s);
    if (!label) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 11px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 20;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#1a1430';
    this.roundRect(ctx, W / 2 - tw / 2, mid - 22, tw, 16, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 140, 255, .55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = s.phase === 'prepare' || s.phase === 'aim' ? '#ffd23c' : '#c9b8ff';
    ctx.fillText(label, W / 2, mid - 14);
    ctx.globalAlpha = 1;
  },

  phaseLabel(s) {
    if (s.phase === 'prepare') {
      if (s.initialDraftsLeft > 0) return `开局选球 · ${3 - s.initialDraftsLeft}/2`;
      return s.round > CFG.ROUND_LIMIT ? '骤死 · 选球' : `第 ${s.round} 回合 · 选球`;
    }
    if (s.phase === 'aim') return `第 ${s.round} 回合 · 瞄准`;
    if (s.phase === 'launch') return `第 ${s.round} 回合 · 齐射`;
    if (s.phase === 'execute') return `第 ${s.round} 回合 · 自动执行`;
    if (s.phase === 'recall') return '回收中';
    if (s.phase === 'resolve') return '本轮结算';
    return '';
  },

  drawSharedMomentum(ctx, W, mid, s) {
    const pad = 36;
    const x0 = pad, x1 = W - pad, y = mid;
    ctx.strokeStyle = 'rgba(255,255,255,.18)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();

    const shown = s.momentumShown != null ? s.momentumShown : s.momentum;
    const t = clamp((shown + CFG.MOMENTUM_MAX) / (CFG.MOMENTUM_MAX * 2), 0, 1);
    const x = x0 + (x1 - x0) * t;
    const hot = Math.abs(shown) >= CFG.MOMENTUM_MAX - 0.2;
    ctx.beginPath();
    ctx.arc(x, y, hot ? 6.5 : 5.2, 0, Math.PI * 2);
    ctx.fillStyle = shown > 0.15 ? '#ffd23c' : shown < -0.15 ? '#ff8d8d' : '#d0c4ff';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = hot ? 14 : 8;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.font = '900 8px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(190,210,255,.7)';
    ctx.textAlign = 'left';
    ctx.fillText('玩家', x0, y + 11);
    ctx.textAlign = 'right';
    ctx.fillText('AI', x1, y + 11);
  },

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
    this.drawCannons(ctx, e, s);
  },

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

  drawCannons(ctx, side, s) {
    const R = Game.cannonR(side);
    const prep = s.phase === 'prepare' && !side.isAI;
    for (let i = 0; i < CFG.CORES; i++) {
      const pos = Game.cannonPos(side, i);
      const core = side.cores[i];
      const pulse = core && core.pulse > 0 ? core.pulse : 0;
      const r = R * (prep ? 1.12 : 1) * (1 + Math.min(0.35, pulse * 0.25));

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

      if (s.phase === 'launch' && core) {
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(s.time * 18);
        const sp = this.glowSprite(CFG.BALL_TYPES[core.type].color);
        const hs = r * 3.4;
        ctx.drawImage(sp, pos.x - hs / 2, pos.y - hs / 2, hs, hs);
        ctx.globalAlpha = 1;
      }
    }
  },

  drawLauncher(ctx, side, s) {
    const o = Game.launcherPos(side);
    const live = s.phase === 'aim' || s.phase === 'launch' || s.phase === 'execute';
    const r = live ? 11 : 8;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(side.sign > 0 ? 0 : Math.PI);
    ctx.shadowColor = '#7ecbff';
    ctx.shadowBlur = live ? 16 : 6;
    ctx.fillStyle = live ? '#9fe8ff' : 'rgba(140,180,220,.55)';
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(8, 7);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 3, r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#d8f6ff';
    ctx.fill();
    ctx.restore();
  },

  drawAimPreview(ctx, side, s) {
    const pts = Game.aimPreview(side);
    if (!pts.length) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 210, 60, .85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    const last = pts[pts.length - 1];
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath();
    ctx.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawAimHint(ctx, W, H, s) {
    if (s.phase !== 'aim') return;
    const y = s.p.launcherY - 28;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 12px system-ui, sans-serif';
    const txt = '拖动选择角度 · 松手齐射';
    const tw = ctx.measureText(txt).width + 18;
    ctx.globalAlpha = 0.72 + 0.18 * Math.sin(s.time * 5);
    ctx.fillStyle = 'rgba(12, 16, 30, .82)';
    this.roundRect(ctx, W / 2 - tw / 2, y - 11, tw, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#ffd23c';
    ctx.fillText(txt, W / 2, y + 0.5);
    ctx.globalAlpha = 1;
  },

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
      if (k.chill > 0) {
        ctx.globalAlpha = born * Math.min(0.4, k.chill / 140);
        ctx.fillStyle = '#7fd4ff';
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.fill();
        ctx.globalAlpha = born;
      }
      if (k.freezeTurns > 0) {
        ctx.globalAlpha = born * (0.5 + 0.4 * Math.sin(s.time * 12));
        ctx.strokeStyle = '#7ecbff';
        ctx.lineWidth = 2.2;
        this.roundRect(ctx, k.x, k.y, k.w, k.h, 6);
        ctx.stroke();
        ctx.globalAlpha = born;
      }
      if ((s.phase === 'prepare' || s.phase === 'aim') && Game.willLeakNext(side, k)) {
        ctx.globalAlpha = born * (0.45 + 0.35 * Math.sin(s.time * 8));
        ctx.strokeStyle = '#ff5a5a';
        ctx.lineWidth = 2;
        this.roundRect(ctx, k.x - 1, k.y - 1, k.w + 2, k.h + 2, 7);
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
      if (k.isRaid) {
        ctx.font = '9px serif';
        ctx.fillText('⚔️', k.x + 8, k.y + 6);
      }
      ctx.globalAlpha = 1;
    }
  },

  drawProjectiles(ctx, side, s, detail) {
    for (const b of side.projectiles) {
      const info = CFG.BALL_TYPES[b.type];
      const color = info.color;
      const sc = b.scale != null ? b.scale : 1;
      const r = b.r * (b.scale != null ? 1 : 1);
      const visR = Math.max(0.5, r * (b.scale != null && b.recalling ? 1 : 1));
      if (visR < 0.6) continue;

      if (detail >= 1 && !b.recalling) {
        for (let i = 0; i < b.trail.length; i++) {
          const t = b.trail[i];
          const f = (i + 1) / b.trail.length;
          ctx.globalAlpha = f * 0.26;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, visR * f * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = b.recalling ? 0.55 : 1;
      ctx.shadowColor = color;
      ctx.shadowBlur = (10 + b.lvl * 3) * detail;

      const grad = ctx.createRadialGradient(-visR * 0.35, -visR * 0.35, visR * 0.15, 0, 0, visR);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, this.shade(color, -0.35));
      ctx.fillStyle = grad;

      if (info.shape === 'crystal') {
        this.polygon(ctx, 6, visR, b.spin * 0.5);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, visR, 0, Math.PI * 2);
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
          ctx.moveTo(Math.cos(a) * visR * 0.85, Math.sin(a) * visR * 0.85);
          ctx.lineTo(Math.cos(a) * (visR + 3.5), Math.sin(a) * (visR + 3.5));
        }
        ctx.stroke();
      } else if (info.shape === 'bolt') {
        ctx.strokeStyle = '#fff8c8';
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        for (let i = 0; i <= 5; i++) {
          const a = b.spin * 2 + (i / 5) * Math.PI * 1.6;
          const rr = visR + 3 + (i % 2 ? 1.8 : -1.2);
          const fn = i === 0 ? 'moveTo' : 'lineTo';
          ctx[fn](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.stroke();
      } else if (info.shape === 'crystal') {
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = b.spin * 0.5 + (i / 3) * Math.PI;
          ctx.moveTo(-Math.cos(a) * visR * 0.7, -Math.sin(a) * visR * 0.7);
          ctx.lineTo(Math.cos(a) * visR * 0.7, Math.sin(a) * visR * 0.7);
        }
        ctx.stroke();
      } else {
        ctx.globalAlpha = 0.85;
        for (let k = 0; k < 2; k++) {
          const a = b.spin * (k ? -1.5 : 2.1);
          ctx.beginPath();
          ctx.arc(0, 0, visR + 3.5 + k * 2.6, a, a + Math.PI * 1.15);
          ctx.strokeStyle = k ? '#ffffff' : color;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      if (b.lvl === 3 && detail >= 1) {
        ctx.globalAlpha = 0.35 + 0.2 * Math.sin(s.time * 5);
        ctx.beginPath();
        ctx.arc(0, 0, visR + 7, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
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

  drawBeams(ctx, s) {
    for (const b of s.beams) {
      const f = clamp(b.t / b.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - f;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.4 * (1 - f);
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();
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

  drawRoundResult(ctx, W, H, s) {
    const r = s.resolve;
    if (s.phase !== 'resolve' || !r) return;
    if (r.step !== 'result' && r.step !== 'momentum') return;
    const mid = Game.midY();
    const y = mid + 28;
    const p = r.pScore.toFixed(1);
    const e = r.eScore.toFixed(1);
    const dir = r.shift > 0 ? '战势 → AI  +' + Math.abs(r.shift)
      : r.shift < 0 ? '战势 → 玩家  +' + Math.abs(r.shift)
      : '战势不变';
    const line1 = `本轮战果   你  ${p}   vs   ${e}  AI`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 12.5px system-ui, sans-serif';
    const tw = Math.max(ctx.measureText(line1).width, ctx.measureText(dir).width) + 28;
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = 'rgba(12, 14, 28, .92)';
    this.roundRect(ctx, W / 2 - tw / 2, y - 22, tw, 44, 12);
    ctx.fill();
    ctx.strokeStyle = r.shift > 0 ? '#ffd23c' : r.shift < 0 ? '#ff8d8d' : '#9db8ff';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = '#e8eeff';
    ctx.fillText(line1, W / 2, y - 8);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = '900 11.5px system-ui, sans-serif';
    ctx.fillText(dir, W / 2, y + 10);
    ctx.globalAlpha = 1;
  },

  drawBanner(ctx, W, H, s) {
    let txt = null, color = '#ff5a5a';
    if (s.p.pendingRaid > 0 && (s.phase === 'prepare' || s.phase === 'aim' || s.phase === 'resolve')) {
      txt = `⚠ 突袭部队将在本回合抵达 ×${s.p.pendingRaid}`;
    } else if (s.e.pendingRaid > 0 && (s.phase === 'prepare' || s.phase === 'aim' || s.phase === 'resolve')) {
      txt = `⚔️ 你的突袭正在冲向对手 ×${s.e.pendingRaid}`;
      color = '#ffd23c';
    } else if (s.p.activeRaidCount > 0 && (s.phase === 'prepare' || s.phase === 'aim')) {
      txt = `⚠ 场上有突袭部队 ×${s.p.activeRaidCount}`;
    } else if (s.e.activeRaidCount > 0 && (s.phase === 'prepare' || s.phase === 'aim')) {
      txt = `⚔️ 对手正面对你的突袭 ×${s.e.activeRaidCount}`;
      color = '#ffd23c';
    } else if (s.resolve && s.resolve.raidTo === 'p') {
      txt = '⚠ 战势已满 · 下一轮你将遭遇突袭';
    } else if (s.resolve && s.resolve.raidTo === 'e') {
      txt = '⚔️ 战势已满 · 下一轮对手将遭遇突袭';
      color = '#ffd23c';
    } else if ((s.phase === 'execute' || s.phase === 'recall') && s.p.volleyDone && !s.e.volleyDone) {
      txt = '回收完成 · 看对手半场';
      color = '#9fe8ff';
    }
    if (!txt) return;
    const y = Game.midY() + (color === '#ffd23c' ? -36 : 36);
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

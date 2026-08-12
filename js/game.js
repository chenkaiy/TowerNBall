// ============================================================
//  核心玩法逻辑（AI 对战 · 防区布阵 · 自走棋商店 · 弹幕）
//  下半场 = 玩家，上半场 = AI（镜像对称）
//  背包列 = 5 路兵线，上排 = 前排拦截，下排 = 后排守城
// ============================================================

// ---------- 通用工具 ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const vibe = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
let _uid = 1;
const uid = () => _uid++;

function pickWeighted(arr) {
  const total = arr.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const x of arr) { r -= x.weight; if (r <= 0) return x; }
  return arr[arr.length - 1];
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function neighborsOf(i) {
  const C = CFG.GRID_COLS, N = CFG.GRID_COLS * CFG.GRID_ROWS;
  const c = i % C, out = [];
  if (c > 0) out.push(i - 1);
  if (c < C - 1) out.push(i + 1);
  if (i - C >= 0) out.push(i - C);
  if (i + C < N) out.push(i + C);
  return out;
}

function makeSide(key) {
  return {
    key,
    isAI: key === 'e',
    sign: key === 'p' ? 1 : -1,
    grid: Array(CFG.GRID_COLS * CFG.GRID_ROWS).fill(null),
    buffs: [],
    balls: [],
    bricks: [],
    bullets: [],
    shop: Array(CFG.SHOP_SIZE).fill(null),
    castleHp: CFG.CASTLE_HP,
    coins: CFG.START_COINS,
    kills: 0,
    meter: 0,
    combo: 0,
    lastKillT: -99,
    aiTimer: 1,
    yMin: 0, yMax: 0, dangerY: 0,
  };
}

// ---------- 游戏主体 ----------
const Game = {
  state: null,
  W: 390,
  H: 560,
  hooks: {},   // UI 注册：waveStart / perfect / leak / boss / attack / aiEvent / combo / gameover

  reset() {
    let best = 0;
    try { best = +(localStorage.getItem('tnb_best') || 0); } catch (e) {}
    this.state = {
      phase: 'menu',           // menu | countdown | battle | over
      result: null,
      wave: 0,
      countdownT: 0,
      spawnLeft: 0, spawnTotal: 0, spawnTimer: 0, spawnInterval: 0,
      inGap: false, gapT: 0,
      p: makeSide('p'),
      e: makeSide('e'),
      texts: [], parts: [], bolts: [], rings: [], comets: [],
      previewSlot: null,       // UI 选中/拖动时在战场高亮防区
      speed: 1,
      shake: 0,
      time: 0,
      best,
    };
    this.layout();
    for (const side of this.sides()) {
      side.grid[6] = { kind: 'ball', type: 'fire', lvl: 1 };
      side.grid[8] = { kind: 'ball', type: 'thunder', lvl: 1 };
      this.computeBuffs(side);
      this.syncBalls(side);
    }
  },

  sides() { return [this.state.p, this.state.e]; },
  other(side) { return side.key === 'p' ? this.state.e : this.state.p; },
  midY() { return this.H / 2; },
  laneW() { return this.W / CFG.GRID_COLS; },

  layout() {
    const s = this.state;
    if (!s) return;
    const mid = this.midY();
    const p = s.p, e = s.e;
    p.yMin = mid + CFG.RIFT_PAD; p.yMax = this.H; p.dangerY = this.H - CFG.DANGER_PAD;
    e.yMin = 0; e.yMax = mid - CFG.RIFT_PAD; e.dangerY = CFG.DANGER_PAD;
  },

  resize(W, H) {
    const s = this.state;
    if (s && this.W && this.H && W > 0 && H > 0) {
      const rx = W / this.W, ry = H / this.H;
      for (const side of this.sides()) {
        for (const b of side.balls) { b.x *= rx; b.y *= ry; }
        for (const k of side.bricks) { k.x *= rx; k.y *= ry; k.w *= rx; }
        for (const bu of side.bullets) { bu.x *= rx; bu.y *= ry; }
      }
    }
    if (W > 0) this.W = W;
    if (H > 0) this.H = H;
    this.layout();
  },

  brickW() { return (this.W - 2 * CFG.BRICK_MARGIN - (CFG.BRICK_COLS - 1) * CFG.BRICK_GAP) / CFG.BRICK_COLS; },

  // 防区：背包格 -> 战场巡逻点（列=路线，排=深度）
  zonePoint(side, slot) {
    const col = slot % CFG.GRID_COLS;
    const row = Math.floor(slot / CFG.GRID_COLS);
    const depth = row === 0 ? CFG.FRONT_DEPTH : CFG.BACK_DEPTH;
    const h = side.yMax - side.yMin;
    const edge = side.sign > 0 ? side.yMin : side.yMax;   // 靠中线的一侧
    return {
      x: (col + 0.5) * this.laneW(),
      y: edge + side.sign * depth * h,
    };
  },

  // ==================== 对局流程 ====================
  startMatch() {
    const s = this.state;
    if (s.phase !== 'menu') return false;
    s.phase = 'countdown';
    s.countdownT = CFG.COUNTDOWN;
    this.rollShop(s.p);
    this.rollShop(s.e);
    return true;
  },

  beginWave(w) {
    const s = this.state;
    s.wave = w;
    const rows = CFG.rowsInWave(w);
    s.spawnLeft = rows;
    s.spawnTotal = rows;
    s.spawnTimer = 0.4;
    s.spawnInterval = CFG.rowInterval(w);
    s.inGap = false;
    const stipend = CFG.waveStipend(w);
    let pInterest = 0;
    for (const side of this.sides()) {
      const interest = Math.min(CFG.INTEREST_CAP, Math.floor(side.coins / CFG.INTEREST_PER));
      if (!side.isAI) pInterest = interest;
      side.coins += stipend + interest;
      this.rollShop(side);   // 每波免费换新商店
    }
    if (w % CFG.BOSS_EVERY === 0) {
      this.spawnBoss(s.p);
      this.spawnBoss(s.e);
      this.hooks.boss && this.hooks.boss();
      Sfx.boss();
    }
    this.hooks.waveStart && this.hooks.waveStart(w, stipend, pInterest);
  },

  toggleSpeed() {
    const s = this.state;
    s.speed = s.speed === 1 ? 2 : 1;
    return s.speed;
  },

  // ==================== 自走棋商店 ====================
  rollCard() {
    const w = Math.max(1, this.state.wave);
    const rarKey = pickWeighted(CFG.rarityWeights(w)).key;
    const rar = CFG.RARITY_INFO[rarKey];
    let item;
    if (Math.random() * 100 < CFG.POOL_BALL_PCT) {
      item = { kind: 'ball', type: pick(Object.keys(CFG.BALL_TYPES)), lvl: rar.lvl };
    } else {
      item = { kind: 'item', type: pick(Object.keys(CFG.ITEM_TYPES)), tier: rar.tier };
    }
    return { item, rarKey, price: CFG.PRICES[rarKey] };
  },

  rollShop(side) {
    side.shop = Array.from({ length: CFG.SHOP_SIZE }, () => this.rollCard());
  },

  reroll(side) {
    const s = this.state;
    if (s.phase === 'over' || s.phase === 'menu') return null;
    if (side.coins < CFG.REROLL_COST) return { err: '金币不够刷新' };
    side.coins -= CFG.REROLL_COST;
    this.rollShop(side);
    return { ok: true };
  },

  buyFromShop(side, i, slotChooser) {
    const s = this.state;
    if (s.phase === 'over' || s.phase === 'menu') return null;
    const card = side.shop[i];
    if (!card) return null;
    if (side.coins < card.price) return { err: '金币不足' };
    const slot = slotChooser ? slotChooser(card.item) : this.firstEmpty(side);
    if (slot < 0 || slot == null) return { err: '背包已满，先合成或出售' };
    side.coins -= card.price;
    side.grid[slot] = card.item;
    side.shop[i] = null;
    this.computeBuffs(side);
    this.syncBalls(side);
    return { slot, item: card.item, rarKey: card.rarKey };
  },

  firstEmpty(side) { return side.grid.findIndex((c) => !c); },

  // ==================== 背包 / 合成 ====================
  canMerge(a, b) {
    if (!a || !b || a.kind !== b.kind || a.type !== b.type) return false;
    if (a.kind === 'ball') return a.lvl === b.lvl && a.lvl < CFG.MAX_LEVEL;
    return a.tier === b.tier && a.tier < CFG.MAX_TIER;
  },

  moveOrMerge(side, from, to) {
    const g = side.grid;
    if (from === to || from < 0 || to < 0) return null;
    const A = g[from], B = g[to];
    if (!A) return null;
    let res;
    if (!B) {
      g[to] = A; g[from] = null; res = 'move';
    } else if (this.canMerge(A, B)) {
      if (A.kind === 'ball') B.lvl++; else B.tier++;
      g[from] = null; res = 'merge';
    } else {
      g[from] = B; g[to] = A; res = 'swap';
    }
    this.computeBuffs(side);
    this.syncBalls(side);
    return res;
  },

  value(cell) {
    if (!cell) return 0;
    if (cell.kind === 'ball') return CFG.ballValue(cell.lvl);
    return CFG.ITEM_VALUES[cell.tier] || 0;
  },

  sell(side, idx) {
    const cell = side.grid[idx];
    if (!cell) return 0;
    const v = this.value(cell);
    side.coins += v;
    side.grid[idx] = null;
    this.computeBuffs(side);
    this.syncBalls(side);
    return v;
  },

  computeBuffs(side) {
    const g = side.grid;
    side.buffs = g.map((cell, i) => {
      if (!cell || cell.kind !== 'ball') return null;
      let atk = 0, spd = 0, gold = 0, same = 0;
      for (const j of neighborsOf(i)) {
        const n = g[j];
        if (!n) continue;
        if (n.kind === 'ball' && n.type === cell.type) same++;
        if (n.kind === 'item') {
          if (n.type === 'atk') atk += CFG.ATK_PCT_PER_TIER * n.tier;
          if (n.type === 'spd') spd += CFG.SPD_PCT_PER_TIER * n.tier;
          if (n.type === 'gold') gold += CFG.GOLD_PER_TIER * n.tier;
        }
      }
      return { atk, spd, gold, same };
    });
  },

  ballStats(side, i) {
    const cell = side.grid[i];
    const t = CFG.BALL_TYPES[cell.type];
    const b = side.buffs[i] || { atk: 0, spd: 0, gold: 0, same: 0 };
    return {
      dmg: t.baseDmg * Math.pow(CFG.LEVEL_MUL, cell.lvl - 1) * (1 + b.atk + b.same * CFG.SAME_TYPE_BONUS),
      speed: CFG.BALL_SPEED * (1 + b.spd),
      r: CFG.BALL_R + CFG.BALL_R_PER_LVL * (cell.lvl - 1),
      gold: b.gold,
    };
  },

  // 背包 -> 战场弹球 实时同步
  // 槽位对不上时按"同类型同等级"复用旧球：换防时球会飞去新防区而不是瞬移
  syncBalls(side) {
    const s = this.state;
    const yetUnused = [...side.balls];
    const takeBySlot = (slot, type) => {
      const i = yetUnused.findIndex((b) => b.slot === slot && b.type === type);
      return i >= 0 ? yetUnused.splice(i, 1)[0] : null;
    };
    const takeByKind = (type, lvl) => {
      const i = yetUnused.findIndex((b) => b.type === type && b.lvl === lvl);
      return i >= 0 ? yetUnused.splice(i, 1)[0] : null;
    };
    const next = [];
    // 先按槽位匹配，避免同类球互相顶替
    const plan = [];
    side.grid.forEach((cell, i) => {
      if (!cell || cell.kind !== 'ball') return;
      plan.push({ i, cell, ball: takeBySlot(i, cell.type) });
    });
    for (const pl of plan) {
      if (!pl.ball) pl.ball = takeByKind(pl.cell.type, pl.cell.lvl);
      const { i, cell } = pl;
      const st = this.ballStats(side, i);
      let b = pl.ball;
      if (b) {
        if (cell.lvl > b.lvl) {
          s.rings.push({ x: b.x, y: b.y, r: 6, max: 48, t: 0, life: 0.4, color: CFG.BALL_TYPES[cell.type].color });
        }
      } else {
        const zp = this.zonePoint(side, i);
        b = { id: uid(), type: cell.type, x: zp.x + rand(-20, 20), y: clamp(zp.y + rand(-20, 20), side.yMin + 10, side.yMax - 10), trail: [], immune: {}, tt: 0, fireT: rand(0.2, 0.8) };
        const a = rand(Math.PI * 0.2, Math.PI * 0.8);
        b.vx = Math.cos(a);
        b.vy = -Math.sin(a) * side.sign;
      }
      b.slot = i;
      b.lvl = cell.lvl;
      b.dmg = st.dmg;
      b.gold = st.gold;
      b.r = st.r;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      b.vx *= st.speed / sp;
      b.vy *= st.speed / sp;
      b.speed = st.speed;
      next.push(b);
    }
    side.balls = next;
  },

  // ==================== 敌军生成 ====================
  spawnRowBoth() {
    const s = this.state, w = s.wave;
    const bw = this.brickW();
    const cols = shuffle([...Array(CFG.BRICK_COLS).keys()]);
    const n = randInt(4, Math.min(6, CFG.BRICK_COLS));
    const layout = cols.slice(0, n).map((c) => ({
      c,
      elite: w >= CFG.ELITE_FROM_WAVE && Math.random() < CFG.eliteP(w),
      roll: rand(0.9, 1.15),
    }));
    for (const side of this.sides()) {
      for (const u of layout) {
        const hp = Math.max(1, Math.round(CFG.brickHp(w) * (u.elite ? CFG.ELITE_HP_MUL : 1) * u.roll));
        this.addBrick(side, u.c, u.elite ? 'elite' : 'normal', hp, bw, CFG.BRICK_H);
      }
    }
  },

  // 列坐标始终按标准砖宽计算，w/h 决定实际尺寸（BOSS 占两列）
  addBrick(side, col, tier, hp, w, h) {
    const bw = this.brickW();
    const x = CFG.BRICK_MARGIN + col * (bw + CFG.BRICK_GAP);
    const y = side.key === 'p' ? side.yMin : side.yMax - h;
    side.bricks.push({
      id: uid(), x, y, w, h,
      hp, maxHp: hp, tier,
      slowUntil: 0, poison: null, flash: 0, spawnT: 0,
    });
  },

  spawnBoss(side) {
    const s = this.state, w = s.wave;
    const bw = this.brickW();
    const cw = 2 * bw + CFG.BRICK_GAP;
    const ch = 2 * CFG.BRICK_H + 4;
    const c = randInt(1, CFG.BRICK_COLS - 3);
    const hp = Math.max(10, Math.round(CFG.brickHp(w) * CFG.BOSS_HP_MUL));
    this.addBrick(side, c, 'boss', hp, cw, ch);
  },

  launchAttack(fromSide) {
    const s = this.state;
    const target = this.other(fromSide);
    const x1 = rand(this.W * 0.2, this.W * 0.8);
    s.comets.push({
      x0: this.W / 2, y0: fromSide.key === 'p' ? this.H - 26 : 26,
      x1, y1: this.midY(),
      t: 0, life: 0.7,
      target: target.key,
      color: fromSide.key === 'p' ? '#ffd23c' : '#ff5a7a',
    });
    Sfx.attack();
    this.hooks.attack && this.hooks.attack(fromSide.key);
  },

  spawnAttackUnits(targetKey) {
    const s = this.state;
    const side = s[targetKey];
    const w = Math.max(1, s.wave);
    const bw = this.brickW();
    if (w >= CFG.ATTACK_ELITE_FROM) {
      const hp = Math.max(1, Math.round(CFG.brickHp(w) * CFG.ELITE_HP_MUL));
      this.addBrick(side, randInt(0, CFG.BRICK_COLS - 1), 'elite', hp, bw, CFG.BRICK_H);
    } else {
      const cols = shuffle([...Array(CFG.BRICK_COLS).keys()]).slice(0, 2);
      for (const c of cols) {
        const hp = Math.max(1, Math.round(CFG.brickHp(w)));
        this.addBrick(side, c, 'normal', hp, bw, CFG.BRICK_H);
      }
    }
    s.shake = Math.max(s.shake, 3);
  },

  // ==================== 每帧更新 ====================
  update(dt) {
    const s = this.state;
    if (!s) return;
    s.time += dt;
    s.shake = Math.max(0, s.shake - dt * 26);
    this.updateFx(dt);

    if (s.phase === 'over') return;

    this.updateBalls(s.p, dt);
    this.updateBalls(s.e, dt);
    this.updateBullets(s.p, dt);
    this.updateBullets(s.e, dt);

    if (s.phase === 'countdown') {
      s.countdownT -= dt;
      if (s.countdownT <= 0) {
        s.phase = 'battle';
        this.beginWave(1);
      }
      return;
    }
    if (s.phase !== 'battle') return;

    if (s.spawnLeft > 0) {
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        this.spawnRowBoth();
        s.spawnLeft--;
        s.spawnTimer = s.spawnInterval;
        if (s.spawnLeft === 0) { s.inGap = true; s.gapT = CFG.WAVE_GAP; }
      }
    } else if (s.inGap) {
      s.gapT -= dt;
      if (s.gapT <= 0) {
        for (const side of this.sides()) {
          if (side.bricks.length === 0) {
            side.coins += CFG.perfectBonus(s.wave);
            if (!side.isAI) this.hooks.perfect && this.hooks.perfect(CFG.perfectBonus(s.wave));
          }
        }
        this.beginWave(s.wave + 1);
      }
    }

    this.updateBricks(s.p, dt);
    if (this.state.phase !== 'battle') return;
    this.updateBricks(s.e, dt);
    if (this.state.phase !== 'battle') return;

    this.updateComets(dt);
    this.updateAI(dt);
  },

  updateBricks(side, dt) {
    const s = this.state;
    const vBase = CFG.brickSpeed(s.wave);
    for (const k of [...side.bricks]) {
      const slowed = k.slowUntil > s.time;
      const slowMul = slowed ? (k.tier === 'boss' ? CFG.ICE_SLOW_BOSS : CFG.ICE_SLOW) : 1;
      const tierMul = k.tier === 'boss' ? 0.5 : 1;
      k.y += vBase * slowMul * tierMul * dt * side.sign;
      k.flash = Math.max(0, k.flash - dt * 6);
      k.spawnT += dt;

      if (k.poison && k.poison.until > s.time && k.hp > 0) {
        const d = k.poison.dps * dt;
        k.hp -= d;
        k.poison.acc += d;
        k.poison.t += dt;
        if (k.poison.t >= 0.5) {
          this.addText(k.x + k.w / 2, k.y, '-' + Math.max(1, Math.round(k.poison.acc)), '#71e76e', 10);
          k.poison.acc = 0; k.poison.t = 0;
        }
        if (k.hp <= 0) { this.killBrick(side, k, null); continue; }
      }

      const leaked = side.sign > 0 ? (k.y + k.h >= side.dangerY) : (k.y <= side.dangerY);
      if (leaked) {
        this.removeBrick(side, k);
        const dmg = CFG.LEAK_DMG[k.tier];
        side.castleHp = Math.max(0, side.castleHp - dmg);
        s.shake = Math.max(s.shake, side.isAI ? 4 : 7);
        const ty = side.sign > 0 ? side.dangerY - 14 : side.dangerY + 14;
        this.addText(this.W / 2, ty, `🏯 -${dmg}`, side.isAI ? '#ffd23c' : '#ff5a5a', 15);
        if (!side.isAI) { Sfx.leak(); vibe(80); }
        this.hooks.leak && this.hooks.leak(side.key, dmg);
        if (side.castleHp <= 0) { this.endMatch(side); return; }
      }
    }
  },

  // 追击目标：优先本路(±CHASE_LANES 路宽)内离球最近的敌人，否则回巡逻点
  acquireTarget(side, b) {
    const laneX = ((b.slot % CFG.GRID_COLS) + 0.5) * this.laneW();
    const range = this.laneW() * (CFG.CHASE_LANES + 0.5);
    let best = null, bestD = Infinity;
    for (const k of side.bricks) {
      if (k.hp <= 0) continue;
      const kx = k.x + k.w / 2;
      if (Math.abs(kx - laneX) > range) continue;
      const ky = k.y + k.h / 2;
      const d = (kx - b.x) ** 2 + (ky - b.y) ** 2;
      if (d < bestD) { bestD = d; best = { x: kx, y: ky }; }
    }
    return best || this.zonePoint(side, b.slot);
  },

  updateBalls(side, dt) {
    const s = this.state;
    for (const b of side.balls) {
      // 防区巡逻转向：加速度指向目标，速度恒定 -> 平滑转弯
      const tgt = this.acquireTarget(side, b);
      const dx = tgt.x - b.x, dy = tgt.y - b.y;
      const dl = Math.hypot(dx, dy) || 1;
      b.vx += (dx / dl) * CFG.STEER_ACCEL * dt;
      b.vy += (dy / dl) * CFG.STEER_ACCEL * dt;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      b.vx *= b.speed / sp;
      b.vy *= b.speed / sp;

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      else if (b.x > this.W - b.r) { b.x = this.W - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y < side.yMin + b.r) { b.y = side.yMin + b.r; b.vy = Math.abs(b.vy); }
      else if (b.y > side.yMax - b.r) { b.y = side.yMax - b.r; b.vy = -Math.abs(b.vy); }

      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        const cx = clamp(b.x, k.x, k.x + k.w);
        const cy = clamp(b.y, k.y, k.y + k.h);
        const ddx = b.x - cx, ddy = b.y - cy;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > b.r * b.r) continue;
        if ((b.immune[k.id] || 0) > s.time) continue;

        let nx, ny;
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2); nx = ddx / d; ny = ddy / d;
        } else {
          const dlf = b.x - k.x, drt = k.x + k.w - b.x, dtp = b.y - k.y, dbt = k.y + k.h - b.y;
          const m = Math.min(dlf, drt, dtp, dbt);
          nx = m === dlf ? -1 : m === drt ? 1 : 0;
          ny = m === dtp ? -1 : (m === dbt && nx === 0) ? 1 : 0;
          if (nx === 0 && ny === 0) ny = -1;
        }
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; }
        b.x = cx + nx * (b.r + 0.5);
        b.y = cy + ny * (b.r + 0.5);
        b.immune[k.id] = s.time + CFG.HIT_COOLDOWN;
        this.hitBrick(side, b, k);
        break;
      }

      // 弹幕发射
      b.fireT -= dt;
      if (b.fireT <= 0) {
        b.fireT = CFG.BULLET_INTERVAL(b.lvl);
        this.fireBullets(side, b);
      }

      b.tt += dt;
      if (b.tt > 0.02) {
        b.tt = 0;
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 7) b.trail.shift();
      }
    }
  },

  // ==================== 弹幕 ====================
  fireBullets(side, b) {
    if (side.bullets.length >= CFG.MAX_BULLETS) return;
    // 瞄准半场内离球最近的敌人（弹幕可跨路补刀）
    let best = null, bestD = Infinity;
    for (const k of side.bricks) {
      if (k.hp <= 0) continue;
      const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
      const d = (kx - b.x) ** 2 + (ky - b.y) ** 2;
      if (d < bestD) { bestD = d; best = { x: kx, y: ky }; }
    }
    if (!best) return;
    const baseA = Math.atan2(best.y - b.y, best.x - b.x);
    const n = CFG.BULLET_COUNT(b.lvl);
    const dmg = b.dmg * CFG.BULLET_DMG_PCT;
    const color = CFG.BALL_TYPES[b.type].color;
    for (let i = 0; i < n; i++) {
      const a = baseA + rand(-CFG.BULLET_SPREAD, CFG.BULLET_SPREAD);
      const sp = CFG.BULLET_SPEED * rand(0.85, 1.15);
      side.bullets.push({
        x: b.x, y: b.y,
        px: b.x, py: b.y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        dmg, color, r: 2.4, bounces: 0,
      });
    }
  },

  updateBullets(side, dt) {
    const s = this.state;
    const list = side.bullets;
    for (let i = list.length - 1; i >= 0; i--) {
      const bu = list[i];
      bu.px = bu.x; bu.py = bu.y;
      bu.x += bu.vx * dt;
      bu.y += bu.vy * dt;
      // 侧墙反弹（有限次），上下越界消散
      if (bu.x < bu.r || bu.x > this.W - bu.r) {
        if (bu.bounces < CFG.BULLET_BOUNCES) {
          bu.bounces++;
          bu.vx = -bu.vx;
          bu.x = clamp(bu.x, bu.r, this.W - bu.r);
        } else {
          list.splice(i, 1);
          continue;
        }
      }
      if (bu.y < side.yMin - 4 || bu.y > side.yMax + 4) {
        list.splice(i, 1);
        continue;
      }
      let hit = false;
      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        if (bu.x > k.x - bu.r && bu.x < k.x + k.w + bu.r && bu.y > k.y - bu.r && bu.y < k.y + k.h + bu.r) {
          // 弹幕伤害不冒数字（避免刷屏），只出火花
          this.damageBrick(side, k, bu.dmg, bu.color, null, true, true);
          s.parts.push({
            x: bu.x, y: bu.y,
            vx: rand(-60, 60), vy: rand(-60, 60),
            size: rand(1.5, 2.6), color: bu.color,
            t: 0, life: 0.22,
          });
          hit = true;
          break;
        }
      }
      if (hit) list.splice(i, 1);
    }
  },

  // ==================== 伤害结算 ====================
  hitBrick(side, ball, brick) {
    const s = this.state;
    const color = CFG.BALL_TYPES[ball.type].color;
    Sfx.hit();
    this.damageBrick(side, brick, ball.dmg, color, ball, false, false);

    const bx = brick.x + brick.w / 2, by = brick.y + brick.h / 2;
    switch (ball.type) {
      case 'fire': {
        const R = CFG.FIRE_RADIUS(ball.lvl);
        s.rings.push({ x: bx, y: by, r: 8, max: R, t: 0, life: 0.3, color });
        for (const k of [...side.bricks]) {
          if (k === brick || k.hp <= 0) continue;
          const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
          if ((kx - bx) ** 2 + (ky - by) ** 2 <= R * R) {
            this.damageBrick(side, k, ball.dmg * CFG.FIRE_SPLASH_PCT, color, ball, true, false);
          }
        }
        break;
      }
      case 'thunder': {
        const n = CFG.THUNDER_CHAINS(ball.lvl);
        const targets = side.bricks
          .filter((k) => k !== brick && k.hp > 0)
          .map((k) => {
            const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
            return { k, d2: (kx - bx) ** 2 + (ky - by) ** 2, kx, ky };
          })
          .filter((o) => o.d2 <= CFG.THUNDER_RANGE * CFG.THUNDER_RANGE)
          .sort((a, b2) => a.d2 - b2.d2)
          .slice(0, n);
        let px = bx, py = by;
        for (const o of targets) {
          s.bolts.push(this.makeBolt(px, py, o.kx, o.ky));
          this.damageBrick(side, o.k, ball.dmg * CFG.THUNDER_PCT, color, ball, true, false);
          px = o.kx; py = o.ky;
        }
        break;
      }
      case 'ice': {
        brick.slowUntil = s.time + CFG.ICE_DUR(ball.lvl);
        break;
      }
      case 'poison': {
        const dps = ball.dmg * CFG.POISON_PCT;
        if (brick.poison) {
          brick.poison.dps = Math.max(brick.poison.dps, dps);
          brick.poison.until = s.time + CFG.POISON_DUR;
        } else {
          brick.poison = { dps, until: s.time + CFG.POISON_DUR, acc: 0, t: 0 };
        }
        break;
      }
    }
  },

  makeBolt(x1, y1, x2, y2) {
    const pts = [{ x: x1, y: y1 }];
    const seg = 4;
    for (let i = 1; i < seg; i++) {
      const t = i / seg;
      pts.push({ x: x1 + (x2 - x1) * t + rand(-8, 8), y: y1 + (y2 - y1) * t + rand(-8, 8) });
    }
    pts.push({ x: x2, y: y2 });
    return { pts, t: 0, life: 0.16 };
  },

  damageBrick(side, k, dmg, color, ball, isSub, silent) {
    if (k.hp <= 0) return;
    k.hp -= dmg;
    k.flash = 1;
    if (!silent) {
      this.addText(
        k.x + k.w / 2 + rand(-8, 8), k.y + rand(-2, 4),
        '-' + Math.max(1, Math.round(dmg)), color, isSub ? 10 : 12.5
      );
    }
    if (k.hp <= 0) this.killBrick(side, k, ball);
  },

  killBrick(side, k, ball) {
    const s = this.state;
    this.removeBrick(side, k);
    side.kills++;
    const coin = CFG.KILL_COIN[k.tier] + (ball ? ball.gold : 0);
    side.coins += coin;
    this.addText(k.x + k.w / 2, k.y + k.h / 2 - 8, '+' + coin, '#ffd700', 11);

    // 连杀（爽感播报，仅玩家侧出大字）
    if (s.time - side.lastKillT <= CFG.COMBO_WINDOW) side.combo++;
    else side.combo = 1;
    side.lastKillT = s.time;
    if (!side.isAI && side.combo >= 3) {
      const milestone = [5, 8, 12, 16, 20].includes(side.combo);
      this.addText(
        k.x + k.w / 2, k.y - 12,
        `${side.combo} 连杀!`, '#ffd23c', milestone ? 20 : 13
      );
      if (milestone) {
        this.addText(this.W / 2, (side.yMin + side.yMax) / 2, `🔥 ${side.combo} 连杀 🔥`, '#ffb020', 24);
        s.shake = Math.max(s.shake, 5);
        Sfx.combo(side.combo);
      }
      this.hooks.combo && this.hooks.combo(side.combo);
    }

    side.meter++;
    if (side.meter >= CFG.METER_MAX) {
      side.meter = 0;
      this.launchAttack(side);
    }

    const colors = { normal: '#5b6f9e', elite: '#a06bff', boss: '#ff6242' };
    const n = k.tier === 'boss' ? 30 : 12;
    for (let i = 0; i < n; i++) {
      s.parts.push({
        x: k.x + rand(0, k.w), y: k.y + rand(0, k.h),
        vx: rand(-150, 150), vy: rand(-180, 60),
        size: rand(2, 5.5), color: Math.random() < 0.3 ? '#ffffff' : colors[k.tier],
        t: 0, life: rand(0.35, 0.65),
      });
    }
    if (k.tier === 'boss') { s.shake = Math.max(s.shake, 9); if (!side.isAI) vibe([40, 50, 60]); }
    Sfx.pop();
  },

  removeBrick(side, k) {
    const i = side.bricks.indexOf(k);
    if (i >= 0) side.bricks.splice(i, 1);
  },

  addText(x, y, txt, color, size) {
    const s = this.state;
    s.texts.push({ x, y, txt, color, size, t: 0, life: 0.65 });
    if (s.texts.length > 120) s.texts.splice(0, s.texts.length - 120);
  },

  updateComets(dt) {
    const s = this.state;
    for (const c of [...s.comets]) {
      c.t += dt;
      if (c.t >= c.life) {
        s.comets.splice(s.comets.indexOf(c), 1);
        this.spawnAttackUnits(c.target);
      }
    }
  },

  updateFx(dt) {
    const s = this.state;
    for (const t of s.texts) { t.t += dt; t.y -= 42 * dt; }
    s.texts = s.texts.filter((t) => t.t < t.life);
    for (const p of s.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; }
    s.parts = s.parts.filter((p) => p.t < p.life);
    if (s.parts.length > 400) s.parts.splice(0, s.parts.length - 400);
    for (const b of s.bolts) b.t += dt;
    s.bolts = s.bolts.filter((b) => b.t < b.life);
    for (const r of s.rings) r.t += dt;
    s.rings = s.rings.filter((r) => r.t < r.life);
  },

  // ==================== AI 对手 ====================
  updateAI(dt) {
    const s = this.state, e = s.e;
    e.aiTimer -= dt;
    if (e.aiTimer > 0) return;
    // 前两波 AI 手速放慢，给新手喘息
    e.aiTimer = rand(CFG.AI.thinkMin, CFG.AI.thinkMax) * (s.wave <= 2 ? 1.5 : 1);
    this.aiThink(e);
  },

  aiThink(e) {
    const g = e.grid;

    // 1. 优先合成（挑等级最高的合，滚雪球）
    const pairs = [];
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        if (this.canMerge(g[i], g[j])) {
          pairs.push({ i, j, score: g[i].kind === 'ball' ? g[i].lvl * 10 : g[i].tier * 5 });
        }
      }
    }
    if (pairs.length && Math.random() < CFG.AI.mergeSkill) {
      pairs.sort((a, b) => b.score - a.score);
      const { i, j } = pairs[0];
      const wasBall = g[i].kind === 'ball';
      this.moveOrMerge(e, i, j);
      const merged = g[j];
      if (wasBall && merged && merged.lvl >= 4) {
        this.hooks.aiEvent && this.hooks.aiEvent(`😈 对手合成了 ${merged.lvl} 级强球！`);
      }
      return;
    }

    // 2. 逛商店：给可负担的卡打分，够好就买
    const hasEmpty = this.firstEmpty(e) >= 0;
    if (hasEmpty) {
      let bestI = -1, bestScore = 1.9;   // 低于该分不买
      e.shop.forEach((card, i) => {
        if (!card || card.price > e.coins) return;
        let score = { N: 1, R: 2, SR: 3, SSR: 4 }[card.rarKey];
        if (card.item.kind === 'ball') {
          if (g.some((c) => c && c.kind === 'ball' && c.type === card.item.type && c.lvl === card.item.lvl)) score += 3;
          else if (g.some((c) => c && c.kind === 'ball' && c.type === card.item.type)) score += 1;
        } else {
          if (g.some((c) => c && c.kind === 'ball')) score += 1.5;
        }
        if (score > bestScore) { bestScore = score; bestI = i; }
      });
      if (bestI >= 0) {
        const res = this.buyFromShop(e, bestI, (item) => this.aiBestSlot(e, item));
        if (res && !res.err && res.rarKey === 'SSR') {
          this.hooks.aiEvent && this.hooks.aiEvent('😱 对手买下了传说卡！');
        }
        return;
      }
      // 商店没好货且手头宽裕 -> 刷新
      const cheapest = Math.min(...Object.values(CFG.PRICES));
      if (e.coins >= CFG.REROLL_COST + cheapest + 4 && e.shop.some((c) => c)) {
        this.reroll(e);
        return;
      }
      // 全空了也刷（白送的卡位不浪费）
      if (e.coins >= CFG.REROLL_COST + cheapest && e.shop.every((c) => !c)) {
        this.reroll(e);
        return;
      }
    } else if (!pairs.length && e.coins >= 12) {
      // 背包满且无可合成 -> 卖掉最不值钱的腾位置
      let worst = -1, worstV = 1e9;
      g.forEach((cell, i) => {
        const v = this.value(cell);
        if (cell && v < worstV) { worst = i; worstV = v; }
      });
      if (worst >= 0) { this.sell(e, worst); return; }
    }

    // 3. 换防：把一颗球调到火力最重的路
    if (Math.random() < CFG.AI.relocateProb) this.aiRelocate(e);
  },

  aiRelocate(e) {
    if (!e.bricks.length) return;
    const laneW = this.laneW();
    const hpByLane = Array(CFG.GRID_COLS).fill(0);
    for (const k of e.bricks) {
      const lane = clamp(Math.floor((k.x + k.w / 2) / laneW), 0, CFG.GRID_COLS - 1);
      hpByLane[lane] += k.hp;
    }
    let hot = 0;
    for (let i = 1; i < hpByLane.length; i++) if (hpByLane[i] > hpByLane[hot]) hot = i;
    if (hpByLane[hot] <= 0) return;
    // 找一颗不在热点路的球 + 热点路的空格
    const g = e.grid;
    let ballIdx = -1, ballLvl = -1;
    g.forEach((c, i) => {
      if (c && c.kind === 'ball' && i % CFG.GRID_COLS !== hot && c.lvl > ballLvl) { ballIdx = i; ballLvl = c.lvl; }
    });
    if (ballIdx < 0) return;
    for (let row = 0; row < CFG.GRID_ROWS; row++) {
      const slot = row * CFG.GRID_COLS + hot;
      if (!g[slot]) { this.moveOrMerge(e, ballIdx, slot); return; }
    }
  },

  // AI 摆位启发式：球贴同色球，符文贴球；轻微偏向敌人多的路
  aiBestSlot(e, item) {
    const g = e.grid;
    const laneW = this.laneW();
    const hpByLane = Array(CFG.GRID_COLS).fill(0);
    for (const k of e.bricks) {
      const lane = clamp(Math.floor((k.x + k.w / 2) / laneW), 0, CFG.GRID_COLS - 1);
      hpByLane[lane] += k.hp;
    }
    let hot = 0;
    for (let i = 1; i < hpByLane.length; i++) if (hpByLane[i] > hpByLane[hot]) hot = i;

    let best = -1, bestScore = -1;
    for (let i = 0; i < g.length; i++) {
      if (g[i]) continue;
      let score = Math.random() * 0.5;
      if (item.kind === 'ball' && i % CFG.GRID_COLS === hot) score += 0.8;
      for (const j of neighborsOf(i)) {
        const n = g[j];
        if (!n) continue;
        if (item.kind === 'ball') {
          if (n.kind === 'ball' && n.type === item.type) score += 2;
          if (n.kind === 'item' && (n.type === 'atk' || n.type === 'spd')) score += 1.2;
        } else {
          if (n.kind === 'ball') score += 1.5;
        }
      }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  },

  // ==================== 结算 ====================
  endMatch(loserSide) {
    const s = this.state;
    s.phase = 'over';
    s.result = loserSide.key === 'p' ? 'lose' : 'win';
    s.speed = 1;
    if (s.wave > s.best) {
      s.best = s.wave;
      try { localStorage.setItem('tnb_best', String(s.best)); } catch (e) {}
    }
    if (s.result === 'win') { Sfx.win(); vibe([60, 40, 60, 40, 120]); }
    else { Sfx.over(); vibe(200); }
    this.hooks.gameover && this.hooks.gameover(s.result);
  },
};

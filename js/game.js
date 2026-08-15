// ============================================================
//  核心玩法逻辑（段位对战版）
//  4 球位上限 · 同级同元素升级 / 异元素融合 · 板子接球蓄能 · 镜像商店
// ============================================================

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

const BASE_ELEMENTS = ['fire', 'thunder', 'ice', 'poison'];

function makeSide(key) {
  return {
    key,
    isAI: key === 'e',
    sign: key === 'p' ? 1 : -1,      // +1 = 己方在下半场
    slots: Array(CFG.SLOTS).fill(null),
    balls: [],
    bricks: [],
    shots: [],
    shotT: 0.15,
    shop: [],
    mirrored: true,                   // 本轮商店是否仍与对手同牌
    upgrades: { wide: 0, magnet: 0, charger: 0, alchemy: 0 },
    paddle: { x: 0, tx: 0, w: CFG.PADDLE_W, flash: 0 },
    castleHp: CFG.CASTLE_HP,
    coins: CFG.START_COINS,
    kills: 0, catches: 0, perfects: 0,
    meter: 0,
    combo: 0,
    comboPulse: 0,
    lastKillT: -99,
    aiTimer: 1,
    yMin: 0, yMax: 0, dangerY: 0, paddleY: 0,
  };
}

const Game = {
  state: null,
  W: 390,
  H: 560,
  keys: { left: false, right: false },
  hooks: {},

  // ==================== 段位 ====================
  loadRank() {
    try { return clamp(+(localStorage.getItem('tnb_rank') || 0), 0, CFG.RANKS.length * CFG.STARS_PER_RANK - 1); }
    catch (e) { return 0; }
  },
  saveRank(p) { try { localStorage.setItem('tnb_rank', String(p)); } catch (e) {} },
  rankInfo(points) {
    const per = CFG.STARS_PER_RANK;
    const idx = clamp(Math.floor(points / per), 0, CFG.RANKS.length - 1);
    return { idx, star: (points % per) + 1, ...CFG.RANKS[idx] };
  },
  aiSkill() { return CFG.aiByRank(this.rankInfo(this.state.rankPoints).idx); },

  reset() {
    let best = 0;
    try { best = +(localStorage.getItem('tnb_best') || 0); } catch (e) {}
    this.state = {
      phase: 'menu',
      result: null,
      wave: 0,
      countdownT: 0,
      spawnLeft: 0, spawnTimer: 0, spawnInterval: 0,
      inGap: false, gapT: 0,
      p: makeSide('p'),
      e: makeSide('e'),
      texts: [], parts: [], bolts: [], rings: [], comets: [], zones: [],
      speed: 1,
      shake: 0,
      time: 0,
      best,
      rankPoints: this.loadRank(),
      rankDelta: 0,
    };
    this.layout();
    for (const side of this.sides()) {
      side.paddle.x = side.paddle.tx = this.W / 2;
    }
  },

  sides() { return [this.state.p, this.state.e]; },
  other(side) { return side.key === 'p' ? this.state.e : this.state.p; },
  midY() { return this.H / 2; },

  layout() {
    const s = this.state;
    if (!s) return;
    const mid = this.midY();
    const p = s.p, e = s.e;
    p.yMin = mid + CFG.RIFT_PAD; p.yMax = this.H;
    p.dangerY = this.H - CFG.DANGER_PAD;
    p.paddleY = this.H - CFG.PADDLE_OFF;
    e.yMin = 0; e.yMax = mid - CFG.RIFT_PAD;
    e.dangerY = CFG.DANGER_PAD;
    e.paddleY = CFG.PADDLE_OFF;
  },

  resize(W, H) {
    const s = this.state;
    if (s && this.W && this.H && W > 0 && H > 0) {
      const rx = W / this.W, ry = H / this.H;
      for (const side of this.sides()) {
        for (const b of side.balls) { b.x *= rx; b.y *= ry; }
        for (const k of side.bricks) { k.x *= rx; k.y *= ry; k.w *= rx; }
        for (const sh of side.shots) { sh.x *= rx; sh.y *= ry; }
        side.paddle.x *= rx; side.paddle.tx *= rx;
      }
      for (const z of s.zones) { z.x *= rx; z.y *= ry; }
    }
    if (W > 0) this.W = W;
    if (H > 0) this.H = H;
    this.layout();
  },

  brickW() { return (this.W - 2 * CFG.BRICK_MARGIN - (CFG.BRICK_COLS - 1) * CFG.BRICK_GAP) / CFG.BRICK_COLS; },
  paddleW(side) { return CFG.PADDLE_W * (1 + side.upgrades.wide * CFG.UP_WIDE_PCT); },
  magnetPx(side) { return side.upgrades.magnet * CFG.UP_MAGNET_PX; },

  // ==================== 对局流程 ====================
  startMatch() {
    const s = this.state;
    if (s.phase !== 'menu') return false;
    s.phase = 'countdown';
    s.countdownT = CFG.COUNTDOWN;
    this.rollSharedShop();
    return true;
  },

  beginWave(w) {
    const s = this.state;
    s.wave = w;
    s.spawnLeft = CFG.rowsInWave(w);
    s.spawnTimer = 0.4;
    s.spawnInterval = CFG.rowInterval(w);
    s.inGap = false;
    const stipend = CFG.waveStipend(w);
    let pInterest = 0;
    for (const side of this.sides()) {
      const interest = Math.min(CFG.INTEREST_CAP, Math.floor(side.coins / CFG.INTEREST_PER));
      if (!side.isAI) pInterest = interest;
      side.coins += stipend + interest;
    }
    this.rollSharedShop();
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

  // ==================== 镜像商店 ====================
  rollCard() {
    const w = Math.max(1, this.state.wave);
    const r = pickWeighted(CFG.rarityWeights(w));
    if (Math.random() * 100 < CFG.BALL_CARD_PCT) {
      return { kind: 'ball', rar: r.key, type: pick(BASE_ELEMENTS), lvl: r.lvl, price: CFG.BALL_PRICES[r.lvl] };
    }
    const big = r.key === 'SR' || r.key === 'SSR';
    return {
      kind: 'up', rar: big ? 'SR' : 'R',
      type: pick(Object.keys(CFG.PADDLE_UPGRADES)),
      add: big ? 2 : 1, price: big ? 15 : 7,
    };
  },

  // 双方拿到完全相同的牌 —— 牌运对等，胜负只看选择与操作
  rollSharedShop() {
    const cards = Array.from({ length: CFG.SHOP_SIZE }, () => this.rollCard());
    for (const side of this.sides()) {
      side.shop = cards.map((c) => ({ ...c }));
      side.mirrored = true;
    }
  },

  reroll(side) {
    const s = this.state;
    if (s.phase === 'over' || s.phase === 'menu') return null;
    if (side.coins < CFG.REROLL_COST) return { err: '金币不够刷新' };
    side.coins -= CFG.REROLL_COST;
    side.shop = Array.from({ length: CFG.SHOP_SIZE }, () => this.rollCard());
    side.mirrored = false;
    return { ok: true };
  },

  firstEmpty(side) { return side.slots.findIndex((c) => !c); },

  cardAsBall(card) {
    if (!card || card.kind !== 'ball') return null;
    return { type: card.type, lvl: card.lvl };
  },

  // 这张商店卡能合进哪些已有球（满槽时的出路）
  shopMergeTargets(side, card) {
    const fake = this.cardAsBall(card);
    if (!fake) return [];
    const out = [];
    side.slots.forEach((c, i) => {
      const m = this.mergeKind(fake, c);
      if (m) out.push({ slot: i, act: m.kind, type: m.type });
    });
    return out;
  },

  applyCardToSlot(side, card, slot) {
    const cell = side.slots[slot];
    if (!cell) {
      side.slots[slot] = { type: card.type, lvl: card.lvl };
      return { act: 'place', slot, type: card.type, lvl: card.lvl };
    }
    const m = this.mergeKind(this.cardAsBall(card), cell);
    if (!m) return null;
    if (m.kind === 'level') {
      cell.lvl++;
      return { act: 'level', slot, type: cell.type, lvl: cell.lvl };
    }
    side.slots[slot] = { type: m.type, lvl: card.lvl };
    return { act: 'fuse', slot, type: m.type, lvl: card.lvl };
  },

  buy(side, i, slot) {
    const s = this.state;
    if (s.phase === 'over' || s.phase === 'menu') return null;
    const card = side.shop[i];
    if (!card) return null;

    if (card.kind === 'up') {
      const cur = side.upgrades[card.type];
      if (cur >= CFG.UP_MAX_TIER) return { err: '该强化已满级' };
      if (side.coins < card.price) return { err: '金币不足' };
      side.coins -= card.price;
      side.upgrades[card.type] = Math.min(CFG.UP_MAX_TIER, cur + card.add);
      side.shop[i] = null;
      return { kind: 'up', type: card.type, tier: side.upgrades[card.type] };
    }

    if (side.coins < card.price) return { err: '金币不足' };

    let dest = slot;
    if (dest == null) {
      dest = this.firstEmpty(side);
      if (dest < 0) {
        const targets = this.shopMergeTargets(side, card);
        if (targets.length === 1) dest = targets[0].slot;
        else if (targets.length > 1) return { kind: 'ball', needPick: true, shopI: i, targets };
        else return { err: '球位已满。把商店卡点到能合成的球上，或先把已有球拖到一起腾位' };
      }
    } else {
      const cell = side.slots[dest];
      if (cell && !this.mergeKind(this.cardAsBall(card), cell)) {
        return { err: '这格不能合成这张卡' };
      }
    }

    side.coins -= card.price;
    const applied = this.applyCardToSlot(side, card, dest);
    side.shop[i] = null;
    this.syncBalls(side);
    return { kind: 'ball', rar: card.rar, ...applied };
  },

  // ==================== 升级 / 融合 ====================
  // 规则：两球等级必须相同。同元素 -> 升级；不同元素(均为基础) -> 融合出新球
  mergeKind(a, b) {
    if (!a || !b) return null;
    if (a.lvl !== b.lvl || a.lvl >= CFG.MAX_LEVEL) return null;
    if (a.type === b.type) return { kind: 'level' };
    const ta = CFG.BALL_TYPES[a.type].tier, tb = CFG.BALL_TYPES[b.type].tier;
    if (ta !== 1 || tb !== 1) return null;         // 融合球之间不再融合
    const f = CFG.fusionOf(a.type, b.type);
    return f ? { kind: 'fuse', type: f } : null;
  },

  moveOrMerge(side, from, to) {
    const g = side.slots;
    if (from === to || from < 0 || to < 0) return null;
    const A = g[from], B = g[to];
    if (!A) return null;
    let res = null;
    if (!B) {
      g[to] = A; g[from] = null; res = { act: 'move' };
    } else {
      const m = this.mergeKind(A, B);
      if (m && m.kind === 'level') {
        g[to] = { type: B.type, lvl: B.lvl + 1 };
        g[from] = null;
        res = { act: 'level', type: B.type, lvl: B.lvl + 1 };
      } else if (m && m.kind === 'fuse') {
        g[to] = { type: m.type, lvl: A.lvl };
        g[from] = null;
        res = { act: 'fuse', type: m.type, lvl: A.lvl };
      } else {
        g[from] = B; g[to] = A; res = { act: 'swap' };
      }
    }
    this.syncBalls(side);
    return res;
  },

  value(cell) {
    if (!cell) return 0;
    return CFG.ballValue(cell.lvl, CFG.BALL_TYPES[cell.type].tier);
  },

  sell(side, idx) {
    const cell = side.slots[idx];
    if (!cell) return 0;
    const v = this.value(cell);
    side.coins += v;
    side.slots[idx] = null;
    this.syncBalls(side);
    return v;
  },

  ballStats(cell) {
    const t = CFG.BALL_TYPES[cell.type];
    return {
      dmg: t.baseDmg * Math.pow(CFG.LEVEL_MUL, cell.lvl - 1),
      r: CFG.BALL_R + CFG.BALL_R_PER_LVL * (cell.lvl - 1) + (t.tier === 2 ? CFG.BALL_R_FUSION : 0),
    };
  },

  // 背包 -> 战场实体同步（蓄能层数随球保留）
  syncBalls(side) {
    const pool = [...side.balls];
    const next = [];
    const plan = [];
    side.slots.forEach((cell, i) => {
      if (!cell) return;
      let k = pool.findIndex((b) => b.slot === i && b.type === cell.type);
      if (k < 0) k = pool.findIndex((b) => b.type === cell.type);
      plan.push({ i, cell, ball: k >= 0 ? pool.splice(k, 1)[0] : null });
    });
    // 融合/升级时继承被消耗球的蓄能（取较高者），不让操作收益白费
    const orphanCharge = pool.reduce((m, b) => Math.max(m, b.charge || 0), 0);
    for (const pl of plan) {
      const { i, cell } = pl;
      const st = this.ballStats(cell);
      let b = pl.ball;
      if (!b) {
        b = {
          id: uid(), x: side.paddle.x, y: side.paddleY - side.sign * 24,
          trail: [], immune: {}, tt: 0,
          charge: orphanCharge, padCd: 0, aiRolled: false, aiCatch: true, boost: 0,
        };
        const a = rand(-0.5, 0.5);
        b.vx = Math.sin(a);
        b.vy = -side.sign * Math.cos(a);
      } else if (orphanCharge > (b.charge || 0)) {
        b.charge = orphanCharge;
      }
      b.slot = i;
      b.type = cell.type;
      b.lvl = cell.lvl;
      b.tier = CFG.BALL_TYPES[cell.type].tier;
      b.baseDmg = st.dmg;
      b.r = st.r;
      b.speed = CFG.BALL_SPEED;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      b.vx = (b.vx / sp) * b.speed;
      b.vy = (b.vy / sp) * b.speed;
      next.push(b);
    }
    side.balls = next;
  },

  ballDmg(b) { return b.baseDmg * (1 + b.charge * CFG.CHARGE_DMG_PER); },

  // ==================== 敌军 ====================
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

  addBrick(side, col, tier, hp, w, h) {
    const bw = this.brickW();
    const x = CFG.BRICK_MARGIN + col * (bw + CFG.BRICK_GAP);
    const y = side.key === 'p' ? side.yMin : side.yMax - h;
    side.bricks.push({
      id: uid(), x, y, w, h,
      hp, maxHp: hp, tier,
      slowUntil: 0, stunUntil: 0, vuln: null, poison: null, flash: 0, spawnT: 0,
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
    s.comets.push({
      x0: this.W / 2, y0: fromSide.key === 'p' ? this.H - 26 : 26,
      x1: rand(this.W * 0.2, this.W * 0.8), y1: this.midY(),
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
      for (const c of shuffle([...Array(CFG.BRICK_COLS).keys()]).slice(0, 2)) {
        this.addBrick(side, c, 'normal', Math.max(1, Math.round(CFG.brickHp(w))), bw, CFG.BRICK_H);
      }
    }
    s.shake = Math.max(s.shake, 3);
  },

  // ==================== 主更新 ====================
  update(dt) {
    const s = this.state;
    if (!s) return;
    s.time += dt;
    s.shake = Math.max(0, s.shake - dt * 26);
    s.p.comboPulse = Math.max(0, s.p.comboPulse - dt * 4);
    s.e.comboPulse = Math.max(0, s.e.comboPulse - dt * 4);
    this.updateFx(dt);

    if (s.phase === 'over') return;

    this.updatePlayerPaddle(dt);
    this.updateAIPaddle(dt);
    this.updatePaddleShots(s.p, dt);
    this.updatePaddleShots(s.e, dt);
    this.updateBalls(s.p, dt);
    this.updateBalls(s.e, dt);
    this.updateZones(dt);

    if (s.phase === 'countdown') {
      s.countdownT -= dt;
      if (s.countdownT <= 0) { s.phase = 'battle'; this.beginWave(1); }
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
    if (s.phase !== 'battle') return;
    this.updateBricks(s.e, dt);
    if (s.phase !== 'battle') return;

    this.updateComets(dt);
    this.updateAI(dt);
  },

  // ==================== 板子 ====================
  setPaddleX(x) {
    const s = this.state;
    if (!s) return;
    const p = s.p;
    const hw = this.paddleW(p) / 2;
    p.paddle.tx = clamp(x, hw, this.W - hw);
    p.paddle.x = p.paddle.tx;
  },

  updatePlayerPaddle(dt) {
    const p = this.state.p;
    const hw = this.paddleW(p) / 2;
    let dir = 0;
    if (this.keys.left) dir -= 1;
    if (this.keys.right) dir += 1;
    if (dir !== 0) p.paddle.tx = clamp(p.paddle.tx + dir * CFG.PADDLE_SPEED * dt, hw, this.W - hw);
    p.paddle.tx = clamp(p.paddle.tx, hw, this.W - hw);
    p.paddle.x += (p.paddle.tx - p.paddle.x) * Math.min(1, dt * 22);
    p.paddle.flash = Math.max(0, p.paddle.flash - dt * 4);
  },

  // AI 板子：按段位决定接球率，先为每颗来球掷骰，再决定是否真的去接
  updateAIPaddle(dt) {
    const e = this.state.e;
    const skill = this.aiSkill();
    const hw = this.paddleW(e) / 2;
    let target = null, bestT = Infinity;

    for (const b of e.balls) {
      const toward = b.vy * e.sign < 0;   // AI 在上半场，vy<0 表示朝它飞
      if (!toward) { b.aiRolled = false; continue; }
      if (!b.aiRolled) { b.aiRolled = true; b.aiCatch = Math.random() < skill.catch; }
      const dist = Math.abs(b.y - e.paddleY);
      const t = dist / (Math.abs(b.vy) || 1);
      if (t < bestT) { bestT = t; target = b; }
    }

    if (target) {
      let px = target.x + target.vx * bestT;
      if (px < 0) px = -px;
      else if (px > this.W) px = 2 * this.W - px;
      if (!target.aiCatch) px += (target.x < this.W / 2 ? 1 : -1) * (hw * 2 + 30);
      e.paddle.tx = clamp(px, hw, this.W - hw);
    } else if (e.bricks.length) {
      let best = e.bricks[0];
      for (const k of e.bricks) if (k.hp > best.hp) best = k;
      e.paddle.tx = clamp(best.x + best.w / 2, hw, this.W - hw);
    }
    const step = skill.paddleSpeed * dt;
    const d = e.paddle.tx - e.paddle.x;
    e.paddle.x += clamp(d, -step, step);
    e.paddle.x = clamp(e.paddle.x, hw, this.W - hw);
    e.paddle.flash = Math.max(0, e.paddle.flash - dt * 4);
  },

  updatePaddleShots(side, dt) {
    const s = this.state;
    if (s.phase !== 'countdown' && s.phase !== 'battle') return;
    side.shotT -= dt;
    if (side.shotT <= 0) {
      side.shotT = CFG.PADDLE_SHOT_INTERVAL;
      if (side.shots.length < CFG.PADDLE_SHOT_MAX) {
        side.shots.push({
          x: side.paddle.x + rand(-6, 6),
          y: side.paddleY - side.sign * (CFG.PADDLE_H / 2 + 5),
          vy: -side.sign * CFG.PADDLE_SHOT_SPEED,
          r: CFG.PADDLE_SHOT_R,
        });
      }
    }
    const list = side.shots;
    for (let i = list.length - 1; i >= 0; i--) {
      const sh = list[i];
      sh.y += sh.vy * dt;
      const gone = side.sign > 0 ? (sh.y < side.yMin - 6) : (sh.y > side.yMax + 6);
      if (gone) { list.splice(i, 1); continue; }
      let hit = false;
      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        if (sh.x > k.x - sh.r && sh.x < k.x + k.w + sh.r && sh.y > k.y - sh.r && sh.y < k.y + k.h + sh.r) {
          this.damageBrick(side, k, CFG.PADDLE_SHOT_DMG, '#c5d0e8', null, true, true);
          s.parts.push({
            x: sh.x, y: sh.y, vx: rand(-40, 40), vy: rand(-40, 40),
            size: rand(1.2, 2.2), color: '#d8e2ff', t: 0, life: 0.16,
          });
          hit = true;
          break;
        }
      }
      if (hit) list.splice(i, 1);
    }
  },

  tryPaddle(side, b) {
    if (b.padCd > 0) return false;
    const plane = side.paddleY - side.sign * (CFG.PADDLE_H / 2);
    const outward = b.vy * side.sign > 0;         // 正朝己方外侧飞
    if (!outward) return false;
    const reached = side.sign > 0 ? (b.y + b.r >= plane) : (b.y - b.r <= plane);
    if (!reached) return false;

    const hw = this.paddleW(side) / 2 + this.magnetPx(side);
    const off = (b.x - side.paddle.x) / hw;
    if (Math.abs(off) > 1) return false;          // 漏接 —— 交给外墙反弹，零惩罚

    const a = clamp(off, -1, 1) * CFG.PADDLE_MAX_ANGLE;
    const perfect = Math.abs(off) <= CFG.PERFECT_ZONE;
    b.vx = Math.sin(a) * b.speed;
    b.vy = -side.sign * Math.cos(a) * b.speed;
    b.y = plane - side.sign * (b.r + 1);
    b.padCd = 0.12;
    b.boost = perfect ? 0.35 : 0;

    const gain = (perfect ? CFG.CHARGE_PERFECT : CFG.CHARGE_NORMAL) + side.upgrades.charger;
    const before = b.charge;
    b.charge = Math.min(CFG.CHARGE_MAX, b.charge + gain);
    side.catches++;
    if (perfect) side.perfects++;
    side.paddle.flash = 1;

    if (side.upgrades.alchemy > 0) side.coins += side.upgrades.alchemy;

    const color = CFG.BALL_TYPES[b.type].color;
    const s = this.state;
    for (let i = 0; i < (perfect ? 10 : 5); i++) {
      s.parts.push({
        x: b.x, y: side.paddleY, vx: rand(-90, 90), vy: -side.sign * rand(30, 150),
        size: rand(1.5, 3.5), color: perfect ? '#ffffff' : color, t: 0, life: rand(0.2, 0.4),
      });
    }
    if (!side.isAI) {
      if (b.charge > before) {
        this.addText(b.x, side.paddleY - 18, perfect ? `完美 +${gain}⚡` : `+${gain}⚡`,
          perfect ? '#ffd23c' : '#9fe8ff', perfect ? 14 : 11);
      }
      if (perfect) { Sfx.perfect(); vibe(18); } else Sfx.katch();
      if (b.charge === CFG.CHARGE_MAX && before < CFG.CHARGE_MAX) {
        this.addText(this.W / 2, side.paddleY - 46, '⚡ 蓄能全满 ⚡', '#ffd23c', 19);
        s.shake = Math.max(s.shake, 4);
      }
    }
    return true;
  },

  // ==================== 弹球 ====================
  updateBalls(side, dt) {
    const s = this.state;
    for (const b of side.balls) {
      if (b.padCd > 0) b.padCd -= dt;
      if (b.boost > 0) b.boost = Math.max(0, b.boost - dt);
      const spd = b.speed * (b.boost > 0 ? CFG.PERFECT_BOOST : 1);
      const cur = Math.hypot(b.vx, b.vy) || 1;
      b.vx = (b.vx / cur) * spd;
      b.vy = (b.vy / cur) * spd;

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      else if (b.x > this.W - b.r) { b.x = this.W - b.r; b.vx = -Math.abs(b.vx); }

      // 中线一侧：硬墙
      if (side.sign > 0) {
        if (b.y < side.yMin + b.r) { b.y = side.yMin + b.r; b.vy = Math.abs(b.vy); }
      } else {
        if (b.y > side.yMax - b.r) { b.y = side.yMax - b.r; b.vy = -Math.abs(b.vy); }
      }

      this.tryPaddle(side, b);

      // 外墙：漏接也照常弹回，不惩罚
      if (side.sign > 0) {
        if (b.y > side.yMax - b.r) { b.y = side.yMax - b.r; b.vy = -Math.abs(b.vy); }
      } else {
        if (b.y < side.yMin + b.r) { b.y = side.yMin + b.r; b.vy = Math.abs(b.vy); }
      }

      // 防横向锁死
      const minVy = spd * CFG.MIN_VY_RATIO;
      if (Math.abs(b.vy) < minVy) {
        b.vy = (b.vy >= 0 ? 1 : -1) * minVy;
        const nv = Math.hypot(b.vx, b.vy) || 1;
        b.vx = (b.vx / nv) * spd; b.vy = (b.vy / nv) * spd;
      }

      const pierce = b.type === 'corrode';
      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        const cx = clamp(b.x, k.x, k.x + k.w);
        const cy = clamp(b.y, k.y, k.y + k.h);
        const ddx = b.x - cx, ddy = b.y - cy;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > b.r * b.r) continue;
        if ((b.immune[k.id] || 0) > s.time) continue;
        b.immune[k.id] = s.time + CFG.HIT_COOLDOWN;

        if (!pierce) {
          let nx, ny;
          if (d2 > 0.0001) {
            const d = Math.sqrt(d2); nx = ddx / d; ny = ddy / d;
          } else {
            const dl = b.x - k.x, dr = k.x + k.w - b.x, dt2 = b.y - k.y, db = k.y + k.h - b.y;
            const m = Math.min(dl, dr, dt2, db);
            nx = m === dl ? -1 : m === dr ? 1 : 0;
            ny = m === dt2 ? -1 : (m === db && nx === 0) ? 1 : 0;
            if (nx === 0 && ny === 0) ny = -1;
          }
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; }
          b.x = cx + nx * (b.r + 0.5);
          b.y = cy + ny * (b.r + 0.5);
        }
        this.hitBrick(side, b, k);
        if (!pierce) break;
      }

      b.tt += dt;
      if (b.tt > 0.02) {
        b.tt = 0;
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 8) b.trail.shift();
      }
    }
  },

  // ==================== 命中效果 ====================
  hitBrick(side, ball, brick) {
    const s = this.state;
    const color = CFG.BALL_TYPES[ball.type].color;
    const dmg = this.ballDmg(ball);
    Sfx.hit();
    this.damageBrick(side, brick, dmg, color, ball, false, false);

    const bx = brick.x + brick.w / 2, by = brick.y + brick.h / 2;
    const splash = (radius, pct, extra) => {
      s.rings.push({ x: bx, y: by, r: 8, max: radius, t: 0, life: 0.32, color });
      for (const k of [...side.bricks]) {
        if (k === brick || k.hp <= 0) continue;
        const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
        if ((kx - bx) ** 2 + (ky - by) ** 2 <= radius * radius) {
          this.damageBrick(side, k, dmg * pct, color, ball, true, false);
          if (extra) extra(k);
        }
      }
    };
    const chain = (n, pct, range) => {
      const targets = side.bricks
        .filter((k) => k !== brick && k.hp > 0)
        .map((k) => {
          const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
          return { k, d2: (kx - bx) ** 2 + (ky - by) ** 2, kx, ky };
        })
        .filter((o) => o.d2 <= range * range)
        .sort((a, b2) => a.d2 - b2.d2)
        .slice(0, n);
      let px = bx, py = by;
      for (const o of targets) {
        s.bolts.push(this.makeBolt(px, py, o.kx, o.ky));
        this.damageBrick(side, o.k, dmg * pct, color, ball, true, false);
        px = o.kx; py = o.ky;
      }
      return targets;
    };
    const applyPoison = (k, pct, dur, maxStacks) => {
      const dps = dmg * pct;
      if (k.poison) {
        k.poison.stacks = Math.min(maxStacks, k.poison.stacks + 1);
        k.poison.dps = Math.max(k.poison.dps, dps);
        k.poison.until = s.time + dur;
      } else {
        k.poison = { dps, until: s.time + dur, acc: 0, t: 0, stacks: 1 };
      }
    };

    switch (ball.type) {
      case 'fire':
        splash(CFG.FIRE_RADIUS(ball.lvl), CFG.FIRE_SPLASH_PCT);
        break;
      case 'thunder':
        chain(CFG.THUNDER_CHAINS(ball.lvl), CFG.THUNDER_PCT, CFG.THUNDER_RANGE);
        break;
      case 'ice':
        brick.slowUntil = s.time + CFG.ICE_DUR(ball.lvl);
        break;
      case 'poison':
        applyPoison(brick, CFG.POISON_PCT, CFG.POISON_DUR, 1);
        break;

      case 'plasma':
        splash(CFG.PLASMA_RADIUS(ball.lvl), CFG.PLASMA_PCT);
        chain(CFG.PLASMA_CHAINS(ball.lvl), CFG.THUNDER_PCT, CFG.THUNDER_RANGE);
        s.shake = Math.max(s.shake, 4);
        break;
      case 'steam':
        splash(CFG.STEAM_RADIUS(ball.lvl), CFG.STEAM_PCT, (k) => {
          k.slowUntil = Math.max(k.slowUntil, s.time + CFG.STEAM_SLOW_DUR);
        });
        brick.slowUntil = s.time + CFG.STEAM_SLOW_DUR;
        break;
      case 'lava':
        s.zones.push({
          side: side.key, x: bx, y: by, r: CFG.LAVA_RADIUS(ball.lvl),
          dps: dmg * CFG.LAVA_DPS_PCT, until: s.time + CFG.LAVA_DUR, t: 0, tick: 0,
        });
        if (s.zones.length > 14) s.zones.shift();
        break;
      case 'frost': {
        brick.stunUntil = s.time + CFG.FROST_STUN(ball.lvl);
        brick.slowUntil = Math.max(brick.slowUntil, s.time + CFG.ICE_DUR(ball.lvl));
        const hitList = chain(CFG.FROST_CHAINS, CFG.FROST_PCT, CFG.THUNDER_RANGE);
        for (const o of hitList) o.k.stunUntil = s.time + CFG.FROST_STUN(ball.lvl) * 0.6;
        this.addText(bx, by - 10, '定身!', '#7ecbff', 11);
        break;
      }
      case 'corrode':
        brick.vuln = { mul: 1 + CFG.CORRODE_VULN, until: s.time + CFG.CORRODE_DUR };
        applyPoison(brick, CFG.POISON_PCT * 0.6, CFG.POISON_DUR, 1);
        break;
      case 'venom':
        applyPoison(brick, CFG.VENOM_PCT, CFG.VENOM_DUR, CFG.VENOM_STACK_MAX);
        brick.slowUntil = Math.max(brick.slowUntil, s.time + CFG.VENOM_SLOW_DUR);
        break;
    }
  },

  makeBolt(x1, y1, x2, y2) {
    const pts = [{ x: x1, y: y1 }];
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      pts.push({ x: x1 + (x2 - x1) * t + rand(-8, 8), y: y1 + (y2 - y1) * t + rand(-8, 8) });
    }
    pts.push({ x: x2, y: y2 });
    return { pts, t: 0, life: 0.16 };
  },

  damageBrick(side, k, dmg, color, ball, isSub, silent) {
    if (k.hp <= 0) return;
    if (k.vuln && k.vuln.until > this.state.time) dmg *= k.vuln.mul;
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

  updateZones(dt) {
    const s = this.state;
    for (const z of [...s.zones]) {
      z.t += dt;
      if (s.time > z.until) { s.zones.splice(s.zones.indexOf(z), 1); continue; }
      z.tick += dt;
      const side = s[z.side];
      if (z.tick >= 0.25) {
        const d = z.dps * z.tick;
        z.tick = 0;
        for (const k of [...side.bricks]) {
          if (k.hp <= 0) continue;
          const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
          if ((kx - z.x) ** 2 + (ky - z.y) ** 2 <= z.r * z.r) {
            this.damageBrick(side, k, d, '#ff8a3c', null, true, true);
          }
        }
      }
      if (Math.random() < 0.6) {
        const a = rand(0, Math.PI * 2), rr = rand(0, z.r);
        s.parts.push({
          x: z.x + Math.cos(a) * rr, y: z.y + Math.sin(a) * rr,
          vx: rand(-14, 14), vy: rand(-46, -14),
          size: rand(1.6, 3.2), color: Math.random() < 0.4 ? '#ffd23c' : '#ff6a2c',
          t: 0, life: rand(0.3, 0.6),
        });
      }
    }
  },

  updateBricks(side, dt) {
    const s = this.state;
    const vBase = CFG.brickSpeed(s.wave);
    for (const k of [...side.bricks]) {
      const stunned = k.stunUntil > s.time;
      const slowed = k.slowUntil > s.time;
      const slowMul = slowed ? (k.tier === 'boss' ? CFG.ICE_SLOW_BOSS : CFG.ICE_SLOW) : 1;
      const tierMul = k.tier === 'boss' ? 0.5 : 1;
      if (!stunned) k.y += vBase * slowMul * tierMul * dt * side.sign;
      k.flash = Math.max(0, k.flash - dt * 6);
      k.spawnT += dt;

      if (k.poison && k.poison.until > s.time && k.hp > 0) {
        const d = k.poison.dps * k.poison.stacks * dt;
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
        this.addText(this.W / 2, side.dangerY - side.sign * 14, `🏯 -${dmg}`, side.isAI ? '#ffd23c' : '#ff5a5a', 15);
        if (!side.isAI) { Sfx.leak(); vibe(80); }
        this.hooks.leak && this.hooks.leak(side.key, dmg);
        if (side.castleHp <= 0) { this.endMatch(side); return; }
      }
    }
  },

  killBrick(side, k, ball) {
    const s = this.state;
    this.removeBrick(side, k);
    side.kills++;
    const coin = CFG.KILL_COIN[k.tier];
    side.coins += coin;
    this.addText(k.x + k.w / 2, k.y + k.h / 2 - 8, '+' + coin, '#ffd700', 11);

    if (s.time - side.lastKillT <= CFG.COMBO_WINDOW) side.combo++;
    else side.combo = 1;
    side.lastKillT = s.time;
    if (!side.isAI && side.combo >= 2) {
      side.comboPulse = 1;
      if (side.combo === 5 || side.combo === 10 || side.combo === 15) Sfx.combo(side.combo);
    }

    side.meter++;
    if (side.meter >= CFG.METER_MAX) { side.meter = 0; this.launchAttack(side); }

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
    if (s.parts.length > 420) s.parts.splice(0, s.parts.length - 420);
    for (const b of s.bolts) b.t += dt;
    s.bolts = s.bolts.filter((b) => b.t < b.life);
    for (const r of s.rings) r.t += dt;
    s.rings = s.rings.filter((r) => r.t < r.life);
  },

  // ==================== AI 决策 ====================
  updateAI(dt) {
    const s = this.state, e = s.e;
    e.aiTimer -= dt;
    if (e.aiTimer > 0) return;
    const skill = this.aiSkill();
    e.aiTimer = rand(skill.think * 0.7, skill.think * 1.3) * (s.wave <= 2 ? 1.4 : 1);
    this.aiThink(e, skill);
  },

  aiThink(e, skill) {
    const g = e.slots;

    // 1. 合成优先：融合权重高于单纯升级，段位越高越懂融合
    const moves = [];
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        const m = this.mergeKind(g[i], g[j]);
        if (!m) continue;
        const score = m.kind === 'fuse' ? 12 + g[i].lvl * 3 : 8 + g[i].lvl * 4;
        moves.push({ i, j, score });
      }
    }
    if (moves.length && Math.random() < skill.merge) {
      moves.sort((a, b) => b.score - a.score);
      const { i, j } = moves[0];
      const res = this.moveOrMerge(e, i, j);
      if (res && res.act === 'fuse') {
        this.hooks.aiEvent && this.hooks.aiEvent(`😈 对手融合出了 ${CFG.BALL_TYPES[res.type].emoji}${CFG.BALL_TYPES[res.type].name}！`);
      } else if (res && res.act === 'level' && res.lvl >= 4) {
        this.hooks.aiEvent && this.hooks.aiEvent(`😈 对手把球升到了 ${res.lvl} 级！`);
      }
      return;
    }

    // 2. 逛商店
    let bestI = -1, bestScore = 1.4;
    e.shop.forEach((card, i) => {
      if (!card || card.price > e.coins) return;
      let score;
      if (card.kind === 'up') {
        if (e.upgrades[card.type] >= CFG.UP_MAX_TIER) return;
        score = 2 + card.add * 0.8 + (card.type === 'wide' || card.type === 'charger' ? 1 : 0);
      } else {
        score = { N: 1, R: 2, SR: 3.2, SSR: 4.5 }[card.rar];
        const same = g.some((c) => c && c.type === card.type && c.lvl === card.lvl);
        const fusable = g.some((c) => c && c.lvl === card.lvl && c.type !== card.type && CFG.fusionOf(c.type, card.type));
        if (same) score += 2.5;
        if (fusable) score += 3;
        if (this.firstEmpty(e) < 0 && !same && !fusable) return;
      }
      if (score > bestScore) { bestScore = score; bestI = i; }
    });
    if (bestI >= 0) {
      let res = this.buy(e, bestI);
      if (res && res.needPick) {
        const pick = res.targets.slice().sort((a, b) => (a.act === 'fuse' ? 1 : 0) - (b.act === 'fuse' ? 1 : 0)).pop();
        res = this.buy(e, bestI, pick.slot);
      }
      if (res && !res.err && res.act === 'fuse') {
        this.hooks.aiEvent && this.hooks.aiEvent(`😈 对手融合出了 ${CFG.BALL_TYPES[res.type].emoji}${CFG.BALL_TYPES[res.type].name}！`);
      } else if (res && !res.err && res.rar === 'SSR') {
        this.hooks.aiEvent && this.hooks.aiEvent('😱 对手抢下了传说卡！');
      }
      return;
    }

    // 3. 没好货就刷新 / 满位死锁就卖掉最弱的
    const cheapest = Math.min(...CFG.BALL_PRICES.filter((x) => x > 0));
    if (e.coins >= CFG.REROLL_COST + cheapest + 5 && Math.random() < 0.55) { this.reroll(e); return; }
    if (this.firstEmpty(e) < 0 && !moves.length) {
      let worst = -1, worstV = 1e9;
      g.forEach((cell, i) => {
        const v = this.value(cell);
        if (cell && v < worstV) { worst = i; worstV = v; }
      });
      if (worst >= 0) this.sell(e, worst);
    }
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
    const max = CFG.RANKS.length * CFG.STARS_PER_RANK - 1;
    const before = s.rankPoints;
    s.rankPoints = clamp(s.rankPoints + (s.result === 'win' ? 1 : -1), 0, max);
    s.rankDelta = s.rankPoints - before;
    this.saveRank(s.rankPoints);
    if (s.result === 'win') { Sfx.win(); vibe([60, 40, 60, 40, 120]); }
    else { Sfx.over(); vibe(200); }
    this.hooks.gameover && this.hooks.gameover(s.result);
  },
};

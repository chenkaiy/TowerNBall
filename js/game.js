// ============================================================
//  TowerNBall V3 核心逻辑
//  PREPARE → AIM → LAUNCH → EXECUTE → RECALL → RESOLVE
// ============================================================

function mulberry32(a) {
  return function () {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

let _rng = Math.random;
const rng = () => _rng();
const rand = (a, b) => a + rng() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const vibe = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
let _uid = 1;
const uid = () => _uid++;

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function seedRng() {
  let seed = null;
  try {
    const m = /(?:\?|&)seed=(\d+)/.exec(location.search || '');
    if (m) seed = (+m[1]) >>> 0;
  } catch (e) {}
  _rng = seed != null ? mulberry32(seed) : Math.random;
  return seed;
}

function emptyStats() {
  return {
    threatRemoved: 0,
    breach: false,
    raidCleared: false,
    boardCleared: false,
    naturalReturns: 0,
    forcedReturns: 0,
    emitted: 0,
  };
}

const Tele = {
  events: [],
  log(ev, data) {
    if (this.events.length > 2000) return;
    const s = Game.state;
    this.events.push({ t: +(s ? s.time : 0).toFixed(2), round: s ? s.round : 0, ev, ...data });
  },
  reset() { this.events = []; },
};
window.exportTelemetry = () => JSON.stringify(Tele.events, null, 1);

function makeSide(key) {
  return {
    key,
    isAI: key === 'e',
    sign: key === 'p' ? 1 : -1,
    cores: Array(CFG.CORES).fill(null),
    projectiles: [],
    volleyQueue: [],
    volleyDone: false,
    aimAngle: 0,
    aimConfirmed: false,
    bricks: [],
    hearts: CFG.HEARTS,
    forgeEnergy: 0,
    pendingRaid: 0,
    activeRaidCount: 0,
    roundStats: emptyStats(),
    firstTier2: 0,
    firstCapstone: 0,
    kills: 0,
    yMin: 0, yMax: 0, dangerY: 0, launcherY: 0, returnY: 0,
  };
}

const Game = {
  state: null,
  W: 390,
  H: 620,
  keys: { left: false, right: false },
  hooks: {},
  seed: null,

  // ==================== 初始化 ====================
  reset() {
    let best = 0;
    try { best = +(localStorage.getItem('tnb_best_round') || 0); } catch (e) {}
    Tele.reset();
    this.seed = seedRng();
    this.state = {
      phase: 'menu',
      result: null,
      round: 0,
      sudden: false,
      prepareT: 0,
      aimT: 0,
      launchT: 0,
      executeT: 0,
      recallT: 0,
      resolveT: 0,
      momentum: 0,
      momentumShown: 0,
      draft: null,
      bag: [],
      dryStreak: 0,
      initialDraftsLeft: CFG.INITIAL_DRAFTS,
      pFirstType: null,
      p: makeSide('p'),
      e: makeSide('e'),
      texts: [], parts: [], bolts: [], rings: [], comets: [], flyers: [], beams: [],
      resolve: null,
      shake: 0,
      hitstop: 0,
      time: 0,
      best,
      seed: this.seed,
    };
    this.layout();
  },

  sides() { return [this.state.p, this.state.e]; },
  other(side) { return side.key === 'p' ? this.state.e : this.state.p; },
  midY() { return (CFG.TOP_BAR + (this.H - CFG.BOT_BAR)) / 2; },

  layout() {
    const s = this.state;
    if (!s) return;
    const mid = this.midY();
    const p = s.p, e = s.e;
    p.yMin = mid + CFG.RIFT_PAD;
    p.yMax = this.H - CFG.BOT_BAR;
    p.dangerY = p.yMax - CFG.DANGER_PAD;
    p.launcherY = p.yMax - 12;
    p.returnY = p.yMax - 2;
    e.yMin = CFG.TOP_BAR;
    e.yMax = mid - CFG.RIFT_PAD;
    e.dangerY = e.yMin + CFG.DANGER_PAD;
    e.launcherY = e.yMin + 12;
    e.returnY = e.yMin + 2;
    for (const side of this.sides()) this.syncBrickGeom(side, true);
  },

  resize(W, H) {
    const s = this.state;
    if (s && this.W && this.H && W > 0 && H > 0) {
      const rx = W / this.W, ry = H / this.H;
      for (const side of this.sides()) {
        for (const b of side.projectiles) { b.x *= rx; b.y *= ry; }
      }
    }
    if (W > 0) this.W = W;
    if (H > 0) this.H = H;
    this.layout();
  },

  brickW() {
    return (this.W - 2 * CFG.BRICK_MARGIN - (CFG.BOARD_COLS - 1) * CFG.BRICK_GAP) / CFG.BOARD_COLS;
  },

  brickStepY(side) {
    const usable = side.yMax - side.yMin - CFG.DANGER_PAD;
    return usable / CFG.BOARD_ROWS;
  },

  brickGeom(side, b) {
    const bw = this.brickW();
    const step = this.brickStepY(side);
    const cols = b.tier === 'boss' ? 2 : 1;
    const w = cols * bw + (cols - 1) * CFG.BRICK_GAP;
    const h = b.tier === 'boss'
      ? Math.min(step * 1.7 - 2, CFG.BRICK_H * 2 + 4)
      : Math.min(CFG.BRICK_H, step - 3);
    const x = CFG.BRICK_MARGIN + b.col * (bw + CFG.BRICK_GAP);
    const vr = b.visualRow != null ? b.visualRow : b.row;
    const y = side.sign > 0
      ? side.yMin + vr * step
      : side.yMax - (vr + 1) * step;
    return { x, y, w, h };
  },

  syncBrickGeom(side, snap) {
    for (const b of side.bricks) {
      if (snap) b.visualRow = b.row;
      const g = this.brickGeom(side, b);
      b.x = g.x; b.y = g.y; b.w = g.w; b.h = g.h;
    }
  },

  ballSpeed(side) {
    const h = side.yMax - side.yMin;
    return clamp(h / CFG.BALL_CROSS, CFG.BALL_SPEED_MIN, CFG.BALL_SPEED_MAX);
  },

  cannonPos(side, i) {
    const pad = 34;
    const step = (this.W - pad * 2) / (CFG.CORES - 1);
    return {
      x: pad + step * i,
      y: side.key === 'p' ? this.H - CFG.BOT_BAR + 36 : CFG.TOP_BAR - 18,
    };
  },
  cannonR(side) { return side.isAI ? 13 : 16; },

  launcherPos(side) {
    return { x: this.W / 2, y: side.launcherY };
  },

  coreById(side, id) {
    return side.cores.find((c) => c && c.id === id) || null;
  },

  occupied(side, col, row, skip) {
    return side.bricks.some((b) => {
      if (b === skip || b.hp <= 0 || b.willBreach) return false;
      const cols = b.tier === 'boss' ? 2 : 1;
      return col >= b.col && col < b.col + cols && b.row === row;
    });
  },

  willLeakNext(side, b) {
    if (b.freezeTurns > 0) return false;
    const adv = this.state.sudden ? 2 : 1;
    return b.row - (b.pushSteps || 0) + adv >= CFG.DANGER_ROW;
  },

  // ==================== 对局流程 ====================
  startMatch() {
    const s = this.state;
    if (s.phase !== 'menu') return false;
    Tele.log('match_start', { seed: this.seed });
    s.initialDraftsLeft = CFG.INITIAL_DRAFTS;
    s.pFirstType = null;
    this.beginPrepare(1);
    return true;
  },

  beginPrepare(round) {
    const s = this.state;
    s.round = round;
    s.phase = 'prepare';
    s.prepareT = CFG.PREPARE_TIME;
    s.sudden = round > CFG.ROUND_LIMIT;
    s.resolve = null;

    for (const side of this.sides()) {
      side.projectiles.length = 0;
      side.volleyQueue.length = 0;
      side.volleyDone = false;
      side.aimConfirmed = false;
      side.roundStats = emptyStats();
      side.activeRaidCount = side.bricks.filter((b) => b.isRaid).length;
      this.syncBrickGeom(side, true);
    }

    if (round === 1) this.spawnWave(1);

    if (s.sudden) {
      s.draft = null;
      Tele.log('round_start', { sudden: true });
      this.hooks.roundStart && this.hooks.roundStart(round, false, true);
      this.beginAim();
      return;
    }

    this.rollDraft();
    Tele.log('round_start', {
      boss: CFG.BOSS_ROUNDS.includes(round),
      initial: s.initialDraftsLeft,
    });
    Tele.log('draft_shown', { cards: s.draft.cards.slice() });
    this.hooks.roundStart && this.hooks.roundStart(round, CFG.BOSS_ROUNDS.includes(round), false);
    this.hooks.draftReady && this.hooks.draftReady(s.draft);
  },

  refillBag() {
    const bag = [];
    for (const t of CFG.BASE) for (let i = 0; i < CFG.BAG_PER_TYPE; i++) bag.push(t);
    this.state.bag = shuffle(bag);
  },

  drawFromBag() {
    const s = this.state;
    if (!s.bag.length) this.refillBag();
    return s.bag.pop();
  },

  rollDraft() {
    const s = this.state;
    const cards = [];
    for (let i = 0; i < CFG.DRAFT_SIZE; i++) cards.push(this.drawFromBag());

    const own1 = s.p.cores.filter((c) => c && c.lvl === 1 && CFG.isBase(c.type));
    const canUpgrade = () => own1.some((c) => cards.includes(c.type));
    const force = (type) => { cards[randInt(0, cards.length - 1)] = type; };

    if (s.round === 1 && s.initialDraftsLeft === 1 && s.pFirstType) {
      if (!cards.includes(s.pFirstType)) force(s.pFirstType);
    }
    if (s.round === 2 && own1.length && !canUpgrade()) force(own1[0].type);
    if (s.round === 3) {
      const ownTypes = new Set(s.p.cores.filter(Boolean).map((c) => c.type));
      const fresh = CFG.BASE.filter((t) => !ownTypes.has(t));
      if (fresh.length && cards.every((t) => ownTypes.has(t))) force(pick(fresh));
    }
    if (this.firstEmpty(s.p) < 0 && own1.length && !canUpgrade()) force(pick(own1).type);

    const dry = own1.length > 0 && !canUpgrade();
    if (dry && s.dryStreak >= 1) { force(pick(own1).type); s.dryStreak = 0; }
    else s.dryStreak = dry ? s.dryStreak + 1 : 0;

    s.draft = {
      cards,
      stage: 'choose',
      t: 0,
      pick: -1,
      pendingType: null,
      replaceTargets: [],
      aiPick: this.aiPickDraft(s.e, cards),
      aiRevealed: false,
      aiResult: null,
      options: [],
      shownAt: s.time,
    };
  },

  chooseDraft(i) {
    const s = this.state;
    const d = s.draft;
    if (!d || d.stage !== 'choose') return null;
    const type = d.cards[i];
    if (!type) return null;

    d.pick = i;
    if (s.round === 1 && !s.pFirstType) s.pFirstType = type;
    Tele.log('draft_pick', { type, ms: Math.round((s.time - d.shownAt) * 1000) });

    const res = this.acquireLevelOne(s.p, type);
    if (res.needReplace) {
      if (!res.targets.length) {
        d.stage = 'reveal';
        d.t = CFG.REVEAL_DELAY;
        Tele.log('draft_discard', { type });
        return { discard: true, type };
      }
      d.stage = 'replace';
      d.pendingType = type;
      d.replaceTargets = res.targets;
      return { needReplace: true, type, targets: res.targets };
    }
    d.stage = 'reveal';
    d.t = CFG.REVEAL_DELAY;
    return res;
  },

  chooseReplace(slot) {
    const s = this.state;
    const d = s.draft;
    if (!d || d.stage !== 'replace') return null;
    if (!d.replaceTargets.includes(slot)) return { err: '终极球不能被替换' };
    const type = d.pendingType;
    s.p.cores[slot] = { type, lvl: 1, id: uid(), pulse: 0.7 };
    this.addFlyer(s.p, slot, type);
    Tele.log('core_replace', { slot, type });
    d.stage = 'reveal';
    d.t = CFG.REVEAL_DELAY;
    return { act: 'replace', slot, type };
  },

  cancelReplace() {
    const s = this.state;
    const d = s.draft;
    if (!d || d.stage !== 'replace') return;
    Tele.log('draft_cancel_replace', { type: d.pendingType });
    d.pendingType = null;
    d.stage = 'reveal';
    d.t = CFG.REVEAL_DELAY;
  },

  acquireLevelOne(side, type) {
    const g = side.cores;
    const same = g.findIndex((c) => c && c.type === type && c.lvl === 1);
    if (same >= 0) {
      g[same] = { type, lvl: 2, id: uid(), pulse: 1 };
      if (!side.firstTier2) side.firstTier2 = this.state.round;
      this.addFlyer(side, same, type);
      Tele.log('core_upgrade', { side: side.key, slot: same, type, lvl: 2 });
      return { act: 'upgrade', slot: same, type, lvl: 2 };
    }
    const empty = g.findIndex((c) => !c);
    if (empty >= 0) {
      g[empty] = { type, lvl: 1, id: uid(), pulse: 0.7 };
      this.addFlyer(side, empty, type);
      Tele.log('core_place', { side: side.key, slot: empty, type });
      return { act: 'place', slot: empty, type, lvl: 1 };
    }
    const targets = [];
    g.forEach((c, i) => { if (c && !CFG.isCapstone(c)) targets.push(i); });
    return { needReplace: true, targets };
  },

  firstEmpty(side) { return side.cores.findIndex((c) => !c); },

  evolutionOptions(side) {
    const g = side.cores;
    const out = [];
    const seen = new Set();
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        const A = g[i], B = g[j];
        if (!A || !B || A.lvl !== 2 || B.lvl !== 2) continue;
        if (!CFG.isBase(A.type) || !CFG.isBase(B.type)) continue;
        let opt = null;
        if (A.type === B.type) {
          opt = { kind: 'pure', type: A.type, lvl: 3, from: [i, j] };
        } else {
          const f = CFG.fusionOf(A.type, B.type);
          if (f) opt = { kind: 'fuse', type: f, lvl: 3, from: [i, j] };
        }
        if (!opt) continue;
        const key = opt.kind + ':' + opt.type;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(opt);
      }
    }
    return out;
  },

  applyEvolution(side, opt) {
    const [i, j] = opt.from;
    const src = [this.cannonPos(side, i), this.cannonPos(side, j)];
    const core = { type: opt.type, lvl: opt.lvl, id: uid(), pulse: 1.6 };
    side.cores[i] = core;
    side.cores[j] = null;
    this.compactCores(side);
    const dest = this.cannonPos(side, side.cores.indexOf(core));
    for (const from of src) {
      this.state.flyers.push({
        x0: from.x, y0: from.y, x1: dest.x, y1: dest.y,
        emoji: CFG.BALL_TYPES[opt.type].emoji, color: CFG.BALL_TYPES[opt.type].color,
        t: 0, life: 0.5,
      });
    }
    if (!side.firstCapstone) side.firstCapstone = this.state.round;
    Tele.log('core_evolution', { side: side.key, kind: opt.kind, type: opt.type });
    return { act: opt.kind, type: opt.type, lvl: opt.lvl };
  },

  addFlyer(side, slot, type) {
    const to = this.cannonPos(side, slot);
    const t = CFG.BALL_TYPES[type];
    this.state.flyers.push({
      x0: this.W / 2,
      y0: side.key === 'p' ? this.H - CFG.BOT_BAR - 52 : CFG.TOP_BAR + 52,
      x1: to.x, y1: to.y,
      emoji: t.emoji, color: t.color, t: 0, life: 0.42,
    });
  },

  compactCores(side) {
    const list = side.cores.filter(Boolean);
    for (let i = 0; i < CFG.CORES; i++) side.cores[i] = list[i] || null;
  },

  chooseEvolution(idx) {
    const s = this.state, d = s.draft;
    if (!d || d.stage !== 'evolve') return null;
    const opt = d.options[idx];
    if (!opt) return null;
    const res = this.applyEvolution(s.p, opt);
    d.options = [];
    d.stage = 'ready';
    d.t = 0.35;
    return res;
  },

  skipEvolution() {
    const s = this.state, d = s.draft;
    if (!d || d.stage !== 'evolve') return;
    d.options = [];
    d.stage = 'ready';
    d.t = 0.2;
  },

  revealAI() {
    const s = this.state, d = s.draft;
    const e = s.e;
    const type = d.cards[d.aiPick];
    let res = this.acquireLevelOne(e, type);
    if (res.needReplace) {
      const slot = this.aiReplaceSlot(e);
      if (slot >= 0) { e.cores[slot] = { type, lvl: 1, id: uid() }; res = { act: 'replace', slot, type }; }
      else res = { act: 'discard' };
    }
    d.aiResult = { type, ...res };
    d.aiRevealed = true;

    const opts = this.evolutionOptions(e);
    if (opts.length && rng() < CFG.AI.evolve) {
      const fuse = opts.filter((o) => o.kind === 'fuse');
      const pure = opts.filter((o) => o.kind === 'pure');
      let choice;
      if (fuse.length && pure.length) choice = rng() < CFG.AI.fusePref ? pick(fuse) : pick(pure);
      else choice = pick(opts);
      const ev = this.applyEvolution(e, choice);
      d.aiResult.evolved = ev;
      this.hooks.aiEvolved && this.hooks.aiEvolved(ev);
    }
    this.hooks.aiReveal && this.hooks.aiReveal(d.aiResult);
  },

  aiPickDraft(side, cards) {
    let bestI = 0, bestScore = -1e9;
    const empty = this.firstEmpty(side) >= 0;
    const dense = this.boardDensity(side);
    const leaky = side.bricks.some((b) => this.willLeakNext(side, b));
    cards.forEach((type, i) => {
      let sc = rand(0, 1.6);
      const same1 = side.cores.some((c) => c && c.type === type && c.lvl === 1);
      const same2 = side.cores.filter((c) => c && c.type === type && c.lvl === 2).length;
      if (same1) sc += 10;
      else if (empty) sc += 4;
      else sc -= 6;
      if (same2) sc += 1.5;
      const others = side.cores.filter((c) => c && c.lvl === 2 && c.type !== type).length;
      if (others) sc += 1.2;
      if (type === 'fire' && dense > 0.45) sc += 1.4;
      if (type === 'thunder' && dense < 0.3) sc += 1.1;
      if (type === 'ice' && leaky) sc += 1.6;
      if (sc > bestScore) { bestScore = sc; bestI = i; }
    });
    return rng() < CFG.AI.greedy ? bestI : randInt(0, cards.length - 1);
  },

  boardDensity(side) {
    const cells = CFG.BOARD_COLS * 3;
    return Math.min(1, side.bricks.length / Math.max(1, cells));
  },

  aiReplaceSlot(side) {
    let worst = -1, worstV = 1e9;
    side.cores.forEach((c, i) => {
      if (!c || CFG.isCapstone(c)) return;
      const v = c.lvl * 10;
      if (v < worstV) { worstV = v; worst = i; }
    });
    return worst;
  },

  finishPrepare() {
    const s = this.state;
    if (s.initialDraftsLeft > 0) s.initialDraftsLeft--;
    if (s.initialDraftsLeft > 0) {
      this.rollDraft();
      Tele.log('draft_shown', { cards: s.draft.cards.slice(), initial: s.initialDraftsLeft });
      this.hooks.draftReady && this.hooks.draftReady(s.draft);
      return;
    }
    this.beginAim();
  },

  // ==================== AIM ====================
  beginAim() {
    const s = this.state;
    s.phase = 'aim';
    s.aimT = CFG.AIM_TIME;
    s.draft = null;
    s.p.aimConfirmed = false;
    s.e.aimConfirmed = false;
    Tele.log('aim_start', { angle: +s.p.aimAngle.toFixed(3) });
    this.hooks.aimStart && this.hooks.aimStart();
  },

  setAimFromPointer(x, y) {
    const s = this.state;
    if (!s || s.phase !== 'aim') return;
    const o = this.launcherPos(s.p);
    const angle = Math.atan2(x - o.x, o.y - y);
    this.setAimAngle(clamp(angle, -CFG.AIM_MAX, CFG.AIM_MAX));
  },

  setAimAngle(a) {
    const s = this.state;
    if (!s || s.phase !== 'aim') return;
    s.p.aimAngle = clamp(a, -CFG.AIM_MAX, CFG.AIM_MAX);
  },

  nudgeAim(dir) {
    this.setAimAngle(this.state.p.aimAngle + dir * 0.05);
  },

  confirmAim() {
    const s = this.state;
    if (!s || s.phase !== 'aim' || s.p.aimConfirmed) return;
    s.p.aimConfirmed = true;
    this.chooseAIAim(s.e);
    s.e.aimConfirmed = true;
    Tele.log('aim_confirm', {
      playerAngle: +s.p.aimAngle.toFixed(3),
      aiAngle: +s.e.aimAngle.toFixed(3),
    });
    Sfx.aim();
    this.beginLaunch();
  },

  chooseAIAim(side) {
    const origin = this.launcherPos(side);
    let best = null, bestScore = -1e9;
    for (const b of side.bricks) {
      if (b.hp <= 0) continue;
      const nearby = side.bricks.filter((o) =>
        o !== b && o.hp > 0 && Math.abs(o.col - b.col) <= 1 && Math.abs(o.row - b.row) <= 1
      ).length;
      const tierW = b.tier === 'boss' ? 8 : b.tier === 'elite' ? 3 : 1;
      const hpW = 1 - b.hp / Math.max(1, b.maxHp);
      const sc = b.row * 3 + tierW + nearby * 0.6 + hpW + (b.isRaid ? 0.4 : 0);
      if (sc > bestScore) { bestScore = sc; best = b; }
    }
    let angle = 0;
    if (best) {
      const cx = best.x + best.w / 2;
      const cy = best.y + best.h / 2;
      angle = Math.atan2(cx - origin.x, -side.sign * (cy - origin.y));
    }
    angle += rand(-CFG.AI_AIM_ERROR, CFG.AI_AIM_ERROR);
    side.aimAngle = clamp(angle, -CFG.AIM_MAX, CFG.AIM_MAX);
  },

  aimPreview(side) {
    const o = this.launcherPos(side);
    const r = 7;
    let x = o.x;
    let y = o.y - side.sign * 10;
    let vx = Math.sin(side.aimAngle);
    let vy = -side.sign * Math.cos(side.aimAngle);
    const pts = [{ x: o.x, y: o.y }, { x, y }];
    let bounces = 0;
    const step = 5;
    for (let i = 0; i < 280; i++) {
      x += vx * step;
      y += vy * step;
      if (x < r) { x = r; vx = Math.abs(vx); bounces++; pts.push({ x, y }); }
      else if (x > this.W - r) { x = this.W - r; vx = -Math.abs(vx); bounces++; pts.push({ x, y }); }
      if (side.sign > 0) {
        if (y < side.yMin + r) { y = side.yMin + r; vy = Math.abs(vy); bounces++; pts.push({ x, y }); }
      } else if (y > side.yMax - r) {
        y = side.yMax - r; vy = -Math.abs(vy); bounces++; pts.push({ x, y });
      }
      if (i > 6 && vy * side.sign > 0) { pts.push({ x, y }); break; }
      if (bounces > CFG.AIM_PREVIEW_BOUNCES) break;
      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        const pad = CFG.HIT_PAD;
        if (x >= k.x - pad && x <= k.x + k.w + pad && y >= k.y - pad && y <= k.y + k.h + pad) {
          pts.push({ x, y });
          return pts;
        }
      }
    }
    pts.push({ x, y });
    return pts;
  },

  // ==================== LAUNCH ====================
  beginLaunch() {
    const s = this.state;
    s.phase = 'launch';
    s.launchT = 0;
    for (const side of this.sides()) {
      side.projectiles.length = 0;
      side.volleyDone = false;
      this.buildVolleyQueue(side);
    }
    Sfx.launch();
    Tele.log('volley_built', {
      p: s.p.volleyQueue.length,
      e: s.e.volleyQueue.length,
    });
    this.hooks.launchStart && this.hooks.launchStart();
  },

  buildVolleyQueue(side) {
    const cores = [];
    side.cores.forEach((c, i) => { if (c) cores.push({ c, i, left: CFG.coreShots(c) }); });
    const queue = [];
    let emitAt = 0;
    let spreadIndex = 0;
    let any = true;
    while (any) {
      any = false;
      for (const b of cores) {
        if (b.left <= 0) continue;
        any = true;
        queue.push({
          coreId: b.c.id,
          type: b.c.type,
          lvl: b.c.lvl,
          slot: b.i,
          emitAt,
          spreadIndex: spreadIndex++,
        });
        emitAt += CFG.VOLLEY_INTERVAL;
        b.left--;
      }
    }
    side.volleyQueue = queue;
  },

  emitProjectile(side, item) {
    const core = this.coreById(side, item.coreId);
    if (!core) return;
    const origin = this.launcherPos(side);
    const speed = this.ballSpeed(side);
    const a = side.aimAngle + CFG.spreadAngle(item.spreadIndex);
    const from = this.cannonPos(side, item.slot);
    this.state.beams.push({
      x0: from.x, y0: from.y, x1: origin.x, y1: origin.y,
      color: CFG.BALL_TYPES[core.type].color, t: 0, life: 0.18,
    });
    side.projectiles.push({
      id: uid(),
      coreId: core.id,
      type: core.type,
      lvl: core.lvl,
      x: origin.x,
      y: origin.y - side.sign * 6,
      vx: Math.sin(a) * speed,
      vy: -side.sign * Math.cos(a) * speed,
      speed,
      r: CFG.coreRadius(core),
      baseDmg: CFG.projectileDmg(core),
      age: 0,
      bounceCount: 0,
      active: true,
      recalling: false,
      trail: [],
      immune: {},
      tt: 0,
      spin: rand(0, 6.2),
      scale: 1,
    });
    side.roundStats.emitted++;
    Sfx.shot();
    Tele.log('projectile_emitted', { side: side.key, type: core.type, lvl: core.lvl });
  },

  updateLaunch(dt) {
    const s = this.state;
    s.launchT += dt;
    for (const side of this.sides()) {
      while (side.volleyQueue.length && side.volleyQueue[0].emitAt <= s.launchT) {
        this.emitProjectile(side, side.volleyQueue.shift());
      }
    }
    this.updateProjectilesAll(dt);
    if (s.p.volleyQueue.length === 0 && s.e.volleyQueue.length === 0) {
      this.beginExecute();
    }
  },

  // ==================== EXECUTE ====================
  beginExecute() {
    const s = this.state;
    s.phase = 'execute';
    s.executeT = 0;
    Tele.log('execute_start', {});
    this.hooks.executeStart && this.hooks.executeStart();
  },

  bothVolleyDone() {
    return this.sides().every((side) => this.activeCount(side) === 0);
  },

  activeCount(side) {
    return side.volleyQueue.length + side.projectiles.filter((p) => p.active && !p.recalling).length;
  },

  markVolleyDone(side) {
    if (side.volleyDone) return;
    if (this.activeCount(side) > 0) return;
    side.volleyDone = true;
    Tele.log('side_volley_done', { side: side.key, t: +this.state.executeT.toFixed(2) });
  },

  collectProjectile(side, p, natural) {
    if (natural) side.roundStats.naturalReturns++;
    else side.roundStats.forcedReturns++;
    Tele.log(natural ? 'projectile_returned' : 'projectile_forced_recall', { side: side.key, age: +p.age.toFixed(2) });
    const i = side.projectiles.indexOf(p);
    if (i >= 0) side.projectiles.splice(i, 1);
    this.markVolleyDone(side);
  },

  // ==================== RECALL ====================
  beginRecall() {
    const s = this.state;
    if (s.phase === 'recall' || s.phase === 'resolve' || s.phase === 'over') return;
    s.phase = 'recall';
    s.recallT = CFG.RECALL_TIME;
    let any = false;
    for (const side of this.sides()) {
      for (const p of side.projectiles) {
        p.recalling = true;
        p.active = false;
        any = true;
      }
      this.markVolleyDone(side);
    }
    Tele.log('execute_end', {
      duration: +s.executeT.toFixed(2),
      pNat: s.p.roundStats.naturalReturns,
      eNat: s.e.roundStats.naturalReturns,
    });
    if (any) Sfx.forceRecall();
    else Sfx.recall();
    this.hooks.recallStart && this.hooks.recallStart();
  },

  updateRecall(dt) {
    const s = this.state;
    s.recallT -= dt;
    for (const side of this.sides()) {
      const o = this.launcherPos(side);
      for (let i = side.projectiles.length - 1; i >= 0; i--) {
        const p = side.projectiles[i];
        p.x += (o.x - p.x) * Math.min(1, dt * 10);
        p.y += (o.y - p.y) * Math.min(1, dt * 10);
        p.scale = Math.max(0.05, (p.scale || 1) * (1 - dt * 3.2));
        p.r = CFG.coreRadius({ type: p.type, lvl: p.lvl }) * p.scale;
        if (p.scale < 0.12) this.collectProjectile(side, p, false);
      }
    }
    const empty = this.sides().every((side) => side.projectiles.length === 0);
    if (empty || s.recallT <= 0) {
      for (const side of this.sides()) side.projectiles.length = 0;
      this.beginResolve();
    }
  },

  // ==================== RESOLVE ====================
  beginResolve() {
    const s = this.state;
    if (s.phase === 'resolve' || s.phase === 'over') return;
    s.phase = 'resolve';

    for (const side of this.sides()) this.finalizeRoundStats(side);

    const pScore = s.p.roundStats.score;
    const eScore = s.e.roundStats.score;
    const diff = pScore - eScore;
    const rawShift = CFG.momentumShift(diff) * (diff === 0 ? 0 : (diff > 0 ? 1 : -1));
    const momFrom = s.momentum;
    let mom = clamp(s.momentum + rawShift, -CFG.MOMENTUM_MAX, CFG.MOMENTUM_MAX);

    if (s.p.roundStats.raidCleared) mom = clamp(mom + CFG.RAID_MOMENTUM_REPAY, -CFG.MOMENTUM_MAX, CFG.MOMENTUM_MAX);
    if (s.e.roundStats.raidCleared) mom = clamp(mom - CFG.RAID_MOMENTUM_REPAY, -CFG.MOMENTUM_MAX, CFG.MOMENTUM_MAX);

    let raidTo = null;
    if (mom >= CFG.MOMENTUM_MAX) {
      if (s.e.pendingRaid === 0 && s.e.activeRaidCount === 0) {
        s.e.pendingRaid = CFG.RAID_UNITS(s.round);
        raidTo = 'e';
      }
      mom = CFG.MOMENTUM_RESET;
    } else if (mom <= -CFG.MOMENTUM_MAX) {
      if (s.p.pendingRaid === 0 && s.p.activeRaidCount === 0) {
        s.p.pendingRaid = CFG.RAID_UNITS(s.round);
        raidTo = 'p';
      }
      mom = -CFG.MOMENTUM_RESET;
    }

    const shift = mom - momFrom;
    s.momentum = mom;
    Tele.log('round_performance', {
      pScore: +pScore.toFixed(2), eScore: +eScore.toFixed(2),
      shift, momFrom, momTo: mom,
      pAngle: +s.p.aimAngle.toFixed(3), eAngle: +s.e.aimAngle.toFixed(3),
      pCores: s.p.cores.map((c) => (c ? c.type + c.lvl : '-')),
      eCores: s.e.cores.map((c) => (c ? c.type + c.lvl : '-')),
    });
    Tele.log('momentum_shift', { from: momFrom, to: mom, shift });
    if (raidTo) Tele.log('raid_scheduled', { to: raidTo, n: raidTo === 'p' ? s.p.pendingRaid : s.e.pendingRaid });

    const pAdv = this.advanceEnemies(s.p);
    const eAdv = this.advanceEnemies(s.e);

    s.resolve = {
      step: 'result',
      t: 0,
      pScore, eScore, shift, momFrom, momTo: mom,
      raidTo,
      pAdv, eAdv,
      spawned: false,
      breached: false,
    };
    s.resolveT = CFG.RESOLVE_TIME;
    this.hooks.resolveStart && this.hooks.resolveStart(s.resolve);
  },

  previewBreach(side) {
    const sudden = this.state.sudden;
    let anyBreached = false, bossBreached = false;
    for (const b of side.bricks) {
      let row = b.row;
      if (b.pushSteps > 0) row = Math.max(0, row - b.pushSteps);
      const adv = (b.freezeTurns > 0) ? 0 : (sudden ? 2 : 1);
      if (row + adv >= CFG.DANGER_ROW) {
        anyBreached = true;
        bossBreached = bossBreached || b.tier === 'boss';
      }
    }
    return { anyBreached, bossBreached };
  },

  finalizeRoundStats(side) {
    const st = side.roundStats;
    const baseLeft = side.bricks.filter((b) => b.hp > 0 && !b.isRaid);
    st.boardCleared = baseLeft.length === 0;
    if (st.boardCleared) st.threatRemoved += CFG.CLEAR_BONUS;
    if (side.activeRaidCount > 0 && !side.bricks.some((b) => b.isRaid && b.hp > 0)) {
      st.raidCleared = true;
      Tele.log('raid_cleared', { side: side.key });
      this.hooks.raidCleared && this.hooks.raidCleared(side.key);
    }
    const br = this.previewBreach(side);
    st.breach = br.anyBreached;
    st.score = st.threatRemoved - (br.anyBreached ? CFG.BREACH_PENALTY : 0);
  },

  advanceEnemies(side) {
    let bossBreached = false, anyBreached = false;
    const sudden = this.state.sudden;
    for (const b of side.bricks) {
      b.fromRow = b.visualRow != null ? b.visualRow : b.row;
      if (b.pushSteps > 0) b.row = Math.max(0, b.row - b.pushSteps);
      let adv = sudden ? 2 : 1;
      if (b.freezeTurns > 0) {
        adv = 0;
        b.freezeTurns--;
      }
      b.row += adv;
      b.pushSteps = 0;
      if (b.row >= CFG.DANGER_ROW) {
        anyBreached = true;
        bossBreached = bossBreached || b.tier === 'boss';
        b.willBreach = true;
      }
    }
    Tele.log('enemy_advance', { side: side.key, anyBreached, sudden });
    return { anyBreached, bossBreached };
  },

  applyBreach(side, info) {
    if (!info.anyBreached) {
      side.bricks = side.bricks.filter((b) => !b.willBreach);
      return;
    }
    const s = this.state;
    const cost = info.bossBreached ? CFG.BOSS_BREACH_COST : 1;
    side.hearts = Math.max(0, side.hearts - cost);
    s.shake = Math.max(s.shake, side.isAI ? 6 : 11);
    s.hitstop = Math.max(s.hitstop, 0.08);

    for (const b of [...side.bricks]) {
      if (b.willBreach) {
        this.burst(b, '#ff8d8d', 10);
        this.removeBrick(side, b);
      }
    }
    for (const b of [...side.bricks]) {
      if (b.tier === 'normal' && b.row >= CFG.DANGER_ROW - 1) {
        this.burst(b, '#ff8d8d', 6);
        this.removeBrick(side, b);
      }
    }
    s.rings.push({
      x: this.W / 2, y: side.dangerY, r: 20, max: this.W * 0.9,
      t: 0, life: 0.5, color: side.isAI ? '#ffd23c' : '#ff5a5a',
    });
    this.addText(this.W / 2, side.dangerY - side.sign * 18,
      info.bossBreached ? '💔💔 BOSS 突破' : '💔 防线被突破',
      side.isAI ? '#ffd23c' : '#ff5a5a', 17);
    Tele.log('breach_resolved', { side: side.key, cost, hearts: side.hearts });
    if (!side.isAI) { Sfx.leak(); vibe(120); }
    this.hooks.breach && this.hooks.breach(side.key, side.hearts, cost);
    if (side.hearts <= 0) this.endMatch(side);
  },

  updateResolve(dt) {
    const s = this.state;
    const r = s.resolve;
    if (!r) { this.beginPrepare(s.round + 1); return; }
    r.t += dt;
    s.momentumShown += (s.momentum - s.momentumShown) * Math.min(1, dt * 6);

    const resultDur = 0.38;
    const momDur = 0.32;
    const advDur = CFG.ADVANCE_ANIM_TIME;

    if (r.step === 'result' && r.t >= resultDur) {
      r.step = 'momentum';
      r.t = 0;
      Sfx.momentum();
    } else if (r.step === 'momentum' && r.t >= momDur) {
      r.step = 'advance';
      r.t = 0;
      Sfx.advance();
    } else if (r.step === 'advance') {
      const f = clamp(r.t / advDur, 0, 1);
      const ease = 1 - Math.pow(1 - f, 3);
      for (const side of this.sides()) {
        for (const b of side.bricks) {
          const to = b.willBreach ? CFG.DANGER_ROW : b.row;
          b.visualRow = (b.fromRow != null ? b.fromRow : b.row) + (to - (b.fromRow != null ? b.fromRow : b.row)) * ease;
        }
        this.syncBrickGeom(side, false);
      }
      if (r.t >= advDur) {
        r.step = 'aftermath';
        r.t = 0;
        if (!r.breached) {
          r.breached = true;
          this.applyBreach(s.p, r.pAdv);
          if (s.phase === 'over') return;
          this.applyBreach(s.e, r.eAdv);
          if (s.phase === 'over') return;
        }
        if (!r.spawned) {
          r.spawned = true;
          this.spawnWave(s.round + 1);
        }
      }
    } else if (r.step === 'aftermath' && r.t >= 0.22) {
      this.beginPrepare(s.round + 1);
    }
  },

  // ==================== 主更新 ====================
  update(dt) {
    const s = this.state;
    if (!s) return;

    if (s.hitstop > 0) { s.hitstop -= dt; dt *= 0.2; }
    s.time += dt;
    s.shake = Math.max(0, s.shake - dt * 26);
    this.updateFx(dt);

    if (s.phase === 'over' || s.phase === 'menu') return;

    if (s.phase === 'prepare') { this.updatePrepare(dt); return; }
    if (s.phase === 'aim') { this.updateAim(dt); return; }
    if (s.phase === 'launch') { this.updateLaunch(dt); return; }
    if (s.phase === 'execute') {
      s.executeT += dt;
      this.updateProjectilesAll(dt);
      if (this.bothVolleyDone() || s.executeT >= CFG.EXECUTE_MAX_TIME) this.beginRecall();
      return;
    }
    if (s.phase === 'recall') { this.updateRecall(dt); return; }
    if (s.phase === 'resolve') { this.updateResolve(dt); return; }
  },

  updatePrepare(dt) {
    const s = this.state, d = s.draft;
    if (!d) return;
    this.idleBricks(dt);

    if (d.stage === 'choose' && CFG.PREPARE_TIME > 0) {
      s.prepareT -= dt;
      if (s.prepareT <= 0) this.chooseDraft(randInt(0, d.cards.length - 1));
      return;
    }
    if (d.stage === 'reveal') {
      d.t -= dt;
      if (d.t <= 0) {
        if (!d.aiRevealed) {
          this.revealAI();
          d.t = 0.9;
          return;
        }
        const opts = this.evolutionOptions(s.p);
        if (opts.length) {
          d.options = opts;
          d.stage = 'evolve';
          this.hooks.evolveReady && this.hooks.evolveReady(opts);
        } else {
          d.stage = 'ready';
          d.t = 0.25;
        }
      }
      return;
    }
    if (d.stage === 'ready') {
      d.t -= dt;
      if (d.t <= 0) this.finishPrepare();
    }
  },

  updateAim(dt) {
    const s = this.state;
    this.idleBricks(dt);
    if (this.keys.left) this.nudgeAim(-1);
    if (this.keys.right) this.nudgeAim(1);
    if (CFG.AIM_TIME > 0) {
      s.aimT -= dt;
      if (s.aimT <= 0) this.confirmAim();
    }
  },

  idleBricks(dt) {
    for (const side of this.sides()) {
      for (const k of side.bricks) {
        k.spawnT += dt;
        k.flash = Math.max(0, k.flash - dt * 6);
        this.flushDmgText(side, k, dt, false);
      }
      this.syncBrickGeom(side, sPhaseSnap(this.state.phase));
    }
  },

  // ==================== 弹珠 ====================
  updateProjectilesAll(dt) {
    this.idleBricks(dt);
    for (const side of this.sides()) this.updateProjectiles(side, dt);
  },

  updateProjectiles(side, dt) {
    const s = this.state;
    for (let i = side.projectiles.length - 1; i >= 0; i--) {
      const p = side.projectiles[i];
      if (p.recalling) continue;
      p.age += dt;
      p.spin += dt * (2 + p.lvl * 0.5);

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx); p.bounceCount++; }
      else if (p.x > this.W - p.r) { p.x = this.W - p.r; p.vx = -Math.abs(p.vx); p.bounceCount++; }

      if (side.sign > 0) {
        if (p.y < side.yMin + p.r) { p.y = side.yMin + p.r; p.vy = Math.abs(p.vy); p.bounceCount++; }
      } else if (p.y > side.yMax - p.r) {
        p.y = side.yMax - p.r; p.vy = -Math.abs(p.vy); p.bounceCount++;
      }

      this.collideBricks(side, p);

      const spd = p.speed;
      const minVy = spd * CFG.MIN_VY_RATIO;
      if (Math.abs(p.vy) < minVy) {
        p.vy = (p.vy >= 0 ? 1 : -1) * minVy;
        const nv = Math.hypot(p.vx, p.vy) || 1;
        p.vx = (p.vx / nv) * spd;
        p.vy = (p.vy / nv) * spd;
      }

      if (this.crossedReturn(side, p) && p.age >= CFG.MIN_FLIGHT_TIME && p.vy * side.sign > 0) {
        this.collectProjectile(side, p, true);
        Sfx.recall();
        continue;
      }

      if (p.age >= CFG.MAX_PROJECTILE_AGE || p.bounceCount >= CFG.MAX_BOUNCES) {
        p.recalling = true;
        p.active = false;
        this.markVolleyDone(side);
      }

      p.tt += dt;
      if (p.tt > 0.02) {
        p.tt = 0;
        p.trail.push({ x: p.x, y: p.y });
        const cap = side.isAI ? 4 : 6;
        if (p.trail.length > cap) p.trail.shift();
      }
    }
    this.markVolleyDone(side);
  },

  crossedReturn(side, p) {
    return side.sign > 0 ? (p.y + p.r >= side.returnY) : (p.y - p.r <= side.returnY);
  },

  collideBricks(side, p) {
    const s = this.state;
    const pad = CFG.HIT_PAD;
    for (const k of side.bricks) {
      if (k.hp <= 0) continue;
      const cx = clamp(p.x, k.x - pad, k.x + k.w + pad);
      const cy = clamp(p.y, k.y - pad, k.y + k.h + pad);
      const ddx = p.x - cx, ddy = p.y - cy;
      const d2 = ddx * ddx + ddy * ddy;
      const rr = p.r * p.r;
      if (d2 > rr) continue;
      if ((p.immune[k.id] || 0) > s.time) continue;
      p.immune[k.id] = s.time + CFG.HIT_COOLDOWN;

      let nx, ny;
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2); nx = ddx / d; ny = ddy / d;
      } else {
        const dl = p.x - k.x, dr = k.x + k.w - p.x, du = p.y - k.y, db = k.y + k.h - p.y;
        const m = Math.min(dl, dr, du, db);
        nx = m === dl ? -1 : m === dr ? 1 : 0;
        ny = m === du ? -1 : (m === db && nx === 0) ? 1 : 0;
        if (nx === 0 && ny === 0) ny = -side.sign;
      }
      const dot = p.vx * nx + p.vy * ny;
      if (dot < 0) { p.vx -= 2 * dot * nx; p.vy -= 2 * dot * ny; }
      p.x = cx + nx * (p.r + 0.5);
      p.y = cy + ny * (p.r + 0.5);
      p.bounceCount++;
      this.hitBrick(side, p, k);
      break;
    }
  },

  canProc(side, coreId) {
    const core = this.coreById(side, coreId);
    if (!core) return true;
    if ((core.fxUntil || 0) > this.state.time) return false;
    core.fxUntil = this.state.time + CFG.EFFECT_CD;
    return true;
  },

  bumpCore(side, coreId, key) {
    const core = this.coreById(side, coreId);
    if (!core) return 0;
    core[key] = (core[key] || 0) + 1;
    return core[key];
  },

  // ==================== 命中效果 ====================
  hitBrick(side, ball, brick) {
    const s = this.state;
    const info = CFG.BALL_TYPES[ball.type];
    const color = info.color;
    const dmg = ball.baseDmg;
    const li = Math.min(ball.lvl, 3) - 1;
    const proc = this.canProc(side, ball.coreId);
    Sfx.hit();
    this.damageBrick(side, brick, dmg, color, ball, false, side.isAI);

    const bx = brick.x + brick.w / 2, by = brick.y + brick.h / 2;

    const splash = (radius, pct, extra) => {
      s.rings.push({ x: bx, y: by, r: 8, max: radius, t: 0, life: 0.32, color });
      if (!proc) return;
      for (const k of [...side.bricks]) {
        if (k === brick || k.hp <= 0) continue;
        const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
        if ((kx - bx) ** 2 + (ky - by) ** 2 <= radius * radius) {
          this.damageBrick(side, k, dmg * pct, color, ball, true, side.isAI);
          if (extra) extra(k);
        }
      }
    };
    const chain = (n, pct, range, extra) => {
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
        if (proc) {
          this.damageBrick(side, o.k, dmg * pct, color, ball, true, side.isAI);
          if (extra) extra(o.k);
        }
        px = o.kx; py = o.ky;
      }
      return targets;
    };

    switch (ball.type) {
      case 'fire': {
        splash(CFG.FIRE_RADIUS[li], CFG.FIRE_SPLASH_PCT[li]);
        if (ball.lvl === 3) {
          const n = this.bumpCore(side, ball.coreId, 'novaCount');
          if (n && n % CFG.FIRE_NOVA_EVERY === 0) {
            splash(CFG.FIRE_NOVA_RADIUS, CFG.FIRE_NOVA_PCT);
            s.shake = Math.max(s.shake, 7);
            if (!side.isAI) this.addText(bx, by - 14, '超级爆炸!', '#ff8a3c', 15);
            Sfx.nova();
          }
        }
        break;
      }
      case 'thunder':
        chain(CFG.THUNDER_CHAINS[li], CFG.THUNDER_PCT[li], CFG.THUNDER_RANGE);
        if (ball.lvl === 3) {
          const n = this.bumpCore(side, ball.coreId, 'stormCount');
          if (n && n % CFG.THUNDER_STORM_HITS === 0) this.stormBolt(side, ball);
        }
        break;
      case 'ice': {
        this.addChill(brick, CFG.ICE_CHILL[li]);
        const rad = CFG.ICE_SPLASH_RADIUS[li];
        if (rad > 0) {
          for (const k of side.bricks) {
            if (k === brick || k.hp <= 0) continue;
            const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
            if ((kx - bx) ** 2 + (ky - by) ** 2 <= rad * rad) {
              this.addChill(k, CFG.ICE_CHILL[li] * 0.6);
            }
          }
          s.rings.push({ x: bx, y: by, r: 6, max: rad, t: 0, life: 0.3, color });
        }
        if (ball.lvl === 3) {
          const n = this.bumpCore(side, ball.coreId, 'freezeCount');
          if (n && n % CFG.ICE_FREEZE_HITS === 0) this.freezeRow(side, brick);
        }
        break;
      }
      case 'plasma':
        splash(CFG.PLASMA_RADIUS, CFG.PLASMA_PCT);
        chain(CFG.PLASMA_CHAINS, CFG.THUNDER_PCT[1], CFG.THUNDER_RANGE);
        s.shake = Math.max(s.shake, 4);
        break;
      case 'steam':
        splash(CFG.STEAM_RADIUS, CFG.STEAM_PCT, (k) => { k.pushSteps = 1; });
        brick.pushSteps = 1;
        break;
      case 'frost': {
        this.applyFrost(brick, 1);
        chain(CFG.FROST_CHAINS, CFG.FROST_PCT, CFG.THUNDER_RANGE, (k) => {
          this.addChill(k, CFG.FROST_CHILL_CHAIN);
        });
        if (!side.isAI) this.addText(bx, by - 10, '冻结', '#7ecbff', 12);
        break;
      }
    }
  },

  addChill(k, v) {
    k.chill = (k.chill || 0) + v;
    while (k.chill >= CFG.ICE_CHILL_CAP) {
      k.chill -= CFG.ICE_CHILL_CAP;
      k.freezeTurns = Math.max(k.freezeTurns || 0, 1);
    }
  },

  applyFrost(k) {
    if (k.tier === 'boss') {
      k.frostGauge = (k.frostGauge || 0) + CFG.FROST_BOSS_GAUGE;
      if (k.frostGauge >= CFG.FROST_BOSS_NEED) {
        k.frostGauge = 0;
        k.freezeTurns = Math.max(k.freezeTurns || 0, 1);
      }
    } else {
      k.freezeTurns = Math.max(k.freezeTurns || 0, 1);
    }
  },

  freezeRow(side, brick) {
    for (const k of side.bricks) {
      if (k.row !== brick.row || k.hp <= 0) continue;
      if (k.tier === 'boss') {
        k.bossFreezeHits = (k.bossFreezeHits || 0) + 1;
        if (k.bossFreezeHits >= 2) {
          k.freezeTurns = Math.max(k.freezeTurns || 0, 1);
          k.bossFreezeHits = 0;
        }
      } else {
        k.freezeTurns = Math.max(k.freezeTurns || 0, 1);
      }
    }
    this.addText(this.W / 2, brick.y + brick.h / 2, '❄️ 整排冻结', '#7ecbff', 15);
    Sfx.freeze();
  },

  stormBolt(side, ball) {
    const alive = side.bricks.filter((k) => k.hp > 0);
    if (!alive.length) return;
    alive.sort((a, b) => b.hp - a.hp);
    const k = alive[0];
    const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
    this.state.bolts.push(this.makeBolt(ball.x, ball.y, kx, ky));
    this.damageBrick(side, k, ball.baseDmg * CFG.THUNDER_STORM_MUL, '#ffd23c', ball, true, side.isAI);
    if (!side.isAI) this.addText(kx, ky - 12, '雷神追击!', '#ffd23c', 12);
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
    const dealt = Math.min(dmg, k.hp);
    k.hp -= dmg;
    k.flash = 1;
    if (!k.isRaid && k.maxHp > 0) {
      const value = CFG.THREAT_VALUE[k.tier] || 1;
      side.roundStats.threatRemoved += (dealt / k.maxHp) * value;
    }
    if (!silent) {
      k.dmgBuf = (k.dmgBuf || 0) + dmg;
      k.dmgColor = color;
      k.dmgSub = isSub;
    }
    if (k.hp <= 0) this.killBrick(side, k);
  },

  flushDmgText(side, k, dt, force) {
    if (!k.dmgBuf) return;
    k.dmgWait = (k.dmgWait || 0) + (typeof dt === 'number' ? dt : 0.016);
    if (!force && k.dmgWait < 0.1) return;
    if (!side.isAI) {
      this.addText(
        k.x + k.w / 2 + rand(-8, 8), k.y + rand(-2, 4),
        '-' + Math.max(1, Math.round(k.dmgBuf)), k.dmgColor || '#fff', k.dmgSub ? 10 : 12.5
      );
    }
    k.dmgBuf = 0;
    k.dmgWait = 0;
  },

  // ==================== 敌军生成 ====================
  spawnWave(round) {
    const s = this.state;
    const r = Math.max(1, round);
    const bw = this.brickW();
    const [lo, hi] = CFG.perRow(r);
    const cols = shuffle([...Array(CFG.BOARD_COLS).keys()]);
    const layout = cols.slice(0, randInt(lo, hi)).map((c) => ({
      c,
      elite: rng() < CFG.eliteP(r),
      roll: rand(0.92, 1.12),
    }));
    const mul = r > CFG.ROUND_LIMIT ? 1 + (r - CFG.ROUND_LIMIT) * 0.25 : 1;

    for (const side of this.sides()) {
      if (side.bricks.length >= CFG.MAX_BRICKS) continue;
      for (const u of layout) {
        if (this.occupied(side, u.c, 0)) continue;
        const hp = Math.max(1, Math.round(CFG.brickHp(r) * mul * (u.elite ? CFG.ELITE_HP_MUL : 1) * u.roll));
        this.addBrick(side, u.c, 0, u.elite ? 'elite' : 'normal', hp, false);
      }
      if (side.pendingRaid > 0) {
        this.spawnRaid(side, side.pendingRaid);
        side.pendingRaid = 0;
      }
    }
    if (CFG.BOSS_ROUNDS.includes(r)) {
      for (const side of this.sides()) this.spawnBoss(side, r);
      Sfx.boss();
      this.hooks.boss && this.hooks.boss();
    }
    for (const side of this.sides()) this.syncBrickGeom(side, true);
  },

  spawnRaid(side, n) {
    const r = Math.max(1, this.state.round + (this.state.phase === 'resolve' ? 1 : 0));
    const cols = shuffle([...Array(CFG.BOARD_COLS).keys()]);
    let spawned = 0;
    for (const c of cols) {
      if (spawned >= n) break;
      if (this.occupied(side, c, 0)) continue;
      const hp = Math.max(1, Math.round(CFG.brickHp(r) * CFG.RAID_HP_MUL));
      this.addBrick(side, c, 0, 'normal', hp, true);
      spawned++;
    }
    this.state.shake = Math.max(this.state.shake, 5);
    Tele.log('raid_spawned', { side: side.key, n: spawned });
    this.hooks.raidSpawned && this.hooks.raidSpawned(side.key, spawned);
  },

  spawnBoss(side, round) {
    const r = round || this.state.round;
    let col = -1;
    for (let tries = 0; tries < 8; tries++) {
      const c = randInt(0, CFG.BOARD_COLS - 2);
      if (!this.occupied(side, c, 0) && !this.occupied(side, c + 1, 0)) { col = c; break; }
    }
    if (col < 0) return;
    const hp = Math.max(20, Math.round(CFG.brickHp(r) * CFG.BOSS_HP_MUL));
    this.addBrick(side, col, 0, 'boss', hp, false);
  },

  addBrick(side, col, row, tier, hp, isRaid) {
    const b = {
      id: uid(), col, row, visualRow: row,
      x: 0, y: 0, w: 0, h: 0,
      hp, maxHp: hp, tier, isRaid: !!isRaid,
      chill: 0, freezeTurns: 0, pushSteps: 0, frostGauge: 0,
      flash: 0, spawnT: 0, willBreach: false,
    };
    const g = this.brickGeom(side, b);
    b.x = g.x; b.y = g.y; b.w = g.w; b.h = g.h;
    side.bricks.push(b);
  },

  killBrick(side, k) {
    const s = this.state;
    this.flushDmgText(side, k, 0, true);
    this.removeBrick(side, k);
    side.kills++;
    const n = (k.tier === 'boss' ? 28 : 10) * (side.isAI ? 0.35 : 1);
    this.burst(k, k.tier === 'boss' ? '#ff6242' : k.isRaid ? '#ff8d3c' : k.tier === 'elite' ? '#a06bff' : '#5b6f9e', n);
    if (k.tier === 'boss') {
      s.shake = Math.max(s.shake, 9);
      s.hitstop = Math.max(s.hitstop, 0.09);
      if (!side.isAI) vibe([40, 50, 60]);
    }
    Sfx.pop();
  },

  burst(k, color, n) {
    const s = this.state;
    for (let i = 0; i < n; i++) {
      s.parts.push({
        x: k.x + rand(0, k.w || 20), y: k.y + rand(0, k.h || 16),
        vx: rand(-150, 150), vy: rand(-180, 60),
        size: rand(2, 5.5), color: rng() < 0.3 ? '#ffffff' : color,
        t: 0, life: rand(0.35, 0.65),
      });
    }
  },

  removeBrick(side, k) {
    const i = side.bricks.indexOf(k);
    if (i >= 0) side.bricks.splice(i, 1);
  },

  // ==================== 特效 ====================
  addText(x, y, txt, color, size) {
    const s = this.state;
    s.texts.push({ x, y, txt, color, size, t: 0, life: 0.65 });
    if (s.texts.length > 90) s.texts.splice(0, s.texts.length - 90);
  },

  updateFx(dt) {
    const s = this.state;
    for (const t of s.texts) { t.t += dt; t.y -= 42 * dt; }
    s.texts = s.texts.filter((t) => t.t < t.life);
    for (const p of s.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; }
    s.parts = s.parts.filter((p) => p.t < p.life);
    if (s.parts.length > 380) s.parts.splice(0, s.parts.length - 380);
    for (const b of s.bolts) b.t += dt;
    s.bolts = s.bolts.filter((b) => b.t < b.life);
    for (const r of s.rings) r.t += dt;
    s.rings = s.rings.filter((r) => r.t < r.life);
    for (const f of s.flyers) f.t += dt;
    s.flyers = s.flyers.filter((f) => f.t < f.life);
    for (const b of s.beams) b.t += dt;
    s.beams = s.beams.filter((b) => b.t < b.life);
    for (const c of s.comets) c.t += dt;
    s.comets = s.comets.filter((c) => c.t < c.life);
    for (const side of this.sides()) {
      for (const c of side.cores) if (c && c.pulse > 0) c.pulse = Math.max(0, c.pulse - dt * 1.6);
    }
    if (s.phase !== 'resolve') {
      s.momentumShown += (s.momentum - s.momentumShown) * Math.min(1, dt * 8);
    }
  },

  endMatch(loserSide) {
    const s = this.state;
    if (s.phase === 'over') return;
    s.phase = 'over';
    s.result = loserSide.key === 'p' ? 'lose' : 'win';
    if (s.round > s.best) {
      s.best = s.round;
      try { localStorage.setItem('tnb_best_round', String(s.best)); } catch (e) {}
    }
    Tele.log('match_end', {
      result: s.result,
      round: s.round,
      firstTier2: s.p.firstTier2, firstCapstone: s.p.firstCapstone,
      cores: s.p.cores.map((c) => (c ? c.type + c.lvl : '-')),
      momentum: s.momentum,
    });
    if (s.result === 'win') { Sfx.win(); vibe([60, 40, 60, 40, 120]); }
    else { Sfx.over(); vibe(200); }
    this.hooks.gameover && this.hooks.gameover(s.result);
  },
};

function sPhaseSnap(phase) {
  return phase !== 'resolve';
}

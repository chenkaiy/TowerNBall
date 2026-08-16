// ============================================================
//  TowerNBall V2 核心逻辑
//  PREPARE（选球构筑，战斗完全暂停） → COMBAT（只操作板子） → RESOLVE（攻势结算）
//  四炮口 cores / 每轮发射回收 projectiles / 全局专注 / 三颗心 / 战势槽
// ============================================================

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const vibe = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
let _uid = 1;
const uid = () => _uid++;

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- 埋点：本地记录，window.exportTelemetry() 导出 ----------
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
    sign: key === 'p' ? 1 : -1,        // +1 = 己方在下半场
    cores: Array(CFG.CORES).fill(null),
    projectiles: [],
    bricks: [],
    paddle: { x: 0, tx: 0, flash: 0 },
    focus: 0,
    hearts: CFG.HEARTS,
    invulnUntil: -99,
    meter: 0,
    raidWarnT: 0,
    pendingRaid: 0,
    raidAlive: 0,
    perfectStreak: 0,
    catches: 0, perfects: 0, kills: 0,
    firstTier2: 0, firstCapstone: 0,
    aiCatchRoll: true,
    yMin: 0, yMax: 0, dangerY: 0, paddleY: 0,
  };
}

const Game = {
  state: null,
  W: 390,
  H: 620,
  keys: { left: false, right: false },
  hooks: {},

  // ==================== 初始化 ====================
  reset() {
    let best = 0;
    try { best = +(localStorage.getItem('tnb_best_round') || 0); } catch (e) {}
    Tele.reset();
    this.state = {
      phase: 'menu',            // menu | prepare | combat | resolve | over
      result: null,
      round: 0,
      sudden: false,
      prepareT: 0,
      combatT: 0,
      resolveT: 0,
      launchT: 0,
      spawnLeft: 0, spawnTimer: 0, spawnInterval: 0,
      draft: null,
      bag: [],
      dryStreak: 0,
      p: makeSide('p'),
      e: makeSide('e'),
      texts: [], parts: [], bolts: [], rings: [], comets: [], flyers: [],
      shake: 0,
      hitstop: 0,
      time: 0,
      best,
    };
    this.layout();
    for (const side of this.sides()) side.paddle.x = side.paddle.tx = this.W / 2;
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
    p.paddleY = p.yMax - CFG.PADDLE_OFF;
    e.yMin = CFG.TOP_BAR;
    e.yMax = mid - CFG.RIFT_PAD;
    e.dangerY = e.yMin + CFG.DANGER_PAD;
    e.paddleY = e.yMin + CFG.PADDLE_OFF;
  },

  resize(W, H) {
    const s = this.state;
    if (s && this.W && this.H && W > 0 && H > 0) {
      const rx = W / this.W, ry = H / this.H;
      for (const side of this.sides()) {
        for (const b of side.projectiles) { b.x *= rx; b.y *= ry; }
        for (const k of side.bricks) { k.x *= rx; k.y *= ry; k.w *= rx; }
        side.paddle.x *= rx; side.paddle.tx *= rx;
      }
    }
    if (W > 0) this.W = W;
    if (H > 0) this.H = H;
    this.layout();
  },

  brickW() {
    return (this.W - 2 * CFG.BRICK_MARGIN - (CFG.BRICK_COLS - 1) * CFG.BRICK_GAP) / CFG.BRICK_COLS;
  },
  paddleW() { return CFG.PADDLE_W; },

  ballSpeed(side) {
    const h = side.yMax - side.yMin;
    return clamp(h / CFG.BALL_CROSS, CFG.BALL_SPEED_MIN, CFG.BALL_SPEED_MAX);
  },

  // 炮口在战场下沿（AI 在上沿），弹珠从这里发射、回合结束吸回这里
  cannonPos(side, i) {
    const pad = 34;
    const step = (this.W - pad * 2) / (CFG.CORES - 1);
    return {
      x: pad + step * i,
      y: side.key === 'p' ? this.H - CFG.BOT_BAR + 42 : CFG.TOP_BAR - 18,
    };
  },
  cannonR(side) { return side.isAI ? 13 : 17; },

  // ==================== 对局流程 ====================
  startMatch() {
    const s = this.state;
    if (s.phase !== 'menu') return false;
    Tele.log('match_start', {});
    this.beginPrepare(1);
    return true;
  },

  beginPrepare(round) {
    const s = this.state;
    s.round = round;
    s.phase = 'prepare';
    s.prepareT = CFG.PREPARE_TIME;
    s.sudden = round > CFG.ROUND_LIMIT;

    for (const side of this.sides()) {
      side.projectiles.length = 0;
      side.raidAlive = side.bricks.filter((b) => b.isRaid).length;
    }

    // 骤死阶段不再发牌，直接开打
    if (s.sudden) {
      s.draft = null;
      Tele.log('round_start', { sudden: true });
      this.hooks.roundStart && this.hooks.roundStart(round, false, true);
      this.beginCombat();
      return;
    }

    this.rollDraft();
    Tele.log('round_start', { boss: CFG.BOSS_ROUNDS.includes(round) });
    Tele.log('draft_shown', { cards: s.draft.cards.slice() });
    this.hooks.roundStart && this.hooks.roundStart(round, CFG.BOSS_ROUNDS.includes(round), false);
    this.hooks.draftReady && this.hooks.draftReady(s.draft);
  },

  // ---------- 袋随机：一袋每种元素各 2 张，抽空重装，双方同一结果 ----------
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

    // 只有"基础一级球"才是能靠抽牌推进的材料，终极球不参与保底
    const own1 = s.p.cores.filter((c) => c && c.lvl === 1 && CFG.isBase(c.type));
    const canUpgrade = () => own1.some((c) => cards.includes(c.type));
    const force = (type) => { cards[randInt(0, cards.length - 1)] = type; };

    // 教学局半脚本：第 2 轮一定能升二阶，第 3 轮一定见到新元素
    if (s.round === 2 && own1.length && !canUpgrade()) force(own1[0].type);
    if (s.round === 3) {
      const ownTypes = new Set(s.p.cores.filter(Boolean).map((c) => c.type));
      const fresh = CFG.BASE.filter((t) => !ownTypes.has(t));
      if (fresh.length && cards.every((t) => ownTypes.has(t))) force(pick(fresh));
    }

    // 保底一：满炮口且没有任何一张能合成，等于这轮无解
    if (this.firstEmpty(s.p) < 0 && own1.length && !canUpgrade()) force(pick(own1).type);

    // 保底二：连续两轮抽不到能升级的元素，第三轮强制给
    const dry = own1.length > 0 && !canUpgrade();
    if (dry && s.dryStreak >= 1) { force(pick(own1).type); s.dryStreak = 0; }
    else s.dryStreak = dry ? s.dryStreak + 1 : 0;

    s.draft = {
      cards,
      stage: 'choose',      // choose | replace | reveal | evolve | ready
      t: 0,
      pick: -1,
      pendingType: null,
      replaceTargets: [],
      aiPick: this.aiPickDraft(s.e, cards),   // AI 的决定在发牌时就已确定
      aiRevealed: false,
      aiResult: null,
      options: [],
      shownAt: s.time,
    };
  },

  // ---------- 玩家选球 ----------
  chooseDraft(i) {
    const s = this.state;
    const d = s.draft;
    if (!d || d.stage !== 'choose') return null;
    const type = d.cards[i];
    if (!type) return null;

    d.pick = i;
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

  // 一级球入炮口：同类一级自动升二阶 → 空炮口 → 否则要求替换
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
    // 终极球不参与普通替换
    const targets = [];
    g.forEach((c, i) => { if (c && !CFG.isCapstone(c)) targets.push(i); });
    return { needReplace: true, targets };
  },

  firstEmpty(side) { return side.cores.findIndex((c) => !c); },

  // ---------- 进化：两个二阶 → 纯系三级 / 融合终极 ----------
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
    // 两个炮口的能量飞向结果炮口，让"融合"这件事被看见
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

  // 位置没有策略价值，就不让玩家整理 —— 自动紧凑排列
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

  // ---------- 揭示 AI 的选择 ----------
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

    // AI 也做进化决策
    const opts = this.evolutionOptions(e);
    if (opts.length && Math.random() < CFG.AI.evolve) {
      const fuse = opts.filter((o) => o.kind === 'fuse');
      const pure = opts.filter((o) => o.kind === 'pure');
      let choice;
      if (fuse.length && pure.length) choice = Math.random() < CFG.AI.fusePref ? pick(fuse) : pick(pure);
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
    cards.forEach((type, i) => {
      let sc = rand(0, 1.6);
      const same1 = side.cores.some((c) => c && c.type === type && c.lvl === 1);
      const same2 = side.cores.filter((c) => c && c.type === type && c.lvl === 2).length;
      if (same1) sc += 10;                                  // 立刻升二阶
      else if (empty) sc += 4;
      else sc -= 6;                                         // 得挤掉已有球
      if (same2) sc += 1.5;                                 // 铺向纯系三级
      const others = side.cores.filter((c) => c && c.lvl === 2 && c.type !== type).length;
      if (others) sc += 1.2;                                // 铺向融合
      if (sc > bestScore) { bestScore = sc; bestI = i; }
    });
    return Math.random() < CFG.AI.greedy ? bestI : randInt(0, cards.length - 1);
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

  // ---------- 进入战斗 ----------
  beginCombat() {
    const s = this.state;
    s.phase = 'combat';
    s.combatT = CFG.COMBAT_TIME;
    s.launchT = CFG.LAUNCH_FLASH;
    s.draft = null;

    const rows = CFG.rowsInRound(Math.min(s.round, CFG.ROUND_LIMIT + 4));
    s.spawnLeft = rows;
    s.spawnTimer = 0.5;
    s.spawnInterval = CFG.COMBAT_TIME / (rows + 0.8);

    for (const side of this.sides()) {
      this.launchProjectiles(side);
      if (side.pendingRaid > 0) {
        this.spawnRaid(side, side.pendingRaid);
        side.pendingRaid = 0;
      }
    }
    if (CFG.BOSS_ROUNDS.includes(s.round)) {
      for (const side of this.sides()) this.spawnBoss(side);
      Sfx.boss();
      this.hooks.boss && this.hooks.boss();
    }
    Tele.log('combat_start', { cores: s.p.cores.map((c) => (c ? c.type + c.lvl : '-')) });
    Sfx.launch();
    this.hooks.combatStart && this.hooks.combatStart();
  },

  launchProjectiles(side) {
    side.projectiles.length = 0;
    const speed = this.ballSpeed(side);
    side.cores.forEach((core, i) => {
      if (!core) return;
      const n = CFG.coreShots(core);
      const pos = this.cannonPos(side, i);
      for (let k = 0; k < n; k++) {
        const spread = n > 1 ? (k - (n - 1) / 2) * CFG.SATELLITE_SPREAD : 0;
        const a = spread + rand(-0.12, 0.12);
        side.projectiles.push({
          id: uid(), coreId: core.id, slot: i, sat: k,
          type: core.type, lvl: core.lvl,
          x: pos.x, y: pos.y,
          vx: Math.sin(a) * speed,
          vy: -side.sign * Math.cos(a) * speed,
          speed,
          r: CFG.coreRadius(core),
          baseDmg: CFG.coreDmg(core),
          trail: [], immune: {}, tt: 0,
          padCd: 0, boost: 0, spin: rand(0, 6.2),
          novaCount: 0, freezeCount: 0,
          born: 0, docking: false,
          aiRolled: false, aiCatch: true,
        });
      }
    });
  },

  // ==================== 主更新 ====================
  update(dt) {
    const s = this.state;
    if (!s) return;

    if (s.hitstop > 0) { s.hitstop -= dt; dt *= 0.2; }
    s.time += dt;
    s.shake = Math.max(0, s.shake - dt * 26);
    s.launchT = Math.max(0, s.launchT - dt);
    this.updateFx(dt);

    if (s.phase === 'over' || s.phase === 'menu') return;

    // 预警计时在任何阶段都走，让因果链跨阶段可见
    for (const side of this.sides()) {
      if (side.raidWarnT > 0) {
        side.raidWarnT -= dt;
        if (side.raidWarnT <= 0) {
          const foe = this.other(side);
          foe.pendingRaid = CFG.RAID_UNITS(s.round);
          Tele.log('raid_queued', { from: side.key, n: foe.pendingRaid });
          this.hooks.raidIncoming && this.hooks.raidIncoming(foe.key, foe.pendingRaid);
        }
      }
    }

    if (s.phase === 'prepare') { this.updatePrepare(dt); return; }

    if (s.phase === 'resolve') {
      this.updateDocking(dt);
      s.resolveT -= dt;
      if (s.resolveT <= 0) this.beginPrepare(s.round + 1);
      return;
    }

    // ---- COMBAT ----
    this.updatePlayerPaddle(dt);
    this.updateAIPaddle(dt);
    for (const side of this.sides()) {
      side.focus = Math.max(0, side.focus - CFG.FOCUS_DECAY * dt);
      this.updateProjectiles(side, dt);
    }

    s.combatT -= dt;
    if (s.spawnLeft > 0) {
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        this.spawnRowBoth();
        s.spawnLeft--;
        s.spawnTimer = s.spawnInterval;
      }
    }

    this.updateBricks(s.p, dt);
    if (s.phase !== 'combat') return;
    this.updateBricks(s.e, dt);
    if (s.phase !== 'combat') return;

    this.updateComets(dt);
    if (s.combatT <= 0) this.beginResolve();
  },

  updatePrepare(dt) {
    const s = this.state, d = s.draft;
    if (!d) return;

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
      if (d.t <= 0) this.beginCombat();
    }
  },

  beginResolve() {
    const s = this.state;
    s.phase = 'resolve';
    s.resolveT = CFG.RESOLVE_TIME;
    for (const side of this.sides()) {
      for (const p of side.projectiles) { p.docking = true; p.dockT = 0; }
    }
    Tele.log('combat_end', {
      pHearts: s.p.hearts, eHearts: s.e.hearts,
      pLeft: s.p.bricks.length, eLeft: s.e.bricks.length,
    });
    this.hooks.resolveStart && this.hooks.resolveStart();
  },

  updateDocking(dt) {
    for (const side of this.sides()) {
      for (let i = side.projectiles.length - 1; i >= 0; i--) {
        const p = side.projectiles[i];
        const pos = this.cannonPos(side, p.slot);
        p.dockT = (p.dockT || 0) + dt;
        const f = Math.min(1, p.dockT / (CFG.RESOLVE_TIME * 0.8));
        p.x += (pos.x - p.x) * Math.min(1, dt * 9);
        p.y += (pos.y - p.y) * Math.min(1, dt * 9);
        p.dockScale = 1 - f * 0.85;
        if (f >= 1) side.projectiles.splice(i, 1);
      }
    }
  },

  // ==================== 板子 ====================
  setPaddleX(x) {
    const s = this.state;
    if (!s || s.phase !== 'combat') return;   // 战斗时才允许操作板子
    const hw = this.paddleW() / 2;
    s.p.paddle.tx = clamp(x, hw, this.W - hw);
    s.p.paddle.x = s.p.paddle.tx;
  },

  updatePlayerPaddle(dt) {
    const p = this.state.p;
    const hw = this.paddleW() / 2;
    let dir = 0;
    if (this.keys.left) dir -= 1;
    if (this.keys.right) dir += 1;
    if (dir !== 0) p.paddle.tx = clamp(p.paddle.tx + dir * CFG.PADDLE_SPEED * dt, hw, this.W - hw);
    p.paddle.tx = clamp(p.paddle.tx, hw, this.W - hw);
    p.paddle.x += (p.paddle.tx - p.paddle.x) * Math.min(1, dt * 22);
    p.paddle.flash = Math.max(0, p.paddle.flash - dt * 4);
  },

  updateAIPaddle(dt) {
    const e = this.state.e;
    const hw = this.paddleW() / 2;
    let target = null, bestT = Infinity;

    for (const b of e.projectiles) {
      const toward = b.vy * e.sign < 0;
      if (!toward) { b.aiRolled = false; continue; }
      if (!b.aiRolled) {
        b.aiRolled = true;
        b.aiCatch = Math.random() < CFG.AI.catch;
        // 瞄准误差：不给 AI 永远板心接球的特权，完美率才接近人类
        b.aiErr = rand(-1, 1) * hw * CFG.AI.aimError;
      }
      const t = Math.abs(b.y - e.paddleY) / (Math.abs(b.vy) || 1);
      if (t < bestT) { bestT = t; target = b; }
    }

    if (target) {
      let px = target.x + target.vx * bestT;
      if (px < 0) px = -px;
      else if (px > this.W) px = 2 * this.W - px;
      px += target.aiCatch ? target.aiErr : (target.x < this.W / 2 ? 1 : -1) * (hw * 2 + 30);
      e.paddle.tx = clamp(px, hw, this.W - hw);
    }
    const step = CFG.AI.paddleSpeed * dt;
    e.paddle.x += clamp(e.paddle.tx - e.paddle.x, -step, step);
    e.paddle.x = clamp(e.paddle.x, hw, this.W - hw);
    e.paddle.flash = Math.max(0, e.paddle.flash - dt * 4);
  },

  tryPaddle(side, b) {
    if (b.padCd > 0) return false;
    const plane = side.paddleY - side.sign * (CFG.PADDLE_H / 2);
    if (b.vy * side.sign <= 0) return false;
    const reached = side.sign > 0 ? (b.y + b.r >= plane) : (b.y - b.r <= plane);
    if (!reached) return false;

    const hw = this.paddleW() / 2 + CFG.MAGNET_PX;
    const off = (b.x - side.paddle.x) / hw;
    if (Math.abs(off) > 1) return false;      // 漏接：外墙弹回，只损失机会不扣血

    const a = clamp(off, -1, 1) * CFG.PADDLE_MAX_ANGLE;
    const perfect = Math.abs(off) <= CFG.PERFECT_ZONE;
    b.vx = Math.sin(a) * b.speed;
    b.vy = -side.sign * Math.cos(a) * b.speed;
    b.y = plane - side.sign * (b.r + 1);
    b.padCd = 0.12;
    b.boost = perfect ? 0.35 : 0;

    const gain = perfect ? CFG.FOCUS_PERFECT : CFG.FOCUS_NORMAL;
    side.focus = Math.min(CFG.FOCUS_MAX, side.focus + gain);
    side.catches++;
    side.paddle.flash = 1;

    if (perfect) {
      side.perfects++;
      side.perfectStreak++;
      if (side.perfectStreak % CFG.PERFECT_STREAK_FOR_METER === 0) this.addMeter(side, 1);
      // 雷神球：完美接球追加一次雷击
      if (b.type === 'thunder' && b.lvl === 3) this.perfectBolt(side, b);
    } else {
      side.perfectStreak = 0;
    }

    const color = CFG.BALL_TYPES[b.type].color;
    const s = this.state;
    const puff = side.isAI ? 0 : (perfect ? 10 : 5);
    for (let i = 0; i < puff; i++) {
      s.parts.push({
        x: b.x, y: side.paddleY, vx: rand(-90, 90), vy: -side.sign * rand(30, 150),
        size: rand(1.5, 3.5), color: perfect ? '#ffffff' : color, t: 0, life: rand(0.2, 0.4),
      });
    }
    if (!side.isAI) {
      Tele.log(perfect ? 'perfect_catch' : 'catch', { focus: Math.round(side.focus) });
      this.addText(b.x, side.paddleY - 18, perfect ? `完美 +${gain}` : `+${gain}`,
        perfect ? '#ffd23c' : '#9fe8ff', perfect ? 14 : 11);
      if (perfect) { Sfx.perfect(); vibe(18); } else Sfx.katch();
    }
    return true;
  },

  perfectBolt(side, b) {
    const alive = side.bricks.filter((k) => k.hp > 0);
    if (!alive.length) return;
    const k = alive[randInt(0, alive.length - 1)];
    const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
    this.state.bolts.push(this.makeBolt(b.x, b.y, kx, ky));
    this.damageBrick(side, k, this.projDmg(side, b) * CFG.THUNDER_PERFECT_BOLT, '#ffd23c', b, true, false);
    if (!side.isAI) this.addText(kx, ky - 12, '雷神追击!', '#ffd23c', 12);
  },

  // ==================== 弹珠 ====================
  projDmg(side, p) {
    return p.baseDmg * (1 + CFG.FOCUS_DMG_MAX * (side.focus / CFG.FOCUS_MAX));
  },

  updateProjectiles(side, dt) {
    const s = this.state;
    for (const b of side.projectiles) {
      b.born += dt;
      b.spin += dt * (2 + b.lvl * 0.5);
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

      // 中线：硬墙
      if (side.sign > 0) {
        if (b.y < side.yMin + b.r) { b.y = side.yMin + b.r; b.vy = Math.abs(b.vy); }
      } else if (b.y > side.yMax - b.r) { b.y = side.yMax - b.r; b.vy = -Math.abs(b.vy); }

      this.tryPaddle(side, b);

      // 外墙：漏接照常弹回
      if (side.sign > 0) {
        if (b.y > side.yMax - b.r) { b.y = side.yMax - b.r; b.vy = -Math.abs(b.vy); }
      } else if (b.y < side.yMin + b.r) { b.y = side.yMin + b.r; b.vy = Math.abs(b.vy); }

      const minVy = spd * CFG.MIN_VY_RATIO;
      if (Math.abs(b.vy) < minVy) {
        b.vy = (b.vy >= 0 ? 1 : -1) * minVy;
        const nv = Math.hypot(b.vx, b.vy) || 1;
        b.vx = (b.vx / nv) * spd; b.vy = (b.vy / nv) * spd;
      }

      for (const k of side.bricks) {
        if (k.hp <= 0) continue;
        const cx = clamp(b.x, k.x, k.x + k.w);
        const cy = clamp(b.y, k.y, k.y + k.h);
        const ddx = b.x - cx, ddy = b.y - cy;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > b.r * b.r) continue;
        if ((b.immune[k.id] || 0) > s.time) continue;
        b.immune[k.id] = s.time + CFG.HIT_COOLDOWN;

        let nx, ny;
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2); nx = ddx / d; ny = ddy / d;
        } else {
          const dl = b.x - k.x, dr = k.x + k.w - b.x, du = b.y - k.y, db = k.y + k.h - b.y;
          const m = Math.min(dl, dr, du, db);
          nx = m === dl ? -1 : m === dr ? 1 : 0;
          ny = m === du ? -1 : (m === db && nx === 0) ? 1 : 0;
          if (nx === 0 && ny === 0) ny = -1;
        }
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; }
        b.x = cx + nx * (b.r + 0.5);
        b.y = cy + ny * (b.r + 0.5);

        this.hitBrick(side, b, k);
        break;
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
    const info = CFG.BALL_TYPES[ball.type];
    const color = info.color;
    const dmg = this.projDmg(side, ball);
    const li = ball.lvl - 1;
    Sfx.hit();
    this.damageBrick(side, brick, dmg, color, ball, false, side.isAI);

    const bx = brick.x + brick.w / 2, by = brick.y + brick.h / 2;

    const splash = (radius, pct, extra) => {
      s.rings.push({ x: bx, y: by, r: 8, max: radius, t: 0, life: 0.32, color });
      for (const k of [...side.bricks]) {
        if (k === brick || k.hp <= 0) continue;
        const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
        if ((kx - bx) ** 2 + (ky - by) ** 2 <= radius * radius) {
          this.damageBrick(side, k, dmg * pct, color, ball, true, side.isAI);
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
        this.damageBrick(side, o.k, dmg * pct, color, ball, true, side.isAI);
        px = o.kx; py = o.ky;
      }
      return targets;
    };
    const slow = (k, dur) => { k.slowUntil = Math.max(k.slowUntil, s.time + dur); };

    switch (ball.type) {
      case 'fire': {
        splash(CFG.FIRE_RADIUS[li], CFG.FIRE_SPLASH_PCT[li]);
        if (ball.lvl === 3) {
          ball.novaCount++;
          if (ball.novaCount % CFG.FIRE_NOVA_EVERY === 0) {
            splash(CFG.FIRE_NOVA_RADIUS, CFG.FIRE_NOVA_PCT);
            s.shake = Math.max(s.shake, 7);
            this.addText(bx, by - 14, '超级爆炸!', '#ff8a3c', 15);
            Sfx.nova();
          }
        }
        break;
      }
      case 'thunder':
        chain(CFG.THUNDER_CHAINS[li], CFG.THUNDER_PCT[li], CFG.THUNDER_RANGE);
        break;
      case 'ice': {
        slow(brick, CFG.ICE_DUR[li]);
        const r = CFG.ICE_SPLASH_RADIUS[li];
        if (r > 0) {
          for (const k of side.bricks) {
            if (k === brick || k.hp <= 0) continue;
            const kx = k.x + k.w / 2, ky = k.y + k.h / 2;
            if ((kx - bx) ** 2 + (ky - by) ** 2 <= r * r) slow(k, CFG.ICE_DUR[li] * 0.7);
          }
          s.rings.push({ x: bx, y: by, r: 6, max: r, t: 0, life: 0.3, color });
        }
        if (ball.lvl === 3) {
          ball.freezeCount++;
          if (ball.freezeCount % CFG.ICE_FREEZE_HITS === 0) {
            for (const k of side.bricks) {
              if (Math.abs((k.y + k.h / 2) - by) <= CFG.BRICK_H) {
                k.stunUntil = s.time + CFG.ICE_FREEZE_DUR;
                slow(k, CFG.ICE_DUR[li]);
              }
            }
            this.addText(this.W / 2, by, '❄️ 整排冻结', '#7ecbff', 15);
            Sfx.freeze();
          }
        }
        break;
      }
      case 'plasma':
        splash(CFG.PLASMA_RADIUS, CFG.PLASMA_PCT);
        chain(CFG.PLASMA_CHAINS, CFG.THUNDER_PCT[1], CFG.THUNDER_RANGE);
        s.shake = Math.max(s.shake, 4);
        break;
      case 'steam':
        splash(CFG.STEAM_RADIUS, CFG.STEAM_PCT, (k) => {
          slow(k, CFG.STEAM_SLOW_DUR);
          this.pushBrick(side, k, CFG.STEAM_PUSH);
        });
        slow(brick, CFG.STEAM_SLOW_DUR);
        this.pushBrick(side, brick, CFG.STEAM_PUSH);
        break;
      case 'frost': {
        const dur = brick.tier === 'boss' ? CFG.FROST_STUN_BOSS : CFG.FROST_STUN;
        brick.stunUntil = Math.max(brick.stunUntil, s.time + dur);
        slow(brick, CFG.ICE_DUR[2]);
        const hits = chain(CFG.FROST_CHAINS, CFG.FROST_PCT, CFG.THUNDER_RANGE);
        for (const o of hits) {
          o.k.stunUntil = Math.max(o.k.stunUntil, s.time + dur * 0.7);
        }
        if (!side.isAI) this.addText(bx, by - 10, '定身!', '#7ecbff', 12);
        break;
      }
    }
  },

  // 击退：把敌人推回裂隙方向，但不能越过裂隙
  pushBrick(side, k, px) {
    k.y -= side.sign * px;
    if (side.sign > 0) k.y = Math.max(side.yMin, k.y);
    else k.y = Math.min(side.yMax - k.h, k.y);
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
    k.hp -= dmg;
    k.flash = 1;
    if (!silent) {
      this.addText(
        k.x + k.w / 2 + rand(-8, 8), k.y + rand(-2, 4),
        '-' + Math.max(1, Math.round(dmg)), color, isSub ? 10 : 12.5
      );
    }
    if (k.hp <= 0) this.killBrick(side, k);
  },

  // ==================== 敌军 ====================
  spawnRowBoth() {
    const s = this.state;
    const r = s.round;
    const bw = this.brickW();
    const [lo, hi] = CFG.perRow(r);
    const cols = shuffle([...Array(CFG.BRICK_COLS).keys()]);
    const layout = cols.slice(0, randInt(lo, hi)).map((c) => ({
      c,
      elite: Math.random() < CFG.eliteP(r),
      roll: rand(0.92, 1.12),
    }));
    const mul = s.sudden ? 1 + (r - CFG.ROUND_LIMIT) * 0.25 : 1;
    for (const side of this.sides()) {
      if (side.bricks.length >= CFG.MAX_BRICKS) continue;
      for (const u of layout) {
        const hp = Math.max(1, Math.round(CFG.brickHp(r) * mul * (u.elite ? CFG.ELITE_HP_MUL : 1) * u.roll));
        this.addBrick(side, u.c, u.elite ? 'elite' : 'normal', hp, bw, CFG.BRICK_H, false);
      }
    }
  },

  spawnRaid(side, n) {
    const r = this.state.round;
    const bw = this.brickW();
    const cols = shuffle([...Array(CFG.BRICK_COLS).keys()]).slice(0, n);
    for (const c of cols) {
      const hp = Math.max(1, Math.round(CFG.brickHp(r) * CFG.RAID_HP_MUL));
      this.addBrick(side, c, 'normal', hp, bw, CFG.BRICK_H, true);
    }
    side.raidAlive += n;
    this.state.shake = Math.max(this.state.shake, 5);
    Tele.log('raid_spawned', { side: side.key, n });
    this.hooks.raidSpawned && this.hooks.raidSpawned(side.key, n);
  },

  spawnBoss(side) {
    const r = this.state.round;
    const bw = this.brickW();
    const cw = 2 * bw + CFG.BRICK_GAP;
    const ch = 2 * CFG.BRICK_H + 4;
    const hp = Math.max(20, Math.round(CFG.brickHp(r) * CFG.BOSS_HP_MUL));
    this.addBrick(side, randInt(1, CFG.BRICK_COLS - 3), 'boss', hp, cw, ch, false);
  },

  addBrick(side, col, tier, hp, w, h, isRaid) {
    const bw = this.brickW();
    const x = CFG.BRICK_MARGIN + col * (bw + CFG.BRICK_GAP);
    const y = side.key === 'p' ? side.yMin - h * 0.2 : side.yMax - h * 0.8;
    side.bricks.push({
      id: uid(), x, y, w, h,
      hp, maxHp: hp, tier, isRaid: !!isRaid,
      slowUntil: 0, stunUntil: 0, flash: 0, spawnT: 0,
    });
  },

  updateBricks(side, dt) {
    const s = this.state;
    const travel = (side.yMax - side.yMin) - CFG.DANGER_PAD;
    const base = (travel / (CFG.crossRounds(Math.min(s.round, CFG.ROUND_LIMIT)) * CFG.COMBAT_TIME))
      * (s.sudden ? 1 + (s.round - CFG.ROUND_LIMIT) * CFG.SUDDEN_SPEED_STEP : 1);
    for (const k of [...side.bricks]) {
      k.spawnT += dt;
      k.flash = Math.max(0, k.flash - dt * 6);
      if (k.stunUntil > s.time) continue;
      const slowMul = k.slowUntil > s.time ? (k.tier === 'boss' ? CFG.ICE_SLOW_BOSS : CFG.ICE_SLOW) : 1;
      const tierMul = k.tier === 'boss' ? 0.55 : 1;
      k.y += base * slowMul * tierMul * dt * side.sign;

      const leaked = side.sign > 0 ? (k.y + k.h >= side.dangerY) : (k.y <= side.dangerY);
      if (leaked) {
        this.breach(side, k);
        if (s.phase === 'over') return;
      }
    }
  },

  // ---------- 突破：掉心 + 防线震荡 ----------
  breach(side, k) {
    const s = this.state;
    const boss = k.tier === 'boss';
    this.removeBrick(side, k);

    if (s.time < side.invulnUntil) return;    // 保护期内不重复掉心

    const cost = boss ? CFG.BOSS_BREACH_COST : 1;
    side.hearts = Math.max(0, side.hearts - cost);
    side.invulnUntil = s.time + CFG.BREACH_INVULN;
    side.focus = Math.max(0, side.focus - 25);
    s.shake = Math.max(s.shake, side.isAI ? 6 : 11);
    s.hitstop = Math.max(s.hitstop, 0.1);

    // 防线震荡：清掉危险线附近的敌人，给一次喘息
    const shockBand = CFG.DANGER_PAD + 26;
    for (const b of [...side.bricks]) {
      const d = Math.abs((b.y + b.h / 2) - side.dangerY);
      if (d <= shockBand) {
        if (b.isRaid) side.raidAlive = Math.max(0, side.raidAlive - 1);
        this.burst(b, '#ff8d8d', 10);
        this.removeBrick(side, b);
      }
    }
    s.rings.push({
      x: this.W / 2, y: side.dangerY, r: 20, max: this.W * 0.9,
      t: 0, life: 0.5, color: side.isAI ? '#ffd23c' : '#ff5a5a',
    });
    this.addText(this.W / 2, side.dangerY - side.sign * 18,
      boss ? '💔💔 BOSS 突破' : '💔 防线被突破', side.isAI ? '#ffd23c' : '#ff5a5a', 17);

    Tele.log('breach', { side: side.key, cost, hearts: side.hearts });
    if (!side.isAI) { Sfx.leak(); vibe(120); }
    this.hooks.breach && this.hooks.breach(side.key, side.hearts, cost);

    if (side.hearts <= 0) this.endMatch(side);
  },

  killBrick(side, k) {
    const s = this.state;
    this.removeBrick(side, k);
    side.kills++;

    if (k.isRaid) {
      // 突袭单位不再产生新的战势，避免雪球连锁
      const was = side.raidAlive;
      side.raidAlive = Math.max(0, side.raidAlive - 1);
      if (was > 0 && side.raidAlive === 0) {
        side.focus = Math.min(CFG.FOCUS_MAX, side.focus + CFG.FOCUS_RAID_CLEAR);
        if (!side.isAI) {
          this.addText(this.W / 2, side.dangerY - 40, `突袭清空 +${CFG.FOCUS_RAID_CLEAR} 专注`, '#57e88c', 14);
          Sfx.clear();
        }
        Tele.log('raid_cleared', { side: side.key });
        this.hooks.raidCleared && this.hooks.raidCleared(side.key);
      }
    } else {
      this.addMeter(side, CFG.METER_GAIN[k.tier] || 1);
    }

    // 敌方半场只保留最低限度的碎屑，把注意力留给己方战场
    const n = (k.tier === 'boss' ? 30 : 12) * (side.isAI ? 0.4 : 1);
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
        x: k.x + rand(0, k.w), y: k.y + rand(0, k.h),
        vx: rand(-150, 150), vy: rand(-180, 60),
        size: rand(2, 5.5), color: Math.random() < 0.3 ? '#ffffff' : color,
        t: 0, life: rand(0.35, 0.65),
      });
    }
  },

  removeBrick(side, k) {
    const i = side.bricks.indexOf(k);
    if (i >= 0) side.bricks.splice(i, 1);
  },

  // ==================== 战势槽 ====================
  addMeter(side, n) {
    if (side.raidWarnT > 0) return;                 // 已排队的突袭没发出去前不再累积
    const foe = this.other(side);
    if (foe.pendingRaid > 0) return;                // 同一方最多排队一次突袭
    side.meter = Math.min(CFG.METER_MAX, side.meter + n);
    if (side.meter >= CFG.METER_MAX) {
      side.meter = 0;
      side.raidWarnT = CFG.RAID_WARNING_TIME;
      this.state.comets.push({
        x0: this.W / 2, y0: side.key === 'p' ? this.H - CFG.BOT_BAR - 10 : CFG.TOP_BAR + 10,
        x1: this.W / 2, y1: this.midY(),
        t: 0, life: 0.6, color: side.isAI ? '#ff5a7a' : '#ffd23c',
      });
      Sfx.attack();
      this.hooks.raidWarn && this.hooks.raidWarn(side.key);
    }
  },

  updateComets(dt) {
    const s = this.state;
    for (const c of [...s.comets]) {
      c.t += dt;
      if (c.t >= c.life) s.comets.splice(s.comets.indexOf(c), 1);
    }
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
    for (const side of this.sides()) {
      for (const c of side.cores) if (c && c.pulse > 0) c.pulse = Math.max(0, c.pulse - dt * 1.6);
    }
  },

  // ==================== 结算 ====================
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
      catches: s.p.catches, perfects: s.p.perfects,
      firstTier2: s.p.firstTier2, firstCapstone: s.p.firstCapstone,
      cores: s.p.cores.map((c) => (c ? c.type + c.lvl : '-')),
    });
    if (s.result === 'win') { Sfx.win(); vibe([60, 40, 60, 40, 120]); }
    else { Sfx.over(); vibe(200); }
    this.hooks.gameover && this.hooks.gameover(s.result);
  },
};

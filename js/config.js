// ============================================================
//  TowerNBall V3 · 齐射回合 Volley Loop —— 数值配置
//  构筑决策 → 一次瞄准 → 整套齐射 → 自动执行 → 回收 → 统一结算
// ============================================================
const CFG = {
  // ---------- 炮口 ----------
  CORES: 4,

  // ---------- 对局节拍 ----------
  PREPARE_TIME: 0,          // 0 = 不限时（首轮测试）
  AIM_TIME: 0,              // 0 = 不限时瞄准
  AIM_MAX: 1.134,           // 65°
  AIM_PREVIEW_BOUNCES: 2,
  LAUNCH_TIME: 0.8,
  VOLLEY_INTERVAL: 0.03,
  VOLLEY_SPREAD: 0.045,
  EXECUTE_MAX_TIME: 5.5,
  MIN_FLIGHT_TIME: 0.35,
  MAX_PROJECTILE_AGE: 5.5,
  MAX_BOUNCES: 40,
  MIN_VY_RATIO: 0.28,
  RECALL_TIME: 0.45,
  RESOLVE_TIME: 1.4,
  ADVANCE_ANIM_TIME: 0.45,
  REVEAL_DELAY: 0.7,
  ROUND_LIMIT: 10,
  BOSS_ROUNDS: [4, 8],
  INITIAL_DRAFTS: 2,

  // ---------- 生命：三颗心 ----------
  HEARTS: 3,
  BOSS_BREACH_COST: 2,

  // ---------- 共享战势 ----------
  MOMENTUM_MAX: 8,
  MOMENTUM_RESET: 3,
  MOMENTUM_MAX_SHIFT: 3,
  THREAT_VALUE: { normal: 1, elite: 2, boss: 6 },
  CLEAR_BONUS: 1.5,
  BREACH_PENALTY: 2,
  RAID_MOMENTUM_REPAY: 1,

  // ---------- 铸造（首版暂不启用，预留） ----------
  FORGE_MAX: 3,
  FORGE_GAIN: 1,

  // ---------- 火力守恒：核心总战力 / 物理弹珠数 ----------
  CORE_SHOTS: { 1: 2, 2: 4, 3: 8 },
  CORE_TOTAL_MUL: { 1: 1.0, 2: 2.1, 3: 5.2 },
  FUSION_TOTAL_MUL: 4.8,

  // ---------- 三个基础元素 + 三种融合终极 ----------
  BASE: ['fire', 'thunder', 'ice'],
  BALL_TYPES: {
    fire: {
      base: true, emoji: '🔥', color: '#ff6242', shape: 'spiky',
      names: ['火球', '烈焰球', '炼狱火球'],
      descs: ['命中爆炸，溅射周围', '爆炸范围更大、伤害更高', '齐射火海，每 4 次主命中触发超级爆炸'],
    },
    thunder: {
      base: true, emoji: '⚡', color: '#ffd23c', shape: 'bolt',
      names: ['雷球', '惊雷球', '雷神球'],
      descs: ['命中放出闪电链', '闪电链更长更密', '高连锁，同一核心累计 6 次主命中追加雷神追击'],
    },
    ice: {
      base: true, emoji: '❄️', color: '#5ec8ff', shape: 'crystal',
      names: ['冰球', '寒冰球', '永冻球'],
      descs: ['命中积累寒冷，满值冻结一轮', '寒冷更强、波及周围', '强控，累计命中冻结一整排'],
    },
    plasma: {
      base: false, emoji: '💥', color: '#ff4fd8', shape: 'core',
      from: ['fire', 'thunder'], names: ['等离子'],
      descs: ['爆炸后从爆心向周围释放闪电，密集与分散通吃'],
    },
    steam: {
      base: false, emoji: '💨', color: '#9fe8ff', shape: 'core',
      from: ['fire', 'ice'], names: ['蒸汽'],
      descs: ['超大范围溅射，命中者本轮被击退一行，专防战线下压'],
    },
    frost: {
      base: false, emoji: '🌩️', color: '#7ecbff', shape: 'core',
      from: ['ice', 'thunder'], names: ['霜电'],
      descs: ['连锁命中造成冻结，对精英和 BOSS 效果拔群'],
    },
  },
  FUSIONS: {
    'fire+thunder': 'plasma',
    'fire+ice': 'steam',
    'ice+thunder': 'frost',
  },

  BASE_DMG: { fire: 16, thunder: 13, ice: 12 },

  // 弹珠速度按"横穿己方半场需要几秒"折算
  BALL_CROSS: 0.95,
  BALL_SPEED_MIN: 260,
  BALL_SPEED_MAX: 480,
  BALL_R: [6.8, 7.6, 8.4],
  BALL_R_FUSION: 8.2,
  HIT_COOLDOWN: 0.18,
  HIT_PAD: 8,               // 碰撞体略宽于视觉，避免空射
  EFFECT_CD: 0.1,           // 同一核心二次效果最短间隔

  // ---------- 元素效果 ----------
  FIRE_SPLASH_PCT: [0.35, 0.45, 0.55],
  FIRE_RADIUS: [46, 62, 78],
  FIRE_NOVA_EVERY: 4,
  FIRE_NOVA_RADIUS: 128,
  FIRE_NOVA_PCT: 1.1,

  THUNDER_PCT: [0.4, 0.5, 0.6],
  THUNDER_CHAINS: [2, 3, 5],
  THUNDER_RANGE: 155,
  THUNDER_STORM_HITS: 6,
  THUNDER_STORM_MUL: 1.4,

  ICE_CHILL: [25, 40, 50],
  ICE_SPLASH_RADIUS: [34, 58, 78],
  ICE_FREEZE_HITS: 4,
  ICE_CHILL_CAP: 100,

  PLASMA_PCT: 0.72,
  PLASMA_RADIUS: 74,
  PLASMA_CHAINS: 3,
  STEAM_PCT: 0.6,
  STEAM_RADIUS: 104,
  FROST_PCT: 0.5,
  FROST_CHAINS: 2,
  FROST_CHILL_CHAIN: 20,
  FROST_BOSS_GAUGE: 40,
  FROST_BOSS_NEED: 100,

  // ---------- 共同选球（袋随机） ----------
  DRAFT_SIZE: 3,
  BAG_PER_TYPE: 2,

  // ---------- 敌军棋盘 ----------
  BOARD_COLS: 7,
  BOARD_ROWS: 6,
  DANGER_ROW: 5,
  BRICK_COLS: 7,
  BRICK_H: 22,
  BRICK_GAP: 5,
  BRICK_MARGIN: 6,
  ELITE_HP_MUL: 2.4,
  BOSS_HP_MUL: 9,
  MAX_BRICKS: 40,
  brickHp:      (r) => 10 * Math.pow(1.29, r - 1),
  perRow:       (r) => (r <= 3 ? [3, 4] : r <= 7 ? [4, 5] : [4, 6]),
  eliteP:       (r) => (r < 3 ? 0 : Math.min(0.34, 0.06 + r * 0.03)),
  RAID_UNITS:   (r) => (r < 4 ? 2 : 3),
  RAID_HP_MUL: 1.5,

  // ---------- 战场分区 ----------
  RIFT_PAD: 8,
  DANGER_PAD: 32,
  TOP_BAR: 46,
  BOT_BAR: 58,

  AI_DETAIL: 0.32,

  // ---------- AI ----------
  AI_AIM_ERROR: 0.12,
  AI: {
    evolve: 0.9,
    fusePref: 0.45,
    greedy: 0.65,
  },
};

// ---------- 派生工具 ----------
CFG.fusionOf = (a, b) => CFG.FUSIONS[[a, b].sort().join('+')] || null;
CFG.isBase = (type) => !!CFG.BALL_TYPES[type].base;
CFG.isCapstone = (core) => !!core && (!CFG.isBase(core.type) || core.lvl >= 3);

CFG.coreName = (core) => {
  const t = CFG.BALL_TYPES[core.type];
  return t.names[Math.min(core.lvl, t.names.length) - 1] || t.names[0];
};
CFG.coreDesc = (core) => {
  const t = CFG.BALL_TYPES[core.type];
  return t.descs[Math.min(core.lvl, t.descs.length) - 1] || t.descs[0];
};
CFG.coreLabel = (core) => ['Ⅰ', 'Ⅱ', 'Ⅲ'][core.lvl - 1] || '';

CFG.coreShots = (core) => {
  if (!core) return 0;
  if (CFG.isCapstone(core)) return CFG.CORE_SHOTS[3];
  return CFG.CORE_SHOTS[core.lvl] || 2;
};

CFG.coreTotalDmg = (core) => {
  const info = CFG.BALL_TYPES[core.type];
  if (info.base) {
    const mul = core.lvl === 1 ? CFG.CORE_TOTAL_MUL[1]
      : core.lvl === 2 ? CFG.CORE_TOTAL_MUL[2]
      : CFG.CORE_TOTAL_MUL[3];
    return CFG.BASE_DMG[core.type] * mul;
  }
  const [a, b] = info.from;
  return ((CFG.BASE_DMG[a] + CFG.BASE_DMG[b]) / 2) * CFG.FUSION_TOTAL_MUL;
};

CFG.projectileDmg = (core) => CFG.coreTotalDmg(core) / CFG.coreShots(core);

CFG.coreRadius = (core) =>
  (CFG.isBase(core.type) ? CFG.BALL_R[Math.min(core.lvl, CFG.BALL_R.length) - 1] : CFG.BALL_R_FUSION);

CFG.spreadAngle = (i) => {
  if (i <= 0) return 0;
  const n = Math.ceil(i / 2);
  return (i % 2 === 1 ? -1 : 1) * n * CFG.VOLLEY_SPREAD;
};

CFG.momentumShift = (diff) => {
  const a = Math.abs(diff);
  if (a < 1) return 0;
  if (a < 3) return 1;
  if (a <= 6) return 2;
  return CFG.MOMENTUM_MAX_SHIFT;
};

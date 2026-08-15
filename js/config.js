// ============================================================
//  球球守塔 TowerNBall · 段位对战版 —— 数值配置
//  4 球位上限 / 同级升级 · 异元素融合 / 板子接球蓄能 / 镜像商店
// ============================================================
const CFG = {
  // ---------- 球位（硬上限，制造取舍） ----------
  SLOTS: 4,

  // ---------- 对战 ----------
  COUNTDOWN: 3,
  RIFT_PAD: 8,
  DANGER_PAD: 46,             // 敌军越过此线即破防扣血
  METER_MAX: 8,
  ATTACK_ELITE_FROM: 4,

  // ---------- 段位（AI 强度随段位提升，做出天梯匹配感） ----------
  RANKS: [
    { name: '青铜', emoji: '🥉', color: '#c08457' },
    { name: '白银', emoji: '🥈', color: '#c3ccdd' },
    { name: '黄金', emoji: '🥇', color: '#ffd23c' },
    { name: '铂金', emoji: '💠', color: '#5ee8d0' },
    { name: '钻石', emoji: '💎', color: '#5eb0ff' },
    { name: '星耀', emoji: '🌟', color: '#c47bff' },
    { name: '王者', emoji: '👑', color: '#ff8c3c' },
  ],
  STARS_PER_RANK: 3,
  // 段位越高，对手手越准、脑子越快
  aiByRank: (i) => ({
    catch: Math.min(0.94, 0.52 + 0.065 * i),   // 板子接球成功率
    think: Math.max(1.0, 2.5 - 0.2 * i),       // 决策间隔基准(秒)
    merge: Math.min(1, 0.72 + 0.045 * i),      // 发现可合成时的执行率
    paddleSpeed: 210 + 28 * i,
  }),

  // ---------- 板子（操作感 + 正反馈） ----------
  PADDLE_W: 76,
  PADDLE_H: 9,
  PADDLE_OFF: 22,             // 板心距离己方外边缘
  PADDLE_SPEED: 620,          // 键盘操作速度
  PADDLE_MAX_ANGLE: 1.05,     // 边缘接球的最大偏折角(弧度)
  PERFECT_ZONE: 0.28,         // 板心多大范围算完美接球
  PERFECT_BOOST: 1.14,        // 完美接球的瞬时加速

  // ---------- 板子弱弹（开局无球时的基础火力） ----------
  PADDLE_SHOT_DMG: 2,
  PADDLE_SHOT_INTERVAL: 0.22,
  PADDLE_SHOT_SPEED: 400,
  PADDLE_SHOT_R: 3.2,
  PADDLE_SHOT_MAX: 36,

  // ---------- 蓄能（接球奖励，永久保留不衰减） ----------
  CHARGE_MAX: 25,             // 满蓄能 = 伤害翻近三倍，够练一整局
  CHARGE_DMG_PER: 0.07,
  CHARGE_PERFECT: 2,          // 完美接球给几层
  CHARGE_NORMAL: 1,

  // ---------- 元素球 ----------
  // tier 1 = 基础元素（商店可买），tier 2 = 融合产物（只能合出来）
  BALL_TYPES: {
    fire:    { name: '火球', emoji: '🔥', color: '#ff6242', baseDmg: 6, tier: 1, desc: '命中溅射，专治扎堆' },
    thunder: { name: '雷球', emoji: '⚡', color: '#ffd23c', baseDmg: 5, tier: 1, desc: '闪电链跳劈，清杂兵快' },
    ice:     { name: '冰球', emoji: '❄️', color: '#5ec8ff', baseDmg: 4, tier: 1, desc: '减速敌人，拖住推进' },
    poison:  { name: '毒球', emoji: '☠️', color: '#71e76e', baseDmg: 4, tier: 1, desc: '涂毒持续掉血，越早越赚' },

    plasma:  { name: '等离子', emoji: '💥', color: '#ff4fd8', baseDmg: 11, tier: 2, from: ['fire', 'thunder'], desc: '爆炸+连锁双清群，团战核弹' },
    steam:   { name: '蒸汽球', emoji: '💨', color: '#9fe8ff', baseDmg: 9,  tier: 2, from: ['fire', 'ice'],     desc: '超大范围溅射，波及者全减速' },
    lava:    { name: '熔岩球', emoji: '🌋', color: '#ff8a3c', baseDmg: 8,  tier: 2, from: ['fire', 'poison'],  desc: '留下灼烧地带，持续烧穿后排' },
    frost:   { name: '霜电球', emoji: '🌩️', color: '#7ecbff', baseDmg: 9,  tier: 2, from: ['thunder', 'ice'],  desc: '麻痹定身，专克 BOSS 和精英' },
    corrode: { name: '腐蚀球', emoji: '🧪', color: '#b6ff5e', baseDmg: 8,  tier: 2, from: ['thunder', 'poison'],desc: '穿透不反弹，破甲让全员多吃 40% 伤害' },
    venom:   { name: '寒毒球', emoji: '💀', color: '#8affd0', baseDmg: 8,  tier: 2, from: ['ice', 'poison'],   desc: '减速+毒可叠 3 层，越拖越痛' },
  },
  // 异元素融合表（键为两元素字母序拼接）
  FUSIONS: {
    'fire+thunder': 'plasma',
    'fire+ice': 'steam',
    'fire+poison': 'lava',
    'ice+thunder': 'frost',
    'poison+thunder': 'corrode',
    'ice+poison': 'venom',
  },

  MAX_LEVEL: 6,
  LEVEL_MUL: 2.2,
  LVL_COLORS: ['#98a2b3', '#4da3ff', '#35c46f', '#b06bff', '#ff8c3c', '#ff5a7a'],
  BALL_SPEED: 265,
  BALL_R: 8,
  BALL_R_PER_LVL: 1.5,
  BALL_R_FUSION: 2.5,         // 融合球更大更显眼
  HIT_COOLDOWN: 0.2,
  MIN_VY_RATIO: 0.3,          // 防止球横向锁死

  // ---------- 元素效果 ----------
  FIRE_SPLASH_PCT: 0.35,
  FIRE_RADIUS: (lvl) => 40 + 8 * lvl,
  THUNDER_PCT: 0.4,
  THUNDER_CHAINS: (lvl) => 1 + Math.floor(lvl / 2),
  THUNDER_RANGE: 150,
  ICE_DUR: (lvl) => 1.2 + 0.3 * lvl,
  ICE_SLOW: 0.45,
  ICE_SLOW_BOSS: 0.75,
  POISON_PCT: 0.5,
  POISON_DUR: 3,

  // 融合球专属
  PLASMA_PCT: 0.7,
  PLASMA_RADIUS: (lvl) => 62 + 10 * lvl,
  PLASMA_CHAINS: (lvl) => 2 + Math.floor(lvl / 2),
  STEAM_PCT: 0.55,
  STEAM_RADIUS: (lvl) => 78 + 12 * lvl,
  STEAM_SLOW_DUR: 2.2,
  LAVA_DPS_PCT: 0.5,          // 地带每秒伤害 = 球伤害 × 该值
  LAVA_RADIUS: (lvl) => 34 + 5 * lvl,
  LAVA_DUR: 4,
  FROST_STUN: (lvl) => 0.7 + 0.15 * lvl,
  FROST_CHAINS: 1,
  FROST_PCT: 0.45,
  CORRODE_VULN: 0.4,          // 破甲：受到伤害 +40%
  CORRODE_DUR: 5,
  VENOM_STACK_MAX: 3,
  VENOM_PCT: 0.42,
  VENOM_DUR: 3.5,
  VENOM_SLOW_DUR: 1.6,

  // ---------- 板子强化（第二条投资线，不占球位） ----------
  PADDLE_UPGRADES: {
    wide:    { name: '加宽板', emoji: '🛡️', color: '#5eb0ff', desc: (t) => `板子宽度 +${15 * t}%` },
    magnet:  { name: '磁力场', emoji: '🧲', color: '#c47bff', desc: (t) => `接球判定范围 +${8 * t}px` },
    charger: { name: '蓄能核心', emoji: '🔋', color: '#ffd23c', desc: (t) => `每次接球额外 +${t} 层蓄能` },
    alchemy: { name: '炼金板', emoji: '💰', color: '#57e88c', desc: (t) => `每次接球 +${t} 金币` },
  },
  UP_MAX_TIER: 3,
  UP_PRICES: [0, 6, 12, 20],
  UP_WIDE_PCT: 0.15,
  UP_MAGNET_PX: 8,
  TIER_NAMES: ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'],

  // ---------- 镜像商店（公平性地基：双方同牌） ----------
  SHOP_SIZE: 3,
  REROLL_COST: 2,             // 自费刷新会打破镜像 = 花钱买变数
  BALL_CARD_PCT: 70,
  BALL_PRICES: [0, 3, 7, 13, 22],   // 按球等级定价
  rarityWeights: (w) => ([
    { key: 'N',   lvl: 1, weight: Math.max(20, 66 - 3.4 * w) },
    { key: 'R',   lvl: 2, weight: 24 + Math.min(9, w * 0.9) },
    { key: 'SR',  lvl: 3, weight: 8 + Math.min(22, w * 1.5) },
    { key: 'SSR', lvl: 4, weight: 2 + Math.min(9, w * 0.6) },
  ]),
  RARITY_COLOR: { N: '#5d6b80', R: '#4da3ff', SR: '#b06bff', SSR: '#ffb020' },
  INTEREST_PER: 10,
  INTEREST_CAP: 5,

  // ---------- 连杀 ----------
  COMBO_WINDOW: 1.2,

  // ---------- 敌军与波次 ----------
  BRICK_COLS: 7,
  BRICK_H: 24,
  BRICK_GAP: 5,
  BRICK_MARGIN: 6,
  BOSS_EVERY: 5,
  ELITE_HP_MUL: 2.6,
  BOSS_HP_MUL: 14,
  ELITE_FROM_WAVE: 3,
  WAVE_GAP: 5,
  brickHp:     (w) => 9 * Math.pow(1.22, w - 1),
  rowsInWave:  (w) => Math.min(8, 2 + Math.ceil(w * 0.8)),
  rowInterval: (w) => Math.max(2.2, 4.2 - w * 0.12),
  brickSpeed:  (w) => Math.min(40, 16 + w * 1.3),
  eliteP:      (w) => Math.min(0.25, 0.12 + w * 0.006),

  // ---------- 经济 ----------
  START_COINS: 30,
  KILL_COIN: { normal: 2, elite: 5, boss: 40 },
  waveStipend:  (w) => 8 + 3 * w,
  perfectBonus: (w) => 10 + 2 * w,
  ballValue: (lvl, tier) => Math.ceil(3 * Math.pow(2, lvl - 1) * (tier === 2 ? 1.1 : 0.55)),

  // ---------- 城堡 ----------
  CASTLE_HP: 100,
  LEAK_DMG: { normal: 5, elite: 10, boss: 30 },
};

CFG.fusionOf = (a, b) => CFG.FUSIONS[[a, b].sort().join('+')] || null;

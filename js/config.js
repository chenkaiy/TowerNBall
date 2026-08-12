// ============================================================
//  球球守塔 TowerNBall · AI 对战版 —— 数值配置
//  所有平衡性调整都改这里，不用动逻辑代码
// ============================================================
const CFG = {
  // ---------- 背包（列 = 防守路线，排 = 前排/后排） ----------
  GRID_COLS: 5,
  GRID_ROWS: 2,

  // ---------- 对战 ----------
  COUNTDOWN: 3,
  RIFT_PAD: 8,                // 中线裂缝半宽
  DANGER_PAD: 40,             // 防线离上下边缘的距离
  METER_MAX: 8,               // 攻击槽：击杀满 8 个自动突袭对面
  ATTACK_ELITE_FROM: 4,       // 第几波起突袭队升级为精英
  AI: {
    thinkMin: 1.2,            // AI 行动间隔（秒）
    thinkMax: 2.2,
    mergeSkill: 0.92,         // AI 发现可合成时执行的概率（调低=AI更笨）
    relocateProb: 0.3,        // AI 空闲时把球换防到火力最重路线的概率
  },

  // ---------- 自走棋商店 ----------
  SHOP_SIZE: 3,
  REROLL_COST: 2,             // 手动刷新价格（每波开局免费换新）
  PRICES: { N: 3, R: 5, SR: 8, SSR: 13 },
  POOL_BALL_PCT: 78,          // 商店卡是"球"的概率(%)，其余为符文
  INTEREST_PER: 10,           // 每存 10 金币，波开始时 +1 利息
  INTEREST_CAP: 5,
  // 稀有度概率随波数提升（自走棋式成长）
  rarityWeights: (w) => ([
    { key: 'N',   weight: Math.max(18, 62 - 3.2 * w) },
    { key: 'R',   weight: 25 + Math.min(8, w * 0.8) },
    { key: 'SR',  weight: 10 + Math.min(22, w * 1.6) },
    { key: 'SSR', weight: 3 + Math.min(10, w * 0.7) },
  ]),
  RARITY_INFO: {
    N:   { name: '普通', color: '#98a2b3', lvl: 1, tier: 1 },
    R:   { name: '稀有', color: '#4da3ff', lvl: 2, tier: 1 },
    SR:  { name: '史诗', color: '#b06bff', lvl: 3, tier: 2 },
    SSR: { name: '传说', color: '#ffb020', lvl: 4, tier: 3 },
  },

  // ---------- 球 ----------
  BALL_TYPES: {
    fire:    { name: '火球', emoji: '🔥', color: '#ff6242', baseDmg: 6, desc: '命中溅射，适合敌人扎堆的路' },
    thunder: { name: '雷球', emoji: '⚡', color: '#ffd23c', baseDmg: 5, desc: '闪电链跳劈，清杂兵快' },
    ice:     { name: '冰球', emoji: '❄️', color: '#5ec8ff', baseDmg: 4, desc: '减速敌人，放前排拖时间' },
    poison:  { name: '毒球', emoji: '☠️', color: '#71e76e', baseDmg: 4, desc: '涂毒持续掉血，越早命中越赚' },
  },
  MAX_LEVEL: 7,
  LEVEL_MUL: 2.2,
  LVL_COLORS: ['#98a2b3', '#4da3ff', '#35c46f', '#b06bff', '#ff8c3c', '#ff5a7a', '#ffb020'],
  BALL_SPEED: 250,
  BALL_R: 8,
  BALL_R_PER_LVL: 1.6,
  HIT_COOLDOWN: 0.22,         // 同一目标连续碰撞的间隔

  // ---------- 防区（布局的战略核心） ----------
  // 球所在背包列 = 战场 5 路兵线之一；上排=前排(贴中线拦截)，下排=后排(守城)
  STEER_ACCEL: 320,           // 巡逻转向力
  CHASE_LANES: 1.0,           // 追击范围：本路中心 ± N 个路宽
  FRONT_DEPTH: 0.28,          // 前排巡逻点在半场深度
  BACK_DEPTH: 0.72,           // 后排巡逻点在半场深度

  // ---------- 弹幕（画面卖点：满屏光弹） ----------
  BULLET_DMG_PCT: 0.07,       // 单发弹幕伤害 = 球伤害 × 该值
  BULLET_SPEED: 360,
  BULLET_COUNT: (lvl) => 3 + lvl,                       // 每轮弹数
  BULLET_INTERVAL: (lvl) => Math.max(0.38, 0.65 - 0.05 * (lvl - 1)),
  BULLET_BOUNCES: 2,          // 弹幕撞侧墙反弹次数（增加滞空与交叉光路）
  BULLET_SPREAD: 0.42,        // 扇形散布(弧度)
  MAX_BULLETS: 320,           // 每方弹幕上限（性能）

  // ---------- 连杀（爽感） ----------
  COMBO_WINDOW: 1.2,          // 连杀判定窗口（秒）

  // 元素效果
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

  // ---------- 符文（相邻光环） ----------
  ITEM_TYPES: {
    atk:  { name: '战旗',   emoji: '⚔️', color: '#ff7a59', desc: (t) => `相邻球伤害 +${25 * t}%` },
    spd:  { name: '疾风符', emoji: '🚀', color: '#59ffd1', desc: (t) => `相邻球速度 +${15 * t}%` },
    gold: { name: '聚宝盆', emoji: '💰', color: '#ffd700', desc: (t) => `相邻球击杀 +${t}金币` },
  },
  ATK_PCT_PER_TIER: 0.25,
  SPD_PCT_PER_TIER: 0.15,
  GOLD_PER_TIER: 1,
  MAX_TIER: 3,
  TIER_NAMES: ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'],
  SAME_TYPE_BONUS: 0.15,

  // ---------- 敌军与波次（自动连续来袭） ----------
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
  ballValue: (lvl) => Math.ceil(3 * Math.pow(2, lvl - 1) * 0.5),   // 出售价：低于购入价，防套利
  ITEM_VALUES: [0, 2, 6, 16],

  // ---------- 城堡 ----------
  CASTLE_HP: 100,
  LEAK_DMG: { normal: 5, elite: 10, boss: 30 },
};

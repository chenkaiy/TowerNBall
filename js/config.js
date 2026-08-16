// ============================================================
//  TowerNBall V2 · 发射阵列 + 战术节拍 —— 数值配置
//  4 炮口 / 3 基础元素 / 一级自动升级 / 二阶选择进化
//  全局专注 / 三颗心 / 战势槽 / 10 回合
//
//  V1 的金币、利息、稀有度、板子强化、单球蓄能、板子弱弹、六级成长
//  已整体下线（旧数值见 V1 提交历史），本版只验证核心构筑与节拍。
// ============================================================
const CFG = {
  // ---------- 炮口 ----------
  CORES: 4,

  // ---------- 对局节拍 ----------
  PREPARE_TIME: 0,          // 0 = 不限时思考（首轮测试）；改成 6 即启用倒计时
  COMBAT_TIME: 12,
  RESOLVE_TIME: 1.2,
  REVEAL_DELAY: 0.7,        // 玩家选完 → 揭示 AI 选择
  LAUNCH_FLASH: 0.35,       // 发射瞬间的演出时长
  ROUND_LIMIT: 10,
  BOSS_ROUNDS: [4, 8],
  SUDDEN_SPEED_STEP: 0.22,  // 骤死阶段每回合敌人提速比例，逼出胜负

  // ---------- 生命：三颗心 ----------
  HEARTS: 3,
  BREACH_INVULN: 1.3,
  BOSS_BREACH_COST: 2,

  // ---------- 全局专注 ----------
  FOCUS_MAX: 100,
  FOCUS_NORMAL: 8,
  FOCUS_PERFECT: 16,
  FOCUS_DECAY: 9,
  FOCUS_DMG_MAX: 0.35,      // 满专注只加 35%，操作不能碾压构筑
  FOCUS_RAID_CLEAR: 20,     // 清空本轮突袭的专注爆发

  // ---------- 战势槽 ----------
  METER_MAX: 8,
  METER_GAIN: { normal: 1, elite: 2, boss: 4 },
  PERFECT_STREAK_FOR_METER: 3,
  RAID_WARNING_TIME: 2.5,

  // ---------- 板子（本版固定，不再有强化线） ----------
  PADDLE_W: 82,
  PADDLE_H: 9,
  PADDLE_OFF: 20,
  PADDLE_SPEED: 640,
  PADDLE_MAX_ANGLE: 1.05,
  PERFECT_ZONE: 0.3,
  PERFECT_BOOST: 1.14,
  MAGNET_PX: 6,             // 固定的接球宽容量

  // ---------- 三个基础元素 + 三种融合终极 ----------
  //  成长树只有三层：一级材料 → 二阶分叉点 → 纯系三级 / 融合终极
  BASE: ['fire', 'thunder', 'ice'],
  BALL_TYPES: {
    fire: {
      base: true, emoji: '🔥', color: '#ff6242', shape: 'spiky',
      names: ['火球', '烈焰球', '炼狱火球'],
      descs: ['命中爆炸，溅射周围', '爆炸范围更大、伤害更高', '双弹大火球，每 4 次碰撞触发超级爆炸'],
    },
    thunder: {
      base: true, emoji: '⚡', color: '#ffd23c', shape: 'bolt',
      names: ['雷球', '惊雷球', '雷神球'],
      descs: ['命中放出闪电链', '闪电链更长更密', '双弹高连锁，完美接球追加一次雷击'],
    },
    ice: {
      base: true, emoji: '❄️', color: '#5ec8ff', shape: 'crystal',
      names: ['冰球', '寒冰球', '永冻球'],
      descs: ['命中减速敌人', '减速更强、范围波及', '双弹强控，累计命中冻结一整排'],
    },
    plasma: {
      base: false, emoji: '💥', color: '#ff4fd8', shape: 'core',
      from: ['fire', 'thunder'], names: ['等离子'],
      descs: ['爆炸后从爆心向周围释放闪电，密集与分散通吃'],
    },
    steam: {
      base: false, emoji: '💨', color: '#9fe8ff', shape: 'core',
      from: ['fire', 'ice'], names: ['蒸汽'],
      descs: ['超大范围溅射，命中者减速并被击退，专防战线下压'],
    },
    frost: {
      base: false, emoji: '🌩️', color: '#7ecbff', shape: 'core',
      from: ['ice', 'thunder'], names: ['霜电'],
      descs: ['连锁命中造成短暂定身，对精英和 BOSS 效果拔群'],
    },
  },
  FUSIONS: {
    'fire+thunder': 'plasma',
    'fire+ice': 'steam',
    'ice+thunder': 'frost',
  },

  // ---------- 伤害：一级 1.0 / 二阶 2.1 / 终极按两颗弹珠合计 ----------
  BASE_DMG: { fire: 16, thunder: 13, ice: 12 },
  LVL_MUL: [1, 2.1, 2.6],   // 三级是"每颗弹珠"倍率，终极发 2 颗 => 合计 5.2
  FUSION_MUL: 2.4,          // 融合终极每颗 => 合计 4.8，靠机制补差价
  CAPSTONE_PROJECTILES: 2,

  // 弹珠速度按"横穿己方半场需要几秒"折算，屏幕高矮不影响命中频率
  BALL_CROSS: 0.95,
  BALL_SPEED_MIN: 260,
  BALL_SPEED_MAX: 480,
  BALL_R: [7.5, 9.5, 11],
  BALL_R_FUSION: 10.5,
  HIT_COOLDOWN: 0.2,
  MIN_VY_RATIO: 0.32,
  SATELLITE_SPREAD: 0.42,   // 终极双弹的初始角度差

  // ---------- 元素效果 ----------
  FIRE_SPLASH_PCT: [0.35, 0.45, 0.55],
  FIRE_RADIUS: [46, 62, 78],
  FIRE_NOVA_EVERY: 4,       // 炼狱火球每 N 次碰撞触发超级爆炸
  FIRE_NOVA_RADIUS: 128,
  FIRE_NOVA_PCT: 1.1,

  THUNDER_PCT: [0.4, 0.5, 0.6],
  THUNDER_CHAINS: [2, 3, 5],
  THUNDER_RANGE: 155,
  THUNDER_PERFECT_BOLT: 1.4, // 雷神球：完美接球追加一次雷击的倍率

  ICE_SLOW: 0.38,
  ICE_SLOW_BOSS: 0.68,
  ICE_DUR: [1.4, 2.0, 2.6],
  ICE_SPLASH_RADIUS: [34, 58, 78],  // 减速会波及周围，一级也不至于毫无存在感
  ICE_FREEZE_HITS: 4,       // 永冻球：累计命中数触发整排冻结
  ICE_FREEZE_DUR: 1.8,

  PLASMA_PCT: 0.72,
  PLASMA_RADIUS: 74,
  PLASMA_CHAINS: 3,
  STEAM_PCT: 0.6,
  STEAM_RADIUS: 104,
  STEAM_SLOW_DUR: 2.4,
  STEAM_PUSH: 20,           // 击退像素
  FROST_PCT: 0.5,
  FROST_CHAINS: 2,
  FROST_STUN: 0.85,
  FROST_STUN_BOSS: 0.5,

  // ---------- 共同选球（袋随机） ----------
  DRAFT_SIZE: 3,
  BAG_PER_TYPE: 2,          // 一袋 = 每种元素 2 张 = 6 张

  // ---------- 敌军与回合 ----------
  BRICK_COLS: 7,
  BRICK_H: 22,
  BRICK_GAP: 5,
  BRICK_MARGIN: 6,
  ELITE_HP_MUL: 2.4,
  BOSS_HP_MUL: 9,
  MAX_BRICKS: 40,
  brickHp:      (r) => 10 * Math.pow(1.29, r - 1),
  rowsInRound:  (r) => Math.min(4, Math.round(0.6 + r * 0.35)),
  perRow:       (r) => (r <= 3 ? [3, 4] : r <= 7 ? [4, 5] : [4, 6]),
  // 敌人下压速度按"几个回合能压到危险线"折算，屏幕高矮不影响节奏
  crossRounds:  (r) => Math.max(1.05, 3.0 - r * 0.21),
  eliteP:       (r) => (r < 3 ? 0 : Math.min(0.34, 0.06 + r * 0.03)),
  RAID_UNITS:   (r) => (r < 4 ? 2 : 3),
  RAID_HP_MUL: 1.5,

  // ---------- 战场分区 ----------
  RIFT_PAD: 8,
  DANGER_PAD: 32,
  TOP_BAR: 46,              // 顶部：对手三心 / 战势 / 炮口行
  BOT_BAR: 68,              // 底部：己方专注条 / 三心 / 炮口行

  // ---------- 敌方渲染简化（只保留能读懂胜负的信息） ----------
  AI_DETAIL: 0.35,

  // ---------- AI（本版固定难度，避免实验条件漂移） ----------
  AI: {
    catch: 0.55,            // 板子接球成功率
    aimError: 0.85,         // 落点偏差（板半宽的比例），决定 AI 的完美接球率
    paddleSpeed: 290,
    evolve: 0.9,            // 有进化机会时执行的概率
    fusePref: 0.45,         // 进化时倾向融合而非纯系的概率
    greedy: 0.65,           // 选球时按最优解执行的概率，其余随机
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

// 每颗弹珠的基础伤害
CFG.coreDmg = (core) => {
  const t = CFG.BALL_TYPES[core.type];
  if (t.base) return CFG.BASE_DMG[core.type] * CFG.LVL_MUL[core.lvl - 1];
  const [a, b] = t.from;
  return ((CFG.BASE_DMG[a] + CFG.BASE_DMG[b]) / 2) * CFG.FUSION_MUL;
};
CFG.coreShots = (core) => (CFG.isCapstone(core) ? CFG.CAPSTONE_PROJECTILES : 1);
CFG.coreRadius = (core) =>
  (CFG.isBase(core.type) ? CFG.BALL_R[core.lvl - 1] : CFG.BALL_R_FUSION);

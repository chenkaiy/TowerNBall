# TowerNBall V3 完整重构方案
## 从“分段持续接球”重构为“构筑—瞄准—齐射—自动执行—回收—统一结算”

> **仓库基线**：`chenkaiy/TowerNBall`  
> **分析基线提交**：`main@9c748922ac97aa5323346ef888f1492376cf6ef0`  
> **文档用途**：直接指导下一版原型开发、A/B 测试与后续数值迭代  
> **目标平台**：竖屏抖音小游戏 / 微信小游戏  
> **目标单局时长**：2–3.5 分钟  
> **目标版本代号**：V3 Volley Loop（齐射回合版）

---

# 0. 结论先行

当前 `main@9c74892` 已经完成了一次很有价值的 V2 改造：

- 取消了旧版独立背包语义；
- 将持久构筑抽象为四个 `cores`；
- 将战场实体抽象为每轮生成的 `projectiles`；
- 将基础元素收敛为火、雷、冰；
- 实现一级自动升级、二阶纯系/融合进化；
- 实现共同三选一、袋随机、敌方选择揭示；
- 实现三颗心、炮口展示、敌方简化渲染；
- 移除了金币、利息、稀有度、出售、板子成长等干扰项；
- 已有本地 `Telemetry` 埋点框架。

这些内容大部分都应该保留。

但当前 V2 的核心战斗仍然是：

```text
准备选球
→ 进入 12 秒实时战斗
→ 玩家持续移动板子接球
→ 敌人持续下压
→ 击杀实时填充独立战势槽
→ 时间到后回收
```

因此它仍然是一款“分阶段的持续动作弹珠游戏”，而不是我们真正要验证的：

```text
构筑决策
→ 一次瞄准
→ 整套 Build 齐射
→ 弹珠自动验证构筑
→ 回收
→ 双方统一比较战果
→ 敌人统一下压
```

V3 的核心判断是：

> **构筑与双人对抗是主游戏；一次瞄准是操作层；自动弹珠演出是爽感层。持续接球不再进入主循环。**

这不是一次局部优化，而是战斗状态机、弹珠生命周期、敌人推进方式和对战结算方式的整体重构。

---

# 1. 当前代码基线审计

## 1.1 当前已经做对、应直接保留的部分

### `config.js`

当前已经具备：

- `CORES: 4`；
- 火、雷、冰三种基础元素；
- 等离子、蒸汽、霜电三种融合终极；
- 一级 → 二阶 → 纯系三级 / 融合终极的三层成长树；
- `BASE_DMG`、元素机制和终极机制；
- 共同三选一的袋随机；
- 三颗心；
- Boss 回合；
- AI 固定难度；
- 敌方简化渲染参数。

这些设计都与 V3 方向一致。

### `game.js`

当前值得保留的核心模块：

- `Tele` 埋点；
- `makeSide()` 的 `cores` / `projectiles` 分离；
- `refillBag()` / `drawFromBag()` / `rollDraft()`；
- `chooseDraft()` / `chooseReplace()`；
- `acquireLevelOne()`；
- `evolutionOptions()` / `applyEvolution()`；
- `compactCores()`；
- `revealAI()` / `aiPickDraft()`；
- 元素命中效果的大部分即时伤害逻辑；
- `damageBrick()`、特效、音效挂钩；
- 三颗心与游戏结束框架。

### `render.js`

当前值得保留：

- 上半场 AI、下半场玩家的双战场布局；
- 顶部和底部炮口行；
- 双方三颗心；
- 对手构筑持续展示；
- 敌方 `AI_DETAIL` 简化；
- 元素球、轨迹、爆炸、连锁、冻结等视觉资产；
- 合成能量飞入炮口的演出；
- 濒危状态和防线提示。

### `ui.js`

当前值得保留：

- 不再使用背包拖拽；
- 三选一只需点击；
- 满位替换只需点击；
- 进化直接选择结果；
- AI 选择延迟揭示；
- 教学只在暂停阶段出现；
- DOM 面板 `sheet` 已经可以承担准备阶段全部交互。

---

## 1.2 当前与 V3 主循环冲突、必须重写的部分

### 核心冲突一：`COMBAT_TIME = 12`

当前战斗通过固定 12 秒实时战斗结束。弹珠在场内永久反弹，时间到后再统一回收。

V3 应改为：

> 弹珠从发射器产生，经过有限飞行后落入回收线；双方所有弹珠回收，或达到强制召回上限后结束执行阶段。

回合结束条件不再是“12 秒倒计时结束”，而是：

```text
双方齐射完成
且双方所有弹珠已自然回收
或达到 EXECUTE_MAX_TIME 后强制召回
```

---

### 核心冲突二：持续板子输入

当前主要函数包括：

- `setPaddleX()`；
- `updatePlayerPaddle()`；
- `updateAIPaddle()`；
- `tryPaddle()`；
- 全局 `focus`；
- 完美接球；
- 雷神球依赖完美接球触发额外雷击。

V3 中这些全部退出主版本。

玩家一轮只做一次输入：

> 拖动瞄准线，松手确认发射角度。

自动执行阶段完全无输入，让玩家有余量观察：

- 自己的 Build 是否有效；
- 对手的构筑；
- 对手是否即将漏怪；
- 双方这一轮谁表现更好。

---

### 核心冲突三：敌人实时移动与实时刷怪

当前：

- 战斗中不断 `spawnRowBoth()`；
- `updateBricks()` 每帧持续下压；
- 冰减速、冻结、蒸汽击退都基于实时像素位移。

V3 应改为：

- 弹珠自动执行期间敌人不移动；
- 场上敌人只受击、死亡和积累回合状态；
- 所有弹珠回收后，幸存敌人统一向危险线推进一格；
- 冰、霜电和蒸汽改为回合制控制效果；
- 新敌人在结算阶段生成，下一轮准备阶段即可看到。

---

### 核心冲突四：双方独立实时战势槽

当前每方有独立 `meter`，击杀实时填充，满后延时向对面投放突袭。

V3 更适合使用一个共享拉锯条：

```text
玩家  ←────────●────────→  AI
                  战势
```

每轮统一比较双方战果后再移动战势。

这样玩家会明确理解：

> “这一轮我清得比他好，所以战势向他那边推。”

而不是在满屏弹珠中偶然发现某个槽满了。

---

# 2. V3 产品目标

V3 只验证四件事。

## 2.1 构筑验证是否清晰

玩家选择、升级或融合一个核心后，下一次齐射必须立刻看出变化。

理想情绪链：

```text
我合出二阶火球
→ 下一轮发射数量明显增加
→ 爆炸覆盖明显扩大
→ 清怪更多
→ 结算时战势向对手推进
```

---

## 2.2 自动执行阶段是否仍然有观看价值

玩家不操作时，不应该觉得“游戏没事做”，而应该自然观察：

- 自己哪种球最有效；
- 弹道是否形成长循环；
- 对手是否守得住；
- 对手刚进化的核心实际效果；
- 共享战势即将向哪边移动。

---

## 2.3 对手是否真正进入情绪循环

玩家应该频繁产生：

- “他这轮打得比我差。”
- “他只剩一颗心了。”
- “他的冰球把一整排冻住了。”
- “我的战势马上要推到他那里。”
- “他刚刚清掉突袭，可能要反打。”

---

## 2.4 输赢是否可以归因

理想失败归因：

- “我四个核心过于分散，没有做出终极。”
- “这一轮角度打得太直，覆盖不够。”
- “我没有针对最危险的一列。”
- “我把两个二阶球融合得太早。”
- “对手连续两轮战果领先，把突袭压过来了。”

不理想归因：

- “我在接球时没看到别处发生了什么。”
- “不知道为什么突然掉血。”
- “不知道战势为什么满。”
- “随机一直强迫我替换核心。”

---

# 3. 新主循环与状态机

## 3.1 最终状态机

```text
MENU
  ↓
PREPARE       构筑、铸球、进化
  ↓
AIM           一次瞄准
  ↓
LAUNCH        整套 Build 依次齐射
  ↓
EXECUTE       完全自动反弹、分裂、爆炸、连锁
  ↓
RECALL        自然回收完成，或强制磁力召回
  ↓
RESOLVE       比较战果、推动战势、敌人下压、掉心、生成下一轮
  ↓
PREPARE
```

游戏结束可以从 `RESOLVE` 中进入 `OVER`。

---

## 3.2 推荐节奏

| 阶段 | 首轮测试 | 目标商业节奏 |
|---|---:|---:|
| PREPARE | 不限时 | 4–6 秒 |
| AIM | 不限时 | 2.5 秒 |
| LAUNCH | 0.7–1.0 秒 | 0.6–0.9 秒 |
| EXECUTE | 最长 5.5 秒 | 3.5–5.5 秒 |
| RECALL | 0.45 秒 | 0.35–0.5 秒 |
| RESOLVE | 1.4 秒 | 1.0–1.4 秒 |

单轮通常约 9–13 秒。

十个标准回合约 90–150 秒，加上首次学习时间，完整单局控制在 2–3.5 分钟。

---

# 4. PREPARE：准备与铸球

## 4.1 第一阶段仍可暂时沿用当前三选一

为了尽快验证核心战斗循环，第一版可先保留：

> 每回合固定出现一次共同三选一。

不要在第一天同时重写所有系统。

但最终目标应加入“铸造点”，避免满炮口后系统每轮强塞垃圾。

---

## 4.2 最终目标：铸造点

双方拥有：

```text
forgeEnergy: 0–3
```

规则：

- 每轮结算后 `+1` 铸造点；
- 上限 3；
- 每轮最多花 1 点打开一次共同三选一；
- 可以选择“本轮不铸造”，把点数留到以后；
- 双方仍看到同一组三张牌；
- AI 在发牌时就预先决定“选哪张或保存能量”；
- 满炮口且无法升级时，不再强制替换；
- 玩家可以取消替换并保留现有阵容。

这恢复了《赵云与阿斗》式的重要关系：

> 资源是我的，但是否马上抽、是否让空间变紧张，是我主动决定的。

---

## 4.3 开局特殊规则

开局只有一颗物理球会显得过弱。

建议第一局开始前连续完成两次初始选球：

```text
初始选择 1
→ 初始选择 2
→ 第一轮 AIM
```

双方都经历两次共同三选一。

教学牌序：

1. 第一次自由选择；
2. 第二次保证出现第一次所选元素；
3. 玩家可以选择同类直接形成二阶，也可以选择另一个元素铺融合路线。

完成两次初始选择后，第一轮至少拥有：

- 两个一级核心，共 4 个物理弹珠；或
- 一个二阶核心，共 4 个物理弹珠。

第一轮视觉密度一致。

---

## 4.4 合成与进化继续沿用 V2

保留当前规则：

```text
同类一级 + 同类一级
→ 自动成为二阶
```

```text
同类二阶 + 同类二阶
→ 纯系三级
```

```text
不同元素二阶 + 不同元素二阶
→ 融合终极
```

保留：

- 一级自动升级；
- 二阶进化显式选结果；
- 终极核心不可被普通替换；
- 自动紧凑排列；
- 不允许无意义换位。

---

# 5. AIM：一轮只做一次瞄准

## 5.1 统一发射器，而不是四个位置各自决定弹道

当前四个炮口位于不同 X 坐标，并从各自位置直接发射。

如果继续这样做，核心所在位置会隐性影响弹道，但玩家又不能自由换位，会引入不必要的随机性。

V3 建议：

- 四个炮口继续作为构筑展示和能量模块；
- 真正发射点改为半场中央的统一发射器；
- 四个核心依次向中央发射器输送能量；
- 所有物理弹珠从同一发射原点产生；
- 炮口位置不再影响战斗结果。

对象语义变为：

```text
四个核心模块
→ 为中央发射器提供弹珠类型和数量
→ 中央发射器按统一角度齐射
```

这样仍然保留“发射阵列”概念，又不会出现无意的炮口位置策略。

---

## 5.2 操作方式

玩家在己方半场按下并拖动：

- 显示瞄准线；
- 左右拖动改变角度；
- 松手确认；
- 第一次瞄准前默认垂直向上；
- 后续回合默认沿用上一轮角度；
- 玩家轻点即可用上一轮角度快速发射。

角度定义：

```js
angle = atan2(pointerX - originX, originY - pointerY)
```

限制：

```text
-AIM_MAX ≤ angle ≤ AIM_MAX
```

首版建议：

```text
AIM_MAX = 65°
```

避免几乎水平的极端弹道。

---

## 5.3 轨迹预览

只显示：

- 当前直线；
- 第一次墙面反射；
- 第二次墙面反射；
- 命中第一个敌人时停止。

不要显示完整最终轨迹。

原因：

- 完整预测会把游戏变成精密几何题；
- 抖音用户不应被迫计算十几次反射；
- 角度应该影响效率，但不能成为唯一胜负来源。

---

## 5.4 瞄准容错

为了让构筑权重高于操作：

- 敌人碰撞体略宽于视觉；
- 弹珠有很小的确定性扇形散射；
- 火、雷、冰本身都有一定容错；
- 角度变化对输出的影响目标控制在约 20%–35%；
- 不允许出现“角度偏一点，整轮完全空射”。

---

# 6. LAUNCH：整套 Build 齐射

## 6.1 核心数量与物理弹珠数量

V3 使用“火力守恒”方案：

| 核心 | 每轮生成物理弹珠 |
|---|---:|
| 一级核心 | 2 |
| 二阶核心 | 4 |
| 纯系三级 | 8 |
| 融合终极 | 8 |

因此：

```text
两个一级核心：
2 + 2 = 4 球

合成一个二阶核心：
4 球
```

```text
两个二阶核心：
4 + 4 = 8 球

合成一个终极核心：
8 球
```

合成不会让玩家感觉“球变少了”。

它带来的体验是：

> 炮口从两个压缩为一个，但战斗火力没有消失，还腾出一个新位置。

四个终极核心的极限为：

```text
4 × 8 = 32 球 / 半场
```

敌我合计最多约 64 个物理球，Canvas 原型可以承担，但必须控制二次效果、粒子和伤害数字。

---

## 6.2 总伤害保持当前成长曲线，单球伤害按数量拆分

不要因为弹珠数量增加而把总输出放大 8 倍。

建议继续保留 V2 的“核心总战力”概念：

```text
一级总战力倍率：1.0
二阶总战力倍率：2.1
纯系终极总战力倍率：5.2
融合终极总战力倍率：4.8
```

单颗物理球伤害：

```text
projectileDamage
= coreTotalDamage / coreProjectileCount
```

例如基础伤害为 `D`：

| 核心 | 总伤害 | 球数 | 每球伤害 |
|---|---:|---:|---:|
| 一级 | `1.0D` | 2 | `0.50D` |
| 二阶 | `2.1D` | 4 | `0.525D` |
| 纯系终极 | `5.2D` | 8 | `0.65D` |
| 融合终极 | `4.8D` | 8 | `0.60D` |

这样视觉密度增加，但整体数值仍然可控。

---

## 6.3 发射顺序

不要一次性在同一帧生成全部球。

建议：

- 总发射时间 0.7–0.9 秒；
- 发射间隔约 0.025–0.035 秒；
- 按不同核心轮流发射，而不是先发完八颗火球再发雷球；
- 使用固定散射序列，不使用纯随机角度。

示例顺序：

```text
火1 → 雷1 → 冰1 → 火2 → 雷2 → 冰2 → ...
```

固定散射序列：

```text
0, -δ, +δ, -2δ, +2δ, -3δ, +3δ ...
```

这样同样的角度与构筑会产生较稳定结果，方便 A/B 测试和玩家学习。

---

## 6.4 推荐数据结构

```js
side.volleyQueue = [
  {
    coreId,
    type,
    lvl,
    emitAt,
    spreadIndex
  }
]
```

`LAUNCH` 阶段按时间依次将队列条目转化为物理 `projectile`。

---

# 7. EXECUTE：完全自动执行

## 7.1 自动执行阶段禁止输入

此阶段：

- 不显示构筑面板；
- 不允许移动板子；
- 不允许重新瞄准；
- 不允许使用刷新、出售或换位；
- 玩家只观察双方战斗。

首版不要加入主动技能。

---

## 7.2 弹珠边界规则

对玩家下半场：

- 左墙：反射；
- 右墙：反射；
- 中央裂隙侧：反射；
- 城堡侧：回收线，不反射。

AI 上半场完全镜像。

弹珠生命周期：

```text
中央发射器生成
→ 朝裂隙方向发射
→ 与墙和敌人反弹
→ 再次落回城堡侧
→ 穿过回收线
→ 被回收并销毁
```

当前的“外墙弹回”逻辑必须删除。

---

## 7.3 回收判定

弹珠只有满足以下条件才可回收：

- 已飞行超过 `MIN_FLIGHT_TIME`；
- 正朝己方回收线运动；
- 穿过 `RETURN_LINE`。

建议：

```text
MIN_FLIGHT_TIME = 0.35 秒
```

避免刚生成时因位置误差被立刻回收。

---

## 7.4 防止无限弹道

保留并强化当前的垂直速度约束：

```text
abs(vy) >= speed × MIN_VY_RATIO
```

建议：

```text
MIN_VY_RATIO = 0.28
```

同时增加：

```text
MAX_PROJECTILE_AGE = 5.5 秒
MAX_BOUNCES = 40
```

超过任一条件，弹珠进入强制召回。

---

## 7.5 双方执行完成条件

每一方分别维护：

```js
side.volleyDone
side.activeProjectileCount
```

当一方弹珠先全部回收：

- 该半场显示“回收完成”；
- 轻微压暗该半场；
- 玩家自然转而观察仍在执行的对手半场。

整个 `EXECUTE` 在以下任一条件下结束：

```text
双方都已自然回收完毕
或
EXECUTE_MAX_TIME 到达
```

---

# 8. RECALL：强制召回

## 8.1 为什么需要独立 RECALL

虽然大部分球会自然落回，但仍可能出现：

- 极长循环；
- 近水平运动；
- 被大量敌人卡住；
- 一方结束而另一方长时间不结束。

因此需要明确的强制召回阶段。

---

## 8.2 召回表现

剩余球：

- 失去碰撞和伤害；
- 沿曲线被吸向中央发射器；
- 逐渐缩小；
- 0.35–0.5 秒后销毁；
- 核心本身不发生变化。

此阶段只是生命周期收束，不是新的操作阶段。

---

# 9. RESOLVE：统一结算

统一结算严格按以下顺序执行。

## 9.1 第一步：结算本轮战果

每方记录：

```js
roundStats = {
  damageToBaseThreat,
  normalKilled,
  eliteKilled,
  bossDamage,
  bossKilled,
  boardCleared,
  raidCleared,
  projectilesReturnedNaturally,
  executeTime
}
```

不要只计算击杀数，因为 Boss 的部分伤害也应计入表现。

推荐使用“威胁移除值”：

```text
普通敌人总价值 = 1
精英敌人总价值 = 2
Boss 总价值 = 6
```

每次造成有效伤害时：

```text
移除值 +=
实际伤害 / 目标最大生命 × 目标威胁价值
```

突袭单位不计入共享战势，避免突袭产生新的突袭。

清空基础敌人：

```text
额外 +1.5 战果
```

发生突破：

```text
本轮战果 -2
```

---

## 9.2 第二步：共享战势移动

状态中只保留：

```js
state.momentum // -8 到 +8
```

定义：

- 正数：玩家占优，战势向 AI 方向推进；
- 负数：AI 占优，战势向玩家方向推进。

本轮差值：

```text
diff = 玩家战果 - AI 战果
```

映射：

| `abs(diff)` | 战势移动 |
|---:|---:|
| `< 1` | 0 |
| `1–3` | 1 |
| `3–6` | 2 |
| `> 6` | 3 |

方向由 `diff` 正负决定。

单轮最大只移动 3 格，避免一次爆发直接决定比赛。

---

## 9.3 第三步：触发突袭

当：

```text
momentum >= +8
```

则：

- AI 下一轮获得玩家发起的突袭；
- `momentum` 回退到 `+3`。

当：

```text
momentum <= -8
```

则：

- 玩家下一轮遭遇 AI 突袭；
- `momentum` 回退到 `-3`。

不是完全归零，因为连续占优仍应有价值；但回退足够大，防止连续每轮触发。

---

## 9.4 第四步：敌人统一下压

所有幸存敌人统一推进。

基础规则：

```text
advanceSteps = 1
```

骤死阶段：

```text
advanceSteps = 2
```

控制效果可减少推进步数。

推进使用离散行，而不是持续像素速度。

---

## 9.5 第五步：统一突破

一个结算阶段内，同一方最多触发一次突破事件。

规则：

- 只要有普通或精英越线：掉 1 心；
- 若有 Boss 越线：掉 2 心；
- Boss 与普通怪同时越线时取最大值，不累加；
- 所有越线敌人移除；
- 防线震荡清掉危险线前一行的普通敌人；
- 不再依赖实时 `BREACH_INVULN` 计时。

这样不会出现一帧连续碎三颗心的失控情况。

---

## 9.6 第六步：生成下一轮敌人

完成推进和突破后：

- 在入口行生成下一轮基础敌人；
- 加入上一轮触发的突袭；
- Boss 回合生成 Boss；
- 下一轮准备阶段，玩家已经能看到完整的新棋盘。

执行阶段不再刷怪。

---

## 9.7 第七步：资源结算

最终目标版本：

- 双方 `forgeEnergy +1`；
- 清空突袭可额外获得 `+1` 反击战势，或 `+1` 铸造点；
- 首版建议优先使用“反击战势 +1”，不再引入额外经济雪球。

---

# 10. 敌人从实时位移改成离散棋盘

## 10.1 推荐数据结构

```js
brick = {
  id,
  col,
  row,
  visualRow,
  w,
  h,
  hp,
  maxHp,
  tier,          // normal | elite | boss
  isRaid,

  chill,
  freezeTurns,
  pushSteps,

  flash,
  spawnT
}
```

`row` 决定逻辑位置。

`visualRow` 用于 0.3–0.5 秒的推进补间动画。

---

## 10.2 推荐棋盘

```text
BOARD_COLS = 7
BOARD_ROWS = 6
DANGER_ROW = 5
```

逻辑：

- 新敌人生成在 `row = 0`；
- 每轮通常向危险线推进 1 行；
- `row >= DANGER_ROW` 即突破；
- Boss 可占 2 列 × 2 行，但只用一个逻辑锚点。

---

## 10.3 新的 Y 坐标计算

```js
brickY(side, visualRow) {
  const usable = side.yMax - side.yMin - CFG.DANGER_PAD;
  const step = usable / CFG.BOARD_ROWS;

  if (side.sign > 0)
    return side.yMin + visualRow * step;

  return side.yMax - (visualRow + 1) * step;
}
```

推进时只修改 `row`，渲染阶段插值 `visualRow → row`。

---

# 11. 元素效果回合化

火和雷的即时效果可以直接保留。

冰、蒸汽、霜电必须从时间制改成回合制。

## 11.1 火球

保留：

- 命中范围爆炸；
- 二阶扩大爆炸；
- 炼狱火球每若干次主命中触发超级爆炸。

注意：

弹珠数量增大后，不应让八颗火球每次命中都无上限触发二次遍历。

建议：

- 每个核心拥有独立 `effectCooldown`；
- 同一个核心的范围爆炸最短间隔 0.08–0.12 秒；
- 特效可以每次播，二次伤害按冷却触发。

---

## 11.2 雷球

保留：

- 闪电链；
- 二阶链数增加。

原有“完美接球触发雷神追击”删除。

雷神球改为：

```text
同一核心累计 6 次主命中
→ 自动向当前生命最高的敌人追加雷神追击
```

这样仍然有独特终极机制，但不再依赖板子。

---

## 11.3 冰球

删除：

- `slowUntil`；
- 按秒减速；
- 实时像素速度倍率。

改为：

```js
brick.chill += chillValue
```

建议：

| 冰球 | 单次主命中寒冷值 |
|---|---:|
| 一级 | 25 |
| 二阶 | 40 |
| 永冻球 | 50 |

当：

```text
chill >= 100
```

则：

```text
freezeTurns = 1
chill -= 100
```

结算推进时：

```text
freezeTurns > 0
→ 本轮不推进
→ freezeTurns -1
```

永冻球“累计命中冻结一整排”仍可保留：

- 同一核心累计 4 次主命中；
- 对目标所在行施加一次 `freezeTurns = 1`；
- Boss 需要两次触发才冻结。

---

## 11.4 蒸汽

原实时击退像素改为：

```text
目标本轮 pushSteps = 1
```

结算时：

```text
目标先向入口方向退 1 行
再执行正常推进
```

同一敌人每轮最多被蒸汽击退一行。

蒸汽因此成为真正的“防线管理”构筑。

---

## 11.5 霜电

命中后：

```text
普通 / 精英：
freezeTurns = max(freezeTurns, 1)

Boss：
增加 frostGauge
达到阈值后 freezeTurns = 1
```

连锁目标也获得较弱寒冷值。

霜电定位为对精英和 Boss 的稳定控制。

---

# 12. 突袭与防雪球

## 12.1 突袭出现时机

突袭只在下一轮开始前生成。

因果链：

```text
这一轮玩家战果领先
→ 结算时共享战势推进
→ 达到阈值
→ 显示“下一轮对手将遭遇突袭”
→ 下一轮准备阶段即可看到特殊突袭单位
```

---

## 12.2 突袭单位规则

- 使用明显橙色边框或“⚔”标记；
- `isRaid = true`；
- 击杀不计入共享战势；
- 不产生新的突袭；
- 同一方最多同时存在一批突袭；
- 突袭未清完时不会叠加第二批。

---

## 12.3 清空突袭的反击价值

推荐：

```text
清空本轮所有突袭
→ 本轮结算共享战势向防守方回拉 1 格
```

这是可见、可解释的反打机会。

不再使用 V2 的“清突袭 +20 专注”，因为专注系统已删除。

---

# 13. AI 重构

## 13.1 删除 AI 板子逻辑

删除：

- `AI.catch`；
- `AI.aimError` 作为接球误差；
- `AI.paddleSpeed`；
- `updateAIPaddle()`；
- `aiCatchRoll`；
- `aiRolled` / `aiCatch`。

---

## 13.2 AI 选球继续沿用当前逻辑

当前 `aiPickDraft()` 已具备：

- 优先立即升级；
- 考虑空位；
- 考虑纯系三级；
- 考虑融合；
- 加入一定随机性。

可以保留并增加：

- 是否保存铸造点；
- 是否因满位而放弃；
- 当前敌群密度对元素偏好的影响。

例如：

- 敌人密集：火权重增加；
- 分散多列：雷权重增加；
- 危险线压力大：冰权重增加。

---

## 13.3 AI 瞄准第一版

第一版不必做复杂物理搜索。

流程：

1. 找到威胁最高的敌人：
   - 距危险线最近；
   - 精英和 Boss 权重更高；
   - 周围敌人密集权重更高。
2. 计算中央发射器指向目标中心的角度；
3. 加入与难度相关的偏差；
4. 限制在合法角度范围。

```js
score =
dangerWeight
+ tierWeight
+ nearbyDensity
+ remainingHpWeight
```

---

## 13.4 AI 瞄准第二版

核心循环成立后，可以做轻量候选角模拟：

- 生成 9–15 个候选角；
- 每个角只模拟前 1.2–1.8 秒；
- 忽略复杂元素效果；
- 只统计预计碰撞数和高威胁目标命中；
- 选择最高分角度并加入少量误差。

不要一开始就做完整 AI 物理推演。

---

# 14. UI / UX 重构

## 14.1 战斗阶段界面

```text
┌────────────────────────┐
│ AI   ❤️❤️❤️     核心阵列 │
│ 🔥Ⅱ  ⚡Ⅰ  ❄️Ⅱ  空       │
│                        │
│       AI 简化战场       │
│                        │
├──── 玩家 ← 战势 → AI ────┤
│                        │
│        玩家主战场       │
│                        │
│       中央发射器 ↑      │
│ 🔥Ⅱ  ⚡Ⅰ  ❄️Ⅱ  空       │
│ 玩家  ❤️❤️❤️            │
└────────────────────────┘
```

删除：

- 板子；
- 专注条；
- 接球提示；
- 12 秒战斗倒计时。

---

## 14.2 AIM 阶段

显示：

- 中央发射器；
- 当前角度线；
- 两次反射预览；
- “拖动瞄准，松手齐射”；
- 对手上一轮构筑和当前棋盘仍可见。

不使用全屏遮罩，避免切断对手信息。

---

## 14.3 LAUNCH 阶段

四个核心依次向中央发射器输送光束。

随后弹珠连续喷出。

需要让玩家看到：

```text
哪个核心
→ 生成了什么球
→ 生成了多少颗
```

---

## 14.4 EXECUTE 阶段

- 玩家半场完整特效；
- AI 半场保留约 25%–35% 细节；
- AI 不显示小伤害数字；
- AI 只显示关键进化效果、危险线、Boss、清屏、突破；
- 一方提前回收完成后，该半场轻微压暗，提示用户看另一方。

---

## 14.5 RESOLVE 阶段

中央显示一条非常短的结果：

```text
本轮战果
你  10.8   vs   8.1  AI
战势 → AI 方向 +1
```

随后播放：

- 战势移动；
- 敌人整行下压；
- 突破掉心；
- 新一轮敌人进入。

顺序必须清楚，不能同时播放。

---

# 15. 新状态与数据结构

## 15.1 `state`

```js
state = {
  phase: 'menu'
    | 'prepare'
    | 'aim'
    | 'launch'
    | 'execute'
    | 'recall'
    | 'resolve'
    | 'over',

  round,
  sudden,

  prepareT,
  aimT,
  launchT,
  executeT,
  recallT,
  resolveT,

  momentum,          // -8 .. +8

  draft,
  bag,
  initialDraftsLeft,

  p,
  e,

  texts,
  parts,
  bolts,
  rings,
  flyers,
  shake,
  hitstop,
  time
}
```

---

## 15.2 `side`

```js
side = {
  key,
  isAI,
  sign,

  cores: [null, null, null, null],

  projectiles: [],
  volleyQueue: [],
  volleyDone: false,

  aimAngle: 0,
  aimConfirmed: false,

  bricks: [],

  hearts: 3,
  forgeEnergy: 0,
  pendingRaid: 0,
  activeRaidCount: 0,

  roundStats: {
    threatRemoved: 0,
    breach: false,
    raidCleared: false,
    naturalReturns: 0,
    forcedReturns: 0
  },

  firstTier2: 0,
  firstCapstone: 0
}
```

删除：

```text
paddle
focus
meter
raidWarnT
perfectStreak
catches
perfects
```

---

## 15.3 `projectile`

```js
projectile = {
  id,
  coreId,
  type,
  lvl,

  x,
  y,
  vx,
  vy,
  speed,
  r,

  baseDmg,
  age,
  bounceCount,
  active,
  recalling,

  trail,
  immune,

  novaCount,
  stormCount,
  freezeCount
}
```

删除：

```text
slot 作为物理起点
padCd
boost
aiRolled
aiCatch
docking
```

`coreId` 继续保留，用来限制同一核心的二次效果触发频率。

---

# 16. `config.js` 重构清单

## 16.1 删除或停用

```js
COMBAT_TIME
FOCUS_MAX
FOCUS_NORMAL
FOCUS_PERFECT
FOCUS_DECAY
FOCUS_DMG_MAX
FOCUS_RAID_CLEAR

PADDLE_W
PADDLE_H
PADDLE_OFF
PADDLE_SPEED
PADDLE_MAX_ANGLE
PERFECT_ZONE
PERFECT_BOOST
MAGNET_PX

AI.catch
AI.aimError
AI.paddleSpeed

crossRounds()
SUDDEN_SPEED_STEP
```

---

## 16.2 新增

```js
AIM_TIME: 0,                 // 首轮测试不限时
AIM_MAX: 1.134,              // 65°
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

CORE_SHOTS: {
  1: 2,
  2: 4,
  3: 8
},

BOARD_COLS: 7,
BOARD_ROWS: 6,
DANGER_ROW: 5,

MOMENTUM_MAX: 8,
MOMENTUM_RESET: 3,
MOMENTUM_MAX_SHIFT: 3,

FORGE_MAX: 3,
FORGE_GAIN: 1,
INITIAL_DRAFTS: 2,

AI_AIM_ERROR: 0.12
```

---

## 16.3 新的伤害工具函数

```js
CFG.coreShots = (core) => {
  if (CFG.isCapstone(core)) return 8;
  return core.lvl === 2 ? 4 : 2;
};

CFG.coreTotalDmg = (core) => {
  const info = CFG.BALL_TYPES[core.type];

  if (info.base) {
    const mul = core.lvl === 1 ? 1.0
      : core.lvl === 2 ? 2.1
      : 5.2;

    return CFG.BASE_DMG[core.type] * mul;
  }

  const [a, b] = info.from;
  const base = (CFG.BASE_DMG[a] + CFG.BASE_DMG[b]) / 2;
  return base * 4.8;
};

CFG.projectileDmg = (core) =>
  CFG.coreTotalDmg(core) / CFG.coreShots(core);
```

---

# 17. `game.js` 函数级迁移

## 17.1 保留

| 当前函数 | 处理 |
|---|---|
| `reset()` | 扩展新状态 |
| `refillBag()` | 保留 |
| `drawFromBag()` | 保留 |
| `rollDraft()` | 保留并加入跳过/铸造点 |
| `chooseDraft()` | 保留 |
| `chooseReplace()` | 增加取消 |
| `acquireLevelOne()` | 保留 |
| `evolutionOptions()` | 保留 |
| `applyEvolution()` | 保留 |
| `compactCores()` | 保留 |
| `revealAI()` | 保留 |
| `aiPickDraft()` | 保留并扩展 |
| `hitBrick()` | 保留即时伤害，重做控制效果 |
| `damageBrick()` | 保留并记录威胁移除值 |
| `makeBolt()` | 保留 |
| `updateFx()` | 保留 |
| `endMatch()` | 保留 |

---

## 17.2 删除

| 当前函数 | 原因 |
|---|---|
| `setPaddleX()` | 不再持续操作板子 |
| `updatePlayerPaddle()` | 删除板子 |
| `updateAIPaddle()` | AI 改为一次瞄准 |
| `tryPaddle()` | 删除接球 |
| `perfectBolt()` | 雷神机制重做 |
| `projDmg()` 中专注倍率 | 删除专注 |
| `updateBricks()` 实时移动 | 改为结算推进 |
| `addMeter()` | 改为共享战势 |
| `raidWarnT` 实时预警 | 改为结算事件 |

---

## 17.3 新增

```text
beginAim()
setAimAngle()
confirmAim()
chooseAIAim()

buildVolleyQueue()
beginLaunch()
emitProjectile()
updateLaunch()

beginExecute()
updateExecute()
checkNaturalReturn()
collectProjectile()

beginRecall()
updateRecall()

beginResolve()
calculateRoundPerformance()
applyMomentum()
scheduleRaid()
advanceEnemies()
resolveBreach()
spawnNextRound()
gainForgeEnergy()
finishResolve()
```

---

# 18. `game.js` 主更新伪代码

```js
update(dt) {
  updateFx(dt);

  switch (state.phase) {
    case 'prepare':
      updatePrepare(dt);
      break;

    case 'aim':
      updateAim(dt);
      break;

    case 'launch':
      updateLaunch(dt);
      updateProjectiles(dt);
      break;

    case 'execute':
      updateProjectiles(dt);

      if (bothSidesVolleyDone() ||
          state.executeT >= CFG.EXECUTE_MAX_TIME) {
        beginRecall();
      }
      break;

    case 'recall':
      updateRecall(dt);

      if (allProjectilesRemoved()) {
        beginResolve();
      }
      break;

    case 'resolve':
      updateResolveAnimation(dt);

      if (state.resolveT <= 0) {
        beginPrepare(state.round + 1);
      }
      break;
  }
}
```

---

# 19. 新弹珠更新伪代码

```js
updateProjectile(side, p, dt) {
  p.age += dt;

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  reflectLeftRightWalls(p);
  reflectRiftWall(side, p);

  collideWithBricks(side, p);

  enforceMinimumVerticalSpeed(p);

  if (crossedReturnLine(side, p) &&
      p.age >= CFG.MIN_FLIGHT_TIME) {
    collectProjectile(side, p, true);
    return;
  }

  if (p.age >= CFG.MAX_PROJECTILE_AGE ||
      p.bounceCount >= CFG.MAX_BOUNCES) {
    markForRecall(p);
  }
}
```

不再存在城堡侧外墙反弹。

---

# 20. 新敌人结算伪代码

```js
resolveEnemies(side) {
  let bossBreached = false;
  let anyBreached = false;

  for (const b of side.bricks) {
    if (b.pushSteps > 0) {
      b.row = Math.max(0, b.row - b.pushSteps);
    }

    let advance = state.sudden ? 2 : 1;

    if (b.freezeTurns > 0) {
      advance = 0;
      b.freezeTurns--;
    }

    b.row += advance;
    b.pushSteps = 0;

    if (b.row >= CFG.DANGER_ROW) {
      anyBreached = true;
      bossBreached ||= b.tier === 'boss';
      b.remove = true;
    }
  }

  side.bricks = side.bricks.filter(b => !b.remove);

  if (anyBreached) {
    const cost = bossBreached ? 2 : 1;
    side.hearts = Math.max(0, side.hearts - cost);
    applyDefenseShock(side);
  }
}
```

---

# 21. `render.js` 重构清单

## 21.1 保留

- `drawTopBar()`；
- `drawBottomBar()` 的核心和心数部分；
- `drawCannons()`；
- `drawBricks()`；
- `drawProjectiles()`；
- 元素、粒子、闪电、冲击环；
- `drawFlyers()`；
- 敌方细节降级；
- 濒危边框。

---

## 21.2 删除

- `drawPaddle()`；
- 专注条；
- 战斗 12 秒倒计时条；
- 双方独立 `drawMeter()`。

---

## 21.3 新增

```text
drawLauncher()
drawAimPreview()
drawVolleyQueue()
drawReturnLine()
drawSharedMomentum()
drawRoundResult()
drawAdvanceAnimation()
drawRecallBeams()
drawSideDoneState()
```

---

## 21.4 共享战势位置

共享战势放在中央裂隙：

```text
玩家  ●●●●○○○○|○○○○○○○○  AI
```

或使用连续条：

```text
玩家  ←───────●───────→ AI
```

结算时用明显补间显示移动方向。

---

# 22. `ui.js` 重构清单

## 22.1 保留

- `showDraft()`；
- `showReplace()`；
- `showEvolve()`；
- AI 揭示；
- 教学；
- 游戏结束；
- Toast；
- `sheet`。

---

## 22.2 删除

- `bindPaddle()`；
- 键盘左右移动；
- “战斗中 · 滑动板子接球”文案；
- 所有专注、接球和完美提示。

---

## 22.3 新增

```text
bindAim()
showForgeChoice()
skipForge()
showAimHint()
showRoundResult()
showMomentumShift()
```

`bindAim()` 只在 `phase === 'aim'` 时响应。

---

## 22.4 新提示文案

### PREPARE

```text
选择新球，或保存本轮铸造点
```

### AIM

```text
拖动选择角度 · 松手齐射
```

### EXECUTE

不弹教程 Toast，让玩家观察。

### RESOLVE

```text
你本轮战果领先，战势向对手推进
```

---

# 23. `index.html` 与 `style.css`

## 23.1 开始页规则更新

删除：

```text
滑动板子接球，攒专注
```

改成：

```text
🎯 每轮只瞄准一次，松手发射整套弹珠
✨ 弹珠会自动反弹、分裂、爆炸和连锁
⚔️ 双方每轮比较战果，表现更好就把战势推向对手
💔 幸存敌人会在结算时下压，谁先被突破三次谁输
```

---

## 23.2 DOM 结构

可以继续保持：

```text
HUD
ARENA_CANVAS
PREPARE_SHEET
START_OVERLAY
GAMEOVER_OVERLAY
```

无需增加大量 DOM。

瞄准线、共享战势、回合结算全部优先使用 Canvas 绘制。

---

# 24. `audio.js`

保留现有：

- 命中；
- 爆炸；
- 连锁；
- 冻结；
- 融合；
- Boss；
- 胜负。

新增或调整：

| 事件 | 音效 |
|---|---|
| 瞄准确认 | 短促蓄力 |
| 齐射开始 | 机械发射 / 能量喷射 |
| 多球连续发射 | 轻微音高递增 |
| 自然回收 | 柔和吸附 |
| 强制召回 | 磁力上升音 |
| 战势移动 | 中央拉锯音 |
| 敌人整行下压 | 低频脚步/压迫音 |
| 掉心 | 明确破碎音 |

多球命中时必须限制音效并发，使用节流或聚合，不允许 32 颗球同时触发 32 个独立声音。

---

# 25. 性能策略

## 25.1 物理复杂度

极限：

```text
32 球 × 40 敌人 × 双方
```

Canvas 原型可接受，但应：

- 先做简单 AABB / 圆形碰撞；
- 每帧只检查本半场；
- 敌人按行或网格做粗筛；
- 弹珠之间继续不碰撞；
- AI 半场减少尾迹和粒子。

---

## 25.2 二次伤害限制

弹珠数量增加后，最大性能风险不在基础碰撞，而在：

- 火焰范围遍历；
- 雷电链目标排序；
- 伤害数字；
- 粒子；
- 音效。

建议：

- 每个核心的二次效果设置 0.08–0.12 秒触发冷却；
- 伤害数字按敌人每 0.1 秒聚合；
- AI 半场不显示普通伤害数字；
- 粒子总量继续硬上限；
- 闪电链只排序附近候选，不对全场频繁完整排序；
- 可按 7 列建立简单空间桶。

---

## 25.3 确定性

为了方便测试，建议加入简单种子随机：

```text
?seed=12345
```

共同三选一、初始敌人和散射序列都由种子控制。

同一 Seed 下，V2 和 V3 可以使用相同构筑与敌人序列做 A/B 对照。

---

# 26. 埋点扩展

保留当前 `Tele`，新增：

```text
aim_start
aim_change
aim_confirm
volley_built
projectile_emitted
projectile_returned
projectile_forced_recall
side_volley_done
execute_end

round_performance
momentum_shift
raid_scheduled
raid_spawned
raid_cleared

enemy_advance
breach_resolved

forge_gain
forge_spend
forge_skip
draft_cancel_replace
```

每轮记录：

```js
{
  round,
  playerAngle,
  aiAngle,
  playerCoreSnapshot,
  aiCoreSnapshot,
  emittedCount,
  naturalReturnRate,
  executeDuration,
  threatRemoved,
  enemiesRemaining,
  momentumBefore,
  momentumAfter,
  hearts
}
```

---

# 27. 实施顺序

不要一次性把所有目标功能同时完成。

## M0：冻结 V2 基线

- 给 `9c74892` 打 Tag，例如 `v2-paddle-beat`；
- 保留当前 `main` 可运行版本；
- 新建分支：

```text
feat/volley-loop-v3
```

- 记录 5 局 V2 录像和 Telemetry。

---

## M1：只重构弹珠生命周期

暂时保留当前每回合共同三选一和元素成长。

完成：

- 新增 `AIM / LAUNCH / EXECUTE / RECALL`；
- 删除板子和专注；
- 中央统一发射器；
- 一次瞄准；
- 2/4/8 物理球；
- 回收线；
- 强制召回；
- 敌人暂时不移动。

**完成标准：**

> 单边测试中，一次瞄准后整套 Build 能稳定齐射、反弹并全部回收，无永久卡球。

---

## M2：重构敌人回合推进

完成：

- `row / visualRow`；
- 执行阶段敌人静止；
- 结算阶段统一下压；
- 统一突破；
- 结算后生成下一波；
- Boss 回合；
- 骤死阶段推进两格。

**完成标准：**

> 玩家能清楚说出“这一轮没打死的敌人，在结算时向下走了一格”。

---

## M3：回合化元素控制

完成：

- 冰寒冷值；
- 永冻整排冻结；
- 蒸汽回合击退；
- 霜电冻结；
- 雷神新自动触发条件；
- 二次效果冷却。

**完成标准：**

> 三种基础元素和三种终极的战斗差异可以不看文字直接识别。

---

## M4：共享战势和突袭

完成：

- 威胁移除值；
- 双方战果对比；
- 共享战势；
- 阈值突袭；
- 突袭不再产生战势；
- 清突袭反拉战势。

**完成标准：**

> 玩家能明确解释“为什么下一轮我/对方多了一批怪”。

---

## M5：铸造点与取消替换

完成：

- `forgeEnergy`；
- 保存能量；
- 每轮最多一次铸造；
- 开局两次初始选球；
- 满位可取消替换；
- AI 可选择保存。

**完成标准：**

> 满四格时，玩家不会觉得系统强迫自己拿垃圾或破坏现有 Build。

---

## M6：表现与测试

完成：

- 轨迹预览；
- 发射阵列输能；
- 回收；
- 战果展示；
- 战势移动；
- 下压动画；
- 敌方简化；
- Seed；
- Telemetry 导出；
- A/B 测试。

---

# 28. 最小可玩版本范围

第一版 V3 只需要：

```text
四个核心位
三个基础元素
三种终极
一级自动升级
二阶选择进化
共同三选一
一次瞄准
2/4/8 齐射
自动反弹
自然回收
统一下压
三颗心
共享战势
AI 对手
```

暂时不要加入：

- 主动技能；
- 局外成长；
- 广告；
- 赛季段位；
- 装备；
- 遗物；
- 第四元素；
- 刷新与金币；
- 炮口位置策略；
- 真实玩家匹配。

---

# 29. A/B 测试设计

## 29.1 对照版本

### A 组

当前：

```text
V2 分段持续板子接球
```

### B 组

新版本：

```text
V3 一次瞄准齐射回合
```

使用相同：

- Seed；
- 三选一序列；
- 敌人布局；
- AI 构筑策略；
- 基础数值；
- 测试时长。

---

## 29.2 观察问题

不先解释设计意图，只观察：

1. 玩家战斗时是否会看上半场；
2. 玩家是否能理解球从核心生成；
3. 玩家是否期待齐射结果；
4. 自动执行时是否无聊；
5. 玩家是否理解敌人为什么下压；
6. 玩家是否理解战势为什么移动；
7. 玩家能否解释失败原因；
8. 玩家更愿意立即再玩哪一版。

---

## 29.3 一局后提问

只问：

1. **你这一轮真正做了哪些决策？**
2. **刚才战势为什么向一边移动？**
3. **对手什么时候让你感到有压力？**
4. **你觉得自己为什么赢或为什么输？**
5. **自动弹珠飞行时，你主要在看什么？**
6. **下一局你最想换哪一种构筑？**

---

# 30. 首轮通过标准

| 指标 | 建议目标 |
|---|---:|
| 首局后能解释完整回合 | ≥ 80% |
| 能解释敌人统一下压 | ≥ 85% |
| 能解释共享战势来源 | ≥ 70% |
| 能说出对手至少一个关键状态 | 每局 ≥ 2 次 |
| AIM 平均时间 | 1–3 秒 |
| 自动执行阶段明显无聊反馈 | < 25% 玩家 |
| 单轮最长执行 | ≤ 6 秒 |
| 强制召回比例 | < 15% 弹珠 |
| 首次二阶 | 第 1–3 回合 |
| 首次终极 | 第 4–7 回合 |
| 单局时间 | 2–3.5 分钟 |
| 玩家能归因失败 | ≥ 70% |
| B 组立即重开意愿高于 A 组 | 明显提升 |

---

# 31. 风险与应对

## 风险一：自动执行太被动

先尝试：

- 缩短执行时间；
- 增强结算比较；
- 强化对手濒危状态；
- 让终极球机制更有观看价值；
- 提高弹珠视觉密度；
- 让一方提前结束后自然观察另一方。

不要第一时间恢复持续板子。

核心验证通过后，才可以测试：

> 每轮一次、低频、可选的主动技能。

---

## 风险二：瞄准成为唯一胜负因素

应对：

- 只显示两次反射；
- 敌人碰撞体略宽；
- 固定扇形散射；
- 元素机制提供容错；
- 控制角度合法范围；
- 调整到优秀角度只比普通角度高约 20%–35%。

---

## 风险三：32 球导致画面混乱

应对：

- 发射错峰；
- 降低尾迹长度；
- AI 半场减少细节；
- 聚合伤害数字；
- 控制粒子；
- 核心颜色和轨迹保持一致；
- 终极球使用共同外圈或连线，便于识别来源。

若仍过密，可改为：

```text
一级 2
二阶 3
终极 6
```

但第一轮优先测试 2/4/8，因为火力守恒最自然。

---

## 风险四：离散推进削弱实时压迫感

应对：

- 危险行明显；
- 结算下压动画有重量；
- 濒危时屏幕边缘和音效持续提醒；
- 准备和瞄准阶段始终显示下一次推进会突破的敌人；
- 可对“下一轮必漏”的敌人显示预警。

---

## 风险五：每轮等待 AI 球回收

应对：

- AI 与玩家相同执行上限；
- 一方结束后压暗己方、突出对方；
- `EXECUTE_MAX_TIME` 硬上限；
- 强制召回演出快速；
- AI 瞄准避免极端横向弹道。

---

# 32. 最终产品判断

V2 已经解决了：

> “背包为什么不自然？”

V3 要解决的是更根本的问题：

> “弹珠战斗为什么仍然让玩家没有余量关注对手？”

最终应该形成这条完整闭环：

```text
共同三选一
→ 核心自然升级 / 融合
→ 一次选择发射角
→ 整套 Build 齐射
→ 自动弹珠演出
→ 玩家观察自己与对手
→ 本轮战果比较
→ 共享战势移动
→ 幸存敌人统一下压
→ 一方濒危或遭遇突袭
→ 下一轮重新构筑和瞄准
```

产品的核心不再是：

> “我能不能一直把每颗球接住？”

而是：

> “我做出的这套弹珠构筑，能否在这一轮比对手更高效地解决压力？”

这更接近《赵云与阿斗》的真正结构：

- 决策低频；
- 战斗自动验证；
- 对手始终可观察；
- 结果清晰可比较；
- 每轮都有逐渐逼近的死亡时钟。

---

# 33. 开发执行摘要

最优开发顺序：

```text
1. 保留当前 Core / Draft / Evolution
2. 删除 Paddle / Focus
3. 新增一次 Aim
4. 改成 2/4/8 Volley Queue
5. 改外墙反弹为 Return Line
6. 增加 Recall
7. 敌人改成回合静止、结算推进
8. 冰/蒸汽/霜电改为回合状态
9. 独立 Meter 改共享 Momentum
10. 最后加入 Forge Energy
```

第一阶段最关键的验证问题只有一个：

> **一次瞄准后，看整套弹珠自动完成一轮战斗，是否比持续追着板子接球更自然、更有构筑验证感，也更愿意看对手？**

这个问题成立后，再继续增加内容和商业化系统。

// ============================================================
//  DOM 交互：镜像商店 / 4 球位合成融合 / 板子拖控 / 段位结算
// ============================================================
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const P = () => Game.state.p;
  let cells = [];
  let cards = [];
  let selected = -1;
  let shopPick = -1;
  let drag = null;
  let shopDrag = null;
  let skipShopClick = false;
  let hudCache = {};
  let lastCoins = -1;

  function init() {
    buildSlots();
    buildShop();
    buildCodex();
    bindPaddle();
    bindButtons();
    bindHooks();
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    refresh();
  }

  // ---------- 球位 ----------
  function buildSlots() {
    const bp = $('slots');
    bp.innerHTML = '';
    cells = [];
    for (let i = 0; i < CFG.SLOTS; i++) {
      const c = document.createElement('div');
      c.className = 'cell empty';
      c.dataset.idx = i;
      bp.appendChild(c);
      cells.push(c);
    }
    bp.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }

  // ---------- 板子操作：战场区域滑动 + 键盘 ----------
  function bindPaddle() {
    const wrap = $('arena-wrap');
    let holding = false;
    const toX = (clientX) => {
      const r = wrap.getBoundingClientRect();
      return ((clientX - r.left) / r.width) * Game.W;
    };
    wrap.addEventListener('pointerdown', (e) => {
      holding = true;
      Game.setPaddleX(toX(e.clientX));
      // 捕获失败（部分浏览器/合成事件）不能影响操作
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    });
    wrap.addEventListener('pointermove', (e) => {
      if (holding) Game.setPaddleX(toX(e.clientX));
    });
    const stop = () => { holding = false; };
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);

    const keymap = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
    window.addEventListener('keydown', (e) => {
      const k = keymap[e.key];
      if (k) { Game.keys[k] = true; e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => {
      const k = keymap[e.key];
      if (k) Game.keys[k] = false;
    });
  }

  // ---------- 镜像商店 ----------
  function buildShop() {
    const shop = $('shop-cards');
    shop.innerHTML = '';
    cards = [];
    for (let i = 0; i < CFG.SHOP_SIZE; i++) {
      const c = document.createElement('button');
      c.className = 'shop-card sold';
      c.dataset.i = i;
      c.addEventListener('pointerdown', (e) => {
        const i = +c.dataset.i;
        if (!P().shop[i]) return;
        shopDrag = { i, sx: e.clientX, sy: e.clientY, moved: false, ghost: null, pid: e.pointerId };
      });
      c.addEventListener('click', () => {
        if (skipShopClick) { skipShopClick = false; return; }
        const i = +c.dataset.i;
        if (!P().shop[i]) return;
        if (shopPick === i) { shopPick = -1; refresh(); return; }
        handleBuy(Game.buy(P(), i));
      });
      shop.appendChild(c);
      cards.push(c);
    }
  }

  function handleBuy(res) {
    if (!res) return;
    if (res.needPick) {
      shopPick = res.shopI;
      toast('球位满了 · 再点一个高亮的球，把这张卡合进去');
      refresh();
      return;
    }
    shopPick = -1;
    if (res.err) { toast(res.err); Sfx.click(); refresh(); return; }
    Sfx.buy();
    if (res.kind === 'up') {
      const u = CFG.PADDLE_UPGRADES[res.type];
      toast(`${u.emoji} ${u.name}${CFG.TIER_NAMES[res.tier]} · ${u.desc(res.tier)}`);
    } else if (res.act === 'fuse') {
      const O = CFG.BALL_TYPES[res.type];
      Sfx.fuse(); vibe([30, 40, 60]); confetti();
      toast(`✨ 融合成功：${O.emoji}${O.name}！`);
      pulse(cells[res.slot]);
    } else if (res.act === 'level') {
      Sfx.merge(); vibe(35);
      toast(`⬆️ 合成升级 Lv.${res.lvl}`);
      pulse(cells[res.slot]);
    } else {
      if (res.rar === 'SSR') { Sfx.ssr(); vibe([40, 60, 40, 60]); confetti(); toast('🌟 传说卡到手！'); }
      pulse(cells[res.slot]);
    }
    refresh();
  }

  // ---------- 融合图鉴 ----------
  function buildCodex() {
    const box = $('codex-list');
    box.innerHTML = '';
    for (const [key, out] of Object.entries(CFG.FUSIONS)) {
      const [a, b] = key.split('+');
      const A = CFG.BALL_TYPES[a], B = CFG.BALL_TYPES[b], O = CFG.BALL_TYPES[out];
      const row = document.createElement('div');
      row.className = 'codex-row';
      row.innerHTML =
        `<span class="cx-in">${A.emoji}${B.emoji}</span>` +
        `<span class="cx-arrow">→</span>` +
        `<span class="cx-out" style="color:${O.color}">${O.emoji} ${O.name}</span>` +
        `<span class="cx-desc">${O.desc}</span>`;
      box.appendChild(row);
    }
  }

  function bindButtons() {
    $('start-btn').addEventListener('click', () => {
      if (Game.startMatch()) {
        $('start').hidden = true;
        Sfx.click();
        tutorial();
        refresh();
      }
    });

    $('reroll-btn').addEventListener('click', () => {
      const res = Game.reroll(P());
      if (!res) return;
      if (res.err) { toast(res.err); Sfx.click(); return; }
      Sfx.roll();
      refresh();
    });

    $('speed-btn').addEventListener('click', () => {
      if (Game.state.phase !== 'battle') return;
      Game.toggleSpeed();
      Sfx.click();
      refresh();
    });

    $('sell-btn').addEventListener('click', () => {
      if (selected < 0 || !P().slots[selected]) return;
      const v = Game.sell(P(), selected);
      Sfx.coin();
      toast(`出售成功 +${v}💰`);
      select(-1);
      refresh();
    });

    $('codex-btn').addEventListener('click', () => { $('codex').hidden = false; Sfx.click(); });
    $('codex-close').addEventListener('click', () => { $('codex').hidden = true; Sfx.click(); });
    $('rules-btn').addEventListener('click', () => { $('codex').hidden = false; Sfx.click(); });

    $('restart-btn').addEventListener('click', () => {
      Game.reset();
      Game.startMatch();
      select(-1);
      $('gameover').hidden = true;
      Sfx.click();
      refresh();
    });
  }

  function bindHooks() {
    Game.hooks = {
      waveStart(w, stipend, interest) {
        toast(`🌊 第 ${w} 波 · 军费+${stipend}💰${interest > 0 ? ` · 利息+${interest}💰` : ''}`);
        refresh();
      },
      perfect(bonus) { toast(`🛡️ 完美防守 +${bonus}💰`); Sfx.coin(); },
      leak(sideKey) { if (sideKey === 'p') flashHud(); },
      boss() { toast('👿 双方 BOSS 来袭！'); },
      attack(fromKey) {
        toast(fromKey === 'p' ? '⚔️ 攻击槽满！突袭小队冲向对面！' : '⚠️ 对手派出了突袭小队！');
      },
      aiEvent(msg) { toast(msg); },
      gameover(result) { showGameOver(result); },
    };
  }

  // ---------- 拖拽：移动 / 升级 / 融合 / 出售 ----------
  function onDown(e) {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const idx = +cell.dataset.idx;
    if (shopPick >= 0) {
      handleBuy(Game.buy(P(), shopPick, idx));
      return;
    }
    if (!P().slots[idx]) { select(-1); return; }
    drag = { from: idx, sx: e.clientX, sy: e.clientY, moved: false, ghost: null, pid: e.pointerId };
    try { cell.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onMove(e) {
    if (shopDrag && e.pointerId === shopDrag.pid) {
      const dx = e.clientX - shopDrag.sx, dy = e.clientY - shopDrag.sy;
      if (!shopDrag.moved && dx * dx + dy * dy > 64) {
        shopDrag.moved = true;
        const card = P().shop[shopDrag.i];
        if (!card) { shopDrag = null; return; }
        const g = document.createElement('div');
        g.className = 'ghost';
        g.textContent = card.kind === 'ball' ? CFG.BALL_TYPES[card.type].emoji : CFG.PADDLE_UPGRADES[card.type].emoji;
        document.body.appendChild(g);
        shopDrag.ghost = g;
        shopPick = shopDrag.i;
        highlightShopTargets();
      }
      if (shopDrag.moved && shopDrag.ghost) {
        shopDrag.ghost.style.left = e.clientX + 'px';
        shopDrag.ghost.style.top = e.clientY + 'px';
        const el = document.elementFromPoint(e.clientX, e.clientY);
        previewShopDrop(el);
      }
      return;
    }
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && dx * dx + dy * dy > 64) {
      drag.moved = true;
      const cell = P().slots[drag.from];
      const g = document.createElement('div');
      g.className = 'ghost';
      g.textContent = CFG.BALL_TYPES[cell.type].emoji;
      document.body.appendChild(g);
      drag.ghost = g;
      cells[drag.from].classList.add('drag-src');
      const sz = $('sell-zone'), shop = $('shop');
      sz.style.top = shop.offsetTop + 'px';
      sz.style.height = shop.offsetHeight + 'px';
      sz.hidden = false;
      sz.textContent = `🗑️ 拖到这里出售 +${Game.value(cell)}💰`;
    }
    if (drag.moved && drag.ghost) {
      drag.ghost.style.left = e.clientX + 'px';
      drag.ghost.style.top = e.clientY + 'px';
      const el = document.elementFromPoint(e.clientX, e.clientY);
      $('sell-zone').classList.toggle('hover', !!(el && el.closest('#sell-zone')));
      previewMerge(el);
    }
  }

  // 拖拽悬停时预告结果：能升级 / 能融合成什么 / 为什么不能合
  function previewMerge(el) {
    cells.forEach((c) => c.classList.remove('can-level', 'can-fuse'));
    const target = el && el.closest('.cell');
    if (!target) return;
    const to = +target.dataset.idx;
    if (to === drag.from) return;
    const side = P();
    const A = side.slots[drag.from], B = side.slots[to];
    if (!B) { setInfo('放到空位'); return; }
    const m = Game.mergeKind(A, B);
    if (!m) {
      const sameTier2 = CFG.BALL_TYPES[A.type].tier === 2 || CFG.BALL_TYPES[B.type].tier === 2;
      setInfo(A.lvl !== B.lvl ? '❌ 等级不同，不能合成'
        : sameTier2 ? '❌ 融合球只能与同种融合球升级'
        : '❌ 无法合成，将交换位置');
      return;
    }
    if (m.kind === 'level') {
      target.classList.add('can-level');
      setInfo(`⬆️ 升级 → ${CFG.BALL_TYPES[B.type].emoji}${CFG.BALL_TYPES[B.type].name} Lv.${B.lvl + 1}`);
    } else {
      target.classList.add('can-fuse');
      const O = CFG.BALL_TYPES[m.type];
      setInfo(`✨ 融合 → ${O.emoji}${O.name} Lv.${A.lvl} · ${O.desc}`);
    }
  }

  function previewShopDrop(el) {
    highlightShopTargets();
    const target = el && el.closest('.cell');
    if (!target) return;
    const to = +target.dataset.idx;
    const card = P().shop[shopDrag.i];
    if (!card || card.kind !== 'ball') return;
    const cell = P().slots[to];
    if (!cell) { setInfo('放到这个空位'); return; }
    const m = Game.mergeKind(Game.cardAsBall(card), cell);
    if (m && m.kind === 'level') setInfo(`⬆️ 合成升级 → Lv.${cell.lvl + 1}`);
    else if (m && m.kind === 'fuse') setInfo(`✨ 融合成 ${CFG.BALL_TYPES[m.type].emoji}${CFG.BALL_TYPES[m.type].name}`);
    else setInfo('❌ 这格不能合成这张卡');
  }

  function onUp(e) {
    if (shopDrag && e.pointerId === shopDrag.pid) {
      const d = shopDrag;
      shopDrag = null;
      if (d.ghost) d.ghost.remove();
      if (!d.moved) return;
      skipShopClick = true;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const target = el && el.closest('.cell');
      if (target) handleBuy(Game.buy(P(), d.i, +target.dataset.idx));
      else { shopPick = -1; refresh(); }
      return;
    }
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (!d.moved) { select(d.from); cleanupDrag(d); return; }

    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el.closest('#sell-zone')) {
      const v = Game.sell(P(), d.from);
      if (v > 0) { Sfx.coin(); toast(`出售成功 +${v}💰`); }
      if (selected === d.from) select(-1);
    } else {
      const target = el && el.closest('.cell');
      if (target) {
        const res = Game.moveOrMerge(P(), d.from, +target.dataset.idx);
        if (res && res.act === 'fuse') {
          const O = CFG.BALL_TYPES[res.type];
          Sfx.fuse(); vibe([30, 40, 60]); confetti();
          toast(`✨ 融合成功：${O.emoji}${O.name}！${O.desc}`);
          pulse(target);
        } else if (res && res.act === 'level') {
          Sfx.merge(); vibe(35);
          pulse(target);
        } else if (res) {
          Sfx.click();
        }
        if (selected === d.from) select(-1);
      }
    }
    cleanupDrag(d);
    refresh();
  }

  function onCancel() {
    if (shopDrag) {
      if (shopDrag.ghost) shopDrag.ghost.remove();
      shopDrag = null;
      shopPick = -1;
      refresh();
    }
    if (!drag) return;
    cleanupDrag(drag);
    drag = null;
  }

  function cleanupDrag(d) {
    if (d.ghost) d.ghost.remove();
    cells.forEach((c) => c.classList.remove('drag-src', 'can-level', 'can-fuse'));
    const sz = $('sell-zone');
    sz.hidden = true;
    sz.classList.remove('hover');
    select(selected);
  }

  function pulse(el) {
    el.classList.add('pulse');
    setTimeout(() => el.classList.remove('pulse'), 1300);
  }

  function setInfo(txt) { $('info-text').textContent = txt; }

  // ---------- 选中详情 ----------
  function select(idx) {
    selected = idx;
    const side = P();
    const cell = idx >= 0 ? side.slots[idx] : null;
    const sellBtn = $('sell-btn');
    if (!cell) {
      selected = -1;
      const ups = Object.entries(side.upgrades).filter(([, t]) => t > 0)
        .map(([k, t]) => CFG.PADDLE_UPGRADES[k].emoji + CFG.TIER_NAMES[t]).join(' ');
      setInfo(ups ? `板子强化：${ups}` : '滑动板子瞄准弱弹 · 商店卡可直接点到已有球上合成');
      sellBtn.hidden = true;
    } else {
      const t = CFG.BALL_TYPES[cell.type];
      const st = Game.ballStats(cell);
      const ball = side.balls.find((b) => b.slot === idx);
      const ch = ball ? ball.charge : 0;
      const dmg = Math.round(st.dmg * (1 + ch * CFG.CHARGE_DMG_PER));
      setInfo(`${t.emoji}${t.name} Lv.${cell.lvl} · 伤害${dmg}${ch ? ` (⚡${ch}层)` : ''} · ${t.desc}`);
      sellBtn.textContent = `出售 💰${Game.value(cell)}`;
      sellBtn.hidden = false;
    }
    cells.forEach((c, i) => c.classList.toggle('selected', i === selected));
  }

  // ---------- 刷新 ----------
  function refresh() {
    const side = P();
    side.slots.forEach((cell, i) => {
      const el = cells[i];
      el.classList.toggle('empty', !cell);
      if (!cell) { el.innerHTML = ''; el.classList.remove('fusion'); return; }
      const t = CFG.BALL_TYPES[cell.type];
      const lvColor = CFG.LVL_COLORS[Math.min(cell.lvl - 1, CFG.LVL_COLORS.length - 1)];
      el.classList.toggle('fusion', t.tier === 2);
      el.style.setProperty('--bc', t.color);
      el.innerHTML = `<span class="cell-emoji">${t.emoji}</span>` +
        `<span class="cell-lvl" style="background:${lvColor}">${cell.lvl}</span>`;
    });
    cells.forEach((c, i) => c.classList.toggle('selected', i === selected));
    select(selected);
    refreshShop();
    highlightShopTargets();
    tick(true);
  }

  function highlightShopTargets() {
    if (shopPick < 0) return;
    const card = P().shop[shopPick];
    if (!card) { shopPick = -1; return; }
    P().slots.forEach((cell, i) => {
      if (!cell) { cells[i].classList.add('can-level'); return; }
      if (card.kind !== 'ball') return;
      const m = Game.mergeKind(Game.cardAsBall(card), cell);
      if (m) cells[i].classList.add(m.kind === 'fuse' ? 'can-fuse' : 'can-level');
    });
    if (card.kind === 'ball') {
      const t = CFG.BALL_TYPES[card.type];
      setInfo(`点高亮球位：把 ${t.emoji}${t.name} Lv.${card.lvl} 合进去`);
    }
  }

  function refreshShop() {
    const side = P();
    side.shop.forEach((card, i) => {
      const el = cards[i];
      if (!card) {
        el.className = 'shop-card sold';
        el.innerHTML = '<span class="sc-sold">✓</span>';
        return;
      }
      el.className = 'shop-card rar-' + card.rar;
      if (shopPick === i) el.classList.add('picking');
      if (card.kind === 'ball' && Game.firstEmpty(side) < 0 && Game.shopMergeTargets(side, card).length) {
        el.classList.add('mergeable');
      }
      if (card.kind === 'ball') {
        const t = CFG.BALL_TYPES[card.type];
        el.innerHTML =
          `<span class="sc-rar">${card.rar}</span>` +
          `<span class="sc-emoji">${t.emoji}</span>` +
          `<span class="sc-name">${t.name}<b>Lv${card.lvl}</b></span>` +
          `<span class="sc-price">💰${card.price}</span>`;
      } else {
        const u = CFG.PADDLE_UPGRADES[card.type];
        el.innerHTML =
          `<span class="sc-rar">板子</span>` +
          `<span class="sc-emoji">${u.emoji}</span>` +
          `<span class="sc-name">${u.name}<b>+${card.add}</b></span>` +
          `<span class="sc-price">💰${card.price}</span>`;
      }
    });
    $('mirror-tag').textContent = side.mirrored ? '🤝 与对手同牌' : '🎲 已刷新（非同牌）';
    $('mirror-tag').classList.toggle('off', !side.mirrored);
    updateAfford();
  }

  function updateAfford() {
    const side = P();
    side.shop.forEach((card, i) => {
      if (!card) return;
      const maxed = card.kind === 'up' && side.upgrades[card.type] >= CFG.UP_MAX_TIER;
      cards[i].classList.toggle('cant', side.coins < card.price || maxed);
    });
    const busy = Game.state.phase === 'menu' || Game.state.phase === 'over';
    $('reroll-btn').disabled = busy || side.coins < CFG.REROLL_COST;
  }

  function tick(force) {
    const s = Game.state;
    if (!s) return;
    const set = (id, val) => {
      if (!force && hudCache[id] === val) return;
      hudCache[id] = val;
      $(id).textContent = val;
    };
    const r = Game.rankInfo(s.rankPoints);
    set('hud-rank', `${r.emoji}${r.name}${'★'.repeat(r.star)}`);
    $('hud-rank').style.color = r.color;
    set('hud-hp', `❤️ ${Math.ceil(s.p.castleHp)}`);
    set('hud-coins', `💰 ${s.p.coins}`);
    set('hud-ehp', `🤖 ${Math.ceil(s.e.castleHp)}`);
    set('hud-wave', s.phase === 'battle' || s.phase === 'over' ? `🌊${s.wave}` : `🏆${s.best}`);
    $('hud-hp').classList.toggle('danger', s.p.castleHp <= 30);
    $('hud-ehp').classList.toggle('danger', s.e.castleHp <= 30);

    const sb = $('speed-btn');
    set('speed-label', s.phase === 'battle' ? `⏩x${s.speed}` : '⏩x1');
    sb.classList.toggle('speeding', s.speed === 2);
    if (sb.disabled !== (s.phase !== 'battle')) sb.disabled = s.phase !== 'battle';

    if (s.p.coins !== lastCoins) { lastCoins = s.p.coins; updateAfford(); }
  }

  function confetti() {
    const colors = ['#ffb020', '#ff5a7a', '#4da3ff', '#57e88c', '#b06bff', '#ffd700'];
    for (let i = 0; i < 26; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = pick(colors);
      c.style.animationDuration = rand(0.9, 1.7) + 's';
      c.style.animationDelay = rand(0, 0.25) + 's';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 2300);
    }
  }

  function toast(msg) {
    const box = $('toasts');
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), 2600);
  }

  function flashHud() {
    const el = $('hud-hp');
    el.classList.add('danger');
    setTimeout(() => { if (Game.state.p.castleHp > 30) el.classList.remove('danger'); }, 900);
  }

  function showGameOver(result) {
    const s = Game.state;
    const win = result === 'win';
    const r = Game.rankInfo(s.rankPoints);
    $('over-emoji').textContent = win ? '🎉🏆🎉' : '🏯💥😭';
    $('over-title').textContent = win ? '胜利！攻破对手城堡' : '城堡沦陷了…';
    const rate = s.p.catches > 0 ? Math.round((s.p.perfects / s.p.catches) * 100) : 0;
    $('over-stats').innerHTML =
      `鏖战到 <b>第 ${s.wave} 波</b> · 击杀 <b>${s.p.kills}</b><br>` +
      `接球 <b>${s.p.catches}</b> 次 · 完美率 <b>${rate}%</b><br>` +
      `<span class="rank-line" style="color:${r.color}">${s.rankDelta > 0 ? '升星 ⭐' : s.rankDelta < 0 ? '掉星 💔' : '段位不变'} → ${r.emoji}${r.name} ${'★'.repeat(r.star)}</span>`;
    $('gameover').hidden = false;
    if (win) confetti();
  }

  function tutorial() {
    let done = false;
    try { done = !!localStorage.getItem('tnb_tut4'); } catch (e) {}
    if (done) return;
    setTimeout(() => toast('🎮 滑动板子瞄准，板子会自动打出弱弹'), 700);
    setTimeout(() => toast('🛒 商店买球放到空位，满了可直接点到已有球上合成'), 3400);
    setTimeout(() => toast('✨ 同元素升级，异元素融合出新球'), 6200);
    try { localStorage.setItem('tnb_tut4', '1'); } catch (e) {}
  }

  return { init, refresh, tick, toast };
})();

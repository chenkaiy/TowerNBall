// ============================================================
//  DOM 交互：商店选卡 / 背包拖拽布阵 / 提示 / 开始与结算
// ============================================================
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const P = () => Game.state.p;
  let cells = [];
  let cards = [];
  let selected = -1;
  let drag = null;
  let hudCache = {};
  let lastCoins = -1;

  // ---------- 初始化 ----------
  function init() {
    buildGrid();
    buildShop();
    bindButtons();
    bindHooks();
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    refresh();
  }

  function buildGrid() {
    const bp = $('backpack');
    bp.innerHTML = '';
    cells = [];
    const n = CFG.GRID_COLS * CFG.GRID_ROWS;
    for (let i = 0; i < n; i++) {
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

  function buildShop() {
    const shop = $('shop-cards');
    shop.innerHTML = '';
    cards = [];
    for (let i = 0; i < CFG.SHOP_SIZE; i++) {
      const c = document.createElement('button');
      c.className = 'shop-card sold';
      c.dataset.i = i;
      c.addEventListener('click', () => {
        const res = Game.buyFromShop(P(), i);
        if (!res) return;
        if (res.err) { toast(res.err); Sfx.click(); return; }
        Sfx.buy();
        if (res.rarKey === 'SSR') { Sfx.ssr(); vibe([40, 60, 40, 60]); confetti(); toast('🌟 传说卡到手！'); }
        else if (res.rarKey === 'SR') Sfx.coin();
        const cellEl = cells[res.slot];
        cellEl.classList.add('pulse');
        setTimeout(() => cellEl.classList.remove('pulse'), 1200);
        refresh();
      });
      shop.appendChild(c);
      cards.push(c);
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
      if (selected < 0 || !P().grid[selected]) return;
      const v = Game.sell(P(), selected);
      Sfx.coin();
      toast(`出售成功 +${v}💰`);
      select(-1);
      refresh();
    });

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
        if (fromKey === 'p') toast('⚔️ 攻击槽满！突袭小队冲向对面！');
        else toast('⚠️ 对手派出了突袭小队！');
      },
      aiEvent(msg) { toast(msg); },
      gameover(result) { showGameOver(result); },
    };
  }

  // ---------- 拖拽（布阵 / 合成 / 出售） ----------
  function onDown(e) {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const idx = +cell.dataset.idx;
    if (!P().grid[idx]) { select(-1); return; }
    drag = { from: idx, sx: e.clientX, sy: e.clientY, moved: false, ghost: null, pid: e.pointerId };
    try { cell.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && dx * dx + dy * dy > 64) {
      drag.moved = true;
      const cell = P().grid[drag.from];
      const g = document.createElement('div');
      g.className = 'ghost';
      g.textContent = cell.kind === 'ball' ? CFG.BALL_TYPES[cell.type].emoji : CFG.ITEM_TYPES[cell.type].emoji;
      document.body.appendChild(g);
      drag.ghost = g;
      cells[drag.from].classList.add('drag-src');
      // 出售区覆盖在商店行上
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
      // 拖动中实时预览防区：悬停哪格就亮哪格的防区
      const cell = P().grid[drag.from];
      if (cell && cell.kind === 'ball') {
        const target = el && el.closest('.cell');
        Game.state.previewSlot = target ? +target.dataset.idx : drag.from;
      }
    }
  }

  function onUp(e) {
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
        if (res === 'merge') {
          Sfx.merge(); vibe(35);
          target.classList.add('pulse');
          setTimeout(() => target.classList.remove('pulse'), 1300);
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
    if (!drag) return;
    cleanupDrag(drag);
    drag = null;
  }

  function cleanupDrag(d) {
    if (d.ghost) d.ghost.remove();
    cells.forEach((c) => c.classList.remove('drag-src'));
    const sz = $('sell-zone');
    sz.hidden = true;
    sz.classList.remove('hover');
    syncPreview();
  }

  // 防区预览跟随当前选中
  function syncPreview() {
    const cell = selected >= 0 ? P().grid[selected] : null;
    Game.state.previewSlot = cell && cell.kind === 'ball' ? selected : null;
  }

  // ---------- 选中详情 ----------
  function zoneDesc(idx) {
    const col = idx % CFG.GRID_COLS;
    const row = Math.floor(idx / CFG.GRID_COLS);
    return `${row === 0 ? '前排' : '后排'}·第${col + 1}路`;
  }

  function select(idx) {
    selected = idx;
    const cell = idx >= 0 ? P().grid[idx] : null;
    const sellBtn = $('sell-btn');
    if (!cell) {
      selected = -1;
      $('info-text').textContent = '球放哪列就守哪路 · 上排前压 · 下排守家';
      sellBtn.hidden = true;
    } else if (cell.kind === 'ball') {
      const t = CFG.BALL_TYPES[cell.type];
      const st = Game.ballStats(P(), idx);
      const buff = P().buffs[idx];
      const extra = buff && (buff.atk || buff.same || buff.spd || buff.gold) ? ' ▲' : '';
      $('info-text').textContent = `${t.emoji}${t.name}Lv.${cell.lvl} · ${zoneDesc(idx)} · 伤害${Math.round(st.dmg)}${extra} · ${t.desc}`;
      sellBtn.textContent = `出售 💰${Game.value(cell)}`;
      sellBtn.hidden = false;
    } else {
      const t = CFG.ITEM_TYPES[cell.type];
      $('info-text').textContent = `${t.emoji}${t.name}${CFG.TIER_NAMES[cell.tier]} · ${t.desc(cell.tier)}`;
      sellBtn.textContent = `出售 💰${Game.value(cell)}`;
      sellBtn.hidden = false;
    }
    cells.forEach((c, i) => c.classList.toggle('selected', i === selected));
    syncPreview();
  }

  // ---------- 刷新背包 / 商店 ----------
  function refresh() {
    const side = P();
    side.grid.forEach((cell, i) => {
      const el = cells[i];
      el.classList.toggle('empty', !cell);
      if (!cell) { el.innerHTML = ''; return; }
      if (cell.kind === 'ball') {
        const t = CFG.BALL_TYPES[cell.type];
        const lvColor = CFG.LVL_COLORS[Math.min(cell.lvl - 1, CFG.LVL_COLORS.length - 1)];
        const buff = side.buffs[i];
        const hasBuff = buff && (buff.atk || buff.same || buff.spd || buff.gold);
        el.innerHTML = `<span>${t.emoji}</span>` +
          `<span class="cell-lvl" style="background:${lvColor}">${cell.lvl}</span>` +
          (hasBuff ? '<span class="cell-buff">▲</span>' : '');
      } else {
        const t = CFG.ITEM_TYPES[cell.type];
        el.innerHTML = `<span>${t.emoji}</span>` +
          `<span class="cell-lvl" style="background:#c9a227">${CFG.TIER_NAMES[cell.tier]}</span>`;
      }
    });
    cells.forEach((c, i) => c.classList.toggle('selected', i === selected));
    if (selected >= 0) select(selected);
    refreshShop();
    tick(true);
  }

  function refreshShop() {
    const shop = P().shop;
    shop.forEach((card, i) => {
      const el = cards[i];
      if (!card) {
        el.className = 'shop-card sold';
        el.innerHTML = '<span class="sc-sold">✓</span>';
        return;
      }
      el.className = 'shop-card rar-' + card.rarKey;
      let emoji, name;
      if (card.item.kind === 'ball') {
        const t = CFG.BALL_TYPES[card.item.type];
        emoji = t.emoji;
        name = `${t.name}<b>Lv${card.item.lvl}</b>`;
      } else {
        const t = CFG.ITEM_TYPES[card.item.type];
        emoji = t.emoji;
        name = `${t.name}<b>${CFG.TIER_NAMES[card.item.tier]}</b>`;
      }
      el.innerHTML =
        `<span class="sc-rar">${card.rarKey}</span>` +
        `<span class="sc-emoji">${emoji}</span>` +
        `<span class="sc-name">${name}</span>` +
        `<span class="sc-price">💰${card.price}</span>`;
    });
    updateAfford();
  }

  function updateAfford() {
    const side = P();
    side.shop.forEach((card, i) => {
      if (card) cards[i].classList.toggle('cant', side.coins < card.price);
    });
    $('reroll-btn').disabled = Game.state.phase === 'menu' || Game.state.phase === 'over' || side.coins < CFG.REROLL_COST;
  }

  // 每帧轻量刷新 HUD
  function tick(force) {
    const s = Game.state;
    if (!s) return;
    const set = (id, val) => {
      if (!force && hudCache[id] === val) return;
      hudCache[id] = val;
      $(id).textContent = val;
    };
    set('hud-hp', `❤️ ${Math.ceil(s.p.castleHp)}`);
    set('hud-coins', `💰 ${s.p.coins}`);
    set('hud-wave', s.phase === 'battle' || s.phase === 'over' ? `🌊 第${s.wave}波` : `🏆 最佳${s.best}`);
    set('hud-ehp', `🤖 ❤️ ${Math.ceil(s.e.castleHp)}`);
    $('hud-hp').classList.toggle('danger', s.p.castleHp <= 30);
    $('hud-ehp').classList.toggle('danger', s.e.castleHp <= 30);

    const sb = $('speed-btn');
    const sbLabel = s.phase === 'battle' ? `⏩x${s.speed}` : '⏩x1';
    set('speed-label', sbLabel);
    sb.classList.toggle('speeding', s.speed === 2);
    if (sb.disabled !== (s.phase !== 'battle')) sb.disabled = s.phase !== 'battle';

    if (s.p.coins !== lastCoins) {
      lastCoins = s.p.coins;
      updateAfford();
    }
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

  // ---------- 提示与结算 ----------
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
    setTimeout(() => {
      if (Game.state.p.castleHp > 30) el.classList.remove('danger');
    }, 900);
  }

  function showGameOver(result) {
    const s = Game.state;
    const win = result === 'win';
    $('over-emoji').textContent = win ? '🎉🏆🎉' : '🏯💥😭';
    $('over-title').textContent = win ? '胜利！攻破对手城堡' : '城堡沦陷了…';
    $('over-stats').innerHTML =
      `鏖战到 <b>第 ${s.wave} 波</b><br>击杀敌军 <b>${s.p.kills}</b> 个` +
      `${win ? '' : `<br>对手城堡还剩 <b>${Math.ceil(s.e.castleHp)}</b> ❤️`}` +
      `<br>历史最佳 <b>第 ${s.best} 波</b>`;
    $('gameover').hidden = false;
    if (win) confetti();
  }

  function tutorial() {
    let done = false;
    try { done = !!localStorage.getItem('tnb_tut2'); } catch (e) {}
    if (done) return;
    setTimeout(() => toast('🛒 商店选卡购买，💰2 可刷新'), 800);
    setTimeout(() => toast('📍 球放哪列就守哪路，点球看防区'), 3400);
    setTimeout(() => toast('🏆 上面是 AI 对手，先打崩它就赢！'), 6000);
    try { localStorage.setItem('tnb_tut2', '1'); } catch (e) {}
  }

  return { init, refresh, tick, toast };
})();

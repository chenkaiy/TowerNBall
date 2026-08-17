// ============================================================
//  DOM 交互（V3）
//  准备阶段：点球牌 / 点替换 / 点进化
//  瞄准阶段：拖动瞄准线，松手齐射
// ============================================================
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const P = () => Game.state.p;
  let hudCache = {};
  let sheetMode = null;

  function init() {
    bindAim();
    bindButtons();
    bindHooks();
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    hideSheet();
  }

  function bindAim() {
    const wrap = $('arena-wrap');
    const sheet = $('sheet');
    let holding = false;
    let sx = 0, sy = 0, moved = false;

    const toWorld = (clientX, clientY) => {
      const r = wrap.getBoundingClientRect();
      return {
        x: ((clientX - r.left) / r.width) * Game.W,
        y: ((clientY - r.top) / r.height) * Game.H,
      };
    };
    const onUi = (e) => !!(e.target && e.target.closest && e.target.closest('#sheet'));

    wrap.addEventListener('pointerdown', (e) => {
      if (onUi(e)) return;
      if (!Game.state || Game.state.phase !== 'aim') return;
      holding = true;
      moved = false;
      sx = e.clientX; sy = e.clientY;
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!holding || !Game.state || Game.state.phase !== 'aim') return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) {
        moved = true;
        const w = toWorld(e.clientX, e.clientY);
        Game.setAimFromPointer(w.x, w.y);
      }
    });
    const stop = (e) => {
      if (!holding) return;
      holding = false;
      if (Game.state && Game.state.phase === 'aim') Game.confirmAim();
    };
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);

    ['pointerdown', 'pointermove', 'pointerup'].forEach((ev) => {
      sheet.addEventListener(ev, (e) => e.stopPropagation());
    });

    window.addEventListener('keydown', (e) => {
      const s = Game.state;
      if (!s) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        Game.keys.left = true; e.preventDefault();
      }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        Game.keys.right = true; e.preventDefault();
      }
      if (s.phase === 'aim' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        Game.confirmAim();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') Game.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') Game.keys.right = false;
    });
  }

  function bindButtons() {
    $('start-btn').addEventListener('click', () => {
      if (Game.startMatch()) { $('start').hidden = true; Sfx.click(); }
    });
    $('restart-btn').addEventListener('click', () => {
      Game.reset();
      $('gameover').hidden = true;
      Sfx.click();
      Game.startMatch();
    });
  }

  function showSheet(title, hint) {
    $('sheet-title').textContent = title;
    $('sheet-hint').textContent = hint || '';
    $('sheet-hint').hidden = !hint;
    $('sheet').hidden = false;
  }
  function hideSheet() {
    $('sheet').hidden = true;
    $('sheet-cards').innerHTML = '';
    sheetMode = null;
  }

  function cardEl(html, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick-card ' + (cls || '');
    b.innerHTML = html;
    let fired = false;
    const go = (e) => {
      if (fired) return;
      fired = true;
      if (e) e.preventDefault();
      onClick();
    };
    b.addEventListener('pointerup', go);
    b.addEventListener('click', go);
    return b;
  }

  function showDraft(draft) {
    sheetMode = 'draft';
    const s = Game.state;
    const title = s.initialDraftsLeft > 0
      ? `开局选球 ${3 - s.initialDraftsLeft}/2`
      : `第 ${s.round} 回合 · 选择新球`;
    showSheet(title, tutorLine('draft'));
    const box = $('sheet-cards');
    box.innerHTML = '';
    draft.cards.forEach((type, i) => {
      const t = CFG.BALL_TYPES[type];
      const outcome = previewAcquire(type);
      box.appendChild(cardEl(
        `<span class="pc-emoji">${t.emoji}</span>` +
        `<span class="pc-name">${t.names[0]}</span>` +
        `<span class="pc-out ${outcome.cls}">${outcome.text}</span>`,
        'el-' + type,
        () => {
          if (sheetMode !== 'draft') return;
          const res = Game.chooseDraft(i);
          onDraftResult(res, type);
        }
      ));
    });
  }

  function previewAcquire(type) {
    const side = P();
    const same = side.cores.find((c) => c && c.type === type && c.lvl === 1);
    if (same) {
      const t = CFG.BALL_TYPES[type];
      return { text: `→ 升级 ${t.names[1]}Ⅱ`, cls: 'up' };
    }
    if (Game.firstEmpty(side) >= 0) return { text: '→ 装入空炮口', cls: '' };
    const canReplace = side.cores.some((c) => c && !CFG.isCapstone(c));
    return canReplace ? { text: '→ 需替换一个炮口', cls: 'warn' } : { text: '→ 炮口全满，放弃', cls: 'warn' };
  }

  function onDraftResult(res, type) {
    if (!res) return;
    if (res.discard) {
      toast('炮口全是终极球，本轮球牌放弃');
      Sfx.click();
      showWaiting();
      return;
    }
    if (res.needReplace) {
      showReplace(type, res.targets);
      return;
    }
    if (res.act === 'upgrade') {
      Sfx.merge(); vibe(35);
      toast(`⬆️ 升到二阶 ${CFG.BALL_TYPES[res.type].names[1]}Ⅱ`);
      markTutor('tier2');
    } else {
      Sfx.buy();
    }
    showWaiting();
  }

  function showReplace(type, targets) {
    sheetMode = 'replace';
    const t = CFG.BALL_TYPES[type];
    showSheet(`炮口已满 · 换掉哪一个？`, `${t.emoji}${t.names[0]} 会顶替你点的炮口。也可以取消，保留现有阵容。`);
    const box = $('sheet-cards');
    box.innerHTML = '';
    P().cores.forEach((core, i) => {
      const can = targets.includes(i);
      const info = core ? CFG.BALL_TYPES[core.type] : null;
      box.appendChild(cardEl(
        `<span class="pc-emoji">${info ? info.emoji : '·'}</span>` +
        `<span class="pc-name">${core ? CFG.coreName(core) : '空'}</span>` +
        `<span class="pc-out ${can ? 'warn' : ''}">${can ? '点此替换' : '锁定'}</span>`,
        can ? '' : 'locked',
        () => {
          if (sheetMode !== 'replace' || !can) return;
          const res = Game.chooseReplace(i);
          if (res && res.err) { toast(res.err); return; }
          Sfx.buy();
          showWaiting();
        }
      ));
    });
    box.appendChild(cardEl(
      `<span class="pc-emoji">↩️</span><span class="pc-name">取消，保留阵容</span>` +
      `<span class="pc-out">本轮不拿这张牌</span>`,
      'skip',
      () => {
        if (sheetMode !== 'replace') return;
        Game.cancelReplace();
        Sfx.click();
        toast('保留现有炮口');
        showWaiting();
      }
    ));
  }

  function showWaiting() {
    sheetMode = 'wait';
    $('sheet-cards').innerHTML = '';
    showSheet('对手正在选择……', '');
  }

  function showEvolve(options) {
    sheetMode = 'evolve';
    showSheet('✨ 可进化 · 选一个结果', tutorLine('evolve'));
    const box = $('sheet-cards');
    box.innerHTML = '';
    options.forEach((o, i) => {
      const t = CFG.BALL_TYPES[o.type];
      const name = o.kind === 'pure' ? t.names[2] : t.names[0];
      const desc = o.kind === 'pure' ? t.descs[2] : t.descs[0];
      box.appendChild(cardEl(
        `<span class="pc-emoji">${t.emoji}</span>` +
        `<span class="pc-name">${name}</span>` +
        `<span class="pc-out up">${o.kind === 'pure' ? '纯系三级' : '融合终极'}</span>` +
        `<span class="pc-desc">${desc}</span>`,
        'evo el-' + o.type,
        () => {
          if (sheetMode !== 'evolve') return;
          const res = Game.chooseEvolution(i);
          if (!res) return;
          Sfx.fuse(); vibe([30, 40, 60]); confetti();
          toast(`✨ ${CFG.BALL_TYPES[res.type].emoji} ${name} 进化完成！`);
          markTutor('evolve');
          hideSheet();
        }
      ));
    });
    box.appendChild(cardEl(
      `<span class="pc-emoji">⏭️</span><span class="pc-name">保持二阶</span>` +
      `<span class="pc-out">留着以后再选</span>`,
      'skip',
      () => { Game.skipEvolution(); Sfx.click(); hideSheet(); }
    ));
  }

  function bindHooks() {
    Game.hooks = {
      roundStart(r, boss, sudden) {
        if (sudden) toast('☠️ 骤死阶段 · 不再发球，撑住！');
        else if (boss) toast(`👿 第 ${r} 回合 · 双方 BOSS 登场`);
      },
      draftReady(draft) { showDraft(draft); },
      aiReveal(res) {
        const t = CFG.BALL_TYPES[res.type];
        let msg = `🤖 对手选了 ${t.emoji}${t.names[0]}`;
        if (res.act === 'upgrade') msg = `🤖 对手把 ${t.emoji} 升到了二阶`;
        if (res.act === 'discard') msg = '🤖 对手放弃了本轮球牌';
        showSheet(msg, '');
        Sfx.click();
      },
      aiEvolved(ev) {
        const t = CFG.BALL_TYPES[ev.type];
        const name = ev.kind === 'pure' ? t.names[2] : t.names[0];
        toast(`😈 对手进化出了 ${t.emoji}${name}！`);
        Sfx.ssr();
      },
      evolveReady(options) { showEvolve(options); },
      aimStart() { hideSheet(); },
      launchStart() { hideSheet(); },
      raidSpawned(sideKey, n) {
        if (sideKey === 'p') { toast(`⚔️ 突袭抵达 ×${n} · 清掉可把战势拉回来`); markTutor('raid'); }
      },
      raidCleared(sideKey) { if (sideKey === 'p') toast('🛡️ 突袭全部清空 · 战势回拉 1'); },
      resolveStart(info) {
        if (!info) return;
        if (info.shift > 0) toast('你本轮战果领先，战势向对手推进');
        else if (info.shift < 0) toast('对手本轮战果更好，战势向你压过来');
      },
      breach(sideKey, hearts) {
        if (sideKey === 'p') {
          flashHud();
          toast(hearts > 0 ? `💔 防线被突破 · 还剩 ${hearts} 颗心` : '💔 最后一颗心碎了…');
        } else {
          toast(hearts > 0 ? `🎯 打穿对手防线！对手剩 ${hearts} 颗心` : '🎯 对手最后一颗心碎了！');
        }
      },
      gameover(result) { hideSheet(); showGameOver(result); },
    };
  }

  function tutorDone(key) {
    try { return !!localStorage.getItem('tnb3_' + key); } catch (e) { return false; }
  }
  function markTutor(key) {
    try { localStorage.setItem('tnb3_' + key, '1'); } catch (e) {}
  }
  function tutorLine(stage) {
    const s = Game.state, side = P();
    if (stage === 'draft') {
      if (!tutorDone('draft')) { markTutor('draft'); return '选择一颗球，它会装进炮口，瞄准后整套齐射'; }
      if (!tutorDone('tier2') && side.cores.some((c) => c && c.lvl === 1)) {
        return '再选一个相同的球，会自动升级到二阶，齐射数量也会变多';
      }
      if (!tutorDone('evolve') && side.cores.filter((c) => c && c.lvl === 2).length === 1) {
        return '不同元素的二阶球可以发展出融合路线';
      }
      return '';
    }
    if (stage === 'evolve' && !tutorDone('evolve')) {
      return '两个二阶球可以纯系进化，也可以融合成新球';
    }
    return '';
  }

  function tick(force) {
    const s = Game.state;
    if (!s) return;
    const set = (id, val) => {
      if (!force && hudCache[id] === val) return;
      hudCache[id] = val;
      $(id).textContent = val;
    };
    const total = CFG.ROUND_LIMIT;
    set('hud-round', s.round === 0 ? '准备开始'
      : s.round > total ? `骤死 +${s.round - total}` : `回合 ${s.round}/${total}`);
    const phase = {
      prepare: '构筑中 · 战斗暂停',
      aim: '拖动瞄准 · 松手齐射',
      launch: '齐射中',
      execute: '自动执行 · 观察双方',
      recall: '弹珠回收',
      resolve: '本轮结算',
      over: '对局结束',
      menu: '',
    }[s.phase] || '';
    set('hud-phase', phase);
    set('hud-best', `🏆 ${s.best}`);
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
    setTimeout(() => t.remove(), 2400);
  }

  function flashHud() {
    const el = $('hud-round');
    el.classList.add('danger');
    setTimeout(() => el.classList.remove('danger'), 900);
  }

  function showGameOver(result) {
    const s = Game.state;
    const win = result === 'win';
    const p = s.p;
    const build = p.cores.filter(Boolean)
      .map((c) => CFG.BALL_TYPES[c.type].emoji + CFG.coreName(c)).join(' · ') || '空炮口';
    $('over-emoji').textContent = win ? '🎉🏆🎉' : '💔💥😭';
    $('over-title').textContent = win ? '胜利！对手三颗心碎了' : '三颗心都碎了…';
    $('over-stats').innerHTML =
      `撑到 <b>第 ${s.round} 回合</b> · 击杀 <b>${p.kills}</b><br>` +
      `首次二阶 <b>第 ${p.firstTier2 || '-'} 回合</b> · 首次终极 <b>第 ${p.firstCapstone || '-'} 回合</b><br>` +
      `<span class="build-line">最终构筑：${build}</span>`;
    $('gameover').hidden = false;
    if (win) confetti();
  }

  return { init, tick, toast };
})();

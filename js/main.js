// ============================================================
//  启动与主循环
// ============================================================
window.__errors = [];
window.addEventListener('error', (e) => { window.__errors.push(`${e.message} @${e.lineno}:${e.colno}`); });

(function boot() {
  try {
    Game.reset();
    Render.init(document.getElementById('arena'));
    UI.init();
    Render.fit();
  } catch (err) {
    window.__fatal && window.__fatal(String(err && err.stack || err));
    throw err;
  }

  window.addEventListener('resize', () => Render.fit());

  // 切到后台：暂停逻辑 + 静音，避免测试页在后台一直响
  let paused = false;
  function setPaused(v) {
    paused = v;
    if (v) Sfx.mute();
    else Sfx.unmute();
  }
  document.addEventListener('visibilitychange', () => setPaused(document.hidden));
  window.addEventListener('blur', () => { if (document.hidden) setPaused(true); });
  window.addEventListener('pagehide', () => setPaused(true));
  if (document.hidden) setPaused(true);

  let last = 0;
  let crashed = false;
  function loop(ts) {
    if (paused || document.hidden) {
      last = ts;
      requestAnimationFrame(loop);
      return;
    }
    const dt = Math.min(0.033, (ts - last) / 1000 || 0);
    last = ts;
    try {
      const steps = (Game.state && Game.state.speed) || 1;
      for (let i = 0; i < steps; i++) Game.update(dt);
      Render.draw();
      UI.tick();
    } catch (err) {
      if (!crashed) {
        crashed = true;
        window.__fatal && window.__fatal(String(err && err.stack || err));
      }
      return;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

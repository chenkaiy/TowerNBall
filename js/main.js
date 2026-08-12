// ============================================================
//  启动与主循环
// ============================================================
window.__errors = [];
window.onerror = (msg, src, line, col) => { window.__errors.push(`${msg} @${line}:${col}`); };

(function boot() {
  Game.reset();
  Render.init(document.getElementById('arena'));
  UI.init();

  Render.fit();
  window.addEventListener('resize', () => Render.fit());

  let last = 0;
  function loop(ts) {
    const dt = Math.min(0.033, (ts - last) / 1000 || 0);
    last = ts;
    const steps = (Game.state && Game.state.speed) || 1;
    for (let i = 0; i < steps; i++) Game.update(dt);
    Render.draw();
    UI.tick();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

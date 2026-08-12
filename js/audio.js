// ============================================================
//  合成音效（WebAudio 直接生成，无需任何音频素材）
// ============================================================
const Sfx = (() => {
  let ctx = null;
  let lastHit = 0;

  function ensure() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* 无音频环境 */ }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  // 移动端需要用户手势后才能出声
  document.addEventListener('pointerdown', ensure);

  function tone(f0, f1, dur, type, vol, delay = 0) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(f0, 1), t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    hit()   { const n = performance.now(); if (n - lastHit < 45) return; lastHit = n; tone(340 + Math.random() * 180, null, 0.05, 'square', 0.05); },
    pop()   { tone(240, 70, 0.14, 'triangle', 0.16); },
    merge() { tone(523, 784, 0.16, 'sine', 0.2); tone(784, 1046, 0.16, 'sine', 0.15, 0.08); },
    draw()  { tone(200, 900, 0.18, 'sine', 0.14); },
    ssr()   { [523, 659, 784, 1046].forEach((f, i) => tone(f, null, 0.15, 'triangle', 0.22, i * 0.09)); },
    coin()  { tone(988, 1319, 0.08, 'sine', 0.12); },
    click() { tone(880, null, 0.04, 'square', 0.06); },
    leak()  { tone(150, 55, 0.3, 'sawtooth', 0.25); },
    clear() { [659, 784, 988].forEach((f, i) => tone(f, null, 0.13, 'triangle', 0.2, i * 0.08)); },
    over()  { [392, 311, 262, 196].forEach((f, i) => tone(f, null, 0.3, 'sine', 0.18, i * 0.18)); },
    boss()  { tone(110, 70, 0.5, 'sawtooth', 0.3); tone(90, 60, 0.5, 'sawtooth', 0.25, 0.2); },
    attack() { tone(750, 130, 0.28, 'sawtooth', 0.18); },
    win()   { [523, 659, 784, 1046, 1319].forEach((f, i) => tone(f, null, 0.2, 'triangle', 0.22, i * 0.11)); },
    combo(n) { tone(440 + Math.min(n, 20) * 40, null, 0.1, 'square', 0.14); tone(660 + Math.min(n, 20) * 40, null, 0.12, 'square', 0.1, 0.06); },
    buy()   { tone(600, 900, 0.1, 'sine', 0.14); },
    roll()  { tone(300, 700, 0.12, 'sine', 0.1); tone(700, 400, 0.1, 'sine', 0.08, 0.08); },
  };
})();

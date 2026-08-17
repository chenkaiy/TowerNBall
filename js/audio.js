// ============================================================
//  合成音效：轻、短、低通，避免方波/锯齿刺耳
// ============================================================
const Sfx = (() => {
  let ctx = null;
  let master = null;
  let filter = null;
  let lastHit = 0;
  let lastShot = 0;
  let shotN = 0;
  let muted = false;

  function ensure() {
    if (muted) return;
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      master = ctx.createGain();
      master.gain.value = 0.18;
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      filter.Q.value = 0.5;
      filter.connect(master);
      master.connect(ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  document.addEventListener('pointerdown', ensure);

  function mute() {
    muted = true;
    if (ctx && ctx.state === 'running') ctx.suspend();
  }
  function unmute() {
    muted = false;
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function tone(f0, f1, dur, type, vol, delay = 0) {
    if (muted || !ctx || ctx.state !== 'running' || !filter) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(f0, 1), t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(filter);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    hit() {
      const n = performance.now();
      if (n - lastHit < 70) return;
      lastHit = n;
      tone(420, 280, 0.05, 'sine', 0.09);
    },
    pop()   { tone(320, 180, 0.1, 'sine', 0.12); },
    merge() { tone(392, 523, 0.12, 'sine', 0.16); tone(523, 659, 0.12, 'sine', 0.12, 0.07); },
    ssr()   { [392, 494, 587, 784].forEach((f, i) => tone(f, null, 0.12, 'sine', 0.14, i * 0.08)); },
    click() { tone(520, null, 0.03, 'sine', 0.06); },
    leak()  { tone(180, 90, 0.22, 'sine', 0.16); },
    clear() { [523, 659, 784].forEach((f, i) => tone(f, null, 0.1, 'sine', 0.12, i * 0.07)); },
    over()  { [330, 262, 196].forEach((f, i) => tone(f, null, 0.22, 'sine', 0.12, i * 0.16)); },
    boss()  { tone(196, 147, 0.28, 'triangle', 0.14); },
    attack() { tone(392, 262, 0.16, 'sine', 0.12); },
    win()   { [392, 494, 587, 784].forEach((f, i) => tone(f, null, 0.14, 'sine', 0.14, i * 0.1)); },
    buy()   { tone(440, 660, 0.08, 'sine', 0.1); },
    katch()   { tone(480, 560, 0.05, 'sine', 0.08); },
    perfect() { tone(587, 784, 0.08, 'sine', 0.12); },
    fuse()    { [392, 494, 587, 784].forEach((f, i) => tone(f, null, 0.12, 'sine', 0.13, i * 0.06)); },
    launch()  { shotN = 0; tone(220, 440, 0.16, 'sine', 0.13); tone(330, 550, 0.14, 'sine', 0.09, 0.05); },
    nova()    { tone(160, 70, 0.3, 'triangle', 0.17); tone(520, 200, 0.2, 'sine', 0.1); },
    freeze()  { [880, 740, 620].forEach((f, i) => tone(f, null, 0.1, 'sine', 0.1, i * 0.05)); },
    aim()     { tone(330, 520, 0.12, 'sine', 0.12); },
    shot() {
      const n = performance.now();
      if (n - lastShot < 28) return;
      lastShot = n;
      shotN++;
      const f = 260 + (shotN % 8) * 36;
      tone(f, f + 70, 0.035, 'sine', 0.05);
    },
    recall() {
      const n = performance.now();
      if (n - lastShot < 90) return;
      lastShot = n;
      tone(420, 220, 0.12, 'sine', 0.07);
    },
    forceRecall() { tone(180, 430, 0.22, 'sine', 0.11); },
    momentum() { tone(300, 220, 0.18, 'sine', 0.1); },
    advance() { tone(90, 55, 0.28, 'triangle', 0.13); },
    mute, unmute,
  };
})();

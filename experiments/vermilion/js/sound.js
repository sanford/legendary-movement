// Drums, plucked strings and wind, all made here. Nothing starts before a click.
const SCALE = [0, 2, 3, 7, 8, 12, 14, 15, 19, 20, 24]; // hirajoshi-like, in semitones
export class Sound {
  muted = false; beat = 0; due = 0; heat = 0;
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), n = c.sampleRate; this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.6;
    const squash = c.createDynamicsCompressor(); this.out.connect(squash).connect(c.destination);
    this.hiss = c.createBuffer(1, n * 2, n); const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.wind = this.loop('lowpass', 300); this.slide = this.loop('bandpass', 1500);
    this.strings = SCALE.map((s) => this.string(146.8 * 2 ** (s / 12)));
    this.due = c.currentTime + 0.1;
  }
  loop(type, f) { const c = this.ctx, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.hiss; s.loop = true; q.type = type; q.frequency.value = f; g.gain.value = 0; s.connect(q).connect(g).connect(this.out); s.start(); return { q, g }; }
  string(f) { // a plucked string: a burst of noise going round a short delay, getting duller
    const c = this.ctx, r = c.sampleRate, len = Math.round(r * 1.6), b = c.createBuffer(1, len, r), d = b.getChannelData(0), n = Math.round(r / f), ring = new Float32Array(n); for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
    for (let i = 0, p = 0; i < len; i++) { const q = (p + 1) % n; d[i] = ring[p] * Math.min(1, i / 40); ring[p] = (ring[p] * 0.52 + ring[q] * 0.48) * 0.9955; p = q; } return b;
  }
  mute(on) { this.muted = on; if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.6, this.ctx.currentTime, 0.03); }
  pluck(i, level = 0.35, wait = 0, rate = 1) { if (!this.ctx) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.strings[Math.max(0, Math.min(SCALE.length - 1, i))]; s.playbackRate.value = rate; g.gain.value = level; s.connect(g).connect(this.out); s.start(c.currentTime + wait); }
  drum(f = 90, level = 0.8, length = 0.35, t = this.ctx?.currentTime) { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + length); o.connect(g).connect(this.out); o.start(t); o.stop(t + length); this.tick(1100, level * 0.35, 0.05, t); }
  tick(f, level, length, t = this.ctx?.currentTime) { if (!this.ctx) return; const c = this.ctx, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.hiss; q.type = 'lowpass'; q.frequency.value = f; g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + length); s.connect(q).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + length); }
  /** Every frame: wind, slide, and the drummer, who plays more the deeper you are and hurries when you run dry. */
  update({ speed, sliding, playing, page, chain, dry }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, rush = playing ? Math.min(1, Math.max(0, speed - 180) / 800) : 0;
    this.wind.g.gain.setTargetAtTime(rush * 0.42, t, 0.1); this.wind.q.frequency.setTargetAtTime(240 + rush * 1700, t, 0.1); this.slide.g.gain.setTargetAtTime(playing && sliding ? 0.10 : 0, t, 0.04);
    if (!playing) { this.due = t + 0.1; return; }
    if (this.due < t - 0.5) this.due = t;
    while (this.due < t + 0.12) {
      const b = this.beat++ % 16, at = this.due, level = 0.26 + 0.05 * Math.min(6, page);
      if (page > 0) { if (b === 0 || b === 6 || (page > 2 && b === 10)) this.drum(66, level, 0.4, at); if (page > 1 && (b === 4 || b === 12)) this.drum(120, level * 0.6, 0.2, at); if (page > 3 && b % 2) this.tick(4200, 0.05, 0.03, at); if (chain > 1 && b % 4 === 2) this.tick(2600, 0.05 + 0.02 * Math.min(6, chain), 0.05, at); }
      else if (b === 0) this.drum(60, 0.22, 0.6, at);
      if (dry && b % 4 === 0) { this.drum(44, 0.7, 0.22, at); this.drum(44, 0.45, 0.2, at + 0.13); }
      this.due += 60 / (92 + Math.min(40, page * 5) + (dry ? 14 : 0)) / 4;
    }
  }
  event(e, g) {
    if (!this.ctx) return;
    if (e.type === 'seal') { const c = Math.min(8, e.chain ?? 1), n = Math.max(2, Math.min(9, 1 + (e.n ?? 2))); for (let i = 0; i < n; i++) this.pluck(Math.min(10, c - 1 + i), 0.4, i * 0.045); this.drum(80, 0.9, 0.5); this.tick(5200, 0.25, 0.3); }
    else if (e.type === 'stroke') { [0, 3, 5, 8].forEach((s, i) => this.pluck(s, 0.45, 0.1 + i * 0.09)); }
    else if (e.type === 'touch') { this.drum(52, 1, 0.5); this.tick(700, 0.7, 0.3); this.pluck(0, 0.4, 0, 0.7); }
    else if (e.type === 'rub') { this.tick(3000, 0.35, 0.18); this.pluck(4, 0.25, 0, 0.8); }
    else if (e.type === 'splat') this.tick(500, 0.16, 0.12);
    else if (e.type === 'leap') this.drum(170, 0.3, 0.15);
    else if (e.type === 'fish') [8, 10, 9].forEach((s, i) => this.pluck(s, 0.25, i * 0.12));
    else if (e.type === 'turned') [5, 4, 3, 2, 0].forEach((s, i) => this.pluck(s, 0.35, i * 0.07));
    else if (e.type === 'over') { [5, 3, 2, 0].forEach((s, i) => this.pluck(s, 0.5, i * 0.22, 0.75)); this.drum(40, 1, 1.4); }
    else if (e.type === 'land') this.tick(300, Math.min(0.8, 0.15 + e.fall / 900), 0.14);
    else if (/jump|hop|kick|bounce|push/.test(e.type)) this.tick(1500, 0.24, 0.09);
    else if (/boost|superglide/.test(e.type)) this.tick(3800, 0.5, 0.3);
    else if (e.type === 'grapple') this.pluck(7, 0.3, 0, 1.4);
  }
  step(wall) { this.tick(wall ? 1100 : 480, 0.2, 0.07); }
}

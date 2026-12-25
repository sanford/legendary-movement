// Synthesised sound: wind that rises with speed, slide hiss, footsteps, and thumps for moves.
// Much of the sense of speed is audible, so this is part of the harness rather than decoration.
export class Sound {
  /** Browsers only allow audio after a click, so this runs when play starts. */
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const c = this.ctx = new Ctx();
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.wind = this.loop('lowpass', 300);
    this.slide = this.loop('bandpass', 1400);
  }

  loop(type, freq) {
    const c = this.ctx, src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise; src.loop = true;
    filter.type = type; filter.frequency.value = freq; gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return { filter, gain };
  }

  update(volume, speed, sliding) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, rush = Math.min(1, Math.max(0, speed - 150) / 900);
    this.master.gain.setTargetAtTime(volume, t, 0.05);
    this.wind.gain.gain.setTargetAtTime(rush * 0.5, t, 0.1);
    this.wind.filter.frequency.setTargetAtTime(250 + rush * 1800, t, 0.1);
    this.slide.gain.gain.setTargetAtTime(sliding ? 0.12 : 0, t, 0.04);
  }

  quiet() { this.update(0, 0, false); }

  hit(freq, level, length) {
    if (!this.ctx) return;
    const c = this.ctx, src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(), t = c.currentTime;
    src.buffer = this.noise;
    filter.type = 'lowpass'; filter.frequency.value = freq;
    gain.gain.setValueAtTime(level, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random()); src.stop(t + length);
  }

  /** Soft synth notes, one after another. */
  notes(freqs, gap = 0.07, level = 0.12, length = 0.35) {
    if (!this.ctx) return;
    const c = this.ctx;
    freqs.forEach((freq, i) => {
      const o = c.createOscillator(), filter = c.createBiquadFilter(), gain = c.createGain(), t = c.currentTime + i * gap;
      o.type = 'sawtooth'; o.frequency.value = freq;
      filter.type = 'lowpass'; filter.frequency.setValueAtTime(freq * 6, t); filter.frequency.exponentialRampToValueAtTime(freq * 1.2, t + length);
      gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(level, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(filter).connect(gain).connect(this.master);
      o.start(t); o.stop(t + length + 0.02);
    });
  }

  /** One rising swoop, for the Mantle Boost. */
  sweep(from = 180, to = 900, level = 0.16, length = 0.32) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), filter = c.createBiquadFilter(), gain = c.createGain(), t = c.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    filter.type = 'lowpass'; filter.frequency.setValueAtTime(600, t); filter.frequency.exponentialRampToValueAtTime(3200, t + length);
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(level, t + 0.03); gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(filter).connect(gain).connect(this.master);
    o.start(t); o.stop(t + length + 0.02);
  }

  /** What happened in the race. good: ahead of your best, or a new best lap. */
  race(type, good) {
    if (type === 'start') this.notes([330, 660]);
    else if (type === 'section') this.notes(good ? [523, 784] : [440, 392], 0.06, 0.08, 0.25);
    else if (type === 'boost') this.notes([196, 294, 440], 0.03, 0.1, 0.2);
    else if (type === 'launch') this.notes([147, 220, 330, 494], 0.035, 0.14, 0.3);
    else if (type === 'ring') this.notes([587, 880, 1175, 1760], 0.045, 0.12, 0.5);
    else if (type === 'fall') this.notes([220, 165, 110], 0.09, 0.1, 0.3);
    else if (type === 'lap') this.notes(good ? [392, 523, 659, 784, 1047] : [392, 523, 659], 0.09, 0.14, 0.6);
  }

  step(onWall) { this.hit(onWall ? 900 : 500, 0.35, 0.08); }

  event({ type, fall }) {
    if (type === 'mantle boost') { this.sweep(); this.hit(1800, 0.45, 0.25); return; }
    if (type === 'land') this.hit(260, Math.min(1, 0.2 + fall / 900), 0.18);
    else if (/jump|hop|kick|bounce|push/.test(type)) this.hit(1300, 0.35, 0.12);
    else if (type === 'superglide') this.hit(3000, 0.6, 0.35);
    else if (type === 'grapple') this.hit(4000, 0.4, 0.06);
  }
}

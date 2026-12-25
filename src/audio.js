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

  step(onWall) { this.hit(onWall ? 900 : 500, 0.35, 0.08); }

  event({ type, fall }) {
    if (type === 'land') this.hit(260, Math.min(1, 0.2 + fall / 900), 0.18);
    else if (/jump|hop|kick|bounce|push/.test(type)) this.hit(1300, 0.35, 0.12);
    else if (type === 'superglide') this.hit(3000, 0.6, 0.35);
    else if (type === 'grapple') this.hit(4000, 0.4, 0.06);
  }
}

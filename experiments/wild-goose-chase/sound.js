// Every sound is made here from oscillators and noise. The band speeds up as your stack grows.
const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);
const BASS = [45, 52, 45, 52, 50, 57, 50, 57, 52, 59, 52, 47, 45, 52, 45, 40];
const TUNE = [69, 0, 72, 71, 69, 0, 64, 0, 74, 0, 77, 76, 74, 0, 69, 0, 76, 74, 72, 71, 68, 0, 71, 0, 69, 0, 64, 0, 57, 0, 0, 0];

export class Sound {
  muted = false; music = true; beat = 0; next = 0;
  start() {
    if (this.a) { this.a.resume(); return; }
    const a = this.a = new AudioContext(), out = this.out = a.createGain(), squash = a.createDynamicsCompressor();
    out.gain.value = 0.55; out.connect(squash).connect(a.destination);
    const n = this.noise = a.createBuffer(1, a.sampleRate, a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = a.createBufferSource(), b = a.createBiquadFilter(), g = a.createGain(); s.buffer = n; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g }; };
    this.wind = loop('bandpass', 500, 0.7); this.scrape = loop('bandpass', 1700, 1.5); this.next = a.currentTime + 0.1;
  }
  stop() { this.a?.suspend(); }
  mute() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : 0.55; }
  tone(f, to, len, { type = 'triangle', gain = 0.2, at = 0, attack = 0.005, filter, pan = 0 } = {}) {
    if (!this.a) return;
    const t = (typeof at === 'number' && at > 1 ? at : this.a.currentTime + at), o = this.a.createOscillator(), g = this.a.createGain(), p = this.a.createStereoPanner(); let end = g;
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    if (filter) { const b = this.a.createBiquadFilter(); b.type = 'bandpass'; b.frequency.setValueAtTime(filter, t); b.frequency.linearRampToValueAtTime(filter * 0.6, t + len); b.Q.value = 3; g.connect(b); end = b; }
    p.pan.value = pan; o.connect(g); end.connect(p).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  puff(f, len, gain, type = 'bandpass', at = 0) {
    if (!this.a) return;
    const t = this.a.currentTime + at, s = this.a.createBufferSource(), b = this.a.createBiquadFilter(), g = this.a.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random() * 0.5, len);
  }
  honk(pan = 0, far = 0, high = 1) { const g = 0.5 / (1 + far / 350); for (const [d, l] of [[0, 0.13], [0.15, 0.26]]) { this.tone(310 * high, 235 * high, l, { type: 'sawtooth', gain: g, at: d, filter: 1050 * high, pan, attack: 0.015 }); this.tone(465 * high, 350 * high, l, { type: 'square', gain: g * 0.35, at: d, filter: 1500, pan, attack: 0.02 }); } }
  event(e, where) {
    const chord = (ns, step, gain = 0.18) => ns.forEach((n, i) => this.tone(NOTE(n), NOTE(n), 0.4, { gain, at: i * step }));
    switch (e.type) {
      case 'pie': { const k = 72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][Math.min(9, e.n - 1)]; this.tone(NOTE(k), NOTE(k), 0.18, { gain: 0.25 }); this.tone(NOTE(k + 7), NOTE(k + 7), 0.35, { gain: 0.2, at: 0.07 }); break; }
      case 'bank': chord([72, 76, 79, 84, 88, 91, 96].slice(0, 3 + Math.min(4, e.n)), 0.07, 0.24); break;
      case 'honk': this.honk(where?.pan, where?.far); break;
      case 'more geese': this.honk(-0.5, 400, 0.8); break;
      case 'bowl': this.honk(0, 0, 1.6); this.tone(190, 60, 0.25, { type: 'sine', gain: 0.6 }); this.puff(900, 0.3, 0.35); break;
      case 'peck': this.tone(140, 45, 0.3, { type: 'square', gain: 0.35 }); this.puff(2400, 0.12, 0.5); this.honk(0, 0, 1.15); break;
      case 'drop': [0, 0.08, 0.17].forEach((t) => this.puff(3200, 0.12, 0.3, 'highpass', t)); break;
      case 'boing': this.tone(130, 520, 0.35, { type: 'sine', gain: 0.5 }); this.tone(260, 1040, 0.3, { type: 'triangle', gain: 0.15 }); break;
      case 'splash': this.puff(700, 0.7, 0.8, 'lowpass'); this.puff(2600, 0.4, 0.3); break;
      case 'jump': case 'hop': case 'slide jump': this.puff(700, 0.09, 0.2); this.tone(170, 260, 0.1, { gain: 0.12 }); break;
      case 'double jump': case 'wall kick': case 'wall jump': case 'wall bounce': case 'mantle boost': case 'superglide': this.puff(1300, 0.16, 0.3); this.tone(240, 480, 0.13, { gain: 0.16 }); break;
      case 'land': this.puff(260, 0.12, Math.min(0.6, e.fall / 700), 'lowpass'); break;
      case 'grapple': this.puff(3000, 0.05, 0.4); this.tone(900, 300, 0.12, { gain: 0.15 }); break;
      case 'release': case 'grapple end': this.tone(500, 900, 0.08, { gain: 0.1 }); break;
      case 'over': if (e.why === 'won') chord([72, 76, 79, 84, 79, 84, 88, 91], 0.12, 0.26); else { this.tone(330, 80, 0.9, { type: 'sawtooth', gain: 0.2, filter: 700 }); this.honk(-0.4, 0, 0.8); this.honk(0.4, 60, 1.1); }
    }
  }
  step() { this.puff(380 + Math.random() * 200, 0.05, 0.13, 'lowpass'); }
  update(speed, sliding, carried, playing) {
    if (!this.a) return;
    const t = this.a.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.08);
    set(this.wind.g.gain, Math.min(0.35, (speed / 900) ** 2 * 0.5)); set(this.wind.b.frequency, 300 + speed); set(this.scrape.g.gain, sliding ? 0.14 : 0);
    if (!playing) { this.next = t + 0.1; return; }
    while (this.next < t + 0.1) { // oom-pah
      const b = this.beat++, len = 60 / (118 + Math.min(10, carried) * 9) / 2, at = this.next;
      if (b % 2 === 0) this.tone(NOTE(BASS[(b / 2) % 16] - 0), NOTE(BASS[(b / 2) % 16]), len * 1.3, { type: 'triangle', gain: 0.20, at });
      else for (const k of [12, 15, 19]) this.tone(NOTE(BASS[((b - 1) / 2) % 16 & ~1] + k), NOTE(BASS[((b - 1) / 2) % 16 & ~1] + k), len * 0.5, { type: 'square', gain: 0.022, at });
      const m = TUNE[b % 32]; if (m && (carried || Math.floor(b / 32) % 2)) this.tone(NOTE(m), NOTE(m), len * 1.1, { type: 'square', gain: 0.045, at, attack: 0.01 });
      this.next += len;
    }
  }
}

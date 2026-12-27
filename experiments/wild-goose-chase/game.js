// The rules of Wild Goose Chase. No drawing, no clock and no DOM: call tick(input) 60 times a second. main.js draws it, and a test can play it.
import { createPlayer, launch, moveTo, restoreAir, step } from './lib/movement.js';
import { applyPreset } from './lib/params.js';
import { BANK, START, WATER, buildTown } from './town.js';

export const NIGHT = 180;          // seconds until sunrise
export const GOAL = 30;            // points that make Nan happy
export const STARS = [30, 70, 120];
export const HEARTS = 3;
export const GRAPPLE_WAIT = 2;     // seconds between throws of the wool
const OUT = 11;                    // pies out at once
const DIVE = 620, WINDUP = 0.7;

export const RULES = { ...applyPreset('Forgiving'), sprintAnyWay: 1, grappleCooldown: GRAPPLE_WAIT };
export const worth = (n) => n * (n + 1) / 2;
/** Go at least this fast and geese bounce off you. A bigger stack makes them braver. */
export const bowlSpeed = (carried) => Math.min(460, 330 + 10 * carried);

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const chest = (s) => [s.pos[0], s.pos[1] + 38, s.pos[2]];

export class Game {
  constructor(seed = 1, world = buildTown()) {
    this.world = world; this.seed = seed; this.P = { ...RULES };
    this.player = createPlayer(START);
    Object.assign(this, { time: 0, score: 0, carried: 0, best: 0, bowled: 0, delivered: 0, hearts: HEARTS, safe: 2, over: null, geese: [], events: [], woolAt: 0, calm: 6 });
    this.pies = world.pies.map((p) => ({ ...p, out: false, wait: 0 }));
    for (const i of [6, 13, 14]) this.pies[i].out = true; // easy ones first
    while (this.pies.filter((p) => p.out).length < OUT) this.bake();
    this.addGoose(); this.addGoose();
  }
  random() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 2 ** 32; }
  say(type, more = {}) { this.events.push({ type, ...more }); }
  bake() {
    const free = this.pies.filter((p) => !p.out && dist(p.pos, this.player.pos) > 700);
    if (free.length) free[Math.floor(this.random() * free.length)].out = true;
  }
  addGoose() {
    const a = this.random() * 7;
    this.geese.push({ pos: [-1100 + Math.cos(a) * 400, 420, -1100 + Math.sin(a) * 400], vel: [0, 0, 0], state: 'circle', t: 0, next: 5 + this.random() * 4, turn: a, spin: this.random() < 0.5 ? 1 : -1, id: this.geese.length });
  }

  tick(input) {
    this.events = [];
    if (this.over) return;
    const s = this.player, dt = 1 / 60, had = !!s.grapple;
    step(s, input, this.P, this.world);
    for (const e of s.events) this.say(e.type, e);
    if (had && !s.grapple) this.woolAt = this.time + GRAPPLE_WAIT; // the web build doesn't say when the grapple is ready again
    this.time += dt; this.safe = Math.max(0, this.safe - dt); this.calm -= dt;
    const [x, y, z] = s.pos;

    if (s.grounded) for (const a of this.world.awnings) // awnings throw you
      if (Math.abs(x - a.x) < a.w / 2 + 16 && Math.abs(z - a.z) < a.d / 2 + 16 && Math.abs(y - a.y) < 3) {
        launch(s, [s.vel[0] * 1.15, 640, s.vel[2] * 1.15]); restoreAir(s); this.say('boing'); break;
      }
    if (y < WATER - 10) {
      this.say('splash', { pos: [x, WATER, z] }); this.drop(Math.min(this.carried, Math.max(1, Math.floor(this.carried / 2))));
      moveTo(s, START); launch(s, [0, 0, 0]); this.safe = 2;
    }
    for (const p of this.pies) if (p.out && dist([p.pos[0], p.pos[1] + 14, p.pos[2]], chest(s)) < (p.balloon ? 85 : 72)) {
      p.out = false; this.carried++; this.bake(); this.say('pie', { pos: p.pos, n: this.carried });
    }
    if (this.carried && s.pos[1] < 200 && Math.hypot(x - BANK.x, z - BANK.z) < BANK.r) {
      const n = this.carried, points = worth(n);
      this.score += points; this.delivered += n; this.best = Math.max(this.best, n); this.carried = 0; this.safe = Math.max(this.safe, 1);
      const heal = n >= 3 && this.hearts < HEARTS;
      if (heal) this.hearts++;
      this.say('bank', { n, points, heal });
    }
    const want = Math.min(9, 2 + Math.floor(this.time / 26));
    if (this.geese.length < want) { this.addGoose(); this.say('more geese'); }
    for (const g of this.geese) this.goose(g, dt);
    if (!this.over && this.time >= NIGHT) this.end(this.score >= GOAL ? 'won' : 'dawn');
  }

  get speed() { return Math.hypot(this.player.vel[0], this.player.vel[2]); }
  get bowling() { return Math.hypot(...this.player.vel) >= bowlSpeed(this.carried); }
  drop(n) { if (n) { this.carried -= n; this.say('drop', { n, pos: chest(this.player) }); } }
  end(why) { this.over = why; this.say('over', { why }); }

  goose(g, dt) {
    const s = this.player, me = chest(s), d = dist(g.pos, me);
    g.t += dt;
    const steer = (to, speed, rate) => { // turn velocity toward a point
      const v = to.map((c, i) => c - g.pos[i]), l = Math.hypot(...v) || 1, k = 1 - Math.exp(-rate * dt);
      g.vel = g.vel.map((c, i) => c + (v[i] / l * Math.min(speed, l * 3) - c) * k);
    };
    const go = (state) => { g.state = state; g.t = 0; };
    if (g.state === 'circle') {
      g.turn += g.spin * dt * 0.9;
      const r = 330 + 25 * (g.id % 4);
      steer([me[0] + Math.cos(g.turn) * r, me[1] + 150 + 22 * (g.id % 5), me[2] + Math.sin(g.turn) * r], 330 + 6 * Math.min(12, this.carried), 2.2);
      const busy = this.geese.filter((o) => o.state === 'windup' || o.state === 'dive').length;
      if (g.t > g.next && d < 640 && !this.safe && this.calm <= 0 && busy < (this.carried > 4 && this.time > 60 ? 3 : this.time > 75 || this.carried > 4 ? 2 : 1) && this.world.trace(g.pos, me).fraction === 1) { go('windup'); this.calm = Math.max(1.5, 5 - this.time / 60 - this.carried * 0.2); this.say('honk', { pos: g.pos }); }
    } else if (g.state === 'windup') {
      steer([g.pos[0], g.pos[1] + 60, g.pos[2]], 90, 6);
      if (g.t > WINDUP) {
        const lead = Math.min(0.3, d / DIVE * 0.5), to = me.map((c, i) => c + s.vel[i] * lead * (i === 1 ? 0.3 : 1) - g.pos[i]), l = Math.hypot(...to);
        g.vel = to.map((c) => c / l * DIVE); go('dive'); this.say('dive', { pos: g.pos });
      }
    } else if (g.state === 'dive') {
      steer(me, DIVE, 0.45);
      const l = Math.hypot(...g.vel) || 1; g.vel = g.vel.map((c) => c / l * DIVE);
      if (g.t > 1.1) { go('circle'); g.next = (this.carried ? 3.4 - Math.min(1.6, this.carried * 0.2) : 5) + this.random() * 3; }
    } else if (g.state === 'bowled') { g.vel[1] -= 700 * dt; if (g.t > 5) { g.pos = [-1100, 500, -1100]; g.vel = [0, 0, 0]; go('circle'); g.next = 3; } }
    g.pos = g.pos.map((c, i) => c + g.vel[i] * dt);
    if (g.state === 'bowled') return;
    // They fly over roofs rather than through them.
    for (const b of this.world.brushes) if (g.pos[0] > b.min[0] - 20 && g.pos[0] < b.max[0] + 20 && g.pos[2] > b.min[2] - 20 && g.pos[2] < b.max[2] + 20 && g.pos[1] > b.min[1] - 20 && g.pos[1] < b.max[1] + 24) {
      g.pos[1] += Math.min(b.max[1] + 24 - g.pos[1], 500 * dt); if (g.state === 'dive') { go('circle'); g.next = 2; }
    }
    if (dist(g.pos, chest(s)) > 50) return;
    if (this.bowling) {
      g.vel = [s.vel[0] * 1.3 + (this.random() - 0.5) * 200, 420, s.vel[2] * 1.3 + (this.random() - 0.5) * 200]; go('bowled');
      this.score++; this.bowled++; this.say('bowl', { pos: [...g.pos] });
    } else if (!this.safe && g.state === 'dive') {
      const l = Math.hypot(g.vel[0], g.vel[2]) || 1;
      launch(s, [g.vel[0] / l * 330, 240, g.vel[2] / l * 330]);
      this.safe = 1.8; go('circle'); g.next = 3.5;
      if (!this.carried) this.hearts--; // pies take the peck for you
      this.say('peck', { pos: [...g.pos] }); this.drop(Math.min(this.carried, Math.max(1, Math.floor(this.carried / 2))));
      if (this.hearts <= 0) this.end('goosed');
    }
  }
}

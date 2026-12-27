// The rules. No drawing, no sound, no clock: tick(game, input) moves everything on by 1/60 s, so scripts can play it too.
import { createPlayer, launch, moveTo, restoreAir, step } from '../lib/movement.js';
import { applyPreset, TICK } from '../lib/params.js';
import { HALF, buildArena, rng } from './arena.js';
import { STROKES } from './strokes.js';

export const KINDS = {
  drip: { r: 25, speed: 118, worth: 1 },
  big: { r: 74, speed: 62, worth: 5 },      // the whole of it has to fit in the circle
  rubber: { r: 27, speed: 175, worth: 2 },  // rubs out your line
  hopper: { r: 24, speed: 105, worth: 2 },  // jumps at you
  fish: { r: 26, speed: 300, worth: 5 },    // swims away from you
};
export const PICK_TIME = 14, CHAIN_TIME = 10, TOUCH_COST = 4;
export const quota = (page) => 7 + page * 4;
const START = 50;
/** Ink used per second. It climbs, so every run ends: the question is how far you get. */
export const thirst = (page) => 1 + 0.1 * (page - 1) + 0.014 * (page - 1) ** 2;
export const inkFor = (n) => 1.3 * n + 0.25 * n * n;
export const pointsFor = (n) => 10 * n * n;
/** How fast you drew the whole circle, on average: a running circle is x1, and it takes real movement to go past x2. */
export const TEMPO = [[0, 1], [300, 2], [390, 3], [480, 4], [580, 5]];
export const tempoOf = (speed) => TEMPO.findLast(([v]) => speed >= v)[1];
/** Average speed along the line you have out now. */
export function pace(line, from = 0) { let d = 0; for (let i = from + 1; i < line.length; i++) d += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z); return line.length - from < 6 ? 0 : d / ((line.at(-1).t - line[from].t) / 60 || 1); }

export function createGame(seed = (Math.random() * 2 ** 31) | 0) {
  const arena = buildArena(seed), player = createPlayer([0, 1, 0]);
  const g = {
    seed, arena, player, random: rng(seed ^ 0x5bd1e995),
    // Time for one lap of a strafed circle is 2 pi x speed / airAccel, whatever its size. 700 lets a 4.6 s line close at up to 510.
    // Lurch is off: a fresh key press in the air costs speed, which is just what circling with A and D can't afford.
    params: { ...applyPreset('Forgiving'), sprintAnyWay: 1, grapple: 0, lurch: 0, airAccel: 700 },
    rules: { lineTime: 4.6, bleed: 0, inkMax: 60, keep: 0, lure: 0 },
    phase: 'pick', tick: 0, page: 0, ink: START, score: 0, chain: 0, chainLeft: 0, got: 0, need: 0, safe: 0,
    line: [], blots: [], offers: [], pickLeft: Infinity, strokes: {}, events: [], next: 1, fishDue: 0, spawnWait: 0,
    stats: { time: 0, sealed: 0, best: 0, bestChain: 0, touches: 0, circles: 0, tempo: 0, top: 0, picks: [] },
  };
  offer(g);
  return g;
}

const say = (g, type, more = {}) => g.events.push({ type, ...more });

/** Three strokes hang in the courtyard. Circle one to take it; a circle round two takes both. */
function offer(g) {
  const { random, player, arena } = g;
  const left = Object.keys(STROKES).filter((k) => (g.strokes[k] ?? 0) < STROKES[k].max);
  for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  g.offers = [];
  const first = g.page === 0, spin = random() * 6.28;
  for (const id of left.slice(0, 3)) {
    const i = g.offers.length;
    let x = 0, z = 0;
    if (first) { const a = (i - 1) * 0.95; x = Math.sin(a) * 330; z = -Math.cos(a) * 330; }
    else for (let t = 0; t < 60; t++) {
      const a = spin + random() * 6.28, d = 380 + random() * 420;
      x = player.pos[0] + Math.cos(a) * d; z = player.pos[2] + Math.sin(a) * d;
      if (arena.open(x, z, t < 40 ? 110 : 50) && g.offers.every((o) => Math.hypot(o.x - x, o.z - z) > 330)) break;
    }
    g.offers.push({ id, level: (g.strokes[id] ?? 0) + 1, x, z, y: arena.ground(x, z) });
  }
  g.pickLeft = first ? Infinity : PICK_TIME;
  g.phase = 'pick';
  say(g, 'offer');
}

function take(g, o) {
  g.strokes[o.id] = o.level; g.stats.picks.push(o.id);
  STROKES[o.id].apply(g.params, o.level, g.rules);
  if (o.id === 'well') g.ink = g.rules.inkMax;
  say(g, 'stroke', { id: o.id, level: o.level, x: o.x, z: o.z });
}

function startPage(g) {
  g.page++; g.got = 0; g.need = quota(g.page); g.phase = 'play'; g.offers = []; g.spawnWait = 0.3;
  g.fishDue = g.page >= 2 ? 6 + g.random() * 8 : Infinity;
  say(g, 'page', { page: g.page });
}

const add = (g, kind, x, z, wait) => g.blots.push({ id: g.next++, kind, ...KINDS[kind], speed: KINDS[kind].speed * (0.8 + g.random() * 0.45), x, z, y: g.arena.ground(x, z), vx: 0, vz: 0, wait, side: g.random() < 0.5 ? -1 : 1, hop: 0, hopY: 0, age: 0, nap: 0, turn: g.random() * 6.28 });

function spawn(g) {
  const { random, player, page } = g, alive = g.blots.filter((b) => b.kind !== 'fish').length;
  g.spawnWait -= TICK;
  if (g.fishDue !== Infinity && (g.fishDue -= TICK) < 0) { g.fishDue = Infinity; const [x, z] = place(g, 700, 1200); add(g, 'fish', x, z, 1); say(g, 'fish'); }
  if (g.spawnWait > 0 || alive >= Math.min(34, 7 + page * 2)) return;
  g.spawnWait = alive < 5 ? 0.7 : Math.max(1.1, 2.6 - page * 0.15); // never leave the page empty
  const size = 3 + Math.floor(random() * Math.min(4, 1 + page / 2));
  const [x, z] = place(g, 420, alive < 5 ? 640 : 1000), roll = random();
  if (page >= 2 && roll < 0.16) { add(g, 'big', x, z, 1.5); return; }
  const odd = page >= 5 && roll > 0.72 ? 'hopper' : page >= 3 && roll > 0.5 ? 'rubber' : page === 4 && roll > 0.4 ? 'hopper' : null;
  for (let i = 0; i < size; i++) {
    const a = i * 2.4, d = 34 * Math.sqrt(i), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    if (g.arena.look(bx, bz) >= 0) add(g, i === 0 && odd ? odd : 'drip', bx, bz, 1.1 + i * 0.07);
  }
}

function place(g, near, far) {
  for (let i = 0; i < 40; i++) {
    const a = g.random() * 6.28, d = near + g.random() * (far - near), x = g.player.pos[0] + Math.cos(a) * d, z = g.player.pos[2] + Math.sin(a) * d;
    if (g.arena.open(x, z, 70)) return [x, z];
  }
  return [g.random() * 400 - 200, g.random() * 400 - 200];
}

// ---------------------------------------------------------------- circles
export function area(poly) { let s = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j].x * poly[i].z - poly[i].x * poly[j].z; return Math.abs(s) / 2; }
/** Winding number, so a figure of eight holds both its halves. */
export function inside(poly, x, z) {
  let w = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], side = (b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z);
    if (a.z <= z) { if (b.z > z && side > 0) w++; } else if (b.z <= z && side < 0) w--;
  }
  return w !== 0;
}
function near(poly, x, z, r) { // within r of the outline
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (toSegment(poly[j], poly[i], x, z) < r) return true;
  return false;
}
function toSegment(a, b, x, z) { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l)) : 0; return Math.hypot(a.x + dx * t - x, a.z + dz * t - z); }
function cross(a, b, c, d) {
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z, k = rx * sz - rz * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / k, u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + rx * t, z: a.z + rz * t } : null;
}
function holds(g, poly, b) {
  const { bleed } = g.rules;
  if (b.wait > 0) return false;
  if (b.kind === 'big' && !bleed) { for (let i = 0; i < 8; i++) if (!inside(poly, b.x + Math.cos(i * Math.PI / 4) * b.r * 0.8, b.z + Math.sin(i * Math.PI / 4) * b.r * 0.8)) return false; return true; }
  return inside(poly, b.x, b.z) || (bleed > 0 && near(poly, b.x, b.z, bleed));
}
const caught = (g, poly) => (g.phase === 'pick' ? g.offers.filter((o) => inside(poly, o.x, o.z)) : g.blots.filter((b) => holds(g, poly, b)));
/** What a straight line back to the start of your line would hold right now. */
export function wouldHold(g) { return g.line.length < 8 ? 0 : caught(g, g.line).reduce((n, b) => n + (b.worth ?? 1), 0); }

function close(g, from, at) {
  const poly = [at, ...g.line.slice(from)];
  if (area(poly) < 5000) return false;
  const got = caught(g, poly);
  if (!got.length) return false;
  g.stats.circles++;
  const cx = got.reduce((s, b) => s + b.x, 0) / got.length, cz = got.reduce((s, b) => s + b.z, 0) / got.length;
  if (g.phase === 'pick') {
    say(g, 'seal', { poly, got, n: 0, points: 0, x: cx, z: cz });
    for (const o of got) take(g, o);
    startPage(g);
  } else {
    const n = got.reduce((s, b) => s + b.worth, 0);
    if (n >= 3 || !g.chain) g.chain++; // small catches keep a chain alive but don't build it
    g.chainLeft = CHAIN_TIME;
    const tempo = tempoOf(pace(g.line, from)), points = pointsFor(n) * g.chain * tempo, ink = inkFor(n) * (0.85 + 0.15 * tempo);
    g.score += points; g.ink = Math.min(g.rules.inkMax, g.ink + ink); g.got += got.length;
    g.blots = g.blots.filter((b) => !got.includes(b));
    const s = g.stats; s.sealed += got.length; s.best = Math.max(s.best, n); s.bestChain = Math.max(s.bestChain, g.chain); s.tempo = Math.max(s.tempo, tempo);
    say(g, 'seal', { poly, got, n, points, ink, tempo, chain: g.chain, x: cx, z: cz });
  }
  g.line = g.rules.keep ? g.line.slice(0, from) : [];
  return true;
}

function draw(g) {
  const { player, line, tick } = g, p = { x: player.pos[0], y: player.pos[1], z: player.pos[2], t: tick }, life = g.rules.lineTime * 60;
  while (line.length && tick - line[0].t > life) line.shift();
  const last = line.at(-1);
  if (!last) { line.push(p); return; }
  if (Math.hypot(p.x - last.x, p.z - last.z) < 12) { if (Math.abs(p.y - last.y) > 12) { last.y = p.y; } return; }
  line.push(p);
  // Oldest first, so a crossing always closes the biggest circle it can.
  for (let i = 0; i < line.length - 5; i++) { const at = cross(last, p, line[i], line[i + 1]); if (at && close(g, i + 1, at)) return; }
  // Catching the very end of your line counts too: it's running away from you.
  const tail = line[0];
  if (line.length > 20 && Math.hypot(tail.x - p.x, tail.z - p.z) < 60) close(g, 0, p);
}

// ---------------------------------------------------------------- blots
function walk(g, b, dx, dz, speed) {
  const l = Math.hypot(dx, dz) || 1, a0 = Math.atan2(dz, dx), here = Math.max(0, g.arena.look(b.x, b.z)), reach = b.r + 22;
  for (const turn of [0, 0.6, 1.2, 1.8, 2.5]) for (const s of turn ? [b.side, -b.side] : [1]) {
    const a = a0 + turn * s, h = g.arena.look(b.x + Math.cos(a) * reach, b.z + Math.sin(a) * reach);
    if (h < 0 || h > here + 75) continue;
    if (turn > 1) b.side = s;
    const k = Math.min(1, l / 10) * speed, e = 0.12;
    b.vx += (Math.cos(a) * k - b.vx) * e; b.vz += (Math.sin(a) * k - b.vz) * e;
    return;
  }
  b.vx *= 0.9; b.vz *= 0.9;
}

function blots(g) {
  const { player, page, arena } = g, [px, py, pz] = player.pos, quick = 1 + Math.min(1, 0.08 * (page - 1));
  const gap = [46, 36, 30][g.rules.lure], pull = [1, 1.15, 1.3][g.rules.lure];
  for (const b of g.blots) {
    b.age += TICK;
    if (b.wait > 0) { b.wait -= TICK; if (b.wait <= 0) say(g, 'splat', { x: b.x, z: b.z, kind: b.kind }); continue; }
    const dx = px - b.x, dz = pz - b.z, far = Math.hypot(dx, dz);
    if (b.kind === 'fish') {
      b.turn += (g.random() - 0.5) * 0.25;
      const flee = far < 620 ? 1 : 0.35, toMid = Math.hypot(b.x, b.z) > 1300 ? 1.4 : 0;
      walk(g, b, -dx / far * flee * 1.2 + Math.cos(b.turn) - b.x / 1200 * toMid, -dz / far * flee * 1.2 + Math.sin(b.turn) - b.z / 1200 * toMid, b.speed * (far < 620 ? 1 : 0.6));
    } else if (b.nap > 0) { b.nap -= TICK; b.vx *= 0.9; b.vz *= 0.9; // full of line: sleeps it off, and is easy to circle
    } else if (b.kind === 'rubber' && g.line.length > 4) {
      let best = null, d = 1e9;
      for (let i = 0; i < g.line.length - 12; i += 3) { const q = g.line[i], e = Math.hypot(q.x - b.x, q.z - b.z); if (e < d) { d = e; best = i; } }
      if (best !== null && d < 900) { walk(g, b, g.line[best].x - b.x, g.line[best].z - b.z, b.speed * quick); if (d < 34) { g.line.splice(0, best + 3); b.nap = 4; say(g, 'rub', { x: b.x, z: b.z }); } }
      else walk(g, b, dx, dz, b.speed * quick * 0.6);
    } else if (b.kind === 'hopper' && (b.hop || (far < 330 && b.age > 1))) {
      b.hop += TICK; // crouch for 0.6 s, then leap to where you were going to be
      if (b.hop < 0.6) { b.vx *= 0.85; b.vz *= 0.85; }
      else if (!b.leap) { b.leap = true; b.vx = (dx + player.vel[0] * 0.35) / 0.7; b.vz = (dz + player.vel[2] * 0.35) / 0.7; const v = Math.hypot(b.vx, b.vz), k = Math.min(1, 520 / v); b.vx *= k; b.vz *= k; say(g, 'leap', { x: b.x, z: b.z }); }
      b.hopY = b.leap ? Math.max(0, Math.sin((b.hop - 0.6) / 0.7 * Math.PI)) * 95 : 0;
      if (b.hop > 1.3) { b.hop = 0; b.leap = false; b.age = -1.2; b.hopY = 0; }
      if (b.leap && arena.look(b.x + b.vx * 0.08, b.z + b.vz * 0.08) < 0) { b.vx = b.vz = 0; }
    } else walk(g, b, dx, dz, b.speed * quick * pull * (far > 700 ? 1.5 : 1));
    b.x += b.vx * TICK; b.z += b.vz * TICK;
    b.y += (arena.ground(b.x, b.z) - b.y) * 0.2;
  }
  // Keep them from standing in one another.
  for (let i = 0; i < g.blots.length; i++) for (let j = i + 1; j < g.blots.length; j++) {
    const a = g.blots[i], b = g.blots[j]; if (a.wait > 0 || b.wait > 0) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), want = a.kind === 'big' || b.kind === 'big' ? (a.r + b.r) * 0.95 : gap;
    if (d >= want || d < 1e-6) continue;
    const k = (want - d) / d * 0.12;
    if (arena.look(a.x - dx * k, a.z - dz * k) >= 0) { a.x -= dx * k; a.z -= dz * k; }
    if (arena.look(b.x + dx * k, b.z + dz * k) >= 0) { b.x += dx * k; b.z += dz * k; }
  }
  if (g.tick < g.safe) return;
  for (const b of g.blots) {
    if (b.wait > 0 || b.kind === 'fish') continue;
    const dx = px - b.x, dz = pz - b.z, d = Math.hypot(dx, dz), y = b.y + b.hopY;
    if (d > b.r + 12 || py > y + b.r * 1.5 || py + (player.ducked ? 47 : 72) < y) continue;
    launch(player, [dx / (d || 1) * 380, 250, dz / (d || 1) * 380]); restoreAir(player);
    g.ink -= TOUCH_COST; g.safe = g.tick + 75; g.line = []; g.chain = 0; g.chainLeft = 0; g.stats.touches++;
    say(g, 'touch', { x: b.x, z: b.z });
    break;
  }
}

export function tick(g, input) {
  g.events = [];
  if (g.phase === 'over') return g;
  g.tick++;
  const { player } = g;
  step(player, input, g.params, g.arena.world);
  // The wind keeps you over the page, however high you are.
  const [x, , z] = player.pos, m = HALF - 17, over = Math.abs(x) > m || Math.abs(z) > m || Math.abs(x) + Math.abs(z) > 2 * HALF - 350;
  if (over && player.pos[1] > 250) { const l = Math.hypot(x, z); launch(player, [-x / l * 260, player.vel[1], -z / l * 260]); }
  if (player.pos[1] < -200) moveTo(player, [0, 60, 0]);
  g.stats.top = Math.max(g.stats.top, Math.hypot(player.vel[0], player.vel[2]));
  draw(g);
  if (g.phase === 'pick') { if (g.page && (g.pickLeft -= TICK) <= 0) startPage(g); return g; }
  g.stats.time += TICK;
  if (g.chainLeft > 0 && (g.chainLeft -= TICK) <= 0) g.chain = 0;
  spawn(g); blots(g);
  g.ink -= thirst(g.page) * TICK;
  if (g.ink <= 0) { g.ink = 0; g.phase = 'over'; say(g, 'over'); return g; }
  if (g.got >= g.need) { say(g, 'turned', { page: g.page }); g.blots = []; g.line = []; g.chainLeft = Math.max(g.chainLeft, CHAIN_TIME); offer(g); }
  return g;
}

// The movement, for web pages and Node. The rules are in rust/legendary-movement/src/movement.rs; this runs them, from movement.wasm.
// No rendering, no DOM, no clock: step(player, input, params, world) advances one fixed tick, so the same inputs always give the
// same run. `npm run wasm` rebuilds the file, and rust/web/src/lib.rs is its other half. For plain JavaScript, see engines/javascript.
import { defaults } from './params.js';
import { World } from './world.js';

const file = new URL('./movement.wasm', import.meta.url);
const bytes = file.protocol === 'file:' ? await (await import('node:fs/promises')).readFile(file) : await (await fetch(file)).arrayBuffer();
const outside = new Map(); // worlds with their own trace(), by number
const rust = (await WebAssembly.instantiate(bytes, { page: {
  /** Rust asking a page's own world about a sweep. */
  trace(id, answer, ...n) {
    const t = outside.get(id).deref().trace(n.slice(0, 3), n.slice(3, 6), n.slice(6, 9), n.slice(9, 12));
    new Float64Array(rust.memory.buffer, answer, 9).set([t.fraction, t.normal ? 1 : 0, ...(t.normal ?? [0, 0, 0]), t.startSolid ? 1 : 0, ...t.end]);
  },
} })).instance.exports;

const at = rust.lm_shared();
let io = null, memory = null;
/** The shared numbers. Growing the memory replaces it, so look again each time. */
function open() {
  if (memory !== rust.memory.buffer) { memory = rust.memory.buffer; io = new Float64Array(memory, at, 512); }
  return io;
}
const words = new Map();
function word(place, length) {
  if (!length) return '';
  const key = place * 1024 + length;
  if (!words.has(key)) words.set(key, new TextDecoder().decode(new Uint8Array(rust.memory.buffer, place, length)));
  return words.get(key);
}

const NAMES = [];
while (rust.lm_param_name(NAMES.length)) NAMES.push(word(open()[0], io[1]));

// Rust's copies of things the page made, let go of when the page's own are.
const RUST = Symbol('rust');
const players = new FinalizationRegistry((p) => rust.lm_player_free(p)), worlds = new FinalizationRegistry(([w, id]) => { rust.lm_world_free(w); outside.delete(id); });
const stages = new WeakMap();
let last = 0;
/** Our own worlds are copied into Rust once, so make a new World when its brushes change. Any other object with a trace() is asked each time. */
function stage(world) {
  let found = stages.get(world);
  if (found === undefined && (world.trace !== World.prototype.trace)) {
    outside.set(++last, new WeakRef(world));
    stages.set(world, found = rust.lm_world_outside(last));
    worlds.register(world, [found, last]);
  } else if (found === undefined) {
    const all = world.brushes.flatMap((b) => [b.light ? 1 : 0, b.faces.length, ...b.faces.flatMap((f) => [...f.n, f.pts.length, ...f.pts.flat()])]);
    const room = rust.lm_numbers(all.length);
    new Float64Array(rust.memory.buffer, room, all.length).set(all);
    stages.set(world, found = rust.lm_world_new(room, all.length));
    worlds.register(world, [found, 0]);
  }
  return found;
}
const params = rust.lm_params_new(), sent = new Float64Array(NAMES.length).fill(NaN), usual = defaults();
function rules(P) {
  for (let i = 0; i < NAMES.length; i++) {
    const v = +(P[NAMES[i]] ?? usual[NAMES[i]]); // + so that false is off
    if (v !== sent[i]) rust.lm_params_set(params, i, sent[i] = v);
  }
  return params;
}

/** The numbers a page may change between steps. */
function give(s) {
  open();
  io[0] = s.pos[0]; io[1] = s.pos[1]; io[2] = s.pos[2]; io[3] = s.vel[0]; io[4] = s.vel[1]; io[5] = s.vel[2];
  io[6] = s.grounded ? 1 : 0; io[7] = s.ducked ? 1 : 0; io[8] = s.sliding ? 1 : 0; io[9] = s.airJumps;
  return s[RUST];
}
const three = (i) => [io[i], io[i + 1], io[i + 2]];
function take(s) {
  open();
  s.pos = three(0); s.vel = three(3);
  s.grounded = io[6] === 1; s.ducked = io[7] === 1; s.sliding = io[8] === 1; s.airJumps = io[9];
  s.tick = io[10]; s.stepOffset = io[11]; s.wallTurn = io[12]; s.slideReadyTick = io[13]; s.climbBase = io[14]; s.jumpTick = io[15]; s.wallCoyoteUntil = io[46]; s.grappleReadyTick = io[47];
  s.wall = io[16] ? { normal: three(17), startTick: io[20] } : null;
  s.lastWall = io[21] ? { normal: three(22), y: io[25] } : null;
  s.climb = io[26] ? { normal: three(27), startTick: io[30], y: io[31] } : null;
  s.mantle = io[32] ? { t: io[33] } : null;
  s.grapple = io[34] ? { point: three(35), startTick: io[38], travel: io[39], attachTick: Number.isNaN(io[40]) ? null : io[40], entryRise: io[41], rope: io[42], baseSpeed: io[43], closing: io[44] === 1, reeled: io[45] === 1 } : null;
  return s;
}

const MORE = {
  land: ([fall]) => ({ fall }), slide: ([boost]) => ({ boost }), lurch: ([turn]) => ({ turn }), superglide: ([gap]) => ({ gap }),
  'wall kick': ([ticks, gain]) => ({ ticks, gain }), 'wall jump': ([ticks, gain]) => ({ ticks, gain }),
  'wall bounce': ([rise, height]) => ({ rise, height }), 'mini-bounce': ([rise, height, kick]) => ({ rise, height, kick: kick === 1 }), 'wall push': ([rise, height]) => ({ rise, height }),
  'wall end': (v, reason) => ({ reason }), 'climb end': (v, reason) => ({ reason }), 'grapple end': (v, reason) => ({ reason }),
  'superglide miss': ([ticks], why) => ({ why: why || `crouch ${ticks} ticks after jump` }),
};

/** Camera height above the feet. Ease toward it rather than snapping. */
export const eyeHeight = (s) => (s.ducked ? 38 : 60);
export const forwardVec = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
export const rightVec = (yaw) => [Math.cos(yaw), 0, -Math.sin(yaw)];
export const emptyInput = () => ({
  yaw: 0, pitch: 0, forward: 0, side: 0,   // move axes, -1..1
  jumpPressed: false, crouch: false, sprint: false, grapplePressed: false,
  lurch: false,                            // a movement KEY went down this tick (sticks never lurch)
});
export const stateName = (s) => s.mantle ? 'mantle' : s.climb ? 'climb' : s.grapple?.attachTick != null ? 'grapple' : s.wall ? 'wall run'
  : s.sliding && s.grounded ? 'slide' : !s.grounded ? 'air' : s.ducked ? 'crouch' : 'ground';

/** Change pos, vel, grounded, ducked, sliding or airJumps as you like between steps. The rest is for reading. */
export function createPlayer(pos = [0, 0, 0]) {
  const made = rust.lm_player_new(...pos);
  const s = Object.defineProperty({ pos: [...pos], vel: [0, 0, 0], grounded: false, ducked: false, sliding: false, airJumps: 0, tick: 0, stepOffset: 0, wallTurn: 0, slideReadyTick: 0, grappleReadyTick: 0, climbBase: pos[1], jumpTick: -1e6, wallCoyoteUntil: -1, wall: null, lastWall: null, climb: null, mantle: null, grapple: null, events: [] }, RUST, { value: made });
  players.register(s, made);
  return s;
}

/** Advance by 1/60 s. */
export function step(s, input, P, world) {
  const p = rules(P), w = stage(world), player = give(s);
  io[10] = input.yaw; io[11] = input.pitch; io[12] = input.forward; io[13] = input.side;
  const count = rust.lm_step(player, p, w, (input.jumpPressed ? 1 : 0) | (input.crouch ? 2 : 0) | (input.sprint ? 4 : 0) | (input.grapplePressed ? 8 : 0) | (input.lurch ? 16 : 0));
  take(s);
  s.events = [];
  for (let i = 0, e = 48; i < count; i++, e += 9) {
    const type = word(io[e], io[e + 1]);
    s.events.push({ type, tick: io[e + 8], speed: io[e + 2], ...MORE[type]?.(three(e + 3), word(io[e + 6], io[e + 7])) });
  }
  return s;
}

function change(s, what, v) {
  const player = give(s);
  if (v) { io[10] = v[0]; io[11] = v[1]; io[12] = v[2]; }
  rust.lm_do(player, what);
  take(s);
}
/** Set the velocity from outside: launch pads, knockback, explosions. Lets go of a wall or ledge. Over 140 up leaves the ground. */
export const launch = (s, vel) => change(s, 0, vel);
/** Give back a double jump and the lift at the start of a wall run, as landing does. Good for launch pads. */
export const restoreAir = (s) => change(s, 1);
/** If the player is crouched on the ground, get a slide going again without a boost. Good for boost strips. */
export const keepSliding = (s) => change(s, 2);
/** Put the player somewhere else, keeping their speed. A small move (a lift, a push) carries on with what they were doing; a big one lets go of everything. */
export const moveTo = (s, pos) => change(s, 3, pos);

/** The runnable wall (or any wall) you are about to touch, or null. Lets the camera lean in early. */
export function predictWall(s, P, world, seconds = 0.25, any = false) {
  const p = rules(P), w = stage(world);
  return rust.lm_predict_wall(give(s), p, w, seconds, any ? 1 : 0) && open() ? { normal: three(0), closeness: io[3] } : null;
}
/** Where a grapple fired now would land, or null. Good for a crosshair. */
export function aimGrapple(s, yaw, pitch, P, world) {
  const p = rules(P), w = stage(world);
  return rust.lm_aim_grapple(give(s), p, w, yaw, pitch) && open() ? three(0) : null;
}
/** What a jump off a climb would do from here: 'green' is a wall bounce. */
export const climbZone = (s, P) => ['mini', 'green', 'neutral'][rust.lm_climb_zone(give(s), rules(P))];

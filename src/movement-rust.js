// The same functions as movement.js, done by the Rust version in movement.wasm. A trial: add ?rust to the page's address.
// `npm run wasm` builds the file, and `npm run test:rust` runs our tests on it. rust/web/src/lib.rs is the other half.
const file = new URL('./movement.wasm', import.meta.url);
const bytes = file.protocol === 'file:' ? await (await import('node:fs/promises')).readFile(file) : await (await fetch(file)).arrayBuffer();
const rust = (await WebAssembly.instantiate(bytes)).instance.exports;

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
const players = new FinalizationRegistry((p) => rust.lm_player_free(p)), worlds = new FinalizationRegistry((w) => rust.lm_world_free(w));
const stages = new WeakMap();
function stage(world) {
  let found = stages.get(world);
  if (found === undefined) {
    const all = world.brushes.flatMap((b) => [b.light ? 1 : 0, b.faces.length, ...b.faces.flatMap((f) => [...f.n, f.pts.length, ...f.pts.flat()])]);
    const room = rust.lm_numbers(all.length);
    new Float64Array(rust.memory.buffer, room, all.length).set(all);
    stages.set(world, found = rust.lm_world_new(room, all.length));
    worlds.register(world, found);
  }
  return found;
}
const params = rust.lm_params_new(), sent = new Float64Array(NAMES.length).fill(NaN);
function rules(P) {
  for (let i = 0; i < NAMES.length; i++) {
    const v = P[NAMES[i]];
    if (v !== sent[i] && v !== undefined) rust.lm_params_set(params, i, sent[i] = v);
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
  s.tick = io[10]; s.stepOffset = io[11]; s.wallTurn = io[12]; s.slideReadyTick = io[13]; s.climbBase = io[14]; s.jumpTick = io[15]; s.wallCoyoteUntil = io[46];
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

export const eyeHeight = (s) => (s.ducked ? 38 : 60);
export const forwardVec = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
export const rightVec = (yaw) => [Math.cos(yaw), 0, -Math.sin(yaw)];
export const emptyInput = () => ({ yaw: 0, pitch: 0, forward: 0, side: 0, jumpPressed: false, crouch: false, sprint: false, grapplePressed: false, lurch: false });
export const stateName = (s) => s.mantle ? 'mantle' : s.climb ? 'climb' : s.grapple?.attachTick != null ? 'grapple' : s.wall ? 'wall run'
  : s.sliding && s.grounded ? 'slide' : !s.grounded ? 'air' : s.ducked ? 'crouch' : 'ground';

export function createPlayer(pos = [0, 0, 0]) {
  const made = rust.lm_player_new(...pos);
  const s = Object.defineProperty({ pos: [...pos], vel: [0, 0, 0], grounded: false, ducked: false, sliding: false, airJumps: 0, tick: 0, stepOffset: 0, wallTurn: 0, slideReadyTick: 0, climbBase: pos[1], jumpTick: -1e6, wallCoyoteUntil: -1, wall: null, lastWall: null, climb: null, mantle: null, grapple: null, events: [] }, RUST, { value: made });
  players.register(s, made);
  return s;
}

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
export const launch = (s, vel) => change(s, 0, vel);
export const restoreAir = (s) => change(s, 1);
export const keepSliding = (s) => change(s, 2);
export const moveTo = (s, pos) => change(s, 3, pos);

export function predictWall(s, P, world, seconds = 0.25, any = false) {
  const p = rules(P), w = stage(world);
  return rust.lm_predict_wall(give(s), p, w, seconds, any ? 1 : 0) && open() ? { normal: three(0), closeness: io[3] } : null;
}
export function aimGrapple(s, yaw, pitch, P, world) {
  const p = rules(P), w = stage(world);
  return rust.lm_aim_grapple(give(s), p, w, yaw, pitch) && open() ? three(0) : null;
}
export const climbZone = (s, P) => ['mini', 'green', 'neutral'][rust.lm_climb_zone(give(s), rules(P))];

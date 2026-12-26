// Best laps, kept in this browser only. No DOM: hand it something with getItem and setItem.
import { TICK } from './params.js';

export const MEDALS = Object.freeze([['Gold', 70], ['Silver', 80], ['Bronze', 100]]); // seconds, for course version 4
export const KEEP = 10;    // laps on the board
const EVERY = 3;           // ticks between the ghost's saved positions

export const medal = (time) => MEDALS.find(([, limit]) => time <= limit)?.[0] ?? null;
/** The next medal to go for, or null once you have gold. */
export const nextMedal = (best) => [...MEDALS].reverse().find(([, limit]) => best === null || best > limit) ?? null;

const number = (v) => typeof v === 'number' && Number.isFinite(v);
const goodLap = (l) => l && number(l.time) && l.time > 0 && number(l.falls) && number(l.when) && Array.isArray(l.splits) && l.splits.every(number);
const list = (v, size) => Array.isArray(v) && v.length === size && v.every(number);
const goodGhost = (g) => g && number(g.first) && Array.isArray(g.at) && g.at.length >= 6 && g.at.length % 3 === 0 && g.at.every(number)
  && (g.look === undefined || list(g.look, g.at.length / 3 * 2)) && (g.hooks === undefined || (Array.isArray(g.hooks) && g.hooks.every((h) => list(h, 5))));

/** The board for one version of the course. Storage that is blocked, full or damaged just means nothing is kept. */
export function openRecords(storage, version, sections) {
  const key = `legendary-movement/course-${version}`;
  const read = () => {
    const found = { laps: [], ghost: null };
    try {
      const saved = JSON.parse(storage.getItem(key) ?? 'null');
      if (Array.isArray(saved?.laps)) found.laps = saved.laps.filter((l) => goodLap(l) && l.splits.length === sections).sort((a, b) => a.time - b.time).slice(0, KEEP);
      if (found.laps.length && goodGhost(saved.ghost)) found.ghost = saved.ghost;
    } catch { /* an empty board */ }
    return found;
  };
  const board = read(), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** Another tab may have saved laps since we last looked. */
  const catchUp = () => {
    const other = read(), best = board.laps[0];
    board.laps = [...board.laps, ...other.laps.filter((l) => !board.laps.some((m) => same(l, m)))].sort((a, b) => a.time - b.time).slice(0, KEEP);
    if (board.laps[0] !== best) board.ghost = other.ghost; // theirs is the best lap now
  };
  return {
    get laps() { return board.laps; },
    get best() { return board.laps[0] ?? null; },
    get ghost() { return board.ghost; },
    /** Add a lap. Returns its place, from 1, or null if it didn't make the board. */
    add(lap, ghost) {
      catchUp();
      board.laps.push(lap); board.laps.sort((a, b) => a.time - b.time); // a tie keeps the older lap ahead
      const place = board.laps.indexOf(lap) + 1;
      board.laps.length = Math.min(KEEP, board.laps.length);
      if (place === 1) board.ghost = ghost;
      try { storage.setItem(key, JSON.stringify(board)); } catch { /* still counts until you leave */ }
      return place <= KEEP ? place : null;
    },
  };
}

/** What someone is doing, as saved on a tape. */
export const DOING = Object.freeze({ run: 0, air: 1, slide: 2, wallLeft: 3, wallRight: 4, climb: 5, rope: 6 });

/** What this player is doing now, looking this way. */
export function doing(s, yaw) {
  if (s.mantle || s.climb) return DOING.climb;
  if (s.grapple?.attachTick != null) return DOING.rope;
  if (s.wall) return Math.cos(yaw) * s.wall.normal[0] - Math.sin(yaw) * s.wall.normal[2] > 0 ? DOING.wallLeft : DOING.wallRight;
  return !s.grounded ? DOING.air : s.sliding ? DOING.slide : DOING.run;
}

/** Records a lap, to race against later: where you were, which way you looked, what you were doing, and what your rope held. */
export function createTape() {
  let ticks = 0, tape = null;
  return {
    /** Call every tick, with the lap's clock. restart: true on the tick a lap begins. how: { yaw, doing, hook }. */
    record(time, pos, restart = false, { yaw = 0, doing: what = DOING.run, hook = null } = {}) {
      if (restart) { tape = { first: time, at: [], look: [], hooks: [] }; ticks = 0; }
      if (!tape || ticks++ % EVERY) return;
      tape.at.push(...pos.map((v) => Math.round(v * 10) / 10 || 0)); // || 0: never -0, which storage would change
      tape.look.push(Math.round(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 100) / 100 || 0, what);
      const on = tape.hooks.at(-1), here = what === DOING.rope && hook ? hook.map(Math.round) : null, i = tape.look.length / 2 - 1;
      if (here && on && on[1] === i - 1 && here.every((v, k) => v === on[k + 2])) on[1] = i; // still the same one: [from, to, x, y, z]
      else if (here) tape.hooks.push([i, i, ...here]);
    },
    get lap() { return tape; },
  };
}

const run = new WeakMap(); // how far each ghost has gone by each saved position, so its legs keep pace
function strides(ghost) {
  if (!run.has(ghost)) {
    let far = 0;
    run.set(ghost, Array.from({ length: ghost.at.length / 3 }, (_, i) => {
      if (i) { const d = Math.hypot(...[0, 1, 2].map((k) => ghost.at[i * 3 + k] - ghost.at[i * 3 - 3 + k])); if (d < 200) far += d; }
      return far;
    }));
  }
  return run.get(ghost);
}

/**
 * Where a ghost was at a time in its lap, or null once it has finished. pos, yaw. doing: [[what, share], ...], blended over
 * a few moments so it moves from one pose to the next. stride: turns of its legs, in radians. hook: what its rope holds, or
 * null. trail: where it was before that, latest first.
 */
export function ghostAt(ghost, time) {
  const k = Math.max(0, (time - ghost.first) / (EVERY * TICK)), i = Math.floor(k), n = ghost.at.length / 3, f = k - i;
  if (i + 1 >= n) return null;
  const at = (j) => ghost.at.slice(j * 3, j * 3 + 3), a = at(i), b = at(i + 1), look = ghost.look;
  const jump = Math.hypot(...a.map((v, j) => b[j] - v)) > 200; // it fell, and was put back
  let yaw = Math.atan2(a[0] - b[0], a[2] - b[2]);
  if (look) { const from = look[i * 2], turn = look[i * 2 + 2] - from; yaw = from + (jump ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)) * f); }
  const shares = new Map();
  let all = 0;
  for (let j = i - 1; j <= i + 2; j++) {
    const share = Math.max(0, 2 - Math.abs(j - k)), what = look?.[Math.max(0, Math.min(n - 1, j)) * 2 + 1] ?? DOING.run;
    shares.set(what, (shares.get(what) ?? 0) + share); all += share;
  }
  const far = strides(ghost), hook = ghost.hooks?.find(([from, to]) => i >= from && i <= to);
  return {
    pos: jump ? a : a.map((v, j) => v + (b[j] - v) * f), yaw, doing: [...shares].map(([what, share]) => [what, share / all]),
    stride: (far[i] + (jump ? 0 : (far[i + 1] - far[i]) * f)) / 95 * Math.PI, hook: hook ? hook.slice(2) : null,
    trail: Array.from({ length: Math.min(i + 1, 14) }, (_, j) => at(i - j)),
  };
}

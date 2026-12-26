// Best laps, kept in this browser only. No DOM: hand it something with getItem and setItem.
import { TICK } from './params.js';

export const MEDALS = Object.freeze([['Gold', 67], ['Silver', 77], ['Bronze', 97]]); // seconds, for course version 3
export const KEEP = 10;    // laps on the board
const EVERY = 3;           // ticks between the ghost's saved positions

export const medal = (time) => MEDALS.find(([, limit]) => time <= limit)?.[0] ?? null;
/** The next medal to go for, or null once you have gold. */
export const nextMedal = (best) => [...MEDALS].reverse().find(([, limit]) => best === null || best > limit) ?? null;

const number = (v) => typeof v === 'number' && Number.isFinite(v);
const goodLap = (l) => l && number(l.time) && l.time > 0 && number(l.falls) && number(l.when) && Array.isArray(l.splits) && l.splits.every(number);
const goodGhost = (g) => g && number(g.first) && Array.isArray(g.at) && g.at.length >= 6 && g.at.length % 3 === 0 && g.at.every(number);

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

/** Records where you are during a lap, to race against later. */
export function createTape() {
  let ticks = 0, tape = null;
  return {
    /** Call every tick, with the lap's clock. restart: true on the tick a lap begins. */
    record(time, pos, restart = false) {
      if (restart) { tape = { first: time, at: [] }; ticks = 0; }
      if (tape && ticks++ % EVERY === 0) tape.at.push(...pos.map((v) => Math.round(v * 10) / 10));
    },
    get lap() { return tape; },
  };
}

/** Where a ghost was at a time in its lap: { pos, yaw }, or null once it has finished. */
export function ghostAt(ghost, time) {
  const k = Math.max(0, (time - ghost.first) / (EVERY * TICK)), i = Math.floor(k), n = ghost.at.length / 3;
  if (i + 1 >= n) return null;
  const a = ghost.at.slice(i * 3, i * 3 + 3), b = ghost.at.slice(i * 3 + 3, i * 3 + 6), f = k - i;
  const jump = Math.hypot(...a.map((v, j) => b[j] - v)) > 200; // it fell, and was put back
  return { pos: jump ? a : a.map((v, j) => v + (b[j] - v) * f), yaw: Math.atan2(a[0] - b[0], a[2] - b[2]) };
}

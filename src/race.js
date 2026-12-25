// Race rules for a course: sections in order, laps, falls. No clock and no DOM; call it once per tick.
import { TICK } from './params.js';
import { forwardVec } from './movement.js';

/** section: the one you are in, or -1 before the start line. time: seconds since you crossed the line. */
export const createRace = (course) => ({ course, section: -1, time: 0, lap: 0, falls: 0, splits: [] });

/** How far through the move a gate was crossed, 0 to 1, or null. Only crossing it forwards counts. */
export function crossing({ at, yaw, half }, from, to) {
  const f = forwardVec(yaw), side = [-f[2], 0, f[0]];
  const along = (p) => (p[0] - at[0]) * f[0] + (p[2] - at[2]) * f[2];
  const a = along(from), b = along(to);
  if (a >= 0 || b < 0) return null;
  const k = a / (a - b), hit = from.map((v, i) => v + (to[i] - v) * k);
  return Math.abs((hit[0] - at[0]) * side[0] + (hit[2] - at[2]) * side[2]) <= half ? k : null;
}

/**
 * Advance the race after the player has moved from `from`. Returns what happened:
 * { type: 'start' | 'section' | 'lap' | 'fall', ... }. On 'fall', put the player at `spawn`; the clock keeps running.
 */
export function updateRace(race, from, player) {
  const { sections, start } = race.course, events = [];
  if (race.section >= 0) race.time += TICK;
  const next = (race.section + 1) % sections.length, k = crossing(sections[next], from, player.pos);
  if (k !== null) {
    const left = (1 - k) * TICK; // the part of this tick spent past the line
    if (race.section >= 0) race.splits.push(race.time - left - race.splits.reduce((a, b) => a + b, 0));
    if (next === 0) {
      if (race.section >= 0) {
        race.lap++;
        events.push({ type: 'lap', lap: race.lap, time: race.time - left, splits: race.splits, falls: race.falls });
      } else events.push({ type: 'start' });
      race.time = left; race.splits = []; race.falls = 0;
    } else events.push({ type: 'section', section: next, time: race.time - left });
    race.section = next;
  }
  const now = sections[race.section];
  if (player.pos[1] < (now ?? sections[0]).fallY) {
    race.falls++;
    events.push({ type: 'fall', section: race.section, spawn: now ? { pos: now.spawn, yaw: now.yaw } : start });
  }
  return events;
}


// Race rules for a course: sections in order, laps, falls. No clock and no DOM; call it once per tick.
import { TICK } from './params.js';
import { forwardVec } from './movement.js';

/**
 * Strips, launch pads and rings. at: the middle. yaw: which way it sends you. All of them only ever add speed.
 *   boost:  on the floor, half: [across, along]. Pushes you up to `speed` while you're on it. Slide over it to keep it
 *   launch: on the floor, half. Throws you up at `up`, going forward at `speed` at least
 *   ring:   in the air, radius. Fly through from behind: the same as a launch
 */
export function ridePads(race, from, s) {
  const events = [], pads = race.course.pads ?? [];
  let on = null;
  for (const pad of pads) {
    const f = forwardVec(pad.yaw), d = s.pos.map((v, i) => v - pad.at[i]);
    const ahead = d[0] * f[0] + d[2] * f[2], across = d[2] * f[0] - d[0] * f[2], going = s.vel[0] * f[0] + s.vel[2] * f[2];
    const send = (speed) => { const add = Math.max(0, speed - going); s.vel[0] += f[0] * add; s.vel[2] += f[2] * add; };
    if (pad.type === 'ring') {
      const was = (from[0] - pad.at[0]) * f[0] + (from[2] - pad.at[2]) * f[2];
      if (!(was < 0 && ahead >= 0) || Math.hypot(across, d[1] + 36) > pad.radius) continue;
    } else {
      if (!s.grounded || Math.abs(across) > pad.half[0] || Math.abs(ahead) > pad.half[1] || Math.abs(d[1]) > 40) continue;
      on = pad;
      if (pad.type === 'boost') {
        send(Math.min(pad.speed, going + 4500 * TICK));
        if (s.ducked) s.sliding = true; // a strip always gets a slide going again
        if (race.on !== pad) events.push({ type: 'boost' });
        continue;
      }
    }
    send(pad.speed);
    s.vel[1] = Math.max(s.vel[1], pad.up);
    Object.assign(s, { grounded: false, sliding: false, jumpBuffer: 0, airJumps: Math.max(1, s.airJumps), wallLift: true, coyoteUntil: -1, launch: 0 });
    events.push({ type: pad.type });
  }
  race.on = on;
  return events;
}

/** section: the one you are in, or -1 before the start line. time: seconds since you crossed the line. */
export const createRace = (course) => ({ course, section: -1, time: 0, lap: 0, falls: 0, splits: [] });

/** How far through the move a gate was crossed, 0 to 1, or null. Only crossing it forwards, and not from underneath, counts. */
export function crossing({ at, yaw, half }, from, to) {
  const f = forwardVec(yaw), side = [-f[2], 0, f[0]];
  const along = (p) => (p[0] - at[0]) * f[0] + (p[2] - at[2]) * f[2];
  const a = along(from), b = along(to);
  if (a >= 0 || b < 0) return null;
  const k = a / (a - b), hit = from.map((v, i) => v + (to[i] - v) * k);
  if (hit[1] < at[1] - 60) return null; // fell past it
  return Math.abs((hit[0] - at[0]) * side[0] + (hit[2] - at[2]) * side[2]) <= half ? k : null;
}

/**
 * Advance the race after the player has moved from `from`. Returns what happened:
 * { type: 'start' | 'section' | 'lap' | 'fall' | 'boost' | 'launch' | 'ring', ... }. On 'fall', put the player at `spawn`; the clock keeps running.
 */
export function updateRace(race, from, player) {
  const { sections, start } = race.course, events = player.vel ? ridePads(race, from, player) : [];
  race.began = false; // true on the tick a lap begins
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
      race.time = left; race.splits = []; race.began = true; race.falls = 0;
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


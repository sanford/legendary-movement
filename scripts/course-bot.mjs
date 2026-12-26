// Scripted players for the speed course, used by the tests and for tuning.
import { COURSE_RULES, PART, route } from '../src/course.js';
import { createPlayer, emptyInput, step } from '../src/movement.js';
import { applyPreset } from '../src/params.js';
import { createRace, updateRace } from '../src/race.js';
import { len2 } from '../src/world.js';

/** The careful line: no slidehops, every wall, the long way at the fork. `without` switches moves off. */
export function safeBot(world, { without = [], boost = false } = {}) {
  const can = (m) => !without.includes(m);
  let air = 0, pull = 0, again = 22; // again: ticks in the air before a double jump over the rooftops
  return (s, race) => {
    const [x, y, z] = s.pos, r = route(s.pos), onB = r.part === PART.b;
    const i = { ...emptyInput(), forward: 1 };
    air = s.grounded || s.wall ? 0 : air + 1;
    if (s.grounded) again = 22;
    if (s.mantle) again = 36;
    pull = s.mantle ? pull + 1 : 0;
    if (s.mantle) { i.yaw = r.yaw; i.jumpPressed = boost && pull === 16 && [PART.b, PART.d, PART.e].includes(r.part); return i; }
    let want = 0; // offset to aim for, to the left
    const near = (edge) => { const d = onB ? edge - z : z - edge; return d > -4 && d < 24; }; // about to run out of floor

    if (s.grapple) {
      i.yaw = r.yaw; i.pitch = 0.2;
      return i;
    }
    const hook = (target) => {
      i.yaw = Math.atan2(x - target[0], z - target[2]); i.pitch = Math.atan2(target[1] - y - 60, Math.hypot(target[0] - x, target[2] - z));
      i.grapplePressed = air > 8;
      return i;
    };
    // The walls after the first bend: which side each is on, and where to jump off it
    const weave = { [PART.sLeft]: [[80, -200, 76]], [PART.sRight]: [[90, 200, 999]], [PART.sky]: [[52, 200, 42], [116, 200, 106], [180, 200, 999]] }[r.part];
    if (weave) {
      const [, side, off] = weave.find(([end]) => r.deg < end) ?? weave.at(-1);
      if (s.wall) { i.yaw = r.yaw; i.jumpPressed = can('wall kick') && r.deg > off; return i; }
      want = can('wall run') ? side : 0;
    } else if (r.part === PART.d) {
      i.jumpPressed = s.grounded && [4740, 5040, 5540, 6040].some(near) || s.grounded && z > 6606;
      if (z > 4700 && z < 6300 && air === again && s.airJumps) i.jumpPressed = true;
      if (z > 6590) want = 200;
    } else if (r.part === PART.e) {
      i.jumpPressed = s.grounded && ((z < 4524 && z > 4490) || [6380, 6150, 5530, 5300].some(near)) || (!s.grounded && z > 4900 && z < 6400 && air === again && !!s.airJumps && !(boost && again === 36));
      const [, one, two] = world.course.targets;
      if (!s.grounded && can('grapple') && z < 4500 && z > 3000) { if (z > one[2] + 60) return hook(one); if (z > two[2] + 60) return hook(two); }
    } else if (r.part === PART.lugeLeft || r.part === PART.lugeRight) {
      i.crouch = can('crouch');
    } else if (r.part === PART.bend) {
      if (s.wall) { i.yaw = r.yaw; i.jumpPressed = r.deg > 55 && r.deg < 90; return i; } // hop down to the island; run off the end of the bend
      want = !s.grounded && can('wall run') && (r.deg < 50 || r.deg > 108) ? 200 : 0;
      i.jumpPressed = s.grounded && r.deg > 106.5 && r.deg < 112;
    } else if (!onB) {
      i.crouch = can('crouch') && [-1650, -2100, -2550].some((g) => z < g + 130 && z > g - 50);
      i.jumpPressed = s.grounded && [-1000, -2850, -3350, -3900].some(near);
      if (z < -3870) want = 200;
    } else if (z > -3500 && z < -2100) { // corridor
      const wall = z < -2930 ? 0 : z < -2500 ? 1 : 2, end = [-2930, -2500, -2150][wall];
      want = [200, -200, 200][wall];
      if (s.wall) {
        i.yaw = r.yaw;
        i.jumpPressed = can('wall kick') && z > end - 30;
        return i;
      }
      if (z > -2180) want = 0;
    } else {
      i.jumpPressed = s.grounded && [-3500, -750, 1100, ...(can('grapple') ? [] : [-500, -190])].some(near);
      if (z > -2100 && z < -1150) want = 330;
      if (z < -3400 && z > -3560) want = 60;
      if (!can('grapple') && z > -1150 && z < -150) want = z < -500 ? 400 : 310; // the slow way: hop the blocks
      if (!s.grounded && z > -750 && z < -300 && can('grapple')) {
        return hook(world.course.targets[0]);
      }
      if (z > 1070) want = -200;
    }
    i.yaw = r.yaw + Math.atan((want - r.left) / 160);
    // Save the double jump until it's clear that nothing is underneath. Off a bend's first wall, the island is just ahead.
    const dropping = (r.part === PART.bend && r.deg > 50 && r.deg < 100) || (r.part === PART.d && z > 2400 && z < 6300) || (r.part === PART.e && z > 4900);
    if (!s.grounded && !dropping && air > 5 && s.vel[1] < -150 && s.airJumps && (can('wall kick') || s.tick > s.wallCoyoteUntil)) {
      const ahead = [x + s.vel[0] * 0.25, y + 40, z + s.vel[2] * 0.25];
      i.jumpPressed = world.trace(ahead, [ahead[0], y - 420, ahead[2]]).fraction === 1;
    }
    return i;
  };
}

/** Play the course. Stops after `laps`, after `seconds`, or at the first fall if `stopOnFall`. */
export function playCourse(world, bot, { laps = 1, seconds = 90, preset, rules, stopOnFall = false, from, onTick } = {}) {
  const P = { ...(preset ? applyPreset(preset) : COURSE_RULES), ...rules }, race = createRace(world.course), events = [];
  let s = createPlayer((from ?? world.course.start).pos);
  if (from) race.section = from.section;
  for (let t = 0; t < seconds * 60; t++) {
    const prev = [...s.pos];
    step(s, bot(s, race), P, world);
    onTick?.(s, race);
    for (const e of updateRace(race, prev, s)) {
      events.push({ ...e, tick: t, at: s.pos.map(Math.round), speed: Math.round(len2(s.vel)) });
      if (e.type === 'fall') { if (stopOnFall) return { events, race, s }; s = createPlayer(e.spawn.pos); }
    }
    if (race.lap >= laps) break;
  }
  return { events, race, s };
}

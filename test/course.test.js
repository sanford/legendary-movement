import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_RULES, buildCourse, route } from '../src/course.js';
import { createRace, updateRace } from '../src/race.js';
import { createPlayer, emptyInput, forwardVec, step } from '../src/movement.js';
import { len2 } from '../src/world.js';
import { playCourse, safeBot } from '../scripts/course-bot.mjs';

const world = buildCourse(), { sections, start } = world.course;

test('the careful line finishes three laps in a row, 35 to 55 seconds each', () => {
  const { events, race } = playCourse(world, safeBot(world), { laps: 3, seconds: 200, stopOnFall: true });
  assert.equal(race.lap, 3, `last event ${JSON.stringify(events.at(-1))}`);
  for (const l of events.filter((e) => e.type === 'lap')) {
    assert.ok(l.time > 35 && l.time < 55, `lap took ${l.time}`);
    assert.equal(l.splits.length, sections.length);
    assert.ok(Math.abs(l.splits.reduce((a, b) => a + b, 0) - l.time) < 1e-9);
  }
});

for (const [move, section] of [['crouch', 1], ['wall run', 2], ['wall kick', 3]])
  test(`section ${section + 1} needs the ${move}`, () => {
    const { race, events } = playCourse(world, safeBot(world, { without: [move] }), { seconds: 90 });
    assert.equal(race.section, section, `reached ${race.section}: ${JSON.stringify(events.slice(-2))}`);
  });

/** Carry a player through the gates in the given order, by position alone. */
function visit(order) {
  const race = createRace(world.course), laps = [];
  for (const i of order) {
    const { at, yaw } = sections[i], f = forwardVec(yaw);
    const side = (d) => at.map((v, k) => v + f[k] * d);
    laps.push(...updateRace(race, side(-5), { pos: side(5) }).filter((e) => e.type === 'lap'));
  }
  return laps.length;
}

test('a lap counts only with every section, in order', () => {
  const all = sections.map((_, i) => i);
  assert.equal(visit([...all, 0]), 1);
  for (const skip of all.slice(1)) assert.equal(visit([...all.filter((i) => i !== skip), 0]), 0, `skipped ${skip}`);
  assert.equal(visit([0, 0, 0]), 0);
  assert.equal(visit([...all].reverse().concat(0)), 0);
});

test('going backwards over a line, or past its end, does not count', () => {
  const race = createRace(world.course), { at } = sections[0];
  assert.deepEqual(updateRace(race, [0, 0, at[2] - 5], { pos: [0, 0, at[2] + 5] }), []);
  assert.deepEqual(updateRace(race, [500, 0, at[2] + 5], { pos: [500, 0, at[2] - 5] }), []);
  assert.equal(race.section, -1);
});

test('falling returns you to the section you were in, with the clock running', () => {
  for (const [i, s] of sections.entries()) {
    const race = Object.assign(createRace(world.course), { section: i, time: 10 });
    const [fall] = updateRace(race, s.spawn, { pos: [s.spawn[0], s.fallY - 1, s.spawn[2]] });
    assert.equal(fall.type, 'fall');
    assert.deepEqual(fall.spawn.pos, s.spawn);
    assert.ok(race.time > 10 && race.section === i && race.falls === 1);
  }
});

test('every spawn point stands on solid ground, just past its own line', () => {
  for (const [i, s] of sections.entries()) {
    const down = world.trace(s.spawn, [s.spawn[0], s.spawn[1] - 4, s.spawn[2]], [-16, 0, -16], [16, 72, 16]);
    assert.ok(down.normal?.[1] === 1 && !down.startSolid, s.name);
    const f = forwardVec(s.yaw), past = (s.spawn[2] - s.at[2]) * f[2];
    assert.ok(i === 0 || (past > 0 && past < 60), `${s.name} spawns ${past} past its line`);
  }
  assert.equal(world.trace(start.pos, start.pos, [-16, 0, -16], [16, 72, 16]).startSolid, false);
});

test('holding only W carries you round both bends at full speed, with the view following or not', () => {
  const P = COURSE_RULES;
  // where you are just after jumping at the first wall of each bend, and which way you look
  for (const [pos, vel, look] of [[[-60, -330, -3930], [-150, 250, -260], 0], [[1660, 10, 1130], [150, 250, 260], -Math.PI]])
    for (const follow of [0, 1]) for (const off of [-0.2, 0, 0.17]) {
      const s = createPlayer(pos); s.vel = vel;
      let yaw = look + off, best = 0, ran = 0;
      for (let i = 0; i < 140; i++) {
        step(s, { ...emptyInput(), forward: 1, yaw }, P, world);
        yaw += s.wallTurn * follow;
        if (s.wall) { ran++; best = Math.max(best, len2(s.vel)); if (ran > 45) assert.ok(len2(s.vel) > 380, `slowed to ${len2(s.vel).toFixed(0)} after ${ran} ticks, view off by ${off}, follow ${follow}`); }
      }
      assert.ok(ran > 90 && best > 400, `ran ${ran} ticks, best ${best.toFixed(0)}, off ${off}, follow ${follow}`);
    }
});

test('holding only W off the end of each bend\'s first wall drops you on the island', () => {
  const P = COURSE_RULES;
  for (const [pos, vel, look] of [[[-60, -330, -3930], [-150, 250, -260], 0], [[1660, 10, 1130], [150, 250, 260], -Math.PI]]) {
    const s = createPlayer(pos); s.vel = vel;
    let yaw = look;
    for (let i = 0; i < 300 && !s.grounded; i++) { step(s, { ...emptyInput(), forward: 1, yaw }, P, world); yaw += s.wallTurn; }
    assert.ok(s.grounded && route(s.pos).deg > 79 && route(s.pos).deg < 109, `ended at ${s.pos.map(Math.round)}`);
  }
});

test('the big gap: hooking the beam and holding on gets you across, jumping alone never does', () => {
  const P = COURSE_RULES, spawn = world.course.sections[5].spawn, [beam] = world.course.targets;
  const go = (speed, { fire, doubleJump, then = 1 }) => {
    const s = createPlayer(spawn); s.vel = [0, 0, speed];
    let air = 0, hooked = false;
    for (let i = 0; i < 600 && s.pos[1] > -580; i++) {
      const input = { ...emptyInput(), forward: 1, yaw: -Math.PI };
      if (air) air++; else if (s.pos[2] > -775) { input.jumpPressed = true; air = 1; }
      if (air === fire) { input.pitch = Math.atan2(beam[1] - s.pos[1] - 60, beam[2] - s.pos[2]); input.grapplePressed = true; }
      if (air === doubleJump) input.jumpPressed = true;
      hooked ||= !!s.grapple;
      if (hooked && !s.grapple) input.forward = then;
      step(s, input, P, world);
      if (s.grounded && s.pos[2] > -70) return true;
    }
    return false;
  };
  for (const speed of [260, 400]) {
    for (const fire of [3, 10, 20, 30, 40]) for (const then of [1, 0]) assert.ok(go(speed, { fire, then }), `hook ${fire} ticks after jumping at ${speed}, then ${then ? 'hold' : 'let go of'} forward`);
    for (let doubleJump = 5; doubleJump < 70; doubleJump += 5) assert.ok(!go(speed, { doubleJump }), `double jump at ${doubleJump} from ${speed}`);
  }
});

test('the big gap has a slow way round without the grapple, and the grapple beats it', () => {
  const time = (without) => {
    const { events } = playCourse(world, safeBot(world, { without }), { stopOnFall: true });
    const at = (n) => events.find((e) => e.type === 'section' && e.section === n)?.tick;
    assert.ok(events.some((e) => e.type === 'lap'), `no lap without ${without}: ${JSON.stringify(events.at(-1))}`);
    return (at(6) - at(5)) / 60;
  };
  const fast = time([]), slow = time(['grapple']);
  assert.ok(slow - fast >= 0.3, `grapple ${fast.toFixed(2)} s, blocks ${slow.toFixed(2)} s`);
  console.log(`# big gap: grapple ${fast.toFixed(2)} s, blocks ${slow.toFixed(2)} s`);
});

test('at every low gate, jumping in with crouch held keeps your speed and earns the slide boost', () => {
  const P = COURSE_RULES;
  for (const gate of [-1650, -2100, -2550]) for (let from = 360; from >= 150; from -= 30) for (const late of [3, 12]) {
    const s = createPlayer([0, -399, gate + from + 20]); s.vel = [0, 0, -260];
    let air = 0, boost = 0, slowest = 1e9;
    for (let i = 0; i < 160 && s.pos[2] > gate - 60; i++) {
      if (air) air++; else if (s.grounded && s.pos[2] < gate + from) air = 1;
      step(s, { ...emptyInput(), forward: 1, jumpPressed: air === 1, crouch: air > late }, P, world);
      for (const e of s.events) if (e.type === 'slide') boost = e.boost;
      slowest = Math.min(slowest, len2(s.vel));
    }
    assert.ok(s.pos[2] < gate - 55 && boost > 100 && slowest > 240, `gate ${gate}, from ${from}, crouch after ${late}: z ${s.pos[2].toFixed(0)}, boost ${boost}, slowest ${slowest.toFixed(0)}`);
  }
});

test('curved walls: jump left round the start, double jump right, and you run the back all the way to the island', () => {
  for (const speed of [260, 400]) for (const x of [-184, -230]) for (const jumpZ of [-3640, -3720, -3800, -3870]) for (const again of [15, 22, 30, 38]) {
    const s = createPlayer([x, -399, jumpZ + 40]); s.vel = [0, 0, -speed];
    let air = 0, ran = 0, yaw = 0, climbed = false;
    for (let i = 0; i < 400 && s.pos[1] > -700; i++) {
      if (air) air++; else if (s.pos[2] < jumpZ) air = 1;
      const input = { ...emptyInput(), forward: 1, yaw, side: !air || ran ? 0 : air < again ? -1 : 1, jumpPressed: air === 1 || air === again };
      step(s, input, COURSE_RULES, world);
      climbed ||= !!s.climb;
      if (s.wall) { ran++; yaw += s.wallTurn; } else if (ran) break;
    }
    const at = JSON.stringify({ speed, x, jumpZ, again });
    assert.ok(!climbed, `climbed the wall instead: ${at}`);
    assert.ok(ran > 100, `ran for ${ran} ticks: ${at}`);
  }
});

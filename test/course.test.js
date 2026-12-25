import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCourse } from '../src/course.js';
import { createRace, updateRace } from '../src/race.js';
import { forwardVec } from '../src/movement.js';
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

for (const [move, section] of [['crouch', 1], ['wall run', 2], ['wall kick', 3], ['grapple', 5]])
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

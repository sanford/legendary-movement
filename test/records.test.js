import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../src/params.js';
import { DOING, KEEP, MEDALS, createTape, doing, ghostAt, medal, nextMedal, openRecords } from '../src/records.js';
import { pads, panel, text } from '../src/neon.js';
import { ghostMesh } from '../src/ghost.js';
import { playCourse, safeBot } from '../scripts/course-bot.mjs';
import { buildCourse } from '../src/course.js';

const shelf = (data = {}) => ({ data, getItem: (k) => data[k] ?? null, setItem(k, v) { data[k] = v; } });
const lap = (time) => ({ time, splits: [time / 2, time / 2], falls: 0, when: 1 });
const tape = { first: 0, at: [0, 0, 0, 1, 1, 1] };

test('the board survives a reload, keeps the ten best in order, and the ghost is the best one', () => {
  const s = shelf(), r = openRecords(s, 2, 2);
  for (let i = 0; i < 14; i++) r.add(lap(60 + (i * 5) % 14), { first: 0, at: [i, 0, 0, i, 0, 0] });
  const again = openRecords(s, 2, 2);
  assert.deepEqual(again.laps.map((l) => l.time), Array.from({ length: KEEP }, (_, i) => 60 + i));
  assert.equal(again.ghost.at[0], 0);
  assert.equal(again.add(lap(99), tape), null);
  assert.equal(openRecords(s, 3, 2).best, null, 'a new layout starts a new board');
});

test('blocked, full or damaged storage never breaks anything', () => {
  const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('full'); } }, r = openRecords(blocked, 2, 2);
  assert.equal(r.add(lap(60), tape), 1);
  assert.equal(r.best.time, 60);
  for (const bad of ['{', '[]', '7', '{"laps":5}', '{"laps":[null,{"time":"x"},{"time":1,"splits":[1],"falls":0,"when":0}],"ghost":{"at":[1]}}'])
    assert.equal(openRecords(shelf({ 'legendary-movement/course-2': bad }), 2, 2).best, null, bad);
});

test('the ghost is within an inch of where you were, at every tick', () => {
  const where = (t) => [Math.sin(t) * 400, t * 5, -t * 420], t0 = 0.007, r = createTape();
  for (let i = 0; i <= 600; i++) r.record(t0 + i * TICK, where(i * TICK), i === 0);
  for (let i = 0; i <= 595; i++) {
    const g = ghostAt(r.lap, t0 + i * TICK), p = where(i * TICK);
    assert.ok(Math.hypot(...g.pos.map((v, k) => v - p[k])) < 1, `tick ${i}`);
  }
  assert.equal(ghostAt(r.lap, 60), null);
});

test('medals run from bronze to gold', () => {
  const [[, gold], [, silver], [, bronze]] = MEDALS;
  assert.ok(gold < silver && silver < bronze);
  assert.deepEqual([gold, silver, bronze, bronze + 1].map(medal), ['Gold', 'Silver', 'Bronze', null]);
  assert.deepEqual([null, bronze + 1, bronze, silver, gold].map((t) => nextMedal(t)?.[0]), ['Bronze', 'Bronze', 'Silver', 'Gold', undefined]);
});

test('signs are whole triangles of real numbers, and every section name has all its letters', () => {
  const { course } = buildCourse(), out = [];
  text(out, '0123456789.:-+/', [0, 0, 0], 1, 30, [1, 1, 1]);
  panel(out, { at: [0, 0, 0], yaw: 0, width: 400, height: 200, color: [1, 1, 1], rows: [{ text: 'Ready', size: 60, color: [1, 1, 1] }] });
  pads(out, course.pads, 3.7);
  assert.ok(out.length % 18 === 0 && out.every(Number.isFinite));
  const words = [...course.sections.map((s) => s.name), 'Best Last Ready Cross to start Beat yourself Gold Silver Bronze'].join('');
  for (const ch of new Set(words.replaceAll(' ', ''))) { const one = []; text(one, ch, [0, 0, 0], 0, 30, [1, 1, 1]); assert.ok(one.length, `no letter ${ch}`); }
});

test('laps from two open tabs are all kept, with the ghost of the best', () => {
  const s = shelf(), a = openRecords(s, 2, 2), b = openRecords(s, 2, 2), ghost = (x) => ({ first: 0, at: [x, 0, 0, x, 0, 0] });
  a.add(lap(58), ghost(1)); assert.equal(b.add(lap(75), ghost(2)), 2);
  let r = openRecords(s, 2, 2); assert.deepEqual(r.laps.map((l) => l.time), [58, 75]); assert.equal(r.ghost.at[0], 1);
  assert.equal(a.add(lap(50), ghost(3)), 1);
  r = openRecords(s, 2, 2); assert.deepEqual(r.laps.map((l) => l.time), [50, 58, 75]); assert.equal(r.ghost.at[0], 3);
});

test('a whole lap on tape: it knows every move, fits in 200 KB for two minutes, and comes back from storage the same', () => {
  const world = buildCourse(), tape = createTape(), bot = safeBot(world, { boost: true }), seen = new Set();
  let yaw = 0, was = null;
  const { events } = playCourse(world, (s, race) => { const i = bot(s, race); yaw = i.yaw; return i; }, {
    onTick(s, race) { if (race.section >= 0 && !race.lap) { tape.record(race.time, s.pos, was === null, { yaw, doing: doing(s, yaw), hook: s.grapple?.point }); was = race.time; seen.add(doing(s, yaw)); } },
  });
  const time = events.find((e) => e.type === 'lap').time, size = JSON.stringify(tape.lap).length;
  assert.deepEqual([...seen].sort(), Object.values(DOING), 'the lap uses every move');
  assert.ok(size / time * 120 < 200_000, `${(size / time * 120 / 1000).toFixed(0)} KB for two minutes`);
  const s = shelf();
  openRecords(s, 3, 2).add(lap(time), tape.lap);
  assert.deepEqual(openRecords(s, 3, 2).ghost, tape.lap);
  let roped = 0;
  for (let t = 1; t < time - 1; t += 0.05) {
    const g = ghostAt(tape.lap, t), out = [];
    ghostMesh(out, g, [g.pos[0], g.pos[1] + 60, g.pos[2] + 500]);
    assert.ok(out.length && out.length % 18 === 0 && out.every(Number.isFinite), `at ${t.toFixed(2)}`);
    assert.ok(Math.abs(g.doing.reduce((a, [, share]) => a + share, 0) - 1) < 1e-9);
    if (g.hook) roped++;
  }
  assert.ok(roped > 10, 'the rope is on tape');
});

test('the ghost fades out as you catch it, and keeps no trail when motion is reduced', () => {
  const ghost = { first: 0, at: [], look: [], hooks: [] };
  for (let i = 0; i < 40; i++) { ghost.at.push(0, 0, -20 * i); ghost.look.push(0, DOING.run); }
  const g = ghostAt(ghost, 1), mesh = (d, still) => { const out = []; ghostMesh(out, g, [0, 36, g.pos[2] + d], still); return out; };
  assert.equal(mesh(30).length, 0);
  assert.ok(mesh(400, true).length < mesh(400).length);
  const width = (out) => Math.max(...out.filter((_, i) => i % 6 === 0)) - Math.min(...out.filter((_, i) => i % 6 === 0));
  assert.ok(width(mesh(90, true)) < width(mesh(400, true)));
});

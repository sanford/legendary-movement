import test from 'node:test';
import assert from 'node:assert/strict';
import { GrappleAssist, pickTarget } from '../src/aim.js';
import { COURSE_RULES, PART, PATH, buildCourse } from '../src/course.js';
import { createPlayer, emptyInput, eyeHeight, step } from '../src/movement.js';
import { along } from '../src/path.js';

const world = buildCourse(), [, one, two] = world.course.targets;
const look = (s, at) => ({ yaw: Math.atan2(s.pos[0] - at[0], s.pos[2] - at[2]), pitch: Math.atan2(at[1] - s.pos[1] - eyeHeight(s), s.pos[2] - at[2]) });

test('with both twin hooks in view, you get the one you aim at', () => {
  const s = createPlayer([1200, 690, 4310]);
  for (const at of [one, two]) for (const off of [-0.04, 0, 0.04]) {
    const a = look(s, at), hit = pickTarget(s, [one, two], a.yaw + off, a.pitch, COURSE_RULES, world);
    assert.ok(hit && Math.abs(hit.pitch - a.pitch) < 0.02 && Math.abs(hit.yaw - a.yaw) < 0.02, `${at} off by ${off}`);
  }
  assert.equal(pickTarget(s, [one, two], Math.PI, 0, COURSE_RULES, world), null);
});

test('from the first swing you can catch the second hook with a single press, and skip the island', () => {
  for (const v of [260, 420]) for (const wait of [4, 10, 20, 30]) {
    const s = createPlayer([1200, 641, 5100]); s.vel = [0, 0, -v];
    let air = -1, free = -1, across = false, touched = false;
    const assist = new GrappleAssist();
    for (let i = 0; i < 600 && !across && s.pos[1] > 200; i++) {
      const input = { ...emptyInput(), forward: 1, ...(s.pos[2] > two[2] ? look(s, free < 0 ? one : two) : {}) };
      if (air < 0 && s.pos[2] < 4780) { input.jumpPressed = true; air = 0; } else if (air >= 0 && ++air === 10) input.grapplePressed = true;
      if (free < 0 && air > 30 && !s.grapple) free = 0; else if (free >= 0 && ++free === wait) input.grapplePressed = true;
      assist.apply(s, input, [one, two], COURSE_RULES, world);
      step(s, input, COURSE_RULES, world);
      if (air > 0 && s.grounded && s.pos[2] > 2960) touched = true;
      across = s.pos[2] < 2960 && s.pos[1] > 560;
    }
    assert.ok(across && !touched, `speed ${v}, pressed ${wait} ticks after letting go: ${s.pos.map(Math.round)}`);
  }
});

test('grappling up the back of a curved wall never leaves you tethered at the top', () => {
  const g = PATH.segs[PART.bend], at = (deg, left) => along(PATH, PART.bend, deg * Math.PI / 180 * g.r, left);
  for (const out of [60, 150, 260]) for (const up of [280, 300, 320]) {
    const [x, z, yaw] = at(20, 162 + out), [hx, hz] = at(34, 162), s = createPlayer([x, -320, z]);
    s.vel = [-Math.sin(yaw) * 250, 0, -Math.cos(yaw) * 250];
    const aim = { yaw: Math.atan2(x - hx, z - hz), pitch: Math.atan2(up - 40, Math.hypot(hx - x, hz - z)) };
    let held = 0, most = 0;
    for (let i = 0; i < 180; i++) {
      step(s, { ...emptyInput(), ...aim, grapplePressed: i === 0 }, COURSE_RULES, world);
      held = s.grapple?.attachTick != null && Math.hypot(...s.vel) < 90 ? held + 1 : 0; most = Math.max(most, held);
    }
    assert.ok(most < 6, `held ${most} ticks, from ${out} out, aiming ${up} up`);
  }
});

test('a press at a target just out of reach waits for it, and gives up after a third of a second', () => {
  const s = createPlayer([1200, 690, 0]), press = (z) => { s.pos[2] = z; return { ...emptyInput(), ...look(s, two), grapplePressed: true }; };
  const a = new GrappleAssist(), now = press(4390);
  a.apply(s, now, [one, two], COURSE_RULES, world); assert.equal(now.grapplePressed, false, 'too far, so it waits');
  const later = { ...press(4250), grapplePressed: false };
  a.apply(s, later, [one, two], COURSE_RULES, world); assert.equal(later.grapplePressed, true, 'then fires by itself');
  const after = { ...press(4250), grapplePressed: false };
  a.apply(s, after, [one, two], COURSE_RULES, world); assert.equal(after.grapplePressed, false, 'once');
  a.apply(s, press(4390), [one, two], COURSE_RULES, world);
  for (let i = 0; i < 20; i++) a.apply(s, { ...press(4390), grapplePressed: false }, [one, two], COURSE_RULES, world);
  const late = { ...press(4250), grapplePressed: false };
  a.apply(s, late, [one, two], COURSE_RULES, world); assert.equal(late.grapplePressed, false, 'gave up');
  const nowhere = { ...press(4390), yaw: Math.PI };
  a.apply(s, nowhere, [one, two], COURSE_RULES, world); assert.equal(nowhere.grapplePressed, true, 'not at a target, so an ordinary miss');
});

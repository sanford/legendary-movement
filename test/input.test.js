import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_RULES, buildCourse } from '../src/course.js';
import { createPlayer, emptyInput, step } from '../src/movement.js';

const on = {};
globalThis.addEventListener = (type, f) => { on[type] = f; };
const { Input } = await import('../src/input.js');
const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [{ connected: true, mapping: 'standard', id: 'test', buttons, axes: [0, 0, 0, 0] }] } });

const make = () => { const i = new Input({ addEventListener() {} }, () => COURSE_RULES); i.active = true; return i; };
const key = (type, code) => on[type]({ code, repeat: false, preventDefault() {} });

const tap = (code) => { key('keydown', code); key('keyup', code); };

test('C and Shift turn crouch on and off, and either undoes the other', () => {
  for (const [a, b] of [['KeyC', 'KeyC'], ['ShiftLeft', 'ShiftRight'], ['KeyC', 'ShiftLeft']]) {
    const i = make();
    tap(a); assert.equal(i.sample().crouch, true); assert.equal(i.sample().crouch, true); assert.ok(i.using('crouch'));
    tap(b); assert.equal(i.sample().crouch, false, `${a} then ${b}`);
  }
});

test('the controller and the keyboard share one crouch', () => {
  const i = make();
  buttons[1].pressed = true; i.pollPad(0.016); buttons[1].pressed = false; i.pollPad(0.016);
  assert.equal(i.sample().crouch, true);
  tap('KeyC');
  assert.equal(i.sample().crouch, false);
});

test('jumping turns crouch off after that tick, and crouching in the air sets up the next slide', () => {
  const i = make();
  tap('KeyC'); i.sample(); tap('Space');
  const jump = i.sample(); assert.ok(jump.jumpPressed && jump.crouch);
  assert.equal(i.sample().crouch, false);
  tap('KeyC'); assert.equal(i.sample().crouch, true); assert.equal(i.sample().crouch, true);
});

test('left Ctrl holds crouch, through jumps too, and Shift sprints when auto-sprint is off', () => {
  const i = make();
  key('keydown', 'ControlLeft'); tap('Space'); i.sample(); assert.equal(i.sample().crouch, true);
  key('keyup', 'ControlLeft'); assert.equal(i.sample().crouch, false);
  i.P = () => ({ ...COURSE_RULES, autoSprint: 0 });
  key('keydown', 'ShiftLeft'); const s = i.sample(); assert.ok(s.sprint && !s.crouch); key('keyup', 'ShiftLeft');
});

test('a key let go while Command is down does not stay held', () => {
  const i = make();
  key('keydown', 'KeyW'); key('keydown', 'MetaLeft'); key('keyup', 'MetaLeft'); // macOS never reports W coming up
  i.sample();
  assert.equal(Math.abs(i.sample().forward), 0);
});

test('let go of crouch under a low gate and you stand as soon as there is room', () => {
  const s = createPlayer([0, -399, -1640]), world = buildCourse();
  for (let i = 0; i < 5; i++) step(s, { ...emptyInput(), crouch: true }, COURSE_RULES, world);
  for (let i = 0; i < 20; i++) step(s, emptyInput(), COURSE_RULES, world);
  assert.equal(s.ducked, true, 'no room yet');
  let t = 0; for (; t < 120 && s.ducked; t++) step(s, { ...emptyInput(), forward: 1 }, COURSE_RULES, world);
  assert.equal(s.ducked, false); console.log(`# stood after ${t} ticks at z ${s.pos[2].toFixed(0)}`);
});

test('with crouch toggled on from a slide, jumping at the curved wall still takes hold of it', () => {
  const i = make(), s = createPlayer([-40, -399, -3700]), world = buildCourse();
  s.vel = [-60, 0, -300];
  key('keydown', 'KeyW'); tap('ShiftLeft');
  let slid = false, ran = 0;
  for (let t = 0; t < 120; t++) {
    if (t === 25) tap('Space');
    i.yaw = t < 25 ? 0 : 0.35;
    step(s, i.sample(), COURSE_RULES, world);
    slid ||= s.sliding; if (s.wall) ran++;
  }
  key('keyup', 'KeyW');
  assert.ok(slid && ran > 30, `slid ${slid}, ran ${ran} ticks`);
});

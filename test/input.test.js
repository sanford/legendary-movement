import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_RULES, buildCourse } from '../src/course.js';
import { createPlayer, emptyInput, step } from '../src/movement.js';

const on = {};
globalThis.addEventListener = (type, f) => { on[type] = f; };
const { Input, PADS, PAD_HOLD } = await import('../src/input.js');
const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [{ connected: true, mapping: 'standard', id: 'test', buttons, axes: [0, 0, 0, 0] }] } });

const make = () => { const i = new Input({ addEventListener() {} }, () => COURSE_RULES); i.active = true; return i; };
const key = (type, code) => on[type]({ code, repeat: false, preventDefault() {} });

test('on the keyboard, crouch lasts as long as you hold it', () => {
  for (const code of ['KeyC', 'ShiftLeft', 'ShiftRight']) {
    const i = make();
    key('keydown', code); assert.equal(i.sample().crouch, true); assert.equal(i.sample().crouch, true); assert.ok(i.using('crouch'));
    key('keyup', code); assert.equal(i.sample().crouch, false, code);
  }
});

test('Ctrl does nothing, because Ctrl+W closes the tab', () => {
  const i = make();
  key('keydown', 'ControlLeft'); assert.equal(i.sample().crouch, false); key('keyup', 'ControlLeft');
});

test('Shift sprints instead when auto-sprint is off', () => {
  const i = make();
  i.P = () => ({ ...COURSE_RULES, autoSprint: 0 });
  key('keydown', 'ShiftLeft'); const s = i.sample(); assert.ok(s.sprint && !s.crouch); key('keyup', 'ShiftLeft');
});

test('on the controller, LT holds crouch and B turns it on and off, in every layout', () => {
  for (const [name, map] of Object.entries(PADS)) {
    const i = make(), press = (b, down) => { buttons[b].pressed = down; i.pollPad(0.016); return i.sample().crouch; };
    i.padLayout = name;
    assert.ok(!Object.values(map).includes(PAD_HOLD), `${name} already uses LT`);
    assert.deepEqual([press(PAD_HOLD, true), press(PAD_HOLD, true), press(PAD_HOLD, false)], [true, true, false], name);
    assert.deepEqual([press(map.crouch, true), press(map.crouch, false), press(map.crouch, true), press(map.crouch, false)], [true, true, false, false], name);
    press(map.crouch, true); press(map.crouch, false); // left on
    assert.deepEqual([press(PAD_HOLD, true), press(PAD_HOLD, false)], [true, false], `${name}: LT clears the toggle`);
  }
});

test("a crouch left on by the controller is cleared by the keyboard's crouch", () => {
  const i = make();
  buttons[1].pressed = true; i.pollPad(0.016); buttons[1].pressed = false; i.pollPad(0.016);
  assert.equal(i.sample().crouch, true);
  key('keydown', 'KeyC'); i.sample(); key('keyup', 'KeyC');
  assert.equal(i.sample().crouch, false);
});

test('a key let go while Command is down does not stay held', () => {
  const i = make();
  key('keydown', 'KeyC'); key('keydown', 'MetaLeft'); key('keyup', 'MetaLeft'); // macOS never reports C coming up
  i.sample();
  assert.equal(i.sample().crouch, false);
});

test('let go of crouch under a low gate and you stand as soon as there is room', () => {
  const s = createPlayer([0, -399, -1640]), world = buildCourse();
  for (let i = 0; i < 5; i++) step(s, { ...emptyInput(), crouch: true }, COURSE_RULES, world);
  for (let i = 0; i < 20; i++) step(s, emptyInput(), COURSE_RULES, world);
  assert.equal(s.ducked, true, 'no room yet');
  let t = 0; for (; t < 120 && s.ducked; t++) step(s, { ...emptyInput(), forward: 1 }, COURSE_RULES, world);
  assert.equal(s.ducked, false); console.log(`# stood after ${t} ticks at z ${s.pos[2].toFixed(0)}`);
});

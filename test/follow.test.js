import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WallFollow } from '../src/follow.js';
import { COURSE_RULES, buildCourse } from '../src/course.js';
import { createPlayer, emptyInput, step } from '../src/movement.js';

test('the view turns evenly round the first bend and the S-curve, at any frame rate', () => {
  const world = buildCourse();
  for (const [name, pos, vel, look] of [['first bend', [-60, -330, -3930], [-150, 250, -260], 0], ['S-curve', [1540, 10, 1130], [-150, 250, 260], -Math.PI]])
    for (const frames of [1, 2, 4]) { // per tick: 60, 120 and 240 fps
      const s = createPlayer(pos), follow = new WallFollow(), dt = 1 / 60 / frames, rates = [];
      s.vel = vel;
      let yaw = look, behind = 0;
      for (let i = 0; i < 115; i++) {
        step(s, { ...emptyInput(), forward: 1, yaw }, COURSE_RULES, world);
        follow.bend(s.wallTurn); behind += s.wallTurn;
        for (let k = 0; k < frames; k++) {
          const turn = follow.step(dt);
          yaw += turn; behind -= turn;
          if (i > 45) rates.push(Math.abs(turn / dt));
        }
        assert.ok(Math.abs(behind) < 0.18, `${name}: ${behind} behind the wall`);
      }
      const slow = Math.min(...rates), fast = Math.max(...rates);
      assert.ok(slow > 0.2 && fast < slow * 1.5, `${name} at ${60 * frames} fps: ${slow.toFixed(2)} to ${fast.toFixed(2)} rad/s`);
    }
});

test('the view ends up turned exactly as far as the wall bent, soon after it stops', () => {
  const follow = new WallFollow();
  let turned = 0;
  for (let i = 0; i < 90; i++) { if (i < 40 && i % 10 === 0) follow.bend(0.09); turned += follow.step(1 / 60); }
  assert.ok(Math.abs(turned - 0.36) < 1e-4, `turned ${turned}`);
});

test('a frame that takes no time, or less than none, leaves the view alone', () => {
  const f = new WallFollow();
  for (const dt of [-0.004, 0, NaN]) assert.equal(f.step(dt), 0);
  f.bend(0.1); assert.equal(f.step(-0.004), 0); assert.ok(f.step(1 / 60) > 0);
});

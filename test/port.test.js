import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlayer, emptyInput, stateName, step } from '../engines/javascript/movement.js';
import { applyPreset } from '../src/params.js';
import { World, box, hood, ramp, wedge } from '../src/world.js';

test('the JavaScript port matches every recorded run', () => {
  const data = JSON.parse(readFileSync(new URL('../conformance/runs.json', import.meta.url))), shapes = { box, hood, ramp, wedge };
  const build = (list) => new World(list.map(([shape, ...a]) => shape === 'box' ? box(...a.slice(0, 6), a[7], a[6]) : shapes[shape](...a)));
  const practice = build(data.practice);
  for (const run of data.runs) {
    const world = run.world === 'practice' ? practice : build(run.world), P = applyPreset(run.preset), s = createPlayer(run.pos), states = [...run.states], events = [...run.events];
    s.vel = [...run.vel];
    for (const [ticks, forward, side, yaw, pitch, b] of run.inputs) for (let i = 0; i < ticks; i++) {
      step(s, { ...emptyInput(), forward, side, yaw, pitch, jumpPressed: b.includes('j'), crouch: b.includes('c'), sprint: b.includes('s'), grapplePressed: b.includes('g'), lurch: b.includes('l') }, P, world);
      for (const e of s.events) { const [tick, type, speed] = events.shift() ?? []; assert.ok(tick === s.tick && type === e.type && Math.abs(speed - e.speed) < 1e-3, `${run.name}, tick ${s.tick}: ${e.type}, not ${type}`); }
      if (states[0]?.[0] !== s.tick) continue;
      const [, ...want] = states.shift(), off = Math.max(...[...s.pos, ...s.vel].map((v, k) => Math.abs(v - want[k])));
      assert.ok(off < 1e-3 && want[6] === stateName(s), `${run.name}, tick ${s.tick}: off by ${off}, ${stateName(s)}`);
    }
    assert.ok(!states.length && !events.length, `${run.name} ended early`);
  }
});

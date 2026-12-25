import test from 'node:test';
import assert from 'node:assert/strict';
import { WHIP, ropeMesh } from '../src/rope.js';

const base = { eye: [0, 60, 0], hand: [-13, 45, -12], point: [0, 400, -600], age: 0.05, fly: 0.18 };
const far = (mesh) => { let d = 0; for (let i = 0; i < mesh.length; i += 6) d = Math.max(d, Math.hypot(mesh[i] - base.hand[0], mesh[i + 1] - base.hand[1], mesh[i + 2] - base.hand[2])); return d; };

test('the grapple cable is whole triangles of real numbers at every moment, and stays affordable', () => {
  const moments = [{ age: 0 }, {}, { held: 0, age: 0.2 }, { held: 0.1, age: 0.3, pull: 0.1 }, { held: 1.4, age: 1.6, pull: 1 }, { back: 0.1, age: 0.5 }, { back: WHIP, age: 0.7 }];
  const views = [{}, { point: [-13, 900, -12] }, { point: [-13, -500, -12] }, { point: [-13, 45, -14] }, { still: true }, { look: 'day' }];
  for (const m of moments) for (const v of views) {
    const mesh = ropeMesh({ ...base, ...m, ...v });
    assert.equal(mesh.length % 18, 0);
    assert.ok(mesh.every(Number.isFinite), JSON.stringify({ m, v }));
    assert.ok(mesh.length / 18 < 1400, `${mesh.length / 18} triangles`);
  }
});

test('the claw flies out, stays put while it holds, and comes all the way back', () => {
  const full = Math.hypot(13, 355, 588);
  assert.ok(far(ropeMesh(base)) < full * 0.45);
  assert.ok(Math.abs(far(ropeMesh({ ...base, age: 1, held: 0.8 })) - full) < 40);
  assert.ok(far(ropeMesh({ ...base, back: 0.2 })) < full * 0.4);
  assert.equal(ropeMesh({ ...base, back: WHIP }).length, 0);
});

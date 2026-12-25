import test from 'node:test';
import assert from 'node:assert/strict';
import { FLARE, boostMesh } from '../src/boost.js';

const path = Array.from({ length: 40 }, (_, i) => [0, 90 + i, -7 * i]), vel = [0, 340, -430];

test('the Mantle Boost light is whole triangles of real numbers, stays small, and fades away', () => {
  for (let age = 0; age <= FLARE; age += 0.05) for (const still of [false, true]) {
    const mesh = boostMesh({ path: path.slice(0, 1 + Math.round(age * 60)), vel, age, still });
    assert.equal(mesh.length % 18, 0); assert.ok(mesh.every(Number.isFinite)); assert.ok(mesh.length < 20000, `${mesh.length}`);
    for (let i = 0; i < mesh.length; i += 6) assert.ok(mesh.slice(i + 3, i + 6).every((c) => c >= 0 && c <= 1));
  }
  assert.ok(boostMesh({ path: path.slice(0, 7), vel, age: 0.1 }).length > boostMesh({ path: path.slice(0, 7), vel, age: 0.1, still: true }).length, 'nothing flies about with reduced motion');
  assert.deepEqual(boostMesh({ path, vel, age: FLARE + 0.01 }), []);
  assert.deepEqual(boostMesh({ path: [], vel, age: 0 }), []);
});

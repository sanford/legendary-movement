import test from 'node:test';
import assert from 'node:assert/strict';
import { PADS } from '../src/input.js';
import { controls, grappleKey } from '../src/controls.js';

const key = (rows, does) => rows.find((r) => r.does === does).keys.map(([k]) => k).join();

test('the controls shown follow the device, the layout and the make of gamepad', () => {
  assert.equal(key(controls('keys'), 'Jump'), 'Space');
  assert.equal(key(controls('pad', 'Default', 'Xbox Wireless Controller (Vendor: 045e)'), 'Jump'), 'A');
  assert.equal(key(controls('pad', 'Bumper Jumper'), 'Jump'), 'LB');
  assert.equal(key(controls('pad', 'Default', 'DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'Grapple'), 'L1');
  for (const layout of Object.keys(PADS)) for (const id of ['', '054c']) for (const row of controls('pad', layout, id)) assert.ok(row.keys.every(([k]) => k), `${layout}: ${row.does}`);
  assert.equal(grappleKey('keys'), 'E or right mouse'); assert.equal(grappleKey('pad', 'Bumper Jumper'), 'A');
});

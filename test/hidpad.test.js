import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_RULES } from '../src/course.js';
import { controls, grappleKey, padStatus } from '../src/controls.js';
import { HidPads, readElite, readSteam } from '../src/hidpad.js';

globalThis.addEventListener = () => {};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Macintosh', getGamepads: () => [] } });
const { Input } = await import('../src/input.js');

const steam = (bits = 0, shorts = {}) => {
  const v = new DataView(new ArrayBuffer(53)); v.setUint32(1, bits, true);
  for (const [at, n] of Object.entries(shorts)) v.setInt16(+at, n, true);
  return v;
};
const elite = (length, paddleAt, profileAt, paddles, profile = 0) => { const v = new DataView(new ArrayBuffer(length)); v.setUint8(paddleAt, paddles); v.setUint8(profileAt, profile); return v; };

test('a Steam Controller report becomes a standard gamepad with back buttons', () => {
  const down = (bits, shorts) => readSteam(0x42, steam(bits, shorts)).pad.buttons.flatMap((b, i) => (b.pressed ? [i] : []));
  assert.deepEqual(down(0), []);
  assert.deepEqual(down(0x1 | 0x80000 | 0x40), [0, 4, 9]); // A, LB, View
  assert.deepEqual(down(0, { 5: 20000 }), [6]);
  assert.deepEqual(readSteam(0x42, steam(0x40000)).back, { hold: true, jump: false, grapple: false });
  assert.deepEqual(readSteam(0x45, steam(0x80 | 0x100)).back, { hold: false, jump: true, grapple: true });
  const { axes } = readSteam(0x42, steam(0, { 9: 32767, 11: 32767, 13: -32768, 15: -32768 })).pad;
  assert.deepEqual(axes, [1, -1, -1, 1], 'up is negative, as browsers have it');
  // The first report from a real one at rest, off its cable
  const real = Uint8Array.from('2a00000031000000008fffd0f53b03'.match(/../g).map((h) => parseInt(h, 16))), rest = new Uint8Array(53); rest.set(real);
  const still = readSteam(0x42, new DataView(rest.buffer));
  assert.ok(!still.pad.buttons.some((b) => b.pressed) && Object.values(still.back).every((v) => !v) && still.pad.axes.every((a) => Math.abs(a) < 0.12));
  for (const [id, view] of [[0x43, steam()], [0x42, new DataView(new ArrayBuffer(4))]]) assert.equal(readSteam(id, view), null);
});

test("the Elite's lower left paddle is found in every firmware's report, and left alone while a profile is on", () => {
  for (const [length, paddle, profile] of [[54, 32, 34], [38, 16, 18], [19, 18, 16]]) {
    assert.equal(readElite(1, elite(length, paddle, profile, 8)).back.hold, true, `${length}`);
    assert.equal(readElite(1, elite(length, paddle, profile, 7)).back.hold, false, 'the other three');
    assert.equal(readElite(1, elite(length, paddle, profile, 8, 1)).back.hold, false, 'profile on');
  }
  assert.equal(readElite(1, new DataView(new ArrayBuffer(16))), null);
});

test('back buttons drive the game: hold crouches, jump and grapple fire once', () => {
  const i = new Input({ addEventListener() {} }, () => COURSE_RULES); i.active = true;
  let bits = 0; i.hid = { latest: () => ({ kind: 'steam', ...readSteam(0x42, steam(bits)) }) };
  const tick = (b) => { bits = b; i.pollPad(0.016); return i.sample(); };
  assert.equal(tick(0).crouch, false);
  assert.ok(tick(0x40000).crouch && tick(0x40000).crouch && i.using('hold'));
  assert.equal(tick(0).crouch, false);
  assert.ok(tick(0x80).jumpPressed && i.using('jump')); assert.equal(tick(0x80).jumpPressed, false);
  assert.ok(tick(0x100).grapplePressed); assert.equal(tick(0x100).grapplePressed, false);
  assert.equal(i.device, 'pad');
  assert.equal(grappleKey('pad', 'Default', '', 'steam'), 'LB or R5');
  assert.equal(controls('pad', 'Default', '', 'elite').find((r) => r.does === 'Crouch, slide').keys[1][0], 'Lower left paddle');
});

test('connecting: a controller allowed before comes back, a refusal says why, unplugging lets go', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const on = {}, make = (fail) => { const d = new EventTarget(); return Object.assign(d, { vendorId: 0x28de, productId: 0x1302, opened: false, sent: [], open: async () => { if (fail) throw new Error('no'); d.opened = true; }, sendFeatureReport: async (id, b) => { d.sent.push([id, ...b.slice(0, 5)]); } }); };
  const start = async (d, more = {}) => { const h = new HidPads({ addEventListener: (k, f) => { on[k] = f; }, getDevices: async () => (d ? [d] : []), ...more }); await h.ready; return h; };
  const d = make(false), h = await start(d);
  assert.ok(h.has('steam') && !h.has('elite') && !h.problem); assert.deepEqual(d.sent, [[1, 0x87, 3, 9, 0, 0]]);
  assert.equal(h.latest(), null, 'nothing heard yet');
  assert.deepEqual(padStatus('', h), { label: 'Steam Controller: press any button', on: false, paddle: false });
  d.dispatchEvent(Object.assign(new Event('inputreport'), { reportId: 0x42, data: steam(0x40000) }));
  assert.equal(h.latest().back.hold, true);
  assert.equal(padStatus(h.latest().pad.id, h).label, 'Steam Controller connected');
  on.disconnect({ device: d }); assert.equal(h.latest(), null, 'no button is left held'); assert.equal(padStatus('', h).label, '');
  assert.match((await start(make(true))).problem, /couldn't open it.*Quit Steam/);

  let asked; const none = await start(null, { requestDevice: async (o) => { asked = o.filters; return []; } });
  await none.connect('steam'); assert.ok(asked.every((f) => f.vendorId === 0x28de)); assert.match(none.problem, /Not in the list/);
  await none.connect('elite'); assert.ok(asked.length === 2 && asked.every((f) => f.vendorId === 0x045e));
});

test('the menu says nothing about controllers until there is one, and offers the paddle only on an Elite over Bluetooth', () => {
  const hid = (kind) => ({ has: (k) => k === kind }), xbox = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', elite = 'Xbox Elite (STANDARD GAMEPAD Vendor: 045e Product: 0b22)';
  for (const h of [null, hid()]) assert.deepEqual(padStatus('', h), { label: '', on: false, paddle: false });
  assert.deepEqual(padStatus(xbox, hid()), { label: 'Xbox controller connected', on: true, paddle: false });
  assert.equal(padStatus('DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', null).label, 'PlayStation controller connected');
  assert.equal(padStatus('Some Pad', null).label, 'Controller connected');
  assert.equal(padStatus(elite, hid()).paddle, true);
  assert.equal(padStatus(elite, hid('elite')).paddle, false, 'already on');
  assert.equal(padStatus(elite, null).paddle, false, "the browser can't");
});

test('a fall forgets taps and toggles but not a key still held down', () => {
  const i = new Input({ addEventListener() {} }, () => COURSE_RULES); i.active = true;
  i.press('forward', 'KeyW'); i.jump = i.padCrouch = true;
  i.clearTaps(); const now = i.sample(); assert.deepEqual([now.forward, now.jumpPressed, now.crouch], [1, false, false]);
  i.reset(); assert.ok(!i.sample().forward);
});

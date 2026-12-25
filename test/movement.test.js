import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, emptyInput, step } from '../src/movement.js';
import { applyPreset, defaults, PRESETS } from '../src/params.js';
import { World, box, ramp, len, len2 } from '../src/world.js';
import { buildLevel } from '../src/level.js';

const floor = () => box(0, -64, 0, 40000, 64, 40000);
const fwd = (o = {}) => ({ forward: 1, ...o });
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

function sim({ brushes = [floor()], world, P = defaults(), pos = [0, 0.1, 0] } = {}) {
  const w = world ?? new World(brushes), s = createPlayer(pos), log = [];
  const run = (n, input = {}) => {
    for (let i = 0; i < n; i++) {
      const extra = typeof input === 'function' ? input(s, i) : input;
      step(s, { ...emptyInput(), ...extra }, P, w);
      log.push(...s.events);
    }
    return s;
  };
  run(12); // long enough that the spawn landing isn't treated as a hop
  return { s, run, log, P, last: (t) => log.filter((e) => e.type === t).at(-1) };
}

test('sprint, walk and crouch reach their set speeds', () => {
  const a = sim(); a.run(60, { forward: 1 }); near(len2(a.s.vel), 260, 0.5);
  const b = sim(); b.run(60, { side: 1 }); near(len2(b.s.vel), 173.5, 0.5);
  const c = sim(); c.run(60, { forward: 1, crouch: true }); near(len2(c.s.vel), 80, 0.5);
});

test('slide adds 150, capped at 400, and only once per cooldown', () => {
  const a = sim(); a.run(60, { forward: 1 }); a.run(1, { forward: 1, crouch: true });
  near(a.last('slide').boost, 140, 1);
  a.run(5, { forward: 1 }); a.run(40, { forward: 1 }); a.run(1, { forward: 1, crouch: true });
  assert.equal(a.last('slide').boost, 0);
});

test('jump apex and double jump', () => {
  const a = sim(); let top = 0;
  a.run(60, (s, i) => { top = Math.max(top, s.pos[1]); return { jumpPressed: i === 0 }; });
  near(top, 75, 3, 'apex');  // 60 hu at full gravity, 0.8 gravity in flight
  const b = sim(); top = 0;
  b.run(100, (s, i) => { top = Math.max(top, s.pos[1]); return { jumpPressed: i === 0 || i === 28 || i === 40 }; });
  near(top, 150, 8, 'double apex');
  assert.equal(b.log.filter((e) => e.type === 'double jump').length, 1);
});

test('air strafing gains speed; holding forward alone does not', () => {
  const go = (turn) => {
    const a = sim({ pos: [0, 3000, 0] }); a.s.vel = [0, 0, -400]; let yaw = 0;
    a.run(90, (s) => {
      if (!turn) return { forward: 1 };
      const dir = Math.atan2(-s.vel[0], -s.vel[2]); yaw = dir + Math.asin(51 / len2(s.vel)); // hold D, turning with the arc
      return { side: 1, yaw };
    });
    return len2(a.s.vel);
  };
  assert.ok(go(true) > 480, `strafe ${go(true)}`);
  near(go(false), 400, 2);
});

test('lurch: a key tap just after a jump bends momentum, a late one or a stick does not', () => {
  const turn = (delay, lurch) => {
    const a = sim(); a.run(60, { forward: 1 }); a.run(1, { forward: 1, jumpPressed: true });
    a.run(delay, {}); a.run(1, { side: 1, lurch });
    return Math.abs(Math.atan2(a.s.vel[0], -a.s.vel[2])) * 180 / Math.PI;
  };
  assert.ok(turn(3, true) > 40, `${turn(3, true)}`);
  assert.ok(turn(40, true) < 5);
  assert.ok(turn(3, false) < 5);
});

test('slidehopping beats sprinting; one missed hop costs speed', () => {
  const a = sim(); a.run(60, { forward: 1 });
  let grounded = false;
  a.run(400, (s) => { const j = s.grounded && !grounded; grounded = s.grounded; return { forward: 1, crouch: true, jumpPressed: j }; });
  assert.ok(len2(a.s.vel) > 380, `${len2(a.s.vel)}`);
});

test('sliding down a slope builds speed', () => {
  const a = sim({ brushes: [floor(), ramp(0, 0, 0, -3000, 400, 1200), box(0, 0, 200, 400, 1200, 400)], pos: [0, 1200.1, 100] });
  a.run(30, { forward: 1 }); a.run(180, { forward: 1, crouch: true });
  assert.ok(len2(a.s.vel) > 450, `${len2(a.s.vel)}`);
});

// Runs at a wall on the right side at 45°, returns with a jump `ticks` after contact.
const wall = () => box(300, 0, -5000, 24, 2000, 14000, 'wall');
function kick(ticks, speed = 500) {
  const a = sim({ brushes: [floor(), wall()], pos: [150, 200, 0] });
  a.s.vel = [speed * Math.SQRT1_2, 0, -speed * Math.SQRT1_2]; a.s.grounded = false;
  a.run(60, (s) => ({ forward: 1, jumpPressed: !!s.wall && s.tick + 1 - s.wall.startTick === ticks }));
  return a;
}

test('wall run holds height, reaches speed, ends on the time limit', () => {
  const a = kick(-1); const y0 = a.s.pos[1];
  assert.ok(a.s.wall); a.run(20, { forward: 1 });
  near(len2(a.s.vel), 375, 12, 'accel 1500 against friction 4');
  assert.ok(a.s.pos[1] > y0 - 60);
  a.run(120, { forward: 1 });
  assert.equal(a.last('wall end').reason, 'time');
});

test('faster wall kicks give strictly more speed', () => {
  const g = [1, 2, 3, 4, 5].map((t) => { const e = kick(t, 700).last('wall kick'); assert.equal(e.ticks, t); return e.gain; });
  for (let i = 1; i < g.length; i++) assert.ok(g[i] < g[i - 1], g.join(', '));
});

test('cannot re-grab the same wall from higher up', () => {
  const a = kick(2);
  a.run(200, { forward: 0.7, side: 0.7 });
  const grabs = a.log.filter((e) => e.type === 'wall');
  assert.ok(grabs.length < 4);
});

test('wall run follows the inside of a curve without losing speed', () => {
  const R = 800, b = [floor()];
  for (let i = 0; i < 28; i++) { const a = i / 27 * Math.PI; b.push(box(Math.cos(a) * R, 0, -Math.sin(a) * R, 24, 2000, R * Math.PI / 27 + 14, 'wall', a)); }
  const a = sim({ brushes: b, pos: [740, 200, 100] });
  a.s.vel = [150, 0, -400]; a.s.grounded = false;
  a.run(90, (s) => ({ forward: 1, yaw: Math.atan2(-s.vel[0], -s.vel[2]) }));
  assert.ok(a.s.wall, 'still attached'); assert.ok(len2(a.s.vel) > 340, `${len2(a.s.vel)}`);
});

test('grapple reels in, and jump releases with momentum intact', () => {
  const a = sim({ brushes: [floor(), box(0, 0, -900, 200, 1000, 40)] });
  const pitch = 0.5;
  a.run(1, { pitch, grapplePressed: true }); a.run(45, { pitch });
  assert.ok(a.s.grapple); const v = len(a.s.vel); assert.ok(v > 300, `${v}`);
  a.run(1, { pitch, jumpPressed: true });
  assert.equal(a.s.grapple, null); near(len(a.s.vel), v, 25);
});

test('mantles a chest-high ledge', () => {
  const a = sim({ brushes: [floor(), box(0, 0, -400, 400, 110, 400)] });
  a.run(120, (s, i) => ({ forward: 1, jumpPressed: i === 30 }));
  assert.ok(a.last('mantle')); near(a.s.pos[1], 110, 1);
});

test('deterministic, and never leaves the world under random input', () => {
  const world = buildLevel();
  const play = (seed, P) => {
    let r = seed; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const st = world.stations[seed % 8]; const a = sim({ world, P, pos: st.pos });
    let inp = {}, yaw = st.yaw;
    a.run(3000, (s, i) => {
      if (i % 12 === 0) inp = { forward: rnd() > 0.15 ? 1 : -1, side: Math.floor(rnd() * 3) - 1, crouch: rnd() > 0.6, pitch: rnd() - 0.2 };
      yaw += (rnd() - 0.5) * 0.3;
      assert.ok(s.pos.every(Number.isFinite) && s.vel.every(Number.isFinite), 'finite');
      assert.ok(len(s.vel) < 6000, `runaway ${len(s.vel)}`);
      const t = world.trace(s.pos, s.pos, [-15.9, 0.1, -15.9], [15.9, s.ducked ? 46.9 : 71.9, 15.9]);
      assert.ok(!t.startSolid, `embedded at ${s.pos.map((v) => v.toFixed(1))} seed ${seed} tick ${s.tick}`);
      if (s.pos[1] < world.killY) { s.pos = [...st.pos]; s.vel = [0, 0, 0]; }
      return { ...inp, yaw, lurch: rnd() > 0.9, jumpPressed: rnd() > 0.92, grapplePressed: rnd() > 0.985 };
    });
    return [...a.s.pos, ...a.s.vel];
  };
  let n = 1;
  for (const name of Object.keys(PRESETS)) for (let i = 0; i < 8; i++) play(n++, applyPreset(name));
  assert.deepEqual(play(5, defaults()), play(5, defaults()));
});

test('the gauntlet can be finished', () => {
  const world = buildLevel(), X = world.course.x;
  const a = sim({ world, pos: world.stations[6].pos });
  let wallAge = 0, airAge = 0, done = null;
  const jumpAt = [260, -540, -1940];                       // platform edges
  const kicks = [-1250, -2480, -2980];                     // leave each wall about here
  a.run(2400, (s) => {
    const [x, y, z] = s.pos;
    if (done === null && z < world.course.finishZ && s.grounded) done = s.tick;
    if (done !== null) return {};
    wallAge = s.wall ? wallAge + 1 : 0;
    airAge = s.grounded || s.wall ? 0 : airAge + 1;
    const i = { forward: 1, yaw: 0 };
    if (s.grapple) { i.pitch = 0.3; i.jumpPressed = s.grapple.attachTick !== null && z < -6350; return i; }
    if (z < -4150 && z > -5780) { i.crouch = z > -5300; return i; }              // slide the slope
    if (z <= -5780 && z > -6300) return { ...i, pitch: Math.atan2(125 - y - 60, z + 6460), grapplePressed: true };
    if (s.grounded) {
      i.jumpPressed = jumpAt.some((e) => z < e + 12 && z > e - 40);
      i.yaw = Math.atan2(x - X, 200) * 0.8;                // drift back to the centre line
      return i;
    }
    if (s.wall) { i.jumpPressed = kicks.some((k) => z < k && z > k - 60); return i; }
    const goal = z < -500 && z > -1250 ? -1 : z < -1900 && z > -2480 ? 1 : z <= -2480 && z > -2980 ? -1 : z <= -2980 && z > -3600 ? 1 : 0;
    i.side = goal;
    if (goal === 0) i.yaw = Math.atan2(x - X, 300);
    i.jumpPressed = airAge === 30 && !(z < -1250 && z > -1950); // that hop lands without the double jump
    return i;
  });
  assert.ok(done !== null, `stopped at ${a.s.pos.map((v) => v.toFixed(0))}`);
});

const apex = () => applyPreset('Apex-inspired');
const facing = (h = 1000) => [floor(), box(0, 0, -112, 2000, h, 24, 'wall')]; // face at z = -100

test('Apex jump matches measurement: 56 hu high, 0.74 s long', () => {
  const a = sim({ P: apex() }); let top = 0;
  a.run(1, { jumpPressed: true }); const t0 = a.s.tick;
  while (!a.s.grounded) { a.run(1); top = Math.max(top, a.s.pos[1]); }
  near(top, 56, 2); near((a.s.tick - t0) / 60, 0.74, 0.03);
});

test('climb: rises at 225, stops 100 above the grab, pops 28, and will not re-grab higher', () => {
  const a = sim({ P: apex(), brushes: facing() }); let top = 0, fastest = 0;
  a.run(200, (s, i) => { top = Math.max(top, s.pos[1]); if (s.climb && s.tick - s.climb.startTick > 20) fastest = Math.max(fastest, s.vel[1]); return fwd({ jumpPressed: i === 20 }); });
  const grab = a.log.find((e) => e.type === 'climb');
  assert.ok(grab); near(fastest, 225, 1);
  assert.equal(a.log.find((e) => e.type === 'climb end').reason, 'top');
  assert.ok(top > 100 && top < 147 + 32, `${top}`);
});

test('hanging still drops you after a second; a short wall ends in a mantle', () => {
  const a = sim({ P: apex(), brushes: facing() });
  a.run(26, (s, i) => fwd({ jumpPressed: i === 20 }));
  a.run(200, (s) => (s.climb ? { side: 1, yaw: 0.05 } : {}));
  assert.equal(a.log.find((e) => e.type === 'climb end').reason, 'time');
  const b = sim({ P: apex(), brushes: [floor(), box(0, 0, -200, 400, 180, 200, 'wall')] });
  b.run(90, (s, i) => fwd({ jumpPressed: i === 20 }));
  near(b.s.pos[1], 180, 1, 'on top');
});

// Jump at the wall, then jump off it once the feet are `h` above the ground.
function bounce(h, off = {}) {
  const a = sim({ P: apex(), brushes: facing() }); let y0 = null, top = 0, vel = null;
  a.s.pos[2] = -83.9;
  a.run(100, (s) => {
    if (s.grounded && y0 === null && s.tick < 16) return fwd({ jumpPressed: true });
    top = Math.max(top, s.pos[1]);
    if (y0 === null && s.climb && s.pos[1] >= h) { y0 = s.pos[1]; return { ...off, jumpPressed: true }; }
    if (y0 !== null && !vel) vel = [...s.vel];
    return y0 === null ? fwd() : {};
  });
  return { a, rise: top - y0, vel };
}

test('wall bounce: green zone launches high and away, lowest is best; neutral only pushes', () => {
  const low = bounce(20), mid = bounce(35), mini = bounce(4);
  assert.ok(low.a.last('wall bounce')); assert.ok(low.rise > 85 && low.rise < 112, `${low.rise}`);
  assert.ok(low.rise > mid.rise + 15, `${low.rise} vs ${mid.rise}`);
  near(low.vel[2], 258, 2, 'outward');
  assert.ok(mini.a.last('mini-bounce')); near(mini.vel[2], 188, 2);
  assert.ok(mini.rise > 27 && mini.rise < 60, `${mini.rise}`); // 28 on its own, more when it carries jump speed
  const push = bounce(60); assert.ok(push.a.last('wall push')); near(push.vel[2], 258, 2);
  assert.ok(bounce(20, { forward: 1 }).vel[2] < 60, 'holding forward keeps you at the wall');
});

// Mantle a 90 hu ledge, press jump `lead` ticks before it ends and crouch `gap` ticks after that.
function glide(lead, gap, P = defaults()) {
  const a = sim({ P, brushes: [floor(), box(0, 0, -400, 400, 90, 200)] }); let end = null;
  a.run(200, (s, i) => {
    if (s.mantle && end === null) end = s.tick + Math.round(P.mantleTime * 60);
    const t = end === null ? null : s.tick + 1 - (end - lead);
    return fwd({ jumpPressed: i === 45 || t === 0, crouch: t !== null && t >= gap && t < gap + 20 });
  });
  return a;
}

test('superglide needs jump then crouch one tick later, inside the window', () => {
  const ok = glide(4, 1).last('superglide');
  assert.ok(ok, 'should glide'); near(ok.speed, 400, 2);
  const why = (...x) => { const a = glide(...x); assert.equal(a.last('superglide'), undefined); return a.last('superglide miss')?.why ?? ''; };
  assert.match(why(4, 0), /same tick/);
  assert.match(why(4, 3), /3 ticks after/);
  assert.match(why(4, -2), /before jumping/);
  assert.match(why(14, 1), /too early/);
  assert.ok(glide(4, 3, { ...defaults(), glideGap: 4 }).last('superglide'), 'lenient setting');
});

test('params.json is up to date (npm run params)', async () => {
  const { readFile } = await import('node:fs/promises');
  const { build } = await import('../scripts/export-params.mjs');
  assert.equal(await readFile(new URL('../params.json', import.meta.url), 'utf8'), build());
});

test('the README example runs', () => {
  const world = new World([box(0, -64, 0, 4000, 64, 4000), box(0, 0, -600, 400, 300, 24)]);
  const params = applyPreset('Titanfall-inspired, multiplayer'), player = createPlayer([0, 1, 0]);
  for (let i = 0; i < 60; i++) step(player, { ...emptyInput(), forward: 1, yaw: 0 }, params, world);
  near(len2(player.vel), 260, 1);
});

test('a player placed exactly on the floor can move and jump', () => {
  const params = applyPreset('Titanfall-inspired, multiplayer'), player = createPlayer();
  const world = new World([box(0, -64, 0, 4000, 64, 4000)]);
  for (let i = 0; i < 60; i++) step(player, { ...emptyInput(), forward: 1 }, params, world);
  assert.ok(player.grounded && player.pos[2] < -100, `stuck at ${player.pos}`);
  step(player, { ...emptyInput(), forward: 1, jumpPressed: true }, params, world);
  assert.ok(player.vel[1] > 100);
});

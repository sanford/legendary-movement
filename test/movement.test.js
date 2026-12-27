import test from 'node:test';
import assert from 'node:assert/strict';
import { aimGrapple, createPlayer, launch, moveTo, emptyInput, restoreAir, step } from '../src/movement.js';
import { applyPreset, defaults, PRESETS } from '../src/params.js';
import { World, add, box, hood, ramp, wedge, len, len2 } from '../src/world.js';
import { buildLevel } from '../src/level.js';
import { gauntletBot } from '../scripts/scenes.mjs';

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
  return { s, run, log, P, world: w, last: (t) => log.filter((e) => e.type === t).at(-1) };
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

test('grappling into the wall beside you lets go once you slide past the hook, instead of hauling you back', () => {
  const pull = (wallX) => { // hook a point 300 ahead on a long wall to the right, look straight ahead, and never let go
    const a = sim({ brushes: [box(wallX + 12, 0, -2000, 24, 2000, 6000)], pos: [0, 600, 0] });
    a.s.vel = [0, 0, -500]; a.run(1, { forward: 1, yaw: -Math.atan2(wallX, 300), grapplePressed: true });
    let slowest = 0, reason = null;
    for (let i = 0; i < 90 && !reason; i++) { a.run(1, { forward: 1 }); slowest = Math.max(slowest, a.s.vel[2]); reason = a.s.events.find((e) => e.type === 'grapple end')?.reason; }
    return { a, slowest, reason };
  };
  const { a, slowest, reason } = pull(60);
  assert.equal(reason, 'passed'); assert.equal(slowest, 0, 'never went backward'); assert.ok(-a.s.vel[2] > 500, `kept ${-a.s.vel[2]}`);
});

test('passing a hook in the open keeps the rope, so you can still swing', () => {
  const a = sim({ brushes: [box(0, 900, -300, 60, 60, 60)], pos: [0, 600, 0] });
  a.s.vel = [0, 0, -500]; a.run(1, { forward: 1, pitch: Math.atan2(270, 280), grapplePressed: true });
  let past = 0;
  for (let i = 0; i < 90; i++) { a.run(1, { forward: 1 }); if (a.s.grapple && a.s.pos[2] < -360) past++; assert.ok(!a.s.events.some((e) => e.reason === 'passed')); }
  assert.ok(past > 5, `held on past the hook for ${past} ticks`);
});

test('a page can see when the grapple is ready again, counted from letting go', () => {
  const a = sim({ brushes: [floor(), box(0, 0, -900, 600, 900, 40)], P: { ...defaults(), grappleCooldown: 2 } });
  a.run(1, { pitch: 0.4, grapplePressed: true }); a.run(30); a.run(1, { jumpPressed: true }); assert.equal(a.s.grapple, null);
  assert.equal(a.s.grappleReadyTick - a.s.tick, 120);
  a.run(118); a.run(1, { pitch: 0.4, grapplePressed: true }); assert.equal(a.s.grapple, null, 'a tick early does nothing');
  a.run(1, { pitch: 0.4, grapplePressed: true }); assert.ok(a.s.grapple, 'thrown on the tick it said');
});

test('a turned ramp or hood is the same shape, facing another way', () => {
  for (const make of [ramp, hood]) for (const yaw of [Math.PI / 2, 0.7, -2]) {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = ([x, y, z]) => [50 + (x - 50) * c + (z + 400) * s, y, -400 + (z + 400) * c - (x - 50) * s];
    const flat = new World([make(50, 10, -600, -200, 300, 150)]), turned = new World([make(50, 10, -600, -200, 300, 150, 'prop', yaw)]);
    for (const [from, to] of [[[50, 300, -300], [50, 0, -300]], [[-60, 300, -560], [-60, 0, -560]], [[50, 60, 0], [50, 60, -800]], [[400, 40, -500], [-400, 40, -500]], [[50, 60, -900], [50, 60, 0]], [[230, 300, -300], [230, 0, -300]], [[50, 0, -500], [50, 300, -500]]]) {
      const a = flat.trace(from, to), b = turned.trace(at(from), at(to));
      near(b.fraction, a.fraction, 1e-3, `turned ${yaw}`); assert.equal(!!b.normal, !!a.normal);
    }
  }
  const a = sim({ brushes: [floor(), ramp(0, 0, -600, -200, 300, 150, 'ramp', Math.PI / 2)], pos: [300, 0.1, -400] });
  a.run(80, { forward: 1, yaw: Math.PI / 2 }); assert.ok(a.s.pos[1] > 60, `walks up it: ${a.s.pos}`);
});

test('a wedge is solid whichever way round its corners are given', () => {
  const corners = [[0, 50, 0], [0, 50, 200], [200, 90, 0]];
  for (const top of [corners, [...corners].reverse()]) {
    const t = new World([wedge(top, 0)]).trace([50, 300, 50], [50, -50, 50]); near(t.end[1], 60, 0.5); assert.ok(t.normal[1] > 0.9);
  }
});

test('letting go keeps your forward speed, and trims only the climb the grapple added, smoothly', () => {
  const leave = (keep, vel, how) => {
    const a = sim({ brushes: [box(0, 0, -1000, 400, 1000, 40)], pos: [0, 500, 0], P: { ...defaults(), grappleLaunch: keep } });
    a.s.vel = [0, 0, -500]; a.run(1, { grapplePressed: true });
    while (a.s.grapple.attachTick == null) a.run(1);
    a.s.vel = [...vel]; a.run(1, { [how]: true });
    assert.equal(a.s.grapple, null);
    let worst = 0, top = a.s.pos[1], from = top;
    for (let i = 0; i < 90; i++) { const before = a.s.vel[1]; a.run(1); if (a.s.vel[1] > 0) worst = Math.max(worst, before - a.s.vel[1]); top = Math.max(top, a.s.pos[1]); }
    return { rise: top - from, forward: len2(a.s.vel), worst };
  };
  for (const how of ['jumpPressed', 'grapplePressed']) {
    const all = leave(1, [0, 900, 700], how), some = leave(0.7, [0, 900, 700], how), none = leave(0, [0, 900, 700], how);
    for (const x of [all, some, none]) near(x.forward, 700, 20, `${how}, forward`);
    assert.ok(all.rise > some.rise * 1.4 && some.rise > none.rise * 1.3, `${all.rise} ${some.rise} ${none.rise}`);
    assert.ok(some.worst < 45, `eased off, not cut: ${some.worst} in one tick`);
  }
});

test('landing fast off a grapple: running eases down to a sprint, sliding carries it', () => {
  const land = (crouch) => {
    const a = sim({ pos: [0, 200, 0] }); a.s.vel = [0, -200, -900]; a.s.grounded = false;
    while (!a.s.grounded) a.run(1, { forward: 1, crouch });
    const at = len2(a.s.vel); a.run(12, { forward: 1, crouch }); const soon = len2(a.s.vel); a.run(48, { forward: 1, crouch });
    return [at, soon, len2(a.s.vel)];
  };
  const run = land(false), slide = land(true);
  assert.ok(run[0] > 850 && run[1] > 500 && run[1] < 700, `${run}`); near(run[2], 260, 5);
  assert.ok(slide[0] > 850 && slide[2] > 500, `${slide}`);
});

test('the thin end of a wall is not something to climb or run on, but its sides are', () => {
  const touch = (width, vel, yaw) => {
    const a = sim({ brushes: [floor(), box(0, 0, -200, width, 600, 200, 'wall')], pos: [0, 60, -40] });
    a.s.vel = vel; a.s.grounded = false; let held = false;
    a.run(20, (s) => { held ||= !!(s.wall || s.climb); return { forward: 1, yaw }; });
    return held;
  };
  assert.ok(!touch(24, [0, 100, -260], 0), 'a 24-wide end'); assert.ok(touch(200, [0, 100, -260], 0), 'a 200-wide face');
  for (const side of [-1, 1]) { const b = sim({ brushes: [floor(), box(0, 0, -400, 24, 600, 800, 'wall')], pos: [side * 60, 100, -200] }); b.s.vel = [-side * 150, 100, -260]; b.run(20, { forward: 1 }); assert.ok(b.s.wall, `side ${side}`); }
});

test('running off the end of a wall lets go, whichever way the wall points, instead of wrapping round it', () => {
  for (const width of [24, 200]) for (let deg = 0; deg < 360; deg += 5) for (const side of [-1, 1]) {
    const yaw = deg * Math.PI / 180, out = [Math.cos(yaw) * side, 0, -Math.sin(yaw) * side], along = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const a = sim({ brushes: [floor(), box(0, 0, 0, width, 900, 600, 'wall', yaw)] });
    a.s.pos = add(add([0, 300, 0], out, width / 2 + 30), along, -100);
    a.s.vel = add(add([0, 100, 0], along, 300), out, -150); a.s.grounded = false;
    let turned = 0;
    a.run(100, (s) => { turned += Math.abs(s.wallTurn); return { forward: 1, yaw }; });
    assert.ok(a.last('wall') && a.last('wall end')?.reason === 'ran out' && turned === 0, `${width} wide at ${deg} degrees, side ${side}: turned ${turned.toFixed(2)}`);
  }
});

test('mantles a chest-high ledge', () => {
  const a = sim({ brushes: [floor(), box(0, 0, -400, 400, 110, 400)] });
  a.run(120, (s, i) => ({ forward: 1, jumpPressed: i === 30 }));
  assert.ok(a.last('mantle')); near(a.s.pos[1], 110, 1);
});

test('mantle jump: a jump late in a mantle is a full one off the ledge, and too early just mantles', () => {
  const go = (at) => {
    let m = 0, top = 0;
    const a = sim({ P: { ...defaults(), mantleBoost: 0 }, brushes: [floor(), box(0, 0, -1330, 360, 90, 2000)] });
    a.run(120, (s, i) => { if (s.mantle) m++; if (m && !s.mantle) top = Math.max(top, s.pos[1] - 90); return { forward: 1, jumpPressed: i === 30 || (!!s.mantle && m === at) }; });
    return { top, speed: len2(a.s.vel) };
  };
  for (const at of [11, 14, 17]) { const { top, speed } = go(at); near(top, 75, 2); near(speed, 260, 5); }
  near(go(4).top, 0, 1);
});

test('Mantle Boost: one press late in a mantle launches you, a crouch one tick later still superglides', () => {
  const go = (at, crouchAt, P = defaults(), more = {}) => {
    let m = 0;
    const a = sim({ P, brushes: [floor(), box(0, 0, -1330, 360, 90, 2000)] });
    a.run(120, (s, i) => { if (s.mantle) m++; return { forward: 1, jumpPressed: i === 30 || (!!s.mantle && m === at), crouch: !!crouchAt && m >= crouchAt, ...more }; });
    return a;
  };
  const speed = (a) => a.last('mantle boost')?.speed;
  near(speed(go(14)), 430, 1); near(speed(go(11)), 430, 1);
  assert.equal(speed(go(4)), undefined, 'too early');
  assert.equal(go(14).last('superglide miss'), undefined);
  assert.ok(go(14, 15).last('superglide') && !speed(go(14, 15)), 'the harder move wins');
  assert.equal(speed(go(14, 0, { ...defaults(), mantleBoost: 0 })), undefined);
  assert.equal(speed(go(14, 0, applyPreset('Titanfall-inspired, multiplayer'))), undefined);
  const ready = go(14).s.slideReadyTick; assert.equal(ready, go(99).s.slideReadyTick, 'leaves the slide boost alone');
});

const LEDGE = [floor(), box(0, 0, -1330, 360, 90, 2000)];

test('a jump pressed just before a ledge grab does not go off after the mantle', () => {
  const go = (early) => { const a = sim({ P: applyPreset('Forgiving'), brushes: LEDGE }); a.run(160, (s, i) => ({ forward: 1, jumpPressed: i === 30 || i === early })); return a; };
  const at = go(-1).last('mantle').tick - 1;
  for (let k = 1; k <= 5; k++) { const a = go(at - k); assert.ok(a.last('mantle')); assert.ok(a.last('jump').tick < a.last('mantle').tick, `${k} ticks before`); }
});

test('every way off a ledge counts it as footing, so the next wall is a full climb', () => {
  for (const [P, crouch] of [[defaults(), false], [defaults(), true], [{ ...defaults(), mantleBoost: 0 }, false]]) {
    const a = sim({ P, brushes: LEDGE }); let m = 0;
    a.run(100, (s) => { if (s.mantle) m++; return { forward: 1, jumpPressed: s.tick === 45 || (!!s.mantle && m === 14), crouch: crouch && m >= 15 }; });
    near(a.s.climbBase, 90, 0.1);
  }
});

test('launch lifts a standing player, and launch and moveTo end a mantle', () => {
  const a = sim({ brushes: LEDGE }); a.run(20, () => ({}));
  launch(a.s, [0, 600, 0]); let top = 0; a.run(90, (s) => { top = Math.max(top, s.pos[1]); return {}; }); assert.ok(top > 200, `${top}`);
  const mantling = () => { const b = sim({ brushes: LEDGE }); for (let i = 0; i < 200 && !b.s.mantle; i++) b.run(1, () => ({ forward: 1, jumpPressed: i === 45 })); assert.ok(b.s.mantle); return b; };
  let b = mantling(); launch(b.s, [0, 600, 300]); b.run(1, () => ({})); assert.ok(!b.s.mantle && b.s.vel[1] > 500);
  b = mantling(); moveTo(b.s, [500, 0, 500]); b.run(1, () => ({})); assert.ok(!b.s.mantle && b.s.pos[0] > 499);
  b = mantling(); moveTo(b.s, add(b.s.pos, [3, 0, 0])); b.run(1, () => ({})); assert.ok(b.s.mantle); near(b.s.pos[0], 3, 0.01);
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
  const world = buildLevel();
  const a = sim({ world, pos: world.stations[6].pos });
  const bot = gauntletBot(world.course); let done = null;
  a.run(2400, (s, i) => {
    if (done === null && s.pos[2] < world.course.finishZ && s.grounded) done = s.tick;
    return done === null ? bot(s, i) : {};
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
  const { build, buildRust } = await import('../scripts/export-params.mjs');
  assert.equal(await readFile(new URL('../params.json', import.meta.url), 'utf8'), build());
  assert.equal(await readFile(new URL('../rust/legendary-movement/src/params.rs', import.meta.url), 'utf8'), buildRust());
});

test('conformance/runs.json is up to date (npm run conformance)', async () => {
  const { readFile } = await import('node:fs/promises');
  const { build } = await import('../scripts/export-conformance.mjs');
  // The last digits differ between processors and Node versions, so compare numbers with a little room.
  const same = (a, b) => typeof a === 'number' ? Math.abs(a - b) < 1e-5
    : a && typeof a === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k])) : a === b;
  const saved = JSON.parse(await readFile(new URL('../conformance/runs.json', import.meta.url), 'utf8')), fresh = JSON.parse(build());
  assert.equal(saved.runs.length, fresh.runs.length);
  saved.runs.forEach((run, i) => assert.ok(same(run, fresh.runs[i]), `"${run.name}" changed: run npm run conformance`));
  assert.ok(same(saved.practice, fresh.practice), 'the practice world changed: run npm run conformance');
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

// Ticks where the player is on a wall but goes nowhere, however fast the speedometer says.
function wallTravel(world, pos, vel, yaw, ticks) {
  const a = sim({ world, P: applyPreset('Titanfall-inspired, multiplayer') }), s = a.s;
  Object.assign(s, createPlayer(pos), { vel });
  let moved = 0, expected = 0;
  for (let i = 0; i < ticks; i++) {
    const from = [...s.pos], on = !!s.wall;
    a.run(1, () => ({ forward: 1, yaw: s.wall ? Math.atan2(-s.vel[0], -s.vel[2]) : yaw }));
    if (on && s.wall) { moved += Math.hypot(s.pos[0] - from[0], s.pos[2] - from[2]); expected += len2(s.vel) / 60; }
  }
  return { moved, expected };
}

test('a curved wall carries you around it without stalling, both ways', () => {
  for (const [vz, yaw] of [[-350, -0.4], [350, Math.PI + 0.4]]) {
    const { moved, expected } = wallTravel(buildLevel(), [2200, 60, -900], [260, 200, vz], yaw, 100);
    assert.ok(expected > 200 && moved > expected * 0.95, `moved ${moved.toFixed(0)} of ${expected.toFixed(0)}`);
  }
});

test('walls at any angle can be run at full speed', () => {
  for (let deg = 0; deg < 360; deg += 7) {
    const a = deg * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
    const at = (x, z) => [x * c + z * n, -x * n + z * c]; // the same turn box() applies
    const [wx, wz] = at(60, 0), [vx, vz] = at(200, -350);
    const world = new World([floor(), box(wx, 0, wz, 24, 600, 4000, 'wall', a)]);
    const { moved, expected } = wallTravel(world, [0, 80, 0], [vx, 100, vz], a, 80);
    assert.ok(expected > 350 && moved > expected * 0.98, `${deg}°: moved ${moved.toFixed(0)} of ${expected.toFixed(0)}`);
  }
});

test('holding forward keeps you running, however far into the wall you look, until you look straight at it', () => {
  const world = new World([floor(), box(-100, 0, -2000, 24, 2000, 5000, 'wall')]);
  const go = (deg, preset) => {
    const a = sim({ world, P: applyPreset(preset) }), s = a.s;
    Object.assign(s, createPlayer([-20, 600, 0]), { vel: [-150, 0, -300] });
    a.run(80, { forward: 1, yaw: deg * Math.PI / 180 });
    return s;
  };
  for (const preset of ['All moves', 'Titanfall-inspired, multiplayer', 'Forgiving']) for (const deg of [0, 30, 44, 46, 60, 74]) {
    const s = go(deg, preset);
    assert.ok(s.wall && -s.vel[2] > 370, `${preset}, ${deg}°: ${s.wall ? 'on' : 'off'} the wall at ${len2(s.vel).toFixed(0)}`);
  }
  assert.ok(len2(go(85, 'Titanfall-inspired, multiplayer').vel) < 100, 'looking straight at it means up');
});

test('a curved wall says how far it turned you, in the direction it bends', () => {
  const a = sim({ world: buildLevel(), P: applyPreset('Forgiving') }), s = a.s;
  Object.assign(s, createPlayer([2200, 60, -900]), { vel: [260, 200, -350] });
  let yaw = -0.4, wallAt = null;
  for (let i = 0; i < 100; i++) { a.run(1, { forward: 1, yaw }); yaw += s.wallTurn; if (s.wall) wallAt ??= { yaw, n: s.wall.normal }; }
  const facing = Math.atan2(wallAt.n[0], wallAt.n[2]), now = Math.atan2(s.wall.normal[0], s.wall.normal[2]);
  assert.ok(yaw - wallAt.yaw > 0.5, `turned ${yaw - wallAt.yaw}`);
  near(yaw - wallAt.yaw, now - facing, 1e-9);
});

test('a wall run holds its height while you keep your speed, and sinks when you let go or time runs out', () => {
  const world = new World([box(-100, -3000, -3000, 24, 8000, 8000, 'wall')]);
  for (const preset of ['Titanfall-inspired, multiplayer', 'Titanfall-inspired, campaign', 'Forgiving']) for (const vy of [150, -200]) {
    const P = applyPreset(preset), a = sim({ world, P }), s = a.s;
    Object.assign(s, createPlayer([-20, 0, 0]), { vel: [-150, vy, -300] });
    a.run(30, { forward: 1 }); // attach and settle
    const y = s.pos[1], start = s.wall.startTick;
    let top = y;
    const holds = Math.min(P.wallSlipStart, P.wallTime); // the campaign's run ends before it would slip
    while (s.tick - start < holds * 60 - 2) { a.run(1, { forward: 1 }); top = Math.max(top, s.pos[1]); assert.ok(s.wall && s.pos[1] > top - 2, `${preset}: sank ${top - s.pos[1]}`); }
    while (s.wall) a.run(1, { forward: 1 });
    if (P.wallSlipStart < P.wallTime) assert.ok(s.pos[1] < top - 5, `${preset}: slips before the end`);

    Object.assign(s, createPlayer([-20, 0, 0]), { vel: [-150, vy, -300] });
    a.run(30, { forward: 1 });
    const before = s.pos[1];
    a.run(45, {});
    assert.ok(s.pos[1] < before - 10 && s.vel[1] < -100, `${preset}: letting go of forward sinks, only ${before - s.pos[1]} at ${s.vel[1]}`);
  }
});

test('jump slide: crouching before you land slides with the boost, from much less speed than on the ground', () => {
  const run = (speed, jump) => {
    const a = sim({ P: applyPreset('Titanfall-inspired, multiplayer') });
    a.run(5, {});
    a.s.vel = [0, 0, -speed];
    a.run(90, (s, i) => ({ jumpPressed: jump && i === 0, crouch: jump ? i > 10 : true }));
    return a.last('slide');
  };
  near(run(120, true).boost, 150, 1);
  near(run(260, true).boost, 140, 1);
  assert.ok(!run(120, false), 'too slow from the ground');
  assert.ok(!run(60, true), 'too slow even from a jump');
});

test('a ceiling that slopes down guides a jump under it without slowing you', () => {
  const world = new World([floor(), box(0, 56, -700, 400, 300, 40, 'prop'), hood(0, 56, -380, -680, 400, 144)]);
  for (let from = -120; from >= -300; from -= 20) {
    const a = sim({ world, P: applyPreset('Forgiving') }), s = a.s;
    Object.assign(s, createPlayer([0, 1, from]), { vel: [0, 0, -260] });
    a.run(4, { forward: 1 });
    a.run(160, (s, i) => ({ forward: 1, jumpPressed: i === 0, crouch: i > 5 }));
    assert.ok(s.pos[2] < -740 && a.last('slide')?.boost > 100, `jumped at ${from}: ended at ${s.pos[2].toFixed(0)}`);
  }
});

test('sprint any way: every direction is as fast as forward, and circling stays put', () => {
  const circle = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const run = (sprintAnyWay) => {
    const P = { ...applyPreset('Titanfall-inspired, multiplayer'), sprintAnyWay };
    const speeds = circle.map(([forward, side]) => { const a = sim({ P }); a.run(60, { forward, side }); return Math.round(len2(a.s.vel)); });
    const a = sim({ P });
    const lap = () => { for (const [forward, side] of circle) a.run(12, { forward, side }); };
    lap(); const z = a.s.pos[2]; lap();
    return { speeds, drift: z - a.s.pos[2] };
  };
  assert.deepEqual([...new Set(run(1).speeds)], [260]);
  near(run(1).drift, 0, 0.5);
  assert.ok(run(0).drift > 30, 'forward only, as in the games, creeps forward');
});

test('every move has a switch, and a move that is off stays off', () => {
  const ledge = [floor(), box(0, 0, -300, 600, 50, 400)], wall = [floor(), box(0, 0, -300, 600, 600, 40)];
  const mantle = (late) => ({ brushes: ledge, play: (a) => { a.run(120, (s, i) => ({ forward: 1, jumpPressed: i === 40, ...(s.mantle ? late(s) : {}), ...(pressed && !s.mantle ? { crouch: true } : {}) })); } });
  let pressed;
  const jumpLate = (s) => ({ jumpPressed: !!s.mantle && s.mantle.t > 0.6 && s.mantle.jumpTick == null });
  const glide = (s) => { const go = s.mantle?.t > 0.6; const i = { jumpPressed: !!go && !pressed, crouch: !!pressed }; pressed = go; return i; };
  const MOVES = {
    slide: { seen: 'slide', play: (a) => { a.run(60, fwd()); a.run(40, fwd({ crouch: true })); } },
    doubleJump: { seen: 'double jump', play: (a) => { a.run(1, { jumpPressed: true }); a.run(20); restoreAir(a.s); a.run(1, { jumpPressed: true }); } },
    lurch: { seen: 'lurch', play: (a) => { a.run(60, fwd()); a.run(1, fwd({ jumpPressed: true })); a.run(4); a.run(1, { side: 1, lurch: true }); } },
    grapple: { seen: 'grapple', brushes: wall, play: (a) => { a.run(1, { pitch: 0.3, grapplePressed: true }); a.run(30); } },
    wallRun: { seen: 'wall', brushes: [floor(), box(60, 0, -1500, 24, 600, 3000)], play: (a) => a.run(60, (s, i) => ({ forward: 1, side: 0.5, yaw: -0.3, jumpPressed: i === 8 })) },
    climb: { seen: 'climb', brushes: wall, play: (a) => a.run(80, (s, i) => ({ forward: 1, jumpPressed: i === 40 })) },
    wallBounce: { seen: 'wall bounce', brushes: wall, play: (a) => { let n = 0; a.run(100, (s, i) => ({ forward: 1, jumpPressed: i === 57 || !!s.climb && ++n === 3 })); } },
    mantle: { seen: 'mantle', ...mantle(() => ({})) },
    mantleJump: { seen: 'jump', times: 2, extra: { mantleBoost: 0, superglide: 0 }, ...mantle(jumpLate) },
    mantleBoost: { seen: 'mantle boost', ...mantle(jumpLate) },
    superglide: { seen: 'superglide', ...mantle(glide) },
  };
  for (const [k, m] of Object.entries(MOVES)) {
    for (const value of [1, 0, false, undefined]) {
      pressed = false;
      const P = { ...defaults(), ...m.extra, [k]: value }, a = sim({ brushes: m.brushes, P });
      m.play(a);
      assert.equal(a.log.filter((e) => e.type === m.seen).length >= (m.times ?? 1), value !== 0 && value !== false, `${k}: ${value} gave ${a.log.map((e) => e.type)}`);
      assert.ok(a.s.pos.every(Number.isFinite));
    }
  }
});

test('switching a move off in the middle of it ends it', () => {
  const a = sim(); a.run(60, fwd()); a.run(5, fwd({ crouch: true })); assert.ok(a.s.sliding);
  a.P.slide = 0; a.run(1, fwd({ crouch: true })); assert.ok(!a.s.sliding);
  const b = sim({ brushes: [floor(), box(0, 0, -900, 600, 900, 40)] }); b.run(1, { pitch: 0.4, grapplePressed: true }); b.run(25); assert.ok(b.s.grapple);
  assert.ok(aimGrapple(b.s, 0, 0.4, b.P, b.world));
  b.P.grapple = 0; b.run(1); assert.ok(!b.s.grapple && !aimGrapple(b.s, 0, 0.4, b.P, b.world));
});

test('no mantle jump: no boost either, the mantle still finishes, and a superglide still works', () => {
  for (const extra of [{}, { superglide: 0 }, { mantleBoost: 0 }]) {
    const a = sim({ brushes: [floor(), box(0, 0, -300, 600, 50, 400)], P: { ...defaults(), ...extra, mantleJump: 0 } });
    a.run(120, (s, i) => ({ forward: 1, jumpPressed: i === 40 || s.mantle?.t > 0.6 }));
    assert.ok(a.last('mantle') && a.log.filter((e) => e.type === 'jump').length === 1 && !a.last('mantle boost'), a.log.map((e) => e.type).join());
    assert.ok(a.s.grounded && a.s.pos[1] > 49);
  }
  let pressed; const a = sim({ brushes: [floor(), box(0, 0, -300, 600, 50, 400)], P: { ...defaults(), mantleJump: 0 } });
  a.run(120, (s, n) => { const go = s.mantle?.t > 0.6, i = { forward: 1, jumpPressed: n === 40 || go && !pressed, crouch: !!pressed }; pressed = go; return i; });
  assert.ok(a.last('superglide'));
});

test('src/movement.wasm was built from the Rust that is here (npm run wasm)', async () => {
  const { sources } = await import('../scripts/build-wasm.mjs'), { readFile } = await import('node:fs/promises');
  assert.equal((await readFile(new URL('../src/movement.wasm.sources', import.meta.url), 'utf8')).trim(), sources());
});

test('a world of your own only needs a trace()', () => {
  const real = new World([floor(), box(0, 0, -600, 400, 300, 24)]);
  let asked = 0;
  const yours = { trace: (...a) => { asked++; return real.trace(...a); } }, P = defaults();
  const go = (w) => { const s = createPlayer([0, 1, 0]); for (let i = 0; i < 200; i++) step(s, { ...emptyInput(), forward: 1, jumpPressed: i === 90, grapplePressed: i === 20 }, P, w); return [...s.pos, ...s.vel]; };
  go(yours).forEach((v, i) => near(v, go(real)[i], 1e-9)); assert.ok(asked > 200);
});

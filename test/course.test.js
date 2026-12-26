import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_RULES, PART, PATH, buildCourse, route } from '../src/course.js';
import { createRace, updateRace } from '../src/race.js';
import { createPlayer, emptyInput, forwardVec, step } from '../src/movement.js';
import { len2 } from '../src/world.js';
import { along, locate } from '../src/path.js';
import { playCourse, safeBot } from '../scripts/course-bot.mjs';

const world = buildCourse(), { sections, start } = world.course;

for (const boost of [false, true]) test(`the ${boost ? 'mantle boost' : 'careful'} line finishes three laps in a row, 65 to 90 seconds each`, () => {
  const { events, race } = playCourse(world, safeBot(world, { boost }), { laps: 3, seconds: 300, stopOnFall: true });
  assert.equal(race.lap, 3, `last event ${JSON.stringify(events.at(-1))}`);
  for (const l of events.filter((e) => e.type === 'lap')) {
    assert.ok(l.time > 65 && l.time < 90, `lap took ${l.time}`);
    assert.equal(l.splits.length, sections.length);
    assert.ok(Math.abs(l.splits.reduce((a, b) => a + b, 0) - l.time) < 1e-9);
  }
});

for (const [move, section] of [['crouch', 1], ['wall run', 2], ['wall kick', 3]])
  test(`section ${section + 1} needs the ${move}`, () => {
    const { race, events } = playCourse(world, safeBot(world, { without: [move] }), { seconds: 90 });
    assert.equal(race.section, section, `reached ${race.section}: ${JSON.stringify(events.slice(-2))}`);
  });

/** Carry a player through the gates in the given order, by position alone. */
function visit(order) {
  const race = createRace(world.course), laps = [];
  for (const i of order) {
    const { at, yaw } = sections[i], f = forwardVec(yaw);
    const side = (d) => at.map((v, k) => v + f[k] * d);
    laps.push(...updateRace(race, side(-5), { pos: side(5) }).filter((e) => e.type === 'lap'));
  }
  return laps.length;
}

test('a lap counts only with every section, in order', () => {
  const all = sections.map((_, i) => i);
  assert.equal(visit([...all, 0]), 1);
  for (const skip of all.slice(1)) assert.equal(visit([...all.filter((i) => i !== skip), 0]), 0, `skipped ${skip}`);
  assert.equal(visit([0, 0, 0]), 0);
  assert.equal(visit([...all].reverse().concat(0)), 0);
});

test('going backwards over a line, or past its end, does not count', () => {
  const race = createRace(world.course), { at } = sections[0];
  assert.deepEqual(updateRace(race, [0, 0, at[2] - 5], { pos: [0, 0, at[2] + 5] }), []);
  assert.deepEqual(updateRace(race, [500, 0, at[2] + 5], { pos: [500, 0, at[2] - 5] }), []);
  assert.equal(race.section, -1);
});

test('falling returns you to the section you were in, with the clock running', () => {
  for (const [i, s] of sections.entries()) {
    const race = Object.assign(createRace(world.course), { section: i, time: 10 });
    const [fall] = updateRace(race, s.spawn, { pos: [s.spawn[0], s.fallY - 1, s.spawn[2]] });
    assert.equal(fall.type, 'fall');
    assert.deepEqual(fall.spawn.pos, s.spawn);
    assert.ok(race.time > 10 && race.section === i && race.falls === 1);
  }
});

test('every spawn point stands on solid ground, just past its own line', () => {
  for (const [i, s] of sections.entries()) {
    const down = world.trace(s.spawn, [s.spawn[0], s.spawn[1] - 4, s.spawn[2]], [-16, 0, -16], [16, 72, 16]);
    assert.ok(down.normal?.[1] === 1 && !down.startSolid, s.name);
    const f = forwardVec(s.yaw), past = (s.spawn[2] - s.at[2]) * f[2];
    assert.ok(i === 0 || (past > 0 && past < 60), `${s.name} spawns ${past} past its line`);
  }
  assert.equal(world.trace(start.pos, start.pos, [-16, 0, -16], [16, 72, 16]).startSolid, false);
});

/** Hold W on a wall, with the view following the bend. */
function ride(pos, vel, yaw, { off = 0, follow = 1, ticks = 300, until = () => false } = {}) {
  const s = createPlayer(pos); s.vel = vel; yaw += off;
  let ran = 0, best = 0, slowest = 1e9;
  for (let i = 0; i < ticks && !until(s); i++) {
    step(s, { ...emptyInput(), forward: 1, yaw }, COURSE_RULES, world);
    yaw += s.wallTurn * follow;
    if (s.wall) { ran++; best = Math.max(best, len2(s.vel)); if (ran > 45) slowest = Math.min(slowest, len2(s.vel)); }
  }
  return { s, ran, best, slowest };
}

test('holding only W carries you round the first bend, the S-curve and the broken wall at full speed, with the view following or not', () => {
  // where you are just after jumping at each wall, and which way you look
  for (const [name, pos, vel, look] of [['first bend', [-60, -330, -3930], [-150, 250, -260], 0], ['S-curve', [1540, 10, 1130], [-150, 250, 260], -Math.PI], ['broken wall', [2860, 1160, 6910], [150, 250, 260], -Math.PI]])
    for (const follow of [0, 1]) for (const off of [-0.2, 0, 0.17]) {
      const { ran, best, slowest } = ride(pos, vel, look, { off, follow, ticks: 115 });
      assert.ok(ran > 70 && best > 400 && slowest > 380, `${name}: ran ${ran} ticks, best ${best.toFixed(0)}, slowest ${slowest.toFixed(0)}, off ${off}, follow ${follow}`);
    }
});

test("holding only W off the end of the first bend's wall drops you on the island", () => {
  const { s } = ride([-60, -330, -3930], [-150, 250, -260], 0, { until: (p) => p.grounded });
  const at = route(s.pos);
  assert.ok(s.grounded && at.part === PART.bend && at.deg > 79 && at.deg < 109, `ended at ${s.pos.map(Math.round)}`);
});

test('the S-curve and the broken wall have no floor: holding W without jumping across ends in a fall', () => {
  for (const [pos, vel, section] of [[[1540, 10, 1130], [-150, 250, 260], 6], [[2860, 1160, 6910], [150, 250, 260], 9]]) {
    const { s } = ride(pos, vel, -Math.PI, { ticks: 900, until: (p) => p.grounded || p.pos[1] < sections[section].fallY });
    assert.ok(s.pos[1] < sections[section].fallY, `${sections[section].name}: ended at ${s.pos.map(Math.round)}`);
  }
});

test('the big gap: hooking the beam and holding on gets you across, jumping alone never does', () => {
  const P = COURSE_RULES, spawn = world.course.sections[5].spawn, [beam] = world.course.targets;
  const go = (speed, { fire, doubleJump, then = 1 }) => {
    const s = createPlayer(spawn); s.vel = [0, 0, speed];
    let air = 0, hooked = false;
    for (let i = 0; i < 600 && s.pos[1] > -580; i++) {
      const input = { ...emptyInput(), forward: 1, yaw: -Math.PI };
      if (air) air++; else if (s.pos[2] > -775) { input.jumpPressed = true; air = 1; }
      if (air === fire) { input.pitch = Math.atan2(beam[1] - s.pos[1] - 60, beam[2] - s.pos[2]); input.grapplePressed = true; }
      if (air === doubleJump) input.jumpPressed = true;
      hooked ||= !!s.grapple;
      if (hooked && !s.grapple) input.forward = then;
      step(s, input, P, world);
      if (s.grounded && s.pos[2] > -70) return true;
    }
    return false;
  };
  for (const speed of [260, 400]) {
    for (const fire of [3, 10, 20, 30, 40]) for (const then of [1, 0]) assert.ok(go(speed, { fire, then }), `hook ${fire} ticks after jumping at ${speed}, then ${then ? 'hold' : 'let go of'} forward`);
    for (let doubleJump = 5; doubleJump < 70; doubleJump += 5) assert.ok(!go(speed, { doubleJump }), `double jump at ${doubleJump} from ${speed}`);
  }
});

test('the big gap has a slow way round without the grapple, and the grapple beats it', () => {
  const time = (without) => {
    const { events } = playCourse(world, safeBot(world, { without }), { stopOnFall: true });
    const at = (n) => events.find((e) => e.type === 'section' && e.section === n)?.tick;
    assert.ok(at(6), `not across without ${without}: ${JSON.stringify(events.at(-1))}`);
    return (at(6) - at(5)) / 60;
  };
  const fast = time([]), slow = time(['grapple']);
  assert.ok(slow - fast >= 0.3, `grapple ${fast.toFixed(2)} s, blocks ${slow.toFixed(2)} s`);
  console.log(`# big gap: grapple ${fast.toFixed(2)} s, blocks ${slow.toFixed(2)} s`);
});

test('at every low gate, jumping in with crouch held keeps your speed and earns the slide boost', () => {
  const P = COURSE_RULES;
  for (const gate of [-1650, -2100, -2550]) for (let from = 360; from >= 150; from -= 30) for (const late of [3, 12]) {
    const s = createPlayer([0, -399, gate + from + 20]); s.vel = [0, 0, -260];
    let air = 0, boost = 0, slowest = 1e9;
    for (let i = 0; i < 160 && s.pos[2] > gate - 60; i++) {
      if (air) air++; else if (s.grounded && s.pos[2] < gate + from) air = 1;
      step(s, { ...emptyInput(), forward: 1, jumpPressed: air === 1, crouch: air > late }, P, world);
      for (const e of s.events) if (e.type === 'slide') boost = e.boost;
      slowest = Math.min(slowest, len2(s.vel));
    }
    assert.ok(s.pos[2] < gate - 55 && boost > 100 && slowest > 240, `gate ${gate}, from ${from}, crouch after ${late}: z ${s.pos[2].toFixed(0)}, boost ${boost}, slowest ${slowest.toFixed(0)}`);
  }
});

test('curved walls: jump left round the start, double jump right, and you run the back all the way to the island', () => {
  for (const speed of [260, 400]) for (const x of [-184, -230]) for (const jumpZ of [-3640, -3720, -3800, -3870]) for (const again of [15, 22, 30, 38]) {
    const s = createPlayer([x, -399, jumpZ + 40]); s.vel = [0, 0, -speed];
    let air = 0, ran = 0, yaw = 0, kick = 0, climbed = false;
    for (let i = 0; i < 400 && s.pos[1] > -700; i++) {
      if (air) air++; else if (s.pos[2] < jumpZ) air = 1;
      const input = { ...emptyInput(), forward: 1, yaw, side: !air || ran ? 0 : air < again ? -1 : 1, jumpPressed: air === 1 || air === again };
      step(s, input, COURSE_RULES, world);
      climbed ||= !!s.climb;
      if (s.wall) { ran++; yaw += s.wallTurn; kick = Math.max(kick, Math.abs(s.wallTurn)); } else if (ran) break;
    }
    const at = JSON.stringify({ speed, x, jumpZ, again });
    assert.ok(!climbed, `climbed the wall instead: ${at}`);
    assert.ok(ran > 100, `ran for ${ran} ticks: ${at}`);
    assert.ok(kick < 0.18, `the view turned ${kick.toFixed(2)} at once: ${at}`); // two joints at most
  }
});

test('the line closes on itself, and every point on it knows where it is', () => {
  assert.ok(Math.hypot(PATH.end.x - PATH.segs[0].x, PATH.end.z - PATH.segs[0].z) < 1e-6);
  PATH.segs.forEach((g, part) => { for (const k of [0.1, 0.5, 0.9]) for (const left of [-150, 0, 200]) {
    const [x, z] = along(PATH, part, g.len * k, left), at = locate(PATH, [x, 0, z]);
    assert.ok(at.part === part && Math.abs(at.d - g.len * k) < 0.01 && Math.abs(at.left - left) < 0.01, `part ${part}, ${k}, ${left}: ${JSON.stringify(at)}`);
  } });
});

test('falling past the next gate does not count as reaching it', () => {
  for (const [i, s] of sections.entries()) {
    const race = Object.assign(createRace(world.course), { section: (i + sections.length - 1) % sections.length }), f = forwardVec(s.yaw);
    const under = (d) => [s.at[0] + f[0] * d, s.at[1] - 150, s.at[2] + f[2] * d];
    updateRace(race, under(-5), { pos: under(5) });
    assert.notEqual(race.section, i, s.name);
  }
});

test('every face of the course is flat and points outwards', () => {
  for (const b of world.brushes) {
    const pts = b.faces.flatMap((f) => f.pts), mid = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
    for (const f of b.faces) {
      const out = (p) => p.reduce((a, v, k) => a + (v - f.pts[0][k]) * f.n[k], 0);
      assert.ok(out(mid) < 0 && f.pts.every((p) => Math.abs(out(p)) < 0.01), `${b.shape[0]} face ${b.faces.indexOf(f)}`);
    }
  }
});

test('the launch pads: hands off lands both throws, and the ring skips the middle platform', () => {
  const go = (doubleJump) => {
    const s = createPlayer([2800, -59, 2500]), race = Object.assign(createRace(world.course), { section: 7 }), seen = [];
    let air = -1;
    for (let i = 0; i < 700 && race.section === 7; i++) {
      const prev = [...s.pos];
      if (air >= 0) air++;
      step(s, { ...emptyInput(), forward: 1, yaw: -Math.PI, jumpPressed: air === doubleJump }, COURSE_RULES, world);
      for (const e of updateRace(race, prev, s)) { seen.push(e.type); if (e.type === 'launch') air = Math.max(air, 0); }
    }
    return { seen: seen.join(' '), ticks: s.tick };
  };
  const plain = go(), ring = go(30);
  assert.equal(plain.seen, 'boost launch launch section');
  assert.equal(ring.seen, 'boost launch ring section');
  assert.ok(ring.ticks < plain.ticks - 18, `ring ${ring.ticks}, pads ${plain.ticks}`);
});

test('the twin hooks swing you into the slide, never over it, and the slide brings you home', () => {
  const [, ...hooks] = world.course.targets;
  for (const speed of [260, 420]) for (const wait of [3, 12, 25]) for (const jumpZ of [4850, 4770]) {
    const time = [true, false].map((crouch) => {
      const s = createPlayer([1200, 641, 5050]), race = Object.assign(createRace(world.course), { section: 11 });
      s.vel = [0, 0, -speed];
      let air = 0, lap = false;
      for (let i = 0; i < 1200 && !lap; i++) {
        const prev = [...s.pos], r = route(s.pos), input = { ...emptyInput(), forward: 1, yaw: r.yaw - Math.atan(r.left / 200), crouch: crouch && s.pos[2] < 2900 };
        if (s.grounded && ((s.pos[2] < jumpZ && s.pos[2] > 4730) || (s.pos[2] < 3730 && s.pos[2] > 3680))) { input.jumpPressed = true; air = 0; }
        const at = hooks.find((h) => s.pos[2] > h[2] + 40);
        if (!s.grounded && !s.grapple && at && ++air > wait && s.pos[2] > 3000) Object.assign(input, { yaw: Math.atan2(s.pos[0] - at[0], s.pos[2] - at[2]), pitch: Math.atan2(at[1] - s.pos[1] - 60, s.pos[2] - at[2]), grapplePressed: true });
        step(s, input, COURSE_RULES, world);
        const events = updateRace(race, prev, s), where = `speed ${speed}, wait ${wait}, jump at ${jumpZ}, ${s.pos.map(Math.round)}`;
        assert.ok(!events.some((e) => e.type === 'fall'), `fell: ${where}`);
        if (s.pos[2] < 2000 && s.pos[2] > 1200) assert.ok(s.pos[1] < 700, `flew over the slide: ${where}`);
        lap = events.some((e) => e.type === 'lap');
      }
      assert.ok(lap, 'got home');
      return s.tick;
    });
    assert.ok(time[0] < time[1], `slide ${time[0]}, run ${time[1]}`);
  }
});

test('hooks catch a rope, but you fly through them', () => {
  for (const [x, y, z] of world.course.targets) {
    const line = world.trace([x, y, z + 200], [x, y, z - 200]), body = world.trace([x, y, z + 200], [x, y, z - 200], [-16, 0, -16], [16, 72, 16]);
    assert.ok(line.fraction < 1 && line.brush.kind === 'hook' && body.fraction === 1);
  }
});

test('missing the twin hooks costs time, never a fall: the ledge underneath throws you back up', () => {
  const go = (catches, speed, side) => {
    const s = createPlayer([1200, 641, 5050]), race = Object.assign(createRace(world.course), { section: 11 }), seen = [], hooks = world.course.targets.slice(1).filter((_, i) => catches.includes(i));
    s.vel = [0, 0, -speed];
    for (let i = 0; i < 900 && race.section === 11; i++) {
      const prev = [...s.pos], r = route(s.pos), over = !s.grounded && s.pos[1] > 500 && s.pos[2] < 4720, at = over && hooks.find((h) => s.pos[2] > h[2] + 40);
      const input = { ...emptyInput(), forward: 1, yaw: over ? side : r.yaw - Math.atan(r.left / 200), jumpPressed: s.grounded && s.pos[1] > 600 && [4750, 3700].some((edge) => s.pos[2] < edge + 30 && s.pos[2] > edge - 20) };
      if (at && !s.grapple && i % 6 === 0) Object.assign(input, { yaw: Math.atan2(s.pos[0] - at[0], s.pos[2] - at[2]), pitch: Math.atan2(at[1] - s.pos[1] - 60, s.pos[2] - at[2]), grapplePressed: true });
      step(s, input, COURSE_RULES, world);
      for (const e of updateRace(race, prev, s)) seen.push(e.type);
    }
    assert.ok(race.section === 12 && !seen.includes('fall'), `hooks ${catches}, speed ${speed}, side ${side}: ${seen} at ${s.pos.map(Math.round)}`);
    return { time: s.tick / 60, seen };
  };
  for (const speed of [260, 430, 700]) for (const side of [-0.6, 0, 0.6]) {
    const [both, none] = [go([0, 1], speed, side), go([], speed, side)];
    go([0], speed, side); go([1], speed, side);
    assert.ok(none.seen.includes('launch') && none.time > both.time + 1, `both ${both.time.toFixed(1)} s, none ${none.time.toFixed(1)} s`);
  }
});

test('the slide holds on to you however fast you come off the hooks', () => {
  for (const speed of [260, 700, 1100, 1400]) for (const y of [650, 820, 950]) for (const up of [-300, 0, 400]) for (const x of [-120, 0, 120]) {
    const s = createPlayer([1200 + x, y, 3000]), race = Object.assign(createRace(world.course), { section: 11 }), seen = [];
    s.vel = [0, up, -speed];
    for (let i = 0; i < 900 && !seen.includes('lap'); i++) {
      const prev = [...s.pos], r = route(s.pos);
      step(s, { ...emptyInput(), forward: 1, yaw: r.yaw - Math.atan(r.left / 200), crouch: true }, COURSE_RULES, world);
      for (const e of updateRace(race, prev, s)) seen.push(e.type);
      assert.ok(!seen.includes('fall'), `speed ${speed}, y ${y}, up ${up}, x ${x}: fell at ${prev.map(Math.round)}`);
    }
    assert.ok(seen.includes('lap'), `speed ${speed}, y ${y}, up ${up}, x ${x}: never got home`);
  }
});

test('mantle boosts pay on the rooftops and the glides, and are never needed', () => {
  const splits = [false, true].map((boost) => playCourse(world, safeBot(world, { boost }), { stopOnFall: true }).events.find((e) => e.type === 'lap').splits);
  const [jumped, boosted] = splits.map((s) => s[8] + s[10]);
  assert.ok(boosted < jumped - 1.5, `jumping ${jumped.toFixed(2)} s, boosting ${boosted.toFixed(2)} s`);
});

test('holding crouch against a wall in the air keeps your speed along it, instead of starting a wall run', () => {
  const s = createPlayer([-60, -300, -3930]); s.vel = [-300, 0, -1000];
  for (let i = 0; i < 20; i++) { step(s, { ...emptyInput(), forward: 1, crouch: true }, COURSE_RULES, world); assert.equal(s.wall, null); }
  assert.ok(len2(s.vel) > 850, `slowed to ${len2(s.vel).toFixed(0)}`);
});

test('running over the join between a straight wall and its bend never costs speed, front or back', () => {
  for (const [name, part, y] of [['first bend', PART.bend, -400], ['S-curve', PART.sLeft, -60], ['broken wall', PART.sky, 1080]]) for (const back of [false, true]) {
    const side = Math.sign(PATH.segs[part].turn), before = PATH.segs[part - 1], f = forwardVec(before.yaw), left = [f[2], 0, -f[0]];
    let crossed = 0;
    for (const d of [190, 130, 70]) for (const speed of [260, 420, 800]) for (const off of [-0.2, 0, 0.2]) for (const follow of [0, 1]) for (const up of [0, 200]) {
      const [x, z] = along(PATH, part - 1, before.len - d, (150 + (back ? 40 : -40)) * side), s = createPlayer([x, y + 60, z]);
      const q = (back ? -150 : 150) * side;
      s.vel = [f[0] * speed + left[0] * q, up, f[2] * speed + left[2] * q];
      let yaw = before.yaw + off * side;
      for (let i = 0; i < 90; i++) {
        const was = len2(s.vel), on = !!s.wall;
        step(s, { ...emptyInput(), forward: 1, yaw }, COURSE_RULES, world);
        yaw += s.wallTurn * follow;
        assert.ok(!on || len2(s.vel) > was * 0.75, `${name} ${back ? 'back' : 'front'}: ${was.toFixed(0)} to ${len2(s.vel).toFixed(0)} at ${s.pos.map(Math.round)}`);
        if (on && route(s.pos).part === part) { crossed++; break; }
      }
    }
    assert.ok(crossed > 80, `${name}: only ${crossed} runs crossed the join`);
  }
});

test('a curved wall carries you to its end, and never swings the view', async () => {
  const { along } = await import('../src/path.js'), world = buildCourse(), RAD = Math.PI / 180;
  let seed = 1;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // Where each wall starts on its bend, which side of the line it's on, and its bottom
  for (const [part, from, side, bottom] of [[PART.bend, 0, 150, -550], [PART.bend, 101, 150, -550], [PART.sLeft, 0, -150, -210], [PART.sRight, 8, 150, -210], [PART.sky, 0, 150, 930], [PART.sky, 62, 150, 930], [PART.sky, 126, 150, 930]]) {
    let ran = 0;
    for (let i = 0; i < 160; i++) {
      const s0 = Math.sign(side), [x, z, yaw] = along(PATH, part, (from + 2 + random() * 12) * RAD * PATH.segs[part].r, side - s0 * (32 + random() * 40));
      const s = createPlayer([x, bottom + 170 + random() * 330, z]), speed = 240 + random() * 260, toward = yaw + s0 * (5 + random() * 25) * RAD;
      Object.assign(s, { vel: [-Math.sin(toward) * speed, 150, -Math.cos(toward) * speed], grounded: false });
      let view = yaw + s0 * (random() - 0.4) * 30 * RAD;
      for (let t = 0; t < 420 && !s.grounded; t++) {
        step(s, { ...emptyInput(), forward: 1, yaw: view }, COURSE_RULES, world);
        view += s.wallTurn;
        assert.ok(Math.abs(s.wallTurn) < 6 * RAD, `turned ${(s.wallTurn / RAD).toFixed(1)} degrees at once`);
        const end = s.events.find((e) => e.type === 'wall end');
        if (end) { assert.equal(end.reason, 'ran out'); ran++; break; }
      }
    }
    assert.ok(ran > 100, `only ${ran} ran it`);
  }
});

test('the course files for Unreal are up to date', async () => {
  const { readFileSync } = await import('node:fs'), { exportCourse, exportLap } = await import('../scripts/export-course.mjs');
  const read = (f) => JSON.parse(readFileSync(new URL(`../engines/unreal/${f}`, import.meta.url)));
  assert.deepEqual(read('Content/Course/course.json'), JSON.parse(JSON.stringify(exportCourse())), 'run npm run unreal-course');
  assert.deepEqual(read('Content/Course/lap.json'), JSON.parse(JSON.stringify(exportLap())), 'run npm run unreal-course');
});

// Writes conformance/runs.json: recorded inputs and results, so a port in any language can check itself.
// See conformance/README.md for the format.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PART, PATH, buildCourse } from '../src/course.js';
import { buildLevel } from '../src/level.js';
import { createPlayer, emptyInput, stateName, step } from '../src/movement.js';
import { PRESETS, applyPreset } from '../src/params.js';
import { along } from '../src/path.js';
import { World, box, hood } from '../src/world.js';
import { CLIPS, TF, floor, gauntletBot } from './scenes.mjs';

const FLAGS = { jumpPressed: 'j', crouch: 'c', sprint: 's', grapplePressed: 'g', lurch: 'l' };
const EVERY = 10; // ticks between recorded states
const short = (v) => Math.round(v * 1e4) / 1e4 || 0;
const fine = (v) => Math.round(v * 1e7) / 1e7 || 0;
const shape = (b) => [...b.shape, b.kind];

function record({ name, preset, brushes, world, pos, vel = [0, 0, 0], yaw = 0, ticks, input, killY = -Infinity }) {
  const P = applyPreset(preset), w = world ?? new World(brushes), s = createPlayer(pos), memory = {};
  s.vel = [...vel];
  const inputs = [], states = [], events = [];
  for (let i = 0; i < ticks && s.pos[1] > killY; i++) {
    const h = { ...emptyInput(), yaw, ...input(s, i, memory) };
    for (const k of ['forward', 'side', 'yaw', 'pitch']) h[k] = short(h[k]); // what is written is exactly what is run
    const row = [h.forward, h.side, h.yaw, h.pitch, Object.keys(FLAGS).filter((k) => h[k]).map((k) => FLAGS[k]).join('')];
    const last = inputs.at(-1);
    if (last && row.every((v, k) => v === last[k + 1])) last[0]++; else inputs.push([1, ...row]);
    step(s, h, P, w);
    for (const e of s.events) events.push([s.tick, e.type, fine(e.speed)]);
    if (s.tick % EVERY === 0) states.push([s.tick, ...[...s.pos, ...s.vel].map(fine), stateName(s)]);
  }
  return { name, preset, world: world ? 'practice' : brushes.map(shape), pos, vel, inputs, states, events };
}

/** Random but repeatable play. Holds each choice for a while, and sometimes nails a superglide. */
function fuzz(seed, yaw) {
  let r = seed, held = {}, look = yaw;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  return (s, i, m) => {
    if (i % 12 === 0) { held = { forward: rnd() > 0.15 ? 1 : -1, side: Math.floor(rnd() * 3) - 1, crouch: rnd() > 0.6, pitch: rnd() - 0.2 }; look += (rnd() - 0.5) * 1.2; }
    m.mantle = s.mantle ? (m.mantle ?? 0) + 1 : 0;
    const out = { ...held, yaw: look, lurch: rnd() > 0.9, jumpPressed: rnd() > 0.92, grapplePressed: rnd() > 0.985 };
    if (m.mantle && seed % 2) Object.assign(out, { jumpPressed: m.mantle === 14, crouch: m.mantle > 14 });
    return out;
  };
}

/** The first bend of the speed course, hooked near the top of its outside face. */
function upTheBack() {
  const at = (deg, left) => along(PATH, PART.bend, deg * Math.PI / 180 * PATH.segs[PART.bend].r, left), [x, z, yaw] = at(20, 312), [hx, hz] = at(34, 162);
  const aim = { yaw: Math.atan2(x - hx, z - hz), pitch: Math.atan2(260, Math.hypot(hx - x, hz - z)) };
  const near = (b) => Math.hypot((b.min[0] + b.max[0]) / 2 - hx, (b.min[2] + b.max[2]) / 2 - hz) < 400;
  return { brushes: buildCourse().brushes.filter(near), pos: [x, -320, z], vel: [-Math.sin(yaw) * 250, 0, -Math.cos(yaw) * 250], input: (s, i) => ({ ...aim, grapplePressed: i === 0 }) };
}

export function build() {
  const practice = buildLevel(), runs = [];
  for (const [name, c] of Object.entries(CLIPS)) {
    const pos = c.pos ?? [0, 0, 0], warm = c.vel ? 0 : 12;
    runs.push(record({ name, preset: c.preset ?? TF, brushes: [floor, ...(c.brushes ?? [])], pos, vel: c.vel, ticks: warm + c.skip + c.ticks,
      input: (s, i, m) => (i < warm ? {} : c.input(s, i - warm, m)) }));
  }
  const at = (station, more) => ({ preset: TF, world: practice, pos: practice.stations[station].pos, yaw: practice.stations[station].yaw, ...more });
  runs.push(
    record(at(6, { name: 'gauntlet', ticks: 1500, input: gauntletBot(practice.course) })),
    record(at(1, { name: 'slope slide', ticks: 420, input: (s, i) => ({ forward: 1, crouch: i > 40 }) })),
    record(at(1, { name: 'stairs', pos: [-1560, 1, 600], yaw: 0, ticks: 200, input: (s, i) => ({ forward: 1, yaw: i < 100 ? 0 : 3 }) })),
    record(at(4, { name: 'curved wall', preset: 'Forgiving', pos: [2200, 60, -900], vel: [260, 200, -350], ticks: 260, input: (s) => ({ forward: 1, yaw: s.wall ? Math.atan2(-s.vel[0], -s.vel[2]) : -0.4 }) })),
    record({ name: 'jump under a gate', preset: 'Forgiving', brushes: [floor, box(0, 56, -700, 400, 300, 40, 'prop'), hood(0, 56, -380, -680, 400, 144, 'prop')], pos: [0, 0, 0], ticks: 240,
      input: (s, i) => ({ forward: 1, yaw: 0.1, jumpPressed: i === 90, crouch: i > 100 }) }),
    record({ name: 'grapple past a hook on the wall beside you', preset: TF, brushes: [floor, box(72, 0, -2000, 24, 2000, 6000)], pos: [0, 600, 0], vel: [0, 0, -500], ticks: 120, input: (s, i) => ({ forward: 1, yaw: i ? 0 : -0.2, grapplePressed: i === 0 }) }),
    record(at(4, { name: 'grapple along a curved wall', preset: 'Forgiving', pos: [2200, 60, -900], vel: [260, 200, -350], ticks: 200, input: (s, i) => ({ forward: 1, yaw: i < 40 ? -0.4 : i === 40 ? Math.atan2(-s.vel[0], -s.vel[2]) - 0.12 : Math.atan2(-s.vel[0], -s.vel[2]), pitch: 0.1, grapplePressed: i === 40 }) })),
    record({ name: 'grapple past a hook in the open', preset: TF, brushes: [floor, box(0, 900, -300, 60, 60, 60)], pos: [0, 600, 0], vel: [0, 0, -500], ticks: 120, input: (s, i) => ({ forward: 1, pitch: i ? 0 : 0.767, grapplePressed: i === 0 }) }),
    record({ name: 'grapple up the back of a curved wall and over the top', preset: 'Forgiving', ...upTheBack(), ticks: 120 }),
    record({ name: 'jump just before a mantle', preset: 'Forgiving', brushes: [floor, box(0, 0, -1330, 360, 90, 2000)], pos: [0, 0, 0], ticks: 160, input: (s, i) => ({ forward: 1, jumpPressed: i === 30 || i === 73 }) }),
    record({ name: 'mantle boost into a climb', preset: 'All moves', brushes: [floor, box(0, 0, -430, 360, 90, 200), box(0, 0, -560, 360, 900, 24)], pos: [0, 0, 0], ticks: 220, input: (s, i, m) => { if (s.mantle) m.t = (m.t ?? 0) + 1; return { forward: 1, jumpPressed: i === 45 || m.t === 14 }; } }),
    ...[[13, 13], [14, 17], [2, 3], [99, 14]].map(([j, c], n) => record({ ...CLIPS.superglide, name: `superglide miss ${n + 1}`, preset: TF, brushes: [floor, ...CLIPS.superglide.brushes], pos: [0, 0, 0], ticks: 130,
      input: (s, i, m) => { if (s.mantle || m.t) m.t = (m.t ?? 0) + 1; return { forward: 1, jumpPressed: i === 40 || m.t === j, crouch: m.t >= c }; } })),
  );
  let seed = 1;
  for (const preset of Object.keys(PRESETS)) practice.stations.forEach((st, i) => {
    runs.push(record({ name: `random ${seed}, station ${i + 1}`, preset, world: practice, pos: st.pos, yaw: st.yaw, ticks: 400, input: fuzz(seed++, st.yaw), killY: practice.killY }));
  });
  const head = { format: 1, tick: '1/60 s', practice: practice.brushes.map(shape) };
  return `{"format":${head.format},"tick":"${head.tick}","practice":${JSON.stringify(head.practice)},"runs":[\n${runs.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = build(), seen = {};
  for (const r of JSON.parse(text).runs) for (const [, type] of r.events) seen[type] = (seen[type] ?? 0) + 1;
  writeFileSync(new URL('../conformance/runs.json', import.meta.url), text);
  console.log(`${(text.length / 1024).toFixed(0)} KB, ${JSON.parse(text).runs.length} runs`, seen);
}

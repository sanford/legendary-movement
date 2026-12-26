// Writes the speed course for engines/unreal: its shapes, pads and gates, and one scripted lap to check it with.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COURSE_RULES, buildCourse } from '../src/course.js';
import { defaults } from '../src/params.js';
import { emptyInput } from '../src/movement.js';
import { edgeDistances } from '../src/render.js';
import { playCourse, safeBot } from './course-bot.mjs';

const DEFAULTS = defaults();
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fine = (v) => Math.round(v * 1e5) / 1e5 || 0;

export function exportCourse() {
  const world = buildCourse(), groups = {}, { sections, pads, start, version, targets } = world.course;
  for (const b of world.brushes) {
    const g = (groups[b.light ? 'light' : b.kind] ??= { points: [], normals: [], triangles: [], edges: [], along: [] });
    b.faces.forEach((f) => {
      const [p, q, r] = f.pts, u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]);
      const turn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const order = f.pts.map((_, i) => i), first = g.points.length / 3; // counter-clockwise from outside
      if (dot(turn, f.n) <= 0) order.reverse();
      const edges = edgeDistances(b, f), rough = (v) => Math.round(v * 100) / 100;
      for (const i of order) {
        g.points.push(...f.pts[i].map(fine)); g.normals.push(...f.n.map(fine));
        g.edges.push(...edges[i].map(rough)); g.along.push(rough(world.along(f.pts[i], b)));
      }
      for (let i = 2; i < order.length; i++) g.triangles.push(first, first + i - 1, first + i);
    });
  }
  const rules = Object.fromEntries(Object.entries(COURSE_RULES).filter(([k, v]) => v !== DEFAULTS[k]));
  return { version, rules, start, targets, sections: sections.map(({ name, tip, at, yaw, half, spawn, fallY }) => ({ name, tip: tip.replace('{grapple}', 'Q'), at, yaw, half, spawn, fallY })),
    pads: pads.map(({ half = [0, 0], radius = 0, up = 0, rise = 0, tilt = 0, ...p }) => ({ ...p, half, radius, up, rise, tilt })), groups };
}

/** Inputs for one lap, one row per tick, and where they should take you. */
export function exportLap() {
  const world = buildCourse(), bot = safeBot(world, { boost: true }), inputs = [], states = [], round = (v) => Math.round(v * 1e4) / 1e4 || 0;
  const drive = (s, race) => {
    const i = { ...emptyInput(), ...bot(s, race) };
    for (const k of ['forward', 'side', 'yaw', 'pitch']) i[k] = round(i[k]);
    inputs.push([i.forward, i.side, i.yaw, i.pitch, (i.jumpPressed ? 'j' : '') + (i.crouch ? 'c' : '') + (i.grapplePressed ? 'g' : '')]);
    return i;
  };
  const { events } = playCourse(world, drive, { onTick: (s) => states.push(s.pos.map(fine)) });
  return { time: fine(events.find((e) => e.type === 'lap').time), falls: events.filter((e) => e.type === 'fall').length, inputs, states };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = new URL('../engines/unreal/', import.meta.url);
  mkdirSync(new URL('Content/Course/', to), { recursive: true });
  const course = JSON.stringify(exportCourse()), lap = exportLap();
  writeFileSync(new URL('Content/Course/course.json', to), course + '\n');
  writeFileSync(new URL('Content/Course/lap.json', to), JSON.stringify(lap) + '\n');
  console.log(`course ${(course.length / 1024).toFixed(0)} KB, lap ${lap.time.toFixed(2)} s, ${lap.falls} falls`);
}

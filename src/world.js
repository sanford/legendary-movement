// Convex-brush world with Quake-style swept box traces. Y is up, forward at yaw 0 is -Z.
const EPS = 1 / 32;
const PARALLEL = 1e-5; // moving into a surface by less than this is rounding, not a hit. Without it, angled walls stop you dead

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const len2 = (a) => Math.hypot(a[0], a[2]);
export const norm = (a) => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 0]; };
export const flat = (a) => [a[0], 0, a[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function brush(faces, kind, shape) {
  const pts = faces.flatMap((f) => f.pts);
  const min = [0, 1, 2].map((i) => Math.min(...pts.map((q) => q[i])));
  const max = [0, 1, 2].map((i) => Math.max(...pts.map((q) => q[i])));
  const planes = faces.map((f) => ({ n: f.n, d: dot(f.n, f.pts[0]) }));
  // Axial bevels stop an expanded box from catching on phantom corners.
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const n = [0, 0, 0]; n[i] = s;
    if (!planes.some((q) => dot(q.n, n) > 0.9999)) planes.push({ n, d: s > 0 ? max[i] : -min[i] });
  }
  return { faces, planes, min, max, kind, shape }; // shape: how to rebuild it elsewhere
}

/** Box by centre-of-base position and full size, optionally turned about Y (radians). */
export function box(x, y, z, w, h, d, kind = 'floor', yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const dir = (lx, ly, lz) => [lx * c + lz * s, ly, -lx * s + lz * c];
  const a = w / 2, b = d / 2;
  return brush([
    { n: [0, 1, 0], pts: [at(-a, h, b), at(a, h, b), at(a, h, -b), at(-a, h, -b)] },
    { n: [0, -1, 0], pts: [at(-a, 0, -b), at(a, 0, -b), at(a, 0, b), at(-a, 0, b)] },
    { n: dir(1, 0, 0), pts: [at(a, 0, b), at(a, 0, -b), at(a, h, -b), at(a, h, b)] },
    { n: dir(-1, 0, 0), pts: [at(-a, 0, -b), at(-a, 0, b), at(-a, h, b), at(-a, h, -b)] },
    { n: dir(0, 0, 1), pts: [at(-a, 0, b), at(a, 0, b), at(a, h, b), at(-a, h, b)] },
    { n: dir(0, 0, -1), pts: [at(a, 0, -b), at(-a, 0, -b), at(-a, h, -b), at(a, h, -b)] },
  ], kind, ['box', x, y, z, w, h, d, yaw]);
}

/** Turn faces about Y (radians) around a point, as `box` does. */
function turned(faces, x, z, yaw) {
  if (!yaw) return faces;
  const c = Math.cos(yaw), s = Math.sin(yaw), turn = ([a, b, d]) => [a * c + d * s, b, d * c - a * s];
  return faces.map((f) => ({ n: turn(f.n), pts: f.pts.map((q) => add(turn([q[0] - x, q[1], q[2] - z]), [x, 0, z])) }));
}

/** Ramp of width w centred on x, full height h at zHigh falling to y at zLow, optionally turned about its middle (radians). */
export function ramp(x, y, zHigh, zLow, w, h, kind = 'ramp', yaw = 0) {
  const l = x - w / 2, r = x + w / 2, run = zLow - zHigh, t = y + h, sgn = Math.sign(run);
  return brush(turned([
    { n: norm([0, Math.abs(run), h * sgn]), pts: [[l, y, zLow], [r, y, zLow], [r, t, zHigh], [l, t, zHigh]] },
    { n: [0, -1, 0], pts: [[l, y, zHigh], [r, y, zHigh], [r, y, zLow], [l, y, zLow]] },
    { n: [0, 0, -sgn], pts: [[l, y, zHigh], [r, y, zHigh], [r, t, zHigh], [l, t, zHigh]] },
    { n: [1, 0, 0], pts: [[r, y, zHigh], [r, y, zLow], [r, t, zHigh]] },
    { n: [-1, 0, 0], pts: [[l, y, zHigh], [l, y, zLow], [l, t, zHigh]] },
  ], x, (zHigh + zLow) / 2, yaw), kind, ['ramp', x, y, zHigh, zLow, w, h, ...(yaw ? [yaw] : [])]);
}

/** A wedge with a sloped underside: at height y where it meets zLow, rising to y + h at zHigh. The top is flat. Turns as a ramp does. */
export function hood(x, y, zHigh, zLow, w, h, kind = 'prop', yaw = 0) {
  const l = x - w / 2, r = x + w / 2, run = zLow - zHigh, t = y + h, sgn = Math.sign(run);
  const turn = (pts) => (sgn > 0 ? pts : [...pts].reverse()); // keep corners in the same order seen from outside
  return brush(turned([
    { n: norm([0, -Math.abs(run), -h * sgn]), pts: turn([[l, t, zHigh], [r, t, zHigh], [r, y, zLow], [l, y, zLow]]) },
    { n: [0, 1, 0], pts: turn([[l, t, zLow], [r, t, zLow], [r, t, zHigh], [l, t, zHigh]]) },
    { n: [0, 0, sgn], pts: turn([[l, y, zLow], [r, y, zLow], [r, t, zLow], [l, t, zLow]]) },
    { n: [1, 0, 0], pts: turn([[r, y, zLow], [r, t, zHigh], [r, t, zLow]]) },
    { n: [-1, 0, 0], pts: turn([[l, y, zLow], [l, t, zLow], [l, t, zHigh]]) },
  ], x, (zHigh + zLow) / 2, yaw), kind, ['hood', x, y, zHigh, zLow, w, h, ...(yaw ? [yaw] : [])]);
}

/** An upright three-sided block: a sloped triangle on top, flat at height y underneath. Corners can go either way round. Any curved, banked surface can be tiled with these. */
export function wedge(top, y, kind = 'ramp') {
  if (cross(sub(top[1], top[0]), sub(top[2], top[0]))[1] < 0) top = [...top].reverse(); // anticlockwise from above, or it'd be inside out
  const [a, b, c] = top, low = top.map((p) => [p[0], y, p[2]]);
  const side = (i, j) => ({ n: norm([top[i][2] - top[j][2], 0, top[j][0] - top[i][0]]), pts: [low[i], low[j], top[j], top[i]] });
  return brush([{ n: norm(cross(sub(b, a), sub(c, a))), pts: top }, { n: [0, -1, 0], pts: [...low].reverse() }, side(0, 1), side(1, 2), side(2, 0)], kind, ['wedge', top, y]);
}

export class World {
  /** A brush marked `light` stops a line, such as a grapple's, but not a body: you fly through it. */
  constructor(brushes) { this.brushes = brushes; }

  /** Sweep a box (offsets mins/maxs from the point) from s to e. */
  trace(s, e, mins = [0, 0, 0], maxs = [0, 0, 0]) {
    const out = { fraction: 1, normal: null, startSolid: false, brush: null, end: e };
    const lo = [0, 1, 2].map((i) => Math.min(s[i], e[i]) + mins[i] - 1);
    const hi = [0, 1, 2].map((i) => Math.max(s[i], e[i]) + maxs[i] + 1);
    const body = maxs[1] > mins[1];
    for (const b of this.brushes) {
      if (b.light && body) continue;
      if (lo[0] > b.max[0] || hi[0] < b.min[0] || lo[1] > b.max[1] || hi[1] < b.min[1] || lo[2] > b.max[2] || hi[2] < b.min[2]) continue;
      let enter = -1, leave = 1, normal = null, startOut = false, endOut = false, miss = false;
      for (const { n, d } of b.planes) {
        const dist = d - (n[0] * (n[0] > 0 ? mins[0] : maxs[0]) + n[1] * (n[1] > 0 ? mins[1] : maxs[1]) + n[2] * (n[2] > 0 ? mins[2] : maxs[2]));
        const d1 = dot(n, s) - dist, d2 = dot(n, e) - dist;
        if (d1 >= 0) startOut = true; // exactly touching is not inside
        if (d2 > 0) endOut = true;
        if (d1 >= 0 && (d2 >= EPS || d2 >= d1 || (d2 >= 0 && d2 >= d1 - PARALLEL))) { miss = true; break; }
        if (d1 < 0 && d2 <= 0) continue;
        if (d1 > d2) {
          const f = Math.max(0, (d1 - EPS) / (d1 - d2));
          if (f > enter) { enter = f; normal = n; }
        } else {
          leave = Math.min(leave, (d1 + EPS) / (d1 - d2));
        }
      }
      if (miss) continue;
      if (!startOut) {
        out.startSolid = true;
        if (!endOut) { out.fraction = 0; out.brush = b; }
        continue;
      }
      if (enter > -1 && enter < leave && enter < out.fraction) { out.fraction = enter; out.normal = normal; out.brush = b; }
    }
    out.end = out.fraction === 1 ? [...e] : add(s, sub(e, s), out.fraction);
    return out;
  }
}

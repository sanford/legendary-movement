// The courtyard: nine squares, eight of them shuffled and turned each run. Also a height map the blots walk on.
import { World, box, wedge } from '../lib/world.js';

export const HALF = 1800;            // half the width of the page
export const CELL = 1120;
const GRID = 40, N = Math.ceil(HALF * 2 / GRID);

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Builders for one square, in its own coordinates (-450..450), before turning. */
const kit = (out, cx, cz, k) => {
  const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k];
  const at = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
  return {
    box(x, y, z, w, h, d, kind = 'stone') { const [px, pz] = at(x, z); out.push(k % 2 ? box(px, y, pz, d, h, w, kind) : box(px, y, pz, w, h, d, kind)); },
    /** An arc of wall made of flat panels. Angles in degrees. */
    arc(x, z, r, from, to, h, panels) {
      const step = (to - from) / panels * Math.PI / 180, [px, pz] = at(x, z);
      for (let i = 0; i < panels; i++) {
        const a = (from * Math.PI / 180) + (i + 0.5) * step + k * Math.PI / 2;
        const b = box(px + Math.cos(a) * r, 0, pz - Math.sin(a) * r, 24, h, 2 * (r + 12) * Math.tan(step / 2) + 1, 'wall', a);
        b.joined = [i > 0, i < panels - 1]; out.push(b);
      }
    },
    /** A slope: height h at z = high, down to the ground at z = low. */
    slope(x, high, low, w, h) {
      const p = (lx, y, lz) => { const [a, b] = at(lx, lz); return [a, y, b]; };
      const l = x - w / 2, r = x + w / 2, A = p(l, h, high), B = p(r, h, high), C = p(r, 0, low), D = p(l, 0, low);
      const up = (t) => ((t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) < 0 ? t : [t[0], t[2], t[1]]); // anticlockwise from above
      for (const t of [[A, B, C], [A, C, D]]) { const b = wedge(up(t), -24, 'slope'); b.hide = [A, C]; out.push(b); }
    },
  };
};

const SQUARES = {
  ring(q) { for (let i = 0; i < 4; i++) q.arc(0, 0, 350, i * 90 + 17, i * 90 + 73, 230, 5); },
  lane(q) { q.box(-150, 0, 0, 24, 280, 760, 'wall'); q.box(150, 0, 0, 24, 280, 760, 'wall'); q.box(-390, 0, 130, 130, 52, 130); },
  steps(q) { q.box(0, 0, 0, 460, 56, 460); q.box(0, 56, 0, 230, 56, 230); q.slope(0, 230, 440, 240, 56); q.slope(0, -230, -440, 240, 56); },
  poles(q) {
    for (const [x, z] of [[-280, -280], [280, -280], [280, 280], [-280, 280]]) q.box(x, 0, z, 70, 420, 70, 'post');
    q.box(0, 420, -280, 700, 40, 60, 'beam'); q.box(0, 420, 280, 700, 40, 60, 'beam'); q.box(0, 0, 0, 150, 54, 150);
  },
  gate(q) {
    q.box(-210, 0, 0, 56, 330, 56, 'post'); q.box(210, 0, 0, 56, 330, 56, 'post');
    q.box(0, 330, 0, 640, 44, 70, 'beam'); q.box(0, 262, 0, 460, 28, 40, 'beam');
    q.box(-222, 0, 270, 24, 220, 340, 'wall'); q.box(222, 0, -270, 24, 220, 340, 'wall');
  },
  hill(q) { q.box(0, -24, 0, 340, 164, 160, 'stone'); q.slope(0, 80, 440, 340, 140); q.slope(0, -80, -440, 340, 140); },
  hook(q) { q.arc(-20, 210, 220, 0, 180, 240, 9); q.arc(-20, -210, 220, 180, 270, 240, 5); },
  stones(q) { for (const [x, z, w, h] of [[-260, -200, 130, 50], [40, -290, 110, 54], [250, -20, 140, 46], [-60, 60, 120, 58], [130, 290, 120, 50], [-280, 240, 110, 56]]) q.box(x, 0, z, w, h, w); },
};

export function buildArena(seed) {
  const random = rng(seed), out = [box(0, -64, 0, HALF * 2 + 200, 64, HALF * 2 + 200, 'floor')], H = HALF, T = 40;
  for (const s of [-1, 1]) {
    out.push(box(s * (H + T / 2), 0, 0, T, 300, H * 2 - 700, 'wall'), box(0, 0, s * (H + T / 2), H * 2 - 700, 300, T, 'wall'));
    for (const t of [-1, 1]) out.push(box(s * (H - 161), 0, t * (H - 161), T, 300, 540, 'wall', -s * t * Math.PI / 4));
  }
  const names = Object.keys(SQUARES);
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  names.length = 6; names.push(null, null); // two squares left bare: room to swing, and never the same courtyard twice
  for (let i = 7; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  let n = 0;
  for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || z) { const name = names[n++], k = Math.floor(random() * 4); if (name) SQUARES[name](kit(out, x * CELL, z * CELL, k)); }

  const world = new World(out);
  const height = new Float32Array(N * N); // -1: no way through
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = (i + 0.5) * GRID - H, z = (j + 0.5) * GRID - H;
    const t = Math.abs(x) + Math.abs(z) > 2 * H - 430 ? { startSolid: true } : world.trace([x, 160, z], [x, -10, z], [-14, 0, -14], [14, 1, 14]);
    height[i * N + j] = t.startSolid ? -1 : Math.max(0, t.end[1]);
  }
  const look = (x, z) => { const i = Math.floor((x + H) / GRID), j = Math.floor((z + H) / GRID); return i < 0 || j < 0 || i >= N || j >= N ? -1 : height[i * N + j]; };
  return {
    seed, world, brushes: out, look,
    /** Smoothed ground height for drawing and for blots. Blocked neighbours are left out. */
    ground(x, z) {
      const u = (x + H) / GRID - 0.5, v = (z + H) / GRID - 0.5, i = Math.floor(u), j = Math.floor(v); let sum = 0, w = 0;
      for (const a of [0, 1]) for (const b of [0, 1]) { const h = i + a < 0 || j + b < 0 || i + a >= N || j + b >= N ? -1 : height[(i + a) * N + j + b], k = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j); if (h >= 0) { sum += h * k; w += k; } }
      return w > 0.01 ? sum / w : 0;
    },
    open(x, z, r) { for (let a = 0; a < 8; a++) if (look(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r) < 0) return false; return look(x, z) >= 0; },
  };
}

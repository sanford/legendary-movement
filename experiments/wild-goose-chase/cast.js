// Everyone and everything that moves, built from boxes, balls, tubes and cones.
import { frame, turned } from './gfx.js';

const WHITE = [0.97, 0.96, 0.93], ORANGE = [1, 0.55, 0.12], DARK = [0.09, 0.08, 0.12], TIN = [0.72, 0.74, 0.80], CRUST = [0.90, 0.62, 0.28], JAM = [0.66, 0.12, 0.25];
const FILLING = [[0.66, 0.12, 0.25], [0.36, 0.18, 0.52], [0.94, 0.55, 0.16], [0.36, 0.55, 0.20]];

export function pie(b, m, at, k = 1, which = 0, own = 0) {
  b.put('tube', m, at, [24 * k, 6 * k, 24 * k], TIN, own);
  b.put('ball', m, [at[0], at[1] + 3 * k, at[2]], [26 * k, 11 * k, 26 * k], CRUST, own);
  const jam = FILLING[which % 4];
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; b.put('ball', m, [at[0] + Math.sin(a) * 6 * k, at[1] + 7.6 * k, at[2] + Math.cos(a) * 6 * k], [5 * k, 2.6 * k, 5 * k], jam, own); }
  b.put('ball', m, [at[0], at[1] + 9 * k, at[2]], [4.5 * k, 4 * k, 4.5 * k], JAM, own);
}

/** A goose. `angry` 0 to 1 turns it red and stretches its neck. */
export function goose(b, g, time) {
  const flat = Math.hypot(g.vel[0], g.vel[2]), wild = g.state === 'windup' ? 1 : g.state === 'dive' ? 0.8 : 0, out = g.state === 'bowled';
  const yaw = Math.atan2(-g.vel[0], -g.vel[2]), pitch = out ? time * 11 : Math.max(-0.9, Math.min(0.7, Math.atan2(g.vel[1], flat + 60)));
  const m = frame(g.pos, [pitch, g.look ?? yaw, out ? time * 7 : 0]), red = (c) => [c[0], c[1] * (1 - wild * 0.45), c[2] * (1 - wild * 0.5)], body = red(WHITE), own = 0.32 + wild * 0.2;
  const flap = Math.sin(time * (g.state === 'dive' ? 26 : 13) + g.id * 2) * (g.state === 'dive' ? 0.25 : 0.75) + (g.state === 'dive' ? 0.5 : 0.1);
  b.put('ball', m, [0, 0, 0], [26, 24, 44], body, own); b.put('cone', m, [0, 5, 24], [15, 20, 9], body, own, [1.9, 0, 0]);
  b.put('tube', m, [0, 11, -23], [8, 30, 8], body, own, [-0.7 - wild * 0.35, 0, 0]); b.put('ball', m, [0, 22, -33 - wild * 4], [13, 13, 16], body, own);
  b.put('cone', m, [0, 21, -45 - wild * 4], [7, 14, 6], ORANGE, 0.15, [-1.57, 0, 0]); if (wild) b.put('cone', m, [0, 17, -44], [6, 10, 4], ORANGE, 0.1, [-2.0, 0, 0]);
  for (const s of [-1, 1]) {
    b.put('ball', m, [s * 5.4, 24, -37 - wild * 4], [3.4, 4, 4], DARK); b.put('box', m, [s * 5, 27.2, -38 - wild * 4], [5, 1.6, 6], DARK, 0, [0, 0, -s * 0.5]);
    const w = { at: m.at.map((v, i) => v + m.axes[0][i] * s * 10 + m.axes[1][i] * 5), axes: turned(m.axes, [0, 0, s * flap]) };
    b.put('ball', w, [s * 19, 0, 2], [40, 5, 25], body, own); b.put('ball', w, [s * 39, 0, 6], [28, 3.5, 17], red([0.80, 0.80, 0.84]), own);
    b.put('box', m, [s * 6, -12, 14], [3, 3, 14], ORANGE); b.put('box', m, [s * 6, -12, 22], [9, 1.6, 7], ORANGE);
  }
}

export function balloon(b, at, time, k) {
  const m = frame(at, [0.05 * Math.sin(time * 1.3 + k), 0, 0.07 * Math.sin(time + k)]), c = [[0.95, 0.30, 0.36], [0.98, 0.78, 0.25], [0.35, 0.65, 0.90]][k % 3];
  b.put('ball', m, [0, 74, 0], [42, 50, 42], c, 0.18); b.put('cone', m, [0, 48, 0], [7, 7, 7], c, 0.18); b.put('tube', m, [0, 30, 0], [0.9, 38, 0.9], WHITE, 0.3);
}

/** Nan, behind her table, facing you. `glee` 0 to 1 throws her arms up. */
export function nan(b, at, yaw, time, glee) {
  const hop = glee * Math.abs(Math.sin(time * 9)) * 12, m = frame([at[0], at[1] + hop, at[2]], [0, yaw, 0.04 * Math.sin(time * 1.6)]), DRESS = [0.36, 0.34, 0.66], KNIT = [0.90, 0.42, 0.52], SKIN = [0.93, 0.70, 0.56], HAIR = [0.88, 0.88, 0.93];
  b.put('cone', m, [0, 26, 0], [54, 62, 48], DRESS); b.put('ball', m, [0, 46, 0], [40, 36, 34], KNIT); b.put('box', m, [0, 26, -15], [24, 34, 6], WHITE, 0.05, [-0.25, 0, 0]);
  b.put('ball', m, [0, 72, -1], [26, 27, 25], SKIN); b.put('ball', m, [0, 79, 4], [31, 25, 27], HAIR, 0.25); b.put('ball', m, [0, 94, 6], [15, 13, 15], HAIR, 0.25);
  for (const s of [-1, 1]) {
    b.put('tube', m, [s * 6, 74, -13], [9.5, 1.5, 9.5], [0.25, 0.16, 0.16], 0, [1.57, 0, 0]); b.put('ball', m, [s * 6, 74, -13.4], [7, 7, 2.5], [0.97, 0.98, 1], 0.5); b.put('ball', m, [s * 6, 74, -14.6], [2.6, 2.6, 1.5], DARK);
    const up = -0.5 + glee * 2.7 + 0.12 * Math.sin(time * 3 + s) * (1 + glee * 3), x = s * (17 + 13 * Math.cos(up - 0.6)), y = 52 + 15 * Math.sin(up - 0.6);
    b.put('tube', m, [x, y, -5], [9, 30, 9], KNIT, 0, [0, 0, -s * (Math.PI / 2 - (up - 0.6))]); b.put('ball', m, [s * (17 + 28 * Math.cos(up - 0.6)), 52 + 31 * Math.sin(up - 0.6), -5], [10, 10, 10], SKIN);
  }
  for (const [x, y, r] of [[-4.4, 65.2, -0.7], [0, 64, 0], [4.4, 65.2, 0.7]]) b.put('box', m, [x, y, -12.4], [5, 1.7, 2], [0.62, 0.16, 0.24], 0, [0, 0, r]); b.put('ball', m, [0, 70, -14.5], [4.5, 4.5, 5], SKIN);
}

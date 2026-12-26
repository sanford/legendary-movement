// The speed course: a loop over a void, thirteen sections. src/path.js holds the line it follows.
//
//   Leg A runs toward -Z at x = 0 and bends round to leg B at x = 1600, which runs back. An S-curve swings out to leg D at
//   x = 2800, where launch pads throw you up to the rooftops. It bends round to leg E at x = 1200, drops back down over two
//   long gaps, and a banked S-shaped slide carries you home. Heights: 0 at the start, -400 down the launch ramp, 1080 on the roof.
import { applyPreset } from './params.js';
import { along, createPath, locate } from './path.js';
import { World, box, hood, ramp, wedge } from './world.js';

const R = 800, S = 600;    // radius of the racing line round the big bends, and round the S-curves
const A = 0, B = 2 * R, D = B + 2 * S, E = D - 2 * R; // x of each leg
const BEND_1 = -3900, BEND_2 = 1100, TOP = 6880, S_END = BEND_2 + 2 * S; // z where things turn
const LOW = -400, HIGH = -230, OVER = -60, HALFWAY = 290, SKY = 640, STEP = 110, ROOF = SKY + 4 * STEP, MID = (SKY + ROOF) / 2; // heights
const LEAD = 200;          // how far a curved wall reaches back beside the platform
const LANE = 140;          // extra floor outside the curved walls, for running their backs
const SIDE = 150;          // curved walls stand this far from the line
const BEAM = [B, 90, -270]; // the grapple across the big gap
const HOOKS = [[E, SKY + 320, 4270], [E, SKY + 320, 3220]]; // one over each half of the high gap, placed like the big gap's. The second can be caught from the first swing, to skip the island
const NET = SKY - 350;     // the ledge under the twin hooks, for anyone who misses
const HOOD = 300;          // how far a gate's sloped hood reaches out
const RAD = Math.PI / 180;

/** One set of rules for everyone, so times mean something. There is nothing to shoot yet, so you sprint whichever way you go.
 * Walls hold you longer than usual: at 2.5 seconds, the long bends threw you off just before the end. */
export const COURSE_RULES = Object.freeze({ ...applyPreset('Forgiving'), sprintAnyWay: 1, wallTime: 3.5, wallSlipStart: 3.1 });

export const COURSE_VERSION = 4; // raise it whenever a change to the layout makes old times unfair

export const PATH = createPath([A, BEND_2], 0, [
  { go: BEND_2 - BEND_1 }, { turn: 180, r: R }, { go: BEND_2 - BEND_1 },
  { turn: -90, r: S }, { turn: 90, r: S }, { go: TOP - S_END }, { turn: 180, r: R }, { go: TOP - S_END },
  { turn: -90, r: S }, { turn: 90, r: S },
]);
export const PART = { a: 0, bend: 1, b: 2, sLeft: 3, sRight: 4, d: 5, sky: 6, e: 7, lugeLeft: 8, lugeRight: 9 };

/** Where a point is on the course. See locate() in path.js. */
export const route = (p) => locate(PATH, p);

/** Pieces following a turn from one angle to another, `left` of the line. */
function arc(part, from, to, left, y, w, h, kind) {
  const g = PATH.segs[part], r = g.r + left * Math.sign(g.turn), n = Math.ceil((to - from) / 5), step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => {
    const [x, z, yaw] = along(PATH, part, (from + (i + 0.5) * step) * RAD * g.r, left);
    const piece = box(x, y, z, w, h, 2 * (r + w / 2) * Math.tan(step * RAD / 2) + 1, kind, yaw);
    piece.seams = [...(i > 0 ? [4] : []), ...(i < n - 1 ? [5] : [])]; // ends that meet the next piece aren't drawn as edges. 4 is the back, 5 the front
    return piece;
  });
}

/** The straight start of a curved wall that runs round to `to` degrees. It stands beside the platform, so you pick a side before you jump. */
function lead(part, to, y) {
  const g = PATH.segs[part], before = PATH.segs[part - 1], step = to / Math.ceil(to / 5) * RAD; // the same pieces as arc()
  const out = ((g.r + SIDE) / Math.cos(step / 2) - g.r) * Math.sign(g.turn); // in line with the corner of the bend's first piece, so there's no lip to catch on
  const [x, z] = along(PATH, part - 1, before.len - LEAD / 2, out);
  const piece = box(x, y, z, 24.12, 600, LEAD + 2, 'wall', before.yaw); // a hair thicker than the bend, so the join never has an edge facing you
  piece.seams = [5];
  return piece;
}

/** The banked slide: height and tilt along it, u from 0 to 1. Tilt is how much higher the outside of the turn is, per unit across. */
// The tilt eases in from flat: any lip where the pieces meet would catch a fast landing.
const LUGE = { half: 170, bank: 0.4 };
const ease = (u) => u * u * (3 - 2 * u);
const lugeY = (u) => SKY * (1 - (0.8 * u + 0.2 * ease(u)));
function luge() {
  const pieces = [], n = 18, h = LUGE.half;
  for (const part of [PART.lugeLeft, PART.lugeRight]) {
    const outside = Math.sign(PATH.segs[part].turn), len = PATH.segs[part].len, first = part === PART.lugeLeft;
    const at = (i, left) => {
      const t = i / n, [x, z] = along(PATH, part, t * len, left), tilt = LUGE.bank * Math.sin(Math.PI * t) ** 2;
      return [x, lugeY((t + (first ? 0 : 1)) / 2) + tilt * left * outside, z];
    };
    for (let i = 0; i < n; i++) {
      const low = Math.min(at(i, -h)[1], at(i, h)[1], at(i + 1, -h)[1], at(i + 1, h)[1]) - 40;
      for (const [l, r] of [[h, 0], [0, -h]]) {
        const [bl, br, fl, fr] = [at(i, l), at(i, r), at(i + 1, l), at(i + 1, r)];
        const one = wedge([bl, br, fr], low, 'chute'), two = wedge([bl, fr, fl], low, 'chute'); // sides: 2, 3, 4 follow the corners round
        one.seams = [2, 4, ...(r ? [] : [3])]; two.seams = [2, 3, ...(l ? [] : [4])];
        pieces.push(one, two);
      }
      // A tall wall on the outside, to ride at speed. The inside is open: that's where the risk is.
      const [x, z, yaw] = along(PATH, part, (i + 0.5) / n * len, (h + 10) * outside), top = Math.max(at(i, h * outside)[1], at(i + 1, h * outside)[1]) + (first ? 300 : 700); // you can arrive at the second bend flying
      const rail = box(x, top - (first ? 400 : 800), z, 20, first ? 400 : 800, 2 * (S + h + 20) * Math.tan(Math.PI / 4 / n) + 1, 'wall', yaw);
      rail.seams = [...(i > 0 ? [4] : []), ...(i < n - 1 ? [5] : [])];
      pieces.push(rail);
    }
  }
  return pieces;
}

export function buildCourse() {
  const slab = (x, top, z0, z1, w = 400, kind = 'floor') => box(x, top - 64, (z0 + z1) / 2, w, 64, Math.abs(z1 - z0), kind);
  const roof = (x, top, z0, z1, w = 400) => box(x, top - 330, (z0 + z1) / 2, w, 330, z1 - z0, 'climb');
  const hook = (x, y, z) => Object.assign(box(x, y - 14, z, 200, 28, 28, 'hook'), { light: true }); // catches a rope, never you
  const b = [
    // 1 Launch ramp: down to speed, then a jump
    slab(A, 0, BEND_2, 0), box(A, 0, 450, 400, 0.5, 24, 'finish'),
    box(A, LOW - 64, -320, 400, 64, 640, 'floor'), ramp(A, LOW, 0, -640, 400, -LOW), slab(A, LOW, -640, -1000),

    // 2 Low gates: 56 of headroom, so stand and you stop. Then two hops.
    // Each has a sloped hood, so a jump that comes in high is guided down into a slide rather than stopped dead
    slab(A, LOW, -1250, -2850),
    ...[-1650, -2100, -2550].flatMap((z) => [
      box(A, LOW + 56, z, 640, 364, 40, 'prop'),
      hood(A, LOW + 56, z + 20 + HOOD, z + 20, 640, 144), box(A, LOW + 200, z + 20 + HOOD / 2, 640, 220, HOOD, 'prop'),
    ]),
    slab(A, LOW, -3100, -3350), slab(A - LANE / 2, LOW, -3600, BEND_1, 400 + LANE),

    // 3 Curved wall over the void, with one island halfway
    lead(PART.bend, 74, LOW - 150), ...arc(PART.bend, 0, 74, SIDE, LOW - 150, 24, 600, 'wall'),
    ...arc(PART.bend, 79, 109, LANE / 2 - 20, LOW - 64, 360 + LANE, 64, 'floor'), ...arc(PART.bend, 101, 176, SIDE, LOW - 150, 24, 600, 'wall'),

    // 4 Kick corridor: left, right, left. No wall reaches across alone
    slab(B + LANE / 2, LOW, BEND_1, -3500, 400 + LANE),
    ...[[150, -3150], [-150, -2720], [150, -2290]].map(([side, z]) => box(B + side, LOW - 150, z, 24, 700, 520, 'wall')),
    slab(B, LOW, -2100, -1650),

    // 5 Fork: climb the block, or swing wide and take the ramp beside it
    slab(B + 330, LOW, -2000, -1650, 300),
    box(B, LOW, -1400, 360, HIGH - LOW, 500, 'climb'), slab(B + 330, LOW, -1650, -1150, 200), ramp(B + 330, LOW, -1150, -1650, 200, HIGH - LOW),
    slab(B, HIGH, -1150, -750, 860),

    // 6 Big gap: too wide to jump. Hook the beam and hold on, or hop the blocks on the left, which is slower
    hook(...BEAM), slab(B, OVER, -50, 700), slab(B - LANE / 2, OVER, 700, BEND_2, 400 + LANE),
    slab(B + 400, -190, -640, -500, 180), slab(B + 330, -130, -360, -190, 180),

    // 7 S-curve: a wall on the right, then kick across to one on the left. No floor at all
    lead(PART.sLeft, 80, OVER - 150), ...arc(PART.sLeft, 0, 80, -SIDE, OVER - 150, 24, 600, 'wall'), ...arc(PART.sRight, 8, 90, SIDE, OVER - 150, 24, 640, 'wall'),

    // 8 Launch pads: up to the high road in two throws, or in one if you make the ring
    slab(D, OVER, S_END, 2960), slab(D, HALFWAY, 3540, 3960, 340), slab(D, SKY, 4480, 4900),

    // 9 Rooftops: jump, grab the ledge, pull up. A mantle boost off one ledge carries you to the next
    ...[[4900, 5140], [5400, 5640], [5900, 6140]].map(([from, to], i) => roof(D, SKY + (i + 1) * STEP, from, to)), roof(D + LANE / 2, ROOF, 6400, TOP, 400 + LANE),

    // 10 Broken wall: kick off before each gap, and the bend carries you back out to the next piece
    lead(PART.sky, 46, ROOF - 150), ...[[0, 46], [62, 110], [126, 178]].flatMap(([from, to]) => arc(PART.sky, from, to, SIDE, ROOF - 150, 24, 640, 'wall')),

    // 11 Glides: up a low ledge, then a long drop. A double jump just makes it; a superglide or mantle boost sails over
    slab(E, ROOF, TOP, 6400), box(E, ROOF, 6480, 400, 90, 160, 'climb'),
    slab(E, MID, 6000, 5550), box(E, MID, 5630, 400, 90, 160, 'climb'),

    // 12 Twin hooks: swing, touch down on the island, swing again. Miss, and a ledge underneath throws you back up
    slab(E, NET, 4690, 4000, 640), slab(E, NET, 3750, 3480, 640), box(E, NET - 64, 3875, 400, SKY - NET + 64, 350, 'climb'),
    ...[-1, 1].map((side) => box(E + side * 332, NET - 64, 4025, 24, SKY + 160 - NET, 1330, 'wall')),
    slab(E, SKY, 5150, 4750), ...HOOKS.map((at) => hook(...at)), slab(E, SKY, 2960, S_END), ramp(E, NET, 2960, 3485, 640, SKY - NET), // slopes down to the ledge, so coming in low doesn't stop you dead

    // 13 The slide home, with rails to catch you at the bottom. The mouth over its entrance is sloped, so a fast swing is
    // guided down into it rather than flying over the whole thing
    hood(E, SKY + 170, 2960, S_END + 40, 560, 560, 'ramp'),
    ...[-1, 1].map((side) => box(A + side * 210, -64, 900, 20, 164, 400, 'prop')),
    ...luge(),
  ];
  const world = new World(b);
  world.look = 'neon';
  // For the lights that run along the track. Measured near each piece's own middle, so nothing jumps where the loop closes.
  world.along = (p, piece) => {
    const s = route(p).s, mid = route(piece.min.map((v, i) => (v + piece.max[i]) / 2)).s;
    return s - Math.round((s - mid) / PATH.length) * PATH.length;
  };

  // Each section starts at a gate: a line across the track. spawn is where a fall puts you, fallY is what counts as one.
  const leg = (name, x, y, z, on, fallY, tip) => {
    const yaw = x === A || x === E ? 0 : -Math.PI;
    return { name, tip, at: [x, y, z], yaw, half: 450, spawn: [x, y + 1, z - Math.cos(yaw) * on], fallY };
  };
  const down = (part, t) => { // on the slide, t of the way along that half
    const [x, z, yaw] = along(PATH, part, PATH.segs[part].len * t);
    const u = (t + (part === PART.lugeLeft ? 0 : 1)) / 2, outside = Math.sign(PATH.segs[part].turn);
    return { at: [x, lugeY(u), z], yaw, rise: (lugeY(u + 0.02) - lugeY(u - 0.02)) / (0.04 * 2 * PATH.segs[part].len), tilt: -LUGE.bank * Math.sin(Math.PI * t) ** 2 * outside };
  };
  world.course = {
    targets: [BEAM, ...HOOKS].map(([x, y, z], i) => [x, y, z + (i ? 14 : -14)]), // grapple points, drawn as something to aim at
    pads: [
      { type: 'boost', at: [B, OVER, 560], yaw: -Math.PI, half: [70, 110], speed: 560 },
      { type: 'boost', at: [D, OVER, 2560], yaw: -Math.PI, half: [70, 110], speed: 560 },
      { type: 'launch', at: [D, OVER, 2880], yaw: -Math.PI, half: [110, 60], speed: 480, up: 760 },
      { type: 'launch', at: [D, HALFWAY, 3880], yaw: -Math.PI, half: [110, 60], speed: 480, up: 760 },
      { type: 'ring', at: [D, 560, 3420], yaw: -Math.PI, radius: 75, speed: 760, up: 560 },
      { type: 'launch', at: [E, NET, 4180], yaw: 0, half: [320, 110], speed: 260, up: 820 },
      { type: 'launch', at: [E, NET, 3600], yaw: 0, half: [320, 90], speed: 480, up: 820 },
      { type: 'boost', at: [E, SKY, 3850], yaw: 0, half: [70, 110], speed: 480 },
      { type: 'boost', at: [E, SKY, 2460], yaw: 0, half: [70, 110], speed: 620 },
      ...[[PART.lugeLeft, 0.4], [PART.lugeRight, 0], [PART.lugeRight, 0.35], [PART.lugeRight, 0.75]].map(([part, t]) => ({ type: 'boost', ...down(part, t), half: [150, 90], speed: 760 })),
    ],
    version: COURSE_VERSION,
    start: { pos: [A, 1, 1010], yaw: 0 },
    sections: [
      leg('Launch ramp', A, 0, 450, 0, LOW - 250, 'Crouch to slide down the ramp, then jump the gap'),
      leg('Low gates', A, LOW, -1270, 30, LOW - 250, 'Slide under the gates. Jump first and hold crouch before you land: the slide boosts you'),
      leg('Curved wall', A, LOW, -3620, 30, LOW - 350, 'Jump at the wall and hold forward. It carries you to the island'),
      leg('Kick corridor', B, LOW, -3880, 30, LOW - 350, 'Run along a wall, then jump across to the next'),
      leg('Fork', B, LOW, -2080, 30, LOW - 250, 'Look at the block and climb it, or take the ramp on the left'),
      leg('Big gap', B, HIGH, -1130, 30, HIGH - 350, 'Too far to jump. Aim at the glowing target and grapple ({grapple}), or hop the blocks on the left'),
      leg('S-curve', B, OVER, 320, 30, OVER - 350, 'Run the wall on the right, then jump across to the one on the left'),
      leg('Launch pads', D, OVER, 2330, 30, OVER - 300, 'Step on the arrows. Double jump through the ring to skip the middle platform'),
      leg('Rooftops', D, SKY, 4520, 30, SKY - 300, 'Jump, grab the ledge, pull up. Press jump again as you pull up and it throws you to the next one'),
      leg('Broken wall', D, ROOF, 6440, 30, ROOF - 450, 'Jump off the wall before each gap. The bend carries you back to the next piece'),
      leg('Glides', E, ROOF, 6850, 30, SKY - 300, 'Up the ledge, then a long drop. Boost or superglide off the top, or double jump'),
      leg('Twin hooks', E, SKY, 5120, 30, NET - 150, 'Grapple the first target ({grapple}), touch down on the island, and grapple the second'),
      leg('The slide', E, SKY, 2900, 30, -300, 'Hold crouch and ride it. The bright strips push you: slide over them'),
    ],
  };
  return world;
}

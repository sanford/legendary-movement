// The speed course: a loop over a void. Seven sections, always turning right.
//
//   leg A runs toward -Z at x = 0, the first bend carries you round to leg B at x = 2R, which runs back toward +Z,
//   and the last bend returns you to the start. It drops 400 down the launch ramp and climbs back up along leg B.
import { applyPreset } from './params.js';
import { World, box, hood, ramp } from './world.js';

const R = 800;          // radius of the racing line round both bends
const WALL_R = R + 150; // the walls you run are on the outside
const A = 0, B = 2 * R; // x of each leg
const BEND_1 = -3900, BEND_2 = 1100; // z where each bend starts
const LOW = -400, HIGH = -230;
const LEAD = 200;       // how far a curved wall reaches back beside the platform
const LANE = 140;       // extra floor outside the curved walls, for running their backs
const BEAM = [B, 90, -270]; // the grapple across the big gap
const HOOD = 300;       // how far a gate's sloped hood reaches out
const RAD = Math.PI / 180;

/** One set of rules for everyone, so times mean something. There is nothing to shoot yet, so you sprint whichever way you go. */
export const COURSE_RULES = Object.freeze({ ...applyPreset('Forgiving'), sprintAnyWay: 1 });

export const COURSE_VERSION = 1; // raise it whenever a change to the layout makes old times unfair

/** A point on a bend: degrees travelled round it, distance from its centre. */
const bend = (first, deg, r) => {
  const a = deg * RAD;
  return first ? [R - r * Math.cos(a), BEND_1 - r * Math.sin(a), Math.PI - a] : [R + r * Math.cos(a), BEND_2 + r * Math.sin(a), -a];
};

/** Pieces following a bend from one angle to another. */
function arc(first, from, to, r, y, w, h, kind) {
  const n = Math.ceil((to - from) / 5), step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => {
    const [x, z, yaw] = bend(first, from + (i + 0.5) * step, r);
    const piece = box(x, y, z, w, h, 2 * (r + w / 2) * Math.tan(step * RAD / 2) + 1, kind, yaw);
    // Ends that meet the next piece, so they aren't drawn as edges. Faces 4 and 5 are a box's two ends.
    piece.seams = [...(i > 0 ? [first ? 4 : 5] : []), ...(i < n - 1 ? [first ? 5 : 4] : [])];
    return piece;
  });
}

/** Direction of travel, offset to the left of the racing line, and rough distance along the track, at a point. */
export function route([x, , z]) {
  const round = (first) => {
    const dx = first ? R - x : x - R, dz = first ? BEND_1 - z : z - BEND_2;
    const a = Math.atan2(dz, dx);
    return { yaw: (first ? 0 : -Math.PI) - a, left: Math.hypot(dx, dz) - R, deg: a / RAD, bend: first ? 1 : 2, along: a * R };
  };
  if (z < BEND_1) return round(true);
  if (z > BEND_2) return round(false);
  return x < R ? { yaw: 0, left: A - x, bend: 0, along: BEND_1 - z } : { yaw: -Math.PI, left: x - B, bend: 0, along: z - BEND_2 };
}

/** The straight start of a curved wall. It stands beside the platform, so you pick a side before you jump. */
const lead = (first, y) => {
  const out = WALL_R / Math.cos(2.5 * RAD) - R; // in line with the corner of the bend's first 5-degree piece, so there's no lip to catch on
  const piece = first ? box(A - out, y, BEND_1 + LEAD / 2, 24, 600, LEAD + 2, 'wall') : box(B + out, y, BEND_2 - LEAD / 2, 24, 600, LEAD + 2, 'wall');
  piece.seams = [first ? 5 : 4]; // the end that meets the bend
  return piece;
};

export function buildCourse() {
  const slab = (x, top, z0, z1, w = 400, kind = 'floor') => box(x, top - 64, (z0 + z1) / 2, w, 64, Math.abs(z1 - z0), kind);
  const b = [
    // 1 Launch ramp: down to speed, then a jump
    slab(A, 0, 800, 0), slab(A - LANE / 2, 0, BEND_2, 800, 400 + LANE), box(A, 0, 150, 400, 0.5, 24, 'finish'),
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
    lead(true, LOW - 150), ...arc(true, 0, 74, WALL_R, LOW - 150, 24, 600, 'wall'), ...arc(true, 79, 109, R - 20 + LANE / 2, LOW - 64, 360 + LANE, 64, 'floor'), ...arc(true, 101, 176, WALL_R, LOW - 150, 24, 600, 'wall'),

    // 4 Kick corridor: left, right, left. No wall reaches across alone
    slab(B + LANE / 2, LOW, BEND_1, -3500, 400 + LANE),
    ...[[150, -3150], [-150, -2720], [150, -2290]].map(([side, z]) => box(B + side, LOW - 150, z, 24, 700, 520, 'wall')),
    slab(B, LOW, -2100, -1650),

    // 5 Fork: climb the block, or swing wide and take the ramp beside it
    slab(B + 330, LOW, -2000, -1650, 300),
    box(B, LOW, -1400, 360, HIGH - LOW, 500, 'climb'), slab(B + 330, LOW, -1650, -1150, 200), ramp(B + 330, LOW, -1150, -1650, 200, HIGH - LOW),
    slab(B, HIGH, -1150, -750, 860),

    // 6 Big gap: too wide to jump. Hook the beam and hold on, or hop the blocks on the left, which is slower
    box(B, BEAM[1] - 20, BEAM[2], 500, 40, 60, 'hook'), slab(B, -60, -50, 700), slab(B + LANE / 2, -60, 700, BEND_2, 400 + LANE),
    slab(B + 400, -190, -640, -500, 180), slab(B + 330, -130, -360, -190, 180),

    // 7 Final curve, back up to the start
    lead(false, -210), ...arc(false, 0, 74, WALL_R, -210, 24, 600, 'wall'), ...arc(false, 79, 109, R - 20 + LANE / 2, -104, 360 + LANE, 64, 'floor'), ...arc(false, 101, 176, WALL_R, -190, 24, 600, 'wall'),
  ];
  const world = new World(b);
  world.look = 'neon';
  world.along = (p) => route(p).along;

  // Each section starts at a gate: a line across the track. spawn is where a fall puts you, fallY is what counts as one.
  const leg = (name, x, y, z, spawnZ, fallY, tip) => ({ name, tip, at: [x, y, z], yaw: x === A ? 0 : -Math.PI, half: 450, spawn: [x, y + 1, spawnZ], fallY });
  world.course = {
    targets: [[BEAM[0], BEAM[1], BEAM[2] - 34]], // grapple points, drawn as something to aim at
    version: COURSE_VERSION,
    start: { pos: [A, 1, 700], yaw: 0 },
    sections: [
      leg('Launch ramp', A, 0, 150, 200, LOW - 250, 'Crouch to slide down the ramp, then jump the gap'),
      leg('Low gates', A, LOW, -1270, -1300, LOW - 250, 'Slide under the gates. Jump first and hold crouch before you land: the slide boosts you'),
      leg('Curved wall', A, LOW, -3620, -3650, LOW - 350, 'Jump at the wall and hold forward. It carries you to the island'),
      leg('Kick corridor', B, LOW, -3880, -3850, LOW - 350, 'Run along a wall, then jump across to the next'),
      leg('Fork', B, LOW, -2080, -2050, LOW - 250, 'Look at the block and climb it, or take the ramp on the left'),
      leg('Big gap', B, HIGH, -1130, -1100, HIGH - 350, 'Too far to jump. Aim at the glowing target and grapple ({grapple}), or hop the blocks on the left'),
      leg('Final curve', B, -60, 320, 350, -400, 'Wall, island, wall, then the finish line'),
    ],
  };
  return world;
}

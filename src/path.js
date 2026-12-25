// The line the course follows: straights and turns, joined end to end. Anything can be placed by how far along it is and
// how far to the left, and any point can be asked where it is on the line.
const RAD = Math.PI / 180;

/** parts: { go: length } or { turn: degrees (right is positive), r: radius }. from: [x, z], yaw. */
export function createPath(from, yaw, parts) {
  let [x, z] = from, s = 0;
  const segs = parts.map(({ go, turn, r }) => {
    const seg = { x, z, yaw, s, turn: (turn ?? 0) * RAD, r, len: go ?? Math.abs(turn) * RAD * r };
    [x, z] = place(seg, seg.len, 0); yaw -= seg.turn; s += seg.len;
    return seg;
  });
  return { segs, length: s, end: { x, z, yaw } };
}

function place(g, d, left) {
  if (!g.turn) return [g.x - Math.sin(g.yaw) * d - Math.cos(g.yaw) * left, g.z - Math.cos(g.yaw) * d + Math.sin(g.yaw) * left, g.yaw];
  const side = Math.sign(g.turn), a = d / g.r * side; // right turns have their centre on the right
  const cx = g.x + Math.cos(g.yaw) * g.r * side, cz = g.z - Math.sin(g.yaw) * g.r * side, yaw = g.yaw - a, out = g.r + left * side;
  return [cx - Math.cos(yaw) * out * side, cz + Math.sin(yaw) * out * side, yaw];
}

/** [x, z, yaw] at a distance along one part of the path, this far to the left of the line. */
export const along = (path, part, d, left = 0) => place(path.segs[part], d, left);

/** Where a point is: which part, how far along (d in the part, s in all), how far left, and which way the path runs there. */
export function locate(path, [x, , z]) {
  let best = null;
  path.segs.forEach((g, part) => {
    let d, left, yaw = g.yaw, over;
    if (!g.turn) {
      const dx = x - g.x, dz = z - g.z, f = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
      d = Math.max(0, Math.min(g.len, f)); over = Math.abs(f - d);
      left = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
    } else {
      const side = Math.sign(g.turn), cx = g.x + Math.cos(yaw) * g.r * side, cz = g.z - Math.sin(yaw) * g.r * side;
      const dx = x - cx, dz = z - cz, out = Math.hypot(dx, dz);
      const here = Math.atan2(dz * side, -dx * side); // the heading for which this point is straight out from the centre
      let a = (yaw - here) * side;
      const mid = Math.abs(g.turn) / 2;
      a = mid + Math.atan2(Math.sin(a - mid), Math.cos(a - mid));
      const on = Math.max(0, Math.min(mid * 2, a));
      d = on * g.r; over = Math.abs(a - on) * out; left = (out - g.r) * side; yaw -= on * side;
    }
    const miss = Math.hypot(over, left);
    if (!best || miss < best.miss - 1e-6) best = { part, d, s: g.s + d, left, yaw, deg: g.turn ? d / g.r / RAD : 0, turn: Math.sign(g.turn), miss, over };
  });
  return best;
}

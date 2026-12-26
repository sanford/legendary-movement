// Turns the view with a curved wall. Curves are built from flat panels, so the wall bends in steps: 5 degrees at once, then
// nothing until the next joint. Easing out each step still pulses. This spreads it over the time the last panel took instead,
// and a bit more, so you're still turning when the next joint arrives, even if it comes late.
const LONGEST = 0.2;  // s to spread one step over, at most. Also used for the first joint, when there's nothing to go by
const SPARE = 1.3;    // how much longer than the last panel to take
const EASE = 20;      // 1/s, rounds off what's left

export class WallFollow {
  constructor() { this.reset(); }
  reset() { this.left = 0; this.time = 0; this.since = LONGEST; this.held = 0; }
  /** The wall bent this many radians. Call after each tick with `wallTurn`. */
  bend(turn) {
    if (!turn) return;
    this.left += turn;
    this.time = Math.min(this.since, LONGEST) * SPARE;
    this.since = 0;
  }
  /** Once per drawn frame. Returns how far to turn the view. */
  step(dt) {
    if (!(dt > 0)) return 0;
    this.since += dt;
    const out = this.time > dt ? this.left * dt / this.time : this.left;
    this.left -= out; this.time -= dt; this.held += out;
    const turn = this.held * (1 - Math.exp(-EASE * dt));
    this.held -= turn;
    return turn;
  }
}

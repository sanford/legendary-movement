// Keyboard and mouse into the library's per-tick input. Presses are kept until a tick uses them, so a tap shorter than a tick still counts.
import { emptyInput } from './lib/movement.js';

const MOVES = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1] };
// Not Ctrl: Ctrl+W closes the tab in Chrome on Windows and Linux, and pages can't stop it.
const CROUCH = ['ShiftLeft', 'ShiftRight', 'KeyC'];

export class Input {
  yaw = 0; pitch = 0; held = new Set(); taps = new Set(); jump = false; wool = false; duck = false; on = false; feel = 1;
  constructor(canvas) {
    addEventListener('keydown', (e) => {
      if (!this.on || e.metaKey || e.ctrlKey) return;
      if (MOVES[e.code] || CROUCH.includes(e.code) || e.code === 'Space' || e.code === 'KeyE') e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      if (MOVES[e.code]) this.taps.add(e.code);
      if (e.code === 'Space') this.jump = true;
      if (e.code === 'KeyE') this.wool = true;
      if (CROUCH.includes(e.code)) this.duck = true;
    });
    addEventListener('keyup', (e) => (e.key === 'Meta' ? this.held.clear() : this.held.delete(e.code)));
    addEventListener('blur', () => this.held.clear());
    addEventListener('mousemove', (e) => {
      if (!this.on || Math.abs(e.movementX) > 700) return; // some browsers send one huge jump
      this.yaw -= e.movementX * 0.00096 * this.feel; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.00096 * this.feel));
    });
    canvas.addEventListener('mousedown', (e) => { if (this.on) { e.preventDefault(); this.wool = true; } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  clear() { this.held.clear(); this.taps.clear(); this.jump = this.wool = this.duck = false; }
  /** Once per tick. */
  take() {
    const i = emptyInput(), down = (c) => this.held.has(c) || this.taps.has(c);
    for (const [c, [f, s]] of Object.entries(MOVES)) if (down(c)) { i.forward += f; i.side += s; }
    i.forward = Math.max(-1, Math.min(1, i.forward)); i.side = Math.max(-1, Math.min(1, i.side));
    Object.assign(i, { yaw: this.yaw, pitch: this.pitch, jumpPressed: this.jump, grapplePressed: this.wool, crouch: this.duck || CROUCH.some((c) => this.held.has(c)), lurch: this.taps.size > 0 });
    this.taps.clear(); this.jump = this.wool = this.duck = false;
    return i;
  }
}

// Turns keyboard, mouse and gamepad into the per-tick input the movement core expects.
import { emptyInput } from './movement.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], crouch: ['KeyC', 'ControlLeft'], grapple: ['KeyE', 'KeyQ'],
};
// Standard gamepad indices: 0 A, 1 B, 4 LB, 5 RB, 10 left stick click
export const PADS = {
  'Default': { jump: 0, crouch: 1, grapple: 4 },
  'Bumper Jumper': { jump: 4, crouch: 1, grapple: 0 },
  'Bumpers (jump LB, crouch RB)': { jump: 4, crouch: 5, grapple: 0 },
};
const MOVES = ['forward', 'back', 'left', 'right'];
const MAX_PITCH = 89 * Math.PI / 180;

export class Input {
  constructor(canvas, getParams) {
    Object.assign(this, { P: getParams, yaw: 0, pitch: 0, held: new Set(), padLayout: 'Default', padName: '', active: false });
    this.reset();
    this.actionOf = Object.fromEntries(Object.entries(KEYS).flatMap(([a, codes]) => codes.map((c) => [c, a])));

    addEventListener('keydown', (e) => {
      const a = this.actionOf[e.code];
      if (!this.active || !a) return;
      e.preventDefault();
      if (!e.repeat) this.press(a, e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      const k = this.P().mouseSens * 0.022 * Math.PI / 180;
      this.look(-e.movementX * k, -e.movementY * k);
    });
    canvas.addEventListener('mousedown', (e) => { if (this.active && e.button > 0) this.grapple = true; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Wheel up taps forward: the usual binding for tap-strafing.
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (this.active && e.deltaY < 0) this.wheelTap = true; }, { passive: false });
  }

  /** Forget everything pressed (used on pause and respawn). */
  reset() {
    this.held.clear();
    Object.assign(this, { jump: false, grapple: false, crouchTap: false, tapped: new Set(), wheelTap: false, wheelLast: false,
      padButtons: [], padCrouch: false, padSprint: false, padMove: [0, 0], turnTime: 0 });
  }

  press(action, code) {
    this.held.add(code);
    if (action === 'jump') this.jump = true;
    else if (action === 'grapple') this.grapple = true;
    else if (action === 'crouch') this.crouchTap = true;
    else if (MOVES.includes(action)) this.tapped.add(action);
  }

  look(dYaw, dPitch) {
    this.yaw += dYaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + dPitch));
  }

  down(action) { return KEYS[action].some((c) => this.held.has(c)); }

  /** Once per rendered frame. Returns true if Start was pressed. */
  pollPad(dt) {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected && g.mapping === 'standard');
    this.padName = pad?.id ?? '';
    if (!pad) { this.padMove = [0, 0]; return false; }
    const was = this.padButtons, now = pad.buttons.map((b) => b.pressed), hit = (i) => now[i] && !was[i];
    this.padButtons = now;
    if (!this.active) return hit(9);

    const P = this.P(), map = PADS[this.padLayout];
    const stick = (x, y) => { // radial deadzone, rescaled so motion starts from zero
      const m = Math.hypot(x, y), k = Math.max(0, Math.min(1, (m - P.padDeadzone) / (0.95 - P.padDeadzone)));
      return m ? [x / m * k, y / m * k, k] : [0, 0, 0];
    };
    const [mx, my, mm] = stick(pad.axes[0], pad.axes[1]);
    this.padMove = [mx, my];
    if (hit(map.jump)) this.jump = true;
    if (hit(map.crouch)) this.padCrouch = !this.padCrouch;     // toggle, as in the game's default
    if (hit(map.grapple)) this.grapple = true;
    if (hit(10)) this.padSprint = true;
    if (mm < 0.3) this.padSprint = false;

    const [lx, ly, lm] = stick(pad.axes[2], pad.axes[3]);
    const curve = lm ? lm ** P.padCurve / lm : 0;
    this.turnTime = Math.abs(lx) > 0.95 ? Math.min(P.padTurnTime, this.turnTime + dt) : 0;
    const f = this.turnTime / P.padTurnTime;
    const ramp = f < 0.3 ? f * 0.5 : f < 0.6 ? 0.15 + (f - 0.3) / 0.3 * 0.25 : 0.4 + (f - 0.6) / 0.4 * 0.6; // matches Titanfall 2's look acceleration
    const rad = Math.PI / 180 * dt, flip = P.padInvert ? -1 : 1;
    this.look(-(lx * curve * P.padYaw + Math.sign(lx) * ramp * P.padTurnBoost) * rad, -ly * curve * P.padPitch * rad * flip);
    return hit(9);
  }

  /** Once per simulation tick. Presses shorter than a tick are latched so none get lost. */
  sample() {
    const on = (a) => (this.down(a) || this.tapped.has(a) ? 1 : 0);
    const wheel = this.wheelTap && !this.wheelLast; // alternate so fast scrolling gives distinct taps
    const i = emptyInput();
    i.forward = Math.min(1, on('forward') + (wheel ? 1 : 0)) - on('back');
    i.side = on('right') - on('left');
    i.lurch = this.tapped.size > 0 || wheel;
    if (!i.forward && !i.side) { i.side = this.padMove[0]; i.forward = -this.padMove[1]; }
    i.yaw = this.yaw; i.pitch = this.pitch;
    i.jumpPressed = this.jump; i.grapplePressed = this.grapple;
    i.crouch = this.down('crouch') || this.crouchTap || this.padCrouch;
    i.sprint = this.down('sprint') || this.padSprint;
    this.jump = this.grapple = this.wheelTap = this.crouchTap = false;
    this.wheelLast = wheel;
    this.tapped.clear();
    return i;
  }
}

// Every movement number, with where it came from. Units: hammer units (hu), seconds, degrees.
// 1 hu = 1 inch, which makes these speeds match Titanfall 2's speedometer (sprint 22 km/h).
//
//   game  = checked against Titanfall 2 settings (see docs/research.md)
//   recon = from community reconstruction or in-game measurement
//   guess = nothing published was found, tune by feel
export const HU_TO_KMH = 0.09144;
export const TICK = 1 / 60; // Titanfall 2 multiplayer tick (base_tickinterval_mp 0.016666667)

const p = (group, label, value, min, max, step, src, note = '') => ({ group, label, value, min, max, step, src, note });

export const SPEC = {
  walkSpeed:        p('Ground', 'Walk speed', 173.5, 50, 500, 0.5, 'game'),
  sprintSpeed:      p('Ground', 'Sprint speed', 260, 100, 800, 1, 'game'),
  crouchSpeed:      p('Ground', 'Crouch speed', 80, 20, 300, 1, 'game'),
  groundAccel:      p('Ground', 'Acceleration', 2500, 200, 8000, 50, 'recon', 'Linear, hu/s²'),
  groundDecel:      p('Ground', 'Deceleration', 1500, 100, 8000, 50, 'recon', 'Linear, so extra speed takes time to bleed off'),
  stepHeight:       p('Ground', 'Step height', 18, 0, 40, 1, 'game'),
  autoSprint:       p('Ground', 'Auto-sprint', 1, 0, 1, 1, 'guess', '1 = sprint whenever moving forward'),
  sprintAnyWay:     p('Ground', 'Sprint in any direction', 0, 0, 1, 1, 'guess', '0 = forward only, as in the games. 1 = sideways and backward too: circling on the spot stays put'),

  gravityScale:     p('Jump', 'Gravity scale', 0.8, 0.2, 2, 0.01, 'game', '× 800 hu/s²'),
  jumpHeight:       p('Jump', 'Jump height', 60, 10, 200, 1, 'game', 'Computed at full gravity, so the real apex is higher'),
  doubleJump:       p('Jump', 'Double jump enabled', 1, 0, 1, 1, 'game', '0 also ignores the one a launch pad gives back'),
  airJumps:         p('Jump', 'Air jumps', 1, 0, 3, 1, 'game'),
  airJumpHeight:    p('Jump', 'Air jump height', 60, 10, 200, 1, 'game'),
  airJumpHorz:      p('Jump', 'Air jump steer speed', 180, 0, 500, 5, 'game'),
  airJumpMinFrac:   p('Jump', 'Early air jump fraction', 0.25, 0, 1, 0.05, 'recon'),
  coyoteTime:       p('Jump', 'Coyote time', 0.2, 0, 0.5, 0.01, 'recon'),
  jumpBufferTicks:  p('Jump', 'Jump buffer (ticks)', 1, 0, 12, 1, 'recon', 'Raise for easier hops and wall kicks'),
  skipTime:         p('Jump', 'Hop window', 0.1, 0, 0.4, 0.01, 'recon', 'Jumping this soon after landing counts as a hop'),
  skipHeightFrac:   p('Jump', 'Hop height fraction', 0.75, 0.2, 1, 0.05, 'recon'),
  skipSpeedLoss:    p('Jump', 'Hop speed loss', 12, 0, 100, 1, 'recon'),
  skipSpeedRetain:  p('Jump', 'Hop loss floor', 450, 0, 1500, 10, 'recon', 'Hops never slow you below this'),

  jumpFatigue:      p('Jump', 'Apex jump fatigue', 0, 0, 1, 1, 'recon', 'Replaces the hop rules: 16 hu jumps right after landing, full height after 0.75 s'),

  airAccel:         p('Air', 'Air acceleration', 500, 0, 3000, 10, 'recon', 'Inactive Titanfall 2 setting is 540'),
  airSpeedCap:      p('Air', 'Air speed cap', 60, 5, 300, 1, 'recon', 'Higher = stronger air strafing. Inactive Titanfall 2 setting is 70'),
  airRedirect:      p('Air', 'Passive redirect', 2, 0, 500, 1, 'recon'),

  lurch:            p('Lurch', 'Enabled', 1, 0, 1, 1, 'recon', 'Tap-strafing too'),
  lurchStrength:    p('Lurch', 'Strength', 0.7, 0, 1, 0.05, 'recon', 'Key taps after a jump bend momentum. Tap-strafing is this, stacked'),
  lurchMax:         p('Lurch', 'Max change (× sprint)', 0.7, 0, 3, 0.05, 'recon'),
  lurchFullUntil:   p('Lurch', 'Full strength until', 0.2, 0, 2, 0.05, 'recon'),
  lurchZeroAt:      p('Lurch', 'Fades out by', 0.5, 0.05, 3, 0.05, 'recon'),

  slide:            p('Slide', 'Enabled', 1, 0, 1, 1, 'recon', '0 = crouching just slows you to a crouch. Superglides keep their own switch'),
  slideStartSpeed:  p('Slide', 'Min start speed', 200, 0, 600, 5, 'recon'),
  slideAirSpeed:    p('Slide', 'Min start speed, landing', 90, 0, 600, 5, 'recon', 'Hold crouch before you land from a jump'),
  slideAirFall:     p('Slide', 'Fall speed that counts as landing', 200, 0, 800, 10, 'recon'),
  slideStopSpeed:   p('Slide', 'Ends below', 125, 0, 400, 5, 'recon'),
  slideBoost:       p('Slide', 'Boost', 150, 0, 600, 5, 'recon'),
  slideBoostCap:    p('Slide', 'Boost cap', 400, 0, 1200, 10, 'recon', 'The boost never lifts you past this'),
  slideCooldown:    p('Slide', 'Boost cooldown', 2, 0, 5, 0.1, 'recon'),
  slideDecel:       p('Slide', 'Linear decel', 50, 0, 500, 5, 'game'),
  slideDecay:       p('Slide', 'Speed kept per second', 0.7, 0.1, 1, 0.01, 'game'),
  slideBrake:       p('Slide', 'Braking decel', 400, 0, 2000, 10, 'recon'),
  slideStandSpeed:  p('Slide', 'Can stand below', 350, 0, 1000, 10, 'recon'),
  slideSteer:       p('Slide', 'Steering accel', 50, 0, 1000, 5, 'recon'),
  slideSlope:       p('Slide', 'Slope gravity fraction', 1, 0, 3, 0.05, 'recon'),
  slideStepLoss:    p('Slide', 'Speed lost per hu stepped', 10, 0, 40, 1, 'recon'),
  slideJumpHeight:  p('Slide', 'Slide jump height', 50, 10, 200, 1, 'recon'),

  wallRun:          p('Wall run', 'Enabled', 1, 0, 1, 1, 'game'),
  wallSpeed:        p('Wall run', 'Max speed along wall', 420, 100, 1200, 5, 'game'),
  wallSpeedUp:      p('Wall run', 'Max climb speed', 225, 0, 600, 5, 'game'),
  wallAccel:        p('Wall run', 'Accel along wall', 1500, 100, 6000, 50, 'game'),
  wallAccelUp:      p('Wall run', 'Accel up wall', 360, 0, 3000, 10, 'game'),
  wallFriction:     p('Wall run', 'Friction', 4, 0, 12, 0.1, 'recon', 'Proportional to speed. This is what makes quick kicks pay'),
  wallTime:         p('Wall run', 'Time limit', 1.75, 0.2, 6, 0.05, 'game'),
  wallGravityRamp:  p('Wall run', 'Gravity ramp-in', 0.7, 0.05, 3, 0.05, 'game'),
  wallSlipStart:    p('Wall run', 'Slip starts', 1.5, 0, 5, 0.1, 'game'),
  wallSlipTime:     p('Wall run', 'Slip duration', 1, 0.1, 5, 0.1, 'recon'),
  wallUpBoost:      p('Wall run', 'Attach lift', 250, 0, 600, 5, 'recon'),
  wallUpPush:       p('Wall run', 'Auto climb input', 0.65, 0, 1, 0.05, 'recon'),
  wallJumpOut:      p('Wall run', 'Jump: outward', 205, 0, 800, 5, 'game'),
  wallJumpUp:       p('Wall run', 'Jump: up', 230, 0, 800, 5, 'game'),
  wallJumpInput:    p('Wall run', 'Jump: input direction', 80, 0, 600, 5, 'game'),
  wallFallAway:     p('Wall run', 'Fall-off push', 70, 0, 400, 5, 'game'),
  wallStickDist:    p('Wall run', 'Stick distance', 13, 2, 40, 1, 'recon'),
  wallHold:         p('Wall run', 'Hold height', 1, 0, 1, 0.05, 'guess', 'Running forward at speed keeps you level until the slip starts. 0 = gravity wins sooner'),
  wallUpAngle:      p('Wall run', 'Forward means up within (°)', 15, 0, 45, 1, 'guess', 'Of looking straight at the wall. Otherwise forward keeps you running. 45 is the stricter reconstruction'),

  climb:            p('Climb', 'Enabled', 1, 0, 1, 1, 'recon', 'Used when facing a wall. Turn along the wall to wall run instead'),
  climbSpeed:       p('Climb', 'Climb speed', 225, 0, 800, 5, 'recon'),
  climbSide:        p('Climb', 'Sideways speed', 258, 0, 800, 1, 'recon'),
  climbSideUp:      p('Climb', 'Sideways speed while climbing', 115, 0, 800, 1, 'recon'),
  climbAccel:       p('Climb', 'Acceleration', 1500, 100, 6000, 50, 'guess'),
  climbSlip:        p('Climb', 'Slip gravity, no input', 0.35, 0, 1, 0.05, 'guess'),
  climbReach:       p('Climb', 'Height per climb', 100, 10, 600, 5, 'recon', 'Above where you grabbed on'),
  climbCutoff:      p('Climb', 'Height above last ground', 147, 47, 1000, 1, 'recon'),
  climbHang:        p('Climb', 'Time limit when not rising', 1, 0.1, 10, 0.1, 'recon'),
  climbEndBoost:    p('Climb', 'Pop at the top', 28, 0, 200, 1, 'recon', 'hu of height'),
  climbPenalty:     p('Climb', 'Height lost per detach', 128, 0, 400, 1, 'recon', 'Doubled by wall bounces and pushes. Resets on landing'),
  wallBounce:       p('Wall bounce', 'Enabled', 1, 0, 1, 1, 'recon', '0 = a jump off a climb is a plain push, with no height of its own'),
  bounceLow:        p('Wall bounce', 'Green zone starts', 19, 0, 200, 1, 'recon', 'Feet height above the last ground you touched'),
  bounceHigh:       p('Wall bounce', 'Green zone ends', 47, 0, 300, 1, 'recon'),
  bounceRise:       p('Wall bounce', 'Rise at zone bottom', 110, 0, 500, 1, 'recon', 'Derived from measured bounce speeds of 350 to 484'),
  bounceRiseTop:    p('Wall bounce', 'Rise at zone top', 38, 0, 500, 1, 'recon'),
  bounceOut:        p('Wall bounce', 'Outward speed', 258, 0, 800, 1, 'recon'),
  bounceMiniRise:   p('Wall bounce', 'Mini-bounce rise', 28, 0, 300, 1, 'recon', 'Below the green zone'),
  bounceMiniOut:    p('Wall bounce', 'Mini-bounce outward', 188, 0, 800, 1, 'recon'),
  bounceInput:      p('Wall bounce', 'Side input push', 80, 0, 400, 5, 'guess'),

  grapple:          p('Grapple', 'Enabled', 1, 0, 1, 1, 'game', '0 ignores the button, and lets go if the hook is out'),
  grappleRange:     p('Grapple', 'Range', 1100, 200, 5000, 50, 'game'),
  grapplePull:      p('Grapple', 'Pull speed added', 900, 100, 3000, 25, 'guess', 'Reached at the end of the ramp'),
  grappleRampMin:   p('Grapple', 'Pull speed at start', 50, 0, 1000, 10, 'game'),
  grappleRampTime:  p('Grapple', 'Pull ramp time', 1.5, 0.05, 4, 0.05, 'game'),
  grapplePullAccel: p('Grapple', 'Pull accel limit', 2400, 200, 10000, 100, 'guess'),
  grappleSpring:    p('Grapple', 'Rope springiness', 20, 0, 200, 1, 'guess', 'Pull per inch of stretch. Lower is bungee, higher is cable, 0 is a plain winch with no rope'),
  grappleDamp:      p('Grapple', 'Rope damping', 3, 0, 20, 0.5, 'guess', 'How fast the bounce dies away'),
  grappleTug:       p('Grapple', 'Tug on the bite', 80, 0, 200, 5, 'guess', 'Inches of stretch the rope starts with, so it yanks you off your feet'),
  grappleLaunch:    p('Grapple', 'Upward launch kept', 0.7, 0, 1, 0.05, 'guess', 'How much of the climb the grapple gave you survives letting go. 1 is a slingshot. The rest eases off like a running slowdown. Forward speed is always yours'),
  grappleAirAccel:  p('Grapple', 'Steering accel', 650, 0, 4000, 25, 'game', 'Look away from the hook and hold forward to swing'),
  grappleAirSpeed:  p('Grapple', 'Steering speed cap', 420, 0, 2000, 10, 'game'),
  grappleDecel:     p('Grapple', 'Sideways decel, no input', 425, 0, 2000, 25, 'game'),
  grappleGravMax:   p('Grapple', 'Gravity at start', 0.7, 0, 1, 0.05, 'game'),
  grappleGravMin:   p('Grapple', 'Gravity at full pull', 0.25, 0, 1, 0.05, 'game'),
  grappleDetach:    p('Grapple', 'Detach distance', 50, 10, 300, 5, 'game'),
  grappleDetachUp:  p('Grapple', 'Detach lift', 200, 0, 800, 10, 'game'),
  grappleLoss:      p('Grapple', 'Arrival speed loss', 300, 0, 1000, 10, 'game'),
  grappleLossFloor: p('Grapple', 'Arrival loss floor', 460, 0, 2000, 10, 'game'),
  grappleHookSpeed: p('Grapple', 'Hook travel speed', 4000, 500, 20000, 100, 'guess'),
  grappleCooldown:  p('Grapple', 'Cooldown', 0, 0, 30, 0.5, 'guess', '0 for practice. In game it drains and refills an energy meter'),

  mantle:           p('Mantle', 'Enabled', 1, 0, 1, 1, 'game'),
  mantleReach:      p('Mantle', 'Ledge reach', 60, 20, 120, 1, 'guess'),
  mantleTime:       p('Mantle', 'Duration', 0.3, 0.05, 1, 0.05, 'recon'),
  mantleJump:       p('Mantle', 'Mantle jump', 1, 0, 1, 1, 'recon', 'Late in a mantle, jump to leave the ledge early. 0 also turns off Mantle Boost. Superglides keep their own switch'),
  mantleBoost:      p('Mantle', 'Mantle Boost', 1, 0, 1, 1, 'recon', 'Late in a mantle, jump to launch off the ledge. 0 is a plain jump. Uses the superglide window'),
  mantleBoostSpeed: p('Mantle', 'Boost speed', 430, 200, 800, 5, 'guess', 'Said to go a bit further than a superglide. No number published'),
  mantleBoostHeight: p('Mantle', 'Boost height setting', 75, 20, 200, 1, 'guess', 'Said to go a bit higher than a superglide. No number published'),
  superglide:       p('Superglide', 'Enabled', 1, 0, 1, 1, 'recon', 'Late in a mantle: jump, then crouch one tick later'),
  glideWindow:      p('Superglide', 'Window before mantle ends', 0.15, 0.02, 1, 0.01, 'recon'),
  glideGap:         p('Superglide', 'Max ticks jump to crouch', 1, 1, 12, 1, 'recon', '1 is the real timing. Raise it to learn'),

  mouseSens:        p('Look', 'Mouse sensitivity', 2.5, 0.1, 15, 0.1, 'guess', '0.022° per count, as in Source'),
  fov:              p('Look', 'FOV (4:3, as in the games)', 108, 60, 130, 1, 'recon', 'Game base 70 × max in-game scale. About 123° across a 16:9 screen'),
  viewBob:          p('Look', 'View bob', 1, 0, 3, 0.1, 'guess'),
  slideFov:         p('Look', 'Slide FOV scale', 1.1, 1, 1.4, 0.01, 'game'),
  wallTilt:         p('Look', 'Wall-run tilt', 15, 0, 30, 1, 'recon', 'Starts just before contact'),
  wallFollow:       p('Look', 'View follows curved walls', 1, 0, 1, 0.1, 'guess', '0 = turn yourself'),
  padYaw:           p('Look', 'Stick yaw °/s', 240, 40, 800, 10, 'game', 'Sensitivity row 3 of 0–7 in Titanfall 2'),
  padPitch:         p('Look', 'Stick pitch °/s', 200, 40, 800, 10, 'game'),
  padTurnBoost:     p('Look', 'Full-stick extra yaw °/s', 220, 0, 600, 10, 'game'),
  padTurnTime:      p('Look', 'Extra yaw ramp time', 0.3, 0.01, 1, 0.01, 'game'),
  padCurve:         p('Look', 'Stick curve exponent', 2, 1, 4, 0.1, 'game', 'Classic = 2, Steady = 3'),
  padDeadzone:      p('Look', 'Stick deadzone', 0.15, 0, 0.5, 0.01, 'guess'),
  padInvert:        p('Look', 'Invert stick pitch', 0, 0, 1, 1, 'guess'),

  timeScale:        p('Harness', 'Time scale', 1, 0.1, 1.5, 0.05, 'guess', 'Below 1 to study a move, above 1 to test whether you want it faster'),
  volume:           p('Harness', 'Sound volume', 0.5, 0, 1, 0.05, 'guess'),
};

export const defaults = () => Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, s.value]));

/** Yours rather than the movement's: sensitivity, field of view, volume. Presets and course rules leave them alone. */
export const PERSONAL_KEYS = Object.keys(SPEC).filter((k) => ['Look', 'Harness'].includes(SPEC[k].group));

export const PRESETS = {
  'All moves': {},
  'Titanfall-inspired, multiplayer': { climb: 0, mantleBoost: 0 },
  'Titanfall-inspired, campaign': {
    climb: 0, mantleBoost: 0, walkSpeed: 162.5, sprintSpeed: 243, gravityScale: 0.75,
    wallSpeed: 340, wallAccel: 1400, wallJumpInput: 75, wallGravityRamp: 1, wallSlipStart: 2,
    grappleLossFloor: 430,
  },
  // Gravity follows from Apex's measured jump (56 hu high, 0.74 s long). Air control is assumed to match Titanfall.
  'Apex-inspired': { airJumps: 0, wallRun: 0, jumpFatigue: 1, gravityScale: 1, jumpHeight: 56, slideJumpHeight: 46.7 },
  'Forgiving': { jumpBufferTicks: 6, glideGap: 4, glideWindow: 0.25, mantleTime: 0.4, skipSpeedLoss: 0, slideCooldown: 1, airSpeedCap: 90, wallFriction: 3, wallTime: 2.5, wallSlipStart: 2.1 },
};

export function applyPreset(name) {
  if (!PRESETS[name]) throw new Error(`Unknown preset "${name}". Try: ${Object.keys(PRESETS).join('; ')}`);
  return { ...defaults(), ...PRESETS[name] };
}

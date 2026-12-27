// Generated from src/params.js by `npm run params`. Do not edit by hand.
use crate::spec::{Source, Spec};

/// Every tunable number. Switches are `1.0` (on) or `0.0` (off). Speeds are hu/s, 1 hu = 1 inch.
#[derive(Clone, Debug, PartialEq)]
pub struct Params {
    /// Walk speed (game)
    pub walk_speed: f64,
    /// Sprint speed (game)
    pub sprint_speed: f64,
    /// Crouch speed (game)
    pub crouch_speed: f64,
    /// Acceleration. Linear, hu/s² (recon)
    pub ground_accel: f64,
    /// Deceleration. Linear, so extra speed takes time to bleed off (recon)
    pub ground_decel: f64,
    /// Step height (game)
    pub step_height: f64,
    /// Auto-sprint. 1 = sprint whenever moving forward (guess)
    pub auto_sprint: f64,
    /// Sprint in any direction. 0 = forward only, as in the games. 1 = sideways and backward too: circling on the spot stays put (guess)
    pub sprint_any_way: f64,
    /// Gravity scale. × 800 hu/s² (game)
    pub gravity_scale: f64,
    /// Jump height. Computed at full gravity, so the real apex is higher (game)
    pub jump_height: f64,
    /// Double jump enabled. 0 also ignores the one a launch pad gives back (game)
    pub double_jump: f64,
    /// Air jumps (game)
    pub air_jumps: f64,
    /// Air jump height (game)
    pub air_jump_height: f64,
    /// Air jump steer speed (game)
    pub air_jump_horz: f64,
    /// Early air jump fraction (recon)
    pub air_jump_min_frac: f64,
    /// Coyote time (recon)
    pub coyote_time: f64,
    /// Jump buffer (ticks). Raise for easier hops and wall kicks (recon)
    pub jump_buffer_ticks: f64,
    /// Hop window. Jumping this soon after landing counts as a hop (recon)
    pub skip_time: f64,
    /// Hop height fraction (recon)
    pub skip_height_frac: f64,
    /// Hop speed loss (recon)
    pub skip_speed_loss: f64,
    /// Hop loss floor. Hops never slow you below this (recon)
    pub skip_speed_retain: f64,
    /// Apex jump fatigue. Replaces the hop rules: 16 hu jumps right after landing, full height after 0.75 s (recon)
    pub jump_fatigue: f64,
    /// Air acceleration. Inactive Titanfall 2 setting is 540 (recon)
    pub air_accel: f64,
    /// Air speed cap. Higher = stronger air strafing. Inactive Titanfall 2 setting is 70 (recon)
    pub air_speed_cap: f64,
    /// Passive redirect (recon)
    pub air_redirect: f64,
    /// Enabled. Tap-strafing too (recon)
    pub lurch: f64,
    /// Strength. Key taps after a jump bend momentum. Tap-strafing is this, stacked (recon)
    pub lurch_strength: f64,
    /// Max change (× sprint) (recon)
    pub lurch_max: f64,
    /// Full strength until (recon)
    pub lurch_full_until: f64,
    /// Fades out by (recon)
    pub lurch_zero_at: f64,
    /// Enabled. 0 = crouching just slows you to a crouch. Superglides keep their own switch (recon)
    pub slide: f64,
    /// Min start speed (recon)
    pub slide_start_speed: f64,
    /// Min start speed, landing. Hold crouch before you land from a jump (recon)
    pub slide_air_speed: f64,
    /// Fall speed that counts as landing (recon)
    pub slide_air_fall: f64,
    /// Ends below (recon)
    pub slide_stop_speed: f64,
    /// Boost (recon)
    pub slide_boost: f64,
    /// Boost cap. The boost never lifts you past this (recon)
    pub slide_boost_cap: f64,
    /// Boost cooldown (recon)
    pub slide_cooldown: f64,
    /// Linear decel (game)
    pub slide_decel: f64,
    /// Speed kept per second (game)
    pub slide_decay: f64,
    /// Braking decel (recon)
    pub slide_brake: f64,
    /// Can stand below (recon)
    pub slide_stand_speed: f64,
    /// Steering accel (recon)
    pub slide_steer: f64,
    /// Slope gravity fraction (recon)
    pub slide_slope: f64,
    /// Speed lost per hu stepped (recon)
    pub slide_step_loss: f64,
    /// Slide jump height (recon)
    pub slide_jump_height: f64,
    /// Enabled (game)
    pub wall_run: f64,
    /// Max speed along wall (game)
    pub wall_speed: f64,
    /// Max climb speed (game)
    pub wall_speed_up: f64,
    /// Accel along wall (game)
    pub wall_accel: f64,
    /// Accel up wall (game)
    pub wall_accel_up: f64,
    /// Friction. Proportional to speed. This is what makes quick kicks pay (recon)
    pub wall_friction: f64,
    /// Time limit (game)
    pub wall_time: f64,
    /// Gravity ramp-in (game)
    pub wall_gravity_ramp: f64,
    /// Slip starts (game)
    pub wall_slip_start: f64,
    /// Slip duration (recon)
    pub wall_slip_time: f64,
    /// Attach lift (recon)
    pub wall_up_boost: f64,
    /// Auto climb input (recon)
    pub wall_up_push: f64,
    /// Jump: outward (game)
    pub wall_jump_out: f64,
    /// Jump: up (game)
    pub wall_jump_up: f64,
    /// Jump: input direction (game)
    pub wall_jump_input: f64,
    /// Fall-off push (game)
    pub wall_fall_away: f64,
    /// Stick distance (recon)
    pub wall_stick_dist: f64,
    /// Hold height. Running forward at speed keeps you level until the slip starts. 0 = gravity wins sooner (guess)
    pub wall_hold: f64,
    /// Forward means up within (°). Of looking straight at the wall. Otherwise forward keeps you running. 45 is the stricter reconstruction (guess)
    pub wall_up_angle: f64,
    /// Enabled. Used when facing a wall. Turn along the wall to wall run instead (recon)
    pub climb: f64,
    /// Climb speed (recon)
    pub climb_speed: f64,
    /// Sideways speed (recon)
    pub climb_side: f64,
    /// Sideways speed while climbing (recon)
    pub climb_side_up: f64,
    /// Acceleration (guess)
    pub climb_accel: f64,
    /// Slip gravity, no input (guess)
    pub climb_slip: f64,
    /// Height per climb. Above where you grabbed on (recon)
    pub climb_reach: f64,
    /// Height above last ground (recon)
    pub climb_cutoff: f64,
    /// Time limit when not rising (recon)
    pub climb_hang: f64,
    /// Pop at the top. hu of height (recon)
    pub climb_end_boost: f64,
    /// Height lost per detach. Doubled by wall bounces and pushes. Resets on landing (recon)
    pub climb_penalty: f64,
    /// Enabled. 0 = a jump off a climb is a plain push, with no height of its own (recon)
    pub wall_bounce: f64,
    /// Green zone starts. Feet height above the last ground you touched (recon)
    pub bounce_low: f64,
    /// Green zone ends (recon)
    pub bounce_high: f64,
    /// Rise at zone bottom. Derived from measured bounce speeds of 350 to 484 (recon)
    pub bounce_rise: f64,
    /// Rise at zone top (recon)
    pub bounce_rise_top: f64,
    /// Outward speed (recon)
    pub bounce_out: f64,
    /// Mini-bounce rise. Below the green zone (recon)
    pub bounce_mini_rise: f64,
    /// Mini-bounce outward (recon)
    pub bounce_mini_out: f64,
    /// Side input push (guess)
    pub bounce_input: f64,
    /// Enabled. 0 ignores the button, and lets go if the hook is out (game)
    pub grapple: f64,
    /// Range (game)
    pub grapple_range: f64,
    /// Pull speed added. Reached at the end of the ramp (guess)
    pub grapple_pull: f64,
    /// Pull speed at start (game)
    pub grapple_ramp_min: f64,
    /// Pull ramp time (game)
    pub grapple_ramp_time: f64,
    /// Pull accel limit (guess)
    pub grapple_pull_accel: f64,
    /// Rope springiness. Pull per inch of stretch. Lower is bungee, higher is cable, 0 is a plain winch with no rope (guess)
    pub grapple_spring: f64,
    /// Rope damping. How fast the bounce dies away (guess)
    pub grapple_damp: f64,
    /// Tug on the bite. Inches of stretch the rope starts with, so it yanks you off your feet (guess)
    pub grapple_tug: f64,
    /// Upward launch kept. How much of the climb the grapple gave you survives letting go. 1 is a slingshot. The rest eases off like a running slowdown. Forward speed is always yours (guess)
    pub grapple_launch: f64,
    /// Steering accel. Look away from the hook and hold forward to swing (game)
    pub grapple_air_accel: f64,
    /// Steering speed cap (game)
    pub grapple_air_speed: f64,
    /// Sideways decel, no input (game)
    pub grapple_decel: f64,
    /// Gravity at start (game)
    pub grapple_grav_max: f64,
    /// Gravity at full pull (game)
    pub grapple_grav_min: f64,
    /// Detach distance (game)
    pub grapple_detach: f64,
    /// Detach lift (game)
    pub grapple_detach_up: f64,
    /// Arrival speed loss (game)
    pub grapple_loss: f64,
    /// Arrival loss floor (game)
    pub grapple_loss_floor: f64,
    /// Hook travel speed (guess)
    pub grapple_hook_speed: f64,
    /// Cooldown. 0 for practice. In game it drains and refills an energy meter (guess)
    pub grapple_cooldown: f64,
    /// Enabled (game)
    pub mantle: f64,
    /// Ledge reach (guess)
    pub mantle_reach: f64,
    /// Duration (recon)
    pub mantle_time: f64,
    /// Mantle jump. Late in a mantle, jump to leave the ledge early. 0 also turns off Mantle Boost. Superglides keep their own switch (recon)
    pub mantle_jump: f64,
    /// Mantle Boost. Late in a mantle, jump to launch off the ledge. 0 is a plain jump. Uses the superglide window (recon)
    pub mantle_boost: f64,
    /// Boost speed. Said to go a bit further than a superglide. No number published (guess)
    pub mantle_boost_speed: f64,
    /// Boost height setting. Said to go a bit higher than a superglide. No number published (guess)
    pub mantle_boost_height: f64,
    /// Enabled. Late in a mantle: jump, then crouch one tick later (recon)
    pub superglide: f64,
    /// Window before mantle ends (recon)
    pub glide_window: f64,
    /// Max ticks jump to crouch. 1 is the real timing. Raise it to learn (recon)
    pub glide_gap: f64,
    /// Mouse sensitivity. 0.022° per count, as in Source (guess)
    pub mouse_sens: f64,
    /// FOV (4:3, as in the games). Game base 70 × max in-game scale. About 123° across a 16:9 screen (recon)
    pub fov: f64,
    /// View bob (guess)
    pub view_bob: f64,
    /// Slide FOV scale (game)
    pub slide_fov: f64,
    /// Wall-run tilt. Starts just before contact (recon)
    pub wall_tilt: f64,
    /// View follows curved walls. 0 = turn yourself (guess)
    pub wall_follow: f64,
    /// Stick yaw °/s. Sensitivity row 3 of 0–7 in Titanfall 2 (game)
    pub pad_yaw: f64,
    /// Stick pitch °/s (game)
    pub pad_pitch: f64,
    /// Full-stick extra yaw °/s (game)
    pub pad_turn_boost: f64,
    /// Extra yaw ramp time (game)
    pub pad_turn_time: f64,
    /// Stick curve exponent. Classic = 2, Steady = 3 (game)
    pub pad_curve: f64,
    /// Stick deadzone (guess)
    pub pad_deadzone: f64,
    /// Invert stick pitch (guess)
    pub pad_invert: f64,
    /// Time scale. Below 1 to study a move, above 1 to test whether you want it faster (guess)
    pub time_scale: f64,
    /// Sound volume (guess)
    pub volume: f64,
}

/// Names accepted by [`Params::preset`].
pub const PRESETS: [&str; 5] = ["All moves", "Titanfall-inspired, multiplayer", "Titanfall-inspired, campaign", "Apex-inspired", "Forgiving"];

/// Range, label and source of every parameter, in the same order as [`Params`]. Handy for tuning panels.
pub const SPECS: [Spec; 131] = [
    Spec { name: "walkSpeed", group: "Ground", label: "Walk speed", default: 173.5, min: 50.0, max: 500.0, step: 0.5, source: Source::Game, note: "" },
    Spec { name: "sprintSpeed", group: "Ground", label: "Sprint speed", default: 260.0, min: 100.0, max: 800.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "crouchSpeed", group: "Ground", label: "Crouch speed", default: 80.0, min: 20.0, max: 300.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "groundAccel", group: "Ground", label: "Acceleration", default: 2500.0, min: 200.0, max: 8000.0, step: 50.0, source: Source::Recon, note: "Linear, hu/s²" },
    Spec { name: "groundDecel", group: "Ground", label: "Deceleration", default: 1500.0, min: 100.0, max: 8000.0, step: 50.0, source: Source::Recon, note: "Linear, so extra speed takes time to bleed off" },
    Spec { name: "stepHeight", group: "Ground", label: "Step height", default: 18.0, min: 0.0, max: 40.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "autoSprint", group: "Ground", label: "Auto-sprint", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Guess, note: "1 = sprint whenever moving forward" },
    Spec { name: "sprintAnyWay", group: "Ground", label: "Sprint in any direction", default: 0.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Guess, note: "0 = forward only, as in the games. 1 = sideways and backward too: circling on the spot stays put" },
    Spec { name: "gravityScale", group: "Jump", label: "Gravity scale", default: 0.8, min: 0.2, max: 2.0, step: 0.01, source: Source::Game, note: "× 800 hu/s²" },
    Spec { name: "jumpHeight", group: "Jump", label: "Jump height", default: 60.0, min: 10.0, max: 200.0, step: 1.0, source: Source::Game, note: "Computed at full gravity, so the real apex is higher" },
    Spec { name: "doubleJump", group: "Jump", label: "Double jump enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Game, note: "0 also ignores the one a launch pad gives back" },
    Spec { name: "airJumps", group: "Jump", label: "Air jumps", default: 1.0, min: 0.0, max: 3.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "airJumpHeight", group: "Jump", label: "Air jump height", default: 60.0, min: 10.0, max: 200.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "airJumpHorz", group: "Jump", label: "Air jump steer speed", default: 180.0, min: 0.0, max: 500.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "airJumpMinFrac", group: "Jump", label: "Early air jump fraction", default: 0.25, min: 0.0, max: 1.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "coyoteTime", group: "Jump", label: "Coyote time", default: 0.2, min: 0.0, max: 0.5, step: 0.01, source: Source::Recon, note: "" },
    Spec { name: "jumpBufferTicks", group: "Jump", label: "Jump buffer (ticks)", default: 1.0, min: 0.0, max: 12.0, step: 1.0, source: Source::Recon, note: "Raise for easier hops and wall kicks" },
    Spec { name: "skipTime", group: "Jump", label: "Hop window", default: 0.1, min: 0.0, max: 0.4, step: 0.01, source: Source::Recon, note: "Jumping this soon after landing counts as a hop" },
    Spec { name: "skipHeightFrac", group: "Jump", label: "Hop height fraction", default: 0.75, min: 0.2, max: 1.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "skipSpeedLoss", group: "Jump", label: "Hop speed loss", default: 12.0, min: 0.0, max: 100.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "skipSpeedRetain", group: "Jump", label: "Hop loss floor", default: 450.0, min: 0.0, max: 1500.0, step: 10.0, source: Source::Recon, note: "Hops never slow you below this" },
    Spec { name: "jumpFatigue", group: "Jump", label: "Apex jump fatigue", default: 0.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Replaces the hop rules: 16 hu jumps right after landing, full height after 0.75 s" },
    Spec { name: "airAccel", group: "Air", label: "Air acceleration", default: 500.0, min: 0.0, max: 3000.0, step: 10.0, source: Source::Recon, note: "Inactive Titanfall 2 setting is 540" },
    Spec { name: "airSpeedCap", group: "Air", label: "Air speed cap", default: 60.0, min: 5.0, max: 300.0, step: 1.0, source: Source::Recon, note: "Higher = stronger air strafing. Inactive Titanfall 2 setting is 70" },
    Spec { name: "airRedirect", group: "Air", label: "Passive redirect", default: 2.0, min: 0.0, max: 500.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "lurch", group: "Lurch", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Tap-strafing too" },
    Spec { name: "lurchStrength", group: "Lurch", label: "Strength", default: 0.7, min: 0.0, max: 1.0, step: 0.05, source: Source::Recon, note: "Key taps after a jump bend momentum. Tap-strafing is this, stacked" },
    Spec { name: "lurchMax", group: "Lurch", label: "Max change (× sprint)", default: 0.7, min: 0.0, max: 3.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "lurchFullUntil", group: "Lurch", label: "Full strength until", default: 0.2, min: 0.0, max: 2.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "lurchZeroAt", group: "Lurch", label: "Fades out by", default: 0.5, min: 0.05, max: 3.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "slide", group: "Slide", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "0 = crouching just slows you to a crouch. Superglides keep their own switch" },
    Spec { name: "slideStartSpeed", group: "Slide", label: "Min start speed", default: 200.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "slideAirSpeed", group: "Slide", label: "Min start speed, landing", default: 90.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Recon, note: "Hold crouch before you land from a jump" },
    Spec { name: "slideAirFall", group: "Slide", label: "Fall speed that counts as landing", default: 200.0, min: 0.0, max: 800.0, step: 10.0, source: Source::Recon, note: "" },
    Spec { name: "slideStopSpeed", group: "Slide", label: "Ends below", default: 125.0, min: 0.0, max: 400.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "slideBoost", group: "Slide", label: "Boost", default: 150.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "slideBoostCap", group: "Slide", label: "Boost cap", default: 400.0, min: 0.0, max: 1200.0, step: 10.0, source: Source::Recon, note: "The boost never lifts you past this" },
    Spec { name: "slideCooldown", group: "Slide", label: "Boost cooldown", default: 2.0, min: 0.0, max: 5.0, step: 0.1, source: Source::Recon, note: "" },
    Spec { name: "slideDecel", group: "Slide", label: "Linear decel", default: 50.0, min: 0.0, max: 500.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "slideDecay", group: "Slide", label: "Speed kept per second", default: 0.7, min: 0.1, max: 1.0, step: 0.01, source: Source::Game, note: "" },
    Spec { name: "slideBrake", group: "Slide", label: "Braking decel", default: 400.0, min: 0.0, max: 2000.0, step: 10.0, source: Source::Recon, note: "" },
    Spec { name: "slideStandSpeed", group: "Slide", label: "Can stand below", default: 350.0, min: 0.0, max: 1000.0, step: 10.0, source: Source::Recon, note: "" },
    Spec { name: "slideSteer", group: "Slide", label: "Steering accel", default: 50.0, min: 0.0, max: 1000.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "slideSlope", group: "Slide", label: "Slope gravity fraction", default: 1.0, min: 0.0, max: 3.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "slideStepLoss", group: "Slide", label: "Speed lost per hu stepped", default: 10.0, min: 0.0, max: 40.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "slideJumpHeight", group: "Slide", label: "Slide jump height", default: 50.0, min: 10.0, max: 200.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "wallRun", group: "Wall run", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "wallSpeed", group: "Wall run", label: "Max speed along wall", default: 420.0, min: 100.0, max: 1200.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallSpeedUp", group: "Wall run", label: "Max climb speed", default: 225.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallAccel", group: "Wall run", label: "Accel along wall", default: 1500.0, min: 100.0, max: 6000.0, step: 50.0, source: Source::Game, note: "" },
    Spec { name: "wallAccelUp", group: "Wall run", label: "Accel up wall", default: 360.0, min: 0.0, max: 3000.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "wallFriction", group: "Wall run", label: "Friction", default: 4.0, min: 0.0, max: 12.0, step: 0.1, source: Source::Recon, note: "Proportional to speed. This is what makes quick kicks pay" },
    Spec { name: "wallTime", group: "Wall run", label: "Time limit", default: 1.75, min: 0.2, max: 6.0, step: 0.05, source: Source::Game, note: "" },
    Spec { name: "wallGravityRamp", group: "Wall run", label: "Gravity ramp-in", default: 0.7, min: 0.05, max: 3.0, step: 0.05, source: Source::Game, note: "" },
    Spec { name: "wallSlipStart", group: "Wall run", label: "Slip starts", default: 1.5, min: 0.0, max: 5.0, step: 0.1, source: Source::Game, note: "" },
    Spec { name: "wallSlipTime", group: "Wall run", label: "Slip duration", default: 1.0, min: 0.1, max: 5.0, step: 0.1, source: Source::Recon, note: "" },
    Spec { name: "wallUpBoost", group: "Wall run", label: "Attach lift", default: 250.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "wallUpPush", group: "Wall run", label: "Auto climb input", default: 0.65, min: 0.0, max: 1.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "wallJumpOut", group: "Wall run", label: "Jump: outward", default: 205.0, min: 0.0, max: 800.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallJumpUp", group: "Wall run", label: "Jump: up", default: 230.0, min: 0.0, max: 800.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallJumpInput", group: "Wall run", label: "Jump: input direction", default: 80.0, min: 0.0, max: 600.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallFallAway", group: "Wall run", label: "Fall-off push", default: 70.0, min: 0.0, max: 400.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "wallStickDist", group: "Wall run", label: "Stick distance", default: 13.0, min: 2.0, max: 40.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "wallHold", group: "Wall run", label: "Hold height", default: 1.0, min: 0.0, max: 1.0, step: 0.05, source: Source::Guess, note: "Running forward at speed keeps you level until the slip starts. 0 = gravity wins sooner" },
    Spec { name: "wallUpAngle", group: "Wall run", label: "Forward means up within (°)", default: 15.0, min: 0.0, max: 45.0, step: 1.0, source: Source::Guess, note: "Of looking straight at the wall. Otherwise forward keeps you running. 45 is the stricter reconstruction" },
    Spec { name: "climb", group: "Climb", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Used when facing a wall. Turn along the wall to wall run instead" },
    Spec { name: "climbSpeed", group: "Climb", label: "Climb speed", default: 225.0, min: 0.0, max: 800.0, step: 5.0, source: Source::Recon, note: "" },
    Spec { name: "climbSide", group: "Climb", label: "Sideways speed", default: 258.0, min: 0.0, max: 800.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "climbSideUp", group: "Climb", label: "Sideways speed while climbing", default: 115.0, min: 0.0, max: 800.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "climbAccel", group: "Climb", label: "Acceleration", default: 1500.0, min: 100.0, max: 6000.0, step: 50.0, source: Source::Guess, note: "" },
    Spec { name: "climbSlip", group: "Climb", label: "Slip gravity, no input", default: 0.35, min: 0.0, max: 1.0, step: 0.05, source: Source::Guess, note: "" },
    Spec { name: "climbReach", group: "Climb", label: "Height per climb", default: 100.0, min: 10.0, max: 600.0, step: 5.0, source: Source::Recon, note: "Above where you grabbed on" },
    Spec { name: "climbCutoff", group: "Climb", label: "Height above last ground", default: 147.0, min: 47.0, max: 1000.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "climbHang", group: "Climb", label: "Time limit when not rising", default: 1.0, min: 0.1, max: 10.0, step: 0.1, source: Source::Recon, note: "" },
    Spec { name: "climbEndBoost", group: "Climb", label: "Pop at the top", default: 28.0, min: 0.0, max: 200.0, step: 1.0, source: Source::Recon, note: "hu of height" },
    Spec { name: "climbPenalty", group: "Climb", label: "Height lost per detach", default: 128.0, min: 0.0, max: 400.0, step: 1.0, source: Source::Recon, note: "Doubled by wall bounces and pushes. Resets on landing" },
    Spec { name: "wallBounce", group: "Wall bounce", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "0 = a jump off a climb is a plain push, with no height of its own" },
    Spec { name: "bounceLow", group: "Wall bounce", label: "Green zone starts", default: 19.0, min: 0.0, max: 200.0, step: 1.0, source: Source::Recon, note: "Feet height above the last ground you touched" },
    Spec { name: "bounceHigh", group: "Wall bounce", label: "Green zone ends", default: 47.0, min: 0.0, max: 300.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "bounceRise", group: "Wall bounce", label: "Rise at zone bottom", default: 110.0, min: 0.0, max: 500.0, step: 1.0, source: Source::Recon, note: "Derived from measured bounce speeds of 350 to 484" },
    Spec { name: "bounceRiseTop", group: "Wall bounce", label: "Rise at zone top", default: 38.0, min: 0.0, max: 500.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "bounceOut", group: "Wall bounce", label: "Outward speed", default: 258.0, min: 0.0, max: 800.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "bounceMiniRise", group: "Wall bounce", label: "Mini-bounce rise", default: 28.0, min: 0.0, max: 300.0, step: 1.0, source: Source::Recon, note: "Below the green zone" },
    Spec { name: "bounceMiniOut", group: "Wall bounce", label: "Mini-bounce outward", default: 188.0, min: 0.0, max: 800.0, step: 1.0, source: Source::Recon, note: "" },
    Spec { name: "bounceInput", group: "Wall bounce", label: "Side input push", default: 80.0, min: 0.0, max: 400.0, step: 5.0, source: Source::Guess, note: "" },
    Spec { name: "grapple", group: "Grapple", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Game, note: "0 ignores the button, and lets go if the hook is out" },
    Spec { name: "grappleRange", group: "Grapple", label: "Range", default: 1100.0, min: 200.0, max: 5000.0, step: 50.0, source: Source::Game, note: "" },
    Spec { name: "grapplePull", group: "Grapple", label: "Pull speed added", default: 900.0, min: 100.0, max: 3000.0, step: 25.0, source: Source::Guess, note: "Reached at the end of the ramp" },
    Spec { name: "grappleRampMin", group: "Grapple", label: "Pull speed at start", default: 50.0, min: 0.0, max: 1000.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "grappleRampTime", group: "Grapple", label: "Pull ramp time", default: 1.5, min: 0.05, max: 4.0, step: 0.05, source: Source::Game, note: "" },
    Spec { name: "grapplePullAccel", group: "Grapple", label: "Pull accel limit", default: 2400.0, min: 200.0, max: 10000.0, step: 100.0, source: Source::Guess, note: "" },
    Spec { name: "grappleSpring", group: "Grapple", label: "Rope springiness", default: 20.0, min: 0.0, max: 200.0, step: 1.0, source: Source::Guess, note: "Pull per inch of stretch. Lower is bungee, higher is cable, 0 is a plain winch with no rope" },
    Spec { name: "grappleDamp", group: "Grapple", label: "Rope damping", default: 3.0, min: 0.0, max: 20.0, step: 0.5, source: Source::Guess, note: "How fast the bounce dies away" },
    Spec { name: "grappleTug", group: "Grapple", label: "Tug on the bite", default: 80.0, min: 0.0, max: 200.0, step: 5.0, source: Source::Guess, note: "Inches of stretch the rope starts with, so it yanks you off your feet" },
    Spec { name: "grappleLaunch", group: "Grapple", label: "Upward launch kept", default: 0.7, min: 0.0, max: 1.0, step: 0.05, source: Source::Guess, note: "How much of the climb the grapple gave you survives letting go. 1 is a slingshot. The rest eases off like a running slowdown. Forward speed is always yours" },
    Spec { name: "grappleAirAccel", group: "Grapple", label: "Steering accel", default: 650.0, min: 0.0, max: 4000.0, step: 25.0, source: Source::Game, note: "Look away from the hook and hold forward to swing" },
    Spec { name: "grappleAirSpeed", group: "Grapple", label: "Steering speed cap", default: 420.0, min: 0.0, max: 2000.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "grappleDecel", group: "Grapple", label: "Sideways decel, no input", default: 425.0, min: 0.0, max: 2000.0, step: 25.0, source: Source::Game, note: "" },
    Spec { name: "grappleGravMax", group: "Grapple", label: "Gravity at start", default: 0.7, min: 0.0, max: 1.0, step: 0.05, source: Source::Game, note: "" },
    Spec { name: "grappleGravMin", group: "Grapple", label: "Gravity at full pull", default: 0.25, min: 0.0, max: 1.0, step: 0.05, source: Source::Game, note: "" },
    Spec { name: "grappleDetach", group: "Grapple", label: "Detach distance", default: 50.0, min: 10.0, max: 300.0, step: 5.0, source: Source::Game, note: "" },
    Spec { name: "grappleDetachUp", group: "Grapple", label: "Detach lift", default: 200.0, min: 0.0, max: 800.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "grappleLoss", group: "Grapple", label: "Arrival speed loss", default: 300.0, min: 0.0, max: 1000.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "grappleLossFloor", group: "Grapple", label: "Arrival loss floor", default: 460.0, min: 0.0, max: 2000.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "grappleHookSpeed", group: "Grapple", label: "Hook travel speed", default: 4000.0, min: 500.0, max: 20000.0, step: 100.0, source: Source::Guess, note: "" },
    Spec { name: "grappleCooldown", group: "Grapple", label: "Cooldown", default: 0.0, min: 0.0, max: 30.0, step: 0.5, source: Source::Guess, note: "0 for practice. In game it drains and refills an energy meter" },
    Spec { name: "mantle", group: "Mantle", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Game, note: "" },
    Spec { name: "mantleReach", group: "Mantle", label: "Ledge reach", default: 60.0, min: 20.0, max: 120.0, step: 1.0, source: Source::Guess, note: "" },
    Spec { name: "mantleTime", group: "Mantle", label: "Duration", default: 0.3, min: 0.05, max: 1.0, step: 0.05, source: Source::Recon, note: "" },
    Spec { name: "mantleJump", group: "Mantle", label: "Mantle jump", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Late in a mantle, jump to leave the ledge early. 0 also turns off Mantle Boost. Superglides keep their own switch" },
    Spec { name: "mantleBoost", group: "Mantle", label: "Mantle Boost", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Late in a mantle, jump to launch off the ledge. 0 is a plain jump. Uses the superglide window" },
    Spec { name: "mantleBoostSpeed", group: "Mantle", label: "Boost speed", default: 430.0, min: 200.0, max: 800.0, step: 5.0, source: Source::Guess, note: "Said to go a bit further than a superglide. No number published" },
    Spec { name: "mantleBoostHeight", group: "Mantle", label: "Boost height setting", default: 75.0, min: 20.0, max: 200.0, step: 1.0, source: Source::Guess, note: "Said to go a bit higher than a superglide. No number published" },
    Spec { name: "superglide", group: "Superglide", label: "Enabled", default: 1.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Recon, note: "Late in a mantle: jump, then crouch one tick later" },
    Spec { name: "glideWindow", group: "Superglide", label: "Window before mantle ends", default: 0.15, min: 0.02, max: 1.0, step: 0.01, source: Source::Recon, note: "" },
    Spec { name: "glideGap", group: "Superglide", label: "Max ticks jump to crouch", default: 1.0, min: 1.0, max: 12.0, step: 1.0, source: Source::Recon, note: "1 is the real timing. Raise it to learn" },
    Spec { name: "mouseSens", group: "Look", label: "Mouse sensitivity", default: 2.5, min: 0.1, max: 15.0, step: 0.1, source: Source::Guess, note: "0.022° per count, as in Source" },
    Spec { name: "fov", group: "Look", label: "FOV (4:3, as in the games)", default: 108.0, min: 60.0, max: 130.0, step: 1.0, source: Source::Recon, note: "Game base 70 × max in-game scale. About 123° across a 16:9 screen" },
    Spec { name: "viewBob", group: "Look", label: "View bob", default: 1.0, min: 0.0, max: 3.0, step: 0.1, source: Source::Guess, note: "" },
    Spec { name: "slideFov", group: "Look", label: "Slide FOV scale", default: 1.1, min: 1.0, max: 1.4, step: 0.01, source: Source::Game, note: "" },
    Spec { name: "wallTilt", group: "Look", label: "Wall-run tilt", default: 15.0, min: 0.0, max: 30.0, step: 1.0, source: Source::Recon, note: "Starts just before contact" },
    Spec { name: "wallFollow", group: "Look", label: "View follows curved walls", default: 1.0, min: 0.0, max: 1.0, step: 0.1, source: Source::Guess, note: "0 = turn yourself" },
    Spec { name: "padYaw", group: "Look", label: "Stick yaw °/s", default: 240.0, min: 40.0, max: 800.0, step: 10.0, source: Source::Game, note: "Sensitivity row 3 of 0–7 in Titanfall 2" },
    Spec { name: "padPitch", group: "Look", label: "Stick pitch °/s", default: 200.0, min: 40.0, max: 800.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "padTurnBoost", group: "Look", label: "Full-stick extra yaw °/s", default: 220.0, min: 0.0, max: 600.0, step: 10.0, source: Source::Game, note: "" },
    Spec { name: "padTurnTime", group: "Look", label: "Extra yaw ramp time", default: 0.3, min: 0.01, max: 1.0, step: 0.01, source: Source::Game, note: "" },
    Spec { name: "padCurve", group: "Look", label: "Stick curve exponent", default: 2.0, min: 1.0, max: 4.0, step: 0.1, source: Source::Game, note: "Classic = 2, Steady = 3" },
    Spec { name: "padDeadzone", group: "Look", label: "Stick deadzone", default: 0.15, min: 0.0, max: 0.5, step: 0.01, source: Source::Guess, note: "" },
    Spec { name: "padInvert", group: "Look", label: "Invert stick pitch", default: 0.0, min: 0.0, max: 1.0, step: 1.0, source: Source::Guess, note: "" },
    Spec { name: "timeScale", group: "Harness", label: "Time scale", default: 1.0, min: 0.1, max: 1.5, step: 0.05, source: Source::Guess, note: "Below 1 to study a move, above 1 to test whether you want it faster" },
    Spec { name: "volume", group: "Harness", label: "Sound volume", default: 0.5, min: 0.0, max: 1.0, step: 0.05, source: Source::Guess, note: "" },
];

impl Default for Params {
    fn default() -> Self {
        Self {
            walk_speed: 173.5,
            sprint_speed: 260.0,
            crouch_speed: 80.0,
            ground_accel: 2500.0,
            ground_decel: 1500.0,
            step_height: 18.0,
            auto_sprint: 1.0,
            sprint_any_way: 0.0,
            gravity_scale: 0.8,
            jump_height: 60.0,
            double_jump: 1.0,
            air_jumps: 1.0,
            air_jump_height: 60.0,
            air_jump_horz: 180.0,
            air_jump_min_frac: 0.25,
            coyote_time: 0.2,
            jump_buffer_ticks: 1.0,
            skip_time: 0.1,
            skip_height_frac: 0.75,
            skip_speed_loss: 12.0,
            skip_speed_retain: 450.0,
            jump_fatigue: 0.0,
            air_accel: 500.0,
            air_speed_cap: 60.0,
            air_redirect: 2.0,
            lurch: 1.0,
            lurch_strength: 0.7,
            lurch_max: 0.7,
            lurch_full_until: 0.2,
            lurch_zero_at: 0.5,
            slide: 1.0,
            slide_start_speed: 200.0,
            slide_air_speed: 90.0,
            slide_air_fall: 200.0,
            slide_stop_speed: 125.0,
            slide_boost: 150.0,
            slide_boost_cap: 400.0,
            slide_cooldown: 2.0,
            slide_decel: 50.0,
            slide_decay: 0.7,
            slide_brake: 400.0,
            slide_stand_speed: 350.0,
            slide_steer: 50.0,
            slide_slope: 1.0,
            slide_step_loss: 10.0,
            slide_jump_height: 50.0,
            wall_run: 1.0,
            wall_speed: 420.0,
            wall_speed_up: 225.0,
            wall_accel: 1500.0,
            wall_accel_up: 360.0,
            wall_friction: 4.0,
            wall_time: 1.75,
            wall_gravity_ramp: 0.7,
            wall_slip_start: 1.5,
            wall_slip_time: 1.0,
            wall_up_boost: 250.0,
            wall_up_push: 0.65,
            wall_jump_out: 205.0,
            wall_jump_up: 230.0,
            wall_jump_input: 80.0,
            wall_fall_away: 70.0,
            wall_stick_dist: 13.0,
            wall_hold: 1.0,
            wall_up_angle: 15.0,
            climb: 1.0,
            climb_speed: 225.0,
            climb_side: 258.0,
            climb_side_up: 115.0,
            climb_accel: 1500.0,
            climb_slip: 0.35,
            climb_reach: 100.0,
            climb_cutoff: 147.0,
            climb_hang: 1.0,
            climb_end_boost: 28.0,
            climb_penalty: 128.0,
            wall_bounce: 1.0,
            bounce_low: 19.0,
            bounce_high: 47.0,
            bounce_rise: 110.0,
            bounce_rise_top: 38.0,
            bounce_out: 258.0,
            bounce_mini_rise: 28.0,
            bounce_mini_out: 188.0,
            bounce_input: 80.0,
            grapple: 1.0,
            grapple_range: 1100.0,
            grapple_pull: 900.0,
            grapple_ramp_min: 50.0,
            grapple_ramp_time: 1.5,
            grapple_pull_accel: 2400.0,
            grapple_spring: 20.0,
            grapple_damp: 3.0,
            grapple_tug: 80.0,
            grapple_launch: 0.7,
            grapple_air_accel: 650.0,
            grapple_air_speed: 420.0,
            grapple_decel: 425.0,
            grapple_grav_max: 0.7,
            grapple_grav_min: 0.25,
            grapple_detach: 50.0,
            grapple_detach_up: 200.0,
            grapple_loss: 300.0,
            grapple_loss_floor: 460.0,
            grapple_hook_speed: 4000.0,
            grapple_cooldown: 0.0,
            mantle: 1.0,
            mantle_reach: 60.0,
            mantle_time: 0.3,
            mantle_jump: 1.0,
            mantle_boost: 1.0,
            mantle_boost_speed: 430.0,
            mantle_boost_height: 75.0,
            superglide: 1.0,
            glide_window: 0.15,
            glide_gap: 1.0,
            mouse_sens: 2.5,
            fov: 108.0,
            view_bob: 1.0,
            slide_fov: 1.1,
            wall_tilt: 15.0,
            wall_follow: 1.0,
            pad_yaw: 240.0,
            pad_pitch: 200.0,
            pad_turn_boost: 220.0,
            pad_turn_time: 0.3,
            pad_curve: 2.0,
            pad_deadzone: 0.15,
            pad_invert: 0.0,
            time_scale: 1.0,
            volume: 0.5,
        }
    }
}

impl Params {
    /// A named starting point, or `None` if the name is not in [`PRESETS`].
    pub fn preset(name: &str) -> Option<Self> {
        let base = Self::default();
        Some(match name {
            "All moves" => base,
            "Titanfall-inspired, multiplayer" => Self { climb: 0.0, mantle_boost: 0.0, ..base },
            "Titanfall-inspired, campaign" => Self { climb: 0.0, mantle_boost: 0.0, walk_speed: 162.5, sprint_speed: 243.0, gravity_scale: 0.75, wall_speed: 340.0, wall_accel: 1400.0, wall_jump_input: 75.0, wall_gravity_ramp: 1.0, wall_slip_start: 2.0, grapple_loss_floor: 430.0, ..base },
            "Apex-inspired" => Self { air_jumps: 0.0, wall_run: 0.0, jump_fatigue: 1.0, gravity_scale: 1.0, jump_height: 56.0, slide_jump_height: 46.7, ..base },
            "Forgiving" => Self { jump_buffer_ticks: 6.0, glide_gap: 4.0, glide_window: 0.25, mantle_time: 0.4, skip_speed_loss: 0.0, slide_cooldown: 1.0, air_speed_cap: 90.0, wall_friction: 3.0, wall_time: 2.5, wall_slip_start: 2.1, ..base },
            _ => return None,
        })
    }

    /// Look a value up by the name used in `params.json`, such as `"sprintSpeed"`.
    pub fn get(&self, name: &str) -> Option<f64> {
        Some(match name {
            "walkSpeed" => self.walk_speed,
            "sprintSpeed" => self.sprint_speed,
            "crouchSpeed" => self.crouch_speed,
            "groundAccel" => self.ground_accel,
            "groundDecel" => self.ground_decel,
            "stepHeight" => self.step_height,
            "autoSprint" => self.auto_sprint,
            "sprintAnyWay" => self.sprint_any_way,
            "gravityScale" => self.gravity_scale,
            "jumpHeight" => self.jump_height,
            "doubleJump" => self.double_jump,
            "airJumps" => self.air_jumps,
            "airJumpHeight" => self.air_jump_height,
            "airJumpHorz" => self.air_jump_horz,
            "airJumpMinFrac" => self.air_jump_min_frac,
            "coyoteTime" => self.coyote_time,
            "jumpBufferTicks" => self.jump_buffer_ticks,
            "skipTime" => self.skip_time,
            "skipHeightFrac" => self.skip_height_frac,
            "skipSpeedLoss" => self.skip_speed_loss,
            "skipSpeedRetain" => self.skip_speed_retain,
            "jumpFatigue" => self.jump_fatigue,
            "airAccel" => self.air_accel,
            "airSpeedCap" => self.air_speed_cap,
            "airRedirect" => self.air_redirect,
            "lurch" => self.lurch,
            "lurchStrength" => self.lurch_strength,
            "lurchMax" => self.lurch_max,
            "lurchFullUntil" => self.lurch_full_until,
            "lurchZeroAt" => self.lurch_zero_at,
            "slide" => self.slide,
            "slideStartSpeed" => self.slide_start_speed,
            "slideAirSpeed" => self.slide_air_speed,
            "slideAirFall" => self.slide_air_fall,
            "slideStopSpeed" => self.slide_stop_speed,
            "slideBoost" => self.slide_boost,
            "slideBoostCap" => self.slide_boost_cap,
            "slideCooldown" => self.slide_cooldown,
            "slideDecel" => self.slide_decel,
            "slideDecay" => self.slide_decay,
            "slideBrake" => self.slide_brake,
            "slideStandSpeed" => self.slide_stand_speed,
            "slideSteer" => self.slide_steer,
            "slideSlope" => self.slide_slope,
            "slideStepLoss" => self.slide_step_loss,
            "slideJumpHeight" => self.slide_jump_height,
            "wallRun" => self.wall_run,
            "wallSpeed" => self.wall_speed,
            "wallSpeedUp" => self.wall_speed_up,
            "wallAccel" => self.wall_accel,
            "wallAccelUp" => self.wall_accel_up,
            "wallFriction" => self.wall_friction,
            "wallTime" => self.wall_time,
            "wallGravityRamp" => self.wall_gravity_ramp,
            "wallSlipStart" => self.wall_slip_start,
            "wallSlipTime" => self.wall_slip_time,
            "wallUpBoost" => self.wall_up_boost,
            "wallUpPush" => self.wall_up_push,
            "wallJumpOut" => self.wall_jump_out,
            "wallJumpUp" => self.wall_jump_up,
            "wallJumpInput" => self.wall_jump_input,
            "wallFallAway" => self.wall_fall_away,
            "wallStickDist" => self.wall_stick_dist,
            "wallHold" => self.wall_hold,
            "wallUpAngle" => self.wall_up_angle,
            "climb" => self.climb,
            "climbSpeed" => self.climb_speed,
            "climbSide" => self.climb_side,
            "climbSideUp" => self.climb_side_up,
            "climbAccel" => self.climb_accel,
            "climbSlip" => self.climb_slip,
            "climbReach" => self.climb_reach,
            "climbCutoff" => self.climb_cutoff,
            "climbHang" => self.climb_hang,
            "climbEndBoost" => self.climb_end_boost,
            "climbPenalty" => self.climb_penalty,
            "wallBounce" => self.wall_bounce,
            "bounceLow" => self.bounce_low,
            "bounceHigh" => self.bounce_high,
            "bounceRise" => self.bounce_rise,
            "bounceRiseTop" => self.bounce_rise_top,
            "bounceOut" => self.bounce_out,
            "bounceMiniRise" => self.bounce_mini_rise,
            "bounceMiniOut" => self.bounce_mini_out,
            "bounceInput" => self.bounce_input,
            "grapple" => self.grapple,
            "grappleRange" => self.grapple_range,
            "grapplePull" => self.grapple_pull,
            "grappleRampMin" => self.grapple_ramp_min,
            "grappleRampTime" => self.grapple_ramp_time,
            "grapplePullAccel" => self.grapple_pull_accel,
            "grappleSpring" => self.grapple_spring,
            "grappleDamp" => self.grapple_damp,
            "grappleTug" => self.grapple_tug,
            "grappleLaunch" => self.grapple_launch,
            "grappleAirAccel" => self.grapple_air_accel,
            "grappleAirSpeed" => self.grapple_air_speed,
            "grappleDecel" => self.grapple_decel,
            "grappleGravMax" => self.grapple_grav_max,
            "grappleGravMin" => self.grapple_grav_min,
            "grappleDetach" => self.grapple_detach,
            "grappleDetachUp" => self.grapple_detach_up,
            "grappleLoss" => self.grapple_loss,
            "grappleLossFloor" => self.grapple_loss_floor,
            "grappleHookSpeed" => self.grapple_hook_speed,
            "grappleCooldown" => self.grapple_cooldown,
            "mantle" => self.mantle,
            "mantleReach" => self.mantle_reach,
            "mantleTime" => self.mantle_time,
            "mantleJump" => self.mantle_jump,
            "mantleBoost" => self.mantle_boost,
            "mantleBoostSpeed" => self.mantle_boost_speed,
            "mantleBoostHeight" => self.mantle_boost_height,
            "superglide" => self.superglide,
            "glideWindow" => self.glide_window,
            "glideGap" => self.glide_gap,
            "mouseSens" => self.mouse_sens,
            "fov" => self.fov,
            "viewBob" => self.view_bob,
            "slideFov" => self.slide_fov,
            "wallTilt" => self.wall_tilt,
            "wallFollow" => self.wall_follow,
            "padYaw" => self.pad_yaw,
            "padPitch" => self.pad_pitch,
            "padTurnBoost" => self.pad_turn_boost,
            "padTurnTime" => self.pad_turn_time,
            "padCurve" => self.pad_curve,
            "padDeadzone" => self.pad_deadzone,
            "padInvert" => self.pad_invert,
            "timeScale" => self.time_scale,
            "volume" => self.volume,
            _ => return None,
        })
    }

    /// Mutable access by `params.json` name.
    pub fn get_mut(&mut self, name: &str) -> Option<&mut f64> {
        Some(match name {
            "walkSpeed" => &mut self.walk_speed,
            "sprintSpeed" => &mut self.sprint_speed,
            "crouchSpeed" => &mut self.crouch_speed,
            "groundAccel" => &mut self.ground_accel,
            "groundDecel" => &mut self.ground_decel,
            "stepHeight" => &mut self.step_height,
            "autoSprint" => &mut self.auto_sprint,
            "sprintAnyWay" => &mut self.sprint_any_way,
            "gravityScale" => &mut self.gravity_scale,
            "jumpHeight" => &mut self.jump_height,
            "doubleJump" => &mut self.double_jump,
            "airJumps" => &mut self.air_jumps,
            "airJumpHeight" => &mut self.air_jump_height,
            "airJumpHorz" => &mut self.air_jump_horz,
            "airJumpMinFrac" => &mut self.air_jump_min_frac,
            "coyoteTime" => &mut self.coyote_time,
            "jumpBufferTicks" => &mut self.jump_buffer_ticks,
            "skipTime" => &mut self.skip_time,
            "skipHeightFrac" => &mut self.skip_height_frac,
            "skipSpeedLoss" => &mut self.skip_speed_loss,
            "skipSpeedRetain" => &mut self.skip_speed_retain,
            "jumpFatigue" => &mut self.jump_fatigue,
            "airAccel" => &mut self.air_accel,
            "airSpeedCap" => &mut self.air_speed_cap,
            "airRedirect" => &mut self.air_redirect,
            "lurch" => &mut self.lurch,
            "lurchStrength" => &mut self.lurch_strength,
            "lurchMax" => &mut self.lurch_max,
            "lurchFullUntil" => &mut self.lurch_full_until,
            "lurchZeroAt" => &mut self.lurch_zero_at,
            "slide" => &mut self.slide,
            "slideStartSpeed" => &mut self.slide_start_speed,
            "slideAirSpeed" => &mut self.slide_air_speed,
            "slideAirFall" => &mut self.slide_air_fall,
            "slideStopSpeed" => &mut self.slide_stop_speed,
            "slideBoost" => &mut self.slide_boost,
            "slideBoostCap" => &mut self.slide_boost_cap,
            "slideCooldown" => &mut self.slide_cooldown,
            "slideDecel" => &mut self.slide_decel,
            "slideDecay" => &mut self.slide_decay,
            "slideBrake" => &mut self.slide_brake,
            "slideStandSpeed" => &mut self.slide_stand_speed,
            "slideSteer" => &mut self.slide_steer,
            "slideSlope" => &mut self.slide_slope,
            "slideStepLoss" => &mut self.slide_step_loss,
            "slideJumpHeight" => &mut self.slide_jump_height,
            "wallRun" => &mut self.wall_run,
            "wallSpeed" => &mut self.wall_speed,
            "wallSpeedUp" => &mut self.wall_speed_up,
            "wallAccel" => &mut self.wall_accel,
            "wallAccelUp" => &mut self.wall_accel_up,
            "wallFriction" => &mut self.wall_friction,
            "wallTime" => &mut self.wall_time,
            "wallGravityRamp" => &mut self.wall_gravity_ramp,
            "wallSlipStart" => &mut self.wall_slip_start,
            "wallSlipTime" => &mut self.wall_slip_time,
            "wallUpBoost" => &mut self.wall_up_boost,
            "wallUpPush" => &mut self.wall_up_push,
            "wallJumpOut" => &mut self.wall_jump_out,
            "wallJumpUp" => &mut self.wall_jump_up,
            "wallJumpInput" => &mut self.wall_jump_input,
            "wallFallAway" => &mut self.wall_fall_away,
            "wallStickDist" => &mut self.wall_stick_dist,
            "wallHold" => &mut self.wall_hold,
            "wallUpAngle" => &mut self.wall_up_angle,
            "climb" => &mut self.climb,
            "climbSpeed" => &mut self.climb_speed,
            "climbSide" => &mut self.climb_side,
            "climbSideUp" => &mut self.climb_side_up,
            "climbAccel" => &mut self.climb_accel,
            "climbSlip" => &mut self.climb_slip,
            "climbReach" => &mut self.climb_reach,
            "climbCutoff" => &mut self.climb_cutoff,
            "climbHang" => &mut self.climb_hang,
            "climbEndBoost" => &mut self.climb_end_boost,
            "climbPenalty" => &mut self.climb_penalty,
            "wallBounce" => &mut self.wall_bounce,
            "bounceLow" => &mut self.bounce_low,
            "bounceHigh" => &mut self.bounce_high,
            "bounceRise" => &mut self.bounce_rise,
            "bounceRiseTop" => &mut self.bounce_rise_top,
            "bounceOut" => &mut self.bounce_out,
            "bounceMiniRise" => &mut self.bounce_mini_rise,
            "bounceMiniOut" => &mut self.bounce_mini_out,
            "bounceInput" => &mut self.bounce_input,
            "grapple" => &mut self.grapple,
            "grappleRange" => &mut self.grapple_range,
            "grapplePull" => &mut self.grapple_pull,
            "grappleRampMin" => &mut self.grapple_ramp_min,
            "grappleRampTime" => &mut self.grapple_ramp_time,
            "grapplePullAccel" => &mut self.grapple_pull_accel,
            "grappleSpring" => &mut self.grapple_spring,
            "grappleDamp" => &mut self.grapple_damp,
            "grappleTug" => &mut self.grapple_tug,
            "grappleLaunch" => &mut self.grapple_launch,
            "grappleAirAccel" => &mut self.grapple_air_accel,
            "grappleAirSpeed" => &mut self.grapple_air_speed,
            "grappleDecel" => &mut self.grapple_decel,
            "grappleGravMax" => &mut self.grapple_grav_max,
            "grappleGravMin" => &mut self.grapple_grav_min,
            "grappleDetach" => &mut self.grapple_detach,
            "grappleDetachUp" => &mut self.grapple_detach_up,
            "grappleLoss" => &mut self.grapple_loss,
            "grappleLossFloor" => &mut self.grapple_loss_floor,
            "grappleHookSpeed" => &mut self.grapple_hook_speed,
            "grappleCooldown" => &mut self.grapple_cooldown,
            "mantle" => &mut self.mantle,
            "mantleReach" => &mut self.mantle_reach,
            "mantleTime" => &mut self.mantle_time,
            "mantleJump" => &mut self.mantle_jump,
            "mantleBoost" => &mut self.mantle_boost,
            "mantleBoostSpeed" => &mut self.mantle_boost_speed,
            "mantleBoostHeight" => &mut self.mantle_boost_height,
            "superglide" => &mut self.superglide,
            "glideWindow" => &mut self.glide_window,
            "glideGap" => &mut self.glide_gap,
            "mouseSens" => &mut self.mouse_sens,
            "fov" => &mut self.fov,
            "viewBob" => &mut self.view_bob,
            "slideFov" => &mut self.slide_fov,
            "wallTilt" => &mut self.wall_tilt,
            "wallFollow" => &mut self.wall_follow,
            "padYaw" => &mut self.pad_yaw,
            "padPitch" => &mut self.pad_pitch,
            "padTurnBoost" => &mut self.pad_turn_boost,
            "padTurnTime" => &mut self.pad_turn_time,
            "padCurve" => &mut self.pad_curve,
            "padDeadzone" => &mut self.pad_deadzone,
            "padInvert" => &mut self.pad_invert,
            "timeScale" => &mut self.time_scale,
            "volume" => &mut self.volume,
            _ => return None,
        })
    }
}

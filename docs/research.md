# Titanfall® 2 and Apex Legends™ movement research

Collected 2026-12-24. Speeds are hammer units per second (hu/s); 1 hu = 1 inch, so 1 hu/s = 0.09144 km/h.
That scale is confirmed by a [player's guide] quoting the in-game meter (sprint 22, wall run 31, slide 32 km/h), which matches
campaign sprint 243, wall run 340 and a slide of 350.
Defaults in `src/params.js` are tagged `game`, `recon` or `guess` to match the sections below.

## Checked against Titanfall 2 settings

Checked against publicly available Titanfall 2 settings.

| Value | Multiplayer | Campaign |
|---|---|---|
| Walk / sprint / crouch | 173.5 / 260 / 80 | 162.5 / 243 / 80 |
| Gravity scale | 0.80 | 0.75 |
| Jump height, step height | 60, 18 | same |
| Wall-run max speed, along / up | 420 / 225 | 340 / 225 |
| Wall-run accel, along / up | 1500 / 360 | 1400 / 360 |
| Wall-run time limit | 1.75 s | 1.75 s |
| Wall jump, out / up / input direction | 205 / 230 / 80 | 205 / 230 / 75 |
| Wall-run gravity ramp, slip start | 0.7 s, 1.5 s | 1.0 s, 2.0 s |
| Slide decel, velocity decay, FOV scale | 50, 0.7, 1.1 | same |
| Grapple steering accel / speed cap | 650 / 420 | same |
| Grapple gravity fraction | 0.25 to 0.7 | same |
| Grapple detach: length, lift, speed loss, loss floor | 33 to 50, 200, 300, 460 | floor 430 |
| Hull standing / crouched, eye height standing | 32×32×72 / 47, 60 | same |

Inactive (commented out) settings, so probably defaults or old values: grapple ramp 50 over 1.5 s, grapple decel 425, wall
fall-away 70, air speed 70, air acceleration 540, MP tick 1/60 s, SP tick 1/20 s.
Grapple range is 1100.

## Controls

- Official diagrams, keyboard and controller: [EA's Titanfall 2 PC manual], pages 2 to 7.
- Default pad binds: A jump, B crouch (toggle), LB tactical,
  RB ordnance, left stick click sprint, right stick click melee. Bumper Jumper swaps A and LB.
- Keyboard: WASD, Shift sprint, Space jump, Left Ctrl crouch/slide.
- Stick look: "Classic" curve is input squared, "Steady" is cubed.

| Sensitivity row | Yaw °/s | Pitch °/s | Extra yaw at full stick °/s | Ramp time |
|---|---|---|---|---|
| 0 | 50 | 50 | 60 | 0.5 s, after 0.05 s |
| 1 | 80 | 50 | 150 | 0.3 s |
| 2 | 160 | 120 | 220 | 0.33 s |
| 3 (harness default) | 240 | 200 | 220 | 0.3 s |
| 4 | 380 | 240 | 0 | |
| 5 | 450 | 300 | 0 | |
| 6, 7 | 500 | 500 | 0 | |

## Community reconstruction

[5xp/parkour] rebuilds this movement in Source with a full set of named values: lurch, slide boost, coyote time, hop
window, wall friction. It is campaign-tuned. We used its numbers and studied how it behaves. The code here is
written from scratch.

How height changes during a wall run isn't published. The [interview] describes gravity pulling the player down gradually,
along an arc. The settings start slipping only after 1.5 s (2 s in the campaign), which would mean little if you were already
sinking. So ours rises, holds level while you keep your speed, then sinks. Tagged `guess`.

## Apex, measured

From the [Apex Movement Wiki], which says the numbers are current to season 27: walk 173.5, sprint 260 (299 holstered),
crouch 80, slide boost 150 capped at 400 with a 2 s cooldown, slide jump 475, wall bounce 350 to 484. The ground
speeds match Titanfall 2 multiplayer exactly.

## Why it feels the way it does

1. **Speed is lost slowly.** Ground deceleration is linear and slides decay gently, so any gain is worth keeping.
2. **Boosts are capped.** A slide only lifts you to 400. Beyond that, speed must come from strafing, kicks, slopes or the grapple.
3. **Air control limits speed along your input, not total speed.** Input at right angles to travel both turns and accelerates you.
4. **Wall friction scales with speed** (4 per second) while the kick is a fixed push. At 700 hu/s each extra tick on
   the wall costs about 45 hu/s, so quick kicks pay without any special timing bonus. Below wall-run speed (about 375) the
   opposite holds: riding the wall first gains speed.
5. **Lurch** lets a fresh key press bend momentum for half a second after a jump. Tap-strafing is this, stacked.
   Controllers don't get it by default.
6. **Moves refresh each other.** Walls restore the double jump; landing crouched starts a slide.
7. **The camera leans before contact.** Respawn said this made wall running feel much better at once ([interview]).

## Climb, wall bounce, superglide

Measured by the Apex Movement Wiki: [climbing], [wall bounce], [superglide], [jump and fatigue].

| Rule | Value |
|---|---|
| Climb if looking within | 45.57° of the wall |
| Climb speed up / sideways / sideways while rising | 225 / 258 / 115 |
| Climb limits | 100 above the grab, 147 above last footing, 1 s if not rising |
| Pop at the top of a climb | 28 hu |
| Zones, feet above last footing | mini 0 to 19, green 19 to 47, neutral 47 to 147 |
| Outward speed, mini / others | 188 / 258 |
| Detach lowers the zones by | 128, or 256 for wall bounces and pushes |
| Superglide | in the last 0.15 s of a mantle: jump, then crouch one frame later |
| Jump | 56 hu high, 0.74 s; fatigued 16.3 hu, recovering by 0.75 s after landing |

Worked out from those, not published:

- Apex gravity is about 800: a 56 hu jump lasting 0.74 s gives 818.
- Green-zone rise of 38 to 110 hu, from bounce speeds of 350 to 484 with 258 of that outward.
- A superglide is a slide boost plus a full jump with no ground friction. Holstered, that predicts
  sqrt(460² + 285²) = 541, against a measured value of about 540. Unholstered it caps at 400 horizontally.

Mantle Boost (Season 27) is one press in the last 0.15 s of a mantle. The wiki's page says it goes a bit higher and further than a
superglide, has no cooldown, counts for jump fatigue and turns off lurching until you land. It gives no speed or height, and
neither do the patch notes, so ours are guesses.

Not modelled: weapon holstering, mantle hang and cancel.

A slide from the ground needs 200 hu/s. Landing crouched needs only 90, if you fall faster than 200, and gets the same boost
([slide page]).

## Field of view

These games quote FOV for a 4:3 screen ([forum thread]). 108 is about 123° across a 16:9 screen.

## Not found

Grapple pull speed, hook speed and how springy the rope is, exact air acceleration, default stick deadzone, climb acceleration and slip rate, and
any published Apex air-control values. These are guesses or assumptions.

## Further reading

- [TF2SR speedrun glossary]: definitions of lurch, tap-strafe, wall kicks, slant boost and many more Titanfall 2 tricks
- [Apex slide tech]: slide jump timing (below 350 hu/s, or 0.24 s into the slide) and air-slide rules
- [Apex mantle tech]: grabs, pulls, hangs and cancels
- [Apex Mantle Boost]: the official alternative to a superglide, and how the two differ
- [UCSD CSE 125 project]: a student team's own Titanfall-inspired values. Compared, but not used here

Independent research, not affiliated with or endorsed by Electronic Arts or Respawn Entertainment. See
[Trademarks](../README.md#trademarks).

[EA's Titanfall 2 PC manual]: https://eaassets-a.akamaihd.net/eahelp/manuals/titanfall-2-pc-ww.pdf
[5xp/parkour]: https://github.com/5xp/parkour
[Apex Movement Wiki]: https://apexmovement.tech/wiki/articles/Wiki%20help%3EVelocities%20collected%20in%20one%20place
[interview]: https://www.gamedeveloper.com/design/designer-interview-getting-i-titanfall-i-s-controls-just-right
[player's guide]: https://jeebsy.tumblr.com/post/616620840598093824/titanfall-advanced-movement-guide/amp
[climbing]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EClimb%20Fundamentals%3EClimb%20Fundamentals
[wall bounce]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EWallbounce%3EWallbounce%20article
[slide page]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3ESlide%3EFundamental%20Slide%20Tech%20Article
[superglide]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3ESuperglide%3ESuperglide%20article
[jump and fatigue]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3EGround%3EFundamental%20Ground%20Movement%20article
[forum thread]: https://mouse-sensitivity.com/forums/topic/5037-apex-legends/page/3
[TF2SR speedrun glossary]: https://tf2sr.github.io/TF2SR-Wiki/docs/knowledge-base/glossary/TITANFALL%202%20Speedrun%20Glossary
[Apex slide tech]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3ESlide%3EFundamental%20Slide%20Tech%20Article
[Apex mantle tech]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3EMantle%3EMantle%20article
[Apex Mantle Boost]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3EMantle%20boost%3EMantle%20boost%20entry
[UCSD CSE 125 project]: https://cse125.ucsd.edu/2026/cse125g2/docs/TitanfallConstants_8hpp_source.html

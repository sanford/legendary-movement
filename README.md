# Legendary Movement

**Addictive first-person movement for your game. Test your skill, then integrate the code.**

Some shooters are great because it feels so good just to move. This is that part: wall runs, slides, grapples and superglides, with
the numbers, the timing and working code.

It is inspired by Titanfall® 2 and Apex Legends™. This is our own unofficial interpretation, not a copy of either game. It is built from published values, community measurements and
some guesswork, and it will differ from the real thing.

**[Run the speed course](https://sanford.github.io/legendary-movement/)** or **[practice single moves](https://sanford.github.io/legendary-movement/#practice)**
(needs a keyboard and mouse, or a controller)

[![The neon speed course over a void: the two curved walls of the S-curve in front, with a glowing line showing the path of a run, and the rest of the loop behind](docs/speed-course.png)](https://sanford.github.io/legendary-movement/)

- **[Speed course](https://sanford.github.io/legendary-movement/):** a neon loop in thirteen sections, with medals, a ghost of your best lap, and a link to dare your friends
- **[Practice world](https://sanford.github.io/legendary-movement/#practice):** eight stations for single moves, live tuning, and feedback on your timing
- **[Experiments](https://sanford.github.io/legendary-movement/experiments/):** small games that AI agents made with only these files, and what
  they thought of it
- **Reference:** every move below, with its rules and values
- **Code:** [`movement.rs`](rust/legendary-movement/src/movement.rs), every rule in one Rust file, with no engine and no dependencies.
  Everything below runs it
- **For the web:** [`src/movement.js`](src/movement.js), WebAssembly with no build step (108 KB, about 40 KB if your
  server compresses it). [Start here](#use-the-code). There's also a
  [plain JavaScript](engines/javascript) port
- **Godot, Bevy and Unreal:** [`engines/`](engines), ready to use and tested against each engine's own collision. The Unreal project
  is also the whole speed course, playable
- **Anything else:** [`rust/`](rust), a Rust library, a C interface for other engines, and a native app for Windows, macOS and Linux
- **Data:** [`params.json`](params.json), every value with its source, for any language
- **Proof for ports:** [`conformance/`](conformance), recorded runs to check your version against

```sh
git clone https://github.com/sanford/legendary-movement && cd legendary-movement
npm start   # http://localhost:5173, needs Node and a WebGL2 browser
npm test
```

## How far to trust the numbers

| Tag | Meaning |
|---|---|
| **game** | Checked against Titanfall 2 settings |
| **recon** | Community reconstruction or in-game measurement |
| **guess** | Nothing published was found. Tune by feel |

Every value in `params.json` carries its tag, and [docs/research.md](docs/research.md) links the sources. Lines marked
*simulated* were measured in this code, not in the original games.

## Units

Speeds are hammer units per second (hu/s). 1 hu = 1 inch.

| To get | Multiply hu by | Sprint, 260 hu/s |
|---|---|---|
| Metres (Unity, Godot) | 0.0254 | 6.6 m/s |
| Centimetres (Unreal) | 2.54 | 660 cm/s |
| km/h, from hu/s | 0.09144 | 23.8 km/h |

Convert accelerations and gravity the same way. The simulation runs at 60 ticks per second, so 1 tick is 16.7 ms.

## Six ideas that make it feel good

If you take nothing else, take these.

1. **Lose speed slowly.** Extra speed bleeds off at a steady rate instead of snapping to a maximum, so gains are worth protecting.
2. **Cap the boosts, not the player.** A slide only lifts you to 400. Going faster has to come from skill: strafing, kicks, slopes, the grapple.
3. **In the air, limit speed along the input direction, not total speed.** This one rule creates air strafing.
4. **Let moves refresh each other.** Touching a wall restores the double jump. Landing crouched starts a slide.
5. **Forgive small mistakes.** Coyote time, jump buffering, and taps shorter than a tick must never be lost.
6. **Show speed.** Wide FOV, objects close to the path, wind that rises with speed, and a camera that leans *before* you touch a wall.

## Moves at a glance

| Move | Input | What you get | Key timing | Apex wiki |
|---|---|---|---|---|
| [Sprint](#ground) | Forward | 260 | Top speed in 0.12 s | [Sprint][w-Sprint] |
| [Slide](#slide) | Crouch above 200 | +150, up to 400 | Boost every 2 s | [Slide][w-Slide] |
| [Jump](#jump-and-double-jump) | Jump | 60 hu setting, 75 hu apex | 0.2 s coyote time | [Jump][w-Jump] |
| [Double jump](#jump-and-double-jump) | Jump in the air | Height, and a new direction | Refreshed by ground or wall | – |
| [Slidehop](#slidehop) | Hold crouch, jump on landing | Keeps slide speed | Within 0.1 s of landing | [Slidehop][w-Slidehop] |
| [Air strafe](#air-strafe) | Side key and matching turn | Speed and turning | Continuous | [Air strafe][w-Air strafe] |
| [Lurch, tap-strafe](#lurch-and-tap-strafe) | Fresh key press after a jump | Sharp turn | Full for 0.2 s, gone by 0.5 s | [Lurch][w-Lurch], [Tap-strafe][w-Tap-strafe] |
| [Wall run](#wall-run) | Jump at a wall, hold forward | About 375 | 1.75 s limit | [Wallrun][w-Wallrun] |
| [Wall kick](#wall-jump-and-wall-kick) | Jump on wall contact | 205 out, 230 up | 1 to 5 ticks | – |
| [Climb](#wall-climb) | Face a wall, hold forward | 225 upward | 100 hu per climb | [Climb][w-Climb] |
| [Wall bounce](#wall-bounce) | Jump off low in a climb | 258 out, 38 to 110 hu up | Feet 19 to 47 hu up | [Wallbounce][w-Wallbounce] |
| [Mantle](#mantle) | Forward into a ledge | Onto the ledge at sprint speed | 0.3 s | [Mantle][w-Mantle] |
| [Mantle jump](#mantle-jump) | Jump late in a mantle | A full jump off the ledge at sprint speed | Last 0.15 s | – |
| [Mantle Boost](#mantle-boost) | The same press, boost on | 430 and a higher jump | Last 0.15 s | [Mantle Boost][w-Mantle Boost] |
| [Superglide](#superglide) | Jump, then crouch, late in a mantle | 400 and a full jump | Last 0.15 s, 1 tick apart | [Superglide][w-Superglide] |
| [Grapple](#grapple) | Fire, steer, let go | The biggest speeds | 1.5 s pull ramp | [Grapple][w-Grapple] |

Values follow Titanfall 2 multiplayer, except for moves inspired by Apex alone (climb, wall bounce, Mantle Boost).

The last column links to the same move in Apex on the [Apex Movement Wiki](https://apexmovement.tech/wiki), which has video
of each one. Double jumps and wall kicks are Titanfall moves, so they have no page there. Apex's "wallrun" is a short sideways
climb, not a Titanfall wall run, but it's the closest match.

### See them move

Recorded from this project's own code, not from either game.

| [**Slide**](#slide)<br>![Slide](docs/clips/slide.webp) | [**Double jump**](#jump-and-double-jump)<br>![Double jump](docs/clips/double-jump.webp) | [**Slidehop**](#slidehop)<br>![Slidehop](docs/clips/slidehop.webp) |
|---|---|---|
| [**Air strafe**](#air-strafe)<br>![Air strafe](docs/clips/air-strafe.webp) | [**Tap-strafe**](#lurch-and-tap-strafe)<br>![Tap-strafe](docs/clips/tap-strafe.webp) | [**Wall run**](#wall-run)<br>![Wall run](docs/clips/wall-run.webp) |
| [**Wall kick**](#wall-jump-and-wall-kick)<br>![Wall kick](docs/clips/wall-kick.webp) | [**Climb**](#wall-climb)<br>![Climb](docs/clips/climb.webp) | [**Wall bounce**](#wall-bounce)<br>![Wall bounce](docs/clips/wall-bounce.webp) |
| [**Mantle**](#mantle)<br>![Mantle](docs/clips/mantle.webp) | [**Mantle jump**](#mantle-jump)<br>![Mantle jump](docs/clips/mantle-jump.webp) | [**Mantle Boost**](#mantle-boost)<br>![Mantle Boost](docs/clips/mantle-boost.webp) |
| [**Superglide**](#superglide)<br>![Superglide](docs/clips/superglide.webp) | [**Grapple**](#grapple)<br>![Grapple](docs/clips/grapple.webp) | |

## Moves in detail

### Ground

| | Multiplayer and Apex | Campaign | Source |
|---|---|---|---|
| Walk / sprint / crouch | 173.5 / 260 / 80 | 162.5 / 243 / 80 | game |
| Acceleration / deceleration | 2500 / 1500, linear | same | recon |
| Step height | 18 | same | game |

Apply deceleration to all motion only when you are above top speed or have no input. Otherwise apply it only to the
sideways part. That keeps direction changes crisp without eating momentum. From sprint, a full stop takes 0.18 s
(*simulated*). Apex sprints at 299 with the weapon holstered.

Sprint only works forward, up to 45° to each side ([wiki][w-Sprint]). Sideways and backward you walk. You can't sprint while
shooting, so in a fight every direction is about even. Without guns, circling with the movement keys creeps you
forward by 28 hu/s (*simulated*). `sprintAnyWay` 1 evens it out, and the speed course uses it. If your game has guns, drop to
walking speed while firing instead.

### Slide

![A slide from sprint, with the speed boost](docs/clips/slide.webp)

| | Value | Source |
|---|---|---|
| Speed needed to start / speed where it ends | 200 / 125 | recon |
| Speed needed when landing crouched | 90, falling faster than 200 | recon |
| Boost | +150, never past 400 | recon |
| Boost cooldown | 2 s, restarted by *every* slide | recon |
| Slowdown | keeps 70% of speed per second, minus 50 hu/s² | game |
| Braking, by pulling back or standing up above 350 | 400 hu/s² | recon |
| Steering | 50 hu/s² | recon |
| Slope pull | gravity along the slope | recon |

**Jump slide:** press crouch in the air and you slide as you land, boost included. It only needs 90 hu/s if you're falling
faster than 200, which any full jump gives you (recon, [slide page][w-Slide]). So a jump from a near standstill still earns the boost.

A ceiling that slopes down, like the hoods on the speed course's gates, guides you under without costing speed (our own rule).

A slide from sprint lasts about 2 s and covers 490 hu (*simulated*).

### Jump and double jump

![A jump, then a second jump in the air](docs/clips/double-jump.webp)

| | Titanfall 2 | Apex | Source |
|---|---|---|---|
| Jump height setting | 60 | 56 | game / recon |
| Gravity | 640 (MP), 600 (campaign) | about 800, derived | game / recon |
| Real apex | 75 (MP), 80 (campaign) | 56 | *simulated* / recon |
| Air time | 0.97 s (MP) | 0.74 s | *simulated* / recon |

Titanfall works out launch speed at full gravity (`sqrt(2 × 60 × 800)` = 310 hu/s) and then flies in lighter gravity, so
the apex is higher than the setting.

**Double jump** (Titanfall): resets upward speed to 310 and redirects you, with a sideways push of up to 180. Two jumps
reach 150 hu and last 1.67 s when the second is at the apex (*simulated*).

**Forgiveness:** 0.2 s of coyote time, and a 1 tick jump buffer (recon). With a buffer, check whether a surface is about to
be touched before spending the double jump, or players lose it to early presses.

**Jump fatigue** (Apex): after a jump, the next one is only 16.3 hu high for 0.15 s after landing, recovering steadily to
full height by 0.75 s.

### Slidehop

![A slide jump followed by hops on each landing](docs/clips/slidehop.webp)

Slide, jump, keep holding crouch, and jump again on each landing. You spend almost no time on the ground, so almost
nothing slows you down.

A jump within 0.1 s of landing is a *hop*: 75% height, and it costs 12 hu/s, but never drops you below 450 (recon).
Sliding for longer before the jump gives more height. Holding only forward, slidehops hold a steady 400 or so
(*simulated*). Add air strafing to go faster.

### Air strafe

![Hopping while turning right and gaining speed](docs/clips/air-strafe.webp)

Let go of forward, hold right and sweep the view right at a matching rate. Mirror it for left.

```text
room = 60 - dot(velocity, inputDirection)
if room > 0: velocity += inputDirection × min(room, 500 × dt)
```

Nothing limits total speed. Input nearly at right angles to travel keeps `room` open, so you gain speed while turning.
With perfect technique, 400 becomes 465 after 1 s, 521 after 2 s and 572 after 3 s (*simulated*). Holding forward alone
gains nothing. The 60 and 500 are recon. Raise the 60 for stronger strafing.

### Lurch and tap-strafe

![A sharp right turn in the air from repeated forward taps](docs/clips/tap-strafe.webp)

When a movement **key** goes down shortly after a jump, momentum bends toward the held direction.

| | Value | Source |
|---|---|---|
| Strength | 0.7 | recon |
| Biggest change per press | 0.7 × sprint speed | recon |
| Full strength / faded out | 0.2 s / 0.5 s after the jump | recon |

At sprint speed, one sideways tap turns you 45° and costs 37 hu/s (*simulated*). **Tap-strafing** stacks many presses,
usually with forward on the mouse wheel, to turn far more sharply. Analog sticks don't lurch.

### Wall run

![A jump onto a wall, a run along it, and a wall jump off](docs/clips/wall-run.webp)

| | Multiplayer | Campaign | Source |
|---|---|---|---|
| Top speed along / up | 420 / 225 | 340 / 225 | game |
| Acceleration along / up | 1500 / 360 | 1400 / 360 | game |
| Friction | 4 × speed per second | same | recon |
| Time limit | 1.75 s | 1.75 s | game |
| Gravity fades in over | 0.7 s | 1.0 s | game |
| Slipping starts at | 1.5 s | 2.0 s | game |
| Push when you fall off | 70 | 70 | game |

- In multiplayer, friction balances acceleration at about 375, so the 420 limit is never reached by running alone.
- Attaching lifts you to 250 upward speed if you have jumped since the last surface (recon).
- Rise, level off, then hold height while you run forward at speed. You sink when you slow down, let go of forward, or the slip
  starts (guess: it fits the late slip start in the table, and how the game is remembered. `wallHold` 0 turns it off).
- You can only grab the **same** wall again lower than last time. Otherwise any wall is an infinite ladder.
- Turn velocity with a curved wall instead of clipping it, or bends eat your speed.
- Turn the view with it too (`wallTurn`), or the wall bends into view and "forward" stops meaning forward. Ours can be switched off.
- If the curve is built from flat panels, the wall bends in steps, and turning the view in steps looks choppy. Spread each step
  over a bit more than the time the last panel took (`src/follow.js`).
- When the wall turns away from you, check that it really has a face at the new angle (`realFace`). A box-shaped player also touches
  corners at angles no face has, and following those spins you round the end of the wall.
  One look can graze a corner, so ask twice, a little apart.
- Either side of a wall works, outside bends included. Ignore faces under about 40 wide: catching on the thin end of a wall when you
  meant to go round it feels like a bug (guess). Start walls beside a platform, not past its edge, so players can pick a side.
- Hold forward and you keep running until you look within 15° of straight at the wall, where forward means up (guess). The
  reconstruction we started from switches at 45°, which felt like being stopped for no reason.
- Lean the camera up to 15°, starting about 0.25 s before contact.

### Wall jump and wall kick

![Three wall kicks between two facing walls](docs/clips/wall-kick.webp)

A wall jump adds 205 outward and up to 80 in the input direction, and raises upward speed to 230 (game). Jumping while
looking and pushing straight into the wall is much weaker.

A **wall kick** is the same jump within a few ticks of contact. There is no timing bonus in the code: friction takes a
share of your speed each tick, while the push is fixed. Speed change by ticks on the wall, arriving at 30° (*simulated*):

| Arrival speed | 1 tick | 2 | 3 | 4 | 5 | 10 |
|---|---|---|---|---|---|---|
| 700 | +18 | −21 | −57 | −90 | −121 | −167 |
| 400 | +74 | +76 | +77 | +79 | +80 | +86 |

So kick fast when you arrive faster than wall-run speed. When you arrive slower, ride the wall first.

Crouching drops you off the wall, and while you hold it you don't take hold of one, so a slide keeps its speed. In Titanfall 2, pressing crouch and jump together on contact gives a
stronger "crouch kick". That isn't modelled for wall runs here.

### Wall climb

![A climb up a wall and over the top](docs/clips/climb.webp)

Inspired by Apex. All recon.

| | Value |
|---|---|
| Look within | 45.6° of straight at the wall. If you're moving along it more than into it, a wall run wins until 15° (guess) |
| Speed up / sideways / sideways while rising | 225 / 258 / 115 |
| Height limit | 100 above the grab, and 147 above your last footing |
| Time limit when not rising | 1 s |
| Pop at the top | 28 hu |
| Grab the same wall again | only below the last grab. Walls 25.8° apart count as different |

### Wall bounce

![A jump into a wall that bounces back onto a box](docs/clips/wall-bounce.webp)

Inspired by Apex. What a jump off a climb does depends on how high your **feet** are above your last footing.

| Zone | Feet height | Outward | Extra height | Lowers the zones by |
|---|---|---|---|---|
| [Mini-bounce][w-Mini-bounce] | 0 to 19 | 188 | 28 | 128 |
| **Green: wall bounce** | 19 to 47 | 258 | 110 at the bottom to 38 at the top | 256 |
| [Wall push][w-Wall push] | 47 to 147 | 258 | none | 256 |

1. Jump into the wall, facing it.
2. Let go of forward. If you hold it, you go up but not away.
3. Jump while your feet are in the green zone, as low as possible.

Every detach lowers the zones, and landing resets them. That stops endless climbing. Falling below the zones drags them
down with you. The 38 to 110 range is derived from measured bounce speeds of 350 to 484; the rest is measured.

### Mantle

![A jump into a ledge and a pull up onto it](docs/clips/mantle.webp)

Push forward into a ledge up to 60 hu above your feet (guess) and you are pulled onto it in 0.3 s (recon), leaving at
sprint speed. In code, rise fully *before* moving across, or the body clips the ledge corner.

### Mantle jump

![A mantle that ends in a full jump off the ledge](docs/clips/mantle-jump.webp)

Press jump in the last 0.15 s of a mantle and you leave the ledge with a full jump, 75 hu up at sprint speed (*simulated*),
instead of landing on it first. Your double jump is ready again too. Press it any earlier and you just finish the mantle.

It's the easy half of a superglide: the same jump, without the crouch, so no slide boost. We reuse the superglide's window
(recon) for it.

In Apex this press gives you a Mantle Boost instead, so you only see the plain jump with `mantleBoost` at 0, as in the
Titanfall-inspired presets.

### Mantle Boost

![A mantle that launches off the ledge with one press](docs/clips/mantle-boost.webp)

Press jump in the last 0.15 s of a mantle (recon) and you are launched off the ledge: 430 forward and about 94 hu up, or 75 with the
Apex-inspired preset's stronger gravity (*simulated*). Apex added it in Season 27 as the easier answer to the superglide. A bar on screen shows when to press.

- You leave a glowing trail, with a rising sound of its own. A superglide does neither.
- One press. Add a crouch exactly 1 tick later and you get a superglide instead.
- It leaves the slide boost alone and has no cooldown of its own.
- You can't lurch or tap-strafe until your next jump. In Apex, until you land.
- It counts as a jump for Apex's jump fatigue.

It is said to go a bit higher and further than a superglide, but we found no numbers, so the speed and height are guesses. In
code we wait to see whether a crouch follows before boosting, which delays it by `glideGap` ticks. Apex's version doesn't work
after hanging from the ledge, and can go to another button. Ours has neither the hang nor the extra button.

### Superglide

![A mantle that launches into a fast jump](docs/clips/superglide.webp)

1. Sprint into a mantle.
2. In its last 0.15 s, press jump.
3. Press crouch exactly 1 tick later.

You get a slide boost and a full jump at the same instant, with no ground friction: 400 forward plus 310 upward here. In
Apex, a holstered superglide measures about 540 in total. This explanation predicts 541.

This timing is brutal. For players, consider allowing 3 or 4 ticks, and always say what went wrong. The practice world
reports "same tick", "crouched before jumping", "3 ticks after jump" and "too early".

### Grapple

![A grapple pull toward a hook, then a release](docs/clips/grapple.webp)

| | Value | Source |
|---|---|---|
| Range | 1100 | game |
| Pull ramp | from 50, over 1.5 s | game, but an inactive setting |
| Pull speed added at full ramp | 900 | guess |
| Rope springiness / damping | 20 / 3 | guess |
| Tug on the bite | 80 of stretch | guess |
| Upward launch kept on letting go | 70% of what it added | guess |
| Steering acceleration / limit | 650 / 420 | game |
| Gravity while attached | 70% falling to 25% | game |
| Lets go when the hook is within | 50 | game |
| Arriving costs | 300, not below 460 | game |

Pull only on the speed *toward* the hook and leave sideways speed alone. That is what makes swings work: look away from the
hook, hold forward, and release with jump.

The line is an elastic rope on a winch. The winch reels in at the pull speed above. The rope pulls only when it is stretched,
harder the further it stretches, and hangs slack when you outrun it. So a fall stretches it and slings you back. The bite
starts it 80 inches short, which is the yank. We found no published numbers for this, so it is tuned by feel. Springiness 0
turns the rope off and leaves a plain winch.

A wall can keep you from ever getting close enough to its hook to arrive. So if you were being pulled in and then slide past
the hook along its own wall, or up over the top of it, the rope lets go and you keep your speed. Otherwise it would haul you back.
This is our own rule, tuned by feel.

Let go and your forward speed is all yours. Land running and it eases down to a sprint; land crouched and you carry it into a
slide. Only the climb is trimmed: 30% of the upward speed the grapple added eases off, at the rate extra speed does when
running. For a game built around big slingshots, set `grappleLaunch` to 1.

## Chains worth building levels around

- **Open ground:** sprint, slide, slidehop, air strafe
- **Corridor:** slidehop, wall kick, wall kick, wall kick
- **Downhill:** jump far, land crouched on the slope. Falling speed becomes forward speed ("slant boost")
- **Rooftops:** mantle, Mantle Boost or superglide, slide on landing
- **Gap:** wall run, wall jump, double jump, grapple, release at the bottom of the swing

## The speed course

A loop over a void in thirteen sections: launch ramp, low gates, curved wall, kick corridor, fork, big gap, S-curve, launch pads,
rooftops, broken wall, glides, twin hooks, and a banked slide home. Everyone runs it with the same rules, so times can be compared: the `Forgiving` preset, sprinting in any
direction, and wall runs of up to 3.5 s so the long curves don't drop you.

- A panel over the start line shows your time, your best, and the next medal: bronze 100 s, silver 80 s, gold 70 s. A scripted
  player taking the careful line does it in about 80 s. The gold time is a guess, and nobody has earned it yet.
- Your ten best laps stay in your browser. A ghost of the best one runs with you, doing every move you did (G hides it), and each section shows how far
  ahead or behind you are.
- Grapple targets forgive a near miss, and a press that comes a little too early (`src/aim.js`).
- **Copy my time** (L while playing, or the button in the menu) copies your best lap with a link. Whoever opens it sees your time
  to beat on the panel. The time is just a number in the link, so it's a dare, not proof.
- Strips on the floor push you along, launch pads throw you, and the ring gives a second throw if you double jump through it. They
  are part of the course (`src/race.js`), not the movement. Their speeds are our own.
- Changed values from the panel are fine to play with, but those laps don't go on the board.
- The same course runs in Unreal Engine 5.9, with the neon look, sound, a ghost and saved laps. [How to build it](engines/README.md#unreal)

## Controls

| | Titanfall 2 keyboard | Titanfall 2 default pad |
|---|---|---|
| Move / look | WASD / mouse | Left stick / right stick |
| Jump | Space | A |
| Crouch, slide | Left Ctrl | B, toggle |
| Sprint | Left Shift | Left stick click |
| Grapple (tactical) | Mouse wheel click | LB |

Our demo uses the same, except crouch is C or Shift instead of Ctrl, and grapple is E, Q or right click too. On a gamepad you can also hold LT
to crouch; B is still a toggle. Shift goes back to sprinting if you switch auto-sprint off. Leave Ctrl out of your own web game too: Ctrl+W
closes the tab on Windows and Linux.

Most controllers connect when you press a button on them. Two things need your permission first, and Chrome (Edge and Brave should
work too). Neither needs Steam:

- **Steam Controller (2026):** press **Use a controller**, then **Connect it**. L5 holds crouch, R4 jumps, R5 grapples. Tried over a cable.
- **Xbox Elite Series 2, over Bluetooth:** press **Turn it on** once it's connected, and the lower left paddle holds crouch, with no
  profile on. Not tried on a real one yet.
- **Not detected on a Mac?** Turn on your browser in System Settings, Privacy & Security, Input Monitoring. Then quit the browser
  completely and open it again.

Bumper Jumper swaps A and LB, so you can jump and aim at once. Sticks use input squared ("Classic") or cubed ("Steady").
Default-level turning is 240°/s, plus 220°/s more after 0.3 s at full stick. [All eight levels](docs/research.md#controls).

FOV in these games is quoted for a 4:3 screen. 108 means about 123° across a 16:9 screen. Treat it as widescreen and
everything looks slow. We know because we did.

## Use the code

```js
import { createPlayer, emptyInput, launch, moveTo, step } from './src/movement.js';
import { applyPreset, TICK } from './src/params.js';
import { World, box, ramp } from './src/world.js';

const world = new World([box(0, -64, 0, 4000, 64, 4000), box(0, 0, -600, 400, 300, 24)]);
const params = applyPreset('Titanfall-inspired, multiplayer');
const player = createPlayer([0, 1, 0]);

// Call exactly 60 times per simulated second. Y is up; yaw 0 faces -Z; angles are in radians.
step(player, { ...emptyInput(), forward: 1, yaw: 0 }, params, world);
// player.pos, player.vel, and player.events: what happened this step, such as { type: 'slide', boost: 150 }
// launch(player, velocity) for launch pads and knockback, moveTo(player, position) to teleport
```

**For a web game, start from [`examples/web/index.html`](examples/web/index.html).** It's one small page with everything around `step`: keys
and mouse, 60 steps a second whatever the screen does, a smooth camera, and the lean on walls. Run `npm start` and open
`/examples/web/index.html`.

| Preset | Pick it for |
|---|---|
| `Forgiving` | Most games, and new players: every move, with roomier timing. Our course starts from it |
| `All moves` | Every move, with the timing described above |
| `Titanfall-inspired, multiplayer` | Wall runs, slides and grapples, without climbing or Mantle Boosts |
| `Titanfall-inspired, campaign` | The same, slower and floatier |
| `Apex-inspired` | Climbing and sliding, with one jump and no wall runs |

For the web, copy `src/movement.js`, `movement.wasm`, `params.js` and `world.js`, and keep them in one folder. `World` is
only there to get you started: `step` takes any object with the same `trace()`, so you can use your own collision. If you do use
`World`, make a new one when the level changes.

### What the web version gives you

**From `movement.js`:**

| | |
|---|---|
| `createPlayer(pos)`, `step(player, input, params, world)` | A player at their feet's position, and 1/60 s of movement |
| `emptyInput()` | `yaw`, `pitch`, `forward` and `side` (-1 to 1), `crouch` and `sprint` (held), `jumpPressed` and `grapplePressed` (true for one step), `lurch` (a movement key went down this step) |
| `launch(player, vel)` | Set the velocity: launch pads, knockback. It lets go of a wall or ledge but not a grapple, so the rope keeps pulling. To cut the rope too, set `params.grapple` to 0 for one step, which counts as letting go |
| `moveTo(player, pos)` | Teleport, or ride a lift. A big move lets go of everything. If you draw between steps, forget the old position too, or the camera sweeps across |
| `restoreAir(player)`, `keepSliding(player)` | Give back the double jump, as landing does. Keep a slide going, for boost strips |
| `eyeHeight(player)`, `forwardVec(yaw, pitch)`, `rightVec(yaw)` | For your camera |
| `predictWall(player, params, world)` | The wall you're about to reach, to lean the camera early: `{ normal, closeness }`, with closeness from 0 to 1, or `null` |
| `aimGrapple(player, yaw, pitch, params, world)` | Where a grapple would land, or `null`. For a crosshair |
| `stateName(player)`, `climbZone(player, params)` | `'slide'`, `'wall run'` and so on, and what a jump off this climb would do |

**On the player,** besides `pos` and `vel`: `grounded`, `ducked`, `sliding`, `airJumps` (left), `wall`, `climb`, `mantle` and `grapple` (`null`
when you're not on one), `stepOffset` (how far a stair moved the feet this step: take it off the camera and ease it back), `tick`, and
`slideReadyTick` and `grappleReadyTick`. A slide boosts again, or a grapple can be thrown, once `tick` gets there. A press before
that does nothing and makes no event. For a wait between grapples, set `params.grappleCooldown` in seconds. It counts from letting go.

To draw the rope, use `player.grapple`: `point` is where it lands, `startTick` and `travel` are when it was thrown and how many ticks it flies,
and `attachTick` is `null` until it holds. On curved walls, add `wallTurn` to your camera's yaw each step so the view follows the bend
([`src/follow.js`](src/follow.js) smooths it).

**In `player.events`,** each with `type`, `tick` and `speed`:

| `type` | Also has |
|---|---|
| `jump`, `hop`, `slide jump`, `double jump` | |
| `land` | `fall`, the speed you hit at |
| `slide` | `boost`, 0 while it's cooling down |
| `lurch` | `turn`, in degrees |
| `wall`, `climb`, `mantle`, `mantle boost` | |
| `wall kick`, `wall jump` | `ticks` since touching the wall, `gain` in speed |
| `wall bounce`, `mini-bounce`, `wall push` | `rise`, `height`. A mini-bounce has `kick` too |
| `wall end` | `reason`: `crouch`, `time`, `pushed off` or `ran out` (of wall) |
| `climb end` | `reason`: `back`, `crouch`, `top`, `time` or `ran out` |
| `grapple end` | `reason`: `arrived`, `passed` (the hook) or `broke` |
| `superglide`, `superglide miss` | `gap` in ticks, `why` |
| `grapple`, `release`, `grapple miss` | Hooked, let go, and nothing in range |

It runs in Node too, at a few microseconds a step, so a scripted player can play hundreds of rounds of your game while you tune it.
Have it set `lurch` on each new movement key, as a keyboard would, or it plays by different rules from people. To test the page itself in
headless Chrome, send `Page.bringToFront` first, or it won't capture the mouse.

**Good to know when you're building levels and rules:**

- **Shapes** come from `world.js`. `y` is the bottom, `yaw` turns a shape about its middle in radians, and `kind` is yours to use, such as for
  materials:

  | | |
  |---|---|
  | `box(x, y, z, width, height, depth, kind, yaw)` | `x` and `z` are the middle |
  | `ramp(x, y, zHigh, zLow, width, height, kind, yaw)` | Rises from `zLow` to `zHigh` |
  | `hood(x, y, zHigh, zLow, width, height, kind, yaw)` | A ramp's opposite: a sloped underside with a flat top |
  | `wedge([a, b, c], y, kind)` | Three corners as `[x, y, z]`, for any other slope or curve. `y` is the flat bottom |

- **Size:** a step takes about 2 microseconds with 100 brushes and 4 to 8 with 1,000, on a Mac laptop.
- **Seams:** a grapple aimed exactly along the line where two shapes meet can pass between them. Overlap them a little.
- **Circling in the air:** strafing round in a full circle takes about 2π × speed ÷ `airAccel` seconds. Raise `airAccel` for tighter circles.
  Each fresh tap of a movement key in the air also lurches, which costs speed, so a game about circling may want `lurch: 0`.
- **Crouching while slow is a crawl,** 80 hu/s. If something chases the player, that's a trap: they need speed, or a boost that's ready, to slide.
- **Input for free:** [`src/input.js`](src/input.js) handles keys, mouse and gamepads. Copy it next to the other four files:

  ```js
  import { Input } from './src/input.js';
  const input = new Input(canvas, () => params);   // from a preset: it reads the mouse and stick settings too
  canvas.onclick = () => canvas.requestPointerLock();
  document.onpointerlockchange = () => { input.active = !!document.pointerLockElement; if (!input.active) input.reset(); }; // it ignores everything until active
  // each frame, for gamepads:  input.pollPad(dt)
  // each step:                 step(player, input.sample(), params, world)
  // for the camera:            input.yaw, input.pitch (on curved walls, add player.wallTurn to input.yaw after each step)
  ```

  WASD, Space, C or Shift, and E, Q or right click to grapple. The left button is left for your game.

### Turn moves on and off

Every move has a switch: 1 is on, 0 is off. All of them are on by default, and presets turn some off.

| Switch | Off means |
|---|---|
| `slide` | Crouching only slows you to a crouch. For a slide with no push, leave it on and set `slideBoost` to 0 |
| `doubleJump` | One jump until you land, even after a launch pad |
| `lurch` | Key taps don't bend a jump, so no tap-strafing either |
| `wallRun` | No wall runs, wall jumps or wall kicks |
| `climb` | No climbing, so no wall bounce. With `wallRun` on, a jump straight at a wall still grabs it |
| `wallBounce` | A jump off a climb only pushes you away |
| `mantle` | No pulling up onto ledges, and none of the moves below that start there |
| `mantleJump` | Pressing jump during a mantle does nothing. Turns off Mantle Boost too |
| `mantleBoost` | A jump late in a mantle is a normal one |
| `superglide` | Jump then crouch isn't special |
| `grapple` | The button does nothing, and `aimGrapple` finds no target |

Slidehops and air strafing have no switch of their own: slidehops go with `slide`, and air strafing is how all
air movement works.

| You use | Turn off wall running |
|---|---|
| JavaScript | `const params = { ...applyPreset('All moves'), wallRun: 0 }` |
| Rust, Bevy | `params.wall_run = 0.0` |
| Unreal | `SetParameter("wallRun", 0)` |
| Godot | `set_param("wallRun", 0.0)` |
| C | `sm_params_set(params, "wallRun", 0)` |

**Unlocking moves as you play.** Switches can change while the game is running, and take effect on the next tick. So the grapple can
be something the player finds:

```js
const params = { ...applyPreset('All moves'), grapple: 0, doubleJump: 0 };
// later, when they pick it up:
params.grapple = 1;
```

- Turning a move off while it's in use is safe: a slide ends, and a grapple lets go.
- The other values work the same way, so an upgrade can be a longer `grappleRange` or a second air jump (`airJumps: 2`).
- For replays and netcode, treat an unlock like an input: record it, and apply it on the same tick everywhere.
- Give each player their own `params` if they can unlock different things.

The same inputs always give the same result, which suits replays, ghosts, bots and netcode.

| File | Job |
|---|---|
| `rust/` | All the moves, as a Rust library. Also a C interface and a native app |
| `src/movement.js`, `movement.wasm` | The Rust library, for web pages and Node |
| `src/params.js` | Values, sources, presets |
| `src/world.js` | Collision. Replace with any object that has the same `trace()` |
| `src/course.js`, `path.js`, `race.js`, `records.js`, `challenge.js`, `aim.js`, `neon.js` | The speed course |
| `src/level.js` | The practice world |
| `src/input.js`, `hidpad.js`, `controls.js` | Keyboard, mouse and gamepads |
| `src/main.js`, `render.js`, `rope.js`, `panel.js`, `audio.js` | The rest of the demo |
| `engines/` | Godot add-on, Bevy and Unreal plugins, plain JavaScript port |
| `conformance/` | Recorded runs for checking ports |
| `test/` | Tests for every move, including bots that finish the gauntlet and the speed course |

### Rust, C and other engines

```rust
use legendary_movement::{practice, Input, Params, Player};

let world = practice::world(); // or implement `World` with your engine's collision
let params = Params::preset("Titanfall-inspired, multiplayer").unwrap();
let mut player = Player::new([-1900.0, 1.0, 1000.0]);
player.step(&Input { forward: 1.0, ..Default::default() }, &params, &world);
```

The web demo and all three engine versions run this same library. For most engines you don't need a port at all:

| You use | Do this |
|---|---|
| Godot 4.7+ | Build the add-on and use the `LegendaryMovementBody` node. [Guide](engines/README.md#godot) |
| Bevy with Rapier | Add `LegendaryMovementPlugin`. [Guide](engines/README.md#bevy) |
| Rust: Fyrox, macroquad, your own | `cargo add legendary-movement --git https://github.com/sanford/legendary-movement`, then implement one method. [Guide](rust/legendary-movement/README.md) |
| Unreal | Copy a ready-made plugin, tested on 5.9. [Guide](engines/README.md#unreal) |
| Unity, C or C++ | Build the C library and pass it a callback to your engine's box sweep. [Guide](rust/README.md#from-c-c-c-or-gdextension) |
| The web | Copy four files, with no build step. [See above](#use-the-code) |
| Anything else | Port it, using the steps below and [`conformance/`](conformance) |

To try the native app: `cd rust && cargo run --release -p legendary-movement-harness`

### Porting to another engine

1. **Use a fixed 60 Hz tick** and interpolate for drawing. One-tick timings mean nothing at a variable frame rate.
2. **Save up presses between ticks**, so quick taps count.
3. **Keep this order each tick:** crouch, grapple, jump, slide, move, ground check. Jumping before friction is what makes hops keep speed.
4. **Set velocity yourself.** Use the engine for sweep tests only. Rigid-body friction and solvers will fight you.
5. **Replace `World.trace`** with a swept box or capsule returning the fraction travelled and the surface normal. Standing size is 32 × 32 × 72 hu, crouched 47.
6. **Replay [`conformance/runs.json`](conformance) first.** It tells you when the port is right, and the exact tick where it goes wrong.

## Not solved yet

Help wanted. These are guesses or missing:

- Grapple pull speed and hook speed
- Exact air acceleration in both games
- Climb acceleration and slip rate
- Titanfall 2 mantle timing and default stick deadzone
- Apex weapon holstering, mantle hang, air-slide rules, ziplines
- Mantle Boost speed and height
- A ready-made plugin for Unity, moving platforms in any engine, and trying Godot and Bevy with triangle meshes

## Contributing

If this helped your game, please send something back: a measured value, a corrected number, a port, a move, or a note on what
felt wrong. Small counts, and one tested fix at a time is easiest to accept. For numbers, say how you measured them and tag them
honestly. What to change, what to run and what to write is in [AGENTS.md](AGENTS.md#sending-a-change-back), and it's for people too.

## Thanks

[TF2SR Wiki](https://tf2sr.github.io/TF2SR-Wiki/), the [Apex Movement Wiki](https://apexmovement.tech/wiki),
[5xp/parkour](https://github.com/5xp/parkour) and Respawn, who made movement worth studying this hard.

## License

[MIT](LICENSE). Use it for anything. The license covers this project's code and text, not anyone's trademarks.

## Trademarks

Legendary Movement is an independent fan project, inspired by these games. It is **not affiliated with, sponsored by or endorsed by Electronic Arts or
Respawn Entertainment**. It contains no code or assets from their games.

Titanfall and Apex Legends are trademarks or registered trademarks of Electronic Arts Inc. and/or its affiliates. Respawn
and Respawn Entertainment are trademarks of their respective owner. All other trademarks belong to their owners. Game names are used here
only to say which games' movement is being described.

[w-Sprint]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3EGround%3EFundamental%20Ground%20Movement%20article#Sprint
[w-Slide]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3ESlide%3EFundamental%20Slide%20Tech%20Article#Slide
[w-Jump]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3EGround%3EFundamental%20Ground%20Movement%20article#Jump
[w-Slidehop]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3ESlide%3EFundamental%20Slide%20Tech%20Article#Slidehop
[w-Air strafe]: https://apexmovement.tech/wiki/tech/General%20Tech%3EFundamentals%3EAir%3EFundamental%20Air%20Tech%20article#Air_strafe
[w-Lurch]: https://apexmovement.tech/wiki/tech/General%20Tech%3ELurch%20Tech%3ELurch%20Fundamentals%3ELurch%20Fundamentals%20Techpage#Lurch
[w-Tap-strafe]: https://apexmovement.tech/wiki/tech/General%20Tech%3ELurch%20Tech%3EBasic%20Lurch%20Tech%3EBasic%20Lurch%20Tech%20article#Tap_strafe
[w-Wallrun]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EClimb%20Fundamentals%3EClimb%20Fundamentals#Sideways_climb_-_Wallrun
[w-Climb]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EClimb%20Fundamentals%3EClimb%20Fundamentals#Climb
[w-Wall push]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EClimb%20Fundamentals%3EClimb%20Fundamentals#Wall_push
[w-Wallbounce]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EWallbounce%3EWallbounce%20article#Basic_Wallbounce
[w-Mini-bounce]: https://apexmovement.tech/wiki/tech/General%20Tech%3EWall%20Tech%3EWallbounce%3EWallbounce%20article#Mini-bounce
[w-Mantle]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3EMantle%3EMantle%20article#Mantle
[w-Mantle Boost]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3EMantle%20boost%3EMantle%20boost%20entry
[w-Superglide]: https://apexmovement.tech/wiki/tech/General%20Tech%3EMantle%20Tech%3ESuperglide%3ESuperglide%20article#Superglide
[w-Grapple]: https://apexmovement.tech/wiki/tech/Legend%20Tech%3EPathfinder%3EFundamental%20Grapple%20Tech%3EBasic%20Grapple%20Tech%20page#Grapple_basics

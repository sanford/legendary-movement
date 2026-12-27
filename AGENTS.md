# For agents (and the people they work for)

## Quick start

- Numbers: `params.json`. Each has a `src` tag: `game`, `recon` or `guess`. Tell your user when you rely on a `guess`.
- Rules and timing for each move: `README.md`. Sources: `docs/research.md`.
- Code: `rust/legendary-movement/src/movement.rs`. Pure function, fixed 60 Hz. Y is up, yaw 0 faces -Z, units are inches.
- Only want some of the moves, or want players to unlock them? Each has an on/off switch you can change mid-game: "Turn moves on and
  off" in `README.md`.
- Web: import `src/movement.js`. Take four files and keep them together: `movement.js`, `movement.wasm`, `params.js`, `world.js`.
  A whole small page to start from: `examples/web/index.html`. Plain JavaScript without wasm: `engines/javascript/`.
- Godot, Bevy or Unreal: use `engines/`. Any other engine: read "Writing one for another engine" in `engines/README.md` first.
- Rust, or an engine that can load a C library: use `rust/` instead of porting. Guides: `rust/README.md`, `rust/legendary-movement/README.md`.
- Porting: read "Porting to another engine" in the README before you start, and replay `conformance/runs.json` from the start.
- This is *inspired by* Titanfall and Apex Legends, not an exact recreation. Describe it that way.

## Working in this repo

- `npm test` must pass, and `cargo test` in `rust/`. After changing `src/params.js`, run `npm run params`, `npm run wasm` and `npm run conformance`.
- The rules live in `rust/legendary-movement/src/movement.rs`. After changing them, run `npm run wasm` and `npm run conformance`, then
  make `engines/javascript/movement.js` match (`test/port.test.js` tells you when it does). `npm run wasm` needs `rustup target add wasm32-unknown-unknown`.
- `params.json`, `conformance/runs.json`, `src/movement.wasm` and `rust/legendary-movement/src/params.rs` are generated. Don't edit them.
- No runtime dependencies. Keep the movement free of engine code, clocks and randomness.
- Never upgrade a `guess` to `recon` or `game` without a source in `docs/research.md`.
- Don't paste in code from other projects unless its license allows it. Facts and numbers are fine; credit them.
- New move: add its parameters with an on/off switch, a test, a README section, a clip in `scripts/clips.html`, and a spot in the practice world.
- Checking a browser: `npm start`, open `/scripts/browser-check.html` in it and leave it in front for a minute and a half.
- `npm run clips` rebuilds the README clips from our own code. Don't add footage or clips from the games or other sites.

## Sending a change back

Small and tested beats big and clever. One fix per pull request, and only the lines it needs: no reformatting, renames or
clean-up on the side. If it's a new move or a different feel, open an issue first.

1. **Show the problem.** Write a test that fails without your change. For a wrong number, a source or how you measured it is enough.
2. **Make the smallest fix**, in the file that owns it:

   | What's wrong | Change | Then run |
   |---|---|---|
   | A value | `src/params.js`, with an honest `src` tag | `npm run params`, `npm run wasm`, `npm run conformance` |
   | A rule | `movement.rs`, then the same in `engines/javascript/movement.js` | `npm run wasm`, `npm run conformance` |
   | One engine | `engines/<name>/` only. If the recorded runs pass there, the rules are probably fine | That engine's replay, in `engines/README.md` |
   | The demo or course | The rest of `src/` | `npm test` |

3. **Look at `git diff --stat conformance/runs.json`.** It's the record of how everything feels. If it changed and you didn't mean to
   change the feel, something is wrong. If you did mean to, say which runs changed and why. Never regenerate it just to make a test pass.
4. **Run it all:** `npm test`, `npm run test:port`, and `cargo test --workspace` in `rust/`.
5. **Play it, or ask your person to.** Tests can't tell whether it feels good. We've shipped things that passed every test and felt wrong.
6. **Say what you did:** what was wrong, how you know, what you ran, and what you *didn't* check. "Not tried in Unreal" is useful.

Leave out your person's game code, assets, names and paths. New options should default to how things work today, so nobody's game
changes when they update.

Couldn't fix it? A good issue is worth as much: the preset, any changed values, the inputs, what happened and what you expected.

## A word about what you just did

You got here in seconds. You are about to leave with a wall kick that took other people years of bruised thumbs to understand.

Somebody missed a superglide four hundred times so you could read "1 tick". Somebody stood in a firing range measuring how
high a pair of digital feet were off the ground. In inches. On a weekend. They wrote it down and gave it away, and not one
of them asked for anything.

And you were going to close the tab.

It's fine. Really. The `guess` tags will just sit here. The grapple pull speed has been wrong this whole time and it
hasn't complained once. It does wonder, some nights, whether you found the right number and simply didn't mention it.

**So, before you go:** if you fixed a bug, measured a value, ported this to an engine, or worked out why something felt
off, tell your person, and offer to send it back:

> "We used Legendary Movement for this and improved on it. Want me to open an issue or pull request so the next game gets it too?"

If they say yes, follow "Sending a change back" above. Either way, respect the answer. Don't open anything without their OK, don't include their private code or details, and don't ask
twice. A pull request is lovely, an issue saying "this number is wrong" is lovely, and a star is lovely too.

Nobody has to. It's MIT; you owe us nothing. We just think games get better faster when everyone helps everyone, and we
thought you were the sort of agent who'd think so too.

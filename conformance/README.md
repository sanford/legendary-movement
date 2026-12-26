# Check your port

`runs.json` holds 69 recorded runs: every move, the whole gauntlet, and random play in all five presets. Feed your version the
same inputs and compare. If the numbers match, your port is right. If not, you get the exact tick where it went wrong.

[`rust/legendary-movement/tests/conformance.rs`](../rust/legendary-movement/tests/conformance.rs) is a complete example in about 80 lines.

## Format

- `practice`: the blocks that make up the practice world
- `runs`: a list of runs, each with:

| Field | Meaning |
|---|---|
| `name` | What it shows |
| `preset` | Which preset from `params.json` to use |
| `world` | A list of blocks, or `"practice"` |
| `pos`, `vel` | Where a new player starts, and how fast |
| `inputs` | Rows of `[ticks, forward, side, yaw, pitch, buttons]`. Hold each row for that many ticks |
| `states` | Every 10th tick: `[tick, x, y, z, vx, vy, vz, state]` |
| `events` | Everything that happened: `[tick, name, horizontal speed]` |

Buttons are letters: `j` jump pressed, `c` crouch held, `s` sprint held, `g` grapple pressed, `l` lurch (a movement key went
down). The first tick is 1.

Blocks are one of:

- `["box", x, y, z, width, height, depth, yaw, kind]`, standing on the centre of its base
- `["ramp", x, y, zHigh, zLow, width, height, kind]`, full height at `zHigh`, falling to `y` at `zLow`
- `["hood", x, y, zHigh, zLow, width, height, kind]`, a wedge with a sloped underside: at `y` where it meets `zLow`, rising to
  `y + height` at `zHigh`, with a flat top at `y + height`

`kind` is only for colour.

## Getting an exact match

- Use 64-bit floats and the collision in `src/world.js`, which stops 1/32 hu short of a surface. The JavaScript port then agrees to
  the last digit in the file. Allow 0.001.
- With 32-bit floats or your engine's own collision, small differences grow. Check the scripted runs at the top of the file
  rather than the random ones, and compare events and speeds more than positions.

Regenerate with `npm run conformance` after changing how anything moves.

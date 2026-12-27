# Wild Goose Chase

The geese have pinched Nan's pies. Grab them, carry them back to her bandstand, and make 30 points before sunrise.
A stack of n pies is worth 1 + 2 + ... + n. Geese bounce off you when you're fast, and peck you when you're slow.

Serve this folder with any web server (ES modules don't load from `file://`), such as `python3 -m http.server`, and open it.
W A S D and the mouse, Space to jump, Shift or C to slide, click or E to throw the wool, R to restart, M to mute, N for music, [ and ] for mouse speed.

- `game.js`: the rules, with no drawing. `town.js`: the level. `cast.js`: geese, pies and Nan. `gfx.js`, `sound.js`, `input.js`, `main.js`: the rest.
- `lib/`: `movement.js`, `movement.wasm`, `params.js` and `world.js`, unchanged from [Legendary Movement](https://github.com/sanford/legendary-movement) (MIT, commit 5118a0d), which
  is inspired by Titanfall and Apex Legends. Everything else, including the pictures and sound, was made for this game.

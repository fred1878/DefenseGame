# Parked enemy art (not loaded by the game)

`ghoul/` holds a finished enemy sheet set that nothing in the game uses yet. It
lives under `scripts/` instead of `public/assets/` so it is never shipped,
preloaded or counted by the asset checks, and no `enemies.json` entry or
`ENEMY_BASE_ART` line points at it. When an enemy wants it, move the four
sheets under `public/assets/sprites/enemies/<id>/` and register the id in
`src/content/enemySpriteSheets.ts` (cell 64, the same clips as the grunt).

- **Ghoul footsoldier**: grey-green flesh, glowing yellow-green eyes, verdigris
  metal, rotted violet rags and a burial-wrap scarf, with the 1 px black outline.
- Layout is the packer's: one PNG per clip, rows `n, e, s, w` (back, right, front,
  left), 64 px cells. `idle.png` 12 frames, `walk.png` 8, `attack.png` 6 (frame 1
  is the strike), `death.png` 14 frames in one row (the game has no death clip).
- Rebuild with `python3 scripts/assets/warrior_variants.py --src <dir>`, where
  `<dir>/warrior/warrior_6.png` is Calciumtrice's sheet.

Based on "4 Direction Animated Warrior" by Calciumtrice, CC-BY 4.0, modified
(https://opengameart.org/content/4-direction-animated-warrior). See `/CREDITS.md`.

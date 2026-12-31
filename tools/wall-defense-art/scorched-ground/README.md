# Scorched Ground art

PixelLab-generated scorched ground tiles and a shared animated ember overlay
for the L8 Scorched Ground wall defense.

- Four 64×64 px opaque tile variants: two scorched floor/earth tiles
  (`tile_00`, `tile_01`) and two scorched road tiles (`tile_02` charred
  cobbles, `tile_03` mottled scorched dirt road). The plaza map uses the
  same road and grass tiles, so these cover floor, road and plaza.
- Four 64×64 px edge variants (`tile_00..03_edge.png`) with a ragged
  dithered transparent top fringe, used on the outer rows of the scorched
  strip so it fades into the normal map.
- One shared 4-frame ember overlay loop at 4 fps (64×64, hard alpha), kept
  sparse so the field stays readable.

## Files

- `raw/tile_00..03/{base.png,done.json}`: PixelLab base stills and seeds.
- `final/tile_00..03.png` and `final/tile_00..03_edge.png`: processed 64×64
  tiles and their edge versions.
- `final/ember/frame_00..03.png`: processed 64×64 overlay frames.
- `final/ember_strip.png`: processed 4-frame overlay strip (256×64).
- `preview/scorched_ground_sheet_v5.png`: tile, edge, ember and field-mix sheet.
- `preview/scorched_ground_ember_v5.gif`: 4× ember loop over `tile_00`.
- `preview/scorched_ground_field_v5.gif`: 4×4 tile field mix with the ember loop.
- `manifest.json`: tile roles, seeds, palette, ember stats, edge stats.
- Runtime copies:
  `public/assets/sprites/scorched_ground/tile_00..03.png`,
  `tile_00..03_edge.png` and `ember.png`.

The art is wired into the game. `DefenseWallDefenses` uses
`ScorchedGroundSprites` to draw the tiles on the four scorched rows (floor
tiles on grass, road tiles on road) with the 4 fps ember overlay at depth -7.
`GameAssetLoader` queues the tiles and the ember strip at night start.

## Spec match

- 64×64 px tiles, opaque, hard pixels, no anti-aliasing.
- Palette: char base `#17120e`, cracks `#080605`, ash `#3a332b` and faint
  ember glow `#d97a2b`, with a few in-between char/ash/ember shades. Every
  tile uses 9–10 opaque colors (12-color cap).
- Ember overlay: 4 frames at 4 fps, 1.0 s loop. Six small embers per 64×64
  tile brighten, dim and return; each frame uses 3 colors and 55–77 opaque
  pixels (under 2% of the tile). In game, each cell rotates, mirrors and
  phase-shifts the overlay so the embers do not line up in a grid.
- Embers stay away from tile edges so the tiles repeat cleanly.
- Same art on north and south walls; no mirrored copy.

## Notes

- Tile prompts ask for seamless scorched earth (floor), scorched cobbles
  (`tile_02`) and mottled scorched dirt (`tile_03`; no bricks, paving, ruts
  or straight lines). The build keeps only the strongest 40 hot pixels per
  tile as ember colors and drops hot blobs larger than 6 px (for example a
  painted flame streak); all other pixels map to the char/ash ramp. This
  keeps the scorch dark and readable instead of orange.
- The ember overlay and the edge-tile fringes are drawn locally in
  `build.mjs`. PixelLab filled the overlay request with a solid emblem instead
  of sparse transparent embers. In game, inner tiles rotate and mirror per
  cell, and each cell rotates, mirrors and phase-shifts the ember overlay so
  nothing lines up in a grid.

## Rebuild

```bash
node outputs/scorched-ground/gen.mjs   # resumable PixelLab tile generation
node outputs/scorched-ground/build.mjs # process tiles, ember loop, previews, manifest
```

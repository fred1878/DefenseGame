# Rallying Cry art

PixelLab-generated idle and rally clips for the L7 Rallying Cry wall defense.
The defense is a tall red rally banner on a short dark iron pole with a gold
top rail, gold edge trim and one gold diamond emblem. Both the south and north
facings are generated. A wall has one banner at the gate center: there is no
left/right copy.

## Files

- `raw/<direction>/base.png`: PixelLab base still.
- `raw/<direction>/{idle,rally}/`: raw PixelLab frames (echo + 6 or 8 generated
  frames) and `done.json` with the job ID.
- `final/<direction>/frames/{idle,rally}/`: processed 32×32 frames.
- `final/<direction>/rallying_cry_{idle,rally}_strip.png`: processed strips.
- `preview/rallying_cry_sheet.png`: labeled frame sheet.
- `preview/rallying_cry_{south,north}_{idle,rally}.gif`: 8× preview GIFs.
- `manifest.json`: frame counts, job IDs, palette, selection and color stats.
- Runtime copies:
  `public/assets/sprites/rallying_cry/{south,north}_{idle,rally}.png`.

The art is wired into the game through `RallyingCrySprites`.
`DefenseWallDefenses` always skips the drawn red rally banner marker while the
defense is unlocked.

## Spec match

- 32×32 px frames, transparent background, hard alpha.
- Idle: 6 frames at 6 fps, 1.0 s loop. The pole, base and gold top rail stay
  planted. The red cloth ripples gently, with a small gold edge glint.
- Rally: 8 frames at 10 fps, one-shot. The cloth dips and gathers, snaps up
  and outward toward the field with a bright gold edge flash, flutters and
  settles, then returns to the base rest pose.
- At most 12 opaque colors per frame, using the shared night wall base and the
  Rallying Cry accent ramp: red `#b8322f`, gold `#f0c66a`, pole `#2a1a12`.
  Frames use 8 opaque colors or fewer.
- Silhouette fits 24×24 px and is centered on the gate anchor (upper row,
  `0.30` tile down).
- South faces down into the field (north-wall view); north faces up into the
  field (south-wall view). The strips are not mirrored left/right and do not
  use `flipY`.

## PixelLab note

PixelLab only generates even frame counts. The idle clips request 6 frames and
the rally clips request 8 frames. Raw clips are 7 frames (echo + 6) for idle
and 9 frames (echo + 8) for rally. The build drops the echo, uses idle frames
1–6, uses rally frames 1–7 plus the base rest pose, aligns idle frames to the
base, scales the 23×28 south / 20×28 north union to 20×24 / 17×24, and
quantizes to the shared 12-color palette.

## Rebuild

```bash
node outputs/rallying-cry/gen.mjs   # resumable PixelLab generation
node outputs/rallying-cry/build.mjs # process frames, strips, previews, manifest
```

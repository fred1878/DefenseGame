# Wall Scorpion art

PixelLab-generated idle and fire clips for the L3 Wall Scorpion wall defense.
The defense is a wall-mounted ballista: a heavy bolt-thrower on a squat stone
and dark iron pedestal, with a wooden crossbow bow, bronze spring drums, a
timber bed, an iron winch wheel and a loaded iron-tipped bolt. Both the south
and north facings are generated. Both wall wings share the same clips.

The generator prompt calls the object a ballista and avoids animal words, so
the image generator does not draw a creature. The defense and asset names stay
`Wall Scorpion`.

## Files

- `raw/<direction>/base.png`: PixelLab base still.
- `raw/<direction>/{idle,fire}/`: raw PixelLab frames (echo + 6 generated
  frames) and `done.json` with the job ID.
- `final/<direction>/frames/{idle,fire}/`: processed 32×32 frames.
- `final/<direction>/wall_scorpion_{idle,fire}_strip.png`: processed strips.
- `preview/ballista_sheet.png`: labeled frame sheet.
- `preview/ballista_{south,north}_{idle,fire}.gif`: 8× preview GIFs.
- `manifest.json`: frame counts, job IDs, palette, selection and color stats.
- Runtime copies:
  `public/assets/sprites/wall_scorpion/{south,north}_{idle,fire}.png`.

The art is wired into the game through `WallScorpionSprites`.
`DefenseWallDefenses` always skips the drawn bronze scorpion-ring marker while
the defense is unlocked.

## Spec match

- 32×32 px frames, transparent background, hard alpha.
- Idle: 6 frames at 6 fps, 1.0 s loop. The pedestal, bed, winch and loaded
  bolt stay planted. The crossbow bow and string flex a little with tension.
- Fire: 5 frames at 12 fps, one-shot. The trigger drops, the string snaps
  forward and the bow limbs kick forward. The bolt releases with a hot-edge
  flash, the bed recoils and settles, then the base rest pose returns.
- At most 12 opaque colors per frame, using the shared night wall base and the
  Wall Scorpion accent ramp (`#cf6a3f`, `#e06b3d`, `#f2c27a`).
- Silhouette fits 24×24 px and is centered on the marker anchor.
- South faces down into the field (north-wall view); north faces up into the
  field (south-wall view). The strips are not mirrored left/right.

## PixelLab note

PixelLab only generates even frame counts. The fire clips request 6 frames,
skip the near-rest raw frame 1, keep raw frames 2–5 (draw, release, recoil,
settle), and append the base rest pose to make the 5-frame runtime clip.

## Rebuild

```bash
node outputs/wall-scorpion/gen.mjs   # resumable PixelLab generation
node outputs/wall-scorpion/build.mjs # process frames, strips, previews, manifest
```

# Witchfire Braziers art

PixelLab-generated idle and burst clips for the L6 Witchfire Braziers wall
defense. The defense is a squat dark iron fire bowl on a short tripod stand,
with a green witchfire flame, a bright pale yellow-green core and small green
embers. Both the south and north facings are generated. Both wall wings share
the same clips.

## Files

- `raw/<direction>/base.png`: PixelLab base still.
- `raw/<direction>/{idle,burst}/`: raw PixelLab frames (echo + 6 generated
  frames) and `done.json` with the job ID.
- `final/<direction>/frames/{idle,burst}/`: processed 32×32 frames.
- `final/<direction>/witchfire_braziers_{idle,burst}_strip.png`: processed
  strips.
- `preview/witchfire_braziers_sheet.png`: labeled frame sheet.
- `preview/witchfire_braziers_{south,north}_{idle,burst}.gif`: 8× preview
  GIFs.
- `manifest.json`: frame counts, job IDs, palette, selection and color stats.
- Runtime copies:
  `public/assets/sprites/witchfire_braziers/{south,north}_{idle,burst}.png`.

The art is not wired into the game yet. The drawn green-flame brazier marker
still shows until a sprite runtime is added.

## Spec match

- 32×32 px frames, transparent background, hard alpha.
- Idle: 6 frames at 8 fps, 0.75 s loop. The bowl and stand stay planted; the
  green flame flickers, sways, dips and rises back, and a small ember lifts
  above the flame.
- Burst: 6 frames at 12 fps, one-shot. The flame gathers, flares wide and
  bright toward the field, sparks fly toward the field and fade, the flame
  sinks back, then the clip ends on the base rest pose.
- At most 12 opaque colors per frame, using the shared night wall base and the
  Witchfire Braziers accent ramp: flame `#62e07b`, bright `#d8ff9a`, haze
  `#6fe08a` (plus deep green `#1e4a30` and brass rim `#cdb27a`).
- Silhouette fits 24×24 px and is centered on the marker anchor.
- South faces down into the field; north faces up into the field. The strips
  are not mirrored left/right and do not use `flipY`.

## Rebuild

```bash
node outputs/witchfire-braziers/gen.mjs   # resumable PixelLab generation
node outputs/witchfire-braziers/build.mjs # process frames, strips, previews, manifest
```

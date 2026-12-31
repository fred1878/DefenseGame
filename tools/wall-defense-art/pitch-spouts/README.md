# Pitch Spouts art

PixelLab-generated idle and spray clips for the L2 Pitch Spouts wall defense.
Only the south and north facings are generated. Both wall wings share the same
clips.

## Files

- `raw/<direction>/base.png`: PixelLab base still.
- `raw/<direction>/{idle,spray}/`: raw PixelLab frames (echo + generated frames)
  and `done.json` with the job ID.
- `final/<direction>/frames/{idle,spray}/`: processed 32×32 frames.
- `final/<direction>/pitch_spouts_{idle,spray}_strip.png`: processed strips.
- `preview/pitch_spouts_sheet.png`: labeled frame sheet.
- `preview/{south,north}_{idle,spray}.gif`: 8× preview GIFs.
- `manifest.json`: frame counts, job IDs, palette, alignment and color stats.
- Runtime copies: `public/assets/sprites/pitch_spouts/{south,north}_{idle,spray}.png`.

## Spec match

- 32×32 px frames, transparent background, hard alpha.
- Idle: 4 frames at 4 fps, 1.0 s loop.
- Spray: 6 frames at 12 fps, one-shot, ends on the base rest pose.
- At most 12 opaque colors per frame, using the shared night wall base and the
  Pitch Spouts accent ramp (`#0c0907`, `#d9862e`, `#b57638`).
- Silhouette fits 24×24 px and is centered on the marker anchor.
- South faces down into the field; north faces up into the field.

## Rebuild

```bash
node outputs/pitch-spouts/gen.mjs   # resumable PixelLab generation
node outputs/pitch-spouts/build.mjs # process frames, strips, previews, manifest
```

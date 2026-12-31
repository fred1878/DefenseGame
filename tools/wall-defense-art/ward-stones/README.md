# Ward Stones art

PixelLab-generated idle and proc clips for the L5 Ward Stones wall defense.
The defense is a carved slate standing stone on a squat stone base, with a
glowing pale cyan rune on the face turned toward the field. Both the south
and north facings are generated. Both wall wings share the same clips.

## Files

- `raw/<direction>/base.png`: PixelLab base still.
- `raw/<direction>/{idle,proc}/`: raw PixelLab frames (echo + generated frames)
  and `done.json` with the job ID.
- `final/<direction>/frames/{idle,proc}/`: processed 32×32 frames.
- `final/<direction>/ward_stones_{idle,proc}_strip.png`: processed strips.
- `preview/ward_stones_sheet.png`: labeled frame sheet.
- `preview/ward_stones_{south,north}_{idle,proc}.gif`: 8× preview GIFs.
- `manifest.json`: frame counts, job IDs, palette, selection and color stats.
- Runtime copies:
  `public/assets/sprites/ward_stones/{south,north}_{idle,proc}.png`.

The art is not wired into the game yet. The drawn slate ward stone marker
still shows until a sprite runtime is added.

## Spec match

- 32×32 px frames, transparent background, hard alpha.
- Idle: 4 frames at 3 fps, 1.33 s loop. The stone stays planted; the carved
  cyan rune pulses from dim to bright icy cyan and back.
- Proc: 5 frames at 14 fps, one-shot. The glyph brightens, flashes bright icy
  cyan, cyan sparks and short rays burst toward the field and fade, then the
  clip ends on the base rest pose.
- At most 12 opaque colors per frame, using the shared night wall base and the
  Ward Stones accent ramp: slate `#39434c`, edge `#a8dceb`, glyph `#d3f4ff`
  (plus deep slate `#1b2026` and slate lit `#5a6873`).
- Silhouette fits 24×24 px and is centered on the marker anchor.
- South faces down into the field; north faces up into the field. The strips
  are not mirrored left/right and do not use `flipY`.

## Rebuild

```bash
node outputs/ward-stones/gen.mjs   # resumable PixelLab generation
node outputs/ward-stones/build.mjs # process frames, strips, previews, manifest
```

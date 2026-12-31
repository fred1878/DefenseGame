# Tier art for Pitch Spouts and Wall Scorpion

Distinct tier 2 and tier 3 artwork for Pitch Spouts (Burning Spray, Boiling
Pitch) and Wall Scorpion (Stake Bolt, Shatter Bolt), generated instead of
recolouring tier 1.

## Raw sources

Raw frames live in the ignored `outputs/wall-defense-art-tiers/` folder:

- `outputs/wall-defense-art-tiers/<defense>/<tier>/<direction>/base.png`:
  base still from the ArtGenerationPipeline CLI (`create-image-pixen`).
- `.../<direction>/<clip>/frame_*.png` + `done.json`: PixelLab
  `animate-with-text-v3` frames (echo + generated frames) and job metadata.
- `outputs/wall-defense-art-tiers/preview/<defense>_tiers.png`: 3x review
  sheet, one row per tier/direction/clip.

## Build

```bash
node tools/wall-defense-art/tier-art/build.mjs
```

The build aligns frames to the base still, crops and centers to a 24x24
silhouette, quantizes to the tier's 12-colour palette, adds the single-frame
broken strip, and writes runtime strips to:

- `public/assets/sprites/pitch_spouts/tier{2,3}/{south,north}_{idle,spray,broken}.png`
- `public/assets/sprites/wall_scorpion/tier{2,3}/{south,north}_{idle,fire,broken}.png`

`tools/wall-defense-art/tier-art/manifest.json` records job IDs, frame
selections, alignment shifts, palette and size stats. Validate every runtime
strip with `node tools/wall-defense-art/build-sprite-index.mjs`.

# Wall-defense art tools

Text-only scripts, manifests and preview aids for the wall-defense sprite art.
The game does not load anything from this folder.

- `wall-sentry-*`, `pitch-spouts`, `wall-scorpion`, `ward-stones`,
  `witchfire-braziers`, `rallying-cry`, `scorched-ground`: the offline scripts
  and manifests used to build and repair the runtime strips under
  `public/assets/sprites/` and `public/assets/audio/sfx/`.
- `wall-sentry-fix/derive-sentry-tiers.mjs`: derives the `tier2` (cold blue,
  wall L4) and `tier3` (amber, wall L8) sentry strips from `tier2plus` by
  recolouring the `#fcfdfc` highlight and flash pixels; output in
  `tier-accents-manifest.json`.
- `beacon-flare/build.mjs`: procedural generator for the Beacon Flare south
  and north idle/flare strips (32×32 px, 6-frame idle at 5 fps, 8-frame flare
  at 12 fps) plus `manifest.json`.
- `audio-sfx/generate_sfx.py`: Pygame-free standard-library synth for the
  seven wall-defense WAV cues (22.05 kHz mono 16-bit), written to
  `public/assets/audio/sfx/`.

Run from the repo root, for example:

```bash
node tools/wall-defense-art/beacon-flare/build.mjs
node tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs
python3 tools/wall-defense-art/audio-sfx/generate_sfx.py
```

These scripts read source images or outputs from the offline `outputs/`
workspace. `outputs/` is ignored by git; only the scripts, manifests and
README files are committed here. Regenerate the runtime assets from the
source art if you need to rebuild them.

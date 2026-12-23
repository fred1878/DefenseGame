# Wall-defense art tools

Text-only scripts, manifests and preview aids for the wall-defense sprite art.
The game does not load anything from this folder.

- `wall-sentry-*`, `pitch-spouts`, `wall-scorpion`, `ward-stones`,
  `witchfire-braziers`, `rallying-cry`, `scorched-ground`: the offline scripts
  and manifests used to build and repair the runtime strips under
  `public/assets/sprites/` and `public/assets/audio/sfx/`. The pitch-spouts
  and wall-scorpion builders write the tier1 base strips to
  `public/assets/sprites/<group>/tier1/`.
- `wall-sentry-fix/derive-sentry-tiers.mjs`: derives the `tier2` (cold blue,
  wall L4) and `tier3` (amber, wall L8) sentry strips from `tier2plus` by
  recolouring the `#fcfdfc` highlight and flash pixels; output in
  `tier-accents-manifest.json`.
- `followups/build-followups.mjs`: derives the Pitch Spouts `tier2`
  (Burning Spray, hot orange `#ff8a3d`) and `tier3` (Boiling Pitch,
  white-hot blue `#b7f2ff`) sets, and the Wall Scorpion `tier2`
  (Stake Bolt, root green `#8fe36b`) and `tier3` (Shatter Bolt, shatter
  red-hot `#ff6b5a`) sets from their `tier1` strips, plus one-frame `broken`
  strips for every wall defense and a one-frame `spent` strip for Rallying
  Cry. Output layout:
  - `pitch_spouts/{tier1,tier2,tier3}/{south,north}_{idle,spray,broken}.png`
  - `wall_scorpion/{tier1,tier2,tier3}/{south,north}_{idle,fire,broken}.png`
  - `ward_stones`, `witchfire_braziers`, `rallying_cry`, `beacon_flare`:
    `{south,north}_broken.png` beside the existing clips, plus
    `rallying_cry/{south,north}_spent.png`.
  Broken strips are a desaturated, darkened copy of idle frame 0; the spent
  banner keeps a muted red. The manifest is `followups/manifest.json`.
- `beacon-flare/build.mjs`: procedural generator for the Beacon Flare south
  and north idle/flare/cooldown strips (32×32 px, 6-frame idle at 5 fps,
  8-frame flare at 12 fps, 4-frame cooldown at 6 fps) plus `manifest.json`.
- `sprite-sheet-index.json` and `build-sprite-index.mjs`: the wall-defense
  strip table (tiers, clips, frame counts, fps and loop flags) and a validator
  that checks every listed PNG exists with the expected frame count and 32 px
  height, hard alpha (0 or 255), at most 12 opaque colours per frame and a
  silhouette that fits 24×24 px.
- `audio-sfx/generate_sfx.py`: Pygame-free standard-library synth for the
  seven wall-defense WAV cues (22.05 kHz mono 16-bit), written to
  `public/assets/audio/sfx/`.

Run from the repo root, for example:

```bash
node tools/wall-defense-art/beacon-flare/build.mjs
node tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs
node tools/wall-defense-art/followups/build-followups.mjs
node tools/wall-defense-art/build-sprite-index.mjs
python3 tools/wall-defense-art/audio-sfx/generate_sfx.py
```

These scripts read source images or outputs from the offline `outputs/`
workspace. `outputs/` is ignored by git; only the scripts, manifests and
README files are committed here. Regenerate the runtime assets from the
source art if you need to rebuild them.

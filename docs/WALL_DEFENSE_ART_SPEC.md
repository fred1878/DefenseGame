# Wall defense art spec

Animated pixel-art sprites for the eight wall defenses. **All eight defenses
are wired into the game.** Wall Sentry's 8-direction idle and fire strips for
its three tiers are under `public/assets/sprites/wall_sentry/`, loaded as
32×32 spritesheets by `GameAssetLoader`, and drawn by `WallSentrySprites`
from `DefenseWallDefenses`. Pitch Spouts' three tiers of south and north
idle, spray and broken strips are under `public/assets/sprites/pitch_spouts/`,
loaded as 32×32 spritesheets by `GameAssetLoader`, and drawn by
`PitchSpoutSprites` from `DefenseWallDefenses`. Wall Scorpion's three tiers of
south and north idle, fire and broken strips are under
`public/assets/sprites/wall_scorpion/`, loaded as 32×32 spritesheets by
`GameAssetLoader`, and drawn by `WallScorpionSprites` from
`DefenseWallDefenses`. Ward Stones' south and north idle, proc and broken
strips are under `public/assets/sprites/ward_stones/`, loaded as 32×32
spritesheets by `GameAssetLoader`, and drawn by `WardStoneSprites` from
`DefenseWallDefenses`. Witchfire Braziers' south and north idle, burst and
broken strips are under `public/assets/sprites/witchfire_braziers/`, loaded as
32×32 spritesheets by `GameAssetLoader`, and drawn by
`WitchfireBrazierSprites` from `DefenseWallDefenses`. Rallying Cry's south and
north idle, rally, spent and broken strips are under
`public/assets/sprites/rallying_cry/`, loaded as 32×32 spritesheets by
`GameAssetLoader`, and drawn by `RallyingCrySprites` from
`DefenseWallDefenses`. Scorched Ground's four 64×64 scorched tiles, four fringed edge
tiles and its 4-frame ember overlay are under
`public/assets/sprites/scorched_ground/`, loaded by `GameAssetLoader`, and
drawn by `ScorchedGroundSprites` from `DefenseWallDefenses` on the scorched
rows. Beacon Flare's south and north idle, flare, cooldown and broken strips
are under `public/assets/sprites/beacon_flare/`, loaded as 32×32 spritesheets
by `GameAssetLoader`, and drawn by `BeaconFlareSprites` from
`DefenseWallDefenses`. There are no drawn wall-band markers and no marker
fallback. The text-only art scripts and manifests are committed in
`tools/wall-defense-art/`; raw sources and previews stay in the ignored
`outputs/` workspace.

## Shared rules

- **Sprite size:** 32×32 px per frame for wall-mounted defenses. Scorched
  Ground uses 64×64 px ground tiles and a 64×64 px ember overlay frame.
- **Pixels:** crisp pixel art, no anti-aliasing, transparent background. Keep
  the visible silhouette inside a 24×24 px area so slots do not touch. Use at
  most 12 opaque colors per frame.
- **Scale:** draw at the wall-band source scale (the band tiles are 32×32 px).
  Draw sprites at `tileSize / 32`; at the default 60 px band tile, one sprite
  pixel is 1.875 px on screen.
- **Anchors:** center each sprite frame on its slot anchor. The wall-band
  layout sets the anchors (`WallDefenseSlots.ts`):
  - Side wings have four slots on each side of the gate. From the gate
    outward: **slot 0** holds Wall Sentry (high, `0.28` tile down) and Wall
    Scorpion (low, `0.72` down). **Slot 1** holds Pitch Spouts (middle, `0.50`).
    **Slot 2** holds Ward Stones (middle). **Slot 3** holds Witchfire Braziers
    (middle).
  - Gate center: Rallying Cry at `0.30` tile down; Beacon Flare at `0.72` tile
    down.
  - Slots are mirrored on the left and right wings, with a margin of
    `0.22` tile at the gate edge and field edge.
- **North and south walls:**
  - Use the same anchor positions on both walls. The wall-band layout counts
    down from the top of the band.
  - Author sprites facing down into the field (the north-wall view).
  - On a **north wall**, draw at depth `0.1`: above the wall band, below
    bodies. The field is below the wall.
  - On a **south wall**, Wall Sentry sets `flipY = true` so the sprite faces
    up into the field, and draw at depth `13.1`: above the wall band and
    bodies. The field is above the wall. `wallDefenseSlotDepth(southWall)`
    sets this depth for every wall-defense sprite. Only Wall Sentry uses
    `flipY`; the other defenses have separate north strips.
- **Clips:** one horizontal strip per clip, left to right, 32×32 px cells. Idle
  clips loop. Firing, proc, flare and cooldown clips play once. The `broken`
  clip holds one static frame on every defense while the wall is down. Rallying
  Cry holds a one-frame `spent` banner after its rally; Beacon Flare holds the
  last `cooldown` frame for the rest of the night. PixelLab clips stay within
  its 16-frame limit; the final strip may add local in-between frames.
- **Validator:** `tools/wall-defense-art/sprite-sheet-index.json` lists every
  runtime strip (tiers, clips, frame counts, fps, loop flags) and
  `tools/wall-defense-art/build-sprite-index.mjs` checks every listed PNG:
  the file exists, the width is `frames × frameSize` and the height is
  `frameSize`, alpha is hard (0 or 255), each frame has at most 12 opaque
  colours and its silhouette fits inside 24×24 px.
  `src/content/wallDefenseSpriteIndex.test.ts` checks the index against the
  runtime asset tables so the two cannot drift.
- **PixelLab frame fixes:** PixelLab clips often do not close their loop or
  return to the rest pose, and the returned frames can be out of order. After
  each generation, check the frame order and the loop point. Fix the clip in
  one of two ways:
  - **Rearrange the frames:** reorder frames by pose so the motion reads in
    sequence, then drop, repeat, or cross-fade a frame so the idle loop joins
    frame 6 to frame 1 and the fire clip ends on the rest pose.
  - **Use interpolation:** call `POST /interpolation-v2` (Pro) with
    `start_image`, `end_image`, `action`, `image_size`, and `no_background`.
    It returns only the in-between frames, so add your own start and end
    keyframes. At 32×32 it returns 14 frames and costs 10 generations. Poll
    `GET /v2/background-jobs/{job_id}` for the frames. `target_palette` can cap
    colors.

## Shared palette

Use the night wall palette as the base and one accent ramp per defense.

| Use | Colors |
|---|---|
| Stone wall base | `#14100c` shadow, `#4a483d` mid, `#777365` lit, `#a39c86` edge |
| Gate wood and iron | `#2a1a12` dark, `#4a201d` wood, `#c99752` brass, `#d9b36c` gold |
| Steel and neutral light | `#8a8f96` steel, `#dfe8f2` highlight |

## 1. Wall Sentry (L1, L4, L8) — wired

A small wall-top archer holding a crossbow. One sentry goes in slot 0 on each
side of the gate. Both wings draw from the same generated 8-direction sprites
(they are not runtime mirror images).

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 1.0 s loop. Runtime frame counts are in
  `WALL_SENTRY_IDLE_FRAMES` (`src/content/wallSentryAssets.ts`):
  - Tier 1, north: 4 frames at 4 fps.
  - Every other tier/direction: 2 frames at 2 fps.
  The loop uses the rest frame plus the calmest nearby frame(s) so two idle
  sentries do not look busy at the gate.
- **Fire:** 10 frames, one-shot. Per-tier speed lives in
  `WALL_SENTRY_FIRE_FPS`: tier 1 at 12 fps (about 0.83 s), tier 2 at 14 fps
  (about 0.71 s) and tier 3 at 16 fps (about 0.63 s), so each clip ends before
  the tier's next shot. Starts on the base
  rest frame, plays frames 1–8 (draw, release with a bright bolt flash,
  recoil, settle), then ends on the base rest frame. Every frame is a
  generated frame or a repaired generated frame; no blended or interpolated
  frames. South and north keep the first-generation processed PixelLab frames;
  the four diagonals and east/west use the repaired clips described below.
- **Broken:** 1 static frame, shown on both sentries while wall HP is 0 (the
  wall has fallen). The sentries stop firing and rest on their anchor. The
  strip is a locally greyed copy of the rest pose for every tier and
  direction.
- **Palette accent:** tier 2 (Hamstring Bolts, L4) recolours the `#fcfdfc`
  highlight and flash pixels to cold blue `#9fe0ff`; tier 3 (Scatter Bolts,
  L8) recolours them to amber `#ffd36b`. Both are derived from the `tier2plus`
  horned strip set by
  `tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs`.
- **Placement:** slot 0 (nearest the gate), high row, on both wings. Center the
  frame on its slot anchor. Use `flipY = true` on south walls. The game sets
  scale `tileSize / 32` and depth `wallDefenseSlotDepth(southWall)`.
- **Direction picking:** the game snaps the target offset from the sentry
  to the nearest 8-way direction in clockwise-from-south order (`south`,
  `south-east`, `east`, `north-east`, `north`, `north-west`, `west`,
  `south-west`). On a south wall the Y offset is mirrored before snapping and
  the sprite is drawn with `flipY = true`. The idle loop keeps the last facing.
- **Playback:** `WallSentrySprites` plays the fire clip on the sentry side
  that fired (`playFire(side, tx, ty)`), loops idle with a gentle vertical
  bob for the rest of the time (the second sentry starts half an idle loop
  later, 500 ms), and returns to idle frame 0 in the same direction after
  frame 9. When wall HP reaches 0, `setBroken(true)` swaps every sentry to the
  broken clip and stops firing until `setBroken(false)`. A shot that arrives
  while the clip is still playing (for example under Rallying Cry) queues
  behind it: the current facing and recoil frames finish first, then the next
  clip starts at frame 0 aimed at the latest queued shot. Shots therefore
  never cut the clip mid-recoil. There is no marker fallback: `WallSentrySprites`
  always creates its sprites when the defense is unlocked, even if the
  texture keys are not loaded.
- **Runtime asset check:** `src/content/wallSentryAssets.test.ts` opens every
  strip listed in `WALL_SENTRY_SHEET_ASSETS` and asserts its width is
  `frames × 32` and its height is 32, where `frames` comes from
  `WALL_SENTRY_IDLE_FRAMES`, `WALL_SENTRY_FIRE_FRAMES` or
  `WALL_SENTRY_BROKEN_FRAMES`.

### Tier art

- **Tier 1 (wall L1–L3):** hooded archer with a smooth rounded hood, from the
  v6 PixelLab set. The base rotations were quantized to 32×32 stills per
  direction.
- **Tier 2 (wall L4–L7, blue glint) and tier 3 (wall L8+, amber glint):**
  horned-helmet archer from the v5 PixelLab set, with the `#fcfdfc` highlight
  and flash pixels recoloured. The unloaded `tier2plus` source folder keeps the
  plain horned set.
- The source sets have raw PixelLab 6-frame idle and 8-frame fire clips per
  direction. The raw clips are unchanged. The 72 runtime strips (3 tiers × 8
  directions × idle/fire/broken) are
  `public/assets/sprites/wall_sentry/<tier>/<direction>_{idle,fire,broken}.png`
  for `tier1`, `tier2` and `tier3`. The broken strips are locally greyed
  copies of the idle rest pose. Earlier single-direction strips are superseded
  and are not loaded at runtime. The text-only art scripts and manifests are
  in `tools/wall-defense-art/`; raw sources and previews stay in the ignored
  `outputs/` workspace.

## Wall Sentry PixelLab prompts

Keep the token in the environment; do not put it in a file. Generate one base
still and animate both clips from it. The left and right sentries use the same
direction clips, so generate one side and rotate it. Describe the pose and
large shapes, not small details: the model makes small details worse.

### 1. Idle start still

Use the pipeline CLI (`/create-image-pixen`):

```bash
npm run generate -- --prompt "<IDLE STILL PROMPT>" --size 32x32 --no-background --name wall_sentry_base --out <scratch-dir>
```

**Idle still prompt:**

> Top-down three-quarter pixel-art wall sentry: a small archer standing,
> facing down toward the bottom edge, holding a crossbow aimed down. A person
> with a head, shoulders, two arms, and two legs, wearing a simple dark hood
> with a smooth rounded top and a leather tunic. Simple blocky shapes, few
> details. Center the figure on a 32x32 canvas with an empty transparent
> border; keep the silhouette about 24x24. Use only a dark outline, dark
> leather, warm wood, light brass, and pale steel. Crisp hard pixels, flat
> lighting, transparent background. Isolated character only: no wall, no
> ground, no platform, no shadow, no glow, no text or UI.

### 2. Idle clip (6 frames)

Send `wall_sentry_base.png` as `first_frame` to
`POST /animate-with-text-v3` with `frame_count: 6`,
`no_background: true`, and `enhance_prompt: false`.

**Action prompt:**

> Six-frame looping idle animation of the wall-top archer facing down,
> holding a crossbow. The archer stays planted and only the aim moves: frames
> 1 to 3 turn the crossbow a little to the left, frames 4 to 6 turn it back to
> the right and return to the start. The feet stay still and the bolt keeps
> pointing down. Keep the exact 32x32 canvas, position, shape, and colors. No
> drift, no camera move, no recoil, no firing, no new parts, no extra glow,
> no wall, no ground, no platform. Frame 6 returns close to frame 1 for a
> seamless loop.

### 3. Fire clip (8 frames)

Send `wall_sentry_base.png` as `first_frame` with `frame_count: 8`,
`no_background: true`, and `enhance_prompt: false`. A separate cocked still is
not needed: it tends to drift to a different character.

**Action prompt:**

> Eight-frame one-shot firing animation of the wall-top archer facing down,
> holding a crossbow. Frames 1 and 2 pull the bowstring back. Frames 3 and 4
> snap it forward with a bright flash at the bolt tip. Frames 5 and 6 kick the
> archer's arms and shoulders back. Frames 7 and 8 settle to the rest pose.
> Keep the exact 32x32 canvas, position, shape, and colors. No drift, no
> camera move, no flying projectile, no smoke, no new parts, no extra glow,
> no wall, no ground, no platform.

PixelLab can echo the input frame as the first image. If it does, drop the echo
so the idle strip has 6 frames and the fire strip has 8 frames.

PixelLab also returns clips that do not close their loop or settle to the rest
pose, and frames may need rearranging (see Shared rules → PixelLab frame
fixes). The v5 and v6 raw clips showed both problems: the idle loop jumped from
frame 6 back to frame 1, and the fire clip ended out of rest and snapped back
to idle. The runtime idle strips therefore keep the calmest frames near the
rest pose and loop for 1.0 s, and the fire clip always starts and ends on the
rest frame. `/interpolation-v2` was tested on these frames and rejected: its
14 in-betweens clustered near the keyframes, so the motion stayed uneven, and
each frame added many extra colors (25–56 opaque colors per frame).

### 4. Eight directions

The approved base stills were rotated with `POST /generate-8-rotations-v3`
using an offline script. Send `first_frame` as the base PNG,
`no_background: true`, and a short `description` of the sentry. The 8 returned
frames run clockwise: south, south-east, east, north-east, north, north-west,
west, south-west. South is the base facing down into the field.

Labeled preview sheets were generated for review, but they are not in the
repo.

The raw rotation frames were processed by an offline script. Each frame is
alpha-thresholded to hard edges, scaled down only when its silhouette is
larger than 24×24 px, centered in the 32×32 canvas, and mapped to a shared
12-color palette per tier. The script also builds the rotation strips, the
labeled preview sheets, and the per-frame color and bounding-box stats.
Those scripts and manifests are in `tools/wall-defense-art/`; raw
intermediates stay in the ignored `outputs/` workspace.

#### 8-direction animation clips

Idle and fire clips are generated for all 8 directions and both tiers from the
approved rotation stills by an offline script. Each
clip sends the quantized `rotations/XX_<dir>.png` still as `first_frame` to
`POST /animate-with-text-v3` with the single-direction prompts adjusted for the
facing direction, `frame_count` 6 for idle and 8 for fire,
`no_background: true`, `enhance_prompt: false`, and `seed: 3`. The 32 raw clips
and their job IDs were recorded in a local run manifest that is not
committed.

The first fire pass let the generator turn several facing poses sideways, so
it shot east or west. South, north and all four diagonal fire clips were then
regenerated with a direction-locked prompt: the prompt names the
facing direction, the bolt-tip/flash location and forbids turning sideways or
aiming east/west. Diagonal fire clips were then re-rolled with extra seeds and
45-degree diagonal prompts. Those offline scripts quantize
candidate frames to the tier palette, score where the new highlight/flash
pixels appear relative to the body, and keep the best candidate only if it
points better along the facing diagonal.

The generator still flattened some diagonals toward east or west and turned
the crossbow into a longbow in later frames. Earlier synthetic clips
(planted-feet lean with a directional flash) are no longer used.

**Diagonal repair.** The four diagonal fire clips were re-rolled as fresh
PixelLab rounds (four for tier 2+ and four for tier 1) and repaired by an
offline script while keeping PixelLab body motion:

- The upper body (rows 0–23) is aligned back to the rest still by a measured
  offset; the feet rows stay raw.
- The weapon zone (where the raw clip draws the longbow) is replaced with the
  rest-pose crossbow so the aim stays diagonal.
- For tier 2+ south-east and south-west, the back shoulder/arm zone is also
  restored from rest. This removes the raw bow-arm bulge that read as a brown
  lump during recoil. Those two clips use a second repair pass.
- Raw bright flash pixels with no rest highlight nearby are removed, detached
  specks under 8 px are dropped, and the tier 2+ helmet plume is restored from
  rest.
- The approved diagonal flash pixels for frames 1–6 are overlaid in the
  highlight color (tier 1 flash sets are the tier 2+ sets shifted to match the
  hooded rest crossbow). Frame 0 is the rest still.

**East and west repair.** The first-generation east and west raw clips also
turned into a curved longbow in their middle frames, with white arrow flashes,
then snapped back to the crossbow pose. An offline repair script fixes both
tiers into new clips:

- Align the upper body (rows 0–23) to the rest still; feet rows stay raw.
- Replace the longbow side with the rest-pose crossbow pixels (east replaces
  x ≥ 18 at tier 2+ / x ≥ 19 at tier 1; west replaces x ≤ 15 at tier 2+ /
  x ≤ 14 at tier 1).
- Cleanse raw bright arrow/flash pixels with no rest highlight nearby, keep
  the largest connected component, drop detached specks.
- Overlay an east/west flash burst for frames 1–6 in front of the rest
  crossbow tip (single pixel, growing star, shrink, single pixel). Frame 0 is
  the rest still.

Both repair scripts refuse to overwrite an existing output folder. Raw
PixelLab rounds are never changed.

**Build and apply.** An offline apply script handles the six repaired
directions (SE, NE, NW, SW, E, W) for both tiers:

- Reads the repaired frames, quantizes each to the tier palette (≤ 12 opaque
  colors), verifies hard alpha and a silhouette ≤ 24×24 px.
- Writes 10-frame fire clips (rest, repaired 1–8, rest), strips and per-frame
  files in the local art workspace.
- Updates `8dir-anim-manifest.json` (`fireSource: "pixellab-repaired"`,
  frame steps, colors, bbox and raw job IDs).
- Rebuilds the 16 repaired fire preview GIFs and updates
  its local GIF manifest.
- Copies the 32 source strips (idle + fire for all 8 directions, `tier1` and
  `tier2plus`) to `public/assets/sprites/wall_sentry/`. Tier 2 and tier 3 are
  then derived from `tier2plus`.

For the directions it does not repair (south and north fire, and all idle
clips), the offline build script processes the raw frames:

- Drops detached specks under 8 px, thresholds alpha to hard edges, and maps
  every frame to the tier palette (12 opaque colors or fewer).
- Uses one scale and placement per direction across both clips so frames stay
  registered. The largest union silhouette of that direction fits 24×24 px.
- Idle: keeps the rest frame plus the nearest generated frame, or the calmest
  consecutive frame pair `[rest, a, b, a]` when it is as calm as the best single
  frame. Loops last 1.0 s: 4 frames at 4 fps, 2 frames at 2 fps, or one static
  frame.
- Fire: rest, raw 1–8, rest (10 frames at 12 fps). No blended or interpolated
  frames.

Processed frames, strips, preview GIFs, preview sheets, the GIF manifest and
the per-direction `8dir-anim-manifest.json` stay in the ignored `outputs/`
workspace; their scripts and manifests are committed in
`tools/wall-defense-art/`.

## 2. Pitch Spouts (L2, L5, L9) — wired

Two round pitch spout holes in a short dark iron and stone mount. Both wall
wings use the same generated strips (they are not separate left/right art).

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 4 frames at 4 fps, 1.0 s loop. Bubbles swell and pop in the two
  amber pitch holes.
- **Spray:** 6 frames one-shot at 12 fps (0.5 s). Pitch wells up, bursts out
  of both holes toward the field, breaks into drops, then returns to the base
  rest pose.
- **Broken:** 1 static frame, shown on both wings while wall HP is 0: a
  desaturated, darkened copy of idle frame 0.
- **Palette:** the shared night wall base plus the Pitch Spouts accent ramp:
  pitch `#0c0907`, amber `#d9862e`, rim `#b57638`. Every frame uses at most
  12 opaque colors and fits a 24×24 px silhouette.
- **Tiers:** tier 1 (L2–L4) is the base amber set. Tier 2 (L5–L8, Burning
  Spray) is a new wide low iron trough with three spout holes, side vents and
  hot orange pitch (palette `#ff8a3d`, `#ffd08a`, `#cb6030`, `#a83e20`). Tier 3
  (L9+, Boiling Pitch) is a new tall blue-steel manifold with stacked spout
  holes, a top pressure valve, side steam vents and pale blue-white boiling
  pitch (palette `#3a7296`, `#5c9cbe`, `#7fd4f0`, `#b7f2ff`, `#e8fbff`). The
  tier 2 and tier 3 base stills were generated with the ArtGenerationPipeline
  CLI (`create-image-pixen`) and animated with PixelLab; the strips are built
  by `tools/wall-defense-art/tier-art/build.mjs` (sources under
  `outputs/wall-defense-art-tiers/pitch-spouts/`). The runtime picks the art
  tier from the active defense tier (so a pinned choice in
  `save.wallDefenseChoices` changes the art).
- **Placement:** slot 1, middle row, both wings. Center each frame on the
  slot anchor. The strips are not flipped at runtime (no `flipY`).
- **Directions:** only `south` (faces down into the field, north-wall view)
  and `north` (faces up into the field, south-wall view) are generated, for
  each of the three tiers.
- **Files:** runtime strips are
  `public/assets/sprites/pitch_spouts/<tier>/<south|north>_{idle,spray,broken}.png`
  for `tier1`, `tier2` and `tier3`. The art scripts, processed frames, preview
  sheet/GIFs, raw PixelLab frames and the manifest are in
  `tools/wall-defense-art/`.
- **Playback:** `PitchSpoutSprites` creates one sprite per wing at the slot 1
  anchors for the active tier. `pitchSpoutsDirectionForWall` picks the
  `south` strips on a north wall (field below) and the `north` strips on a
  south wall (field above). Both wings loop the 4-frame idle clip at 4 fps
  (the right wing starts half a loop later) and play the 6-frame spray clip
  at 12 fps on each pulse. While wall HP is 0 both wings hold the broken
  frame. When the defense is unlocked, `DefenseWallDefenses` always creates
  the sprites and plays the sound cue: there is no marker fallback when
  textures are missing.
- **PixelLab jobs:** south idle `0bf2d904-ed35-43e0-8b15-bbe13250c361`, south
  spray `34b1ff37-9b73-4d6c-87c5-0e51c9ca4898`, north idle
  `a14d2dd1-c93a-4147-b91b-d68821f4665d`,   north spray `3b983a13-de13-41b7-9b37-c2dd95fd5278`. Raw clips are 5 frames (echo + 4)
  for idle and 7 frames (echo + 6) for spray. The build drops the echo, uses
  idle frames 1–4, uses spray frames 1–5 plus the base rest pose, aligns
  north spray frames by 1 px, scales the 30×28/30×29 union to 24×22/24×23,
  and quantizes to the shared 12-color palette. Tier 2/3 jobs: tier 2 south
  idle `1c356c70-0a17-4872-8ade-83838dee061e`, spray
  `3d649d12-63bb-4dfa-9128-e5acdbb1f4e8`; tier 2 north idle
  `3f7e951d-a63b-4aa1-8f10-74987e5f4ddd`, spray
  `25addcca-e5b1-410c-b808-5e0875479273`; tier 3 south idle
  `6ac7652a-53f0-46a1-8462-66e314ad4ad1`, spray
  `02bc1ded-4486-4d06-b11d-ff49ff2b7e32`; tier 3 north idle
  `dba0cb85-e94e-4fde-9600-2df51f10bd9d`, spray
  `b8b90880-b2ae-459d-8e09-86c7b8b8f045`. Raw frames are 5 (idle) and 7
  (spray); scaling gives 24×22 for tier 2 and 18×24 for tier 3, with at most
  11 opaque colors.

## 3. Wall Scorpion (L3, L6, L10) — wired

A wall-mounted ballista: a heavy bolt-thrower on a squat stone and dark iron
pedestal, with a wooden crossbow bow, bronze spring drums, a timber bed, an
iron winch wheel and a loaded iron-tipped bolt. Both wall wings use the same
generated strips. The generator prompt describes the object as a ballista and
avoids animal words.

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 6 frames at 6 fps, 1.0 s loop. The pedestal, bed, winch and loaded
  bolt stay planted; the crossbow bow and string flex a little with tension.
- **Fire:** 5 frames at 12 fps, one-shot (about 0.42 s): trigger drop, string
  snap, bolt release with a hot-edge flash, recoil, settle, then the base rest
  pose.
- **Broken:** 1 static frame, shown on both wings while wall HP is 0: a
  desaturated, darkened copy of idle frame 0.
- **Palette:** the shared night wall base plus the Wall Scorpion accent ramp:
  bronze `#cf6a3f`, orange `#e06b3d`, hot edge `#f2c27a`. Every frame uses at
  most 12 opaque colors and fits a 24×24 px silhouette.
- **Tiers:** tier 1 (L3–L5) is the base bronze/orange set. Tier 2 (L6–L9,
  Stake Bolt) is a new reinforced twin-bow ballista with green-fletched stake
  bolts and root-green spring drums (palette `#4e7042`, `#80ba66`, `#8fe36b`,
  `#c8f5a8`, `#e8ffdd`). Tier 3 (L10, Shatter Bolt) is a new wide iron-plated
  ballista with a split double-tipped red-hot bolt and glowing muzzle ring
  (palette `#96382c`, `#c94c3a`, `#ff6b5a`, `#ff9a7a`, `#ffe0c8`). The tier 2
  and tier 3 base stills were generated with the ArtGenerationPipeline CLI
  (`create-image-pixen`) and animated with PixelLab; the strips are built by
  `tools/wall-defense-art/tier-art/build.mjs` (sources under
  `outputs/wall-defense-art-tiers/wall-scorpion/`). The runtime picks the art
  tier from the active defense tier (so a pinned choice in
  `save.wallDefenseChoices` changes the art).
- **Placement:** slot 0, low row, both wings. Center each frame on the
  slot anchor.
- **Directions:** both `south` (faces down into the field, north-wall view)
  and `north` (faces up into the field, south-wall view) are generated, for
  each of the three tiers. The strips are not mirrored left/right and do not
  use `flipY`.
- **Files:** runtime strips are
  `public/assets/sprites/wall_scorpion/<tier>/<south|north>_{idle,fire,broken}.png`
  for `tier1`, `tier2` and `tier3`. The art scripts, processed frames, preview
  sheet/GIFs, raw PixelLab frames and the manifest are in
  `tools/wall-defense-art/`.
- **Playback:** `WallScorpionSprites` creates one sprite per wing at the slot
  0 anchors for the active tier. `wallScorpionDirectionForWall` picks the
  `south` strips on a north wall (field below) and the `north` strips on a
  south wall (field above). Both wings loop the 6-frame idle clip at 6 fps
  (the right wing starts half a loop later) and play the 5-frame fire clip
  at 12 fps on both wings when the defense shoots. While wall HP is 0 both
  wings hold the broken frame. When the defense is unlocked,
  `DefenseWallDefenses` always creates the sprites and plays the fire cue:
  there is no marker fallback when textures are missing.
- **PixelLab jobs:** south idle `4bcc2a66-d801-4637-afab-f33262e00abe`, south
  fire `d84e7144-08d7-43b8-8e9a-d2b968db5aec`, north idle
  `24b911a2-78e0-4a97-8b06-478dfb1bb0b7`, north fire
  `6d2cf33f-98ec-48c0-a706-490b27d40cfb`. Raw clips are 7 frames (echo + 6).
  PixelLab only accepts even frame counts, so fire requests 6 frames; the build
  drops the echo, uses idle frames 1–6, uses fire frames 2–5 (skipping the
  near-rest frame 1) plus the base rest pose, aligns idle frames to the base,
  scales the 24×26 south / 27×28 north union to 22×24 / 23×24, and quantizes to
  the shared 12-color palette. Tier 2/3 jobs: tier 2 south idle
  `8c7262e2-0307-4528-b52d-63c57f37e260`, fire
  `925c31a6-3bb7-4c0f-beba-561712d0cbd2`; tier 2 north idle
  `aa7345ef-5a5f-4825-ba0d-c982048eddeb`, fire
  `d23b6e44-dd9d-4529-9ccd-4e7bfcb84794`; tier 3 south idle
  `051daedd-1df1-4872-9b4c-4ad36f0ac19b`, fire
  `7c30f0d3-42b2-4bb0-b57a-4471eac458e8`; tier 3 north idle
  `26e6602e-a2d3-45b2-b9ea-79b9dfb90398`, fire
  `79ebcc8f-f576-4526-8b66-5b49d0c404cb`. The build scales tier 2 to 20×24
  south / 22×24 north and tier 3 to 22×24 both, with at most 12 opaque colors;
  job IDs, frame selections and alignment shifts are in
  `tools/wall-defense-art/tier-art/manifest.json`.

## 4. Ward Stones (L5) — wired

A carved slate standing stone on a squat stone base, with a glowing pale cyan
rune on the face turned toward the field. Both wall wings use the same
generated strips.

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 4 frames at 3 fps, 1.33 s loop. The stone stays planted; the carved
  rune pulses from dim slate blue to bright icy cyan and back.
- **Proc:** 5 frames at 14 fps, one-shot (about 0.36 s): glyph brightens, glyph
  flash, cyan sparks and short rays burst toward the field, sparks fade, then
  the base rest pose.
- **Broken:** 1 static frame while wall HP is 0: a desaturated, darkened copy
  of idle frame 0.
- **Palette:** the shared night wall base plus the Ward Stones accent ramp:
  slate `#39434c`, edge `#a8dceb`, glyph `#d3f4ff` (with deep slate `#1b2026`
  and slate lit `#5a6873`). Every frame uses at most 12 opaque colors and fits
  a 24×24 px silhouette.
- **Placement:** slot 2, middle row, both wings. Center each frame on the
  slot anchor.
- **Directions:** both `south` (faces down into the field, north-wall view)
  and `north` (faces up into the field, south-wall view) are generated. The
  strips are not mirrored left/right and do not use `flipY`.
- **Files:** runtime strips are
  `public/assets/sprites/ward_stones/{south,north}_{idle,proc,broken}.png`.
  The art scripts, processed frames, preview sheet/GIFs, raw PixelLab frames
  and the manifest are in `tools/wall-defense-art/`.
- **Playback:** `WardStoneSprites` creates one sprite per wing at the slot 2
  anchors. `wardStonesDirectionForWall` picks the `south` strips on a north
  wall (field below) and the `north` strips on a south wall (field above); the
  strips are not flipped at runtime. Both wings loop the 4-frame idle clip at
  3 fps and play the 5-frame proc clip at 14 fps on both wings when a wall hit
  procs the defense. When the defense is unlocked, `DefenseWallDefenses`
  always creates the sprites and plays the proc cue: there is no marker
  fallback when textures are missing.
- **PixelLab jobs:** south idle `06d8b245-df07-4708-8c71-9ef69bbeae7f`, south
  proc `1d236a17-dc11-493e-81ce-27c73ba0b2ed`, north idle
  `6d279095-92bb-49ca-b446-b831e420467f`, north proc
  `7ba908c3-abf3-4284-80d6-abbc0005ba3c`. Raw clips are 5 frames (echo + 4) for
  idle and 7 frames (echo + 6) for proc. PixelLab only accepts even frame
  counts, so proc requests 6 frames; the build drops the echo, uses idle
  frames 1–4, uses proc frames 2–5 (skipping the near-rest frame 1) plus the
  base rest pose, aligns idle frames to the base, scales the 23×29 south /
  24×29 north union to 19×24 / 20×24, and quantizes to the shared 12-color
  palette.

## 5. Witchfire Braziers (L6) — wired

A squat dark iron fire bowl on a short tripod stand, with a green witchfire
flame, a bright pale yellow-green core and small green embers. Both wall wings
use the same generated strips.

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 6 frames at 8 fps, 0.75 s loop. The bowl and stand stay planted;
  the green flame flickers, sways, dips and rises back, and a small ember
  drifts above the flame.
- **Burst:** 6 frames at 12 fps, one-shot (0.5 s): flame gathers, flares wide
  and bright toward the field, sparks fly toward the field and fade, flame
  sinks back, then the base rest pose.
- **Broken:** 1 static frame while wall HP is 0: a desaturated, darkened copy
  of idle frame 0.
- **Palette:** the shared night wall base plus the Witchfire Braziers accent
  ramp: flame `#62e07b`, bright `#d8ff9a`, haze `#6fe08a` (with deep green
  `#1e4a30` and brass rim `#cdb27a`). Every frame uses at most 12 opaque
  colors and fits a 24×24 px silhouette.
- **Placement:** slot 3, middle row, both wings. Center each frame on the
  slot anchor.
- **Directions:** both `south` (faces down into the field, north-wall view)
  and `north` (faces up into the field, south-wall view) are generated. The
  strips are not mirrored left/right and do not use `flipY`.
- **Files:** runtime strips are
  `public/assets/sprites/witchfire_braziers/{south,north}_{idle,burst,broken}.png`.
  The art scripts, processed frames, preview sheet/GIFs, raw PixelLab frames
  and the manifest are in `tools/wall-defense-art/`.
- **Playback:** `WitchfireBrazierSprites` creates one sprite per wing at the
  slot 3 anchors. `witchfireBraziersDirectionForWall` picks the `south` strips
  on a north wall (field below) and the `north` strips on a south wall (field
  above); the strips are not flipped at runtime. Both wings loop the 6-frame
  idle clip at 8 fps and play the 6-frame burst clip at 12 fps on both wings
  on each defense pulse. When the defense is unlocked, `DefenseWallDefenses`
  always creates the sprites and plays the burst cue: there is no marker
  fallback when textures are missing.
- **PixelLab jobs:** south idle `c2583e3f-65f3-4dcd-b65c-1c2d0c7f3366`, south
  burst `1f6939c0-571d-4ab5-b85a-5b0a84abede4`, north idle
  `ce5c7215-3d05-4aaa-a07d-9ed29abeb776`, north burst
  `676a116c-bb5e-418a-9db5-83b2402cc24d`. Raw clips are 7 frames (echo + 6).
  The build drops the echo, uses idle frames 1–6 and burst frames 1–5 plus the
  base rest pose, aligns idle frames to the base, scales the 24×30 union to
  19×24, and quantizes to the shared 12-color palette.

## 6. Rallying Cry (L7) — wired

A tall red rally banner on a short dark iron pole, with a gold top rail, gold
edge trim and one gold diamond emblem. A wall has one banner at the gate
center (no left/right copy).

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 6 frames at 6 fps, 1.0 s loop. The pole, base and gold top rail
  stay planted; the red cloth ripples gently, with a small gold edge glint.
- **Rally:** 8 frames at 10 fps, one-shot (0.8 s): the cloth dips and gathers,
  snaps up and outward toward the field with a bright gold edge flash,
  flutters and settles, then the base rest pose.
- **Spent:** 1 static frame held for the rest of the night after the rally
  clip (Rallying Cry fires once per night): a muted red banner.
- **Broken:** 1 static frame while wall HP is 0: a desaturated, darkened copy
  of idle frame 0.
- **Palette:** the shared night wall base plus the Rallying Cry accent ramp:
  red `#b8322f`, gold `#f0c66a`, pole `#2a1a12` (with deep red `#6e1c1a`).
  Every frame uses at most 12 opaque colors and fits a 24×24 px silhouette.
- **Placement:** gate center, upper row (`0.30`), one sprite per wall. Center
  each frame on the slot anchor.
- **Directions:** both `south` (faces down into the field, north-wall view)
  and `north` (faces up into the field, south-wall view) are generated. The
  strips are not mirrored left/right and do not use `flipY`.
- **Files:** runtime strips are
  `public/assets/sprites/rallying_cry/{south,north}_{idle,rally,spent,broken}.png`.
  The art scripts, processed frames, preview sheet/GIFs, raw PixelLab frames
  and the manifest are in `tools/wall-defense-art/`.
- **Playback:** `RallyingCrySprites` creates one sprite at the gate center
  anchor. `rallyingCryDirectionForWall` picks the `south` strips on a north
  wall (field below) and the `north` strips on a south wall (field above); the
  strips are not flipped at runtime. It loops the 6-frame idle clip at 6 fps,
  plays the 8-frame rally clip at 10 fps once when the defense triggers, then
  holds the spent banner for the rest of the night, and holds the broken frame
  while wall HP is 0. When the defense is unlocked, `DefenseWallDefenses`
  always creates the sprite and plays the rally cue: there is no marker
  fallback when textures are missing.
- **PixelLab jobs:** south idle `b54f1d98-6083-4a15-b9f2-a8202ab0e178`, south
  rally `5dad0413-364c-4269-a05f-6eb2dc7d284d`, north idle
  `c0529cb2-cb95-49a0-acf0-9e3ec685992a`, north rally
  `533929dd-26e8-4d94-b06e-6d74eb1d279a`. Raw clips are 7 frames (echo + 6)
  for idle and 9 frames (echo + 8) for rally. The build drops the echo, uses
  idle frames 1–6, uses rally frames 1–7 plus the base rest pose, aligns idle
  frames to the base, scales the 23×28 south / 20×28 north union to 20×24 /
  17×24, and quantizes to the shared 12-color palette.

## 7. Beacon Flare (L10) — wired

A gold beacon lantern on a stone base, mounted on the gate center. A wall has
one beacon (no left/right copy). The art is procedural pixel art built by
`tools/wall-defense-art/beacon-flare/build.mjs`.

- **Size:** 32×32 px per frame. Runtime strips are 32×N×32.
- **Idle:** 6 frames at 5 fps, 1.2 s loop. The lantern flickers and returns
  to the same pose.
- **Flare:** 8 frames at 12 fps, one-shot (about 0.67 s): bright star flash
  with rays toward the field, then dims back to the idle rest pose.
- **Cooldown:** 4 frames at 6 fps after the flare (about 0.67 s): dimmed
  glass panes with a low flame. The last dim frame holds for the rest of the
  night (Beacon Flare fires once per night).
- **Broken:** 1 static frame while wall HP is 0: a desaturated, darkened copy
  of idle frame 0.
- **Palette:** gold `#ffd45a`, bright `#ffe27a`, iron `#a77a3f`, body
  `#211810`, with at most 12 opaque colors per frame and a silhouette inside
  24×24 px.
- **Placement:** gate center, lower row (`0.72`), one sprite per wall. Center
  each frame on its slot anchor. The south strips send their flare rays down
  into the field; the north strips send them up into the field. The strips
  are not flipped at runtime.
- **Files:** runtime strips are
  `public/assets/sprites/beacon_flare/{south,north}_{idle,flare,cooldown,broken}.png`.
  `beacon-flare/manifest.json` and the build script are in
  `tools/wall-defense-art/beacon-flare/`; `followups/build-followups.mjs` adds
  the broken strip.
- **Playback:** `BeaconFlareSprites` creates one sprite at the gate center
  anchor. `beaconFlareDirectionForWall` picks the `south` strips on a north
  wall (field below) and the `north` strips on a south wall (field above). It
  loops the 6-frame idle clip at 5 fps, plays the 8-frame flare clip at 12 fps
  when Beacon Flare triggers, then the 4-frame cooldown clip at 6 fps and
  holds its last dim frame for the rest of the night. While wall HP is 0 it
  holds the broken frame. `DefenseWallDefenses` always creates the sprite and
  plays the flare cue: there is no marker fallback when textures are missing.
- **Flash FX:** on trigger, `DefenseWallDefenses` draws a pale wash rectangle
  (`beaconFlareFlash`) over the wall face for 160 ms and a yellow stun ring
  ellipse (`beaconFlareRing`, 3 px stroke `#ffe27a`) at the gate center for
  240 ms. Both are world-drawn and destroyed by delayed calls.

## 8. Scorched Ground (L8) — wired

Four 64×64 px scorched ground tile variants that cover floor, road and plaza
tiles, plus a shared 4-frame ember overlay loop. The runtime draws them on
the 4 scorched rows with `ScorchedGroundSprites` at depth `-7`, replacing
the old Graphics overlay. The overlay is visual only: placement and
pathfinding do not change.

- **Size:** four 64×64 px opaque tiles, four 64×64 px fringed edge tiles and
  one 64×64 px transparent overlay strip (4 frames × 64).
- **Tiles:** two scorched floor/earth tiles (`tile_00`, `tile_01`) and two
  scorched road tiles (`tile_02` charred cobbles, `tile_03` mottled scorched
  dirt road). The plaza map uses the same road and grass tiles, so these
  cover floor, road and plaza. Each tile also has an edge version
  (`tile_XX_edge.png`) with a ragged dithered transparent fringe along its top
  edge, so the outer rows fade into the normal map instead of ending in a
  straight line.
- **Ember overlay:** 4 frames at 4 fps, 1.0 s loop, shared by every scorched
  tile. Six small embers per 64×64 tile brighten, dim and return. Each frame
  uses 3 colors and 55–77 opaque pixels (under 2% of the tile), kept subtle so
  the field stays readable. Embers stay away from tile edges so tiles repeat
  cleanly. The runtime gives each cell a stable rotation, mirror and start
  frame (`scorchedGroundEmberPlacement`), so the embers do not line up in a
  grid.
- **Palette:** char base `#17120e`, cracks `#080605`, ash `#3a332b`, and
  faint ember glow `#d97a2b`, with a few in-between char/ash/ember shades.
  Every tile uses 9–10 opaque colors (12-color cap).
- **Directions:** the same art drawn on north and south walls; no mirrored
  copy and no `flipY`.
- **Files:** runtime tiles are
  `public/assets/sprites/scorched_ground/tile_00..03.png` and
  `tile_00..03_edge.png`, and the overlay strip is
  `public/assets/sprites/scorched_ground/ember.png` (256×64, 4 frames). Raw
  tiles, processed frames, previews and the manifest are in
  `tools/wall-defense-art/`.
- **Placement:** on the field side of the wall foot, across the full field
  width: the first four tile rows below the wall on north walls, and the
  first four tile rows above the wall on south walls. Drawn above the ground
  layers (`-10` to `-8`) and below the wall band, decor and bodies, at depth
  `-7`.
- **Playback:** `ScorchedGroundSprites` creates one tile image
  (`scorchedGroundTile_<i>`) and one ember sprite (`scorchedGroundEmber_<i>`)
  per scorched cell. Floor tiles draw where the map has grass and road tiles
  where the map has road art (`scorchedGroundRoadCells` reads road-textured
  strip layers and place tiles; grass ones stay floor); a per-cell hash picks
  between the two variants. The top
  row uses the edge tile as-is and the bottom row turns it 180°, so the
  fringes face out of the strip. Inner cells rotate in 90° steps and mirror so
  the tiles do not read as a grid (`scorchedGroundTilePlacement`). Each ember
  sprite gets its own rotation, flip and loop phase. The ember strip loops at
  4 fps from `DefenseWallDefenses.tick`. While wall HP is 0, `setBroken(true)`
  dims the tiles with tint `0x6b6b6b` and hides the embers (the loop stops); a
  standing wall clears the tint and restarts the embers.
- **PixelLab note:** four `create-image-pixen` calls at 64×64 (seeds 11 and
  17 for the floor tiles, 3 for `tile_02` cobbles and 31 for `tile_03` mottled
  dirt road). The build draws the edge fringes locally (hard alpha, ragged top
  edge, about 27% transparent) and maps almost every pixel to the char/ash ramp and keeps
  only the strongest 40 hot pixels per tile as ember colors, dropping hot blobs
  larger than 6 px, so the scorch stays dark and readable. The ember
  overlay is drawn locally by an offline build script: PixelLab
  filled the overlay request with a solid emblem instead of sparse transparent
  embers.

## Remaining build order

1. Wall Sentry — **done** (3 tiers × 8 directions, wired to the game)
2. Pitch Spouts — **done** (3 tiers, south/north idle, spray and broken, wired to both wings)
3. Wall Scorpion — **done** (3 tiers, south/north idle, fire and broken, wired to both wings)
4. Ward Stones — **done** (south/north idle, proc and broken, wired to both wings)
5. Witchfire Braziers — **done** (south/north idle, burst and broken, wired to both wings)
6. Rallying Cry — **done** (south/north idle, rally, spent and broken, wired to the gate center)
7. Scorched Ground — **done** (tiles and ember overlay wired to the scorched rows, broken dim state)
8. Beacon Flare — **done** (south/north idle, flare, cooldown and broken, wired to the gate center, flash FX)

Follow-ups (broken/spent strips, sentry fire speed per tier) are built by
`tools/wall-defense-art/followups/build-followups.mjs`. Distinct tier 2/3 art
for Pitch Spouts and Wall Scorpion was generated with the ArtGenerationPipeline
CLI (`create-image-pixen`) and PixelLab animation, and is built by
`tools/wall-defense-art/tier-art/build.mjs` with job IDs and stats in
`tools/wall-defense-art/tier-art/manifest.json`; the validator index lives in
`tools/wall-defense-art/sprite-sheet-index.json`.

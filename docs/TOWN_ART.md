# Town art pipeline (isometric atlases)

How `public/assets/town/iso/` is made, and what to edit when the town's art changes. The game
itself is TypeScript + JSON; this is the only Python in the repo.

## What ships

`public/assets/town/iso/` holds texture atlases, not loose sprites. The third-party packs they are
cut from (Antahonist terrain, SdavGha "Pixel Worlds", Kyndrael castle sampler) are **not** committed —
their licences forbid redistributing them as packs. See [CREDITS.md](../CREDITS.md) and
[LICENSE-NOTE.md](../public/assets/town/iso/LICENSE-NOTE.md).

| File | Contents |
|------|----------|
| `town-iso-lit.{json,png}` | Tappable buildings. Full colour, +12% value. |
| `town-iso-dim.{json,png}` | Scenery. Desaturated, darkened, cool tint. |
| `town-iso-ground.{json,png}` | Ground tiles + corner autotiles, darkened and desaturated. |
| `town-iso-fog-{1,2,3}.webp` | Fog outside the town footprint, per stage. |
| `town-iso-vignette.png`, `town-iso-light.png`, `town-iso-smoke.png` | Screen vignette, additive light, smoke. |

Fog, vignette, light and smoke are **whole-screen overlays**, not per-sprite bakes: a building joins
the fog by being drawn in the town, nothing about fog goes into its frame.

## Files

| Path | Role |
|------|------|
| `scripts/build-town-iso-assets.py` | The packer: crops, grades, packs, writes the atlases. |
| `scripts/town-iso/sprites.json` | Sprite list: source, crop, pivot, size, plus the `lit` / `dim` / `fog` lists. |
| `scripts/town-iso/originals/` | Our own source art (`project/` paths in the spec). |
| `scripts/requirements.txt` | Pinned Pillow and numpy for the packer. |

## Setup

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
```

The versions are pinned because grading and packing are pixel operations: a different Pillow
resample or PNG encoder rewrites the committed atlas bytes and makes art diffs noisy.

## Three ways to build

**Full rebuild** — regenerates every atlas and overlay from the packs:

```bash
.venv/bin/python scripts/build-town-iso-assets.py /path/to/packs
```

It **deletes** the existing `*.png` / `*.json` in `public/assets/town/iso/` first, so it needs a
directory holding `sdavgha-*`, `kyndrael-castle-sampler` and `antahonist-terrain`. Without the packs
this mode cannot run at all.

**`--add`** — no packs needed; re-packs the committed lit atlas from art that lives in this repo:

```bash
.venv/bin/python scripts/build-town-iso-assets.py --add
```

It grades every `project/` sprite in `sprites.json` with the lit formula and packs it with the frames
already in `town-iso-lit`. Consequences worth knowing:

- It **re-packs the sheet**, so every frame's `x`/`y` in `town-iso-lit.json` can move. That is safe:
  the game refers to a frame **by name** (`TOWN_ISO_SPRITES` pivots, `TOWN_ISO_BUILDING_TIERS` keys),
  never by coordinates.
- Existing frames' **pixels are preserved** (frames are copied out of the committed PNG, not
  reloaded); only the new sprites are graded.
- It is **idempotent**: running it twice leaves the PNG and JSON byte-identical.
- It cannot invent frames that only exist in the packs — for those, use a full rebuild.

**`--check`** — no packs needed; exits 1 when the committed lit atlas is not what `--add` would write:

```bash
.venv/bin/python scripts/build-town-iso-assets.py --check
```

It rebuilds `town-iso-lit.{json,png}` in a temp dir and compares bytes with the committed pair,
reporting how many frames moved / are missing / are extra on a mismatch. The `verify` CI job runs it,
so editing `sprites.json`, `project/` art or the lit grade without re-packing fails the build. Only the
lit atlas is guarded: the dim atlas, ground, fog and overlays can only be rebuilt from the
uncommitted packs, so a fresh clone cannot check them.

Art is added to the repo as a `project/scripts/town-iso/originals/<name>.png` source and listed in
`sprites.json` with its crop and pivot; the texture itself is never committed separately.

## Sprite spec (`scripts/town-iso/sprites.json`)

```jsonc
"traitwright_hall": {
  "src": "project/scripts/town-iso/originals/traitwright-hall.png", // or a path under the packs dir
  "crop": [0, 0, 240, 323],  // x0, y0, x1, y1 in the source image
  "ax": 120,                 // pivot x inside the frame, px
  "ay": 314,                 // pivot y inside the frame (the ground contact point)
  "w": 240, "h": 323,        // frame size after cropping
  "stripShadow": false       // true removes the pack's baked cast shadow
}
```

`lit` lists the keys that go in the lit atlas (tappable buildings); everything else lands in `dim`
(scenery). The town is 2:1 isometric at 1x town scale — art is downscaled to that before it is
committed, so a frame's pixel size is its in-game size.

## Grading

`grade(im, sat, val, tint, amt)` desaturates towards luminance, scales value, then mixes in a tint:

| Atlas | Call |
|-------|------|
| lit | `grade(im, 1.0, 1.12)` |
| dim | `grade(im, 0.42, baseDimValue, (28, 30, 44), 0.12)` |
| ground | `grade(im, 0.4, 0.56, (34, 38, 52), 0.25)` |

`baseDimValue` comes from the spec. Change these only if the whole town should shift.

## Building interiors (shops)

Tappable forge (`town_special_moon_brazier`) and night market (`town_market_stall`) open a
dedicated interior scene instead of the shop panel over the isometric town. Each building gets
one full-screen portrait still generated via the ArtGenerationPipeline (`tools/town-building-interiors/`);
the shop Buy / Sell chrome sits on that room, with the header in the top of the still and the stock cards over the counter. See that folder's README
for prompts and `build.mjs`.

## Where the game reads it

- `src/content/townIsoAssets.ts` — texture keys and the atlas files loaded at boot
  (`TOWN_ISO_ATLAS`, `TOWN_ISO_IMAGE_ASSETS`).
- `src/world/townIso/townIsoStageData.ts` — `TOWN_ISO_SPRITES` (frame → pivot) and
  `TOWN_ISO_BUILDING_TIERS` / `TOWN_ISO_STAGES` (which frame each building tier and scenery piece
  uses, per stage).
- `src/scenes/town/TownBuildings.ts`, `src/scenes/town/TownIsoWorld.ts` — draw them.

## Adding a building's art

1. Put the source art in `scripts/town-iso/originals/` (committed) or a pack (not committed).
2. Add a `sprites` entry in `sprites.json` with crop, pivot and size, and list the key in `lit`.
3. Run the packer (`--add` for `project/` art, a full rebuild otherwise).
4. Add the pivot to `TOWN_ISO_SPRITES` and the frame name to the building's tiers.
5. `npm run verify` — `townIsoStageData.test.ts` checks every tier and scenery key has a frame in the
   committed atlas JSON at the size `TOWN_ISO_SPRITES` claims, plus pivot data. CI's `--check` step
   catches a committed lit atlas that no longer matches the spec. Don't run the packer against the
   atlases without committing its output: CI compares them byte for byte.

Do not hand-edit the atlas PNG or JSON: the next run overwrites it, and nothing can tell how it was
produced.

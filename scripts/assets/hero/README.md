# Hero 8-direction sheet pipeline

Versioned copy of the PixelLab hero pipeline that built and patched the packed
sheets in `public/assets/sprites/hero/`. The art was generated for this project
with PixelLab's character and animation API (see `CREDITS.md`): a teal-armoured
town guard in 8 directions (south, south-east, east, north-east, north,
north-west, west, south-west), packed top to bottom in that row order.

The raw exports, approved-frame archives, previews and API job records stay
outside git under `artifacts/hero-8dir/` (gitignored). Only the scripts and the
final packed sheets are in the repository.

## Paths and dependencies

`hero_paths.py` sets the two roots used by every script:

- `HERO_ARTIFACT_ROOT` (default: `<repo>/artifacts/hero-8dir`) for raw exports,
  archived frames, previews, layout/loop-check output and API job records.
- `<repo>/public/assets/sprites/hero/` for final packed sheets.

The Python scripts need Python 3 with Pillow; `buildHeroSheets.py` also needs
numpy. Both are in `scripts/requirements.txt`:

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
```

Generation scripts need `PIXELLAB_API_TOKEN` in the environment or in
`.env.local` at the repository root. Running the fix/build scripts rewrites the
shipped PNGs; run `npm run check:hero-clips` and `npm run hero:clip-review`
afterwards and review the diff.

## Scripts

| Script                                              | Purpose                                                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `buildHeroSheets.py`                                | Builds walk, idle and sword-swing sheets from the raw export and approved clips, plus previews, `hero_8dir_layout.json` and `loop-check.md`. Writes final sheets to `public/assets/sprites/hero/` and previews/layout to `HERO_ARTIFACT_ROOT`.        |
| `build_sword_swing_clips.py`                        | Builds the approved sword-swing clips, joins the pm rows into `zip/`, makes previews and the sword-swing sheet. Imported by `buildHeroSheets.py`; also runnable on its own.                                                                           |
| `fix_dash_rows.py`                                  | Rebuilds the south dash lunge frame (frame 1) in `hero-dash_8dir.png` by joining the south-east and mirrored south-west stored lunge frames.                                                                                                          |
| `fix_run_attack_rows.py`                            | Rebuilds the south-west, north-east, north and north-west `runAttack` rows in `hero-run-attack_8dir.png` from the archived original row and approved standing-swing frames.                                                                           |
| `make_contact_sheets.py`                            | Writes labeled frame contact sheets to `archive/review/` for visual review.                                                                                                                                                                           |
| `generate_dash.py`                                  | Requests the 8-direction dash clip from PixelLab into `archive/tests/dash-burst/`.                                                                                                                                                                    |
| `generate_cast.py`                                  | Re-exports the 8-direction cast clip into `archive/tests/cast-clean/`.                                                                                                                                                                                |
| `generate_run_attack_fix.py`                        | Requests replacement run-attack rows from PixelLab into `archive/tests/run-attack-fix2/`.                                                                                                                                                             |
| `repair_hero_animations.py`                         | Historical record of the walk/sword-swing API repair pass; rewrites `zip/` from the API export.                                                                                                                                                       |
| `cut_idle_frames.py`                                | Cuts the idle rows from 4 to the 3 calmest frames in `archive/raw-v1/idle/` and updates `zip/Idle/animations/idle/`.                                                                                                                                  |
| `pixellab_api.py`                                   | Stdlib-only PixelLab v2 API helper (token lookup, job polling, export).                                                                                                                                                                               |
| `hero_paths.py`                                     | Shared repository/artifact/sheet path resolution.                                                                                                                                                                                                     |
| `gallery.html`                                      | Preview gallery page copied to `previews/index.html` by `buildHeroSheets.py`.                                                                                                                                                                         |
| `generateHeroAnimation.ts`, `characterAnimation.ts` | Historical TypeScript PixelLab API generation clients kept for provenance. They import private `../pixellab/client.js` helpers that were never part of the artifact export, so they are not runnable here; use the Python helper for new generations. |

The original ad-hoc packers for `run`, `run-attack`, `dash`, `cast` and
`instant-cast` were not in `artifacts/hero-8dir/pipeline-src`; every script that
was there is versioned here. The fix scripts rebuild the damaged cells in those
shipped sheets in place.

## Commands

Run from the repository root:

```bash
# Rebuild walk/idle/sword-swing and previews from external raw exports.
.venv/bin/python scripts/assets/hero/build_sword_swing_clips.py
.venv/bin/python scripts/assets/hero/buildHeroSheets.py

# Reapply the shipped-sheet fixes.
.venv/bin/python scripts/assets/hero/fix_dash_rows.py
.venv/bin/python scripts/assets/hero/fix_run_attack_rows.py

# Validate the tables and regenerate the review sheet.
npm run check:hero-clips
npm run hero:clip-review
```

Use `HERO_ARTIFACT_ROOT=/path/to/hero-8dir` to point at a different external
artifact tree.

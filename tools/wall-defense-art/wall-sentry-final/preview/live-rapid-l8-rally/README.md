# Live L8 rapid-fire capture — Rallying Cry active

Captured from the running dev server in the live browser on Dec 19, 2026.
CDP `Page.startScreencast` recorded 165 full-page JPEG frames in 3600 ms
(45.83 fps, 1024×659 page, game canvas 540×1200 shown at 296×659).

## Capture conditions

- Wall level 8 (`buildings.wall = 8`), so Wall Sentry is **Scatter Bolts**
  (damage 9, cooldown 700 ms, range 220 Wu, slow 25%, AoE 36 Wu).
- Rallying Cry (L7) is unlocked. Three wall-face test grunts trigger it at the
  first tick. It stays active for the whole capture: all 14 shot entries from
  both sentries report `rally: true` and `rallyNow: true` after capture.
  Cooldown runs at ×1.25, so the 700 ms cooldown arrives in about 560 ms.
- God mode on, auto-attack off, spawn plan complete, wall HP pinned at 99999.
- Player at `(0, -510)`; camera steady at scroll `(-270, -704)`.
- Target grunt at world `(-20, -576)` (999 HP) is the right sentry's nearest
  target, so the right sentry fires west (`dir 6`, texture
  `wall_sentry_tier2plus_west_fire`). Two more grunts hold the wall face at
  world `(-200, -576)` and about `(-248, -557)`.
- Right sentry page centre is about `(600, 132)`. The crop is 64×64 page px
  at `(568, 100)`.
- Minimap is off by default, so it is not visible in the full-page still.
- No game source files were changed for this capture. The shot logger and rAF
  sampler were attached to the live Defense scene in the browser.

## What the capture shows

Right-sentry shot times from the first shot (`t0`):

| Shot | Time | State before `playFire` | Result |
|---|---|---|---|
| 1 | +0 ms | idle | Starts clip 1 at frame 0 |
| 2 | +586 ms | fire, frame 6 | Queued; clip 1 keeps playing |
| 3 | +1157 ms | fire, frame 3 | Queued; clip 2 keeps playing |
| 4 | +1740 ms | fire, frame 0 | Queued; clip 3 keeps playing |
| 5 | +2305 ms | fire, frame 7 | Queued; replaces the older pending shot |
| 6 | +2890 ms | fire, frame 4 | Queued; clip 4 keeps playing |
| 7 | +3448 ms | fire, frame 1 | Queued; clip 5 keeps playing |

Shots land every **565–586 ms**, which is shorter than the ~840 ms fire clip.
The left sentry fires at the same times and also has `rally: true`.

The right sentry still plays **four complete fire clips**:

| Clip | Window (from first shot) | Duration | Frames seen in order | Shots during clip |
|---|---|---|---|---|
| 1 | +6 ms to +851 ms | 845 ms | 0,1,2,3,4,5,6,7,8,9 | +586 ms (frame 6) |
| 2 | +851 ms to +1692 ms | 841 ms | 0,1,2,3,4,5,6,7,8,9 | +1157 ms (frame 3) |
| 3 | +1692 ms to +2518 ms | 826 ms | 0,1,2,3,4,5,6,7,8,9 | +1740 ms (frame 0), +2305 ms (frame 7) |
| 4 | +2518 ms to +3364 ms | 846 ms | 0,1,2,3,4,5,6,7,8,9 | +2890 ms (frame 4) |

- Each fire frame is held 64–112 ms (about 12 fps).
- Frame 9, the last recoil frame, is on screen for **95 / 91 / 66 / 93 ms**
  before frame 0 of the next clip starts.
- The next clip starts only after frame 9 completes: clip 2 at +851 ms,
  clip 3 at +1692 ms, clip 4 at +2518 ms.
- No shot restarts frame 0 while a clip is still playing. The pre-fix behavior
  would have cut clip 1 around +586 ms (frame 6), before frames 7–9.

## Files

- **`rapid-l8-rally-contact.png`** — all 10 frames of each of the 4 complete
  live clips, cropped to the right sentry (64×64 page px, 3× nearest). Orange
  borders mark the frames where a new shot was queued while that frame played.
- **`rapid-l8-rally-boundaries.png`** — frames 7, 8, 9 of each clip next to
  frames 0 and 1 of the next clip (4× nearest), showing the full recoil ends
  before the next clip starts.
- **`rapid-l8-rally-live.gif`** — real-time crop (256×256, 63 frames, 3.6 s,
  ~25 fps) covering the first four clips and the start of the fifth.
- **`rapid-l8-rally-live-page.png`** — full 1024×659 page frame at clip 2,
  frame 4 (+1.24 s).
- **`capture.json`** — raw screencast frame timestamps and sizes, 171 rAF
  state samples, 14 shot log entries, end state.
- **`analysis.json`** — computed clip/frame/shot timeline.
- **`raw/`** — the 165 live screencast JPEG frames.
- **`build.mjs`** — rebuilds the sheets, GIF and page still from `capture.json`
  and `raw/`.

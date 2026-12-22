# Menu open time: diagnosis and benchmark

Why the Endless, Wave Planner, Trader and Blacksmith menus are slow to open from
Town, what to try, and how to measure it. The same pipeline now also measures
the four night-end report boards (Overview, Damage, Spells, Field), opened from
the night-end card. Measured 30 Nov 2026 on `origin/main`
ab84edad. **No game code changed**: this branch adds the benchmark
(`scripts/perf/menu-audit.mjs`, `scripts/perf/menuProbe.js`), the
`menu-performance.yml` workflow and this note.

`docs/PERF_AUDIT.md` covered per-frame rendering once a panel is up. This covers
the one-off cost of *opening* it, which that audit did not measure.

## Numbers (box, headless Chromium, SwiftShader WebGL, 540×1200)

`npm run perf:menus -- --runs 5 --cpu 4 --dpr 1 --early`. Medians. "early" =
tapped as soon as Town was interactive; "cold" = first open after the Town
prefetch settled; "warm" = second open.

| menu | tap→frame cold | warm | early | new Text objects / open | GPU texture uploads / open |
|---|---|---|---|---|---|
| Endless | 269 ms (≈600 ms without a prior early open) | 205 ms | **1621 ms** | 135 | 593 |
| Wave Planner | 305 ms (≈660 ms first ever) | 293 ms | 635 ms | **333** | **1275** |
| Trader | **557 ms** | 263 ms | – | 244 | 994 |
| Blacksmith | 283 ms | 223 ms | – | 213 | 803 |

At `--dpr 3` (phone pixel ratio; text canvases render at DPR, capped at 3) the
same opens take 1.0–2.4 s (3 runs: Endless 2.2 s cold / 1.05 s warm, Wave
Planner 2.4 / 1.2 s, Trader 1.4 / 1.1 s, Blacksmith 1.06 / 1.0 s). SwiftShader
exaggerates the GPU side, so treat absolute ms as relative, but the counters
(Text objects, uploads) are exact and machine-independent.

Every open is one synchronous task inside the tap handler: nothing is drawn
until the whole panel is built.

## Causes, ranked

### 1. Hundreds of canvas `Text` objects built synchronously on every open (all four)

CPU profiles (`--cpuprofile`, unminified build) of each cold open at 4× throttle:

| menu | panel build | of which Phaser `Text` construction |
|---|---|---|
| Trader | `new ShopPanel` 375 ms of a 426 ms tap handler | 194 ms (+ `refresh` 144 ms, mostly `setText` / `fitText`) |
| Blacksmith | 275 ms | 176 ms |
| Endless | `buildEndlessModePanelUi` 313 ms | 281 ms (`buildEndlessRow` 276 ms) |
| Wave Planner | `buildWavePlannerPanelUi` 512 ms | 365 ms (`buildPlannerRow` 483 ms, `stepperGlyph` 167 ms, `fitRowName` 97 ms) |

Each Phaser 4 `Text` is its own canvas and its own WebGL texture.
`new Text` measures the font (`TextStyle.setStyle` → `MeasureText`), rasterises
and uploads (`Text.updateText` → `renderer.canvasToTexture` → `texImage2D`,
`node_modules/phaser/src/gameobjects/text/Text.js` `updateText`). Every later
`setText`, `setColor`, `setShadow`, `setFontStyle` or `setFontSize` does a full
re-raster and **synchronous** re-upload (`TextStyle.update`, `setFontStyle`,
`setFontSize` call `update(true)`, which also re-measures). At DPR 3 each
upload is 9× the pixels.

Per menu:

* **Shops** (`src/ui/panels/ShopPanel.ts` constructor L102–234) build the whole
  overlay every time and destroy it on close (`destroy` L373–381), so warm opens
  cost the same as cold ones:
  * 12 + 2 cards up front (L185–216) whatever the stock size, each with 6 Text
    objects (`createCard`, `src/ui/gearPanel/gearPanelChrome.ts` L84–) plus a
    tile badge and `i` glyph (`DgKit.tile`, `dgPanelKit.ts` L410, L437).
  * **The detail box is built eagerly though nothing is selected on open**:
    `createDetailBox` (`src/ui/gearPanel/gearPanelDetail.ts` L104–) makes
    10 stat lines × (3 runs + tag) + 8 compare rows × 4 ≈ 75 Text objects
    (65 ms of the trader open). A wider roll or table adds its extra slots only
    when an item that needs them is selected.
  * `refresh()` (L266–371) then `card.show`s every card: `price.setText` +
    `setColor`, `name.setColor` + `setTextGlow` (`setShadow`), `fitText` on name
    and meta (`dgPanelKit.ts` L914–925 trims one character at a time, one
    re-raster per character), and the stat line creates its runs lazily
    (`statLine`, L789–798: 213 uploads in the trader open) then calls
    `setColor` + `setFontStyle` (re-measure) + `fitText` per run
    (`layoutRuns`, L810–843). The header subtitle uses `fitTextShrinking`
    (L888–903: one `setFontSize` re-measure + re-raster per pixel step).
  * The same full `refresh()` runs again on every tap inside the panel
    (`dispatch`, L250–264), so tab / select / buy also lag.
* **Wave Planner** (`src/ui/wavePlanner/WavePlannerPanelBuild.ts`) builds a row
  for **every enemy and every tier variant, including collapsed groups that are
  not visible** (loop L533–566). Each row has 11 Text objects: check, name, and
  per stepper (×3) a value plus `−` / `+` glyphs (`buildStepperField`
  L118–191). The glyphs are **created even when the painted stepper art exists
  and they are immediately hidden** (L152–157). `fitRowName` / `fitPlannerValue`
  (L219–238) shrink a pixel at a time with `setFontSize`.
* **Endless** (`src/ui/endlessMode/EndlessModePanelBuild.ts`) is the same
  pattern, 5 Text per row (`buildEndlessRow` L165–): check, name, value and the
  hidden `−` / `+` fallback glyphs (L260–283), for every row including
  collapsed tiers (loop L561–).

**Measured lever:** a 6-line local experiment that skips the hidden fallback
glyphs when the art is present (not committed) took Wave Planner from 333 → 135
Text objects and 1275 → 681 uploads, warm open **316 → 243 ms** (−23 %), cold
664 → 554 ms; Endless 135 → 69 Text, warm 250 → 230 ms. The CI gate below
flags main as a regression against that experiment, so it does catch this
class of change.

### 2. Endless / Wave Planner wait for the whole Town prefetch (very slow early)

`EndlessModeSetupScene.openSetup` (`src/scenes/EndlessModeSetupScene.ts`
L50–76) and `WavePlannerSetupScene.openSetup` (L43–57) block on
`ensureTownReachableReady` (`src/scenes/loading/GameAssetLoader.ts` L286–309):
every Defense sprite, FX sheet, all SFX, the defense JSON, **and** the Defense
and DebugMenu scene chunks. The setup panels need none of that to *draw*; only
starting the run does. Tapped right after Town appears, Endless took **1.6 s**
on localhost (skeleton shown meanwhile); on a phone network it is the whole
prefetch.

### 3. Lazy scene chunk + scene boot on first open (Endless / Wave Planner)

`openEndlessModeSetupScene` / `openWavePlannerSetupScene`
(`src/scenes/town/townSetupSceneLifecycle.ts` L68–84) first `import()` the
scene (`src/scenes/loading/lazyScenes.ts` L31–61), then launch a new Phaser
scene (`TownRosterSetupScene.create`, L35–51: input config, touch debug and
FPS overlays). First open ≈ 600–660 ms vs ≈ 200–300 ms warm at 4×.

### 4. Trader's first open of the day also persists the save and refreshes Town

`TownOverlays.openGearPanel` (`src/scenes/town/TownOverlays.ts` L139–170)
calls `ensureShopStock` and, when it restocks, `host.onGearChanged` →
`TownScene.applyGearChange` (`src/scenes/TownScene.ts` L348–357):
`saveProgress` (whole-save JSON to localStorage), `applySaveLoadout`, and
`refreshStatus` → `refreshBuildingOverlays` (L515–527), which updates every
building plate and may re-bake the Town render texture, all under an opaque
panel and before the panel is built (48 ms at 4×). Every buy / sell in a shop
goes through the same path. Trader cold is ≈2× Blacksmith cold (557 vs 283 ms).

### 5. Smaller: view-model work over every entry

`shopCards` (`src/ui/gearPanel/shopPanelView.ts` L211–231) builds full card
views including `itemInfoView` for every entry on every page, then slices one
page; `shopEntries` is recomputed by `shopHeader`, `filterChips`,
`lockedCards`, `shopCards` and `shopSections` on each refresh. Small today
(single-digit ms), grows with stock / bag size.

Also seen: the roster list is masked with a filter mask
(`src/ui/panels/rosterPanelShared.ts` L114–118), so every row, hidden ones
included, renders into a framebuffer each frame; a per-frame cost, not open
time.

## Fixes to try (in order)

1. **Don't build what isn't shown** (small, no visual change).
   * Roster rows: only create the `−` / `+` glyph Text when the stepper art is
     missing (or create lazily if art fails); build variant rows when their
     group is first expanded.
   * Shop: build the detail box on first selection; build only
     `min(perPage, entries)` cards; create the item-info overlay on first use.

   ```ts
   // WavePlannerPanelBuild.buildStepperField
   const minusGlyph = minusArt ? null : stepperGlyph(scene, minusX, btnY, "−");
   // EndlessModePanel/WavePlannerPanel: row.minusGlyph?.setAlpha(alpha)
   ```
2. **Keep shop panels alive between opens**: hide on close, `refresh()` on
   open. Warm opens then cost one refresh, not a rebuild.
3. **Stop re-rasterising unchanged text**: skip `setText` / `setColor` /
   `setFontStyle` / `setShadow` when the value is the same (one guarded helper
   used by `card.show` and `layoutRuns`); replace `fitText`'s per-character
   loop with a binary search over `context.measureText` on a shared canvas,
   then one `setText`; same for `fitTextShrinking` / `fitRowName` (measure,
   then one `setFontSize`).

   ```ts
   function setTextIfChanged(t: Phaser.GameObjects.Text, s: string) {
     if (t.text !== s) t.setText(s);
   }
   function fitWidth(ctx: CanvasRenderingContext2D, font: string, s: string, maxW: number) {
     ctx.font = font;
     if (ctx.measureText(s).width <= maxW) return s;
     let lo = 0, hi = s.length;
     while (lo < hi) { const m = (lo + hi + 1) >> 1;
       if (ctx.measureText(`${s.slice(0, m).trimEnd()}…`).width <= maxW) lo = m; else hi = m - 1; }
     return `${s.slice(0, lo).trimEnd()}…`;
   }
   ```
4. **Open roster panels without the full prefetch**: gate the panel on
   Town-fluff (UI icons) only and gate the *Start* button on
   `ensureTownReachableReady` (spinner on Start if not ready). Also warm the two
   setup-scene chunks during Town idle (call `ensureEndlessModeSetupScene` /
   `ensureWavePlannerSetupScene` from `startTownPrefetch`).
5. **Defer save + Town refresh**: in `openGearPanel` persist the restock
   without `refreshStatus` (nothing visible changes), and in
   `applyGearChange` while a shop is open, `saveProgress` + mark Town dirty,
   refreshing plates once on close.
6. **Bigger: BitmapText for panel numbers and labels.** The nameplates already
   do this (`src/ui/hud/plateBitmapFont.ts`, PERF_AUDIT #8): one glyph atlas,
   no per-object canvas or upload. Prices, counts, stepper values and stat runs
   are the best candidates. Changes pixels, so it needs visual sign-off.
7. **Split work across frames** if a menu is still >100 ms: draw the frame,
   header and first page, then fill the rest on the next frames (or show the
   panel chrome immediately with cards appearing over 2–3 frames).

## Benchmark plan

**Tool:** `scripts/perf/menu-audit.mjs` (in-page probe
`scripts/perf/menuProbe.js`). Serves an E2E build, boots Town in a fresh
browser context per run with a fixed save (night 3, 5000 gold), taps each
building on the canvas through the real input path (daylit Market Stall for
saves), and records per open:

* **tap→frame** (primary): `pointerdown.timeStamp` → the first
  `requestAnimationFrame` after the menu reports its tap targets, i.e. the
  menu frame is on screen and interactive.
* **longest task / long-task total** (Chromium longtask API, full Chromium
  only) and **worst frame** (rAF gap) from the tap to 500 ms after.
* **Work counters** (deterministic): new `Text` objects, all new game objects,
  `texImage2D`/`texSubImage2D` calls, `measureText`, 2D `getContext`.
* Optional `--cpuprofile` per open of run 1 — early, cold and warm — (open in DevTools → Performance).

**Protocol**

1. Build both sides: `npm run build:e2e` (move `dist` aside for the baseline).
2. `node scripts/perf/menu-audit.mjs --dist dist --baseline-dist dist-base
   --runs 7 --cpu 4` runs builds interleaved (A B B A …) so machine drift hits
   both; use 5–7 runs locally, 5 in CI. Add `--dpr 3` for a phone-like text
   cost and `--early` to include the before-prefetch Endless / Wave Planner /
   spell bar case.
3. Compare medians of tap→frame for cold and warm per menu, plus the counters.
   A fix should move its counter (e.g. Text objects) by a predictable amount;
   if ms moves without the counter, suspect noise.
4. Before merging a fix, also check on a real phone: Chrome remote DevTools →
   Performance, tap the building, read the task length.

**Targets** (4× throttle, DPR 1, this harness): every menu warm open
**< 100 ms**, cold **< 200 ms**, no task > 100 ms; Endless / Wave Planner early
open **< 300 ms** (panel up, Start may wait); Text objects per open: shop
< 80, roster < 60.

**Regression gate (`--gate`, the dispatch default):** fail when tap→frame
median grows > 30 % and > 75 ms, or new-Text / texture-upload medians grow
> 10 % and ≥ 10, versus the baseline. Thresholds are flags on the script
(`--time-regress`, `--time-floor-ms`, `--work-regress`).

## CI

`.github/workflows/menu-performance.yml` is **on demand only** — Actions →
Menu performance → Run workflow, inputs `baseline_ref`, `runs`, `cpu`, `dpr`,
`gate` — and not a PR check. A run builds the chosen ref and its baseline as
E2E builds, runs the interleaved A/B, writes the table to the job summary and
uploads `perf-menu-results/menu-audit.json` and `menu-audit.md` for 7 days
(every row and the table; the `.cpuprofile` files each open can write are
summarised as top self-time functions inside both, so they stay on the runner).
No secrets needed.
Roughly 6–10 minutes per run, and its numbers move with the runner, so leaving
it on every UI PR only added a pending `measure` that never gated a merge:
those PRs are covered by the deterministic counters in `verify`
(`npm run perf:menus:check`) and by the daily trend below.

## Nightly phone-DPR trend

`.github/workflows/menu-perf-trend.yml` runs the audit daily at **DPR 3, CPU
×4**, 5 fresh-context runs per menu, cold + warm + `--early`, no gate. It is a
trend line, not a target: the DPR-1 targets above do not apply to these
numbers, and shared runners are too noisy to fail on. The daily artifact is
`menu-audit.json` and `menu-audit.md` for 7 days; the per-open `.cpuprofile`
files (about 2.9 MB a run) are not uploaded, because the top self-time
functions are already in those two files.

First recorded reading (1 Dec 2026, `main` @ `d69770aa`, 5 runs, [run
46622307559](https://github.com/fred1878/DefenseGame/actions/runs/46622307559)):

| menu:phase | tap→frame ms (median) | max ms | longest task ms | worst frame ms | new Text | new objects | tex uploads | measureText |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| endless:early | 4929.4 | 5204.8 | 800 | 1283.3 | 135 | 167 | 1033 | 411 |
| wavePlanner:early | 3284.5 | 3638.3 | 342 | 1216.6 | 135 | 397 | 681 | 623 |
| endless:cold | 1712.2 | 2032 | 343 | 1016.7 | 135 | 167 | 593 | 411 |
| wavePlanner:cold | 1729 | 2127.4 | 343 | 1050 | 135 | 397 | 681 | 623 |
| trader:cold | 1781.2 | 2098.1 | 344 | 1083.3 | 157 | 433 | 718 | 588 |
| blacksmith:cold | 1575.6 | 1956.1 | 344 | 900 | 132 | 404 | 554 | 466 |
| endless:warm | 1773.3 | 2182.8 | 340 | 1100 | −154 | −670 | 593 | 411 |
| wavePlanner:warm | 1809.2 | 2176.7 | 340 | 1150 | −154 | −440 | 681 | 623 |
| trader:warm | 1420.5 | 1760.3 | 344 | 733.4 | 0 | 0 | 158 | 158 |
| blacksmith:warm | 1425.3 | 1441.2 | 343 | 749.9 | 0 | 0 | 74 | 74 |

What it says:

* **The shop keep-alive works, and is small at phone DPR.** `trader:warm` and
  `blacksmith:warm` show 0 new Text and 0 new objects — the panel really is
  reused — but a warm open still costs 1420 / 1425 ms against 1781 / 1576 ms
  cold: 360 / 150 ms saved, ~20 % / ~10 % of an open. The headless reopen row
  (2.58 → 0.19 ms) is JS build only; in a real context the build is a minority
  of the wait.
* **A ~343 ms long task runs on every open, cold or warm** (340–344 ms in nine
  of ten rows). It does not depend on the panel's content, so it is not object
  creation — the next thing to name, and it alone is a quarter of a warm open.
* **The detail card's texts are still re-rendered on a warm reopen** even though
  no text object is created: `trader:warm` measures 158 texts and uploads 158
  textures against 0 new ones. Something rewrites every label of the reused
  panel; if it is `refresh()` re-setting unchanged strings, skipping it is
  cheap.
* **Haunted Well and Plague Clinic get no reuse at all**: warm 1773 / 1809 ms
  versus cold 1712 / 1729 ms, with negative counter deltas because closing
  destroys the panel.
* **`--early` is still the worst case by far**: 4929 ms (Endless) and 3285 ms
  (Wave Planner) when the menu is opened before the prefetch settles, against
  ~1.7 s once it has — about 3.2 s and 1.6 s of avoidable wait for a player who
  taps straight away.

Next, in order: (1) profile a warm open rather than only cold — the audit
writes `.cpuprofile` for cold opens of run 1 only — and name the constant
343 ms task; (2) stop the re-render of unchanged labels on reopen, since a
cached panel should need neither `measureText` nor a texture upload; (3) extend
keep-alive to the Haunted Well / Plague Clinic panels, which currently rebuild;
(4) gate or prewarm the early-open path, the largest single number on the board.

### Second reading, after the label fix (1 Dec 2026)

`main` @ `ac550a72`, same protocol, [run
46628294005](https://github.com/fred1878/DefenseGame/actions/runs/46628294005).
The panel kit now remembers the last colour / weight / glow per Text and skips
identical writes, so a repaint of unchanged content does not re-render a canvas.

| menu:phase | tap→frame ms | longest task | new Text | tex uploads | measureText |
|---|---:|---:|---:|---:|---:|
| trader:cold | 1744.8 | 336 | 174 | 787 | 638 |
| trader:warm | **1381.4** | 330 | 0 | **98** | **98** |
| blacksmith:cold | 1881 | 333 | 132 | 554 | 466 |
| blacksmith:warm | 1713.2 | 338 | 0 | **3** | **3** |
| endless:warm | 1760.2 | 335 | −171 | 593 | 411 |
| wavePlanner:warm | 1784.6 | 334 | −171 | 681 | 623 |

The shop reopen's label work is largely gone: blacksmith **74 → 3** texts
re-measured and re-uploaded, trader **158 → 98**. The 60 that went are exactly
the card price / name / meta colour writes. The trader's residual 98 was not a
value or style write at all — the fake-scene harness was right about that — but
`fitText`'s trim loop; see below.

Tap→frame did not move on this runner (trader 1420 → 1381 ms, blacksmith
1425 → 1713 ms, inside run-to-run noise), which the profiles explain below.

### What the profiles name

Run 1 now records a V8 profile of each menu's cold *and* warm open, and the
report prints the top self-time functions of each. The ~335 ms long task every
open pays is **not our JavaScript**:

* `(program)` — samples V8 cannot attribute to JS, i.e. native work — is 94–98 %
  of every profiled open, cold and warm alike.
* The largest named entry is `texImage2D` (27–92 ms), the canvas-to-texture
  upload; `measureText` shows up at 1 % or less (6–63 ms) and `updateText` at
  0–1 % (10–13 ms).
* The remaining JS (Phaser's `save`, `e.exports`, `syncFont`, `initialize`) is
  single-digit milliseconds per function.

So on this runner the constant task is **one frame rasterised on the CPU and
composited** through SwiftShader — not label uploads and not our JavaScript. The
worst-frame probe says the same: on all four of the report's boards the gap
starts with the panel already up and holds only the scene's 8–10 draw calls,
with 0 texture uploads, 0 `measureText` and 0 px uploaded inside it.

**How much of it is the capture method.** Re-running the same board on the same
build with the profiler off, 2 runs per rate, cold and warm (5 Dec 2026, night
report Spells, E2E `dist`, DPR 1):

| cpu | longest task ms | long-task total ms | tap→frame ms |
|---|---:|---:|---:|
| x1 | 287 / 269 / 309 / 272 | 528–793 | 741 / 1042 / 1013 / 1052 |
| x4 | 357 / 400 / 403 / 386 | 704–1,124 | 1217 / 1460 / 1583 / 1162 |

x4 adds ~110 ms to a ~280 ms floor, so ~70–75 % of the stall is
throttle-invariant: a fixed amount of raster/composite work per open, which is
what a software rasteriser costs, not CPU throughput. The profiler adds nothing
on top (profiled cold Spells 1393 ms against 1400 ms unprofiled). At DPR 3 the
same gap grows with the frame, as the frame section below reads.

It also sets the priority: cutting object and text counts (what the shop work
does) shrinks the *named* JS and the counters, but cannot move these tap→frame
medians much, because the time is not in JS. The levers that would are fewer
pixels drawn per open (Town still renders behind the panel) and less to upload,
not less JavaScript.

**The report labels that task now.** Under the summary table, `menu-audit.mjs`
prints a "What the constant long task is" block, computed from the profiles of
that run: the median longest task and the share of sampled time in V8's
`(program)` bucket plus `texImage2D`. Someone reading the CI summary (or an
`--cpuprofile` PR audit) gets "~340 ms of one frame rasterised on the CPU, not
our JavaScript", the paired x1/x4 reading that shows it is the rasteriser, and
the probe's zero uploads inside the gap, next to the numbers instead of a long
task with no owner. The block only appears when opens were profiled, because the
percentages come from those samples.

### Why a warm reopen still re-rendered 98 labels

`fitText` (`src/ui/gearPanel/dgPanelKit.ts`) trimmed a label that was too wide
one character at a time, calling `setText` on every step. Phaser re-rasterises
and re-uploads a Text's canvas on each of those writes, so a label whose final
trimmed form is *exactly* what is already on screen still paid 7–15 renders on
the way there. A warm reopen re-fits every card name, meta and stat run, which
is the 98: no value changed, no colour or weight was written, and the panel was
not rebuilt — the trim loop re-rendered it anyway. That is why a fake-scene test
watching `setText` values and style writes could never see it.

`fitText` now finds the widest prefix that fits by measuring with
`context.measureText` on the Text's own canvas, mirroring Phaser's `GetTextSize`
(stroke width, per-character measurement when letter spacing is on, `ceil`,
padding), and writes once. Multi-line and word-wrapped strings — where Phaser's
`width` is the widest *rendered* line — and stand-ins with no canvas (the fake
scene) still take the old loop. `fitTextShrinking` measures its font steps the
same way instead of re-rendering at each pixel, so the header subtitle costs
nothing when it is unchanged.

Measured on the real-Phaser harness (`TownSceneFlows.scene.test.ts` boots Town
and counts `Text.updateText`): a blacksmith / trader close + reopen went from
**177 to 0** label re-renders, and the trader's cold open from 479 to 323 text
writes. A width check over 210 panel texts found the measured width within 1 px
of Phaser's own (the one 1 px case is an empty string), so the trim result is
the same string the loop produced.

The first nightly after that change showed the remaining hole: uploads went
**98 → 0** on a trader reopen but `measureText` stayed at 101, because the fit
itself is a measurement and every label asked again for an answer that had not
changed. `fitText` now remembers its last result per Text and trusts it only
while the request, the font and the Text's own content still match, so a reopen
measures nothing and a real change still refits. The scene test asserts both
counters (`updateText` **and** `measureText`) stay at zero across a shop
close + reopen.

### Third reading, after the label-fitting fix (1 Dec 2026)

`main` @ `346acfd9`, same protocol, [run
46654886291](https://github.com/fred1878/DefenseGame/actions/runs/46654886291).

| menu:phase | tap→frame ms | longest task | new Text | tex uploads | measureText |
|---|---:|---:|---:|---:|---:|
| trader:cold | 1786.3 | 348 | 165 | 660 | 624 |
| trader:warm | **1390.4** | 344 | 0 | **0** | **0** |
| blacksmith:cold | 1702.9 | 348 | 132 | 550 | 512 |
| blacksmith:warm | **1446** | 354 | 0 | **0** | **0** |
| endless:warm | 1834.1 | 348 | −162 | 593 | 411 |
| wavePlanner:warm | 2202.5 | 348 | −162 | 681 | 623 |

The shop reopen's residual row is closed: trader **98 → 0** texture uploads and
**98 → 0** `measureText` calls (**158 → 0** from before the label cache),
blacksmith **3 → 0**. A warm shop open now builds nothing, measures nothing and
re-renders no label — the keep-alive does what it was added for. Tap→frame did
not move (1381 → 1390 ms), as the profiles predict: that label work was a few
milliseconds inside a ~345 ms native rasterisation task.

The path there matters when reading the counters. At the intermediate commit
([run 46650757833](https://github.com/fred1878/DefenseGame/actions/runs/46650757833),
`a3f9d02b`) uploads were already 0 but `measureText` read 101: measuring to avoid
a re-render *is* the remaining work, so the fit memo above was the second half
of the fix. The audit's `measureText` column therefore no longer counts against
a warm reopen at all.

The same reading also shows the report's new label, "What the constant long task
is": ~349 ms of native canvas → texture work, 98 % of sampled time, printed
under the summary table from the profiles of that run.

What is left on this board is unchanged by all of the above: Haunted Well and
Plague Clinic still rebuild on every open (warm 1834 / 2202 ms against cold
1768 / 2094 ms, negative new-Text deltas), `--early` is still ~5.1 s / ~3.4 s,
and the ~345 ms task every open pays is rasterisation, so the next lever there
is fewer pixels drawn per open (Town still renders behind the panel), not less
JavaScript.

## Where the assets arrive (cold boot waterfall)

A fresh profile (no cache, no service worker; E2E `dist`, local HTTP/1.1, cpu
x4) recorded every request from navigation to the end of the Town prefetch plus
the `performance` marks, 2 runs. 337 network requests / 5.3 MB uncompressed
(the local server does not gzip; GitHub Pages serves ~1.8 MB to Town). Captured
before the atlas preload / WebP fog change below, so the fog row is now 35 KB.

| what | requests | KB | first start ms | last end ms |
|---|---:|---:|---:|---:|
| JS (phaser 1.0 MB, GameState 265 KB, gameMain 253 KB, Defense 244 KB) | 21 | 2,024 | 23 | 3,154 |
| town atlases (boot batch) | 12 | 725 | 789 | 1,623 |
| UI parts | 62 | 261 | 813 | 3,114 |
| data JSON | 20 | 279 | 860 | 3,134 |
| fonts | 5 | 112 | 855 | 4,160 |
| **spell bar icons** | **23** | **36** | **2,961** | **3,093** |
| talent icons | 1 | 120 | 4,148 | 4,154 |
| combat sprites | 170 | 1,100 | 4,368 | 9,080 |
| combat FX (+ spell FX) | 43 | 430 | 9,047 | 9,995 |
| SFX | 15 | 163 | 11,704 | 11,743 |

Marks: boot assets 780 → 2,278 ms, Town handoff 2,373 ms, prefetch
2,959 → 12,342 ms. Before the handoff the boot pulls **2.9 MB in 195
requests**; the prefetch then adds 2.4 MB.

The spell bar's 23 icons are already the prefetch's first batch: 36 KB, done at
2.96–3.09 s, **9.2 s before the prefetch settles** and 0.7 % of the boot. Moving
them ahead of the town atlases would delay Town's first paint for assets the
night cannot use sooner — a night start is gated on the whole prefetch
(`isNightReady`), and the report opens only after it. The cold-start bytes are
elsewhere: JS, the two town atlases, and the 1.1 MB of combat sprites the
prefetch pulls afterwards.

### What each cold-start candidate is worth

| candidate | before the handoff | when it arrives | first-paint effect |
|---|---:|---|---|
| combat sprite prefetch | 1,100 KB (170 requests) | 4.37–9.08 s, after the 2.37 s handoff | **none** — every sprite is requested once Town is already up, so cutting it moves night readiness, not first paint |
| JS | 1,666 KB in 14 files (Phaser 1.0 MB) | 38–640 ms; the 7 lazy chunks (Defense 244 KB, …) load in the prefetch at 3.3 s | **full**, but it is the engine and the entry/shared core (`GameState` 265 KB, `gameMain` 253 KB); the only inert chunk is the 24 KB E2E installer, which ships in E2E builds only |
| town atlases | 725 KB (12 requests) | 789–1,623 ms locally, but the boot's tail on a shaped link (started 5.55 s, ran 3.4 s) | **full** — the last thing `boot-assets` waits for |

That ranking is why the cut below is the atlas block: it is the only one of the
three that is both on the path to Town's first frame and reducible.

### The atlases were the boot's tail (5 Dec 2026)

Phaser requests a multiatlas image only after its JSON parses, and that request
lands behind every file the boot queued: on a shaped link the two atlas images
started at 5.55 s and ran 3.44 s / 2.82 s, so `boot-assets` ended at 9.35 s and
the handoff at 9.49 s. Two changes, no visible pixel change:

* the build preloads the three atlases and the three fog layers from the
  document head (`vite-plugin-town-atlas-preload.ts`), so the loader's own
  request hits the HTTP cache. No double download: the image bytes drop by
  exactly the fog saving below;
* the fog layers are WebP q90 (148 → 35 KB; mean abs error 0.7/255 against the
  PNG pixels, and the town draws them at a 2.4× upscale anyway).

`node scripts/perf/load-audit.mjs --scenario cold --profile fast3g --cpu 4
--runs 2`, 2 runs each; raw captures in
[`docs/perf-results/2026-12-05-boot-waterfall/`](./perf-results/2026-12-05-boot-waterfall/README.md):

| | before | preload only | preload + WebP fog |
|---|---:|---:|---:|
| navigation → Town handoff | 10,950 ms | 10,169 ms | **9,681 ms** (−11.6 %) |
| `boot-assets` | 6,127 ms | 3,263 ms | 2,559 ms |
| page bytes to handoff | 1,420 KB | 1,418 KB | 1,304 KB |
| `boot-start` | 3.23 s | 5.54 s | 5.74 s |

The preload moves no bytes and is worth 781 ms: it removes the queue tail. The
fog is the other 489 ms, as bytes. The trade is visible in the last row — the
preloads share the link with the app chunks, so the boot starts ~2.5 s later,
but it no longer waits on a 6 s asset batch. The audit server is HTTP/1.1 (six
connections); on GitHub Pages (HTTP/2) the queue tail is shorter to begin with,
so the preload is worth less there — the 113 KB of fog holds on any link.

### The Traitwright art left the boot batch (14 Dec 2026)

`assets/ui/traitwright/traitwright-workshop.jpg` (105 KB) was in the batch that
Town's first frame waits for, and only the Traitwright panel draws it. It now
queues after the prefetch settles (`ensureTownPanelArt`, called from
`TownScene.startTownPrefetch`). The panel paints the detail card without it and
repaints when the texture lands (`addtexture-<key>`), so an open before the file
arrives shows no workshop art for a moment. Boot loses one request and ~105 KB.
No milliseconds were measured: the agent container has no Playwright.

### A night start no longer waits on the effect sheets or the SFX (5 Dec 2026)

`isNightReady` used to wait for the whole prefetch: every effect sheet the
combat sprites batch queued and the SFX decode (the fluff gate was icons *and*
SFX). The gate is now the field art — player/enemy/ally sprites, enemy sheets,
obstacles, ground, wall band, decor, the flat strike and projectile frames, the
UI fonts — plus the HUD icons, the defense data and the Defense chunk. The five
effect-sheet groups (holy, ice, pvfx, melee, smoke; 31 files, 428 KB) moved to
`queueDefenseFxAssets`, and the 15 SFX clips (164 KB) to `ensureTownSfxLoaded`;
both queue after those batches, and the full prefetch (`isTownReachableReady`,
the DebugMenu launch) still waits for them. The E2E `assetsLoaded` flag covers
the effect textures, not the clips, so it is published with the sheets.

Town's loader stops with the scene, so a night taken mid-prefetch would leave
both half-loaded: `DefenseScene.create` calls `ensureNightExtras`, which
re-queues what is missing on the Defense loader. Files already in the texture or
audio cache are skipped, so the retry only fetches what the night lacks (a file
in flight on both loaders can still land twice — Phaser logs "Texture key
already in use" and keeps the same pixels). That stop is a hand-off, not a load
failure: the prefetch neither fails nor claims a ready Town for it, the night
publishes the E2E `assetsLoaded` flag once its own effect sheets land, and a
pending debug-menu launch is dropped rather than opening over the run — so
nothing is left waiting on Town's dead loader.

Measured on the Fast 3G profile (200,000 B/s, 150 ms RTT, gzip for text) with
the tap taken as soon as Town is up, so the prefetch is still in flight, CPU ×4,
cold cache, three runs per build: tap → Defense ready fell from **14,095 ms to
8,727 ms (median), ~5.4 s / 38% sooner**, with no overlap between the runs
(13,340–14,255 ms vs 8,656–9,051 ms). Tap → the Defense scene existing went from
1,758 to 1,541 ms. The gate opens having served 3.07 MB / 372 requests against
base's 3.50 MB / 402: it no longer waits for the ~428 KB effect batch. Those
bytes still land — kept 60 s past the gate, one split run had `defenseFxReady`
and `townSfxReady` both true 13,881 ms after the tap, ~3.9 s behind a ready at
9,971 ms, with the run then at base's 3.50 MB / 402 and no console errors.
[`docs/perf-results/2026-12-05-night-split/`](./perf-results/2026-12-05-night-split/README.md)
has the runs and the recipe; a plain replay of the deferred 46 files alone is
**3.04 s** (3,042 / 3,033 ms, 579 KB).

The trade: those bytes and the audio decode now land during the night's first
seconds. The flat strike/projectile frames stay in the gate, so the opening
melee and shots are unaffected; a deferred sheet used before it arrives (a spell
cast in the first ~3 s on a shaped link) simply does not draw.

Later, the Town loading overlay was found to never appear when only those two
deferred batches were left: `transitionToDefense` built the overlay, then
`ensureNightReady` resolved at once and tore it down in the same tick. The
night start now gates on `isNightLaunchReady` / `ensureNightLaunchReady` (the
night gate plus the deferred FX and SFX), so the overlay stays up and animates
until the whole night is ready. `ensureNightReady` itself is unchanged.

The deferred FX and SFX are optional in that gate: a failed sound or effect
file is left out and the night still starts, so the overlay always finishes and
no "Could not load defense" panel appears for it. A batch fails on its own files
only, so the error event on the shared Town loader does not fail the field art
or HUD icons that load beside it. The Town prefetch also treats those batches as
best-effort, so the same failure cannot open a second panel. `reportFatal` keeps
one panel per scene and replaces an older panel instead of stacking.

### A night start no longer hangs after the tab sleeps (14 Dec 2026)

A sleeping tab can lose its connections with no error: the request stays pending
and nothing reports it, so the gate sat on "Preparing defense…" with no way back.
Two clocks now catch it. Each data JSON request aborts after 15 s and is retried
(`DataStore.fetchJson`, `JSON_FETCH_STALL_MS`). An asset batch that lands no file
for 5 s after the page is visible again fails (`WAKE_STALL_GRACE_MS`), which drops
its memo so the gate's Retry button queues the files fresh. A stalled batch also
resets the scene loader (`runQueuedLoader`), because Phaser keeps the dead
request in its inflight set and ignores every later `start()`. Both paths end on
the "Could not load defense" panel instead of a dead screen, and Retry can
start the files again.

## Caveats

* CI and this box render WebGL with SwiftShader (CPU), which inflates GPU-side
  time (texture uploads, frame render); ms are comparable within a run, not to
  a phone. The counters are exact.
* The constant long task is mostly that rasteriser, not CPU work: x4 CPU adds
  ~110 ms to a ~280 ms floor on the same board (x1 vs x4, 5 Dec 2026). Read it
  as one software-rendered frame per open; see "What the profiles name".
* Trader stock is rolled with a random seed on first open, so trader counters
  wobble by a few objects run to run (242–249 Text); the 10 % / 10-object
  floor absorbs it. Pinning the shop seed in the E2E API would make it exact.
* The fixed save is early game (night 3). More unlocked enemies mean more
  roster rows, and a fuller stock / bag means more cards, so late-game saves
  are slower than these numbers.

## Headless build benchmark (no browser)

`npm run perf:menus:headless` (`src/ui/panels/menuBuild.perf.test.ts`, `PERF=1`)
builds every menu on the fake scene and ranks construction cost, so a change can
be judged on a box without Playwright: the Town panels (including the daylit
Market save menu) plus the night report's four boards. A report board is measured the way a player opens it — the Overview
is built, then the board's tab is tapped — so its row includes the report frame
and its own layer, not just the layer. It runs 2 warm-ups then 7
builds per menu and prints the median; `objects` / `texts` / `labels` /
`textures` / `icons` are deterministic counters (same build and save → same
numbers on any machine), so they are the regression signal rather than the
milliseconds. `labels` counts canvas Texts and BitmapTexts alike, so moving a
label onto the shared glyph atlas cannot look like a saving, and `textures`
counts the canvas textures a build baked (the label atlases: one per face, so a
panel that baked one per label shows up here).

The benchmark installs a stand-in 2D canvas, otherwise no atlas could bake in
node and every label would be a canvas Text: each glyph measures as a fixed
fraction of the font size, so the bake still runs for real (layout, texture,
font data, advances) while the numbers stay deterministic. That stand-in also
charges the bake to the shop rows' millisecond column; real shaping is
`perf:menus`' job.

| rank | menu | opens from | median | objects | texts | labels | tex | icons |
|---|---|---|---|---|---|---|---|---|
| 1 | bag | Gear header | 3.44 ms | 206 | 0 | 45 | 3 | 0 |
| 2 | wave planner (late game) | Plague Clinic | 3.38 ms | 308 | 87 | 87 | 0 | 0 |
| 3 | trader | Market Stall | 3.33 ms | 67 | 0 | 24 | 3 | 0 |
| 4 | talents | Talent header | 2.55 ms | 124 | 66 | 66 | 0 | 0 |
| 5 | blacksmith | Moon Brazier | 2.48 ms | 175 | 0 | 89 | 3 | 0 |
| 6 | endless (late game) | Haunted Well | 2.36 ms | 165 | 55 | 55 | 0 | 0 |
| 7 | wave planner | Plague Clinic | 2.29 ms | 164 | 47 | 47 | 0 | 0 |
| 8 | endless | Haunted Well | 1.53 ms | 93 | 31 | 31 | 0 | 0 |

**Night report boards (4 Dec 2026).** Spells builds the most labels of any
measured menu (249 objects / 176 labels; wave planner's late roster is
308 / 87) and Damage is next (237 / 153), ahead of the bag (206 / 45). Overview
(112 / 74) and Field (179 / 117) sit mid-pack. They are fully atlas-backed
(20–37 canvas Texts, 2 textures), so the remaining cost is layout and the atlas
bake, not per-label textures. Rows are `reportOverview`, `reportDamage`,
`reportSpells`, `reportField`, and they gate like every other menu.

The two "late game" rows build the same panels against a 16-rival roster
instead of 8. The open builds the rows that intersect the viewport (and one
stride of buffer), so a longer roster costs the window rather than one object
tree per enemy. On the current baseline that is wave planner 164 → 200 objects
and 39 → 47 labels, Endless 93 → 102 / 22 → 24. They are separate menu ids, so
the gate covers them too and a change that only scales with row count cannot
pass on the small save. Idle frames finish the rows below the window, including
collapsed tier rows, before the first chevron tap.

**Spell bar sheet (4 Dec 2026).** The spell-sort panel (`spellSort`, opened at
the Daylit Beacon) joined both halves of the check: the bench above builds it
from a full 8-slot bar, and `scripts/perf/menu-audit.mjs` opens and closes it
from the building like the other menus (its Done button is the close target,
and `--early` opens it before the Town prefetch settles too). On this fixture it
builds the whole sheet — parchment page and bar plate, 8 slot frames, the
selected slot's card, the school chips, 24 pool chips and the footer — with the
shipped art loaded (four parchment nine-slices, the five grain tiles and every
spell icon), so the row prices the menu the player sees: **3.8 ms** (246
objects, 80 labels, 12 grain bakes + one label atlas, 32 icons) on the
reference machine.

Its labels now draw from the same baked glyph atlas as the shops — one texture
instead of the 102 canvas `Text` objects it built before, and 12 % fewer game
objects. The 27 canvas Texts it still builds are the wrapped card copy and the
renamable page-name tab: a `BitmapText` cannot wrap, and the atlas charset is a
fixed ASCII set. Like the shops, the sheet is kept alive between opens: Done
suspends the modal and Town reuses the built sheet, so the next tap is a
refresh (see the reopen table below) and creates no objects at all. That warm
open is what the e2e audit's tap→frame number measures: the sheet used to be
the slowest menu it opens, because both opens rebuilt every label from canvas.

Shop and bag rows show `texts: 0` and three `textures`: every label there draws
from a baked atlas. Talent labels that fit the atlas charset draw from that same
atlas (one texture for the regular face and one for bold); wrapped copy and
glyphs outside the charset stay canvas.
Roster checks and chevrons are graphics. A roster open builds the rows that
intersect the viewport and finishes the rest one row per frame.

**Measured change (4 Dec 2026).** The shop cards became the six-row slip from
`mockups/shop-redesign.html`: name, `RARE · Helm`, two stat rows, a tag row and a
compare band, where the old card had a name, a price, one stat line, a corner `i`
and a selection ring. Every card that has a band or tags therefore builds two to
five more atlas labels and two to four more graphics, and the grid went from 12
cards a page to 8 (locked stock now shares the grid instead of a separate
section): blacksmith 117 → 175 objects and 49 → 89 labels, trader 70 → 67 / 26 →
24 (a shorter page costs more than the band adds), bag 206 objects unchanged. The
counters are deliberate, so the baseline was re-recorded with `MENU_BENCH_WRITE=1`;
the `talents` row also moved 123 → 124, which the committed baseline was already
one object behind on. The millisecond column above predates the change.

Compare or re-record against the committed baseline
(`scripts/data/menu-build-baseline.json`):

```bash
MENU_BENCH_BASELINE=scripts/data/menu-build-baseline.json npm run perf:menus:headless
MENU_BENCH_BASELINE=scripts/data/menu-build-baseline.json MENU_BENCH_WRITE=1 npm run perf:menus:headless
MENU_BENCH_BASELINE=scripts/data/menu-build-baseline.json MENU_BENCH_WRITE=lower npm run perf:menus:headless
MENU_BENCH_BASELINE=scripts/data/menu-build-baseline.json MENU_BENCH_GATE=1 npm run perf:menus:headless
```

The first prints Δ columns, the second rewrites the baseline, `MENU_BENCH_WRITE=lower`
re-records taking the lower value of every counter (so recording can only tighten
the ceiling and a temporary regression cannot become the new baseline), and the
fourth fails on more than 10 % growth in any counter. Each counter is the **max**
over the seven builds, so run-to-run jitter cannot turn the gate red; a menu with
no baseline row fails too, so a newly added menu is recorded once with
`MENU_BENCH_WRITE=1` — and a baseline row that was **not measured** fails as
well, so deleting the slow menu from the list is not a way to pass. The
comparison lives in `src/ui/panels/menuBuildGate.ts`, with its own tests
(`menuBuildGate.test.ts`) for the threshold boundary, missing and unmeasured
rows, and the lowering merge.

The e2e half covers the report too. `scripts/perf/menu-audit.mjs` boots a
deterministic night-end card, then times the report link and each board tab
through the real touch path. The night is seeded so the boards are not empty:
night 18, four structure kinds on the wall side of the field (one damaged, one
destroyed for the Field tab's meters and breach log), the first three instant
projectile spells cast one at a time (the Spells tab's table), one kill, some
damage, god mode and a forced win. The save is seeded and the page reloaded
before the night starts, because Town keeps the save it booted with and
overwrites the registry on `startNight`; the seeding itself is never timed.
A tab is timed from the tab tap, with `menuProbe`'s ready predicate taken from
the `nightReportBoard()` e2e API rather than a new tap target; the report is
opened unmeasured first. On a base build without the report, the link is absent,
and a base build with an older report has no Spells/Field tab, so those rows are
reported as "not in this build" instead of timing out. When the two builds have
different report boards, the report rows are printed but excluded from the A/B
gate: a branch that adds a board must not fail on its own new panels. Menu ids:
`nightReport`, `nightReportDamage`, `nightReportSpells`, `nightReportField`.

Measured on this VM (Chromium, SwiftShader software GL, CPU×4, DPR 1, 3 fresh
contexts, seeded night), the report's cold/warm medians are:

| screen | tap→frame cold | warm | new Text | new objects | texture uploads | measureText |
|---|---|---|---|---|---|---|
| report link → Overview | 1,176 ms | 686 ms | 20 | 77 | 77 | 315 |
| Damage tab | 850 ms | 955 ms | 9 | 61 | 36 | 75 |
| Spells tab | 1,004 ms | 934 ms | 16 | 68 | 61 | 119 |
| Field tab | 880 ms | 917 ms | 8 | 44 | 29 | 52 |

The deterministic columns are identical on every run (3/3 for each row), which
is what the gate compares; the millisecond columns on this box carried a lot of
noise (warm rows up to 1,096 ms, no cold/warm ordering). The page reload that
boots on the seeded save makes the report's cold open a genuinely cold page
here, which is why the times are higher than a run where Town menus had already
warmed the scene. Treat the absolute times as relative to this box.

Spells is the heavier seeded board (68 objects, 61 uploads, 119 measureText)
and Field the lighter one (44 / 29 / 52), but the gap is small: both are
dominated by the fixed report frame and its section plates, and their measured
content is three spell rows and four structure kinds respectively. "Damage from
buildings" reads `None.` in this night, because a turret's damage depends on how
long a live enemy stays in range; that part is left empty rather than making
the counters depend on battle timing.

CI runs the gate on every push as `npm run perf:menus:check` (the `verify` job,
right after the coverage ratchet). It never asserts milliseconds — only the
deterministic counters — and takes about a second. The numbers the gate cannot
see (Phaser text shaping, texture uploads, tap→frame) are the daily
`.github/workflows/menu-perf-trend.yml` run at DPR 3: trend only, no gate, with
the table in the job summary and the JSON kept 7 days. The table loads the painted stepper art
(`uipart_tr-step-less` / `-more`) the shipped build ships, because a menu without
it builds vector + glyph-text fallbacks instead.

**Measured change (1 Dec 2026).** Wave Planner built the −/+ glyph `Text`
fallbacks on every open even when the painted stepper art was present, then
just hid them: six texts per roster row. It now builds them only when the art is
missing, so on the same fixture it went from **95 to 47 texts** (−50 %, level
with Endless) and 212 → 164 objects, median build 1.43 → 1.25 ms, with the
rendered menu unchanged (nothing that was hidden before is drawn now). Endless's
object count moved 93 → 109 in the same run because the art fixture is now
loaded rather than because its code changed.

**Measured change (shop menus, 1 Dec 2026).** Two changes, both about not
building what the player is not looking at:

* The detail card builds its slots (10 stat lines × 4, 6 pills × 3, 8 compare
  rows × 4, divider, compare title and info paragraph — about 90 objects) on
  the first *item* it shows. An idle card now paints only its frame, title area
  and hint. The accepted cost: the idle card no longer prints the shop-info
  paragraph ("Stock changes after every night", upgrade status) until something
  is selected; the hint under the title is unchanged.
* Shop panels are kept alive between opens. Closing suspends the modal (release
  the input lease, restore the world occlusion, hide the root) instead of
  destroying it; Town keeps one `ShopPanel` per shop and reopens it with a
  refresh, so a second open costs a refresh rather than a rebuild. Scene
  teardown still destroys them.

Same fixture, before → after: trader **385 → 297 objects, 199 → 118 texts**
(−23 % / −41 %), blacksmith 386 → 298 / 202 → 121, and the bag
(InventoryPanel shares the detail card) 477 → 389 / 199 → 118. Covered by
`ShopPanel.test.ts` (idle card has no slots, reuse across close/reopen, no
reopen after destroy), `modalBackdrop.openModalPanel.test.ts`
(suspend/resume lease and occlusion) and a real-Phaser close→reopen in
`TownSceneFlows.scene.test.ts` that asserts the scene graph does not grow.

**Reopen vs a fresh open (measured 1 Dec 2026).** `perf:menus:headless` also
times closing and reopening the same panel (both shops, then the spell sheet)
against building a fresh one, so the keep-alive win is a number rather than an
inference from object counts:

| menu | fresh open | close | reopen | close + reopen | vs fresh |
|---|---:|---:|---:|---:|---:|
| trader | 2.26 ms | 0.01 ms | 0.12 ms | 0.13 ms | 6 % |
| blacksmith | 3.61 ms | 0.02 ms | 0.90 ms | 0.92 ms | 25 % |
| spellSort | 1.98 ms | 0.01 ms | 0.09 ms | 0.10 ms | 5 % |

JS only — the fake scene builds no canvases, so text shaping and GPU upload are
absent from both columns; what the table compares is *build + refresh* against
*resume + refresh*. The deterministic half is asserted, not timed: the case
fails unless `objectsPerReopen` is 0, so a reopen that quietly starts rebuilding
is caught instead of merely looking slow.

**Measured change (Endless + Wave Planner, 1 Dec 2026).** The two roster
menus now keep their panels alive the same way the shops do. Closing a panel
parks it (release the modal input, hide the root) and its dedicated setup scene
is *slept* rather than stopped, so Phaser keeps the scene graph — the roster
rows and their labels survive — and Town resumes underneath. Opening the
building again wakes that scene and calls `reopen()`, which repaints the kept
labels and re-clamps the list instead of rebuilding it. Starting a run still
stops the scene and destroys the panel, and leaving Town
(`dismissTownSetupScenes`) stops parked scenes too, so a night does not carry
one around.

The trap this exposed: the layout picker was built from the save at first open,
so a panel parked before the Yard existed would never show it.
`LayoutPicker.refresh()` now adds it on the first reopen where the Yard exists
and updates its label afterwards. Covered by `EndlessModePanel.test.ts` /
`WavePlannerPanel.test.ts` (close suspends, reopen refreshes, close then destroy
dismisses once) and a real-Phaser close → reopen of both buildings in
`TownSceneFlows.scene.test.ts`, which asserts the setup scene's object count is
unchanged and that the reopen does zero `updateText` / `measureText` work.

Nightly (`menu-perf-trend.yml`, cpu x4, dpr 3, 5 runs, with `--early`), median
per open, run `46654886291` (head `346acfd9`) → run `46669120652` (head
`da7af932`, this change):

| menu:phase | tap→frame | tex uploads | measureText |
|---|---|---|---|
| endless:early (first build) | 5061 → 5006 ms | 1065 → 1067 | 411 → 411 |
| endless:cold | 1768 → 1581 ms | 593 → **0** | 411 → **0** |
| endless:warm | 1834 → 1571 ms | 593 → **0** | 411 → **0** |
| wavePlanner:early (first build) | 3368 → 3368 ms | 681 → 681 | 623 → 623 |
| wavePlanner:cold | 2094 → 1572 ms | 681 → **0** | 623 → **0** |
| wavePlanner:warm | 2203 → 1580 ms | 681 → **0** | 623 → **0** |

The first build is unchanged; every later open now measures and uploads
nothing. Because the workflow opens the two roster menus early, their "cold"
row is already a keep-alive reopen — that is why it dropped too. The warm
open is 263 ms (Endless) and 623 ms (Wave Planner) faster, so unlike the shops
the roster panels had enough re-rasterising to move the wall clock, not only
the counters.

**Early roster opens (1 Dec 2026).** The audit's `--early` rows tap the Haunted
Well and Plague Clinic straight after Town boots, while its background prefetch
is still running. Those opens used to gate on `ensureTownReachableReady` — the
whole prefetch: every SFX decode, all spell, gear and talent icons, all combat
sprites and FX, the defense data and the Defense/DebugMenu chunks. The rosters
draw none of that. They use the Town boot art (UI parts and fonts) and the
enemy/wave catalogs, so they now wait only on `ensureRosterDataReady` (the
defense data JSON), and the prefetch warms the two setup-scene chunks instead.
A load that lands after the scene was dismissed no longer mounts a panel into
it (`showPanel` checks the scene is still alive).

What is left is not the prefetch's uploads: the panel is up ~1.3 s after the
tap and the first frame after it is one ordinary frame of the game — see "What
the worst frame is" below. The earlier reading that it "waits behind an
in-flight texture batch" did not survive the counter attribution.

Nightly (`menu-perf-trend.yml`, cpu x4, dpr 3, 5 runs, `--early`), median per
open, run `46654886291` (head `346acfd9`, before) → run `46692420197` (head
`0e6012e1`):

| menu:phase | tap→frame | tex uploads | measureText | prefetch done at tap |
|---|---|---|---|---|
| endless:early | 5006 → **2408 ms** | 1067 → 595 | 411 → 411 | no → no |
| wavePlanner:early | 3334 → **2028 ms** | 681 → 681 | 623 → 623 | no → no |
| endless:warm | 1834 → 1629 ms | 593 → 0 | 411 → 0 | yes → yes |
| endless:cold | 1581 → 1930 ms | 593 → 0 | 411 → 0 | yes → yes |

The uploads left in the early row are the panel's own labels (595 / 681). The
tap no longer waits for the prefetch, but it still starts before it; what the
early open saves is the queueing time, not the prefetch's frames. The one row
that got worse is `endless:cold`: it is the first open after the prefetch
settles, whose tail now starts a few seconds later because the early panels
paused Town's loader. It costs ~350 ms more, and the early open saves ~2.6 s.

**The hidden glyph texts, and the SFX batch (1 Dec 2026).** Two things the early
open paid for and nothing on screen used. The Endless roster built a `-`/`+`
`Text` fallback per row even when the painted stepper art draws the glyph, then
hid it: 16 Texts, 16 canvases and 16 texture uploads per open (Wave Planner
already built none). And the Town prefetch queued every SFX clip in the same
loader start as the Town icons, so the frames right after Town boots decoded
audio that Town never plays; the icons load first and the SFX batch is queued
when that one completes (`ensureTownReachableReady` still waits for both).

Nightly (`menu-perf-trend.yml`, cpu x4, dpr 3, 5 runs), run `46720412866` (head
`79c1de59`) → run `46741169810` (head `73337026`):

| menu:phase | new Text | new objects | tex uploads | measureText | tap→frame |
|---|---|---|---|---|---|
| endless:early | 135 → **69** | 167 → 101 | 595 → **397** | 411 → **279** | 4094 → 2048 ms |
| wavePlanner:early | 135 → 135 | 397 → 397 | 681 → 681 | 623 → 623 | 4026 → 1779 ms |

The counters are exact and the untouched rows do not move, so the 66 Texts, 66
objects, 198 uploads and 132 `measureText` calls are the roster's. The tap→frame
drop is not attributable to them: every row halved, including `trader:cold`
(3293 → 1940 ms) and the longest task (624 → 299 ms), so that runner was about
twice as fast, with or without this change.

**Freezing the Town behind the panel changes nothing (1 Dec 2026).** The Town is
already one thing to draw: `TownIsoWorld.bake` renders it into a single 540x1200
RenderTexture and the scene shows that texture, so "freezing" it swaps one
full-screen quad for another. Measured in the real-Phaser canvas harness
(540x1200) with the Endless panel open, the panel-open frame costs 1.34 ms with
the bake RenderTexture hidden and 1.37 ms with it shown. The only change that
removes the Town layer is not drawing it, and an opaque backdrop there changes
what the panel looks like: 13% of pixels differ, max channel delta 68.

**Keeping the prefetch running under the panel (1 Dec 2026).** A paused scene
emits no `UPDATE`, and Phaser's loader refills its download queue from that
event (`LoaderPlugin.start` binds `update` to `SceneEvents.UPDATE`). Pausing
Town for a roster panel therefore stopped the prefetch after the batch already
in flight: the rest of the queue burst into Town's frames right after the panel
closed, which is the extra ~350 ms on the next `endless:cold`.
`TownRosterSetupScene` now ticks the paused Town loader every frame
(`pumpPausedTownPrefetch`), so the prefetch runs at the same pace whether or
not a panel is open.

Nightly (`menu-perf-trend.yml`, cpu x4, dpr 3, 5 runs, `--early`), median per
open, run `46692420197` (head `0e6012e1`, before) → run `46709215614` (head
`4387b0d1`):

| menu:phase | tap→frame | worst frame | tex uploads |
|---|---|---|---|
| endless:early | 2408 → 2407 ms | 1317 → 1300 | 595 → 595 |
| wavePlanner:early | 2028 → 2004 ms | 1283 → 1300 | 681 → 681 |
| endless:cold | 1930 → **1652 ms** | 917 → 917 | 0 → 0 |
| wavePlanner:cold | 1618 → 1621 ms | 917 → 900 | 0 → 0 |

The cold regression is gone: `endless:cold` is back at the level it had before
the early panels opened ahead of the prefetch at all (1581 ms on `346acfd9`,
1930 ms after, 1652 ms now). The early rows do not move: the prefetch's own
texture batches still complete while the panel draws its first frame, so
ticking the loader spreads the queue out rather than taking that work off the
panel — only the stall-and-burst is gone. Read the cold row as back at
baseline, not as a precise −280 ms: two shop warm rows with identical
deterministic counters moved by ±330 ms between these same two runs, which is
this runner's noise band.

**What the worst frame is (1 Dec 2026).** The audit's `worstFrameMs` is the
widest gap between animation frames; the probe now records what that gap spent
and what it did not (`scripts/perf/menuProbe.js`): texture uploads classified
by source — an `<img>`/ImageBitmap is a prefetched asset, a canvas is a panel
label — plus `measureText` / `fillText`, GL draw calls, framebuffer allocations
and shader links, and where the gap sits relative to the panel reporting ready.

Measured `main` @ `79c1de59`, `menu-perf-trend.yml`, cpu x4, dpr 3, 5 runs,
[run 46720412866](https://github.com/fred1878/DefenseGame/actions/runs/46720412866),
medians per open:

| menu:phase | worst frame ms | starts at | image uploads | canvas uploads | measureText | draws | fb new | shaders | longest task |
|---|---|---|---|---|---|---|---|---|---|
| endless:early | 2167 | 1921 ms (ready) | 2 | 0 | 0 | 12 | 0 | 0 | 2142 |
| endless:cold | 1667 | 1248 ms (ready) | 0 | 0 | 0 | 12 | 0 | 0 | 1654 |
| wavePlanner:early | 2200 | 1811 ms (ready) | 0 | 0 | 0 | 14 | 0 | 0 | 2200 |
| wavePlanner:cold | 1667 | 1205 ms (ready) | 0 | 0 | 0 | 14 | 0 | 0 | 1644 |

The gap starts exactly when the panel reports ready and ends at the first frame
that draws it. Inside it: the panel build's work is absent (no canvas upload,
no `measureText`, no `fillText` — all 595 uploads / 411 measures / 135 `Text`
are captured in the ready snapshot, before the gap), no framebuffer is
allocated, no shader is linked, and the only uploads ever seen are 0–24
prefetch images (0–1.9 MP). What it holds is one long task (≈ the gap) that
issues the scene's 12 (endless) / 14 (wave planner) batched draw calls; the
whole early open's GL work is those 12 draws plus 3 framebuffers, 2 shader
links and 595 uploads, all of them before the gap. The V8 profile of an early
open (run `46715290582`) is 96 % native (`(program)` 88 % + `texImage2D` 8 %;
app JS single-digit ms).

So the ~1.3–2.2 s worst frame is **one rendered frame of the game** at
1620x3600 (540x1200 at DPR 3) under SwiftShader with CPU x4 — a raster-bound
frame, the same 12/14 draws cold or warm. It is not the prefetch's texture
uplooads, not the panel build and not data work. The early rows pay another
~0.4–0.5 s for that same draw list: for the Haunted Well the prefetch is still
loading images during it (`createObjectURL` appears in the early profile; 0–24
prefetch uploads, 0–1.9 MP, are the only work the counters see in the gap),
while the Plague Clinic's early open pays the same extra with the prefetch
already finished and nothing in these counters differing from its cold row — so
that remainder is not yet attributed. It is not uploads, text rasterisation,
data, framebuffers or shaders.

The consequence for the next fix: at DPR 3 this harness reports frame-bound
numbers, so cuts to labels/objects move the build task and the upload counters
but not this frame, and "early < 300 ms" is not reachable in this environment
whatever the panel does. Target the frame instead — what a roster frame draws
per pass (the list is clipped by a Phaser 4 mask filter, and the whole scene is
rendered each frame) — and measure that at DPR 1 or on a real GPU, where the
upload/build numbers are the honest signal.

**The hidden shop-card `i` badges (1 Dec 2026).** Every shop open built an
"expanded info" frame and `i` glyph for all 12 stock cards and the coming-soon
row, then hid them whenever the card showed nothing or a consumable: 24 objects
and 12 texts on the sold-out trader, 22 / 11 on the blacksmith. Both are now
built by the first card view that has `info` to show, and re-inserted at the
card's own z position (`Container.moveTo` after its `meta` text) so the detail
card that grows up over the grid still draws above them. That ordering trap
also existed in the tile badges from the earlier glyph cut — created lazily
during `refresh`, they landed above the detail card — and is fixed the same
way. Same fixture (`perf:menus:headless`, `perf:menus:check`):

| menu | objects | texts |
|---|---|---|
| trader | 221 → **197** | 80 → **68** |
| blacksmith | 248 → **226** | 94 → **83** |
| bag | 257 | 51 |

With the earlier tile/detail-card cut the audit-era rows have come down from
bag 389/118, trader 297/118 and blacksmith 298/121 to 257/51, 197/68 and
226/83; `objectsPerReopen` stays 0. The rendered menu is unchanged: a structural
probe compared every visible object of six shop/bag states (trader, blacksmith,
blacksmith selected, its info overlay open, bag, bag selected) in render order —
geometry, alpha, size, origin, texture, text and graphics draw ops — against the
build before any of these glyph cuts, and all six matched. Covered by
`gearPanelChrome.test.ts` (the badge is built only for an item with info, never
on a card without an info handler, and stays below objects created after the
card) and a tile case in `dgPanelKit.test.ts`; both ordering assertions fail if
the re-insertion is removed.

**What it does not see.** It times JS panel construction only: `fakeScene`
creates no canvases, so Phaser `Text` shaping, texture upload and render — most
of the tap→frame time above — are absent. Its text counts therefore run far
below the audit's "new Text objects" (Endless 47 vs 135), and its ranking is
object-heavy-first (bag, trader, blacksmith), not the audit's cold-open order
(Trader 557 ms, Wave Planner 305, Blacksmith 283, Endless 269), which is
dominated by text and upload work. Use it to compare two builds under the same
harness; use `npm run perf:menus` for anything a player would feel.

## Shop tap → repaint budget (5 Dec 2026)

Opening a menu is half of what a player feels; the other half is every tap on
the one already open. `menuBuild.perf.test.ts` now closes that gap for the two
shops with a second, structural budget: open a shop panel once, drive its tabs,
chips, sort, pages and cards through the panel's own e2e tap targets — the same
point-and-fire the panel tests and the golden e2e taps use — and then run the
same sequence again on the warm panel.

The first pass is the warm-up: the first visit to each tab is where the lazily
built parts (bands, tags, the detail card, the selection ring) are made. The
second pass is the budget, and it gates on counters only, like the reopen check:

| menu | taps | objects / tap | textures / tap | tap | fresh open | share |
|---|---|---|---|---|---|---|
| trader | 10 | 0 | 0 | 0.47 ms | 4.1 ms | 11% |
| blacksmith | 11 | 0 | 0 | 0.84 ms | 3.56 ms | 24% |

`objectsPerTap` and `texturesPerTap` must stay at **0**: a tap on a built shop
spends a redraw, not a build. A card that builds its band when it scrolls in, a
chip that bakes a new grain tile on every filter, or a tab that rebuilds a slip
each visit each show up here as a non-zero budget, on any machine, without a
millisecond being compared. The millisecond columns are for ranking only — the
same caveat as the build bench applies, since the fake scene draws no text.

The first pass is also why the trader row fires ten taps and the blacksmith
eleven: paging is only in the sequence when the day's stock has a second page.

# Rendering performance audit

Fresh audit on `perf/render-audit` (from `origin/main` 38c38da, then merged with bb9be30;
none of the files cited below changed in that merge). Measured 29 Nov 2026. **Nothing in
the game was changed**: this branch only adds measurement tooling and this report.

## Results after the fixes (`perf/fixes`, PR #404)

Measured 29 Nov 2026 with the same tool (`render-audit.mjs`, 180 frames, SwiftShader WebGL
and Canvas, 540×1200). Each build was measured one after another, with nothing else of
ours running. Other agents shared the 8-core box (load 7–40), so treat ms as ±30 %. Draw
calls, overdraw and shader links are exact. Builds: **main** = c1a9384, **#1** = 98f6d18,
**#2/3/6** = 2180e9b, **#4/5** = a1f5518, **#7** = 0baf040. Raw JSON is in
`/workspace/perf-parity/audit/r3-*` on the audit box.

**Visual parity:** every build was screenshotted with `scripts/perf/visual-parity.mjs`
(11 screens) against main. WebGL and Canvas at DPR 1, and WebGL at DPR 2 and 2.625:
**all pixel-identical**, including the HP bars. This was rechecked after merging main
(#405–#409, taller top bar).

| # | Fix | Before → after (WebGL p50 unless noted) |
|---|-----|------------------------------------------|
| 1 | Talents panel repaints only when its art loads (it used to repaint on every Text texture) | step **14.6 → 3.4 ms** (update 10.7 → 0); Canvas 8.4 → 0.8 ms; final build 2.0 ms, 4× throttle **50.2 → 5.4 ms** |
| 2/3/6 | Graphics and Shapes go to the quad batch as degenerate quads (same vertices, white texel × tint); unchanged Graphics replay last frame's triangles | draws: gear **90 → 7**, blacksmith 74 → 9, wave planner **112 → 13**, endless 65 → 11, spell sort 72 → 7, save 24 → 4, defense idle 27 → 5, campaign night 33.6 → 6, combat-40 **118 → 24**, busy night **173 → 32–46**, night won 42 → 6. Tri↔quad handler switches on a busy night: **≈147 → 1** per frame. Render: wave planner 6.6 → 3.1 ms (throttled 23.5 → 6–13), endless 2.6 → 1.5 ms (throttled 9.1 → 4–6) |
| 4 | Gear, shop and talent panels skip the town under their opaque backdrop (cameraFilter, restored on close; the dim stays) | overdraw: gear **4.58 → 3.25×**, blacksmith 4.67 → 3.34×, talents 4.23 → 2.90×; Canvas 3.70 → 2.40×, 3.92 → 2.62×, 3.39 → 2.09×. SwiftShader sync wait didn't change measurably (gear 27 → 29 ms, within noise) |
| 5 | Batch shader variants are linked during loading, one per frame | shader links during play: main 1 per combat-40 run (worst frame **91.8 ms**). After: **0 in all 13 scenes**, in normal and throttled runs. Worst combat-40 frame 16.3 ms |
| 7 | Combat bands fill only a 4 px rim under their opaque frames (frame art is opaque past its outer 2 source px); the border stays | defense overdraw **−0.26×** (idle 2.42 → 2.16×, campaign 2.45 → 2.19×, night won 3.90 → 3.64×, combat-40 2.81 → 2.55×). The two batch breaks were already gone with #2 |

Not changed: combat CPU step time is dominated by update (AI, A*) and stays within noise
(combat-40 3.8 vs 4.6 ms, busy 5.4 vs 6.6 ms, with load swings between runs). Texture
binds rise slightly (busy 219 → 234), because each multi-texture draw binds more units.

**Phaser bug found and fixed on the way (latent on main):** the quad fragment shader picks a
texture unit with `outTexDatum == float(i)` on an interpolated varying. On SwiftShader that
compare misses for units > 0, so big batches with many textures drop pixels. This was
reproduced on main with a 26-texture test. `src/core/render/multiTextureSelect.ts` rounds
to the nearest unit instead. Correct pixels don't change.

**Left as is:** dropping the vector border and rect under the HUD frames entirely (#7's
first idea) changes 3,114 px, because the frame rims are partly transparent, so only the
hidden interior was cut. Baking rounded rects into textures (#2's first idea) would
resample them and change pixels. The replay cache and quad batching were used instead.
The wave planner's remaining 3 ms is vertex submission for its many rounded rects.
**#8** (BitmapText nameplates, PR #410) changes how the text looks. It was **merged on
Peter's sign-off for the look** (29 Nov 2026). Enemy name and HP labels now use a glyph
atlas baked at runtime (`src/ui/hud/plateBitmapFont.ts`) instead of one Text texture each.
On a busy night with 40 enemies, 17,685 px differ in WebGL and 31,549 px in Canvas (out of
648,000): the outline and shadow are slightly lighter, and spacing and placement match.
Measured against main 1522e00, WebGL p50, two alternating runs each:

| Scene | Texture binds | Draws | Step / render ms |
|---|---|---|---|
| combat-40 | 173–174 → 91–93 | 17–18 → 17–23 | 3.9–4.2 / 2.1–2.2 → 4.9–5.5 / 2.5–2.8 |
| busy night | 235 → 113 | 44–46 → 37–41 | 6.0–6.6 / 3.0–3.1 → 6.9–7.4 / 3.4 |

So binds halve, but there is no frame-time gain on SwiftShader. Times are within noise or
slightly worse, because each glyph is its own quad. It was taken for the look, not for speed.

## TL;DR — fix order (original audit)

| # | Finding | Measured now (WebGL, p50) | What-if / estimate after fix | Risk |
|---|---------|---------------------------|------------------------------|------|
| 1 | Talents panel rebuilds itself **every frame** (texture-add feedback loop) | step **16 ms** (update 11.9 + render 3.8); **53 ms** at 4× CPU throttle; Canvas 8.5 ms / 31 ms | ≈1 ms (same class as the gear panel): **−15 ms/frame**, −50 ms throttled | Very low — one-line filter |
| 2 | Rounded-rect `Graphics` re-tessellated every frame (wave planner, endless, all vector touch buttons) | wave planner render **6.7 ms** (28.5 ms throttled); endless 2.5 ms (12.2 ms throttled) | hiding them: wave planner **0.8 ms** (2.8 ms throttled), endless 0.9 ms (3.1 ms throttled) | Low — bake to texture, same rasterizer |
| 3 | Enemy nameplate HP bar is a `Graphics` between two `Text`s → 2 batch breaks per enemy | busy night **184 draws**, step 5.6 ms (21.4 ms throttled); combat-40 116 draws | bars hidden: **59 draws**, step 4.5 ms (16.8 ms throttled); combat-40 40 draws, 3.4 ms | Low — quad-based bar |
| 4 | Town + dim rect drawn under opaque full-screen panels (gear, blacksmith, talents) | gear overdraw 4.53×, SwiftShader wait 26.1 ms; blacksmith 4.62×, 24.9 ms | world hidden: gear **2.25×, 17.9 ms**, render 1.2→0.7 ms; blacksmith 2.34×, 18.5 ms | Low — invisible pixels only |
| 5 | Lazy batch-shader variants compile mid-combat (hitch) | 1 program link per night in the recording window, worst frame **56–98 ms** (busy) / 25 ms (campaign) | prewarm at load: no link during play | Low |
| 6 | Framed touch buttons keep a vector `Graphics` fill under the nine-slice | gear panel 190 pipeline switches → 100 draws; render 5.3 ms throttled | ~25 draws; part of #2’s gain on Town panels | Low (bake) / needs sign-off (delete) |
| 7 | Combat HUD bands painted three times (rect + border Graphics + nine-slice) | 0.28 screen of duplicated fill per frame, 2 extra batch breaks | −0.28× overdraw, −2 draws | Low (bake) |
| 8 | 120 nameplate `Text` textures on a busy night | 223 texture binds vs 184 draws | BitmapText: binds ≈ draws/2 | **Visual sign-off** (font rendering) |

Recommended order: **1 → 2/6 (one shared fix) → 3 → 4 → 5 → 7 → 8**. 1–3 are pure CPU wins
that show up on any device; 4 and 7 are fill-rate wins that matter on low-end GPUs; 5 removes
a one-off stutter; 8 is optional and needs an art check.

Things that are already fine (measured, no action): Town idle/pan (0.6 ms, 14 draws), HUD text
(≤1.5 `setText` per frame, all de-duplicated), spell-bar cooldown overlays (cached per frame),
Graphics clears (≤4/frame on a busy night), object churn (≤0.5 creates/frame — damage numbers
and FX are pooled), the roster list mask filter (removing it changed nothing measurable).

## Method

Tooling (all E2E-build only, nothing ships):

* `scripts/perf/render-audit.mjs` — Playwright driver. Builds nothing itself; serves `dist/`
  (or `--dist`) with `vite preview` and runs scenarios in headless Chromium (SwiftShader
  WebGL). Options: `--mode webgl|canvas|both`, `--frames` (180), `--warmup`, `--only`,
  `--sync`, `--throttle N`, `--profile`, `--inject file.js`, `--no-baseline`, `--port`.
* `scripts/perf/renderProbe.js` — page init script. Wraps WebGL (draws, texture binds,
  program switches, framebuffer binds, uploads, links) and Canvas2D calls; Phaser
  `Text.updateText`/`setText`, `Graphics.clear` and path commands, factory adds/destroys,
  TextureManager `addtexture`. Per-frame timing from game events: **update** = prestep →
  poststep, **render** = prerender → postrender (CPU only; WebGL calls are queued).
  `census()` walks every scene the renderer draws (visible, LOADING..PAUSED): object counts,
  overdraw estimate, top covering objects, Graphics command-buffer sizes, and **pipeline
  switches** (quad ↔ shape changes in render order, which end a WebGL batch).
* `scripts/perf/whatif/*.js` — page-side experiments injected after setup (hide a layer,
  drop a filter) to **price a fix before writing it**. Never used for baseline numbers.
* `src/e2e/installE2E.ts` exposes `window.__DEFENSEGAME_GAME__` in E2E builds.

Separating game CPU from software-GPU wait: SwiftShader rasterises on the CPU, so a normal
headless run can look slow for reasons a phone GPU would not share. Three passes:

1. **CPU** (default): update + render CPU time; the raster cost stays asynchronous.
2. **`--sync`**: a 1-pixel `readPixels` after each frame forces the raster to finish, so
   *gpu* = software fill time. A raw-WebGL baseline (0/1/4 full-screen quads) runs first:
   2.3 / 4.5 / 9.3 ms in the reported run, i.e. ≈1.75 ms per full-screen layer. This number
   tracks **overdraw**, not game code. (It drifts with box load: an earlier baseline read
   4.6 / 12.3 / 24.1 ms, so compare only within one run.)
3. **`--throttle 4`**: CDP CPU throttling ≈ a mid/low phone CPU.

Profiles: `--profile` records a CDP CPU profile while recording; for readable names use an
unminified build (`VITE_E2E=true VITE_BASE=/ npx vite build --mode profile --minify false
--outDir dist-profile`; the Phaser chunk-size assert may error on a 5.7 MB chunk but the app is written).

Scenarios: town-idle, town-drag-pan, gear, talents, blacksmith shop, save menu, endless
panel, wave planner, spell sort, debug menu, defense-idle, campaign night, combat-40 (40
grunts), busy-spells (60 enemies, spells cast every 250 ms, ranged taps, refills),
night-won. Busy nights are held open by `keepNightAlive` (wall and hero HP topped up each
`preupdate`, spawn plan kept open). Note: the E2E `setGodMode` flag is written but never
read by combat (`src/e2e/installE2EApi.ts:95-97`), so earlier busy runs ended in the
"you fell" modal — those numbers were discarded.

Raw results: `docs/perf-results/2026-11-29/` (cpu, sync, throttle4, what-ifs, profile,
shader links). Reproduce: `npm run build:e2e && node scripts/perf/render-audit.mjs --mode both`.

## Baseline table (p50 ms; draws/binds per frame)

| Scenario | WebGL step (upd/rnd) | draws | tex binds | objs | overdraw | SW-GPU wait | WebGL 4× | Canvas | Canvas 4× |
|---|---|---|---|---|---|---|---|---|---|
| town-idle | 0.6 (0/0.5) | 14 | 9 | 187 | 2.28× | 12.6 | 2.2 | 0.2 | 0.7 |
| gear panel | 1.2 (0/1.2) | 100 | 70 | 632 | 4.53× | 26.1 | 5.4 | 0.8 | 3.1 |
| **talents** | **16.3 (11.9/3.8)** | 63 | **247** | 333 | 4.18× | 33.2 | **53.1** | **8.5** | **31.0** |
| blacksmith | 1.4 (0/1.3) | 84 | 125 | 583 | 4.62× | 24.9 | 4.8 | 0.8 | 2.9 |
| save menu | 1.0 | 34 | 25 | 225 | 3.8× | 16.1 | 7.0* | 0.4 | 1.3 |
| endless panel | 2.6 (0/2.5) | 75 | 55 | 105+Town | ≈4.3× | 31.7 | 12.3 | 0.6 | 2.3 |
| **wave planner** | **6.8 (0/6.7)** | 122 | 77 | 162+Town | ≈4.0× | 30.3 | **28.6** | 0.8 | 3.0 |
| spell sort | 1.0 | 82 | 74 | 307 | 3.83× | 18.1 | 3.4 | 0.6 | 2.0 |
| debug menu | 1.1 | 36 | 57 | 93 | 3.54× | 22.2 | 3.2 | 0.5 | 1.6 |
| defense-idle | 1.4 (0.2/1.2) | 27 | 43 | 379 | 2.42× | 17.5 | 5.9 | 0.9 | 3.6 |
| campaign night | 1.5 (0.2/1.3) | 34 | 53 | 399 | 2.44× | 21.7 | 5.7 | 1.1 | 4.0 |
| **combat-40** | 4.7 (1.6/2.7) | **116** | 165 | 605 | 3.19× | 42.5 | 15.9 | 2.7 | 11.4 |
| **busy-spells** | 5.6 (1.9/3.3) | **184** | **223** | 708 | 3.08× | 34.3 | **21.4** | 3.4 | 15.0 |
| night won | 1.6 | 42 | 61 | 429 | 3.9× | 43.2 | 6.3 | 1.1 | 4.1 |

\* single noisy throttled sample (render-only scene, 34 draws). Endless/wave-planner overdraw is
from the corrected census (the paused Town scene underneath still renders; the first pass
only counted running scenes and read 1.99× / 1.7×).

Reading it: CPU cost is small everywhere **except talents (#1), the roster panels (#2) and busy
nights (#3)**. Canvas is cheaper on CPU than WebGL in every scene (no tessellation, no batching
— and nine-slice frames are skipped on Canvas by design, `src/ui/layout/uiFrame.ts:14-20`), so the
Canvas fallback is not a performance concern; the talents loop hurts it just as much. The
SwiftShader wait is driven by overdraw (town-idle 2.28× → 12.6 ms; 4.5× panels → 25–33 ms) and
would be far smaller on a real GPU, but the ratios carry over to fill-rate-limited phones.

Post-merge check (rebuilt on bb9be30, WebGL): town-idle 0.2 ms / **4 draws** (the new Town HUD
layout batches better), talents **14.4 ms** (update 10.6), wave planner 6.2 ms render, busy-spells
6.1 ms / 184 draws — findings 1–3 unchanged (`docs/perf-results/2026-11-29/postmerge-webgl.json`).

## Findings

### 1. Talents panel: per-frame rebuild via a texture-add feedback loop

* `src/ui/panels/TalentPanel.ts:336` subscribes to the TextureManager `addtexture` event;
  `:155` maps every event to `scheduleRefresh()` (`:381-388`, `delayedCall(0)`), and
  `refresh()` (`:1273`) redraws the chrome (`drawChrome`, `:460`) and **rebuilds every
  layer** — bar, nav, board/pacts, sheet — creating new `Text` objects.
* In this Phaser 4 build every `Text` registers a keyed canvas texture
  (`TextureManager.addCanvas(uuid, canvas)`, emits `addtexture`), so each rebuild fires ~65
  `addtexture` events → schedules the next rebuild → forever while the panel is open.
* Measured per frame: 65 texture adds (all `<uuid>` Text keys), **119 objects created and
  destroyed**, 83 Text re-rasters (`fillText`/`measureText`), 214 texture uploads (63k px),
  442 Graphics commands, 247 texture binds. Profile (unminified, per frame): `texImage2D`
  2.2 ms, `CanvasPool.remove` scan 1.9 ms, Graphics tessellation 1.4 ms, `ctx.save` 1.4 ms,
  GC 0.5 ms, `syncFont`/`updateText`/`measureText` 1.2 ms.
* The listener exists to repaint once the talent icon strip (`talent_icons_48`, queued by
  `queueTalentIcons` in `src/ui/talentPanel/talentIcons.ts`) or UI frame parts (`uipart_*`)
  finish loading.

**Fix:** only react to the keys the panel waits for, e.g.
`(key) => { if (key.startsWith("talent_icons_") || key.startsWith("uipart_")) this.scheduleRefresh(); }`,
and optionally unsubscribe once all needed keys exist. No visual change (the panel paints the
same state; it just stops repainting it 60×/s). **Gain:** ≈15 ms/frame WebGL desktop, ≈50 ms
at 4× throttle, ≈7.5 ms / 30 ms on Canvas; removes 214 uploads and 238 object create/destroys
per frame (GC pressure). Add a unit test that opening the panel and adding an unrelated
texture does not call `refresh`.

### 2. Rounded-rect `Graphics` are re-tessellated every frame

* `createUiRoundedRect` / `paintUiRoundedRect` (`src/ui/layout/uiRoundedRect.ts:29-58`) draw
  each button as a `Graphics` with `fillRoundedRect` + `strokeRoundedRect` (117 commands).
  Phaser’s WebGL Graphics renderer rebuilds the path and triangulates it (earcut) **every
  frame**, and every Graphics ends the quad batch on both sides.
* Wave planner: 6 per roster row (`src/ui/wavePlanner/WavePlannerPanelBuild.ts:223-245`), 74
  Graphics / 8,658 commands per frame. Endless: `src/ui/endlessMode/EndlessModePanelBuild.ts:253,261,350`
  plus roster rows, 27 Graphics / 3,159 commands. Same helper backs every unframed touch
  button (`src/ui/touch/touchButtonFactories.ts:53-64`).
* Profile, wave planner: `GraphicsWebGLRenderer` 3.6 ms + batch/run/earcut ≈1.9 ms of the
  6.7 ms render. Canvas pays 0.7 ms for the same scene.
* What-if (all panel Graphics hidden): wave planner render **6.7 → 0.8 ms**, draws 122 → 46;
  throttled **28.5 → 2.8 ms**. Endless 2.5 → 0.9 ms, throttled 12.2 → 3.1 ms.

**Fix:** bake each distinct `(w, h, radius, fill, stroke)` once into a texture
(`graphics.generateTexture(key, w + stroke, h + stroke)` — rendered by the same WebGL
renderer, so pixels match) and return an `Image` that keeps the `__uiRounded` metadata;
`paintUiRoundedRect` swaps to the baked key for the new colours (cache by key). Images batch
with text and frames. Alternative with zero new textures: Phaser 4 `Rectangle.setRounded()`
(shapes cache their triangulation) — verify the corner AA matches first. **Gain:** ≈5 ms/frame
on the wave planner (≈25 ms throttled), ≈1.6 ms on endless (≈9 ms throttled), plus a share of
#6 on every Town panel.

### 3. Busy nights: two batch breaks per enemy from the nameplate bar

* `src/ui/hud/enemyNameplate.ts:54-66` builds each plate as `Container[nameText, barGfx, hpText]`;
  the HP bar is `Graphics` (`:86-96`). Render order Text → Graphics → Text switches pipeline
  twice per enemy: busy-spells has **146 pipeline switches, 120 of them from plates**, which
  is most of its 184 draws (combat-40: 104 switches, 80 from plates). Bar redraws themselves
  are already skipped when HP is unchanged (≤4 Graphics clears per frame).
* What-if (bars hidden): combat-40 draws **116 → 40**, step 4.7 → 3.4 ms; busy-spells draws
  **184 → 59**, step 5.6 → 4.5 ms, throttled **21.4 → 16.8 ms** (render 13.5 → 10.0).

**Fix:** draw the bar with quads — three `Image`s of a 1×1 white texture (Phaser’s `__WHITE`)
with `setTint`/`setDisplaySize` for frame, fill and highlight (or a 3-frame bar atlas +
`setCrop`) — so the whole plate batches with its text and the next enemy. Same pixels (solid
axis-aligned rects). **Gain:** ≈−125 draws and ≈1–1.5 ms/frame at 60 enemies (≈4.5 ms
throttled); on real mobile GPUs draw count matters more than in SwiftShader.

### 4. Overdraw under opaque full-screen panels

* `openModalPanel` (`src/input/modalBackdrop.ts:58-77`) always draws the full-screen dim and
  leaves the Town world rendering beneath. Gear and blacksmith use `createOverlayRoot`
  (`src/ui/gearPanel/gearPanelChrome.ts:33-45`): dim **alpha 1** plus a full-screen opaque
  gradient. Talents (`src/ui/panels/TalentPanel.ts:180-184`, dim 0.97) also paints an opaque
  full-screen gradient in `drawChrome` (`:460-465`). In all three, the town (≈2.3 layers) and the
  dim rect are completely hidden but still filled every frame.
* What-if (Town world + dim hidden while the panel is open): gear overdraw **4.53× → 2.25×**,
  SwiftShader wait **26.1 → 17.9 ms**, CPU render 1.2 → 0.7 ms; blacksmith 4.62× → 2.34×,
  24.9 → 18.5 ms.

**Fix:** add `occludesWorld: true` to `ModalPanelOptions`; when set, hide the scene’s world
(the Town map RenderTexture, building plates, HUD — or simply the world camera) on open and
restore on close, and skip the dim rect. Use it for gear, shop and talents only (their
backdrop is opaque, so no visible change). Keep the 0.72 dim for translucent panels.
**Gain:** ≈2.3 full-screen layers per frame (≈8 ms SwiftShader; real fill-rate on low-end GPUs).

### 5. Shader compile hitch on first use of a texture count

* Phaser 4 builds a batch shader per texture count (`STANDARD__…_10TexCount…`,
  `…_13TexCount…`) **lazily**. On the busy night the first batch that needs 13 textures links a
  new program mid-combat; the campaign night links the 10-texture variant at frame ~96.
  Worst frame in those runs: **56–98 ms** (busy), 25 ms (campaign); the profile shows 83 ms
  of `getProgramParameter` (parallel-compile polling) inside one recording.

**Fix:** prewarm during loading — draw one batch per texture count 1…`maxTextures` into an
off-screen RenderTexture (a tiny helper in the boot/loading scene), so every variant is linked
before play. **Gain:** removes a one-off 25–100 ms stutter at the first big fight of each
session (worse on phones, where shader compiles are slower).

### 6. Framed touch buttons keep a vector fill under the frame

* `frameTouchButton` (`src/ui/layout/uiFrame.ts:101-117`) inserts the nine-slice *above* the
  button’s vector fill (`createUiRoundedRect`, finding #2), so every framed button is
  Graphics → NineSlice → Text. Gear panel: 190 pipeline switches → 100 draws; blacksmith
  112 → 84 draws.
* The frame centres are opaque but their corners are transparent (`da-frame-ornate`, `da-btn`,
  `da-slot`, `da-plate`), so the vector fill shows through a few corner pixels.

**Fix:** comes for free with #2 (baked fill = an `Image`, batches with the frame). Deleting the
fill when a frame exists is cheaper still but changes the corner pixels → needs sign-off.
**Gain:** gear ≈100 → ≈25 draws; CPU render ≈−0.5 ms (≈−3 ms throttled).

### 7. Combat HUD bands painted three times

* `src/ui/hud/combatHudChrome.ts:31-80`: a 0.96-alpha rectangle, a Graphics border and an
  opaque nine-slice frame cover the same top (540×122) and bottom (540×211) bands: 0.28 of the
  screen filled twice more than needed, plus two pipeline switches.

**Fix:** when the frames exist (WebGL), hide the rectangles and border; keep them for Canvas
(where frames are skipped). The ornate frame’s transparent corners would show the world
instead of the band fill → check those 4 corners, or bake rect+frame once into one texture.
**Gain:** −0.28× overdraw and −2 draws every combat frame (small, but it is every frame).

### 8. Nameplate text textures (merged in #410 after visual sign-off)

* Each enemy has two `Text` objects (`enemyNameplate.ts:54-61`), each its own texture: 120
  textures on a busy night, so binds (223) exceed draws even after #3, and the multi-texture
  batch keeps hitting `maxTextures`.

**Fix:** `BitmapText` from one atlas for names and HP digits. Changes glyph rendering → art
sign-off. **Gain:** binds roughly halved; fewer shader variants (#5).

## Not rendering, but seen in the busy profile

* A* re-plans: `relaxNeighbors` + `findPath` (`src/pathfinding/astar.ts:124,223`, called from
  `replanEnemyPath`, `src/ai/brainShared.ts:288`) ≈0.85 ms/frame at 60 enemies with constant
  spawns. Gameplay code — out of scope here; worth a separate look (stagger or cache re-plans).

## Notes for whoever implements

* Each fix has a matching what-if in `scripts/perf/whatif/`; rerun the audit before and after
  (`--only <scenario>`, plus `--sync` for #4/#7 and `--throttle 4`).
* None of the fixes should change gameplay; #6-delete, #7-corners and #8 change pixels and
  need a visual check (screenshots in `docs/MANUAL_UI_CAPTURE.md` flow).

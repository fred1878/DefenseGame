# Load-time audit

> **Note (Nov 2026):** the installable PWA and service worker have been removed. Figures and commands below that mention the worker, precache globs, or `assert-pwa-precache.mjs` are historical. The `e2e/visual-screens.spec.ts` screenshot baselines mentioned below have also been removed; UI review now uses the manual captures in [TESTING.md](./TESTING.md).

Measure-only audit of **cold start**, the **first-visit service worker** and the
**boot main thread**, plus the Town → Defense handoff. 30 Nov 2026, from
`main` @ 53e052df. The audit itself changed no game code: it added measurement
tooling (`scripts/perf/load-audit.mjs`), the raw results in
`docs/perf-results/2026-11-30-load/`, and this report. The
fixes were then applied on the same branch and re-measured — see
[Fixes applied](#fixes-applied). The re-measurement was done on this branch's
`dist/` with the same harness, and `e2e/visual-screens.spec.ts` has since passed
against its committed baselines on the repacked build in CI.

The rendering audit ([PERF_AUDIT.md](./PERF_AUDIT.md)) already covers steady-state
frame cost. This one is about the seconds before the first Town frame.

## TL;DR

A cold start downloads **3.6 MB before Town is interactive** and 4.4 MB before
everything reachable from Town is prefetched. Two images are 60 % of that:
`town-iso-dim.png` (1.5 MB) and `town-iso-lit.png` (0.7 MB).

| Fix | Lever | Measured |
|---|---|---|
| 1. Re-encode the two town atlases to WebP (q90) | bytes | **−1.65 MB** of the boot; Town ready 18.3 → **10.1 s** on Fast 3G, 65.0 → **31.6 s** on Slow 3G, 5.5 → **4.1 s** on 4G. Pixels: 0.11 % of the 540×1200 screen with a visible delta |
| 2. Get `ensureFreshBuild()` off the critical path | latency | 1 RTT before the app chunk on every load: **0.35 s** Fast 3G, **1.44 s** Slow 3G (on the repeat visit the overlap turned out to buy no wall clock — that load is CPU-bound) |
| 3. Stop precaching 5.5 MB during the first visit | bytes/CPU | SW registration costs **+5 % / +0.9 s** (4× CPU) and **+7.6 % / +1.3 s** (1× CPU) to Town on Fast 3G, and pulls ~240 KB of extra requests |
| 4. Ship Pixelify Sans as woff2, `font-display: swap` | bytes | 78 KB TTF in the Town boot; woff2 is typically ~40 % of that |
| 5. Fewer/smaller textures at boot | CPU | `_processTexture` is **0.9 s** of a 5.5 s boot at 4× CPU for **98 images** — it scales with image pixels, not download bytes. 33 % of the town atlas area was transparent padding; repacking removes **1.08 Mpix** of upload (**4.21 → 3.13 Mpix**): `_processTexture` **1.61 → 1.40 s** and boot long tasks **−187 ms** (10/10 paired CI runs, p = 0.002) |

## Fixes applied

All five levers are now in the tree, and the numbers below were re-run with the
same harness, build and profiles (medians of 2–3 runs; raw JSON in
`docs/perf-results/2026-11-30-load/after/`).

| Link, 4× CPU | Before | After | Δ |
|---|---:|---:|---:|
| 4G | 5.49 s | **4.91 s** | −11 % |
| Fast 3G | 18.27 s | **10.35 s** | −43 % |
| Slow 3G | 65.00 s | **30.83 s** | −53 % |
| Fast 3G, 1× CPU, SW on | 18.58 s | **8.47 s** | −54 % |
| Fast 3G, 1× CPU, SW off | 17.27 s | **8.48 s** | −51 % |
| Payload to Town (Fast 3G) | 3.57 MB / 148 req | **1.81 MB / 147 req** | −49 % |

Payload to Town after the fixes, Fast 3G, 4× CPU:

| Kind | Before | After |
|---|---:|---:|
| images | 2,530 KB | **836 KB** |
| JS (gzip) | 902 KB | 876 KB |
| fonts | 102 KB | **44 KB** |
| JSON (gzip) | 34 KB | 33 KB |
| **total** | **3.57 MB** | **1.81 MB** |

1. **WebP atlases (q90) + repack.** `scripts/build/pack-town-atlas.py`
   (`npm run build:atlas-pack`) repacks the two sheets tighter *and* encodes them
   as WebP q90 (2,131 → 436 KB); `scripts/build-town-iso-assets.py` writes those
   two as WebP q90 from now on and keeps the ground atlas as PNG (it gets
   *bigger* compressed). Frames and hit areas are untouched: only the rects and
   the image name in each JSON change. `webp`
   is in the precache globs and `assert-pwa-precache.mjs` now fails without the
   WebP atlases, so offline play still ships them (286 entries / 3,814 KiB).
2. **Version check off the critical path.** `bootstrap.ts` starts
   `ensureFreshBuild()` beside `import("./gameMain")` instead of awaiting it
   first. A stale build still reloads — while the loading splash is up. The
   `defensegame:ensure-fresh-build*` marks are unchanged, so the measure still
   reports; it is just no longer in front of the app chunk.
3. **Service worker after the Town prefetch.** `registerServiceWorkerOnce()`
   (guarded once per page load) is called from the `.finally()` of
   `startTownPrefetch` in `TownScene`. On a first visit the install no longer
   competes with the boot: the A/B is now **8.35 s / 8.48 s** (SW on / off, 1× CPU
   Fast 3G) with identical 1,684 KB, and the SW cache held 2–3 entries at the
   repeat visit, i.e. the install starts after the prefetch settles.
4. **Font.** Pixelify Sans TTF (79,160 B) → woff2 (22,932 B, same glyph set, no
   subsetting) with `font-display: swap` on both faces in `index.html`.
5. **Atlas padding repacked.** The boot uploads every atlas pixel
   (`_processTexture`), and the generator's shelf packer left a tall shelf around
   the tallest building: 51 % of `town-iso-lit` and 75 % of `town-iso-dim` was
   occupied, i.e. **1.38 of 4.21 Mpix was empty sheet**. `scripts/build/pack-town-atlas.py`
   (`npm run build:atlas-pack`) walks the frames the JSON describes, repacks them
   with a skyline packer and rewrites the rects — no source art needed, pixels
   copied and byte-verified per frame, only the encoding is re-done.

   | Atlas | Before | After | Frames |
   |---|---:|---:|---:|
   | town-iso-dim | 2042×1230 (2.51 Mpix) | 2045×1004 (2.05) | 76 (92 % dense) |
   | town-iso-lit | 2002×700 (1.40 Mpix) | 709×1103 (0.78) | 19 (91 % dense) |
   | town-iso-ground | 1020×288 | untouched | 114 (81 % dense, no gain) |
   | **total** | **4.21 Mpix** | **3.13 Mpix (−26 %)** | |

   That is ~4.3 MB less RGBA to decode and upload per boot. The download is a wash
   (436 KB against 428 KB for the old layout) because the padding was transparent
   and already compressed to nothing — this one is paid for in main-thread and
   VRAM, not bytes.

   The lit atlas needed a second pass. Its height is pinned by one 569 px tower, so
   the first repack — which kept the sheet 2048 px wide — still left a half-empty
   band (61 % dense). The packer now sweeps the sheet width and packs each one with
   MaxRects (best-short-side-fit) as well as the skyline packer, keeping the
   smallest area: the lit sheet trades width for height (709×1103) and reaches
   91 % density for **−33 % area**, and the dim sheet is squeezed from 87 % to
   92 % for another −6 %. Frames are still copied, never resampled or rotated;
   only the rects and the image size change.

   **Measured on a GitHub runner** (`Perf boot A/B`, 10 interleaved pairs, 4G, 4×
   CPU): the same shipped frames in the pre-repack geometry against these sheets,
   both WebP q90, so only the layout differs. Every run is CPU-profiled and the
   variants alternate run by run, so drift hits both equally; the sign test is
   exact and paired.

   | Run | Metric | Old layout | Repacked | Δ | Pairs | p |
   |---|---|---:|---:|---:|---:|---:|
   | 46378486427 | `_processTexture` | 1,608 ms | **1,403 ms** | −206 ms (−12.8 %) | 10/0 | 0.002 |
   | 46378486427 | boot long tasks | 3,070 ms | **2,889 ms** | −187 ms (−5.9 %) | 10/0 | 0.002 |
   | 46378486427 | Town handoff | 4,598 ms | 4,439 ms | −159 ms (−3.5 %) | 8/2 | 0.11 |
   | 46380432376 | `_processTexture` | 1,113 ms | **975 ms** | −144 ms (−12.4 %) | 10/0 | 0.002 |
   | 46380432376 | boot long tasks | 2,031 ms | **1,914 ms** | −140 ms (−5.8 %) | 8/2 | 0.11 |
   | 46380432376 | Town handoff | 3,606 ms | **3,486 ms** | −100 ms (−3.3 %) | 9/1 | 0.02 |
   | both | images served | 780 KB | 788 KB | +8 KB (+1 %) | | |

   The pixels do come off the main thread, and two runs on different runners land
   on the same place: `_processTexture` drops **12–13 %** (10/10 pairs each time,
   p = 0.002) and the boot's long-task total ~6 %. The Town handoff moves 3.3–3.5 %
   in the same direction and is significant in one of the two runs. Absolute levels
   differ between runners (1.1 s vs 1.6 s of texture work), so read the
   percentages. The runner's own spread is a few milliseconds (p25–p75 of
   1,400–1,406 ms), which is why the effect is visible at all with 10 pairs. The
   narrower lit sheet compresses slightly worse, so the boot downloads 8 KB
   (+0.4 %) more. Raw summary: `docs/perf-results/2026-11-30-load/after-boot-ab/`;
   the workflow keeps every run's profile inside its JSON artifact, and uploads the parity
   PNGs only when the parity check fails.

   **Rendering is unchanged.** Two independent checks, both in the same workflow:
   the committed `e2e/visual-screens.spec.ts` baselines pass on the repacked build,
   and — with both builds' sheets encoded losslessly, so both decode to the same
   frame bytes — the old rects and the new rects render to within one code value:
   **112 of 648,000 px (0.017 %) differ, every one by exactly 1/255**, spread over
   the whole map. That is WebGL sampling rounding across a different texture size,
   not a misplaced frame. The same comparison on the shipped q90 sheets differs in
   78,571 px by at most 16/255 and 0.14 mean per channel, because WebP is not
   translation-invariant — which is why the parity check uses lossless sheets, and
   why it tolerates a per-channel delta of 2 and fails above that.

**Boot main thread — what is left.** The remaining cost is real sprite pixels:
2.59 Mpix of art inside those sheets, plus 55 textures for the 40 UI parts and 15
structure images (0.29 Mpix, so it is per-texture overhead, not bytes). Cutting it
further needs the art packs (the atlases' sources are not in the repo, so the
sheets cannot be regenerated) or merging those 55 small textures into one sheet —
which means aliasing Phaser texture keys, and is not worth doing blind. The parts
have since been merged as *downloads* only (41 files → one sheet) and measured on
the live link: the requests and bytes fall, the time does not move. See
[Merging the UI parts into one sheet](#merging-the-ui-parts-into-one-sheet-14-dec-2026).

**What the fixes cost.** WebP decoding is not free: `_processTexture` rose from
0.90 s to 1.65 s at 4× CPU (≈+0.19 s at 1×). A controlled check — the new dist
re-encoded back to the same pixels as PNG (2.87 MB of atlas) — profiles at 1.05 s
of `_processTexture` and **6.62 s** to Town on 4G, so the decode costs ~0.6 s at
4× CPU and the bytes are worth ~1.7 s on 4G and ~8 s on Fast 3G. Boot long tasks
at 4× CPU went 2.41 → 2.99 s while the boot got 1.7 s shorter. The warm repeat
visit, where the link is not the constraint, is the one place the decode shows:
1.25–1.28 → 1.34–1.44 s (SW off). The version-check change is invisible there for
the same reason — that visit makes 2 requests and is CPU-bound, so overlapping the
check saves no wall clock.

**Deliberately not changed.** The 20 JSON files / 25 requests (33 KB gzip) stay
split: the bytes are irrelevant and merging them would rewrite every tuning file
and its loader for a cost this audit measures as negligible next to the images.

## Method

* `scripts/perf/load-audit.mjs` — Playwright driver. It serves a built `dist/`
  through a static server that **shapes bandwidth for the whole origin** (shared
  token bucket + RTT per request), so the service worker's precache install is
  shaped too. CDP Network emulation only covers the page's own requests and would
  have hidden that. Text is gzipped the way GitHub Pages serves it.
* Scenarios: `cold` (navigation → `defensegame:town-handoff`, with/without service
  worker, repeat visit), `boot` (same, plus a CDP CPU profile of the whole boot),
  `night` (Town → Defense first frame in an E2E build, with phase marks).
* Link profiles: **4G** 10 Mbps / 60 ms, **Fast 3G** 1.6 Mbps / 150 ms,
  **Slow 3G** 400 kbps / 400 ms. CPU via `Emulation.setCPUThrottlingRate` 4× unless
  noted. Chromium headless (SwiftShader), 540×1200, DPR 1.
* `handoff` = the `defensegame:town-handoff` mark in `BootScene`, i.e. the moment
  the game hands control to Town. `boot-assets` / `boot-data` / `ensure-fresh-build`
  / `gamemain-import` are   the existing `bootPerf` measures.
* Raw JSON: `docs/perf-results/2026-11-30-load/`. Reproduce: `npm run build`, then
  `node scripts/perf/load-audit.mjs --scenario cold --profile fast3g`.

Caveats. The harness is HTTP/1.1 (Chromium caps 6 connections per host); GitHub
Pages is HTTP/2, so per-request latency here is pessimistic — but all variants
share it, so the before/after deltas hold. One 8-core box, other work alongside;
compare numbers within this report only. The server models gzip + `max-age=600`,
which is what Pages sends.

## Baseline: what a cold start costs

Production build, service worker off, 4× CPU, medians of 2–3 runs.

| Link | Town ready | boot-assets | boot-data | fresh check | gameMain import | served to Town |
|---|---:|---:|---:|---:|---:|---:|
| 4G | **5.49 s** | 3.02 s | 0.65 s | 0.07 s | 0.62 s | 3.58 MB / 149 req |
| Fast 3G | **18.27 s** | 13.95 s | 2.00 s | 0.35 s | 2.17 s | 3.57 MB / 148 req |
| Slow 3G | **65.00 s** | 53.31 s | 7.14 s | 1.44 s | 8.20 s | 3.40 MB / 122 req |

Payload at the Town handoff (Fast 3G):

| Kind | Requests | Transfer |
|---|---:|---:|
| images | 98 | 2,530 KB |
| JS (gzip) | 21 | 902 KB |
| fonts | 2 | 102 KB |
| JSON (gzip) | 25 | 34 KB |
| **total** | **148** | **3.57 MB** |

The prefetch that starts with Town adds ~0.85 MB (defense sprites, FX, SFX), so
the full "everything reachable from Town" set is **4.4 MB**. Both are dominated
by images; the ten JSON tuning files are 34 KB compressed, so they are not a
payload problem.

Reading the columns: on Fast 3G and Slow 3G the boot is **bandwidth-bound** —
65 s of Slow 3G is 3.4 MB at 50 KB/s. The `boot-data` number is not parse cost; it
is 10 small fetches queueing behind the JS and images on the same link. On 4G the
split is ~3 s network and ~2.4 s of main-thread long tasks (4× CPU).

## Deep dive 1 — the payload: two atlases are 60 % of it

Largest transfers before Town (Fast 3G, start = ms from navigation):

| KB | start | duration | file |
|---:|---:|---:|---|
| **1,467** | 5,166 | 11,417 | `assets/town/iso/town-iso-dim.png` (2042×1230 atlas) |
| **666** | 5,166 | 7,273 | `assets/town/iso/town-iso-lit.png` (2002×700 atlas) |
| 259 | 414 | 2,252 | `assets/phaser-*.js` (gzip) |
| 78 | 3,120 | 1,462 | `fonts/pixelify-sans/PixelifySans-Variable.ttf` |
| 76 | 779 | 1,172 | `assets/gameMain-*.js` |
| 67 / 58 / 25 | 3,104 | ~1.3 s | `town-iso-fog-1/2/3.png` |
| 32 | 5,166 | 1,128 | `town-iso-ground.png` |

The two buildings atlases are **2,132 KB of 2,530 KB of boot images (84 %)** and
**60 % of everything downloaded before Town**. They are only requested at t≈5.2 s,
after their atlas JSONs and the earlier loader queue, and then hold the link for
the last 11.4 s of the Fast 3G boot.

**What-if: WebP q90** (measured with a throwaway converter over a *copy* of
`dist/` that repointed their atlas JSON; it is now the shipped
`npm run build:atlas-pack`):

| | PNG | WebP q90 | Δ |
|---|---:|---:|---:|
| town-iso-dim | 1,466 KB | 319 KB | −78 % |
| town-iso-lit | 665 KB | 157 KB | −76 % |
| **boot total to Town** | 3.57 MB | **1.84 MB** | −48 % |

| Link (4× CPU) | PNG build | WebP build | Δ |
|---|---:|---:|---:|
| 4G | 5.49 s | **4.06 s** | −26 % |
| Fast 3G | 18.27 s | **10.09 s** | −45 % |
| Slow 3G | 65.00 s | **31.62 s** | −51 % |

Visual parity: Town screenshots of both builds (same save, fresh profile) differ
in 89,869 of 648,000 px at all, but only **699 px (0.11 %) by more than 24/1020**
of summed RGBA, mean delta 0.62, max 70 — i.e. sub-visible encoder noise on the
tinted scenery, not a structural change. Screens:
`docs/perf-results/2026-11-30-load/screens/town-png.png` vs `town-webp90.png`.

Notes before shipping this: these atlases are pixel art that is **tinted at
runtime** (`scripts/build-town-iso-assets.py` grades them), so check edges on a
phone (the screenshot e2e spec this originally pointed at has been removed). **Lossless WebP** is the conservative
variant: 1,058 KB for dim + 524 KB for lit = **−550 KB (−26 %)** with no pixel
change. Phaser's `multiatlas` needs the atlas JSON's `textures[].image` to point at
the new file, which is all the what-if tool changes. Small atlases are not worth
converting — `town-iso-ground.png` gets *bigger* at q90 (32 → 45 KB).

## Deep dive 2 — first visit vs the service worker

The build precaches **286 entries / 5,523 KiB** on install (`npm run build` output),
i.e. the whole game, while the page is loading its own copy. A/B on the same link,
`navigator.serviceWorker.register` stubbed out for the "off" runs:

| Fast 3G | SW off | SW on | Δ |
|---|---:|---:|---:|
| Town ready, 4× CPU | 18.92 s | 19.84 s | +0.92 s (+4.9 %) |
| boot-assets, 4× CPU | 14.02 s | 14.66 s | +0.64 s |
| Town ready, 1× CPU | **17.27 s** | **18.58 s** | +1.31 s (+7.6 %) |
| boot-assets, 1× CPU | 13.62 s | 14.47 s | +0.85 s |
| Requests to Town | 137 | 185 | +48 |
| Bytes to Town | 3.40 MB | 3.65 MB | +240 KB |
| Repeat visit (warm) | **1.28 s** | **1.25 s** | ≈0 |

So on a first visit the worker is not free: it competes for the same link and adds
~5 % (throttled CPU) to ~8 % (real CPU) to the time-to-Town, plus ~48 duplicate
requests. On 4G (1 run each) it was 5.48 → 5.81 s.

The repeat visit is the interesting half: with the SW active and the cache warm,
Town still takes **1.25 s at 1× CPU** and 3.44 s at 4× CPU — *the same* as the
plain HTTP-cache path. After the first load the bottleneck is no longer the
network, it is module evaluation + Phaser init + texture upload, so working on
cache strategy buys nothing there; only CPU work and fewer/smaller textures do.

`registerServiceWorker()` also calls `registration.update()` immediately after
registering (`src/pwa/registerServiceWorker.ts`), which is another network round
trip fired during the busiest part of the boot.

## Deep dive 3 — the main thread while booting

CDP CPU profile of the whole boot, 4G, 4× CPU, 5.49 s to handoff (self time):

| ms | frame |
|---:|---|
| 1,936 | `(program)` (V8 internals / un-attributed) |
| 1,139 | `(idle)` (waiting on the shaped link) |
| **900** | **`_processTexture`** (`phaser-*.js`, texture creation/upload) |
| 137 | `n` (texture source handling) |
| 116 | anonymous (phaser module init) |
| 86 | `_completeProgram` (batch shader link) |
| 54 | `createObjectURL` |
| 27 | GC |
| 23 | `createAudioContext` |

Long tasks at 4× CPU: **2.41 s** total during a 5.49 s boot; at 1× CPU the whole
boot's long-task total was 0.92 s (Fast 3G run). Texture processing is the single
largest real CPU cost and it scales with **image pixels and count** (98 images
before Town), not with download bytes: WebP shrinks the transfer but every atlas
still becomes the same texture upload, so expect only the decode side of that
0.9 s to move. If boot CPU matters, the lever is fewer/smaller sheets (trim atlas
padding, split the scenery atlas per growth stage) or a staged upload — not
compression.

Everything else on the boot path is small by comparison: `gamemain-import`
0.62 s at 4× CPU (≈0.15 s at 1×) for the 232 KB + 189 KB app chunks, Phaser game
construction ~70 ms, `_completeProgram` is the existing shader prewarm doing its job.

**Town → Defense handoff is not a bottleneck** (the number that motivated this
deep dive): with the Town prefetch finished, tapping start-night reaches the
Defense first frame in **371 ms wall / 267 ms page time at 4× CPU (≈90 ms at 1×)**,
with no long tasks in the window; the top profile entries are `texImage2D` 45 ms
and GC 35 ms. The prefetch does the expensive part while the player is in Town,
which is why the handoff is cheap.

## Other things found (not deep-dived)

* **`ensureFreshBuild()` is on the critical path.** `bootstrap.ts` awaits
  `version.json?cb=…` with `cache: "no-store"` *before* importing the app chunk, so
  every load pays one network RTT first: 68–125 ms on 4G, **347–430 ms on Fast 3G,
  1.44 s on Slow 3G**. On the warm repeat visit (1.25 s Fast 3G) that is ~28 % of
  the wait. Nothing requires the check to finish before the game chunk is fetched;
  it only needs to win before `gameMain` renders.
* **Pixelify Sans TTF is 78 KB** in the Town boot (Departure Mono digits 22 KB),
  102 KB of fonts total, and `index.html` uses `font-display: block` for both. A
  woff2 subset and `swap` cut both the bytes and the invisible-text window.
* **20 JSON files / 25 requests** for 34 KB gzipped. Bytes are irrelevant; the
  requests are not free on 400 ms RTT, and the ten town files gate the handoff
  (`boot-data`).
* **Phaser is fetched once.** The `import("phaser")` in `bootstrap.ts` and the one
  in `gameMain.ts` share the module (and the chunk is `modulepreload`ed by
  `vite-plugin-phaser-preload.ts`); measured one 259 KB request. No double load.

## Measured and fine

* Town → Defense handoff (above).
* JSON payload and normalization: 34 KB gzipped for all tuning data; `boot-data`
  time is queueing, not parse or `normalize*` CPU.
* Phaser vendor chunk: 265 KB gzip, one request, preloaded; the 5 % regression
  guard in `assert-phaser-chunk-size.mjs` holds.
* Repeat visits: the HTTP cache already covers everything the SW does (1.25–1.28 s
  either way).

## The live Pages link (14 Dec 2026)

The harness can now measure a deployed build instead of `dist/`:

```bash
node scripts/perf/load-audit.mjs --scenario cold --origin https://fred1878.github.io/DefenseGame/
```

`--origin <url>` starts no static server and applies no link shaping (shaping
lives in the server, so a remote origin is measured on its real network). The
byte and request tables come from the page's Resource Timing instead of the
server's log, and every result gains a `requestOverhead` block: the wait before
the first byte, the total request time, and the one-time connect + TLS cost.
`night` still needs an E2E build and stays local.

**What one request costs on the live link.** Live build `622a0913` (14 Dec 2026,
18:18 UTC), 540×1200, HTTP cache disabled, no CPU throttle, Chrome 158 on
macOS. 126 requests and 1,938 KB before the Town handoff:

| | First load (new connection) | Later runs (warm connection) |
|---|---:|---:|
| requests before Town | 126 | 126 |
| transfer before Town | 1,938 KB | 1,938 KB |
| first byte, median | **65 ms** | **13–16 ms** |
| first byte, p90 | 137 ms | 27–32 ms |
| request total, median | 72 ms | 29 ms |
| Town handoff (page time) | 874 ms | 726–771 ms |

The one-time setup is small: DNS was already cached, TCP took 16 ms and TLS
6 ms for the document. `curl` from the pod over a fresh connection agrees:
TCP 8–10 ms, TLS 22 ms, first byte 32–36 ms. The wait is the origin (Pages CDN)
answering, not this client's network.

The waits overlap. Summed they are 1.9–2.0 s over 126 requests on a warm
connection (9.7 s on the first load), but HTTP/2 carries them at once, so the
boot pays roughly one wait per wave, not the sum.

**How this compares with the shaper.** The Fast 3G profile charges 150 ms of RTT
per request (`rttMs`) plus `bytes / 200,000` — that is 2–10× the 13–65 ms the
live link actually costs per request. So the simulated figures in this report
are the pessimistic case for a slow phone, not a prediction of the live link;
do not add them together. Different build, CPU throttle and bandwidth also mean
the two handoff numbers above and in the tables are not comparable: 126 requests
here count the page's own entries (`start <= handoff`), the 5 Dec waterfall
counted the server's log on an older build.

Those numbers were read from the same Resource Timing fields `--origin` reads,
in a Chrome 158 tab on the live site. The harness itself needs Playwright's
Chromium, which the agent container does not have, so the script runs on a
runner: dispatch **Perf live origin**
(`.github/workflows/perf-live-origin.yml`), which takes the origin URL, the run
count and the CPU throttle (1 keeps the network alone), needs no build, and
prints the copy below into the job summary.

### The same waits from the script on a runner

Run `49374576828` (same build `622a0913`, headless Chromium on an Azure runner,
CPU 1×), three cold runs, each followed by one warm repeat visit:

| | run 1 (cold connection) | runs 2–3 (reused connection) | Read by hand |
|---|---:|---:|---:|
| first byte, median | 74.6 ms | 13.2 / 15.6 ms | 65 ms / 13–16 ms |
| first byte, p90 | 172.8 ms | 23.4 / 33.0 ms | 137 ms / 27–32 ms |
| TCP connect (once) | 37.9 ms | 15.9 / 19.8 ms | 16 ms |
| TLS (once) | 29.1 ms | 9.2 / 9.6 ms | 6 ms |
| requests before Town | 148 | 126 | 126 |
| transfer before Town | 2,151 KB | 1,939 KB | 1,938 KB |
| Town handoff | 3,694 ms | 1,171 / 1,420 ms | 726–874 ms |
| warm repeat visit | 1,142 ms | 1,147 / 1,261 ms | 1,467 ms |

The script reaches the live site, reads the same 126 requests and
1.9 MB to Town, and reports the same waits — **13–16 ms per request on a reused
HTTP/2 connection, 65–75 ms when the connection and the edge cache are cold**,
with 9–29 ms of TLS paid once. Run 1 is the slow case and, as expected, the one
with a new connection and 22 more requests.

The spread is real, so read a range: a second run of the same job
(`49375204253`) measured 6.1 and 6.7 ms warm and 64.1 ms cold. Across both runs
and the hand measurement, the per-request wait is **6–16 ms warm and 64–75 ms
cold**, and the one-time setup is 8–38 ms of TCP plus 6–29 ms of TLS.

The Town handoff is longer on the runner than in the hand run (1.2–1.4 s against
0.73–0.87 s) for the same build and the same payload: headless Chromium draws
with software WebGL, and that cost is on the main thread. The link is not the
difference — the per-request waits above are within a few ms of each other.

### Merging the UI parts into one sheet (14 Dec 2026)

The 41 small PNGs in `public/assets/ui/itch` were 33 % of the requests before
Town on the live link. They are now one lossless WebP sheet: 41 files and
27.1 KB become 1 file and 5.8 KB (`npm run build:ui-atlas`, the packer
`scripts/build/pack-ui-parts.py`). `sliceUiPartAtlas` cuts the parts back out at
boot, so every caller keeps its `uipart_<name>` texture key and no draw code
changed. The packer compares each part with its PNG after encoding and fails if
a visible pixel changed; the source PNGs stay in the tree as its input and are
no longer requested.

Same job (3 cold runs plus a warm repeat visit, `--origin`, CPU 1), run once on
the build before the change and twice after it:

| | 41 PNGs, build `622a0913` | one sheet, build `040f3a1f` |
|---|---:|---:|
| requests before Town | 147 / 148 / 148 | 107–108 (one run 86, cache) |
| image requests | 97 | 56–57 |
| transfer before Town | 2,201–2,202 KB | 2,179–2,181 KB |
| image bytes | 1,350.5–1,351.8 KB | 1,327.8–1,329.2 KB |
| first byte, median (warm / cold) | 12.9–13.4 ms / 109.1 ms | 7.0–11.9 ms / 76.7–83.0 ms |
| Town handoff | 947.5 / 1,063.6 / 1,542.3 ms | 914.6–1,582.9 ms (median 1,038) |
| warm repeat visit | 826 / 843 / 908 ms | 781–1,252 ms (median 993) |

**What it saves is exact, and small.** Every run drops 40 image requests and
~22 KB. Nothing else changes: JS, JSON and font requests are identical in both
builds. Run `49401079579` also shows 86 requests and 1,964 KB on one run, because
that run found the JS and fonts in the warm HTTP cache — the same spread the
earlier runs above show, not a second cut.

**The boot time does not move.** The handoff ranges overlap (948–1,542 ms before,
915–1,583 ms after) and so do the medians. The warm repeat visit settles it: it
makes no network request at all, yet it moved from 826–908 ms to 781–1,252 ms
between the two jobs of the *same* build, so the job-to-job spread is larger than
anything 40 requests can buy. The per-request wait is unchanged. Boot assets, the
step that now also cuts the 41 parts out, measured 398 ms before and 351 / 457 ms
in the two after jobs — inside the same spread.

The interleaved A/B below puts a number and a test on that: 40 fewer requests
are worth tens of ms when a request costs 12 ms, not hundreds.

Why the requests do not show up as time: HTTP/2 carried the 41 tiny images
alongside the JS chunks and the town atlases, so the boot was never waiting on a
wave of its own for them. The merge is worth keeping for the payload (22 KB and
40 requests, and 26 % of the image requests), not for the clock. Word the result
that way: **the UI-part sheet shortens the request list, not the live boot.**

On the live page one request for `ui-parts.webp` replaced 41 for parts, and every
frame still draws: Town with its plates, header bar and menu buttons,
`docs/perf-results/2026-12-14-ui-parts-atlas/live-town.png`, Chrome 158 against
build `040f3a1f`.

### The interleaved A/B (14 Dec 2026)

The two live jobs above cannot show a difference of 60 ms: one build differs
from itself by more than that between jobs. So the same change ran again as a
paired test. `Perf UI parts A/B`
(`.github/workflows/perf-ui-parts-ab.yml`) builds the parent commit
(`4a36bce9`, 41 PNG parts) and the sheet commit (`040f3a1f`) side by side, then
runs them pair by pair and swaps the order inside each pair (A, B, then B, A), so
drift hits both variants equally. `scripts/perf/compare-boot-ab.mjs` prints the
median paired difference and an exact sign test: with 10 pairs, 10/0 is
p = 0.002 and 7/3 is p = 0.34.

Both dispatches used CPU 1× and 10 pairs. The link is shaped on the runner, not
the live one, so the profile is the input that matters: `pages` charges the
live link's measured 12 ms per request at 3.5 MB/s, `4g` charges 60 ms per
request.

| median | `pages` (live-like) | `4g` (slow phone) |
|---|---:|---:|
| handoff, 41 PNGs | 1,868 ms | 2,696 ms |
| handoff, one sheet | 1,864 ms | 2,451 ms |
| paired Δ (better / worse) | −58 ms (7/3, p 0.34) | −242 ms (10/0, p 0.002) |
| boot-assets, PNGs → sheet | 587 → 504 ms (10/0) | 768 → 558 ms (10/0) |
| requests | 187.5 → 146.5 (−40, 10/0) | 188 → 143 (−42, 10/0) |
| image requests | 129 → 89 (−40, 10/0) | 131 → 85 (−40, 10/0) |
| image KB | 1,415 → 1,393 (−21) | 1,489 → 1,313 (−22) |
| `_processTexture` | 320 → 318 ms (6/4) | 311 → 317 ms (3/7) |

**The request and byte cuts are exact; the clock depends on the link.** Every
pair loses 40 image requests in both profiles, and the image bytes fall by the
22 KB the sheet saves. `boot-assets`, the step that loads the parts, falls in
every pair. The total handoff moves only when a request costs 60 ms: at the live
link's 12 ms the paired difference is −58 ms with 7 of 10 pairs better, which is
no effect. So the live jobs above and this paired test say the same thing: at
6–16 ms per request, 40 fewer requests buy tens of ms, and the run-to-run spread
is larger.

`_processTexture` does not move because the build still uploads 41 textures: the
sheet is cut back into 41 canvas textures at boot, so only the downloads merged.

Runs: `49420858809` (`pages`), `49420858746` (`4g`), both 10 pairs.

## Reproduce

```bash
npm run setup
VITE_BASE=/ npm run build:app                      # production dist (SW + gzip-shaped server)
node scripts/perf/load-audit.mjs --scenario cold --profile fast3g --runs 3 --sw both
node scripts/perf/load-audit.mjs --scenario boot --profile 4g --cpu 4 --cpuprofile 1
node scripts/perf/load-audit.mjs --scenario night --dist dist-e2e --cpu 4 --runs 3
node scripts/perf/load-audit.mjs --scenario cold --origin https://fred1878.github.io/DefenseGame/ --runs 3

# paired A/B of the UI-part sheet: dispatch "Perf UI parts A/B" twice,
# profile pages (the live link's shape) and profile 4g (the pessimistic bound)

# repack the UI parts into one sheet (needs no art packs) and rewrite their rects
npm run build:ui-atlas

# repack + encode the town atlases (needs no art packs)
npm run build:atlas-pack

# boot A/B + visual parity on CI (interleaved 10-pair run, ~10 min)
# Actions → "Perf boot A/B" → Run workflow
```

Playwright's Chromium must be installed (`npx playwright install chromium`); on a
bare container `--with-deps` needs root, and the headless shell needs the usual
X11/NSS/glib libraries. The E2E build for the `night` scenario is
`VITE_E2E=true VITE_BUILD_ID=e2e-local VITE_BASE=/ npx vite build --outDir dist-e2e`.

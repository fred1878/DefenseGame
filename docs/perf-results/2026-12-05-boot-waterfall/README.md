# Boot waterfall, 5 Dec 2026

Raw captures behind [MENU_PERF.md § Where the assets arrive](../../MENU_PERF.md#where-the-assets-arrive-cold-boot-waterfall).

| file | what |
|---|---|
| `boot-waterfall.json` | Two fresh-context loads of the E2E `dist`: every request from navigation to the end of the Town prefetch, plus the `defensegame:*` marks. Shape: `[{ run, marks, rows: [{ url, type, startMs, endMs, kb }] }]`; `kb` is transferred bytes, uncompressed. |
| `cold-fast3g-cpu4-base.json` | `load-audit --scenario cold --profile fast3g --cpu 4 --runs 2`, before the change. |
| `cold-fast3g-cpu4-preload.json` | Same, with only the atlas preload (`vite-plugin-town-atlas-preload.ts`). |
| `cold-fast3g-cpu4-webp.json` | Same, with the preload and the fog layers as WebP. |

## How the waterfall was captured

A one-off Playwright harness (not committed — this directory is the record):

1. `VITE_E2E=true VITE_BUILD_ID=e2e-local VITE_BASE=/ npx vite build --outDir dist`
2. Serve `dist` on `127.0.0.1` with a plain HTTP/1.1 static server: no gzip,
   no cache headers, so every byte is on the wire.
3. Chromium at 540×1200, DPR 1, a fresh browser context, CDP
   `Network.setCacheDisabled` on and `Emulation.setCPUThrottlingRate = 4`
   (the tree's standard throttle in `docs/MENU_PERF.md`).
4. Record `Network.requestWillBeSent` / `Network.loadingFinished` (URL, type,
   transferred bytes, start and end), then read every `performance` entry
   named `defensegame:*`.
5. Two runs; MENU_PERF.md's tables are the aggregate.

## How the A/B was run

`node scripts/perf/load-audit.mjs --scenario cold --profile fast3g --cpu 4 --runs 2`

The audit serves `dist` itself with 200,000 B/s and 150 ms RTT, gzip for text
and `cache-control: public, max-age=600`; `navigationToHandoffMs` is page start
to `defensegame:town-handoff`. Build the `dist` the same way as above before
each run (or swap in the three builds) so the marks and the E2E chunk are
comparable.

## What it does not measure

* The waterfall server has no gzip and is HTTP/1.1 (six connections) while Pages
  serves ~1.8 MB gzipped over HTTP/2. Its 5.3 MB / 337 requests are the wire
  view of the boot, not the phone's; quote the Fast 3G audit numbers for bytes.
* `defensegame:town-handoff` is set just before `scene.start("Town")`, so it is
  when the town's build begins, not a painted frame.
* WebGL is SwiftShader at CPU ×4 (see the caveats in MENU_PERF.md); ms are
  comparable within a run, not to a phone.

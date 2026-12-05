# Night split, 5 Dec 2026

The effect sheets and the SFX decode left the Town → night gate
([MENU_PERF.md § A night start no longer waits on the effect sheets or the SFX](../../MENU_PERF.md#a-night-start-no-longer-waits-on-the-effect-sheets-or-the-sfx-5-dec-2026)).

| file | what |
|---|---|
| `pw-night-ab-fast3g.json` | Tap → Defense-ready A/B, base vs split build, 3 runs each. |
| `pw-night-ab-fast3g-post-ready.json` | One split run followed 60 s past the gate: the deferred sheets and SFX do land. |
| `deferred-link-fast3g.json` | The deferred batch (46 files, 579 KB) fetched through the audit's Fast 3G profile, two passes. |

## Tap → Defense ready, Fast 3G

Both builds: `VITE_E2E=true VITE_BUILD_ID=e2e-local VITE_BASE=/ npx vite build`,
Playwright's full Chromium (new headless, SwiftShader WebGL, 540×1200), CPU
throttled ×4, fresh context per run (cold cache), and a shaped server with the
same profile as `scripts/perf/load-audit.mjs`: one 200,000 B/s token bucket,
150 ms RTT, gzip for text. Night is tapped as soon as `__DEFENSEGAME_E2E__.scene`
turns `Town`, so the prefetch is still in flight.

| run | tap → Defense scene | tap → Defense ready |
|---|---|---|
| base 1 | 1,569 ms | 14,255 ms |
| base 2 | 1,913 ms | 14,095 ms |
| base 3 | 1,758 ms | 13,340 ms |
| **base median** | **1,758 ms** | **14,095 ms** |
| split 1 | 1,541 ms | 8,656 ms |
| split 2 | 1,597 ms | 9,051 ms |
| split 3 | 1,511 ms | 8,727 ms |
| **split median** | **1,541 ms** | **8,727 ms** |

**~5.4 s sooner** (14,095 → 8,727 ms, −38%), and the run ranges do not overlap
(13,340–14,255 ms vs 8,656–9,051 ms). Town itself is unchanged by the split
(~9.3–10.1 s headed to Town, tap at ~9.5–10.2 s).

Served at the moment the gate opens: 3,499,366 B / 402 requests for base,
3,067,346 B / 372 for split — the split gate opens before the ~428 KB effect
batch has arrived. Long-task time before the gate: 73–82 tasks / 13.8–14.4 s for
base, 52–56 / 8.9–9.4 s for split.

## The deferred bytes still land

`pw-night-ab-fast3g-post-ready.json` is one split run kept going for 60 s after
the gate: Defense ready at 9,971 ms after the tap, `defenseFxReady` and
`townSfxReady` both true at **13,881 ms** — ~3.9 s behind the start, which is the
3.0 s link replay below plus decode. At that point the run had served
3,499,745 B / 402 requests, the same total the base gate waited for. No console
errors in any run.

## Method notes

The earlier attempt drove cached Chromium over raw CDP and stalled at the first
WebGL frames; Playwright's full Chromium in new headless mode renders the same
scene fine. To reproduce on this image:

- `npm i --prefix ~/pw-tools playwright@1.49.0` (outside the repo), Chromium 1148
  from the Playwright cache; the image lacks the browser's shared libraries, so
  extract the debs listed in `artifacts/debs.txt` into a prefix and point
  `LD_LIBRARY_PATH` at its `usr/lib/x86_64-linux-gnu`; set `FONTCONFIG_FILE` at a
  fontconfig that includes that prefix's `usr/share/fonts`, and `TMPDIR` at a
  writable directory (`/tmp` is not).
- `node artifacts/pw-night-ab.mjs <out.json> [runs]` (not committed) with
  `AUDIT_CPU=4`; `PW_ONLY=split PW_POST_READY_MS=60000` for the post-gate run.

The ms come from a software renderer under CPU throttling: compare the two
columns, not a phone.

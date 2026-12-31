# Live west sentry fire captures

Captured from the running game on the dev server with Playwright CDP
`Page.startScreencast` (~41 fps, 1024×659 page frames).

Capture conditions:

- God mode on, auto-attack off, spawn plan off, wall HP pinned for the capture.
- Player at `(0, -510)`; camera steady at `scrollX -277`.
- A test grunt at world x `-8` (tier 1) or `-20` (tier 2+), y `-578`, near the
  wall face, so the right sentry's nearest target is to the west.
- The minimap was hidden for the capture only. At this camera position it
  covers the right sentry (page x ≈ 604).
- All used fire frames were captured while the right sentry played
  `wall_sentry_<tier>_west_fire` (direction 6, west).
- Tier 1's second shot in the capture went south-west after the grunt drifted;
  only the full first west cycle is used.

| Tier | Wall level | Files |
|---|---|---|
| Tier 1 (hooded) | L1 | `tier1/tier1-west-fire-contact.png`, `tier1/tier1-west-fire-live.gif`, `tier1/tier1-west-fire-live-page.png` |
| Tier 2+ (horned) | L4 | `tier2plus/tier2plus-west-fire-contact.png`, `tier2plus/tier2plus-west-fire-live.gif`, `tier2plus/tier2plus-west-fire-live-page.png` |

- **Contact sheet:** one frame per live fire frame 0–9, cropped to 64×64 page
  pixels around the right sentry and scaled 4× nearest, with capture time.
- **Live GIF:** the same 10 live frames at 12 fps (rest, frames 1–8, rest).
- **Live page:** the full 1024×659 page frame at frame 4 (flash/release).

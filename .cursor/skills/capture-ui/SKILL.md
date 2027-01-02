---
name: capture-ui
description: "Capture fresh review PNGs for Peter via scripts/capture (not CI baselines)."
disable-model-invocation: true
---

# /capture-ui — manual visual proof

Playwright does **not** gate on committed PNGs. For intentional HUD/scene layout proof, follow [docs/MANUAL_UI_CAPTURE.md](../../../docs/MANUAL_UI_CAPTURE.md).

Build with E2E hooks, then run a capture script:

```bash
npm run build:e2e && node scripts/capture/capture-ui-visual.mjs
npm run build:e2e && node scripts/capture/capture-defense-hud.mjs
npm run build:e2e && node scripts/capture/capture-gear-panels.mjs
```

Outputs land under **`/opt/cursor/artifacts/review/{scene}-{git-sha}-{timestamp}.png`**. Scripts exit non-zero when the md5 matches a stale denylist or the previous capture for that scene. Coordinator must confirm `md5ChangedFromLastRun: true` before sharing with Peter.

Optional env: `CAPTURE_PORT`, `SHORT_SHA`, `DEFENSE_VIEWPORT_STALE_MD5`.
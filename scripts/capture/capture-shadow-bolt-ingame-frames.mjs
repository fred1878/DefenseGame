#!/usr/bin/env node
/**
 * Per-frame in-game shadow bolt flight + impact contact sheets.
 *
 * Default: headless Defense scene test (lean install; same VFX path as play).
 * Optional: SHADOW_BOLT_CAPTURE_PLAYWRIGHT=1 after full install + build:e2e.
 *
 *   node scripts/capture/capture-shadow-bolt-ingame-frames.mjs
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const VERSION = process.env.SHADOW_BOLT_FRAMES_VERSION ?? "v1";

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

function assertFreshOutputs(jsonLine) {
  const { flightOut, impactOut } = JSON.parse(jsonLine);
  const flightMd5 = md5File(flightOut);
  const impactMd5 = md5File(impactOut);
  console.log(
    JSON.stringify(
      {
        flight: { path: flightOut, md5: flightMd5 },
        impact: { path: impactOut, md5: impactMd5 },
      },
      null,
      2,
    ),
  );
  for (const prior of [
    "/opt/cursor/artifacts/review/shadow-bolt-flight-pivot-2026-12-09-f8395d9.png",
    "/opt/cursor/artifacts/review/shadow-bolt-impact-pivot-2026-12-09-f8395d9.png",
  ]) {
    try {
      const old = md5File(prior);
      if (flightMd5 === old || impactMd5 === old) {
        console.error(`FAIL: md5 matches prior review ${prior}`);
        process.exitCode = 1;
      }
    } catch {
      /* skip */
    }
  }
}

if (process.env.SHADOW_BOLT_CAPTURE_PLAYWRIGHT === "1") {
  execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });
  await import("./capture-shadow-bolt-ingame-frames-playwright.mjs");
} else {
  execSync(
    "npm test -- --run src/scenes/defense/shadowBoltIngameFrames.scene.test.ts",
    {
      cwd: repoRoot,
      stdio: "inherit",
      env: {
        ...process.env,
        SHADOW_BOLT_INGAME_CAPTURE: "1",
        SHADOW_BOLT_FRAMES_VERSION: VERSION,
      },
    },
  );
  const reviewDir = "/opt/cursor/artifacts/review";
  const flightOut = path.join(
    reviewDir,
    `shadow-bolt-ingame-flight-frames-2026-12-10-${VERSION}.png`,
  );
  const impactOut = path.join(
    reviewDir,
    `shadow-bolt-ingame-impact-frames-2026-12-10-${VERSION}.png`,
  );
  if (!readdirSync(reviewDir).some((n) => n.endsWith(`${VERSION}.png`))) {
    throw new Error(`expected captures under ${reviewDir} (*-${VERSION}.png)`);
  }
  assertFreshOutputs(JSON.stringify({ flightOut, impactOut }));
}

process.exit(process.exitCode ?? 0);

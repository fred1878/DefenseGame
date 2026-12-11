#!/usr/bin/env node
/**
 * Live shadow_bolt cast on a grunt — contact sheet for playtest review.
 *
 *   node scripts/capture/capture-shadow-bolt-playtest.mjs
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const VERSION = process.env.SHADOW_BOLT_PLAYTEST_VERSION ?? "v1";
const MEDIA_DIR =
  "/cursor/stores/bc-231c7aa6-7e8f-4ab4-8431-454b2117da2f/media";

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

execSync(
  "npm test -- --run src/scenes/defense/shadowBoltPlaytest.scene.test.ts",
  {
    cwd: repoRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      SHADOW_BOLT_PLAYTEST_CAPTURE: "1",
      SHADOW_BOLT_PLAYTEST_VERSION: VERSION,
    },
  },
);

const playtestOut = path.join(
  MEDIA_DIR,
  `shadow-bolt-playtest-main-2026-12-10-${VERSION}.png`,
);
const md5 = md5File(playtestOut);
console.log(JSON.stringify({ playtestOut, md5 }, null, 2));

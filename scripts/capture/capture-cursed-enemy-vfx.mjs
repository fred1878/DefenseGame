#!/usr/bin/env node
/**
 * Screenshots of a grunt under the Curse spell read (tint + shadow PVFX).
 *
 *   npm run build:e2e && node scripts/capture/capture-cursed-enemy-vfx.mjs
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";
import {
  VIEWPORT,
  bootDefenseForCapture,
  wait,
  waitForHttp,
} from "./lib/capture-preview.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const OUT_DIR = process.env.CURSE_VFX_OUT_DIR ?? "/opt/cursor/artifacts";

execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });

const port = process.env.CAPTURE_PORT ?? "4212";
const base = `http://127.0.0.1:${port}`;
const preview = spawn(
  "npm",
  ["run", "preview", "--", "--port", String(port), "--host", "127.0.0.1"],
  {
    cwd: repoRoot,
    env: { ...process.env, VITE_BASE: "/" },
    stdio: "ignore",
  },
);

try {
  await waitForHttp(`${base}/`);
  mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: VIEWPORT,
  });
  const page = await context.newPage();

  await bootDefenseForCapture(page, base);
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 60_000 },
  );

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(true);
    api?.setManualReturnToTown(true);
    api?.setShowHitboxes(false);
    api?.setShowTouchInput(false);
    api?.setSpawnPlanComplete();
    api?.setAutoAttackEnabled(false);
    api?.centerDefenseCameraOn(0, 72);
  });

  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.spawnTestEnemyByDef("grunt", 64, -8);
  });
  await wait(500);

  const baselinePath = path.join(OUT_DIR, "cursed-enemy-baseline.png");
  await page.screenshot({ path: baselinePath, clip: VIEWPORT });

  await page.evaluate(() => {
    const game = window.__DEFENSEGAME_GAME__;
    const scene = game?.scene?.getScene("Defense");
    const enemy = scene?.run?.enemies?.find((e) => e.damageable.alive);
    if (!enemy) throw new Error("no living enemy");
    scene.run.enemySpellStatus.applyCurse(enemy.id, 25, 60_000);
  });

  await wait(900);

  const cursedPath = path.join(OUT_DIR, "cursed-enemy-shadow-vfx.png");
  await page.screenshot({ path: cursedPath, clip: VIEWPORT });

  await browser.close();
  console.log(
    JSON.stringify({ baseline: baselinePath, cursed: cursedPath }, null, 2),
  );
} finally {
  preview.kill();
}

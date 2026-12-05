#!/usr/bin/env node
/**
 * Player-centered blink PVFX captures (depart + arrive).
 *
 * Usage:
 *   npm run build:e2e && node scripts/capture/capture-blink-vfx.mjs
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import {
  gotoDefenseReady,
  gotoTownReady,
  withGamePreview,
} from "./lib/capture-preview.mjs";
import { reportCapture, reviewCapturePath } from "./lib/capture-review.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const CLIP_SIZE = 360;

function shortSha() {
  return (
    process.env.SHORT_SHA?.trim() ||
    execSync("git rev-parse --short HEAD", {
      cwd: repoRoot,
      encoding: "utf8",
    }).trim()
  );
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function playerCenteredClip(page) {
  return page.evaluate((size) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (!api) throw new Error("E2E api missing");
    const p = api.getPlayerPosition();
    const screen = api.worldPointToDefenseScreen(p.x, p.y);
    const half = size / 2;
    const x = Math.max(0, Math.round(screen.x - half));
    const y = Math.max(0, Math.round(screen.y - half));
    const w = Math.min(size, 540 - x);
    const h = Math.min(size, 1200 - y);
    return { x, y, width: w, height: h };
  }, CLIP_SIZE);
}

async function captureKind(page, scene, kind, waitMs, sha) {
  await page.evaluate((k) => {
    window.__DEFENSEGAME_E2E__?.api?.previewBlinkFx(k);
  }, kind);
  await wait(waitMs);
  const clip = await playerCenteredClip(page);
  const filePath = reviewCapturePath(scene, sha);
  const png = await page.screenshot({ clip, type: "png" });
  writeFileSync(filePath, png);
  return reportCapture(scene, filePath);
}

const sha = shortSha();

await withGamePreview(repoRoot, async ({ page, base }) => {
  await gotoTownReady(page, base);
  await gotoDefenseReady(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.killAllEnemies();
    api?.setSpawnPlanComplete(true);
    api?.setGodMode(true);
    api?.setShowHitboxes(false);
    api?.setShowTouchInput(false);
    api?.centerDefenseCameraOn(0, 0);
    api?.setPlayerPosition(0, 0);
  });
  await wait(250);

  const depart = await captureKind(page, "blink-depart", "depart", 100, sha);
  const arrive = await captureKind(page, "blink-arrive", "arrive", 100, sha);

  if (depart.md5 === arrive.md5) {
    console.error("FAIL: depart and arrive captures share the same md5");
    process.exitCode = 1;
  }
});

process.exit(process.exitCode ?? 0);

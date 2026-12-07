#!/usr/bin/env node
/**
 * Record frost nova burst + layered burn follower demos.
 *
 *   npm run build:e2e && node scripts/capture/capture-frost-nova-burn-vfx.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";
import {
  VIEWPORT,
  gotoTownReady,
  wait,
  waitForHttp,
} from "./lib/capture-preview.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const DATE_TAG = "2026-12-06";
const VERSION = "v1";
const OUT_DIR =
  process.env.FROST_BURN_VFX_DEMO_OUT_DIR ?? "/opt/cursor/artifacts";

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

function trimFromSec(inputWebm, outputWebm, startSec) {
  execSync(
    `ffmpeg -y -ss ${startSec.toFixed(3)} -i "${inputWebm}" -c:v libvpx-vp9 -crf 32 -b:v 1200k -an "${outputWebm}"`,
    { stdio: "inherit" },
  );
}

/** Spell bar must be committed in Town (save alone is ignored after night start). */
async function bootDefenseForSpellCapture(page, base, spellId) {
  await gotoTownReady(page, base);
  await page.evaluate((spell) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!save) throw new Error("save missing");
    save.spellBar.slots = [spell, "", "", "", "", "", "", ""];
    save.spellBar.autoCastSpellIds = [];
    save.spellBar.pages[0].slots = [...save.spellBar.slots];
    save.spellBar.pages[0].autoCastSpellIds = [];
    api.setSave({ spellBar: save.spellBar });
    api.openSpellSortPanel();
  }, spellId);
  await page.waitForFunction(() =>
    window.__DEFENSEGAME_E2E__?.api?.isSpellSortPanelOpen?.(),
  );
  await wait(400);
  const done = await page.evaluate(
    () =>
      window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.["spell-sort-done"],
  );
  await page.touchscreen.tap(done.x, done.y);
  await wait(500);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.startNight());
  await page.waitForFunction(
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
    null,
    { timeout: 30_000 },
  );
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(true);
    api?.setSpawnPlanComplete();
    api?.setManualReturnToTown(true);
    api?.setAutoAttackEnabled(false);
    api?.setShowHitboxes(false);
    api?.setShowTouchInput(false);
  });
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 60_000 },
  );
  await wait(200);
}

async function recordClip(browser, base, spellId, spawns, outputName, waitMs) {
  const outPath = path.join(OUT_DIR, outputName);
  mkdirSync(OUT_DIR, { recursive: true });
  const videoDir = path.join(repoRoot, ".capture-videos");
  mkdirSync(videoDir, { recursive: true });

  const recordStartMs = Date.now();
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: VIEWPORT,
    recordVideo: { dir: videoDir, size: VIEWPORT },
  });
  const page = await context.newPage();
  await bootDefenseForSpellCapture(page, base, spellId);
  const defenseTrimSec = Math.max(
    0,
    (Date.now() - recordStartMs) / 1000 - 0.15,
  );

  await page.evaluate(
    ({ spawns }) => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.killAllEnemies();
      api?.setPlayerPosition(0, 60);
      api?.centerDefenseCameraOn(0, 60);
      for (const [x, y] of spawns) api?.spawnTestEnemyByDef("grunt", x, y);
    },
    { spawns },
  );
  await wait(300);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(waitMs);

  const video = page.video();
  await context.close();

  const rawPath = await video.path();
  trimFromSec(rawPath, outPath, defenseTrimSec);
  unlinkSync(rawPath);

  return { filePath: outPath, md5: md5File(outPath) };
}

if (!process.env.SKIP_CAPTURE_BUILD) {
  execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });
}

const port = process.env.CAPTURE_PORT ?? "4208";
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
  const browser = await chromium.launch();

  const frostNova = await recordClip(
    browser,
    base,
    "frost_nova",
    [
      [90, -20],
      [120, -20],
      [150, -20],
      [180, -20],
    ],
    `frost-nova-autosprite-demo-${DATE_TAG}-${VERSION}.webm`,
    2800,
  );

  const burn = await recordClip(
    browser,
    base,
    "fire_bolt",
    [[140, -10]],
    `burn-layered-follow-demo-${DATE_TAG}-${VERSION}.webm`,
    3200,
  );

  await browser.close();
  console.log(JSON.stringify({ frostNova, burn }, null, 2));
} finally {
  preview.kill();
}

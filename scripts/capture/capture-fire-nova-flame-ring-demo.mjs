#!/usr/bin/env node
/**
 * Record fire_nova PVFX (fire/flame-ring) demo clip.
 *
 *   npm run build:e2e && node scripts/capture/capture-fire-nova-flame-ring-demo.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";
import {
  VIEWPORT,
  gotoTownReady,
  wait,
  waitForHttp,
} from "./lib/capture-preview.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const OUT_PATH =
  process.env.FIRE_NOVA_DEMO_OUT ??
  "/cursor/stores/bc-231c7aa6-7e8f-4ab4-8431-454b2117da2f/media/fire-nova-flame-ring-demo-2026-12-08-v2.webm";

/** Hold through full flame-ring one-shot (~16×70ms) plus enemy hit flash. */
const HOLD_AFTER_CAST_MS = 3200;

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

function trimFromSec(inputWebm, outputWebm, startSec) {
  execSync(
    `ffmpeg -y -ss ${startSec.toFixed(3)} -i "${inputWebm}" -c:v libvpx-vp9 -crf 32 -b:v 1200k -an "${outputWebm}"`,
    { stdio: "inherit" },
  );
}

async function bootDefenseWithFireNova(page, base) {
  await gotoTownReady(page, base);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!save) throw new Error("save missing");
    save.spellBar.slots = ["fire_nova", "", "", "", "", "", "", ""];
    save.spellBar.autoCastSpellIds = [];
    save.spellBar.pages[0].slots = [...save.spellBar.slots];
    save.spellBar.pages[0].autoCastSpellIds = [];
    api.setSave({ spellBar: save.spellBar });
    api.openSpellSortPanel();
  });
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
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 60_000 },
  );
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(true);
    api?.setManualReturnToTown(true);
    api?.setAutoAttackEnabled(false);
    api?.setShowHitboxes(false);
    api?.setShowTouchInput(false);
    // Keep the night alive after test kills — win UI was wiping the clip in v1.
    api?.setSpawnPlanComplete(false);
    api?.killAllEnemies();
  });
  await wait(250);
}

if (!process.env.SKIP_CAPTURE_BUILD) {
  execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });
}

const port = process.env.CAPTURE_PORT ?? "4214";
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
  mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  const videoDir = path.join(repoRoot, ".capture-videos");
  mkdirSync(videoDir, { recursive: true });

  const recordStartMs = Date.now();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: VIEWPORT,
    recordVideo: { dir: videoDir, size: VIEWPORT },
  });
  const page = await context.newPage();
  await bootDefenseWithFireNova(page, base);

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setPlayerPosition(0, 80);
    api?.centerDefenseCameraOn(0, 80);
    const ring = [
      [110, -35],
      [130, 0],
      [110, 35],
      [75, 55],
      [-75, 55],
      [-110, -35],
      [-110, 35],
    ];
    for (const [ox, oy] of ring) api?.spawnTestEnemyByDef("grunt", ox, oy);
  });
  await wait(500);

  const combatTrimSec = Math.max(0, (Date.now() - recordStartMs) / 1000 - 0.2);

  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(HOLD_AFTER_CAST_MS);

  const stillDefense = await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    return (
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      api?.nightEnded?.() === false
    );
  });
  if (!stillDefense) {
    throw new Error(
      "Defense scene ended before FX hold finished (spawn plan / night win)",
    );
  }

  const video = page.video();
  await context.close();
  await browser.close();

  const rawPath = await video.path();
  trimFromSec(rawPath, OUT_PATH, combatTrimSec);
  unlinkSync(rawPath);

  const v1Path = OUT_PATH.replace(/-v2\.webm$/, "-v1.webm");
  let v1Md5;
  try {
    v1Md5 = md5File(v1Path);
  } catch {
    v1Md5 = null;
  }
  const md5 = md5File(OUT_PATH);
  if (v1Md5 && md5 === v1Md5) {
    throw new Error(`v2 md5 matches v1 (${md5})`);
  }

  const result = { filePath: OUT_PATH, md5, v1Md5 };
  console.log(JSON.stringify(result, null, 2));
} finally {
  preview.kill();
}

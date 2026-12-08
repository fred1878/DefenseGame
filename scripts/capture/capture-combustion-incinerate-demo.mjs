#!/usr/bin/env node
/**
 * Record combustion PVFX (fire/incinerate) demo clip.
 *
 *   VITE_E2E=true npm run build:app && node scripts/capture/capture-combustion-incinerate-demo.mjs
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
  process.env.COMBUSTION_DEMO_OUT ??
  "/cursor/stores/bc-231c7aa6-7e8f-4ab4-8431-454b2117da2f/media/combustion-incinerate-demo-2026-12-08-v1.webm";

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

function trimFromSec(inputWebm, outputWebm, startSec) {
  execSync(
    `ffmpeg -y -ss ${startSec.toFixed(3)} -i "${inputWebm}" -c:v libvpx-vp9 -crf 32 -b:v 1200k -an "${outputWebm}"`,
    { stdio: "inherit" },
  );
}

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

const port = process.env.CAPTURE_PORT ?? "4213";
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
  await bootDefenseForSpellCapture(page, base, "combustion");
  const defenseTrimSec = Math.max(
    0,
    (Date.now() - recordStartMs) / 1000 - 0.15,
  );

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setPlayerPosition(0, 40);
    api?.centerDefenseCameraOn(100, -20);
    for (const x of [60, 90, 120, 150]) {
      api?.spawnTestEnemyByDef("grunt", x, -20);
    }
  });
  await wait(400);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(9500);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(2200);

  const video = page.video();
  await context.close();
  await browser.close();

  const rawPath = await video.path();
  trimFromSec(rawPath, OUT_PATH, defenseTrimSec);
  unlinkSync(rawPath);

  const result = { filePath: OUT_PATH, md5: md5File(OUT_PATH) };
  console.log(JSON.stringify(result, null, 2));
} finally {
  preview.kill();
}

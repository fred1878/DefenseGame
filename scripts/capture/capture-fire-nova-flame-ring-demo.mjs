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
  "/cursor/stores/bc-231c7aa6-7e8f-4ab4-8431-454b2117da2f/media/fire-nova-flame-ring-demo-2026-12-08-v1.webm";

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
  await bootDefenseForSpellCapture(page, base, "fire_nova");
  const defenseTrimSec = Math.max(
    0,
    (Date.now() - recordStartMs) / 1000 - 0.15,
  );

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.killAllEnemies();
    api?.setPlayerPosition(0, 50);
    api?.centerDefenseCameraOn(0, 20);
    const ring = [
      [100, -30],
      [130, 0],
      [100, 30],
      [70, 0],
      [-70, 0],
      [-100, -30],
      [-100, 30],
    ];
    for (const [x, y] of ring) api?.spawnTestEnemyByDef("grunt", x, y);
  });
  await wait(350);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(2400);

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

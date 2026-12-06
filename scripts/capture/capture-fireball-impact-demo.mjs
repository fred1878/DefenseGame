#!/usr/bin/env node
/**
 * Record fire_bolt flight + impact PVFX (full Defense frame).
 *
 *   npm run build:e2e && node scripts/capture/capture-fireball-impact-demo.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";
import {
  bootDefenseForCapture,
  VIEWPORT,
  wait,
  waitForHttp,
} from "./lib/capture-preview.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const DATE_TAG = "2026-12-06";
const VERSION = "v1";
const OUT_DIR =
  process.env.FIREBALL_IMPACT_DEMO_OUT_DIR ?? "/opt/cursor/artifacts";

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
}

function trimFromSec(inputWebm, outputWebm, startSec) {
  execSync(
    `ffmpeg -y -ss ${startSec.toFixed(3)} -i "${inputWebm}" -c:v libvpx-vp9 -crf 32 -b:v 1200k -an "${outputWebm}"`,
    { stdio: "inherit" },
  );
}

async function recordDemo(browser, base, outputName) {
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
  await bootDefenseForCapture(page, base);
  const defenseTrimSec = Math.max(
    0,
    (Date.now() - recordStartMs) / 1000 - 0.15,
  );

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!save) throw new Error("save missing");
    save.spellBar.slots = ["fire_bolt", "", "", "", "", "", "", ""];
    save.spellBar.autoCastSpellIds = [];
    api?.setSave({ spellBar: save.spellBar });
    api?.setAutoAttackEnabled(false);
    api?.setManualReturnToTown(true);
    api?.setGodMode(true);
    api?.setSpawnPlanComplete(false);
    api?.killAllEnemies();
    api?.setPlayerPosition(0, 80);
    api?.centerDefenseCameraOn(0, 80);
    api?.spawnTestEnemyByDef("grunt", 160, 0);
  });
  await wait(300);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  // Windup + travel + impact animation (hold past win UI).
  await wait(2600);

  const video = page.video();
  await context.close();

  const rawPath = await video.path();
  trimFromSec(rawPath, outPath, defenseTrimSec);
  unlinkSync(rawPath);

  return { filePath: outPath, md5: md5File(outPath) };
}

execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });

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
  const demo = await recordDemo(
    browser,
    base,
    `fireball-impact-demo-${DATE_TAG}-${VERSION}.webm`,
  );
  await browser.close();
  console.log(JSON.stringify(demo, null, 2));
} finally {
  preview.kill();
}

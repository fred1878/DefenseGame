#!/usr/bin/env node
/**
 * Capture frost_armor shell + shatter in Defense (screenshot for review).
 *
 *   npm run build:e2e && node scripts/capture/capture-frost-armor-review.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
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
const DATE_TAG = "2026-12-09";
const VERSION = "v1";
const OUT_DIR = "/opt/cursor/artifacts/review";
const SHOT_NAME = `frost-armor-shell-shatter-${DATE_TAG}-${VERSION}.png`;

function md5File(filePath) {
  return createHash("md5").update(readFileSync(filePath)).digest("hex");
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
  await wait(300);
}

if (!process.env.SKIP_CAPTURE_BUILD) {
  execSync("npm run build:e2e", { cwd: repoRoot, stdio: "inherit" });
}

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
  const shotPath = path.join(OUT_DIR, SHOT_NAME);

  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: VIEWPORT,
  });
  const page = await context.newPage();
  await bootDefenseForSpellCapture(page, base, "frost_armor");

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.killAllEnemies();
    api?.spawnTestEnemy(380, 380);
    api?.setPlayerPosition(0, 40);
    api?.centerDefenseCameraOn(0, 40);
  });
  await wait(200);

  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.castSpell(0));
  await wait(900);

  const shellUp = await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    return api?.getFrostArmorState?.();
  });
  if (!shellUp?.shellFxActive || (shellUp.chargesLeft ?? 0) < 3) {
    throw new Error(`frost armor shell not armed: ${JSON.stringify(shellUp)}`);
  }

  for (let i = 0; i < 3; i += 1) {
    await page.evaluate(
      (n) => window.__DEFENSEGAME_E2E__?.api?.meleeHitPlayer(80, `grunt_${n}`),
      i,
    );
    await wait(350);
  }

  await wait(500);
  await page.screenshot({ path: shotPath, fullPage: false });
  await context.close();
  await browser.close();

  console.log(
    JSON.stringify(
      {
        screenshot: shotPath,
        md5: md5File(shotPath),
        frostArmorAfter: await Promise.resolve(null),
      },
      null,
      2,
    ),
  );
} finally {
  preview.kill();
}

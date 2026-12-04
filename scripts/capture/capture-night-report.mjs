#!/usr/bin/env node
/**
 * Night report captures: the won and lost report screens next to mockup boards
 * 01 (Overview) and 05 (Lost night) in `mockups/night-stats/`.
 *
 * Usage: npm run build:e2e && node scripts/capture/capture-night-report.mjs
 *
 * Writes the raw captures and two side-by-side PNGs under
 * `artifacts/night-stats/` (not committed).
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { waitForHttp } from "./lib/capture-preview.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const outDir = path.join(repoRoot, "artifacts/night-stats");
const port = process.env.CAPTURE_PORT ?? "4199";
const base = `http://127.0.0.1:${port}`;

mkdirSync(outDir, { recursive: true });
const out = (name) => path.join(outDir, name);

// Mockup boards are 540 x 1200 CSS px; at DPR 2 every capture is 1080 x 2400,
// the same size as the existing board renders.
const DPR = 2;
const GAME = { width: 540, height: 1200 };

const preview = spawn(
  "npm",
  ["run", "preview", "--", "--port", String(port), "--host", "127.0.0.1"],
  { cwd: repoRoot, env: { ...process.env, VITE_BASE: "/" }, stdio: "ignore" },
);

async function bootTown(page) {
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${base}/?e2e=1`, { waitUntil: "networkidle" });
  await page.waitForFunction(
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Town" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
    null,
    { timeout: 45_000 },
  );
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 60_000 },
  );
}

async function beginNight(page, night) {
  await page.evaluate((n) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({ night: n });
    api?.setManualReturnToTown(true);
    api?.startNight();
  }, night);
  await page.waitForFunction(
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
    null,
    { timeout: 30_000 },
  );
}

/** Tap a game-space point through the canvas, like a player would. */
async function tapTarget(page, id) {
  await page.waitForFunction(
    (wanted) =>
      window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[wanted] != null,
    id,
    { timeout: 20_000 },
  );
  const pt = await page.evaluate(
    (wanted) => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[wanted],
    id,
  );
  const canvas = page.locator("#game canvas");
  const box = await canvas.boundingBox();
  await canvas.click({
    position: {
      x: (pt.x / GAME.width) * box.width,
      y: (pt.y / GAME.height) * box.height,
    },
    force: true,
  });
}

async function waitForReport(page) {
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard() === "overview",
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(500);
}

async function captureGameReport(page, { night, won, name }) {
  await bootTown(page);
  await beginNight(page, night);
  if (won) {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setGodMode(true);
      api?.spawnTestEnemy(80, 0);
      api?.spawnTestEnemy(-80, 0);
      api?.damageFirstLivingEnemy(140);
      api?.damagePlayer(30);
      api?.forceWinNight();
    });
  } else {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.spawnTestEnemy(60, 0);
      api?.spawnTestEnemy(-60, 0);
      api?.damagePlayer(1_000_000);
    });
  }
  await page.waitForFunction(
    () => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return api?.nightEnded() === true && api?.hasReturnButton() === true;
    },
    null,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: out(`game-night-report-${name}-card.png`) });
  await tapTarget(page, "defense-night-report-link");
  await waitForReport(page);
  await page.screenshot({ path: out(`game-night-report-${name}.png`) });
}

async function captureMockupBoard(page, label, name) {
  await page.goto(
    `file://${path.join(repoRoot, "mockups/night-stats/index.html")}`,
  );
  const figure = page
    .locator("figure.slot")
    .filter({ has: page.locator("figcaption", { hasText: label }) })
    .first();
  await figure
    .locator(".phone")
    .screenshot({ path: out(`mock-board-${name}.png`) });
}

/** Draw the game capture and the mockup board side by side, labelled. */
async function compose(left, right, leftLabel, rightLabel, name) {
  const W = GAME.width * DPR;
  const H = GAME.height * DPR;
  const PAD = 20;
  const GAP = 20;
  const LABEL = 46;
  const canvas = createCanvas(W * 2 + GAP + PAD * 2, H + LABEL + PAD * 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#060504";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const [l, r] = await Promise.all([loadImage(left), loadImage(right)]);
  ctx.font = "bold 20px sans-serif";
  ctx.fillStyle = "#C9A259";
  ctx.textBaseline = "middle";
  ctx.fillText(leftLabel, PAD, PAD + LABEL / 2);
  ctx.fillText(rightLabel, PAD + W + GAP, PAD + LABEL / 2);
  ctx.drawImage(l, PAD, PAD + LABEL, W, H);
  ctx.drawImage(r, PAD + W + GAP, PAD + LABEL, W, H);
  const target = out(name);
  writeFileSync(target, canvas.toBuffer("image/png"));
  console.log(JSON.stringify({ path: target }));
}

try {
  await waitForHttp(`${base}/`);
  const browser = await chromium.launch();
  try {
    const gameContext = await browser.newContext({
      viewport: GAME,
      deviceScaleFactor: DPR,
      hasTouch: true,
    });

    await captureGameReport(await gameContext.newPage(), {
      night: 18,
      won: true,
      name: "won",
    });
    await captureGameReport(await gameContext.newPage(), {
      night: 19,
      won: false,
      name: "lost",
    });
    await gameContext.close();

    // Wide, tall viewport so the mockup's fit script leaves boards at 1:1.
    const mockContext = await browser.newContext({
      viewport: { width: 700, height: 1500 },
      deviceScaleFactor: DPR,
    });
    const mockPage = await mockContext.newPage();
    await captureMockupBoard(mockPage, "01", "01");
    await captureMockupBoard(mockPage, "05", "05");
    await mockContext.close();

    await compose(
      out("game-night-report-won.png"),
      out("mock-board-01.png"),
      "GAME · won night — Overview",
      "MOCKUP · board 01 — Report overview",
      "night-report-won-vs-01.png",
    );
    await compose(
      out("game-night-report-lost.png"),
      out("mock-board-05.png"),
      "GAME · lost night — Overview",
      "MOCKUP · board 05 — Lost night",
      "night-report-lost-vs-05.png",
    );
  } finally {
    await browser.close();
  }
} finally {
  preview.kill();
}

#!/usr/bin/env node
/**
 * Glyph spacing of the floating damage numbers: the canvas `Text` label a
 * floater used to be, next to the baked glyph atlas it draws now
 * (`damageNumberFont.ts`), in one page with the shipped fonts. Prints the width
 * of each label in both backends and writes a screenshot.
 *
 *   node scripts/perf/damage-number-glyphs.mjs [--port 47315] [--zoom 2]
 *        [--out perf-results/damage-number-glyphs.png]
 *
 * Needs Playwright and its Chromium: `npm ci && npx playwright install chromium`
 * (the lean agent install leaves Playwright out). The page is
 * `scripts/perf/damage-number-glyphs.html`, served by the Vite dev server, so
 * it imports the real `damageNumberFont` and styles — no second copy to drift.
 *
 * Read the two width columns: a canvas `Text` box is the glyph run plus one
 * stroke width of overhang (half on each side, centred away by the 0.5 origin),
 * so `atlas + stroke` is the value to compare. The atlas has no kerning, which
 * only shows on `BLOCKED`.
 *
 * Numbers are for the box that runs it: the atlas bakes at the device pixel
 * ratio of the page, so widths can move by a pixel between machines.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith("--")) continue;
  const v = argv[i + 1];
  args[argv[i].slice(2)] = v && !v.startsWith("--") ? v : "1";
}
const PORT = Number(args.port ?? 47315);
const ZOOM = Number(args.zoom ?? 2);
const OUT = path.resolve(
  root,
  args.out ?? "perf-results/damage-number-glyphs.png",
);
const PAGE = `http://127.0.0.1:${PORT}/scripts/perf/damage-number-glyphs.html`;

async function waitForServer(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`vite did not answer on ${url} within ${timeoutMs} ms`);
}

/** Print the measured widths and the delta that matters (atlas + stroke). */
function printTable(rows) {
  const pad = (value, width) => String(value).padEnd(width);
  console.log(
    `\n${pad("label", 10)}${pad("canvas Text", 14)}${pad("atlas", 10)}${pad("atlas+stroke", 15)}delta`,
  );
  for (const row of rows) {
    const delta = (row.atlasPlusStroke - row.canvas).toFixed(2);
    console.log(
      `${pad(row.label, 10)}${pad(row.canvas.toFixed(2), 14)}${pad(row.atlas.toFixed(2), 10)}${pad(row.atlasPlusStroke.toFixed(2), 15)}${delta}`,
    );
  }
}

async function main() {
  let playwright;
  try {
    playwright = await import("@playwright/test");
  } catch {
    console.error(
      "damage-number-glyphs needs Playwright (left out of the lean install):\n" +
        "  npm ci && npx playwright install chromium\n" +
        "then run this script again.",
    );
    process.exitCode = 1;
    return;
  }

  const server = spawn(
    "npx",
    ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    { cwd: root, stdio: "ignore", detached: true },
  );
  const stopServer = () => {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      // already gone
    }
  };
  process.once("SIGINT", () => {
    stopServer();
    process.exit(130);
  });

  try {
    await waitForServer(PAGE);
    const browser = await playwright.chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1100, height: 1000 },
        deviceScaleFactor: 2,
      });
      await page.goto(PAGE, { waitUntil: "load" });
      await page.waitForFunction(
        () => Array.isArray(window.__WIDTHS__) && window.__WIDTHS__.length > 0,
        undefined,
        { timeout: 30_000 },
      );
      const rows = await page.evaluate(() => window.__WIDTHS__);
      printTable(rows);
      await page.evaluate((zoom) => {
        document.body.style.zoom = String(zoom);
      }, ZOOM);
      await page.waitForTimeout(200);
      fs.mkdirSync(path.dirname(OUT), { recursive: true });
      await page.screenshot({ path: OUT, fullPage: true });
      console.log(`\nscreenshot: ${path.relative(root, OUT)}`);
    } finally {
      await browser.close();
    }
  } finally {
    stopServer();
  }
}

main().catch((error) => {
  console.error(String(error?.message ?? error));
  process.exitCode = 1;
});

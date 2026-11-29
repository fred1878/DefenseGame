#!/usr/bin/env node
/**
 * Attunement box screenshots for review.
 * Usage: npm run build:e2e && node scripts/capture/capture-attunement-box.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  gotoTownReady,
  screenshotViewport,
  wait,
  withGamePreview,
} from "./lib/capture-preview.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(here, "../..");
const outDir = path.join(repoRoot, "scene-snapshots", "attunement");
fs.mkdirSync(outDir, { recursive: true });
const out = (name) => path.join(outDir, name);
const CARD_CLIP = { x: 0, y: 690, width: 540, height: 420 };

async function tapById(page, id) {
  const pt = await page.evaluate((targetId) => {
    const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[targetId];
    return t ? { x: t.x, y: t.y } : null;
  }, id);
  if (!pt) throw new Error(`tap target missing: ${id}`);
  const box = await page.locator("#game canvas").boundingBox();
  if (!box) throw new Error("canvas missing");
  await page.mouse.click(
    box.x + (pt.x / 540) * box.width,
    box.y + (pt.y / 1200) * box.height,
  );
}

async function waitForTarget(page, id, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await page.evaluate((targetId) => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return Object.hasOwn(targets, targetId);
    }, id);
    if (ok) return;
    await wait(100);
  }
  throw new Error(`timeout waiting for ${id}`);
}

async function setSave(page, save) {
  await page.evaluate((partial) => {
    window.__DEFENSEGAME_E2E__?.api?.setSave(partial);
  }, save);
  await wait(200);
}

async function openTalents(page) {
  await waitForTarget(page, "town-talents");
  await tapById(page, "town-talents");
  await waitForTarget(page, "talents-nav");
  await wait(500);
}

async function closeTalents(page) {
  await tapById(page, "talents-close");
  await waitForTarget(page, "town-talents");
  await wait(200);
}

const catalog = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "public/data/talents.json"), "utf8"),
);
const blade = catalog.trees.find((t) => t.id === "blade");
const bladeMaxed = Object.fromEntries(
  blade.nodes.map((n) => [n.id, n.maxRank]),
);

// Seven vigils in Blade (attunement I) and eight in Destruction reach the
// station V row gate of fifteen: Blade's capstone is open by row and chain but
// still asks for attunement II (eight in-tree vigils).
const splitBuild = {
  sharpened_edge: 3,
  footwork: 2,
  thick_skin: 1,
  heavy_swing: 1,
  kindling: 3,
  sure_grip: 2,
  volatile_mix: 2,
  static_charge: 1,
};

await withGamePreview(repoRoot, async ({ page, base }) => {
  await gotoTownReady(page, base);

  // 1. Nothing spent: empty bar, tier I marked next, every cost and bonus.
  await setSave(page, {
    gold: 260,
    night: 3,
    talents: { ranks: {}, earned: 1 },
  });
  await openTalents(page);
  await screenshotViewport(page, out("01-fresh.png"));

  // 2. A capstone that is row- and chain-open but short on attunement.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 12,
    talents: { ranks: splitBuild, earned: 16 },
  });
  await openTalents(page);
  await tapById(page, "talents-node-executioner");
  await wait(400);
  await screenshotViewport(page, out("02-capstone-gate.png"));
  await page.screenshot({
    path: out("02-capstone-gate-crop.png"),
    clip: CARD_CLIP,
  });

  // 3. Kairos: tier III's slow proc is the longest shipped bonus, so it is the
  // tightest fit inside a column.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 8,
    talents: {
      ranks: {
        slowglass: 2,
        long_second: 2,
        sand: 2,
        sandglass: 2,
      },
      earned: 20,
    },
  });
  await openTalents(page);
  await tapById(page, "talents-tree-kairos");
  await wait(400);
  await screenshotViewport(page, out("03-kairos.png"));
  await page.screenshot({
    path: out("03-kairos-crop.png"),
    clip: CARD_CLIP,
  });

  // 4. A deep build: every tier gained and the bar full at the last tier.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 30,
    talents: { ranks: { ...bladeMaxed }, earned: 200 },
  });
  await openTalents(page);
  await tapById(page, "talents-tree-blade");
  await wait(300);
  await tapById(page, "talents-node-executioner");
  await wait(400);
  await screenshotViewport(page, out("04-full.png"));
  await page.screenshot({ path: out("04-full-crop.png"), clip: CARD_CLIP });
});

console.log(
  JSON.stringify(
    fs
      .readdirSync(outDir)
      .filter((f) => f.endsWith(".png"))
      .map(out),
    null,
    2,
  ),
);

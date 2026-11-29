#!/usr/bin/env node
/**
 * Talent-screen screenshots for review: icon chips, the full node card, the
 * double-tap learn, the pact ring's attunement arcs and the next-rank preview,
 * plus the town's unspent-vigil badge.
 * Usage: npm run build:e2e && node scripts/capture/capture-talent-screen.mjs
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
const outDir = path.join(repoRoot, "scene-snapshots", "talent-screen");
fs.mkdirSync(outDir, { recursive: true });
const out = (name) => path.join(outDir, name);
const CARD_CLIP = { x: 0, y: 690, width: 540, height: 420 };

async function pointOf(page, id) {
  const pt = await page.evaluate((targetId) => {
    const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[targetId];
    return t ? { x: t.x, y: t.y } : null;
  }, id);
  if (!pt) throw new Error(`tap target missing: ${id}`);
  const box = await page.locator("#game canvas").boundingBox();
  if (!box) throw new Error("canvas missing");
  return {
    x: box.x + (pt.x / 540) * box.width,
    y: box.y + (pt.y / 1200) * box.height,
  };
}

async function tapById(page, id, clickCount = 1) {
  const pt = await pointOf(page, id);
  for (let i = 0; i < clickCount; i++) {
    await page.mouse.click(pt.x, pt.y);
  }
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
  await wait(250);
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
  await wait(250);
}

// Blade 7 / Destruction 8: both trees past the 4-vigil pact gate, Blade one
// short of the 8-vigil one, and every station V row gate open.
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

  // 1. Unspent vigils badge the town's Talents button. setSave persists, so a
  // fresh boot paints the header from the new purse.
  await setSave(page, {
    gold: 260,
    night: 9,
    talents: { ranks: {}, earned: 3 },
  });
  await gotoTownReady(page, base);
  await wait(300);
  await screenshotViewport(page, out("01-town-badge.png"));

  // 2. The icon-only tree bar and the attunement box on a fresh tree.
  await openTalents(page);
  await screenshotViewport(page, out("02-tree-fresh.png"));

  // 3. The five-bonus capstone: every effect line is on the card.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 14,
    talents: { ranks: splitBuild, earned: 18 },
  });
  await openTalents(page);
  await tapById(page, "talents-tree-destruction");
  await wait(250);
  await tapById(page, "talents-node-master_artificer");
  await wait(400);
  await screenshotViewport(page, out("03-artificer-card.png"));
  await page.screenshot({
    path: out("03-artificer-card-crop.png"),
    clip: CARD_CLIP,
  });

  // 4. Tap, then tap the same node again to learn a rank.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 3,
    talents: { ranks: {}, earned: 2 },
  });
  await openTalents(page);
  await tapById(page, "talents-tree-blade");
  await wait(250);
  const before = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave?.()?.talents?.ranks ?? {},
  );
  const tapPoint = await pointOf(page, "talents-node-sharpened_edge");
  await page.mouse.dblclick(tapPoint.x, tapPoint.y);
  await wait(400);
  const after = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave?.()?.talents?.ranks ?? {},
  );
  if ((after.sharpened_edge ?? 0) !== (before.sharpened_edge ?? 0) + 1) {
    throw new Error(`double tap did not learn: ${JSON.stringify(after)}`);
  }
  await screenshotViewport(page, out("04-double-tap-learned.png"));

  // 5. Pact ring: each rim tree's attunement arc, then the next-rank card.
  await closeTalents(page);
  await setSave(page, {
    gold: 260,
    night: 14,
    talents: { ranks: splitBuild, earned: 18 },
  });
  await openTalents(page);
  await tapById(page, "talents-nav");
  await wait(500);
  await screenshotViewport(page, out("05-pacts.png"));
  await tapById(page, "talents-pact-skirmisher");
  await wait(400);
  await screenshotViewport(page, out("06-pact-card.png"));
  await page.screenshot({
    path: out("06-pact-card-crop.png"),
    clip: CARD_CLIP,
  });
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

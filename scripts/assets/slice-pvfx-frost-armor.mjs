/**
 * Slice PVFX Foundry `ice/frost-armor` lit packed export into defense sheets:
 * - loop: all 16 frames in a horizontal strip (60×64 cells, 75 ms/frame)
 * Spell bar icon (64×64, 8-color): run build-frost-armor-spell-icon.mjs instead.
 *
 * Usage:
 *   node scripts/assets/slice-pvfx-frost-armor.mjs <source-sprite-sheet.png> [manifest.json]
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FRAME_COUNT = 16;
const CELL_W = 60;
const CELL_H = 64;
const FRAME_MS = 75;
const __dirname = dirname(fileURLToPath(import.meta.url));
const outPvfx = resolve(__dirname, "../../public/assets/combat/fx/pvfx");

function trimRect(bounds) {
  const [left, top, right, bottom] = bounds;
  return { left, top, w: right - left, h: bottom - top };
}

function layoutLoopStrip(source, manifestFrames) {
  const canvas = createCanvas(CELL_W * FRAME_COUNT, CELL_H);
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < FRAME_COUNT; i += 1) {
    const frame = manifestFrames[i];
    if (!frame || frame.frame !== i) {
      throw new Error(`missing manifest frame ${i}`);
    }
    const { x, y, width, height } = frame.sheet;
    const trim = trimRect(frame.trim_bounds);
    ctx.drawImage(
      source,
      x,
      y,
      width,
      height,
      i * CELL_W + trim.left,
      trim.top,
      width,
      height,
    );
  }
  return canvas;
}

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error(
    "Usage: node scripts/assets/slice-pvfx-frost-armor.mjs <sprite-sheet.png> [manifest.json]",
  );
  process.exit(1);
}

const manifestPath =
  process.argv[3] ?? join(dirname(resolve(sourcePath)), "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.program !== "ice/frost-armor") {
  throw new Error(`unexpected manifest program: ${manifest.program}`);
}
if (manifest.frames.length < FRAME_COUNT) {
  throw new Error(
    `expected ${FRAME_COUNT} frames, got ${manifest.frames.length}`,
  );
}
console.log(
  `frost-armor: ${FRAME_COUNT} loop frames @ ${FRAME_MS} ms (pivot ${manifest.pivot})`,
);

const sheet = await loadImage(resolve(sourcePath));
const loop = layoutLoopStrip(sheet, manifest.frames);
const loopOut = join(outPvfx, "ice-frost-armor.png");
writeFileSync(loopOut, loop.toBuffer("image/png"));
console.log(`wrote ${loopOut} (${FRAME_COUNT}×${CELL_W}×${CELL_H})`);

console.log(
  "spell icon: node scripts/assets/build-frost-armor-spell-icon.mjs <same sheet> [manifest]",
);

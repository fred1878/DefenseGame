/**
 * Split PVFX Foundry `shadow/shadow-bolt` lit grid export into defense sheets:
 * - flight: manifest frames 0–7 (loop, impact boundary at 560 ms / frame 8)
 * - impact: manifest frames 8–17 (one-shot; frame 18 is empty tail)
 *
 * Usage:
 *   node scripts/assets/slice-pvfx-shadow-bolt.mjs <source-sprite-sheet.png> [manifest.json]
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FLIGHT_FRAMES = 8;
const IMPACT_FRAMES = 10;
const CELL_W = 112;
const CELL_H = 56;
const FRAME_MS = 70;

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, "../../public/assets/combat/fx/pvfx");

function layoutFrames(source, manifestFrames, start, count) {
  const cells = manifestFrames.slice(start, start + count);
  const sheetW = CELL_W * count;
  const canvas = createCanvas(sheetW, CELL_H);
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    const { x, y, width, height } = cell.sheet;
    if (width !== CELL_W || height !== CELL_H) {
      throw new Error(
        `unexpected cell size frame ${cell.frame}: ${width}x${height}`,
      );
    }
    ctx.drawImage(source, x, y, width, height, i * CELL_W, 0, width, height);
  }
  return canvas;
}

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error(
    "Usage: node scripts/assets/slice-pvfx-shadow-bolt.mjs <sprite-sheet.png> [manifest.json]",
  );
  process.exit(1);
}

const manifestPath =
  process.argv[3] ?? join(dirname(resolve(sourcePath)), "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.program !== "shadow/shadow-bolt") {
  throw new Error(`unexpected manifest program: ${manifest.program}`);
}
if (
  manifest.source_size?.[0] !== CELL_W ||
  manifest.source_size?.[1] !== CELL_H
) {
  throw new Error(`unexpected source_size: ${manifest.source_size}`);
}
if (manifest.frames[FLIGHT_FRAMES]?.frame !== FLIGHT_FRAMES) {
  throw new Error(`expected impact at manifest frame ${FLIGHT_FRAMES}`);
}
const impactMs = FLIGHT_FRAMES * FRAME_MS;
console.log(
  `shadow-bolt: flight frames 0-${FLIGHT_FRAMES - 1}, impact from frame ${FLIGHT_FRAMES} (${impactMs} ms)`,
);

const sheet = await loadImage(resolve(sourcePath));
const flight = layoutFrames(sheet, manifest.frames, 0, FLIGHT_FRAMES);
const impact = layoutFrames(
  sheet,
  manifest.frames,
  FLIGHT_FRAMES,
  IMPACT_FRAMES,
);

const flightOut = join(outDir, "projectiles-shadow-bolt-flight.png");
const impactOut = join(outDir, "projectiles-shadow-bolt-impact.png");
writeFileSync(flightOut, flight.toBuffer("image/png"));
writeFileSync(impactOut, impact.toBuffer("image/png"));
console.log(`wrote ${flightOut} (${FLIGHT_FRAMES}×${CELL_W}×${CELL_H})`);
console.log(`wrote ${impactOut} (${IMPACT_FRAMES}×${CELL_W}×${CELL_H})`);

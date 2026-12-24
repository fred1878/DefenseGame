import fs from "node:fs";
import path from "node:path";
import { decodePng } from "./wall-sentry-fix/png-lib.mjs";

// Validate every wall-defense strip listed in sprite-sheet-index.json:
//   - the PNG is frames * frameSize wide and frameSize tall;
//   - every frame is a frameSize cell with hard alpha (0 or 255);
//   - every frame uses at most 12 opaque colours;
//   - every frame's opaque silhouette fits inside 24x24 px.
//
// Run from the repo root:
//   node tools/wall-defense-art/build-sprite-index.mjs

const INDEX = "tools/wall-defense-art/sprite-sheet-index.json";
const index = JSON.parse(fs.readFileSync(INDEX, "utf8"));
const { frameSize } = index;
const MAX_COLORS = 12;
const MAX_SILHOUETTE = 24;

let errors = 0;
let files = 0;
let frames = 0;

function fail(file, message) {
  console.error(`${file}: ${message}`);
  errors += 1;
}

function checkFrame(file, frameIndex, data, width) {
  const cells = new Set();
  let minX = frameSize;
  let minY = frameSize;
  let maxX = -1;
  let maxY = -1;
  let softAlpha = 0;
  for (let y = 0; y < frameSize; y++) {
    for (let x = 0; x < frameSize; x++) {
      const i = (y * width + frameIndex * frameSize + x) * 4;
      const a = data[i + 3];
      if (a === 0) continue;
      if (a !== 255) softAlpha += 1;
      cells.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const tag = `frame ${frameIndex}`;
  if (softAlpha > 0) {
    fail(file, `${tag}: ${softAlpha} pixel(s) with alpha other than 0 or 255`);
  }
  if (cells.size === 0) {
    fail(file, `${tag}: empty frame`);
    return;
  }
  if (cells.size > MAX_COLORS) {
    fail(file, `${tag}: ${cells.size} opaque colours (max ${MAX_COLORS})`);
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w > MAX_SILHOUETTE || h > MAX_SILHOUETTE) {
    fail(
      file,
      `${tag}: silhouette ${w}x${h} (max ${MAX_SILHOUETTE}x${MAX_SILHOUETTE})`,
    );
  }
}

for (const sheet of index.sheets) {
  for (const tier of sheet.tiers ?? [null]) {
    for (const direction of sheet.directions) {
      for (const [clip, info] of Object.entries(sheet.clips)) {
        const file = path.join(
          sheet.root,
          sheet.filePattern
            .replace("{tier}", tier ?? "")
            .replace("{direction}", direction)
            .replace("{clip}", clip),
        );
        const key = tier
          ? `${tier}/${direction}_${clip}`
          : `${direction}_${clip}`;
        const expectedFrames = sheet.frameOverrides?.[key] ?? info.frames;
        if (!fs.existsSync(file)) {
          fail(file, "missing file");
          continue;
        }
        const png = decodePng(fs.readFileSync(file));
        files += 1;
        if (
          png.w !== expectedFrames * frameSize ||
          png.h !== frameSize
        ) {
          fail(
            file,
            `dimensions ${png.w}x${png.h} expected ${expectedFrames * frameSize}x${frameSize}`,
          );
          continue;
        }
        for (let f = 0; f < expectedFrames; f++) {
          frames += 1;
          checkFrame(file, f, png.data, png.w);
        }
      }
    }
  }
}

if (errors) {
  console.error(`${errors} problem(s) across ${files} strip(s)`);
  process.exit(1);
}
console.log(
  `sprite sheet index: ${files} strips, ${frames} frames match size, alpha, colour and silhouette rules`,
);

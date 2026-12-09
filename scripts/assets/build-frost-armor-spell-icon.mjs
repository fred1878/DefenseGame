#!/usr/bin/env node
/**
 * Build `public/assets/spells/icons/frost_armor.png` from PVFX frost-armor:
 * 60×64 source frame at 1:1 in a 64×64 cell (no smooth downscale), centered
 * shield inside the ice shell, quantize to 8 opaque RGB colors.
 *
 *   node scripts/assets/build-frost-armor-spell-icon.mjs \\
 *     <pvfx-sprite-sheet.png> [manifest.json]
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyQuantizedToCanvas,
  countOpaqueColors,
  medianCutPalette,
  quantizeImageData,
} from "./quantize-spell-icon.mjs";

const CELL_W = 60;
const CELL_H = 64;
const ICON_SIZE = 64;
/** Loop mid-frame: full carapace with feet and crown. */
const ICON_FRAME = 8;

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const outIcon = join(root, "public/assets/spells/icons/frost_armor.png");
const palettePath = join(
  root,
  "scripts/data/frost-armor-spell-icon-palette.json",
);
const BG = [15, 12, 25];
const SHIELD_FILL = [26, 44, 75];
const SHIELD_EDGE = [86, 134, 184];

function trimRect(bounds) {
  const [left, top, right, bottom] = bounds;
  return { left, top, w: right - left, h: bottom - top };
}

function frameCanvas(source, frame) {
  const cell = createCanvas(CELL_W, CELL_H);
  const ctx = cell.getContext("2d");
  ctx.fillStyle = `rgb(${BG.join(",")})`;
  ctx.fillRect(0, 0, CELL_W, CELL_H);
  const { x, y, width, height } = frame.sheet;
  const trim = trimRect(frame.trim_bounds);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    source,
    x,
    y,
    width,
    height,
    trim.left,
    trim.top,
    width,
    height,
  );
  return cell;
}

/** Classic heater shield — reads at spell-bar size inside the PVFX oval void. */
function paintCenterShield(ctx) {
  const ox = 22;
  const oy = 20;
  const rows = [
    "..########..",
    ".##########.",
    "############",
    "############",
    ".##########.",
    "..########..",
    "...######...",
    "....####....",
    ".....##.....",
  ];
  ctx.imageSmoothingEnabled = false;
  for (let row = 0; row < rows.length; row += 1) {
    const line = rows[row];
    for (let col = 0; col < line.length; col += 1) {
      if (line[col] !== "#") continue;
      const px = ox + col;
      const py = oy + row;
      const edge = col === 0 || col === line.length - 1;
      const [r, g, b] = edge ? SHIELD_EDGE : SHIELD_FILL;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function spellIconFromFrame(frameCell) {
  const icon = createCanvas(ICON_SIZE, ICON_SIZE);
  const ctx = icon.getContext("2d");
  ctx.fillStyle = `rgb(${BG.join(",")})`;
  ctx.fillRect(0, 0, ICON_SIZE, ICON_SIZE);
  const dx = Math.floor((ICON_SIZE - CELL_W) / 2);
  const dy = 0;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(frameCell, dx, dy);
  paintCenterShield(ctx);
  return icon;
}

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error(
    "Usage: node scripts/assets/build-frost-armor-spell-icon.mjs <sprite-sheet.png> [manifest.json]",
  );
  process.exit(1);
}

const manifestPath =
  process.argv[3] ?? join(dirname(resolve(sourcePath)), "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.program !== "ice/frost-armor") {
  throw new Error(`unexpected manifest program: ${manifest.program}`);
}
const frame = manifest.frames[ICON_FRAME];
if (!frame || frame.frame !== ICON_FRAME) {
  throw new Error(`missing manifest frame ${ICON_FRAME}`);
}

const seedPalette = JSON.parse(readFileSync(palettePath, "utf8"));
const sheet = await loadImage(resolve(sourcePath));
const iconCanvas = spellIconFromFrame(frameCanvas(sheet, frame));
const ctx = iconCanvas.getContext("2d");
const imageData = ctx.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
const palette = medianCutPalette(imageData, 8, seedPalette);
const quantized = quantizeImageData(imageData, palette, {
  opaqueBackground: BG,
});
applyQuantizedToCanvas(iconCanvas, imageData, quantized);

const finalData = ctx.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
const colors = countOpaqueColors(finalData).size;
if (colors > 8) {
  throw new Error(`frost_armor icon has ${colors} opaque RGB colors (max 8)`);
}
writeFileSync(outIcon, iconCanvas.toBuffer("image/png"));
console.log(
  `wrote ${outIcon} (PVFX frame ${ICON_FRAME}, ${colors} opaque RGB colors)`,
);

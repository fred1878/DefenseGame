#!/usr/bin/env node
/**
 * Check the hero clip placement tables in `src/content/playerSpriteSheets.ts`
 * against the packed sheets under `public/assets/sprites/hero/`.
 *
 * For every clip row and frame it measures the hero body the same way the
 * tables were made: erode the opaque mask by 2 px, dilate the solid core back
 * by 3 px inside the opaque pixels (alpha > 128, so raised blades and spell
 * effects fall away), then take the row median of the foot line (bottom + 1) and the body
 * height (bottom - top + 1). Prints the per-clip table, including the foot
 * spread across the frames, and exits 1 when a declared fraction disagrees
 * with the sheet.
 *
 * Run: node scripts/assets/validate-hero-clip-metrics.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const SOURCE = path.join(ROOT, "src/content/playerSpriteSheets.ts");
const DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];
const ERODE_RADIUS = 2;
const DILATE_RADIUS = 3;
const ALPHA_THRESHOLD = 128;
const TOLERANCE = 0.01;

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`missing ${marker} in playerSpriteSheets.ts`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error(`unclosed ${marker}`);
}

function parseClips(source) {
  const match = /PLAYER_ANIM_CLIPS\s*=\s*\[([^\]]+)\]/.exec(source);
  if (!match) throw new Error("missing PLAYER_ANIM_CLIPS");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function parseCells(source) {
  const block = blockAfter(source, "PLAYER_SHEET_CELL_BY_CLIP");
  return Object.fromEntries(
    [...block.matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]),
  );
}

function parseFiles(source) {
  const block = blockAfter(source, "PLAYER_SHEET_FILE_BY_CLIP");
  return Object.fromEntries(
    [...block.matchAll(/(\w+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]),
  );
}

function parseFrames(source) {
  const block = blockAfter(source, "PLAYER_ANIM_SPEC");
  const out = {};
  for (const m of block.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    const frames = /frames:\s*(\d+)/.exec(m[2]);
    if (frames) out[m[1]] = Number(frames[1]);
  }
  return out;
}

function parseFractionTable(source, marker) {
  const block = blockAfter(source, marker);
  const out = {};
  for (const m of block.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    const row = {};
    for (const entry of m[2].matchAll(/(\w+):\s*([\d.]+)\s*\/\s*(\d+)/g)) {
      row[entry[1]] = Number(entry[2]) / Number(entry[3]);
    }
    out[m[1]] = row;
  }
  return out;
}

function frameCount(frames, clip, dir) {
  if (clip === "attack" && dir === "w") return 7;
  return frames[clip];
}

/** One morphed cell: dilate (`grow`) or erode along a row or column. */
function morphCell(src, width, height, x, y, radius, grow, horizontal) {
  let value = grow ? 0 : 1;
  for (let d = -radius; d <= radius; d += 1) {
    const nx = horizontal ? x + d : x;
    const ny = horizontal ? y : y + d;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
      if (!grow) return 0;
      continue;
    }
    const bit = src[ny * width + nx];
    if (grow) value |= bit;
    else value &= bit;
  }
  return value;
}

/** One separable pass of the square-kernel morph over a whole mask. */
function morphPass(src, width, height, radius, grow, horizontal) {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      out[y * width + x] = morphCell(
        src,
        width,
        height,
        x,
        y,
        radius,
        grow,
        horizontal,
      );
    }
  }
  return out;
}

/** Erode or dilate a boolean mask with a square kernel (separable passes). */
function morph(mask, width, height, radius, grow) {
  const rows = morphPass(mask, width, height, radius, grow, true);
  return morphPass(rows, width, height, radius, grow, false);
}

/** Foot line and body height (px from cell top) of one frame's solid core. */
function measureFrame(alpha, sheetColumns, cell, row, column) {
  const mask = new Uint8Array(cell * cell);
  for (let y = 0; y < cell; y += 1) {
    for (let x = 0; x < cell; x += 1) {
      const sx = column * cell + x;
      const sy = row * cell + y;
      mask[y * cell + x] = alpha[sy * sheetColumns * cell + sx] > 0 ? 1 : 0;
    }
  }
  let core = morph(mask, cell, cell, ERODE_RADIUS, false);
  core = morph(core, cell, cell, DILATE_RADIUS, true);
  for (let i = 0; i < core.length; i += 1) core[i] &= mask[i];
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < cell; y += 1) {
    for (let x = 0; x < cell; x += 1) {
      if (!core[y * cell + x]) continue;
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) throw new Error(`empty frame at row ${row} column ${column}`);
  return { foot: bottom + 1, height: bottom - top + 1 };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const fmt = (value) => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};
const fraction = (value, cell) => `${fmt(value)}/${cell}`;

const source = readFileSync(SOURCE, "utf8");
const clips = parseClips(source);
const cells = parseCells(source);
const files = parseFiles(source);
const frames = parseFrames(source);
const declaredFoot = parseFractionTable(source, "PLAYER_CLIP_FOOT_FRACTION");
const declaredHeight = parseFractionTable(
  source,
  "PLAYER_CLIP_BODY_HEIGHT_FRACTION",
);
const publicRoot = path.join(ROOT, "public/assets");

const rows = [];
let mismatches = 0;
for (const clip of clips) {
  const cell = cells[clip];
  const file = files[clip];
  if (!cell || !file) {
    throw new Error(`missing cell or file for clip ${clip}`);
  }
  const image = await loadImage(path.join(publicRoot, file));
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
  const alpha = new Uint8Array(image.width * image.height);
  for (let i = 0; i < alpha.length; i += 1) {
    alpha[i] = pixels[i * 4 + 3] > ALPHA_THRESHOLD ? 255 : 0;
  }
  const sheetColumns = Math.floor(image.width / cell);
  if (image.height !== DIRS.length * cell) {
    throw new Error(
      `${file}: height ${image.height} is not ${DIRS.length} rows of ${cell}`,
    );
  }
  if (image.width !== sheetColumns * cell) {
    throw new Error(`${file}: width ${image.width} is not whole ${cell} cells`);
  }
  for (const [rowIndex, dir] of DIRS.entries()) {
    const count = frameCount(frames, clip, dir);
    const feet = [];
    const heights = [];
    for (let column = 0; column < count; column += 1) {
      const measured = measureFrame(
        alpha,
        sheetColumns,
        cell,
        rowIndex,
        column,
      );
      feet.push(measured.foot);
      heights.push(measured.height);
    }
    const foot = median(feet);
    const height = median(heights);
    const footOk =
      declaredFoot[clip]?.[dir] !== undefined &&
      Math.abs(declaredFoot[clip][dir] - foot / cell) <= TOLERANCE;
    const heightOk =
      declaredHeight[clip]?.[dir] !== undefined &&
      Math.abs(declaredHeight[clip][dir] - height / cell) <= TOLERANCE;
    if (!footOk || !heightOk) mismatches += 1;
    rows.push({
      clip,
      dir,
      count,
      foot: fraction(foot, cell),
      footRange: `${fmt(Math.min(...feet))}–${fmt(Math.max(...feet))}`,
      height: fraction(height, cell),
      status: footOk && heightOk ? "ok" : "MISMATCH",
      declaredFoot: declaredFoot[clip]?.[dir],
      declaredHeight: declaredHeight[clip]?.[dir],
    });
  }
}

console.log(
  "| clip | dir | frames | foot (median) | foot range | body height | status |",
);
console.log("|---|---|---|---|---|---|---|");
for (const row of rows) {
  console.log(
    `| ${row.clip} | ${row.dir} | ${row.count} | ${row.foot} | ${row.footRange} | ${row.height} | ${row.status} |`,
  );
}
if (mismatches > 0) {
  console.error(
    `\n${mismatches} clip/facing entries disagree with the sheets.`,
  );
  process.exit(1);
}
console.log(`\nAll ${rows.length} clip/facing entries match the sheets.`);

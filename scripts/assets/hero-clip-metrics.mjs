/**
 * Shared hero clip sheet measurements for the validator and the review sheet.
 *
 * Reads the clip tables in `src/content/playerSpriteSheets.ts`, loads every
 * packed hero sheet under `public/assets/sprites/hero/`, and measures each
 * frame's solid body the same way the tables were made: erode the opaque mask
 * by 2 px, dilate the solid core back by 3 px inside the opaque pixels
 * (alpha > 128, so raised blades and spell effects fall away).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const SOURCE = path.join(ROOT, "src/content/playerSpriteSheets.ts");
export const PUBLIC_ROOT = path.join(ROOT, "public/assets");
export const DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];
export const ERODE_RADIUS = 2;
export const DILATE_RADIUS = 3;
export const ALPHA_THRESHOLD = 128;
export const TOLERANCE = 0.01;
/** Clips whose feet move during the clip and have a per-frame foot table. */
export const MOVING_CLIPS = ["walk", "run", "runAttack", "dash", "castInstant"];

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
  throw new Error(`unclosed ${marker} in playerSpriteSheets.ts`);
}

export function parseClips(source) {
  const match = /PLAYER_ANIM_CLIPS\s*=\s*\[([^\]]+)\]/.exec(source);
  if (!match) throw new Error("missing PLAYER_ANIM_CLIPS");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

export function parseCells(source) {
  const block = blockAfter(source, "PLAYER_SHEET_CELL_BY_CLIP");
  return Object.fromEntries(
    [...block.matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]),
  );
}

export function parseFiles(source) {
  const block = blockAfter(source, "PLAYER_SHEET_FILE_BY_CLIP");
  return Object.fromEntries(
    [...block.matchAll(/(\w+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]),
  );
}

export function parseFrames(source) {
  const block = blockAfter(source, "PLAYER_ANIM_SPEC");
  const out = {};
  for (const m of block.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    const frames = /frames:\s*(\d+)/.exec(m[2]);
    if (frames) out[m[1]] = Number(frames[1]);
  }
  return out;
}

export function parseFractionTable(source, marker) {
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

export function parseNumberTable(source, marker) {
  const block = blockAfter(source, marker);
  const out = {};
  for (const m of block.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    const row = {};
    for (const entry of m[2].matchAll(/(\w+):\s*(\d+)/g)) {
      row[entry[1]] = Number(entry[2]);
    }
    out[m[1]] = row;
  }
  return out;
}

export function parseFrameFootTable(source) {
  const block = blockAfter(source, "PLAYER_CLIP_FRAME_FOOT_PX");
  const out = {};
  for (const clipMatch of block.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    const rows = {};
    for (const dirMatch of clipMatch[2].matchAll(/(\w+):\s*\[([^\]]*)\]/g)) {
      rows[dirMatch[1]] = dirMatch[2]
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map(Number);
    }
    out[clipMatch[1]] = rows;
  }
  return out;
}

export function parsePlayerSheetData(source = readFileSync(SOURCE, "utf8")) {
  return {
    clips: parseClips(source),
    cells: parseCells(source),
    files: parseFiles(source),
    frames: parseFrames(source),
    declaredFoot: parseFractionTable(source, "PLAYER_CLIP_FOOT_FRACTION"),
    declaredHeight: parseFractionTable(
      source,
      "PLAYER_CLIP_BODY_HEIGHT_FRACTION",
    ),
    declaredFrameFoot: parseFrameFootTable(source),
    contactFrames: parseNumberTable(
      source,
      "PLAYER_MELEE_CONTACT_FRAME_BY_CLIP",
    ),
  };
}

export function frameCount(frames, clip, dir) {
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

/**
 * Foot line, body height and solid-body box (cell px) of one frame's core.
 * `foot` is the row below the bottom core pixel; `box` is left/top/width/height.
 */
function buildMask(alpha, sheetColumns, cell, row, column) {
  const mask = new Uint8Array(cell * cell);
  for (let y = 0; y < cell; y += 1) {
    for (let x = 0; x < cell; x += 1) {
      const sx = column * cell + x;
      const sy = row * cell + y;
      mask[y * cell + x] = alpha[sy * sheetColumns * cell + sx] > 0 ? 1 : 0;
    }
  }
  return mask;
}

function coreBounds(core, cell) {
  let top = -1;
  let bottom = -1;
  let left = cell;
  let right = -1;
  for (let y = 0; y < cell; y += 1) {
    for (let x = 0; x < cell; x += 1) {
      if (!core[y * cell + x]) continue;
      if (top < 0) top = y;
      bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  return { top, bottom, left, right };
}

export function measureFrame(alpha, sheetColumns, cell, row, column) {
  const mask = buildMask(alpha, sheetColumns, cell, row, column);
  let core = morph(mask, cell, cell, ERODE_RADIUS, false);
  core = morph(core, cell, cell, DILATE_RADIUS, true);
  for (let i = 0; i < core.length; i += 1) core[i] &= mask[i];
  const { top, bottom, left, right } = coreBounds(core, cell);
  if (top < 0) throw new Error(`empty frame at row ${row} column ${column}`);
  return {
    foot: bottom + 1,
    height: bottom - top + 1,
    top,
    bottom,
    left,
    right,
    box: {
      x: left,
      y: top,
      w: right - left + 1,
      h: bottom - top + 1,
    },
  };
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export const fmt = (value) => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};
export const fraction = (value, cell) => `${fmt(value)}/${cell}`;

/**
 * Load every packed sheet and measure every row/frame. Returns the parsed
 * tables plus one row per clip/facing with per-frame measurements and medians.
 */
export async function measureSheets({
  source = readFileSync(SOURCE, "utf8"),
  publicRoot = PUBLIC_ROOT,
} = {}) {
  const data = parsePlayerSheetData(source);
  const rows = [];
  for (const clip of data.clips) {
    const cell = data.cells[clip];
    const file = data.files[clip];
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
      throw new Error(
        `${file}: width ${image.width} is not whole ${cell} cells`,
      );
    }
    for (const [rowIndex, dir] of DIRS.entries()) {
      const count = frameCount(data.frames, clip, dir);
      const frameMeasures = [];
      for (let column = 0; column < count; column += 1) {
        frameMeasures.push({
          index: column,
          ...measureFrame(alpha, sheetColumns, cell, rowIndex, column),
        });
      }
      const feet = frameMeasures.map((frame) => frame.foot);
      const heights = frameMeasures.map((frame) => frame.height);
      rows.push({
        clip,
        dir,
        cell,
        count,
        frames: frameMeasures,
        foot: median(feet),
        height: median(heights),
        footMin: Math.min(...feet),
        footMax: Math.max(...feet),
      });
    }
  }
  return { ...data, rows };
}

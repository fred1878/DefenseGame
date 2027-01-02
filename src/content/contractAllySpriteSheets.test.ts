import { readFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import {
  CONTRACT_ALLY_ANIM_CLIPS,
  CONTRACT_ALLY_DIRECTIONS,
  CONTRACT_ALLY_SHEET_CELL,
  CONTRACT_ALLY_SPRITE_IDS,
} from "./contractAllySprites";

const ROOT = "public/assets/sprites/allies";
const CLIP_COLUMNS: Record<(typeof CONTRACT_ALLY_ANIM_CLIPS)[number], number> =
  {
    idle: 4,
    walk: 8,
    attack: 8,
  };
const TOP_MARGIN = 2;
const ALPHA = 128;

function isHealFxRgb(r: number, g: number, b: number): boolean {
  if (g >= 180 && r >= 200 && b <= 230) return true;
  if (g >= 140 && r >= 180 && b < 180) return true;
  if (r >= 230 && g >= 200 && b >= 160) return true;
  if (g >= 200 && r >= 240 && b <= 150) return true;
  return false;
}

type FrameScan = {
  top: number;
  bottom: number;
  strayPixels: number;
};

function opaqueAt(
  data: Uint8ClampedArray,
  width: number,
  x0: number,
  y0: number,
  x: number,
  y: number,
): boolean {
  return data[((y0 + y) * width + (x0 + x)) * 4 + 3]! >= ALPHA;
}

function verticalExtents(
  data: Uint8ClampedArray,
  width: number,
  cell: number,
  x0: number,
  y0: number,
): { top: number; bottom: number } {
  let top = cell;
  let bottom = -1;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (!opaqueAt(data, width, x0, y0, x, y)) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { top, bottom };
}

function cardinalNeighborCount(
  data: Uint8ClampedArray,
  width: number,
  cell: number,
  x0: number,
  y0: number,
  x: number,
  y: number,
): number {
  let neighbors = 0;
  if (x > 0 && opaqueAt(data, width, x0, y0, x - 1, y)) neighbors++;
  if (x < cell - 1 && opaqueAt(data, width, x0, y0, x + 1, y)) neighbors++;
  if (y > 0 && opaqueAt(data, width, x0, y0, x, y - 1)) neighbors++;
  if (y < cell - 1 && opaqueAt(data, width, x0, y0, x, y + 1)) neighbors++;
  return neighbors;
}

function countIsolatedPixels(
  data: Uint8ClampedArray,
  width: number,
  cell: number,
  x0: number,
  y0: number,
): number {
  let strayPixels = 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (!opaqueAt(data, width, x0, y0, x, y)) continue;
      if (cardinalNeighborCount(data, width, cell, x0, y0, x, y) === 0) {
        strayPixels++;
      }
    }
  }
  return strayPixels;
}

function scanFrame(
  data: Uint8ClampedArray,
  width: number,
  col: number,
  row: number,
): FrameScan {
  const cell = CONTRACT_ALLY_SHEET_CELL;
  const x0 = col * cell;
  const y0 = row * cell;
  const { top, bottom } = verticalExtents(data, width, cell, x0, y0);
  const strayPixels = countIsolatedPixels(data, width, cell, x0, y0);
  return { top, bottom, strayPixels };
}

function topRowViolation(
  data: Uint8ClampedArray,
  width: number,
  col: number,
  row: number,
  allyId: string,
  clip: string,
): number {
  const cell = CONTRACT_ALLY_SHEET_CELL;
  const x0 = col * cell;
  const y0 = row * cell;
  let minBad = cell;
  for (let y = 0; y < TOP_MARGIN; y++) {
    for (let x = 0; x < cell; x++) {
      const i = ((y0 + y) * width + (x0 + x)) * 4;
      if (data[i + 3]! < ALPHA) continue;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      if (
        clip === "attack" &&
        allyId === "chapel-medic" &&
        isHealFxRgb(r, g, b)
      ) {
        continue;
      }
      minBad = Math.min(minBad, y);
    }
  }
  return minBad;
}

function expectFrameMargins(
  scan: FrameScan,
  data: Uint8ClampedArray,
  width: number,
  col: number,
  row: number,
  label: string,
  allyId: string,
  clip: string,
): void {
  expect(scan.bottom, label).toBeGreaterThanOrEqual(0);
  if (scan.bottom < 0) return;
  const badTop = topRowViolation(data, width, col, row, allyId, clip);
  expect(badTop, `${label} clips top`).toBeGreaterThanOrEqual(TOP_MARGIN);
  if (clip === "attack" && allyId === "chapel-medic") return;
  expect(scan.strayPixels, label).toBe(0);
}

function expectIdleFootLine(feet: number[], direction: string): void {
  if (feet.length === 0) return;
  const sorted = [...feet].sort((a, b) => a - b);
  const line = sorted[Math.floor(sorted.length / 2)]!;
  for (const [col, foot] of feet.entries()) {
    expect(
      Math.abs(foot - line),
      `${direction} idle f${col} foot bob`,
    ).toBeLessThanOrEqual(2);
  }
}

function validateSheetRows(
  data: Uint8ClampedArray,
  width: number,
  columns: number,
  allyId: string,
  clip: string,
): void {
  for (let row = 0; row < CONTRACT_ALLY_DIRECTIONS.length; row++) {
    const direction = CONTRACT_ALLY_DIRECTIONS[row]!;
    const feet: number[] = [];
    for (let col = 0; col < columns; col++) {
      const scan = scanFrame(data, width, col, row);
      const label = `${direction} f${col}`;
      expectFrameMargins(scan, data, width, col, row, label, allyId, clip);
      if (scan.bottom >= 0) feet.push(scan.bottom);
    }
    if (clip === "idle") expectIdleFootLine(feet, direction);
  }
}

async function assertContractAllySheet(
  file: string,
  columns: number,
  allyId: string,
  clip: string,
): Promise<void> {
  const img = await loadImage(readFileSync(file));
  expect(img.width).toBe(columns * CONTRACT_ALLY_SHEET_CELL);
  expect(img.height).toBe(
    CONTRACT_ALLY_DIRECTIONS.length * CONTRACT_ALLY_SHEET_CELL,
  );
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  validateSheetRows(data, img.width, columns, allyId, clip);
}

describe("contract ally packed sheets", () => {
  for (const allyId of CONTRACT_ALLY_SPRITE_IDS) {
    for (const clip of CONTRACT_ALLY_ANIM_CLIPS) {
      const file = `${ROOT}/${allyId}/${allyId}-${clip}_8dir.png`;
      const columns = CLIP_COLUMNS[clip];

      it(`${file}: 96px grid and safe top margin`, async () => {
        await assertContractAllySheet(file, columns, allyId, clip);
      });
    }
  }
});

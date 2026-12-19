import { readFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { facingFrame, structureRowFrames } from "./structureAssets";

/**
 * The four facings of a siege engine are separate renders, each centred in its
 * own cell, so nothing in the sheet stops one of them standing on a different
 * line than the rest. A row that sits a few pixels high reads as a floating
 * engine when the turret turns, which is what the back row did: its loaded
 * bucket hangs below its wheels, so cutting the row to its lowest pixel lifted
 * the wheels. `cut-siege-sheets.py` shifts that row back down (`hang`); this test
 * keeps every row's wheels on the one line.
 */
const SHEETS = [
  { key: "structure_catapult", file: "catapult.png", cell: 96 },
  { key: "structure_catapult_l2", file: "catapult_l2.png", cell: 72 },
] as const;

const ROOT = "public/assets/structures";

/** Lowest opaque row of every frame of a sheet, by facing row (S, E, N, W). */
async function rowBottoms(key: string, file: string, cell: number) {
  const img = await loadImage(readFileSync(`${ROOT}/${file}`));
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  const bottom = (x: number, y: number) =>
    data[(y * img.width + x) * 4 + 3]! >= 128;
  const rows: number[][] = [];
  for (let row = 0; row < 4; row++) {
    const bottoms: number[] = [];
    for (let step = 0; step < structureRowFrames(key); step++) {
      // Phaser numbers a sheet's frames across its columns, so a frame index
      // turns back into a cell with the column count of the sheet.
      const f0 = facingFrame(key, row, step);
      const col = f0 % structureRowFrames(key);
      expect(Math.floor(f0 / structureRowFrames(key)), `frame ${f0}`).toBe(row);
      let lowest = -1;
      for (let y = (row + 1) * cell - 1; y >= row * cell && lowest < 0; y--) {
        for (let x = col * cell; x < (col + 1) * cell; x++) {
          if (bottom(x, y)) {
            lowest = y - row * cell;
            break;
          }
        }
      }
      bottoms.push(lowest);
    }
    rows.push(bottoms);
  }
  return rows;
}

/** The line a row's frames stand on: the bottom most frames share. */
function groundLine(bottoms: number[]): number {
  const counts = new Map<number, number>();
  for (const y of bottoms) counts.set(y, (counts.get(y) ?? 0) + 1);
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0] - b[0],
  )[0]![0];
}

describe("siege engine facings", () => {
  for (const { key, file, cell } of SHEETS) {
    it(`${file}: all four facings stand on one ground line`, async () => {
      const rows = await rowBottoms(key, file, cell);
      const lines = rows.map(groundLine);
      expect(
        new Set(lines).size,
        `rows S/E/N/W end on ${lines.join("/")}`,
      ).toBe(1);
      // The wheels reach the bottom of the cell's art, not the top of it.
      expect(lines[0]).toBeGreaterThan(cell / 2);
    });

    it(`${file}: the back row's bucket hangs below its wheels, nothing else does`, async () => {
      const rows = await rowBottoms(key, file, cell);
      const line = groundLine(rows[0]!);
      for (const [row, bottoms] of rows.entries()) {
        for (const y of bottoms) {
          // Row 2 (N) carries the loaded bucket: it may hang, the others may not.
          const hang = row === 2 ? 4 : 0;
          expect(
            y,
            `row ${row} frame bottom ${y} against line ${line}`,
          ).toBeLessThanOrEqual(line + hang);
        }
      }
    });
  }
});

import { describe, expect, it } from "vitest";
import {
  paintWearFrame,
  paintWearTile,
  type PixelCanvas,
  WEAR_TILE_PX,
} from "./structureWearPixels";

function canvas(width: number, height: number): PixelCanvas {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function painted(c: PixelCanvas): number {
  let n = 0;
  for (let i = 3; i < c.data.length; i += 4) if (c.data[i]! > 0) n++;
  return n;
}

describe("structure wear pixels", () => {
  it("paints more marks as the stage worsens, deterministically", () => {
    const counts = ([1, 2, 3] as const).map((stage) => {
      const c = canvas(64, 64);
      paintWearTile(c, stage, 5, 0, 0);
      const again = canvas(64, 64);
      paintWearTile(again, stage, 5, 0, 0);
      expect(Array.from(again.data)).toEqual(Array.from(c.data));
      return painted(c);
    });
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[1]).toBeGreaterThan(counts[0]!);
    expect(counts[2]).toBeGreaterThan(counts[1]!);
  });

  it("varies the marks with the seed", () => {
    const a = canvas(64, 64);
    const b = canvas(64, 64);
    paintWearTile(a, 2, 1, 0, 0);
    paintWearTile(b, 2, 2, 0, 0);
    expect(Array.from(a.data)).not.toEqual(Array.from(b.data));
  });

  it("keeps marks inside their tile and the buffer", () => {
    const c = canvas(128, 64);
    paintWearTile(c, 3, 9, 64, 0);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        expect(c.data[(y * 128 + x) * 4 + 3]).toBe(0);
      }
    }
    expect(painted(c)).toBeGreaterThan(0);
    // Offsets partly outside the buffer are clipped, not written out of range.
    const edge = canvas(64, 64);
    paintWearTile(edge, 3, 9, -20, 40);
    paintWearTile(edge, 3, 9, 50, -30);
    paintWearTile(edge, 2, 9, 200, 200);
  });

  it("tiles marks across a multi-tile frame", () => {
    const one = canvas(WEAR_TILE_PX, WEAR_TILE_PX);
    paintWearFrame(one, 3, 4, 0, 0, WEAR_TILE_PX, WEAR_TILE_PX);
    const big = canvas(128, 128);
    paintWearFrame(big, 3, 4, 0, 0, 128, 128);
    expect(painted(big)).toBeGreaterThan(painted(one) * 3);
    // Each quadrant of the 2x2 frame carries marks.
    for (const [qx, qy] of [
      [0, 0],
      [64, 0],
      [0, 64],
      [64, 64],
    ]) {
      let n = 0;
      for (let y = qy!; y < qy! + 64; y++) {
        for (let x = qx!; x < qx! + 64; x++) {
          if (big.data[(y * 128 + x) * 4 + 3]! > 0) n++;
        }
      }
      expect(n).toBeGreaterThan(0);
    }
  });

  it("paints frames at an offset inside a sheet", () => {
    const sheet = canvas(64, 128);
    paintWearFrame(sheet, 1, 4, 0, 64, 64, 64);
    let top = 0;
    for (let i = 3; i < 64 * 64 * 4; i += 4) if (sheet.data[i]! > 0) top++;
    expect(top).toBe(0);
    expect(painted(sheet)).toBeGreaterThan(0);
  });
});

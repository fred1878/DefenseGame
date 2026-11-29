import { describe, expect, it } from "vitest";
import { defenseTileCenter } from "../../config/defense";
import {
  clampFortifyCenterY,
  fortifyZoom,
  worldToFieldTile,
} from "./fortifyGeometry";

describe("fortifyGeometry", () => {
  it("worldToFieldTile inverts defenseTileCenter", () => {
    for (const [tx, ty] of [
      [0, 0],
      [4, 9],
      [8, 21],
    ] as const) {
      const c = defenseTileCenter(tx, ty);
      expect(worldToFieldTile(c.x, c.y)).toEqual({ tileX: tx, tileY: ty });
      expect(worldToFieldTile(c.x + 31, c.y - 31)).toEqual({
        tileX: tx,
        tileY: ty,
      });
    }
  });

  it("points just outside the field give out-of-range tiles", () => {
    const c = defenseTileCenter(0, 0);
    expect(worldToFieldTile(c.x - 40, c.y).tileX).toBe(-1);
  });

  it("zoom fits the width and caps at 1.25", () => {
    expect(fortifyZoom(540, 576)).toBeCloseTo(0.9375);
    expect(fortifyZoom(2000, 576)).toBe(1.25);
  });

  it("clamps the camera centre inside the field", () => {
    expect(clampFortifyCenterY(-9999, 800, 1, 704)).toBe(-304);
    expect(clampFortifyCenterY(9999, 800, 1, 704)).toBe(304);
    expect(clampFortifyCenterY(10, 800, 1, 704)).toBe(10);
    expect(clampFortifyCenterY(500, 2000, 1, 704)).toBe(0);
  });
});

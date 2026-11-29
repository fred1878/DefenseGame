import { describe, expect, it } from "vitest";
import { blockedRegionEdges, hatchTile, overlayTiles } from "./fortifyOverlay";

describe("overlayTiles", () => {
  it("maps placement verdicts to overlay kinds", () => {
    const terrain = [
      "outOfBand",
      "rock",
      "heroClearing",
      null,
      null,
      null,
    ] as const;
    const placing = [null, null, null, "overlap", null, "totalCap"] as const;
    expect(overlayTiles(terrain, placing, (i) => i === 4)).toEqual([
      "outside",
      "blocked",
      "blocked",
      "invalid",
      "occupied",
      "invalid",
    ]);
  });

  it("with nothing armed only the terrain decides", () => {
    expect(overlayTiles([null, "rock"], null, () => false)).toEqual([
      "free",
      "blocked",
    ]);
  });
});

describe("blockedRegionEdges", () => {
  it("outlines a 2x1 blocked region with 6 edges and no inner seam", () => {
    // 3x2 grid, blocked at (0,0) and (1,0).
    const tiles = overlayTiles(
      ["rock", "rock", null, null, null, null],
      null,
      () => false,
    );
    const edges = blockedRegionEdges(tiles, 3);
    expect(edges).toHaveLength(6);
    expect(edges).not.toContainEqual({ tileX: 0, tileY: 0, side: "e" });
    expect(edges).not.toContainEqual({ tileX: 1, tileY: 0, side: "w" });
  });
});

describe("hatchTile", () => {
  it("draws strokes that stay inside the tile", () => {
    const lines: number[][] = [];
    const g = {
      lineBetween: (...p: number[]) => lines.push(p),
    } as unknown as Parameters<typeof hatchTile>[0];
    hatchTile(g, 10, 20, 64, 16);
    expect(lines).toHaveLength(7);
    for (const [x1, y1, x2, y2] of lines) {
      for (const x of [x1!, x2!]) expect(x >= 10 && x <= 74).toBe(true);
      for (const y of [y1!, y2!]) expect(y >= 20 && y <= 84).toBe(true);
    }
  });
});

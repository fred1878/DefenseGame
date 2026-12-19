import { describe, expect, it } from "vitest";
import {
  wallLinkMasks,
  WALL_LINK,
  WALL_LINK_ALL,
  WALL_LINK_HORIZONTAL,
  WALL_LINK_VERTICAL,
  type WallTile,
  wallTileKey,
  wallVariantPasses,
} from "./wallConnections";

function wall(tileX: number, tileY: number): WallTile {
  return { typeId: "palisade", tileX, tileY };
}

function stone(tileX: number, tileY: number): WallTile {
  return { typeId: "wall", tileX, tileY };
}

function maskOf(tiles: readonly WallTile[], tile: WallTile): number {
  return wallLinkMasks(tiles).get(wallTileKey(tile.tileX, tile.tileY)) ?? 0;
}

describe("wallLinkMasks", () => {
  it("links a wall to the palisades it shares an edge with", () => {
    const centre = wall(4, 5);
    expect(maskOf([centre], centre)).toBe(0);
    expect(maskOf([centre, wall(5, 5)], centre)).toBe(WALL_LINK.east);
    expect(maskOf([centre, wall(3, 5)], centre)).toBe(WALL_LINK.west);
    expect(maskOf([centre, wall(4, 4)], centre)).toBe(WALL_LINK.north);
    expect(maskOf([centre, wall(4, 6)], centre)).toBe(WALL_LINK.south);
  });

  it("makes a corner for two adjacent sides, a T for three and a cross for four", () => {
    const centre = wall(4, 5);
    expect(maskOf([centre, wall(5, 5), wall(4, 6)], centre)).toBe(
      WALL_LINK.east | WALL_LINK.south,
    );
    expect(maskOf([centre, wall(5, 5), wall(3, 5), wall(4, 6)], centre)).toBe(
      WALL_LINK.east | WALL_LINK.west | WALL_LINK.south,
    );
    expect(
      maskOf([centre, wall(5, 5), wall(3, 5), wall(4, 6), wall(4, 4)], centre),
    ).toBe(WALL_LINK_ALL);
  });

  it("never links across a diagonal", () => {
    const centre = wall(4, 5);
    expect(maskOf([centre, wall(5, 4), wall(3, 6)], centre)).toBe(0);
  });

  it("links walls of different tiers, but nothing else", () => {
    const stone: WallTile = { typeId: "palisade", tileX: 4, tileY: 5 };
    expect(maskOf([stone, wall(5, 5)], stone)).toBe(WALL_LINK.east);
    // A turret or a trap on the next tile is not a wall: no wall into it.
    for (const typeId of [
      "arrow_turret",
      "ballista",
      "spike_trap",
      "tar_pit",
      "powder_keg",
    ] as const) {
      expect(maskOf([stone, { typeId, tileX: 5, tileY: 5 }], stone)).toBe(0);
    }
  });

  it("links the wall type with palisades and with itself", () => {
    const stoneWall = stone(4, 5);
    expect(maskOf([stoneWall, wall(5, 5)], stoneWall)).toBe(WALL_LINK.east);
    expect(maskOf([stoneWall, stone(5, 5)], stoneWall)).toBe(WALL_LINK.east);
    // The palisade sees the stone wall too, so a run joins from both sides.
    expect(maskOf([wall(4, 5), stone(5, 5)], wall(4, 5))).toBe(WALL_LINK.east);
    // Nothing else joins a stone wall either.
    expect(maskOf([stoneWall, stone(5, 4)], stoneWall)).toBe(0);
  });

  it("keys one mask per wall tile", () => {
    const masks = wallLinkMasks([wall(1, 1), wall(2, 1), wall(1, 1)]);
    expect(masks.size).toBe(2);
    expect(masks.get("1,1")).toBe(WALL_LINK.east);
    expect(masks.get("2,1")).toBe(WALL_LINK.west);
  });
});

describe("wallVariantPasses", () => {
  const tile = { w: 64, h: 64 };
  // The L2 fence's leg is 18 px wide, so a horizontal wall at a corner reaches
  // half of that (9 px) past the middle.
  const legWidth = 18;

  it("draws a straight run whole, in its one orientation", () => {
    for (const [mask, orientation] of [
      [WALL_LINK_HORIZONTAL, "horizontal"],
      [WALL_LINK_VERTICAL, "vertical"],
    ] as const) {
      expect(wallVariantPasses(mask, tile, legWidth)).toEqual([
        { orientation, clip: null },
      ]);
    }
  });

  it("cuts a corner into an L instead of crossing the two walls", () => {
    expect(
      wallVariantPasses(WALL_LINK.east | WALL_LINK.south, tile, legWidth),
    ).toEqual([
      // The horizontal wall reaches the leg's far edge (32 - 9), so the corner
      // closes on it instead of ending halfway through.
      { orientation: "horizontal", clip: { x: 23, y: 0, w: 41, h: 64 } },
      // The leg still stops at the middle.
      { orientation: "vertical", clip: { x: 0, y: 32, w: 64, h: 32 } },
    ]);
    // The other corner: the same, mirrored.
    const west = wallVariantPasses(
      WALL_LINK.west | WALL_LINK.north,
      tile,
      legWidth,
    );
    expect(west[0]?.clip).toEqual({ x: 0, y: 0, w: 41, h: 64 });
    expect(west[1]?.clip).toEqual({ x: 0, y: 0, w: 64, h: 32 });
  });

  it("cuts only the single-sided wall of a T", () => {
    expect(
      wallVariantPasses(
        WALL_LINK.east | WALL_LINK.west | WALL_LINK.south,
        tile,
        legWidth,
      ),
    ).toEqual([
      // The run passes straight through; the leg stops at the middle.
      { orientation: "horizontal", clip: null },
      { orientation: "vertical", clip: { x: 0, y: 32, w: 64, h: 32 } },
    ]);
  });

  it("keeps both walls whole for a four-way connector", () => {
    expect(wallVariantPasses(WALL_LINK_ALL, tile, legWidth)).toEqual([
      { orientation: "horizontal", clip: null },
      { orientation: "vertical", clip: null },
    ]);
  });

  it("draws nothing extra for an isolated wall", () => {
    expect(wallVariantPasses(0, tile, legWidth)).toHaveLength(0);
  });
});

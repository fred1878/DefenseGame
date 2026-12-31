import { describe, expect, it } from "vitest";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import {
  adventureDecorNames,
  adventurePatchTilesetPath,
  adventureThemeName,
  buildPatchVertices,
  edgeFrameDecor,
  expandPropSpriteVariants,
  propInstanceVariation,
  scatterAdventureDecor,
  adventureVergeExtraSprites,
  scatterVergeDecor,
  vergeShadeColor,
  wangIndexFromVertices,
} from "./adventureDecor";
import { adventureCameraScroll, adventureWorldRect } from "./adventureWorld";
import { buildAdventureWangGrid, smoothPolyline } from "./adventureWangGrid";
import { adventureMapLayout } from "./adventureLayout";

const forest: AdventureMapDef = {
  id: "fixture-forest",
  locationLabel: "Fixture",
  spawnZones: ["north"],
  tileset: "assets/adventure/tilesets/forest.webp",
  propSprites: ["assets/adventure/props/mossy_boulder.webp"],
};

describe("adventure decor helpers", () => {
  it("maps theme paths and ignores unknown tilesets", () => {
    expect(adventureThemeName(undefined)).toBeNull();
    expect(adventureThemeName("assets/other.webp")).toBeNull();
    expect(adventurePatchTilesetPath(undefined)).toBeNull();
    expect(
      adventurePatchTilesetPath("assets/adventure/tilesets/forest.webp"),
    ).toBe("assets/adventure/tilesets/forest_patch.webp");
    expect(adventureDecorNames(undefined)).toEqual([]);
    expect(
      adventureDecorNames("assets/adventure/tilesets/unknown.webp"),
    ).toEqual([]);
    expect(adventureDecorNames(forest.tileset).length).toBeGreaterThan(3);
  });

  it("builds patch vertices and clears trail corners", () => {
    const trail = [
      [0, 15],
      [0, 0],
    ];
    const verts = buildPatchVertices("seed-a", 2, 2, trail);
    expect(verts).toHaveLength(3);
    expect(wangIndexFromVertices(verts, 0, 0)).toBeGreaterThanOrEqual(0);
    const cleared = buildPatchVertices("seed-a", 2, 2, [
      [15, 15],
      [15, 15],
    ]);
    expect(cleared.flat().every((v) => v === 0)).toBe(true);
  });

  it("scatters decor off trails, props and anchors, and skips maps without a theme", () => {
    const trail = Array.from({ length: 8 }, () => Array<number>(8).fill(0));
    trail[0]![0] = 15;
    const none = scatterAdventureDecor({
      map: { id: "plain", locationLabel: "Plain", spawnZones: [] },
      origin: { x: 0, y: 0 },
      cols: 8,
      rows: 8,
      tile: 32,
      trail,
      props: [],
      anchors: [],
    });
    expect(none).toEqual([]);
    const placed = scatterAdventureDecor({
      map: forest,
      origin: { x: 0, y: 0 },
      cols: 8,
      rows: 8,
      tile: 32,
      trail,
      props: [{ x: 80, y: 80, w: 40, h: 40 }],
      anchors: [{ x: 200, y: 200 }],
    });
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.every((item) => item.key.length > 0)).toBe(true);

    const blocked = scatterAdventureDecor({
      map: forest,
      origin: { x: 0, y: 0 },
      cols: 4,
      rows: 4,
      tile: 32,
      trail: Array.from({ length: 4 }, () => Array<number>(4).fill(15)),
      props: [],
      anchors: [],
    });
    expect(blocked).toEqual([]);
  });

  it("frames edges and skips trail tiles and maps without prop sprites", () => {
    const trail = Array.from({ length: 6 }, () => Array<number>(6).fill(0));
    trail[0]![0] = 4;
    const edges = edgeFrameDecor({
      map: forest,
      origin: { x: 0, y: 0 },
      cols: 6,
      rows: 6,
      tile: 32,
      trail,
    });
    expect(edges.length).toBeGreaterThan(0);
    expect(
      edgeFrameDecor({
        map: { id: "bare", locationLabel: "Bare", spawnZones: [] },
        origin: { x: 0, y: 0 },
        cols: 6,
        rows: 6,
        tile: 32,
        trail,
      }),
    ).toEqual([]);
  });
});

describe("adventure world camera", () => {
  it("keeps unsized maps on the stage and centres sized maps", () => {
    const plain = adventureWorldRect();
    expect(plain.w).toBeGreaterThan(400);
    const small = adventureWorldRect({
      id: "small",
      locationLabel: "Small",
      spawnZones: [],
      size: { cols: 12, rows: 12 },
    });
    expect(small.w).toBe(384);
    const scroll = adventureCameraScroll(small, {
      x: small.x + 10,
      y: small.y + 10,
    });
    expect(scroll).toEqual({ x: 0, y: 0 });
    const big = adventureWorldRect({
      id: "big",
      locationLabel: "Big",
      spawnZones: [],
      size: { cols: 40, rows: 36 },
    });
    const followed = adventureCameraScroll(big, {
      x: big.x + 20,
      y: big.y + big.h - 20,
    });
    expect(followed.x).toBeLessThan(0);
    expect(followed.y).toBeGreaterThan(0);
  });

  it("smooths short and long polylines", () => {
    expect(smoothPolyline([{ x: 0, y: 0 }])).toHaveLength(1);
    expect(
      smoothPolyline([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toHaveLength(2);
    expect(
      smoothPolyline([
        { x: 0, y: 0 },
        { x: 2, y: 1 },
        { x: 4, y: 0 },
      ]).length,
    ).toBeGreaterThan(3);
  });
});

describe("wang default trails", () => {
  it("handles empty zones, coincident points and a start on the right", () => {
    const empty = {
      id: "empty",
      locationLabel: "Empty",
      spawnZones: [],
      playerStart: { x: 0.5, y: 0.5 },
    };
    expect(
      buildAdventureWangGrid(empty, adventureMapLayout(empty)).length,
    ).toBeGreaterThan(0);
    const right = {
      id: "right",
      locationLabel: "Right",
      spawnZones: ["north"],
      playerStart: { x: 0.9, y: 0.8 },
      zonePositions: { north: { x: 0.9, y: 0.8 } },
    };
    expect(
      buildAdventureWangGrid(right, adventureMapLayout(right))
        .flat()
        .some((n) => n > 0),
    ).toBe(true);
  });
});

describe("stage 3 feature variety", () => {
  it("varies decor scale (0.7..1.4), flipX, tint and clusters items", () => {
    const trail = Array.from({ length: 16 }, () => Array<number>(16).fill(0));
    const placed = scatterAdventureDecor({
      map: forest,
      origin: { x: 0, y: 0 },
      cols: 16,
      rows: 16,
      tile: 32,
      trail,
      props: [],
      anchors: [],
    });
    expect(placed.length).toBeGreaterThan(10);
    expect(placed.every((p) => p.scale >= 0.7 && p.scale <= 1.4)).toBe(true);
    const scales = new Set(placed.map((p) => Math.round(p.scale * 100)));
    expect(scales.size).toBeGreaterThan(3);
    expect(placed.some((p) => p.flipX)).toBe(true);
    expect(placed.some((p) => !p.flipX)).toBe(true);
    expect(new Set(placed.map((p) => p.tint)).size).toBeGreaterThan(3);
  });

  it("expands prop sprite variants and scales obstacle hitboxes deterministically", () => {
    const expanded = expandPropSpriteVariants([
      "assets/adventure/props/mossy_boulder.webp",
    ]);
    expect(expanded).toContain("assets/adventure/props/mossy_boulder_2.webp");
    const v0 = propInstanceVariation("fixture-scale", 0);
    const v1 = propInstanceVariation("fixture-scale", 1);
    expect(v0.scale).toBeGreaterThanOrEqual(0.8);
    expect(v0.scale).toBeLessThanOrEqual(1.25);
    expect(v0).toEqual(propInstanceVariation("fixture-scale", 0));
    expect(v0.scale).not.toBe(v1.scale);
    const map: AdventureMapDef = {
      id: "fixture-scale",
      locationLabel: "Fixture Scale",
      spawnZones: ["north"],
      props: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }],
    };
    const layout = adventureMapLayout(map);
    expect(layout.props[0]!.w).toBeCloseTo(492 * 0.1 * v0.scale, 5);
  });
});

describe("stage 4 extreme map shapes and camera follow", () => {
  it("handles long narrow horizontal, long narrow vertical and 50x50+ multi-screen maps", () => {
    const narrowWide = adventureWorldRect({
      id: "narrow-wide",
      locationLabel: "Narrow Wide",
      spawnZones: [],
      size: { cols: 74, rows: 12 },
    });
    expect(narrowWide.w).toBe(74 * 32);
    expect(narrowWide.h).toBe(12 * 32);
    // Vertically centred (scrollY = 0), horizontally scrollable
    const sWide = adventureCameraScroll(narrowWide, {
      x: narrowWide.x + narrowWide.w - 40,
      y: narrowWide.y + narrowWide.h / 2,
    });
    expect(sWide.y).toBe(0);
    expect(sWide.x).toBeGreaterThan(500);

    const narrowTall = adventureWorldRect({
      id: "narrow-tall",
      locationLabel: "Narrow Tall",
      spawnZones: [],
      size: { cols: 12, rows: 62 },
    });
    const sTall = adventureCameraScroll(narrowTall, {
      x: narrowTall.x + narrowTall.w / 2,
      y: narrowTall.y + narrowTall.h - 40,
    });
    expect(sTall.x).toBe(0);
    expect(sTall.y).toBeGreaterThan(500);

    const huge = adventureWorldRect({
      id: "huge-battle",
      locationLabel: "Huge Battle",
      spawnZones: [],
      size: { cols: 52, rows: 50 },
    });
    const sHuge = adventureCameraScroll(huge, {
      x: huge.x + huge.w - 40,
      y: huge.y + huge.h - 40,
    });
    expect(sHuge.x).toBeGreaterThan(400);
    expect(sHuge.y).toBeGreaterThan(400);
  });
});

describe("scatterVergeDecor", () => {
  it("returns empty when padCols and padRows are both 0", () => {
    expect(
      scatterVergeDecor({
        map: {
          id: "full",
          locationLabel: "Full",
          spawnZones: [],
          tileset: "assets/adventure/tilesets/road.webp",
          propSprites: ["assets/adventure/props/pine_stump.webp"],
        },
        origin: { x: 24, y: 164 },
        cols: 20,
        rows: 22,
        padCols: 0,
        padRows: 0,
        tile: 32,
      }),
    ).toEqual({ border: [], props: [], decor: [], landmarks: [] });
  });

  it("places themed border, props, decor and peeking landmarks outside the playable rect", () => {
    const origin = { x: 24, y: 300 };
    const cols = 16;
    const rows = 10;
    const tile = 32;
    const res = scatterVergeDecor({
      map: {
        id: "narrow-verge",
        locationLabel: "Narrow",
        spawnZones: [],
        tileset: "assets/adventure/tilesets/road.webp",
        propSprites: ["assets/adventure/props/pine_stump.webp"],
      },
      origin,
      cols,
      rows,
      padCols: 3,
      padRows: 4,
      tile,
    });
    expect(res.border.length).toBeGreaterThan(0);
    expect(res.props.length).toBeGreaterThan(0);
    expect(res.decor.length).toBeGreaterThan(0);
    expect(res.landmarks.length).toBeGreaterThan(0);

    expect(vergeShadeColor("assets/adventure/tilesets/waterfront.webp")).toBe(
      0x041721,
    );
    expect(vergeShadeColor(undefined)).toBe(0x07100c);
    expect(
      adventureVergeExtraSprites("assets/adventure/tilesets/road.webp").some(
        (s) => s.includes("hedgerow_bush"),
      ),
    ).toBe(true);
    expect(adventureVergeExtraSprites(undefined)).toEqual([]);

    // Vertical-only verge (padRows = 0, padCols > 0)
    const vertical = scatterVergeDecor({
      map: {
        id: "tall-verge",
        locationLabel: "Tall",
        spawnZones: [],
        tileset: "assets/adventure/tilesets/stone_underground.webp",
      },
      origin,
      cols: 12,
      rows: 30,
      padCols: 2,
      padRows: 0,
      tile,
    });
    expect(vertical.border.length).toBeGreaterThan(0);
    expect(vertical.landmarks.length).toBeGreaterThan(0);

    // Also handles a map with no propSprites and no tileset
    const empty = scatterVergeDecor({
      map: { id: "bare", locationLabel: "Bare", spawnZones: [] },
      origin,
      cols: 6,
      rows: 6,
      padCols: 1,
      padRows: 1,
      tile,
    });
    expect(empty).toEqual({ border: [], props: [], decor: [], landmarks: [] });
  });
});

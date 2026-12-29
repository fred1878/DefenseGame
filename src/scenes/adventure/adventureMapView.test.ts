import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import {
  ADVENTURE_MAP_RECT as MAP,
  adventureMapLayout,
} from "./adventureLayout";
import {
  adventurePropKey,
  adventureTilesetKey,
  maskAdventureMapArt,
} from "./adventureMapView";
import { buildAdventureWangGrid } from "./adventureWangGrid";

describe("maskAdventureMapArt", () => {
  it("clips with a context-focused Mask filter under WebGL", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("fillRoundedRect")[0]).toEqual([
      MAP.x,
      MAP.y,
      MAP.w,
      MAP.h,
      28,
    ]);
    expect(img.callsTo("enableFilters")).toHaveLength(1);
    expect(img.filtersFocusContext).toBe(true);
    expect(img.callsTo("setMask")).toHaveLength(0);
  });

  it("falls back to a geometry mask when filters are unavailable", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    img.filters = null;
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("createGeometryMask")).toHaveLength(1);
    expect(img.callsTo("setMask")).toHaveLength(1);
  });
});

describe("adventure tileset & prop keys", () => {
  it("produces stable shared texture keys", () => {
    expect(adventureTilesetKey("assets/adventure/tilesets/forest.webp")).toBe(
      "adv_ts_assets_adventure_tilesets_forest_webp",
    );
    expect(adventurePropKey("assets/adventure/props/mossy_boulder.webp")).toBe(
      "adv_prop_assets_adventure_props_mossy_boulder_webp",
    );
  });
});

describe("buildAdventureWangGrid", () => {
  it("marks upper-terrain trail tiles along start -> center -> spawnZone", () => {
    const map = {
      id: "adv-test",
      locationLabel: "Test",
      spawnZones: ["north"],
      zonePositions: { north: { x: 0.5, y: 0.12 } },
      playerStart: { x: 0.16, y: 0.86 },
    };
    const layout = adventureMapLayout(map);
    const grid = buildAdventureWangGrid(map, layout, 16, 21);
    expect(grid).toHaveLength(21);
    expect(grid[0]).toHaveLength(16);
    // Center tile should be full upper terrain (15)
    expect(grid[10]![8]).toBe(15);
    // Far top-left corner should be pure lower terrain (0)
    expect(grid[0]![0]).toBe(0);
  });
});

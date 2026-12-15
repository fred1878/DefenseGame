import { describe, expect, it, vi } from "vitest";
import type { DataStore } from "../../core/data/DataStore";
import type { TownBuildingDef } from "../../core/data/townBuildingTypes";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { TownIsoBuildingTier } from "../../world/townIso/townIsoTypes";
import { TOWN_ISO_STAGES } from "../../world/townIso/townIsoStageData";
import { TownIsoWorld } from "./TownIsoWorld";
import {
  spawnTownBuildingControls,
  type TownBuildingView,
} from "./TownBuildings";
import { collectTownUiTapTargets } from "./TownSceneE2E";
import type { TownOverlays } from "./TownOverlays";

const hall: TownIsoBuildingTier = {
  key: "market_hall",
  dx: 0,
  dy: 0,
  footprint: [5, 7],
};
const market: TownBuildingDef = {
  label: "Night Market",
  width: 64,
  height: 64,
  opensShop: "trader",
};
const view = (tier: TownIsoBuildingTier): TownBuildingView => ({
  tier,
  plate: { name: "Night Market", action: "Trader", level: 1, maxLevel: 3 },
});

describe("G2 town helper branches", () => {
  it("stops a world build for a stage with no data", () => {
    const scene = fakeScene();
    const world = new TownIsoWorld(asScene(scene));

    world.build(99 as never, null);

    expect(world.stage).toBe(99);
  });

  it("skips scenery rows whose sprite key is missing", () => {
    const scene = fakeScene();
    const world = new TownIsoWorld(asScene(scene));
    const data = {
      ...TOWN_ISO_STAGES[0]!,
      scenery: [["__missing_sprite__", 0, 0, 0]],
    };

    (world as unknown as { buildScenery(data: unknown): void }).buildScenery(
      data,
    );

    expect(scene.made("image")).toHaveLength(0);
  });

  it("uses the fallback frame for a building tier with no sprite", () => {
    const scene = fakeScene({
      textures: ["uipart_da-plate-gold", "uipart_da-plate-grey"],
    });
    const [control] = spawnTownBuildingControls(
      asScene(scene),
      { market },
      {
        buildingDisplayScale: 1,
        slots: [{ buildingId: "market", x: 97.2, y: 732 }],
      },
      { viewFor: () => view(hall), onTap: vi.fn() },
    );

    expect(() =>
      control!.update(view({ ...hall, key: "__missing_sprite__" })),
    ).not.toThrow();
  });

  it("skips a header target that has no screen rectangle", () => {
    const store = { townBuildings: {} } as unknown as DataStore;
    const overlays = {
      collectE2eTapTargets: () => undefined,
    } as unknown as TownOverlays;

    const targets = collectTownUiTapTargets(store, new Map(), overlays, [
      ["header", {} as Phaser.GameObjects.GameObject],
    ]);

    expect(targets).toEqual({});
  });
});

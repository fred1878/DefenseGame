import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import { fakeGameObject } from "../../test/fakeScene";
import { useStructuresFixture } from "../../test/structuresFixture";
import { paintRoutePreview } from "./fortifyRoutePaint";
import { computeFortifyRoutePreview } from "./fortifyRoutePreview";

useStructuresFixture();

const registry = {
  get: () => undefined,
} as unknown as Phaser.Data.DataManager;

describe("fortifyRoutePaint", () => {
  it("draws dashed lines, spawn dots, breach markers, and choke highlights", () => {
    const cfg = getStructuresConfig();
    const structures: PlacedStructure[] = [
      { uid: "p1", typeId: "palisade", tileX: 3, tileY: 10, level: 1, hp: 120 },
      {
        uid: "t1",
        typeId: "spike_trap",
        tileX: 4,
        tileY: 10,
        level: 1,
        hp: 0,
        charges: 12,
      },
      { uid: "p2", typeId: "palisade", tileX: 5, tileY: 10, level: 1, hp: 120 },
    ];
    const preview = computeFortifyRoutePreview({ cfg, structures });
    const g = fakeGameObject("graphics");
    paintRoutePreview(g as unknown as Phaser.GameObjects.Graphics, {
      registry,
      preview,
      structures,
      chokeSpikes: new Set(["t1"]),
    });
    expect(g.callsTo("lineBetween").length).toBeGreaterThan(10);
    expect(g.callsTo("fillCircle").length).toBeGreaterThanOrEqual(4); // 3 spawn dots + 1 choke badge
    expect(g.callsTo("strokeRect").length).toBe(1); // choke highlight rect
  });

  it("draws breach circles when routes breach a wall", () => {
    const cfg = getStructuresConfig();
    const structures: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) {
      structures.push({
        uid: `p${x}`,
        typeId: "palisade",
        tileX: x,
        tileY: 10,
        level: 1,
        hp: 120,
      });
    }
    const preview = computeFortifyRoutePreview({ cfg, structures });
    const g = fakeGameObject("graphics");
    paintRoutePreview(g as unknown as Phaser.GameObjects.Graphics, {
      registry,
      preview,
      structures,
      chokeSpikes: new Set(),
    });
    expect(g.callsTo("strokeCircle").length).toBe(3);
  });
});

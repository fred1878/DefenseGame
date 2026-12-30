import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import { fakeGameObject } from "../../test/fakeScene";
import { useStructuresFixture } from "../../test/structuresFixture";
import { paintRoutePreview } from "./fortifyRoutePaint";
import {
  computeFortifyRoutePreview,
  type FortifyRoutePreview,
} from "./fortifyRoutePreview";

useStructuresFixture();

const registry = {
  get: () => undefined,
} as unknown as Phaser.Data.DataManager;

describe("fortifyRoutePaint", () => {
  it("draws dashed lines, spawn dots, choke highlights, on-route trap rings, and skips ruined traps", () => {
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
      {
        uid: "t2",
        typeId: "tar_pit",
        tileX: 4,
        tileY: 12,
        level: 1,
        hp: 0,
        charges: 60,
      },
      {
        uid: "t3",
        typeId: "spike_trap",
        tileX: 4,
        tileY: 14,
        level: 1,
        hp: 0,
        charges: 12,
        ruined: true,
      },
    ];
    const preview = computeFortifyRoutePreview({ cfg, structures });
    const g = fakeGameObject("graphics");
    paintRoutePreview(g as unknown as Phaser.GameObjects.Graphics, {
      registry,
      preview: {
        ...preview,
        isGhostPreview: true,
        trapsOnRoute: new Set(["t1", "t2", "t3"]),
      },
      structures,
      chokeSpikes: new Set(["t1"]),
    });
    expect(g.callsTo("lineBetween").length).toBeGreaterThan(10);
    expect(g.callsTo("fillCircle").length).toBeGreaterThanOrEqual(4); // 3 spawn dots + 1 choke badge
    expect(g.callsTo("strokeRect").length).toBe(2); // 1 choke highlight + 1 on-route trap ring (ruined skipped)
  });

  it("draws breach circles when routes breach a wall and handles degenerate segments", () => {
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
    const degenerate: FortifyRoutePreview = {
      ...preview,
      lanes: [
        ...preview.lanes,
        {
          spawn: { x: 0, y: 0 },
          goal: { x: 0, y: 0 },
          path: [{ x: 0, y: 0 }],
          lengthPx: 0,
          baselinePx: 1,
          breach: null,
        },
        {
          spawn: { x: 0, y: 0 },
          goal: { x: 0, y: 0 },
          path: [
            { x: 0, y: 0 },
            { x: 0.1, y: 0.1 },
          ],
          lengthPx: 0,
          baselinePx: 1,
          breach: null,
        },
      ],
    };
    const g = fakeGameObject("graphics");
    paintRoutePreview(g as unknown as Phaser.GameObjects.Graphics, {
      registry,
      preview: degenerate,
      structures,
      chokeSpikes: new Set(),
    });
    expect(g.callsTo("strokeCircle").length).toBe(3);
  });
});

import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { structureWorldRect } from "../../structures/structureRuntime";
import type { StructureTypeId } from "../../structures/structureTypes";
import { fakeGameObject } from "../../test/fakeScene";
import { useStructuresFixture } from "../../test/structuresFixture";
import { type RangePaint, paintRangePreview } from "./fortifyFieldPaint";

useStructuresFixture();

const registry = {
  get: () => undefined,
} as unknown as Phaser.Data.DataManager;

const TILE = { tileX: 6, tileY: 12 };

/** Footprint centre of a type at TILE (the rings all share it). */
function centreOf(typeId: StructureTypeId): { x: number; y: number } {
  return structureWorldRect(
    getStructuresConfig(),
    typeId,
    TILE.tileX,
    TILE.tileY,
  );
}

/** Draw the preview for one type and return `[x, y, radius]` per ring. */
function rings(p: Pick<RangePaint, "typeId" | "level">): number[][] {
  const g = fakeGameObject("graphics");
  paintRangePreview(g as unknown as Phaser.GameObjects.Graphics, {
    registry,
    tile: TILE,
    ...p,
  });
  return g.callsTo("strokeCircle") as number[][];
}

describe("fortify range preview", () => {
  it("draws the catapult burst inside its reach", () => {
    // Reach, dead zone, then the burst, half way up the reachable band.
    const centre = centreOf("catapult");
    expect(rings({ typeId: "catapult", level: 1 })).toEqual([
      [centre.x, centre.y, 420],
      [centre.x, centre.y, 100],
      [centre.x, centre.y - 260, 55],
    ]);
  });

  it("widens the trebuchet burst with its tier", () => {
    const centre = centreOf("catapult");
    const burst = rings({ typeId: "catapult", level: 2 }).at(-1);
    expect(burst).toEqual([centre.x, centre.y - 270, 70]);
  });

  it("keeps two rings on a ballista and one on an arrow turret", () => {
    const ballista = rings({ typeId: "ballista", level: 1 });
    expect(ballista.map((c) => c[2])).toEqual([420, 100]);
    const turret = centreOf("arrow_turret");
    expect(rings({ typeId: "arrow_turret", level: 1 })).toEqual([
      [turret.x, turret.y, 260],
    ]);
  });

  it("draws nothing without a type", () => {
    expect(rings({ typeId: null, level: 1 })).toEqual([]);
  });
});

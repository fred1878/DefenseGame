import { describe, expect, it } from "vitest";
import { defenseTileCenter } from "../config/defense";
import {
  createStructureRuntimes,
  damageStructureRuntime,
  solidStructures,
  structureNavRects,
  structureWorldRect,
} from "./structureRuntime";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";
import type { PlacedStructure } from "./structureTypes";

const placed = (over: Partial<PlacedStructure> = {}): PlacedStructure => ({
  uid: "a",
  typeId: "palisade",
  tileX: 2,
  tileY: 6,
  level: 1,
  hp: 120,
  ...over,
});

useStructuresFixture();

describe("structure runtime", () => {
  it("centres a 1x1 footprint on its tile and a 2x2 on the tile corner", () => {
    const cfg = getStructuresConfig();
    const one = structureWorldRect(cfg, "palisade", 2, 6);
    const tile = defenseTileCenter(2, 6);
    expect(one).toEqual({ x: tile.x, y: tile.y, w: 64, h: 64 });
    const two = structureWorldRect(cfg, "ballista", 2, 6);
    const next = defenseTileCenter(3, 7);
    expect(two.x).toBeCloseTo((tile.x + next.x) / 2);
    expect(two.y).toBeCloseTo((tile.y + next.y) / 2);
    expect([two.w, two.h]).toEqual([128, 128]);
  });

  it("scales footprints with the world scale step", () => {
    const cfg = getStructuresConfig();
    const registry = {
      get: (k: string) => (k === "worldPixelScale" ? 3 : undefined),
    };
    const scaled = structureWorldRect(cfg, "palisade", 0, 0, registry as never);
    expect(scaled.w).toBeGreaterThan(64);
  });

  it("builds runtimes at saved hp; ruins and zero-hp solids load dead", () => {
    const cfg = getStructuresConfig();
    const rts = createStructureRuntimes(cfg, [
      placed({ uid: "a", hp: 60 }),
      placed({ uid: "b", tileX: 3, ruined: true }),
      placed({ uid: "c", tileX: 4, hp: 0 }),
      placed({ uid: "t", typeId: "spike_trap", tileX: 5, hp: 0, charges: 3 }),
    ]);
    expect(rts.map((r) => r.alive)).toEqual([true, false, false, true]);
    expect(rts[0]).toMatchObject({ hp: 60, hpMax: 120, solid: true, index: 0 });
    expect(rts[3]).toMatchObject({ solid: false, charges: 3, chargesMax: 12 });
  });

  it("lists only solids for the nav grid, null once they fell", () => {
    const cfg = getStructuresConfig();
    const rts = createStructureRuntimes(cfg, [
      placed({ uid: "a" }),
      placed({ uid: "t", typeId: "spike_trap", tileX: 3, hp: 0 }),
      placed({ uid: "b", tileX: 4 }),
    ]);
    const solids = solidStructures(rts);
    expect(solids.map((s) => s.uid)).toEqual(["a", "b"]);
    expect(structureNavRects(solids).every((r) => r !== null)).toBe(true);
    damageStructureRuntime(solids[0]!, 9999);
    const rects = structureNavRects(solids);
    expect(rects[0]).toBeNull();
    expect(rects[1]).not.toBeNull();
  });

  it("damage clamps at zero and reports destruction exactly once", () => {
    const cfg = getStructuresConfig();
    const [rt] = createStructureRuntimes(cfg, [placed()]);
    expect(damageStructureRuntime(rt!, 50)).toBe(false);
    expect(rt!.hp).toBe(70);
    expect(damageStructureRuntime(rt!, 0)).toBe(false);
    expect(damageStructureRuntime(rt!, 500)).toBe(true);
    expect(rt!.hp).toBe(0);
    expect(rt!.alive).toBe(false);
    expect(damageStructureRuntime(rt!, 500)).toBe(false);
  });
});

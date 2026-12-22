import { describe, expect, it } from "vitest";
import type { LootConfig } from "../gear/loot";
import { gearFixture } from "../test/gearFixture";
import { rollEncounterLootLine } from "./adventureEncounterLoot";

const catalog = gearFixture();
const loot: LootConfig = {
  inventoryCapacity: 20,
  sellBackPct: 50,
  lostNightGoldPct: 40,
  tables: {
    common: {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
    double: {
      minRolls: 2,
      maxRolls: 2,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
    unique: {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { legendary: 100 } }],
    },
  },
};

describe("rollEncounterLootLine", () => {
  it("skips an unknown table without consuming a roll", () => {
    const result = rollEncounterLootLine(
      { tableId: "missing", rolls: 1, level: 1 },
      { catalog, loot, rng: () => 0 },
    );
    expect(result.drops).toEqual([]);
    expect(result.claimedUniques.size).toBe(0);
  });

  it("rolls the table once per authored roll and keeps claimed uniques", () => {
    const result = rollEncounterLootLine(
      { tableId: "double", rolls: 1, level: 1 },
      {
        catalog,
        loot,
        rng: () => 0,
        claimedUniques: new Set(["already_found"]),
      },
    );
    expect(result.drops).toHaveLength(2);
    expect(result.claimedUniques.has("already_found")).toBe(true);
    expect(result.drops.every((item) => item.uniqueId === undefined)).toBe(
      true,
    );
  });

  it("records a unique drop and leaves it out of the next roll", () => {
    const result = rollEncounterLootLine(
      { tableId: "unique", rolls: 2, level: 6 },
      { catalog, loot, rng: () => 0 },
    );
    expect(result.drops).toHaveLength(2);
    expect(result.drops[0]!.uniqueId).toBe("flamebrand");
    expect(result.drops[1]!.uniqueId).toBeUndefined();
    expect(result.claimedUniques.has("flamebrand")).toBe(true);
  });
});

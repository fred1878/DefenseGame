import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { gearFixture } from "../test/gearFixture";
import { conditionKey } from "./affixConditions";
import { planAffixSplits } from "./affixSplits";
import { firstRollWeightsAt, type LootTable } from "./loot";
import { normalizeSaveGear } from "./saveGear";
import { imprintTrait, salvageTrait } from "./traitSmith";
import { effectiveRarityWeights } from "./traderEffectiveRarity";
import { uniqueCodexEntries } from "./uniqueCodex";

const catalog = gearFixture();

describe("small gear modules", () => {
  it("falls back to the bundled configs on a fresh module", async () => {
    vi.resetModules();
    const consumables = await import("./consumables");
    expect(
      Object.keys(consumables.getConsumablesConfig().items).length,
    ).toBeGreaterThan(0);
    vi.resetModules();
    const gearCatalog = await import("./gearCatalog");
    expect(
      Object.keys(gearCatalog.getGearCatalog().bases).length,
    ).toBeGreaterThan(0);
    vi.resetModules();
    const loot = await import("./loot");
    expect(Object.keys(loot.getLootConfig().tables).length).toBeGreaterThan(0);
  });

  it("skips a zero convert and a zero gain row", () => {
    expect(
      planAffixSplits(
        [{ kind: "convert", to: "fire", pct: 0 }],
        "weapon",
        10,
        () => 1,
      ),
    ).toBeNull();
    expect(
      planAffixSplits(
        [{ kind: "gain", to: "fire", pct: 0, scope: "any" }],
        "weapon",
        10,
        () => 1,
      ),
    ).toBeNull();
  });

  it("keeps a rarity the first-roll multiplier leaves out", () => {
    const table: LootTable = {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 10, magic: 5 } }],
      firstRollRarityMul: { magic: 2 },
    };
    expect(firstRollWeightsAt(table, 1)).toEqual({
      common: 10,
      magic: 10,
      rare: 0,
      epic: 0,
      legendary: 0,
    });
  });

  it("drops a rarity the weights leave out", () => {
    expect(effectiveRarityWeights(catalog, 1, { magic: 1 })).toEqual({
      magic: 1,
    });
  });

  it("keys an above-HP condition", () => {
    expect(conditionKey({ kind: "aboveHpPct", pct: 50 })).toBe("aboveHpPct:50");
  });

  it("keeps an item with no traits field", () => {
    const save = createNewSave();
    const gear = normalizeSaveGear(
      {
        items: [
          {
            uid: 1,
            baseId: "cap",
            rarity: "common",
            itemLevel: 1,
            affixes: [],
          },
        ],
        equipped: {},
      },
      catalog,
    );
    expect(gear.items).toHaveLength(1);
    expect(gear.items[0]?.traits).toBeUndefined();
    expect(save.gear.items).toEqual([]);
  });

  it("refuses an imprint and a salvage for a missing item", () => {
    const save = createNewSave();
    expect(imprintTrait(catalog, save, 999, "hollow")).toBeNull();
    expect(salvageTrait(catalog, save, 999)).toBeNull();
  });

  it("sorts two unfound uniques by rarity and two same-name ones by id", () => {
    const cat = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        a_band: {
          ...catalog.uniques.spark_band!,
          id: "a_band",
          name: "Twin",
          rarity: "magic" as const,
        },
        z_band: {
          ...catalog.uniques.spark_band!,
          id: "z_band",
          name: "Twin",
          rarity: "magic" as const,
        },
        rare_band: {
          ...catalog.uniques.spark_band!,
          id: "rare_band",
          name: "Rare Twin",
          rarity: "rare" as const,
        },
      },
    };
    const save = createNewSave();
    const ids = uniqueCodexEntries(cat, save).map((e) => e.id);
    // Higher rarity first, then the same-name pair by id.
    expect(ids.indexOf("rare_band")).toBeLessThan(ids.indexOf("a_band"));
    expect(ids.indexOf("a_band")).toBeLessThan(ids.indexOf("z_band"));
  });
});

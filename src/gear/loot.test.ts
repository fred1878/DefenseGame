import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { normalizeLoot } from "../core/data/normalizeLoot";
import { gearFixture } from "../test/gearFixture";
import { createUniqueItem, type ItemDraft } from "./itemGen";
import {
  addLootToSave,
  firstRollWeightsAt,
  getLootConfig,
  rarityWeightsAt,
  rollCount,
  rollCountRangeAt,
  rollLoot,
  rollNightDrops,
  setLootConfig,
  type LootConfig,
  type LootTable,
} from "./loot";
import { createRng } from "../core/rng";

const catalog = gearFixture();

function lootRaw(): Record<string, unknown> {
  return {
    inventoryCapacity: 2,
    sellBackPct: 50,
    tables: {
      nightWon: {
        minRolls: 2,
        maxRolls: 2,
        minItemLevelOffset: 0,
        maxItemLevelOffset: 0,
        rarityByLevel: [
          { fromLevel: 5, weights: { rare: 1 } },
          { fromLevel: 1, weights: { common: 1 } },
        ],
      },
    },
  };
}

const draft = (baseId: string): ItemDraft => ({
  baseId,
  rarity: "common",
  itemLevel: 1,
  affixes: [],
});

describe("normalizeLoot", () => {
  it("parses tables and sorts rarity bands by level", () => {
    const loot = normalizeLoot(lootRaw());
    expect(loot.inventoryCapacity).toBe(2);
    expect(loot.tables.nightWon?.rarityByLevel.map((b) => b.fromLevel)).toEqual(
      [1, 5],
    );
  });

  it("rejects bad tables", () => {
    const bad = (mut: (t: Record<string, unknown>) => void) => {
      const raw = lootRaw();
      mut((raw.tables as Record<string, Record<string, unknown>>).nightWon!);
      return () => normalizeLoot(raw);
    };
    expect(bad((t) => (t.maxRolls = 0))).toThrow(/maxRolls/);
    expect(bad((t) => (t.rarityByLevel = []))).toThrow(/rarityByLevel/);
    expect(
      bad((t) => (t.rarityByLevel = [{ fromLevel: 1, weights: { shiny: 1 } }])),
    ).toThrow(/Unknown rarity/);
    expect(() => normalizeLoot({ ...lootRaw(), sellBackPct: "x" })).toThrow();
    expect(bad((t) => (t.rollWeights = [1, 2]))).toThrow(
      /rollWeights must list 1/,
    );
    expect(bad((t) => (t.rollWeights = "x"))).toThrow(/rollWeights/);
    expect(bad((t) => (t.rollWeights = [-1]))).toThrow(
      /rollWeights\[0\] must be >= 0/,
    );
    expect(bad((t) => (t.rollWeights = ["x"]))).toThrow(/rollWeights\[0\]/);
  });

  it("parses optional roll-count weights", () => {
    const raw = lootRaw();
    const t = (raw.tables as Record<string, Record<string, unknown>>).nightWon!;
    t.minRolls = 1;
    t.rollWeights = [3, 1];
    expect(normalizeLoot(raw).tables.nightWon?.rollWeights).toEqual([3, 1]);
    expect(normalizeLoot(lootRaw()).tables.nightWon).not.toHaveProperty(
      "rollWeights",
    );
  });

  it("parses and sorts the roll-count bands", () => {
    const raw = lootRaw();
    const t = (raw.tables as Record<string, Record<string, unknown>>).nightWon!;
    t.rollsByLevel = [
      { fromLevel: 10, minRolls: 3, maxRolls: 5 },
      { fromLevel: 1, minRolls: 2, maxRolls: 3 },
    ];
    expect(normalizeLoot(raw).tables.nightWon?.rollsByLevel).toEqual([
      { fromLevel: 1, minRolls: 2, maxRolls: 3 },
      { fromLevel: 10, minRolls: 3, maxRolls: 5 },
    ]);
    expect(normalizeLoot(lootRaw()).tables.nightWon).not.toHaveProperty(
      "rollsByLevel",
    );
  });

  it("parses the first-roll rarity multipliers", () => {
    const raw = lootRaw();
    const t = (raw.tables as Record<string, Record<string, unknown>>).nightWon!;
    t.firstRollRarityMul = { common: 0.5, magic: 2 };
    expect(normalizeLoot(raw).tables.nightWon?.firstRollRarityMul).toEqual({
      common: 0.5,
      magic: 2,
    });
  });

  it("rejects bad roll bands and rarity multipliers", () => {
    const bad = (mut: (t: Record<string, unknown>) => void) => {
      const raw = lootRaw();
      mut((raw.tables as Record<string, Record<string, unknown>>).nightWon!);
      return () => normalizeLoot(raw);
    };
    expect(bad((t) => (t.rollsByLevel = []))).toThrow(/rollsByLevel/);
    expect(bad((t) => (t.rollsByLevel = "x"))).toThrow(/rollsByLevel/);
    expect(
      bad(
        (t) => (t.rollsByLevel = [{ fromLevel: 1, minRolls: 3, maxRolls: 2 }]),
      ),
    ).toThrow(/maxRolls must be >= minRolls/);
    expect(
      bad(
        (t) =>
          (t.rollsByLevel = [{ fromLevel: 1, minRolls: "x", maxRolls: 2 }]),
      ),
    ).toThrow(/minRolls/);
    expect(bad((t) => (t.firstRollRarityMul = { shiny: 2 }))).toThrow(
      /Unknown rarity/,
    );
    expect(bad((t) => (t.firstRollRarityMul = { rare: -1 }))).toThrow(
      /must be >= 0/,
    );
    expect(
      bad((t) => {
        t.rollWeights = [1, 1];
        t.rollsByLevel = [{ fromLevel: 1, minRolls: 2, maxRolls: 2 }];
      }),
    ).toThrow(/cannot set both/);
  });
});

describe("loot rolls", () => {
  const loot: LootConfig = normalizeLoot(lootRaw());
  const table = loot.tables.nightWon!;

  it("picks the highest band at or below the level; missing rarities weigh 0", () => {
    expect(rarityWeightsAt(table, 0)).toMatchObject({ common: 1, magic: 0 });
    expect(rarityWeightsAt(table, 7)).toMatchObject({ rare: 1, common: 0 });
  });

  it("starts a rarity band at its own level", () => {
    // The level-5 band applies at 5; level 4 still reads the level-1 band.
    expect(rarityWeightsAt(table, 5)).toMatchObject({ rare: 1, common: 0 });
    expect(rarityWeightsAt(table, 4)).toMatchObject({ common: 1, rare: 0 });
  });

  it("rolls the table count at level + offset", () => {
    const drops = rollLoot(catalog, table, 1, createRng(3));
    expect(drops).toHaveLength(2);
    expect(drops.every((d) => d.rarity === "common" && d.itemLevel === 1)).toBe(
      true,
    );
    const high = rollLoot(catalog, table, 6, createRng(3));
    expect(
      high.every((d) => d.rarity === "rare" || d.rarity === "common"),
    ).toBe(true);
    expect(high[0]?.itemLevel).toBe(6);
  });

  it("adds the item-level offset to the level", () => {
    const offsetTable: LootTable = {
      ...table,
      minItemLevelOffset: 2,
      maxItemLevelOffset: 2,
    };
    const drops = rollLoot(catalog, offsetTable, 3, createRng(3));
    expect(drops).toHaveLength(2);
    expect(drops.every((d) => d.itemLevel === 5)).toBe(true);
  });

  it("weights the roll count when rollWeights is set", () => {
    const weighted = {
      ...table,
      minRolls: 1,
      maxRolls: 3,
      rollWeights: [0, 1, 0],
    };
    const rng = createRng(5);
    for (let i = 0; i < 20; i++) expect(rollCount(weighted, rng, 1)).toBe(2);
    const counts = new Set<number>();
    const uniform = { ...table, minRolls: 1, maxRolls: 3 };
    for (let i = 0; i < 60; i++) counts.add(rollCount(uniform, rng, 1));
    expect([...counts].sort()).toEqual([1, 2, 3]);
    expect(rollCount({ ...weighted, rollWeights: [0, 0, 0] }, rng, 1)).toBe(0);
  });

  it("scales the roll count with the level bands", () => {
    const ramped: LootTable = {
      ...table,
      minRolls: 1,
      maxRolls: 1,
      rollsByLevel: [
        { fromLevel: 1, minRolls: 2, maxRolls: 3 },
        { fromLevel: 12, minRolls: 3, maxRolls: 5 },
      ],
    };
    expect(rollCountRangeAt(ramped, 0)).toEqual({ minRolls: 2, maxRolls: 3 });
    expect(rollCountRangeAt(ramped, 11)).toEqual({ minRolls: 2, maxRolls: 3 });
    expect(rollCountRangeAt(ramped, 12)).toEqual({ minRolls: 3, maxRolls: 5 });
    expect(rollCountRangeAt(ramped, 40)).toEqual({ minRolls: 3, maxRolls: 5 });
    // A table without bands keeps its flat min/maxRolls.
    expect(rollCountRangeAt(table, 20)).toEqual({ minRolls: 2, maxRolls: 2 });
    const rng = createRng(9);
    for (let i = 0; i < 20; i++) {
      expect(rollCount(ramped, rng, 1)).toBeGreaterThanOrEqual(2);
      expect(rollCount(ramped, rng, 1)).toBeLessThanOrEqual(3);
      expect(rollCount(ramped, rng, 20)).toBeGreaterThanOrEqual(3);
      expect(rollCount(ramped, rng, 20)).toBeLessThanOrEqual(5);
    }
  });

  it("boosts the first drop's odds at the better rarities", () => {
    const boosted: LootTable = {
      ...table,
      minRolls: 2,
      maxRolls: 2,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 1, magic: 1 } }],
      firstRollRarityMul: { common: 0.5, magic: 2 },
    };
    expect(firstRollWeightsAt(boosted, 1)).toEqual({
      common: 0.5,
      magic: 2,
      rare: 0,
      epic: 0,
      legendary: 0,
    });
    // The first item of each drop rolls the boosted weights, the second the
    // plain band, so the first slot is magic far more often across seeds.
    let firstMagic = 0;
    let secondMagic = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const drops = rollLoot(catalog, boosted, 1, createRng(seed));
      if (drops[0]?.rarity === "magic") firstMagic += 1;
      if (drops[1]?.rarity === "magic") secondMagic += 1;
    }
    expect(firstMagic).toBeGreaterThan(secondMagic);
    expect(firstMagic).toBeGreaterThan(100);
  });

  it("drops nothing when the base pool is empty or the table is missing", () => {
    const empty = { ...catalog, bases: {} };
    expect(rollLoot(empty, table, 1, createRng(1))).toEqual([]);
    expect(rollNightDrops(catalog, false, 1, createRng(1), { loot })).toEqual(
      [],
    );
    expect(
      rollNightDrops(catalog, true, 1, createRng(1), { loot }),
    ).toHaveLength(2);
  });

  it("adds drops to the bag and sells overflow", () => {
    const save = createNewSave();
    save.gold = 10;
    const r = addLootToSave(
      save,
      [draft("cap"), draft("band"), draft("blade"), draft("ghost")],
      catalog,
      loot,
    );
    expect(r.save.gear.items.map((i) => i.baseId)).toEqual(["cap", "band"]);
    expect(r.soldCount).toBe(2);
    expect(r.soldGold).toBe(10);
    expect(r.save.gold).toBe(20);
  });

  it("records a unique drop in the codex", () => {
    const save = createNewSave();
    save.night = 6;
    const r = addLootToSave(
      save,
      [createUniqueItem(catalog, "flamebrand")],
      catalog,
      loot,
    );
    expect(r.save.discoveredUniques).toEqual({ flamebrand: 6 });
  });

  it("records a unique sold because the bag is full", () => {
    const save = createNewSave();
    save.night = 4;
    const r = addLootToSave(
      save,
      [draft("cap"), draft("band"), createUniqueItem(catalog, "flamebrand")],
      catalog,
      loot,
    );
    expect(r.soldCount).toBe(1);
    expect(r.save.gear.items.map((i) => i.baseId)).toEqual(["cap", "band"]);
    expect(r.save.discoveredUniques).toEqual({ flamebrand: 4 });
  });

  it("rerolls a unique the save already carries", () => {
    // Legendary rolls are the fixture's one unique (Flamebrand); an epic roll
    // is a plain item, so a reroll has somewhere to land.
    const table: LootTable = {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 6, weights: { legendary: 1, epic: 3 } }],
    };
    const owned = new Set(["flamebrand"]);
    let sawOwnedUnique = false;
    for (let seed = 1; seed <= 200 && !sawOwnedUnique; seed++) {
      const plain = rollLoot(catalog, table, 6, createRng(seed));
      if (plain[0]?.uniqueId !== "flamebrand") continue;
      sawOwnedUnique = true;
      const rolled = rollLoot(catalog, table, 6, createRng(seed), owned);
      expect(rolled[0]?.uniqueId).not.toBe("flamebrand");
    }
    expect(sawOwnedUnique).toBe(true);
  });

  it("keeps one copy when a night rolls the same unique twice", () => {
    const table: LootTable = {
      minRolls: 2,
      maxRolls: 2,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 6, weights: { legendary: 1 } }],
    };
    // Both rolls are Flamebrand, so the second one becomes a plain legendary
    // rather than handing the player two copies of one unique.
    const rolls = rollLoot(catalog, table, 6, createRng(1));
    expect(rolls).toHaveLength(2);
    expect(rolls.map((d) => d.uniqueId)).toEqual(["flamebrand", undefined]);
    expect(rolls[1]!.rarity).toBe("legendary");
  });

  it("turns an owned unique into a plain drop at the end of a night", () => {
    const raw = lootRaw();
    raw.tables = {
      nightWon: {
        minRolls: 1,
        maxRolls: 1,
        minItemLevelOffset: 0,
        maxItemLevelOffset: 0,
        rarityByLevel: [{ fromLevel: 6, weights: { legendary: 1 } }],
      },
    };
    const nightLoot = normalizeLoot(raw);
    const owned = new Set(["flamebrand"]);
    expect(
      rollNightDrops(catalog, true, 6, createRng(1), { loot: nightLoot }),
    ).toHaveLength(1);
    const drops = rollNightDrops(catalog, true, 6, createRng(1), {
      loot: nightLoot,
      claimedUniques: owned,
    });
    expect(drops).toHaveLength(1);
    expect(drops[0]!.uniqueId).toBeUndefined();
    expect(drops[0]!.rarity).toBe("legendary");
  });

  it("ignores a unique id the catalog does not know", () => {
    // A save from a newer build can name a unique this build no longer has.
    const r = addLootToSave(
      createNewSave(),
      [{ ...draft("cap"), uniqueId: "ghostbrand" }],
      catalog,
      loot,
    );
    expect(r.save.discoveredUniques).not.toHaveProperty("ghostbrand");
  });

  it("uses the active config, falling back to the bundled file", () => {
    expect(getLootConfig().tables.nightWon).toBeDefined();
    setLootConfig(loot);
    expect(getLootConfig()).toBe(loot);
    const r = addLootToSave(createNewSave(), [draft("cap")], catalog);
    expect(r.save.gear.items).toHaveLength(1);
  });
});

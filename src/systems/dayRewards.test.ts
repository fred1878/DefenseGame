import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import type { LootConfig } from "../gear/loot";
import { gearFixture } from "../test/gearFixture";
import { applyDayRewards, applyDayRewardsDetailed } from "./dayRewards";

const base = (): SaveGame => {
  const save = createNewSave();
  save.night = 5;
  save.gold = 100;
  // A fixed seed keeps two base() saves equal across a millisecond tick.
  save.runSeed = 4242;
  return save;
};

describe("applyDayRewards", () => {
  it("adds flat gold and night-scaled gold", () => {
    const flat = applyDayRewards(base(), [{ kind: "gold", amount: 25.4 }]);
    expect(flat.gold).toBe(125);
    const scaled = applyDayRewards(base(), [
      { kind: "gold", amountNightScale: 2.6 },
    ]);
    expect(scaled.gold).toBe(113);
  });

  it("ignores gold lines with no usable amount", () => {
    const save = base();
    expect(applyDayRewards(save, [{ kind: "gold" }])).toBe(save);
    expect(
      applyDayRewards(save, [
        { kind: "gold", amount: 0, amountNightScale: -1 },
      ]),
    ).toBe(save);
    expect(
      applyDayRewards(save, [{ kind: "gold", amountNightScale: "x" }]),
    ).toBe(save);
  });

  it("adds a night buff with default and explicit duration, and extends an existing one", () => {
    const first = applyDayRewards(base(), [
      { kind: "nightBuff", buffId: "wall_repair_boost" },
    ]);
    expect(first.nightBuffs).toEqual([
      { buffId: "wall_repair_boost", nightsLeft: 1 },
    ]);
    const second = applyDayRewards(first, [
      { kind: "nightBuff", buffId: "wall_repair_boost", durationNights: 3 },
      { kind: "nightBuff", buffId: "wall_hp_boost", durationNights: 2.9 },
    ]);
    expect(second.nightBuffs).toEqual([
      { buffId: "wall_repair_boost", nightsLeft: 3 },
      { buffId: "wall_hp_boost", nightsLeft: 2 },
    ]);
    // A shorter duration never lowers the remaining nights.
    const shorter = applyDayRewards(second, [
      { kind: "nightBuff", buffId: "wall_repair_boost", durationNights: 1 },
    ]);
    expect(shorter.nightBuffs?.[0]?.nightsLeft).toBe(3);
  });

  it("ignores a night buff with an empty or missing id", () => {
    const save = base();
    expect(applyDayRewards(save, [{ kind: "nightBuff" }])).toBe(save);
    expect(applyDayRewards(save, [{ kind: "nightBuff", buffId: "" }])).toBe(
      save,
    );
  });

  it("sets flags once", () => {
    const flagged = applyDayRewards(base(), [
      { kind: "flag", flagId: "scout_intel" },
    ]);
    expect(flagged.flags).toContain("scout_intel");
    const again = applyDayRewards(flagged, [
      { kind: "flag", flagId: "scout_intel" },
    ]);
    expect(again).toBe(flagged);
    expect(applyDayRewards(base(), [{ kind: "flag" }]).flags).not.toContain("");
  });

  it("adds town materials to a new or existing bag", () => {
    const first = applyDayRewards(base(), [
      { kind: "townMaterial", materialId: "iron", qty: 3.8 },
    ]);
    expect(first.materials).toEqual({ iron: 3 });
    const second = applyDayRewards(first, [
      { kind: "townMaterial", materialId: "iron", qty: 2 },
      { kind: "townMaterial", materialId: "pine", qty: 1 },
    ]);
    expect(second.materials).toEqual({ iron: 5, pine: 1 });
    // Missing/zero material lines are ignored.
    const save = base();
    expect(applyDayRewards(save, [{ kind: "townMaterial" }])).toBe(save);
    expect(
      applyDayRewards(save, [
        { kind: "townMaterial", materialId: "iron", qty: 0 },
      ]),
    ).toBe(save);
  });

  it("adds permanent upgrades once", () => {
    const first = applyDayRewards(base(), [
      { kind: "permanentUpgrade", upgradeId: "well_ladle" },
    ]);
    expect(first.permanents).toEqual(["well_ladle"]);
    const again = applyDayRewards(first, [
      { kind: "permanentUpgrade", upgradeId: "well_ladle" },
    ]);
    expect(again).toBe(first);
    expect(
      applyDayRewards(base(), [{ kind: "permanentUpgrade" }]).permanents,
    ).toBeUndefined();
  });

  it("unlocks adventure areas once and keeps existing ids", () => {
    const save: SaveGame = {
      ...base(),
      adventure: { unlockedAreaIds: ["mist_meadow"] },
    };
    const added = applyDayRewards(save, [
      { kind: "unlockArea", areaId: "salt_ell_road" },
    ]);
    expect(added.adventure?.unlockedAreaIds).toEqual([
      "mist_meadow",
      "salt_ell_road",
    ]);
    const again = applyDayRewards(added, [
      { kind: "unlockArea", areaId: "salt_ell_road" },
    ]);
    expect(again).toBe(added);
    const fresh = applyDayRewards(base(), [
      { kind: "unlockArea", areaId: "salt_ell_road" },
    ]);
    expect(fresh.adventure?.unlockedAreaIds).toEqual(["salt_ell_road"]);
    const untouched = base();
    expect(applyDayRewards(untouched, [{ kind: "unlockArea" }])).toBe(
      untouched,
    );
  });

  it("unlocks shops once and keeps existing ids", () => {
    const added = applyDayRewards(base(), [
      { kind: "unlockShop", shopId: "shop-itinerant" },
    ]);
    expect(added.shops.unlockedShopIds).toEqual(["shop-itinerant"]);
    const again = applyDayRewards(added, [
      { kind: "unlockShop", shopId: "shop-itinerant" },
    ]);
    expect(again).toBe(added);
    const second = applyDayRewards(added, [
      { kind: "unlockShop", shopId: "shop-caravan" },
    ]);
    expect(second.shops.unlockedShopIds).toEqual([
      "shop-itinerant",
      "shop-caravan",
    ]);
    expect(second.shops.trader).toBe(added.shops.trader);
    const untouched = base();
    expect(applyDayRewards(untouched, [{ kind: "unlockShop" }])).toBe(
      untouched,
    );
    expect(
      applyDayRewards(untouched, [{ kind: "unlockShop", shopId: "" }]),
    ).toBe(untouched);
  });

  it("adds ally contracts and keeps the longer remaining nights", () => {
    const first = applyDayRewards(base(), [
      { kind: "allyContract", allyId: "militia-captain", nights: 1 },
    ]);
    expect(first.allies).toEqual([
      { allyId: "militia-captain", nightsLeft: 1 },
    ]);
    const second = applyDayRewards(first, [
      { kind: "allyContract", allyId: "militia-captain", nights: 3.9 },
      { kind: "allyContract", allyId: "militia-escort" },
    ]);
    expect(second.allies).toEqual([
      { allyId: "militia-captain", nightsLeft: 3 },
      { allyId: "militia-escort", nightsLeft: 1 },
    ]);
    const shorter = applyDayRewards(second, [
      { kind: "allyContract", allyId: "militia-captain", nights: 1 },
    ]);
    expect(shorter.allies?.[0]?.nightsLeft).toBe(3);
    const save = base();
    expect(applyDayRewards(save, [{ kind: "allyContract" }])).toBe(save);
  });

  it("adds talent points to earned vigils and ignores bad amounts", () => {
    const save = base();
    const next = applyDayRewards(save, [
      { kind: "talentPoint", amount: 2.9 },
      { kind: "talentPoint", amount: 1 },
      { kind: "talentPoint" },
      { kind: "talentPoint", amount: 0 },
      { kind: "talentPoint", amount: -3 },
      { kind: "talentPoint", amount: "x" },
    ]);
    expect(next.talents.earned).toBe(save.talents.earned + 3);
    expect(next.talents.ranks).toBe(save.talents.ranks);
    expect(applyDayRewards(save, [{ kind: "talentPoint", amount: 0 }])).toBe(
      save,
    );
  });

  it("applies several lines in order and ignores unknown kinds", () => {
    const save = base();
    const next = applyDayRewards(save, [
      { kind: "gold", amount: 10 },
      { kind: "loot", tableId: "t1" },
      { kind: "mystery_reward", amount: 1 },
      { kind: "gold", amount: 5 },
    ]);
    expect(next.gold).toBe(115);
    expect(next.flags).toEqual(save.flags);
    expect(next.nightBuffs).toBeUndefined();
  });

  it("honours chance and sets ally spawn lanes", () => {
    const save = {
      ...base(),
      allies: [{ allyId: "militia-captain", nightsLeft: 2 }],
    };
    expect(
      applyDayRewards(
        save,
        [{ kind: "gold", amount: 10, chance: 0.5 }],
        () => 0.9,
      ).gold,
    ).toBe(100);
    expect(
      applyDayRewards(
        save,
        [{ kind: "gold", amount: 10, chance: 0.5 }],
        () => 0.1,
      ).gold,
    ).toBe(110);
    expect(
      applyDayRewards(save, [{ kind: "gold", amount: 10, chance: 0 }], () => 0)
        .gold,
    ).toBe(100);
    expect(
      applyDayRewards(save, [{ kind: "allySpawnLane", lane: "south" }]).allies,
    ).toEqual([
      { allyId: "militia-captain", nightsLeft: 2, spawnLane: "south" },
    ]);
    expect(applyDayRewards(base(), [{ kind: "allySpawnLane" }]).allies).toBe(
      undefined,
    );
    expect(
      applyDayRewards(save, [{ kind: "allySpawnLane", lane: "north" }]).allies,
    ).toEqual([
      { allyId: "militia-captain", nightsLeft: 2, spawnLane: "north" },
    ]);
    const noAllies = base();
    const expected = structuredClone(noAllies);
    expect(
      applyDayRewards(noAllies, [{ kind: "allySpawnLane", lane: "south" }]),
    ).toEqual(expected);
  });

  it("skips rewards whose required permanent is not owned", () => {
    const locked = base();
    expect(
      applyDayRewards(locked, [
        { kind: "gold", amount: 10, requiresPermanent: "well_blessing_both" },
      ]).gold,
    ).toBe(100);
    const owned: SaveGame = {
      ...base(),
      permanents: ["well_blessing_both"],
    };
    expect(
      applyDayRewards(owned, [
        { kind: "gold", amount: 10, requiresPermanent: "well_blessing_both" },
      ]).gold,
    ).toBe(110);
  });
});

const catalog = gearFixture();
const loot: LootConfig = {
  inventoryCapacity: 1,
  sellBackPct: 50,
  lostNightGoldPct: 40,
  tables: {
    hunt: {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
    empty: {
      minRolls: 0,
      maxRolls: 0,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
  },
};

describe("applyDayRewards loot lines", () => {
  it("rolls a loot table at the reward level and adds the item to the bag", () => {
    const result = applyDayRewardsDetailed(
      base(),
      [{ kind: "loot", tableId: "hunt", level: 2, rolls: 1 }],
      { catalog, loot, rng: createRng(1) },
    );
    expect(result.save.gear.items).toHaveLength(1);
    expect(result.save.gear.items[0]?.itemLevel).toBe(2);
    expect(result.soldGold).toBe(0);
    expect(result.soldCount).toBe(0);
  });

  it("defaults the loot level to save.night and rolls to one", () => {
    const result = applyDayRewardsDetailed(
      base(),
      [{ kind: "loot", tableId: "hunt" }],
      { catalog, loot, rng: createRng(1) },
    );
    expect(result.save.gear.items[0]?.itemLevel).toBe(5);
  });

  it("uses the option level when the reward line sets none", () => {
    const result = applyDayRewardsDetailed(
      base(),
      [{ kind: "loot", tableId: "hunt" }],
      { catalog, loot, rng: createRng(1), level: 7 },
    );
    expect(result.save.gear.items[0]?.itemLevel).toBe(7);
  });

  it("rolls the table once per rolls value and auto-sells overflow", () => {
    const save = base();
    const rewards = [{ kind: "loot", tableId: "hunt", level: 2, rolls: 2 }];
    const options = { catalog, loot, rng: createRng(1) };
    const result = applyDayRewardsDetailed(save, rewards, options);
    expect(result.save.gear.items).toHaveLength(1);
    expect(result.soldCount).toBe(1);
    expect(result.soldGold).toBeGreaterThan(0);
    expect(result.save.gold).toBe(100 + result.soldGold);
    expect(
      applyDayRewards(save, rewards, { ...options, rng: createRng(1) }),
    ).toEqual(result.save);
  });

  it("ignores loot lines with a bad table id, an unknown table, or an empty roll count", () => {
    const save = base();
    const result = applyDayRewardsDetailed(
      save,
      [
        { kind: "loot" },
        { kind: "loot", tableId: 42 },
        { kind: "loot", tableId: "" },
        { kind: "loot", tableId: "missing" },
        { kind: "loot", tableId: "empty" },
      ],
      { catalog, loot, rng: createRng(1) },
    );
    expect(result.save.gear.items).toHaveLength(0);
    expect(result.save.gold).toBe(100);
    expect(result.soldGold).toBe(0);
    expect(result.soldCount).toBe(0);
  });

  it("grants a named unique instead of rolling a table", () => {
    const result = applyDayRewardsDetailed(
      base(),
      [{ kind: "loot", uniqueId: "spark_band", level: 2 }],
      { catalog, loot, rng: createRng(1) },
    );
    expect(result.save.gear.items).toHaveLength(1);
    expect(result.save.gear.items[0]?.uniqueId).toBe("spark_band");
    expect(result.save.gear.items[0]?.itemLevel).toBe(2);
    const fallback = applyDayRewardsDetailed(
      base(),
      [{ kind: "loot", uniqueId: "spark_band" }],
      { catalog, loot, rng: createRng(1) },
    );
    expect(fallback.save.gear.items[0]?.itemLevel).toBe(5);
    const missing = applyDayRewardsDetailed(
      base(),
      [
        { kind: "loot", uniqueId: "missing_unique" },
        { kind: "loot", uniqueId: "" },
      ],
      { catalog, loot, rng: createRng(1) },
    );
    expect(missing.save.gear.items).toHaveLength(0);
  });

  it("falls back to the loaded catalog, loot config and gameplay rng", () => {
    const save = base();
    expect(applyDayRewardsDetailed(save, [{ kind: "loot" }]).save).toBe(save);
    expect(
      applyDayRewards(save, [{ kind: "gold", amount: 5 }], createRng(1)).gold,
    ).toBe(105);
  });
});

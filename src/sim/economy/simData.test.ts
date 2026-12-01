import { describe, expect, it } from "vitest";
import { getGearCatalog } from "../../gear/gearCatalog";
import { getLootConfig } from "../../gear/loot";
import { gearFixtureRaw } from "../../test/gearFixture";
import { shopShopsRaw } from "../../test/shopFixture";
import {
  applyOverridesObject,
  applySetOverride,
  deepMerge,
  defaultRawData,
  loadSimData,
  parseOverrideValue,
  waveDifficulties,
  type SimRawData,
} from "./simData";

const FIXTURE_LOOT = {
  inventoryCapacity: 12,
  sellBackPct: 40,
  lostNightGoldPct: 20,
  tables: {
    nightWon: {
      minRolls: 1,
      maxRolls: 4,
      rollWeights: [4, 3, 2, 1],
      minItemLevelOffset: 0,
      maxItemLevelOffset: 1,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 1 } }],
    },
  },
};

const FIXTURE_WAVES = {
  "1": { rewardGold: 10, groups: [] },
  "2": { rewardGold: 20, groups: [] },
};

const FIXTURE_BUILDINGS = {
  wall: { maxLevel: 3, costByLevel: [10, 20, 30], effect: "wallHpMax" },
};

/** Raw files for the loader tests; asserted values are all fixture-owned. */
function fixtureRaw(): SimRawData {
  const raw = defaultRawData();
  raw.items = gearFixtureRaw();
  raw.loot = structuredClone(FIXTURE_LOOT);
  raw.shops = shopShopsRaw();
  raw.waves = structuredClone(FIXTURE_WAVES);
  raw.enemies = {};
  raw.buildings = structuredClone(FIXTURE_BUILDINGS);
  return raw;
}

describe("simData", () => {
  it("loads the fixture data and installs it as the active config", () => {
    const data = loadSimData(fixtureRaw());
    expect(data.nights.map((n) => n.night)).toEqual([1, 2]);
    expect(data.nights[0]!.rewardGold).toBe(FIXTURE_WAVES["1"].rewardGold);
    expect(getGearCatalog()).toBe(data.catalog);
    expect(getLootConfig()).toBe(data.loot);
    expect(data.buildings.wall?.maxLevel).toBe(FIXTURE_BUILDINGS.wall.maxLevel);
  });

  it("returns independent copies of the raw files", () => {
    const capacity = (fixtureRaw().loot as { inventoryCapacity: number })
      .inventoryCapacity;
    const a = fixtureRaw();
    applySetOverride(a, `loot.inventoryCapacity=${capacity + 1}`);
    expect(
      (fixtureRaw().loot as { inventoryCapacity: number }).inventoryCapacity,
    ).toBe(capacity);
  });

  it("parses override values as JSON when possible", () => {
    expect(parseOverrideValue("3")).toBe(3);
    expect(parseOverrideValue("true")).toBe(true);
    expect(parseOverrideValue('{"a":1}')).toEqual({ a: 1 });
    expect(parseOverrideValue("hello")).toBe("hello");
  });

  it("applies --set paths including array indices", () => {
    const raw = fixtureRaw();
    applySetOverride(raw, "loot.tables.nightWon.maxRolls=4");
    applySetOverride(raw, "loot.tables.nightWon.rollWeights=[4,3,2,1]");
    applySetOverride(raw, "shops.trader.consumables.0.qty = 9");
    applySetOverride(raw, "waves.1.rewardGold=999");
    const data = loadSimData(raw);
    expect(data.loot.tables.nightWon!.maxRolls).toBe(4);
    expect(data.shops.trader.consumables[0]!.qty).toBe(9);
    expect(data.nights[0]!.rewardGold).toBe(999);
  });

  it("rejects bad --set expressions", () => {
    const raw = defaultRawData();
    expect(() => applySetOverride(raw, "loot")).toThrow(/path=value/);
    expect(() => applySetOverride(raw, "nope.a=1")).toThrow(
      /Unknown data file/,
    );
    expect(() => applySetOverride(raw, "loot=1")).toThrow(/key path/);
    expect(() => applySetOverride(raw, "loot.missing.x=1")).toThrow(
      /not found/,
    );
  });

  it("deep-merges overrides objects", () => {
    expect(
      deepMerge({ a: { b: 1, c: 2 }, d: [1] }, { a: { b: 5 }, d: [2], e: 1 }),
    ).toEqual({
      a: { b: 5, c: 2 },
      d: [2],
      e: 1,
    });
    const raw = fixtureRaw();
    applyOverridesObject(raw, { loot: { sellBackPct: 25 } });
    expect(loadSimData(raw).loot.sellBackPct).toBe(25);
    expect(() => applyOverridesObject(raw, [])).toThrow(/JSON object/);
    expect(() => applyOverridesObject(raw, { nope: {} })).toThrow(
      /Unknown data file/,
    );
    expect(() => loadSimData({ ...defaultRawData(), buildings: [] })).toThrow(
      /buildings/,
    );
  });

  it("totals enemy HP and damage per night", () => {
    const nights = waveDifficulties(
      {
        "2": {
          rewardGold: 10,
          groups: [
            { atMs: 0, enemyId: "a", count: 2, intervalMs: 1000, hpMul: -1 },
            { atMs: 5000, enemyId: "b", count: 1, intervalMs: 0, hpMul: 2 },
            {
              atMs: 5000,
              enemyId: "a",
              count: 1,
              intervalMs: 0,
              damageMul: 2,
            },
          ],
        },
        "1": { rewardGold: 5 },
        note: { rewardGold: 1 },
      },
      {
        a: { hp: 10, damage: 2, combat: { wall: { damage: 3 } } },
        b: { hp: 50, damage: "x" },
      },
    );
    expect(nights.map((n) => n.night)).toEqual([1, 2]);
    expect(nights[0]).toMatchObject({
      enemyCount: 0,
      totalHp: 0,
      rewardGold: 5,
      eliteHpShare: 0,
    });
    expect(nights[1]).toEqual({
      night: 2,
      rewardGold: 10,
      enemyCount: 4,
      totalHp: 130,
      totalDamage: 8,
      totalWallDamage: 12,
      spawnSpanSec: 5,
      // 100 of 130 HP (4 enemies, mean 32.5) sits in the hpMul ×2 boss.
      eliteHpShare: 100 / 130,
      // Nothing in this fixture attacks at range.
      composition: { rangedDamageShare: 0 },
      // One stage per spawn group, in spawn order (the two at 5 s keep file order).
      stages: [
        {
          enemyCount: 2,
          totalHp: 20,
          totalDamage: 4,
          totalWallDamage: 6,
          startSec: 0,
          spanSec: 1,
          eliteHpShare: 0,
        },
        {
          enemyCount: 1,
          totalHp: 100,
          totalDamage: 0,
          totalWallDamage: 0,
          startSec: 5,
          spanSec: 0,
          eliteHpShare: 1,
        },
        {
          enemyCount: 1,
          totalHp: 10,
          totalDamage: 4,
          totalWallDamage: 6,
          startSec: 5,
          spanSec: 0,
          eliteHpShare: 0,
        },
      ],
    });
    expect(() =>
      waveDifficulties({ "1": { groups: [{ enemyId: "z" }] } }, {}),
    ).toThrow(/unknown enemy/);
    expect(() => waveDifficulties(null, {})).toThrow(/must be objects/);
  });

  it("measures the ranged share of a night's damage", () => {
    const [night] = waveDifficulties(
      {
        "1": {
          rewardGold: 1,
          groups: [
            { atMs: 0, enemyId: "melee", count: 3, intervalMs: 100 },
            { atMs: 0, enemyId: "archer", count: 1, intervalMs: 0 },
            { atMs: 0, enemyId: "siege", count: 1, intervalMs: 0 },
          ],
        },
      },
      {
        melee: {
          hp: 10,
          damage: 2,
          behavior: "meleeChaser",
          combat: { wall: { damage: 3 } },
        },
        archer: {
          hp: 20,
          damage: 6,
          behavior: "stationaryRanged",
          combat: { wall: { damage: 1 }, stationaryRanged: { damage: 6 } },
        },
        siege: {
          hp: 30,
          damage: 4,
          behavior: "wallSiege",
          combat: { wall: { damage: 9 } },
        },
      },
    );
    // Damage 3×2 + 6 + 4 = 16, of which the archer's 6 arrives at range.
    expect(night!.composition).toEqual({ rangedDamageShare: 6 / 16 });
  });
});

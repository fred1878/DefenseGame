import { describe, expect, it } from "vitest";
import { normalizeShops } from "./normalizeShops";

type Raw = {
  trader: Record<string, unknown>;
  blacksmith: Record<string, unknown>;
};

/** Inline `shops.json` covering every required trader and blacksmith field. */
function shopsFixtureRaw(): Raw {
  return {
    trader: {
      title: "Trader",
      itemCount: 3,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 2,
      priceMulPct: 125,
      rarityWeights: { common: 1 },
      consumables: [{ id: "potion", qty: 1, chancePct: 100 }],
      levels: [{ itemCount: 4, rerollCost: 10 }],
      requestCount: 1,
      requests: { payoutPct: 125, kindWeights: { base: 1 } },
    },
    blacksmith: {
      title: "Blacksmith",
      priceMulPct: 100,
      items: [{ baseId: "rusty_sword", unlockNight: 1 }],
      consumables: [{ id: "potion", unlockNight: 2 }],
      levels: [{ stockCount: 1, stockRarityWeights: { magic: 1 } }],
    },
  };
}

const clone = () => JSON.parse(JSON.stringify(shopsFixtureRaw())) as Raw;

describe("normalizeShops", () => {
  it("accepts a complete file", () => {
    const cfg = normalizeShops(shopsFixtureRaw());
    expect(cfg.trader.itemCount).toBe(3);
    expect(cfg.blacksmith.items[0]).toHaveProperty("baseId");
    expect(cfg.blacksmith.consumables[0]).toHaveProperty("id");
  });

  it("rejects bad data", () => {
    expect(() => normalizeShops({})).toThrow(/shops.trader/);
    const a = clone();
    a.trader.rarityWeights = { shiny: 1 };
    expect(() => normalizeShops(a)).toThrow(/rarityWeights/);
    const b = clone();
    b.trader.consumables = [{ id: "x", qty: 1 }];
    expect(() => normalizeShops(b)).toThrow(/chancePct/);
    const c = clone();
    c.blacksmith.items = [{ baseId: "x" }];
    expect(() => normalizeShops(c)).toThrow(/unlockNight/);
    const d = clone();
    delete d.blacksmith.title;
    expect(() => normalizeShops(d)).toThrow(/title/);
  });

  it("parses trader buy requests", () => {
    const cfg = normalizeShops(shopsFixtureRaw());
    expect(cfg.trader.requestCount).toBe(1);
    expect(cfg.trader.requests.payoutPct).toBe(125);
    const a = clone();
    a.trader.requests = { kindWeights: { unique: 2 } };
    const r = normalizeShops(a).trader.requests;
    // Kinds missing from kindWeights never roll; other fields default.
    expect(r.kindWeights).toEqual({ base: 0, type: 0, unique: 2 });
    expect(r.payoutPct).toBe(150);
    expect(r.minRarityWeights.magic).toBe(1);
    const b = clone();
    b.trader.requests = { kindWeights: { shiny: 1 } };
    expect(() => normalizeShops(b)).toThrow(/kindWeights/);
    const c = clone();
    c.trader.requests = "x";
    expect(() => normalizeShops(c)).toThrow(/requests/);
    const d = clone();
    d.trader.requests = { payoutPct: "x" };
    expect(() => normalizeShops(d)).toThrow(/payoutPct/);
    const e = clone();
    e.trader.requests = { minRarityWeights: { rare: 1 } };
    expect(normalizeShops(e).trader.requests.minRarityWeights).toMatchObject({
      rare: 1,
      magic: 0,
    });
  });

  it("parses upgrade levels and fills defaults", () => {
    const cfg = normalizeShops(shopsFixtureRaw());
    expect(cfg.trader.levels).toHaveLength(1);
    expect(cfg.trader.levels[0]).toHaveProperty("rerollCost");
    expect(cfg.blacksmith.levels[0]).toHaveProperty("stockCount");
    // Rarities missing from shop weights never roll.
    expect(cfg.blacksmith.levels[0]!.stockRarityWeights?.common).toBe(0);
    const bare = clone();
    for (const k of ["levels", "rerollCost", "requestCount", "requests"])
      delete bare.trader[k];
    for (const k of [
      "levels",
      "stockCount",
      "stockItemLevelOffset",
      "stockRarityWeights",
      "unlockNightsEarly",
    ])
      delete bare.blacksmith[k];
    const d = normalizeShops(bare);
    expect(d.trader).toMatchObject({ rerollCost: 0, levels: [] });
    expect(d.blacksmith).toMatchObject({
      stockCount: 0,
      stockItemLevelOffset: 0,
      unlockNightsEarly: 0,
      levels: [],
    });
    expect(d.blacksmith.stockRarityWeights.magic).toBe(1);
    // Missing buy requests: none posted, default odds.
    expect(d.trader.requestCount).toBe(0);
    expect(d.trader.requests).toMatchObject({
      payoutPct: 150,
      kindWeights: { base: 1, type: 1, unique: 1 },
    });
    const bad = clone();
    bad.trader.levels = [{ itemCount: "x" }];
    expect(() => normalizeShops(bad)).toThrow(/levels\[0\]\.itemCount/);
    const badW = clone();
    badW.blacksmith.levels = [{ stockRarityWeights: { shiny: 1 } }];
    expect(() => normalizeShops(badW)).toThrow(/stockRarityWeights/);
    const notArr = clone();
    notArr.trader.levels = 3;
    expect(() => normalizeShops(notArr)).toThrow(/levels/);
  });

  it("normalizes trader type spread fields", () => {
    const raw = clone();
    raw.trader.typeWeights = { weapons: 1, armour: 2, jewellery: 3 };
    raw.trader.typeSubtypeWeights = {
      weapons: { meleeWeapon: 7, rangedWeapon: 3 },
      jewellery: { ring: 1, trinket: 4 },
    };
    raw.trader.guaranteedJewelleryFromLevel = 4;
    const cfg = normalizeShops(raw);
    expect(cfg.trader.typeWeights).toEqual({
      weapons: 1,
      armour: 2,
      jewellery: 3,
    });
    expect(cfg.trader.typeSubtypeWeights?.weapons).toEqual({
      meleeWeapon: 7,
      rangedWeapon: 3,
    });
    expect(cfg.trader.typeSubtypeWeights?.jewellery).toEqual({
      ring: 1,
      trinket: 4,
    });
    expect(cfg.trader.guaranteedJewelleryFromLevel).toBe(4);
  });
});

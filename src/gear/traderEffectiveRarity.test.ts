import { describe, expect, it } from "vitest";
import { getGearCatalog } from "./gearCatalog";
import {
  effectiveRarityPercents,
  effectiveRarityWeights,
  traderIlvlRange,
} from "./traderEffectiveRarity";
import { traderAt, defaultShopContext } from "./shops";
import { rollTraderStock } from "./shops";
import { createRng } from "../core/rng";

describe("trader effective rarity by ilvl", () => {
  const catalog = getGearCatalog();
  const ctx = defaultShopContext(catalog);

  it("L0 at ilvl 1 is magic-heavy (no rare+ below ilvl 3)", () => {
    const w = traderAt(ctx, 0).rarityWeights;
    expect(effectiveRarityPercents(catalog, 1, w)).toEqual({
      common: expect.closeTo(42.857, 2),
      magic: expect.closeTo(57.143, 2),
    });
    expect(effectiveRarityWeights(catalog, 1, w).legendary).toBeUndefined();
  });

  it("L1 at ilvl 3 renormalizes without epic (ilvl < 6)", () => {
    const w = traderAt(ctx, 1).rarityWeights;
    const p = effectiveRarityPercents(catalog, 3, w)!;
    expect(p.common).toBeCloseTo((100 * 20) / 92, 1);
    expect(p.rare).toBeCloseTo((100 * 27) / 92, 1);
    expect(p.epic).toBeUndefined();
    expect(p.legendary).toBeUndefined();
  });

  it("nights 1–5 L0 ilvl bands match shops.json offsets", () => {
    const t = traderAt(ctx, 0);
    const nights = [1, 2, 3, 4, 5] as const;
    const expectedMaxIlvl = [3, 4, 5, 6, 7] as const;
    for (let i = 0; i < nights.length; i++) {
      const night = nights[i]!;
      const range = traderIlvlRange(
        night,
        t.minItemLevelOffset,
        t.maxItemLevelOffset,
      );
      expect(range.min).toBe(Math.max(1, night - 1));
      expect(range.max).toBe(expectedMaxIlvl[i]!);
    }
  });
});

describe("trader L4 stock rarity", () => {
  const catalog = getGearCatalog();
  const ctx = defaultShopContext(catalog);

  it("never rolls common when ilvl ≥ 8 and common weight is 0", () => {
    for (let seed = 0; seed < 400; seed++) {
      const stock = rollTraderStock(ctx, 22, createRng(seed), 4);
      for (const o of stock) {
        if (o.kind !== "item") continue;
        if (o.item.itemLevel < 8) continue;
        expect(o.item.rarity).not.toBe("common");
      }
    }
  });

  it("at night 1 L4 renormalizes to magic when only magic is legal", () => {
    const weights = traderAt(ctx, 4).rarityWeights;
    expect(weights.common).toBe(0);
    const p = effectiveRarityPercents(catalog, 1, weights);
    expect(p).toEqual({ magic: 100 });
  });

  it("rollRarity fallback to common only when every weight is gated out", () => {
    const weights = { common: 0, magic: 0, rare: 0, epic: 0, legendary: 0 };
    expect(effectiveRarityPercents(catalog, 20, weights)).toEqual({});
  });
});

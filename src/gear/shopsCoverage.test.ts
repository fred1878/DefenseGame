import { describe, expect, it, vi } from "vitest";
import { createRng } from "../core/rng";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { shopFixture } from "../test/shopFixture";
import { addItem } from "./inventory";
import { ITEM_TYPES_BY_SHOP_CATEGORY } from "./itemCategories";
import { createUniqueItem } from "./itemGen";
import {
  ensureShopStock,
  planTraderGearSlotTypes,
  rerollTrader,
  rollTraderStock,
  traderGearCategoryShares,
  type ShopContext,
} from "./shops";

const ctx = shopFixture();
const catalog = ctx.catalog;

/** A save that owns one unique and shows it in both shop stocks. */
function saveWithOwnedUnique(night = 6, cat = catalog): SaveGame {
  const save = createNewSave();
  save.night = night;
  save.gold = 10_000;
  save.gear = addItem(
    save.gear,
    createUniqueItem(cat, "spark_band", night),
  ).gear;
  const row = {
    kind: "item" as const,
    item: createUniqueItem(cat, "spark_band", night),
    qty: 1,
  };
  save.shops = { trader: [row], blacksmith: [row], requests: [] };
  return save;
}

describe("shops edge rows", () => {
  it("falls back to the bundled config on a fresh module", async () => {
    vi.resetModules();
    const fresh = await import("./shops");
    expect(fresh.getShopsConfig().trader.title.length).toBeGreaterThan(0);
  });

  it("falls back to the first slot type when every subtype weight is zero", () => {
    const weapons = {
      ...ctx.shops.trader,
      itemCount: 2,
      typeWeights: { weapons: 1, armour: 0, jewellery: 0 },
      typeSubtypeWeights: {
        weapons: { meleeWeapon: 0, rangedWeapon: 0 },
      },
    };
    expect(planTraderGearSlotTypes(weapons, 0, createRng(1))).toEqual([
      "meleeWeapon",
      "meleeWeapon",
    ]);
    const jewellery = {
      ...ctx.shops.trader,
      itemCount: 1,
      typeWeights: { weapons: 0, armour: 0, jewellery: 1 },
      typeSubtypeWeights: { jewellery: { ring: 0, trinket: 0 } },
    };
    expect(planTraderGearSlotTypes(jewellery, 0, createRng(1))).toEqual([
      "ring",
    ]);
  });

  it("falls back to armour when every category weight is zero", () => {
    const none = {
      ...ctx.shops.trader,
      itemCount: 2,
      typeWeights: { weapons: 0, armour: 0, jewellery: 0 },
    };
    const types = planTraderGearSlotTypes(none, 0, createRng(1));
    expect(types).toHaveLength(2);
    for (const type of types) {
      expect(ITEM_TYPES_BY_SHOP_CATEGORY.armour).toContain(type);
    }
  });

  it("skips a stock row whose base is gone", () => {
    const shares = traderGearCategoryShares(catalog, [
      {
        kind: "item",
        item: {
          baseId: "ghost",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
        },
        qty: 1,
      },
    ]);
    expect(shares).toEqual({ weapons: 0, armour: 0, jewellery: 0 });
  });

  it("rolls a unique with no claimed set to record it in", () => {
    const magicCatalog = {
      ...catalog,
      uniqueChanceByRarity: { magic: 100, rare: 0, epic: 0, legendary: 0 },
    };
    const legendary: ShopContext = {
      ...ctx,
      catalog: magicCatalog,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 1,
          rarityWeights: {
            common: 0,
            magic: 1,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
          typeWeights: { weapons: 0, armour: 0, jewellery: 1 },
          typeSubtypeWeights: { jewellery: { ring: 1, trinket: 0 } },
          levels: [],
        },
      },
    };
    const stock = rollTraderStock(legendary, 5, createRng(3));
    const item = stock.find((o) => o.kind === "item");
    expect(item?.kind).toBe("item");
    if (item?.kind !== "item") return;
    expect(item.item.uniqueId).toBeTruthy();
  });

  it("refills a hidden unique row with a fresh unique", () => {
    // One base only, so the refill roll can only land on its unique.
    const bandOnly = {
      ...catalog,
      bases: { band: catalog.bases.band! },
      // A second magic unique on the same base: the owned one is claimed, so
      // the refill can only land on this one.
      uniques: {
        spark_band: catalog.uniques.spark_band!,
        echo_band: {
          ...catalog.uniques.spark_band!,
          id: "echo_band",
          name: "Echo Band",
        },
      },
      uniqueChanceByRarity: { magic: 100, rare: 0, epic: 0, legendary: 0 },
    };
    const forge: ShopContext = {
      ...ctx,
      catalog: bandOnly,
      shops: {
        ...ctx.shops,
        blacksmith: {
          ...ctx.shops.blacksmith,
          stockCount: 1,
          stockRarityWeights: {
            common: 0,
            magic: 1,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
          items: [{ baseId: "band", unlockNight: 1 }],
          levels: [],
        },
      },
    };
    const save = saveWithOwnedUnique(5, bandOnly);
    const next = ensureShopStock(save, forge, createRng(5));
    expect(next.shops.blacksmith).toHaveLength(1);
    const row = next.shops.blacksmith![0]!;
    expect(row.kind).toBe("item");
    if (row.kind !== "item") return;
    expect(row.item.uniqueId).toBe("echo_band");
  });

  it("heals only the trader and reads a consumable forge row", () => {
    const save = saveWithOwnedUnique();
    save.buildings.trader = 1;
    save.shops.blacksmith = [
      { kind: "consumable", id: "healing_potion", qty: 1 },
      ...save.shops.blacksmith!,
    ];
    const next = rerollTrader(save, ctx, createRng(9));
    expect(next.ok).toBe(true);
    // The forge rows are left exactly as they were.
    expect(next.save.shops.blacksmith).toEqual(save.shops.blacksmith);
  });
});

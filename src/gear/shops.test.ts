import { describe, expect, it } from "vitest";
import { normalizeConsumables } from "../core/data/normalizeConsumables";
import { createRng } from "../core/rng";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { shopFixture } from "../test/shopFixture";
import { gearShopCategoryForType } from "./itemCategories";
import { createUniqueItem } from "./itemGen";
import { normalizeSaveGear } from "./saveGear";
import {
  blacksmithOffers,
  buyOffer,
  defaultShopContext,
  ensureShopStock,
  fillTraderRequest,
  getShopsConfig,
  nextBlacksmithUnlock,
  blacksmithAt,
  blacksmithStockCount,
  normalizeSaveShops,
  offerPrice,
  rerollBlacksmith,
  rerollTrader,
  rollBlacksmithStock,
  planTraderGearSlotTypes,
  rollTraderStock,
  traderGearCategoryShares,
  shopLevel,
  shopMaxLevel,
  traderAt,
  setShopsConfig,
  shopOffers,
  shopTitle,
  type ShopContext,
  type ShopOffer,
} from "./shops";

const ctx: ShopContext = shopFixture();
const catalog = ctx.catalog;

function richSave(night = 1): SaveGame {
  const s = createNewSave();
  s.night = night;
  s.gold = 10_000;
  return s;
}

describe("shops", () => {
  it("falls back to the bundled config and builds a default context", () => {
    expect(getShopsConfig().trader.title.length).toBeGreaterThan(0);
    const custom = {
      ...ctx.shops,
      trader: { ...ctx.shops.trader, title: "T" },
    };
    setShopsConfig(custom);
    expect(defaultShopContext(catalog).shops.trader.title).toBe("T");
    setShopsConfig(ctx.shops);
    const renamed: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        blacksmith: { ...ctx.shops.blacksmith, title: "Forge" },
      },
    };
    expect(shopTitle(renamed, "blacksmith")).toBe("Forge");
  });

  it("rolls trader stock around the night level, deterministic by seed", () => {
    const night = 4;
    const a = rollTraderStock(ctx, night, createRng(7));
    const b = rollTraderStock(ctx, night, createRng(7));
    expect(a).toEqual(b);
    const items = a.filter((o) => o.kind === "item");
    expect(items).toHaveLength(ctx.shops.trader.itemCount);
    for (const o of items) {
      if (o.kind !== "item") continue;
      expect(o.item.itemLevel).toBeGreaterThanOrEqual(
        night + ctx.shops.trader.minItemLevelOffset,
      );
      expect(o.item.itemLevel).toBeLessThanOrEqual(
        night + ctx.shops.trader.maxItemLevelOffset,
      );
      expect(o.qty).toBe(1);
    }
    // A 100% chance row always appears (inline row, not a shipped one).
    const guaranteedId = Object.keys(ctx.consumables.items)[0]!;
    const guaranteed: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          consumables: [{ id: guaranteedId, qty: 1, chancePct: 100 }],
        },
      },
    };
    const guaranteedStock = rollTraderStock(guaranteed, 4, createRng(7));
    expect(
      guaranteedStock.some(
        (o) => o.kind === "consumable" && o.id === guaranteedId,
      ),
    ).toBe(true);
  });

  it("skips unknown consumables and nights below 1 clamp to level 1", () => {
    const c: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          minItemLevelOffset: -5,
          maxItemLevelOffset: -5,
          consumables: [{ id: "ghost", qty: 1, chancePct: 100 }],
        },
      },
    };
    const stock = rollTraderStock(c, 1, createRng(1));
    expect(
      stock.every((o) => o.kind === "item" && o.item.itemLevel === 1),
    ).toBe(true);
  });

  it("stocks the trader only when empty", () => {
    const save = richSave(2);
    const stocked = ensureShopStock(save, ctx, createRng(3));
    expect(stocked.shops.trader?.length).toBeGreaterThan(0);
    // Level 0 blacksmith has no masterwork stock.
    expect(stocked.shops.blacksmith).toEqual([]);
    expect(ensureShopStock(stocked, ctx, createRng(9))).toBe(stocked);
    expect(stocked.shops.requests).toHaveLength(ctx.shops.trader.requestCount);
    // Missing requests are rolled without touching today's stock.
    const noRequests = {
      ...stocked,
      shops: { ...stocked.shops, requests: null },
    };
    const again = ensureShopStock(noRequests, ctx, createRng(4));
    expect(again.shops.trader).toBe(stocked.shops.trader);
    expect(again.shops.requests?.length).toBe(ctx.shops.trader.requestCount);
    expect(shopOffers(stocked, ctx, "trader")).toBe(stocked.shops.trader);
    expect(shopOffers(save, ctx, "trader")).toEqual([]);
  });

  const uniqueOffer = (uniqueId: string, itemLevel?: number) => ({
    kind: "item" as const,
    item: createUniqueItem(catalog, uniqueId, itemLevel),
    qty: 1,
  });

  const ownedUnique = (uniqueId: string) => {
    const unique = catalog.uniques[uniqueId]!;
    return {
      uid: 1,
      baseId: unique.baseId,
      rarity: unique.rarity,
      itemLevel: unique.itemLevel,
      affixes: [],
      uniqueId,
    };
  };

  it("refills a stock slot whose unique the save already has", () => {
    const save = richSave(2);
    save.gear.items = [ownedUnique("flamebrand")];
    const rest = { kind: "consumable" as const, id: "fire_bomb", qty: 1 };
    save.shops = {
      trader: [uniqueOffer("flamebrand"), rest],
      blacksmith: [],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(5));
    expect(filled).not.toBe(save);
    const rows = filled.shops.trader!;
    // The hidden slot is refilled, not dropped: the day still has two rows.
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe(rest);
    const first = rows[0]!;
    if (first.kind !== "item") throw new Error("expected a refilled item");
    expect(first.item.uniqueId).not.toBe("flamebrand");
    // Nothing is hidden any more, so a later visit leaves the stock alone.
    expect(ensureShopStock(filled, ctx, createRng(9))).toBe(filled);
  });

  it("refills a second roll of a unique in stock", () => {
    const save = richSave(3);
    const first = uniqueOffer("spark_band");
    save.shops = {
      trader: [first, uniqueOffer("spark_band", 3)],
      blacksmith: [],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(5));
    const rows = filled.shops.trader!;
    expect(rows).toHaveLength(2);
    // The first copy stays; the repeat is rerolled into a plain item.
    expect(rows[0]).toBe(first);
    expect(
      rows.flatMap((o) =>
        o.kind === "item" && o.item.uniqueId ? [o.item.uniqueId] : [],
      ),
    ).toEqual(["spark_band"]);
  });

  it("refills every copy of a unique the save already has", () => {
    const save = richSave(3);
    save.gear.items = [ownedUnique("spark_band")];
    save.shops = {
      trader: [uniqueOffer("spark_band"), uniqueOffer("spark_band", 3)],
      blacksmith: [],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(5));
    const rows = filled.shops.trader!;
    expect(rows).toHaveLength(2);
    expect(rows.some((o) => o.kind === "item" && o.item.uniqueId)).toBe(false);
  });

  it("falls back to a plain item when every fitting unique is owned", () => {
    // A guaranteed-unique rarity has nothing else to roll for that slot, so
    // the reroll keeps the legendary rarity as a plain item and the row stays.
    const onlyLegendary: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          // Explicit zeros: a missing key falls back to the rarity's weight.
          rarityWeights: {
            common: 0,
            magic: 0,
            rare: 0,
            epic: 0,
            legendary: 1,
          },
        },
      },
    };
    const save = richSave(8);
    save.gear.items = [ownedUnique("flamebrand")];
    save.shops = {
      trader: [uniqueOffer("flamebrand")],
      blacksmith: [],
      requests: [],
    };
    const filled = ensureShopStock(save, onlyLegendary, createRng(1));
    const rows = filled.shops.trader!;
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    if (row.kind !== "item") throw new Error("expected a fallback item");
    expect(row.item.uniqueId).toBeUndefined();
    expect(row.item.rarity).toBe("legendary");
  });

  it("drops a hidden row when no base fits at all", () => {
    // The fallback only saves the slot when a plain item can be built: with
    // every base above this level there is nothing left to sell, so it goes.
    const noBases: ShopContext = {
      ...ctx,
      catalog: {
        ...catalog,
        bases: Object.fromEntries(
          Object.entries(catalog.bases).map(([id, base]) => [
            id,
            { ...base, minItemLevel: 99 },
          ]),
        ),
        uniqueChanceByRarity: {
          magic: 0,
          rare: 0,
          epic: 0,
          legendary: 0,
        },
      },
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          rarityWeights: {
            common: 1,
            magic: 0,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
        },
      },
    };
    const save = richSave(3);
    save.gear.items = [ownedUnique("spark_band")];
    save.shops = {
      trader: [uniqueOffer("spark_band")],
      blacksmith: [],
      requests: [],
    };
    const filled = ensureShopStock(save, noBases, createRng(1));
    expect(filled.shops.trader).toEqual([]);
  });

  it("refills masterwork stock that rolled a unique the save has", () => {
    const save = richSave(5);
    save.buildings.blacksmith = 3;
    save.gear.items = [ownedUnique("warden_idol")];
    const rest = {
      kind: "consumable" as const,
      id: "healing_potion",
      qty: 1,
    };
    save.shops = {
      trader: [],
      blacksmith: [uniqueOffer("warden_idol"), rest],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(7));
    const rows = filled.shops.blacksmith!;
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe(rest);
    const first = rows[0]!;
    if (first.kind !== "item") {
      throw new Error("expected a refilled masterwork");
    }
    expect(first.item.uniqueId).not.toBe("warden_idol");
  });

  it("rerolls into a full stock without a unique the save already has", () => {
    // Magic-only stock with a 50% unique chance: seed 17 rolls the owned
    // unique into a slot, so the refill runs instead of merely being skipped.
    const onlyMagic: ShopContext = {
      ...ctx,
      catalog: {
        ...catalog,
        uniqueChanceByRarity: {
          ...catalog.uniqueChanceByRarity,
          magic: 50,
        },
      },
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          rarityWeights: { magic: 1 },
          levels: [{ itemCount: 3, rerollCost: 20 }],
        },
      },
    };
    const save = richSave(3);
    save.buildings.trader = 1;
    save.gear.items = [ownedUnique("spark_band")];
    const r = rerollTrader(save, onlyMagic, createRng(17));
    expect(r.ok).toBe(true);
    const rows = r.save.shops.trader!;
    expect(rows.filter((o) => o.kind === "item")).toHaveLength(
      traderAt(onlyMagic, 1).itemCount,
    );
    expect(
      rows.some((o) => o.kind === "item" && o.item.uniqueId === "spark_band"),
    ).toBe(false);
  });

  it("rerolls the trader without hiding or rerolling the forge's unique", () => {
    // Magic-only stock at a 100% unique chance: every trader row would be the
    // forge's unique unless the reroll rolled against it, and the shared
    // refill would then hide the forge's copy instead.
    const onlyMagic: ShopContext = {
      ...ctx,
      catalog: {
        ...catalog,
        uniqueChanceByRarity: {
          ...catalog.uniqueChanceByRarity,
          magic: 100,
        },
      },
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          rarityWeights: {
            common: 0,
            magic: 1,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
          levels: [{ itemCount: 3, rerollCost: 20 }],
        },
      },
    };
    const save = richSave(3);
    save.buildings.trader = 1;
    const forge = [uniqueOffer("spark_band")];
    save.shops = { trader: [], blacksmith: forge, requests: [] };
    for (let seed = 1; seed <= 40; seed++) {
      const r = rerollTrader(save, onlyMagic, createRng(seed));
      expect(r.ok).toBe(true);
      // The forge's stock is untouched, not just unhidden.
      expect(r.save.shops.blacksmith).toBe(forge);
      expect(
        r.save.shops.trader!.some(
          (o) => o.kind === "item" && o.item.uniqueId === "spark_band",
        ),
      ).toBe(false);
      expect(
        r.save.shops.trader!.filter((o) => o.kind === "item"),
      ).toHaveLength(traderAt(onlyMagic, 1).itemCount);
    }
  });

  it("hides stock when a loaded save already carries two copies", () => {
    // Loading keeps both copies (no save rewrite); the rule still keeps the
    // unique out of the trader's grid and refills its row.
    const save = richSave(2);
    const copy = ownedUnique("spark_band");
    save.gear = normalizeSaveGear(
      { items: [copy, { ...copy, uid: 2 }], equipped: {}, nextUid: 3 },
      catalog,
    );
    expect(save.gear.items).toHaveLength(2);
    save.shops = {
      trader: [uniqueOffer("spark_band")],
      blacksmith: [],
      requests: [],
    };
    const stocked = ensureShopStock(save, ctx, createRng(5));
    expect(
      stocked.shops.trader!.some(
        (o) => o.kind === "item" && o.item.uniqueId === "spark_band",
      ),
    ).toBe(false);
    expect(shopOffers(stocked, ctx, "trader")).toHaveLength(1);
  });

  it("refuses to sell a unique the save already carries", () => {
    const save = richSave(2);
    save.gear.items = [ownedUnique("spark_band")];
    save.shops = {
      trader: [uniqueOffer("spark_band")],
      blacksmith: null,
      requests: [],
    };
    const r = buyOffer(save, ctx, "trader", 0);
    expect(r.ok).toBe(false);
    expect(r.message).toBe("You already own that unique");
    expect(r.save).toBe(save);
  });

  it("records a unique bought from the trader", () => {
    const save = richSave(4);
    save.shops = {
      trader: [uniqueOffer("flamebrand")],
      blacksmith: null,
      requests: [],
    };
    const r = buyOffer(save, ctx, "trader", 0);
    expect(r.ok).toBe(true);
    expect(r.save.discoveredUniques).toEqual({ flamebrand: 4 });
    expect(save.discoveredUniques).toEqual({});
  });

  it("refills a forge row that repeats a unique the trader shows", () => {
    const save = richSave(5);
    save.buildings.blacksmith = 1;
    const traderRow = uniqueOffer("spark_band");
    save.shops = {
      trader: [traderRow],
      blacksmith: [uniqueOffer("spark_band")],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(9));
    // The trader's copy is claimed first, so it stays and the forge refills.
    expect(filled.shops.trader).toBe(save.shops.trader);
    const rows = filled.shops.blacksmith!;
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    if (row.kind !== "item") throw new Error("expected a refilled item");
    expect(row.item.uniqueId).toBeUndefined();
  });

  it("refills both shops for a unique the save already has", () => {
    const save = richSave(5);
    save.buildings.blacksmith = 1;
    save.gear.items = [ownedUnique("spark_band")];
    save.shops = {
      trader: [uniqueOffer("spark_band")],
      blacksmith: [uniqueOffer("spark_band")],
      requests: [],
    };
    const filled = ensureShopStock(save, ctx, createRng(9));
    for (const stock of [filled.shops.trader!, filled.shops.blacksmith!]) {
      expect(stock.some((o) => o.kind === "item" && o.item.uniqueId)).toBe(
        false,
      );
    }
  });

  it("never shows one unique in both shops over a seed sweep", () => {
    // 60% magic uniques: a slot lands on the fixture's one magic unique often
    // enough that a day's stock collides across the two shops.
    const collision: ShopContext = {
      ...ctx,
      catalog: {
        ...catalog,
        uniqueChanceByRarity: { ...catalog.uniqueChanceByRarity, magic: 60 },
      },
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 4,
          // Explicit zeros: a missing key falls back to the rarity's weight.
          rarityWeights: {
            common: 0,
            magic: 1,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
        },
        blacksmith: {
          ...ctx.shops.blacksmith,
          levels: [
            {
              stockCount: 2,
              stockRarityWeights: {
                common: 0,
                magic: 1,
                rare: 0,
                epic: 0,
                legendary: 0,
              },
            },
          ],
        },
      },
    };
    const uniqueIds = (stock: readonly ShopOffer[] | null) =>
      (stock ?? []).flatMap((o) =>
        o.kind === "item" && o.item.uniqueId ? [o.item.uniqueId] : [],
      );
    let healedCollisions = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const save = richSave(3);
      save.buildings.blacksmith = 1;
      // Roll the day's stock the way a fresh visit does (each shop on its own
      // stream), then heal it with the next visit's stream.
      save.shops = {
        trader: rollTraderStock(collision, 3, createRng(seed)),
        blacksmith: rollBlacksmithStock(
          collision,
          3,
          createRng(seed + 1000),
          1,
        ),
        requests: [],
      };
      // Every other save already owns the one magic unique it can roll, so
      // the sweep covers ownership too.
      if (seed % 2 === 0) save.gear.items = [ownedUnique("spark_band")];
      const before = [
        ...uniqueIds(save.shops.trader),
        ...uniqueIds(save.shops.blacksmith),
      ];
      const stocked = ensureShopStock(save, collision, createRng(seed));
      const all = [
        ...uniqueIds(stocked.shops.trader),
        ...uniqueIds(stocked.shops.blacksmith),
      ];
      expect(new Set(all).size).toBe(all.length);
      if (seed % 2 === 0) expect(all).toEqual([]);
      if (new Set(before).size < before.length) healedCollisions++;
    }
    // The sweep has to roll a unique into both shops on some day, or the
    // cross-shop half of the rule is never exercised.
    expect(healedCollisions).toBeGreaterThan(0);
  });

  it("unlocks blacksmith stock by night", () => {
    const n1 = blacksmithOffers(ctx, 1);
    const n9 = blacksmithOffers(ctx, 9);
    expect(n9.length).toBeGreaterThan(n1.length);
    expect(n1.every((o) => o.qty === null)).toBe(true);
    expect(nextBlacksmithUnlock(ctx, 1)).toBeGreaterThan(1);
    expect(nextBlacksmithUnlock(ctx, 99)).toBeNull();
    const missing: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        blacksmith: {
          ...ctx.shops.blacksmith,
          items: [{ baseId: "ghost", unlockNight: 1 }],
          consumables: [{ id: "ghost", unlockNight: 1 }],
        },
      },
    };
    expect(blacksmithOffers(missing, 5)).toEqual([]);
    expect(shopOffers(richSave(1), ctx, "blacksmith")).toEqual(n1);
  });

  it("prices offers with the shop markup", () => {
    // Inline price fixture: 10 base × 200% / 250% markup.
    const priced: ShopContext = {
      ...ctx,
      consumables: normalizeConsumables({
        items: {
          potion: {
            name: "Potion",
            kind: "heal",
            price: 10,
            maxStack: 5,
            cooldownMs: 0,
            healHp: 5,
          },
        },
      }),
      shops: {
        trader: { ...ctx.shops.trader, priceMulPct: 250 },
        blacksmith: { ...ctx.shops.blacksmith, priceMulPct: 200 },
      },
    };
    const potion = { kind: "consumable" as const, id: "potion", qty: 1 };
    expect(offerPrice(priced, "blacksmith", potion)).toBe(20);
    expect(offerPrice(priced, "trader", potion)).toBe(25);
    expect(offerPrice(priced, "trader", { ...potion, id: "ghost" })).toBeNull();
    const item = blacksmithOffers(ctx, 1)[0]!;
    expect(offerPrice(ctx, "blacksmith", item)).toBeGreaterThan(0);
    if (item.kind !== "item") throw new Error("expected item");
    const ghost = { ...item, item: { ...item.item, baseId: "ghost" } };
    expect(offerPrice(ctx, "blacksmith", ghost)).toBeNull();
  });

  it("buys blacksmith items and consumables with checks", () => {
    let save = richSave(1);
    const offers = blacksmithOffers(ctx, 1);
    const itemIdx = offers.findIndex((o) => o.kind === "item");
    const potIdx = offers.findIndex((o) => o.kind === "consumable");
    const r = buyOffer(save, ctx, "blacksmith", itemIdx);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^Bought /);
    expect(r.save.gear.items).toHaveLength(1);
    expect(r.save.gold).toBeLessThan(save.gold);
    save = r.save;
    const potionId = (offers[potIdx] as { id: string }).id;
    for (let i = 0; i < 5; i++)
      save = buyOffer(save, ctx, "blacksmith", potIdx).save;
    expect(save.consumables[potionId]).toBeGreaterThan(0);
    expect(buyOffer(save, ctx, "blacksmith", potIdx).message).toMatch(
      /carry more/,
    );
    expect(buyOffer(save, ctx, "blacksmith", 999).message).toBe("Sold out");
    const poor = { ...save, gold: 0 };
    expect(buyOffer(poor, ctx, "blacksmith", itemIdx).message).toMatch(
      /^Need /,
    );
    const tiny = { ...ctx, loot: { ...ctx.loot, inventoryCapacity: 1 } };
    expect(buyOffer(save, tiny, "blacksmith", itemIdx).message).toMatch(
      /Bag is full/,
    );
    const gone = {
      ...ctx,
      consumables: { items: {} },
    };
    const noPotions: ShopContext = {
      ...gone,
      shops: ctx.shops,
    };
    expect(
      blacksmithOffers(noPotions, 1).some((o) => o.kind === "consumable"),
    ).toBe(false);
  });

  it("decrements and removes trader stock", () => {
    let save = richSave(1);
    save.shops = {
      trader: [
        { kind: "consumable", id: "fire_bomb", qty: 2 },
        { kind: "consumable", id: "ghost", qty: 1 },
        { kind: "consumable", id: "frost_bomb", qty: 0 },
      ],
      blacksmith: null,
    };
    save = buyOffer(save, ctx, "trader", 0).save;
    expect(save.shops.trader![0]!.qty).toBe(1);
    save = buyOffer(save, ctx, "trader", 0).save;
    expect(save.shops.trader).toHaveLength(2);
    expect(save.consumables.fire_bomb).toBe(2);
    expect(buyOffer(save, ctx, "trader", 0).message).toBe(
      "No longer available",
    );
    expect(buyOffer(save, ctx, "trader", 1).message).toBe("Sold out");
    // Item offers name the item and drop out of stock.
    const item = rollTraderStock(ctx, 1, createRng(2)).find(
      (o) => o.kind === "item",
    )!;
    save.shops = { trader: [item], blacksmith: null };
    const r = buyOffer(save, ctx, "trader", 0);
    expect(r.ok).toBe(true);
    expect(r.save.shops.trader).toEqual([]);
  });

  it("fills a trader buy request from the bag", () => {
    const save = richSave(3);
    save.gear = {
      items: [
        {
          uid: 1,
          baseId: "blade",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
        },
      ],
      equipped: {},
      nextUid: 2,
    };
    save.shops = {
      ...save.shops,
      requests: [{ kind: "base", baseId: "blade" }],
    };
    const r = fillTraderRequest(save, ctx, 0);
    expect(r.ok).toBe(true);
    expect(r.gold).toBeGreaterThan(0);
    expect(r.save.gold).toBe(save.gold + r.gold);
    expect(r.save.shops.requests).toEqual([]);
    expect(r.save.gear.items).toEqual([]);
  });

  it("normalizes saved shop state", () => {
    expect(normalizeSaveShops(null)).toEqual({
      trader: null,
      blacksmith: null,
      requests: null,
    });
    expect(normalizeSaveShops({ trader: "x" })).toEqual({
      trader: null,
      blacksmith: null,
      requests: null,
    });
    expect(
      normalizeSaveShops({
        blacksmith: [{ kind: "consumable", id: "a", qty: 1 }],
      }).blacksmith,
    ).toHaveLength(1);
    expect(
      normalizeSaveShops({
        trader: [
          { kind: "consumable", id: "a", qty: 1 },
          { kind: "item", item: { baseId: "b" }, qty: null },
          { kind: "item", item: {}, qty: 1 },
          { kind: "consumable", id: "c", qty: "1" },
          null,
          { kind: "other" },
        ],
      }).trader,
    ).toHaveLength(2);
    expect(
      normalizeSaveShops({ requests: [{ kind: "base", baseId: "x" }, 3] })
        .requests,
    ).toEqual([{ kind: "base", baseId: "x" }]);
    expect(
      normalizeSaveShops({
        unlockedShopIds: ["shop-itinerant", 3, "", "shop-itinerant"],
      }).unlockedShopIds,
    ).toEqual(["shop-itinerant"]);
    expect(
      normalizeSaveShops({ unlockedShopIds: "shop-itinerant" }).unlockedShopIds,
    ).toBeUndefined();
    expect(
      normalizeSaveShops({ unlockedShopIds: [1, null] }).unlockedShopIds,
    ).toBeUndefined();
    expect(
      normalizeSaveShops({
        segmentShops: [
          null,
          { shopId: "", segment: "morning", stock: [] },
          { shopId: "shop-bad", segment: "night", stock: [] },
          {
            shopId: "shop-itinerant",
            segment: "morning",
            stock: [{ kind: "consumable", id: "minor_healing_potion", qty: 2 }],
          },
          { shopId: "shop-twilight", segment: "evening" },
        ],
      }).segmentShops,
    ).toEqual([
      {
        shopId: "shop-itinerant",
        segment: "morning",
        stock: [{ kind: "consumable", id: "minor_healing_potion", qty: 2 }],
      },
      { shopId: "shop-twilight", segment: "evening", stock: [] },
    ]);
    expect(
      normalizeSaveShops({ segmentShops: [null] }).segmentShops,
    ).toBeUndefined();
  });

  it("stacks upgrade level rows and caps the saved level", () => {
    const save = richSave(1);
    expect(shopLevel(save, ctx, "trader")).toBe(0);
    save.buildings.trader = 99;
    expect(shopLevel(save, ctx, "trader")).toBe(shopMaxLevel(ctx, "trader"));
    save.buildings.trader = -2;
    expect(shopLevel(save, ctx, "trader")).toBe(0);
    const t0 = traderAt(ctx, 0);
    const t2 = traderAt(ctx, 2);
    expect(t0.rerollCost).toBe(0);
    expect(t2.itemCount).toBeGreaterThan(t0.itemCount);
    expect(t2.priceMulPct).toBeLessThan(t0.priceMulPct);
    // Level 1 row does not set priceMulPct, so it keeps the base value.
    expect(traderAt(ctx, 1).priceMulPct).toBe(t0.priceMulPct);
    expect(blacksmithAt(ctx, 0).stockCount).toBe(0);
    expect(blacksmithAt(ctx, 3).unlockNightsEarly).toBeGreaterThan(0);
  });

  it("rolls blacksmith masterworks and sells them from saved stock", () => {
    const stock = rollBlacksmithStock(ctx, 5, createRng(2), 3);
    expect(stock).toHaveLength(blacksmithAt(ctx, 3).stockCount);
    expect(
      stock.every(
        (o) => o.kind === "item" && o.qty === 1 && o.item.rarity !== "common",
      ),
    ).toBe(true);
    expect(rollBlacksmithStock(ctx, 5, createRng(2))).toEqual([]);
    const save = richSave(5);
    save.buildings.blacksmith = 3;
    save.shops = { trader: null, blacksmith: stock };
    const offers = shopOffers(save, ctx, "blacksmith");
    expect(offers.slice(0, stock.length)).toEqual(stock);
    // Masterworks are priced at the level's blacksmith discount.
    const listPrice = offerPrice(ctx, "blacksmith", offers[0]!)!;
    const paid = offerPrice(ctx, "blacksmith", offers[0]!, 3)!;
    expect(paid).toBeLessThan(listPrice);
    const r = buyOffer(save, ctx, "blacksmith", 0);
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(save.gold - paid);
    expect(r.save.shops.blacksmith).toHaveLength(stock.length - 1);
    // Upgrades unlock catalogue rows early.
    expect(blacksmithOffers(ctx, 1, 3).length).toBeGreaterThan(
      blacksmithOffers(ctx, 1).length,
    );
    expect(nextBlacksmithUnlock(ctx, 1, 3)).toBeGreaterThan(1);
    expect(nextBlacksmithUnlock(ctx, 99, 3)).toBeNull();
  });

  it("rerolls the trader for gold once upgraded", () => {
    const save = richSave(3);
    expect(rerollTrader(save, ctx, createRng(1)).message).toMatch(/Upgrade/);
    save.buildings.trader = 1;
    const cost = traderAt(ctx, 1).rerollCost;
    const r = rerollTrader(save, ctx, createRng(1));
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(save.gold - cost);
    expect(r.save.shops.trader!.filter((o) => o.kind === "item")).toHaveLength(
      traderAt(ctx, 1).itemCount,
    );
    save.gold = cost - 1;
    expect(rerollTrader(save, ctx, createRng(1)).message).toBe(
      `Need ${cost}g (have ${cost - 1}g)`,
    );
  });

  it("spends a blacksmith rush flag on one free masterwork reroll", () => {
    const save = richSave(8);
    expect(rerollBlacksmith(save, ctx, createRng(2)).message).toMatch(
      /rush order/i,
    );
    save.flags = ["blacksmith_masterwork_reroll"];
    save.buildings.blacksmith = 1;
    const stocked = ensureShopStock(save, ctx, createRng(3));
    const r = rerollBlacksmith(stocked, ctx, createRng(4));
    expect(r.ok).toBe(true);
    expect(r.save.flags).not.toContain("blacksmith_masterwork_reroll");
    expect(r.save.shops.blacksmith?.length).toBe(
      stocked.shops.blacksmith?.length,
    );
  });

  it("keeps a rush flag when the blacksmith has no stock", () => {
    const save = richSave(8);
    save.flags = ["blacksmith_masterwork_reroll"];
    expect(blacksmithStockCount(save, ctx)).toBe(0);
    const refused = rerollBlacksmith(save, ctx, createRng(4));
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/blacksmith/i);
    expect(refused.save.flags).toContain("blacksmith_masterwork_reroll");
  });

  it("plans category subtype slots and guarantees jewellery at trader level 4", () => {
    const spread: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 8,
          typeWeights: { weapons: 25, armour: 60, jewellery: 0 },
          typeSubtypeWeights: {
            weapons: { meleeWeapon: 70, rangedWeapon: 30 },
            jewellery: { ring: 70, trinket: 30 },
          },
          guaranteedJewelleryFromLevel: 4,
        },
      },
    };
    const trader = spread.shops.trader;
    for (let seed = 0; seed < 100; seed++) {
      const types = planTraderGearSlotTypes(trader, 4, createRng(seed));
      expect(types).toHaveLength(8);
      expect(types.some((ty) => ty === "ring" || ty === "trinket")).toBe(true);
    }
    expect(
      planTraderGearSlotTypes(trader, 3, createRng(99)).every(
        (ty) => ty !== "ring" && ty !== "trinket",
      ),
    ).toBe(true);
  });

  it("returns no slot types when typeWeights are omitted", () => {
    const { typeWeights: _omitted, ...legacy } = ctx.shops.trader;
    expect(planTraderGearSlotTypes(legacy, 0, createRng(1))).toEqual([]);
  });

  it("widens a failed constrained trader roll (fallback B)", () => {
    const narrow: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 4,
          typeWeights: { weapons: 0, armour: 0, jewellery: 100 },
        },
      },
    };
    let withItems = 0;
    for (let s = 0; s < 200; s++) {
      if (
        rollTraderStock(narrow, 1, createRng(s), 0).some(
          (o) => o.kind === "item",
        )
      ) {
        withItems++;
      }
    }
    expect(withItems).toBeGreaterThan(50);
  });

  it("rolls trader stock with typeWeights deterministically", () => {
    const spread: ShopContext = {
      ...ctx,
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 4,
          typeWeights: { weapons: 1, armour: 1, jewellery: 1 },
          typeSubtypeWeights: {
            weapons: { meleeWeapon: 1, rangedWeapon: 1 },
            jewellery: { ring: 1, trinket: 1 },
          },
        },
      },
    };
    const night = 3;
    const a = rollTraderStock(spread, night, createRng(42), 0);
    const b = rollTraderStock(spread, night, createRng(42), 0);
    expect(a).toEqual(b);
    const items = a.filter((o) => o.kind === "item");
    expect(items).toHaveLength(4);
    for (const o of items) {
      if (o.kind !== "item") continue;
      const base = catalog.bases[o.item.baseId];
      expect(base).toBeDefined();
      expect(gearShopCategoryForType(base!.type)).toBeDefined();
    }
  });

  it("skips stock rows when no base can roll", () => {
    const empty: ShopContext = {
      ...ctx,
      catalog: { ...catalog, bases: {} },
    };
    expect(rollBlacksmithStock(empty, 5, createRng(1), 3)).toEqual([]);
    expect(
      rollTraderStock(empty, 5, createRng(1)).every(
        (o) => o.kind === "consumable",
      ),
    ).toBe(true);
  });

  it("traderGearCategoryShares counts gear rows only", () => {
    expect(traderGearCategoryShares(catalog, null)).toEqual({
      weapons: 0,
      armour: 0,
      jewellery: 0,
    });
    expect(traderGearCategoryShares(catalog, [])).toEqual({
      weapons: 0,
      armour: 0,
      jewellery: 0,
    });
    const stock = rollTraderStock(ctx, 10, createRng(1), 4);
    const shares = traderGearCategoryShares(catalog, stock);
    const items = stock.filter((o) => o.kind === "item").length;
    if (items === 0) {
      expect(shares).toEqual({ weapons: 0, armour: 0, jewellery: 0 });
      return;
    }
    expect(shares.weapons + shares.armour + shares.jewellery).toBeCloseTo(
      100,
      1,
    );
  });
});

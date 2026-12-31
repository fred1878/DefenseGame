import { describe, expect, it } from "vitest";
import type {
  DayShopDef,
  DayShopsConfig,
} from "../core/data/normalizeDayShops";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import {
  panelCatalog,
  panelConsumables,
  panelLoot,
} from "../test/gearPanelFixture";
import { createBaseItem } from "../gear/itemGen";
import type { ShopOffer } from "../gear/shops";
import { applyDayRewards } from "./dayRewards";
import {
  activeDayShopSession,
  buyDayShopOffer,
  dayShopOfferPrice,
  defaultDayShopContext,
  endDayShopSession,
  ensureDayShopSession,
  isDayShopUnlocked,
  listUnlockedDayShops,
  pruneDayShopSessions,
  rollDayShopStock,
  type DayShopContext,
} from "./dayShopRules";

const SHOPS: DayShopsConfig = {
  shops: [
    {
      id: "shop-itinerant",
      title: "Itinerant Stall",
      unlock: "quest_courier_lost",
      segments: ["morning"],
      priceMulPct: 100,
      stock: [],
    },
  ],
};

const ctx: DayShopContext = {
  catalog: panelCatalog,
  consumables: panelConsumables,
  loot: panelLoot,
};

const SHOP: DayShopDef = {
  id: "shop-test",
  title: "Test Stall",
  unlock: "test_unlock",
  segments: ["morning", "afternoon"],
  priceMulPct: 150,
  stock: [
    { kind: "item", baseId: "copper_ring", qty: 2 },
    { kind: "item", baseId: "ghost_item", qty: 1 },
    { kind: "consumable", id: "minor_healing_potion", qty: 1 },
    { kind: "consumable", id: "ghost_consumable", qty: 1 },
  ],
};

function ringOffer(qty: number | null = 1): ShopOffer {
  return {
    kind: "item",
    item: createBaseItem(panelCatalog, "copper_ring", 1),
    qty,
  };
}

function withSession(
  save: SaveGame,
  stock: ShopOffer[],
  segment: "morning" | "afternoon" | "evening" = "morning",
): SaveGame {
  return {
    ...save,
    shops: {
      ...save.shops,
      segmentShops: [{ shopId: SHOP.id, segment, stock }],
    },
  };
}

describe("dayShopRules", () => {
  it("unlocks via reward id and completed quest unlock key", () => {
    const shop = SHOPS.shops[0]!;
    const locked = createNewSave();
    expect(isDayShopUnlocked(locked, shop)).toBe(false);

    const rewarded = applyDayRewards(locked, [
      { kind: "unlockShop", shopId: "shop-itinerant" },
    ]);
    expect(isDayShopUnlocked(rewarded, shop)).toBe(true);
    expect(listUnlockedDayShops(rewarded, SHOPS).map((s) => s.id)).toEqual([
      "shop-itinerant",
    ]);

    const viaQuest: SaveGame = {
      ...createNewSave(),
      quests: {
        progress: {
          quest_courier_lost: { status: "completed", stepIndex: 2 },
        },
      },
    };
    expect(isDayShopUnlocked(viaQuest, shop)).toBe(true);

    const viaFlag = {
      ...createNewSave(),
      flags: ["shop_twilight_unlock"],
    };
    const flagShop = {
      ...shop,
      id: "shop-twilight",
      unlock: "shop_twilight_unlock",
    };
    expect(isDayShopUnlocked(viaFlag, flagShop)).toBe(true);
  });

  it("builds the default context from the installed configs", () => {
    const c = defaultDayShopContext();
    expect(c.catalog.bases).toBeDefined();
    expect(c.consumables.items).toBeDefined();
    expect(c.loot.inventoryCapacity).toBeGreaterThan(0);
  });

  it("rolls fixed stock rows once and skips unknown rows", () => {
    const offers = rollDayShopStock(SHOP, ctx);
    expect(offers).toHaveLength(2);
    expect(offers[0]).toMatchObject({ kind: "item", qty: 2 });
    expect(offers[1]).toEqual({
      kind: "consumable",
      id: "minor_healing_potion",
      qty: 1,
    });
    if (offers[0]?.kind !== "item") throw new Error("expected item offer");
    expect(offers[0].item.baseId).toBe("copper_ring");
  });

  it("creates one session per shop and segment, keeping other shops", () => {
    const base = createNewSave();
    const morning = ensureDayShopSession(base, SHOP, "morning", ctx);
    expect(activeDayShopSession(morning, SHOP.id)?.segment).toBe("morning");
    expect(ensureDayShopSession(morning, SHOP, "morning", ctx)).toBe(morning);

    const other = {
      ...SHOP,
      id: "shop-other",
    };
    const withOther = ensureDayShopSession(morning, other, "morning", ctx);
    expect(withOther.shops.segmentShops?.map((s) => s.shopId)).toEqual([
      SHOP.id,
      "shop-other",
    ]);

    const afternoon = ensureDayShopSession(withOther, SHOP, "afternoon", ctx);
    const mine = afternoon.shops.segmentShops?.filter(
      (s) => s.shopId === SHOP.id,
    );
    expect(mine).toHaveLength(1);
    expect(mine?.[0]?.segment).toBe("afternoon");
    expect(
      afternoon.shops.segmentShops?.some((s) => s.shopId === "shop-other"),
    ).toBe(true);
    expect(activeDayShopSession(base, SHOP.id)).toBeUndefined();
  });

  it("prunes sessions that are not on the current segment", () => {
    const base = createNewSave();
    expect(pruneDayShopSessions(base, "morning")).toBe(base);
    const kept = withSession(base, []);
    expect(pruneDayShopSessions(kept, "morning")).toBe(kept);

    const two = ensureDayShopSession(
      ensureDayShopSession(base, SHOP, "morning", ctx),
      { ...SHOP, id: "shop-other" },
      "afternoon",
      ctx,
    );
    const pruned = pruneDayShopSessions(two, "morning");
    expect(pruned.shops.segmentShops?.map((s) => s.shopId)).toEqual([SHOP.id]);

    const cleared = pruneDayShopSessions(two, "evening");
    expect(cleared.shops.segmentShops).toBeUndefined();

    const baseCleared = pruneDayShopSessions(withSession(base, []), "evening");
    expect(baseCleared.shops.segmentShops).toBeUndefined();
  });

  it("ends one shop session and leaves the others alone", () => {
    const base = createNewSave();
    expect(endDayShopSession(base, SHOP.id)).toBe(base);
    const untouched = withSession(base, []);
    expect(endDayShopSession(untouched, "missing")).toBe(untouched);

    const one = withSession(base, [ringOffer()]);
    const ended = endDayShopSession(one, SHOP.id);
    expect(ended.shops.segmentShops).toBeUndefined();

    const two = ensureDayShopSession(
      one,
      { ...SHOP, id: "shop-other" },
      "morning",
      ctx,
    );
    const onlyOther = endDayShopSession(two, SHOP.id);
    expect(onlyOther.shops.segmentShops?.map((s) => s.shopId)).toEqual([
      "shop-other",
    ]);
  });

  it("prices items and consumables with the shop multiplier", () => {
    expect(dayShopOfferPrice(ringOffer(), SHOP, ctx)).toBe(60);
    expect(
      dayShopOfferPrice(
        { kind: "consumable", id: "minor_healing_potion", qty: 1 },
        SHOP,
        ctx,
      ),
    ).toBe(23);
    expect(
      dayShopOfferPrice({ kind: "consumable", id: "ghost", qty: 1 }, SHOP, ctx),
    ).toBeNull();
    const ghost = ringOffer();
    if (ghost.kind !== "item") throw new Error("expected item");
    expect(
      dayShopOfferPrice(
        { ...ghost, item: { ...ghost.item, baseId: "ghost" } },
        SHOP,
        ctx,
      ),
    ).toBeNull();
  });

  it("refuses purchases without a session, stock, price or gold", () => {
    const base = createNewSave();
    expect(buyDayShopOffer(base, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "Sold out",
      save: base,
    });

    const soldOut = withSession(base, [ringOffer(0)]);
    expect(buyDayShopOffer(soldOut, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "Sold out",
    });

    const gone = withSession(base, [
      { kind: "consumable", id: "ghost", qty: 1 },
    ]);
    expect(buyDayShopOffer(gone, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "No longer available",
    });

    const broke = withSession({ ...base, gold: 10 }, [ringOffer()]);
    expect(buyDayShopOffer(broke, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "Need 60g (have 10g)",
      save: broke,
    });
  });

  it("sells finite items, splices the last unit and leaves unlimited stock", () => {
    const base = withSession({ ...createNewSave(), gold: 500 }, [
      ringOffer(2),
      ringOffer(null),
    ]);
    const first = buyDayShopOffer(base, SHOP, 0, ctx);
    expect(first.ok).toBe(true);
    expect(first.message).toBe("Bought Copper Ring for 60g");
    expect(first.save.gold).toBe(440);
    expect(first.save.shops.segmentShops?.[0]?.stock[0]).toMatchObject({
      kind: "item",
      qty: 1,
    });
    expect(first.save.gear.items).toHaveLength(1);

    const second = buyDayShopOffer(first.save, SHOP, 0, ctx);
    expect(second.ok).toBe(true);
    expect(second.save.gold).toBe(380);
    expect(second.save.shops.segmentShops?.[0]?.stock).toHaveLength(1);
    expect(second.save.shops.segmentShops?.[0]?.stock[0]).toMatchObject({
      kind: "item",
      qty: null,
    });

    const unlimited = buyDayShopOffer(second.save, SHOP, 0, ctx);
    expect(unlimited.ok).toBe(true);
    expect(unlimited.save.gold).toBe(320);
    expect(unlimited.save.shops.segmentShops?.[0]?.stock[0]).toMatchObject({
      qty: null,
    });
  });

  it("leaves other shop sessions untouched when one shop sells", () => {
    const base = withSession({ ...createNewSave(), gold: 500 }, [ringOffer(2)]);
    const withOther: SaveGame = {
      ...base,
      shops: {
        ...base.shops,
        segmentShops: [
          ...(base.shops.segmentShops ?? []),
          {
            shopId: "shop-other",
            segment: "morning",
            stock: [ringOffer(1)],
          },
        ],
      },
    };
    const bought = buyDayShopOffer(withOther, SHOP, 0, ctx);
    expect(bought.ok).toBe(true);
    expect(
      bought.save.shops.segmentShops?.find((s) => s.shopId === "shop-other")
        ?.stock,
    ).toEqual([ringOffer(1)]);
  });

  it("sells consumables and refuses a full stack", () => {
    const offer: ShopOffer = {
      kind: "consumable",
      id: "minor_healing_potion",
      qty: 2,
    };
    const base = withSession({ ...createNewSave(), gold: 500 }, [offer]);
    const bought = buyDayShopOffer(base, SHOP, 0, ctx);
    expect(bought.ok).toBe(true);
    expect(bought.message).toBe("Bought Minor Healing Potion for 23g");
    expect(bought.save.gold).toBe(477);
    expect(bought.save.consumables.minor_healing_potion).toBe(1);
    expect(bought.save.shops.segmentShops?.[0]?.stock[0]).toMatchObject({
      kind: "consumable",
      qty: 1,
    });

    const full = withSession(
      {
        ...createNewSave(),
        gold: 500,
        consumables: { minor_healing_potion: 5 },
      },
      [offer],
    );
    expect(buyDayShopOffer(full, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "You can't carry more of those",
      save: full,
    });
  });

  it("refuses duplicate uniques and a full bag; bag_row_5 lifts the cap", () => {
    const uniqueBase = createBaseItem(panelCatalog, "steel_sword", 1);
    const uniqueOffer: ShopOffer = {
      kind: "item",
      item: {
        ...uniqueBase,
        uniqueId: "emberbrand",
        rarity: "legendary",
        itemLevel: 8,
      },
      qty: 1,
    };
    const owned = withSession(
      {
        ...createNewSave(),
        gold: 5000,
        gear: {
          items: [{ ...uniqueOffer.item, uid: 1 }],
          equipped: {},
          nextUid: 2,
        },
      },
      [uniqueOffer],
    );
    expect(buyDayShopOffer(owned, SHOP, 0, ctx)).toMatchObject({
      ok: false,
      message: "You already own that unique",
      save: owned,
    });

    const fresh = withSession({ ...createNewSave(), gold: 5000 }, [
      uniqueOffer,
    ]);
    const found = buyDayShopOffer(fresh, SHOP, 0, ctx);
    expect(found.ok).toBe(true);
    expect(found.save.discoveredUniques.emberbrand).toBe(found.save.night);
    expect(buyDayShopOffer(found.save, SHOP, 0, ctx).message).toBe("Sold out");

    const tightCtx: DayShopContext = {
      ...ctx,
      loot: { ...panelLoot, inventoryCapacity: 1 },
    };
    const oneItem = {
      ...createBaseItem(panelCatalog, "copper_ring", 1),
      uid: 1,
    };
    const fullSave = withSession(
      {
        ...createNewSave(),
        gold: 500,
        gear: { items: [oneItem], equipped: {}, nextUid: 2 },
      },
      [ringOffer()],
    );
    expect(buyDayShopOffer(fullSave, SHOP, 0, tightCtx)).toMatchObject({
      ok: false,
      message: "Bag is full — sell something first",
      save: fullSave,
    });

    const withPerm: SaveGame = {
      ...fullSave,
      permanents: ["bag_row_5"],
    };
    const lifted = buyDayShopOffer(withPerm, SHOP, 0, tightCtx);
    expect(lifted.ok).toBe(true);
    expect(lifted.save.gear.items).toHaveLength(2);
  });
});

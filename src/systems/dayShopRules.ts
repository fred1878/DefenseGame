import type {
  DayShopDef,
  DayShopsConfig,
} from "../core/data/normalizeDayShops";
import {
  hasEnoughGold,
  spendGold,
  type EconomyPolicy,
} from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import { addConsumable, getConsumablesConfig } from "../gear/consumables";
import type { ConsumablesConfig } from "../gear/consumableTypes";
import { getGearCatalog } from "../gear/gearCatalog";
import { createBaseItem } from "../gear/itemGen";
import { addItem, bagItems, ownedUniqueIds } from "../gear/inventory";
import { resolveItem } from "../gear/itemStats";
import { getLootConfig, type LootConfig } from "../gear/loot";
import type { GearCatalog } from "../gear/gearTypes";
import type { SaveDayShopSession, ShopOffer } from "../gear/shops";
import { recordUniqueDiscovery } from "../gear/uniqueCodex";
import { bagCapacityWithPermanents } from "./permanents";

export type DayShopContext = {
  catalog: GearCatalog;
  consumables: ConsumablesConfig;
  loot: LootConfig;
};

export type DayShopBuyResult = {
  save: SaveGame;
  ok: boolean;
  message: string;
};

export function defaultDayShopContext(): DayShopContext {
  return {
    catalog: getGearCatalog(),
    consumables: getConsumablesConfig(),
    loot: getLootConfig(),
  };
}

function unlockedIds(save: SaveGame): readonly string[] {
  return save.shops.unlockedShopIds ?? [];
}

/** True when a day vendor reward or quest completion unlocked this shop id. */
export function isDayShopUnlocked(save: SaveGame, shop: DayShopDef): boolean {
  if (unlockedIds(save).includes(shop.id)) return true;
  const progress = save.quests?.progress?.[shop.unlock];
  if (progress?.status === "completed") return true;
  if (save.flags.includes(shop.unlock)) return true;
  return false;
}

/** Shipment list of day shops the save may open today. */
export function listUnlockedDayShops(
  save: SaveGame,
  cfg: DayShopsConfig,
): DayShopDef[] {
  return cfg.shops.filter((shop) => isDayShopUnlocked(save, shop));
}

/** Roll one shop's fixed stock rows once (unknown base ids are skipped). */
export function rollDayShopStock(
  shop: DayShopDef,
  ctx: DayShopContext,
): ShopOffer[] {
  const out: ShopOffer[] = [];
  for (const line of shop.stock) {
    if (line.kind === "item") {
      if (!ctx.catalog.bases[line.baseId]) continue;
      out.push({
        kind: "item",
        item: createBaseItem(ctx.catalog, line.baseId, 1),
        qty: line.qty,
      });
    } else {
      if (!ctx.consumables.items[line.id]) continue;
      out.push({ kind: "consumable", id: line.id, qty: line.qty });
    }
  }
  return out;
}

/** Roll and store the session once for `shop` + `segment`. */
export function ensureDayShopSession(
  save: SaveGame,
  shop: DayShopDef,
  segment: DayShopDef["segments"][number],
  ctx: DayShopContext,
): SaveGame {
  const existing = save.shops.segmentShops?.find(
    (session) => session.shopId === shop.id && session.segment === segment,
  );
  if (existing) return save;
  const session: SaveDayShopSession = {
    shopId: shop.id,
    segment,
    stock: rollDayShopStock(shop, ctx),
  };
  const others = (save.shops.segmentShops ?? []).filter(
    (entry) => entry.shopId !== shop.id,
  );
  return {
    ...save,
    shops: { ...save.shops, segmentShops: [...others, session] },
  };
}

/** Today's active session for a shop, if any. */
export function activeDayShopSession(
  save: SaveGame,
  shopId: string,
): SaveDayShopSession | undefined {
  return save.shops.segmentShops?.find((session) => session.shopId === shopId);
}

/** Drop sessions whose segment is not the current calendar segment. */
export function pruneDayShopSessions(
  save: SaveGame,
  segment: SaveDayShopSession["segment"],
): SaveGame {
  const list = save.shops.segmentShops;
  if (!list?.length) return save;
  const keep = list.filter((session) => session.segment === segment);
  if (keep.length === list.length) return save;
  const { segmentShops: _drop, ...shops } = save.shops;
  return {
    ...save,
    shops: keep.length > 0 ? { ...shops, segmentShops: keep } : shops,
  };
}

/** End one shop's session (dismiss); other sessions are untouched. */
export function endDayShopSession(save: SaveGame, shopId: string): SaveGame {
  const list = save.shops.segmentShops;
  if (!list?.some((session) => session.shopId === shopId)) return save;
  const keep = list.filter((session) => session.shopId !== shopId);
  const { segmentShops: _drop, ...shops } = save.shops;
  return {
    ...save,
    shops: keep.length > 0 ? { ...shops, segmentShops: keep } : shops,
  };
}

/** Gold price of one day shop offer (null when its data row is gone). */
export function dayShopOfferPrice(
  offer: ShopOffer,
  shop: DayShopDef,
  ctx: DayShopContext,
): number | null {
  const mul = shop.priceMulPct / 100;
  if (offer.kind === "consumable") {
    const def = ctx.consumables.items[offer.id];
    return def ? Math.max(1, Math.round(def.price * mul)) : null;
  }
  const r = resolveItem(ctx.catalog, { ...offer.item, uid: 0 });
  return r ? Math.max(1, Math.round(r.price * mul)) : null;
}

/** Buy one unit from today's rolled session; writes gold and stock at once. */
export function buyDayShopOffer(
  save: SaveGame,
  shop: DayShopDef,
  index: number,
  ctx: DayShopContext,
  policy?: EconomyPolicy,
): DayShopBuyResult {
  const session = activeDayShopSession(save, shop.id);
  const offer = session?.stock[index];
  if (!session || !offer || offer.qty === 0) {
    return { save, ok: false, message: "Sold out" };
  }
  const price = dayShopOfferPrice(offer, shop, ctx);
  if (price === null) {
    return { save, ok: false, message: "No longer available" };
  }
  if (!hasEnoughGold(save, price, policy)) {
    return { save, ok: false, message: `Need ${price}g (have ${save.gold}g)` };
  }
  let next: SaveGame;
  let name: string;
  if (offer.kind === "item") {
    const uniqueId = offer.item.uniqueId;
    if (uniqueId && ownedUniqueIds(save.gear).has(uniqueId)) {
      return { save, ok: false, message: "You already own that unique" };
    }
    if (
      bagItems(save.gear).length >=
      bagCapacityWithPermanents(ctx.loot.inventoryCapacity, save)
    ) {
      return {
        save,
        ok: false,
        message: "Bag is full — sell something first",
      };
    }
    const gear = addItem(save.gear, offer.item).gear;
    next = uniqueId
      ? recordUniqueDiscovery({ ...save, gear }, uniqueId, save.night)
      : { ...save, gear };
    name = resolveItem(ctx.catalog, { ...offer.item, uid: 0 })!.name;
  } else {
    const r = addConsumable(save, offer.id, 1, ctx.consumables);
    if (r.added === 0) {
      return { save, ok: false, message: "You can't carry more of those" };
    }
    next = r.save;
    name = ctx.consumables.items[offer.id]!.name;
  }
  next = { ...next, gold: spendGold(next.gold, price, policy) };
  const stock = [...session.stock];
  if (offer.qty !== null) {
    if (offer.qty <= 1) stock.splice(index, 1);
    else stock[index] = { ...offer, qty: offer.qty - 1 };
  }
  const sessions = next.shops.segmentShops!.map((entry) =>
    entry.shopId === shop.id ? { ...entry, stock } : entry,
  );
  next = {
    ...next,
    shops: { ...next.shops, segmentShops: sessions },
  };
  return { save: next, ok: true, message: `Bought ${name} for ${price}g` };
}

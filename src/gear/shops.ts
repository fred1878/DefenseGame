import {
  type EconomyPolicy,
  hasEnoughGold,
  spendGold,
} from "../core/economyPolicy";
import bundledShops from "../../public/data/shops.json";
import { normalizeShops } from "../core/data/normalizeShops";
import type { SaveGame } from "../core/save/saveTypes";
import { addConsumable, getConsumablesConfig } from "./consumables";
import type { ConsumablesConfig } from "./consumableTypes";
import {
  fillBuyRequest,
  normalizeSaveRequests,
  rollBuyRequests,
  type BuyRequest,
  type BuyRequestsConfig,
  type FillRequestResult,
} from "./buyRequests";
import { addItem, bagItems } from "./inventory";
import {
  createBaseItem,
  rollItem,
  type ItemDraft,
  type RarityWeights,
} from "./itemGen";
import { resolveItem } from "./itemStats";
import { getLootConfig, type LootConfig } from "./loot";
import type { GearCatalog } from "./gearTypes";
import { randInt, type Rng } from "../core/rng";

export const SHOP_IDS = ["trader", "blacksmith"] as const;
export type ShopId = (typeof SHOP_IDS)[number];

/** Trader fields a shop level can change. */
export type TraderLevelFields = {
  itemCount: number;
  minItemLevelOffset: number;
  maxItemLevelOffset: number;
  priceMulPct: number;
  rarityWeights: RarityWeights;
  /** Gold to reroll today's stock; 0 = no reroll. */
  rerollCost: number;
  /** Buy requests posted each night (see `requests`). */
  requestCount: number;
};

export type TraderConfig = TraderLevelFields & {
  title: string;
  consumables: { id: string; qty: number; chancePct: number }[];
  /** Nightly buy requests: payout and roll odds. */
  requests: BuyRequestsConfig;
  /** Upgrade levels 1..N: each row overrides the fields of the level below. */
  levels: Partial<TraderLevelFields>[];
};

/** Blacksmith fields a shop level can change. */
export type BlacksmithLevelFields = {
  priceMulPct: number;
  /** Rolled "masterwork" items stocked per day (qty 1 each). */
  stockCount: number;
  /** Offset added to the night for masterwork item levels. */
  stockItemLevelOffset: number;
  stockRarityWeights: RarityWeights;
  /** Catalogue rows unlock this many nights earlier. */
  unlockNightsEarly: number;
};

export type BlacksmithConfig = BlacksmithLevelFields & {
  title: string;
  items: { baseId: string; unlockNight: number }[];
  consumables: { id: string; unlockNight: number }[];
  levels: Partial<BlacksmithLevelFields>[];
};

export type ShopsConfig = {
  trader: TraderConfig;
  blacksmith: BlacksmithConfig;
};

/** One row in a shop. `qty` is null for unlimited (blacksmith). */
export type ShopOffer =
  | { kind: "item"; item: ItemDraft; qty: number | null }
  | { kind: "consumable"; id: string; qty: number | null };

/**
 * Saved shop state for the current day (null = restock on next visit):
 * trader stock, the blacksmith's masterwork stock and the trader's buy
 * requests (missing / null = roll on next visit).
 */
export type SaveShops = {
  trader: ShopOffer[] | null;
  blacksmith: ShopOffer[] | null;
  requests?: BuyRequest[] | null;
};

let active: ShopsConfig | null = null;

export function setShopsConfig(config: ShopsConfig): void {
  active = config;
}

/** Active shop config; falls back to the bundled `shops.json` before Boot. */
export function getShopsConfig(): ShopsConfig {
  if (!active) active = normalizeShops(bundledShops);
  return active;
}

export type ShopContext = {
  catalog: GearCatalog;
  consumables: ConsumablesConfig;
  shops: ShopsConfig;
  loot: LootConfig;
};

export function defaultShopContext(catalog: GearCatalog): ShopContext {
  return {
    catalog,
    consumables: getConsumablesConfig(),
    shops: getShopsConfig(),
    loot: getLootConfig(),
  };
}

/** Upgrade level bought for a shop (`save.buildings`), capped to its data. */
export function shopLevel(
  save: SaveGame,
  ctx: ShopContext,
  shop: ShopId,
): number {
  const level = Math.floor(save.buildings[shop] ?? 0);
  return Math.max(0, Math.min(level, ctx.shops[shop].levels.length));
}

/** Number of upgrade levels defined for a shop. */
export function shopMaxLevel(ctx: ShopContext, shop: ShopId): number {
  return ctx.shops[shop].levels.length;
}

/** Trader settings at an upgrade level (level rows stack in order). */
export function traderAt(ctx: ShopContext, level: number): TraderConfig {
  let t = ctx.shops.trader;
  for (const row of t.levels.slice(0, level)) t = { ...t, ...row };
  return t;
}

/** Blacksmith settings at an upgrade level (level rows stack in order). */
export function blacksmithAt(
  ctx: ShopContext,
  level: number,
): BlacksmithConfig {
  let b = ctx.shops.blacksmith;
  for (const row of b.levels.slice(0, level)) b = { ...b, ...row };
  return b;
}

function shopAt(
  ctx: ShopContext,
  shop: ShopId,
  level: number,
): TraderConfig | BlacksmithConfig {
  return shop === "trader" ? traderAt(ctx, level) : blacksmithAt(ctx, level);
}

/** One trader item slot at this level (before the shop knows what is owned). */
function rollTraderItem(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level: number,
): ItemDraft | null {
  const t = traderAt(ctx, level);
  return rollItem(ctx.catalog, rng, {
    itemLevel: Math.max(
      1,
      night + randInt(rng, t.minItemLevelOffset, t.maxItemLevelOffset),
    ),
    rarityWeights: t.rarityWeights,
    source: "trader",
  });
}

/** One blacksmith masterwork slot at this level. */
function rollBlacksmithItem(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level: number,
): ItemDraft | null {
  const b = blacksmithAt(ctx, level);
  return rollItem(ctx.catalog, rng, {
    itemLevel: Math.max(1, night + b.stockItemLevelOffset),
    rarityWeights: b.stockRarityWeights,
    source: "blacksmith",
  });
}

/** Fresh trader stock: random items around the night's level plus consumables. */
export function rollTraderStock(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level = 0,
): ShopOffer[] {
  const t = traderAt(ctx, level);
  const out: ShopOffer[] = [];
  for (let i = 0; i < t.itemCount; i++) {
    const item = rollTraderItem(ctx, night, rng, level);
    if (item) out.push({ kind: "item", item, qty: 1 });
  }
  for (const c of t.consumables) {
    if (!ctx.consumables.items[c.id]) continue;
    if (rng() * 100 < c.chancePct) {
      out.push({ kind: "consumable", id: c.id, qty: c.qty });
    }
  }
  return out;
}

/** Blacksmith masterwork stock: rolled items at the night's level (upgrades only). */
export function rollBlacksmithStock(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level = 0,
): ShopOffer[] {
  const b = blacksmithAt(ctx, level);
  const out: ShopOffer[] = [];
  for (let i = 0; i < b.stockCount; i++) {
    const item = rollBlacksmithItem(ctx, night, rng, level);
    if (item) out.push({ kind: "item", item, qty: 1 });
  }
  return out;
}

/** Unique ids the save already carries (worn items stay in `gear.items`). */
function ownedUniqueIds(save: SaveGame): Set<string> {
  const out = new Set<string>();
  for (const item of save.gear.items) {
    if (item.uniqueId) out.add(item.uniqueId);
  }
  return out;
}

/**
 * The one-unique rule over a stock list: a row is hidden when the save already
 * has its unique (worn or in the bag), and a repeat of an earlier row's unique
 * is hidden too, so a unique shows at most once. `claimed` is what the visible
 * rows hold (owned uniques plus shown stock), which a refill has to avoid when
 * it rolls replacements. Shared by the stock refill and the panel list so the
 * two can never disagree about which row is hidden.
 */
export function uniqueStockRule(
  save: SaveGame,
  offers: readonly ShopOffer[],
): { hidden: boolean[]; claimed: Set<string> } {
  const claimed = ownedUniqueIds(save);
  const hidden = offers.map((offer) => {
    const uniqueId = offer.kind === "item" ? offer.item.uniqueId : undefined;
    if (!uniqueId) return false;
    if (claimed.has(uniqueId)) return true;
    claimed.add(uniqueId);
    return false;
  });
  return { hidden, claimed };
}

/**
 * Rolls a hidden slot may ask for before its row is dropped. Each roll is a
 * rejection sample: a roll that lands on an already-claimed unique is discarded
 * and rolled again, so the replacement keeps the stock's normal odds among the
 * items the shop can sell. Six attempts make an exhausted pool the only
 * realistic way to run out.
 */
const HIDDEN_SLOT_ROLLS = 6;

/** A fresh stock row at this shop's level, skipping uniques already claimed. */
function refillStockRow(
  ctx: ShopContext,
  shop: ShopId,
  night: number,
  level: number,
  rng: Rng,
  claimed: Set<string>,
): ShopOffer | null {
  for (let i = 0; i < HIDDEN_SLOT_ROLLS; i++) {
    const item =
      shop === "trader"
        ? rollTraderItem(ctx, night, rng, level)
        : rollBlacksmithItem(ctx, night, rng, level);
    if (!item || (item.uniqueId && claimed.has(item.uniqueId))) continue;
    if (item.uniqueId) claimed.add(item.uniqueId);
    return { kind: "item", item, qty: 1 };
  }
  return null;
}

/**
 * Replace the stock rows the one-unique rule hides with fresh rolls, so a
 * hidden unique fills its slot instead of shrinking the day's stock. Returns
 * the same save when no row is hidden. A row is dropped only when every
 * replacement roll is hidden too (an exhausted pool has nothing sellable);
 * dropping also keeps this idempotent, since a kept hidden row would be rolled
 * again on every visit.
 */
function refillHiddenStock(
  save: SaveGame,
  ctx: ShopContext,
  shop: ShopId,
  rng: Rng,
): SaveGame {
  const stock = save.shops[shop];
  if (!stock || stock.length === 0) return save;
  const { hidden, claimed } = uniqueStockRule(save, stock);
  if (!hidden.includes(true)) return save;
  const level = shopLevel(save, ctx, shop);
  const rows = stock.flatMap((offer, i): ShopOffer[] => {
    if (!hidden[i]) return [offer];
    const row = refillStockRow(ctx, shop, save.night, level, rng, claimed);
    return row ? [row] : [];
  });
  return { ...save, shops: { ...save.shops, [shop]: rows } };
}

/**
 * Roll the day's trader / blacksmith stock when missing (first visit after a
 * night), then refill any row hidden by the one-unique rule, so a save stocked
 * before that rule is healed on its next visit.
 */
export function ensureShopStock(
  save: SaveGame,
  ctx: ShopContext,
  rng: Rng,
): SaveGame {
  const traderLevel = shopLevel(save, ctx, "trader");
  const stocked: SaveGame =
    save.shops.trader && save.shops.blacksmith && save.shops.requests
      ? save
      : {
          ...save,
          shops: {
            requests:
              save.shops.requests ??
              rollBuyRequests(
                ctx.catalog,
                ctx.shops.trader.requests,
                traderAt(ctx, traderLevel).requestCount,
                rng,
              ),
            trader:
              save.shops.trader ??
              rollTraderStock(ctx, save.night, rng, traderLevel),
            blacksmith:
              save.shops.blacksmith ??
              rollBlacksmithStock(
                ctx,
                save.night,
                rng,
                shopLevel(save, ctx, "blacksmith"),
              ),
          },
        };
  return refillHiddenStock(
    refillHiddenStock(stocked, ctx, "trader", rng),
    ctx,
    "blacksmith",
    rng,
  );
}

/** Sell the best matching bag item to the trader's buy request `index`. */
export function fillTraderRequest(
  save: SaveGame,
  ctx: ShopContext,
  index: number,
): FillRequestResult {
  return fillBuyRequest(save, ctx.catalog, ctx.shops.trader.requests, index);
}

/** Pay `rerollCost` for fresh trader stock (needs a trader upgrade). */
export function rerollTrader(
  save: SaveGame,
  ctx: ShopContext,
  rng: Rng,
  policy?: EconomyPolicy,
): BuyResult {
  const level = shopLevel(save, ctx, "trader");
  const cost = traderAt(ctx, level).rerollCost;
  if (cost <= 0) {
    return { save, ok: false, message: "Upgrade the trader to reroll" };
  }
  if (!hasEnoughGold(save, cost, policy)) {
    return { save, ok: false, message: `Need ${cost}g (have ${save.gold}g)` };
  }
  const rerolled: SaveGame = {
    ...save,
    gold: spendGold(save.gold, cost, policy),
    shops: {
      ...save.shops,
      trader: rollTraderStock(ctx, save.night, rng, level),
    },
  };
  return {
    save: refillHiddenStock(rerolled, ctx, "trader", rng),
    ok: true,
    message: `New stock for ${cost}g`,
  };
}

/**
 * Blacksmith offers: the day's masterwork `stock` first, then the catalogue
 * unlocked by `night` (plain common bases) and consumables.
 */
export function blacksmithOffers(
  ctx: ShopContext,
  night: number,
  level = 0,
  stock: readonly ShopOffer[] = [],
): ShopOffer[] {
  const b = blacksmithAt(ctx, level);
  const unlockedBy = night + b.unlockNightsEarly;
  const out: ShopOffer[] = [...stock];
  for (const row of b.items) {
    if (row.unlockNight > unlockedBy) continue;
    if (!ctx.catalog.bases[row.baseId]) continue;
    const item = createBaseItem(ctx.catalog, row.baseId, 1);
    out.push({ kind: "item", item, qty: null });
  }
  for (const row of b.consumables) {
    if (row.unlockNight > unlockedBy || !ctx.consumables.items[row.id]) {
      continue;
    }
    out.push({ kind: "consumable", id: row.id, qty: null });
  }
  return out;
}

/** Next blacksmith unlock after `night` (for the "more at night N" hint), or null. */
export function nextBlacksmithUnlock(
  ctx: ShopContext,
  night: number,
  level = 0,
): number | null {
  const early = blacksmithAt(ctx, level).unlockNightsEarly;
  const later = [
    ...ctx.shops.blacksmith.items,
    ...ctx.shops.blacksmith.consumables,
  ]
    .map((r) => Math.max(1, r.unlockNight - early))
    .filter((n) => n > night);
  return later.length ? Math.min(...later) : null;
}

export function shopOffers(
  save: SaveGame,
  ctx: ShopContext,
  shop: ShopId,
): ShopOffer[] {
  return shop === "trader"
    ? (save.shops.trader ?? [])
    : blacksmithOffers(
        ctx,
        save.night,
        shopLevel(save, ctx, "blacksmith"),
        save.shops.blacksmith ?? [],
      );
}

export function shopTitle(ctx: ShopContext, shop: ShopId): string {
  return ctx.shops[shop].title;
}

/** Gold price of an offer at this shop level (null when its data row is gone). */
export function offerPrice(
  ctx: ShopContext,
  shop: ShopId,
  offer: ShopOffer,
  level = 0,
): number | null {
  const mul = shopAt(ctx, shop, level).priceMulPct / 100;
  if (offer.kind === "consumable") {
    const def = ctx.consumables.items[offer.id];
    return def ? Math.max(1, Math.round(def.price * mul)) : null;
  }
  const r = resolveItem(ctx.catalog, { ...offer.item, uid: 0 });
  return r ? Math.max(1, Math.round(r.price * mul)) : null;
}

export type BuyResult = { save: SaveGame; ok: boolean; message: string };

/** Buy one unit of an offer: checks gold, bag space and stack size. */
export function buyOffer(
  save: SaveGame,
  ctx: ShopContext,
  shop: ShopId,
  index: number,
  policy?: EconomyPolicy,
): BuyResult {
  const offers = shopOffers(save, ctx, shop);
  const offer = offers[index];
  if (!offer || offer.qty === 0) {
    return { save, ok: false, message: "Sold out" };
  }
  const price = offerPrice(ctx, shop, offer, shopLevel(save, ctx, shop));
  if (price === null)
    return { save, ok: false, message: "No longer available" };
  if (!hasEnoughGold(save, price, policy)) {
    return { save, ok: false, message: `Need ${price}g (have ${save.gold}g)` };
  }
  let next: SaveGame;
  let name: string;
  if (offer.kind === "item") {
    if (bagItems(save.gear).length >= ctx.loot.inventoryCapacity) {
      return { save, ok: false, message: "Bag is full — sell something first" };
    }
    next = { ...save, gear: addItem(save.gear, offer.item).gear };
    name = resolveItem(ctx.catalog, { ...offer.item, uid: 0 })?.name ?? "item";
  } else {
    const r = addConsumable(save, offer.id, 1, ctx.consumables);
    if (r.added === 0) {
      return { save, ok: false, message: "You can't carry more of those" };
    }
    next = r.save;
    name = ctx.consumables.items[offer.id]!.name;
  }
  next = { ...next, gold: spendGold(next.gold, price, policy) };
  if (offer.qty !== null) {
    // Limited rows live in the saved stock (trader list / blacksmith masterworks first).
    // Only saved stock rows (trader list, blacksmith masterworks) have a qty.
    const stock = [...save.shops[shop]!];
    if (offer.qty <= 1) stock.splice(index, 1);
    else stock[index] = { ...offer, qty: offer.qty - 1 };
    next = { ...next, shops: { ...next.shops, [shop]: stock } };
  }
  return { save: next, ok: true, message: `Bought ${name} for ${price}g` };
}

/** Saved shop block with bad rows dropped (missing → restock on next visit). */
export function normalizeSaveShops(raw: unknown): SaveShops {
  const block = raw && typeof raw === "object" ? (raw as SaveShopsRaw) : {};
  return {
    trader: normalizeStock(block.trader),
    blacksmith: normalizeStock(block.blacksmith),
    requests: normalizeSaveRequests(block.requests),
  };
}

type SaveShopsRaw = {
  trader?: unknown;
  blacksmith?: unknown;
  requests?: unknown;
};

function normalizeStock(list: unknown): ShopOffer[] | null {
  if (!Array.isArray(list)) return null;
  return list.filter(
    (o): o is ShopOffer =>
      !!o &&
      typeof o === "object" &&
      ((o.kind === "item" && !!o.item && typeof o.item.baseId === "string") ||
        (o.kind === "consumable" && typeof o.id === "string")) &&
      (o.qty === null || typeof o.qty === "number"),
  );
}

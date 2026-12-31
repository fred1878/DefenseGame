import {
  type EconomyPolicy,
  hasEnoughGold,
  spendGold,
} from "../core/economyPolicy";
import bundledShops from "../../public/data/shops.json";
import { normalizeShops } from "../core/data/normalizeShops";
import {
  BLACKSMITH_REROLL_FLAG,
  saveHasFlag,
} from "../core/save/dayTonightFlags";
import type { DaySegment, SaveGame } from "../core/save/saveTypes";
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
import { addItem, bagItems, ownedUniqueIds } from "./inventory";
import {
  createBaseItem,
  rollItem,
  type ItemDraft,
  type RarityWeights,
} from "./itemGen";
import { resolveItem } from "./itemStats";
import { getLootConfig, type LootConfig } from "./loot";
import { recordUniqueDiscovery } from "./uniqueCodex";
import type { GearCatalog, ItemType } from "./gearTypes";
import {
  GEAR_SHOP_CATEGORIES,
  gearShopCategoryForType,
  type GearShopCategory,
  ITEM_TYPES_BY_SHOP_CATEGORY,
} from "./itemCategories";
import { pickWeighted, randInt, type Rng } from "../core/rng";
import {
  bagCapacityWithPermanents,
  traderRequestCount,
} from "../systems/permanents";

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

/** Relative weights for weapons / armour / jewellery before subtype picks. */
export type TraderTypeWeights = Record<GearShopCategory, number>;

/** Per-slot weights inside a category (armour defaults to equal slot types). */
export type TraderSubtypeWeights = {
  weapons?: Partial<Record<"meleeWeapon" | "rangedWeapon", number>>;
  jewellery?: Partial<Record<"ring" | "trinket", number>>;
};

export type TraderConfig = TraderLevelFields & {
  title: string;
  consumables: { id: string; qty: number; chancePct: number }[];
  /** Nightly buy requests: payout and roll odds. */
  requests: BuyRequestsConfig;
  /** When set, each gear slot picks category then subtype from `typeSubtypeWeights`. */
  typeWeights?: TraderTypeWeights;
  typeSubtypeWeights?: TraderSubtypeWeights;
  /**
   * At this shop upgrade level or above, at least one gear row targets jewellery
   * (even when category rolls miss).
   */
  guaranteedJewelleryFromLevel?: number;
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
export type SaveDayShopSession = {
  shopId: string;
  /** Segment the session was rolled in; it ends when the day leaves it. */
  segment: DaySegment;
  stock: ShopOffer[];
};

export type SaveShops = {
  trader: ShopOffer[] | null;
  blacksmith: ShopOffer[] | null;
  requests?: BuyRequest[] | null;
  /** Day vendors unlocked via `unlockShop` rewards (`day_shops.json`); kept across night restock. */
  unlockedShopIds?: string[];
  /** Today's rolled segment vendor sessions; cleared on night restock and next commit. */
  segmentShops?: SaveDayShopSession[];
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

/** Masterwork stock the blacksmith offers at the save's current level. */
export function blacksmithStockCount(save: SaveGame, ctx: ShopContext): number {
  return blacksmithAt(ctx, shopLevel(save, ctx, "blacksmith")).stockCount;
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

function traderItemLevel(t: TraderConfig, night: number, rng: Rng): number {
  return Math.max(
    1,
    night + randInt(rng, t.minItemLevelOffset, t.maxItemLevelOffset),
  );
}

/** One trader item slot at this level (before the shop knows what is owned). */
function rollTraderItem(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level: number,
  claimedUniques?: ReadonlySet<string>,
  types?: readonly ItemType[],
): ItemDraft | null {
  const t = traderAt(ctx, level);
  return rollItem(ctx.catalog, rng, {
    itemLevel: traderItemLevel(t, night, rng),
    rarityWeights: t.rarityWeights,
    source: "trader",
    ...(types ? { types } : {}),
    ...(claimedUniques ? { claimedUniques } : {}),
  });
}

function shuffleInPlace<T>(rng: Rng, arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i);
    const swap = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = swap;
  }
}

/** Weight for `type` in a partial subtype map; unlisted types default to 1. */
function subtypeWeight(
  weights: Partial<Record<ItemType, number>> | undefined,
  type: ItemType,
): number {
  return weights?.[type] ?? 1;
}

function pickTraderSlotType(
  rng: Rng,
  category: GearShopCategory,
  subtypes: TraderSubtypeWeights | undefined,
): ItemType {
  if (category === "armour") {
    const types = ITEM_TYPES_BY_SHOP_CATEGORY.armour;
    // A constant weight over a non-empty list always picks.
    return pickWeighted(rng, types, () => 1)!;
  }
  if (category === "weapons") {
    const types = ITEM_TYPES_BY_SHOP_CATEGORY.weapons;
    const w = subtypes?.weapons;
    return (
      pickWeighted(rng, types, (type) => subtypeWeight(w, type)) ?? types[0]!
    );
  }
  const types = ITEM_TYPES_BY_SHOP_CATEGORY.jewellery;
  const w = subtypes?.jewellery;
  return (
    pickWeighted(rng, types, (type) => subtypeWeight(w, type)) ?? types[0]!
  );
}

/**
 * Per-slot item types for one restock: category weights, subtype weights,
 * optional jewellery guarantee, then shuffled order.
 */
export function planTraderGearSlotTypes(
  t: TraderConfig,
  shopLevel: number,
  rng: Rng,
): ItemType[] {
  const weights = t.typeWeights;
  if (!weights) return [];
  const categories: GearShopCategory[] = [];
  for (let i = 0; i < t.itemCount; i++) {
    const cat =
      pickWeighted(rng, GEAR_SHOP_CATEGORIES, (c) => weights[c]) ?? "armour";
    categories.push(cat);
  }
  const fromLevel = t.guaranteedJewelleryFromLevel ?? 0;
  if (
    fromLevel > 0 &&
    shopLevel >= fromLevel &&
    !categories.includes("jewellery")
  ) {
    categories[randInt(rng, 0, categories.length - 1)] = "jewellery";
  }
  const types = categories.map((cat) =>
    pickTraderSlotType(rng, cat, t.typeSubtypeWeights),
  );
  shuffleInPlace(rng, types);
  return types;
}

function rollTraderStockSlot(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level: number,
  claimed: Set<string> | undefined,
  types?: readonly ItemType[],
): ItemDraft | null {
  let item = rollTraderItem(ctx, night, rng, level, claimed, types);
  if (!item && types) {
    item = rollTraderItem(ctx, night, rng, level, claimed);
  }
  return item;
}

/** One blacksmith masterwork slot at this level. */
function rollBlacksmithItem(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level: number,
  claimedUniques?: ReadonlySet<string>,
): ItemDraft | null {
  const b = blacksmithAt(ctx, level);
  return rollItem(ctx.catalog, rng, {
    itemLevel: Math.max(1, night + b.stockItemLevelOffset),
    rarityWeights: b.stockRarityWeights,
    source: "blacksmith",
    ...(claimedUniques ? { claimedUniques } : {}),
  });
}

/**
 * Fresh trader stock: random items around the night's level plus consumables.
 * `claimedUniques` (the save's uniques and the rows another shop is showing)
 * stay out of every row, and each rolled row joins that set, so one restock
 * can neither duplicate a unique it must not show nor hand out two copies.
 */
/** Share of trader gear rows in each shop-filter category (0 when stock is empty). */
export function traderGearCategoryShares(
  catalog: GearCatalog,
  stock: readonly ShopOffer[] | null | undefined,
): Record<GearShopCategory, number> {
  const counts: Record<GearShopCategory, number> = {
    weapons: 0,
    armour: 0,
    jewellery: 0,
  };
  let total = 0;
  if (!stock) return counts;
  for (const offer of stock) {
    if (offer.kind !== "item") continue;
    total++;
    const base = catalog.bases[offer.item.baseId];
    if (!base) continue;
    const cat = gearShopCategoryForType(base.type);
    if (cat) counts[cat]++;
  }
  if (total === 0) return counts;
  return {
    weapons: (100 * counts.weapons) / total,
    armour: (100 * counts.armour) / total,
    jewellery: (100 * counts.jewellery) / total,
  };
}

export function rollTraderStock(
  ctx: ShopContext,
  night: number,
  rng: Rng,
  level = 0,
  claimedUniques?: ReadonlySet<string>,
): ShopOffer[] {
  const t = traderAt(ctx, level);
  const claimed = claimedUniques ? new Set(claimedUniques) : undefined;
  const out: ShopOffer[] = [];
  const slotTypes = t.typeWeights
    ? planTraderGearSlotTypes(t, level, rng)
    : null;
  const slots: readonly (ItemType | undefined)[] =
    slotTypes ?? Array.from({ length: t.itemCount }, () => undefined);
  for (const slotType of slots) {
    const item = rollTraderStockSlot(
      ctx,
      night,
      rng,
      level,
      claimed,
      slotType === undefined ? undefined : [slotType],
    );
    if (!item) continue;
    if (item.uniqueId && claimed) claimed.add(item.uniqueId);
    out.push({ kind: "item", item, qty: 1 });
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

/**
 * Walk `offers`, hiding each row whose unique `claimed` already holds and
 * claiming the rest, so a unique shows at most once. `claimed` starts with the
 * uniques the save carries (worn or in the bag), which is why a stock that
 * rolled an owned unique is hidden too.
 */
function markHiddenUniques(
  offers: readonly ShopOffer[],
  claimed: Set<string>,
): boolean[] {
  return offers.map((offer) => {
    const uniqueId = offer.kind === "item" ? offer.item.uniqueId : undefined;
    if (!uniqueId) return false;
    if (claimed.has(uniqueId)) return true;
    claimed.add(uniqueId);
    return false;
  });
}

/**
 * The one-unique rule over one shop's stock, as a grid reads it.
 *
 * The rule spans both shops: the trader's rows are claimed before the
 * blacksmith's, so the two grids can never list the same unique at once. The
 * stored stock is kept in that same order by `refillHiddenStock`, so what a
 * grid shows and what the stock holds never disagree about which row is
 * hidden.
 */
export function uniqueStockRule(
  save: SaveGame,
  shop: ShopId,
  offers: readonly ShopOffer[],
): boolean[] {
  const claimed = ownedUniqueIds(save.gear);
  const traderStock = save.shops.trader;
  if (shop === "blacksmith" && traderStock) {
    markHiddenUniques(traderStock, claimed);
  }
  return markHiddenUniques(offers, claimed);
}

/** A fresh stock row at this shop's level, skipping uniques already claimed. */
function refillStockRow(
  ctx: ShopContext,
  shop: ShopId,
  night: number,
  level: number,
  rng: Rng,
  claimed: Set<string>,
): ShopOffer | null {
  const item =
    shop === "trader"
      ? rollTraderItem(ctx, night, rng, level, claimed)
      : rollBlacksmithItem(ctx, night, rng, level, claimed);
  if (!item) return null;
  if (item.uniqueId) claimed.add(item.uniqueId);
  return { kind: "item", item, qty: 1 };
}

/**
 * Replace the stock rows the one-unique rule hides with fresh rolls, so a
 * hidden unique fills its slot instead of shrinking the day's stock. Both shops
 * are healed together against one claimed set — the save's uniques, then the
 * trader's rows, then the blacksmith's — so a unique can sit in only one grid.
 *
 * `only` heals just that shop's rows and leaves the other shop's stock exactly
 * as it was (the paid trader reroll must never hide or reroll a forge row).
 *
 * Returns the same save when no row is hidden. A hidden slot always comes back:
 * a roll whose fitting uniques are all claimed falls back to a plain item of
 * its rarity. Only a roll that finds no base at all is dropped, which also
 * keeps this idempotent, since a kept hidden row would be rolled again on every
 * visit.
 */
function refillHiddenStock(
  save: SaveGame,
  ctx: ShopContext,
  rng: Rng,
  only?: ShopId,
): SaveGame {
  const claimed = ownedUniqueIds(save.gear);
  // Mark both stocks before rolling any replacement: a new row may not land on
  // a unique the other shop is keeping today.
  const hidden: Partial<Record<ShopId, boolean[]>> = {};
  for (const shop of SHOP_IDS) {
    const stock = save.shops[shop];
    if (!stock || stock.length === 0) continue;
    const flags = markHiddenUniques(stock, claimed);
    if (flags.includes(true)) hidden[shop] = flags;
  }
  const healed = SHOP_IDS.filter(
    (shop) => hidden[shop] && (!only || shop === only),
  );
  if (healed.length === 0) return save;
  const shops: SaveShops = { ...save.shops };
  for (const shop of healed) {
    const stock = save.shops[shop]!;
    const flags = hidden[shop]!;
    const level = shopLevel(save, ctx, shop);
    shops[shop] = stock.flatMap((offer, i): ShopOffer[] => {
      if (!flags[i]) return [offer];
      const row = refillStockRow(ctx, shop, save.night, level, rng, claimed);
      return row ? [row] : [];
    });
  }
  return { ...save, shops };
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
                traderRequestCount(
                  traderAt(ctx, traderLevel).requestCount,
                  save,
                ),
                rng,
                {
                  itemLevel: save.night,
                  claimedUniques: ownedUniqueIds(save.gear),
                },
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
  return refillHiddenStock(stocked, ctx, rng);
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
  // Roll the new rows against what the save owns and what the forge is
  // showing, then heal the trader only: a paid reroll must not silently hide
  // or reroll a unique the forge is selling today.
  const claimed = ownedUniqueIds(save.gear);
  for (const offer of save.shops.blacksmith ?? []) {
    const uniqueId = offer.kind === "item" ? offer.item.uniqueId : undefined;
    if (uniqueId) claimed.add(uniqueId);
  }
  const rerolled: SaveGame = {
    ...save,
    gold: spendGold(save.gold, cost, policy),
    shops: {
      ...save.shops,
      trader: rollTraderStock(ctx, save.night, rng, level, claimed),
    },
  };
  return {
    save: refillHiddenStock(rerolled, ctx, rng, "trader"),
    ok: true,
    message: `New stock for ${cost}g`,
  };
}

/** Spend the blacksmith rush flag on one free masterwork restock. */
export function rerollBlacksmith(
  save: SaveGame,
  ctx: ShopContext,
  rng: Rng,
): BuyResult {
  if (!saveHasFlag(save, BLACKSMITH_REROLL_FLAG)) {
    return { save, ok: false, message: "No rush order to spend" };
  }
  const level = shopLevel(save, ctx, "blacksmith");
  if (blacksmithAt(ctx, level).stockCount <= 0) {
    return { save, ok: false, message: "Upgrade the blacksmith first" };
  }
  const rerolled: SaveGame = {
    ...save,
    flags: save.flags.filter((flag) => flag !== BLACKSMITH_REROLL_FLAG),
    shops: {
      ...save.shops,
      blacksmith: rollBlacksmithStock(ctx, save.night, rng, level),
    },
  };
  return {
    save: refillHiddenStock(rerolled, ctx, rng, "blacksmith"),
    ok: true,
    message: "Rush order: new masterworks",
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

type ItemOffer = Extract<ShopOffer, { kind: "item" }>;
type ItemTake = { next: SaveGame; name: string } | { fail: BuyResult };

/**
 * Take one item offer: refuse a unique the save already owns or a full bag,
 * else add the item (and record a first-find unique).
 */
function takeItemOffer(
  save: SaveGame,
  ctx: ShopContext,
  offer: ItemOffer,
): ItemTake {
  const uniqueId = offer.item.uniqueId;
  if (uniqueId && ownedUniqueIds(save.gear).has(uniqueId)) {
    return {
      fail: { save, ok: false, message: "You already own that unique" },
    };
  }
  if (
    bagItems(save.gear).length >=
    bagCapacityWithPermanents(ctx.loot.inventoryCapacity, save)
  ) {
    return {
      fail: { save, ok: false, message: "Bag is full — sell something first" },
    };
  }
  const gear = addItem(save.gear, offer.item).gear;
  return {
    next: uniqueId
      ? recordUniqueDiscovery({ ...save, gear }, uniqueId, save.night)
      : { ...save, gear },
    // `offerPrice` already refused an item that cannot resolve.
    name: resolveItem(ctx.catalog, { ...offer.item, uid: 0 })!.name,
  };
}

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
  let setReward = 0;
  if (offer.kind === "item") {
    // The grids hide a unique the save carries, but a stale selection (or a
    // stock row written before the rule) must not be able to hand out a
    // second copy: the rule is enforced here too, not only when the grid reads
    // the offer.
    const taken = takeItemOffer(save, ctx, offer);
    if ("fail" in taken) return taken.fail;
    next = taken.next;
    name = taken.name;
    // A set completed by this purchase paid its gold before the price came out.
    setReward = taken.next.gold - save.gold;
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
  return {
    save: next,
    ok: true,
    message: `Bought ${name} for ${price}g${
      setReward > 0 ? ` · set reward +${setReward}g` : ""
    }`,
  };
}

/** Saved shop block with bad rows dropped (missing → restock on next visit). */
export function normalizeSaveShops(raw: unknown): SaveShops {
  const block = raw && typeof raw === "object" ? (raw as SaveShopsRaw) : {};
  const unlockedShopIds = normalizeUnlockedShopIds(block.unlockedShopIds);
  const segmentShops = normalizeSegmentShops(block.segmentShops);
  return {
    trader: normalizeStock(block.trader),
    blacksmith: normalizeStock(block.blacksmith),
    requests: normalizeSaveRequests(block.requests),
    ...(unlockedShopIds ? { unlockedShopIds } : {}),
    ...(segmentShops ? { segmentShops } : {}),
  };
}

type SaveShopsRaw = {
  trader?: unknown;
  blacksmith?: unknown;
  requests?: unknown;
  unlockedShopIds?: unknown;
  segmentShops?: unknown;
};

const DAY_SEGMENTS: readonly DaySegment[] = ["morning", "afternoon", "evening"];

function normalizeSegmentShops(raw: unknown): SaveDayShopSession[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SaveDayShopSession[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const session = row as Partial<SaveDayShopSession>;
    if (typeof session.shopId !== "string" || session.shopId.length === 0) {
      continue;
    }
    if (!DAY_SEGMENTS.includes(session.segment as DaySegment)) continue;
    out.push({
      shopId: session.shopId,
      segment: session.segment as DaySegment,
      stock: normalizeStock(session.stock) ?? [],
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Non-empty vendor ids, deduped; absent when no usable id remains. */
function normalizeUnlockedShopIds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = new Set<string>();
  for (const id of raw) {
    if (typeof id === "string" && id.length > 0) out.add(id);
  }
  return out.size > 0 ? [...out] : undefined;
}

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

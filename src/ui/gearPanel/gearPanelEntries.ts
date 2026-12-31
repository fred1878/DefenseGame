import { consumableCount, getConsumablesConfig } from "../../gear/consumables";
import type { ConsumableDef } from "../../gear/consumableTypes";
import { bagItems, findItem, type ItemSortMode } from "../../gear/inventory";
import {
  ITEM_TYPE_DISPLAY_ORDER,
  ITEM_TYPES_BY_SHOP_CATEGORY,
} from "../../gear/itemCategories";
import {
  resolveItem,
  sellValue,
  type ResolvedItem,
} from "../../gear/itemStats";
import { RARITY_IDS, type ItemType } from "../../gear/gearTypes";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  offerPrice,
  shopLevel,
  shopOffers,
  uniqueStockRule,
} from "../../gear/shops";
import {
  SHOP_CARDS_PER_PAGE,
  SHOP_INTERIOR_CARDS_PER_PAGE,
  BAG_TILES_PER_PAGE,
  type GearFilter,
  type GearPanelState,
  type GearPanelContext,
} from "./gearPanelState";

const FILTER_TYPES: Record<
  Exclude<GearFilter, "all" | "consumables">,
  ItemType[]
> = {
  weapons: [...ITEM_TYPES_BY_SHOP_CATEGORY.weapons],
  armour: [...ITEM_TYPES_BY_SHOP_CATEGORY.armour],
  jewellery: [...ITEM_TYPES_BY_SHOP_CATEGORY.jewellery],
};

const TYPE_ORDER: ItemType[] = [...ITEM_TYPE_DISPLAY_ORDER];

/** One card / tile in a panel list (shop offer, bag item or carried consumable). */
export type PanelEntry =
  | {
      kind: "item";
      /** Shop: offer index. Bag: item uid. */
      key: number;
      item: ResolvedItem;
      /** Shop price (buy tab) or sell value (bag); null when the data row is gone. */
      price: number | null;
      /** Units left (limited shop rows); null = unlimited / owned. */
      qty: number | null;
    }
  | {
      kind: "consumable";
      key: number;
      def: ConsumableDef;
      price: number | null;
      qty: number | null;
      /** How many the player carries. */
      count: number;
    };

/** A carried potion / consumable entry. */
export type ConsumableEntry = Extract<PanelEntry, { kind: "consumable" }>;

/** Whether an entry passes a filter chip. */
export function entryMatches(entry: PanelEntry, filter: GearFilter): boolean {
  if (filter === "all") return true;
  if (filter === "consumables") return entry.kind === "consumable";
  return (
    entry.kind === "item" && FILTER_TYPES[filter].includes(entry.item.base.type)
  );
}

function sortKey(entry: PanelEntry, mode: ItemSortMode): number[] {
  if (entry.kind === "consumable") {
    // Consumables trail the gear in every mode.
    return [1, -(entry.price ?? 0)];
  }
  const r = entry.item;
  const rarity = RARITY_IDS.indexOf(r.item.rarity);
  const price = r.price;
  const keys: Record<ItemSortMode, number[]> = {
    slot: [TYPE_ORDER.indexOf(r.base.type), -r.item.itemLevel, -rarity],
    rarity: [-rarity, -price],
    value: [-price],
    level: [-r.item.itemLevel, -rarity],
  };
  return [0, ...keys[mode]];
}

/** Stable sort of entries by `mode` (ties keep shop / bag order). */
export function sortEntries(
  entries: readonly PanelEntry[],
  mode: ItemSortMode,
): PanelEntry[] {
  return entries
    .map((e, i) => ({ e, i, k: sortKey(e, mode) }))
    .sort((a, b) => {
      const n = Math.max(a.k.length, b.k.length);
      for (let j = 0; j < n; j++) {
        const d = a.k[j]! - b.k[j]!;
        if (d !== 0) return d;
      }
      return a.i - b.i;
    })
    .map((x) => x.e);
}

/**
 * Every shop offer as an entry (unsorted, unfiltered; key = offer index).
 *
 * A unique is one of a kind, so neither grid lists one the player already has
 * — worn or in the bag — and the trader's and blacksmith's grids never show
 * the same unique at once. A stock that rolled the same unique twice shows the
 * first copy only. The stock refills those rows when it is rolled, so the grid
 * normally has no gap to hide; the rule itself lives in `uniqueStockRule` so
 * both layers read the same one.
 */
export function shopEntries(
  ctx: GearPanelContext,
  save: SaveGame,
): PanelEntry[] {
  if (!ctx.shop) return [];
  const { id, ctx: shopCtx } = ctx.shop;
  const level = shopLevel(save, shopCtx, id);
  const offers = shopOffers(save, shopCtx, id);
  const hidden = uniqueStockRule(save, id, offers);
  const out: PanelEntry[] = [];
  offers.forEach((offer, key) => {
    if (hidden[key]) return;
    const price = offerPrice(shopCtx, id, offer, level);
    if (offer.kind === "consumable") {
      const def = shopCtx.consumables.items[offer.id];
      if (!def) return;
      out.push({
        kind: "consumable",
        key,
        def,
        price,
        qty: offer.qty,
        count: consumableCount(save, def.id),
      });
      return;
    }
    const item = resolveItem(ctx.catalog, { ...offer.item, uid: 0 });
    if (!item) return;
    out.push({ kind: "item", key, item, price, qty: offer.qty });
  });
  return out;
}

/** Unequipped bag items as entries priced at their sell value (key = uid). */
export function bagEntries(
  ctx: GearPanelContext,
  save: SaveGame,
): PanelEntry[] {
  const out: PanelEntry[] = [];
  for (const i of bagItems(save.gear)) {
    const item = resolveItem(ctx.catalog, i);
    if (!item) continue;
    out.push({
      kind: "item",
      key: i.uid,
      item,
      price: sellValue(item.price, ctx.loot.sellBackPct),
      qty: null,
    });
  }
  return out;
}

/** Bag entries the Sell tab lists under the active filter chip. */
export function filteredBagEntries(
  ctx: GearPanelContext,
  save: SaveGame,
  filter: GearFilter,
): PanelEntry[] {
  return bagEntries(ctx, save).filter((e) => entryMatches(e, filter));
}

function consumableDefs(ctx: GearPanelContext): ConsumableDef[] {
  return Object.values(
    (ctx.shop?.ctx.consumables ?? getConsumablesConfig()).items,
  );
}

/** Carried potions / bombs (key = index in this list). */
export function carriedConsumables(
  ctx: GearPanelContext,
  save: SaveGame,
): ConsumableEntry[] {
  return consumableDefs(ctx)
    .filter((d) => consumableCount(save, d.id) > 0)
    .map((def, key) => ({
      kind: "consumable" as const,
      key,
      def,
      price: null,
      qty: null,
      count: consumableCount(save, def.id),
    }));
}

/** The active list (filtered + sorted) for the panel's tab / view. */
export function listEntries(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): PanelEntry[] {
  if (!ctx.shop && state.view === "consumables") {
    return carriedConsumables(ctx, save);
  }
  // The Uniques tab draws the codex, not the bag.
  if (!ctx.shop && state.view === "uniques") return [];
  // Buy requests are listed by requestPanelLogic, not as cards.
  if (state.tab === "requests") return [];
  const all =
    state.tab === "shop" && ctx.shop
      ? shopEntries(ctx, save)
      : bagEntries(ctx, save);
  return sortEntries(
    all.filter((e) => entryMatches(e, state.filter)),
    state.sort,
  );
}

/** Cards / tiles per page for this panel. */
export function pageSize(ctx: GearPanelContext): number {
  if (!ctx.shop) return BAG_TILES_PER_PAGE;
  return (ctx.shopBandTop ?? 0) > 0 && !ctx.shopInterior
    ? SHOP_INTERIOR_CARDS_PER_PAGE
    : SHOP_CARDS_PER_PAGE;
}

export function pageCount(rowCount: number, perPage: number): number {
  return Math.max(1, Math.ceil(rowCount / perPage));
}

export function visibleRows<T>(
  rows: readonly T[],
  page: number,
  perPage: number,
): T[] {
  const start = page * perPage;
  return rows.slice(start, start + perPage);
}

export function selectedItem(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ResolvedItem | null {
  if (state.selectedUid === null) return null;
  const item = findItem(save.gear, state.selectedUid);
  return item ? resolveItem(ctx.catalog, item) : null;
}

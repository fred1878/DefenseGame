import { gameplayRandom } from "../../core/rng";
import { consumableCount, getConsumablesConfig } from "../../gear/consumables";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import type { ConsumableDef } from "../../gear/consumableTypes";
import {
  bagItems,
  equipItem,
  equippedSlotOf,
  findItem,
  nextSortMode,
  removeItem,
  unequipSlot,
  type ItemSortMode,
} from "../../gear/inventory";
import {
  ITEM_TYPE_DISPLAY_ORDER,
  ITEM_TYPES_BY_SHOP_CATEGORY,
} from "../../gear/itemCategories";
import {
  resolveItem,
  sellValue,
  type ResolvedItem,
} from "../../gear/itemStats";
import type { LootConfig } from "../../gear/loot";
import {
  RARITY_IDS,
  type EquipSlot,
  type GearCatalog,
  type ItemType,
} from "../../gear/gearTypes";
import type { SaveGame } from "../../core/save/saveTypes";
import type { BuildingDef } from "../../core/data/DataStore";
import type { Rng } from "../../core/rng";
import {
  buyOffer,
  ensureShopStock,
  fillTraderRequest,
  offerPrice,
  rerollTrader,
  shopLevel,
  shopOffers,
  uniqueStockRule,
  type ShopContext,
  type ShopId,
} from "../../gear/shops";
import { upgradeShop } from "../../systems/townBuildingMenu";
import { uniqueCodexEntries } from "../../gear/uniqueCodex";

/**
 * Shop card grid: 2 columns × 4 rows of the taller comparison slips. Locked
 * catalogue rows are no longer a separate band, so the page size is the same
 * either way; the constant is kept because the panels pass it through.
 */
export const SHOP_CARDS_PER_PAGE = 8;
export const SHOP_CARDS_PER_PAGE_WITH_LOCKED = 8;
/** Inventory bag grid: 7 × 3 tiles per page. */
export const BAG_TILES_PER_PAGE = 21;
/** Uniques tab: 3 × 6 codex cards per page. */
export const CODEX_CARDS_PER_PAGE = 18;

/**
 * `shop` = Buy tab, `bag` = Sell tab (shops) / the bag grid (inventory),
 * `requests` = the trader's buy requests ("Wants", trader only).
 */
export type GearPanelTab = "bag" | "shop" | "requests";
/** Inventory tabs. */
export type GearPanelView = "gear" | "consumables" | "uniques";

export const GEAR_FILTERS = [
  "all",
  "weapons",
  "armour",
  "jewellery",
  "consumables",
] as const;
export type GearFilter = (typeof GEAR_FILTERS)[number];

export type GearPanelState = {
  tab: GearPanelTab;
  view: GearPanelView;
  filter: GearFilter;
  /** Selected shop offer index (shop tab) or request index (requests tab). */
  selectedOffer: number | null;
  sort: ItemSortMode;
  page: number;
  /** Selected owned item (bag or equipped). */
  selectedUid: number | null;
  /** Selected consumable id (inventory Consumables tab). */
  selectedConsumable: string | null;
  status: string;
};

export type GearPanelCommand =
  | { type: "select"; uid: number | null }
  | { type: "selectSlot"; slot: EquipSlot }
  | { type: "selectConsumable"; id: string | null }
  | { type: "page"; delta: number }
  | { type: "sort" }
  | { type: "filter"; filter: GearFilter }
  | { type: "view"; view: GearPanelView }
  | { type: "equip" }
  | { type: "unequip" }
  | { type: "sell" }
  | { type: "sellAll" }
  | { type: "tab"; tab: GearPanelTab }
  | { type: "selectOffer"; index: number | null }
  | { type: "buy" }
  | { type: "buyEquip" }
  | { type: "upgradeShop" }
  | { type: "reroll" }
  | { type: "fillRequest" };

export type GearPanelContext = {
  catalog: GearCatalog;
  loot: LootConfig;
  /** Session debug flags (infinite gold, etc.) from the host scene. */
  registry?: Phaser.Data.DataManager;
  /**
   * When set the panel is a shop (Buy + Sell tabs). `buildings` holds the
   * shop upgrade costs (buildings.json); `rng` rolls restocks and rerolls.
   */
  shop?: {
    id: ShopId;
    ctx: ShopContext;
    buildings?: Readonly<Record<string, BuildingDef>>;
    rng?: Rng;
  };
};

export function createGearPanelState(
  tab: GearPanelTab = "bag",
): GearPanelState {
  return {
    tab,
    view: "gear",
    filter: "all",
    selectedOffer: null,
    sort: "slot",
    page: 0,
    selectedUid: null,
    selectedConsumable: null,
    status: "",
  };
}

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
        const d = (a.k[j] ?? 0) - (b.k[j] ?? 0);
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
): PanelEntry[] {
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

/** Cards / tiles per page for this panel and tab. */
export function pageSize(ctx: GearPanelContext, hasLockedRow: boolean): number {
  if (!ctx.shop) return BAG_TILES_PER_PAGE;
  return hasLockedRow ? SHOP_CARDS_PER_PAGE_WITH_LOCKED : SHOP_CARDS_PER_PAGE;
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

export type GearPanelActions = {
  canEquip: boolean;
  canUnequip: boolean;
  canSell: boolean;
  sellPrice: number;
};

export function gearPanelActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): GearPanelActions {
  const sel = selectedItem(ctx, save, state);
  if (!sel) {
    return { canEquip: false, canUnequip: false, canSell: false, sellPrice: 0 };
  }
  const equipped = equippedSlotOf(save.gear, sel.item.uid) !== undefined;
  return {
    canEquip: !equipped,
    canUnequip: equipped,
    canSell: true,
    sellPrice: sellValue(sel.price, ctx.loot.sellBackPct),
  };
}

/**
 * Clamp the page to the list. `perPage` comes from the panel (the shop grid
 * loses a row when "Coming soon" shows).
 */
export function clampPage(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  perPage = pageSize(ctx, false),
): GearPanelState {
  const uniques = state.view === "uniques";
  const rows = uniques
    ? uniqueCodexEntries(ctx.catalog, save).length
    : listEntries(ctx, save, state).length;
  const pages = pageCount(rows, uniques ? CODEX_CARDS_PER_PAGE : perPage);
  return { ...state, page: Math.min(Math.max(0, state.page), pages - 1) };
}

const cleared = (state: GearPanelState): GearPanelState => ({
  ...state,
  page: 0,
  selectedOffer: null,
  selectedUid: null,
  selectedConsumable: null,
  status: "",
});

type GearPanelReduceFrame = {
  ctx: GearPanelContext;
  save: SaveGame;
  state: GearPanelState;
  sel: ReturnType<typeof selectedItem>;
  clamp: (s: SaveGame, st: GearPanelState) => GearPanelState;
};

type GearPanelReduceResult = { save: SaveGame; state: GearPanelState };

type NavCommand = Extract<
  GearPanelCommand,
  {
    type:
      | "select"
      | "selectSlot"
      | "selectConsumable"
      | "page"
      | "sort"
      | "filter"
      | "view"
      | "tab"
      | "selectOffer";
  }
>;
type BagCommand = Extract<
  GearPanelCommand,
  { type: "equip" | "unequip" | "sell" | "sellAll" }
>;
type ShopCommand = Extract<
  GearPanelCommand,
  { type: "buy" | "buyEquip" | "upgradeShop" | "reroll" | "fillRequest" }
>;

/** Selection, paging, sort, filter, view and tab changes (save never changes). */
function reduceGearPanelNav(
  { save, state, clamp }: GearPanelReduceFrame,
  cmd: NavCommand,
): GearPanelReduceResult {
  switch (cmd.type) {
    case "select":
      return {
        save,
        state: {
          ...state,
          // Tapping the selected tile again clears the selection.
          selectedUid: cmd.uid === state.selectedUid ? null : cmd.uid,
          status: "",
        },
      };
    case "selectSlot": {
      const uid = save.gear.equipped[cmd.slot] ?? null;
      return {
        save,
        state: {
          ...state,
          selectedUid: uid !== null && uid === state.selectedUid ? null : uid,
          status: "",
        },
      };
    }
    case "selectConsumable":
      return {
        save,
        state: {
          ...state,
          selectedConsumable:
            cmd.id === state.selectedConsumable ? null : cmd.id,
          status: "",
        },
      };
    case "page":
      return {
        save,
        state: clamp(save, { ...state, page: state.page + cmd.delta }),
      };
    case "sort":
      return {
        save,
        state: { ...state, sort: nextSortMode(state.sort), page: 0 },
      };
    case "filter":
      return { save, state: { ...cleared(state), filter: cmd.filter } };
    case "view":
      return { save, state: { ...cleared(state), view: cmd.view } };
    case "tab":
      // A chip filters the tab it was tapped on, so a filter chosen on Buy
      // does not narrow Sell (or Wants): every tab opens on All.
      return {
        save,
        state: { ...cleared(state), tab: cmd.tab, filter: "all" },
      };
    case "selectOffer":
      return {
        save,
        state: {
          ...state,
          selectedOffer: cmd.index === state.selectedOffer ? null : cmd.index,
          status: "",
        },
      };
  }
}

/** Equip, unequip and sell the selected item. */
function reduceGearPanelBag(
  { ctx, save, state, sel, clamp }: GearPanelReduceFrame,
  cmd: BagCommand,
): GearPanelReduceResult {
  switch (cmd.type) {
    case "equip": {
      if (!sel || equippedSlotOf(save.gear, sel.item.uid))
        return { save, state };
      const gear = equipItem(ctx.catalog, save.gear, sel.item.uid);
      const next = { ...save, gear };
      return {
        save: next,
        state: clamp(next, { ...state, status: `Equipped ${sel.name}` }),
      };
    }
    case "unequip": {
      const slot = sel ? equippedSlotOf(save.gear, sel.item.uid) : undefined;
      if (!sel || !slot) return { save, state };
      if (bagItems(save.gear).length >= ctx.loot.inventoryCapacity) {
        return {
          save,
          state: { ...state, status: "Bag is full — sell something first" },
        };
      }
      const next = { ...save, gear: unequipSlot(save.gear, slot) };
      return {
        save: next,
        state: { ...state, status: `Unequipped ${sel.name}` },
      };
    }
    case "sell": {
      if (!sel) return { save, state };
      const gold = sellValue(sel.price, ctx.loot.sellBackPct);
      const next = {
        ...save,
        gold: save.gold + gold,
        gear: removeItem(save.gear, sel.item.uid),
      };
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedUid: null,
          status: `Sold ${sel.name} for ${gold}g`,
        }),
      };
    }
    case "sellAll": {
      // Only what the active filter shows, each at its single-sale price;
      // worn gear stays worn.
      const entries = filteredBagEntries(ctx, save, state.filter);
      if (entries.length === 0) return { save, state };
      const sold = new Set(entries.map((e) => e.key));
      const gold = entries.reduce((n, e) => n + (e.price ?? 0), 0);
      const next = {
        ...save,
        gold: save.gold + gold,
        gear: {
          ...save.gear,
          items: save.gear.items.filter((i) => !sold.has(i.uid)),
        },
      };
      const count = entries.length;
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedUid: null,
          status: `Sold ${count} item${count === 1 ? "" : "s"} for ${gold}g`,
        }),
      };
    }
  }
}

/** Buy the selected offer, optionally equipping a bought item. */
function reduceGearPanelBuy(
  { ctx, save, state, clamp }: GearPanelReduceFrame,
  equipAfter: boolean,
): GearPanelReduceResult {
  if (!ctx.shop || state.selectedOffer === null) return { save, state };
  const offer = shopOffers(save, ctx.shop.ctx, ctx.shop.id)[
    state.selectedOffer
  ];
  const r = buyOffer(
    save,
    ctx.shop.ctx,
    ctx.shop.id,
    state.selectedOffer,
    ctx.registry && debugEconomyPolicy(ctx.registry),
  );
  let next = r.save;
  let status = r.message;
  if (r.ok && equipAfter && offer?.kind === "item") {
    // addItem gives the new item the save's nextUid.
    const uid = save.gear.nextUid;
    next = { ...next, gear: equipItem(ctx.catalog, next.gear, uid) };
    status = `${r.message} and equipped it`;
  }
  const offers = shopOffers(next, ctx.shop.ctx, ctx.shop.id);
  // A limited row bought out is spliced from the list: drop the selection.
  const stillThere =
    state.selectedOffer < offers.length && (!r.ok || offer?.qty !== 1);
  return {
    save: next,
    state: clamp(next, {
      ...state,
      selectedOffer: stillThere ? state.selectedOffer : null,
      status,
    }),
  };
}

/** Shop purchases, upgrades, trader rerolls and requests. */
function reduceGearPanelShop(
  frame: GearPanelReduceFrame,
  cmd: ShopCommand,
): GearPanelReduceResult {
  const { ctx, save, state, clamp } = frame;
  switch (cmd.type) {
    case "buy":
    case "buyEquip":
      return reduceGearPanelBuy(frame, cmd.type === "buyEquip");
    case "upgradeShop": {
      if (!ctx.shop?.buildings) return { save, state };
      const r = upgradeShop(
        ctx.shop.buildings,
        save,
        ctx.shop.id,
        ctx.registry && debugEconomyPolicy(ctx.registry),
      );
      const next =
        r.result.kind === "upgraded"
          ? ensureShopStock(
              r.save,
              ctx.shop.ctx,
              ctx.shop.rng ?? gameplayRandom,
            )
          : r.save;
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedOffer: null,
          status: r.result.message,
        }),
      };
    }
    case "reroll": {
      if (ctx.shop?.id !== "trader") return { save, state };
      const r = rerollTrader(
        save,
        ctx.shop.ctx,
        ctx.shop.rng ?? gameplayRandom,
        ctx.registry && debugEconomyPolicy(ctx.registry),
      );
      return {
        save: r.save,
        state: clamp(r.save, {
          ...state,
          selectedOffer: null,
          page: 0,
          status: r.message,
        }),
      };
    }
    case "fillRequest": {
      if (ctx.shop?.id !== "trader" || state.selectedOffer === null) {
        return { save, state };
      }
      const r = fillTraderRequest(save, ctx.shop.ctx, state.selectedOffer);
      return {
        save: r.save,
        state: clamp(r.save, {
          ...state,
          selectedOffer: r.ok ? null : state.selectedOffer,
          status: r.message,
        }),
      };
    }
  }
}

/** Apply a panel command; returns the next save (unchanged unless gear / gold changed). */
export function reduceGearPanel(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  cmd: GearPanelCommand,
  perPage?: number,
): GearPanelReduceResult {
  const frame: GearPanelReduceFrame = {
    ctx,
    save,
    state,
    sel: selectedItem(ctx, save, state),
    clamp: (s, st) => clampPage(ctx, s, st, perPage),
  };
  switch (cmd.type) {
    case "equip":
    case "unequip":
    case "sell":
    case "sellAll":
      return reduceGearPanelBag(frame, cmd);
    case "buy":
    case "buyEquip":
    case "upgradeShop":
    case "reroll":
    case "fillRequest":
      return reduceGearPanelShop(frame, cmd);
    default:
      return reduceGearPanelNav(frame, cmd);
  }
}

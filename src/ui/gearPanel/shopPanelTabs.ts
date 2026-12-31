/**
 * Shop header, level belt inputs and filter chips.
 */
import {
  BLACKSMITH_REROLL_FLAG,
  saveHasFlag,
} from "../../core/save/dayTonightFlags";
import type { SaveGame } from "../../core/save/saveTypes";
import { hasEnoughGold } from "../../core/economyPolicy";
import { blacksmithStockCount, shopTitle } from "../../gear/shops";
import {
  entryMatches,
  GEAR_FILTERS,
  INVENTORY_FILTERS,
  bagEntries,
  filteredBagEntries,
  shopEntries,
  type GearFilter,
  type GearPanelContext,
  type GearPanelState,
  type PanelEntry,
} from "./gearPanelLogic";
import { shopEconomyPolicy, shopUpgradeInfo } from "./shopPanelLogic";

const FILTER_LABELS: Record<GearFilter, string> = {
  all: "All",
  weapons: "Weapons",
  armour: "Armour",
  jewellery: "Jewellery",
  consumables: "Consumables",
};

export type ChipView = { id: GearFilter; label: string; active: boolean };

export function tabEntries(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): PanelEntry[] {
  return state.tab === "shop" ? shopEntries(ctx, save) : bagEntries(ctx, save);
}

/**
 * Chips for the active tab: the Buy tab shows every category (stock can hold
 * consumables); the Sell tab and Inventory Gear tab show gear categories only,
 * since their lists hold gear. A fixed set holds each chip in the same slot
 * from one open to the next, whatever the night's stock (or the bag) happens
 * to carry; a category with nothing in it filters to the panel's own empty
 * note.
 */
export function filterChips(state: GearPanelState): ChipView[] {
  const filters = state.tab === "shop" ? GEAR_FILTERS : INVENTORY_FILTERS;
  return filters.map((id) => ({
    id,
    label: FILTER_LABELS[id],
    active: id === state.filter,
  }));
}

export type ShopHeaderView = {
  title: string;
  gold: string;
  buyCount: string;
  sellCount: string;
  /** The level belt under the title: where the shop stands and what's next. */
  level: {
    level: number;
    maxLevel: number;
    /** Gold for the next level, or null at the cap (and with no data). */
    cost: number | null;
    /** Trader reroll price at this level (0 = not offered). */
    reroll: number;
    /** The gold in hand covers that reroll, under the shop's own policy. */
    canReroll: boolean;
  };
};

export function shopHeader(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ShopHeaderView {
  const shop = ctx.shop!;
  // A shop panel always has its shop, and `shopUpgradeInfo` only answers null
  // without one.
  const info = shopUpgradeInfo(ctx, save)!;
  // The belt replaces the old night/level line, so it is the one place that
  // says what the next level costs and whether the gold in hand reaches it.
  const reroll = info.rerollCost;
  // A chip filters the tab it was tapped on, and each tab comes back with the
  // chip it was left on. So each badge counts its own tab's list: the live one
  // for the tab on screen, and the remembered filter for the other.
  const filterOn = (tab: "shop" | "bag"): GearFilter =>
    state.tab === tab ? state.filter : state.tabFilter[tab];
  return {
    title: shopTitle(shop.ctx, shop.id),
    level: {
      level: info.level,
      maxLevel: info.maxLevel,
      cost: info.nextCost,
      reroll,
      canReroll:
        (reroll > 0 && hasEnoughGold(save, reroll, shopEconomyPolicy(ctx))) ||
        (shop.id === "blacksmith" &&
          saveHasFlag(save, BLACKSMITH_REROLL_FLAG) &&
          blacksmithStockCount(save, shop.ctx) > 0),
    },
    gold: `${save.gold}g`,
    buyCount: String(
      shopEntries(ctx, save).filter((e) => entryMatches(e, filterOn("shop")))
        .length,
    ),
    sellCount: `${filteredBagEntries(ctx, save, filterOn("bag")).length} in bag`,
  };
}

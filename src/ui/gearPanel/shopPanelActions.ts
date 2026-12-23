/**
 * Bottom action bar, the bag purse line and the panel footnote.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { hasEnoughGold } from "../../core/economyPolicy";
import { bagItems, isItemLocked } from "../../gear/inventory";
import type { UiIconName } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import {
  bagEntries,
  filteredBagEntries,
  shopEntries,
  type GearPanelContext,
  type GearPanelState,
} from "./gearPanelLogic";

import { plural, shopEconomyPolicy, shopUpgradeInfo } from "./shopPanelLogic";
import { requestAsks } from "./shopCardVerdict";
import { bagCapacityWithPermanents } from "../../systems/permanents";

export type ActionStyle = "buy" | "equip" | "sell" | "neutral";

export type ActionView = {
  id:
    | "buy"
    | "buyEquip"
    | "sell"
    | "sellAll"
    | "equip"
    | "unequip"
    | "upgrade"
    | "reroll"
    | "fill";
  label: string;
  icon: UiIconName;
  style: ActionStyle;
  enabled: boolean;
};

/**
 * Sell tab: sell / equip the selected bag item, plus one "Sell all" that
 * sells every bag item the active filter shows (worn gear is never in it, and
 * locked gear stays put) at the usual sell-back rate. The first press shows
 * what would go and the button becomes the confirm; the second press sells.
 */
function bagActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  const entry = bagEntries(ctx, save).find((e) => e.key === state.selectedUid);
  const locked = !!entry && isItemLocked(save.gear, entry.key);
  const sellable = filteredBagEntries(ctx, save, state.filter).filter(
    (e) => !isItemLocked(save.gear, e.key),
  );
  // Bag entries carry a sell value: `bagEntries` skips a row it cannot resolve.
  const total = sellable.reduce((n, e) => n + e.price!, 0);
  return [
    {
      id: "sell",
      label: entry?.price != null ? `Sell · ${entry.price}g` : "Sell",
      icon: "coins",
      style: "sell",
      enabled: !!entry && !locked,
    },
    {
      id: "equip",
      label: "Equip",
      icon: "arrowUp",
      style: "equip",
      enabled: !!entry,
    },
    {
      id: "sellAll",
      label:
        sellable.length > 0
          ? `${state.sellAllArmed ? "Confirm" : "Sell all"} · ${total}g`
          : "Sell all",
      icon: "coins",
      style: "sell",
      enabled: sellable.length > 0,
    },
  ];
}

/** Whether the bag holds as many items as it can carry. */
function bagIsFull(ctx: GearPanelContext, save: SaveGame): boolean {
  return (
    bagItems(save.gear).length >=
    bagCapacityWithPermanents(ctx.loot.inventoryCapacity, save)
  );
}

/** Bottom action bar for the shop panel (1–3 buttons). */

export function shopActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  if (state.tab === "bag") return bagActions(ctx, save, state);
  const policy = shopEconomyPolicy(ctx);
  const entry =
    state.selectedOffer === null
      ? undefined
      : shopEntries(ctx, save).find((e) => e.key === state.selectedOffer);
  // The header's level belt buys the next level and rerolls the stall, so the
  // action bar keeps only what acts on the chosen item.
  if (!entry) return [];
  const affordable =
    entry.price !== null &&
    hasEnoughGold(save, entry.price, policy) &&
    entry.qty !== 0;
  const bagRoom = !bagIsFull(ctx, save);
  // An item needs a free bag cell; a potion stacks in the satchel it is bought
  // into. A full bag greys Buy before the tap, like the trade itself does.
  const roomy = entry.kind !== "item" || bagRoom;
  return [
    {
      id: "buy",
      label: `Buy · ${entry.price}g`,
      icon: "coins",
      style: "buy",
      enabled: affordable && roomy,
    },
    {
      id: "buyEquip",
      label: "Buy & Equip",
      icon: "arrowUp",
      style: "equip",
      enabled: affordable && entry.kind === "item" && bagRoom,
    },
  ];
}

/** How many upgrade levels the gold in hand reaches, from the shop's prices. */

function upgradesInReach(ctx: GearPanelContext, save: SaveGame): number {
  const shop = ctx.shop;
  const info = shopUpgradeInfo(ctx, save);
  if (!shop || !info) return 0;
  const costs = shop.buildings?.[shop.id]?.costByLevel ?? [];
  let gold = save.gold;
  let levels = 0;
  for (let l = info.level; l < info.maxLevel; l++) {
    const cost = costs[l];
    if (cost === undefined || cost > gold) break;
    gold -= cost;
    levels++;
  }
  return levels;
}

/**
 * The money side of the whole bag, under the grid: how much it holds and what
 * it is worth at the shop's sell-back rate, then what a stall's requests ask
 * for out of it (and what they pay), and the upgrade levels the purse in hand
 * already reaches.
 */
export function bagPurseLine(ctx: GearPanelContext, save: SaveGame): string {
  const entries = bagEntries(ctx, save);
  const worth = entries.reduce((n, e) => n + e.price!, 0);
  const parts = [plural(entries.length, "item"), `worth ${worth}g`];
  const locked = entries.filter((e) => isItemLocked(save.gear, e.key)).length;
  if (locked > 0) parts.push(`${locked} locked`);
  const asks = requestAsks(ctx, save);
  if (asks.length > 0) {
    const paid = asks.reduce((n, a) => n + a.gold, 0);
    parts.push(`${plural(asks.length, "request")} · ${paid}g`);
  }
  const upgrades = upgradesInReach(ctx, save);
  if (upgrades > 0) parts.push(`${plural(upgrades, "upgrade")} waiting`);
  return parts.join(" · ");
}

const SOLD_FOR_GOLD_STATUS = /^Sold .+ for \d+g$/;
const SELL_ALL_CONFIRM = /^Sell .+ for \d+g\? Press again$/;

/** Post-sale gold recap: hidden under footnotes when slips already show prices. */
export function footnoteStatusText(status: string): string {
  return SOLD_FOR_GOLD_STATUS.test(status) ? "" : status;
}

/**
 * Line under the action bar: the last status message, else a hint. Buy and Sell
 * skip the purse and post-sale gold recap; slips and the bar already carry
 * prices, and other Sell statuses (confirm, lock) still land here.
 */
export function shopFootnote(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): { text: string; color: string } {
  if (state.tab === "bag") {
    let text = state.status ? footnoteStatusText(state.status) : "";
    if (SELL_ALL_CONFIRM.test(text)) text = "";
    return {
      text,
      color: text ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
    };
  }
  if (state.status)
    return { text: state.status, color: DG_THEME.accentGoldBright };
  // A full bag greys Buy for the chosen item before the tap: the line says
  // why, since the card's own price is still payable in gold.
  if (state.tab === "shop" && ctx.shop) {
    const entry =
      state.selectedOffer === null
        ? undefined
        : shopEntries(ctx, save).find((e) => e.key === state.selectedOffer);
    if (entry?.kind === "item" && bagIsFull(ctx, save)) {
      // A locked piece holds a cell it cannot be sold out of, so the line
      // counts it: "sell something" is not an option for those.
      const locked = bagEntries(ctx, save).filter((e) =>
        isItemLocked(save.gear, e.key),
      ).length;
      return {
        text: `Bag is full — sell something first${locked > 0 ? ` (${locked} locked)` : ""}`,
        color: DG_THEME.stateNegative,
      };
    }
  }
  // The mockup ends on the action bar: a card already carries its price and
  // state, so the buy tab has nothing left to say under it.
  return { text: "", color: DG_THEME.textSecondary };
}

/**
 * Bottom action bar, the bag purse line and the panel footnote.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { hasEnoughGold } from "../../core/economyPolicy";
import { bagItems } from "../../gear/inventory";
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
 * sells every bag item the active filter shows (worn gear is never in it) at
 * the usual sell-back rate.
 */
function bagActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  const entry = bagEntries(ctx, save).find((e) => e.key === state.selectedUid);
  const shown = filteredBagEntries(ctx, save, state.filter);
  const total = shown.reduce((n, e) => n + (e.price ?? 0), 0);
  return [
    {
      id: "sell",
      label: entry?.price != null ? `Sell · ${entry.price}g` : "Sell",
      icon: "coins",
      style: "sell",
      enabled: !!entry,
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
      label: shown.length > 0 ? `Sell all · ${total}g` : "Sell all",
      icon: "coins",
      style: "sell",
      enabled: shown.length > 0,
    },
  ];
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
  const bagRoom = bagItems(save.gear).length < ctx.loot.inventoryCapacity;
  return [
    {
      id: "buy",
      label: entry.price !== null ? `Buy · ${entry.price}g` : "Buy",
      icon: "coins",
      style: "buy",
      enabled: affordable,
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
  const worth = entries.reduce((n, e) => n + (e.price ?? 0), 0);
  const parts = [plural(entries.length, "item"), `worth ${worth}g`];
  const asks = requestAsks(ctx, save);
  if (asks.length > 0) {
    const paid = asks.reduce((n, a) => n + a.gold, 0);
    parts.push(`${plural(asks.length, "request")} · ${paid}g`);
  }
  const upgrades = upgradesInReach(ctx, save);
  if (upgrades > 0) parts.push(`${plural(upgrades, "upgrade")} waiting`);
  return parts.join(" · ");
}

/**
 * Line under the action bar: the last status message, else a hint. The buy tab
 * keeps the bar bare (a card already carries its price and state); the Sell tab
 * spends it on the bag's money, which is the one thing a sale panel owes the
 * player and the grid itself never says.
 */
export function shopFootnote(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): { text: string; color: string } {
  if (state.status)
    return { text: state.status, color: DG_THEME.accentGoldBright };
  if (state.tab === "requests" && ctx.shop) {
    const pays = ctx.shop.ctx.shops.trader.requests.payoutPct;
    return {
      text: `Requests pay ${pays}%.`,
      color: DG_THEME.textSecondary,
    };
  }
  if (state.tab === "bag") {
    return { text: bagPurseLine(ctx, save), color: DG_THEME.textSecondary };
  }
  // The mockup ends on the action bar: a card already carries its price and
  // state, so the buy tab has nothing left to say under it.
  return { text: "", color: DG_THEME.textSecondary };
}

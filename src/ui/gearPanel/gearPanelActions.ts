import { equippedSlotOf, isItemLocked } from "../../gear/inventory";
import { itemCannotUnequip } from "../../gear/traitSmith";
import { sellValue } from "../../gear/itemStats";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  listEntries,
  pageSize,
  pageCount,
  selectedItem,
} from "./gearPanelEntries";
import { codexGroupEntries, uniqueCodexEntries } from "../../gear/uniqueCodex";
import { CODEX_CARDS_PER_PAGE } from "./gearPanelState";
import type { GearPanelState, GearPanelContext } from "./gearPanelState";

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
  const bound = itemCannotUnequip(ctx.catalog, sel.item);
  return {
    canEquip: !equipped,
    canUnequip: equipped && !bound,
    // Only bag items sell: a worn one has to come off first, and a locked
    // one has to be unlocked.
    canSell: !equipped && !isItemLocked(save.gear, sel.item.uid),
    sellPrice: sellValue(sel.price, ctx.loot.sellBackPct),
  };
}

/**
 * Clamp the page to the list. `perPage` comes from the panel, which passes its
 * own page size for the tab it shows.
 */
export function clampPage(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  perPage = pageSize(ctx),
): GearPanelState {
  const uniques = state.view === "uniques";
  const rows = uniques
    ? codexGroupEntries(uniqueCodexEntries(ctx.catalog, save), state.codexGroup)
        .length
    : listEntries(ctx, save, state).length;
  const pages = pageCount(rows, uniques ? CODEX_CARDS_PER_PAGE : perPage);
  return { ...state, page: Math.min(Math.max(0, state.page), pages - 1) };
}

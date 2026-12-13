import { equippedSlotOf } from "../../gear/inventory";
import { sellValue } from "../../gear/itemStats";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  listEntries,
  pageSize,
  pageCount,
  selectedItem,
} from "./gearPanelEntries";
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
  return {
    canEquip: !equipped,
    canUnequip: equipped,
    // Only bag items sell; a worn one has to come off first.
    canSell: !equipped,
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
  const pages = pageCount(listEntries(ctx, save, state).length, perPage);
  return { ...state, page: Math.min(Math.max(0, state.page), pages - 1) };
}

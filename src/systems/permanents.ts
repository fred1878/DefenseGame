import type { SaveGame } from "../core/save/saveTypes";

/** Extra bag slots granted by the `bag_row_5` permanent. */
export const BAG_ROW_5_SLOTS = 5;

/** True when the save owns the one-time permanent upgrade `id`. */
export function hasPermanent(save: SaveGame, id: string): boolean {
  return save.permanents?.includes(id) ?? false;
}

/** Bag capacity after permanent upgrades (`bag_row_5` adds one row). */
export function bagCapacityWithPermanents(
  baseCapacity: number,
  save: SaveGame,
): number {
  const base = Math.max(0, baseCapacity);
  return base + (hasPermanent(save, "bag_row_5") ? BAG_ROW_5_SLOTS : 0);
}

/** Structure-slot cap raises plus the `fortify_cap_+1` permanent. */
export function structureSlotCapBonus(save: SaveGame): number {
  const caps = save.caps?.structureSlots ?? 0;
  return caps + (hasPermanent(save, "fortify_cap_+1") ? 1 : 0);
}

/** Concurrent trader buy requests after `trader_request_slot`. */
export function traderRequestCount(baseCount: number, save: SaveGame): number {
  const base = Math.max(0, baseCount);
  return base + (hasPermanent(save, "trader_request_slot") ? 1 : 0);
}

/** Whether the gear panel's separate Relic slot is unlocked. */
export function relicSlotUnlocked(save: SaveGame): boolean {
  return hasPermanent(save, "relic_slot");
}

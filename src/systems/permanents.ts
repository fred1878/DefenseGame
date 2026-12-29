import type { PermanentsConfig } from "../core/data/normalizePermanents";
import type { SaveGame } from "../core/save/saveTypes";
import { getPermanentsConfig } from "../content/permanentsConfig";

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

/** Percent off Yard build and upgrade gold while `yard_discount` is owned. */
export const YARD_DISCOUNT_PCT = 20;

/** Yard gold cost after `yard_discount` (never below 1). */
export function yardDiscountedCost(save: SaveGame, cost: number): number {
  const base = Math.max(0, cost);
  if (!hasPermanent(save, "yard_discount") || base <= 0) return base;
  return Math.max(1, Math.round((base * (100 - YARD_DISCOUNT_PCT)) / 100));
}

/** Player-facing effect text for permanent `id` (`permanents.json` unlocks). */
export function permanentUnlockLabel(
  id: string,
  config: PermanentsConfig = getPermanentsConfig(),
): string {
  return (
    config.permanents.find((permanent) => permanent.id === id)?.unlocks ?? id
  );
}

/**
 * One short line naming the permanents `after` owns that `before` did not,
 * or an empty string when the activity granted no new permanent.
 */
export function unlockedPermanentLine(
  before: SaveGame,
  after: SaveGame,
): string {
  const owned = new Set(before.permanents ?? []);
  const gained = (after.permanents ?? []).filter((id) => !owned.has(id));
  if (gained.length === 0) return "";
  return `Permanent unlocked: ${gained.map((id) => permanentUnlockLabel(id)).join(" · ")}`;
}

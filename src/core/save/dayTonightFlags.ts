import type { SaveGame } from "./saveTypes";

/** Yard rush: tonight's structure repairs cost half. */
export const FORTIFY_REPAIR_DISCOUNT_FLAG = "fortify_repair_discount_50";
/** Buy-request deadline: Wants payouts are 15 points higher tonight. */
export const BUY_REQUEST_DEADLINE_FLAG = "buy_request_deadline";
/** Blacksmith rush: one free masterwork reroll. */
export const BLACKSMITH_REROLL_FLAG = "blacksmith_masterwork_reroll";
/** Fortify inspector: the yard hint shows tonight's repair quote. */
export const FORTIFY_INSPECTED_FLAG = "activity_fortify_inspected";

const TONIGHT_FLAGS = [
  FORTIFY_REPAIR_DISCOUNT_FLAG,
  BUY_REQUEST_DEADLINE_FLAG,
  BLACKSMITH_REROLL_FLAG,
  FORTIFY_INSPECTED_FLAG,
] as const;

export function saveHasFlag(save: SaveGame, flag: string): boolean {
  return save.flags.includes(flag);
}

/** Drop flags that last only until the coming night is resolved. */
export function clearTonightFlags(save: SaveGame): SaveGame {
  const flags = save.flags.filter(
    (flag) => !(TONIGHT_FLAGS as readonly string[]).includes(flag),
  );
  return flags.length === save.flags.length ? save : { ...save, flags };
}

export function yardRushRepairDiscountPct(save: SaveGame): number {
  return saveHasFlag(save, FORTIFY_REPAIR_DISCOUNT_FLAG) ? 50 : 0;
}

export function buyRequestDeadlineBonusPct(save: SaveGame): number {
  return saveHasFlag(save, BUY_REQUEST_DEADLINE_FLAG) ? 15 : 0;
}

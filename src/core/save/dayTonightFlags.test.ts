import { describe, expect, it } from "vitest";
import { createNewSave } from "./GameState";
import {
  BLACKSMITH_REROLL_FLAG,
  BUY_REQUEST_DEADLINE_FLAG,
  buyRequestDeadlineBonusPct,
  clearTonightFlags,
  FORTIFY_INSPECTED_FLAG,
  FORTIFY_REPAIR_DISCOUNT_FLAG,
  saveHasFlag,
  yardRushRepairDiscountPct,
} from "./dayTonightFlags";

describe("dayTonightFlags", () => {
  it("reads tonight flags and clears them after the night", () => {
    const save = createNewSave();
    expect(saveHasFlag(save, FORTIFY_REPAIR_DISCOUNT_FLAG)).toBe(false);
    expect(yardRushRepairDiscountPct(save)).toBe(0);
    expect(buyRequestDeadlineBonusPct(save)).toBe(0);
    expect(clearTonightFlags(save)).toBe(save);

    const flagged = {
      ...save,
      flags: [
        FORTIFY_REPAIR_DISCOUNT_FLAG,
        BUY_REQUEST_DEADLINE_FLAG,
        BLACKSMITH_REROLL_FLAG,
        FORTIFY_INSPECTED_FLAG,
        "scout_intel",
      ],
    };
    expect(yardRushRepairDiscountPct(flagged)).toBe(50);
    expect(buyRequestDeadlineBonusPct(flagged)).toBe(15);
    expect(clearTonightFlags(flagged).flags).toEqual(["scout_intel"]);
  });
});

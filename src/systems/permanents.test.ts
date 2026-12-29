import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import {
  BAG_ROW_5_SLOTS,
  bagCapacityWithPermanents,
  hasPermanent,
  relicSlotUnlocked,
  structureSlotCapBonus,
  traderRequestCount,
  yardDiscountedCost,
} from "./permanents";

function withPermanents(...ids: string[]): SaveGame {
  return { ...createNewSave(), permanents: ids };
}

describe("permanents", () => {
  it("owns permanents only when listed in the save", () => {
    const base = createNewSave();
    expect(hasPermanent(base, "relic_slot")).toBe(false);
    expect(hasPermanent(withPermanents("relic_slot"), "relic_slot")).toBe(true);
    expect(relicSlotUnlocked(base)).toBe(false);
    expect(relicSlotUnlocked(withPermanents("relic_slot"))).toBe(true);
  });

  it("adds five bag slots with bag_row_5", () => {
    const base = createNewSave();
    expect(bagCapacityWithPermanents(12, base)).toBe(12);
    expect(bagCapacityWithPermanents(12, withPermanents("bag_row_5"))).toBe(
      12 + BAG_ROW_5_SLOTS,
    );
    expect(bagCapacityWithPermanents(-3, base)).toBe(0);
  });

  it("adds a structure slot cap with fortify_cap_+1", () => {
    const base = createNewSave();
    expect(structureSlotCapBonus(base)).toBe(0);
    const saved = withPermanents("fortify_cap_+1");
    saved.caps = { ...saved.caps, structureSlots: 2 };
    expect(structureSlotCapBonus(saved)).toBe(3);
  });

  it("adds one trader request with trader_request_slot", () => {
    const base = createNewSave();
    expect(traderRequestCount(3, base)).toBe(3);
    expect(traderRequestCount(3, withPermanents("trader_request_slot"))).toBe(
      4,
    );
    expect(traderRequestCount(-1, withPermanents("trader_request_slot"))).toBe(
      1,
    );
  });

  it("takes twenty percent off Yard gold with yard_discount", () => {
    const base = createNewSave();
    expect(yardDiscountedCost(base, 50)).toBe(50);
    expect(yardDiscountedCost(withPermanents("yard_discount"), 50)).toBe(40);
    expect(yardDiscountedCost(withPermanents("yard_discount"), 1)).toBe(1);
    expect(yardDiscountedCost(withPermanents("yard_discount"), 0)).toBe(0);
    expect(yardDiscountedCost(base, -4)).toBe(0);
  });
});

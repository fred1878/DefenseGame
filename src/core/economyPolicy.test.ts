import { describe, expect, it } from "vitest";
import { createNewSave } from "./save/GameState";
import { hasEnoughGold, spendGold } from "./economyPolicy";

describe("economyPolicy", () => {
  it("spendGold leaves balance unchanged under infinite gold", () => {
    expect(spendGold(12, 99, { infiniteGold: true })).toBe(12);
  });

  it("a zero or negative cost changes nothing", () => {
    expect(spendGold(12, 0)).toBe(12);
    expect(spendGold(12, -5)).toBe(12);
    expect(hasEnoughGold(createNewSave(), 0)).toBe(true);
  });

  it("counts a balance that meets the cost exactly as enough", () => {
    const save = createNewSave();
    save.gold = 50;
    expect(hasEnoughGold(save, 50)).toBe(true);
    expect(hasEnoughGold(save, 51)).toBe(false);
  });

  it("spendGold deducts when infinite gold is off", () => {
    const save = createNewSave();
    save.gold = 50;
    expect(spendGold(save.gold, 30)).toBe(20);
    expect(hasEnoughGold(save, 100)).toBe(false);
    expect(hasEnoughGold(save, 100, { infiniteGold: true })).toBe(true);
  });

  it("treats a cost of one gold as a real cost", () => {
    const save = createNewSave();
    save.gold = 0;
    expect(hasEnoughGold(save, 1)).toBe(false);
    expect(spendGold(12, 1)).toBe(11);
  });
});

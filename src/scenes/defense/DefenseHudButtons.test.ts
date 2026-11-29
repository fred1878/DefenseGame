import { describe, expect, it } from "vitest";
import {
  consumableBadgeCount,
  DEFENSE_CONSUMABLE_BUTTON,
} from "./DefenseHudButtons";

describe("DefenseHudButtons", () => {
  it("shows only the charge count in the round button badge", () => {
    expect(consumableBadgeCount("Potion ×3")).toBe("3");
    expect(consumableBadgeCount("Bomb ×12")).toBe("12");
    expect(consumableBadgeCount("Potion")).toBe("");
  });

  it("keeps the round buttons a readable tap size", () => {
    expect(DEFENSE_CONSUMABLE_BUTTON.width).toBeGreaterThanOrEqual(44);
    expect(DEFENSE_CONSUMABLE_BUTTON.height).toBeGreaterThan(
      DEFENSE_CONSUMABLE_BUTTON.width,
    );
  });
});

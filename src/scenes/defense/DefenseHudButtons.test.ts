import { describe, expect, it } from "vitest";
import {
  consumableBadgeCount,
  DEFENSE_CONSUMABLE_BUTTON,
  defenseActionRowX,
} from "./DefenseHudButtons";

describe("DefenseHudButtons", () => {
  it("shows only the charge count in the round button badge", () => {
    expect(consumableBadgeCount("Potion ×3")).toBe("3");
    expect(consumableBadgeCount("Bomb ×12")).toBe("12");
    expect(consumableBadgeCount("Potion")).toBe("");
  });

  it("steps the action row right by one button per slot", () => {
    const safe = { top: 0, right: 0, bottom: 0, left: 0 };
    const first = defenseActionRowX(safe, 0);
    const second = defenseActionRowX(safe, 1);
    expect(first).toBeGreaterThan(0);
    expect(second - first).toBeGreaterThanOrEqual(44);
  });

  it("keeps the round buttons a readable tap size", () => {
    expect(DEFENSE_CONSUMABLE_BUTTON.width).toBeGreaterThanOrEqual(44);
    expect(DEFENSE_CONSUMABLE_BUTTON.height).toBeGreaterThan(
      DEFENSE_CONSUMABLE_BUTTON.width,
    );
  });
});

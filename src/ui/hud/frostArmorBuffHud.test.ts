import { describe, expect, it } from "vitest";
import { frostArmorBuffEntry } from "./frostArmorBuffHud";

describe("frostArmorBuffEntry", () => {
  it("hides when the shell has no charges or time left", () => {
    expect(frostArmorBuffEntry(5000, 1000, 0, 3000)).toBeNull();
    expect(frostArmorBuffEntry(4000, 1000, 2, 5000)).toBeNull();
  });

  it("falls back to the remaining time without a start stamp", () => {
    const entry = frostArmorBuffEntry(12_000, 0, 1, 7000);
    expect(entry?.durationMs).toBe(5000);
    expect(entry?.detail).toContain("1 charge ·");
  });

  it("shows charges and timer while active", () => {
    const entry = frostArmorBuffEntry(12_000, 4000, 2, 7000);
    expect(entry?.id).toBe("frost_armor");
    expect(entry?.stacks).toBe(2);
    expect(entry?.remainingMs).toBe(5000);
    expect(entry?.pulse).toBe(true);
    expect(entry?.icon).toEqual({
      sheet: "spell",
      key: "spell_icon_frost_armor",
    });
  });
});

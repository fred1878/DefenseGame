import { describe, expect, it } from "vitest";
import {
  clearAllDefenseBarSlots,
  isSpellOnDefenseBar,
  normalizeBarSlots,
  toggleSpellOnDefenseBar,
} from "./spellBarSortSlots";

describe("toggleSpellOnDefenseBar", () => {
  it("adds to the first empty slot", () => {
    const slots = ["", "fireball", "", "", "", "", "", ""];
    expect(toggleSpellOnDefenseBar(slots, "heal")).toEqual([
      "heal",
      "fireball",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  });

  it("removes when the spell is already on the bar", () => {
    const slots = ["heal", "fireball", "", "", "", "", "", ""];
    expect(toggleSpellOnDefenseBar(slots, "heal")).toEqual([
      "",
      "fireball",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  });

  it("does not add when the bar is full", () => {
    const full = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
    expect(toggleSpellOnDefenseBar(full, "heal")).toEqual([...full]);
  });

  it("normalizes short slot arrays", () => {
    expect(normalizeBarSlots(["nova"])).toHaveLength(8);
    expect(normalizeBarSlots(["nova"])[0]).toBe("nova");
    expect(normalizeBarSlots(["nova"])[1]).toBe("");
  });

  it("strips water_bolt from cast bars", () => {
    expect(normalizeBarSlots(["water_bolt", "heal"])).toEqual([
      "",
      "heal",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
    expect(toggleSpellOnDefenseBar(["", "", "", "", "", "", "", ""], "water_bolt")).toEqual(
      clearAllDefenseBarSlots(),
    );
  });
});

describe("clearAllDefenseBarSlots", () => {
  it("returns eight empty slots by default", () => {
    expect(clearAllDefenseBarSlots()).toEqual(["", "", "", "", "", "", "", ""]);
  });
});

describe("isSpellOnDefenseBar", () => {
  it("reflects membership", () => {
    expect(isSpellOnDefenseBar(["heal", ""], "heal")).toBe(true);
    expect(isSpellOnDefenseBar(["heal", ""], "nova")).toBe(false);
  });
});

describe("toggleSpellOnDefenseBar leftover branches", () => {
  it("leaves the bar unchanged when the spell id is blank", () => {
    const slots = ["heal", ""];
    expect(toggleSpellOnDefenseBar(slots, "")).toEqual(
      normalizeBarSlots(slots),
    );
  });
});

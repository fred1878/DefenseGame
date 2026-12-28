import { describe, expect, it } from "vitest";
import { SPELL_BAR } from "../config";
import {
  createDefaultSpellBarSlots,
  getSpellCatalog,
  setSpellCatalog,
} from "./spells";

describe("createDefaultSpellBarSlots", () => {
  it("pads empty slots when the catalog has too few castable spells", () => {
    const original = [...getSpellCatalog()];
    try {
      setSpellCatalog([]);
      expect(createDefaultSpellBarSlots()).toEqual(
        Array(SPELL_BAR.slotCount).fill(""),
      );
    } finally {
      setSpellCatalog(original);
    }
  });

  it("puts cooldown starters first and shadow bolt last", () => {
    const slots = createDefaultSpellBarSlots();
    expect(slots).toContain("fire_nova");
    expect(slots.indexOf("fire_nova")).toBeLessThan(slots.indexOf("fire_bolt"));
    expect(slots.indexOf("fire_bolt")).toBeLessThan(
      slots.indexOf("shadow_bolt"),
    );
    expect(slots.at(-1)).toBe("shadow_bolt");
  });

  it("treats a channeled spell that outlasts its cooldown as spammable", () => {
    const original = [...getSpellCatalog()];
    try {
      const byId = new Map(original.map((s) => [s.id, s]));
      setSpellCatalog(
        [
          "cone_of_fire",
          "blizzard",
          "fire_nova",
          "fire_bolt",
          "shadow_bolt",
        ].map((id) => byId.get(id)!),
      );
      const slots = createDefaultSpellBarSlots();
      expect(slots.slice(0, 5)).toEqual([
        "fire_nova",
        "cone_of_fire",
        "blizzard",
        "fire_bolt",
        "shadow_bolt",
      ]);
    } finally {
      setSpellCatalog(original);
    }
  });
});

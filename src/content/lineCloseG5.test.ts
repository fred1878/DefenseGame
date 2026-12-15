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
});

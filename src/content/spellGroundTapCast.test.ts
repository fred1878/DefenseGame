import { describe, expect, it } from "vitest";
import { applySpellInputTuning } from "../config/spellInput";
import { tuning } from "../tuning/gameTuning";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "./spells";
import {
  deriveGroundTapAutoCastSpellIds,
  spellGroundTapAutoCasts,
  spellGroundTapAutoCastsForDef,
} from "./spellGroundTapCast";
import { spellUsesManualGroundAim } from "./spellTargeting";

const bootCatalog = [...getSpellCatalog()];

function def(
  partial: Partial<SpellDefinition> &
    Pick<SpellDefinition, "id" | "mechanicType">,
): SpellDefinition {
  return {
    name: partial.id,
    shortLabel: partial.id,
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: `${partial.id}.png`,
    ...partial,
  };
}

const catalog: SpellDefinition[] = [
  def({
    id: "test_ground",
    mechanicType: "instant_targeted",
    targetMode: "ground",
  }),
  def({ id: "test_bolt", mechanicType: "projectile", targetMode: "enemy" }),
  def({ id: "test_nova", mechanicType: "blast", centerOnCaster: true }),
];

describe("spellGroundTapAutoCasts", () => {
  it("deriveGroundTapAutoCastSpellIds returns an empty list for no spells", () => {
    expect(deriveGroundTapAutoCastSpellIds([])).toEqual([]);
  });

  it("derives only manual-ground-aim spells from a catalog", () => {
    expect(deriveGroundTapAutoCastSpellIds(catalog)).toEqual(["test_ground"]);
  });

  it("matches each def's manual-ground-aim flag in the active catalog", () => {
    setSpellCatalog(catalog);
    try {
      for (const entry of catalog) {
        expect(spellGroundTapAutoCastsForDef(entry)).toBe(
          spellUsesManualGroundAim(entry),
        );
        expect(spellGroundTapAutoCasts(entry.id)).toBe(
          spellUsesManualGroundAim(entry),
        );
      }
    } finally {
      setSpellCatalog(bootCatalog);
    }
  });

  it("falls back to boot groundTap ids when the spell is absent from catalog", () => {
    const savedTuning = tuning("spellInput");
    setSpellCatalog([]);
    applySpellInputTuning({
      ...savedTuning,
      groundTapAutoCastSpellIds: ["off_catalog_ground"],
    });
    try {
      expect(spellGroundTapAutoCasts("off_catalog_ground")).toBe(true);
      expect(spellGroundTapAutoCasts("unknown_spell")).toBe(false);
    } finally {
      applySpellInputTuning(savedTuning);
      setSpellCatalog(bootCatalog);
    }
  });

  it("excludes caster-centered blasts and non-ground spells", () => {
    const frostNova = catalog.find((s) => s.id === "test_nova")!;
    const fireBolt = catalog.find((s) => s.id === "test_bolt")!;
    expect(spellGroundTapAutoCastsForDef(frostNova)).toBe(false);
    expect(spellGroundTapAutoCastsForDef(fireBolt)).toBe(false);
    // Id lookups need the inline catalog active, or they hit the boot fallback.
    setSpellCatalog(catalog);
    try {
      expect(spellGroundTapAutoCasts("test_nova")).toBe(false);
      expect(spellGroundTapAutoCasts("test_bolt")).toBe(false);
    } finally {
      setSpellCatalog(bootCatalog);
    }
  });
});

import { describe, expect, it } from "vitest";
import { spellById, type SpellDefinition } from "./spells";
import {
  filterSpellsByPoolSchool,
  SPELL_POOL_SCHOOL_LABEL,
  SPELL_POOL_SCHOOL_ORDER,
  spellPoolFilterOptions,
  spellPoolSchool,
} from "./spellPoolSchools";

function spell(
  id: string,
  damageType?: SpellDefinition["damageType"],
  healAmount?: number,
): SpellDefinition {
  return {
    id,
    name: id,
    shortLabel: id,
    mechanicType: damageType ? "projectile" : "heal",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 1000,
    channelMs: 0,
    iconFile: `${id}.png`,
    ...(damageType === undefined ? {} : { damageType }),
    ...(healAmount === undefined ? {} : { healAmount }),
  };
}

const CATALOG = [
  spell("fire_bolt", "fire"),
  spell("fire_blast", "fire"),
  spell("ice_bolt", "frost"),
  spell("swing", "slashing"),
  spell("arc_bomb", "lightning"),
  spell("water_totem", "water"),
  spell("shadowform", "shadow"),
  spell("heal"),
  spell("flash_heal", undefined, 40),
];

describe("spellPoolSchool", () => {
  it("groups physical subtypes under one Physical family", () => {
    expect(spellPoolSchool(spell("swing", "slashing"))).toBe("physical");
    expect(spellPoolSchool(spell("stab", "piercing"))).toBe("physical");
    expect(spellPoolSchool(spell("bonk", "bludgeoning"))).toBe("physical");
    expect(spellPoolSchool(spell("punch", "impact"))).toBe("physical");
  });

  it("keeps magic damage types as their own school", () => {
    for (const type of [
      "fire",
      "frost",
      "lightning",
      "shadow",
      "arcane",
    ] as const) {
      expect(spellPoolSchool(spell(type, type))).toBe(type);
    }
    expect(spellPoolSchool(spell("water_totem", "water"))).toBe("frost");
  });

  it("files rows without a damage type under Healing", () => {
    expect(spellPoolSchool(spell("heal"))).toBe("heal");
    expect(spellPoolSchool(spell("flash_heal", undefined, 40))).toBe("heal");
  });

  it("uses an authored pool school ahead of the damage type", () => {
    const shade = spell("shadowform", "impact");
    shade.poolSchool = "shadow";
    expect(spellPoolSchool(shade)).toBe("shadow");
    expect(spellPoolSchool(spellById("shadowform")!)).toBe("shadow");
  });
});

describe("spellPoolFilterOptions", () => {
  it("starts with All and lists only the shipped schools in chip order", () => {
    expect(spellPoolFilterOptions(CATALOG)).toEqual([
      "all",
      "physical",
      "fire",
      "frost",
      "lightning",
      "shadow",
      "heal",
    ]);
  });

  it("leaves out schools the catalog does not ship", () => {
    expect(spellPoolFilterOptions([spell("heal")])).toEqual(["all", "heal"]);
    expect(spellPoolFilterOptions([])).toEqual(["all"]);
  });
});

describe("filterSpellsByPoolSchool", () => {
  it("returns a copy of everything for All", () => {
    const all = filterSpellsByPoolSchool(CATALOG, "all");
    expect(all).toEqual(CATALOG);
    expect(all).not.toBe(CATALOG);
  });

  it("keeps only spells of the chosen school", () => {
    expect(filterSpellsByPoolSchool(CATALOG, "frost").map((s) => s.id)).toEqual([
      "ice_bolt",
      "water_totem",
    ]);
    expect(filterSpellsByPoolSchool(CATALOG, "fire").map((s) => s.id)).toEqual([
      "fire_bolt",
      "fire_blast",
    ]);
    expect(
      filterSpellsByPoolSchool(CATALOG, "physical").map((s) => s.id),
    ).toEqual(["swing"]);
    expect(filterSpellsByPoolSchool(CATALOG, "heal").map((s) => s.id)).toEqual([
      "heal",
      "flash_heal",
    ]);
  });

  it("returns nothing for an empty school", () => {
    expect(filterSpellsByPoolSchool(CATALOG, "arcane")).toEqual([]);
  });
});

describe("school chip metadata", () => {
  it("labels every school once, in the order the chips are drawn", () => {
    expect(SPELL_POOL_SCHOOL_ORDER).toHaveLength(7);
    expect(new Set(SPELL_POOL_SCHOOL_ORDER).size).toBe(7);
    for (const school of SPELL_POOL_SCHOOL_ORDER) {
      expect(SPELL_POOL_SCHOOL_LABEL[school]).not.toBe("");
    }
  });
});

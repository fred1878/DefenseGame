import {
  type PresentationFamily,
  presentationFamily,
} from "../combat/rules/damageTypes";
import type { SpellDefinition } from "./spells";

/**
 * One pool filter family per damage family, plus heals. Rows with no
 * `damageType` (heals and utility spells) ride with Healing, the grouping the
 * spell bar mockup uses.
 */
export type SpellPoolSchool = PresentationFamily | "heal";

export type SpellPoolFilter = "all" | SpellPoolSchool;

export const SPELL_POOL_SCHOOL_LABEL: Readonly<
  Record<SpellPoolSchool, string>
> = {
  physical: "Physical",
  fire: "Fire",
  frost: "Frost",
  lightning: "Lightning",
  water: "Water",
  shadow: "Shadow",
  arcane: "Arcane",
  heal: "Healing",
};

/** Chip order: physical first, then the element families, heals last. */
export const SPELL_POOL_SCHOOL_ORDER: readonly SpellPoolSchool[] = [
  "physical",
  "fire",
  "frost",
  "lightning",
  "water",
  "shadow",
  "arcane",
  "heal",
];

export function spellPoolSchool(def: SpellDefinition): SpellPoolSchool {
  if (def.poolSchool) return def.poolSchool;
  if (def.damageType) return presentationFamily(def.damageType);
  return "heal";
}

/** "All" plus one chip per school the catalog actually ships, in chip order. */
export function spellPoolFilterOptions(
  spells: readonly SpellDefinition[],
): SpellPoolFilter[] {
  const present = new Set(spells.map(spellPoolSchool));
  return [
    "all",
    ...SPELL_POOL_SCHOOL_ORDER.filter((school) => present.has(school)),
  ];
}

export function filterSpellsByPoolSchool<T extends SpellDefinition>(
  spells: readonly T[],
  filter: SpellPoolFilter,
): T[] {
  if (filter === "all") return [...spells];
  return spells.filter((def) => spellPoolSchool(def) === filter);
}

import type { DamageType } from "./DamageSystem";
import { damageClass } from "./damageTypes";

/** Percent inputs for one spell's cast multiplier. */
export type SpellCastPercents = {
  /** Spell power percent (magic spells). */
  spellPower: number;
  /** Physical class percent (physical spells). */
  classPhysical: number;
  /** Named-spell percent. */
  spell: number;
  /** Blast percent. */
  blast: number;
};

/** Percent inputs for one spell's hit multiplier. */
export type SpellHitPercents = SpellCastPercents & {
  /** Element percent for the spell's damage type. */
  element: number;
  /** General physical percent (`damagePct`). */
  physical: number;
};

type SpellShape = {
  damageType?: DamageType | undefined;
  mechanicType?: string | undefined;
};

/** Physical-class spells are melee damage: class bonus, not spell power. */
export function isPhysicalSpell(spell?: SpellShape): boolean {
  const type = spell?.damageType;
  return type !== undefined && damageClass(type) === "physical";
}

/**
 * Cast multiplier: spell power (or the physical class bonus), named spell and
 * blast. Element and general physical bonuses land at the sink, not here.
 */
export function spellCastMult(
  spell: SpellShape | undefined,
  p: SpellCastPercents,
): number {
  let mult = isPhysicalSpell(spell)
    ? 1 + p.classPhysical / 100
    : 1 + p.spellPower / 100;
  mult *= 1 + p.spell / 100;
  if (spell?.mechanicType === "blast") mult *= 1 + p.blast / 100;
  return Math.max(0, mult);
}

/** Hit multiplier: the cast multiplier times the element and physical sink bonus. */
export function spellHitMult(spell: SpellShape, p: SpellHitPercents): number {
  let mult = spellCastMult(spell, p);
  if (spell.damageType) {
    let element = p.element;
    if (damageClass(spell.damageType) === "physical") element += p.physical;
    mult *= 1 + element / 100;
  }
  return Math.max(0, mult);
}

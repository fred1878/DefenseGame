/**
 * Rolled trait rules: which trait an item may get, and the generation-only
 * effects a trait has (extra affixes, banned stats, value multiplier).
 *
 * Traits are stackable unless they name an `exclusiveGroup`; two traits in the
 * same group can never share one item, which is what keeps Hollow and
 * Overgrown mutually exclusive without a special case per pair.
 */
import type { Rng } from "../core/rng";
import { pickWeighted, randInt } from "../core/rng";
import type {
  GearCatalog,
  ItemBase,
  ItemTraitDef,
  RarityId,
  TraitEffects,
} from "./gearTypes";
import { RARITY_IDS } from "./gearTypes";

/** Chance (0..100) that a roll of `rarity` carries a trait. */
export function traitChance(catalog: GearCatalog, rarity: RarityId): number {
  return catalog.generation.traitChanceByRarity[rarity] ?? 0;
}

/** Rarity order for the `minRarity` gates (common 0 … epic 4). */
export function rarityRank(rarity: RarityId): number {
  return RARITY_IDS.indexOf(rarity);
}

/** Traits this base can roll at `rarity`, respecting the subtype tag gate. */
export function traitPool(
  catalog: GearCatalog,
  rarity: RarityId,
  base: ItemBase,
): ItemTraitDef[] {
  const tags = base.subtype ? (catalog.subtypes[base.subtype]?.tags ?? []) : [];
  return Object.values(catalog.traits).filter((trait) => {
    if (rarityRank(trait.minRarity) > rarityRank(rarity)) return false;
    if (trait.weight <= 0) return false;
    const required = trait.effects.requiresSubtypeTags;
    if (required?.length && !required.some((tag) => tags.includes(tag))) {
      return false;
    }
    return true;
  });
}

/** One trait for a fresh roll, or null when the rarity has no trait chance. */
export function rollTrait(
  catalog: GearCatalog,
  rng: Rng,
  rarity: RarityId,
  base: ItemBase,
): ItemTraitDef | null {
  const chance = traitChance(catalog, rarity);
  if (chance <= 0) return null;
  if (randInt(rng, 1, 100) > chance) return null;
  const pool = traitPool(catalog, rarity, base);
  if (pool.length === 0) return null;
  return pickWeighted(rng, pool, (t) => t.weight) ?? null;
}

/** True when `trait` may be added to an item already carrying `existing`. */
export function canAddTrait(
  trait: ItemTraitDef,
  existing: readonly ItemTraitDef[],
): boolean {
  for (const other of existing) {
    // A second copy of the same trait follows `stackable` only.
    if (other.id === trait.id) {
      if (!trait.stackable) return false;
      continue;
    }
    if (trait.exclusiveGroup && other.exclusiveGroup === trait.exclusiveGroup) {
      return false;
    }
  }
  return true;
}

/** Generation effects of a roll's traits, folded into one set of rules. */
export function traitGenerationEffects(traits: readonly ItemTraitDef[]): {
  affixCountBonus: number;
  affixValueMul: number;
  banStats: Set<string>;
} {
  let affixCountBonus = 0;
  let affixValueMul = 1;
  const banStats = new Set<string>();
  for (const trait of traits) {
    const e: TraitEffects = trait.effects;
    affixCountBonus += e.affixCountBonus ?? 0;
    affixValueMul *= 1 + (e.affixValueMulPct ?? 0) / 100;
    for (const stat of e.banStats ?? []) banStats.add(stat);
  }
  return { affixCountBonus, affixValueMul, banStats };
}

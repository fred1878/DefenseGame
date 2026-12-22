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
  ItemInstance,
  ItemTraitDef,
  RarityId,
  TraitEffects,
  UniqueDef,
} from "./gearTypes";
import { RARITY_IDS } from "./gearTypes";

/** True when the item may not leave its equip slot (swap or unequip). */
export function itemCannotUnequip(
  catalog: GearCatalog,
  item: ItemInstance,
): boolean {
  return unequipLockTrait(catalog, item) !== undefined;
}

/** First carried trait that locks the item in its slot, if any. */
export function unequipLockTrait(
  catalog: GearCatalog,
  item: ItemInstance,
): ItemTraitDef | undefined {
  for (const id of item.traits ?? []) {
    const trait = catalog.traits[id];
    if (trait?.effects.cannotUnequip === true) return trait;
  }
  return undefined;
}

/** Chance (0..100) that a roll of `rarity` carries a trait. */
export function traitChance(catalog: GearCatalog, rarity: RarityId): number {
  return catalog.generation.traitChanceByRarity[rarity] ?? 0;
}

/** Rarity order for the `minRarity` gates (common 0 … epic 4). */
export function rarityRank(rarity: RarityId): number {
  return RARITY_IDS.indexOf(rarity);
}

/**
 * True when `base` meets the trait's `requiresSubtypeTags`: a trait with no
 * list fits every base. The roll and the imprint both read this one rule, so a
 * trait can never be imported onto a base it would not have rolled on.
 */
export function baseAllowsTrait(
  catalog: GearCatalog,
  trait: ItemTraitDef,
  base: ItemBase,
): boolean {
  const required = trait.effects.requiresSubtypeTags;
  if (!required?.length) return true;
  const tags = base.subtype ? (catalog.subtypes[base.subtype]?.tags ?? []) : [];
  return required.some((tag) => tags.includes(tag));
}

/** Traits this base can roll at `rarity`, respecting the subtype tag gate. */
export function traitPool(
  catalog: GearCatalog,
  rarity: RarityId,
  base: ItemBase,
): ItemTraitDef[] {
  return Object.values(catalog.traits).filter((trait) => {
    if (rarityRank(trait.minRarity) > rarityRank(rarity)) return false;
    if (trait.weight <= 0) return false;
    return baseAllowsTrait(catalog, trait, base);
  });
}

/**
 * True when `trait` leaves a unique's own stat rows intact. A unique is built
 * on its authored rows, so it never takes a trait whose `banStats` remove one.
 * A plain base may: a Hollow plate is the trade that trait sells.
 */
export function traitFitsUnique(
  catalog: GearCatalog,
  trait: ItemTraitDef,
  unique: UniqueDef,
): boolean {
  const banned = new Set<string>(trait.effects.banStats ?? []);
  if (banned.size === 0) return true;
  const baseRows = catalog.bases[unique.baseId]?.modifiers ?? [];
  return ![...baseRows, ...unique.modifiers].some((m) => banned.has(m.stat));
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
  // `traitPool` drops every zero-weight trait, so a pick always lands.
  return pickWeighted(rng, pool, (t) => t.weight)!;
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

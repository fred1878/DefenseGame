/**
 * Traitwright rules: learn a trait by salvaging an item that carries it, then
 * imprint a learned trait onto another bag item for gold.
 *
 * Both operations keep the item as the single source of truth: a learned trait
 * lives in `save.learnedTraits`, an imprinted one is appended to
 * `ItemInstance.traits` and resolves through the normal trait modifier path.
 * Only traits with a runtime effect can be taught or imprinted — Ancient and
 * Bound only scale rolls at generation, so they are refused instead of taking
 * the player's gold for nothing.
 */
import type { SaveGame } from "../core/save/saveTypes";
import type {
  GearCatalog,
  ItemInstance,
  ItemTraitDef,
  RarityId,
} from "./gearTypes";
import { isItemLocked } from "./inventory";
import {
  baseAllowsTrait,
  canAddTrait,
  rarityRank,
  traitFitsUnique,
} from "./traits";

/**
 * Traits an item of each rarity can hold. Common gear has no room, so the
 * Traitwright never touches it; epic gear can carry three. Authored legendaries
 * are fixed uniques and never accept an imprint.
 */
const TRAIT_SLOTS: Readonly<Record<RarityId, number>> = {
  common: 0,
  magic: 1,
  rare: 2,
  epic: 3,
  legendary: 0,
};

export function traitSlots(rarity: RarityId): number {
  return TRAIT_SLOTS[rarity];
}

/** True when a trait does something after the roll: stats or a mechanic. */
export function traitHasRuntimeEffect(trait: ItemTraitDef): boolean {
  return (
    (trait.effects.modifiers?.length ?? 0) > 0 ||
    (trait.effects.mechanics?.length ?? 0) > 0 ||
    trait.effects.cannotUnequip === true
  );
}

/** True when the item may not leave its equip slot (swap or unequip). */
export function itemCannotUnequip(
  catalog: GearCatalog,
  item: ItemInstance,
): boolean {
  return itemTraits(catalog, item).some(
    (t) => t.effects.cannotUnequip === true,
  );
}

/** Traits the item carries as definitions, in save order. */
export function itemTraits(
  catalog: GearCatalog,
  item: ItemInstance,
): ItemTraitDef[] {
  return (item.traits ?? [])
    .map((id) => catalog.traits[id])
    .filter((trait): trait is ItemTraitDef => !!trait);
}

/**
 * The trait this item teaches when salvaged, if any: learnable, does something
 * after the roll, and not known yet.
 */
export function salvageLesson(
  catalog: GearCatalog,
  item: ItemInstance,
  learned: readonly string[],
): ItemTraitDef | undefined {
  const known = new Set(learned);
  return itemTraits(catalog, item).find(
    (trait) =>
      trait.learnable && traitHasRuntimeEffect(trait) && !known.has(trait.id),
  );
}

/** Gold the Traitwright charges to imprint `trait` onto an item of `itemLevel`. */
export function imprintCost(trait: ItemTraitDef, itemLevel: number): number {
  return Math.round((trait.pricePoints * (4 + itemLevel)) / 5) * 5;
}

export type ImprintRefusal =
  | "unknown-trait"
  | "not-learned"
  | "roll-time"
  | "no-slots"
  | "rarity"
  | "subtype"
  | "incompatible"
  | "carried"
  | "conflict"
  | "gold"
  | "equipped";

export type ImprintCheck =
  | { ok: true; cost: number }
  | { ok: false; reason: ImprintRefusal };

/**
 * Whether `traitId` may be imprinted onto `item` right now, and for how much.
 * Every refusal names a reason so the panel can say why the button is off.
 */
export function checkImprint(
  catalog: GearCatalog,
  save: SaveGame,
  item: ItemInstance,
  traitId: string,
): ImprintCheck {
  const trait = catalog.traits[traitId];
  if (!trait) return { ok: false, reason: "unknown-trait" };
  if (!save.learnedTraits.includes(trait.id)) {
    return { ok: false, reason: "not-learned" };
  }
  if (!trait.learnable || !traitHasRuntimeEffect(trait)) {
    return { ok: false, reason: "roll-time" };
  }
  const existing = itemTraits(catalog, item);
  if (existing.some((t) => t.id === trait.id)) {
    return { ok: false, reason: "carried" };
  }
  if (existing.length >= traitSlots(item.rarity)) {
    return { ok: false, reason: "no-slots" };
  }
  if (rarityRank(item.rarity) < rarityRank(trait.minRarity)) {
    return { ok: false, reason: "rarity" };
  }
  const base = catalog.bases[item.baseId];
  if (!base || !baseAllowsTrait(catalog, trait, base)) {
    return { ok: false, reason: "subtype" };
  }
  // A unique is its authored rows: a trait that bans one would strip the item
  // it was built as, so the imprint is refused instead.
  const unique = item.uniqueId ? catalog.uniques[item.uniqueId] : undefined;
  if (unique && !traitFitsUnique(catalog, trait, unique)) {
    return { ok: false, reason: "incompatible" };
  }
  if (!canAddTrait(trait, existing)) {
    return { ok: false, reason: "conflict" };
  }
  const cost = imprintCost(trait, item.itemLevel);
  if (save.gold < cost) return { ok: false, reason: "gold" };
  return { ok: true, cost };
}

function isEquipped(save: SaveGame, uid: number): boolean {
  return Object.values(save.gear.equipped).includes(uid);
}

/** Imprint a learned trait onto a bag item and charge for it, or null when refused. */
export function imprintTrait(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
  traitId: string,
): SaveGame | null {
  if (isEquipped(save, uid)) return null;
  const item = save.gear.items.find((i) => i.uid === uid);
  if (!item) return null;
  const check = checkImprint(catalog, save, item, traitId);
  if (!check.ok) return null;
  return {
    ...save,
    gold: save.gold - check.cost,
    gear: {
      ...save.gear,
      items: save.gear.items.map((i) =>
        i.uid === uid ? { ...i, traits: [...(i.traits ?? []), traitId] } : i,
      ),
    },
  };
}

/**
 * Destroy a bag item to learn one of its traits. Equipped gear is refused as
 * well as hidden, so no caller can disarm the hero through salvage; a locked
 * piece is refused too, because a lock means the item stays.
 */
export function salvageTrait(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
): { save: SaveGame; learned: ItemTraitDef } | null {
  if (isEquipped(save, uid)) return null;
  // A locked piece stays put, whatever the panel offers.
  if (isItemLocked(save.gear, uid)) return null;
  const item = save.gear.items.find((i) => i.uid === uid);
  if (!item) return null;
  const lesson = salvageLesson(catalog, item, save.learnedTraits);
  if (!lesson) return null;
  return {
    save: {
      ...save,
      learnedTraits: [...save.learnedTraits, lesson.id],
      gear: {
        ...save.gear,
        items: save.gear.items.filter((i) => i.uid !== uid),
      },
    },
    learned: lesson,
  };
}

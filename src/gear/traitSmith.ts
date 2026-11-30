/**
 * Traitwright rules: learn a trait by salvaging an item that carries it, then
 * imprint a learned trait onto another item for gold.
 *
 * Both operations keep the item as the single source of truth: a learned trait
 * lives in `save.learnedTraits`, an imprinted one is appended to
 * `ItemInstance.traits` and resolves through the normal trait modifier path.
 * Nothing here rolls dice — the Traitwright only moves traits the player found.
 */
import type { SaveGame } from "../core/save/saveTypes";
import type {
  GearCatalog,
  ItemInstance,
  ItemTraitDef,
  RarityId,
} from "./gearTypes";
import { RARITY_IDS } from "./gearTypes";
import { canAddTrait } from "./traits";

/**
 * Traits an item of each rarity can hold. Common gear has no room, so the
 * Traitwright never touches it; epic gear can carry three.
 */
export const TRAIT_SLOTS: Readonly<Record<RarityId, number>> = {
  common: 0,
  magic: 1,
  rare: 2,
  epic: 3,
  legendary: 0,
};

export function traitSlots(rarity: RarityId): number {
  return TRAIT_SLOTS[rarity] ?? 0;
}

function rarityRank(rarity: RarityId): number {
  return RARITY_IDS.indexOf(rarity);
}

/** Traits the item carries as definitions, in rolled order. */
export function itemTraits(
  catalog: GearCatalog,
  item: ItemInstance,
): ItemTraitDef[] {
  return (item.traits ?? [])
    .map((id) => catalog.traits[id])
    .filter((trait): trait is ItemTraitDef => !!trait);
}

/**
 * Traits this item can teach when salvaged: authored `learnable` and not in
 * `learned` yet. Salvaging an item with none of these is not offered.
 */
export function salvageLessons(
  catalog: GearCatalog,
  item: ItemInstance,
  learned: readonly string[],
): ItemTraitDef[] {
  const known = new Set(learned);
  return itemTraits(catalog, item).filter(
    (trait) => trait.learnable && !known.has(trait.id),
  );
}

/** Gold the Traitwright charges to imprint `trait` onto an item of `itemLevel`. */
export function imprintCost(trait: ItemTraitDef, itemLevel: number): number {
  const raw = trait.pricePoints * (4 + Math.max(0, itemLevel));
  return Math.max(5, Math.round(raw / 5) * 5);
}

export type ImprintRefusal =
  | "unknown-trait"
  | "not-learned"
  | "no-slots"
  | "rarity"
  | "carried"
  | "conflict"
  | "gold";

export type ImprintCheck =
  | { ok: true; trait: ItemTraitDef; cost: number }
  | { ok: false; reason: ImprintRefusal; trait?: ItemTraitDef; cost?: number };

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
  const cost = imprintCost(trait, item.itemLevel);
  if (!trait.learnable || !save.learnedTraits.includes(trait.id)) {
    return { ok: false, reason: "not-learned", trait, cost };
  }
  const existing = itemTraits(catalog, item);
  if (existing.some((t) => t.id === trait.id)) {
    return { ok: false, reason: "carried", trait, cost };
  }
  if (existing.length >= traitSlots(item.rarity)) {
    return { ok: false, reason: "no-slots", trait, cost };
  }
  if (rarityRank(item.rarity) < rarityRank(trait.minRarity)) {
    return { ok: false, reason: "rarity", trait, cost };
  }
  if (!canAddTrait(trait, existing)) {
    return { ok: false, reason: "conflict", trait, cost };
  }
  if (save.gold < cost) return { ok: false, reason: "gold", trait, cost };
  return { ok: true, trait, cost };
}

/** Replace one item in the save without touching anything else. */
function withItem(
  save: SaveGame,
  uid: number,
  change: (item: ItemInstance) => ItemInstance,
): { save: SaveGame; item: ItemInstance } | null {
  const item = save.gear.items.find((i) => i.uid === uid);
  if (!item) return null;
  const next = change(item);
  return {
    save: {
      ...save,
      gear: {
        ...save.gear,
        items: save.gear.items.map((i) => (i.uid === uid ? next : i)),
      },
    },
    item: next,
  };
}

/** Imprint a learned trait onto an item and charge for it, or null when refused. */
export function imprintTrait(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
  traitId: string,
): SaveGame | null {
  const item = save.gear.items.find((i) => i.uid === uid);
  if (!item) return null;
  const check = checkImprint(catalog, save, item, traitId);
  if (!check.ok) return null;
  const paid = withItem(
    { ...save, gold: save.gold - check.cost },
    uid,
    (it) => ({
      ...it,
      traits: [...(it.traits ?? []), check.trait.id],
    }),
  );
  return paid?.save ?? null;
}

/**
 * Destroy a bag item to learn one of its traits. Equipped gear cannot be
 * salvaged (it is not in the bag), so a mis-tap can never disarm the hero.
 */
export function salvageTrait(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
): { save: SaveGame; learned: ItemTraitDef } | null {
  if (Object.values(save.gear.equipped).includes(uid)) return null;
  const item = save.gear.items.find((i) => i.uid === uid);
  if (!item) return null;
  const [lesson] = salvageLessons(catalog, item, save.learnedTraits);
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

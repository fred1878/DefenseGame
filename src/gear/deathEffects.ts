/**
 * What a worn piece does when the hero falls. A trait can carry
 * `effects.onDeath: "destroy"` (Fragile), and the piece is then torn off the
 * save: the slot is emptied with it. A bag piece never sees the hero fall, so
 * only equipped items are checked.
 */
import type { SaveGame } from "../core/save/saveTypes";
import type { GearCatalog, ItemInstance } from "./gearTypes";
import { equippedSlotOf, removeItem } from "./inventory";

function destroysOnDeath(catalog: GearCatalog, item: ItemInstance): boolean {
  return (item.traits ?? []).some(
    (id) => catalog.traits[id]?.effects.onDeath === "destroy",
  );
}

/**
 * Remove every equipped piece whose trait destroys it on death, and return the
 * pieces removed (the same save object when nothing is fragile).
 */
export function destroyFragileOnDeath(
  catalog: GearCatalog,
  save: SaveGame,
): { save: SaveGame; destroyed: ItemInstance[] } {
  const destroyed = save.gear.items.filter(
    (item) =>
      equippedSlotOf(save.gear, item.uid) !== undefined &&
      destroysOnDeath(catalog, item),
  );
  if (destroyed.length === 0) return { save, destroyed };
  let gear = save.gear;
  for (const item of destroyed) gear = removeItem(gear, item.uid);
  return { save: { ...save, gear }, destroyed };
}

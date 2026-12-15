import type { ItemType } from "./gearTypes";

/** Shop filter / trader spread buckets (weapons, armour, jewellery). */
export const GEAR_SHOP_CATEGORIES = ["weapons", "armour", "jewellery"] as const;
export type GearShopCategory = (typeof GEAR_SHOP_CATEGORIES)[number];

export const ITEM_TYPES_BY_SHOP_CATEGORY: Record<
  GearShopCategory,
  readonly ItemType[]
> = {
  weapons: ["meleeWeapon", "rangedWeapon"],
  armour: ["helm", "chest", "hands", "legs", "boots"],
  jewellery: ["ring", "trinket"],
};

/** Flat display order for bag sort (weapons, then armour, then jewellery). */
export const ITEM_TYPE_DISPLAY_ORDER: readonly ItemType[] = [
  ...ITEM_TYPES_BY_SHOP_CATEGORY.weapons,
  ...ITEM_TYPES_BY_SHOP_CATEGORY.armour,
  ...ITEM_TYPES_BY_SHOP_CATEGORY.jewellery,
];

export function gearShopCategoryForType(
  type: ItemType,
): GearShopCategory | undefined {
  for (const cat of GEAR_SHOP_CATEGORIES) {
    if (ITEM_TYPES_BY_SHOP_CATEGORY[cat].includes(type)) return cat;
  }
  return undefined;
}

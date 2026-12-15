import { describe, expect, it } from "vitest";
import {
  gearShopCategoryForType,
  ITEM_TYPES_BY_SHOP_CATEGORY,
} from "./itemCategories";

describe("itemCategories", () => {
  it("maps item types to shop filter categories", () => {
    expect(gearShopCategoryForType("meleeWeapon")).toBe("weapons");
    expect(gearShopCategoryForType("boots")).toBe("armour");
    expect(gearShopCategoryForType("trinket")).toBe("jewellery");
    expect(ITEM_TYPES_BY_SHOP_CATEGORY.armour).toHaveLength(5);
    expect(gearShopCategoryForType("spell" as never)).toBeUndefined();
  });
});

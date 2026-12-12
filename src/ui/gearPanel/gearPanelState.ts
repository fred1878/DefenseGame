import type { ItemSortMode } from "../../gear/inventory";
import type { LootConfig } from "../../gear/loot";
import type { EquipSlot, GearCatalog } from "../../gear/gearTypes";
import type { BuildingDef } from "../../core/data/DataStore";
import type { Rng } from "../../core/rng";
import type { ShopContext, ShopId } from "../../gear/shops";

/**
 * Shop card grid: 2 columns × 4 rows of the taller comparison slips. Locked
 * catalogue rows are no longer a separate band, so the page size is the same
 * either way; the constant is kept because the panels pass it through.
 */
export const SHOP_CARDS_PER_PAGE = 8;

export const SHOP_CARDS_PER_PAGE_WITH_LOCKED = 8;

/** Inventory bag grid: 7 × 3 tiles per page. */
export const BAG_TILES_PER_PAGE = 21;

/**
 * `shop` = Buy tab, `bag` = Sell tab (shops) / the bag grid (inventory),
 * `requests` = the trader's buy requests ("Wants", trader only).
 */
export type GearPanelTab = "bag" | "shop" | "requests";

/** Inventory tabs. */
export type GearPanelView = "gear" | "consumables";

export const GEAR_FILTERS = [
  "all",
  "weapons",
  "armour",
  "jewellery",
  "consumables",
] as const;

export type GearFilter = (typeof GEAR_FILTERS)[number];

export type GearPanelState = {
  tab: GearPanelTab;
  view: GearPanelView;
  filter: GearFilter;
  /** Selected shop offer index (shop tab) or request index (requests tab). */
  selectedOffer: number | null;
  sort: ItemSortMode;
  page: number;
  /** Selected owned item (bag or equipped). */
  selectedUid: number | null;
  /** Selected consumable id (inventory Consumables tab). */
  selectedConsumable: string | null;
  status: string;
};

export type GearPanelCommand =
  | { type: "select"; uid: number | null }
  | { type: "selectSlot"; slot: EquipSlot }
  | { type: "selectConsumable"; id: string | null }
  | { type: "page"; delta: number }
  | { type: "sort" }
  | { type: "filter"; filter: GearFilter }
  | { type: "view"; view: GearPanelView }
  | { type: "equip" }
  | { type: "unequip" }
  | { type: "sell" }
  | { type: "sellAll" }
  | { type: "tab"; tab: GearPanelTab }
  | { type: "selectOffer"; index: number | null }
  | { type: "buy" }
  | { type: "buyEquip" }
  | { type: "upgradeShop" }
  | { type: "reroll" }
  | { type: "fillRequest" };

export type GearPanelContext = {
  catalog: GearCatalog;
  loot: LootConfig;
  /** Session debug flags (infinite gold, etc.) from the host scene. */
  registry?: Phaser.Data.DataManager;
  /**
   * When set the panel is a shop (Buy + Sell tabs). `buildings` holds the
   * shop upgrade costs (buildings.json); `rng` rolls restocks and rerolls.
   */
  shop?: {
    id: ShopId;
    ctx: ShopContext;
    buildings?: Readonly<Record<string, BuildingDef>>;
    rng?: Rng;
  };
};

export function createGearPanelState(
  tab: GearPanelTab = "bag",
): GearPanelState {
  return {
    tab,
    view: "gear",
    filter: "all",
    selectedOffer: null,
    sort: "slot",
    page: 0,
    selectedUid: null,
    selectedConsumable: null,
    status: "",
  };
}

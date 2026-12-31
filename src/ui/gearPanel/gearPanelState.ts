import { GAME } from "../../config/game";
import type { ItemSortMode } from "../../gear/inventory";
import type { LootConfig } from "../../gear/loot";
import type { CodexGroup } from "../../gear/uniqueCodex";
import type { EquipSlot, GearCatalog } from "../../gear/gearTypes";
import type { BuildingDef } from "../../core/data/DataStore";
import type { Rng } from "../../core/rng";
import type { ShopContext, ShopId } from "../../gear/shops";

/**
 * Shop card grid: 2 columns × 4 rows of the taller comparison slips. Locked
 * catalogue rows are dimmed slips in the same grid, not a separate band, so
 * there is one page size for a shop.
 */
export const SHOP_CARDS_PER_PAGE = 8;
/** Legacy squeezed interiors keep two rows so the lower sheet still fits. */
export const SHOP_INTERIOR_CARDS_PER_PAGE = 4;

/** Inventory bag grid: 7 × 3 tiles per page. */
export const BAG_TILES_PER_PAGE = 21;
/** Uniques tab: 3 × 6 codex cards per page. */
export const CODEX_CARDS_PER_PAGE = 18;

/**
 * `shop` = Buy tab, `bag` = Sell tab (shops) / the bag grid (inventory),
 * `requests` = the trader's buy requests ("Wants", trader only).
 */
export type GearPanelTab = "bag" | "shop" | "requests";

/** Inventory tabs. */
export type GearPanelView = "gear" | "consumables" | "uniques";

export const GEAR_FILTERS = [
  "all",
  "weapons",
  "armour",
  "jewellery",
  "consumables",
] as const;

export type GearFilter = (typeof GEAR_FILTERS)[number];

/** Inventory Gear tab and shop Sell tab: gear categories only. */
export const INVENTORY_FILTERS = [
  "all",
  "weapons",
  "armour",
  "jewellery",
] as const satisfies readonly GearFilter[];

export type GearPanelState = {
  tab: GearPanelTab;
  view: GearPanelView;
  filter: GearFilter;
  /** The filter and sort each tab was left on, so a tab reopens as it was. */
  tabFilter: Record<GearPanelTab, GearFilter>;
  tabSort: Record<GearPanelTab, ItemSortMode>;
  /** Selected shop offer index (shop tab) or request index (requests tab). */
  selectedOffer: number | null;
  sort: ItemSortMode;
  page: number;
  /** Uniques tab: the group chips (all / one rarity / missing). */
  codexGroup: CodexGroup;
  /** Last codex page, kept while the panel visits another tab. */
  codexPage: number;
  /** Selected owned item (bag or equipped). */
  selectedUid: number | null;
  /** Ring / trinket slot chosen in the compare card, or null for the default. */
  compareSlot: EquipSlot | null;
  /** Selected consumable id (inventory Consumables tab). */
  selectedConsumable: string | null;
  /** True while "Sell all" shows what it would sell and waits for a confirm. */
  sellAllArmed: boolean;
  status: string;
};

export type GearPanelCommand =
  | { type: "select"; uid: number | null }
  | { type: "selectSlot"; slot: EquipSlot }
  | { type: "compareSlot"; slot: EquipSlot }
  | { type: "selectConsumable"; id: string | null }
  | { type: "page"; delta: number }
  | { type: "sort" }
  | { type: "filter"; filter: GearFilter }
  | { type: "codexGroup"; group: CodexGroup }
  | { type: "view"; view: GearPanelView }
  | { type: "equip" }
  | { type: "unequip" }
  | { type: "sell" }
  | { type: "sellAll" }
  | { type: "lock"; uid: number }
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
  /** Town shop interior: the room art stays behind the shop chrome. */
  shopInterior?: boolean;
  /** Legacy squeeze: shop chrome starts below this art band. */
  shopBandTop?: number;
};

/** True when the shop is drawn over a town interior still. */
export function isShopInterior(ctx: {
  shopInterior?: boolean;
  shopBandTop?: number;
}): boolean {
  return !!ctx.shopInterior || (ctx.shopBandTop ?? 0) > 0;
}

/** The filter and sort each tab was last left on. */
type TabChoices = {
  filter: Record<GearPanelTab, GearFilter>;
  sort: Record<GearPanelTab, ItemSortMode>;
};

const DEFAULT_TAB_FILTER: Record<GearPanelTab, GearFilter> = {
  bag: "all",
  shop: "all",
  requests: "all",
};
const DEFAULT_TAB_SORT: Record<GearPanelTab, ItemSortMode> = {
  bag: "slot",
  shop: "slot",
  requests: "slot",
};

/** The bag keeps one memory. Each shop keeps its own, on the same panel code. */
export type GearPanelMemory = "bag" | ShopId;

/**
 * The last chip and order each tab was left on, so a reopened panel comes back
 * the way it was left. Module level on purpose: which chip and order a player
 * likes is a UI preference, not game state, so it is never written to the save
 * and needs no schema change. The bag and each shop have their own slot.
 */
const remembered = new Map<GearPanelMemory, TabChoices>();

function freshChoices(): TabChoices {
  return {
    filter: { ...DEFAULT_TAB_FILTER },
    sort: { ...DEFAULT_TAB_SORT },
  };
}

function choicesFor(memory: GearPanelMemory): TabChoices {
  const existing = remembered.get(memory);
  if (existing) return existing;
  const fresh = freshChoices();
  remembered.set(memory, fresh);
  return fresh;
}

/** Tests that open a shop without naming it share the blacksmith slot. */
function memoryFor(
  tab: GearPanelTab,
  memory?: GearPanelMemory,
): GearPanelMemory {
  if (memory) return memory;
  return tab === "bag" ? "bag" : "blacksmith";
}

/**
 * Keep the chip and order a command left its tab on, so the next panel of this
 * kind starts there. The reducer is pure, so the panel calls this after it
 * applies the command. Any other command changes no choice and writes nothing.
 */
export function rememberTabChoices(
  cmd: GearPanelCommand,
  state: GearPanelState,
  memory: GearPanelMemory,
): void {
  if (cmd.type !== "filter" && cmd.type !== "sort" && cmd.type !== "tab")
    return;
  remembered.set(memory, {
    filter: { ...state.tabFilter },
    sort: { ...state.tabSort },
  });
}

/** Put the memory back on its defaults, so a test starts from a known panel. */
export function forgetTabChoices(): void {
  remembered.clear();
}

export function createGearPanelState(
  tab: GearPanelTab = "bag",
  memory?: GearPanelMemory,
): GearPanelState {
  const slot = choicesFor(memoryFor(tab, memory));
  return {
    tab,
    view: "gear",
    filter: slot.filter[tab],
    tabFilter: { ...slot.filter },
    tabSort: { ...slot.sort },
    selectedOffer: null,
    sort: slot.sort[tab],
    page: 0,
    codexGroup: "all",
    codexPage: 0,
    selectedUid: null,
    compareSlot: null,
    selectedConsumable: null,
    sellAllArmed: false,
    status: "",
  };
}

/** Canvas-local Y inside a shop root that was shifted below an interior art band. */
export function shopPanelLayoutY(y: number, bandTop = 0): number {
  if (bandTop <= 0) return y;
  const shopPaneH = GAME.height - bandTop;
  if (y <= shopPaneH) return y;
  // Pin foot controls to the pane foot instead of sliding them by the band
  // height (that left the action bar on top of the card grid).
  const fromFoot = GAME.height - y;
  return Math.max(0, shopPaneH - fromFoot);
}

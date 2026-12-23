/** Inventory panel view model: slots, totals, bag grid, detail and actions. */
import type { SaveGame } from "../../core/save/saveTypes";
import { consumableCount } from "../../gear/consumables";
import { SLOT_LABELS } from "../../gear/gearText";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { EQUIP_SLOTS, type EquipSlot } from "../../gear/gearTypes";
import {
  bagItems,
  equippedSlotOf,
  isItemLocked,
  type ItemSortMode,
} from "../../gear/inventory";
import { resolveItem, sellValue } from "../../gear/itemStats";
import { itemCannotUnequip } from "../../gear/traits";
import { uniqueCodexProgress } from "../../gear/uniqueCodex";
import { codexPageView, type CodexPageView } from "./codexView";
import { saveTalentBonus } from "../../talents/talentRuntime";
import { iconForSlot, type UiIconName } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import { footnoteStatusText } from "./shopPanelActions";
import {
  bagCapacityWithPermanents,
  relicSlotUnlocked,
} from "../../systems/permanents";
import {
  BAG_TILES_PER_PAGE,
  carriedConsumables,
  listEntries,
  pageCount,
  selectedItem,
  visibleRows,
  type GearPanelContext,
  type GearPanelState,
} from "./gearPanelLogic";
import {
  CONSUMABLE_COLOR,
  consumableLines,
  consumableSubline,
  consumableTile,
  itemDetailLines,
  setProgressDetailLines,
  itemSubline,
  itemTile,
  ownedItemCompare,
  perfectAffixGlow,
  totalStatRows,
  type StatRow,
  type TileView,
} from "./gearPanelView";
import type { ActionView, ChipView, DetailView } from "./shopPanelView";
import { filterChips } from "./shopPanelTabs";

export type SlotView = {
  slot: EquipSlot;
  label: string;
  /** Null when the slot is empty (dim placeholder icon). */
  tile: TileView | null;
  emptyIcon: UiIconName;
  selected: boolean;
  /** Expanded info card for the equipped item, or null for an empty slot. */
  info: ItemInfoView | null;
};

export type BagTileView = {
  /** Item uid / consumable list index; null for an empty cell. */
  key: number | null;
  tile: TileView | null;
  selected: boolean;
  /** Expanded info card for the item in this cell (consumables have none). */
  info: ItemInfoView | null;
};

export type InventoryView = {
  title: string;
  subtitle: string;
  gold: string;
  gearCount: string;
  consumableCount: string;
  slots: SlotView[];
  heroCaption: string;
  stats: StatRow[];
  bagLabel: string;
  sortLabel: string;
  page: number;
  pages: number;
  tiles: BagTileView[];
  detail: DetailView | null;
  actions: ActionView[];
  footnote: { text: string; color: string };
  /** Gear tab's category filter chips; empty on the other tabs. */
  chips: ChipView[];
  /** Uniques tab badge: found / total over every authored unique. */
  codexBadge: string;
  /** The page of the codex to draw; null on the other tabs. */
  codex: CodexPageView | null;
};

const SORT_LABELS: Record<ItemSortMode, string> = {
  slot: "Slot",
  rarity: "Rarity",
  value: "Value",
  level: "Level",
};

function slotViews(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): SlotView[] {
  return EQUIP_SLOTS.map((slot) => {
    const uid = save.gear.equipped[slot];
    const item = save.gear.items.find((i) => i.uid === uid);
    const r = item ? resolveItem(ctx.catalog, item) : null;
    return {
      slot,
      label: SLOT_LABELS[slot],
      tile: r ? itemTile(r) : null,
      emptyIcon: iconForSlot(slot),
      selected: uid !== undefined && uid === state.selectedUid,
      info: r
        ? itemInfoView(ctx.catalog, r, { sellBackPct: ctx.loot.sellBackPct })
        : null,
    };
  });
}

function itemDetail(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): DetailView | null {
  const r = selectedItem(ctx, save, state);
  if (!r) return null;
  const cmp = ownedItemCompare(
    ctx.catalog,
    save.gear,
    r.item.uid,
    save.night,
    state.compareSlot,
    relicSlotUnlocked(save),
  );
  const locked = isItemLocked(save.gear, r.item.uid);
  return {
    tile: itemTile(r, { locked }),
    name: r.name,
    nameColor: r.rarity.color,
    glow: perfectAffixGlow(r),
    subline: itemSubline(r),
    lines: [
      ...itemDetailLines(ctx.catalog, r),
      ...setProgressDetailLines(ctx.catalog, save.gear, r),
    ],
    borderColor: r.rarity.color,
    compareTitle: cmp.title,
    against: cmp.against,
    againstColor: cmp.againstColor,
    rows: cmp.rows,
    compareSlots: cmp.slots,
    info: [
      ...(r.unique?.note ? [`“${r.unique.note}”`] : []),
      ...(locked ? ["Locked — hold the item to unlock it"] : []),
    ],
    infoView: itemInfoView(ctx.catalog, r, {
      sellBackPct: ctx.loot.sellBackPct,
    }),
  };
}

function consumableDetail(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): DetailView | null {
  const entry = carriedConsumables(ctx, save).find(
    (e) => e.kind === "consumable" && e.def.id === state.selectedConsumable,
  );
  if (entry?.kind !== "consumable") return null;
  return {
    tile: consumableTile(entry.def, entry.count),
    name: entry.def.name,
    nameColor: CONSUMABLE_COLOR,
    subline: consumableSubline(entry.def),
    lines: consumableLines(save, entry.def),
    compareTitle: "",
    against: "",
    againstColor: DG_THEME.textSecondary,
    rows: [],
    info: [],
    infoView: null,
  };
}

function actions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  if (state.view === "consumables") return [];
  const r = selectedItem(ctx, save, state);
  const equipped = r
    ? equippedSlotOf(save.gear, r.item.uid) !== undefined
    : false;
  const bound = r ? itemCannotUnequip(ctx.catalog, r.item) : false;
  // Only bag items sell: a worn item has to come off first, and a locked one
  // has to be unlocked.
  const sellable = !!r && !equipped && !isItemLocked(save.gear, r.item.uid);
  const sell = r ? sellValue(r.price, ctx.loot.sellBackPct) : null;
  return [
    equipped
      ? {
          id: "unequip",
          label: "Unequip",
          icon: "arrowUp",
          style: "neutral",
          enabled: !bound,
        }
      : {
          id: "equip",
          label: "Equip",
          icon: "arrowUp",
          style: "equip",
          enabled: !!r,
        },
    {
      id: "sell",
      label: sell !== null ? `Sell · ${sell}g` : "Sell",
      icon: "coins",
      style: "sell",
      enabled: sellable,
    },
  ];
}

export function inventoryView(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): InventoryView {
  const bag = bagItems(save.gear).length;
  const carried = carriedConsumables(ctx, save).reduce(
    (n, e) => n + consumableCount(save, e.def.id),
    0,
  );
  const entries = listEntries(ctx, save, state);
  const pages = pageCount(entries.length, BAG_TILES_PER_PAGE);
  const page = Math.min(state.page, pages - 1);
  const shown = visibleRows(entries, page, BAG_TILES_PER_PAGE);
  const consumables = state.view === "consumables";
  const uniques = state.view === "uniques";
  const codexProgress = uniqueCodexProgress(ctx.catalog, save);
  const tiles: BagTileView[] = Array.from(
    { length: BAG_TILES_PER_PAGE },
    (_, i) => {
      const e = shown[i];
      if (!e) return { key: null, tile: null, selected: false, info: null };
      if (e.kind === "consumable") {
        return {
          key: e.key,
          tile: consumableTile(e.def, e.count),
          selected: e.def.id === state.selectedConsumable,
          info: null,
        };
      }
      return {
        key: e.key,
        tile: itemTile(e.item, { locked: isItemLocked(save.gear, e.key) }),
        selected: e.key === state.selectedUid,
        info: itemInfoView(ctx.catalog, e.item, {
          sellBackPct: ctx.loot.sellBackPct,
        }),
      };
    },
  );
  const cap = bagCapacityWithPermanents(ctx.loot.inventoryCapacity, save);
  return {
    title: "Inventory",
    subtitle: `Night ${save.night} · ${bag}/${cap} items in bag`,
    gold: `${save.gold}g`,
    gearCount: String(bag),
    consumableCount: String(carried),
    slots: slotViews(ctx, save, state),
    heroCaption: `Hero · Night ${save.night}`,
    stats: totalStatRows(
      ctx.catalog,
      save.gear,
      undefined,
      saveTalentBonus(save),
      save.night,
    ),
    chips: state.view === "gear" ? filterChips(state) : [],
    bagLabel: uniques
      ? ""
      : consumables
        ? "Potions & bombs"
        : `Bag · ${bag}/${cap}`,
    sortLabel: SORT_LABELS[state.sort],
    page,
    pages,
    tiles,
    detail: uniques
      ? null
      : consumables
        ? consumableDetail(ctx, save, state)
        : itemDetail(ctx, save, state),
    actions: uniques ? [] : actions(ctx, save, state),
    footnote: (() => {
      const text = state.status ? footnoteStatusText(state.status) : "";
      return {
        text,
        color: text ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
      };
    })(),
    codexBadge: `${codexProgress.found}/${codexProgress.total}`,
    codex: uniques
      ? codexPageView(
          ctx.catalog,
          save,
          state.page,
          state.codexGroup,
          ctx.loot.sellBackPct,
        )
      : null,
  };
}

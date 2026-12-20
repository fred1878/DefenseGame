/**
 * Traitwright panel view model: the bag grid, the known-trait chips, the
 * selected item's detail, and the Salvage / Imprint actions. Pure (no Phaser)
 * so the rules read the same in tests as on screen.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { traitEffectSummary } from "../../gear/gearText";
import { bagItems, isItemLocked } from "../../gear/inventory";
import { resolveItem } from "../../gear/itemStats";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import type {
  GearCatalog,
  ItemInstance,
  ItemTraitDef,
} from "../../gear/gearTypes";
import {
  checkImprint,
  salvageLesson,
  type ImprintCheck,
  type ImprintRefusal,
} from "../../gear/traitSmith";
import type { UiIconName } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import {
  itemDetailLines,
  itemSubline,
  itemTile,
  type TileView,
} from "./gearPanelView";
import {
  emptyDetail,
  type ActionStyle,
  type DetailView,
} from "./shopPanelView";

/** Bag tiles on one page (7 × 3). */
export const TRAITWRIGHT_COLS = 7;
export const TRAITWRIGHT_ROWS = 3;
export const TRAITWRIGHT_TILES = TRAITWRIGHT_COLS * TRAITWRIGHT_ROWS;
/** Known-trait chips: `COLS` across, two rows per page. */
export const TRAITWRIGHT_CHIP_COLS = 5;
export const TRAITWRIGHT_CHIPS = TRAITWRIGHT_CHIP_COLS * 2;

export type TraitwrightSort = "level" | "slot";

export type TraitwrightState = {
  page: number;
  traitPage: number;
  sort: TraitwrightSort;
  selectedUid: number | null;
  selectedTrait: string | null;
  /** Result of the last action, shown instead of the hint until the next one. */
  note: string | null;
};

export function createTraitwrightState(): TraitwrightState {
  return {
    page: 0,
    traitPage: 0,
    sort: "level",
    selectedUid: null,
    selectedTrait: null,
    note: null,
  };
}

export type TraitwrightChipView = {
  id: string;
  label: string;
  /** Generation and runtime rules, for the chip and footnote. */
  summary: string;
  selected: boolean;
  /** The imprint would pass for the selected item right now. */
  ready: boolean;
};

export type TraitwrightTile = {
  uid: number;
  tile: TileView;
  selected: boolean;
  info: ItemInfoView;
};

export type TraitwrightAction = {
  id: "salvage" | "imprint";
  label: string;
  style: ActionStyle;
  icon: UiIconName;
  enabled: boolean;
};

export type TraitwrightView = {
  subtitle: string;
  gold: string;
  bagLabel: string;
  sortLabel: string;
  page: number;
  pages: number;
  tiles: TraitwrightTile[];
  traitsLabel: string;
  traitPage: number;
  traitPages: number;
  chips: TraitwrightChipView[];
  detail: DetailView;
  actions: TraitwrightAction[];
  footnote: { text: string; color: string };
};

/** Why an imprint is refused, in the panel's words. */
export function imprintRefusalText(
  catalog: GearCatalog,
  reason: ImprintRefusal,
  trait?: ItemTraitDef,
): string {
  const label = trait?.label ?? "That trait";
  switch (reason) {
    case "not-learned":
      return `Learn ${label} first — salvage an item that carries it.`;
    case "roll-time":
      return `${label} only shapes how an item rolls; it has no effect to imprint.`;
    case "no-slots":
      return "No free trait slot on this item.";
    case "rarity":
      return `${label} needs a ${catalog.rarities[trait?.minRarity ?? "magic"].label} item.`;
    case "subtype":
      return `${label} does not roll on this base.`;
    case "incompatible":
      return `${label} would strip a stat this unique is built on.`;
    case "carried":
      return `This item already carries ${label}.`;
    case "conflict":
      return `${label} conflicts with a trait this item already carries.`;
    case "gold":
      return "Not enough gold.";
    case "equipped":
      return "Equip something else first — the Traitwright works on bag items.";
    case "unknown-trait":
      return "That trait is not in the item data.";
  }
}

/** Why the panel will not act on the selected item, in the panel's words. */
function refusalText(
  catalog: GearCatalog,
  selected: ItemInstance | undefined,
  locked: boolean,
  imprint: ImprintCheck | null,
  trait: ItemTraitDef | null,
): string | null {
  if (!selected) return null;
  // The imprint refusal wins: it explains the selected trait. The lock is the
  // fallback for a piece that would otherwise act.
  if (imprint && !imprint.ok && trait) {
    return imprintRefusalText(catalog, imprint.reason, trait);
  }
  if (locked) return "Locked — hold it to unlock it in the gear bag.";
  return null;
}

function traitwrightFootnoteHint(
  state: TraitwrightState,
  refusal: string | null,
  selectedTrait: ItemTraitDef | null,
  lesson: ItemTraitDef | undefined,
): string {
  if (state.note || refusal) return "";
  if (selectedTrait) return traitEffectSummary(selectedTrait);
  if (lesson) return traitEffectSummary(lesson);
  return "";
}

function traitwrightActions(
  lesson: ItemTraitDef | undefined,
  locked: boolean,
  selectedTrait: ItemTraitDef | null,
  imprint: ImprintCheck | null,
): TraitwrightAction[] {
  return [
    {
      id: "salvage",
      label: lesson ? `Salvage · learn ${lesson.label}` : "Salvage",
      style: "sell",
      icon: "hammer",
      enabled: !!lesson && !locked,
    },
    {
      id: "imprint",
      label: !selectedTrait
        ? "Imprint"
        : imprint?.ok
          ? `Imprint ${selectedTrait.label} · ${imprint.cost}g`
          : `Imprint ${selectedTrait.label}`,
      style: "equip",
      icon: "sparkles",
      enabled: !!imprint?.ok,
    },
  ];
}

/** Bag tiles in display order: highest level first, or bag order. */
function bagOrder(save: SaveGame, sort: TraitwrightSort): ItemInstance[] {
  const items = bagItems(save.gear);
  return sort === "level"
    ? items.slice().sort((a, b) => b.itemLevel - a.itemLevel || a.uid - b.uid)
    : items.slice().sort((a, b) => a.uid - b.uid);
}

export function traitwrightView(
  catalog: GearCatalog,
  save: SaveGame,
  state: TraitwrightState,
): TraitwrightView {
  const bag = bagOrder(save, state.sort);
  const pages = Math.max(1, Math.ceil(bag.length / TRAITWRIGHT_TILES));
  const page = Math.min(state.page, pages - 1);
  const selected = save.gear.items.find((i) => i.uid === state.selectedUid);
  const resolved = selected ? resolveItem(catalog, selected) : null;

  const tiles: TraitwrightTile[] = bag
    .slice(page * TRAITWRIGHT_TILES, (page + 1) * TRAITWRIGHT_TILES)
    .flatMap((item) => {
      const r = resolveItem(catalog, item);
      if (!r) return [];
      return [
        {
          uid: item.uid,
          tile: itemTile(r, { locked: isItemLocked(save.gear, item.uid) }),
          selected: item.uid === state.selectedUid,
          info: itemInfoView(catalog, r),
        },
      ];
    });

  const known = save.learnedTraits
    .map((id) => catalog.traits[id])
    .filter((t): t is ItemTraitDef => !!t && t.learnable)
    .sort((a, b) => a.label.localeCompare(b.label));
  const traitPages = Math.max(1, Math.ceil(known.length / TRAITWRIGHT_CHIPS));
  const traitPage = Math.min(state.traitPage, traitPages - 1);
  const selectedTrait = state.selectedTrait
    ? (catalog.traits[state.selectedTrait] ?? null)
    : null;
  const chips = known
    .slice(traitPage * TRAITWRIGHT_CHIPS, (traitPage + 1) * TRAITWRIGHT_CHIPS)
    .map((trait) => ({
      id: trait.id,
      label: trait.label,
      summary: traitEffectSummary(trait),
      selected: trait.id === selectedTrait?.id,
      ready: selected
        ? checkImprint(catalog, save, selected, trait.id).ok
        : false,
    }));

  const lesson = selected
    ? salvageLesson(catalog, selected, save.learnedTraits)
    : undefined;
  const locked = selected ? isItemLocked(save.gear, selected.uid) : false;
  const imprint =
    selected && selectedTrait
      ? checkImprint(catalog, save, selected, selectedTrait.id)
      : null;

  const detail = emptyDetail();
  if (resolved) {
    detail.tile = itemTile(resolved);
    detail.name = resolved.name;
    detail.nameColor = resolved.rarity.color;
    detail.subline = itemSubline(resolved);
    detail.lines = itemDetailLines(catalog, resolved);
    detail.infoView = itemInfoView(catalog, resolved);
  }

  const refusal = refusalText(
    catalog,
    selected,
    locked,
    imprint,
    selectedTrait,
  );

  const traitHint = traitwrightFootnoteHint(
    state,
    refusal,
    selectedTrait,
    lesson,
  );

  return {
    subtitle: `${known.length} traits known · ${bag.length} in bag`,
    gold: `${save.gold}g`,
    bagLabel: "Bag",
    sortLabel: state.sort === "level" ? "Level" : "Bag order",
    page,
    pages,
    tiles,
    traitsLabel: "Known traits",
    traitPage,
    traitPages,
    chips,
    detail,
    actions: traitwrightActions(lesson, locked, selectedTrait, imprint),
    footnote: {
      text: state.note ?? refusal ?? traitHint,
      color: state.note ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
    },
  };
}

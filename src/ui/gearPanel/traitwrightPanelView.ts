/**
 * Traitwright panel view model: the bag grid, the known-trait chips, the
 * selected item's detail, and the Salvage / Imprint actions. Pure (no Phaser)
 * so the rules read the same in tests as on screen.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { bagItems } from "../../gear/inventory";
import { resolveItem } from "../../gear/itemStats";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import type { GearCatalog, ItemTraitDef } from "../../gear/gearTypes";
import {
  checkImprint,
  type ImprintRefusal,
  itemTraits,
  salvageLessons,
  traitSlots,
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
export const TRAITWRIGHT_TILES = 21;
/** Known-trait chips drawn on one page (5 × 2). */
export const TRAITWRIGHT_CHIPS = 10;

export type TraitwrightState = {
  page: number;
  selectedUid: number | null;
  selectedTrait: string | null;
};

export function createTraitwrightState(): TraitwrightState {
  return { page: 0, selectedUid: null, selectedTrait: null };
}

export type TraitwrightChipView = {
  id: string;
  label: string;
  selected: boolean;
  /** Imprint price for the selected item (or its level-1 price when none). */
  cost: number;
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
  bagRight: string;
  page: number;
  pages: number;
  tiles: TraitwrightTile[];
  traitsLabel: string;
  traitsRight: string;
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
  const label = trait?.label ?? "that trait";
  switch (reason) {
    case "not-learned":
      return `Learn ${label} first — salvage an item that carries it.`;
    case "no-slots":
      return "No free trait slot on this item.";
    case "rarity":
      return `${label} needs a ${catalog.rarities[trait?.minRarity ?? "magic"].label} item.`;
    case "carried":
      return `This item already carries ${label}.`;
    case "conflict":
      return `${label} conflicts with a trait this item already carries.`;
    case "gold":
      return "Not enough gold.";
    case "unknown-trait":
      return "That trait is not in the item data.";
  }
}

/** Bag order for the Traitwright: highest level first, then uid. */
function bagOrder(save: SaveGame): number[] {
  return bagItems(save.gear)
    .slice()
    .sort((a, b) => b.itemLevel - a.itemLevel || a.uid - b.uid)
    .map((i) => i.uid);
}

export function traitwrightView(
  catalog: GearCatalog,
  save: SaveGame,
  state: TraitwrightState,
): TraitwrightView {
  const uids = bagOrder(save);
  const pages = Math.max(1, Math.ceil(uids.length / TRAITWRIGHT_TILES));
  const page = Math.min(state.page, pages - 1);
  const selected = save.gear.items.find((i) => i.uid === state.selectedUid);
  const resolved = selected ? resolveItem(catalog, selected) : null;

  const tiles: TraitwrightTile[] = uids
    .slice(page * TRAITWRIGHT_TILES, (page + 1) * TRAITWRIGHT_TILES)
    .flatMap((uid) => {
      const item = save.gear.items.find((i) => i.uid === uid)!;
      const r = resolveItem(catalog, item);
      if (!r) return [];
      return [
        {
          uid,
          tile: itemTile(r),
          selected: uid === state.selectedUid,
          info: itemInfoView(catalog, r),
        },
      ];
    });

  const known = save.learnedTraits
    .map((id) => catalog.traits[id])
    .filter((t): t is ItemTraitDef => !!t && t.learnable)
    .sort((a, b) => a.label.localeCompare(b.label));
  const selectedTrait = state.selectedTrait
    ? (catalog.traits[state.selectedTrait] ?? null)
    : null;
  const chips = known.slice(0, TRAITWRIGHT_CHIPS).map((trait) => {
    const check = selected
      ? checkImprint(catalog, save, selected, trait.id)
      : null;
    return {
      id: trait.id,
      label: trait.label,
      selected: trait.id === selectedTrait?.id,
      cost: check?.cost ?? trait.pricePoints * 5,
      ready: !!check?.ok,
    };
  });

  const lesson = selected
    ? salvageLessons(catalog, selected, save.learnedTraits)[0]
    : undefined;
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

  const slots = selected ? traitSlots(selected.rarity) : 0;
  const carried = selected ? itemTraits(catalog, selected).length : 0;
  const footnote = (() => {
    if (!selected) {
      return {
        text: "Pick a bag item, then a known trait to imprint it.",
        color: DG_THEME.textSecondary,
      };
    }
    if (imprint && !imprint.ok && selectedTrait) {
      return {
        text: imprintRefusalText(catalog, imprint.reason, selectedTrait),
        color: DG_THEME.accentGoldBright,
      };
    }
    if (lesson) {
      return {
        text: `Salvaging destroys the item and teaches ${lesson.label} for good.`,
        color: DG_THEME.textSecondary,
      };
    }
    return {
      text: `Traits ${carried}/${slots} on this item. Salvage an item to learn its trait.`,
      color: DG_THEME.textSecondary,
    };
  })();

  return {
    subtitle: `${known.length} traits known · ${save.gear.items.length} items owned`,
    gold: `${save.gold}g`,
    bagLabel: "Bag",
    bagRight:
      uids.length === 0 ? "No items to work on" : `${uids.length} items`,
    page,
    pages,
    tiles,
    traitsLabel: "Known traits",
    traitsRight:
      known.length > TRAITWRIGHT_CHIPS
        ? `showing ${TRAITWRIGHT_CHIPS} of ${known.length}`
        : "",
    chips,
    detail,
    actions: [
      {
        id: "salvage",
        label: lesson ? `Salvage · learn ${lesson.label}` : "Salvage",
        style: "sell",
        icon: "hammer",
        enabled: !!lesson,
      },
      {
        id: "imprint",
        label:
          selectedTrait && imprint?.ok
            ? `Imprint ${selectedTrait.label} · ${imprint.cost}g`
            : selectedTrait
              ? `Imprint ${selectedTrait.label}`
              : "Imprint",
        style: "equip",
        icon: "sparkles",
        enabled: !!imprint?.ok,
      },
    ],
    footnote,
  };
}

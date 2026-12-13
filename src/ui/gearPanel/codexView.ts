/** Uniques tab view model: one page of codex rows, its group chips and the tab badge. */
import type { SaveGame } from "../../core/save/saveTypes";
import { createUniqueItem } from "../../gear/itemGen";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { resolveItem } from "../../gear/itemStats";
import type { GearCatalog } from "../../gear/gearTypes";
import {
  CODEX_GROUPS,
  codexGroupEntries,
  uniqueCodexEntries,
  uniqueCodexProgress,
  type CodexGroup,
  type UniqueCodexEntry,
} from "../../gear/uniqueCodex";
import { iconForItemType } from "../icons/uiIcons";
import { CODEX_CARDS_PER_PAGE, pageCount, visibleRows } from "./gearPanelLogic";
import { itemTypeShort, type TileView } from "./gearPanelView";

/** One codex card: the unique as a found row, or a locked "???" row. */
export type CodexCardView = {
  id: string;
  found: boolean;
  tile: TileView;
  name: string;
  /** "EPIC · Ring", always readable (rarity and slot never spoil the name). */
  meta: string;
  /** "Night 3" for a recorded find, "Found" when only the bag proves it, and
   * "Rolls at ilvl 23+" on a locked row. */
  night: string;
  /** The mechanic in card wording, or the locked-row note. */
  line: string;
  /** Full info card; null for a unique the player has not found. */
  info: ItemInfoView | null;
};

/** One group chip: its label, its own count, and whether it is the open group. */
export type CodexGroupChip = {
  id: CodexGroup;
  label: string;
  /** "12/98" for a group, the unfound count for Missing. */
  count: string;
  active: boolean;
};

export type CodexPageView = {
  cards: CodexCardView[];
  page: number;
  pages: number;
  /** Found / total over every authored unique, whatever group is open. */
  found: number;
  total: number;
  chips: CodexGroupChip[];
};

const GROUP_LABELS: Record<CodexGroup, string> = {
  all: "All",
  magic: "Magic",
  rare: "Rare",
  epic: "Epic",
  legendary: "Leg",
  missing: "Missing",
};

/** The codex's group chips, each showing its own found / total. */
function groupChips(
  entries: readonly UniqueCodexEntry[],
  active: CodexGroup,
): CodexGroupChip[] {
  const total = entries.length;
  const found = entries.filter((entry) => entry.found).length;
  return CODEX_GROUPS.map((id) => {
    const count =
      id === "missing"
        ? String(total - found)
        : id === "all"
          ? `${found}/${total}`
          : rarityCounts(entries, id);
    return {
      id,
      label: GROUP_LABELS[id],
      count,
      active: id === active,
    };
  });
}

/** "3/24" for one rarity's rows. */
function rarityCounts(
  entries: readonly UniqueCodexEntry[],
  rarity: CodexGroup,
): string {
  const rows = entries.filter((entry) => entry.rarity === rarity);
  return `${rows.filter((entry) => entry.found).length}/${rows.length}`;
}

function cardView(
  catalog: GearCatalog,
  entry: UniqueCodexEntry,
  sellBackPct: number | undefined,
): CodexCardView {
  const unique = catalog.uniques[entry.id]!;
  const base = catalog.bases[unique.baseId];
  const rarity = catalog.rarities[entry.rarity];
  const meta = `${rarity.label.toUpperCase()} · ${
    base ? itemTypeShort(base.type) : "Unique"
  }`;
  const tile: TileView = {
    icon: base ? iconForItemType(base.type) : "sparkles",
    color: rarity.color,
    badge: "",
  };
  if (!entry.found) {
    return {
      id: entry.id,
      found: false,
      tile,
      name: "???",
      meta,
      // The gate is public: a locked row names where it starts to roll.
      night: `Rolls at ilvl ${entry.itemLevel}+`,
      line: "Not yet found.",
      info: null,
    };
  }
  const resolved = resolveItem(catalog, {
    ...createUniqueItem(catalog, entry.id),
    uid: 0,
  });
  const line =
    [entry.mechanicText, entry.activeText].filter(Boolean).join(" · ") ||
    "No mechanic — raw stats only.";
  return {
    id: entry.id,
    found: true,
    tile,
    name: entry.name,
    meta,
    night: entry.firstNight !== null ? `Night ${entry.firstNight}` : "Found",
    line,
    info: resolved
      ? itemInfoView(catalog, resolved, {
          ...(sellBackPct === undefined ? {} : { sellBackPct }),
        })
      : null,
  };
}

/**
 * One page of the codex in found-first codex order, narrowed to `group`.
 * The rows are built once here: the page, its pager and the group chips all
 * read the same list, so a refresh walks the 98 authored uniques once.
 */
export function codexPageView(
  catalog: GearCatalog,
  save: SaveGame,
  page: number,
  group: CodexGroup = "all",
  sellBackPct?: number,
): CodexPageView {
  const entries = uniqueCodexEntries(catalog, save);
  const rows = codexGroupEntries(entries, group);
  const pages = pageCount(rows.length, CODEX_CARDS_PER_PAGE);
  const at = Math.min(Math.max(0, page), pages - 1);
  return {
    cards: visibleRows(rows, at, CODEX_CARDS_PER_PAGE).map((entry) =>
      cardView(catalog, entry, sellBackPct),
    ),
    page: at,
    pages,
    found: entries.filter((entry) => entry.found).length,
    total: entries.length,
    chips: groupChips(entries, group),
  };
}

/** Pager readout for one page ("2/6"); empty when the codex has one page. */
export function codexPagerText(
  page: Pick<CodexPageView, "page" | "pages">,
): string {
  return page.pages > 1 ? `${page.page + 1}/${page.pages}` : "";
}

/** The tab badge: found / total over every authored unique. */
export function codexBadge(catalog: GearCatalog, save: SaveGame): string {
  const progress = uniqueCodexProgress(catalog, save);
  return `${progress.found}/${progress.total}`;
}

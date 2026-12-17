/** Uniques tab view model: one page of codex rows, its group chips and the tab badge. */
import type { SaveGame } from "../../core/save/saveTypes";
import { createUniqueItem } from "../../gear/itemGen";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { resolveItem } from "../../gear/itemStats";
import type { GearCatalog } from "../../gear/gearTypes";
import {
  CODEX_GROUPS,
  codexGroupEntries,
  foundUniqueIds,
  uniqueCodexEntries,
  uniqueCodexProgress,
  uniqueOwnership,
  uniqueSetProgress,
  type CodexGroup,
  type UniqueCodexEntry,
  type UniqueOwnership,
  type UniqueSetProgress,
} from "../../gear/uniqueCodex";
import { iconForItemType } from "../icons/uiIcons";
import { CODEX_CARDS_PER_PAGE, pageCount, visibleRows } from "./gearPanelLogic";
import { itemTypeShort, type TileView } from "./gearPanelView";

/** Ownership wording on a found card or set piece. */
export const OWNERSHIP_LABELS: Record<UniqueOwnership, string> = {
  worn: "Worn",
  bag: "In bag",
  gone: "Not owned",
};

/** One codex card: the unique as a found row, or a locked "???" row. */
export type CodexCardView = {
  id: string;
  found: boolean;
  tile: TileView;
  name: string;
  /** "EPIC · Ring", always readable (rarity and slot never spoil the name). */
  meta: string;
  /** "Night 3" for a recorded find, "Found" when only the bag proves it, and
   * the unique's night band on a locked row. */
  night: string;
  /** True when this unique was first found on the current night (or the night
   * just won, whose drops are recorded on the night that ended). */
  isNew: boolean;
  /** Where the unique is now; null on a locked row. */
  ownership: UniqueOwnership | null;
  /** The mechanic in card wording, or the locked-row note. */
  line: string;
  /** One line per set the unique belongs to ("Emberwake 3/5 · paid"). */
  sets: string[];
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
  /** The Sets view's rows; null on a card page. */
  sets: CodexSetRow[] | null;
};

/** One piece of a set: named once it is found. */
export type CodexSetPiece = {
  id: string;
  found: boolean;
  /** The unique's name, or "??? · Legendary Melee" until it is found. */
  label: string;
  /** The unique's rarity colour; "" until it is found. */
  color: string;
  /** Where a found piece is now; null while it is missing. */
  ownership: UniqueOwnership | null;
  /** Full info card for a found piece; null while it is missing. */
  info: ItemInfoView | null;
};

/** One row of the Sets view: a set's progress, its reward and its pieces. */
export type CodexSetRow = {
  id: string;
  name: string;
  found: number;
  total: number;
  complete: boolean;
  /** Gold paid once per run, when every piece is found. */
  reward: number;
  /** True when this run has been paid for it. */
  claimed: boolean;
  pieces: CodexSetPiece[];
};

const GROUP_LABELS: Record<CodexGroup, string> = {
  all: "All",
  magic: "Magic",
  rare: "Rare",
  epic: "Epic",
  legendary: "Leg",
  missing: "Missing",
  sets: "Sets",
};

/** The codex's group chips, each showing its own found / total. */
function groupChips(
  entries: readonly UniqueCodexEntry[],
  active: CodexGroup,
  sets: readonly UniqueSetProgress[],
): CodexGroupChip[] {
  const total = entries.length;
  const found = entries.filter((entry) => entry.found).length;
  const complete = sets.filter((set) => set.complete).length;
  return CODEX_GROUPS.map((id) => {
    const count =
      id === "missing"
        ? String(total - found)
        : id === "all"
          ? `${found}/${total}`
          : id === "sets"
            ? `${complete}/${sets.length}`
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

/** Set lines keyed by unique id, so a card reads its own rows in O(1). */
function setLinesByUnique(
  progress: readonly UniqueSetProgress[],
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const set of progress) {
    const line = `${set.name} ${set.found}/${set.total}${
      set.claimed ? " · paid" : ""
    }`;
    for (const id of set.memberIds) {
      const rows = out.get(id) ?? [];
      rows.push(line);
      out.set(id, rows);
    }
  }
  return out;
}

function uniqueInfo(
  catalog: GearCatalog,
  id: string,
  sellBackPct: number | undefined,
): ItemInfoView | null {
  const resolved = resolveItem(catalog, {
    ...createUniqueItem(catalog, id),
    uid: 0,
  });
  return resolved
    ? itemInfoView(catalog, resolved, {
        ...(sellBackPct === undefined ? {} : { sellBackPct }),
      })
    : null;
}

function isNewFind(firstNight: number | null, night: number): boolean {
  return (
    firstNight !== null && (firstNight === night || firstNight === night - 1)
  );
}

function cardView(
  catalog: GearCatalog,
  entry: UniqueCodexEntry,
  night: number,
  sellBackPct: number | undefined,
  sets: string[],
  ownership: UniqueOwnership | null,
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
    // A won night rolls drops at ilvl night-1..night, so a unique whose band is
    // [itemLevel, maxItemLevel) can appear from night itemLevel through night
    // maxItemLevel (the last night whose lowest roll still sits in the band).
    const first = entry.itemLevel;
    const last = entry.maxItemLevel;
    const rollable = night >= first && night <= last;
    return {
      id: entry.id,
      found: false,
      tile,
      name: "???",
      meta,
      // The gate in plain nights: where the unique starts and stops rolling.
      night: `Nights ${first}–${last}`,
      isNew: false,
      ownership: null,
      line: rollable ? "Not yet found. Rollable now." : "Not yet found.",
      // A locked row names no set: the list would hint at what it belongs to.
      sets: [],
      info: null,
    };
  }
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
    isNew: isNewFind(entry.firstNight, night),
    ownership,
    line,
    sets,
    info: uniqueInfo(catalog, entry.id, sellBackPct),
  };
}

/**
 * One set row: its progress and reward, and one piece per member. A missing
 * piece names its rarity and slot, never the name: that is the find's reward.
 */
function setRows(
  catalog: GearCatalog,
  save: SaveGame,
  progress: readonly UniqueSetProgress[],
  ownership: ReadonlyMap<string, UniqueOwnership>,
  sellBackPct: number | undefined,
): CodexSetRow[] {
  const found = foundUniqueIds(save);
  return progress.map((set) => ({
    id: set.id,
    name: set.name,
    found: set.found,
    total: set.total,
    complete: set.complete,
    reward: set.reward,
    claimed: set.claimed,
    pieces: set.memberIds.map((id) =>
      setPiece(catalog, found, ownership, id, sellBackPct),
    ),
  }));
}

/** One set piece: the unique's name once found, its rarity and slot before. */
function setPiece(
  catalog: GearCatalog,
  found: ReadonlySet<string>,
  ownership: ReadonlyMap<string, UniqueOwnership>,
  id: string,
  sellBackPct: number | undefined,
): CodexSetPiece {
  const unique = catalog.uniques[id];
  const isFound = found.has(id);
  if (!unique)
    return {
      id,
      found: isFound,
      label: isFound ? id : "???",
      color: "",
      ownership: null,
      info: null,
    };
  const rarity = catalog.rarities[unique.rarity];
  const base = catalog.bases[unique.baseId];
  const slot = base ? itemTypeShort(base.type) : "Unique";
  return {
    id,
    found: isFound,
    label: isFound ? unique.name : `??? · ${rarity?.label ?? "Unique"} ${slot}`,
    color: isFound ? (rarity?.color ?? "") : "",
    ownership: isFound ? ownership.get(id)! : null,
    info: isFound ? uniqueInfo(catalog, id, sellBackPct) : null,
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
  const setProgress = uniqueSetProgress(save);
  const ownership = uniqueOwnership(save);
  const sets =
    group === "sets"
      ? setRows(catalog, save, setProgress, ownership, sellBackPct)
      : null;
  const rows = codexGroupEntries(entries, group);
  const pages = pageCount(rows.length, CODEX_CARDS_PER_PAGE);
  const at = Math.min(Math.max(0, page), pages - 1);
  const setLines = setLinesByUnique(setProgress);
  return {
    cards: visibleRows(rows, at, CODEX_CARDS_PER_PAGE).map((entry) =>
      cardView(
        catalog,
        entry,
        save.night,
        sellBackPct,
        setLines.get(entry.id) ?? [],
        ownership.get(entry.id) ?? null,
      ),
    ),
    page: at,
    pages,
    found: entries.filter((entry) => entry.found).length,
    total: entries.length,
    chips: groupChips(entries, group, setProgress),
    sets,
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

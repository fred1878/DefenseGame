/** Uniques tab view model: the codex rows of one page, and the tab badge. */
import type { SaveGame } from "../../core/save/saveTypes";
import { createUniqueItem } from "../../gear/itemGen";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { resolveItem } from "../../gear/itemStats";
import type { GearCatalog } from "../../gear/gearTypes";
import { uniqueCodexEntries, uniqueCodexSummary } from "../../gear/uniqueCodex";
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
  /** "Night 3" for a recorded find, "Found" when only the bag proves it. */
  night: string;
  /** The mechanic in card wording, or the locked-row note. */
  line: string;
  /** Full info card; null for a unique the player has not found. */
  info: ItemInfoView | null;
};

export type CodexPageView = {
  cards: CodexCardView[];
  page: number;
  pages: number;
  found: number;
  total: number;
};

function cardView(
  catalog: GearCatalog,
  entry: ReturnType<typeof uniqueCodexEntries>[number],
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
      night: "",
      line: "Not yet found — still out there.",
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

/** One page of the codex, in found-first codex order. */
export function codexPageView(
  catalog: GearCatalog,
  save: SaveGame,
  page: number,
  sellBackPct?: number,
): CodexPageView {
  const entries = uniqueCodexEntries(catalog, save);
  const pages = pageCount(entries.length, CODEX_CARDS_PER_PAGE);
  const at = Math.min(Math.max(0, page), pages - 1);
  return {
    cards: visibleRows(entries, at, CODEX_CARDS_PER_PAGE).map((entry) =>
      cardView(catalog, entry, sellBackPct),
    ),
    page: at,
    pages,
    found: entries.filter((entry) => entry.found).length,
    total: entries.length,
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
  const summary = uniqueCodexSummary(catalog, save);
  return `${summary.found}/${summary.total}`;
}

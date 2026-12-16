import type { SaveGame } from "../core/save/saveTypes";
import {
  activeAbilityLabel,
  mechanicCardLabel,
  mechanicLabel,
} from "./gearText";
import { RARITY_IDS, type GearCatalog, type RarityId } from "./gearTypes";
import { ownedUniqueIds } from "./inventory";
import { uniqueSetStatus, type UniqueSetStatus } from "./uniqueSets";

/** Clamp a night to a positive whole number; a bad value counts as night 1. */
function clampNight(night: number): number {
  return Number.isFinite(night) && night >= 1 ? Math.floor(night) : 1;
}

/**
 * Record one unique at the night it was found. Returns `save` unchanged (same
 * object) when the id is already known, so a repeat cannot overwrite the first
 * night and a caller can skip a write.
 *
 * Callers pass the id of the unique that entered the save (a drop, a sold
 * full-bag drop, a purchase); the save never writes the field directly.
 */
export function recordUniqueDiscovery(
  save: SaveGame,
  uniqueId: string,
  night: number,
): SaveGame {
  if (save.discoveredUniques[uniqueId] !== undefined) return save;
  const found: SaveGame = {
    ...save,
    discoveredUniques: {
      ...save.discoveredUniques,
      [uniqueId]: clampNight(night),
    },
  };
  // The id that completes a set pays it here, at the one acquire point.
  return claimUniqueSetRewards(found).save;
}

/** Where a found unique is now: worn, in the bag, or no longer owned. */
export type UniqueOwnership = "worn" | "bag" | "gone";

/** One row of the codex: a unique, found or still missing. */
export type UniqueCodexEntry = {
  id: string;
  name: string;
  rarity: RarityId;
  /** Authored level gate, shown for life (it gates rolls, not the item). */
  itemLevel: number;
  /** Highest item level (exclusive) where this unique still rolls. */
  maxItemLevel: number;
  found: boolean;
  /** Night first acquired; null when not found, or found with no record. */
  firstNight: number | null;
  /** Compact card lines, joined; "" when the unique has no mechanics. */
  mechanicText: string;
  /** Full mechanic lines, same wording as the item card; "" when none. */
  mechanicDetail: string;
  /** Tap-to-use line; "" when the unique grants no active. */
  activeText: string;
};

export type UniqueCodexCount = {
  found: number;
  total: number;
};

/**
 * The codex's group chips: every row, one rarity, the rows still missing, or
 * the set view (which draws set rows instead of cards).
 */
export const CODEX_GROUPS = [
  "all",
  "magic",
  "rare",
  "epic",
  "legendary",
  "missing",
  "sets",
] as const;

export type CodexGroup = (typeof CODEX_GROUPS)[number];

export type UniqueCodexSummary = {
  found: number;
  total: number;
  byRarity: Record<RarityId, UniqueCodexCount>;
  /** First unfound entry in codex order, or null when the codex is complete. */
  nextUnfound: UniqueCodexEntry | null;
};

/**
 * Ids the save has found: the recorded codex plus what the bag still carries.
 * The union is the self-heal rule, so an older save (or a grant that skipped
 * the hook) still shows a unique the player owns.
 */
export function foundUniqueIds(save: SaveGame): Set<string> {
  const ids = new Set(Object.keys(save.discoveredUniques));
  for (const id of ownedUniqueIds(save.gear)) ids.add(id);
  return ids;
}

/**
 * Where every found or owned unique is now, keyed by unique id: `worn` when a
 * worn item carries it, `bag` when only a bag item does, and `gone` when the
 * codex knows it but no item in the save carries it any more.
 */
export function uniqueOwnership(save: SaveGame): Map<string, UniqueOwnership> {
  const out = new Map<string, UniqueOwnership>();
  const worn = new Set(Object.values(save.gear.equipped));
  for (const item of save.gear.items) {
    if (!item.uniqueId) continue;
    out.set(item.uniqueId, worn.has(item.uid) ? "worn" : "bag");
  }
  for (const id of Object.keys(save.discoveredUniques)) {
    if (!out.has(id)) out.set(id, "gone");
  }
  return out;
}

/** Unique ids recorded in `after` that were not recorded in `before`. */
export function newlyDiscoveredUniqueIds(
  before: SaveGame,
  after: SaveGame,
): string[] {
  return Object.keys(after.discoveredUniques).filter(
    (id) => before.discoveredUniques[id] === undefined,
  );
}

/** Toast text for new codex entries; empty when no unique was newly found. */
export function codexDiscoverNotice(
  catalog: GearCatalog,
  ids: readonly string[],
): string {
  const names = ids.map((id) => catalog.uniques[id]?.name ?? id);
  if (names.length === 0) return "";
  const lead = names.length === 1 ? "New codex entry" : "New codex entries";
  return `${lead}: ${names.join(", ")}`;
}

function compareEntries(a: UniqueCodexEntry, b: UniqueCodexEntry): number {
  if (a.found !== b.found) return a.found ? -1 : 1;
  // Higher rarity sorts first (`RARITY_IDS` runs common → legendary).
  const rank = RARITY_IDS.indexOf(b.rarity) - RARITY_IDS.indexOf(a.rarity);
  if (rank !== 0) return rank;
  if (a.name === b.name) return a.id < b.id ? -1 : 1;
  return a.name < b.name ? -1 : 1;
}

/**
 * Every authored unique as a codex row: found first, then the higher rarity,
 * then name. Unknown ids in the save are ignored, so a removed unique leaves
 * the list instead of showing a blank row.
 */
export function uniqueCodexEntries(
  catalog: GearCatalog,
  save: SaveGame,
): UniqueCodexEntry[] {
  const found = foundUniqueIds(save);
  return Object.values(catalog.uniques)
    .map((unique) => ({
      id: unique.id,
      name: unique.name,
      rarity: unique.rarity,
      itemLevel: unique.itemLevel,
      maxItemLevel: unique.maxItemLevel,
      found: found.has(unique.id),
      firstNight: save.discoveredUniques[unique.id] ?? null,
      mechanicText: unique.mechanics.map(mechanicCardLabel).join(" · "),
      mechanicDetail: unique.mechanics.map(mechanicLabel).join(" · "),
      activeText: unique.active ? activeAbilityLabel(unique.active) : "",
    }))
    .sort(compareEntries);
}

/**
 * The rows one group shows: every row, one rarity's rows, or the unfound ones.
 * Found-first order is kept, so a group still reads as the codex does; Missing
 * is a target list ordered by its roll gate (lowest first, then the codex
 * order). The set view has no card rows: it draws one row per set from
 * `uniqueSetProgress`.
 */
export function codexGroupEntries(
  entries: readonly UniqueCodexEntry[],
  group: CodexGroup,
): UniqueCodexEntry[] {
  if (group === "all") return [...entries];
  if (group === "missing") {
    return entries
      .filter((entry) => !entry.found)
      .sort((a, b) => a.itemLevel - b.itemLevel || compareEntries(a, b));
  }
  if (group === "sets") return [];
  return entries.filter((entry) => entry.rarity === group);
}

/**
 * Found / total without building the rows: the tab badge shows on every tab,
 * so it must not pay for 98 sorted rows and their mechanic text.
 */
export function uniqueCodexProgress(
  catalog: GearCatalog,
  save: SaveGame,
): UniqueCodexCount {
  const found = foundUniqueIds(save);
  let known = 0;
  let total = 0;
  for (const id of Object.keys(catalog.uniques)) {
    total += 1;
    if (found.has(id)) known += 1;
  }
  return { found: known, total };
}

/** One codex set's progress, and whether this run has been paid for it. */
export type UniqueSetProgress = UniqueSetStatus & { claimed: boolean };

/** Every codex set's progress from what this run has found. */
export function uniqueSetProgress(save: SaveGame): UniqueSetProgress[] {
  const claimed = new Set(save.claimedUniqueSets);
  return uniqueSetStatus(foundUniqueIds(save)).map((set) => ({
    ...set,
    claimed: claimed.has(set.id),
  }));
}

/**
 * Pay every finished set this run has not been paid for yet, once each. The
 * reward is gold, and the set ids stay in `save.claimedUniqueSets`, so a later
 * find cannot pay the same set twice. Returns the same save when none is due.
 */
export function claimUniqueSetRewards(save: SaveGame): {
  save: SaveGame;
  paid: UniqueSetProgress[];
} {
  const due = uniqueSetProgress(save).filter(
    (set) => set.complete && !set.claimed,
  );
  if (due.length === 0) return { save, paid: [] };
  return {
    save: {
      ...save,
      gold: save.gold + due.reduce((gold, set) => gold + set.reward, 0),
      claimedUniqueSets: [
        ...save.claimedUniqueSets,
        ...due.map((set) => set.id),
      ],
    },
    paid: due,
  };
}

/** Codex progress: found / total, a count per rarity, and the next target. */
export function uniqueCodexSummary(
  catalog: GearCatalog,
  save: SaveGame,
): UniqueCodexSummary {
  const entries = uniqueCodexEntries(catalog, save);
  const byRarity = Object.fromEntries(
    RARITY_IDS.map((id) => [id, { found: 0, total: 0 }]),
  ) as Record<RarityId, UniqueCodexCount>;
  let found = 0;
  for (const entry of entries) {
    const count = byRarity[entry.rarity];
    count.total += 1;
    if (!entry.found) continue;
    count.found += 1;
    found += 1;
  }
  return {
    found,
    total: entries.length,
    byRarity,
    nextUnfound: entries.find((entry) => !entry.found) ?? null,
  };
}

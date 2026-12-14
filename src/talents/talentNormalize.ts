/**
 * Save repair and legality: drop unknown ids, clamp every rank, then replay the
 * stations so each gate still holds. The loader repairs a save with
 * `normalizeSaveTalents`; the economy sim checks a build with `talentsLegal`.
 */

import { learnTalent } from "./talentLearning";
import { findTalent, talentRank } from "./talentRanks";
import type { SaveTalents, TalentCatalog, TalentNodeDef } from "./talentTypes";

/** Vigils earned: the saved total, or a credit for nights already won. */
function savedEarned(
  raw: Partial<SaveTalents> | null,
  catalog: TalentCatalog,
  nightsWon: number,
): number {
  const saved = raw?.earned;
  if (typeof saved === "number" && Number.isFinite(saved)) {
    return Math.max(0, Math.floor(saved));
  }
  return (
    catalog.config.startingPoints +
    Math.max(0, nightsWon) * catalog.config.pointsPerNightWon
  );
}

/** Ranks with unknown ids dropped and every rank clamped to its `maxRank`. */
export function clampTalentRanks(
  catalog: TalentCatalog,
  ranks: Record<string, number>,
): Record<string, number> {
  const wanted: Record<string, number> = {};
  for (const [id, v] of Object.entries(ranks)) {
    const loc = findTalent(catalog, id);
    if (!loc || typeof v !== "number" || !Number.isFinite(v)) continue;
    const rank = Math.min(loc.node.maxRank, Math.floor(v));
    if (rank > 0) wanted[id] = rank;
  }
  return wanted;
}

/** Saved ranks, clamped to maxRank, with unknown ids dropped. */
function savedRanks(
  raw: Partial<SaveTalents> | null,
  catalog: TalentCatalog,
): Record<string, number> {
  const ranks = raw?.ranks;
  if (!ranks || typeof ranks !== "object") return {};
  return clampTalentRanks(catalog, ranks as Record<string, number>);
}

/**
 * Learn as many of one station's wanted ranks as the rules allow. A chain may
 * point at a node on the same station, so one pass is not enough: keep going
 * while anything still learns, which also makes the data file's node order
 * irrelevant.
 */
function replayPending(
  catalog: TalentCatalog,
  rebuilt: SaveTalents,
  pending: { node: TalentNodeDef; left: number }[],
): SaveTalents {
  let out = rebuilt;
  let progressed = pending.length > 0;
  while (progressed) {
    progressed = false;
    for (const item of pending) {
      while (item.left > 0) {
        const next = learnTalent(catalog, out, item.node.id);
        if (next === out) break;
        out = next;
        item.left -= 1;
        progressed = true;
      }
    }
  }
  return out;
}

/** Replay the wanted ranks station by station so every gate still holds. */
function replayStations(
  catalog: TalentCatalog,
  wanted: Record<string, number>,
  earned: number,
): SaveTalents {
  let rebuilt: SaveTalents = { ranks: {}, earned };
  const stations = catalog.config.rowGates.length;
  for (let station = 1; station <= stations; station++) {
    for (const tree of catalog.trees) {
      const pending = tree.nodes
        .filter((n) => n.station === station && (wanted[n.id] ?? 0) > 0)
        /* v8 ignore start -- the filter above keeps only nodes with a wanted rank */
        .map((node) => ({ node, left: wanted[node.id] ?? 0 }));
      /* v8 ignore stop */
      rebuilt = replayPending(catalog, rebuilt, pending);
    }
  }
  return rebuilt;
}

/**
 * Every rank still fits the rules: row gates, chains and pick-one groups. The
 * replay (not a per-node check) is what makes same-station chains work, so this
 * is the one legality test the save repair and the economy sim both use.
 */
export function talentsLegal(
  catalog: TalentCatalog,
  ranks: Record<string, number>,
): boolean {
  const wanted = clampTalentRanks(catalog, ranks);
  const total = Object.values(wanted).reduce((a, b) => a + b, 0);
  const rebuilt = replayStations(catalog, wanted, total);
  return Object.entries(wanted).every(
    ([id, rank]) => talentRank(rebuilt, id) === rank,
  );
}

/**
 * Repair a loaded talent block: drop unknown ids, clamp ranks, then replay the
 * tree station by station. The replay keeps every saved rank the rules still
 * allow and skips the rest, so a rank orphaned by a data edit is refunded on its
 * own instead of clearing the whole build. Saves from before talents existed get
 * points for the nights already won.
 */
export function normalizeSaveTalents(
  raw: unknown,
  catalog: TalentCatalog,
  nightsWon: number,
): SaveTalents {
  const saved =
    raw && typeof raw === "object" ? (raw as Partial<SaveTalents>) : null;
  const earned = savedEarned(saved, catalog, nightsWon);
  const wanted = savedRanks(saved, catalog);
  return replayStations(catalog, wanted, earned);
}

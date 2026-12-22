/**
 * Talent ranks and the gates they open: spend, row gates, attunement tiers,
 * chains, pick-one groups and pact ranks. Every answer comes from the saved
 * ranks, so the module keeps no state.
 */

import type { EconomyPolicy } from "../core/economyPolicy";
import type {
  SaveTalents,
  TalentAttunement,
  TalentCatalog,
  TalentNodeDef,
  TalentNodeState,
  TalentPactDef,
  TalentTreeDef,
} from "./talentTypes";

import { ATTUNEMENT_THRESHOLDS, ATTUNEMENT_TIERS } from "./talentTypes";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

/** "I"–"VIII" for a 1-based station or attunement tier; digits past that. */
export function romanNumeral(n: number): string {
  return ROMAN[n - 1] ?? String(n);
}

/** Where a node sits. */
export type TalentLocation = {
  tree: TalentTreeDef;
  node: TalentNodeDef;
};

/** A parent node a child needs, resolved to its definition. */
export type TalentParent = {
  /** The parent node itself (its `id` is the required id). */
  node: TalentNodeDef;
  minRank: number;
};

export function createEmptyTalents(catalog: TalentCatalog): SaveTalents {
  return { ranks: {}, earned: catalog.config.startingPoints };
}

export function findTalent(
  catalog: TalentCatalog,
  id: string,
): TalentLocation | null {
  for (const tree of catalog.trees) {
    const node = tree.nodes.find((n) => n.id === id);
    if (node) return { tree, node };
  }
  return null;
}

export function talentRank(talents: SaveTalents, id: string): number {
  return talents.ranks[id] ?? 0;
}

export function pointsSpent(talents: SaveTalents): number {
  return Object.values(talents.ranks).reduce((a, b) => a + b, 0);
}

export function pointsAvailable(
  talents: SaveTalents,
  policy?: EconomyPolicy,
): number {
  if (policy?.infiniteTalentPoints) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Math.max(0, talents.earned - pointsSpent(talents));
}

/** Vigils spent inside one tree (its depth). */
export function treePointsSpent(
  talents: SaveTalents,
  tree: TalentTreeDef,
): number {
  let n = 0;
  for (const node of tree.nodes) n += talentRank(talents, node.id);
  return n;
}

/** Total vigils needed to open `station` (1-based). */
export function rowGate(catalog: TalentCatalog, station: number): number {
  return catalog.config.rowGates[station - 1] ?? 0;
}

/** Rows are global: only total spend matters, never where it went. */
export function rowUnlocked(
  catalog: TalentCatalog,
  talents: SaveTalents,
  station: number,
): boolean {
  return pointsSpent(talents) >= rowGate(catalog, station);
}

/**
 * Vigils in one tree needed for attunement tier `tier` (1-based). Fixed, so
 * every tree pays the same for its passives.
 */
export function attunementThreshold(tier: number): number {
  if (tier <= 0) return 0;
  // The index is clamped to 1..ATTUNEMENT_TIERS, the table's length.
  return ATTUNEMENT_THRESHOLDS[Math.min(tier, ATTUNEMENT_TIERS) - 1]!;
}

/** Vigils per tree id in one pass over the trees (pacts and attunement read it). */
export function spendByTree(
  catalog: TalentCatalog,
  talents: SaveTalents,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const tree of catalog.trees) {
    out.set(tree.id, treePointsSpent(talents, tree));
  }
  return out;
}

export function attunementTierWith(
  spend: Map<string, number>,
  tree: TalentTreeDef,
): number {
  const spent = spend.get(tree.id) ?? 0;
  let tier = 0;
  for (let t = 1; t <= ATTUNEMENT_TIERS; t++) {
    if (spent >= attunementThreshold(t)) tier = t;
  }
  return tier;
}

/** Attunement tier of a tree: 0 to 3. Free — derived from the spend. */
export function attunementTier(
  catalog: TalentCatalog,
  talents: SaveTalents,
  tree: TalentTreeDef,
): number {
  return attunementTierWith(spendByTree(catalog, talents), tree);
}

/** Attunement of every tree, for the tree bar. */
export function attunementOf(
  catalog: TalentCatalog,
  talents: SaveTalents,
): TalentAttunement[] {
  return catalog.trees.map((tree) => ({
    treeId: tree.id,
    tier: attunementTier(catalog, talents, tree),
    maxTier: ATTUNEMENT_TIERS,
  }));
}

/** Another node of this pick-one group already has ranks. */
export function choiceTakenElsewhere(
  talents: SaveTalents,
  loc: TalentLocation,
): boolean {
  const group = loc.node.group;
  if (!group) return false;
  return loc.tree.nodes.some(
    (n) =>
      n.id !== loc.node.id &&
      n.group === group &&
      n.station === loc.node.station &&
      talentRank(talents, n.id) > 0,
  );
}

/** Parents of a node, resolved (unknown ids are dropped by the normaliser). */
export function talentParents(
  catalog: TalentCatalog,
  node: TalentNodeDef,
): TalentParent[] {
  return node.requires.flatMap((req) => {
    const loc = findTalent(catalog, req.node);
    return loc ? [{ node: loc.node, minRank: req.minRank }] : [];
  });
}

/**
 * Rank fraction for one prerequisite: progress (`1/2`) when only part of the
 * parent is needed, or the full gate (`2/2`) when every rank is required.
 */
export function requirementRankFraction(
  parent: TalentNodeDef,
  minRank: number,
  currentRank: number,
): string {
  if (minRank >= parent.maxRank) {
    return `${minRank}/${minRank}`;
  }
  return `${Math.min(currentRank, minRank)}/${minRank}`;
}

/**
 * One parent line for a locked node: "Needs Cleave 1/2" — the ranks held
 * against the ranks needed, the same figure the orb badge shows.
 */
export function requirementLabel(parent: TalentParent, rank: number): string {
  return `Needs ${parent.node.name} ${requirementRankFraction(parent.node, parent.minRank, rank)}`;
}

/**
 * Attunement tier a node needs: its own `attunement` when set; otherwise station
 * V pick-one nodes (`group` at the top station) need `capstoneAttunement`, and
 * everything else needs 0. Station III pick-one gates are explicit on each node
 * (`attunement: 2`).
 */
export function nodeAttunementGate(
  catalog: TalentCatalog,
  node: TalentNodeDef,
): number {
  if (node.attunement !== undefined) return node.attunement;
  const topStation = catalog.config.rowGates.length;
  if (node.station === topStation && node.group) {
    return catalog.config.capstoneAttunement;
  }
  return 0;
}

/** Why the next rank cannot be learned (ignoring points), or null when open. */
export function lockReason(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): string | null {
  const { node } = loc;
  if (talentRank(talents, node.id) >= node.maxRank) return "Maxed";
  if (!rowUnlocked(catalog, talents, node.station)) {
    const stationLine = `Station ${romanNumeral(node.station)} needed`;
    const gate = nodeAttunementGate(catalog, node);
    if (gate > 0 && attunementTier(catalog, talents, loc.tree) < gate) {
      return `${stationLine} · Attunement ${romanNumeral(gate)} needed`;
    }
    return stationLine;
  }
  if (choiceTakenElsewhere(talents, loc)) return "Pick one";
  const unmet = talentParents(catalog, node).find(
    (p) => talentRank(talents, p.node.id) < p.minRank,
  );
  if (unmet) {
    return requirementLabel(unmet, talentRank(talents, unmet.node.id));
  }
  const gate = nodeAttunementGate(catalog, node);
  if (gate > 0 && attunementTier(catalog, talents, loc.tree) < gate) {
    return `Attunement ${romanNumeral(gate)} needed`;
  }
  return null;
}

/** Row gate first, then chains, so a dark orb's reason always reads true. */
export function nodeState(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): TalentNodeState {
  const rank = talentRank(talents, loc.node.id);
  if (rank > 0) {
    return rank >= loc.node.maxRank ? "maxed" : "partial";
  }
  if (!rowUnlocked(catalog, talents, loc.node.station)) return "rowLocked";
  return lockReason(catalog, talents, loc) === null
    ? "available"
    : "prereqLocked";
}

export function pactRankWith(
  catalog: TalentCatalog,
  spend: Map<string, number>,
  pact: TalentPactDef,
): number {
  const spentA = spend.get(pact.trees[0]);
  const spentB = spend.get(pact.trees[1]);
  if (spentA === undefined || spentB === undefined) return 0;
  let rank = 0;
  for (const gate of catalog.config.pactGates) {
    if (spentA >= gate && spentB >= gate) rank++;
  }
  return rank;
}

/** Ranks of a pact the current spend has earned: 0–3, free and automatic. */
export function pactRank(
  catalog: TalentCatalog,
  talents: SaveTalents,
  pact: TalentPactDef,
): number {
  return pactRankWith(catalog, spendByTree(catalog, talents), pact);
}

/** Pacts with at least one rank — the count the nav row shows. */
export function earnedPacts(
  catalog: TalentCatalog,
  talents: SaveTalents,
): number {
  return catalog.pacts.filter((p) => pactRank(catalog, talents, p) > 0).length;
}

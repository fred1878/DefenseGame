import { repairAllFullCost, structureRepairCost } from "./structureEconomy";
import {
  levelStats,
  type PlacedStructure,
  type StructureDef,
  type StructureTypeId,
  type StructuresConfig,
} from "./structureTypes";

/** What a night did to the base layout, for the night-end summary. */
export type StructureNightSummary = {
  /** Structures destroyed or consumed during this night, by type. */
  lost: Partial<Record<StructureTypeId, number>>;
  lostCount: number;
  /** Standing structures that are below full HP or charges afterwards. */
  damagedCount: number;
  /** Gold "Repair all" will cost in Fortify. */
  repairGold: number;
  /** Share of `repairGold` that the won-night wear alone adds (0 on a lost night). */
  wearGold: number;
};

/** End-of-night state of one structure (a subset of the night runtime). */
export type StructureEndState = {
  uid: string;
  hp: number;
  charges?: number | undefined;
  alive: boolean;
};

/**
 * The saved layout with the night's final HP, charges and ruins applied.
 * Structures that were already ruins stay ruins; a structure that stopped
 * being `alive` during the night becomes one.
 */
export function applyEndStates(
  before: readonly PlacedStructure[],
  ends: readonly StructureEndState[],
): PlacedStructure[] {
  const byUid = new Map(ends.map((e) => [e.uid, e] as const));
  return before.map((s) => {
    const end = byUid.get(s.uid);
    if (!end) return s;
    if (s.ruined === true) return s;
    const next: PlacedStructure = { ...s, hp: end.hp };
    if (end.charges !== undefined) next.charges = end.charges;
    if (!end.alive) {
      next.ruined = true;
      next.hp = 0;
    }
    return next;
  });
}

/**
 * Charge upkeep of a non-solid structure on a won night: uses up
 * `wonNightChargeWearPct` of its max charges, so a tar pit pays a repair even
 * on a night it barely fired. Types without the field (traps, kegs) only ever
 * lose charges to use, never to time.
 */
function chargeWear(def: StructureDef, s: PlacedStructure): PlacedStructure {
  const pct = def.wonNightChargeWearPct ?? 0;
  if (pct <= 0) return s;
  const max = levelStats(def, s.level).charges ?? 0;
  if (max <= 0) return s;
  const use = Math.ceil((max * pct) / 100);
  return { ...s, charges: Math.max(0, (s.charges ?? max) - use) };
}

/**
 * Wear on a won night: every standing solid structure loses
 * `structureWinWearPct` of its max HP, but never drops below 1 HP (wear alone
 * does not destroy anything). A non-solid type with `wonNightChargeWearPct`
 * (the tar pit) loses that share of its charges instead. A lost night adds no
 * wear.
 */
export function wearForWonNight(
  cfg: StructuresConfig,
  structures: readonly PlacedStructure[],
): PlacedStructure[] {
  const pct = cfg.structureWinWearPct;
  return structures.map((s) => {
    if (s.ruined === true) return s;
    const def = cfg.types[s.typeId];
    if (!def.solid) return chargeWear(def, s);
    const stats = levelStats(def, s.level);
    if (pct <= 0 || stats.hp <= 0 || s.hp <= 0) return s;
    const wear = Math.ceil((stats.hp * pct) / 100);
    return { ...s, hp: Math.max(1, s.hp - wear) };
  });
}

/**
 * Gold the next won night's wear adds to this layout's repair bill, priced by
 * the same rules "Repair all" uses. Fortify shows it before the night, so the
 * wear tax is visible while the player can still plan for it. 0 when wear is
 * off, nothing solid stands, or the layout is already worn flat.
 */
export function wonNightWearCost(
  cfg: StructuresConfig,
  structures: readonly PlacedStructure[],
  discountPct = 0,
  trapChargeDiscountPct = 0,
): number {
  const now = repairAllFullCost(
    cfg,
    structures,
    discountPct,
    trapChargeDiscountPct,
  );
  const worn = repairAllFullCost(
    cfg,
    wearForWonNight(cfg, structures),
    discountPct,
    trapChargeDiscountPct,
  );
  return Math.max(0, worn - now);
}

/** Counts for the summary: compare the layout before the night with the settled one. */
export function summarizeStructureNight(
  cfg: StructuresConfig,
  before: readonly PlacedStructure[],
  after: readonly PlacedStructure[],
  discountPct = 0,
  trapChargeDiscountPct = 0,
): StructureNightSummary {
  const wasRuin = new Set(
    before.filter((s) => s.ruined === true).map((s) => s.uid),
  );
  const lost: Partial<Record<StructureTypeId, number>> = {};
  let lostCount = 0;
  let damagedCount = 0;
  for (const s of after) {
    if (s.ruined === true) {
      if (!wasRuin.has(s.uid)) {
        lost[s.typeId] = (lost[s.typeId] ?? 0) + 1;
        lostCount++;
      }
      continue;
    }
    if (structureRepairCost(cfg, s, 0, trapChargeDiscountPct) > 0)
      damagedCount++;
  }
  // The bill is what Repair all takes: standing repairs plus every ruin's rebuild.
  const repairGold = repairAllFullCost(
    cfg,
    after,
    discountPct,
    trapChargeDiscountPct,
  );
  // `wearGold` is filled by the caller, which is the only place that knows wear.
  return { lost, lostCount, damagedCount, repairGold, wearGold: 0 };
}

/** Settle a night: end states, then wear when won; plus the summary. */
export function settleStructuresAtNightEnd(
  cfg: StructuresConfig,
  before: readonly PlacedStructure[],
  ends: readonly StructureEndState[],
  won: boolean,
  discountPct = 0,
  trapChargeDiscountPct = 0,
): { structures: PlacedStructure[]; summary: StructureNightSummary } {
  const ended = applyEndStates(before, ends);
  const goldBeforeWear = repairAllFullCost(
    cfg,
    ended,
    discountPct,
    trapChargeDiscountPct,
  );
  const structures = won ? wearForWonNight(cfg, ended) : ended;
  const summary = summarizeStructureNight(
    cfg,
    before,
    structures,
    discountPct,
    trapChargeDiscountPct,
  );
  // What the wear alone adds to the bill, so the night end can name it.
  summary.wearGold = Math.max(0, summary.repairGold - goldBeforeWear);
  return { structures, summary };
}

/** "Lost 2 palisades · repair 38g (won-night wear 4g)" or null when there is nothing to report. */
export function structureSummaryText(
  cfg: StructuresConfig,
  summary: StructureNightSummary,
): string | null {
  const parts: string[] = [];
  if (summary.lostCount > 0) {
    const names = (Object.keys(summary.lost) as StructureTypeId[]).map((id) => {
      const n = summary.lost[id] ?? 0;
      const label = cfg.types[id].label.toLowerCase();
      return n === 1 ? `1 ${label}` : `${n} ${label}s`;
    });
    parts.push(`Lost ${names.join(", ")}`);
  }
  if (summary.repairGold > 0) {
    let wear = "";
    if (summary.wearGold >= summary.repairGold) {
      wear = " (won-night wear)";
    } else if (summary.wearGold > 0) {
      wear = ` (won-night wear ${summary.wearGold}g)`;
    }
    parts.push(`repair ${summary.repairGold}g${wear}`);
  }
  if (parts.length === 0) return null;
  return parts.join(" · ");
}

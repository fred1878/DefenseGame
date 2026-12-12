/**
 * Spending vigils: what can be learned, the next rank, the free refund, and the
 * vigils a night pays. Each answer is a pure function of the save and the
 * catalog.
 */

import type { EconomyPolicy } from "../core/economyPolicy";
import {
  findTalent,
  lockReason,
  pointsAvailable,
  pointsSpent,
  talentRank,
} from "./talentRanks";
import type { SaveTalents, TalentCatalog } from "./talentTypes";

export function canLearn(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  policy?: EconomyPolicy,
): boolean {
  const loc = findTalent(catalog, id);
  if (!loc || pointsAvailable(talents, policy) < 1) return false;
  return lockReason(catalog, talents, loc) === null;
}

/** Learn one rank (unchanged object when not allowed). */
export function learnTalent(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  policy?: EconomyPolicy,
): SaveTalents {
  if (!canLearn(catalog, talents, id, policy)) return talents;
  return {
    ...talents,
    ranks: { ...talents.ranks, [id]: talentRank(talents, id) + 1 },
  };
}

/** Reset is free and always available once something is spent. */
export function canResetTalents(talents: SaveTalents): boolean {
  return pointsSpent(talents) > 0;
}

/** Refund every vigil; null when nothing is spent. */
export function resetTalents(talents: SaveTalents): SaveTalents | null {
  if (!canResetTalents(talents)) return null;
  return { ...talents, ranks: {} };
}

/** Vigils earned for one campaign night. */
export function nightTalentPoints(
  catalog: TalentCatalog,
  won: boolean,
): number {
  const c = catalog.config;
  return won ? c.pointsPerNightWon : c.pointsPerNightLost;
}

/**
 * Award the night's vigils. A lost night also refunds every vigil when
 * `config.freeResetAfterLoss` is set, so a build is never punished twice.
 */
export function awardNightTalentPoints(
  catalog: TalentCatalog,
  talents: SaveTalents,
  won: boolean,
): SaveTalents {
  const n = nightTalentPoints(catalog, won);
  const refund = !won && catalog.config.freeResetAfterLoss;
  if (n === 0 && !refund) return talents;
  if (n === 0) return { ...talents, ranks: {} };
  return {
    ...talents,
    earned: talents.earned + n,
    ...(refund ? { ranks: {} } : {}),
  };
}

/**
 * The effect a talent card reads for one node: `nodeEffectAt` resolves the
 * node's modifiers, procs and abilities at the ranks learned.
 */

import { abilityAtRank } from "./talentAbilities";
import { nodeSource, scaleModifier, scaleProc } from "./talentEffects";
import type { TalentEffect, TalentNodeDef } from "./talentTypes";

/**
 * One node's whole effect at `rank`, resolved the way the runtime reads it:
 * modifiers and proc chances scale with rank, and each ability resolves its
 * own per-rank values. Rank 0 reads as rank 1, so an unlearned card still
 * says what the first vigil buys.
 */
export function nodeEffectAt(node: TalentNodeDef, rank: number): TalentEffect {
  const r = Math.min(node.maxRank, Math.max(1, Math.floor(rank) || 1));
  return {
    modifiers: node.perRank.modifiers.map((m) => scaleModifier(m, r)),
    procs: node.perRank.procs.map((p, i) =>
      scaleProc(p, r, nodeSource(node, i)),
    ),
    abilities: (node.perRank.abilities ?? []).map((a) => abilityAtRank(a, r)),
  };
}

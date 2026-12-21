/**
 * What learned ranks are worth: modifiers and procs scaled by rank, attunement
 * tiers, pact ranks, and the combined stat bonus the gear layer reads.
 */

import type { OnHitProc, StatBonus, StatModifier } from "../gear/gearTypes";
import { withDotSource } from "../gear/gearTypes";
import {
  attunementTierWith,
  pactRankWith,
  spendByTree,
  talentRank,
} from "./talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentEffect,
  TalentNodeDef,
  TalentPactDef,
  TalentTreeDef,
} from "./talentTypes";

export function scaleModifier(m: StatModifier, rank: number): StatModifier {
  return { ...m, value: m.value * rank };
}

/**
 * Procs don't stack by rank; higher ranks raise their chance. A DoT proc keeps
 * its own channel per `source`, so two different talents' burns tick together.
 */
export function scaleProc(
  p: OnHitProc,
  rank: number,
  source: string,
): OnHitProc {
  return withDotSource({ ...p, chancePct: p.chancePct * rank }, source);
}

/** Kairos slow and stun procs roll on weapon hits and spell direct hits alike. */
export function kairosSlowStunHitScope(
  treeId: string,
  proc: OnHitProc,
): OnHitProc {
  if (treeId !== "kairos") return proc;
  if (proc.kind !== "slow" && proc.kind !== "stun") return proc;
  return { ...proc, hitScope: "weaponAndSpellDirect" };
}

/** DoT channel id of one talent node's `index`-th proc, unique across trees. */
export function nodeSource(node: TalentNodeDef, index: number): string {
  return `node:${node.id}:${index}`;
}

/** Effect of `rank` ranks of one node. */
export function talentEffectAt(node: TalentNodeDef, rank: number): StatBonus {
  if (rank <= 0) return { modifiers: [], procs: [] };
  return {
    modifiers: node.perRank.modifiers.map((m) => scaleModifier(m, rank)),
    procs: node.perRank.procs.map((p, i) =>
      scaleProc(p, rank, nodeSource(node, i)),
    ),
  };
}

function addEffect(
  modifiers: StatModifier[],
  procs: OnHitProc[],
  effect: TalentEffect,
): void {
  modifiers.push(...effect.modifiers);
  procs.push(...effect.procs);
}

/** Attunement passive gained at `tier` (one tier's own effect, not cumulative). */
export function attunementEffect(
  tree: TalentTreeDef,
  tier: number,
): TalentEffect {
  if (tier <= 0) return { modifiers: [], procs: [] };
  return tree.attunement[tier - 1] ?? { modifiers: [], procs: [] };
}

/** Every attunement tier reached so far (they add up). */
function attunementTotal(tree: TalentTreeDef, tier: number): TalentEffect {
  const out: TalentEffect = { modifiers: [], procs: [] };
  for (let t = 1; t <= tier; t++) {
    const effect = attunementEffect(tree, t);
    out.modifiers.push(...effect.modifiers);
    // Each tier's proc owns its DoT, so tiers stack instead of refreshing one.
    effect.procs.forEach((p, i) => {
      out.procs.push(
        kairosSlowStunHitScope(
          tree.id,
          withDotSource(p, `attunement:${tree.id}:${t}:${i}`),
        ),
      );
    });
  }
  return out;
}

/**
 * The effect a pact pays at its current rank. Ranks stack, so each rank entry
 * repeats every earlier rank's abilities; only that entry is read.
 */
export function pactEffectWith(
  catalog: TalentCatalog,
  spend: Map<string, number>,
  pact: TalentPactDef,
): TalentEffect {
  const rank = pactRankWith(catalog, spend, pact);
  const effect =
    rank > 0
      ? (pact.ranks[rank - 1] ?? { modifiers: [], procs: [] })
      : { modifiers: [], procs: [] };
  return {
    ...effect,
    // A pact rank's procs burn on the pact's own DoT channel.
    procs: effect.procs.map((p, i) => withDotSource(p, `pact:${pact.id}:${i}`)),
  };
}

/** Learned nodes, attunement and pact ranks as one stat bonus. */
export function talentBonus(
  catalog: TalentCatalog,
  talents: SaveTalents,
): StatBonus {
  const modifiers: StatModifier[] = [];
  const procs: OnHitProc[] = [];
  const spend = spendByTree(catalog, talents);
  for (const tree of catalog.trees) {
    for (const node of tree.nodes) {
      const rank = Math.min(node.maxRank, talentRank(talents, node.id));
      if (rank <= 0) continue;
      for (const m of node.perRank.modifiers) {
        modifiers.push(scaleModifier(m, rank));
      }
      node.perRank.procs.forEach((p, i) => {
        procs.push(
          kairosSlowStunHitScope(
            tree.id,
            scaleProc(p, rank, nodeSource(node, i)),
          ),
        );
      });
    }
    addEffect(
      modifiers,
      procs,
      attunementTotal(tree, attunementTierWith(spend, tree)),
    );
  }
  for (const pact of catalog.pacts) {
    addEffect(modifiers, procs, pactEffectWith(catalog, spend, pact));
  }
  return { modifiers, procs };
}

/**
 * Checks on the loaded pacts: one per tree pair, two known trees that differ,
 * one rank per pact gate, and every rank repeating the bonuses of the rank
 * below it.
 */
import type {
  TalentConfig,
  TalentEffect,
  TalentPactDef,
  TalentTreeDef,
} from "../../talents/talentTypes";
import { ConfigLoadError } from "./configValidation";

/** Every pair appears once, names two known trees, and has one rank per gate. */
export function validatePacts(
  pacts: TalentPactDef[],
  trees: TalentTreeDef[],
  config: TalentConfig,
): void {
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const pact of pacts) {
    requirePact(pact, trees, config, ids, pairs);
  }
}

function requirePact(
  pact: TalentPactDef,
  trees: TalentTreeDef[],
  config: TalentConfig,
  ids: Set<string>,
  pairs: Set<string>,
): void {
  if (ids.has(pact.id)) {
    throw new ConfigLoadError(`Duplicate pact id ${pact.id}`);
  }
  ids.add(pact.id);
  for (const treeId of pact.trees) {
    if (!trees.some((t) => t.id === treeId)) {
      throw new ConfigLoadError(`Pact ${pact.id} names unknown tree ${treeId}`);
    }
  }
  if (pact.trees[0] === pact.trees[1]) {
    throw new ConfigLoadError(`Pact ${pact.id} pairs a tree with itself`);
  }
  if (pact.ranks.length !== config.pactGates.length) {
    throw new ConfigLoadError(
      `Pact ${pact.id} lists ${pact.ranks.length} ranks but config.pactGates lists ${config.pactGates.length}`,
    );
  }
  requireStackedRanks(pact);
  const key = [...pact.trees].sort().join("+");
  if (pairs.has(key)) throw new ConfigLoadError(`Duplicate pact for ${key}`);
  pairs.add(key);
}

/**
 * Ranks stack: `pactEffectWith` reads only the rank held, so every rank must
 * repeat the bonuses of the rank below it. A rank that drops one silently
 * un-buys it for whoever reaches the next gate, and the card would preview a
 * bonus the player already holds as though the gate were paying it.
 */
function requireStackedRanks(pact: TalentPactDef): void {
  for (let i = 1; i < pact.ranks.length; i++) {
    const remaining = effectEntries(pact.ranks[i - 1]!);
    for (const entry of effectEntries(pact.ranks[i]!)) {
      const at = remaining.findIndex((e) => e.key === entry.key);
      if (at >= 0) remaining.splice(at, 1);
    }
    const dropped = remaining[0];
    if (dropped) {
      throw new ConfigLoadError(
        `Pact ${pact.id} rank ${i + 1} drops ${dropped.label} from rank ${i}; every rank must repeat the bonuses of the ranks below it`,
      );
    }
  }
}

type EffectEntry = { key: string; label: string };

/**
 * One comparable entry per modifier, proc and behaviour. The key sorts object
 * keys so the same bonus compares equal however the json wrote it, and the
 * list is counted rather than deduped: a rank may add a second copy of a
 * bonus it already carries, and dropping one of the copies is still a drop.
 */
function effectEntries(effect: TalentEffect): EffectEntry[] {
  return [
    ...effect.modifiers.map((m) => ({
      key: `modifier:${stableKey(m)}`,
      label: `${m.stat} ${m.value} (modifier)`,
    })),
    ...effect.procs.map((p) => ({
      key: `proc:${stableKey(p)}`,
      label: `${p.kind} (proc)`,
    })),
    ...(effect.abilities ?? []).map((a) => ({
      key: `ability:${stableKey(a)}`,
      label: `${a.kind} (behaviour)`,
    })),
  ];
}

/** Json with sorted keys, so key order never decides whether two entries match. */
function stableKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(",")}]`;
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableKey(row[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Deterministic pathfinding counters. Wall-clock timings vary per machine, but
 * these numbers do not: the enemy-tick perf budget test asserts on them so a
 * regression back to per-node allocation / repeated replans fails in CI without
 * a flaky millisecond threshold.
 */
export type PathStats = {
  /** `findPath` calls. */
  finds: number;
  /** Heap pops — one per expanded cell. */
  expansions: number;
  /** Searches that drained the heap without reaching the goal. */
  exhausted: number;
};

let stats: PathStats = { finds: 0, expansions: 0, exhausted: 0 };

export function resetPathStats(): void {
  stats = { finds: 0, expansions: 0, exhausted: 0 };
}

export function readPathStats(): Readonly<PathStats> {
  return stats;
}

export function notePathFind(): void {
  stats.finds += 1;
}

export function notePathExpansion(): void {
  stats.expansions += 1;
}

export function notePathExhausted(): void {
  stats.exhausted += 1;
}

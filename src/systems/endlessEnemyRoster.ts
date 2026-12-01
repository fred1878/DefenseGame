import type { DataStore } from "../core/data/DataStore";

/** Tier suffix on a variant id (`grunt_t2`). */
const TIER_SUFFIX = /_t([0-9]+)$/;

/** The base line an id belongs to: `grunt_t2` → `grunt`; a base id → undefined. */
export function enemyTierBaseId(enemyId: string): string | undefined {
  const match = TIER_SUFFIX.exec(enemyId);
  return match ? enemyId.slice(0, match.index) : undefined;
}

function tierNumber(enemyId: string): number {
  const match = TIER_SUFFIX.exec(enemyId);
  return match ? Number(match[1]) : 0;
}

/**
 * Enemy ids that appear in defense wave spawns (playable in endless), ordered by
 * line: each base body followed by its tier rows (`grunt`, `grunt_t2`,
 * `grunt_t3`), so the pickers show a line as one group.
 */
export function listPlayableDefenseEnemyIds(store: DataStore): string[] {
  const ids = new Set<string>();
  for (const wave of Object.values(store.waves)) {
    for (const group of wave.groups) {
      if (store.enemies[group.enemyId]) ids.add(group.enemyId);
    }
  }
  const lineName = (id: string) => {
    const line = enemyTierBaseId(id) ?? id;
    return store.enemies[line]?.displayName ?? line;
  };
  return [...ids].sort((a, b) => {
    const byLine = lineName(a).localeCompare(lineName(b));
    return byLine !== 0 ? byLine : tierNumber(a) - tierNumber(b);
  });
}

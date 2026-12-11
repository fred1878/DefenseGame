import {
  CASTER_TELEGRAPH_PALETTE,
  RIME_CASTER_TELEGRAPH_PALETTE,
} from "../../combat/fx/ArrowRainTelegraph";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { updateStructureCast } from "./structureCast";
import type { StructureCastState, StructureTarget } from "./types";

/** A cluster the spell can land on: its centre and the buildings it covers. */
export type CasterCluster = { x: number; y: number; count: number };

/**
 * The densest group of buildings a cast can reach.
 *
 * Each building in range is a candidate centre: it scores the number of live
 * structures whose centre sits inside the spell radius of it, and the zone lands
 * on the centroid of that group. The closest candidate wins a tie, so a caster
 * with no good cluster still hits the buildings nearest to it.
 */
export function densestStructureCluster(
  structures: readonly StructureTarget[],
  originX: number,
  originY: number,
  radiusPx: number,
  castRangePx: number,
): CasterCluster | null {
  let best: CasterCluster | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const seed of structures) {
    const seedDist = Math.hypot(seed.x - originX, seed.y - originY);
    if (seedDist > castRangePx) continue;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    for (const other of structures) {
      if (Math.hypot(other.x - seed.x, other.y - seed.y) > radiusPx) continue;
      count += 1;
      sumX += other.x;
      sumY += other.y;
    }
    const better =
      !best ||
      count > best.count ||
      (count === best.count && seedDist < bestDist);
    if (!better) continue;
    best = { x: sumX / count, y: sumY / count, count };
    bestDist = seedDist;
  }
  return best;
}

/**
 * Telegraphed building spell. The zone lands on the densest reachable cluster,
 * and every building in it takes `damage × structureDamageScale`.
 */
export function updateCasterCombat(
  enemy: EnemyInstance,
  target: EnemyAttackTarget,
  extra: StructureCastState,
  deltaMs: number,
  structures: readonly StructureTarget[] = [],
  onStructureHit?: (uid: string, amount: number) => void,
  onWallHit?: () => void,
): { hitPlayer: boolean; damage: number } {
  return updateStructureCast({
    enemy,
    target,
    extra,
    deltaMs,
    kit: enemy.combatTuning.caster!,
    palette:
      enemy.damageType === "frost"
        ? RIME_CASTER_TELEGRAPH_PALETTE
        : CASTER_TELEGRAPH_PALETTE,
    aim: (live, castRangePx, zonePx) => {
      const cluster = densestStructureCluster(
        live,
        enemy.sprite.x,
        enemy.sprite.y,
        zonePx,
        castRangePx,
      );
      return cluster ? { x: cluster.x, y: cluster.y } : null;
    },
    structures,
    onStructureHit,
    onWallHit,
  });
}

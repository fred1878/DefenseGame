import { ARTILLERY_TELEGRAPH_PALETTE } from "../../combat/fx/ArrowRainTelegraph";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { updateStructureCast } from "./structureCast";
import type { StructureCastState, StructureTarget } from "./types";

/**
 * The live building nearest the gun that a shot can reach.
 *
 * Artillery out-ranges the other ranged kits and picks off the building closest
 * to it: one heavy shell on the front of a wall line, where the caster's spell
 * wants a dense cluster instead.
 */
export function nearestStructure(
  structures: readonly StructureTarget[],
  originX: number,
  originY: number,
  rangePx: number,
): StructureTarget | null {
  let best: StructureTarget | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const s of structures) {
    const dist = Math.hypot(s.x - originX, s.y - originY);
    if (dist > rangePx || dist >= bestDist) continue;
    best = s;
    bestDist = dist;
  }
  return best;
}

/**
 * Long-range building shot. The shell lands on the nearest reachable building
 * and only that building takes `damage × structureDamageScale`; the player
 * takes the full hit only if they stand in the blast.
 */
export function updateArtilleryCombat(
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
    kit: enemy.combatTuning.artillery!,
    palette: ARTILLERY_TELEGRAPH_PALETTE,
    aim: (live, castRangePx) => {
      const building = nearestStructure(
        live,
        enemy.sprite.x,
        enemy.sprite.y,
        castRangePx,
      );
      return building
        ? { x: building.x, y: building.y, uid: building.uid }
        : null;
    },
    structures,
    onStructureHit,
    onWallHit,
  });
}

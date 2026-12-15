import type { EnemyAttackTarget } from "../EnemyCombat";
import type { StructureTarget } from "./types";

/** A kit whose one blast hurts buildings as well as the bodies in its zone. */
export type StructureBlastTuning = {
  damage: number;
  structureDamageScale: number;
};

/** One kit's blast, resolved on its active frame. */
export type StructureBlastOptions = {
  target: EnemyAttackTarget;
  zone: { x: number; y: number; radiusPx: number };
  tune: StructureBlastTuning;
  /** The zone was aimed at a building, not at the player or the wall. */
  hitsStructures: boolean;
  structures: readonly StructureTarget[];
  /** Only this building takes blast damage: a single-target shell. */
  onlyUid?: string | undefined;
  onStructureHit?: ((uid: string, amount: number) => void) | undefined;
  onWallHit?: (() => void) | undefined;
};

/**
 * One blast on a locked zone: every live building whose body reaches the zone
 * takes `damage × structureDamageScale`, and the player takes the full hit only
 * if they stand in it too. With `onlyUid` the shell lands on that one building.
 * A zone aimed at the night wall still chips it when no building was in reach.
 */
export function resolveStructureBlast({
  target,
  zone,
  tune,
  hitsStructures,
  structures,
  onlyUid,
  onStructureHit,
  onWallHit,
}: StructureBlastOptions): { hitPlayer: boolean; damage: number } {
  const inZone = (x: number, y: number, radius: number): boolean =>
    Math.hypot(x - zone.x, y - zone.y) <= zone.radiusPx + radius;

  if (hitsStructures && onStructureHit) {
    const amount = tune.damage * tune.structureDamageScale;
    for (const s of structures) {
      if (onlyUid !== undefined && s.uid !== onlyUid) continue;
      if (!inZone(s.x, s.y, s.radius)) continue;
      onStructureHit(s.uid, amount);
    }
  }

  if (
    target.kind === "player" &&
    target.damageable.alive &&
    inZone(target.x, target.y, target.radius)
  ) {
    return { hitPlayer: true, damage: tune.damage };
  }
  if (!hitsStructures && target.kind === "wall" && !target.structure) {
    onWallHit?.();
  }
  return { hitPlayer: false, damage: 0 };
}

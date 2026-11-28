import type { EnemyInstance } from "../../entities/Enemy";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";

/** An enemy as a combat target (spells, projectiles, bombs). */
export function defenseEnemyTarget(
  e: EnemyInstance,
  wu: (atDefault2x: number) => number,
) {
  return {
    id: e.id,
    x: e.sprite.x,
    y: e.sprite.y,
    radius: wu(enemyCollisionBodyRadius(e.defId)),
    damageable: e.damageable,
    sprite: e.sprite,
    enemy: e,
  };
}

export type EnemyTarget = ReturnType<typeof defenseEnemyTarget>;

/**
 * Rebuild `targets` in place from the living enemies, reusing target objects
 * (`pool` holds the ones dropped by the last refresh) so a frame allocates
 * nothing. Called once per defense tick; every consumer in that frame reads the
 * same list.
 */
export function refreshDefenseEnemyTargets(
  enemies: readonly EnemyInstance[],
  wu: (atDefault2x: number) => number,
  targets: EnemyTarget[],
  pool: EnemyTarget[],
): void {
  let write = 0;
  for (const e of enemies) {
    if (!e.damageable.alive) continue;
    const target = targets[write] ?? pool.pop() ?? defenseEnemyTarget(e, wu);
    target.id = e.id;
    target.x = e.sprite.x;
    target.y = e.sprite.y;
    target.radius = wu(enemyCollisionBodyRadius(e.defId));
    target.damageable = e.damageable;
    target.sprite = e.sprite;
    target.enemy = e;
    targets[write] = target;
    write += 1;
  }
  for (let i = write; i < targets.length; i++) pool.push(targets[i]!);
  targets.length = write;
}

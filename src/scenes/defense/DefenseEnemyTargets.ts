import type { EnemyInstance } from "../../entities/Enemy";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { NavGrid } from "../../pathfinding/grid";
import { firstSolidHit, type SolidHit } from "../../pathfinding/los";

/** True when `grid` is a built nav grid with a solid-cell mask. */
function isUsableGrid(grid: NavGrid | null | undefined): grid is NavGrid {
  return (
    !!grid &&
    typeof grid.cellSize === "number" &&
    !!grid.cols &&
    !!grid.rows &&
    !!(grid.solidBlocked || grid.blocked)
  );
}

/**
 * First solid rock or structure cell a segment enters, or null when it is
 * clear. A grid that is missing or not built yet (hand-built hosts, tests)
 * lets everything through.
 */
export function firstSolidHitOnSegment(
  grid: NavGrid | null | undefined,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): SolidHit | null {
  if (!isUsableGrid(grid)) return null;
  return firstSolidHit(grid, x0, y0, x1, y1);
}

/**
 * True when no rock or standing solid structure lies on the segment between
 * the two points. A grid that is missing or not built yet (hand-built hosts,
 * tests) lets everything through.
 */
export function playerHasSight(
  grid: NavGrid | null | undefined,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  return firstSolidHitOnSegment(grid, x0, y0, x1, y1) === null;
}

/** True when a rock or solid structure blocks the segment between two points. */
export function solidBlocks(
  grid: NavGrid | null | undefined,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  return firstSolidHitOnSegment(grid, x0, y0, x1, y1) !== null;
}

/**
 * Furthest point on the segment from (x0,y0) toward (x1,y1) that is in clear
 * sight from (x0,y0). Without a built grid the target point is kept.
 */
export function clampPointToSight(
  grid: NavGrid | null | undefined,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number } {
  if (!isUsableGrid(grid)) return { x: x1, y: y1 };
  if (firstSolidHit(grid, x0, y0, x1, y1) === null) return { x: x1, y: y1 };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const x = x0 + (x1 - x0) * mid;
    const y = y0 + (y1 - y0) * mid;
    if (firstSolidHit(grid, x0, y0, x, y) === null) lo = mid;
    else hi = mid;
  }
  return { x: x0 + (x1 - x0) * lo, y: y0 + (y1 - y0) * lo };
}

/**
 * Targets in clear sight from (x0,y0). Returns the same list when no usable
 * grid is given, so hand-built hosts and tests keep every target.
 */
export function targetsInSight<T extends { x: number; y: number }>(
  grid: NavGrid | null | undefined,
  x0: number,
  y0: number,
  targets: T[],
): T[] {
  if (!isUsableGrid(grid)) return targets;
  return targets.filter((t) => firstSolidHit(grid, x0, y0, t.x, t.y) === null);
}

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
 * same list. Line-of-sight checks belong to the consumer: targeting and aim
 * use player sight, blasts use the blast center.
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

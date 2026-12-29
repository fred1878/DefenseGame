import type { Damageable } from "../combat/rules/DamageSystem";
import type {
  AllyHealerKit,
  AllyTrapperKit,
} from "../core/data/normalizeAllies";
import type { EnemyInstance } from "./Enemy";

export type RolePoint = { x: number; y: number };

export type HealTarget = {
  x: number;
  y: number;
  damageable: Damageable;
};

/** Closest living enemy to `from` within `maxPx`, or undefined. */
export function pickClosestEnemy(
  from: RolePoint,
  enemies: readonly EnemyInstance[],
  maxPx: number,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestD = maxPx;
  for (const enemy of enemies) {
    if (!enemy.damageable.alive) continue;
    const d = Math.hypot(enemy.sprite.x - from.x, enemy.sprite.y - from.y);
    if (d < bestD) {
      bestD = d;
      best = enemy;
    }
  }
  return best;
}

/**
 * Tank intercept: among living enemies inside `interceptPx` of the hero, pick
 * the one closest to the hero so the tank body-blocks the nearest threat.
 */
export function pickTankIntercept(
  hero: RolePoint,
  enemies: readonly EnemyInstance[],
  interceptPx: number,
): EnemyInstance | undefined {
  return pickClosestEnemy(hero, enemies, interceptPx);
}

/** Living bodies in heal range that are below max HP, hero first. */
export function woundedInHealRange(
  healer: RolePoint,
  bodies: readonly HealTarget[],
  rangePx: number,
): HealTarget[] {
  const wounded: HealTarget[] = [];
  for (const body of bodies) {
    if (!body.damageable.alive) continue;
    if (body.damageable.hp >= body.damageable.maxHp) continue;
    const d = Math.hypot(body.x - healer.x, body.y - healer.y);
    if (d <= rangePx) wounded.push(body);
  }
  return wounded;
}

export function healerRangePx(
  kit: AllyHealerKit,
  wu: (n: number) => number,
): number {
  return wu(kit.healRangeWu);
}

export function enemyInSnare(
  enemy: RolePoint,
  snare: RolePoint,
  radiusPx: number,
): boolean {
  return Math.hypot(enemy.x - snare.x, enemy.y - snare.y) <= radiusPx;
}

export function trapperSnareRadiusPx(
  kit: AllyTrapperKit,
  wu: (n: number) => number,
): number {
  return wu(kit.snareRadiusWu);
}

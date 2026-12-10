import type Phaser from "phaser";
import { worldUnit } from "../../config/worldScale";
import type { EnemyInstance } from "../../entities/Enemy";
import { showFlashHealPulseFx } from "../../combat/fx/SpellFlashHealFx";
import type { EnemyHealCombat } from "../../core/enemyTuning";

/**
 * Support kits refresh once per frame, before any enemy brain runs:
 *
 * - `aura` (herald): every other living enemy inside the radius moves at the
 *   strongest `speedMul` any herald offers. The buff is recomputed from scratch
 *   each tick, so leaving the ring drops it the same frame.
 * - `heal` (shaman): the lowest-HP living *other* enemy in range is topped up
 *   once per cooldown. A shaman never heals itself, so focus fire still works;
 *   a full-health pack holds the cooldown ready.
 */
export function applyEnemySupport(
  enemies: readonly EnemyInstance[],
  scene: Phaser.Scene,
  deltaMs: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const reg = scene.registry;
  const living = enemies.filter((enemy) => enemy.damageable.alive);
  const heralds = living.filter((enemy) => enemy.combatTuning.aura);

  for (const enemy of living) {
    enemy.auraSpeedMul = 1;
    for (const herald of heralds) {
      if (herald === enemy) continue;
      const aura = herald.combatTuning.aura!;
      if (distanceSq(herald, enemy) > radiusSq(aura.radiusWu, reg)) continue;
      enemy.auraSpeedMul = Math.max(enemy.auraSpeedMul, aura.speedMul);
    }
  }

  for (const shaman of living) {
    const heal = shaman.combatTuning.heal;
    if (!heal) continue;
    const extra = shaman.behaviorExtra;
    extra.healCooldownMs = Math.max(0, extra.healCooldownMs - deltaMs);
    if (extra.healCooldownMs > 0) continue;
    if (healLowestAlly(shaman, living, heal, scene, registerWorldDraw)) {
      extra.healCooldownMs = heal.cooldownMs;
    }
  }
}

/** Heal the most wounded other body in range; false when every ally is full. */
function healLowestAlly(
  shaman: EnemyInstance,
  living: readonly EnemyInstance[],
  heal: EnemyHealCombat,
  scene: Phaser.Scene,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): boolean {
  const rangeSq = radiusSq(heal.radiusWu, scene.registry);
  let target: EnemyInstance | undefined;
  let lowestRatio = 1;
  for (const other of living) {
    if (other === shaman) continue;
    const { hp, maxHp } = other.damageable;
    if (hp >= maxHp) continue;
    if (distanceSq(shaman, other) > rangeSq) continue;
    const ratio = hp / maxHp;
    if (ratio < lowestRatio) {
      lowestRatio = ratio;
      target = other;
    }
  }
  if (!target) return false;
  target.damageable.hp = Math.min(
    target.damageable.maxHp,
    target.damageable.hp + heal.amount,
  );
  // Same pulse the player's Flash Heal draws: vector rings always, the holy
  // sprite only when its pack is loaded, so a missing pack is never a throw.
  showFlashHealPulseFx(
    scene,
    target.sprite.x,
    target.sprite.y,
    registerWorldDraw,
  );
  return true;
}

function distanceSq(a: EnemyInstance, b: EnemyInstance): number {
  const dx = a.sprite.x - b.sprite.x;
  const dy = a.sprite.y - b.sprite.y;
  return dx * dx + dy * dy;
}

function radiusSq(radiusWu: number, reg: Phaser.Data.DataManager): number {
  const radius = worldUnit(radiusWu, reg);
  return radius * radius;
}

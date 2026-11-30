import Phaser from "phaser";
import {
  cancelEnemyMeleeFxTimer,
  scheduleEnemyMeleeFx,
} from "../combat/fx/enemyMeleeFxSchedule";
import { setEnemyChaseVelocity } from "../combat/rules/enemyKnockback";
import { arcHitboxHitsTarget } from "../combat/rules/Hitbox";
import { worldUnit } from "../config/worldScale";
import type { Damageable } from "../combat/rules/DamageSystem";
import type { EnemyInstance } from "./Enemy";
import { RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS } from "../core/enemyTuning";
import {
  clearEnemyAttackCommit,
  commitEnemyAttack,
  enemyAttackCommitted,
} from "./enemyRanged/attackCommit";

export type EnemyAttackPhase = "idle" | "windup" | "active" | "recovery";

/** Behaviors that use `combat.melee.triggerRangeWu` vs the player for melee windup. */
export function enemyUsesMeleePlayerActivationRange(behavior: string): boolean {
  return !RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS.has(behavior);
}

/**
 * Hitbox debug arcs — ranged kits reuse `combat.phase` for windup/active/recovery but
 * only arc behaviors deal melee damage on `active` (see `DefenseEnemyTick` slash FX).
 */
export function enemyShouldDrawMeleeArcOverlay(enemy: EnemyInstance): boolean {
  if (enemy.combat.phase !== "active") return false;
  if (RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS.has(enemy.behavior)) {
    return false;
  }
  if (enemy.behavior === "rangedHybrid") {
    return enemy.rangedHybrid?.mode === "melee";
  }
  if (enemy.behavior === "charger") {
    const extra = enemy.behaviorExtra;
    return extra.chargeActiveMs <= 0 && extra.chargeWindupMs <= 0;
  }
  return true;
}

export type EnemyCombatState = {
  phase: EnemyAttackPhase;
  phaseMs: number;
  cooldownMs: number;
  hitThisSwing: boolean;
  /**
   * Set when swipe FX is scheduled for this swing (`delayedCall` from windup).
   * Cleared on new windup or interrupt.
   */
  slashFxShown: boolean;
  slashFxTimer?: Phaser.Time.TimerEvent | undefined;
  /**
   * Swipe sprites still playing for this enemy. Cleared on death cleanup
   * (`combat.melee.fxRecycleOnDeath`) and on stun interrupts; earlier swings are
   * left to finish on their own. May hold a pooled sprite another enemy reuses.
   */
  slashFxSprites: Set<Phaser.GameObjects.Sprite>;
  facing: number;
  attackTargetKind: EnemyAttackTarget["kind"] | null;
  commitAimX: number;
  commitAimY: number;
};

export function createEnemyCombat(): EnemyCombatState {
  return {
    phase: "idle",
    phaseMs: 0,
    cooldownMs: 0,
    hitThisSwing: false,
    slashFxShown: false,
    slashFxSprites: new Set(),
    facing: 0,
    attackTargetKind: null,
    commitAimX: 0,
    commitAimY: 0,
  };
}

export type EnemyAttackTarget =
  | {
      kind: "player";
      x: number;
      y: number;
      radius: number;
      damageable: Damageable;
    }
  | {
      kind: "wall";
      x: number;
      y: number;
      /**
       * Set when the "wall" is a player structure the enemy is breaching: ranged
       * kits then fire from point-blank (no minimum volley distance).
       */
      structure?: boolean | undefined;
    };

export function updateEnemyCombat(
  enemy: EnemyInstance,
  target: EnemyAttackTarget,
  deltaMs: number,
  onWallHit?: () => void,
): boolean {
  const c = enemy.combat;
  if (c.cooldownMs > 0) c.cooldownMs = Math.max(0, c.cooldownMs - deltaMs);

  const dx = target.x - enemy.sprite.x;
  const dy = target.y - enemy.sprite.y;
  const dist = Math.hypot(dx, dy);
  const wardHolding =
    enemy.behavior === "ward" && enemy.behaviorExtra.wardPostHolding;
  if (c.phase === "idle" && !wardHolding) c.facing = Math.atan2(dy, dx);

  const { wall, melee } = enemy.combatTuning;
  if (!melee) {
    throw new Error(
      `updateEnemyCombat requires combat.melee for behavior ${enemy.behavior}`,
    );
  }
  const reg = enemy.sprite.scene.registry;
  const triggerRangeWu =
    target.kind === "wall" ? wall.triggerRangeWu : melee.triggerRangeWu;
  const triggerRangePx = worldUnit(triggerRangeWu, reg);
  const hitRangePx = worldUnit(wall.hitRangeWu, reg);

  if (c.phase === "idle" && c.cooldownMs <= 0 && dist <= triggerRangePx) {
    beginSwing(enemy, c, target);
  }

  if (c.phase === "idle") return false;

  advanceSwing(c, melee, deltaMs);

  if (c.phase === "active" && !c.hitThisSwing) {
    if (strikeActive(enemy, c, target, melee, reg)) return true;
    if (target.kind === "wall" && dist <= hitRangePx) {
      c.hitThisSwing = true;
      onWallHit?.();
    }
  }

  const ranges = { dist, triggerRangePx, hitRangePx };
  if (holdPosition(c, target, ranges)) {
    setEnemyChaseVelocity(enemy, 0, 0);
  }

  return false;
}

/** Start the windup: reset the swing, schedule the swipe FX, lock the aim. */
function beginSwing(
  enemy: EnemyInstance,
  c: EnemyCombatState,
  target: EnemyAttackTarget,
): void {
  c.phase = "windup";
  c.phaseMs = 0;
  c.hitThisSwing = false;
  cancelEnemyMeleeFxTimer(c);
  c.slashFxShown = false;
  scheduleEnemyMeleeFx(enemy);
  // Wall targets already use wallCombatPoint (enemy x, wall attack-plane y).
  commitEnemyAttack(
    c,
    enemy.sprite.x,
    enemy.sprite.y,
    target,
    target.x,
    target.y,
  );
}

/** Run the windup → active → recovery → idle clock. */
function advanceSwing(
  c: EnemyCombatState,
  melee: {
    windupMs: number;
    activeMs: number;
    recoveryMs: number;
    cooldownMs: number;
  },
  deltaMs: number,
): void {
  c.phaseMs += deltaMs;
  if (c.phase === "windup" && c.phaseMs >= melee.windupMs) {
    c.phase = "active";
    c.phaseMs = 0;
  } else if (c.phase === "active" && c.phaseMs >= melee.activeMs) {
    c.phase = "recovery";
    c.phaseMs = 0;
  } else if (c.phase === "recovery" && c.phaseMs >= melee.recoveryMs) {
    c.phase = "idle";
    c.phaseMs = 0;
    c.cooldownMs = melee.cooldownMs;
    clearEnemyAttackCommit(c);
  }
}

/** Melee arc test while the swing is active; true when it connects. */
function strikeActive(
  enemy: EnemyInstance,
  c: EnemyCombatState,
  target: EnemyAttackTarget,
  melee: { arcDeg: number; rangeWu: number },
  reg: Phaser.Data.DataManager,
): boolean {
  const strikeKind = c.attackTargetKind ?? target.kind;
  if (strikeKind !== "player" || target.kind !== "player") return false;
  if (!target.damageable.alive) return false;
  const committed = enemyAttackCommitted(c);
  const hit = arcHitboxHitsTarget(
    enemy.sprite.x,
    enemy.sprite.y,
    c.facing,
    worldUnit(melee.rangeWu, reg),
    Phaser.Math.DegToRad(melee.arcDeg / 2),
    committed ? c.commitAimX : target.x,
    committed ? c.commitAimY : target.y,
    target.radius,
  );
  if (!hit) return false;
  c.hitThisSwing = true;
  return true;
}

/** Wall breach: stop chasing once in trigger range (hit range when idle). */
function holdPosition(
  c: EnemyCombatState,
  target: EnemyAttackTarget,
  ranges: { dist: number; triggerRangePx: number; hitRangePx: number },
): boolean {
  if (target.kind !== "wall") return false;
  if (ranges.dist > ranges.triggerRangePx) return false;
  const inHit = c.phase === "idle" && ranges.dist <= ranges.hitRangePx;
  return enemyIsAttacking(c) || inHit;
}

export function enemyIsAttacking(combat: EnemyCombatState): boolean {
  return combat.phase !== "idle";
}

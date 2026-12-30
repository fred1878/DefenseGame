import Phaser from "phaser";
import { jitterTelegraphCenter } from "../../combat/fx/aoeTelegraphJitter";
import {
  destroyArrowRainTelegraph,
  spawnArrowRainTelegraph,
  updateArrowRainTelegraph,
} from "../../combat/fx/ArrowRainTelegraph";
import { stampBattlefieldDecal } from "../../combat/fx/BattlefieldDecals";
import { worldUnit } from "../../config/worldScale";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { commitEnemyAttack } from "./attackCommit";
import { advanceCombatPhase, rangedMinDistance } from "./combatPhase";
import type { ArrowRainCombatState } from "./types";

export function updateArrowRainCombat(
  enemy: EnemyInstance,
  target: EnemyAttackTarget,
  extra: ArrowRainCombatState,
  deltaMs: number,
  onWallHit?: () => void,
): { hitPlayer: boolean; damage: number } {
  const c = enemy.combat;
  const tune = enemy.combatTuning.arrowRain!;
  const reg = enemy.sprite.scene.registry;
  if (c.cooldownMs > 0) c.cooldownMs = Math.max(0, c.cooldownMs - deltaMs);

  const dx = target.x - enemy.sprite.x;
  const dy = target.y - enemy.sprite.y;
  const dist = Math.hypot(dx, dy);
  if (c.phase === "idle") {
    c.facing = Math.atan2(dy, dx);
  }

  const minVolleyRange = worldUnit(
    rangedMinDistance(target, tune.preferredRangeWu - tune.kiteBandSlackWu),
    reg,
  );
  const inRange =
    dist <= worldUnit(tune.attackTriggerRangeWu, reg) && dist >= minVolleyRange;

  // Same registry scale for the whole frame: one lookup feeds the volley, the
  // telegraph updates and the damage ticks.
  const zonePx = worldUnit(tune.zoneRadiusWu, reg);

  if (c.phase === "idle" && c.cooldownMs <= 0 && inRange) {
    beginVolley(enemy, c, target, extra, tune, zonePx);
  }

  if (c.phase === "windup" && extra.telegraph) {
    updateArrowRainTelegraph(extra.telegraph, deltaMs, false, zonePx);
  }

  advanceCombatPhase(
    c,
    tune.windupMs,
    tune.activeMs,
    tune.recoveryMs,
    tune.cooldownMs,
    deltaMs,
  );

  let hitPlayer = false;
  let damage = 0;

  if (c.phase === "active") {
    stampVolleyDecal(enemy, extra, zonePx);
    if (extra.telegraph) {
      updateArrowRainTelegraph(extra.telegraph, deltaMs, true, zonePx);
    }
    if (
      c.attackTargetKind === "player" &&
      target.kind === "player" &&
      target.damageable.alive
    ) {
      const tick = tickZoneDamage(target, extra, tune, zonePx, deltaMs);
      hitPlayer = tick.hitPlayer;
      damage = tick.damage;
    } else if (c.attackTargetKind === "wall" && !c.hitThisSwing) {
      c.hitThisSwing = true;
      onWallHit?.();
    }
  }

  if (c.phase === "idle" || c.phase === "recovery") {
    destroyArrowRainTelegraph(extra.telegraph);
    extra.telegraph = undefined;
  }

  return { hitPlayer, damage };
}

/** One permanent ground scar per volley, on its first active frame. */
function stampVolleyDecal(
  enemy: EnemyInstance,
  extra: ArrowRainCombatState,
  zonePx: number,
): void {
  if (extra.groundDecalStamped) return;
  extra.groundDecalStamped = true;
  stampBattlefieldDecal(enemy.sprite.scene, extra.zoneX, extra.zoneY, zonePx);
}

/** Start the volley: reset the zone, lock the aim, spawn the telegraph. */
function beginVolley(
  enemy: EnemyInstance,
  c: EnemyInstance["combat"],
  target: EnemyAttackTarget,
  extra: ArrowRainCombatState,
  tune: NonNullable<EnemyInstance["combatTuning"]["arrowRain"]>,
  zonePx: number,
): void {
  c.phase = "windup";
  c.phaseMs = 0;
  c.hitThisSwing = false;
  extra.tickAccumulatorMs = 0;
  extra.ticksDealt = 0;
  extra.groundDecalStamped = false;
  if (target.kind !== "player" && target.kind !== "wall") return;
  const jittered = jitterTelegraphCenter(target.x, target.y);
  extra.zoneX = jittered.x;
  extra.zoneY = jittered.y;
  commitEnemyAttack(
    c,
    enemy.sprite.x,
    enemy.sprite.y,
    target,
    extra.zoneX,
    extra.zoneY,
  );
  destroyArrowRainTelegraph(extra.telegraph);
  extra.telegraph = spawnArrowRainTelegraph(
    enemy.sprite.scene,
    extra.zoneX,
    extra.zoneY,
    tune.windupMs,
    zonePx,
  );
}

/** Damage ticks for one active frame; counts only ticks inside the zone. */
function tickZoneDamage(
  target: { x: number; y: number; radius: number },
  extra: ArrowRainCombatState,
  tune: NonNullable<EnemyInstance["combatTuning"]["arrowRain"]>,
  zonePx: number,
  deltaMs: number,
): { hitPlayer: boolean; damage: number } {
  extra.tickAccumulatorMs += deltaMs;
  let hitPlayer = false;
  let damage = 0;
  while (
    extra.tickAccumulatorMs >= tune.tickIntervalMs &&
    extra.ticksDealt < tune.maxTicks
  ) {
    extra.tickAccumulatorMs -= tune.tickIntervalMs;
    extra.ticksDealt += 1;
    const inZone =
      Phaser.Math.Distance.Between(
        target.x,
        target.y,
        extra.zoneX,
        extra.zoneY,
      ) <=
      zonePx + target.radius;
    if (inZone) {
      hitPlayer = true;
      damage += tune.damage * tune.tickDamageScale;
    }
  }
  return { hitPlayer, damage };
}

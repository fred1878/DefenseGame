import { worldUnit } from "../../config/worldScale";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { commitEnemyAttack } from "./attackCommit";
import {
  advanceCombatPhase,
  boltToCommittedAim,
  tickCooldownAndFaceTarget,
  rangedMinDistance,
} from "./combatPhase";
import type { JavelineerCombatState, JavelinSpawnRequest } from "./types";

export function updateJavelineerCombat(
  enemy: EnemyInstance,
  target: EnemyAttackTarget,
  extra: JavelineerCombatState,
  deltaMs: number,
  onWallHit?: () => void,
): { spawnJavelin?: JavelinSpawnRequest | undefined; meleeHit: boolean } {
  const c = enemy.combat;
  const tune = enemy.combatTuning.javelineer!;
  const reg = enemy.sprite.scene.registry;
  const dist = tickCooldownAndFaceTarget(enemy, target, deltaMs);

  const maxRange = worldUnit(tune.maxRangeWu, reg);
  const inBand =
    target.kind === "player" &&
    dist >= worldUnit(tune.minRangeWu, reg) &&
    dist <= maxRange;
  const wallInBand =
    target.kind === "wall" &&
    dist >= worldUnit(rangedMinDistance(target, tune.minRangeWu), reg) &&
    dist <= maxRange;

  if (c.phase === "idle" && c.cooldownMs <= 0 && (inBand || wallInBand)) {
    c.phase = "windup";
    c.phaseMs = 0;
    extra.shotFired = false;
    c.hitThisSwing = false;
    commitEnemyAttack(
      c,
      enemy.sprite.x,
      enemy.sprite.y,
      target,
      target.x,
      target.y,
    );
  }

  advanceCombatPhase(
    c,
    tune.windupMs,
    tune.activeMs,
    tune.recoveryMs,
    tune.cooldownMs,
    deltaMs,
  );

  let spawnJavelin: JavelinSpawnRequest | undefined;
  const meleeHit = false;

  if (c.phase === "active" && !extra.shotFired && c.attackTargetKind != null) {
    extra.shotFired = true;
    if (c.attackTargetKind === "player") {
      spawnJavelin = boltToCommittedAim(enemy, tune.damage);
    } else if (c.attackTargetKind === "wall") {
      spawnJavelin = boltToCommittedAim(enemy, tune.damage);
      if (!c.hitThisSwing) {
        c.hitThisSwing = true;
        onWallHit?.();
      }
    }
  }

  return { spawnJavelin, meleeHit };
}

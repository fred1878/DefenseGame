import { destroyArrowRainTelegraph } from "../../combat/fx/ArrowRainTelegraph";
import {
  cancelEnemyMeleeFxTimer,
  stopEnemyMeleeFx,
} from "../../combat/fx/enemyMeleeFxSchedule";
import type { EnemyInstance } from "../Enemy";
import { clearEnemyAttackCommit } from "./attackCommit";

/** External CC (stun) — clears telegraphs, the attack phase and any playing swipe; not used for range-based self-cancel. */
export function interruptEnemyAttack(enemy: EnemyInstance): void {
  const c = enemy.combat;
  // The stun always ends the swing below; `fxSurvivesStun` (reaver scythe) only
  // lets the animation already on screen finish instead of rejoining the pool.
  if (!enemy.combatTuning.melee?.fxSurvivesStun) stopEnemyMeleeFx(c);
  if (c.phase === "idle" && c.attackTargetKind == null) return;

  destroyArrowRainTelegraph(enemy.arrowRain?.telegraph);
  if (enemy.arrowRain) {
    enemy.arrowRain.telegraph = undefined;
  }
  destroyArrowRainTelegraph(enemy.lobber?.telegraph);
  if (enemy.lobber) {
    enemy.lobber.telegraph = undefined;
    enemy.lobber.lobThrown = false;
  }
  destroyArrowRainTelegraph(enemy.caster?.telegraph);
  if (enemy.caster) {
    enemy.caster.telegraph = undefined;
    enemy.caster.done = false;
  }
  destroyArrowRainTelegraph(enemy.artillery?.telegraph);
  if (enemy.artillery) {
    enemy.artillery.telegraph = undefined;
    enemy.artillery.done = false;
  }
  if (enemy.javelineer) enemy.javelineer.shotFired = false;
  if (enemy.stationaryRanged) enemy.stationaryRanged.shotFired = false;
  if (enemy.rangedHybrid) enemy.rangedHybrid.shotFired = false;

  c.phase = "idle";
  c.phaseMs = 0;
  c.hitThisSwing = false;
  cancelEnemyMeleeFxTimer(c);
  c.slashFxShown = false;
  clearEnemyAttackCommit(c);
}

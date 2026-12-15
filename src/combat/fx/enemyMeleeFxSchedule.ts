import { playEnemyMeleeSlashSfx } from "../../audio/enemyMeleeSlashSfx";
import { RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS } from "../../core/enemyTuning";
import type { EnemyInstance } from "../../entities/Enemy";
import type { EnemyCombatState } from "../../entities/EnemyCombat";
import { showEnemyMeleeSwipe } from "./MeleeSwipeFx";
import {
  claimMeleeFxSprite,
  meleeFxSpriteOwnedByOther,
  releaseMeleeFxSprite,
} from "./meleeFxPool";

/** Cancel a pending swing FX timer (interrupt, new windup, pool release). */
export function cancelEnemyMeleeFxTimer(combat: EnemyCombatState): void {
  if (!combat.slashFxTimer) return;
  combat.slashFxTimer.remove(false);
  combat.slashFxTimer = undefined;
}

/**
 * Stop this enemy's pending and playing swipes back into the scene pool (death
 * cleanup gated by `fxRecycleOnDeath`, stun interrupt). Swings that start again
 * normally leave the previous sprite to finish on its own.
 *
 * A released sprite can be acquired by another enemy while the old owner still
 * lists it, so only the current owner may recycle it — otherwise an unrelated
 * death would freeze a live swipe mid-swing.
 */
export function stopEnemyMeleeFx(combat: EnemyCombatState): void {
  cancelEnemyMeleeFxTimer(combat);
  for (const sprite of combat.slashFxSprites) {
    if (!sprite.scene) sprite.destroy();
    else if (!meleeFxSpriteOwnedByOther(sprite, combat)) {
      releaseMeleeFxSprite(sprite.scene, sprite);
    }
  }
  combat.slashFxSprites.clear();
}

const ENEMY_MELEE_WITHOUT_SWIPE_FX = new Set(["fast_sapper", "ward"]);
const ENEMY_TIER_SUFFIX = /_t[0-9]+$/;

export function enemyShouldShowMeleeSwipeFx(enemy: EnemyInstance): boolean {
  const lineId = enemy.defId.replace(ENEMY_TIER_SUFFIX, "");
  if (ENEMY_MELEE_WITHOUT_SWIPE_FX.has(lineId)) {
    return false;
  }
  if (RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS.has(enemy.behavior)) {
    return false;
  }
  if (enemy.behavior === "rangedHybrid") {
    return enemy.rangedHybrid?.mode === "melee";
  }
  if (enemy.behavior === "charger") {
    const extra = enemy.behaviorExtra;
    if (extra.chargeActiveMs > 0 || extra.chargeWindupMs > 0) {
      return false;
    }
  }
  return true;
}

/** Schedule swipe FX once per swing from windup start (`fxStartMs` delay). */
export function scheduleEnemyMeleeFx(enemy: EnemyInstance): void {
  if (!enemyShouldShowMeleeSwipeFx(enemy)) return;
  const c = enemy.combat;
  if (c.slashFxShown) return;

  const melee = enemy.combatTuning.melee;
  if (!melee) return;

  c.slashFxShown = true;
  cancelEnemyMeleeFxTimer(c);

  const scene = enemy.sprite.scene;
  const time = scene?.time;
  if (!time?.delayedCall) {
    return;
  }

  c.slashFxTimer = time.delayedCall(melee.fxStartMs, () => {
    c.slashFxTimer = undefined;
    // No phase check: a frame long enough to finish the whole swing reads
    // `idle` here, and the swipe still belongs to that swing. A stun or a death
    // cancels this timer (`stopEnemyMeleeFx`) before it can fire.
    const sprite = showEnemyMeleeSwipe(
      scene,
      enemy.defId,
      enemy.sprite.x,
      enemy.sprite.y,
      c.facing,
      melee.fxDurationMs,
      melee.activeMs,
      {
        vfxDisplayW: melee.vfxDisplayW,
        vfxDisplayH: melee.vfxDisplayH,
        vfxOffsetWu: melee.vfxOffsetWu,
      },
    );
    if (sprite) {
      claimMeleeFxSprite(sprite, c);
      for (const live of c.slashFxSprites) {
        if (!live.active) c.slashFxSprites.delete(live);
      }
      c.slashFxSprites.add(sprite);
    }
    playEnemyMeleeSlashSfx(scene);
  });
}

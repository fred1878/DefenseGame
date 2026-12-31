import type Phaser from "phaser";
import type { DataStore } from "../../core/data/DataStore";
import { recordCombatDamage } from "../../e2e/combatTally";
import { publishE2E } from "../../e2e/e2eGlobal";
import { isE2EEnabled } from "../../e2e/e2eMode";
import type { DefenseTopHud } from "../../ui/hud/defenseTopHud";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import type { DamageNumberFx } from "../../combat/fx/DamageNumberFx";
import type { DefenseEnemySpawnerHost } from "./DefenseEnemySpawner";
import type { DefenseNightEndShared } from "./DefenseNightEnd";
import type { DefenseRunState } from "./DefenseRunState";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { applyKitDamage } from "../../combat/rules/DamageSystem";
import { showArcBombDetonationFx } from "../../combat/fx/ArcBombDetonationFx";
import { isDirectDamage } from "../../combat/fx/hitFeel";
import type { DamageNumberSource } from "../../combat/fx/damageNumbers";
import type { DefenseHitFeel } from "./DefenseHitFeel";
import { eliteModifierDef } from "../../core/eliteModifiers";
import { scaleNightEnemyDef } from "../../systems/nightEnemyScale";
import { worldUnit } from "../../config/worldScale";
import { playerBodyRadiusPx } from "../../entities/entityPhysics";

/*
 * Adapters binding DefenseScene's run state and HUD to the night-end and
 * enemy-spawner helpers (kept out of the scene class so it stays wiring-only).
 */

export type DefenseNightEndHost = {
  scene: Phaser.Scene;
  run: DefenseRunState;
  hudText: Phaser.GameObjects.Text;
  topHud: DefenseTopHud;
  debugBtn?: { container: { setVisible: (visible: boolean) => void } };
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  onReturnToTown: () => void;
};

/** Night-end context for `DefenseNightEnd` / run modes. */
export function defenseNightEndContext(
  h: DefenseNightEndHost,
): DefenseNightEndShared {
  const { run } = h;
  return {
    scene: h.scene,
    registry: h.scene.registry,
    save: run.save,
    player: run.player,
    hudText: h.hudText,
    safe: run.safe,
    markNightEnded: () => {
      run.nightEnded = true;
      // The risen dead fall with the night: no more swings, shots or ally kills.
      run.allies?.killAll();
      run.contractAllies?.clear();
      h.topHud.setVisible(false);
      h.debugBtn?.container.setVisible(false);
      h.scene.physics?.pause();
    },
    setEndlessSelectionsNull: () => {
      run.endlessSelections = null;
    },
    hideLeaveEndlessBtn: () => {
      if (run.leaveEndlessBtn) {
        run.leaveEndlessBtn.container.setVisible(false);
        run.leaveEndlessBtn.container.disableInteractive();
      }
    },
    registerUiDraw: (go: Phaser.GameObjects.GameObject) => h.registerUiDraw(go),
    setReturnToTownBtn: (btn: TouchButtonHandle | null) => {
      if (run.returnToTownBtn && run.returnToTownBtn !== btn) {
        run.returnToTownBtn.container.destroy();
      }
      run.returnToTownBtn = btn;
    },
    setNightSummaryPanel: (panel) => {
      run.nightSummary = panel;
    },
    onReturnToTown: h.onReturnToTown,
  };
}

export type DefenseSpawnerHostInput = {
  scene: Phaser.Scene;
  store: DataStore;
  run: DefenseRunState;
  enemyGroup: Phaser.Physics.Arcade.Group;
  damageNumbers: DamageNumberFx;
  /** Hit feedback, including the melee-crit freeze; absent in hosts that only route damage numbers. */
  hitFeel?: () => DefenseHitFeel;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  onRemovedFromPlay: () => void;
};

/** Spawner host: pooled enemies join the run, report damage, refill endless. */
export function defenseEnemySpawnerHost(
  h: DefenseSpawnerHostInput,
): DefenseEnemySpawnerHost {
  const { run } = h;
  return {
    scene: h.scene,
    dataStore: h.store,
    enemies: run.enemies,
    enemyGroup: h.enemyGroup,
    hooks: {
      onRemovedFromPlay: h.onRemovedFromPlay,
      onFocusEnemy: (id) => run.targeting.setFocusEnemy(id),
    },
    maskWorldObject: (go) => h.registerWorldDraw(go),
    notifySpawned: (defId, name, wave) =>
      run.telemetry.recordSpawn(defId, name, wave),
    notifyKilled: (hit, defId) => {
      run.telemetry.recordKill(hit);
      run.telemetry.recordEnemyKill(defId);
    },
    // Volatile elite: a ground blast on death. Player damage only when the
    // player stands in it; the FX shows either way, so the death reads.
    onEliteDeathBlast: (enemy, def) => {
      const blast = eliteModifierDef(def.eliteModifier)?.deathBlast;
      if (!blast) return;
      const reg = h.scene.registry;
      const radius = worldUnit(blast.radiusWu, reg);
      const reach = radius + worldUnit(playerBodyRadiusPx(), reg);
      const dx = run.player.sprite.x - enemy.sprite.x;
      const dy = run.player.sprite.y - enemy.sprite.y;
      if (run.player.damageable.alive && Math.hypot(dx, dy) <= reach) {
        applyKitDamage(
          run.player.damageable,
          blast.damage,
          enemy.damageType,
          undefined,
          enemy.id,
        );
      }
      showArcBombDetonationFx(
        h.scene,
        enemy.sprite.x,
        enemy.sprite.y,
        radius,
        h.registerWorldDraw,
      );
    },
    scaleSpawnDef: (def, defId) =>
      scaleNightEnemyDef(def, defId, run.save, run.nightMods),
    notifyDamaged: (enemy, amount, hit, crit) => {
      run.telemetry.recordDealt(hit, amount, crit, enemy.displayName);
      // The E2E tally groups by the spell that dealt it, or by what kind of hit
      // it was; this is diagnostics only and never feeds a rule.
      if (isE2EEnabled()) {
        recordCombatDamage(hit.type, amount, hit.sourceId ?? hit.cause);
      }
      const source: DamageNumberSource = { damageType: hit.type };
      if (h.hitFeel) {
        const status = run.enemySpellStatus;
        if (
          isDirectDamage(hit) &&
          // The multipliers applyDamage used: a curse is synced onto the enemy
          // each world tick, and Brittle is read directly.
          ((enemy.damageable.damageTakenMult ?? 1) > 1 ||
            status.brittleDamageTakenMult(enemy.id, hit.type) > 1)
        ) {
          source.weak = true;
        }
        h.hitFeel().onEnemyHit(enemy, amount, hit, crit === true);
      }
      h.damageNumbers.floatFromSource(
        enemy.damageable.id,
        enemy.sprite,
        amount,
        source,
        crit,
      );
    },
  };
}

/** E2E mode: publish Defense scene state (with per-frame combat flags from `update`). */
export function publishDefenseE2eState(
  e2e: DefenseSceneE2eHost | null,
  withFlags: boolean,
): void {
  if (!e2e) return;
  publishE2E({
    scene: "Defense",
    ready: true,
    player: e2e.playerPosition(),
    ...(withFlags
      ? {
          flags: {
            attackPhase: e2e.attackPhase(),
            projectileCount: e2e.projectileCount(),
            enemyCount: e2e.enemyCount(),
          },
        }
      : {}),
  });
}

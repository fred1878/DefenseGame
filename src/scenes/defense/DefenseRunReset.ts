import { resetShadowformRuntimeMults } from "../../combat/rules/shadowformRuntime";
import { clearFrostArmorDefense } from "./frostArmorDefense";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { debugZeroSpellCooldown } from "../../debug/debugCombat";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { DefenseRunState } from "./DefenseRunState";
import { syncFrostArmorPlayerFx } from "../../combat/fx/frostArmorPlayerFx";
import { syncShadowformPlayerFx } from "./DefenseSceneLifecycle";

/**
 * Phaser reuses scene instances: clear per-night state when a new defense run
 * starts (`DefenseScene.create`).
 */
export function resetDefenseRun(
  run: DefenseRunState,
  services: {
    combat: { resetForNewRun(): void };
    groundAim: { resetForNewRun(): void };
  },
): void {
  run.nightEnded = false;
  run.telemetry.begin(run.scene?.time?.now ?? 0);
  run.nightEndHold.reset();
  run.spawnPlanComplete = false;
  run.returnToTownBtn = null;
  run.nightSummary = null;
  run.enemies = [];
  run.structures = null;
  run.wallDefenses = null;
  run.enemyTargetCache.length = 0;
  run.enemyTargetPool.length = 0;
  run.projectiles = [];
  run.enemyProjectiles = [];
  run.projectileSerial = 0;
  run.enemyPathGoals.clear();
  run.targeting?.resetForNewRun();
  run.focusTapFlash = null;
  services.combat.resetForNewRun();
  run.autoAttackEnabled = true;
  run.playerInvulnMs = 0;
  run.spellCaster = new SpellCastController({
    zeroSpellCooldown: () =>
      run.scene ? debugZeroSpellCooldown(run.scene.registry) : false,
  });
  run.spellInputQueue = new SpellInputQueue();
  run.enemySpellStatus = new EnemySpellStatusMap();
  run.enemyIceRootFx.reset();
  run.enemyIceStunFx.reset();
  run.enemyBurnFx.reset();
  run.enemyBrittleFx.reset();
  run.enemyCurseFx.reset();
  run.castWindupFx?.stop();
  run.castWindupFx = null;
  run.spellChannelArea = null;
  run.spellGroundZones = [];
  run.pendingGroundCast = null;
  run.groundAim = null;
  services.groundAim.resetForNewRun();
  run.shadowformEndsAt = 0;
  run.shadowformStartedAt = 0;
  resetShadowformRuntimeMults();
  syncShadowformPlayerFx(run.player, false);
  run.frostArmorShellFx?.stop();
  run.frostArmorShellFx = null;
  syncFrostArmorPlayerFx(run.player, false, 0);
  run.frostArmorEndsAt = 0;
  run.frostArmorStartedAt = 0;
  run.frostArmorChargesLeft = 0;
  run.frostArmorAbsorbPerCharge = 0;
  clearFrostArmorDefense();
  for (const wall of run.iceWallExpires) wall.sprite.destroy();
  run.iceWallExpires = [];
  for (const totem of run.totems) totem.sprite.destroy();
  run.totems = [];
  run.endlessSelections = null;
  run.wavePlannerMode = false;
  run.leaveEndlessBtn = null;
  run.endlessInfiniteHp = false;
}

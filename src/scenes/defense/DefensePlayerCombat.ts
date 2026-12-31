import { adventureActorScale } from "../../config/worldScale";
import { playerTuning } from "../../config/player";
import { tuning } from "../../tuning/gameTuning";
import {
  gearRangedProjectile,
  gearWeaponDamageType,
} from "../../gear/gearRuntime";
import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { showPlayerMeleeSwipe } from "../../combat/fx/MeleeSwipeFx";
import type { SpellCastController } from "../../combat/rules/SpellCastController";
import type { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import { playPlayerMeleeSlashSfx } from "../../audio/playerMeleeSlashSfx";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import type { EnemyInstance } from "../../entities/Enemy";
import type { Player } from "../../entities/Player";
import {
  spawnPlayerProjectile,
  type PlayerProjectile,
} from "../../entities/Projectile";
import type { DefenseTargeting } from "./DefenseTargeting";

/** Live scene state the player-combat helpers read (getters keep values current). */
export type DefensePlayerCombatHost = {
  scene: Phaser.Scene;
  readonly player: Player;
  readonly enemies: EnemyInstance[];
  readonly projectiles: PlayerProjectile[];
  readonly targeting: DefenseTargeting;
  readonly spellCaster: SpellCastController;
  readonly spellInputQueue: SpellInputQueue;
  readonly autoAttackEnabled: boolean;
  wu: (atDefault2x: number) => number;
  nextPlayerProjectileId: () => string;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

export type SpellBlastFxDef = {
  blastTextureKey?: string | undefined;
  durationMs?: number;
  startAlpha?: number;
  scaleEnd?: number;
};

/** Player melee/ranged attacks, auto-attack, swipe FX and spell blast flashes. */
export class DefensePlayerCombat {
  /**
   * Swing the arc was last scheduled for (`Player.meleeSwings`); -1 until the
   * first sync of a run takes the baseline.
   */
  private meleeSwingScheduled = -1;
  private playerMeleeFxTimer?: Phaser.Time.TimerEvent | undefined;

  constructor(private readonly host: DefensePlayerCombatHost) {}

  resetForNewRun(): void {
    this.cancelPlayerMeleeFxTimer();
    // The scene builds the hero after this reset, so the baseline is taken on
    // the first sync: a swing the hero carried over is not read as a new one.
    this.meleeSwingScheduled = -1;
  }

  private cancelPlayerMeleeFxTimer(): void {
    this.playerMeleeFxTimer?.remove(false);
    this.playerMeleeFxTimer = undefined;
  }

  flashNova(x: number, y: number, radius: number, def?: SpellBlastFxDef): void {
    const scene = this.host.scene;
    const key = def?.blastTextureKey;
    if (!key || !scene.textures.exists(key)) {
      console.warn(
        `spell blast missing MobileRPG texture${key ? `: ${key}` : ""}`,
      );
      return;
    }
    const feel = tuning("gameplay").feel;
    const durationMs = def?.durationMs ?? feel.novaFlashDurationMs;
    const startAlpha = def?.startAlpha ?? feel.novaFlashStartAlpha;
    const scaleEnd = def?.scaleEnd ?? feel.novaFlashScaleEnd;
    const sprite = scene.add
      .image(x, y, key)
      .setDepth(DEFENSE_RENDER_DEPTH.playerCombatFx)
      .setAlpha(startAlpha)
      .setBlendMode(Phaser.BlendModes.ADD);
    const size = radius * 2.2;
    sprite.setDisplaySize(size, size);
    this.host.registerWorldDraw(sprite);
    scene.tweens.add({
      targets: sprite,
      alpha: 0,
      scale: scaleEnd * adventureActorScale(scene.registry),
      duration: durationMs,
      ease: "Quad.easeOut",
      onComplete: () => sprite.destroy(),
    });
  }

  manualAttack(): void {
    const { player } = this.host;
    if (this.host.spellCaster.isChanneling() || !player.canAttack()) {
      this.host.spellInputQueue.enqueueManualAttack();
      return;
    }
    const strike =
      player.mode === "auto"
        ? this.resolveStrikeMode(true)
        : player.mode === "ranged"
          ? "ranged"
          : "melee";
    const target = this.host.targeting.facingTarget(strike, true);
    if (target) player.faceToward(target.x, target.y);
    player.tryStartAttack(player.mode === "auto" ? strike : undefined);
  }

  /** Keep melee arc aimed at the auto target while the player can still move. */
  shouldLockMeleeAimFacing(): boolean {
    const { player } = this.host;
    if (player.attackPhaseNow === "idle") return false;
    if (player.strikeMode() !== "melee") return false;
    return this.host.autoAttackEnabled || player.mode === "auto";
  }

  tryAutoAttack(): void {
    const { player } = this.host;
    if (this.host.spellCaster.isChanneling()) return;
    const autoCombat = player.mode === "auto";
    if (!this.host.autoAttackEnabled && !autoCombat) return;
    if (!player.canAttack()) return;
    const strike = this.resolveStrikeMode(autoCombat);
    const target = this.host.targeting.facingTarget(strike, false);
    if (!target) return;
    player.faceToward(target.x, target.y);
    player.tryStartAttack(autoCombat ? strike : undefined);
  }

  resolveStrikeMode(autoCombat: boolean): "melee" | "ranged" {
    const { player } = this.host;
    if (!autoCombat) {
      return player.mode === "ranged" ? "ranged" : "melee";
    }
    const px = player.sprite.x;
    const py = player.sprite.y;
    let bestMelee: number | null = null;
    for (const e of this.host.enemies) {
      if (!e.damageable.alive) continue;
      if (this.host.targeting.canSeeEnemy?.(e) === false) continue;
      const d = Phaser.Math.Distance.Between(px, py, e.sprite.x, e.sprite.y);
      if (d > this.host.wu(playerTuning().autoAttackMeleeRange)) continue;
      if (bestMelee === null || d < bestMelee) bestMelee = d;
    }
    return bestMelee !== null ? "melee" : "ranged";
  }

  /**
   * Spawn the arc for a swing that started since the last frame. The swing count
   * changes when the blow begins, so a frame long enough to run the whole windup
   * and active window in one step still shows the arc. Reading the phase here
   * misses it: the frame sees `active` or `idle`, never `windup`.
   */
  syncMeleeSwipeFx(): void {
    const { player } = this.host;
    const swings = player.meleeSwings;
    if (this.meleeSwingScheduled < 0) {
      this.meleeSwingScheduled = swings;
      return;
    }
    if (swings === this.meleeSwingScheduled) return;
    this.meleeSwingScheduled = swings;
    this.cancelPlayerMeleeFxTimer();
    const scene = this.host.scene;
    // The aim is locked at swing start; take it now, because `facing` follows
    // the stick again once the swing ends.
    const bearing = player.meleeSwingBearingRad;
    this.playerMeleeFxTimer = scene.time.delayedCall(
      playerTuning().meleeFxStartMs,
      () => {
        this.playerMeleeFxTimer = undefined;
        showPlayerMeleeSwipe(
          scene,
          player.sprite.x,
          player.sprite.y,
          bearing,
          playerTuning().meleeFxDurationMs,
          playerTuning().meleeActiveMs,
          this.host.registerWorldDraw,
        );
        playPlayerMeleeSlashSfx(scene);
      },
    );
  }

  fireProjectile(damage: number): void {
    const { player } = this.host;
    const angle = player.getFacingAngle();
    const id = this.host.nextPlayerProjectileId();
    const shot = gearRangedProjectile();
    const p = spawnPlayerProjectile(
      this.host.scene,
      player.sprite.x,
      player.sprite.y,
      angle,
      playerTuning().projectileSpeedWu *
        adventureActorScale(this.host.scene.registry),
      damage,
      this.host.wu(playerTuning().rangedMaxRangeWu),
      id,
      shot?.textureKey ?? COMBAT_FX_TEXTURE.stoneThrow,
      gearWeaponDamageType("ranged"),
    );
    if (shot?.tint !== undefined) p.sprite.setTint(shot.tint);
    this.host.registerWorldDraw(p.sprite);
    this.host.projectiles.push(p);
  }
}

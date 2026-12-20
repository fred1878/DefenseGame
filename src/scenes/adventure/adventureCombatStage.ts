import Phaser from "phaser";
import {
  enemyCombatTick,
  type EnemyPlayerHit,
} from "../../combat/enemyCombatModules";
import { flashSpriteTint } from "../../combat/fx/HitFlash";
import { destroyImpactDebrisFx } from "../../combat/fx/ImpactDebrisFx";
import { destroyMeleeFxPool } from "../../combat/fx/meleeFxPool";
import { stopEnemyMeleeFx } from "../../combat/fx/enemyMeleeFxSchedule";
import {
  applyDamage,
  enemyHit,
  type DamageHit,
} from "../../combat/rules/DamageSystem";
import {
  decayEnemyKnockback,
  setEnemyChaseVelocity,
} from "../../combat/rules/enemyKnockback";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { playerTuning } from "../../config/player";
import { SPRITE_DISPLAY } from "../../content/assets";
import type { EnemyDef } from "../../core/data/DataStore";
import type { EnemyInstance } from "../../entities/Enemy";
import { spawnEnemy, updateEnemySpriteFacing } from "../../entities/Enemy";
import { playerBodyRadiusPx } from "../../entities/entityPhysics";
import { Player } from "../../entities/Player";
import {
  destroyProjectilePool,
  updateEnemyProjectile,
  type EnemyProjectile,
} from "../../entities/Projectile";
import { VirtualStick } from "../../input/VirtualStick";
import { tuning } from "../../tuning/gameTuning";
import {
  destroyEnemyNameplate,
  updateEnemyNameplate,
} from "../../ui/hud/enemyNameplate";
import {
  ADVENTURE_MAP_RECT,
  adventureEnemySpawnPosition,
  adventurePlayerStart,
} from "./adventureLayout";
import type { EncounterEnemySpawn } from "./adventureEncounterController";

/** Scene callbacks for real combat outcomes. */
export type AdventureCombatHooks = {
  onEnemyDefeated: (spawnId: string) => void;
  onPlayerDied: () => void;
  escortTargeted: () => boolean;
  onEscortHit: (damage: number) => void;
};

/** Delivery a direct enemy kit hit uses: melee kits swing, ranged kits cast. */
export function enemyHitDelivery(
  enemy: Pick<EnemyInstance, "combatTuning">,
): "melee" | "projectile" {
  return enemy.combatTuning.melee ? "melee" : "projectile";
}

/**
 * Real Player and Enemy entities for one adventure encounter: arcade movement,
 * Player melee swings, Enemy chase/attack ticks, enemy projectiles and real
 * damage through `DamageSystem`.
 */
export class AdventureCombatStage {
  readonly player: Player;
  private readonly scene: Phaser.Scene;
  private readonly hooks: AdventureCombatHooks;
  private readonly enemyGroup: Phaser.Physics.Arcade.Group;
  private readonly stick: VirtualStick;
  private readonly enemies: EnemyInstance[] = [];
  private readonly pendingDeaths: EnemyInstance[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private projectileSerial = 0;

  constructor(
    scene: Phaser.Scene,
    playerHp: number,
    hooks: AdventureCombatHooks,
  ) {
    this.scene = scene;
    this.hooks = hooks;
    scene.physics.world.setBounds(
      ADVENTURE_MAP_RECT.x,
      ADVENTURE_MAP_RECT.y,
      ADVENTURE_MAP_RECT.w,
      ADVENTURE_MAP_RECT.h,
    );
    const start = adventurePlayerStart();
    this.player = new Player(scene, start.x, start.y, playerHp);
    this.player.sprite.body!.immovable = true;
    this.player.damageable.onDamaged = (_amount, hit: DamageHit) => {
      flashSpriteTint(scene, this.player.sprite, hit.type);
    };
    this.player.damageable.onDeath = () => this.hooks.onPlayerDied();
    this.enemyGroup = scene.physics.add.group();
    scene.physics.add.collider(this.player.sprite, this.enemyGroup);
    scene.physics.add.collider(this.enemyGroup, this.enemyGroup);
    this.stick = new VirtualStick(scene);
  }

  get playerHp(): number {
    return this.player.damageable.hp;
  }

  get playerHpMax(): number {
    return this.player.damageable.maxHp;
  }

  /** Spawn one real Enemy entity for a runner spawn descriptor. */
  spawn(spawn: EncounterEnemySpawn, def: EnemyDef): void {
    const pos = adventureEnemySpawnPosition(spawn.slot);
    const spawnDef = spawn.maxHp === def.hp ? def : { ...def, hp: spawn.maxHp };
    let enemy!: EnemyInstance;
    enemy = spawnEnemy(
      this.scene,
      spawn.id,
      pos.x,
      pos.y,
      spawnDef,
      spawn.enemyId,
      () => this.pendingDeaths.push(enemy),
    );
    enemy.sprite.disableInteractive();
    enemy.damageable.onDamaged = (_amount, hit: DamageHit) => {
      flashSpriteTint(this.scene, enemy.sprite, hit.type);
    };
    this.enemyGroup.add(enemy.sprite);
    this.enemies.push(enemy);
  }

  /** Tap the Attack control: face the nearest living enemy and start a swing. */
  requestAttack(): void {
    let best = Number.POSITIVE_INFINITY;
    for (const enemy of this.enemies) {
      const dist = Phaser.Math.Distance.Between(
        this.player.sprite.x,
        this.player.sprite.y,
        enemy.sprite.x,
        enemy.sprite.y,
      );
      if (dist < best) {
        best = dist;
        this.player.faceToward(enemy.sprite.x, enemy.sprite.y);
      }
    }
    this.player.tryStartAttack("melee");
  }

  /** One frame of real movement, player swing resolution, enemy AI and shots. */
  tick(delta: number): void {
    const dir = this.stick.getDirection();
    const locked = this.player.attackPhaseNow !== "idle";
    this.player.setVelocityFromStick(
      dir.x,
      dir.y,
      worldUnit(playerTuning().moveSpeedWu, this.scene.registry),
      { lockMeleeAim: locked },
    );
    this.player.updateAttack(delta);
    this.player.damageEnemiesInArc(
      this.enemies,
      playerTuning().meleeDamage,
      worldUnit(playerTuning().meleeKnockbackWu, this.scene.registry),
    );
    this.flushDeaths();
    this.updateEnemies(delta);
    this.flushDeaths();
    this.updateProjectiles(delta);
    this.syncEnemyVisuals();
  }

  private updateEnemies(delta: number): void {
    const px = this.player.sprite.x;
    const py = this.player.sprite.y;
    const radius = worldUnit(playerBodyRadiusPx(), this.scene.registry);
    const target = {
      kind: "player" as const,
      x: px,
      y: py,
      radius,
      damageable: this.player.damageable,
    };
    for (const enemy of this.enemies) {
      this.steerEnemy(enemy);
      const hit = enemyCombatTick(enemy.behavior)({
        scene: this.scene,
        enemy,
        target,
        delta,
        playerX: px,
        playerY: py,
        playerRadius: radius,
        nextProjectileId: (prefix) => `${prefix}${this.projectileSerial++}`,
        addProjectile: (projectile) => this.enemyProjectiles.push(projectile),
      });
      if (hit.damage > 0) this.landEnemyHit(enemy, hit);
      decayEnemyKnockback(enemy, delta);
    }
  }

  private steerEnemy(enemy: EnemyInstance): void {
    const melee = enemy.combatTuning.melee;
    if (!melee) {
      setEnemyChaseVelocity(enemy, 0, 0);
      return;
    }
    const dx = this.player.sprite.x - enemy.sprite.x;
    const dy = this.player.sprite.y - enemy.sprite.y;
    const dist = Math.hypot(dx, dy);
    const trigger = worldUnit(melee.triggerRangeWu, this.scene.registry);
    if (dist <= trigger) {
      setEnemyChaseVelocity(enemy, 0, 0);
      return;
    }
    const speed = worldUnit(enemy.speedWu, this.scene.registry);
    setEnemyChaseVelocity(enemy, (dx / dist) * speed, (dy / dist) * speed);
  }

  private landEnemyHit(enemy: EnemyInstance, hit: EnemyPlayerHit): void {
    if (this.hooks.escortTargeted()) {
      this.hooks.onEscortHit(hit.damage);
      return;
    }
    applyDamage(
      this.player.damageable,
      enemyHit(
        hit.damage,
        enemy.damageType,
        "weapon",
        enemyHitDelivery(enemy),
        {
          attackerId: enemy.id,
          attackerCrit: hit,
          sourceEnemyId: enemy.id,
        },
      ),
    );
  }

  private updateProjectiles(delta: number): void {
    if (this.enemyProjectiles.length === 0) return;
    const reg = this.scene.registry;
    const body = {
      x: this.player.sprite.x,
      y: this.player.sprite.y,
      radius: worldUnit(playerBodyRadiusPx(), reg),
      damageable: this.player.damageable,
      sprite: this.player.sprite,
    };
    const knockback =
      worldUnit(playerTuning().rangedKnockbackWu, reg) *
      tuning("gameplay").combat.enemyProjectileKnockbackMul;
    const alive: EnemyProjectile[] = [];
    for (const projectile of this.enemyProjectiles) {
      if (updateEnemyProjectile(projectile, delta, [body], knockback)) {
        alive.push(projectile);
      }
    }
    this.enemyProjectiles = alive;
  }

  private flushDeaths(): void {
    if (this.pendingDeaths.length === 0) return;
    const deaths = this.pendingDeaths.splice(0);
    for (const enemy of deaths) {
      this.enemies.splice(this.enemies.indexOf(enemy), 1);
      this.enemyGroup.remove(enemy.sprite);
      stopEnemyMeleeFx(enemy.combat);
      this.scene.tweens.killTweensOf(enemy.nameplate.container);
      enemy.sprite.destroy();
      destroyEnemyNameplate(enemy.nameplate);
      this.hooks.onEnemyDefeated(enemy.id);
    }
  }

  private syncEnemyVisuals(): void {
    const side = worldDisplayPx(SPRITE_DISPLAY.enemy, this.scene.registry);
    for (const enemy of this.enemies) {
      updateEnemySpriteFacing(enemy);
      updateEnemyNameplate(
        enemy.nameplate,
        enemy.sprite.x,
        enemy.sprite.y,
        side,
        enemy.damageable,
      );
    }
  }

  destroy(): void {
    this.stick.destroy(this.scene);
    for (const enemy of this.enemies) {
      stopEnemyMeleeFx(enemy.combat);
      this.scene.tweens.killTweensOf(enemy.nameplate.container);
      enemy.sprite.destroy();
      destroyEnemyNameplate(enemy.nameplate);
    }
    this.enemies.length = 0;
    this.enemyProjectiles = [];
    destroyProjectilePool(this.scene);
    destroyMeleeFxPool(this.scene);
    destroyImpactDebrisFx(this.scene);
  }
}

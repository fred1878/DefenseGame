import Phaser from "phaser";
import { CombatHostBase } from "../../combat/combatHost";
import { runCombatTickOrder } from "../../combat/combatTickOrder";
import {
  enemyCombatTick,
  type EnemyPlayerHit,
} from "../../combat/enemyCombatModules";
import { flashSpriteTint } from "../../combat/fx/HitFlash";
import { destroyImpactDebrisFx } from "../../combat/fx/ImpactDebrisFx";
import { destroyMeleeFxPool } from "../../combat/fx/meleeFxPool";
import { stopEnemyMeleeFx } from "../../combat/fx/enemyMeleeFxSchedule";
import { EnemyIceRootFxController } from "../../combat/fx/EnemyIceRootFx";
import { EnemyIceStunFxController } from "../../combat/fx/EnemyIceStunFx";
import { EnemyBurnFxController } from "../../combat/fx/EnemyBurnFx";
import { EnemyBrittleFxController } from "../../combat/fx/EnemyBrittleFx";
import { EnemyCurseFxController } from "../../combat/fx/EnemyCurseFx";
import { playFrostNovaBurstFx } from "../../combat/fx/FrostNovaFx";
import { syncFrostArmorPlayerFx } from "../../combat/fx/frostArmorPlayerFx";
import { playLightningBoltImpactFx } from "../../combat/fx/SpellLightningBoltImpactFx";
import type { SpellBlizzardChannelFx } from "../../combat/fx/SpellBlizzardChannelFx";
import type { ConeOfFireIncinerateChannelFx } from "../../combat/fx/ConeOfFireIncinerateChannelFx";
import type { SpellHealChannelFx } from "../../combat/fx/SpellHealChannelFx";
import type { SpellCastWindupFx } from "../../combat/fx/SpellCastWindupFx";
import type { FrostArmorShellFx } from "../../combat/fx/FrostArmorShellFx";
import type { SpellGroundAoeTelegraph } from "../../combat/fx/SpellGroundAoeTelegraph";
import {
  applyDamage,
  enemyHit,
  playerSpellHit,
  type Damageable,
  type DamageHit,
} from "../../combat/rules/DamageSystem";
import {
  decayEnemyKnockback,
  setEnemyChaseVelocity,
} from "../../combat/rules/enemyKnockback";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import {
  playerStatusMoveSpeedMult,
  playerStatusWeaponDamageMult,
  setPlayerStatusMap,
  tickPlayerStatus,
} from "../../combat/rules/playerStatusRuntime";
import {
  shadowformActive,
  shadowformMoveSpeedMultiplier,
} from "../../combat/rules/shadowform";
import {
  lightningShieldAnswers,
  lightningShieldArmourBonus,
} from "../../combat/rules/lightningShield";
import type { SpellGroundZone } from "../../combat/rules/spellGroundZone";
import { frostArmorShellActive } from "../../combat/rules/frostArmor";
import {
  pullFrostArmorRunFields,
  setFrostArmorClock,
  setFrostArmorShatterHandler,
  syncFrostArmorFromRun,
} from "../../combat/rules/frostArmorRuntime";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import { applySpellBlastAt } from "../../combat/rules/SpellEffects";
import {
  spellById,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import type { DefenseObstacleRect } from "../../config/defense";
import { tuning } from "../../tuning/gameTuning";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { playerTuning } from "../../config/player";
import { SPRITE_DISPLAY } from "../../content/assets";
import type { EnemyDef } from "../../core/data/DataStore";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import type { SaveGame } from "../../core/save/saveTypes";
import { debugZeroSpellCooldown } from "../../debug/debugCombat";
import type { EnemyInstance } from "../../entities/Enemy";
import { spawnEnemy, updateEnemySpriteFacing } from "../../entities/Enemy";
import {
  enemyCollisionBodyRadius,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import {
  createSolidRectIndex,
  settleSolidBody,
  type CircleBody,
} from "../../entities/allyBodySeparation";
import { Player } from "../../entities/Player";
import {
  destroyProjectilePool,
  type EnemyProjectile,
  type EnemyProjectileBody,
  type PlayerProjectile,
} from "../../entities/Projectile";
import {
  gearNoteEnemyKilled,
  gearNotePlayerMotion,
  gearNoteWeaponHit,
  gearTick,
  setGearEnemyLookup,
  setGearPlayerLookup,
  setGearSpellArmourBonus,
} from "../../gear/gearRuntime";
import { VirtualStick } from "../../input/VirtualStick";
import { CastBar } from "../../ui/hud/CastBar";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import { SpellBar } from "../../ui/hud/SpellBar";
import { TargetIndicator } from "../../ui/hud/TargetIndicator";
import {
  destroyEnemyNameplate,
  updateEnemyNameplate,
} from "../../ui/hud/enemyNameplate";
import { DefenseContractAllies } from "../defense/DefenseContractAllies";
import { DefensePlayerCombat } from "../defense/DefensePlayerCombat";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "../defense/DefenseSpellDirector";
import { clearFrostArmorDefense } from "../defense/frostArmorDefense";
import { tickDefenseProjectiles } from "../defense/DefenseProjectileTick";
import { tickDefenseSpellWorld } from "../defense/DefenseSpellWorldTick";
import {
  defenseEnemyTarget,
  refreshDefenseEnemyTargets,
  type EnemyTarget,
} from "../defense/DefenseEnemyTargets";
import { DefenseTargeting } from "../defense/DefenseTargeting";
import type { DefenseTotem } from "../defense/DefenseSpellResolve";
import { applyPlayerDebuffsFromList } from "../defense/defensePlayerDebuffs";
import { syncShadowformRuntime } from "../defense/DefenseSceneLifecycle";
import {
  ADVENTURE_MAP_RECT,
  adventureEnemySpawnPosition,
  adventurePlayerStart,
} from "./adventureLayout";
import type { EncounterEnemySpawn } from "./adventureEncounterController";
import {
  steerAdventureEnemy,
  type SteeringBounds,
  type SteeringCircleBody,
} from "./adventureEnemySteering";

/** Stage bounds inset by one body radius, shared by steering and settling. */
function adventureBounds(radius: number): SteeringBounds {
  return {
    minX: ADVENTURE_MAP_RECT.x + radius,
    maxX: ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w - radius,
    minY: ADVENTURE_MAP_RECT.y + radius,
    maxY: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h - radius,
  };
}

/** Scene callbacks for real combat outcomes. */
export type AdventureCombatHooks = {
  onEnemyDefeated: (spawnId: string) => void;
  onPlayerDied: () => void;
  escortTargeted: () => boolean;
  onEscortHit: (damage: number) => void;
  /** False once the encounter has ended (no more casts, potions or attacks). */
  canAct: () => boolean;
};

/** What one Adventure enemy walks toward and swings at this frame. */
type AdventureEnemyTarget = {
  /** Contract ally instance id, or null when the hero is the target. */
  allyId: string | null;
  kind: "player";
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
};

/** Delivery a direct enemy kit hit uses: melee kits swing, ranged kits cast. */
export function enemyHitDelivery(
  enemy: Pick<EnemyInstance, "combatTuning">,
): "melee" | "projectile" {
  return enemy.combatTuning.melee ? "melee" : "projectile";
}

const FROST_ARMOR_SPELL_ID = "frost_armor";

/**
 * Real Player and Enemy entities for one adventure encounter: arcade movement,
 * Player melee swings, Enemy chase/attack ticks, enemy projectiles and real
 * damage through `DamageSystem`. It also hosts the shared Defense combat
 * systems (spells, consumables, statuses and gear active abilities).
 */
export class AdventureCombatStage
  extends CombatHostBase
  implements DefenseSpellDirectorHost
{
  // scene inherited from CombatHostBase
  readonly save: SaveGame;
  readonly player: Player;
  private readonly hooks: AdventureCombatHooks;
  private readonly enemyGroup: Phaser.Physics.Arcade.Group;
  private readonly stick: VirtualStick;
  readonly enemies: EnemyInstance[] = [];
  private readonly pendingDeaths: EnemyInstance[] = [];
  readonly projectiles: PlayerProjectile[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  private projectileSerial = 0;
  autoAttackEnabled = true;
  playerInvulnMs = 0;

  // Shared Defense spell systems.
  readonly spellCaster: SpellCastController;
  readonly spellInputQueue = new SpellInputQueue();
  readonly enemySpellStatus = new EnemySpellStatusMap();
  readonly playerStatus = new PlayerStatusMap();
  readonly targeting: DefenseTargeting;
  readonly targetIndicator: TargetIndicator;
  readonly spellBar: SpellBar;
  readonly castBar: CastBar;
  readonly groundReticle: GroundTargetReticle;
  readonly obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  readonly obstacleBlockers: DefenseObstacleRect[] = [];
  readonly contractAllies: DefenseContractAllies;
  readonly uiBlockers: Phaser.GameObjects.GameObject[] = [];
  spellChannelArea: { x: number; y: number } | null = null;
  spellGroundZones: SpellGroundZone[] = [];
  private pendingGroundCastId: string | null = null;
  groundAim: { x: number; y: number } | null = null;
  groundAoeTelegraph: SpellGroundAoeTelegraph | null = null;
  lingerAoeTelegraph: SpellGroundAoeTelegraph | null = null;
  blizzardChannelFx: SpellBlizzardChannelFx | null = null;
  healChannelFx: SpellHealChannelFx | null = null;
  coneOfFireIncinerateFx: ConeOfFireIncinerateChannelFx | null = null;
  castWindupFx: SpellCastWindupFx | null = null;
  readonly enemyIceRootFx: EnemyIceRootFxController;
  readonly enemyIceStunFx: EnemyIceStunFxController;
  readonly enemyBurnFx: EnemyBurnFxController;
  readonly enemyBrittleFx: EnemyBrittleFxController;
  readonly enemyCurseFx: EnemyCurseFxController;
  channelAreaStarted = false;
  shadowformEndsAt = 0;
  shadowformStartedAt = 0;
  lightningShieldEndsAt = 0;
  lightningShieldCharges = 0;
  lightningShieldArmour = 0;
  lightningShieldStunMs = 0;
  lightningShieldShockDamage = 0;
  frostArmorEndsAt = 0;
  frostArmorStartedAt = 0;
  frostArmorChargesLeft = 0;
  frostArmorAbsorbPerCharge = 0;
  frostArmorShellFx: FrostArmorShellFx | null = null;
  readonly iceWallExpires: Array<{
    sprite: Phaser.Physics.Arcade.Image;
    expiresAt: number;
  }> = [];
  readonly totems: DefenseTotem[] = [];
  private readonly enemyTargetCache: EnemyTarget[] = [];
  private readonly enemyTargetPool: EnemyTarget[] = [];
  private readonly enemySafeSpots = new WeakMap<
    EnemyInstance,
    { x: number; y: number }
  >();
  private readonly spellDirector: DefenseSpellDirector;
  private readonly combat: DefensePlayerCombat;
  private readonly gearEnemyLookup = (id: string) =>
    this.enemies.find((enemy) => enemy.id === id)?.damageable;
  private readonly onFrostArmorShatter = (): void => this.shatterFrostArmor();
  private readonly nextPlayerProjectileId = (): string =>
    `p_${this.projectileSerial++}`;

  constructor(
    scene: Phaser.Scene,
    playerHp: number,
    hooks: AdventureCombatHooks,
    save: SaveGame,
  ) {
    super(scene, {
      minX: ADVENTURE_MAP_RECT.x,
      maxX: ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w,
      minY: ADVENTURE_MAP_RECT.y,
      maxY: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h,
    });
    this.save = save;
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
    this.contractAllies = new DefenseContractAllies({
      scene,
      wu: this.wu,
      player: () => ({
        x: this.player.sprite.x,
        y: this.player.sprite.y,
      }),
      enemies: () => this.enemies,
      bounds: () => ({
        x: ADVENTURE_MAP_RECT.x,
        y: ADVENTURE_MAP_RECT.y,
        width: ADVENTURE_MAP_RECT.w,
        height: ADVENTURE_MAP_RECT.h,
      }),
    });
    this.obstacleGroup = scene.physics.add.staticGroup();
    scene.physics.add.collider(this.player.sprite, this.enemyGroup);
    scene.physics.add.collider(this.enemyGroup, this.enemyGroup);
    scene.physics.add.collider(this.player.sprite, this.obstacleGroup);
    scene.physics.add.collider(this.enemyGroup, this.obstacleGroup);
    this.stick = new VirtualStick(scene);

    this.targetIndicator = new TargetIndicator(scene);
    this.targeting = new DefenseTargeting({
      scene,
      registry: scene.registry,
      scale: scene.scale,
      input: scene.input,
      player: this.player,
      getEnemies: () => this.enemies,
      targetIndicator: this.targetIndicator,
      uiBlockers: this.uiBlockers,
      safe: { top: 0, right: 0, bottom: 0, left: 0 },
      wu: this.wu,
    });
    this.castBar = new CastBar(scene);
    this.groundReticle = new GroundTargetReticle(scene);
    this.spellCaster = new SpellCastController({
      zeroSpellCooldown: () => debugZeroSpellCooldown(scene.registry),
    });
    this.spellBar = new SpellBar(
      scene,
      save.spellBar.slots,
      save.spellBar.autoCastSpellIds,
      this.spellCaster,
      {
        onCastRequest: (spellId) => this.requestSpellCast(spellId),
        onAutoCastToggle: (slot) =>
          this.spellDirector.onSpellAutoCastToggle(slot),
        onGroundCastArm: (spellId) => this.armGroundCast(spellId),
        onGroundCastCancel: () => this.cancelPendingGroundCast(),
      },
    );
    this.enemyIceRootFx = new EnemyIceRootFxController(scene);
    this.enemyIceStunFx = new EnemyIceStunFxController(scene);
    this.enemyBurnFx = new EnemyBurnFxController(scene);
    this.enemyBrittleFx = new EnemyBrittleFxController();
    this.enemyCurseFx = new EnemyCurseFxController(scene);

    setPlayerStatusMap(this.playerStatus);
    setGearEnemyLookup(this.gearEnemyLookup);
    setGearPlayerLookup(() => this.player.damageable);
    setFrostArmorShatterHandler(this.onFrostArmorShatter);
    syncFrostArmorFromRun({
      endsAt: 0,
      chargesLeft: 0,
      absorbPerCharge: 0,
    });

    const stage = this;
    this.combat = new DefensePlayerCombat({
      scene,
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      targeting: this.targeting,
      spellCaster: this.spellCaster,
      spellInputQueue: this.spellInputQueue,
      get autoAttackEnabled() {
        return stage.autoAttackEnabled;
      },
      wu: this.wu,
      nextPlayerProjectileId: this.nextPlayerProjectileId,
      registerWorldDraw: () => {},
    });
    this.spellDirector = new DefenseSpellDirector(this);
  }

  // --- DefenseSpellDirectorHost surface -------------------------------------

  get pendingGroundCast(): string | null {
    return this.pendingGroundCastId;
  }

  set pendingGroundCast(value: string | null) {
    this.pendingGroundCastId = value;
    this.spellBar?.setAimedSpell(value ? (value as SpellId) : null);
  }

  readonly enemyTargets = (): EnemyTarget[] => {
    refreshDefenseEnemyTargets(
      this.enemies,
      this.wu,
      this.enemyTargetCache,
      this.enemyTargetPool,
    );
    return this.enemyTargetCache;
  };

  readonly resolveStrikeMode = (auto: boolean): "melee" | "ranged" =>
    this.combat.resolveStrikeMode(auto);

  readonly flashNova = (
    x: number,
    y: number,
    radius: number,
    def?: {
      blastTextureKey?: string | undefined;
      durationMs?: number;
      startAlpha?: number;
      scaleEnd?: number;
    },
  ): void => {
    this.combat.flashNova(x, y, radius, def);
  };

  readonly nextProjectileId = (): string => String(this.projectileSerial++);

  readonly filterDeadEnemies = (): void => {
    this.flushDeaths();
  };

  // DefenseProjectileTickHost surface.
  get registry(): Phaser.Data.DataManager {
    return this.scene.registry;
  }

  readonly spellDamageMult = (def?: SpellDefinition): number =>
    this.spellDirector.spellDamageMult(def);

  readonly findEnemy = (id: string): EnemyTarget | undefined => {
    const enemy = this.enemies.find((e) => e.id === id);
    return enemy?.damageable.alive
      ? defenseEnemyTarget(enemy, this.wu)
      : undefined;
  };

  readonly findEnemyInstance = (id: string): EnemyInstance | undefined =>
    this.enemies.find((e) => e.id === id);

  readonly onWeaponHit = (_enemyId: string, _damage: number): void => {
    gearNoteWeaponHit(this.scene.time.now, "ranged");
  };

  readonly onPlayerProjectileDebuffs = (
    debuffs: Parameters<typeof applyPlayerDebuffsFromList>[1],
  ): void => {
    applyPlayerDebuffsFromList(this.playerStatus, debuffs, this.spellCaster);
  };

  /** Contract allies are valid bodies for enemy shots. */
  readonly allyBodies = (): EnemyProjectileBody[] =>
    this.contractAllies.targetableAllies().map((ally) => ({
      x: ally.sprite.x,
      y: ally.sprite.y,
      radius: this.wu(ally.spec.bodyRadiusWu),
      damageable: ally.damageable,
      sprite: ally.sprite,
    }));

  /** Spawn the save's active contracts beside the hero for this encounter. */
  spawnContractAllies(
    alliesCfg: AlliesConfig,
    enemyDefs: Readonly<Record<string, EnemyDef>>,
  ): void {
    this.contractAllies.spawnNight(
      this.save.allies ?? [],
      alliesCfg,
      enemyDefs,
    );
  }

  // --- Stage surface --------------------------------------------------------

  addUiBlocker(go: Phaser.GameObjects.GameObject): void {
    this.uiBlockers.push(go);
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
    if (!this.hooks.canAct()) return;
    this.cancelPendingGroundCast();
    if (this.spellCaster.isChanneling()) {
      this.spellInputQueue.enqueueManualAttack();
      return;
    }
    let best = Number.POSITIVE_INFINITY;
    for (const enemy of this.enemies) {
      if (!enemy.damageable.alive) continue;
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
    this.player.tryStartAttack(
      this.resolveStrikeMode(this.player.mode === "auto"),
    );
  }

  private requestSpellCast(spellId: string): void {
    if (!this.hooks.canAct()) return;
    this.cancelPendingGroundCast();
    const dir = this.stick.getDirection();
    this.spellDirector.onSpellCastRequest(spellId, dir.x, dir.y);
  }

  private armGroundCast(spellId: string): void {
    if (!this.hooks.canAct()) return;
    this.spellDirector.armGroundCast(spellId);
  }

  private cancelPendingGroundCast(): void {
    if (!this.pendingGroundCast) return;
    this.pendingGroundCast = null;
    this.groundAim = null;
    this.groundReticle.hide();
  }

  /** Frame step: statuses, movement, attack, spells, enemies and shots. */
  tick(delta: number): void {
    const now = this.scene.time.now;
    const dir = this.stick.getDirection();
    runCombatTickOrder({
      status: () => {
        tickPlayerStatus(delta);
        this.spellCaster.tickCooldowns(delta);
        gearTick(now);
        this.syncFrostArmorClock(now);
        syncShadowformRuntime(this.player, this.shadowformEndsAt, now);
        setGearSpellArmourBonus(
          lightningShieldArmourBonus(
            this.lightningShieldEndsAt,
            this.lightningShieldArmour,
            now,
          ),
        );
        this.targeting.syncFocusTarget();
        gearNotePlayerMotion(now, Math.hypot(dir.x, dir.y) > 0.01);
      },
      move: () => {
        const shadowUp = shadowformActive(this.shadowformEndsAt, now);
        if (this.spellCaster.isChanneling()) {
          this.player.showSpellCast(
            this.spellCaster.getCastPhase(),
            this.spellCaster.getCastPhaseMs(),
          );
          this.spellDirector.updateChanneling(delta, dir, () =>
            this.combat.shouldLockMeleeAimFacing(),
          );
        } else {
          this.player.showSpellCast(null);
          const lockMeleeAim = this.combat.shouldLockMeleeAimFacing();
          const speed =
            worldUnit(playerTuning().moveSpeedWu, this.scene.registry) *
            shadowformMoveSpeedMultiplier(
              shadowUp,
              tuning("shadowform"),
              playerStatusMoveSpeedMult(),
            );
          this.player.setVelocityFromStick(dir.x, dir.y, speed, {
            lockMeleeAim,
          });
          if (lockMeleeAim) {
            const target = this.targeting.facingTarget("melee", false);
            if (target) this.player.faceToward(target.x, target.y);
          }
          this.castBar.setVisible(false);
        }
      },
      attack: () => {
        this.player.updateAttack(delta);
        this.combat.syncMeleeSwipeFx();
        if (this.player.consumeRangedShot()) {
          this.combat.fireProjectile(
            playerTuning().rangedDamage * playerStatusWeaponDamageMult(),
          );
        }
        this.player.damageEnemiesInArc(
          this.enemies,
          playerTuning().meleeDamage * playerStatusWeaponDamageMult(),
          worldUnit(playerTuning().meleeKnockbackWu, this.scene.registry),
          () => gearNoteWeaponHit(now, "melee"),
        );
        this.flushDeaths();
      },
      spell: () => {
        if (!this.spellCaster.isChanneling()) {
          this.spellDirector.tryFlushQueuedSpellCast(dir.x, dir.y);
          this.spellDirector.tryAutoCastSpells(dir.x, dir.y);
        }
        this.flushDeaths();
        tickDefenseSpellWorld(this, this.spellDirector, delta);
        this.flushDeaths();
      },
      enemy: () => {
        this.contractAllies.tick(delta);
        this.updateEnemies(delta);
        this.flushDeaths();
      },
      projectile: () => {
        const proj = tickDefenseProjectiles(this, delta);
        this.projectiles.splice(
          0,
          this.projectiles.length,
          ...proj.projectiles,
        );
        this.enemyProjectiles.splice(
          0,
          this.enemyProjectiles.length,
          ...proj.enemyProjectiles,
        );
        this.playerInvulnMs = Math.max(0, proj.playerInvulnMs - delta);
        this.flushDeaths();
        this.syncEnemyVisuals();
      },
    });
  }

  private updateEnemies(delta: number): void {
    const registry = this.scene.registry;
    const playerRadius = worldUnit(playerBodyRadiusPx(), registry);
    for (const enemy of this.enemies) {
      if (!enemy.damageable.alive) continue;
      if (this.enemySpellStatus.isStunned(enemy.id)) {
        setEnemyChaseVelocity(enemy, 0, 0);
        decayEnemyKnockback(enemy, delta);
        continue;
      }
      const target = this.pickEnemyTarget(enemy);
      this.steerEnemy(enemy, target);
      const hit = enemyCombatTick(enemy.behavior)({
        scene: this.scene,
        enemy,
        target,
        delta,
        playerX: target.x,
        playerY: target.y,
        playerRadius: target.radius,
        nextProjectileId: (prefix) => `${prefix}${this.projectileSerial++}`,
        addProjectile: (projectile) => this.enemyProjectiles.push(projectile),
        maskWorldObject: this.maskWorldObject,
      });
      if (hit.damage > 0) this.landEnemyHit(enemy, hit, target.allyId);
      decayEnemyKnockback(enemy, delta);
    }
    this.settleEnemies(playerRadius);
  }

  /** Nearest living body: the hero or a contract ally. */
  private pickEnemyTarget(enemy: EnemyInstance): AdventureEnemyTarget {
    const registry = this.scene.registry;
    let best: AdventureEnemyTarget = {
      allyId: null,
      kind: "player",
      x: this.player.sprite.x,
      y: this.player.sprite.y,
      radius: worldUnit(playerBodyRadiusPx(), registry),
      damageable: this.player.damageable,
    };
    let bestD = Math.hypot(best.x - enemy.sprite.x, best.y - enemy.sprite.y);
    for (const ally of this.contractAllies.targetableAllies()) {
      const d = Math.hypot(
        ally.sprite.x - enemy.sprite.x,
        ally.sprite.y - enemy.sprite.y,
      );
      if (d < bestD) {
        bestD = d;
        best = {
          allyId: ally.id,
          kind: "player",
          x: ally.sprite.x,
          y: ally.sprite.y,
          radius: worldUnit(ally.spec.bodyRadiusWu, registry),
          damageable: ally.damageable,
        };
      }
    }
    return best;
  }

  private steerEnemy(enemy: EnemyInstance, target: AdventureEnemyTarget): void {
    const registry = this.scene.registry;
    const melee = enemy.combatTuning.melee;
    if (!melee || this.enemySpellStatus.isRooted(enemy.id)) {
      setEnemyChaseVelocity(enemy, 0, 0);
      return;
    }
    const dist = Math.hypot(
      target.x - enemy.sprite.x,
      target.y - enemy.sprite.y,
    );
    const trigger = worldUnit(melee.triggerRangeWu, registry);
    if (dist <= trigger) {
      setEnemyChaseVelocity(enemy, 0, 0);
      return;
    }
    const radius = worldUnit(enemyCollisionBodyRadius(enemy.defId), registry);
    const peers: SteeringCircleBody[] = [];
    for (const other of this.enemies) {
      if (other === enemy || !other.damageable.alive) continue;
      peers.push({
        x: other.sprite.x,
        y: other.sprite.y,
        radius: worldUnit(enemyCollisionBodyRadius(other.defId), registry),
      });
    }
    for (const ally of this.contractAllies
      .targetableAllies()
      .filter((a) => a.id !== target.allyId)) {
      peers.push({
        x: ally.sprite.x,
        y: ally.sprite.y,
        radius: worldUnit(ally.spec.bodyRadiusWu, registry),
      });
    }
    const speed = worldUnit(enemy.speedWu, registry) * enemy.statusSpeedMul;
    const steer = steerAdventureEnemy({
      from: { x: enemy.sprite.x, y: enemy.sprite.y },
      to: target,
      radius,
      speed,
      bounds: adventureBounds(radius),
      obstacles: this.obstacleBlockers,
      peers,
    });
    setEnemyChaseVelocity(enemy, steer.vx, steer.vy);
  }

  /** Push bodies out of props and apart from the hero and each other. */
  private settleEnemies(playerRadius: number): void {
    const registry = this.scene.registry;
    const living = this.enemies.filter((enemy) => enemy.damageable.alive);
    const bodies = living.map((enemy) => ({
      enemy,
      radius: worldUnit(enemyCollisionBodyRadius(enemy.defId), registry),
    }));
    const allyBodies = this.contractAllies.targetableAllies().map((ally) => ({
      x: ally.sprite.x,
      y: ally.sprite.y,
      radius: worldUnit(ally.spec.bodyRadiusWu, registry),
    }));
    const rectIndex = createSolidRectIndex(this.obstacleBlockers);
    for (const entry of bodies) {
      const enemy = entry.enemy;
      const body = {
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        radius: entry.radius,
      };
      const blockers: CircleBody[] = [
        {
          x: this.player.sprite.x,
          y: this.player.sprite.y,
          radius: playerRadius,
        },
        ...allyBodies,
        ...bodies
          .filter((other) => other !== entry)
          .map((other) => ({
            x: other.enemy.sprite.x,
            y: other.enemy.sprite.y,
            radius: other.radius,
          })),
      ];
      let safe = this.enemySafeSpots.get(enemy);
      if (!safe) {
        safe = { x: body.x, y: body.y };
        this.enemySafeSpots.set(enemy, safe);
      }
      settleSolidBody(
        body,
        {
          bounds: adventureBounds(entry.radius),
          obstacles: this.obstacleBlockers,
          rectIndex,
          blockers,
        },
        safe,
      );
      if (body.x !== enemy.sprite.x || body.y !== enemy.sprite.y) {
        enemy.sprite.setPosition(body.x, body.y);
      }
    }
  }

  private landEnemyHit(
    enemy: EnemyInstance,
    hit: EnemyPlayerHit,
    allyId?: string | null,
  ): void {
    if (this.hooks.escortTargeted()) {
      this.hooks.onEscortHit(hit.damage);
      return;
    }
    if (allyId) {
      this.contractAllies.hurtAllyById(allyId, hit.damage, enemy.damageType);
      return;
    }
    if (this.scene.registry.get("e2eGodMode")) return;
    const now = this.scene.time.now;
    if (
      enemyHitDelivery(enemy) === "melee" &&
      lightningShieldAnswers(
        this.lightningShieldEndsAt,
        this.lightningShieldCharges,
        now,
      )
    ) {
      this.lightningShieldCharges -= 1;
      if (this.lightningShieldStunMs > 0) {
        this.enemySpellStatus.applyStun(enemy.id, this.lightningShieldStunMs);
      }
      if (this.lightningShieldShockDamage > 0) {
        applyDamage(
          enemy.damageable,
          playerSpellHit(
            this.lightningShieldShockDamage,
            "lightning",
            "instant",
            { sourceId: "lightning_shield" },
          ),
        );
      }
      playLightningBoltImpactFx(
        this.scene,
        enemy.sprite.x,
        enemy.sprite.y,
        0,
        this.registerWorldDraw,
      );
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
    applyPlayerDebuffsFromList(
      this.playerStatus,
      hit.onHitPlayerDebuffs,
      this.spellCaster,
    );
  }

  private syncFrostArmorClock(now: number): void {
    setFrostArmorClock(now);
    pullFrostArmorRunFields(this);
    if (
      this.frostArmorEndsAt > 0 &&
      now >= this.frostArmorEndsAt &&
      this.frostArmorChargesLeft > 0
    ) {
      this.frostArmorEndsAt = 0;
      this.frostArmorChargesLeft = 0;
      this.frostArmorAbsorbPerCharge = 0;
      syncFrostArmorFromRun({
        endsAt: 0,
        chargesLeft: 0,
        absorbPerCharge: 0,
      });
    }
    const shellUp = frostArmorShellActive(
      this.frostArmorEndsAt,
      this.frostArmorChargesLeft,
      now,
    );
    if (shellUp) {
      const px = this.player.sprite.x;
      const py = this.player.sprite.y;
      this.frostArmorShellFx?.follow(px, py);
      syncFrostArmorPlayerFx(this.player, true, now);
    } else {
      this.frostArmorShellFx?.stop();
      this.frostArmorShellFx = null;
      syncFrostArmorPlayerFx(this.player, false, now);
    }
  }

  private shatterFrostArmor(): void {
    const def = spellById(FROST_ARMOR_SPELL_ID);
    if (!def) return;
    this.frostArmorShellFx?.stop();
    this.frostArmorShellFx = null;
    syncFrostArmorPlayerFx(this.player, false, 0);
    this.frostArmorEndsAt = 0;
    this.frostArmorChargesLeft = 0;
    this.frostArmorAbsorbPerCharge = 0;
    const px = this.player.sprite.x;
    const py = this.player.sprite.y;
    applySpellBlastAt(
      this.scene,
      px,
      py,
      def,
      this.enemyTargets(),
      1,
      this.enemySpellStatus,
    );
    const blastRadiusPx = this.wu(spellBlastRadiusWu(def));
    playFrostNovaBurstFx(
      this.scene,
      px,
      py,
      blastRadiusPx,
      this.maskWorldObject,
    );
    this.flushDeaths();
  }

  private flushDeaths(): void {
    if (this.pendingDeaths.length === 0) return;
    const deaths = this.pendingDeaths.splice(0);
    const now = this.scene.time.now;
    for (const enemy of deaths) {
      const index = this.enemies.indexOf(enemy);
      if (index < 0) continue;
      this.enemies.splice(index, 1);
      this.enemyGroup.remove(enemy.sprite);
      stopEnemyMeleeFx(enemy.combat);
      this.scene.tweens.killTweensOf(enemy.nameplate.container);
      gearNoteEnemyKilled(now, {
        id: enemy.id,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        maxHp: enemy.damageable.maxHp,
      });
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
    this.spellDirector?.clearSpellChannelState();
    this.spellDirector?.clearGroundCastTelegraphs();
    this.spellDirector?.clearLingerAoeTelegraph();
    this.spellGroundZones = [];
    for (const wall of this.iceWallExpires) {
      this.scene.tweens.killTweensOf(wall.sprite);
      wall.sprite.destroy();
    }
    this.iceWallExpires.length = 0;
    for (const totem of this.totems) {
      this.scene.tweens.killTweensOf(totem.sprite);
      totem.sprite.destroy();
    }
    this.totems.length = 0;
    this.contractAllies.clear();
    this.obstacleGroup.destroy(true, true);
    this.targetIndicator.destroy();
    this.groundReticle.destroy();
    this.castBar.destroy();
    this.spellBar.destroy();
    this.stick.destroy(this.scene);
    for (const enemy of this.enemies) {
      stopEnemyMeleeFx(enemy.combat);
      this.scene.tweens.killTweensOf(enemy.nameplate.container);
      enemy.sprite.destroy();
      destroyEnemyNameplate(enemy.nameplate);
    }
    this.enemies.length = 0;
    this.pendingDeaths.length = 0;
    this.enemyProjectiles = [];
    this.projectiles.length = 0;
    destroyProjectilePool(this.scene);
    destroyMeleeFxPool(this.scene);
    destroyImpactDebrisFx(this.scene);
    clearFrostArmorDefense();
    syncShadowformRuntime(undefined, 0, 0);
    setPlayerStatusMap(null);
    setGearSpellArmourBonus(0);
    setGearEnemyLookup(null);
    setGearPlayerLookup(null);
  }
}

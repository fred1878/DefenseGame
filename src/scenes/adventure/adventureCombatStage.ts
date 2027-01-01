import Phaser from "phaser";
import { adventureAllySpawnSpots } from "./adventureAllySpawn";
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
import {
  setAdventureActorScale,
  worldDisplayPx,
  worldUnit,
} from "../../config/worldScale";
import { playerTuning } from "../../config/player";
import { SPRITE_DISPLAY } from "../../content/assets";
import type { EnemyDef } from "../../core/data/DataStore";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import type { SaveGame } from "../../core/save/saveTypes";
import { normalizeAllySquadOrder } from "../../core/save/allySquadOrder";
import { debugZeroSpellCooldown } from "../../debug/debugCombat";
import type { EnemyInstance } from "../../entities/Enemy";
import { spawnEnemy, updateEnemySpriteFacing } from "../../entities/Enemy";
import {
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  maxNavObstacleClearancePx,
  playerBodyRadiusPx,
  playerPathClearancePx,
} from "../../entities/entityPhysics";
import {
  createSolidRectIndex,
  settleSolidBody,
  type CircleBody,
  type SolidRectIndex,
} from "../../entities/allyBodySeparation";
import type { ContractAllyInstance } from "../../entities/ContractAlly";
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
import { enemyStatusHpBarColors } from "../../ui/hud/enemyStatusHpBar";
import { DefenseAllyNameplates } from "../defense/DefenseAllyNameplates";
import { DefenseContractAllies } from "../defense/DefenseContractAllies";
import {
  BONE_WALL_RADIUS_WU,
  DefenseBoneWalls,
} from "../defense/DefenseBoneWalls";
import { talentCombatAbilities } from "../../talents/talentCombat";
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
  solidBlocks,
  type EnemyTarget,
} from "../defense/DefenseEnemyTargets";
import { DefenseTargeting } from "../defense/DefenseTargeting";
import { CurrentTargetRing } from "../defense/CurrentTargetRing";
import type { DefenseTotem } from "../defense/DefenseSpellResolve";
import { applyPlayerDebuffsFromList } from "../defense/defensePlayerDebuffs";
import { syncShadowformRuntime } from "../defense/DefenseSceneLifecycle";
import {
  buildNavGrid,
  type NavGrid,
  type NavPeerAgent,
} from "../../pathfinding/grid";
import {
  NavPeerRowBuffer,
  navPathTarget,
  type NavBounds,
} from "../../pathfinding/navigation";
import {
  ADVENTURE_MAP_RECT,
  ADVENTURE_NAV_CELL_PX,
  adventureMapLayout,
  type AdventureMapLayout,
} from "./adventureLayout";
import type { EncounterEnemySpawn } from "./adventureEncounterController";

/** Stage bounds inset by one body radius, shared by steering and settling. */
function adventureBounds(
  radius: number,
  world: { x: number; y: number; w: number; h: number } = ADVENTURE_MAP_RECT,
): NavBounds {
  return {
    minX: world.x + radius,
    maxX: world.x + world.w - radius,
    minY: world.y + radius,
    maxY: world.y + world.h - radius,
  };
}

type EnemySettleEntry = { enemy: EnemyInstance; body: CircleBody };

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
  private readonly currentTargetRing: CurrentTargetRing;
  readonly spellBar: SpellBar;
  readonly castBar: CastBar;
  readonly groundReticle: GroundTargetReticle;
  readonly obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  readonly obstacleBlockers: DefenseObstacleRect[];
  readonly navGrid: NavGrid;
  /** Nav grid (map rocks) for player sight and blast cover. */
  readonly sightGrid = (): NavGrid => this.navGrid;
  private readonly layout: AdventureMapLayout;
  private readonly navRectIndex: SolidRectIndex | undefined;
  readonly contractAllies: DefenseContractAllies;
  readonly boneWalls: DefenseBoneWalls;
  private readonly allyNameplates = new DefenseAllyNameplates();
  private readonly enemyTargetCommit = new Map<EnemyInstance, string | null>();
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
  private readonly livingEnemies: EnemyInstance[] = [];
  private readonly livingAllies: ContractAllyInstance[] = [];
  private readonly peerRows = new NavPeerRowBuffer();
  private readonly enemyPeers: NavPeerAgent[] = [];
  private readonly enemySettleEntries: EnemySettleEntry[] = [];
  private readonly enemySettleBlockers: CircleBody[] = [];
  private readonly allySettleBodies: CircleBody[] = [];
  private readonly heroSettleBody: CircleBody = { x: 0, y: 0, radius: 0 };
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
    map?: AdventureMapDef,
    playerHpMax?: number,
  ) {
    const layout = adventureMapLayout(map);
    const world = layout.world;
    // One central factor: every world length and sprite size read through
    // worldUnit/worldDisplayPx (speeds, ranges, radii, bodies, FX) shrinks by
    // the map's actorScale while this stage is live. Terrain is drawn in fixed
    // tile pixels, so only actors and combat change.
    setAdventureActorScale(scene.registry, map?.actorScale ?? 1);
    super(scene, {
      minX: world.x,
      maxX: world.x + world.w,
      minY: world.y,
      maxY: world.y + world.h,
    });
    this.layout = layout;
    this.obstacleBlockers = this.layout.props;
    this.save = save;
    this.hooks = hooks;
    this.navGrid = buildNavGrid(
      this.obstacleBlockers,
      ADVENTURE_NAV_CELL_PX,
      worldUnit(maxNavObstacleClearancePx(), scene.registry),
      scene.registry,
      undefined,
      {
        minX: world.x,
        minY: world.y,
        maxX: world.x + world.w,
        maxY: world.y + world.h,
      },
    );
    this.navRectIndex = createSolidRectIndex(this.obstacleBlockers);
    scene.physics.world.setBounds(world.x, world.y, world.w, world.h);
    const start = this.layout.playerStart;
    // `playerHp` is the hero's current HP. On a linked-map transition it can be
    // below the maximum, so the maximum is passed separately; without it the
    // hero starts at full HP and `playerHp` is the maximum.
    const maxHp = Math.max(1, playerHpMax ?? playerHp);
    this.player = new Player(scene, start.x, start.y, maxHp);
    this.player.damageable.hp = Math.min(maxHp, Math.max(0, playerHp));
    // Starts movable so props push the hero out; the player/enemy collider
    // marks it immovable during enemy separation (see below).
    const playerBody = this.player.sprite.body as Phaser.Physics.Arcade.Body;
    playerBody.immovable = false;
    this.player.damageable.onDamaged = (_amount, hit: DamageHit) => {
      flashSpriteTint(scene, this.player.sprite, hit.type);
    };
    this.player.damageable.onDeath = () => this.hooks.onPlayerDied();
    this.enemyGroup = scene.physics.add.group();
    this.boneWalls = new DefenseBoneWalls({
      scene,
      wu: this.wu,
      enemies: () => this.enemies,
      applySlow: (id, pct, ms) => this.enemySpellStatus.applySlow(id, pct, ms),
      applyCurse: (id, pct, ms) =>
        this.enemySpellStatus.applyCurse(id, pct, ms),
    });
    this.contractAllies = new DefenseContractAllies({
      scene,
      onAllyDeathAt: (x, y) => {
        const wall = talentCombatAbilities().boneWall;
        if (wall) this.boneWalls.raise(x, y, wall);
      },
      wu: this.wu,
      player: () => ({
        x: this.player.sprite.x,
        y: this.player.sprite.y,
        damageable: this.player.damageable,
      }),
      enemies: () => this.enemies,
      navGrid: () => this.navGrid,
      obstacles: () => this.obstacleBlockers,
      bounds: () => ({
        x: world.x,
        y: world.y,
        width: world.w,
        height: world.h,
      }),
      applySlow: (id, pct, ms) =>
        this.enemySpellStatus.applySlow(id, pct, ms, { raw: true }),
      squadOrder: () => normalizeAllySquadOrder(this.save.allySquadOrder),
    });
    this.obstacleGroup = scene.physics.add.staticGroup();
    for (const prop of this.obstacleBlockers) {
      const zone = scene.add
        .rectangle(prop.x, prop.y, prop.w, prop.h, 0, 0)
        .setVisible(false);
      scene.physics.add.existing(zone, true);
      this.obstacleGroup.add(zone);
    }
    // The crowd may press on the hero but must never shove it: run enemy
    // separation with the player body marked immovable so only the enemy moves
    // out. The move step clears the flag every frame before prop collision.
    scene.physics.add.collider(
      this.player.sprite,
      this.enemyGroup,
      undefined,
      () => {
        playerBody.immovable = true;
        return true;
      },
    );
    scene.physics.add.collider(this.enemyGroup, this.enemyGroup);
    // Props are static (immovable), so the hero must be movable to be pushed
    // out even when an enemy touched it earlier in the same physics step.
    scene.physics.add.collider(
      this.player.sprite,
      this.obstacleGroup,
      undefined,
      () => {
        playerBody.immovable = false;
        return true;
      },
    );
    scene.physics.add.collider(this.enemyGroup, this.obstacleGroup);
    this.stick = new VirtualStick(scene);

    this.targetIndicator = new TargetIndicator(scene);
    this.targeting = new DefenseTargeting({
      scene,
      registry: scene.registry,
      scale: scene.scale,
      input: scene.input,
      player: this.player,
      navGrid: this.sightGrid,
      getEnemies: () => this.enemies,
      targetIndicator: this.targetIndicator,
      uiBlockers: this.uiBlockers,
      safe: { top: 0, right: 0, bottom: 0, left: 0 },
      wu: this.wu,
    });
    this.currentTargetRing = new CurrentTargetRing(
      scene,
      this.targeting,
      () => this.player.damageable.alive,
    );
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

  /** Contract allies and bone walls are valid bodies for enemy shots. */
  readonly allyBodies = (): EnemyProjectileBody[] => [
    ...this.contractAllies.targetableAllies().map((ally) => ({
      x: ally.sprite.x,
      y: ally.sprite.y,
      radius: this.wu(ally.spec.bodyRadiusWu),
      damageable: ally.damageable,
      sprite: ally.sprite,
    })),
    ...this.boneWalls.living().map((wall) => ({
      x: wall.x,
      y: wall.y,
      radius: wall.radius,
      damageable: wall.damageable,
      sprite: wall.sprite,
    })),
  ];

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
    this.placeAlliesNearHero();
    this.syncAllyNameplates();
  }

  /** Move freshly spawned contract allies beside or behind the hero. */
  private placeAlliesNearHero(): void {
    const allies = this.contractAllies.livingAllies();
    if (allies.length === 0) return;
    const world = this.layout.world;
    const radius = this.wu(24);
    const spots = adventureAllySpawnSpots(
      { x: this.player.sprite.x, y: this.player.sprite.y },
      allies.length,
      this.wu,
      this.obstacleBlockers,
      {
        minX: world.x,
        maxX: world.x + world.w,
        minY: world.y,
        maxY: world.y + world.h,
      },
      radius,
    );
    allies.forEach((ally, index) => {
      const spot = spots[index]!;
      ally.sprite.setPosition(spot.x, spot.y);
      (ally.sprite.body as Phaser.Physics.Arcade.Body | null)?.reset(
        spot.x,
        spot.y,
      );
    });
  }

  // --- Stage surface --------------------------------------------------------

  addUiBlocker(go: Phaser.GameObjects.GameObject): void {
    this.uiBlockers.push(go);
    this.stick.setBlockers(this.uiBlockers);
  }

  /** Block or restore the movement stick while a modal covers the stage. */
  setStickBlocked(blocked: boolean): void {
    this.stick.setExternalBlock(blocked ? () => true : null);
  }

  get playerHp(): number {
    return this.player.damageable.hp;
  }

  get playerHpMax(): number {
    return this.player.damageable.maxHp;
  }

  /** Spawn one real Enemy entity for a runner spawn descriptor. */
  spawn(spawn: EncounterEnemySpawn, def: EnemyDef, hp?: number): void {
    const pos = this.layout.enemySpawn(spawn.slot, spawn.spawnZone);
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
    if (hp !== undefined) {
      enemy.damageable.hp = Math.min(enemy.damageable.maxHp, Math.max(1, hp));
    }
    this.enemyGroup.add(enemy.sprite);
    this.enemies.push(enemy);
  }

  /** Current HP of every living encounter enemy, keyed by its spawn id. */
  livingSpawnHp(): { id: string; hp: number }[] {
    return this.enemies
      .filter((enemy) => enemy.damageable.alive)
      .map((enemy) => ({ id: enemy.id, hp: enemy.damageable.hp }));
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
      if (!enemy.damageable.alive || !this.targeting.canSeeEnemy(enemy))
        continue;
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
        // Enemy separation marks the body immovable; reset it before this
        // frame's movement and prop collision (mirrors DefenseFrameTick).
        (this.player.sprite.body as Phaser.Physics.Arcade.Body).immovable =
          false;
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
        if (!this.spellCaster.isChanneling() && !this.player.isDashing()) {
          this.combat.tryAutoAttack();
        }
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
          undefined,
          undefined,
          (enemy) => !this.targeting.canSeeEnemy(enemy),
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
        this.boneWalls.tick(delta);
        this.updateEnemies(delta);
        this.boneWalls.flushRetaliation();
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
        this.boneWalls.flushRetaliation();
        this.flushDeaths();
        this.syncEnemyVisuals();
      },
    });
  }

  private updateEnemies(delta: number): void {
    const registry = this.scene.registry;
    const playerRadius = worldUnit(playerBodyRadiusPx(), registry);
    this.refreshLivingFrame();
    this.refreshPeerRows();
    for (const enemy of this.livingEnemies) {
      enemy.statusSpeedMul = this.enemySpellStatus.moveSpeedMultiplier(
        enemy.id,
      );
    }
    const pathing = tuning("enemyAi").pathing;
    const waypointRadius = worldUnit(pathing.waypointRadiusWu, registry);
    const stallProgressPx = worldUnit(pathing.stallProgressWu, registry);
    for (const enemy of this.livingEnemies) {
      if (this.enemySpellStatus.isStunned(enemy.id)) {
        setEnemyChaseVelocity(enemy, 0, 0);
        decayEnemyKnockback(enemy, delta);
        continue;
      }
      const target = this.pickEnemyTarget(enemy);
      this.steerEnemy(enemy, target, delta, waypointRadius, stallProgressPx);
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
      if (enemy.combat.phase === "idle") {
        this.enemyTargetCommit.delete(enemy);
      } else {
        this.enemyTargetCommit.set(enemy, target.allyId);
      }
      decayEnemyKnockback(enemy, delta);
    }
    this.settleEnemies(playerRadius);
  }

  private refreshLivingFrame(): void {
    this.livingEnemies.length = 0;
    for (const enemy of this.enemies) {
      if (enemy.damageable.alive) this.livingEnemies.push(enemy);
    }
    this.livingAllies.length = 0;
    for (const ally of this.contractAllies.targetableAllies()) {
      this.livingAllies.push(ally);
    }
  }

  private refreshPeerRows(): void {
    this.peerRows.reset();
    const reg = this.scene.registry;
    const margin = tuning("entityPhysics").enemyPathClearanceMarginWu;
    for (const enemy of this.livingEnemies) {
      this.peerRows.add(
        enemy.id,
        enemy.sprite.x,
        enemy.sprite.y,
        worldUnit(enemyPathClearancePx(enemy.defId), reg),
      );
    }
    for (const wall of this.boneWalls.living()) {
      this.peerRows.add(
        wall.id,
        wall.x,
        wall.y,
        worldUnit(BONE_WALL_RADIUS_WU + margin, reg),
      );
    }
    for (const ally of this.livingAllies) {
      this.peerRows.add(
        ally.id,
        ally.sprite.x,
        ally.sprite.y,
        worldUnit(ally.spec.bodyRadiusWu + margin, reg),
      );
    }
    this.peerRows.add(
      "hero",
      this.player.sprite.x,
      this.player.sprite.y,
      worldUnit(playerPathClearancePx(), reg),
    );
  }

  private enemyTargetBody(allyId: string | null): AdventureEnemyTarget | null {
    const registry = this.scene.registry;
    if (allyId === null) {
      return {
        allyId: null,
        kind: "player",
        x: this.player.sprite.x,
        y: this.player.sprite.y,
        radius: worldUnit(playerBodyRadiusPx(), registry),
        damageable: this.player.damageable,
      };
    }
    const wall = this.boneWalls.living().find((entry) => entry.id === allyId);
    if (wall) {
      return {
        allyId: wall.id,
        kind: "player",
        x: wall.x,
        y: wall.y,
        radius: wall.radius,
        damageable: wall.damageable,
      };
    }
    const ally = this.contractAllies
      .targetableAllies()
      .find((entry) => entry.id === allyId);
    if (!ally) return null;
    return {
      allyId: ally.id,
      kind: "player",
      x: ally.sprite.x,
      y: ally.sprite.y,
      radius: worldUnit(ally.spec.bodyRadiusWu, registry),
      damageable: ally.damageable,
    };
  }

  /**
   * Nearest living body: the hero or a contract ally. An enemy that is mid
   * swing or cast keeps the target it committed to until the attack ends, so
   * close hero/ally pairs cannot make it flip every frame.
   */
  private pickEnemyTarget(enemy: EnemyInstance): AdventureEnemyTarget {
    const commit = this.enemyTargetCommit.get(enemy);
    if (commit !== undefined) {
      if (enemy.combat.phase !== "idle") {
        const locked = this.enemyTargetBody(commit);
        if (locked) return locked;
      }
      this.enemyTargetCommit.delete(enemy);
    }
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
    for (const wall of this.boneWalls.living()) {
      const d = Math.hypot(wall.x - enemy.sprite.x, wall.y - enemy.sprite.y);
      if (d < bestD) {
        bestD = d;
        best = {
          allyId: wall.id,
          kind: "player",
          x: wall.x,
          y: wall.y,
          radius: wall.radius,
          damageable: wall.damageable,
        };
      }
    }
    return best;
  }

  private steerEnemy(
    enemy: EnemyInstance,
    target: AdventureEnemyTarget,
    delta: number,
    waypointRadius: number,
    stallProgressPx: number,
  ): void {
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
    this.fillEnemyPeers(enemy, target.allyId);
    const pathing = tuning("enemyAi").pathing;
    const point = navPathTarget(
      enemy.nav,
      this.navGrid,
      enemy.sprite.x,
      enemy.sprite.y,
      target.x,
      target.y,
      delta,
      {
        bounds: adventureBounds(radius, this.layout.world),
        waypointRadius,
        replanMs: pathing.replanMs,
        stallMs: pathing.stallMs,
        stallProgressPx,
        agentClearancePx: worldUnit(
          enemyPathClearancePx(enemy.defId),
          registry,
        ),
        peerAgents: this.enemyPeers,
      },
    );
    const dx = point.x - enemy.sprite.x;
    const dy = point.y - enemy.sprite.y;
    const len = Math.max(Math.hypot(dx, dy), 0.001);
    const speed = worldUnit(enemy.speedWu, registry) * enemy.statusSpeedMul;
    setEnemyChaseVelocity(enemy, (dx / len) * speed, (dy / len) * speed);
  }

  private fillEnemyPeers(enemy: EnemyInstance, allyId: string | null): void {
    this.enemyPeers.length = 0;
    const excludeId = allyId ?? "hero";
    for (const row of this.peerRows.rows) {
      if (row.id === enemy.id || row.id === excludeId) continue;
      this.enemyPeers.push(row);
    }
  }

  /** Add bone walls after the contract allies already copied into the buffers. */
  private addBoneWallBlockers(): number {
    let count = this.livingAllies.length;
    for (const wall of this.boneWalls.living()) {
      let body = this.allySettleBodies[count];
      if (!body) {
        body = { x: 0, y: 0, radius: 0 };
        this.allySettleBodies[count] = body;
      }
      body.x = wall.x;
      body.y = wall.y;
      body.radius = wall.radius;
      count++;
    }
    return count;
  }

  /** Push bodies out of props and apart from the hero and each other. */
  private settleEnemies(playerRadius: number): void {
    const registry = this.scene.registry;
    const enemyCount = this.livingEnemies.length;
    for (let i = 0; i < enemyCount; i++) {
      const enemy = this.livingEnemies[i]!;
      let entry = this.enemySettleEntries[i];
      if (!entry) {
        entry = { enemy, body: { x: 0, y: 0, radius: 0 } };
        this.enemySettleEntries[i] = entry;
      }
      entry.enemy = enemy;
      entry.body.x = enemy.sprite.x;
      entry.body.y = enemy.sprite.y;
      entry.body.radius = worldUnit(
        enemyCollisionBodyRadius(enemy.defId),
        registry,
      );
    }
    for (let i = 0; i < this.livingAllies.length; i++) {
      const ally = this.livingAllies[i]!;
      let body = this.allySettleBodies[i];
      if (!body) {
        body = { x: 0, y: 0, radius: 0 };
        this.allySettleBodies[i] = body;
      }
      body.x = ally.sprite.x;
      body.y = ally.sprite.y;
      body.radius = worldUnit(ally.spec.bodyRadiusWu, registry);
    }
    const allyCount = this.addBoneWallBlockers();
    this.heroSettleBody.x = this.player.sprite.x;
    this.heroSettleBody.y = this.player.sprite.y;
    this.heroSettleBody.radius = playerRadius;
    for (let i = 0; i < enemyCount; i++) {
      const entry = this.enemySettleEntries[i]!;
      const enemy = entry.enemy;
      const body = entry.body;
      const blockers = this.enemySettleBlockers;
      blockers.length = 0;
      blockers.push(this.heroSettleBody);
      for (let j = 0; j < allyCount; j++) {
        blockers.push(this.allySettleBodies[j]!);
      }
      for (let j = 0; j < enemyCount; j++) {
        if (j !== i) blockers.push(this.enemySettleEntries[j]!.body);
      }
      let safe = this.enemySafeSpots.get(enemy);
      if (!safe) {
        safe = { x: body.x, y: body.y };
        this.enemySafeSpots.set(enemy, safe);
      }
      settleSolidBody(
        body,
        {
          bounds: adventureBounds(body.radius, this.layout.world),
          obstacles: this.obstacleBlockers,
          rectIndex: this.navRectIndex,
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
      if (this.boneWalls.living().some((wall) => wall.id === allyId)) {
        this.boneWalls.hurtById(allyId, hit.damage, enemy.damageType, enemy.id);
        return;
      }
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
      undefined,
      (x0, y0, x1, y1) => solidBlocks(this.sightGrid(), x0, y0, x1, y1),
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
      this.enemyTargetCommit.delete(enemy);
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
        1,
        enemyStatusHpBarColors(this.enemySpellStatus, enemy),
      );
    }
    this.syncAllyNameplates();
  }

  private syncAllyNameplates(): void {
    this.allyNameplates.sync({
      scene: this.scene,
      contractAllies: this.contractAllies,
    });
  }

  destroy(): void {
    setAdventureActorScale(this.scene.registry, 1);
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
    this.allyNameplates.clear();
    this.enemyTargetCommit.clear();
    this.contractAllies.clear();
    this.boneWalls.clear();
    this.obstacleGroup.destroy(true, true);
    this.targetIndicator.destroy();
    this.currentTargetRing.destroy();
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

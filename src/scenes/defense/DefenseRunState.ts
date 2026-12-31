import type Phaser from "phaser";
import type { DefenseHitFeel } from "./DefenseHitFeel";
import { NightTelemetry } from "../../combat/nightTelemetry";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import { setPlayerStatusMap } from "../../combat/rules/playerStatusRuntime";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { SpellBlizzardChannelFx } from "../../combat/fx/SpellBlizzardChannelFx";
import type { ConeOfFireIncinerateChannelFx } from "../../combat/fx/ConeOfFireIncinerateChannelFx";
import type { SpellHealChannelFx } from "../../combat/fx/SpellHealChannelFx";
import type { SpellCastWindupFx } from "../../combat/fx/SpellCastWindupFx";
import type { FrostArmorShellFx } from "../../combat/fx/FrostArmorShellFx";
import { EnemyBurnFxController } from "../../combat/fx/EnemyBurnFx";
import { EnemyBrittleFxController } from "../../combat/fx/EnemyBrittleFx";
import { EnemyCurseFxController } from "../../combat/fx/EnemyCurseFx";
import { EnemyIceRootFxController } from "../../combat/fx/EnemyIceRootFx";
import { EnemyIceStunFxController } from "../../combat/fx/EnemyIceStunFx";
import type { SpellGroundAoeTelegraph } from "../../combat/fx/SpellGroundAoeTelegraph";
import type { SpellGroundZone } from "../../combat/rules/spellGroundZone";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import type { DefenseObstacleRect } from "../../config/defense";
import type { DefenseStructures } from "./DefenseStructures";
import type { DefenseWallDefenses } from "./DefenseWallDefenses";
import type { WallBand } from "./WallBandArt";
import type { EndlessRunSelection } from "../../core/defenseRunMode";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  NEUTRAL_NIGHT_MODS,
  type NightBuffMods,
} from "../../systems/applyNightBuffMods";
import type { FocusTapFlash } from "../../debug/TouchInputDebugDraw";
import type { VirtualStick } from "../../input/VirtualStick";
import type { EnemyInstance } from "../../entities/Enemy";
import type { EnemyTarget } from "./DefenseEnemyTargets";
import type {
  EnemyProjectile,
  PlayerProjectile,
} from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import type { DefenseAllies } from "./DefenseAllies";
import type { DefenseContractAllies } from "./DefenseContractAllies";
import type { CastBar } from "../../ui/hud/CastBar";
import type { SpellBar } from "../../ui/hud/SpellBar";
import type { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import type { SafeInsets } from "../../ui/layout/screenLayout";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import type { NightLootSummaryPanel } from "../../ui/panels/NightLootSummaryPanel";
import type { DefenseTargeting } from "./DefenseTargeting";
import { DefenseNightEndHold } from "./DefenseNightEndHold";
import type { DefensePlayerCombatHost } from "./DefensePlayerCombat";
import type { DefenseGroundAimHost } from "./DefenseGroundAim";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { CombatHostBase } from "../../combat/combatHost";
import type { DefenseTotem } from "./DefenseSpellResolve";
import type { SpellBlastFxDef } from "./DefensePlayerCombat";
import type { NavGrid } from "../../pathfinding/grid";

export type EnemyPathGoal = {
  targetKind: "wall" | "player";
  x: number;
  y: number;
};

export type IceWallExpiry = {
  sprite: Phaser.Physics.Arcade.Image;
  expiresAt: number;
};

/**
 * Scene-provided behaviour the defense helpers call back into. Built once by
 * DefenseScene; every entry is a plain function (no live getters).
 */
export type DefenseServices = {
  wu: (atDefault2x: number) => number;
  enemyTargets: () => SpellEnemyTarget[];
  /** Nav grid (rocks + standing solids) for player sight; absent in tests. */
  sightGrid?: (() => NavGrid) | undefined;
  resolveStrikeMode: (auto: boolean) => "melee" | "ranged";
  flashNova: (
    x: number,
    y: number,
    radius: number,
    def?: SpellBlastFxDef,
  ) => void;
  timeNow: () => number;
  delayedCall: (ms: number, fn: () => void) => void;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  beginSpellCast: (spellId: string) => void;
  /** Fired whenever `pendingGroundCast` changes (input modality sync). */
  onPendingGroundCastChanged: (spellId: string | null) => void;
};

/**
 * All per-run mutable state of a defense night plus the scene services, in one
 * object the helpers share by reference. Replaces the old getter/setter proxy
 * (`buildSceneHost`) on DefenseScene: the scene and its helpers read and write
 * the same fields directly.
 */
export class DefenseRunState
  extends CombatHostBase
  implements
    DefenseSpellDirectorHost,
    DefensePlayerCombatHost,
    DefenseGroundAimHost
{
  // Scene handles, assigned in DefenseScene.create().
  save!: SaveGame;
  /** Modifiers from active `save.nightBuffs` for this defense night. */
  nightMods: NightBuffMods = { ...NEUTRAL_NIGHT_MODS };
  player!: Player;
  stick!: VirtualStick;
  safe!: SafeInsets;
  targeting!: DefenseTargeting;
  spellBar!: SpellBar;
  castBar!: CastBar;
  groundReticle!: GroundTargetReticle;
  obstacleGroup!: Phaser.Physics.Arcade.StaticGroup;
  /** Rocks + live solid structure footprints (player push-out, debug draw). */
  obstacleBlockers: DefenseObstacleRect[] = [];
  /** Fortify structures for this run (null when the layout is empty). */
  structures: DefenseStructures | null = null;
  /** Built-in wall defenses for this night (null in endless). */
  wallDefenses: DefenseWallDefenses | null = null;

  // Combat entities.
  enemies: EnemyInstance[] = [];
  /** Bone Choir's risen roster (empty when the tree is not learned). */
  allies!: DefenseAllies;
  /** Contracted support allies (`save.allies`) fighting beside the hero. */
  contractAllies!: DefenseContractAllies;
  /**
   * Living combat targets for the current frame (see
   * `refreshDefenseEnemyTargets`): spells, shots, gear and talents read these.
   * Line of sight is checked per use: targeting from the player, blasts from
   * the blast center.
   */
  enemyTargetCache: EnemyTarget[] = [];
  /** Target objects dropped by the last refresh, reused by the next one. */
  enemyTargetPool: EnemyTarget[] = [];
  projectiles: PlayerProjectile[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  projectileSerial = 0;
  enemyPathGoals = new Map<string, EnemyPathGoal>();
  wallHp = 0;
  wallHpStart = 0;
  /** Cobblestone band drawn at the north edge; null in endless mode. */
  wallBand: WallBand | null = null;
  playerInvulnMs = 0;
  autoAttackEnabled = true;
  focusTapFlash: FocusTapFlash | null = null;

  // Run mode / outcome.
  rewardGold = 0;
  /** Jackpot gold banked by won coin flips; paid only if the night is won. */
  jackpotGold = 0;
  spawnPlanComplete = false;
  nightEnded = false;
  /** Beat before the end screen, so the deciding moment is visible. */
  readonly nightEndHold = new DefenseNightEndHold();
  /** Damage dealt / taken and kills this run (the report's Damage tab). */
  readonly telemetry = new NightTelemetry();
  /**
   * False once the night has ended or a loss is holding its beat. A held win
   * still lets the player act while the last kills play out.
   */
  get playerCanAct(): boolean {
    return !this.nightEnded && this.nightEndHold.outcome?.won !== false;
  }
  endlessSelections: EndlessRunSelection[] | null = null;
  endlessInfiniteHp = false;
  wavePlannerMode = false;
  reverseSiegeMode = false;
  reverseSiegeActivityId: string | null = null;
  returnToTownBtn: TouchButtonHandle | null = null;
  leaveEndlessBtn: TouchButtonHandle | null = null;
  /** The campaign night-end card, while it is on screen (e2e panel taps). */
  nightSummary: NightLootSummaryPanel | null = null;

  /** Hit feedback, including the melee-crit freeze, created on the night's first hit. */
  hitFeel: DefenseHitFeel | null = null;

  // Spells.
  spellCaster = new SpellCastController();
  spellInputQueue = new SpellInputQueue();
  enemySpellStatus = new EnemySpellStatusMap();
  playerStatus = new PlayerStatusMap();
  spellChannelArea: { x: number; y: number } | null = null;
  spellGroundZones: SpellGroundZone[] = [];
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
  /** Lightning Shield window, melee hits left, and the cast's own payload. */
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
  iceWallExpires: IceWallExpiry[] = [];
  totems: DefenseTotem[] = [];
  private pendingGroundCastId: string | null = null;

  // Services (see DefenseServices).
  readonly enemyTargets: DefenseServices["enemyTargets"];
  readonly sightGrid?: (() => NavGrid) | undefined;
  readonly resolveStrikeMode: DefenseServices["resolveStrikeMode"];
  readonly flashNova: DefenseServices["flashNova"];
  readonly beginSpellCast: DefenseServices["beginSpellCast"];
  private readonly onPendingGroundCastChanged: DefenseServices["onPendingGroundCastChanged"];
  // wu, timeNow, delayedCall, registerWorldDraw, maskWorldObject inherited from CombatHostBase and assigned in constructor.

  constructor(scene: Phaser.Scene, services: DefenseServices) {
    super(scene, null);
    this.enemyIceRootFx = new EnemyIceRootFxController(scene);
    this.enemyIceStunFx = new EnemyIceStunFxController(scene);
    this.enemyBurnFx = new EnemyBurnFxController(scene);
    this.enemyBrittleFx = new EnemyBrittleFxController();
    this.enemyCurseFx = new EnemyCurseFxController(scene);
    this.wu = services.wu;
    this.enemyTargets = services.enemyTargets;
    this.sightGrid = services.sightGrid;
    this.resolveStrikeMode = services.resolveStrikeMode;
    this.flashNova = services.flashNova;
    this.timeNow = services.timeNow;
    this.delayedCall = services.delayedCall;
    this.registerWorldDraw = services.registerWorldDraw;
    this.maskWorldObject = services.registerWorldDraw;
    this.beginSpellCast = services.beginSpellCast;
    this.onPendingGroundCastChanged = services.onPendingGroundCastChanged;
    setPlayerStatusMap(this.playerStatus);
  }

  get pendingGroundCast(): string | null {
    return this.pendingGroundCastId;
  }

  set pendingGroundCast(v: string | null) {
    this.pendingGroundCastId = v;
    this.onPendingGroundCastChanged(v);
  }

  /** Cold Hands: a frost cast opens the melee allies' slow window. */
  noteAllyFrostCast = (): void => {
    this.allies?.noteFrostCast(this.timeNow());
  };

  nextProjectileId = (): string => `spell_proj_${this.projectileSerial++}`;

  nextPlayerProjectileId = (): string => `p_${this.projectileSerial++}`;

  /**
   * Return a shell to the enemy pool as it leaves `enemies` (scene sets this to
   * `poolDefenseEnemy`). Pooling at removal, not at death, keeps the pool and the
   * live list in agreement: a shell is never reusable while still listed.
   */
  onEnemyRemoved: ((enemy: EnemyInstance) => void) | null = null;

  /**
   * Drop dead enemies in place (no per-frame array copy). Only called between
   * enemy iterations: end of the scene update and after a spell resolves.
   * Each dropped enemy is released to the spawn pool here, once.
   */
  filterDeadEnemies = (): void => {
    const list = this.enemies;
    let w = 0;
    for (let r = 0; r < list.length; r++) {
      const e = list[r]!;
      if (e.damageable.alive) list[w++] = e;
      else this.onEnemyRemoved?.(e);
    }
    list.length = w;
  };
}

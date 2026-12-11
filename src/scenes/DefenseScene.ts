import {
  applyDamage,
  playerProcHit,
  playerReflectHit,
  playerTalentHit,
  structureHit,
} from "../combat/rules/DamageSystem";
import { applyEnemyKnockbackFrom } from "../combat/rules/enemyKnockback";
import { playerTuning } from "../config/player";
import { maxNavObstacleClearancePx } from "../entities/entityPhysics";
import Phaser from "phaser";
import {
  campaignHudSubtitle,
  splitHudHeader,
  type DefenseTopHud,
} from "../ui/hud/defenseTopHud";
import {
  DEFENSE_MAP,
  type AttackMode,
  type DefenseObstacleRect,
  northWallAttackY,
} from "../config";
import type { EnemyDef } from "../core/data/DataStore";
import { reportFatal } from "../ui/panels/FatalErrorPanel";
import {
  ensureNightExtras,
  ensureNightReady,
  isNightReady,
} from "./loading/GameAssetLoader";
import { applySaveLoadout } from "../talents/talentRuntime";
import { applyWeaponHitEffects } from "../gear/gearProcs";
import { showArcBombDetonationFx } from "../combat/fx/ArcBombDetonationFx";
import { destroyBattlefieldDecals } from "../combat/fx/BattlefieldDecals";
import { showChainLightningFx } from "../combat/fx/ChainLightningFx";
import {
  showGearAuraPulseFx,
  showGearDetonationFx,
} from "../combat/fx/GearReactionFx";
import {
  gearActiveCooldownRemaining,
  gearBombDamageMult,
  gearFlushDeferredHits,
  gearNoteWeaponHit,
  gearResetActiveCooldown,
  gearSpellDamageMult,
  gearUseActiveAbility,
  setGearEffectHost,
  setGearEnemyLookup,
  setGearPlayerLookup,
  takeLifestealHeal,
} from "../gear/gearRuntime";
import type { ActiveAbilityButton } from "../ui/hud/ActiveAbilityButton";
import {
  applyTalentMeleeSwing,
  applyTalentWeaponHit,
  clearCrushingBlows,
} from "./defense/talentWeaponHits";
import {
  drainGravePactHeal,
  drainTalentHudEvents,
  holdTheLineRing,
  nineLivesState,
  noteAllyDeath,
  noteAllyHit,
  requiemSpellVampPct,
  resetAllyTalentState,
  setTalentPlayer,
  setTalentSceneHooks,
  aoeRadiusMult,
  summonMaxHpBonus,
  summonedMaxHpPct,
  coinHeadsSpellVampPct,
  lowHpSpellVampPct,
  gearRampBuffViews,
  talentBuffViews,
  stillnessRamp,
  talentCombatAbilities,
  wagerCoinPct,
} from "../talents/talentCombat";
import type { TalentBuffBar } from "../ui/hud/talentBuffBar";
import { shadowformBuffEntry } from "../ui/hud/shadowformBuffHud";
import { frostArmorBuffEntry } from "../ui/hud/frostArmorBuffHud";
import { playerDebuffBuffEntries } from "../ui/hud/playerDebuffHud";
import {
  clearFrostArmorDefense,
  wireFrostArmorDefense,
} from "./defense/frostArmorDefense";
import { TalentHudFx } from "./defense/TalentHudFx";
import {
  applyHealAmount,
  applySpellBlastAt,
} from "../combat/rules/SpellEffects";
import {
  clearSpellVampSink,
  setSpellVampSink,
} from "../combat/rules/spellVamp";
import {
  clearLifeStealSink,
  noteLifeStealHeal,
  setLifeStealHealSink,
  setLifeStealSink,
} from "../combat/rules/lifeSteal";
import { setPlayerHitGuardSink } from "../combat/rules/DamageSystem";
import { talentLifestealScale } from "../combat/rules/talentHooks";
import { setPlayerDamagedEnemySink } from "../combat/rules/allyAggro";
import { gearSpellVampPct } from "../gear/gearRuntime";
import { DefenseAllies } from "./defense/DefenseAllies";
import { DefenseAllyNameplates } from "./defense/DefenseAllyNameplates";
import type { AllyReviveButton } from "../ui/hud/AllyReviveButton";
import { dotDamageMult } from "../combat/rules/dotDamage";
import { COMBAT_FX_TEXTURE } from "../content/assets";
import {
  KAIROS_TRAIL_FX_ALPHA,
  KAIROS_TRAIL_FX_ANIM,
  KAIROS_TRAIL_FX_FRAME_COUNT,
  KAIROS_TRAIL_FX_KEY,
  KAIROS_TRAIL_FX_TINT,
  kairosTrailSpriteGeometry,
} from "../content/kairosTrailFxAssets";
import { spellById, type SpellDefinition } from "../content/spells";
import { DEFENSE_RENDER_DEPTH } from "../config/renderDepth";
import { applyPixelRenderDebugSettings } from "../core/render/pixelRenderDebug";
import { worldUnit } from "../config/worldScale";
import { DefenseConsumables } from "./defense/DefenseConsumables";
import { buildNavGrid, type NavGrid } from "../pathfinding/grid";
import { createEnemyBreachInfoLookup } from "./defense/DefenseEnemyBreach";
import { createRunStructures } from "./defense/DefenseStructures";
import { fireTurretShot } from "./defense/DefenseTurretShots";
import { showTouchInput } from "../debug/DebugState";
import {
  DEBUG_MENU_CLOSE,
  openDebugMenuFromHost,
  resumeFromDebugMenu,
} from "../debug/debugMenuLifecycle";
import {
  blocksBaseLayerInput,
  clearInputModalities,
  INPUT_MODALITY,
  INPUT_MODALITY_CHANGED,
  popInputModality,
} from "../input/inputModality";
import { configureSceneInput } from "../input/inputTuning";
import type { TouchButtonHandle } from "../ui/touch/touchButton";
import type { PlateToggle } from "../ui/hud/combatPlateToggle";
import { TargetIndicator } from "../ui/hud/TargetIndicator";
import { GroundTargetReticle } from "../ui/hud/GroundTargetReticle";
import { cameraWorldPoint } from "../ui/layout/screenLayout";
import type { CombatHudChrome } from "../ui/hud/combatHudChrome";
import type {
  DefenseMinimap,
  defenseMinimapLayout,
} from "../ui/hud/defenseMinimap";
import { isE2EEnabled } from "../e2e/e2eMode";
import { e2eWallHpOverride } from "../e2e/wallHpOverride";
import type { DefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { createRegisteredDefenseSceneE2eHost } from "./defense/defenseSceneE2eHook";
import { DefenseRunState } from "./defense/DefenseRunState";
import {
  type DefenseRunModeContext,
  type DefenseRunModeStrategy,
  defenseRunModeStrategy,
} from "./defense/DefenseRunModes";
import {
  poolDefenseEnemy,
  spawnDefenseEnemyAt,
} from "./defense/DefenseEnemySpawner";
import {
  checkDefenseRunEnd,
  runDefenseEndlessNightEnd,
  transitionDefenseToTown,
} from "./defense/DefenseNightEnd";
import type { CampaignNightLossReason } from "../systems/nightEndMessaging";
import { DefenseTargeting } from "./defense/DefenseTargeting";
import { createDefenseHudController } from "./defense/DefenseHudController";
import { getStructuresConfig } from "../structures/structuresConfig";
import { createSaveFailureNotice } from "../ui/panels/SaveFailureNotice";
import {
  bindPlayerObstacleCorrection,
  bootstrapDefenseWorld,
} from "./defense/DefenseWorldBootstrap";
import type { DamageNumberFx } from "./defense/DamageNumberFx";
import { syncDefenseEnemyNameplates } from "./defense/DefenseEnemyTick";
import { spawnEnemySpawnFx } from "../combat/fx/ImpactDebrisFx";
import { DefenseSpellDirector } from "./defense/DefenseSpellDirector";
import { DefensePlayerCombat } from "./defense/DefensePlayerCombat";
import {
  DefenseGroundAim,
  syncDefenseGroundAimModality,
} from "./defense/DefenseGroundAim";
import { ensureEndlessSpawnCap } from "./defense/DefenseEndlessSpawn";
import {
  ensureDefenseSaveSpellBar,
  resolveDefenseRunSetup,
} from "./defense/DefenseRunSetup";
import {
  destroyDefenseSceneObjects,
  syncDefenseBaseInput,
} from "./defense/DefenseSceneLifecycle";
import { getDataStore, getSave } from "../core/registryKeys";
import { DefenseDebugOverlays } from "./defense/DefenseDebugOverlays";
import { resetDefenseRun } from "./defense/DefenseRunReset";
import {
  type DefenseWaveProgress,
  startDefenseSpawnPlanWhenReady,
} from "./defense/DefenseSpawnPlan";
import {
  type DefenseFrameHost,
  tickDefensePlayer,
  tickDefenseWorld,
} from "./defense/DefenseFrameTick";
import {
  defenseEnemyTarget,
  refreshDefenseEnemyTargets,
} from "./defense/DefenseEnemyTargets";
import {
  defenseEnemySpawnerHost,
  defenseNightEndContext,
  publishDefenseE2eState,
} from "./defense/DefenseSceneHosts";

/** After a structure falls, other enemies' replans spread over this many slots... */
const FALL_REPLAN_STAGGER_SLOTS = 8;
/** ...this many ms apart (about one frame each). */
const FALL_REPLAN_STAGGER_STEP_MS = 16;

/** Echo Step marker alpha at the end of a dot's life, as a share of full. */
const SLOW_TRAIL_FADE_FLOOR = 0.35;

export class DefenseScene extends Phaser.Scene {
  private hudText!: Phaser.GameObjects.Text;
  private topHud!: DefenseTopHud;
  private readonly waveProgress: DefenseWaveProgress = {
    spawned: 0,
    slain: 0,
    total: 0,
  };
  /** Next Stopped Clock pulse (0 = not charging yet). */
  private timeStopReadyAt = 0;
  /** Next Stutter cooldown reset (0 = not charging yet). */
  private stutterReadyAt = 0;
  /** Echo Step trail dots in play. */
  private readonly slowTrailDots: Array<{
    x: number;
    y: number;
    expiresAt: number;
    /** The frost marker; null while the deferred FX batch is still loading. */
    sprite: Phaser.GameObjects.Sprite | null;
  }> = [];
  private nextTrailDropAt = 0;
  /** One reused Wager coin cue; a crit does not spawn a text object. */
  private coinCue: Phaser.GameObjects.Text | null = null;
  attackButton!: Phaser.GameObjects.Container;
  autoToggle!: PlateToggle;
  modeToggle!: PlateToggle;
  private uiBlockers: Phaser.GameObjects.GameObject[] = [];
  private navGrid!: NavGrid;
  /** Solid structures that fell since the nav grid was last rebuilt. */
  private fallenStructureUids = new Set<string>();
  /** Rock footprints only; structures enter the nav grid separately. */
  private rockBlockers: DefenseObstacleRect[] = [];
  private debugOverlays!: DefenseDebugOverlays;
  private targetIndicator!: TargetIndicator;
  debugBtn!: TouchButtonHandle;
  potionBtn?: TouchButtonHandle;
  bombBtn?: TouchButtonHandle;
  activeAbilityBtns: ActiveAbilityButton[] = [];
  private onPointerUpBound = (p: Phaser.Input.Pointer) => this.onScreenTap(p);
  private onPointerDownBound = (p: Phaser.Input.Pointer) =>
    this.groundAimCtl.onPointerDown(p);
  private onPointerMoveBound = (p: Phaser.Input.Pointer) =>
    this.groundAimCtl.onPointerMove(p);
  private setHudChromeVisible = (visible: boolean): void => {
    this.hudSetChromeVisible?.(visible);
    if (visible) this.consumables?.refresh(true);
  };
  private consumables: DefenseConsumables | null = null;
  /** Gravecall's charge button (null until the node is learned). */
  private reviveBtn: AllyReviveButton | null = null;
  private hudSetChromeVisible: ((visible: boolean) => void) | null = null;
  private hudSetGroundAim: ((spellId: string | null) => void) | null = null;
  private readonly onInputModalityChanged = (): void =>
    syncDefenseBaseInput(this, {
      attackButton: this.attackButton,
      modeToggle: this.modeToggle,
      autoToggle: this.autoToggle,
      leaveEndlessBtn: this.run.leaveEndlessBtn,
      returnToTownBtn: this.run.returnToTownBtn,
      debugBtn: this.debugBtn,
    });
  private onDebugMenuClose = (): void => {
    popInputModality(this, INPUT_MODALITY.debugMenu.id);
    this.setHudChromeVisible(true);
    resumeFromDebugMenu(this);
  };
  private onDefenseShutdown = (): void => {
    this.hudSetGroundAim = null;
    this.consumables?.destroy();
    this.consumables = null;
    this.talentFx?.destroy();
    this.talentFx = null;
    this.talentBuffBar = null;
    this.events.off(INPUT_MODALITY_CHANGED, this.onInputModalityChanged);
    this.game.events.off(DEBUG_MENU_CLOSE, this.onDebugMenuClose);
    clearInputModalities(this);
    setGearEnemyLookup(null);
    setGearPlayerLookup(null);
    setGearEffectHost(null);
    clearFrostArmorDefense();
    // The ally sinks are module singletons: drop them with the run they point at.
    setPlayerDamagedEnemySink(null);
    clearSpellVampSink();
    clearLifeStealSink();
    setLifeStealHealSink(null);
    setPlayerHitGuardSink(null);
    setTalentPlayer(null);
    setTalentSceneHooks(null);
    clearCrushingBlows();
    this.clearSlowTrail();
    destroyBattlefieldDecals(this);
    this.coinCue = null;
    for (const btn of this.activeAbilityBtns) btn.destroy();
    this.activeAbilityBtns = [];
    this.input?.off("pointerup", this.onPointerUpBound);
    this.input?.off("pointerdown", this.onPointerDownBound);
    this.input?.off("pointermove", this.onPointerMoveBound);
    this.allyNameplates.clear();
    destroyDefenseSceneObjects({
      scene: this,
      stick: this.run.stick,
      targetIndicator: this.targetIndicator,
      groundReticle: this.run.groundReticle,
      clearSpellTelegraphs: () => {
        this.spellDirector.clearGroundCastTelegraphs();
        this.spellDirector.clearLingerAoeTelegraph();
      },
      castBar: this.run.castBar,
      spellBar: this.run.spellBar,
      ...this.debugOverlays?.drawers,
      fpsOverlay: this.debugOverlays?.fpsOverlay,
      minimap: this.minimap,
      returnToTownBtn: this.run.returnToTownBtn,
      leaveEndlessBtn: this.run.leaveEndlessBtn,
      debugBtn: this.debugBtn,
      uiCamera: this.uiCamera,
      damageNumbers: this.damageNumbers,
      projectiles: this.run.projectiles,
      enemyProjectiles: this.run.enemyProjectiles,
      enemies: this.run.enemies,
    });
    this.run.returnToTownBtn = null;
    this.run.leaveEndlessBtn = null;
    this.run.projectiles = [];
    this.run.enemyProjectiles = [];
    this.run.enemies = [];
    this.run.wallBand = null;
  };
  /** Per-run state + scene services, shared by reference with the defense helpers. */
  readonly run: DefenseRunState = new DefenseRunState(this, {
    wu: (n) => this.wu(n),
    enemyTargets: () => this.enemyTargets(),
    resolveStrikeMode: (auto) => this.combat.resolveStrikeMode(auto),
    flashNova: (x, y, r, def) => this.combat.flashNova(x, y, r, def),
    timeNow: () => this.time.now,
    delayedCall: (ms, fn) => this.time.delayedCall(ms, fn),
    registerWorldDraw: (go) => this.registerWorldDraw(go),
    beginSpellCast: (spellId) => this.beginSpellCast(spellId),
    onPendingGroundCastChanged: (v) => {
      syncDefenseGroundAimModality(this, v);
      this.hudSetGroundAim?.(v);
    },
  });
  private readonly combat = new DefensePlayerCombat(this.run);
  private readonly groundAimCtl = new DefenseGroundAim(this.run);
  /** Services for the per-frame player / world ticks (`DefenseFrameTick`). */
  private frameHost!: DefenseFrameHost;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  hudChrome!: CombatHudChrome;
  private minimap!: DefenseMinimap;
  minimapLayout!: ReturnType<typeof defenseMinimapLayout>;
  private registerWorldDraw!: (go: Phaser.GameObjects.GameObject) => void;
  private registerUiDraw!: (go: Phaser.GameObjects.GameObject) => void;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private damageNumbers!: DamageNumberFx;
  private readonly allyNameplates = new DefenseAllyNameplates();
  /** Talent buffs in the top bar (stacks / seconds) and their scene feedback. */
  private talentBuffBar: TalentBuffBar | null = null;
  private talentFx: TalentHudFx | null = null;

  constructor() {
    super({ key: "Defense" });
  }

  private wu(atDefault2x: number): number {
    return worldUnit(atDefault2x, this.registry);
  }

  /** Lifesteal, gear procs and talent reactions for player auto-attacks. */
  private onWeaponHit(
    enemyId: string,
    damage: number,
    source: "melee" | "ranged",
  ): void {
    gearNoteWeaponHit(this.time.now, source);
    applyWeaponHitEffects({
      enemyId,
      damage,
      status: this.run.enemySpellStatus,
      player: this.run.player.damageable,
    });
    applyTalentWeaponHit(
      {
        enemies: this.run.enemies,
        playerX: this.run.player.sprite.x,
        playerY: this.run.player.sprite.y,
        playerRangePx: this.wu(playerTuning().meleeStrikeRangeWu),
        status: this.run.enemySpellStatus,
        nowMs: this.time.now,
        wu: (atDefault2x) => this.wu(atDefault2x),
        grantInvuln: (ms) => {
          this.run.playerInvulnMs = Math.max(this.run.playerInvulnMs, ms);
        },
      },
      { enemyId, damage, source },
    );
  }

  isEndlessMode(): boolean {
    return (this.run.endlessSelections?.length ?? 0) > 0;
  }

  isWavePlannerMode(): boolean {
    return this.run.wavePlannerMode;
  }

  /** The nav grid, first applying any structure falls since the last read. */
  getNavGrid(): NavGrid {
    this.flushFallenStructures();
    return this.navGrid;
  }

  /** Rebuild the nav grid from rocks + the structures still standing. */
  private rebuildNavGrid(): void {
    const grid = buildNavGrid(
      this.rockBlockers,
      worldUnit(DEFENSE_MAP.cellSize, this.registry),
      worldUnit(maxNavObstacleClearancePx(), this.registry),
      this.registry,
      this.run.structures?.navRects(),
    );
    const breach = this.run.structures?.createBreachField();
    if (breach) grid.breach = breach;
    this.navGrid = grid;
  }

  /** A solid structure fell: rebuild and re-path lazily (a keg chain is one rebuild). */
  private onStructureFell(uid: string): void {
    this.fallenStructureUids.add(uid);
  }

  /**
   * Apply the structure falls since the last nav read: one grid rebuild for
   * all of them. Enemies that were bashing a fallen structure re-path now;
   * everyone else re-paths over the next few frames (the gap may beat their
   * route), so a fall never lands every A* run on one frame.
   */
  private flushFallenStructures(): void {
    if (this.fallenStructureUids.size === 0) return;
    const fallen = this.fallenStructureUids;
    this.fallenStructureUids = new Set();
    this.rebuildNavGrid();
    this.run.enemies.forEach((enemy, i) => {
      const { nav } = enemy;
      if (nav.breach && fallen.has(nav.breach.uid)) {
        nav.breach = null;
        nav.replanMs = 0;
        return;
      }
      const stagger =
        (i % FALL_REPLAN_STAGGER_SLOTS) * FALL_REPLAN_STAGGER_STEP_MS;
      nav.replanMs = Math.min(nav.replanMs, stagger);
    });
  }

  create(): void {
    configureSceneInput(this);
    // A night can start before the Town prefetch settles its deferred art: Town's
    // loader stops with Town, so this scene re-queues the effect sheets and SFX
    // that are still missing (the night gate does not wait for them).
    ensureNightExtras(this);
    this.fallenStructureUids.clear();
    applyPixelRenderDebugSettings(this.game);
    this.run.save = { ...getSave(this.registry) };
    ensureDefenseSaveSpellBar(this.run.save);
    applySaveLoadout(this.run.save);
    resetDefenseRun(this.run, {
      combat: this.combat,
      groundAim: this.groundAimCtl,
    });
    this.run.wallHp = Math.max(0, this.run.save.townWallHp);
    this.run.wallHpStart = this.run.wallHp;
    // E2E wall HP pin: a capture of a settled crowd needs a wall that holds.
    const e2eWallHp = e2eWallHpOverride(this.registry);
    if (e2eWallHp !== null) {
      this.run.wallHp = Math.max(this.run.wallHp, e2eWallHp);
      this.run.wallHpStart = this.run.wallHp;
    }
    const store = getDataStore(this.registry);
    const setup = resolveDefenseRunSetup(
      this.registry,
      store,
      this.run.save.night,
    );
    const { endless, wavePlanner, wave } = setup;
    this.run.endlessSelections = setup.endlessSelections;
    this.run.endlessInfiniteHp = setup.endlessInfiniteHp;
    this.run.wavePlannerMode = wavePlanner;
    this.runMode = defenseRunModeStrategy(
      wavePlanner
        ? "wavePlanner"
        : (setup.endlessSelections?.length ?? 0) > 0
          ? "endless"
          : "campaign",
    );
    this.run.rewardGold = setup.rewardGold;
    this.run.jackpotGold = 0;

    const world = bootstrapDefenseWorld({
      scene: this,
      night: this.run.save.night,
      playerHpMax: this.run.save.player.hpMax,
      endless,
      onPlayerHit: (amount, hit) => this.run.telemetry.recordTaken(hit, amount),
      onPlayerHealed: (amount) => this.run.telemetry.recordHealed(amount),
    });
    setPlayerHitGuardSink({
      dodged: () => this.run.telemetry.recordDodge(),
      mitigated: (incoming, landed) =>
        this.run.telemetry.recordMitigated(incoming, landed),
    });
    this.run.player = world.player;
    this.run.wallBand = world.wallBand;
    setTalentPlayer(world.player.damageable);
    setTalentSceneHooks({
      controlStatus: (id) => ({
        rooted: this.run.enemySpellStatus.isRooted(id),
        stunned: this.run.enemySpellStatus.isStunned(id),
        slowed: this.run.enemySpellStatus.isSlowed(id),
      }),
      spawnKeg: (targetId) => this.spawnPowderKeg(targetId),
      applyBurn: (targetId, dps) => this.applyIgnite(targetId, dps),
      applyBleed: (targetId, totalDamage, ms) =>
        this.applyBleed(targetId, totalDamage, ms),
      isBurning: (enemyId) => this.run.enemySpellStatus.isBurning(enemyId),
      inMeleeRange: (enemyId, extraWu) =>
        this.talentEnemyInMeleeRange(enemyId, extraWu),
      enemiesInRange: (rangeWu) => this.talentEnemiesInRange(rangeWu),
      healAllies: (healPct) => this.run.allies?.healAll(healPct),
      applySpellBurn: (targetId, totalDamage, ms) =>
        this.applySpellBurn(targetId, totalDamage, ms),
      detonateBurn: (targetId, damage, radiusWu) =>
        this.detonateBurn(targetId, damage, radiusWu),
      castFreeSpell: (spellId, radiusMult) =>
        this.castTalentFreeSpell(spellId, radiusMult),
      castFreeSpellBurst: (spellId, casts, intervalMs) => {
        for (let i = 0; i < casts; i++) {
          this.time.delayedCall(i * intervalMs, () =>
            this.castTalentFreeSpell(spellId),
          );
        }
      },
      reflectHit: (attackerId, amount, stunMs) =>
        this.reflectTalentHit(attackerId, amount, stunMs),
      stunLine: (targetId, stunMs, widthWu, lengthWu) =>
        this.stunTalentLine(targetId, stunMs, widthWu, lengthWu),
      coinFlip: (heads, jackpotGold) => {
        // Jackpot: a won flip banks gold, paid only if the night is won.
        if (jackpotGold > 0) this.run.jackpotGold += jackpotGold;
        this.showCoinFlip(heads, jackpotGold);
      },
      rebuke: (weaponDamagePct, maxHpPct, knockbackWu, radiusWu) => {
        // Thunderous Rebuke: a lightning shockwave centred on the player.
        const body = this.run.player;
        const px = body.sprite.x;
        const py = body.sprite.y;
        const radius = this.wu(radiusWu);
        const amount =
          (playerTuning().meleeDamage * weaponDamagePct) / 100 +
          (body.damageable.maxHp * maxHpPct) / 100;
        for (const target of this.enemyTargets()) {
          const reach = target.radius + radius;
          if (Math.hypot(target.x - px, target.y - py) > reach) continue;
          applyDamage(
            target.damageable,
            playerTalentHit(amount, "lightning", "instant", {
              sourceId: "thunderous_rebuke",
            }),
          );
          applyEnemyKnockbackFrom(target.enemy, px, py, knockbackWu);
        }
        this.combat.flashNova(px, py, radius);
      },
    });
    // Drift: enemies are scenery to walk through, not bodies to bump into.
    if (talentCombatAbilities().enemyPhase) {
      world.playerEnemyCollider.active = false;
    }
    this.run.playerInvulnMs = world.playerInvulnMs;
    this.run.obstacleBlockers = [...world.obstacleBlockers];
    this.rockBlockers = world.obstacleBlockers;
    this.run.obstacleGroup = world.obstacleGroup;
    this.enemyGroup = world.enemyGroup;
    // Enemy shells are retired on death and pooled as `filterDeadEnemies`
    // removes them, so a listed enemy is never handed to a new spawn.
    this.run.onEnemyRemoved = (enemy) => {
      // Ignite can leave a permanent burn behind; do not keep it for a shell.
      this.run.enemySpellStatus.clear(enemy.id);
      this.waveProgress.slain += 1;
      poolDefenseEnemy(this.enemySpawnerHost(), enemy);
    };
    bindPlayerObstacleCorrection(
      this,
      () => this.run.player,
      () => this.run.obstacleBlockers,
    );
    this.registerWorldDraw = world.registerWorldDraw;
    const runStructures = createRunStructures({
      scene: this,
      save: this.run.save,
      setup,
      obstacleGroup: world.obstacleGroup,
      obstacleBlockers: this.run.obstacleBlockers,
      registerWorld: world.registerWorldDraw,
      enemyBreachInfo: createEnemyBreachInfoLookup(store),
      onSolidDestroyed: (fallen) => {
        this.run.telemetry.recordStructureLost(fallen.typeId, this.time.now);
        this.onStructureFell(fallen.uid);
      },
      onDamaged: (amount, typeId) => {
        this.run.telemetry.recordStructureTaken(typeId, amount);
        this.run.telemetry.recordLanded("structures", amount);
      },
    });
    this.run.structures = runStructures;
    if (runStructures) {
      // The report names a structure's kind from the uid its hits carry.
      const structureCfg = getStructuresConfig();
      this.run.telemetry.registerStructures(
        runStructures.runtimes.map((r) => ({
          uid: r.uid,
          id: r.typeId,
          label: structureCfg.types[r.typeId].label,
        })),
      );
    }
    this.rebuildNavGrid();
    this.registerUiDraw = world.registerUiDraw;
    this.uiCamera = world.cameraRig.uiCamera;
    this.damageNumbers = world.damageNumbers;
    this.talentFx = new TalentHudFx(this, this.registerUiDraw, (go) =>
      this.registerWorldDraw(go),
    );

    const hud = createDefenseHudController({
      scene: this,
      save: this.run.save,
      player: this.run.player,
      endless,
      wavePlanner,
      registerUiDraw: world.registerUiDraw,
      onManualAttack: () => {
        if (this.run.playerCanAct) this.combat.manualAttack();
      },
      onSpellCastRequest: (id) => this.onSpellCastRequest(id),
      onSpellAutoCastToggle: (slot) =>
        this.spellDirector.onSpellAutoCastToggle(slot),
      onGroundCastArm: (id, pointer) => this.onGroundCastArm(id, pointer),
      onGroundCastCancel: () => this.cancelPendingGroundCast(),
      onOpenDebugMenu: () => this.openDebugMenu(),
      onLeaveEndless: () => this.leaveTrainingRun(),
      onUsePotion: () => this.consumables?.use("heal"),
      onUseBomb: () => this.consumables?.use("bomb"),
      onUseActive: (abilityId) => this.useActiveAbility(abilityId),
      onRevive: () => {
        if (this.run.nightEnded) return;
        this.run.allies?.raiseZombie();
      },
      getAutoAttackEnabled: () => this.run.autoAttackEnabled,
      setAutoAttackEnabled: (on) => {
        this.run.autoAttackEnabled = on;
      },
    });
    this.run.safe = hud.safe;
    this.hudChrome = hud.hudChrome;
    this.attackButton = hud.attackButton;
    this.modeToggle = hud.modeToggle;
    this.autoToggle = hud.autoToggle;
    this.run.spellCaster = hud.spellCaster;
    this.run.castBar = hud.castBar;
    this.run.spellBar = hud.spellBar;
    this.hudText = hud.hudText;
    this.topHud = hud.topHud;
    this.talentBuffBar = hud.talentBuffBar;
    this.debugBtn = hud.debugBtn;
    this.potionBtn = hud.potionBtn;
    this.bombBtn = hud.bombBtn;
    this.activeAbilityBtns = hud.activeAbilityBtns;
    setGearEnemyLookup(
      (id) => this.run.enemies.find((e) => e.id === id)?.damageable,
    );
    setGearPlayerLookup(() => this.run.player?.damageable);
    // Reaction mechanics (thermal shock, stormchain, soulflare, arc aura) read
    // positions, enemy states and a damage sink through this host.
    setGearEffectHost({
      playerPosition: () =>
        this.run.player
          ? { x: this.run.player.sprite.x, y: this.run.player.sprite.y }
          : null,
      enemiesNear: (x, y, radiusWu, limit, excludeId) => {
        const radius = this.wu(radiusWu);
        return this.run.enemies
          .filter((e) => e.damageable.alive && e.id !== excludeId)
          .map((e) => ({
            id: e.id,
            distance: Math.hypot(e.sprite.x - x, e.sprite.y - y),
          }))
          .filter((e) => e.distance <= radius)
          .sort((a, b) => a.distance - b.distance)
          .slice(0, limit)
          .map((e) => e.id);
      },
      damageEnemy: (id, amount, damageType) => {
        const enemy = this.run.enemies.find((e) => e.id === id);
        if (!enemy?.damageable.alive) return;
        applyDamage(
          enemy.damageable,
          playerProcHit(amount, damageType, "instant", { sourceId: "gear" }),
        );
      },
      isChilled: (id) => this.run.enemySpellStatus.isChilled(id),
      isBurning: (id) => this.run.enemySpellStatus.isBurning(id),
      applyStun: (id, ms) => this.run.enemySpellStatus.applyStun(id, ms),
      showArc: (from, ids) => {
        const hops = ids
          .map((id) => this.run.enemies.find((e) => e.id === id))
          .filter((e) => e !== undefined)
          .map((e) => ({ x: e.sprite.x, y: e.sprite.y }));
        showChainLightningFx(this, from, hops, (go) =>
          this.registerWorldDraw(go),
        );
      },
      showAuraPulse: (x, y, radiusWu, damageType) =>
        showGearAuraPulseFx(this, x, y, this.wu(radiusWu), damageType, (go) =>
          this.registerWorldDraw(go),
        ),
      showDetonation: (x, y, radiusWu, damageType) =>
        showGearDetonationFx(this, x, y, this.wu(radiusWu), damageType, (go) =>
          this.registerWorldDraw(go),
        ),
    });
    this.reviveBtn = hud.reviveBtn;
    // Bone Choir: raise the night's roster from the gear and talent state the
    // run already applied, and wire the two combat sinks the tree's identity
    // hangs on (spell vamp heals, and the wraith's held target).
    this.run.allies?.clear();
    this.allyNameplates.clear();
    resetAllyTalentState();
    // Undying: every living ally carries a share of the player's max HP. The
    // bonus goes when the ally does, including a roster cleared by the night.
    const dropSummonedMaxHp = (allies: number): void => {
      const perAllyPct = summonedMaxHpPct();
      if (perAllyPct <= 0 || allies <= 0) return;
      const body = this.run.player.damageable;
      const lost = ((playerTuning().maxHp * perAllyPct) / 100) * allies;
      body.maxHp = Math.max(1, body.maxHp - lost);
      body.hp = Math.min(body.hp, body.maxHp);
    };
    this.run.allies = new DefenseAllies({
      scene: this,
      wu: (n) => this.wu(n),
      timeNow: () => this.time.now,
      player: () => ({
        x: this.run.player.sprite.x,
        y: this.run.player.sprite.y,
        damageable: this.run.player.damageable,
      }),
      enemies: () => this.run.enemies,
      navGrid: () => this.getNavGrid(),
      obstacles: () => this.run.obstacleBlockers,
      applySlow: (id, pct, ms) =>
        this.run.enemySpellStatus.applySlow(id, pct, ms),
      healPlayer: (n) => applyHealAmount(this.run.player.damageable, n),
      onBodyRescue: () => this.run.telemetry.recordBodyRescue(),
      onWraithRetarget: () => this.run.telemetry.recordWraithRetarget(),
      onSummon: () => {
        this.run.telemetry.recordAllyRaised();
        const perAllyPct = summonedMaxHpPct();
        const bonus =
          summonMaxHpBonus() + (playerTuning().maxHp * perAllyPct) / 100;
        if (bonus <= 0) return;
        const body = this.run.player.damageable;
        body.maxHp += bonus;
        body.hp = Math.min(body.maxHp, body.hp + bonus);
      },
      onAllyDeath: () => {
        this.run.telemetry.recordAllyLost();
        dropSummonedMaxHp(1);
        noteAllyDeath(this.run.player.damageable.maxHp);
      },
      onAlliesCleared: dropSummonedMaxHp,
      onAllyHit: (allyId) => noteAllyHit(allyId),
      bounds: () => this.physics.world.bounds,
    });
    this.run.allies.spawnNight();
    setPlayerDamagedEnemySink((enemyId) =>
      this.run.allies?.notePlayerDamaged(enemyId),
    );
    setSpellVampSink({
      ratePct: () => {
        const body = this.run.player.damageable;
        return (
          gearSpellVampPct() +
          requiemSpellVampPct() +
          coinHeadsSpellVampPct() +
          lowHpSpellVampPct(body.hp, body.maxHp)
        );
      },
      heal: (n) => applyHealAmount(this.run.player.damageable, n),
    });
    // Physical proc damage pays lifesteal through DamageSystem, not gearProcs.
    setLifeStealSink({
      healHit: (damage) => {
        const body = this.run.player.damageable;
        const heal = takeLifestealHeal(
          damage,
          talentLifestealScale(body.hp, body.maxHp),
        );
        if (heal > 0) {
          const beforeHp = body.hp;
          applyHealAmount(body, heal);
          noteLifeStealHeal(body.hp - beforeHp);
        }
      },
    });
    setLifeStealHealSink((healed) =>
      this.run.telemetry.recordLifesteal(healed),
    );
    this.run.leaveEndlessBtn = hud.leaveEndlessBtn;
    this.minimap = hud.minimap;
    this.minimapLayout = hud.minimapLayout;
    this.run.stick = hud.stick;
    this.uiBlockers = hud.uiBlockers;
    this.hudSetChromeVisible = hud.setHudChromeVisible;
    this.hudSetGroundAim = hud.setGroundAim;
    this.consumables?.destroy();
    this.consumables = new DefenseConsumables({
      scene: this,
      save: this.run.save,
      player: this.run.player,
      potionBtn: hud.potionBtn,
      bombBtn: hud.bombBtn,
      enemyTargets: () => this.enemyTargets(),
      focusEnemyId: () => this.run.targeting?.focusEnemyId ?? null,
      enemySpellStatus: () => this.run.enemySpellStatus,
      wu: (n) => this.wu(n),
      flashNova: (x, y, r, def) => this.combat.flashNova(x, y, r, def),
      registerWorldDraw: (go) => this.registerWorldDraw(go),
      registerUiDraw: world.registerUiDraw,
      canAct: () => this.run.playerCanAct && this.scene.isActive(),
    });
    this.refreshModeToggle = hud.refreshModeToggle;

    this.targetIndicator = new TargetIndicator(this);
    this.registerWorldDraw(this.targetIndicator.worldRoot());
    this.run.targeting = new DefenseTargeting({
      scene: this,
      registry: this.registry,
      scale: this.scale,
      input: this.input,
      player: this.run.player,
      getEnemies: () => this.run.enemies,
      targetIndicator: this.targetIndicator,
      uiBlockers: this.uiBlockers,
      safe: this.run.safe,
      wu: (n) => this.wu(n),
    });
    this.run.groundReticle = new GroundTargetReticle(this);
    this.registerWorldDraw(this.run.groundReticle.worldGraphics());
    this.spellDirector = new DefenseSpellDirector(this.run);
    wireFrostArmorDefense(this.run, this.run);
    this.frameHost = {
      scene: this,
      run: this.run,
      combat: this.combat,
      spellDirector: this.spellDirector,
      navGrid: () => this.getNavGrid(),
      wu: (n) => this.wu(n),
      onWeaponHit: (enemyId, damage, source) =>
        this.onWeaponHit(enemyId, damage, source),
      onMeleeSwingLanded: () =>
        applyTalentMeleeSwing({
          reduceSpellCooldowns: (ms) =>
            this.run.spellCaster.reduceCooldowns(ms),
        }),
      enemyTarget: (e) => defenseEnemyTarget(e, (n) => this.wu(n)),
      enemyTargets: () => this.enemyTargets(),
      registerWorldDraw: (go) => this.registerWorldDraw(go),
    };
    this.run.structures?.attachCombat({
      targets: () => this.run.enemyTargetCache,
      hurt: (id, amount, damageType, delivery, sourceId) => {
        const target = this.run.enemyTargetCache.find((t) => t.id === id);
        if (target?.damageable.alive) {
          applyDamage(
            target.damageable,
            structureHit(amount, damageType, delivery, { sourceId }),
          );
        }
      },
      // Structure slows ignore the hero's slow-strength talents.
      slow: (id, fraction, ms) =>
        this.run.enemySpellStatus.applySlow(id, fraction, ms, { raw: true }),
      wu: (n) => this.wu(n),
      playerProjectiles: () => this.run.projectiles,
      heroSwingHits: (x, y, r) => this.run.player.meleeSwingHitsCircle(x, y, r),
      wallY: () => northWallAttackY(this.registry),
      fireTurretShot: (uid, shot, rangePx) =>
        fireTurretShot(
          {
            scene: this,
            projectiles: () => this.run.projectiles,
            wu: (n) => this.wu(n),
            registerWorldDraw: (go) => this.registerWorldDraw(go),
            nextId: this.run.nextPlayerProjectileId,
          },
          uid,
          shot,
          rangePx,
        ),
    });
    this.debugOverlays = new DefenseDebugOverlays({
      scene: this,
      run: this.run,
      navGrid: () => this.getNavGrid(),
      wu: (n) => this.wu(n),
      registerWorldDraw: this.registerWorldDraw,
      registerUiDraw: this.registerUiDraw,
    });
    for (const go of this.run.castBar.worldRoots()) {
      this.registerWorldDraw(go);
    }
    this.input.on("pointerup", this.onPointerUpBound);
    this.input.on("pointerdown", this.onPointerDownBound);
    this.input.on("pointermove", this.onPointerMoveBound);

    this.events.on(INPUT_MODALITY_CHANGED, this.onInputModalityChanged);
    this.game.events.on(DEBUG_MENU_CLOSE, this.onDebugMenuClose);

    // A night started before Town's gate settled (a debug or API start) has no
    // field art yet: wait for it instead of spawning enemies with no texture.
    // A ready night arms here and now.
    startDefenseSpawnPlanWhenReady(
      {
        scene: this,
        store,
        wave,
        endless,
        wavePlanner,
        progress: this.waveProgress,
        setSpawnPlanComplete: (done) => {
          this.run.spawnPlanComplete = done;
        },
        spawnEnemyAt: (x, y, def, defId, hpOverride, wave) =>
          this.spawnEnemyAt(x, y, def, defId, hpOverride, wave),
        ensureEndlessSpawnCap: () => this.ensureEndlessSpawnCap(),
      },
      {
        isReady: () => isNightReady(this.game, store),
        ensureReady: () => ensureNightReady(this, store),
        onFailure: (error) => {
          if (!this.scene?.isActive()) return;
          reportFatal(this, {
            title: "Could not load defense",
            message: "Check your connection and try again.",
            error,
            onRetry: () => this.scene.restart(),
            onClose: () => this.scene.start("Town"),
          });
        },
      },
    );

    const saveNotice = createSaveFailureNotice(this);
    this.events.once("shutdown", () => saveNotice.destroy());

    if (isE2EEnabled()) publishDefenseE2eState(this.e2e, false);

    this.events.off("shutdown", this.onDefenseShutdown);
    this.events.once("shutdown", this.onDefenseShutdown);
  }

  override update(_time: number, delta: number): void {
    // One combat-target list per frame: projectiles, spell zones, channel ticks
    // and casts all read it instead of rebuilding it at every call.
    refreshDefenseEnemyTargets(
      this.run.enemies,
      this.run.wu,
      this.run.enemyTargetCache,
      this.run.enemyTargetPool,
    );
    // A settled end drops an armed ground spell, reticle included.
    if (!this.run.playerCanAct) this.cancelPendingGroundCast();
    const { px, py } = tickDefensePlayer(this.frameHost, delta);
    tickDefenseWorld(this.frameHost, delta, px, py);
    // Grave Pact hands its heal back a slice at a time over its window.
    const pactHeal = drainGravePactHeal(delta);
    if (pactHeal > 0) applyHealAmount(this.run.player.damageable, pactHeal);
    // Thorns is queued by the hit resolver because that resolver runs inside the
    // enemy loop; land it now that the loop is done, so any kill it causes is
    // pruned below instead of freeing a pooled shell mid-iteration.
    gearFlushDeferredHits();

    syncDefenseEnemyNameplates(this.run.enemies, this.registry);
    if (this.run.allies) {
      this.allyNameplates.sync({
        scene: this,
        allies: this.run.allies,
        maskWorldObject: (go) => this.registerWorldDraw(go),
      });
    } else {
      this.allyNameplates.clear();
    }
    this.damageNumbers.update();
    this.updateTalentFeedback();

    this.debugOverlays.draw(delta);
    this.minimap.draw(
      this.minimapLayout,
      this.run.player.sprite.x,
      this.run.player.sprite.y,
      this.run.enemies,
      this.time.now,
      this.run.structures?.minimapMarkers(),
    );

    this.run.filterDeadEnemies();
    this.run.targeting.syncFocusTarget();

    const living = this.run.enemies.length;
    this.run.spellBar.refreshCooldownOverlays();
    for (const btn of this.activeAbilityBtns) {
      btn.refresh(gearActiveCooldownRemaining(this.time.now, btn.abilityId));
    }
    this.consumables?.update(this.time.now);
    this.reviveBtn?.refresh(this.run.allies.reviveState());
    this.updateTalentTimeStop(this.time.now);
    this.updateTalentStutter(this.time.now);
    this.updateTalentSlowTrail(this.time.now);
    this.consumables?.refresh();
    if (!this.run.nightEnded) this.refreshHudText(living);

    checkDefenseRunEnd({
      endless: this.isEndlessMode(),
      nightEnded: this.run.nightEnded,
      wallHp: this.run.wallHp,
      playerHp: this.run.player.damageable.hp,
      infiniteHp: this.run.endlessInfiniteHp,
      spawnPlanComplete: this.run.spawnPlanComplete,
      livingEnemies: living,
      nightEndHold: this.run.nightEndHold,
      deltaMs: delta,
      onEndlessEnd: (reason) => this.endEndlessRun(reason),
      onNightEnd: (won, lossReason) => this.endNight(won, lossReason),
    });

    if (isE2EEnabled()) publishDefenseE2eState(this.e2e, true);
  }

  private refreshHudText(living: number): void {
    if (this.run.nightEnded) return;
    const dataStore = getDataStore(this.registry);
    const { title, subtitle } = splitHudHeader(
      this.runMode.hudHeader(this.runModeContext(dataStore)),
      this.runMode.hudSubtitle,
    );
    this.topHud.update({
      title,
      subtitle:
        this.runMode.kind === "campaign"
          ? campaignHudSubtitle(subtitle, this.run.rewardGold)
          : subtitle,
      livingEnemies: living,
      wallHp: this.run.wallHp,
      wallHpMax: Math.max(this.run.save.townWallHpMax, this.run.wallHp),
      playerHp: this.run.player.damageable.hp,
      playerHpMax: this.run.player.damageable.maxHp,
      heroTag: this.run.endlessInfiniteHp ? " ∞" : "",
      spawned: this.waveProgress.spawned,
      slain: this.waveProgress.slain,
      spawnTotal: this.waveProgress.total,
      nineLives: nineLivesState(),
    });
    this.refreshTalentBuffs();
  }

  /** Buff strip: talent and gear-ramp stacks, caps and seconds left. */
  private refreshTalentBuffs(): void {
    const now = this.time.now;
    const shadowformBuff = shadowformBuffEntry(
      this.run.shadowformEndsAt,
      this.run.shadowformStartedAt,
      now,
    );
    const frostArmorBuff = frostArmorBuffEntry(
      this.run.frostArmorEndsAt,
      this.run.frostArmorStartedAt,
      this.run.frostArmorChargesLeft,
      now,
    );
    this.talentBuffBar?.update([
      ...playerDebuffBuffEntries(this.run.playerStatus),
      ...talentBuffViews(),
      ...(shadowformBuff ? [shadowformBuff] : []),
      ...(frostArmorBuff ? [frostArmorBuff] : []),
      ...gearRampBuffViews(now),
    ]);
  }

  /**
   * Talent feedback for this frame: wind callouts, the Nine Lives save beat, a
   * turned crit and the rebuke wave, then Hold the Line's planted ring. The
   * runtime queues the events; this is the only place they are consumed.
   */
  private updateTalentFeedback(): void {
    const now = this.time.now;
    const body = this.run.player?.sprite;
    this.talentFx?.update(
      now,
      body ? { x: body.x, y: body.y } : null,
      holdTheLineRing(),
      stillnessRamp(),
    );
    if (!body) return;
    const x = body.x;
    const y = body.y - 42;
    for (const event of drainTalentHudEvents()) {
      switch (event.kind) {
        case "wind":
          this.topHud.pulseHero(now);
          this.talentFx?.showCallout(
            x,
            y,
            `${event.label} — ${Math.round(event.healPct)}`,
            "#9fe3a0",
            now,
          );
          break;
        case "saved":
          this.talentFx?.savedBeat(now);
          this.talentFx?.showCallout(x, y - 30, "SAVED", "#a8d8ff", now);
          break;
        case "critTurned":
          this.talentFx?.showCallout(x, y, "CRIT TURNED", "#cdbf9f", now);
          break;
        case "rebuke":
          this.talentFx?.showCallout(x, y, "REBUKE", "#ffe9a8", now);
          break;
        case "staticSurge":
          this.talentFx?.chargeBurst(now);
          break;
      }
    }
  }

  /** Powder Keg: a crit leaves a keg that blows after its fuse. */
  private spawnPowderKeg(targetId: string): void {
    const keg = talentCombatAbilities().powderKeg;
    if (!keg) return;
    const target = this.run.enemyTargetCache.find((e) => e.id === targetId);
    if (!target) return;
    const x = target.x;
    const y = target.y;
    const def: SpellDefinition = {
      id: "powder_keg",
      name: "Powder Keg",
      shortLabel: "Powder Keg",
      mechanicType: "blast",
      castableInDefense: false,
      implementationPhase: 0,
      cooldownMs: 0,
      channelMs: 0,
      baseDamage: keg.damage,
      blastRadiusWu: keg.radiusWu,
      blastKnockbackWu: 0,
      damageType: "fire",
      onHit: {},
      iconFile: "",
    };
    let sprite: Phaser.GameObjects.Image | null = null;
    if (this.textures.exists(COMBAT_FX_TEXTURE.spellPowderKeg)) {
      sprite = this.add
        .image(x, y, COMBAT_FX_TEXTURE.spellPowderKeg)
        .setDepth(DEFENSE_RENDER_DEPTH.projectile);
      this.registerWorldDraw(sprite);
      // One pulse every half second (250 ms out, 250 ms back).
      this.tweens.add({
        targets: sprite,
        scale: 1.12,
        duration: 250,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
    this.time.delayedCall(keg.fuseMs, () => {
      sprite?.destroy();
      if (this.run.nightEnded) return;
      applySpellBlastAt(
        this,
        x,
        y,
        def,
        this.enemyTargets(),
        gearSpellDamageMult(def) * gearBombDamageMult(),
        this.run.enemySpellStatus,
      );
      showArcBombDetonationFx(
        this,
        x,
        y,
        this.wu(keg.radiusWu),
        this.registerWorldDraw,
      );
    });
  }

  /**
   * Wager: the coin's heads window or cut, shown over the player. One label is
   * kept and re-floated on every flip, so a crit build pays no text churn.
   */
  private showCoinFlip(heads: boolean, jackpotGold = 0): void {
    if (this.run.nightEnded || !talentCombatAbilities().coin) return;
    let label = this.coinCue;
    if (!label?.active) {
      label = this.add
        .text(0, 0, "", {
          fontFamily: "monospace",
          fontSize: `${Math.round(this.wu(9))}px`,
          color: "#8ef2b0",
          stroke: "#000000",
          strokeThickness: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(DEFENSE_RENDER_DEPTH.projectile);
      this.registerWorldDraw(label);
      this.coinCue = label;
    }
    const pct = Math.round(wagerCoinPct(heads));
    const jackpot = jackpotGold > 0 ? ` · +${jackpotGold}g` : "";
    this.tweens.killTweensOf(label);
    label
      .setText(heads ? `HEADS +${pct}%${jackpot}` : `TAILS −${pct}%`)
      .setColor(heads ? "#8ef2b0" : "#ff9d8a")
      .setPosition(
        this.run.player.sprite.x,
        this.run.player.sprite.y - this.wu(40),
      )
      .setAlpha(1);
    this.tweens.add({
      targets: label,
      y: label.y - this.wu(24),
      alpha: 0,
      duration: 900,
      ease: "Quad.easeOut",
    });
  }

  /** Stopped Clock: on a timer, nearby enemies and their shots stop dead. */
  private updateTalentTimeStop(now: number): void {
    const stop = talentCombatAbilities().timeStop;
    if (!stop || this.run.nightEnded) {
      this.timeStopReadyAt = 0;
      return;
    }
    if (this.timeStopReadyAt <= 0) {
      this.timeStopReadyAt = now + stop.cooldownMs;
      return;
    }
    if (now < this.timeStopReadyAt) return;
    this.timeStopReadyAt = now + stop.cooldownMs;
    const px = this.run.player.sprite.x;
    const py = this.run.player.sprite.y;
    const radius = this.wu(stop.radiusWu);
    for (const target of this.enemyTargets()) {
      if (!target.damageable.alive) continue;
      const distance = Phaser.Math.Distance.Between(px, py, target.x, target.y);
      if (distance > radius + target.radius) continue;
      this.run.enemySpellStatus.applyStun(target.id, stop.stunMs);
    }
    for (const projectile of this.run.enemyProjectiles) {
      const distance = Phaser.Math.Distance.Between(
        px,
        py,
        projectile.sprite.x,
        projectile.sprite.y,
      );
      if (distance > radius) continue;
      const body = projectile.sprite.body as Phaser.Physics.Arcade.Body;
      projectile.frozenVx = body.velocity.x;
      projectile.frozenVy = body.velocity.y;
      projectile.frozenUntilMs = now + stop.stunMs;
      body.setVelocity(0, 0);
    }
    this.combat.flashNova(px, py, radius, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
    });
  }

  /** Stutter: on a timer, every spell cooldown clears with a pulse at the player. */
  private updateTalentStutter(now: number): void {
    const pulse = talentCombatAbilities().cooldownReset;
    if (!pulse || this.run.nightEnded) {
      this.stutterReadyAt = 0;
      return;
    }
    if (this.stutterReadyAt <= 0) {
      this.stutterReadyAt = now + pulse.cooldownMs;
      return;
    }
    if (now < this.stutterReadyAt) return;
    this.stutterReadyAt = now + pulse.cooldownMs;
    this.run.spellCaster.resetCooldowns();
    gearResetActiveCooldown();
    this.consumables?.resetCooldowns();
    this.combat.flashNova(
      this.run.player.sprite.x,
      this.run.player.sprite.y,
      this.wu(100),
      {
        blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
        startAlpha: 0.95,
        durationMs: 360,
        scaleEnd: 1.35,
      },
    );
  }

  /** Echo Step: moving leaves slowing ground behind the player. */
  private updateTalentSlowTrail(now: number): void {
    const trail = talentCombatAbilities().slowTrail;
    if (!trail || this.run.nightEnded) {
      this.clearSlowTrail();
      return;
    }
    const px = this.run.player.sprite.x;
    const py = this.run.player.sprite.y;
    const body = this.run.player.sprite.body as Phaser.Physics.Arcade.Body;
    const moving = Math.hypot(body.velocity.x, body.velocity.y) > 1;
    const radius = this.wu(trail.radiusWu) * aoeRadiusMult();
    if (moving && now >= this.nextTrailDropAt) {
      this.nextTrailDropAt = now + trail.dropMs;
      const sprite = this.slowTrailMarker(px, py, radius);
      if (sprite) this.registerWorldDraw(sprite);
      this.slowTrailDots.push({
        x: px,
        y: py,
        expiresAt: now + trail.lifeMs,
        sprite,
      });
    }
    const targets = this.enemyTargets();
    for (let i = this.slowTrailDots.length - 1; i >= 0; i--) {
      const dot = this.slowTrailDots[i]!;
      if (now >= dot.expiresAt) {
        dot.sprite?.destroy();
        this.slowTrailDots.splice(i, 1);
        continue;
      }
      // The marker thins out as its slow runs out.
      const life = trail.lifeMs > 0 ? (dot.expiresAt - now) / trail.lifeMs : 0;
      dot.sprite?.setAlpha(
        KAIROS_TRAIL_FX_ALPHA *
          (SLOW_TRAIL_FADE_FLOOR + (1 - SLOW_TRAIL_FADE_FLOOR) * life),
      );
      for (const target of targets) {
        if (!target.damageable.alive) continue;
        const distance = Phaser.Math.Distance.Between(
          dot.x,
          dot.y,
          target.x,
          target.y,
        );
        if (distance > radius + target.radius) continue;
        this.run.enemySpellStatus.applySlow(
          target.id,
          trail.slowPct / 100,
          250,
        );
      }
    }
  }

  /**
   * One Echo Step ground marker: the frost-patch loop, or null while the
   * deferred FX batch that loads its sheet is still in flight. The slow itself
   * never waits for the art.
   */
  private slowTrailMarker(
    x: number,
    y: number,
    radius: number,
  ): Phaser.GameObjects.Sprite | null {
    if (!this.textures.exists(KAIROS_TRAIL_FX_KEY)) return null;
    const { size, offsetY } = kairosTrailSpriteGeometry(radius);
    return this.add
      .sprite(x, y + offsetY, KAIROS_TRAIL_FX_KEY)
      .setDisplaySize(size, size)
      .setAlpha(KAIROS_TRAIL_FX_ALPHA)
      .setTint(KAIROS_TRAIL_FX_TINT)
      .setDepth(DEFENSE_RENDER_DEPTH.groundDecal + 1)
      .play({
        key: KAIROS_TRAIL_FX_ANIM,
        // Each dot starts on its own frame, so the crystals do not glint in
        // step down the trail.
        startFrame: Phaser.Math.Between(0, KAIROS_TRAIL_FX_FRAME_COUNT - 1),
      });
  }

  /** Drop every trail dot (night over, scene shutdown). */
  private clearSlowTrail(): void {
    for (const dot of this.slowTrailDots) dot.sprite?.destroy();
    this.slowTrailDots.length = 0;
    this.nextTrailDropAt = 0;
  }

  /** Stolen Frame: an ignored hit is thrown back, scaled by spell power. */
  private reflectTalentHit(
    attackerId: string,
    amount: number,
    stunMs: number,
  ): void {
    const target = this.run.enemies.find((e) => e.id === attackerId);
    if (!target?.damageable.alive) return;
    // Arcane reflect: a cause of its own, still magic, so it pays spell vamp.
    applyDamage(
      target.damageable,
      playerReflectHit(amount * gearSpellDamageMult(), "arcane"),
    );
    if (!target.damageable.alive) return;
    this.run.enemySpellStatus.applyStun(target.id, stunMs);
    this.combat.flashNova(target.sprite.x, target.sprite.y, this.wu(30), {
      blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
    });
  }

  /** Kairos' Due: stun the target, then everyone in a line behind it. */
  private stunTalentLine(
    targetId: string,
    stunMs: number,
    widthWu: number,
    lengthWu: number,
  ): void {
    const target = this.run.enemies.find((e) => e.id === targetId);
    if (!target) return;
    this.run.enemySpellStatus.applyStun(target.id, stunMs);
    const px = this.run.player.sprite.x;
    const py = this.run.player.sprite.y;
    const dx = target.sprite.x - px;
    const dy = target.sprite.y - py;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const halfWidth = this.wu(widthWu) / 2;
    const reach = this.wu(lengthWu);
    for (const enemy of this.enemyTargets()) {
      if (enemy.id === targetId || !enemy.damageable.alive) continue;
      const ex = enemy.x - target.sprite.x;
      const ey = enemy.y - target.sprite.y;
      const along = ex * nx + ey * ny;
      if (along <= 0 || along > reach) continue;
      const across = Math.abs(ex * ny - ey * nx);
      if (across > halfWidth + enemy.radius) continue;
      this.run.enemySpellStatus.applyStun(enemy.id, stunMs);
    }
  }

  /**
   * Gambler's Edge: a melee crit's bleed, spread evenly over its window as a
   * physical DoT (so it pays lifesteal, not spell vamp). It uses the bleed
   * channel, so it never takes the tick from a fire DoT and turns off
   * Fury of Flames rank 1.
   */
  private applyBleed(targetId: string, totalDamage: number, ms: number): void {
    if (totalDamage <= 0 || ms <= 0) return;
    if (!this.run.enemies.some((e) => e.id === targetId)) return;
    this.run.enemySpellStatus.applyBleed(
      targetId,
      (totalDamage * dotDamageMult() * 1000) / ms,
      ms,
      "gamblers_edge_bleed",
    );
  }

  /** Bone Guard: how many enemies stand within `rangeWu` of the player? */
  private talentEnemiesInRange(rangeWu: number): number {
    const px = this.run.player.sprite.x;
    const py = this.run.player.sprite.y;
    const reach = this.wu(rangeWu);
    let count = 0;
    for (const target of this.enemyTargets()) {
      if (Math.hypot(target.x - px, target.y - py) <= reach) count += 1;
    }
    return count;
  }

  /** Fury of Flames: is the enemy inside melee reach plus `extraWu`? */
  private talentEnemyInMeleeRange(enemyId: string, extraWu: number): boolean {
    const enemy = this.run.enemies.find((e) => e.id === enemyId);
    if (!enemy) return false;
    const reach = this.wu(playerTuning().meleeStrikeRangeWu + extraWu);
    return (
      Phaser.Math.Distance.Between(
        this.run.player.sprite.x,
        this.run.player.sprite.y,
        enemy.sprite.x,
        enemy.sprite.y,
      ) <= reach
    );
  }

  /**
   * Burning Effigy: a fire or shadow spell leaves its target burning as fire
   * for a share of the hit, spread over the window as a DoT.
   */
  private applySpellBurn(
    targetId: string,
    totalDamage: number,
    ms: number,
  ): void {
    if (totalDamage <= 0 || ms <= 0) return;
    if (!this.run.enemies.some((e) => e.id === targetId)) return;
    this.run.enemySpellStatus.applyDot(
      targetId,
      (totalDamage * dotDamageMult() * 1000) / ms,
      ms,
      "fire",
      "burning_effigy",
      "talent",
    );
  }

  /**
   * Burning Effigy: the burn's death blast. The damage lands at once; the
   * procedural purple circle stays for 0.3 s and fades, so the blast is seen
   * even though it has already been paid.
   */
  private detonateBurn(
    targetId: string,
    damage: number,
    radiusWu: number,
  ): void {
    const cached = this.run.enemyTargetCache.find((e) => e.id === targetId);
    const sprite = this.run.enemies.find((e) => e.id === targetId)?.sprite;
    const x = cached?.x ?? sprite?.x;
    const y = cached?.y ?? sprite?.y;
    if (x === undefined || y === undefined) return;
    const radius = this.wu(radiusWu);
    const blast = this.add
      .circle(x, y, radius, 0x8b4fd6, 0.4)
      .setStrokeStyle(Math.max(2, radius * 0.06), 0xc79bff, 0.9)
      .setDepth(DEFENSE_RENDER_DEPTH.projectile);
    this.registerWorldDraw(blast);
    this.tweens.add({
      targets: blast,
      alpha: 0,
      scale: 1.15,
      duration: 300,
      ease: "Quad.easeOut",
    });
    // The scene clock owns the removal, so the circle is gone after 0.3 s even
    // if the fade tween is paused (a scene restart mid-blast, for example).
    this.time.delayedCall(300, () => blast.destroy());
    if (damage <= 0) return;
    for (const enemy of this.enemyTargets()) {
      if (!enemy.damageable.alive) continue;
      if (Math.hypot(enemy.x - x, enemy.y - y) > radius + enemy.radius) {
        continue;
      }
      applyDamage(
        enemy.damageable,
        playerTalentHit(damage, "shadow", "blast", {
          sourceId: "burning_effigy",
        }),
      );
    }
  }

  /**
   * Free-cast talents: resolve a spell with no cast, no cooldown and no cost.
   * Returns false when nothing cast, so the caller can try again.
   */
  private castTalentFreeSpell(spellId: string, radiusMult = 1): boolean {
    if (this.run.nightEnded || !this.run.playerCanAct) return false;
    const def = spellById(spellId);
    if (!def) return false;
    // A widened cast (Borrowed Time's nova) is the same spell definition with a
    // bigger blast, so the telegraph, the FX and the hit area stay in step.
    const widened =
      radiusMult > 1 && def.blastRadiusWu !== undefined
        ? { ...def, blastRadiusWu: def.blastRadiusWu * radiusMult }
        : def;
    this.spellDirector.resolveSpellEffect(widened);
    return true;
  }

  /** Ignite: a spell crit burns until the target dies. */
  private applyIgnite(targetId: string, dps: number): void {
    const status = this.run.enemySpellStatus;
    if (!this.run.enemies.some((e) => e.id === targetId)) return;
    status.applyDot(
      targetId,
      dps * dotDamageMult(),
      Number.MAX_SAFE_INTEGER,
      "fire",
      "ignite",
      "talent",
    );
  }

  /** Tap-to-use gear ability (rally: heal + attack speed). */
  private useActiveAbility(abilityId: string): void {
    if (!this.run.playerCanAct || this.run.player.damageable.hp <= 0) return;
    gearUseActiveAbility(this.time.now, this.run.player.damageable, abilityId);
  }

  private spellDirector!: DefenseSpellDirector;
  private runMode: DefenseRunModeStrategy = defenseRunModeStrategy("campaign");

  onSpellCastRequest(spellId: string): void {
    if (!this.run.playerCanAct) return;
    // A short spell-bar tap arms on press; clear that arm before auto-casting.
    if (this.run.pendingGroundCast) this.cancelPendingGroundCast();
    const dir = this.run.stick.getDirection();
    this.spellDirector.onSpellCastRequest(spellId, dir.x, dir.y);
  }

  /** Press on a ground spell: arm the reticle and track this pointer. Does not cast. */
  onGroundCastArm(spellId: string, pointer: Phaser.Input.Pointer): void {
    if (!this.run.playerCanAct) return;
    this.spellDirector.armGroundCast(spellId);
    if (this.run.pendingGroundCast !== spellId) return;
    this.groundAimCtl.onPointerDown(pointer);
  }

  cancelPendingGroundCast(): void {
    if (!this.run.pendingGroundCast) return;
    this.run.pendingGroundCast = null;
    this.run.groundAim = null;
    this.groundAimCtl.clearGesture();
    this.run.groundReticle?.hide();
  }

  private beginSpellCast(
    spellId: string,
    stickX?: number,
    stickY?: number,
  ): void {
    const dir = this.run.stick.getDirection();
    this.spellDirector.beginSpellCast(
      spellId,
      "manual",
      stickX ?? dir.x,
      stickY ?? dir.y,
    );
  }

  onScreenTap(pointer: Phaser.Input.Pointer): void {
    if (blocksBaseLayerInput(this)) return;
    if (this.run.pendingGroundCast) {
      // A tap can no longer confirm an armed ground spell once play is over.
      if (!this.run.playerCanAct) {
        this.cancelPendingGroundCast();
        return;
      }
      const aimGesture = this.groundAimCtl.isAimGesture(pointer);
      this.run.stick.tryConsumeTap(pointer);
      if (!aimGesture && this.run.targeting.isPointerOverUi(pointer)) return;
      if (!aimGesture) return;
      const action = this.groundAimCtl.resolveRelease(pointer);
      if (action === "confirm") this.groundAimCtl.confirm(pointer);
      else if (action === "cancel") this.cancelPendingGroundCast();
      return;
    }
    const tapResult = this.run.stick.tryConsumeTap(pointer);
    if (this.run.targeting.isPointerOverUi(pointer)) return;
    if (this.run.targeting.focusSelectLockMs > 0) return;
    if (tapResult.kind === "drag") return;

    const screenX = tapResult.kind === "tap" ? tapResult.x : pointer.x;
    const screenY = tapResult.kind === "tap" ? tapResult.y : pointer.y;

    const world = cameraWorldPoint(this.cameras.main, screenX, screenY);
    const pick = this.run.targeting.findEnemyNearWorldPoint(world.x, world.y);
    if (showTouchInput(this.registry)) {
      this.run.focusTapFlash = {
        screenX,
        screenY,
        worldX: world.x,
        worldY: world.y,
        picked: pick !== null,
        pickRadiusWorld: this.wu(playerTuning().targetTapRadiusWu),
        ageMs: 0,
      };
    }
    this.run.targeting.trySelectEnemyAt(world.x, world.y);
  }

  private openDebugMenu(): void {
    openDebugMenuFromHost(this, {
      beforeLaunch: () => this.setHudChromeVisible(false),
    });
  }

  /** @internal E2E / tests — same path as the Return to town HUD button. */
  e2eReturnToTown(): void {
    this.transitionToTown();
  }

  /** @internal E2E — FX frame captures hide combat HUD chrome. */
  e2eSetHudChromeVisible(visible: boolean): void {
    this.setHudChromeVisible(visible);
    const summary = this.run.nightSummary;
    if (summary && !visible) {
      summary.e2eHideForCapture();
    }
  }

  /**
   * @internal Scene tests re-seed `Math.random` each case while Phaser Text
   * canvas texture keys do not; dropping floaters avoids duplicate-key crashes.
   */
  damageNumbersResetForTests(): void {
    this.damageNumbers.destroy();
  }

  private transitionToTown(): void {
    transitionDefenseToTown(this);
  }

  private nightEndContext() {
    return defenseNightEndContext({
      scene: this,
      run: this.run,
      hudText: this.hudText,
      topHud: this.topHud,
      registerUiDraw: (go) => this.registerUiDraw(go),
      onReturnToTown: () => this.transitionToTown(),
    });
  }

  /** Combat targets for this frame (rebuilt once per `update`). */
  private enemyTargets() {
    return this.run.enemyTargetCache;
  }

  refreshModeToggle!: (mode: AttackMode) => void;

  private ensureEndlessSpawnCap(): void {
    ensureEndlessSpawnCap({
      selections: this.run.endlessSelections,
      nightEnded: this.run.nightEnded,
      store: getDataStore(this.registry),
      enemies: this.run.enemies,
      e2e: isE2EEnabled(),
      registry: this.registry,
      spawnEnemyAt: (x, y, def, defId) => this.spawnEnemyAt(x, y, def, defId),
    });
  }

  private scheduleEndlessRespawn(): void {
    if (!this.isEndlessMode() || this.run.nightEnded) return;
    this.time.delayedCall(0, () => this.ensureEndlessSpawnCap());
  }

  private enemySpawnerHost() {
    return defenseEnemySpawnerHost({
      scene: this,
      store: getDataStore(this.registry),
      run: this.run,
      enemyGroup: this.enemyGroup,
      damageNumbers: this.damageNumbers,
      registerWorldDraw: (go) => this.registerWorldDraw(go),
      onRemovedFromPlay: () => this.scheduleEndlessRespawn(),
    });
  }

  spawnEnemyAt(
    x: number,
    y: number,
    def?: EnemyDef,
    defId = "grunt",
    hpOverride?: number,
    wave: number | null = null,
  ): void {
    this.waveProgress.spawned += 1;
    // Dust where the enemy steps on, so a spawn is visible before the sprite is.
    spawnEnemySpawnFx(this, x, y, (go) => this.registerWorldDraw(go));
    spawnDefenseEnemyAt(
      this.enemySpawnerHost(),
      x,
      y,
      def,
      defId,
      hpOverride,
      wave,
    );
  }

  leaveTrainingRun(): void {
    if (this.run.nightEnded) return;
    this.runMode.leave(this.runModeContext());
  }

  endEndlessRun(reason: "quit" | "player" | "wall"): void {
    if (this.run.nightEnded) return;
    runDefenseEndlessNightEnd(this.nightEndContext(), reason);
  }

  endNight(won: boolean, lossReason?: CampaignNightLossReason): void {
    if (this.run.nightEnded) return;
    this.runMode.endNight(this.runModeContext(), won, lossReason);
  }

  private runModeContext(
    store = getDataStore(this.registry),
  ): DefenseRunModeContext {
    return {
      run: this.run,
      store,
      progress: this.waveProgress,
      nightEnd: () => this.nightEndContext(),
    };
  }

  /**
   * E2E hooks (`installE2E*`): every `defenseSceneE2e*` helper bound to this
   * scene, e.g. `scene.e2e.enemyCount()`. See `DefenseSceneE2EHost.ts`.
   */
  get e2e(): DefenseSceneE2eHost | null {
    this.e2eHost ??= createRegisteredDefenseSceneE2eHost(this);
    return this.e2eHost;
  }

  private e2eHost: DefenseSceneE2eHost | null = null;
}

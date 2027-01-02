import {
  applyDamage,
  playerReflectHit,
  playerTalentHit,
} from "../combat/rules/DamageSystem";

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
} from "../config";
import type { EnemyDef } from "../core/data/DataStore";
import { activeWallDefenseTierNames } from "../systems/wallDefenses";

import { applyWeaponHitEffects } from "../gear/gearProcs";
import { showArcBombDetonationFx } from "../combat/fx/ArcBombDetonationFx";
import { destroyBattlefieldDecals } from "../combat/fx/BattlefieldDecals";
import { playMusic, stopMusic } from "../audio/music";
import { SettingsOverlay } from "../ui/panels/SettingsOverlay";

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
} from "../gear/gearRuntime";
import type { ActiveAbilityButton } from "../ui/hud/ActiveAbilityButton";
import {
  applyTalentWeaponHit,
  clearCrushingBlows,
} from "./defense/talentWeaponHits";
import {
  drainTalentHudEvents,
  holdTheLineRing,
  nineLivesState,
  setTalentPlayer,
  setTalentSceneHooks,
  stillnessRamp,
  talentCombatAbilities,
  wagerCoinPct,
} from "../talents/talentCombat";
import { drainGravePactHeal } from "../talents/talentBoneChoir";
import type { TalentBuffBar } from "../ui/hud/talentBuffBar";
import { combatBuffEntries } from "../ui/hud/combatBuffBar";
import { clearFrostArmorDefense } from "./defense/frostArmorDefense";
import type { TalentHudFx } from "./defense/TalentHudFx";
import {
  applyHealAmount,
  applySpellBlastAt,
} from "../combat/rules/SpellEffects";
import { clearSpellVampSink } from "../combat/rules/spellVamp";
import {
  clearLifeStealSink,
  setLifeStealHealSink,
} from "../combat/rules/lifeSteal";
import { setPlayerHitGuardSink } from "../combat/rules/DamageSystem";

import { setPlayerDamagedEnemySink } from "../combat/rules/allyAggro";

import { DefenseAllyNameplates } from "./defense/DefenseAllyNameplates";
import type { AllyReviveButton } from "../ui/hud/AllyReviveButton";
import type { AllySquadOrderButton } from "../ui/hud/AllySquadOrderButton";
import { normalizeAllySquadOrder } from "../core/save/allySquadOrder";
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

import { worldUnit } from "../config/worldScale";
import type { DefenseConsumables } from "./defense/DefenseConsumables";
import { buildNavGrid, type NavGrid } from "../pathfinding/grid";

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

import type { TouchButtonHandle } from "../ui/touch/touchButton";
import type { PlateToggle } from "../ui/hud/combatPlateToggle";
import type { TargetIndicator } from "../ui/hud/TargetIndicator";

import { cameraWorldPoint } from "../ui/layout/screenLayout";
import type {
  DefenseMinimap,
  defenseMinimapLayout,
} from "../ui/hud/defenseMinimap";
import { isE2EEnabled } from "../e2e/e2eMode";

import type { DefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { createRegisteredDefenseSceneE2eHost } from "./defense/defenseSceneE2eHook";
import { DefenseRunState } from "./defense/DefenseRunState";
import {
  type DefenseRunModeContext,
  type DefenseRunModeStrategy,
  defenseRunModeStrategy,
} from "./defense/DefenseRunModes";
import { spawnDefenseEnemyAt } from "./defense/DefenseEnemySpawner";
import {
  checkDefenseRunEnd,
  runDefenseEndlessNightEnd,
  transitionDefenseToTown,
} from "./defense/DefenseNightEnd";
import type { CampaignNightLossReason } from "../systems/nightEndMessaging";
import { effectiveWallHpMax } from "../systems/applyNightBuffMods";

import type { DamageNumberFx } from "../combat/fx/DamageNumberFx";
import { syncDefenseEnemyNameplates } from "./defense/DefenseEnemyTick";
import { spawnEnemySpawnFx } from "../combat/fx/ImpactDebrisFx";
import type { DefenseSpellDirector } from "./defense/DefenseSpellDirector";
import { DefensePlayerCombat } from "./defense/DefensePlayerCombat";
import {
  DefenseGroundAim,
  syncDefenseGroundAimModality,
} from "./defense/DefenseGroundAim";
import { ensureEndlessSpawnCap } from "./defense/DefenseEndlessSpawn";
import {
  destroyDefenseSceneObjects,
  syncDefenseBaseInput,
} from "./defense/DefenseSceneLifecycle";
import { getDataStore } from "../core/registryKeys";
import type { DefenseDebugOverlays } from "./defense/DefenseDebugOverlays";
import { FxHitboxOverlay } from "../debug/FxHitboxOverlay";
import { fxHitboxOverlayEnabled } from "../debug/fxHitboxOverlayFlag";

import type { DefenseWaveProgress } from "./defense/DefenseSpawnPlan";
import {
  type DefenseFrameHost,
  tickDefensePlayer,
  tickDefenseWorld,
} from "./defense/DefenseFrameTick";
import {
  refreshDefenseEnemyTargets,
  solidBlocks,
} from "./defense/DefenseEnemyTargets";
import {
  defenseEnemySpawnerHost,
  defenseNightEndContext,
  publishDefenseE2eState,
} from "./defense/DefenseSceneHosts";
import { DefenseHitFeel } from "./defense/DefenseHitFeel";
import { runNightSetup, type NightHandles } from "./defense/DefenseSceneSetup";

/** After a structure falls, other enemies' replans spread over this many slots... */
const FALL_REPLAN_STAGGER_SLOTS = 8;
/** ...this many ms apart (about one frame each). */
const FALL_REPLAN_STAGGER_STEP_MS = 16;

/** Echo Step marker alpha at the end of a dot's life, as a share of full. */
const SLOW_TRAIL_FADE_FLOOR = 0.35;

/**
 * The night scene. It owns the run state and wires the modules; the startup
 * steps live in `DefenseSceneSetup`. The members marked `@internal` are the
 * surface that module reads, so keep that surface small.
 */
export class DefenseScene extends Phaser.Scene {
  private hudText!: Phaser.GameObjects.Text;
  private topHud!: DefenseTopHud;
  /** @internal Surface read by `DefenseSceneSetup`. */
  readonly waveProgress: DefenseWaveProgress = {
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
  private navGrid!: NavGrid;
  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Solid structures that fell since the nav grid was last rebuilt. */
  fallenStructureUids = new Set<string>();
  /** Rock footprints only; structures enter the nav grid separately. */
  private rockBlockers: DefenseObstacleRect[] = [];
  private debugOverlays!: DefenseDebugOverlays;
  private fxHitboxes: FxHitboxOverlay | null = null;
  private targetIndicator!: TargetIndicator;
  debugBtn!: TouchButtonHandle;
  settingsBtn!: TouchButtonHandle;
  private settingsOverlay: SettingsOverlay | null = null;
  potionBtn?: TouchButtonHandle;
  bombBtn?: TouchButtonHandle;
  private activeAbilityBtns: ActiveAbilityButton[] = [];
  /** @internal Surface read by `DefenseSceneSetup`. */
  onPointerUpBound = (p: Phaser.Input.Pointer) => this.onScreenTap(p);
  /** @internal Surface read by `DefenseSceneSetup`. */
  onPointerDownBound = (p: Phaser.Input.Pointer) =>
    this.groundAimCtl.onPointerDown(p);
  /** @internal Surface read by `DefenseSceneSetup`. */
  onPointerMoveBound = (p: Phaser.Input.Pointer) =>
    this.groundAimCtl.onPointerMove(p);
  private setHudChromeVisible = (visible: boolean): void => {
    this.hudSetChromeVisible?.(visible);
    if (visible) this.consumables?.refresh(true);
  };
  private consumables: DefenseConsumables | null = null;
  /** Gravecall's charge button (null until the node is learned). */
  private reviveBtn: AllyReviveButton | null = null;
  /** Contract-ally order cycle; hidden until a contract ally is alive. */
  squadOrderBtn: AllySquadOrderButton | null = null;
  private hudSetChromeVisible: ((visible: boolean) => void) | null = null;
  private hudSetGroundAim: ((spellId: string | null) => void) | null = null;
  /** @internal Surface read by `DefenseSceneSetup`. */
  readonly onInputModalityChanged = (): void =>
    syncDefenseBaseInput(this, {
      attackButton: this.attackButton,
      modeToggle: this.modeToggle,
      autoToggle: this.autoToggle,
      leaveEndlessBtn: this.run.leaveEndlessBtn,
      returnToTownBtn: this.run.returnToTownBtn,
      debugBtn: this.debugBtn,
    });
  /** Open the sound settings sheet, freezing the fight while it shows. */
  openSettings(): void {
    if (this.settingsOverlay || this.run.nightEnded) return;
    this.setHudChromeVisible(false);
    this.physics.world.pause();
    this.tweens.pauseAll();
    this.time.paused = true;
    this.settingsOverlay = new SettingsOverlay(this, () => {
      this.settingsOverlay = null;
      this.time.paused = false;
      this.tweens.resumeAll();
      this.physics.world.resume();
      this.setHudChromeVisible(true);
    });
  }
  /** @internal Surface read by `DefenseSceneSetup`. */
  onDebugMenuClose = (): void => {
    popInputModality(this, INPUT_MODALITY.debugMenu.id);
    this.setHudChromeVisible(true);
    resumeFromDebugMenu(this);
  };
  /** @internal Surface read by `DefenseSceneSetup`. */
  onDefenseShutdown = (): void => {
    stopMusic(this);
    this.hudSetGroundAim = null;
    this.consumables?.destroy();
    this.consumables = null;
    this.talentFx?.destroy();
    this.talentFx = null;
    this.talentBuffBar = null;
    this.settingsOverlay = null;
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
    sightGrid: () => this.getNavGrid(),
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
  /** @internal Surface read by `DefenseSceneSetup`. */
  readonly combat = new DefensePlayerCombat(this.run);
  /** @internal Surface read by `DefenseSceneSetup`. */
  readonly groundAimCtl = new DefenseGroundAim(this.run);
  /** Services for the per-frame player / world ticks (`DefenseFrameTick`). */
  private frameHost!: DefenseFrameHost;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private minimap!: DefenseMinimap;
  minimapLayout!: ReturnType<typeof defenseMinimapLayout>;
  private registerWorldDraw!: (go: Phaser.GameObjects.GameObject) => void;
  private registerUiDraw!: (go: Phaser.GameObjects.GameObject) => void;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private damageNumbers!: DamageNumberFx;
  /** @internal Surface read by `DefenseSceneSetup`. */
  readonly allyNameplates = new DefenseAllyNameplates();
  /** Talent buffs in the top bar (stacks / seconds) and their scene feedback. */
  private talentBuffBar: TalentBuffBar | null = null;
  private talentFx: TalentHudFx | null = null;

  constructor() {
    super({ key: "Defense" });
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  wu(atDefault2x: number): number {
    return worldUnit(atDefault2x, this.registry);
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Lifesteal, gear procs and talent reactions for player auto-attacks. */
  onWeaponHit(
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Rebuild the nav grid from rocks + the structures still standing. */
  rebuildNavGrid(): void {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** A solid structure fell: rebuild and re-path lazily (a keg chain is one rebuild). */
  onStructureFell(uid: string): void {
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

  /** The night's startup: the ordered steps live in `DefenseSceneSetup`. */
  create(): void {
    this.physics.resume();
    runNightSetup(
      this,
      {
        consumables: () => this.consumables,
        spellDirector: () => this.spellDirector,
      },
      (handles) => this.adoptNight(handles),
    );
    playMusic(this, "defense");
  }

  /** Copy a startup step's handles onto this scene's own fields, in step order. */
  private adoptNight(handles: NightHandles): void {
    switch (handles.step) {
      case "run":
        this.runMode = handles.runMode;
        return;
      case "world":
        this.rockBlockers = handles.world.obstacleBlockers;
        this.enemyGroup = handles.world.enemyGroup;
        this.registerWorldDraw = handles.world.registerWorldDraw;
        this.registerUiDraw = handles.world.registerUiDraw;
        this.uiCamera = handles.world.cameraRig.uiCamera;
        this.damageNumbers = handles.world.damageNumbers;
        return;
      case "hud": {
        const { build, talentFx, consumables } = handles.hud;
        this.talentFx = talentFx;
        this.consumables = consumables;
        this.hudText = build.hudText;
        this.topHud = build.topHud;
        this.talentBuffBar = build.talentBuffBar;
        this.reviveBtn = build.reviveBtn;
        this.squadOrderBtn = build.squadOrderBtn;
        this.minimap = build.minimap;
        this.attackButton = build.attackButton;
        this.modeToggle = build.modeToggle;
        this.autoToggle = build.autoToggle;
        this.debugBtn = build.debugBtn;
        this.settingsBtn = build.settingsBtn;
        this.potionBtn = build.potionBtn;
        this.bombBtn = build.bombBtn;
        this.activeAbilityBtns = build.activeAbilityBtns;
        this.minimapLayout = build.minimapLayout;
        this.refreshModeToggle = build.refreshModeToggle;
        this.hudSetChromeVisible = build.setHudChromeVisible;
        this.hudSetGroundAim = build.setGroundAim;
        return;
      }
      case "services":
        this.targetIndicator = handles.services.targetIndicator;
        this.spellDirector = handles.services.spellDirector;
        this.frameHost = handles.services.frameHost;
        this.debugOverlays = handles.services.debugOverlays;
        // Dev-only ?hitboxes=1: outline gameplay hit areas over the effect art.
        if (fxHitboxOverlayEnabled()) {
          this.fxHitboxes = new FxHitboxOverlay(this);
          this.registerWorldDraw(this.fxHitboxes.graphics());
        }
    }
  }

  override update(_time: number, delta: number): void {
    if (this.settingsOverlay) return;
    const hitFeel = this.run.hitFeel;
    if (hitFeel && !hitFeel.destroyed) {
      hitFeel.applyGameplayClock();
      if (hitFeel.frozen) {
        // Full-game hit-stop: gameplay, physics, timers and animations are
        // held. Damage numbers keep animating so the crit still pops.
        hitFeel.noteFrozenUpdate();
        this.damageNumbers.update();
        return;
      }
    }
    // One living target list per frame: projectiles, spell zones, channel
    // ticks and casts read it instead of rebuilding it at every call. Line of
    // sight is applied where it matters: player sight for targeting and aim,
    // blast-center sight for blasts.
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

    syncDefenseEnemyNameplates(
      this.run.enemies,
      this.registry,
      this.run.enemySpellStatus,
    );
    this.allyNameplates.sync({
      scene: this,
      allies: this.run.allies,
      contractAllies: this.run.contractAllies,
      maskWorldObject: (go) => this.registerWorldDraw(go),
    });
    this.damageNumbers.update();
    this.updateTalentFeedback();

    this.debugOverlays.draw(delta);
    this.fxHitboxes?.draw(delta, {
      groundZones: this.run.spellGroundZones,
      projectiles: this.run.projectiles,
      enemyProjectiles: this.run.enemyProjectiles,
      enemies: this.run.enemies,
      iceWalls: this.run.iceWallExpires,
    });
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
    this.squadOrderBtn?.refresh({
      visible: this.run.contractAllies.aliveCount() > 0,
      order: normalizeAllySquadOrder(this.run.save.allySquadOrder),
    });
    this.updateTalentTimeStop(this.time.now);
    this.updateTalentStutter(this.time.now);
    this.updateTalentSlowTrail(this.time.now);
    this.consumables?.refresh();
    if (!this.run.nightEnded) this.refreshHudText(living);

    checkDefenseRunEnd({
      endless: this.isEndlessMode(),
      ignoreWallLoss: this.run.reverseSiegeMode,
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
    const modeCtx = this.runModeContext(dataStore);
    const rawSubtitle =
      typeof this.runMode.hudSubtitle === "function"
        ? this.runMode.hudSubtitle(modeCtx)
        : this.runMode.hudSubtitle;
    const { title, subtitle } = splitHudHeader(
      this.runMode.hudHeader(modeCtx),
      rawSubtitle,
    );
    this.topHud.update({
      title,
      subtitle:
        this.runMode.kind === "campaign"
          ? campaignHudSubtitle(subtitle, this.run.rewardGold)
          : subtitle,
      livingEnemies: living,
      wallHp: this.run.wallHp,
      wallHpMax: Math.max(
        effectiveWallHpMax(this.run.save.townWallHpMax, this.run.nightMods),
        this.run.wallHp,
      ),
      wallTiers: activeWallDefenseTierNames(
        this.run.save.buildings.wall,
        undefined,
        this.run.save.wallDefenseChoices,
      ),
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
    const focusId = this.run.targeting.focusEnemyId;
    const entries = combatBuffEntries(
      {
        shadowformEndsAt: this.run.shadowformEndsAt,
        shadowformStartedAt: this.run.shadowformStartedAt,
        frostArmorEndsAt: this.run.frostArmorEndsAt,
        frostArmorStartedAt: this.run.frostArmorStartedAt,
        frostArmorChargesLeft: this.run.frostArmorChargesLeft,
        focusEnemyId: focusId,
        focusEnemyAlive: Boolean(
          focusId && this.run.targeting.getEnemyById(focusId)?.damageable.alive,
        ),
        enemySpellStatus: this.run.enemySpellStatus,
        playerStatus: this.run.playerStatus,
      },
      now,
    );
    this.talentBuffBar?.update(entries);
    // Uptime covers the player's buffs, not debuffs or enemy afflictions.
    this.run.telemetry.sampleBuffs(
      now,
      entries.filter((entry) => entry.category === "buff"),
    );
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Powder Keg: a spell crit leaves a keg that blows after its fuse. */
  spawnPowderKeg(targetId: string): void {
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
      const empoweredMul =
        this.consumables?.spendDetonateEmpower(this.time.now) ?? 1;
      applySpellBlastAt(
        this,
        x,
        y,
        def,
        this.enemyTargets(),
        gearSpellDamageMult(def) * gearBombDamageMult() * empoweredMul,
        this.run.enemySpellStatus,
        undefined,
        (x0, y0, x1, y1) => solidBlocks(this.getNavGrid(), x0, y0, x1, y1),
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /**
   * Wager: the coin's heads window or cut, shown over the player. One label is
   * kept and re-floated on every flip, so a crit build pays no text churn.
   */
  showCoinFlip(heads: boolean, jackpotGold = 0): void {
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
    const radius = this.wu(trail.radiusWu);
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Stolen Frame: an ignored hit is thrown back, scaled by spell power. */
  reflectTalentHit(attackerId: string, amount: number, stunMs: number): void {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Kairos' Due: stun the target, then everyone in a line behind it. */
  stunTalentLine(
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /**
   * Gambler's Edge: a melee crit's bleed, spread evenly over its window as a
   * physical DoT (so it pays lifesteal, not spell vamp). It uses the bleed
   * channel, so it never takes the tick from a fire DoT and turns off
   * Fury of Flames rank 1.
   */
  applyBleed(targetId: string, totalDamage: number, ms: number): void {
    if (totalDamage <= 0 || ms <= 0) return;
    if (!this.run.enemies.some((e) => e.id === targetId)) return;
    this.run.enemySpellStatus.applyBleed(
      targetId,
      (totalDamage * dotDamageMult() * 1000) / ms,
      ms,
      "gamblers_edge_bleed",
    );
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Bone Guard: how many enemies stand within `rangeWu` of the player? */
  talentEnemiesInRange(rangeWu: number): number {
    const px = this.run.player.sprite.x;
    const py = this.run.player.sprite.y;
    const reach = this.wu(rangeWu);
    let count = 0;
    for (const target of this.enemyTargets()) {
      if (Math.hypot(target.x - px, target.y - py) <= reach) count += 1;
    }
    return count;
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Fury of Flames: is the enemy inside melee reach plus `extraWu`? */
  talentEnemyInMeleeRange(enemyId: string, extraWu: number): boolean {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /**
   * Burning Effigy: a fire or shadow spell leaves its target burning as fire
   * for a share of the hit, spread over the window as a DoT.
   */
  applySpellBurn(targetId: string, totalDamage: number, ms: number): void {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /**
   * Burning Effigy: the burn's death blast. The damage lands at once; the
   * procedural purple circle stays for 0.3 s and fades, so the blast is seen
   * even though it has already been paid.
   */
  detonateBurn(targetId: string, damage: number, radiusWu: number): void {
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
    const grid = this.getNavGrid();
    for (const enemy of this.enemyTargets()) {
      if (!enemy.damageable.alive) continue;
      if (Math.hypot(enemy.x - x, enemy.y - y) > radius + enemy.radius) {
        continue;
      }
      // The blast comes from the fallen body: a wall gives cover from it.
      if (solidBlocks(grid, x, y, enemy.x, enemy.y)) continue;
      applyDamage(
        enemy.damageable,
        playerTalentHit(damage, "shadow", "blast", {
          sourceId: "burning_effigy",
        }),
      );
    }
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /**
   * Free-cast talents: resolve a spell with no cast, no cooldown and no cost.
   * Returns false when nothing cast, so the caller can try again.
   */
  castTalentFreeSpell(spellId: string, radiusMult = 1): boolean {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Ignite: a spell crit burns for a share of the hit every second until it dies. */
  applyIgnite(targetId: string, dps: number, ms: number): void {
    const status = this.run.enemySpellStatus;
    if (!this.run.enemies.some((e) => e.id === targetId)) return;
    status.applyDot(
      targetId,
      dps * dotDamageMult(),
      ms,
      "fire",
      "ignite",
      "talent",
    );
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Tap-to-use gear ability (rally: heal + attack speed). */
  useActiveAbility(abilityId: string): void {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  openDebugMenu(): void {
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
      debugBtn: this.debugBtn,
      registerUiDraw: (go) => this.registerUiDraw(go),
      onReturnToTown: () => this.transitionToTown(),
    });
  }

  /** @internal Surface read by `DefenseSceneSetup`. */
  /** Combat targets for this frame (rebuilt once per `update`). */
  enemyTargets() {
    return this.run.enemyTargetCache;
  }

  refreshModeToggle!: (mode: AttackMode) => void;

  /** @internal Surface read by `DefenseSceneSetup`. */
  ensureEndlessSpawnCap(): void {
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

  /** @internal Surface read by `DefenseSceneSetup`. */
  enemySpawnerHost() {
    const run = this.run;
    return defenseEnemySpawnerHost({
      scene: this,
      store: getDataStore(this.registry),
      run: this.run,
      enemyGroup: this.enemyGroup,
      damageNumbers: this.damageNumbers,
      hitFeel: () => {
        if (!run.hitFeel || run.hitFeel.destroyed) {
          run.hitFeel = new DefenseHitFeel(this, run);
        }
        return run.hitFeel;
      },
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
    if (this.run.nightEnded) return;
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

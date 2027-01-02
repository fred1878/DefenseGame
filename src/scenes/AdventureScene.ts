import Phaser from "phaser";
import { GAME } from "../config";
import type { DataStore } from "../core/data/DataStore";
import { getDataStore, getSave, setSave } from "../core/registryKeys";
import { gameplayRandom } from "../core/rng";
import { saveProgress } from "../core/save/autoSave";
import {
  cycleAllySquadOrderOnSave,
  normalizeAllySquadOrder,
} from "../core/save/allySquadOrder";
import {
  gearActiveCooldownRemaining,
  gearUseActiveAbility,
} from "../gear/gearRuntime";
import { foundUniqueIds } from "../gear/uniqueCodex";
import { playMusic, stopMusic } from "../audio/music";
import { configureSceneInput } from "../input/inputTuning";
import { applySaveLoadout } from "../talents/talentRuntime";
import { resolveAdventureEndSave } from "../systems/adventureEndRules";
import { applyDayRewards } from "../systems/dayRewards";
import { abandonRun } from "../systems/dayRules";
import { clearInputModalities } from "../input/inputModality";
import { AdventurePauseOverlay } from "../ui/panels/AdventurePauseOverlay";
import { SettingsOverlay } from "../ui/panels/SettingsOverlay";
import type { AdventureBootstrapOk } from "../systems/adventureBootstrap";
import {
  advanceRouteRunner,
  createRouteRunner,
  routeTravelLocation,
  travelBeatLabel,
  type AdventureRouteRunnerState,
} from "../systems/adventureRouteRunner";
import { uiTextStyle } from "../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../ui/theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../ui/touch/touchButton";
import { worldUnit } from "../config/worldScale";
import { AdventureCombatStage } from "./adventure/adventureCombatStage";
import { FxHitboxOverlay } from "../debug/FxHitboxOverlay";
import { fxHitboxOverlayEnabled } from "../debug/fxHitboxOverlayFlag";
import {
  createAdventureHudController,
  type AdventureHudBuild,
} from "./defense/DefenseHudController";
import { DefenseConsumables } from "./defense/DefenseConsumables";
import {
  AdventureEncounterController,
  resolveOutingRandomEvent,
  type AdventureInteractionTarget,
} from "./adventure/adventureEncounterController";
import {
  ADVENTURE_MAP_RECT,
  adventureInteractionPosition,
  adventureMapLayout,
  type AdventureMapLayout,
} from "./adventure/adventureLayout";
import {
  type AdventureIntroCardHandle,
  showAdventureIntroCard,
} from "./adventure/adventureIntroCard";
import {
  ADVENTURE_TOP_HUD_Y,
  adventureMapArtKey,
  adventurePreloadEntries,
  drawAdventureMap,
  drawAdventureViewportFrame,
  keepAdventureBakedGroundOnRestart,
} from "./adventure/adventureMapView";
import {
  adventureCameraScroll,
  isMultiScreenAdventureMap,
} from "./adventure/adventureWorld";
import {
  drawAdventureExits,
  exitWorldRect,
  findTriggeredExit,
  linkedMapRemainingSummary,
  reachableRemainingForExit,
  resolveEntryPosition,
  type AdventureExitsHandle,
  type AdventureSceneInitData,
  type AdventureTransitionCarryover,
} from "./adventure/adventureMapTransitions";
import {
  AdventureNavigationHud,
  type AdventureNavExitPoint,
  type AdventureNavSnapshot,
} from "./adventure/adventureNavigationHud";
import { continueAdventureRoute } from "./adventure/adventureRouteContinuation";
import {
  adventureOutcomeLines,
  showAdventureOutcomeCard,
  type AdventureOutcome,
} from "./adventure/adventureOutcomeCard";
import { showAdventureTravelCard } from "./adventure/adventureTravelCard";
import { adventureSceneE2eTapTargets } from "./adventure/adventureSceneE2E";
import { adventureTalentBuffEntries } from "./adventure/adventureTalentBuffs";
import { ensureDefenseSaveSpellBar } from "./defense/DefenseRunSetup";
import { isE2EEnabled } from "../e2e/e2eMode";
import { ensureNightExtras } from "./loading/GameAssetLoader";
import { publishE2E } from "../e2e/e2eGlobal";

/** How close (world units, scaled by the map's actor scale) the hero must be
 * to an objective interaction spot before its button appears. */
export const ADVENTURE_INTERACT_RADIUS_WU = 150;

/**
 * Daytime adventure scene (`docs/ADVENTURE.md` WP7/WP8): receives the resolved
 * map payload from `launchAdventureScene`, draws the map stage, runs the
 * encounter with real Player/Enemy combat entities and the shared Defense
 * spell, consumable and active-ability systems, and returns to Town on win,
 * wipe, escort loss or Flee. Route wins persist `activeRun.routeLeg`, show a
 * travel beat, then restart on the next map leg.
 */
export class AdventureScene extends Phaser.Scene {
  private boot!: AdventureBootstrapOk;
  private store!: DataStore;
  private encounter!: AdventureEncounterController;
  private stage!: AdventureCombatStage;
  private combatHud!: AdventureHudBuild;
  private consumables!: DefenseConsumables;
  private routeRunner: AdventureRouteRunnerState | null = null;
  private objectiveText!: Phaser.GameObjects.Text;
  private lootText!: Phaser.GameObjects.Text;
  private playerHpText!: Phaser.GameObjects.Text;
  private finished = false;
  /** Set when the outing ended through the Flee button. */
  private fled = false;
  private paused = false;
  private pauseOverlay: AdventurePauseOverlay | null = null;
  private settingsOverlay: SettingsOverlay | null = null;
  private introCard: AdventureIntroCardHandle | null = null;
  private transition: AdventureTransitionCarryover | null = null;
  private transitioning = false;
  private transitionGraceMs = 0;
  private exitsHandle: AdventureExitsHandle | null = null;
  private navHud: AdventureNavigationHud | null = null;
  private interactionButtons: {
    target: AdventureInteractionTarget;
    button: TouchButtonHandle;
  }[] = [];
  private interactionMarkers: Phaser.GameObjects.GameObject[] = [];
  private fxHitboxes: FxHitboxOverlay | null = null;
  private mapLayout!: AdventureMapLayout;
  private enemyCounts: Map<string, number> | null = null;
  private countsStale = true;
  private navExitPoints: AdventureNavExitPoint[] | null = null;
  private lastObjectiveText: string | null = null;

  constructor() {
    super({ key: "Adventure" });
  }

  preload(): void {
    this.load.setBaseURL(import.meta.env.BASE_URL);
    for (const [key, path] of adventurePreloadEntries(this.boot.map)) {
      if (!this.textures.exists(key)) {
        this.load.image(key, path);
      }
    }
  }

  init(data: AdventureSceneInitData): void {
    this.boot = data;
    this.transition = data.transition ?? null;
    this.transitioning = false;
    this.transitionGraceMs = data.transition ? 900 : 0;
  }

  create(): void {
    // Re-queue the deferred (cosmetic) FX sheets and SFX on this scene's own
    // loader: Town's loader stops with Town, so a launch started mid-prefetch
    // would otherwise leave both half-loaded (mirrors Defense's prepareNight).
    void ensureNightExtras(this);
    configureSceneInput(this);
    const mapView = drawAdventureMap(this, this.boot);
    this.mapLayout = adventureMapLayout(this.boot.map);
    this.enemyCounts = null;
    this.countsStale = true;
    this.navExitPoints = null;
    this.lastObjectiveText = null;
    const stageLayout = this.mapLayout;
    drawAdventureViewportFrame(this, stageLayout.accent);
    this.store = getDataStore(this.registry);
    this.routeRunner = this.boot.route
      ? createRouteRunner(this.boot.route.def, this.boot.route.legIndex)
      : null;
    let save = getSave(this.registry);
    ensureDefenseSaveSpellBar(save);
    applySaveLoadout(save);
    if (this.transition) {
      this.encounter = this.transition.encounter;
    } else {
      const outing = resolveOutingRandomEvent(
        save,
        this.boot.activityId,
        this.store.adventureRandomEvents,
        gameplayRandom,
        this.boot.route?.legIndex ?? 0,
      );
      if (outing.save !== save) {
        saveProgress(outing.save);
        setSave(this.registry, outing.save);
        save = outing.save;
      }
      this.encounter = new AdventureEncounterController({
        encounter: this.boot.encounter,
        activityId: this.boot.activityId,
        randomEvents: this.store.adventureRandomEvents,
        rng: gameplayRandom,
        enemyDefs: this.store.enemies,
        catalog: this.store.items,
        loot: this.store.loot,
        claimedUniques: foundUniqueIds(save),
        level: save.night,
        randomEvent: outing.event,
        applyEventEffects: outing.applyEffects,
        encounters: this.store.adventureEncounters.encounters,
        startMapId: this.boot.map.id,
      });
    }
    const canAct = () => !this.paused && this.encounter.status === "running";
    this.stage = new AdventureCombatStage(
      this,
      this.transition?.playerHp ?? this.boot.playerHp,
      {
        onEnemyDefeated: (spawnId) => {
          this.encounter.noteEnemyKilled(spawnId);
          this.markCountsStale();
          this.syncSpawns();
        },
        onPlayerDied: () => {
          this.encounter.fail();
        },
        escortTargeted: () => this.encounter.isEscortObjective(),
        onEscortHit: (damage) => {
          this.encounter.damageEscort(damage);
        },
        canAct,
      },
      save,
      this.boot.map,
      this.transition?.playerHpMax ?? this.boot.playerHpMax,
    );
    if (this.transition) {
      const entry = resolveEntryPosition(
        this.boot.map,
        stageLayout.world,
        this.transition.entryKey,
      );
      this.stage.player.sprite.setPosition(entry.x, entry.y);
      this.cameras.main.fadeIn?.(220, 10, 16, 14);
    }
    if (this.transition) this.encounter.enterLinkedMap(this.boot.map.id);
    this.exitsHandle = drawAdventureExits(
      this,
      this.boot.map,
      stageLayout.world,
      (id) =>
        this.store.adventureMaps.maps.find((m) => m.id === id)?.locationLabel,
      {
        allMaps: this.store.adventureMaps.maps,
        initialCounts: this.currentEnemyCounts(),
      },
    );
    this.navHud = isMultiScreenAdventureMap(stageLayout.world)
      ? new AdventureNavigationHud(this, this.boot.map, stageLayout.world)
      : null;
    if (this.transition) {
      for (const row of this.encounter.restoreSpawnsForMap(this.boot.map.id)) {
        this.stage.spawn(
          row.spawn,
          this.store.enemies[row.spawn.enemyId]!,
          row.hp,
        );
      }
    }
    this.syncSpawns();
    this.stage.spawnContractAllies(this.store.allies, this.store.enemies);
    this.followAdventureCamera();
    // Dev-only ?hitboxes=1: outline gameplay hit areas over the effect art.
    this.fxHitboxes = fxHitboxOverlayEnabled()
      ? new FxHitboxOverlay(this)
      : null;
    playMusic(this, "adventure");
    this.combatHud = createAdventureHudController({
      scene: this,
      registerUiDraw: () => undefined,
      spellBar: this.stage.spellBar,
      onCycleAttackMode: () => this.stage.player.cycleAttackMode(),
      getAttackMode: () => this.stage.player.mode,
      onManualAttack: () => this.stage.requestAttack(),
      onUsePotion: () => this.consumables.use("heal"),
      onUseBomb: () => this.consumables.use("bomb"),
      onUseActive: (id) => this.onUseActiveAbility(id),
      onFlee: () => this.onFlee(),
      onPause: () => this.openPause(),
      getAutoAttackEnabled: () => this.stage.autoAttackEnabled,
      setAutoAttackEnabled: (on) => {
        this.stage.autoAttackEnabled = on;
      },
      getSquadOrder: () =>
        normalizeAllySquadOrder(getSave(this.registry).allySquadOrder),
      onCycleSquadOrder: () => {
        const save = getSave(this.registry);
        const next = cycleAllySquadOrderOnSave(save);
        setSave(this.registry, save);
        saveProgress(save);
        this.stage.contractAllies.setSquadOrder(next);
      },
    });
    for (const go of this.combatHud.uiBlockers) {
      this.stage.addUiBlocker(go);
    }
    this.consumables = new DefenseConsumables({
      scene: this,
      save,
      player: this.stage.player,
      potionBtn: this.combatHud.potionBtn,
      bombBtn: this.combatHud.bombBtn,
      enemyTargets: () => this.stage.enemyTargets(),
      sightGrid: this.stage.sightGrid,
      focusEnemyId: () => this.stage.targeting.focusEnemyId,
      enemySpellStatus: () => this.stage.enemySpellStatus,
      wu: this.stage.wu,
      flashNova: (x, y, radius, def) => this.stage.flashNova(x, y, radius, def),
      registerWorldDraw: () => undefined,
      registerUiDraw: () => undefined,
      canAct: canAct,
      onUsed: () => saveProgress(getSave(this.registry)),
    });
    this.events.once("shutdown", () => {
      this.consumables.destroy();
      for (const btn of this.combatHud.activeAbilityBtns) btn.destroy();
      this.combatHud.attackButton.destroy();
      this.combatHud.modeToggle.container.destroy();
      this.combatHud.fleeBtn.container.destroy();
      this.combatHud.pauseBtn.container.destroy();
      this.combatHud.autoToggle.container.destroy();
      this.settingsOverlay?.destroy();
      this.settingsOverlay = null;
      this.pauseOverlay?.destroy();
      this.pauseOverlay = null;
      this.introCard?.destroy();
      this.introCard = null;
      this.navHud?.destroy();
      this.navHud = null;
      this.fxHitboxes?.destroy();
      this.fxHitboxes = null;
      this.exitsHandle = null;
      clearInputModalities(this);
      this.stage.destroy();
      stopMusic(this);
    });
    this.playerHpText = mapView.playerHpText;
    this.finished = false;
    this.fled = false;
    const introKey = adventureMapArtKey(this.boot.map.id);
    if (
      !this.transition &&
      this.boot.map.artImage &&
      this.textures.exists(introKey)
    ) {
      this.introCard = showAdventureIntroCard(this, {
        backdropKey: introKey,
        locationLabel: this.boot.map.locationLabel,
        activityLabel: this.boot.activity.label,
        objectiveLabel: this.boot.route?.objective,
        accentColor: this.mapLayout.accent,
      });
    }
    // E2E: `installE2E` only sees Town, Defense and Boot here; an adventure run
    // must publish itself so specs can poll `scene === "Adventure"`.
    if (isE2EEnabled()) {
      publishE2E({ scene: "Adventure", ready: true });
    }

    const centerX = GAME.width / 2;
    this.objectiveText = this.add
      .text(
        centerX,
        ADVENTURE_TOP_HUD_Y.objective,
        this.encounter.objectiveLabel(),
        uiTextStyle(this, {
          fontSize: "16px",
          color: PALETTE_CSS.amber200,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(200);
    this.add
      .text(
        ADVENTURE_MAP_RECT.x + 8,
        ADVENTURE_TOP_HUD_Y.info,
        this.encounter.eventLabel,
        uiTextStyle(this, {
          fontSize: "12px",
          color: PALETTE_CSS.zinc300,
        }),
      )
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(200);
    this.lootText = this.add
      .text(
        ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w - 8,
        ADVENTURE_TOP_HUD_Y.info,
        this.encounter.lootLabel(),
        uiTextStyle(this, {
          fontSize: "12px",
          color: PALETTE_CSS.zinc200,
        }),
      )
      .setOrigin(1, 0.5)
      .setScrollFactor(0)
      .setDepth(200);

    this.interactionButtons = [];
    this.interactionMarkers = [];
    const markerWorld = this.mapLayout.world;
    this.encounter.interactionTargets().forEach((target, index) => {
      if (target.mapId !== undefined && target.mapId !== this.boot.map.id)
        return;
      const pos = adventureInteractionPosition(index);
      const button = createTouchButton(
        this,
        pos.x,
        pos.y,
        target.label,
        () => this.onUseInteraction(target, button.container),
        {
          width: 144,
          height: 42,
          depth: 160,
          fontSize: "12px",
          fillColor: PALETTE.zinc700,
          strokeColor: PALETTE.zinc400,
        },
      );
      button.container.setData(
        "testid",
        `adventure-use-${target.kind}-${target.id}`,
      );
      button.container.setVisible(false);
      this.stage.addUiBlocker(button.container);
      this.interactionButtons.push({ target, button });
      this.drawInteractionMarker(target, markerWorld);
    });
    this.refreshInteractionButtons();
  }

  /** Small marker on the map where an objective interaction can be used. */
  private drawInteractionMarker(
    target: AdventureInteractionTarget,
    world: { x: number; y: number; w: number; h: number },
  ): void {
    const at = target.at!;
    const x = world.x + at.x * world.w;
    const y = world.y + at.y * world.h;
    const radius = worldUnit(ADVENTURE_INTERACT_RADIUS_WU, this.registry);
    const ring = this.add
      .circle(x, y, radius * 0.45, 0xfbbf24, 0.18)
      .setStrokeStyle(2, 0xfbbf24, 0.9)
      .setDepth(5);
    const label = this.add
      .text(
        x,
        y - radius * 0.45 - 6,
        target.label,
        uiTextStyle(this, { fontSize: "12px", color: PALETTE_CSS.amber200 }),
      )
      .setOrigin(0.5, 1)
      .setDepth(5);
    ring.setData("interactionId", target.id);
    ring.setData(
      "testid",
      `adventure-interaction-spot-${target.kind}-${target.id}`,
    );
    label.setData("interactionId", target.id);
    this.interactionMarkers.push(ring, label);
  }

  /** Remove the map markers of an interaction once it has been used. */
  private clearInteractionMarkers(target: AdventureInteractionTarget): void {
    if (!this.encounter.isInteractionDone(target)) return;
    for (const marker of this.interactionMarkers) {
      if (marker.active && marker.getData("interactionId") === target.id) {
        marker.destroy();
      }
    }
  }

  /** Show each interaction button only while the hero stands near its spot. */
  private refreshInteractionButtons(): void {
    const world = this.mapLayout.world;
    const hero = {
      x: this.stage.player.sprite.x,
      y: this.stage.player.sprite.y,
    };
    const available = new Set(
      this.encounter.availableInteractions(
        this.boot.map.id,
        hero,
        worldUnit(ADVENTURE_INTERACT_RADIUS_WU, this.registry),
        (at) => ({
          x: world.x + at.x * world.w,
          y: world.y + at.y * world.h,
        }),
      ),
    );
    let slot = 0;
    for (const row of this.interactionButtons) {
      const container = row.button.container;
      this.clearInteractionMarkers(row.target);
      if (!container.active) continue;
      const show = available.has(row.target);
      container.setVisible(show);
      if (show) {
        const pos = adventureInteractionPosition(slot++);
        container.setPosition(pos.x, pos.y);
        if (!container.input?.enabled) container.setInteractive();
      } else if (container.input?.enabled) {
        container.disableInteractive();
      }
    }
  }

  private followAdventureCamera(): void {
    const world = this.mapLayout.world;
    const focus = {
      x: this.stage.player.sprite.x,
      y: this.stage.player.sprite.y,
    };
    const scroll = adventureCameraScroll(world, focus);
    this.cameras.main.setScroll(scroll.x, scroll.y);
  }

  /** Keep HUD, joystick and modal overlays fixed while the map camera scrolls. */
  private pinAdventureScreenUi(): void {
    const pin = (obj: Phaser.GameObjects.GameObject): void => {
      const target = obj as Phaser.GameObjects.GameObject & {
        setScrollFactor?: (x: number, y?: number) => unknown;
        list?: Phaser.GameObjects.GameObject[];
      };
      target.setScrollFactor?.(0);
      if (Array.isArray(target.list)) {
        for (const child of target.list) pin(child);
      }
    };
    for (const obj of this.children.list) {
      const depth = (obj as Phaser.GameObjects.GameObject & { depth: number })
        .depth;
      const scrollFactor = (
        obj as Phaser.GameObjects.GameObject & { scrollFactorX: number }
      ).scrollFactorX;
      if (depth >= 45 || scrollFactor === 0) pin(obj);
    }
  }

  override update(time: number, delta: number): void {
    if (this.paused) return;
    this.followAdventureCamera();
    if (this.encounter.tick(delta).length > 0) this.markCountsStale();
    this.syncSpawns();
    if (this.encounter.status === "running") {
      this.stage.tick(delta);
      this.syncSpawns();
      this.checkMapTransition(delta);
    }
    this.syncEncounterView();
    this.refreshInteractionButtons();
    this.updateNavigationHud(delta);
    this.stage.spellBar.refreshCooldownOverlays();
    for (const btn of this.combatHud.activeAbilityBtns) {
      btn.refresh(gearActiveCooldownRemaining(time, btn.abilityId));
    }
    this.consumables.update(time);
    this.consumables.refresh();
    this.combatHud.squadOrderBtn?.refresh({
      visible: this.stage.contractAllies.aliveCount() > 0,
      order: normalizeAllySquadOrder(getSave(this.registry).allySquadOrder),
    });
    this.combatHud.talentBuffBar.update(
      adventureTalentBuffEntries(this.stage, this.time.now),
    );
    this.finishIfEnded();
    const st = this.stage;
    this.fxHitboxes?.draw(delta, {
      groundZones: st.spellGroundZones,
      projectiles: st.projectiles,
      enemyProjectiles: st.enemyProjectiles,
      enemies: st.enemies,
      iceWalls: st.iceWallExpires,
    });
  }

  private checkMapTransition(delta: number): void {
    if (this.transitioning || this.finished) return;
    if (this.transitionGraceMs > 0) {
      this.transitionGraceMs = Math.max(0, this.transitionGraceMs - delta);
      return;
    }
    const world = this.mapLayout.world;
    const exit = findTriggeredExit(this.boot.map, world, {
      x: this.stage.player.sprite.x,
      y: this.stage.player.sprite.y,
    });
    if (!exit) return;
    const nextMap = this.store.adventureMaps.maps.find(
      (m) => m.id === exit.toMap,
    );
    if (!nextMap) return;
    this.transitioning = true;
    this.encounter.leaveMap(this.boot.map.id, this.stage.livingSpawnHp());
    const visited = [
      ...(this.transition?.visitedMaps ?? [this.boot.map.id]),
      nextMap.id,
    ];
    const nextData: AdventureSceneInitData = {
      ...this.boot,
      map: nextMap,
      playerHp: this.stage.playerHp,
      transition: {
        entryKey: exit.toEntry,
        playerHp: this.stage.playerHp,
        playerHpMax: this.stage.playerHpMax,
        encounter: this.encounter,
        visitedMaps: visited,
      },
    };
    const cam = this.cameras.main;
    cam.once("camerafadeoutcomplete", () => {
      keepAdventureBakedGroundOnRestart(this);
      this.scene.restart(nextData);
    });
    cam.fadeOut(220, 10, 16, 14);
  }

  /** Per-map enemy counts, including linked maps not yet visited. */
  private syncSpawns(): void {
    const due = this.encounter.drainSpawns(this.boot.map.id);
    if (due.length === 0) return;
    this.markCountsStale();
    for (const spawn of due) {
      this.stage.spawn(spawn, this.store.enemies[spawn.enemyId]!);
    }
  }

  private markCountsStale(): void {
    this.countsStale = true;
    this.navExitPoints = null;
  }

  private currentEnemyCounts(): Map<string, number> {
    if (this.enemyCounts === null || this.countsStale) {
      const linked = new Set<string>();
      for (const map of this.store.adventureMaps.maps) {
        for (const exit of map.exits ?? []) linked.add(exit.toMap);
      }
      this.enemyCounts = this.encounter.expectedEnemiesByMap(linked);
      this.countsStale = false;
    }
    return this.enemyCounts;
  }

  private syncEncounterView(): void {
    const countsChanged = this.countsStale;
    const counts = this.currentEnemyCounts();
    const linked = linkedMapRemainingSummary(
      this.boot.map.id,
      counts,
      (id) =>
        this.store.adventureMaps.maps.find((m) => m.id === id)?.locationLabel,
    );
    const hint = this.encounter.nextStepHint(this.boot.map.id);
    const baseObjective = hint
      ? `${this.encounter.objectiveLabel()} · ${hint}`
      : this.encounter.objectiveLabel();
    const objective =
      linked.length > 0 ? `${baseObjective} · ${linked}` : baseObjective;
    if (objective !== this.lastObjectiveText) {
      this.lastObjectiveText = objective;
      this.objectiveText.setText(objective);
      this.objectiveText.setFontSize?.(linked.length > 0 ? "13px" : "16px");
    }
    if (countsChanged) this.exitsHandle?.refresh(counts);
    this.lootText.setText(this.encounter.lootLabel());
    this.playerHpText.setText(
      `HP ${Math.ceil(this.stage.playerHp)}/${this.stage.playerHpMax}`,
    );
  }

  private updateNavigationHud(delta: number): void {
    if (!this.navHud) return;
    this.navHud.update(delta, () => this.buildNavigationSnapshot());
  }

  private buildNavigationSnapshot(): AdventureNavSnapshot {
    return {
      scroll: {
        x: this.cameras.main.scrollX,
        y: this.cameras.main.scrollY,
      },
      player: {
        x: this.stage.player.sprite.x,
        y: this.stage.player.sprite.y,
      },
      enemies: this.stage.enemyTargets(),
      exits: this.navExitPointsForMap(),
    };
  }

  private navExitPointsForMap(): AdventureNavExitPoint[] {
    if (this.navExitPoints !== null) return this.navExitPoints;
    const world = this.mapLayout.world;
    const counts = this.currentEnemyCounts();
    const allMaps = this.store.adventureMaps.maps;
    this.navExitPoints = (this.boot.map.exits ?? []).map((exit) => {
      const rect = exitWorldRect(world, exit);
      return {
        x: rect.x,
        y: rect.y,
        remaining: reachableRemainingForExit(
          this.boot.map.id,
          exit.toMap,
          allMaps,
          counts,
        ),
      };
    });
    return this.navExitPoints;
  }

  private onUseActiveAbility(abilityId: string): void {
    if (!this.canAct()) return;
    gearUseActiveAbility(
      this.time.now,
      this.stage.player.damageable,
      abilityId,
    );
    this.syncEncounterView();
  }

  private canAct(): boolean {
    return !this.paused && this.encounter.status === "running";
  }

  private openPause(): void {
    if (this.paused || this.finished) return;
    this.paused = true;
    this.combatHud?.setHudChromeVisible(false);
    this.physics.world.pause();
    this.tweens.pauseAll();
    this.stage.setStickBlocked(true);
    this.pauseOverlay = new AdventurePauseOverlay(this, {
      locationLabel: this.boot.map.locationLabel,
      onResume: () => this.closePauseAndResume(),
      onAbandon: () => this.abandonOuting(),
      onSettings: () => this.openSettingsFromPause(),
    });
    this.pinAdventureScreenUi();
  }

  private closePauseAndResume(): void {
    this.pauseOverlay = null;
    this.paused = false;
    this.combatHud?.setHudChromeVisible(true);
    this.stage.setStickBlocked(false);
    this.physics.world.resume();
    this.tweens.resumeAll();
  }

  private openSettingsFromPause(): void {
    this.pauseOverlay?.setCovered(true);
    this.settingsOverlay = new SettingsOverlay(this, () => {
      this.settingsOverlay = null;
      this.pauseOverlay?.setCovered(false);
    });
    this.pinAdventureScreenUi();
  }

  private abandonOuting(): void {
    this.pauseOverlay?.destroy();
    this.pauseOverlay = null;
    const current = getSave(this.registry);
    const result = abandonRun(current);
    if (!result.ok) {
      this.closePauseAndResume();
      return;
    }
    saveProgress(result.save);
    setSave(this.registry, result.save);
    this.finished = true;
    this.closePauseAndResume();
    this.scene.start("Town", {
      statusMessage: "Outing abandoned. No time spent.",
    });
  }

  private onUseInteraction(
    target: AdventureInteractionTarget,
    container: Phaser.GameObjects.Container,
  ): void {
    if (this.encounter.useInteraction(target).length > 0) {
      this.markCountsStale();
    }
    this.syncSpawns();
    container.destroy();
    this.syncEncounterView();
    this.finishIfEnded();
  }

  private onFlee(): void {
    this.fled = true;
    this.encounter.fail();
    this.syncEncounterView();
    this.finishIfEnded();
  }

  private finishIfEnded(): void {
    if (this.encounter.status === "running") return;
    if (this.finished) return;
    this.finished = true;
    const won = this.encounter.status === "won";
    const travel =
      won && this.routeRunner
        ? advanceRouteRunner(this.routeRunner)
        : undefined;
    let endSave = getSave(this.registry);
    const shrineBuff = this.encounter.randomEvent?.buffId;
    if (
      travel === undefined &&
      this.encounter.randomEvent?.kind === "shrine" &&
      shrineBuff
    ) {
      endSave = applyDayRewards(endSave, [
        { kind: "nightBuff", buffId: shrineBuff, durationNights: 1 },
      ]);
    }
    const resolved = resolveAdventureEndSave({
      save: endSave,
      quests: this.store.quests,
      result: {
        activityId: this.boot.activityId,
        won,
        drops: this.encounter.drops,
        ...(travel !== undefined ? { nextRouteLeg: travel.nextRouteLeg } : {}),
      },
    });
    saveProgress(resolved.save);
    setSave(this.registry, resolved.save);
    if (travel) {
      this.showTravelBeat(travel);
      return;
    }
    const statusMessage = [resolved.haulLine, resolved.unlockedLine]
      .filter((line) => line.length > 0)
      .join("\n");
    const outcome: AdventureOutcome = won
      ? "victory"
      : this.fled
        ? "fled"
        : "defeat";
    showAdventureOutcomeCard(this, {
      outcome,
      activityLabel: this.boot.activity.label,
      locationLabel: this.boot.map.locationLabel,
      lines: adventureOutcomeLines(
        outcome,
        resolved.haulLine,
        resolved.unlockedLine,
      ),
      onDismiss: () => {
        this.scene.start("Town", { statusMessage });
      },
    });
  }

  private showTravelBeat(
    travel: NonNullable<ReturnType<typeof advanceRouteRunner>>,
  ): void {
    const nextMap = this.store.adventureMaps.maps.find(
      (map) => map.id === travel.nextMapLeg.adventureMapId,
    );
    const nextLocation = routeTravelLocation(travel.nextMapLeg, nextMap);
    showAdventureTravelCard(this, {
      caption: travelBeatLabel(travel.travel, nextLocation),
      nextLocation,
      legLabel: `Leg ${travel.nextRouteLeg + 1} of ${travel.legCount}`,
      onContinue: () => continueAdventureRoute(this, this.store),
    });
    this.pinAdventureScreenUi();
  }

  e2eGetUiTapTargets(): Record<string, { x: number; y: number }> {
    const out = adventureSceneE2eTapTargets(this);
    for (const slot of this.stage.spellBar.e2eSlotTapCenters()) {
      out[`spell-slot-${slot.index}`] = { x: slot.x, y: slot.y };
    }
    if (this.pauseOverlay) {
      Object.assign(out, this.pauseOverlay.e2eTapTargets());
    }
    if (this.settingsOverlay) {
      Object.assign(out, this.settingsOverlay.e2eTapTargets());
    }
    return out;
  }

  e2ePlayerHp(): number {
    return Math.floor(this.stage.playerHp);
  }

  e2eLivingEnemyHps(): number[] {
    return this.stage.enemies
      .filter((enemy) => enemy.damageable.alive)
      .map((enemy) => enemy.damageable.hp);
  }

  e2eLivingEnemyPositions(): Array<{ x: number; y: number; hp: number }> {
    return this.stage.enemies
      .filter((enemy) => enemy.damageable.alive)
      .map((enemy) => ({
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        hp: enemy.damageable.hp,
      }));
  }

  e2ePlayerPosition(): { x: number; y: number } {
    return {
      x: this.stage.player.sprite.x,
      y: this.stage.player.sprite.y,
    };
  }

  e2eSetPlayerPosition(x: number, y: number): void {
    const sprite = this.stage.player.sprite;
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    sprite.setPosition(x, y);
    body?.reset(x, y);
    body?.setVelocity(0, 0);
    body?.updateCenter();
    this.followAdventureCamera();
  }

  e2eLivingAllyHps(): number[] {
    return this.stage.contractAllies
      .livingAllies()
      .map((ally) => Math.floor(ally.damageable.hp));
  }

  e2eLivingAllyNames(): string[] {
    return this.stage.contractAllies
      .livingAllies()
      .map((ally) => ally.displayName);
  }

  e2eContractAllyPositions(): Array<{
    allyId: string;
    role: string;
    x: number;
    y: number;
  }> {
    return this.stage.contractAllies.livingAllies().map((ally) => ({
      allyId: ally.allyId,
      role: ally.spec.role,
      x: ally.sprite.x,
      y: ally.sprite.y,
    }));
  }

  e2eAllySquadOrder(): string {
    return this.stage.contractAllies.currentOrder();
  }

  e2eAutoAttackEnabled(): boolean {
    return this.stage.autoAttackEnabled;
  }

  e2eSetAutoAttackEnabled(on: boolean): void {
    this.stage.autoAttackEnabled = on;
    this.combatHud?.refreshAutoToggle();
  }
}

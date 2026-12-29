import Phaser from "phaser";
import { tuning } from "../tuning/gameTuning";
import { reportFatal } from "../ui/panels/FatalErrorPanel";
import { debugEconomyPolicy } from "../debug/debugEconomy";
import { createDefaultAutoCastSpellIds } from "../content/spellBarAutoCast";
import type { SaveGame } from "../core/save/saveTypes";
import type { DataStore } from "../core/data/DataStore";
import {
  createNewSave,
  normalizeSave,
  prepareDefenseNight,
  syncPlayerHpMax,
} from "../core/save/GameState";
import { saveProgress } from "../core/save/autoSave";
import { setActiveSaveSlot } from "../core/save/activeSlot";
import { showTouchInput } from "../debug/DebugState";
import { applySaveDebugSettings } from "../debug/saveDebugSettings";
import { applySaveLoadout } from "../talents/talentRuntime";
import { activateStoryQuests } from "../systems/questRules";
import { pointsAvailable } from "../talents/talentRanks";
import {
  DEBUG_MENU_CLOSE,
  resumeFromDebugMenu,
} from "../debug/debugMenuLifecycle";
import { FpsDebugOverlay } from "../debug/FpsDebugOverlay";
import { TouchInputDebugDraw } from "../debug/TouchInputDebugDraw";
import { configureSceneInput } from "../input/inputTuning";
import {
  blocksBaseLayerInput,
  clearInputModalities,
  INPUT_MODALITY,
  INPUT_MODALITY_CHANGED,
  popInputModality,
} from "../input/inputModality";
import { setContainerInputEnabled } from "../input/setContainerInputEnabled";
import type { createTouchButton } from "../ui/touch/touchButton";
import { isE2EEnabled } from "../e2e/e2eMode";
import { publishE2E } from "../e2e/e2eGlobal";
import type { SpellBarSortPanel } from "../ui/panels/SpellBarSortPanel";
import { readLayoutPick } from "../core/defenseLayoutPick";
import { readMapPick } from "../core/defenseMapPick";
import { applyDefenseMapById } from "../core/data/applyDefenseMaps";
import {
  setEndlessDefenseRun,
  setNightDefenseRun,
  setWavePlannerDefenseRun,
  type EndlessRunSelection,
} from "../core/defenseRunMode";
import type { WaveGroup } from "../core/data/DataStore";
import {
  spawnTownBuildingControls,
  type TownBuildingControl,
} from "./town/TownBuildings";
import {
  handleTownBuildingTap,
  townBuildingPlateInfo,
} from "../systems/townBuildingMenu";
import type { TownBuildingDef } from "../core/data/townBuildingTypes";
import {
  townBuildingArtTier,
  townGrowthView,
  type TownGrowthView,
} from "../world/townIso/townGrowth";
import { TOWN_ISO_BUILDING_TIERS } from "../world/townIso/townIsoStageData";
import { TownIsoWorld } from "./town/TownIsoWorld";
import { playCoinDeltaSfx } from "../audio/coinEconomySfx";
import { activeMusicTrack, playMusic, stopMusic } from "../audio/music";
import { playUiSfx } from "../audio/uiSfx";
import { markBoot, measureBoot } from "../core/bootPerf";
import { applyPixelRenderDebugSettings } from "../core/render/pixelRenderDebug";
import {
  ensureTownPanelArt,
  ensureTownReachableReady,
  isTownReachableReady,
  SCENE_STATUS_DESTROYED,
  SCENE_STATUS_SHUTDOWN,
} from "./loading/GameAssetLoader";
import { markE2EAssetsLoaded } from "../e2e/e2eAssets";
import {
  createTownHeader,
  createTownHeaderButtons,
  type TownHud,
} from "./town/TownHeader";
import { TownOverlays } from "./town/TownOverlays";
import { launchDayActivity } from "./town/dayActivityLaunch";
import { launchReverseSiegeDefense } from "./town/defenseLaunch";
import { GAME } from "../config";
import {
  readSafeInsets,
  townPlateBottomLimit,
} from "../ui/layout/screenLayout";
import { dismissTownSetupScenes } from "./town/townSetupSceneLifecycle";
import {
  collectTownUiTapTargets,
  isTownTouchButtonPressed,
  e2eEndlessSelections,
} from "./town/TownSceneE2E";
import { collectTownTouchDebugUiRects } from "./town/TownTouchDebug";
import { isPointerOverInteractive } from "../input/pointerOverInteractive";
import { getDataStore, getSave, setSave } from "../core/registryKeys";
import { createSaveFailureNotice } from "../ui/panels/SaveFailureNotice";
import { attachSaveRecovery } from "../ui/panels/SaveRecoveryPanel";

export class TownScene extends Phaser.Scene {
  private save!: SaveGame;
  private hud!: TownHud;
  private world!: TownIsoWorld;
  private debugButton!: ReturnType<typeof createTouchButton>;
  private gearButton!: ReturnType<typeof createTouchButton>;
  private talentsButton!: ReturnType<typeof createTouchButton>;
  private settingsButton!: ReturnType<typeof createTouchButton>;
  private fullscreenButton!: ReturnType<typeof createTouchButton>;
  /** Repaints the Talents button's unspent-vigil badge. */
  private setTalentVigils: ((n: number) => void) | null = null;
  private buildingControls = new Map<string, TownBuildingControl>();
  private statusFlashEvent: Phaser.Time.TimerEvent | null = null;
  private pendingStatusMessage: string | null = null;
  private touchDebug!: TouchInputDebugDraw;
  private fpsOverlay!: FpsDebugOverlay;
  private readonly overlays = new TownOverlays(this, {
    getSave: () => this.save,
    onSpellBarSorted: (result) => {
      this.save.spellBar = result;
      saveProgress(this.save);
      setSave(this.registry, this.save);
    },
    onStartEndless: (selections, infiniteHp) =>
      this.overlays.transitionToDefense(() =>
        this.beginEndlessDefense(selections, infiniteHp),
      ),
    onStartWavePlanner: (groups) =>
      this.overlays.transitionToDefense(() =>
        this.beginWavePlannerDefense(groups),
      ),
    onLoadSaveSlot: (save, slotIndex) => this.applyLoadedSave(save, slotIndex),
    onStartNewSaveSlot: (slotIndex) => this.startNewSave(slotIndex),
    onGearChanged: (save) => this.applyGearChange(save),
    onShopStockChanged: (save) => this.applyShopStockChange(save),
    onWallUpgraded: (save, message) => this.applyWallUpgrade(save, message),
    onFortifyChanged: (save) => this.applyFortifyChange(save),
    onFortifyClosed: () => this.refreshStatus(getDataStore(this.registry)),
    onDayChanged: (save) => this.applyDayChange(save),
    onStartNight: () =>
      this.overlays.transitionToDefense(() => this.beginDefenseNight()),
    onStartAdventure: () => {
      const id = this.save.day?.activeRun?.activityId;
      if (id) launchDayActivity(this, id);
    },
    onStartDefense: () => {
      const id = this.save.day?.activeRun?.activityId;
      launchReverseSiegeDefense(this, id);
    },
  });
  private readonly onInputModalityChanged = (): void => {
    this.syncTownBaseInput();
    // Closing the day planner stops its track: resume Town's own loop when no
    // modal owns the screen.
    if (!blocksBaseLayerInput(this) && activeMusicTrack() === null) {
      playMusic(this, "town");
    }
  };
  private readonly onDebugMenuClose = (): void => {
    popInputModality(this, INPUT_MODALITY.debugMenu.id);
    resumeFromDebugMenu(this);
  };

  constructor() {
    super({ key: "Town" });
  }

  /** `statusMessage` is a one-shot line passed by the scene that returns here. */
  init(data?: { statusMessage?: string }): void {
    this.pendingStatusMessage = data?.statusMessage ?? null;
  }

  create(): void {
    configureSceneInput(this);
    playMusic(this, "town");
    applyPixelRenderDebugSettings(this.game);
    this.syncSaveFromRegistry();
    if (!this.save.spellBar.autoCastSpellIds) {
      this.save.spellBar.autoCastSpellIds = createDefaultAutoCastSpellIds();
    }
    const store = getDataStore(this.registry);
    this.applyCampaignDefenseMap(store);
    const storySave = activateStoryQuests(this.save, store.quests);
    if (storySave !== this.save) {
      this.save = storySave;
      saveProgress(this.save);
      setSave(this.registry, this.save);
    }
    applySaveLoadout(this.save);

    this.hud = createTownHeader(this);
    this.hud.showStatus(this.save, store);
    this.world = new TownIsoWorld(this);
    const growth = townGrowthView(this.save.buildings);
    this.world.build(growth.stage, growth.nextStageTownLevel);

    const controls = spawnTownBuildingControls(
      this,
      store.townBuildings,
      store.townLayout,
      {
        viewFor: (buildingId, def) =>
          this.buildingView(store, buildingId, def, growth),
        onTap: (buildingId, def) =>
          this.onTownBuildingTap(store, buildingId, def),
        // The bar rides above the home indicator; the lowest plates (the Yard)
        // stop with it instead of sliding under it.
        plateBottomLimit: townPlateBottomLimit(GAME.height, readSafeInsets()),
      },
    );
    for (const c of controls) {
      this.buildingControls.set(c.buildingId, c);
    }
    this.refreshStatus(store);
    if (this.pendingStatusMessage) {
      const message = this.pendingStatusMessage;
      this.pendingStatusMessage = null;
      this.flashTransientStatus(message, store);
    }

    const buttons = createTownHeaderButtons(this, {
      vigils: pointsAvailable(
        this.save.talents,
        debugEconomyPolicy(this.registry),
      ),
      onDebug: () => this.overlays.launchDebugMenu(),
      onGear: () => {
        this.syncSaveFromRegistry();
        this.overlays.openGearPanel();
      },
      onTalents: () => {
        this.syncSaveFromRegistry();
        this.overlays.openTalentPanel();
      },
      onSettings: () => {
        this.overlays.openSettingsPanel();
      },
    });
    this.debugButton = buttons.debugButton;
    this.gearButton = buttons.gearButton;
    this.talentsButton = buttons.talentsButton;
    this.settingsButton = buttons.settingsButton;
    this.fullscreenButton = buttons.fullscreenButton;
    this.setTalentVigils = buttons.setTalentVigils;

    this.touchDebug = new TouchInputDebugDraw(this);
    this.fpsOverlay = new FpsDebugOverlay(this);
    const saveNotice = createSaveFailureNotice(this);
    this.events.once("shutdown", () => saveNotice.destroy());
    attachSaveRecovery(this);
    this.events.on(INPUT_MODALITY_CHANGED, this.onInputModalityChanged);
    this.game.events.on(DEBUG_MENU_CLOSE, this.onDebugMenuClose);
    this.events.on("shutdown", () => {
      dismissTownSetupScenes(this.game);
      this.events.off(INPUT_MODALITY_CHANGED, this.onInputModalityChanged);
      this.game.events.off(DEBUG_MENU_CLOSE, this.onDebugMenuClose);
      clearInputModalities(this);
      if (this.statusFlashEvent) {
        this.statusFlashEvent.remove(false);
        this.statusFlashEvent = null;
      }
      this.overlays.teardown();
      stopMusic(this);
      this.buildingControls.clear();
      this.world.destroy();
      this.touchDebug.destroy();
      this.fpsOverlay.destroy();
    });

    this.startTownPrefetch(store);

    if (isE2EEnabled()) {
      publishE2E({ scene: "Town", ready: true });
    }
  }

  e2eStartNight(): void {
    this.overlays.transitionToDefense(() => this.beginDefenseNight());
  }

  e2eGetUiTapTargets(): Record<string, { x: number; y: number }> {
    return collectTownUiTapTargets(
      getDataStore(this.registry),
      this.buildingControls,
      this.overlays,
      blocksBaseLayerInput(this)
        ? []
        : [
            ["town-gear", this.gearButton.container],
            ["town-talents", this.talentsButton.container],
            ["town-settings", this.settingsButton.container],
            ["town-debug", this.debugButton.container],
          ],
    );
  }

  e2eGetSpellSortSlotHitRects(): ReturnType<
    SpellBarSortPanel["e2eSlotHitRects"]
  > {
    return this.overlays.spellSortPanel?.e2eSlotHitRects() ?? [];
  }

  e2eGetSpellSortBarSlots(): string[] {
    return this.overlays.spellSortPanel?.e2eBarSlots() ?? [];
  }

  e2eTownBuildingDebugRectCount(): number {
    return this.e2eTownTouchDebugRectCount();
  }

  e2eTownTouchDebugRectCount(): number {
    return collectTownTouchDebugUiRects(this, this.touchDebug, this.overlays)
      .length;
  }

  e2eIsTouchButtonPressed(testId: string): boolean {
    return isTownTouchButtonPressed(this.buildingControls, testId);
  }

  e2eOpenSpellSortPanel(): void {
    this.syncSaveFromRegistry();
    this.overlays.openSpellSortPanel();
  }

  e2eIsSpellSortPanelOpen(): boolean {
    return this.overlays.spellSortPanel?.isOpen ?? false;
  }

  e2eOpenEndlessPanel(): void {
    this.overlays.openEndlessPanel();
  }

  e2eStartEndless(enemyId: string, infiniteHp = false): void {
    const selections = e2eEndlessSelections(
      getDataStore(this.registry),
      enemyId,
    );
    this.overlays.transitionToDefense(() =>
      this.beginEndlessDefense(selections, infiniteHp),
    );
  }

  /** Background prefetch of everything reachable from Town; Retry panel on failure. */
  private startTownPrefetch(store: DataStore): void {
    markBoot("defensegame:town-prefetch-start");
    // The Traitwright's workshop art is not on the boot batch (Town's first
    // frame) and not on the night gate: warm it once the prefetch has settled.
    void ensureTownReachableReady(this, store)
      .then(() => ensureTownPanelArt(this))
      .catch(() => undefined);
    void ensureTownReachableReady(this, store)
      .then(() => {
        // The prefetch outlives the scene if the player leaves (or a test tears
        // the game down); the ScenePlugin's manager is null by then.
        if (!this.scene?.manager) return;
        // A night start hands the deferred batches to Defense, which reports
        // them when they land: an interrupted prefetch has not finished the
        // job, so it must not end the boot mark or publish `assetsLoaded`.
        if (!isTownReachableReady(this.game, store)) return;
        markBoot("defensegame:town-prefetch-end");
        measureBoot(
          "defensegame:town-prefetch",
          "defensegame:town-prefetch-start",
          "defensegame:town-prefetch-end",
        );
        // Verifies the textures itself, so the flag cannot claim art that is
        // not there (the night publishes the same flag when it took the load).
        markE2EAssetsLoaded(this.game);
      })
      .catch((err) => {
        // A scene stop (delete-save restart, night start) interrupts the
        // prefetch; that is expected, not a load failure. Detect it from the
        // scene's terminal status instead of an error message string.
        const status = this.sys?.settings?.status;
        const sceneStopped =
          status === SCENE_STATUS_SHUTDOWN || status === SCENE_STATUS_DESTROYED;
        if (sceneStopped || !this.scene?.manager || !this.scene.isActive()) {
          return;
        }
        // This background warm-up failure must not trap the player: the panel
        // is modal and covers every town touch area, so it needs a Close. A
        // night start gates its own assets separately (transitionToDefense).
        reportFatal(this, {
          title: "Could not load town assets",
          message: "Check your connection and try again.",
          error: err,
          onRetry: () => this.startTownPrefetch(store),
          onClose: () => {},
        });
      });
  }

  /**
   * Re-read the live save from the registry (the source of truth). E2E `setSave`
   * and other scenes write the registry only, so panels reopen on the latest save.
   */
  private syncSaveFromRegistry(): void {
    this.save = getSave(this.registry);
  }

  /** Re-enable town layout + header chrome only when no modal owns input. */
  private syncTownBaseInput(): void {
    const enabled = !blocksBaseLayerInput(this);
    for (const control of this.buildingControls.values()) {
      control.setInputEnabled(enabled);
    }
    setContainerInputEnabled(this.debugButton.container, enabled);
    setContainerInputEnabled(this.gearButton.container, enabled);
    setContainerInputEnabled(this.talentsButton.container, enabled);
    setContainerInputEnabled(this.settingsButton.container, enabled);
    setContainerInputEnabled(this.fullscreenButton.container, enabled);
  }

  /** A confirmed wall level: persist it, play the purchase and flash its HP. */
  private applyWallUpgrade(save: SaveGame, message: string): void {
    const goldBefore = this.save.gold;
    this.save = save;
    playCoinDeltaSfx(this, goldBefore, save.gold);
    playUiSfx(this, "upgrade");
    saveProgress(this.save);
    setSave(this.registry, this.save);
    const store = getDataStore(this.registry);
    this.refreshStatus(store);
    this.flashTransientStatus(message, store);
  }

  /** Fortify spent / refunded gold or changed the layout: persist without re-baking Town. */
  private applyFortifyChange(save: SaveGame): void {
    this.save = save;
    saveProgress(this.save);
    setSave(this.registry, this.save);
  }

  /** Gear / talent changes: persist, re-apply gear + talent stats and refresh the header. */
  private applyGearChange(save: SaveGame): void {
    this.save = syncPlayerHpMax(save);
    saveProgress(this.save);
    setSave(this.registry, this.save);
    applySaveLoadout(this.save);
    this.refreshStatus(getDataStore(this.registry));
    this.setTalentVigils?.(
      pointsAvailable(this.save.talents, debugEconomyPolicy(this.registry)),
    );
  }

  /**
   * A shop refilled its stock: only `save.shops` changed, so persist the save
   * without the gear/loadout work or the town re-bake `applyGearChange` runs —
   * that refresh used to sit on the first shop open of every night.
   */
  private applyShopStockChange(save: SaveGame): void {
    this.save = save;
    saveProgress(this.save);
    setSave(this.registry, this.save);
  }

  /** Planner commit (gold, flags, materials, time spent): persist and refresh the header. */
  private applyDayChange(save: SaveGame): void {
    this.save = save;
    saveProgress(this.save);
    setSave(this.registry, this.save);
    this.refreshStatus(getDataStore(this.registry));
  }

  /** Make the slot the live run (autosaves now go there) and restart Town. */
  private applyLoadedSave(save: SaveGame, slotIndex: number): void {
    const next = normalizeSave(save);
    applySaveDebugSettings(this.game, next.debug);
    setActiveSaveSlot(slotIndex);
    saveProgress(next);
    setSave(this.registry, next);
    this.time.delayedCall(0, () => this.scene.restart());
  }

  /** Start over in a slot: fresh save, autosaves from there, Town restarts. */
  private startNewSave(slotIndex: number): void {
    const fresh = createNewSave();
    applySaveDebugSettings(this.game, fresh.debug);
    setActiveSaveSlot(slotIndex);
    saveProgress(fresh);
    setSave(this.registry, fresh);
    this.time.delayedCall(0, () => this.scene.restart());
  }

  private beginDefenseNight(): void {
    this.beginDefenseRun(() => setNightDefenseRun(this.registry));
  }

  /** A debug run starts on the map picked on its setup panel, not the campaign's. */
  private applyPickedDefenseMap(): void {
    const store = getDataStore(this.registry);
    if (!store.defenseMaps) return;
    const id = readMapPick(
      this.registry,
      store.defenseMaps.maps.map((m) => m.id),
      store.campaignDefenseMapId,
    );
    if (id) applyDefenseMapById(store.defenseMaps, id);
  }

  /** Town and campaign nights always use the map Boot applied. */
  private applyCampaignDefenseMap(store: DataStore): void {
    if (!store.defenseMaps || !store.campaignDefenseMapId) return;
    applyDefenseMapById(store.defenseMaps, store.campaignDefenseMapId);
  }

  private beginEndlessDefense(
    selections: EndlessRunSelection[],
    infiniteHp: boolean,
  ): void {
    this.applyPickedDefenseMap();
    this.beginDefenseRun(() =>
      setEndlessDefenseRun(
        this.registry,
        selections,
        infiniteHp,
        readLayoutPick(this.registry, this.save),
      ),
    );
  }

  private beginWavePlannerDefense(groups: WaveGroup[]): void {
    this.applyPickedDefenseMap();
    this.beginDefenseRun(() =>
      setWavePlannerDefenseRun(
        this.registry,
        groups,
        readLayoutPick(this.registry, this.save),
      ),
    );
  }

  /** Prepare + persist the night save, set the run mode, start Defense. */
  private beginDefenseRun(setRunMode: () => void): void {
    dismissTownSetupScenes(this.game);
    this.save = prepareDefenseNight(this.save);
    saveProgress(this.save);
    setSave(this.registry, this.save);
    setRunMode();
    this.scene.start("Defense");
  }

  override update(_time: number, delta: number): void {
    this.world.tick(delta);
    this.fpsOverlay.tick(this.registry, delta, this.game);
    if (!showTouchInput(this.registry)) {
      this.touchDebug.clear();
      return;
    }
    this.touchDebug.draw({
      pointerUiBlocked: (pointer) => isPointerOverInteractive(this, pointer),
      uiScreenRects: collectTownTouchDebugUiRects(
        this,
        this.touchDebug,
        this.overlays,
      ),
    });
  }

  private onTownBuildingTap(
    store: DataStore,
    _buildingId: string,
    def: (typeof store.townBuildings)[string],
  ): void {
    if (blocksBaseLayerInput(this)) return;
    this.syncSaveFromRegistry();
    const goldBefore = this.save.gold;
    const { save, result } = handleTownBuildingTap(
      store,
      this.save,
      def,
      debugEconomyPolicy(this.registry),
    );
    if (result.kind === "startNight") {
      this.overlays.transitionToDefense(() => this.beginDefenseNight());
      return;
    }
    if (result.kind === "openDayPlanner") {
      this.overlays.openDayPlannerPanel();
      return;
    }
    if (result.kind === "openSpellBar") {
      this.overlays.openSpellSortPanel();
      return;
    }
    if (result.kind === "openEndlessMode") {
      this.overlays.openEndlessPanel();
      return;
    }
    if (result.kind === "openWavePlanner") {
      this.overlays.openWavePlannerPanel();
      return;
    }
    if (result.kind === "openFortify") {
      this.syncSaveFromRegistry();
      this.overlays.openFortify();
      return;
    }
    if (result.kind === "openSaveMenu") {
      this.overlays.openSaveMenuPanel();
      return;
    }
    if (result.kind === "openTraitwright") {
      this.syncSaveFromRegistry();
      this.overlays.openTraitwrightPanel();
      return;
    }
    if (result.kind === "openWallUpgrade") {
      this.syncSaveFromRegistry();
      this.overlays.openWallUpgrade();
      return;
    }
    if (result.kind === "openShop") {
      this.syncSaveFromRegistry();
      this.overlays.openShopInterior(result.shop);
      return;
    }
    if (result.kind === "upgraded" || result.kind === "capRaised") {
      this.save = save;
      playCoinDeltaSfx(this, goldBefore, save.gold);
      playUiSfx(this, "upgrade");
      saveProgress(this.save);
      setSave(this.registry, this.save);
      this.refreshStatus(store);
    }
    this.flashTransientStatus(result.message, store);
  }

  /** Art tier + name plate for one building at the current town growth. */
  private buildingView(
    store: DataStore,
    buildingId: string,
    def: TownBuildingDef,
    growth: TownGrowthView,
  ) {
    const tiers = TOWN_ISO_BUILDING_TIERS[buildingId] ?? [];
    const idx = townBuildingArtTier(def, this.save.buildings, growth.stage);
    const tier = tiers[idx] ?? tiers[tiers.length - 1];
    if (!tier) throw new Error(`No isometric art for ${buildingId}`);
    return {
      tier,
      plate: townBuildingPlateInfo(
        store,
        this.save,
        def,
        debugEconomyPolicy(this.registry),
      ),
    };
  }

  /** Town growth (stage scenery), building tiers and plates from the current save. */
  private refreshBuildingOverlays(store: DataStore): void {
    const growth = townGrowthView(this.save.buildings);
    this.world.build(growth.stage, growth.nextStageTownLevel);
    for (const [id, control] of this.buildingControls) {
      const def = store.townBuildings[id];
      if (!def) continue;
      control.update(this.buildingView(store, id, def, growth));
    }
    this.world.bake(
      [...this.buildingControls.values()].map((c) => c.bakeArt()),
    );
    this.hud.update(this.save, growth);
  }

  private flashTransientStatus(message: string, store: DataStore): void {
    this.hud.showMessage(message);
    if (this.statusFlashEvent) {
      this.statusFlashEvent.remove(false);
    }
    this.statusFlashEvent = this.time.delayedCall(
      tuning("gameplay").feel.townStatusMs,
      () => {
        this.statusFlashEvent = null;
        this.refreshStatus(store);
      },
    );
  }

  private refreshStatus(store: DataStore): void {
    this.hud.showStatus(this.save, store);
    this.refreshBuildingOverlays(store);
  }
}

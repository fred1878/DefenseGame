import type Phaser from "phaser";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import type { WaveGroup } from "../../core/data/DataStore";
import type { EndlessRunSelection } from "../../core/defenseRunMode";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  ensureNightLaunchReady,
  ensureTownReachableReady,
  isNightLaunchReady,
  isTownReachableReady,
} from "../loading/GameAssetLoader";
import { launchDebugMenuFromHost } from "../../debug/debugMenuLifecycle";
import { SpellBarSortPanel } from "../../ui/panels/SpellBarSortPanel";
import { TownDefenseLoadingOverlay } from "../../ui/panels/TownDefenseLoadingOverlay";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { getGearCatalog } from "../../gear/gearCatalog";
import { getLootConfig } from "../../gear/loot";
import { createRng, randomSeed } from "../../core/rng";
import {
  defaultShopContext,
  ensureShopStock,
  type ShopId,
} from "../../gear/shops";
import { InventoryPanel } from "../../ui/panels/InventoryPanel";
import { ShopPanel } from "../../ui/panels/ShopPanel";
import type { GearPanelContext } from "../../ui/gearPanel/gearPanelLogic";
import { SaveMenuPanel } from "../../ui/panels/SaveMenuPanel";
import { TalentPanel } from "../../ui/panels/TalentPanel";
import { TraitwrightPanel } from "../../ui/panels/TraitwrightPanel";
import { DayPlannerOverlay } from "../../ui/panels/DayPlannerOverlay";
import { DayShopPanel } from "../../ui/panels/DayShopPanel";
import { defaultDayShopContext } from "../../systems/dayShopRules";
import type { ScreenRect } from "../../ui/layout/screenLayout";
import {
  isEndlessModeSetupActive,
  isFortifyActive,
  isWavePlannerSetupActive,
  openEndlessModeSetupScene,
  openFortifyScene,
  openTownShopInteriorScene,
  openWavePlannerSetupScene,
} from "./townSetupSceneLifecycle";
import { getDataStore } from "../../core/registryKeys";
import { turnInEveningQuest } from "../../systems/questRules";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import { WallUpgradePanel } from "../../ui/panels/WallUpgradePanel";
import { SettingsOverlay } from "../../ui/panels/SettingsOverlay";

/** Scene callbacks the Town overlays need (save access + run launch). */
export type TownOverlaysHost = {
  getSave(): SaveGame;
  /** Persist the sorted spell bar (called before the panel reference clears). */
  onSpellBarSorted(result: SaveGame["spellBar"]): void;
  onStartEndless(selections: EndlessRunSelection[], infiniteHp: boolean): void;
  onStartWavePlanner(groups: WaveGroup[]): void;
  /** Persist the slot and restart Town with the loaded save. */
  onLoadSaveSlot(save: SaveGame, slotIndex: number): void;
  /** Write a fresh save into the slot and restart Town on it. */
  onStartNewSaveSlot(slotIndex: number): void;
  /** Persist gear / gold / talent changes from the Gear and Talents panels. */
  onGearChanged(save: SaveGame): void;
  /**
   * Persist a shop stock refill, which changes only `save.shops`. Kept apart
   * from `onGearChanged` so Town can skip the loadout and town re-bake.
   */
  onShopStockChanged(save: SaveGame): void;
  /** Persist a confirmed wall level and play its purchase feedback. */
  onWallUpgraded(save: SaveGame, message: string): void;
  /** Persist a Fortify change (layout, gold, Yard level). */
  onFortifyChanged(save: SaveGame): void;
  /** Fortify closed: refresh Town from the (possibly changed) save. */
  onFortifyClosed(): void;
  /** Persist a day planner commit (day, gold, flags, buffs). */
  onDayChanged(save: SaveGame): void;
  /** Start the night from the planner's Start night button. */
  onStartNight(): void;
  /** Commit or resume an outing: load and start AdventureScene. */
  onStartAdventure(): void;
  /** Commit or resume a defense day activity. */
  onStartDefense(): void;
};

/**
 * Town modal overlays: spell bar sort, save menu, debug launch, defense loading.
 * Endless roster and wave planner run on dedicated setup scenes (Town paused).
 */
export class TownOverlays {
  spellSortPanel: SpellBarSortPanel | null = null;
  saveMenuPanel: SaveMenuPanel | null = null;
  /** Closed save menu, kept built so reopening costs a refresh. */
  private keptSaveMenu: SaveMenuPanel | null = null;
  gearPanel: ShopPanel | InventoryPanel | null = null;
  /** Closed shop panels, kept built so reopening costs a refresh. */
  private readonly shopPanels = new Map<ShopId, ShopPanel>();
  /** The closed Inventory panel, kept built for the same reason. */
  private inventoryPanel: InventoryPanel | null = null;
  talentPanel: TalentPanel | null = null;
  /** Closed talent tree, kept built so the next open is a refresh. */
  private keptTalent: TalentPanel | null = null;
  traitwrightPanel: TraitwrightPanel | null = null;
  dayPlanner: DayPlannerOverlay | null = null;
  /** Segment vendor session opened by a shopSession activity commit. */
  dayShopPanel: DayShopPanel | null = null;
  /** The Witchlight Beacon's wall upgrade confirmation sheet. */
  wallUpgradePanel: WallUpgradePanel | null = null;
  /** Player-facing sound settings overlay, opened from the Town header. */
  settingsPanel: SettingsOverlay | null = null;
  private defenseLoadingOverlay: TownDefenseLoadingOverlay | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: TownOverlaysHost,
  ) {}

  openSpellSortPanel(): void {
    if (this.spellSortPanel?.isOpen) return;
    // The sheet draws Town boot art (parchment, grain, fonts). Spell icons
    // fill in as the icon batch arrives; it does not wait on combat sprites,
    // sound or the Defense scene.
    this.showSpellSortPanel();
  }

  /**
   * Open the sheet, or reuse the one Town keeps built from its last open: a
   * reopen costs a refresh, not a rebuild of every paper piece and label.
   */
  private showSpellSortPanel(): void {
    const save = this.host.getSave();
    if (this.spellSortPanel) {
      this.spellSortPanel.reopen(save.spellBar, save);
      return;
    }
    this.spellSortPanel = new SpellBarSortPanel(
      this.scene,
      save.spellBar,
      (result) => this.host.onSpellBarSorted(result),
      save,
    );
  }

  openWavePlannerPanel(): void {
    if (isWavePlannerSetupActive(this.scene.game)) return;
    openWavePlannerSetupScene(this.scene, {
      onStart: (groups) => this.host.onStartWavePlanner(groups),
      onEditLayout: () => this.openFortify(true),
    });
  }

  openFortify(startInSandbox = false): void {
    if (isFortifyActive(this.scene.game)) return;
    openFortifyScene(this.scene, {
      startInSandbox,
      getSave: () => this.host.getSave(),
      onSaveChanged: (save) => this.host.onFortifyChanged(save),
      onClose: () => this.host.onFortifyClosed(),
    });
  }

  openSaveMenuPanel(): void {
    if (this.saveMenuPanel?.isOpen) return;
    if (this.keptSaveMenu) {
      this.saveMenuPanel = this.keptSaveMenu;
      this.keptSaveMenu.reopen();
      return;
    }
    const panel = new SaveMenuPanel(
      this.scene,
      () => this.host.getSave(),
      (save, slotIndex) => {
        this.clearSaveMenu();
        this.host.onLoadSaveSlot(save, slotIndex);
      },
      (slotIndex) => {
        this.clearSaveMenu();
        this.host.onStartNewSaveSlot(slotIndex);
      },
      () => {
        this.saveMenuPanel = null;
      },
    );
    this.keptSaveMenu = panel;
    this.saveMenuPanel = panel;
  }

  private clearSaveMenu(): void {
    this.keptSaveMenu?.destroy();
    this.keptSaveMenu = null;
    this.saveMenuPanel = null;
  }

  /** Blacksmith or night market: enter the interior scene (art + shop sheet). */
  openShopInterior(shop: ShopId): void {
    if (this.gearPanel?.isOpen) return;
    openTownShopInteriorScene(this.scene, {
      shop,
      getSave: () => this.host.getSave(),
      onGearChanged: (save) => this.host.onGearChanged(save),
      onShopStockChanged: (save) => this.host.onShopStockChanged(save),
    });
  }

  /** Inventory (town Gear button), or a shop (trader / blacksmith) with Buy + Sell tabs. */
  openGearPanel(shop?: ShopId): void {
    if (this.gearPanel) return;
    // Both kinds of gear panel are kept alive between opens: `close()` only
    // suspends one, so a reopen is a refresh instead of a rebuild of every card
    // and text.
    if (!shop && this.inventoryPanel) {
      this.gearPanel = this.inventoryPanel;
      this.inventoryPanel.reopen();
      return;
    }
    const catalog = getGearCatalog();
    const ctx: GearPanelContext = {
      catalog,
      loot: getLootConfig(),
      registry: this.scene.registry,
    };
    if (shop) {
      const store = getDataStore(this.scene.registry);
      const rng = createRng(randomSeed());
      ctx.shop = {
        id: shop,
        ctx: defaultShopContext(catalog),
        buildings: store.buildings,
        rng,
      };
      const before = this.host.getSave();
      const stocked = ensureShopStock(before, ctx.shop.ctx, rng);
      if (stocked !== before) this.host.onShopStockChanged(stocked);

      const cached = this.shopPanels.get(shop);
      if (cached) {
        this.gearPanel = cached;
        cached.reopen();
        return;
      }
      const shopPanel = new ShopPanel(
        this.scene,
        () => this.host.getSave(),
        (save) => this.host.onGearChanged(save),
        () => {
          this.gearPanel = null;
        },
        ctx,
      );
      this.shopPanels.set(shop, shopPanel);
      this.gearPanel = shopPanel;
      return;
    }
    const inventory = new InventoryPanel(
      this.scene,
      () => this.host.getSave(),
      (save) => this.host.onGearChanged(save),
      () => {
        this.gearPanel = null;
      },
      ctx,
    );
    this.inventoryPanel = inventory;
    this.gearPanel = inventory;
  }

  /** Talent tree; learn / reset persist through `onGearChanged` (stats re-apply). */
  openTalentPanel(): void {
    if (this.talentPanel) return;
    if (this.keptTalent) {
      this.talentPanel = this.keptTalent;
      this.keptTalent.reopen();
      return;
    }
    const panel = new TalentPanel(
      this.scene,
      () => this.host.getSave(),
      (save) => this.host.onGearChanged(save),
      () => {
        this.talentPanel = null;
      },
    );
    this.keptTalent = panel;
    this.talentPanel = panel;
  }

  /** Traitwright's Hall: salvage to learn a trait, imprint a learned one for gold. */
  openTraitwrightPanel(): void {
    if (this.traitwrightPanel) return;
    this.traitwrightPanel = new TraitwrightPanel(
      this.scene,
      () => this.host.getSave(),
      (save) => this.host.onGearChanged(save),
      () => {
        this.traitwrightPanel = null;
      },
      getGearCatalog(),
    );
  }

  /** Day planner, opened from Gallows Square on a calendar day. */
  openDayPlannerPanel(): void {
    if (this.dayPlanner) return;
    const startActivity = (id: string): void => {
      const cfg = getDayActivitiesConfig();
      const def = cfg.activities.find((row) => row.id === id);
      if (def?.kind === "defense") this.host.onStartDefense();
      else this.host.onStartAdventure();
    };
    const store = getDataStore(this.scene.registry);
    this.dayPlanner = new DayPlannerOverlay(
      this.scene,
      () => this.host.getSave(),
      (save) => this.host.onDayChanged(save),
      () => {
        this.dayPlanner = null;
      },
      () => this.host.onStartNight(),
      startActivity,
      startActivity,
      {
        quests: store.quests,
        onTalentLecture: () => this.openTalentPanel(),
        onQuestTurnIn: (questId) => {
          const save = this.host.getSave();
          const next = turnInEveningQuest(save, questId, store.quests);
          this.host.onDayChanged(next);
        },
        onOpenShopSession: (shopId) => this.openDayShopPanel(shopId),
      },
    );
  }

  /** Special day vendor: shows today's rolled stock until dismissed. */
  openDayShopPanel(shopId: string): void {
    if (this.dayShopPanel) return;
    const store = getDataStore(this.scene.registry);
    const shop = store.dayShops.shops.find((row) => row.id === shopId);
    if (!shop) return;
    const ctx = defaultDayShopContext();
    this.dayShopPanel = new DayShopPanel(this.scene, {
      getSave: () => this.host.getSave(),
      onSaveChange: (save) => this.host.onGearChanged(save),
      onDismiss: () => {
        this.dayShopPanel = null;
      },
      shop,
      ctx,
      policy: debugEconomyPolicy(this.scene.registry),
    });
  }

  /** Witchlight Beacon: confirm the next wall level on its upgrade sheet. */
  openWallUpgrade(): void {
    if (this.wallUpgradePanel) return;
    const store = getDataStore(this.scene.registry);
    this.wallUpgradePanel = new WallUpgradePanel(
      this.scene,
      {
        getSave: () => this.host.getSave(),
        buildings: store.buildings,
        onSaveChange: (save, message) =>
          this.host.onWallUpgraded(save, message),
        onDismiss: () => {
          this.wallUpgradePanel = null;
        },
      },
      debugEconomyPolicy(this.scene.registry),
    );
  }

  /** Player-facing sound settings (separate SFX and music volume). */
  openSettingsPanel(): void {
    if (this.settingsPanel) return;
    this.settingsPanel = new SettingsOverlay(this.scene, () => {
      this.settingsPanel = null;
    });
  }

  openEndlessPanel(): void {
    if (isEndlessModeSetupActive(this.scene.game)) return;
    openEndlessModeSetupScene(this.scene, {
      onStart: (selections, infiniteHp) =>
        this.host.onStartEndless(selections, infiniteHp),
      onEditLayout: () => this.openFortify(true),
    });
  }

  launchDebugMenu(): void {
    const store = getDataStore(this.scene.registry);
    const launch = () => {
      // A night can start while the prefetch is still running: Town is stopped
      // by the time it settles, and there is no host left to open the overlay
      // over (it would land on the night instead).
      if (!this.scene.sys.isActive()) return;
      launchDebugMenuFromHost(this.scene);
    };
    if (isTownReachableReady(this.scene.game, store)) {
      launch();
      return;
    }
    void ensureTownReachableReady(this.scene, store).then(launch, (err) =>
      // The debug menu's chunk rides this prefetch, so a failed (or stalled)
      // load lands here: report it instead of leaving the button a silent
      // no-op. Retry fetches again (the failed chunk is not memoised).
      this.reportLoadFailure("Could not open the debug menu", err, () =>
        this.launchDebugMenu(),
      ),
    );
  }

  /**
   * Report an on-demand load failure on Town. The panel is modal and covers
   * every touch area, so it carries a Close as well as the retry; a Town that is
   * gone (a night started while the load ran) is left alone.
   */
  private reportLoadFailure(
    title: string,
    error: unknown,
    retry: () => void,
  ): void {
    if (!this.scene.sys.isActive()) return;
    reportFatal(this.scene, {
      title,
      message: "Check your connection and try again.",
      error,
      onRetry: retry,
      onClose: () => {},
    });
  }

  teardown(): void {
    for (const panel of this.shopPanels.values()) panel.destroy();
    this.shopPanels.clear();
    this.inventoryPanel?.destroy();
    this.inventoryPanel = null;
    this.gearPanel?.destroy();
    this.gearPanel = null;
    this.keptTalent?.destroy();
    this.keptTalent = null;
    this.talentPanel = null;
    this.traitwrightPanel?.destroy();
    this.traitwrightPanel = null;
    this.dayPlanner?.destroy();
    this.dayPlanner = null;
    this.dayShopPanel?.destroy();
    this.dayShopPanel = null;
    this.wallUpgradePanel?.destroy();
    this.wallUpgradePanel = null;
    this.settingsPanel?.destroy();
    this.settingsPanel = null;
    this.clearSaveMenu();
    this.spellSortPanel?.destroy();
    this.spellSortPanel = null;
    this.defenseLoadingOverlay?.destroy();
    this.defenseLoadingOverlay = null;
  }

  /** Run `run` once night assets are ready, showing a loading overlay meanwhile. */
  transitionToDefense(run: () => void): void {
    const store = getDataStore(this.scene.registry);
    if (isNightLaunchReady(this.scene.game, store)) {
      run();
      return;
    }
    if (!this.defenseLoadingOverlay) {
      this.defenseLoadingOverlay = new TownDefenseLoadingOverlay(this.scene);
    }
    void ensureNightLaunchReady(this.scene, store)
      .then(() => {
        this.defenseLoadingOverlay?.destroy();
        this.defenseLoadingOverlay = null;
        run();
      })
      .catch((err) => {
        this.defenseLoadingOverlay?.destroy();
        this.defenseLoadingOverlay = null;
        this.reportLoadFailure("Could not load defense", err, () =>
          this.transitionToDefense(run),
        );
      });
  }

  /** Layout-derived touch-debug outlines for open town modals on this scene. */
  collectTouchDebugScreenRects(): ScreenRect[] {
    return [];
  }

  /** Merge open overlay e2e tap targets into `out` (same order as before the split). */
  collectE2eTapTargets(out: Record<string, { x: number; y: number }>): void {
    if (this.spellSortPanel) {
      Object.assign(out, this.spellSortPanel.e2eTapTargets());
    }
    if (this.saveMenuPanel) {
      Object.assign(out, this.saveMenuPanel.e2eTapTargets());
    }
    if (this.gearPanel) {
      Object.assign(out, this.gearPanel.e2eTapTargets());
    }
    if (this.talentPanel) {
      Object.assign(out, this.talentPanel.e2eTapTargets());
    }
    if (this.traitwrightPanel) {
      Object.assign(out, this.traitwrightPanel.e2eTapTargets());
    }
    if (this.dayPlanner) {
      Object.assign(out, this.dayPlanner.e2eTapTargets());
    }
    if (this.dayShopPanel) {
      Object.assign(out, this.dayShopPanel.e2eTapTargets());
    }
    if (this.wallUpgradePanel) {
      Object.assign(out, this.wallUpgradePanel.e2eTapTargets());
    }
    if (this.settingsPanel) {
      Object.assign(out, this.settingsPanel.e2eTapTargets());
    }
  }
}

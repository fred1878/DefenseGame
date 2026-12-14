import Phaser from "phaser";
import { markBoot, measureBoot } from "../core/bootPerf";
import { sliceUiPartAtlas } from "../core/render/uiPartAtlas";
import {
  queueMinimalTownBootAssets,
  runQueuedLoader,
} from "./loading/GameAssetLoader";
import { DataStore } from "../core/data/DataStore";
import { applySaveDebugSettings } from "../debug/saveDebugSettings";
import { loadSave } from "../core/save/saveRepository";
import { saveProgress } from "../core/save/autoSave";
import { seedGameplay } from "../core/rng";
import { resolveRunSeed, runSeedOverride } from "../core/runSeed";
import { applySaveLoadout } from "../talents/talentRuntime";
import { publishE2E } from "../e2e/e2eGlobal";
import { isE2EEnabled } from "../e2e/e2eMode";
import { setDataStore, setSave } from "../core/registryKeys";
import { reportFatal } from "../ui/panels/FatalErrorPanel";

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "Boot" });
  }

  preload(): void {
    this.load.setBaseURL(import.meta.env.BASE_URL);
  }

  async create(): Promise<void> {
    const store = new DataStore();
    const baseUrl = import.meta.env.BASE_URL;
    markBoot("defensegame:boot-start");
    try {
      markBoot("defensegame:boot-assets-start");
      const assetsPromise = runQueuedLoader(this, (loader) =>
        queueMinimalTownBootAssets(loader, baseUrl),
      ).then(() => {
        // Cut the UI parts out of their one sheet before Town builds its HUD.
        sliceUiPartAtlas(this);
        markBoot("defensegame:boot-assets-end");
      });
      markBoot("defensegame:boot-data-start");
      const dataPromise = store.loadTownBoot(baseUrl).then(() => {
        markBoot("defensegame:boot-data-end");
      });
      await Promise.all([assetsPromise, dataPromise]);
      measureBoot(
        "defensegame:boot-assets",
        "defensegame:boot-assets-start",
        "defensegame:boot-assets-end",
      );
      measureBoot(
        "defensegame:boot-data",
        "defensegame:boot-data-start",
        "defensegame:boot-data-end",
      );
    } catch (err) {
      reportFatal(this, {
        title: "Failed to load data",
        message: "Check your connection and try again.",
        error: err,
        onRetry: () => this.scene.restart(),
      });
      return;
    }
    const save = loadSave();
    applySaveDebugSettings(this.game, save.debug);
    // One seed per run: every gameplay roll draws from it, and `?seed=` replays
    // a reported run. The seed is stored so the debug menu can show it.
    save.runSeed = runSeedOverride() ?? resolveRunSeed(save.runSeed);
    seedGameplay(save.runSeed);
    saveProgress(save);
    applySaveLoadout(save);
    setDataStore(this.registry, store);
    setSave(this.registry, save);
    if (isE2EEnabled()) {
      publishE2E({ scene: "Boot", ready: false, assetsLoaded: false });
    }
    markBoot("defensegame:town-handoff");
    this.scene.start("Town");
  }
}

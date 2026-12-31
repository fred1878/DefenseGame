import type Phaser from "phaser";
import {
  ensureEndlessModeSetupScene,
  ensureFortifyScene,
  ensureTownShopInteriorScene,
  ensureWavePlannerSetupScene,
} from "../loading/lazyScenes";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import type { SaveGame } from "../../core/save/saveTypes";
import type { WaveGroup } from "../../core/data/DataStore";
import type { EndlessRunSelection } from "../../core/defenseRunMode";
import type { ShopId } from "../../gear/shops";

export const TOWN_ENDLESS_SETUP_SCENE_KEY = "TownEndlessSetup";
export const TOWN_WAVE_PLANNER_SETUP_SCENE_KEY = "TownWavePlannerSetup";
export const TOWN_FORTIFY_SCENE_KEY = "TownFortify";
export const TOWN_SHOP_INTERIOR_SCENE_KEY = "TownShopInterior";

export type TownShopInteriorLaunchData = {
  shop: ShopId;
  getSave: () => SaveGame;
  onGearChanged: (save: SaveGame) => void;
  onShopStockChanged: (save: SaveGame) => void;
};

export type EndlessModeSetupLaunchData = {
  onStart: (selections: EndlessRunSelection[], infiniteHp: boolean) => void;
  /** The layout picker's Edit button: open the Fortify Sandbox. */
  onEditLayout?: () => void;
};

export type WavePlannerSetupLaunchData = {
  onStart: (groups: WaveGroup[]) => void;
  /** The layout picker's Edit button: open the Fortify Sandbox. */
  onEditLayout?: () => void;
};

/** Freeze Town chrome so its interactives stay out of the input stack. */
export function pauseTownForSetup(town: Phaser.Scene): void {
  const key = town.scene.key;
  const paused = town.scene.isPaused?.(key) === true;
  if (!paused) {
    town.scene.pause(key);
  }
}

export function resumeTownFromSetup(town: Phaser.Scene): void {
  const key = town.scene.key;
  if (town.scene.isPaused?.(key) === true) {
    town.scene.resume(key);
  }
}

/**
 * Keep the paused Town's background prefetch moving while a setup panel owns
 * the screen. A paused scene emits no UPDATE and Phaser's LoaderPlugin refills
 * its download queue from that event, so without this the prefetch stops after
 * the batch already in flight: its texture uploads then land on the frames the
 * panel first draws, and the rest of the queue bursts into the next Town frame
 * when the panel closes.
 */
export function pumpPausedTownPrefetch(town: Phaser.Scene): void {
  if (town.scene.isPaused?.(town.scene.key) !== true) return;
  if (town.load.isLoading()) town.load.update();
}

export type FortifyLaunchData = {
  /** Current save (read once when Fortify opens). */
  getSave: () => SaveGame;
  /** Fortify changed the save (gold, layout, Yard level): persist it. */
  onSaveChanged: (save: SaveGame) => void;
  /** Fortify closed and Town is interactive again. */
  onClose: () => void;
  /** Open straight into the Sandbox (from a setup panel's Edit layout button). */
  startInSandbox?: boolean;
};

function launchSetupScene(
  host: Phaser.Scene,
  setupKey: string,
  data: object,
): void {
  pauseTownForSetup(host);
  const existing = host.scene.get(setupKey);
  if (existing?.scene.isActive()) {
    host.scene.stop(setupKey);
  } else if (existing && host.scene.isSleeping(setupKey)) {
    // Parked after a close: wake it with the new launch data, so the panel it
    // kept built is refreshed instead of rebuilt (a warm open).
    host.scene.wake(setupKey, data);
    host.scene.bringToTop(setupKey);
    return;
  }
  host.scene.launch(setupKey, data);
  host.scene.bringToTop(setupKey);
}

/**
 * Launch `key` once its chunk is there. Every building that opens a lazily
 * imported scene goes through here: a chunk that failed (or stalled past its
 * deadline) must not turn the tap into a silent no-op, which is how the dead
 * Yard went unreported. The panel is modal, so it carries a Close as well as
 * Retry: a player whose connection stays down must still get back to Town.
 */
function openSceneWithRecovery(
  host: Phaser.Scene,
  key: string,
  title: string,
  data: object,
  ensure: (game: Phaser.Game) => Promise<void>,
): void {
  void ensure(host.game).then(
    () => {
      // A retried or late-landing chunk can arrive after another attempt
      // already opened the scene: keep the panel that is up instead of
      // restarting it (a stall makes that overlap possible).
      if (host.game.scene.getScene(key)?.scene.isActive() === true) return;
      launchSetupScene(host, key, data);
    },
    (err: unknown) => {
      // Only the chunk fetch can fail before launchSetupScene, and Town is still
      // interactive (the pause happens inside it): report it instead of leaving
      // the tap as a silent no-op. A failed (or stalled) fetch is not memoised,
      // so Retry or the next tap queues the chunk again.
      if (!host.scene?.manager || !host.scene.isActive()) return;
      reportFatal(host, {
        title,
        message: "Check your connection and try again.",
        error: err,
        onRetry: () => openSceneWithRecovery(host, key, title, data, ensure),
        onClose: () => {},
      });
    },
  );
}

export function openEndlessModeSetupScene(
  host: Phaser.Scene,
  data: EndlessModeSetupLaunchData,
): void {
  openSceneWithRecovery(
    host,
    TOWN_ENDLESS_SETUP_SCENE_KEY,
    "Could not open the endless roster",
    data,
    ensureEndlessModeSetupScene,
  );
}

export function openWavePlannerSetupScene(
  host: Phaser.Scene,
  data: WavePlannerSetupLaunchData,
): void {
  openSceneWithRecovery(
    host,
    TOWN_WAVE_PLANNER_SETUP_SCENE_KEY,
    "Could not open the wave planner",
    data,
    ensureWavePlannerSetupScene,
  );
}

export function openFortifyScene(
  host: Phaser.Scene,
  data: FortifyLaunchData,
): void {
  openSceneWithRecovery(
    host,
    TOWN_FORTIFY_SCENE_KEY,
    "Could not open the Yard",
    data,
    ensureFortifyScene,
  );
}

export function openTownShopInteriorScene(
  host: Phaser.Scene,
  data: TownShopInteriorLaunchData,
): void {
  const title =
    data.shop === "blacksmith"
      ? "Could not enter the forge"
      : "Could not enter the stall";
  openSceneWithRecovery(
    host,
    TOWN_SHOP_INTERIOR_SCENE_KEY,
    title,
    data,
    ensureTownShopInteriorScene,
  );
}

export function isFortifyActive(game: Phaser.Game): boolean {
  return game.scene.getScene(TOWN_FORTIFY_SCENE_KEY)?.scene.isActive() === true;
}

export function isEndlessModeSetupActive(game: Phaser.Game): boolean {
  return (
    game.scene.getScene(TOWN_ENDLESS_SETUP_SCENE_KEY)?.scene.isActive() === true
  );
}

export function isWavePlannerSetupActive(game: Phaser.Game): boolean {
  return (
    game.scene.getScene(TOWN_WAVE_PLANNER_SETUP_SCENE_KEY)?.scene.isActive() ===
    true
  );
}

/**
 * Park a setup scene after its panel closed: sleep it (objects, panel and scroll
 * state kept) and hand input back to Town. Reopening wakes it and refreshes the
 * panel, the way the trader / blacksmith shops do with their kept panels.
 */
export function sleepTownSetupScene(
  setup: Phaser.Scene,
  afterTownResume?: () => void,
): void {
  const town = setup.scene.get("Town");
  if (setup.sys.isActive()) {
    setup.scene.sleep(setup.scene.key);
  }
  if (town) {
    resumeTownFromSetup(town);
  }
  afterTownResume?.();
}

export function isTownShopInteriorActive(game: Phaser.Game): boolean {
  return (
    game.scene.getScene(TOWN_SHOP_INTERIOR_SCENE_KEY)?.scene.isActive() === true
  );
}

export function isAnyTownSetupSceneActive(game: Phaser.Game): boolean {
  return (
    isEndlessModeSetupActive(game) ||
    isWavePlannerSetupActive(game) ||
    isFortifyActive(game) ||
    isTownShopInteriorActive(game)
  );
}

/** Stop setup overlays before campaign defense or when abandoning roster UI. */
export function dismissTownSetupScenes(game: Phaser.Game): void {
  for (const key of [
    TOWN_ENDLESS_SETUP_SCENE_KEY,
    TOWN_WAVE_PLANNER_SETUP_SCENE_KEY,
    TOWN_FORTIFY_SCENE_KEY,
    TOWN_SHOP_INTERIOR_SCENE_KEY,
  ]) {
    const scene = game.scene.getScene(key);
    // Sleeping scenes still hold a built panel: stop those too, so a night or a
    // fresh Town does not carry a parked roster around.
    if (scene?.scene.isActive() || scene?.scene.isSleeping?.() === true) {
      game.scene.stop(key);
    }
  }
  const town = game.scene.getScene("Town");
  if (town) {
    resumeTownFromSetup(town);
  }
}

/** Tear down a setup scene and return Town to the interactive stack. */
export function closeTownSetupScene(
  setup: Phaser.Scene,
  afterTownResume?: () => void,
): void {
  const town = setup.scene.get("Town");
  const key = setup.scene.key;
  setup.scene.stop(key);
  if (town) {
    resumeTownFromSetup(town);
  }
  afterTownResume?.();
}

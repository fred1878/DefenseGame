import type Phaser from "phaser";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { getDataStore, getSave } from "../../core/registryKeys";
import {
  resolveAdventureBootstrap,
  type AdventureBootstrapResult,
} from "../../systems/adventureBootstrap";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import { ensureAdventureScene } from "../loading/lazyScenes";
import {
  ensureDefenseAssetsLoaded,
  ensureTownFluffLoaded,
} from "../loading/GameAssetLoader";

export type AdventureLaunchDeps = {
  ensure: (game: Phaser.Game) => Promise<void>;
  ensureAssets: (scene: Phaser.Scene) => Promise<void>;
  /**
   * Deferred (cosmetic) asset queue. Fired without awaiting, so a slow or
   * failed effect sheet or sound clip can never block the launch. Adventure
   * re-queues the deferred batches on its own scene after Town's loader stops;
   * this hook exists so callers can observe or replace that tail.
   */
  ensureDeferred?: (scene: Phaser.Scene) => Promise<void>;
  report: typeof reportFatal;
  resolve: () => AdventureBootstrapResult;
};

/**
 * The Town icon batch (spell and talent icons) plus the Defense boot art. The
 * deferred FX sheets and SFX are deliberately NOT here: they are cosmetic and
 * heavy, and gating them would delay the launch for art that simply does not
 * draw if it has not arrived yet (mirrors isNightReady / ensureNightReady).
 * Adventure re-queues them on its own scene via ensureNightExtras in create().
 */
function ensureAdventureAssets(scene: Phaser.Scene): Promise<void> {
  return Promise.all([
    ensureTownFluffLoaded(scene),
    ensureDefenseAssetsLoaded(scene),
  ]).then(() => undefined);
}

/**
 * Resolve the committed outing, load the AdventureScene chunk and its art (the
 * Town icon batch and Defense boot assets), then start it with the bootstrap
 * payload. Chunk, art or data failures show the fatal panel with Retry and
 * Close (Close returns to Town) instead of leaving a silent tap.
 */
export function launchAdventureScene(
  scene: Phaser.Scene,
  deps: Partial<AdventureLaunchDeps> = {},
): void {
  const ensure = deps.ensure ?? ensureAdventureScene;
  const ensureAssets = deps.ensureAssets ?? ensureAdventureAssets;
  const ensureDeferred = deps.ensureDeferred;
  const report = deps.report ?? reportFatal;
  const resolve =
    deps.resolve ??
    (() =>
      resolveAdventureBootstrap(
        getSave(scene.registry),
        getDataStore(scene.registry),
        getDayActivitiesConfig(),
      ));

  const fail = (title: string, message: string, error: unknown): void => {
    report(scene, {
      title,
      message,
      error,
      onRetry: () => launchAdventureScene(scene, deps),
      onClose: () => scene.scene.start("Town"),
    });
  };

  const boot = resolve();
  if (!boot.ok) {
    fail("Could not start outing", boot.reason, new Error(boot.reason));
    return;
  }

  // Deferred (cosmetic) FX sheets and SFX never gate the launch: they are
  // fired here without awaiting, mirroring the night start (ensureNightReady),
  // and Adventure re-queues them on its own scene after Town's loader stops.
  if (ensureDeferred) void ensureDeferred(scene).catch(() => undefined);

  const start = (): void => {
    if (scene.sys.isActive()) scene.scene.start("Adventure", boot);
  };
  void Promise.all([ensure(scene.game), ensureAssets(scene)]).then(
    () => start(),
    (err: unknown) => {
      if (!scene.sys.isActive()) return;
      fail(
        "Could not start outing",
        "Check your connection and try again.",
        err,
      );
    },
  );
}

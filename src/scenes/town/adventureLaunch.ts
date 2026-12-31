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
  report: typeof reportFatal;
  resolve: () => AdventureBootstrapResult;
};

/**
 * The Town icon batch (spell and talent icons) plus the Defense boot art. The
 * deferred FX sheets and SFX are not gated: they are cosmetic and heavy.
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

  void Promise.all([ensure(scene.game), ensureAssets(scene)]).then(
    () => {
      if (scene.sys.isActive()) scene.scene.start("Adventure", boot);
    },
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

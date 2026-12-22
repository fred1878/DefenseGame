import type Phaser from "phaser";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { getDataStore, getSave } from "../../core/registryKeys";
import {
  resolveAdventureBootstrap,
  type AdventureBootstrapResult,
} from "../../systems/adventureBootstrap";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import { ensureAdventureScene } from "../loading/lazyScenes";

export type AdventureLaunchDeps = {
  ensure: (game: Phaser.Game) => Promise<void>;
  report: typeof reportFatal;
  resolve: () => AdventureBootstrapResult;
};

/**
 * Resolve the committed outing, load the AdventureScene chunk, then start it
 * with the bootstrap payload. Chunk or data failures show the fatal panel with
 * Retry and Close (Close returns to Town) instead of leaving a silent tap.
 */
export function launchAdventureScene(
  scene: Phaser.Scene,
  deps: Partial<AdventureLaunchDeps> = {},
): void {
  const ensure = deps.ensure ?? ensureAdventureScene;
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

  const start = (): void => {
    if (scene.sys.isActive()) scene.scene.start("Adventure", boot);
  };
  void ensure(scene.game).then(start, (err: unknown) => {
    if (!scene.sys.isActive()) return;
    fail("Could not start outing", "Check your connection and try again.", err);
  });
}

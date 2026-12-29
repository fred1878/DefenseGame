import type Phaser from "phaser";
import { applyDefenseMapById } from "../../core/data/applyDefenseMaps";
import { setReverseSiegeDefenseRun } from "../../core/defenseRunMode";
import { getDataStore, getSave } from "../../core/registryKeys";
import { resolveReverseSiegeBootstrap } from "../../systems/reverseSiegeBootstrap";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import { ensureNightReady } from "../loading/GameAssetLoader";
import { dismissTownSetupScenes } from "./townSetupSceneLifecycle";

export function launchReverseSiegeDefense(
  scene: Phaser.Scene,
  activityId?: string,
): void {
  const fail = (title: string, message: string, error: unknown): void => {
    reportFatal(scene, {
      title,
      message,
      error,
      onRetry: () => launchReverseSiegeDefense(scene, activityId),
      onClose: () => scene.scene.start("Town"),
    });
  };

  const store = getDataStore(scene.registry);
  void ensureNightReady(scene, store).then(
    () => {
      if (!scene.sys.isActive()) return;
      const boot = resolveReverseSiegeBootstrap(
        getSave(scene.registry),
        store,
        undefined,
        activityId,
      );
      if (!boot.ok) {
        fail(
          "Could not start reverse siege",
          boot.reason,
          new Error(boot.reason),
        );
        return;
      }
      applyDefenseMapById(store.defenseMaps, boot.defenseMapId);
      dismissTownSetupScenes(scene.game);
      setReverseSiegeDefenseRun(
        scene.registry,
        boot.activityId,
        boot.defenseMapId,
      );
      scene.scene.start("Defense");
    },
    (err: unknown) => {
      if (!scene.sys.isActive()) return;
      fail(
        "Could not start reverse siege",
        "Check your connection and try again.",
        err,
      );
    },
  );
}

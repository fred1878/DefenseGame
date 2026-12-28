import type Phaser from "phaser";
import { applyDefenseMapById } from "../../core/data/applyDefenseMaps";
import { setReverseSiegeDefenseRun } from "../../core/defenseRunMode";
import { getDataStore, getSave, setSave } from "../../core/registryKeys";
import { saveProgress } from "../../core/save/autoSave";
import { resolveReverseSiegeBootstrap } from "../../systems/reverseSiegeBootstrap";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import { dismissTownSetupScenes } from "./townSetupSceneLifecycle";
import {
  ensureDefenseAssetsLoaded,
  ensureTownFluffLoaded,
} from "../loading/GameAssetLoader";

function ensureDefenseDayAssets(scene: Phaser.Scene): Promise<void> {
  return Promise.all([
    ensureTownFluffLoaded(scene),
    ensureDefenseAssetsLoaded(scene),
  ]).then(() => undefined);
}

export function launchReverseSiegeDefense(
  scene: Phaser.Scene,
  activityId?: string,
): void {
  const store = getDataStore(scene.registry);
  const boot = resolveReverseSiegeBootstrap(
    getSave(scene.registry),
    store,
    undefined,
    activityId,
  );
  const fail = (title: string, message: string, error: unknown): void => {
    reportFatal(scene, {
      title,
      message,
      error,
      onRetry: () => launchReverseSiegeDefense(scene, activityId),
      onClose: () => scene.scene.start("Town"),
    });
  };
  if (!boot.ok) {
    fail("Could not start reverse siege", boot.reason, new Error(boot.reason));
    return;
  }
  void ensureDefenseDayAssets(scene).then(
    () => {
      if (!scene.sys.isActive()) return;
      void store.ensureDefenseDataLoaded().then(() => {
        if (!scene.sys.isActive()) return;
        applyDefenseMapById(store.defenseMaps, boot.defenseMapId);
        dismissTownSetupScenes(scene.game);
        const save = getSave(scene.registry);
        const next = {
          ...save,
          player: { ...save.player, hp: save.player.hpMax },
        };
        saveProgress(next);
        setSave(scene.registry, next);
        setReverseSiegeDefenseRun(
          scene.registry,
          boot.activityId,
          boot.defenseMapId,
        );
        scene.scene.start("Defense");
      });
    },
    (err: unknown) => {
      fail(
        "Could not start reverse siege",
        "Check your connection and try again.",
        err,
      );
    },
  );
}
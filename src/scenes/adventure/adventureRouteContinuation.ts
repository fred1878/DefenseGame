import type Phaser from "phaser";
import type { DataStore } from "../../core/data/DataStore";
import { getSave } from "../../core/registryKeys";
import { resolveAdventureBootstrap } from "../../systems/adventureBootstrap";
import { keepAdventureBakedGroundOnRestart } from "./adventureMapView";

/**
 * Resume the active route from the persisted `activeRun.routeLeg`: restart the
 * Adventure scene on the next map leg, or return to Town if it cannot resolve.
 */
export function continueAdventureRoute(
  scene: Phaser.Scene,
  store: DataStore,
): void {
  const boot = resolveAdventureBootstrap(getSave(scene.registry), store);
  if (boot.ok) {
    keepAdventureBakedGroundOnRestart(scene);
    scene.scene.restart(boot);
    return;
  }
  scene.scene.start("Town");
}

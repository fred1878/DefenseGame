import Phaser from "phaser";
import { GAME } from "../config";
import { getSave, setSave } from "../core/registryKeys";
import { saveProgress } from "../core/save/autoSave";
import { configureSceneInput } from "../input/inputTuning";
import { resolveAdventureEndSave } from "../systems/adventureEndRules";
import type { AdventureBootstrapOk } from "../systems/adventureBootstrap";
import { PALETTE } from "../ui/theme/uiPalette";
import { createTouchButton } from "../ui/touch/touchButton";
import { drawAdventureMap } from "./adventure/adventureMapView";

/**
 * Daytime adventure kernel (`docs/ADVENTURE.md` WP7): receives the resolved
 * map payload from `launchAdventureScene`, draws the map stage, and returns to
 * Town. WP8 adds the encounter runner; WP9 adds route travel.
 */
export class AdventureScene extends Phaser.Scene {
  private boot!: AdventureBootstrapOk;

  constructor() {
    super({ key: "Adventure" });
  }

  init(data: AdventureBootstrapOk): void {
    this.boot = data;
  }

  create(): void {
    configureSceneInput(this);
    drawAdventureMap(this, this.boot);
    const activityId = this.boot.activityId;
    const button = createTouchButton(
      this,
      GAME.width / 2,
      GAME.height - 130,
      "Flee",
      () => this.returnToTown(activityId),
      {
        width: 280,
        height: 56,
        depth: 210,
        fontSize: "20px",
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    button.container.setData("testid", "adventure-flee");
  }

  /** Flee/leave the outing: segments stay spent, no activity bundle. */
  private returnToTown(activityId: string): void {
    const resolved = resolveAdventureEndSave({
      save: getSave(this.registry),
      result: { activityId, won: false },
    });
    saveProgress(resolved.save);
    setSave(this.registry, resolved.save);
    this.scene.start("Town");
  }
}

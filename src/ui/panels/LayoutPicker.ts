import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import {
  layoutPickLabel,
  nextLayoutPick,
  readLayoutPick,
  setLayoutPick,
} from "../../core/defenseLayoutPick";
import { peekSave } from "../../core/registryKeys";
import { yardLevel } from "../../structures/structureEconomy";
import { PALETTE } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";

/**
 * "Layout: Current / <name>" button on the Endless and Wave Planner panels
 * (debug modes). Tap cycles through the base layout and the saved sandbox
 * layouts; hidden until the Yard exists. Layouts are edited in Fortify's Sandbox.
 */
export class LayoutPicker {
  private readonly button: TouchButtonHandle | null;

  constructor(
    private readonly scene: Phaser.Scene,
    root: Phaser.GameObjects.Container,
    private readonly e2eId: string,
  ) {
    const save = peekSave(scene.registry);
    if (!save || yardLevel(save) < 1) {
      this.button = null;
      return;
    }
    this.button = createTouchButton(
      scene,
      GAME.width / 2,
      scaleUiY(30),
      layoutPickLabel(save, readLayoutPick(scene.registry, save)),
      () => this.cycle(),
      {
        width: scaleUiX(220),
        height: scaleUiY(34),
        depth: 510,
        fontSize: `${scaleUiX(13)}px`,
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    root.add(this.button.container);
  }

  private cycle(): void {
    const save = peekSave(this.scene.registry);
    if (!save || !this.button) return;
    const next = nextLayoutPick(
      save,
      readLayoutPick(this.scene.registry, save),
    );
    setLayoutPick(this.scene.registry, next);
    this.button.setLabel(layoutPickLabel(save, next));
  }

  e2eTapTargets(out: E2eTapTargets): void {
    addButtonTapTarget(out, this.e2eId, this.button?.container);
  }

  /** Whether the picker is shown (the Yard exists). */
  get visible(): boolean {
    return this.button !== null;
  }
}

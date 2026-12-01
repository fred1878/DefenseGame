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
import { frameTouchButton } from "../layout/uiFrame";

/**
 * "Layout: Current / <name>" button plus "Edit" on the Endless and Wave
 * Planner panels (debug modes). Tapping the label cycles through the base
 * layout and the saved sandbox layouts; Edit opens that layout in Fortify's
 * Sandbox. Hidden until the Yard exists. Same zinc buttons as the rest of
 * these panels, in a row above the title.
 */
export class LayoutPicker {
  private button: TouchButtonHandle | null = null;
  private editButton: TouchButtonHandle | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly root: Phaser.GameObjects.Container,
    private readonly e2eId: string,
    private readonly onEdit?: () => void,
  ) {
    this.refresh();
  }

  /**
   * Build the picker (once the Yard exists) or update its label from the live
   * save. A kept-alive roster panel outlives the save it was built on, so a
   * reopen can add the picker after the player has built the Yard.
   */
  refresh(): void {
    const save = peekSave(this.scene.registry);
    if (!save) return;
    if (this.button) {
      this.button.setLabel(
        layoutPickLabel(save, readLayoutPick(this.scene.registry, save)),
      );
      return;
    }
    if (yardLevel(save) < 1) return;
    const h = scaleUiY(32);
    const gap = scaleUiX(8);
    const pickW = scaleUiX(210);
    const editW = scaleUiX(64);
    const left = (GAME.width - (pickW + gap + editW)) / 2;
    const y = scaleUiY(24);
    const style = {
      height: h,
      depth: 510,
      fontSize: `${scaleUiX(13)}px`,
      fillColor: PALETTE.zinc700,
      strokeColor: PALETTE.zinc400,
    };
    this.button = createTouchButton(
      this.scene,
      left + pickW / 2,
      y,
      layoutPickLabel(save, readLayoutPick(this.scene.registry, save)),
      () => this.cycle(),
      { ...style, width: pickW },
    );
    frameTouchButton(this.scene, this.button.container, "btnDark", pickW, h);
    this.root.add(this.button.container);
    this.editButton = this.onEdit
      ? createTouchButton(
          this.scene,
          left + pickW + gap + editW / 2,
          y,
          "Edit",
          this.onEdit,
          { ...style, width: editW },
        )
      : null;
    if (this.editButton) {
      frameTouchButton(
        this.scene,
        this.editButton.container,
        "btnDark",
        editW,
        h,
      );
      this.root.add(this.editButton.container);
    }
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
    addButtonTapTarget(out, `${this.e2eId}-edit`, this.editButton?.container);
  }
}

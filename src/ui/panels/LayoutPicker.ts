import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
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

/** Logical widths of the pick row, shared with the map picker beside it. */
export const LAYOUT_PICK_WIDTH = 190;
export const LAYOUT_EDIT_WIDTH = 56;
export const LAYOUT_PICK_GAP = 6;

/** Screen y of the pick row, between the panel title and the roster. */
export function layoutPickRowY(): number {
  return scaleUiY(104);
}

/**
 * "Layout: Current / <name>" button plus "Edit" on the Endless and Wave
 * Planner panels (debug modes). Tapping the label cycles through the base
 * layout and the saved sandbox layouts; Edit opens that layout in Fortify's
 * Sandbox. Hidden until the Yard exists. Same zinc buttons as the rest of
 * these panels, in a row above the title; `shiftX` slides the row right when a
 * map picker shares it.
 */
export class LayoutPicker {
  private button: TouchButtonHandle | null = null;
  private editButton: TouchButtonHandle | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly root: Phaser.GameObjects.Container,
    private readonly e2eId: string,
    private readonly onEdit?: () => void,
    private readonly shiftX = 0,
  ) {
    this.refresh();
  }

  /** True once the picker has been built (the Yard exists). */
  get isVisible(): boolean {
    return this.button !== null;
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
    const h = scaleUiY(26);
    const gap = scaleUiX(LAYOUT_PICK_GAP);
    const pickW = scaleUiX(LAYOUT_PICK_WIDTH);
    const editW = scaleUiX(LAYOUT_EDIT_WIDTH);
    const left = (GAME.width - (pickW + gap + editW)) / 2 + this.shiftX;
    const y = layoutPickRowY();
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
          () => {
            playUiSfx(this.scene, "click");
            this.onEdit?.();
          },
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
    playUiSfx(this.scene, "click");
    setLayoutPick(this.scene.registry, next);
    this.button.setLabel(layoutPickLabel(save, next));
  }

  e2eTapTargets(out: E2eTapTargets): void {
    addButtonTapTarget(out, this.e2eId, this.button?.container);
    addButtonTapTarget(out, `${this.e2eId}-edit`, this.editButton?.container);
  }
}

import type Phaser from "phaser";
import { TOWN_SPELL_SORT_BAR } from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import { spellById, type SpellId } from "../../content/spells";
import { scaleUiX } from "../../config/uiScale";
import {
  TOUCH_BUTTON_RELEASE_SLOP_PX,
  VIRTUAL_STICK_DRAG_THRESHOLD_PX,
} from "../../input/inputTuning";
import { interactiveObjectScreenRect } from "../touch/touchButton";
import { releaseOnSameButton } from "../touch/touchButtonGesture";
import type { SlotView } from "./SpellBarSortPanelBuild";

type PressState = {
  spellId: SpellId;
  /** Bar slot the press started on; null for a pool press. */
  fromSlot: number | null;
  startX: number;
  startY: number;
  /** Travel, in screen px, before the press becomes a drag. */
  thresholdPx: number;
  dragAccumPx: number;
};

type DragState = {
  spellId: SpellId;
  ghost: Phaser.GameObjects.Container;
  /** Bar slot the drag started from; null for a pool drag. */
  fromSlot: number | null;
};

const POOL_TAP_DRAG_THRESHOLD_PX = 10;
/** Same travel as the slot's tap guard, so a slot drag never also taps. */
const SLOT_DRAG_THRESHOLD_PX = VIRTUAL_STICK_DRAG_THRESHOLD_PX;

export type SpellBarSortDragHandlers = {
  /** Pool spell `spellId` dropped on bar slot `index`. */
  onDropOnSlot(index: number, spellId: SpellId): void;
  /** Bar slot `from` dropped on bar slot `to`: swap their spells. */
  onSwapSlots(from: number, to: number): void;
  /** Pool icon tapped (press released under the drag threshold). */
  onPoolTap(spellId: SpellId): void;
};

/**
 * Press → tap or drag (ghost icon follows the pointer). A pool press drops on
 * a bar slot; a bar slot press dropped on another bar slot swaps the two.
 */
export class SpellBarSortDrag {
  private press: PressState | null = null;
  private drag: DragState | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly slotViews: readonly SlotView[],
    private readonly handlers: SpellBarSortDragHandlers,
  ) {}

  onPoolPointerDown(spellId: SpellId, pointer: Phaser.Input.Pointer): void {
    if (this.press || this.drag) return;
    const def = spellById(spellId);
    if (!def || !isSpellPoolSelectable(def)) return;
    this.beginPress(spellId, null, pointer, POOL_TAP_DRAG_THRESHOLD_PX);
  }

  /** A press on bar slot `index`, which holds `spellId`; a drag swaps slots. */
  onSlotPointerDown(
    index: number,
    spellId: SpellId,
    pointer: Phaser.Input.Pointer,
  ): void {
    if (this.press || this.drag) return;
    this.beginPress(spellId, index, pointer, SLOT_DRAG_THRESHOLD_PX);
  }

  reset(): void {
    this.press = null;
    if (this.drag) {
      this.drag.ghost.destroy();
      this.drag = null;
    }
  }

  private beginPress(
    spellId: SpellId,
    fromSlot: number | null,
    pointer: Phaser.Input.Pointer,
    travelPx: number,
  ): void {
    this.press = {
      spellId,
      fromSlot,
      startX: pointer.x,
      startY: pointer.y,
      thresholdPx: scaleUiX(travelPx),
      dragAccumPx: 0,
    };
  }

  private createDragGhost(
    spellId: SpellId,
    pointer: Phaser.Input.Pointer,
  ): Phaser.GameObjects.Container {
    const ghost = this.scene.add
      .container(pointer.x, pointer.y)
      .setDepth(600)
      .setScrollFactor(0);
    const cell = TOWN_SPELL_SORT_BAR.slotSizePx;
    const bg = this.scene.add
      .rectangle(0, 0, cell, cell, 0x4c1d95, 0.92)
      .setStrokeStyle(2, 0xe879f9);
    ghost.add(bg);
    const key = spellIconTextureKey(spellId);
    if (this.scene.textures.exists(key)) {
      const icon = this.scene.add
        .image(0, 0, key)
        .setDisplaySize(Math.round(cell * 0.82), Math.round(cell * 0.82));
      ghost.add(icon);
    }
    return ghost;
  }

  readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    const drag = this.drag;
    if (drag) {
      drag.ghost.setPosition(pointer.x, pointer.y);
      return;
    }
    const press = this.press;
    if (!press) return;
    press.dragAccumPx = Math.max(
      press.dragAccumPx,
      Math.hypot(pointer.x - press.startX, pointer.y - press.startY),
    );
    if (press.dragAccumPx < press.thresholdPx) return;
    this.drag = {
      spellId: press.spellId,
      fromSlot: press.fromSlot,
      ghost: this.createDragGhost(press.spellId, pointer),
    };
    this.press = null;
  };

  private slotIndexAtPointer(pointer: Phaser.Input.Pointer): number {
    const slopPx = scaleUiX(TOUCH_BUTTON_RELEASE_SLOP_PX);
    for (let i = 0; i < this.slotViews.length; i++) {
      const rect = interactiveObjectScreenRect(this.slotViews[i]!.frame);
      if (rect && releaseOnSameButton(rect, pointer.x, pointer.y, slopPx)) {
        return i;
      }
    }
    return -1;
  }

  readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    const drag = this.drag;
    if (drag) {
      const slotIndex = this.slotIndexAtPointer(pointer);
      this.drag = null;
      drag.ghost.destroy();
      if (slotIndex < 0) return;
      if (drag.fromSlot === null) {
        this.handlers.onDropOnSlot(slotIndex, drag.spellId);
      } else if (slotIndex !== drag.fromSlot) {
        this.handlers.onSwapSlots(drag.fromSlot, slotIndex);
      }
      return;
    }
    const press = this.press;
    if (!press) return;
    this.press = null;
    // A bar slot tap is resolved by the slot's own press binding.
    if (press.fromSlot === null) this.handlers.onPoolTap(press.spellId);
  };
}

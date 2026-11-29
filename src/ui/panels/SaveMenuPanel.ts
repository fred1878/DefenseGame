import type Phaser from "phaser";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import { GAME } from "../../config";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  formatSaveSlotMeta,
  listSaveSlots,
  loadSaveSlot,
  writeSaveSlot,
  deleteSaveSlot,
} from "../../core/save/saveSlots";
import { readActiveSaveSlot } from "../../core/save/activeSlot";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import { createTouchButton } from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  applyDeleteResult,
  applyWriteResult,
  canDeleteSelected,
  canLoadSelected,
  canSaveToSelected,
  createSaveMenuState,
  isBlankSlotSelected,
  isLiveSlot,
  reduceSaveMenu,
  saveMenuPrompt,
  type SaveMenuState,
} from "../saveMenu/saveMenuLogic";
import {
  type SaveMenuButtonId,
  saveMenuLayout,
  saveMenuRowCenterY,
} from "../saveMenu/saveMenuLayout";

type SaveMenuButton = ReturnType<typeof createTouchButton>;

type SlotRow = {
  index: number;
  bg: Phaser.GameObjects.Rectangle;
  title: Phaser.GameObjects.Text;
  meta: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Text;
};

/** Marker shown on the slot the live run autosaves into. */
const LIVE_SLOT_BADGE = "LIVE · AUTOSAVE";

/**
 * Town overlay: copy the current game into a manual slot, or load / delete one.
 * Incompatible slot versions are purged when the list is read.
 */
export class SaveMenuPanel {
  private readonly modal: ModalPanel;
  private readonly rows: SlotRow[] = [];
  private readonly promptText: Phaser.GameObjects.Text;
  private readonly saveBtn: SaveMenuButton;
  private readonly loadBtn: SaveMenuButton;
  private readonly deleteBtn: SaveMenuButton;
  private readonly startNewBtn: SaveMenuButton;
  private readonly confirmBtn: SaveMenuButton;
  private readonly cancelBtn: SaveMenuButton;
  private readonly closeBtn: SaveMenuButton;
  private readonly onLoad: (save: SaveGame, slotIndex: number) => void;
  private readonly onStartNew: (slotIndex: number) => void;
  private readonly onDismiss: (() => void) | undefined;
  private readonly getSave: () => SaveGame;
  private state: SaveMenuState;
  private tornDown = false;

  constructor(
    scene: Phaser.Scene,
    getSave: () => SaveGame,
    onLoad: (save: SaveGame, slotIndex: number) => void,
    onStartNew: (slotIndex: number) => void,
    onDismiss?: () => void,
  ) {
    this.getSave = getSave;
    this.onLoad = onLoad;
    this.onStartNew = onStartNew;
    this.onDismiss = onDismiss;
    this.state = createSaveMenuState(listSaveSlots(), readActiveSaveSlot());

    const modal = openModalPanel(scene, { token: INPUT_MODALITY.townSaves });
    const root = modal.root;
    this.modal = modal;

    const l = saveMenuLayout();
    root.add(
      scene.add
        .text(
          GAME.width / 2,
          l.titleY,
          "Saves",
          uiTextStyle(scene, {
            fontSize: `${l.titleFontPx}px`,
            color: PALETTE_CSS.zinc100,
          }),
        )
        .setOrigin(0.5),
    );
    root.add(
      scene.add
        .text(
          GAME.width / 2,
          l.introY,
          "Your run autosaves into the slot you start or load. Save copies it to another slot.",
          uiTextStyle(scene, {
            fontSize: `${l.introFontPx}px`,
            color: PALETTE_CSS.zinc400,
            align: "center",
            wordWrap: { width: l.introWrapW },
          }),
        )
        .setOrigin(0.5, 0),
    );

    for (const slot of this.state.slots) {
      const cy = saveMenuRowCenterY(l, slot.index);
      const bg = scene.add
        .rectangle(GAME.width / 2, cy, l.rowW, l.rowH, PALETTE.zinc700, 1)
        .setStrokeStyle(2, PALETTE.zinc500)
        .setInteractive();
      bg.on("pointerup", () =>
        this.dispatch({ type: "select", index: slot.index }),
      );
      const title = scene.add
        .text(
          l.listLeft + l.rowTextInsetX,
          cy + l.rowTitleOffsetY,
          slot.name,
          uiTextStyle(scene, {
            fontSize: `${l.rowTitleFontPx}px`,
            color: PALETTE_CSS.zinc50,
          }),
        )
        .setOrigin(0, 0.5);
      const meta = scene.add
        .text(
          l.listLeft + l.rowTextInsetX,
          cy + l.rowMetaOffsetY,
          formatSaveSlotMeta(slot),
          uiTextStyle(scene, {
            fontSize: `${l.rowMetaFontPx}px`,
            color: PALETTE_CSS.zinc400,
            lineSpacing: l.rowMetaLineSpacing,
          }),
        )
        .setOrigin(0, 0.5);
      const badge = scene.add
        .text(
          l.listLeft + l.rowW - l.rowBadgeInsetX,
          cy + l.rowBadgeOffsetY,
          LIVE_SLOT_BADGE,
          uiTextStyle(scene, {
            fontSize: `${l.rowBadgeFontPx}px`,
            color: PALETTE_CSS.zinc950,
            backgroundColor: PALETTE_CSS.green400,
            padding: {
              x: l.rowBadgePadX,
              y: l.rowBadgePadY,
            },
          }),
        )
        .setOrigin(1, 0.5)
        .setVisible(false);
      root.add([bg, title, meta, badge]);
      this.rows.push({ index: slot.index, bg, title, meta, badge });
    }

    this.promptText = scene.add
      .text(
        GAME.width / 2,
        l.promptY,
        "",
        uiTextStyle(scene, {
          fontSize: `${l.promptFontPx}px`,
          color: PALETTE_CSS.amber400,
          align: "center",
          wordWrap: { width: l.promptWrapW },
        }),
      )
      .setOrigin(0.5);
    root.add(this.promptText);

    const onTap: Record<SaveMenuButtonId, () => void> = {
      save: () => this.dispatch({ type: "requestSave" }),
      load: () => this.dispatch({ type: "requestLoad" }),
      delete: () => this.dispatch({ type: "requestDelete" }),
      startNew: () => this.dispatch({ type: "requestStartNew" }),
      confirm: () => this.dispatch({ type: "confirm" }),
      cancel: () => this.dispatch({ type: "cancel" }),
      close: () => this.destroy(),
    };
    const btns = {} as Record<SaveMenuButtonId, SaveMenuButton>;
    for (const b of l.buttons) {
      btns[b.id] = createTouchButton(scene, b.x, b.y, b.label, onTap[b.id], {
        width: b.width,
        height: b.height,
        depth: l.buttonDepth,
        fontSize: `${b.fontSizePx}px`,
        fillColor: b.fill,
        strokeColor: b.stroke,
      });
    }
    this.saveBtn = btns.save;
    this.loadBtn = btns.load;
    this.deleteBtn = btns.delete;
    this.startNewBtn = btns.startNew;
    this.confirmBtn = btns.confirm;
    this.cancelBtn = btns.cancel;
    this.closeBtn = btns.close;
    root.add([
      this.saveBtn.container,
      this.loadBtn.container,
      this.deleteBtn.container,
      this.startNewBtn.container,
      this.confirmBtn.container,
      this.cancelBtn.container,
      this.closeBtn.container,
    ]);
    this.refresh();
  }

  private dispatch(command: Parameters<typeof reduceSaveMenu>[1]): void {
    const { state, effect } = reduceSaveMenu(this.state, command);
    this.state = state;
    if (effect.type === "write") {
      const written = writeSaveSlot(effect.index, this.getSave());
      this.state = applyWriteResult(this.state, written);
    } else if (effect.type === "delete") {
      deleteSaveSlot(effect.index);
      this.state = applyDeleteResult(this.state, effect.index);
    } else if (effect.type === "startNew" || effect.type === "deleteActive") {
      // Town writes a fresh save into this slot and restarts on it.
      this.destroy();
      this.onStartNew(effect.index);
      return;
    } else if (effect.type === "load") {
      const save = loadSaveSlot(effect.index);
      if (save) {
        this.onLoad(save, effect.index);
        this.destroy();
        return;
      }
      this.state = createSaveMenuState(listSaveSlots());
      this.state.status = "That save is no longer available.";
    }
    this.refresh();
  }

  private refresh(): void {
    for (const row of this.rows) {
      const slot = this.state.slots[row.index];
      if (!slot) continue;
      const on = this.state.selected === row.index;
      // The live slot keeps a green edge and badge so the run's home is obvious.
      const live = isLiveSlot(this.state, row.index);
      row.bg.setFillStyle(on ? PALETTE.deepNavy : PALETTE.zinc700);
      row.bg.setStrokeStyle(
        2,
        on ? PALETTE.blue400 : live ? PALETTE.green400 : PALETTE.zinc500,
      );
      row.title.setText(slot.name);
      row.meta.setText(formatSaveSlotMeta(slot));
      row.badge.setText(LIVE_SLOT_BADGE);
      row.badge.setVisible(live);
    }
    this.promptText.setText(saveMenuPrompt(this.state));
    const confirming = this.state.confirm !== null;
    // A blank slot has nothing to save over or load: offer to start a new save there.
    const blank = isBlankSlotSelected(this.state);
    const showSlotActions = !confirming && !blank;
    this.setButtonVisible(this.saveBtn, showSlotActions);
    this.setButtonVisible(this.loadBtn, showSlotActions);
    this.setButtonVisible(this.deleteBtn, showSlotActions);
    this.setButtonVisible(this.startNewBtn, !confirming && blank);
    this.setButtonVisible(this.confirmBtn, confirming);
    this.setButtonVisible(this.cancelBtn, confirming);
    if (showSlotActions) {
      this.setButtonEnabled(this.saveBtn, canSaveToSelected(this.state));
      this.setButtonEnabled(this.loadBtn, canLoadSelected(this.state));
      this.setButtonEnabled(this.deleteBtn, canDeleteSelected(this.state));
    }
  }

  private setButtonVisible(btn: SaveMenuButton, visible: boolean): void {
    btn.container.setVisible(visible);
    if (visible) btn.container.setInteractive();
    else btn.container.disableInteractive();
  }

  private setButtonEnabled(btn: SaveMenuButton, enabled: boolean): void {
    btn.container.setAlpha(enabled ? 1 : 0.45);
    if (enabled) btn.container.setInteractive();
    else btn.container.disableInteractive();
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.modal.close();
    this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = {};
    const add = (id: string, btn: SaveMenuButton): void => {
      if (!btn.container.visible) return;
      addButtonTapTarget(out, id, btn.container);
    };
    add("save-menu-save", this.saveBtn);
    add("save-menu-load", this.loadBtn);
    add("save-menu-delete", this.deleteBtn);
    add("save-menu-start-new", this.startNewBtn);
    add("save-menu-confirm", this.confirmBtn);
    add("save-menu-cancel", this.cancelBtn);
    add("save-menu-close", this.closeBtn);
    for (const row of this.rows) {
      out[`save-menu-slot-${row.index}`] = { x: row.bg.x, y: row.bg.y };
    }
    return out;
  }

  e2eSlotMeta(index: number): string {
    const slot = this.state.slots[index];
    return slot ? formatSaveSlotMeta(slot) : "";
  }

  e2eSlotBadge(index: number): string {
    return isLiveSlot(this.state, index) ? LIVE_SLOT_BADGE : "";
  }
}

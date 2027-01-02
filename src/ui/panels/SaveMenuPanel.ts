import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { GAME } from "../../config";
import {
  readActiveSaveSlot,
  setActiveSaveSlot,
} from "../../core/save/activeSlot";
import { saveFailure, saveFailureMessage } from "../../core/save/saveHealth";
import { persistSave } from "../../core/save/saveRepository";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  deleteSaveSlot,
  formatSaveSlotMeta,
  formatSaveSlotMetaLines,
  listSaveSlots,
  loadSaveSlot,
  type SaveSlotView,
  writeSaveSlot,
} from "../../core/save/saveSlots";
import { INPUT_MODALITY } from "../../input/inputModality";
import type { ModalPanel } from "../../input/modalBackdrop";
import { createOverlayRoot } from "../gearPanel/gearPanelChrome";
import type { Box, Button, DgKit, Tap } from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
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
  saveMenuLayout,
  saveMenuRowCenterY,
  type SaveMenuButtonId,
} from "../saveMenu/saveMenuLayout";
import { DG_THEME } from "../theme/dgTheme";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";

type SlotRow = {
  index: number;
  bg: Box;
  plate: Box;
  number: CardLabel;
  title: CardLabel;
  metaPrimary: CardLabel;
  metaSecondary: CardLabel;
  badgeBox: Box;
  badge: CardLabel;
  tap: Tap;
};

/** Marker shown on the slot the live run autosaves into. */
const LIVE_SLOT_BADGE = "LIVE · AUTOSAVE";

const ROW_STYLE = {
  fill: DG_THEME.bgRaised,
  stroke: DG_THEME.borderIron,
  strokeWidth: 1,
  radius: 12,
  frame: "dark" as const,
};

/**
 * Town overlay: copy the current game into a manual slot, or load / delete one.
 * Incompatible slot versions are purged when the list is read.
 */
export class SaveMenuPanel {
  private readonly kit: DgKit;
  private readonly modal: ModalPanel;
  private readonly subtitle: CardLabel;
  private readonly closeTap: Tap;
  private readonly slotsLabel: ReturnType<DgKit["section"]>;
  private readonly rows: SlotRow[] = [];
  private readonly promptText: CardLabel;
  private readonly saveBtn: Button;
  private readonly loadBtn: Button;
  private readonly deleteBtn: Button;
  private readonly startNewBtn: Button;
  private readonly confirmBtn: Button;
  private readonly cancelBtn: Button;
  private readonly buttons: Array<{ id: SaveMenuButtonId; btn: Button }> = [];
  private readonly onLoad: (save: SaveGame, slotIndex: number) => void;
  private readonly onStartNew: (slotIndex: number) => void;
  private readonly onDismiss: (() => void) | undefined;
  private readonly getSave: () => SaveGame | null | undefined;
  private state: SaveMenuState;
  private readonly layout: ReturnType<typeof saveMenuLayout>;
  /** Closed but kept built; the next open is `reopen()`. */
  private closed = false;
  private tornDown = false;

  constructor(
    scene: Phaser.Scene,
    getSave: () => SaveGame | null | undefined,
    onLoad: (save: SaveGame, slotIndex: number) => void,
    onStartNew: (slotIndex: number) => void,
    onDismiss?: () => void,
  ) {
    this.getSave = getSave;
    this.onLoad = onLoad;
    this.onStartNew = onStartNew;
    this.onDismiss = onDismiss;
    this.state = createSaveMenuState(listSaveSlots(), readActiveSaveSlot());

    const o = createOverlayRoot(scene, INPUT_MODALITY.townSaves);
    playUiSfx(scene, "panelOpen");
    this.kit = o.kit;
    this.modal = o.modal;
    const kit = this.kit;

    const head = kit.header("Saves", () => this.close(), {
      pill: false,
    });
    this.subtitle = head.subtitle;
    this.closeTap = head.close;

    const l = saveMenuLayout();
    this.layout = l;
    head.title.setSize(l.headerTitleFontPx);
    this.subtitle.setSize(l.headerSubtitleFontPx);
    this.slotsLabel = kit.section(l.sectionY, l.sectionFontPx);
    this.slotsLabel.left.setText("SAVE SLOTS");

    for (const slot of this.state.slots) {
      const cy = saveMenuRowCenterY(l, slot.index);
      const x = l.listLeft;
      const bg = kit.box(x, cy - l.rowH / 2, l.rowW, l.rowH, ROW_STYLE);
      const plate = kit.box(
        x + l.rowPlateInsetX,
        cy - l.rowPlateSize / 2,
        l.rowPlateSize,
        l.rowPlateSize,
        {
          fill: DG_THEME.bgSlot,
          stroke: DG_THEME.borderIron,
          strokeWidth: 1,
          radius: 8,
          frame: "slot",
        },
      );
      const number = kit.label(
        x + l.rowPlateInsetX + l.rowPlateSize / 2,
        cy,
        String(slot.index + 1),
        {
          size: l.rowPlateFontPx,
          title: true,
          color: DG_THEME.accentGold,
          originX: 0.5,
          originY: 0.5,
        },
      );
      const textX = x + l.rowTextInsetX;
      const title = kit.label(textX, cy + l.rowTitleOffsetY, slot.name, {
        size: l.rowTitleFontPx,
        title: true,
        originY: 0.5,
      });
      const metaPrimary = kit.label(textX, cy + l.rowMetaLine1OffsetY, "", {
        size: l.rowMetaFontPx,
        originY: 0.5,
      });
      const metaSecondary = kit.label(textX, cy + l.rowMetaLine2OffsetY, "", {
        size: l.rowMetaFontPx,
        originY: 0.5,
      });
      const badgeX = x + l.rowW - l.rowBadgeInsetX - l.rowBadgeW;
      const badgeBox = kit.box(
        badgeX,
        cy + l.rowBadgeOffsetY - l.rowBadgeH / 2,
        l.rowBadgeW,
        l.rowBadgeH,
        {
          fill: DG_THEME.statePositive,
          radius: l.rowBadgeH / 2,
        },
      );
      const badge = kit.label(
        badgeX + l.rowBadgeW / 2,
        cy + l.rowBadgeOffsetY,
        LIVE_SLOT_BADGE,
        {
          size: l.rowBadgeFontPx,
          bold: true,
          color: DG_THEME.bgAbyss,
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 1,
        },
      );
      const tap = kit.tap(x, cy - l.rowH / 2, l.rowW, l.rowH, () =>
        this.dispatch({ type: "select", index: slot.index }),
      );
      this.rows.push({
        index: slot.index,
        bg,
        plate,
        number,
        title,
        metaPrimary,
        metaSecondary,
        badgeBox,
        badge,
        tap,
      });
    }

    this.promptText = kit.label(GAME.width / 2, l.promptY, "", {
      size: l.promptFontPx,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    });

    const onTap: Record<SaveMenuButtonId, () => void> = {
      save: () => this.dispatch({ type: "requestSave" }),
      load: () => this.dispatch({ type: "requestLoad" }),
      delete: () => this.dispatch({ type: "requestDelete" }),
      startNew: () => this.dispatch({ type: "requestStartNew" }),
      confirm: () => this.dispatch({ type: "confirm" }),
      cancel: () => this.dispatch({ type: "cancel" }),
    };
    const btns = {} as Record<SaveMenuButtonId, Button>;
    for (const b of l.buttons) {
      btns[b.id] = kit.button(
        b.x,
        b.y,
        b.width,
        b.height,
        b.label,
        b.style,
        null,
        onTap[b.id],
        { size: b.fontSizePx },
      );
      this.buttons.push({ id: b.id, btn: btns[b.id] });
    }
    this.saveBtn = btns.save;
    this.loadBtn = btns.load;
    this.deleteBtn = btns.delete;
    this.startNewBtn = btns.startNew;
    this.confirmBtn = btns.confirm;
    this.cancelBtn = btns.cancel;
    this.refresh();
    kit.whenTitleFontReady(() => {
      if (!this.tornDown) this.refresh();
    });
  }

  private dispatch(command: Parameters<typeof reduceSaveMenu>[1]): void {
    const { state, effect } = reduceSaveMenu(this.state, command);
    this.state = state;
    if (effect.type === "write") {
      const save = this.getSave();
      if (!save) {
        this.refresh();
        return;
      }
      playPanelSfx(this.kit.scene, "equip");
      const result = writeSaveSlot(effect.index, save);
      if (result.written) {
        // Later autosaves follow the run into the slot just saved.
        setActiveSaveSlot(effect.index);
        persistSave(save);
      }
      this.state = applyWriteResult(
        this.state,
        result.slot,
        result.written,
        saveFailureMessage(saveFailure()) ?? undefined,
      );
    } else if (effect.type === "delete") {
      playPanelSfx(this.kit.scene, "sell");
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
      playPanelSfx(this.kit.scene, "error");
      this.state = createSaveMenuState(listSaveSlots(), readActiveSaveSlot());
      this.state.status = "That save is no longer available.";
    } else {
      playPanelSfx(this.kit.scene, "click");
    }
    this.refresh();
  }

  private refresh(): void {
    for (const row of this.rows) {
      const slot = this.state.slots[row.index];
      if (!slot) continue;
      this.paintRow(
        row,
        slot,
        this.state.selected === row.index,
        isLiveSlot(this.state, row.index),
      );
    }
    const used = this.state.slots.filter((s) => !s.empty).length;
    this.slotsLabel.right.setText(`${used} / ${this.state.slots.length} used`);
    this.subtitle.fit("", 404);
    this.refreshActions();
  }

  private paintRow(
    row: SlotRow,
    slot: SaveSlotView,
    selected: boolean,
    live: boolean,
  ): void {
    // The live slot keeps a green edge and badge so the run's home is obvious.
    row.bg.paint(
      selected
        ? {
            fill: DG_THEME.bgSelected,
            stroke: DG_THEME.accentGoldBright,
            strokeWidth: 2,
            radius: 12,
            frame: "ornate",
          }
        : {
            ...ROW_STYLE,
            stroke: live ? DG_THEME.statePositive : DG_THEME.borderIron,
            strokeWidth: live ? 2 : 1,
          },
    );
    row.plate.paint({
      fill: DG_THEME.bgSlot,
      stroke: selected
        ? DG_THEME.accentGoldBright
        : live
          ? DG_THEME.statePositive
          : DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 8,
      frame: "slot",
    });
    row.number.setColor(
      selected || live ? DG_THEME.accentGoldBright : DG_THEME.accentGold,
    );
    row.title
      .setText(slot.name)
      .setColor(
        slot.empty && !live ? DG_THEME.textSecondary : DG_THEME.textPrimary,
      );
    const [metaLine1, metaLine2] = formatSaveSlotMetaLines(slot);
    const metaColor = slot.empty ? DG_THEME.textMuted : DG_THEME.textSecondary;
    row.metaPrimary.setText(metaLine1).setColor(metaColor);
    row.metaSecondary
      .setText(metaLine2)
      .setColor(metaColor)
      .setVisible(metaLine2.length > 0);
    row.badgeBox.g.setVisible(live);
    row.badge.setVisible(live);
  }

  private refreshActions(): void {
    const confirming = this.state.confirm !== null;
    const prompt = saveMenuPrompt(this.state);
    const promptColor = confirming
      ? DG_THEME.accentGoldBright
      : DG_THEME.textSecondary;
    this.promptText.setText(prompt).setColor(promptColor);
    this.promptText.fit(prompt, this.layout.promptWrapW);
    // A blank slot can take the current run, or start a new one there.
    const blank = isBlankSlotSelected(this.state);
    const hasRun = Boolean(this.getSave());
    const showSlotActions = !confirming && !blank;
    this.show(
      this.saveBtn,
      !confirming && hasRun,
      canSaveToSelected(this.state),
    );
    this.show(this.loadBtn, showSlotActions, canLoadSelected(this.state));
    this.show(this.deleteBtn, showSlotActions, canDeleteSelected(this.state));
    this.show(this.startNewBtn, !confirming && blank);
    this.layoutStartNew(blank && hasRun);
    this.show(this.confirmBtn, confirming);
    this.show(this.cancelBtn, confirming);
  }

  /** Blank slot with a current run: Start New Save moves right of Save; otherwise full width. */
  private layoutStartNew(blank: boolean): void {
    const buttons = this.layout.buttons;
    const startNew = buttons.find((b) => b.id === "startNew")!;
    const save = buttons.find((b) => b.id === "save")!;
    if (blank) {
      const left = save.x + save.width + 8;
      const right = startNew.x + startNew.width;
      this.startNewBtn.set({ x: left, w: right - left });
    } else {
      this.startNewBtn.set({ x: startNew.x, w: startNew.width });
    }
  }

  private show(btn: Button, visible: boolean, enabled = true): void {
    btn.set({ visible, enabled: visible && enabled });
  }

  get isOpen(): boolean {
    return !this.closed && !this.tornDown;
  }

  /**
   * Close without destroying: hide the overlay and keep slot rows built so the
   * next open costs a refresh, not a rebuild.
   */
  close(): void {
    if (this.tornDown || this.closed) return;
    this.closed = true;
    playUiSfx(this.kit.scene, "panelClose");
    this.modal.suspend();
    this.onDismiss?.();
  }

  /** Show a closed panel again on the current save and slot list. */
  reopen(): void {
    if (this.tornDown) throw new Error("SaveMenuPanel.reopen after destroy");
    if (!this.closed) return;
    this.closed = false;
    this.state = createSaveMenuState(listSaveSlots(), readActiveSaveSlot());
    this.modal.resume();
    playUiSfx(this.kit.scene, "panelOpen");
    this.refresh();
  }

  destroy(): void {
    if (this.tornDown) return;
    const wasOpen = !this.closed;
    this.tornDown = true;
    if (this.modal.suspended) this.modal.resume();
    this.modal.close();
    if (wasOpen) playUiSfx(this.kit.scene, "panelClose");
    if (wasOpen) this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    if (!this.isOpen) return {};
    const out: E2eTapTargets = {};
    addTapTarget(out, "save-menu-close", this.closeTap, {
      requireVisible: true,
    });
    for (const { id, btn } of this.buttons) {
      const name = id === "startNew" ? "start-new" : id;
      addTapTarget(out, `save-menu-${name}`, btn.tap, {
        requireVisible: true,
      });
    }
    for (const row of this.rows) {
      out[`save-menu-slot-${row.index}`] = row.tap.center();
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

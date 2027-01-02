import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { saveSlotName } from "../../core/save/saveSlots";
import {
  clearSaveReadFailure,
  onSaveReadFailure,
  pendingSaveReadFailure,
  type SaveReadNotice,
} from "../../core/save/saveRecovery";
import type { SaveReadFailure } from "../../core/save/saveRepository";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import { downloadSaveFile } from "../downloadFile";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";

/** Above the loading overlay (900), below the optional toast (940) and fatal panel (950). */
const SAVE_RECOVERY_DEPTH = 930;
const SAVE_BACKUP_FILENAME = "defensegame-save-backup.json";

/** One line that says why a stored save could not be read. */
export function saveReadFailureDetail(reason: SaveReadFailure): string {
  if (reason === "newerVersion") {
    return "This save was made by a newer version of the game.";
  }
  if (reason === "corrupt") {
    return "The saved data is damaged.";
  }
  return "The saved data is not in a format this version can read.";
}

/** The message the recovery panel shows for a read failure. */
export function saveRecoveryMessage(notice: SaveReadNotice): string {
  const detail = saveReadFailureDetail(notice.reason);
  if (notice.source === "slot") {
    return `${saveSlotName(notice.slotIndex)}: ${detail} The slot was cleared. You can download the saved data to keep a copy.`;
  }
  return `${detail} The game started a new save. You can download the old data to keep a copy.`;
}

/**
 * Non-fatal notice shown when the autosave or a slot could not be read. The
 * player can download the unreadable data before continuing on a new save.
 */
export class SaveRecoveryPanel {
  private readonly modal: ModalPanel;
  private readonly buttons: TouchButtonHandle[] = [];
  private closed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly notice: SaveReadNotice,
    private readonly onClose?: () => void,
  ) {
    this.modal = openModalPanel(scene, {
      token: INPUT_MODALITY.saveRecovery,
      depth: SAVE_RECOVERY_DEPTH,
      dimColor: PALETTE.zinc950,
      dimAlpha: 0.92,
    });
    this.modal.root.setData("testid", "save-recovery");
    const cx = GAME.width / 2;
    const cy = GAME.height / 2;
    this.modal.root.add(
      scene.add
        .text(
          cx,
          cy - scaleUiY(80),
          "Save could not be read",
          uiTextStyle(scene, {
            fontSize: `${scaleUiX(22)}px`,
            color: PALETTE_CSS.red400,
            align: "center",
            wordWrap: { width: GAME.width - scaleUiX(60) },
          }),
        )
        .setOrigin(0.5),
    );
    this.modal.root.add(
      scene.add
        .text(
          cx,
          cy - scaleUiY(20),
          saveRecoveryMessage(notice),
          uiTextStyle(scene, {
            fontSize: `${scaleUiX(15)}px`,
            color: PALETTE_CSS.zinc400,
            align: "center",
            wordWrap: { width: GAME.width - scaleUiX(60) },
          }),
        )
        .setOrigin(0.5),
    );

    const btn = {
      width: scaleUiX(240),
      height: scaleUiY(52),
      depth: SAVE_RECOVERY_DEPTH + 1,
    };
    const download = createTouchButton(
      scene,
      cx,
      cy + scaleUiY(70),
      "Download save data",
      () => downloadSaveFile(SAVE_BACKUP_FILENAME, this.notice.raw),
      {
        ...btn,
        fontSize: `${scaleUiX(17)}px`,
        fillColor: PALETTE.green700,
        strokeColor: PALETTE.green400,
      },
    );
    download.container.setData("testid", "save-recovery-download");
    this.buttons.push(download);
    const proceed = createTouchButton(
      scene,
      cx,
      cy + scaleUiY(140),
      "Continue",
      () => this.finish(),
      {
        ...btn,
        fontSize: `${scaleUiX(16)}px`,
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    proceed.container.setData("testid", "save-recovery-continue");
    this.buttons.push(proceed);
    playUiSfx(scene, "panelOpen");
    scene.events.once("shutdown", () => this.destroy());
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  private finish(): void {
    if (this.closed) return;
    playUiSfx(this.scene, "panelClose");
    clearSaveReadFailure();
    this.destroy();
    this.onClose?.();
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    for (const b of this.buttons) {
      if (b.container.active !== false) b.container.destroy();
    }
    this.modal.close();
  }
}

/**
 * Show the recovery panel for a pending unreadable save and for any read
 * failure that happens while this scene runs (for example a corrupt slot read
 * from the save menu). The listener is removed with the scene.
 */
export function attachSaveRecovery(scene: Phaser.Scene): void {
  let open: SaveRecoveryPanel | null = null;
  const show = (notice: SaveReadNotice): void => {
    open?.destroy();
    open = new SaveRecoveryPanel(scene, notice, () => {
      open = null;
    });
  };
  const pending = pendingSaveReadFailure();
  if (pending) show(pending);
  const unsubscribe = onSaveReadFailure((notice) => {
    if (notice) show(notice);
  });
  scene.events.once("shutdown", () => {
    unsubscribe();
    open?.destroy();
    open = null;
  });
}

import type Phaser from "phaser";
import { PALETTE_CSS } from "../theme/uiPalette";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import { uiTextStyle } from "../layout/uiTextStyle";

const BOOT_BG = 0x0f1014;

/** After this long on the gate, add a connection hint under the dots. */
export const SLOW_LOAD_NOTICE_MS = 10_000;

/**
 * Full-screen gate while town → defense prefetch finishes (assets, JSON, lazy scene).
 */
export class TownDefenseLoadingOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly modal: ModalPanel;
  private readonly statusText: Phaser.GameObjects.Text;
  private readonly slowNotice: Phaser.GameObjects.Text;
  /** Cycles the ellipsis so a long wait never looks frozen. */
  private readonly dotsTimer: Phaser.Time.TimerEvent;
  /** Reveals the connection hint on a wait that runs long. */
  private readonly slowNoticeTimer: Phaser.Time.TimerEvent;
  private dotCount = 0;

  constructor(scene: Phaser.Scene) {
    const modal = openModalPanel(scene, {
      token: INPUT_MODALITY.townDefenseLoading,
      depth: 900,
      dimColor: BOOT_BG,
      dimAlpha: 1,
    });
    this.root = modal.root;
    this.modal = modal;

    const title = scene.add
      .text(
        GAME.width / 2,
        GAME.height / 2 - scaleUiY(24),
        "Preparing defense…",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(22)}px`,
          color: PALETTE_CSS.zinc100,
        }),
      )
      .setOrigin(0.5);
    this.root.add(title);

    this.statusText = scene.add
      .text(
        GAME.width / 2,
        GAME.height / 2 + scaleUiY(28),
        "Loading",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(16)}px`,
          color: PALETTE_CSS.zinc400,
        }),
      )
      .setOrigin(0.5);
    this.root.add(this.statusText);

    this.slowNotice = scene.add
      .text(
        GAME.width / 2,
        GAME.height / 2 + scaleUiY(58),
        "This is taking longer than usual. Check your connection.",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(14)}px`,
          color: PALETTE_CSS.zinc400,
          align: "center",
          wordWrap: { width: GAME.width - scaleUiX(60) },
        }),
      )
      .setOrigin(0.5)
      .setVisible(false);
    this.root.add(this.slowNotice);

    this.dotsTimer = scene.time.addEvent({
      delay: 320,
      loop: true,
      callback: () => {
        this.dotCount = (this.dotCount + 1) % 4;
        this.statusText.setText(`Loading${".".repeat(this.dotCount)}`);
      },
    });
    this.slowNoticeTimer = scene.time.delayedCall(SLOW_LOAD_NOTICE_MS, () =>
      this.slowNotice.setVisible(true),
    );
  }

  destroy(): void {
    this.slowNoticeTimer.remove(false);
    this.dotsTimer.remove(false);
    this.modal.close();
  }
}

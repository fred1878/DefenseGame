import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { formatErrorReport } from "../../core/loading/errorReport";
import { loadFailureDetails, sceneKeyOf } from "../../core/loading/loadFailure";
import { peekSave } from "../../core/registryKeys";
import {
  clearDeferredAssetFailures,
  failedDeferredAssetKeys,
} from "../../scenes/loading/GameAssetLoader";
import { copyTextToClipboard } from "../clipboard";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";

export type FatalErrorOptions = {
  /** Short headline, e.g. "Could not load defense". */
  title: string;
  /** One-line hint under the title. */
  message?: string;
  /** Logged with the title (kept for bug reports). */
  error?: unknown;
  /** Retry the failed step; the panel closes first. */
  onRetry: () => void;
  /** Optional second button (closes the panel, then runs this). */
  onClose?: () => void;
  closeLabel?: string;
};

/** Above every other overlay, including the loading gates (900). */
const FATAL_ERROR_DEPTH = 950;

/** One error panel at a time per scene: a second failure replaces the first. */
const openFatalPanels = new WeakMap<Phaser.Scene, FatalErrorPanel>();

/**
 * Blocking error panel with Retry (and optionally Close). Use for load and
 * readiness failures the player can recover from by trying again.
 */
export class FatalErrorPanel {
  private readonly modal: ModalPanel;
  private readonly buttons: TouchButtonHandle[] = [];
  private readonly report: string;
  private readonly copyFeedback: Phaser.GameObjects.Text;
  private closed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    opts: FatalErrorOptions,
  ) {
    this.modal = openModalPanel(scene, {
      token: INPUT_MODALITY.fatalError,
      depth: FATAL_ERROR_DEPTH,
      dimColor: PALETTE.zinc950,
      dimAlpha: 0.92,
    });
    this.modal.root.setData("testid", "fatal-error");
    const cx = GAME.width / 2;
    const cy = GAME.height / 2;
    this.modal.root.add(
      scene.add
        .text(
          cx,
          cy - scaleUiY(70),
          opts.title,
          uiTextStyle(scene, {
            fontSize: `${scaleUiX(22)}px`,
            color: PALETTE_CSS.red400,
            align: "center",
            wordWrap: { width: GAME.width - scaleUiX(60) },
          }),
        )
        .setOrigin(0.5),
    );
    if (opts.message) {
      this.modal.root.add(
        scene.add
          .text(
            cx,
            cy - scaleUiY(30),
            opts.message,
            uiTextStyle(scene, {
              fontSize: `${scaleUiX(15)}px`,
              color: PALETTE_CSS.zinc400,
              align: "center",
              wordWrap: { width: GAME.width - scaleUiX(60) },
            }),
          )
          .setOrigin(0.5),
      );
    }

    const save = peekSave(scene.registry);
    this.report = formatErrorReport({
      title: opts.title,
      message: opts.message,
      error: opts.error,
      scene: sceneKeyOf(scene),
      buildId: import.meta.env.VITE_BUILD_ID || "unknown",
      runSeed: save?.runSeed ?? null,
      failedOptionalAssets: failedDeferredAssetKeys(),
    });

    const btn = {
      width: scaleUiX(200),
      height: scaleUiY(52),
      depth: FATAL_ERROR_DEPTH + 1,
    };
    const retry = createTouchButton(
      scene,
      cx,
      cy + scaleUiY(40),
      "Retry",
      () => this.finish(opts.onRetry),
      {
        ...btn,
        fontSize: `${scaleUiX(18)}px`,
        fillColor: PALETTE.green700,
        strokeColor: PALETTE.green400,
      },
    );
    retry.container.setData("testid", "fatal-error-retry");
    this.buttons.push(retry);
    const copy = createTouchButton(
      scene,
      cx,
      cy + scaleUiY(106),
      "Copy report",
      () => this.copyReport(),
      {
        ...btn,
        fontSize: `${scaleUiX(16)}px`,
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    copy.container.setData("testid", "fatal-error-copy");
    this.buttons.push(copy);
    this.copyFeedback = scene.add
      .text(
        cx,
        cy + scaleUiY(232),
        "",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(13)}px`,
          color: PALETTE_CSS.zinc400,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setVisible(false);
    this.modal.root.add(this.copyFeedback);
    const onClose = opts.onClose;
    if (onClose) {
      const close = createTouchButton(
        scene,
        cx,
        cy + scaleUiY(172),
        opts.closeLabel ?? "Close",
        () => this.finish(onClose),
        {
          ...btn,
          fontSize: `${scaleUiX(16)}px`,
          fillColor: PALETTE.zinc700,
          strokeColor: PALETTE.zinc400,
        },
      );
      close.container.setData("testid", "fatal-error-close");
      this.buttons.push(close);
    }
    playUiSfx(scene, "panelOpen");
    scene.events.once("shutdown", () => this.destroy());
  }

  private copyReport(): void {
    void copyTextToClipboard(this.report).then((ok) => {
      if (this.closed) return;
      this.copyFeedback
        .setText(ok ? "Report copied." : "Could not copy the report.")
        .setVisible(true);
    });
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  private finish(then: () => void): void {
    if (this.closed) return;
    playUiSfx(this.scene, "panelClose");
    this.destroy();
    // An explicit Retry (or Close) clears the session's failed optional keys.
    clearDeferredAssetFailures();
    then();
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    if (openFatalPanels.get(this.scene) === this) {
      openFatalPanels.delete(this.scene);
    }
    for (const b of this.buttons) {
      if (b.container.active !== false) b.container.destroy();
    }
    this.modal.close();
  }
}

/**
 * Log a recoverable load failure and show the Retry panel. An already-open
 * panel on the same scene is closed first, so two failures (for example the
 * Town prefetch and the night gate failing on the same file) never stack.
 */
export function reportFatal(
  scene: Phaser.Scene,
  opts: FatalErrorOptions,
): FatalErrorPanel {
  console.error(opts.title, opts.error);
  console.error("Load failure", {
    title: opts.title,
    ...loadFailureDetails(opts.error, sceneKeyOf(scene)),
  });
  openFatalPanels.get(scene)?.destroy();
  const panel = new FatalErrorPanel(scene, opts);
  openFatalPanels.set(scene, panel);
  return panel;
}

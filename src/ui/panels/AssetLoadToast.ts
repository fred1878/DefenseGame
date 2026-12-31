import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { UI_FONT_FAMILY } from "../layout/uiTextStyle";
import { PALETTE_CSS } from "../theme/uiPalette";

const TOAST_MS = 2600;
/** Above the loading overlay (900), below the fatal panel (950). */
const TOAST_DEPTH = 940;

/** Which optional asset batch failed. */
export type AssetLoadToastKind = "sound" | "effect";

type ActiveToast = {
  text: Phaser.GameObjects.Text;
  kinds: Set<AssetLoadToastKind>;
  timer: Phaser.Time.TimerEvent;
};

/**
 * One toast per scene: when the sound and effect batches both fail, the
 * second message updates the first instead of drawing over it.
 */
const activeToasts = new WeakMap<Phaser.Scene, ActiveToast>();

/** Combined wording for every optional batch that failed since the toast opened. */
function toastMessage(kinds: ReadonlySet<AssetLoadToastKind>): string {
  if (kinds.has("sound") && kinds.has("effect")) {
    return "Some sounds and effects could not load.";
  }
  return kinds.has("sound")
    ? "Some sounds could not load."
    : "Some effects could not load.";
}

function scheduleDismiss(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.Text,
): Phaser.Time.TimerEvent {
  return scene.time.delayedCall(TOAST_MS, () => {
    activeToasts.delete(scene);
    text.destroy();
  });
}

/**
 * One short, non-blocking line for missing optional assets (a sound or effect
 * sheet). It never takes input and cleans itself up, so play can continue. A
 * second kind of failure merges into the same line and restarts its timer.
 */
export function showAssetLoadToast(
  scene: Phaser.Scene,
  kind: AssetLoadToastKind,
): void {
  const current = activeToasts.get(scene);
  if (current) {
    current.kinds.add(kind);
    current.text.setText(toastMessage(current.kinds));
    current.timer.remove(false);
    current.timer = scheduleDismiss(scene, current.text);
    return;
  }
  const kinds = new Set<AssetLoadToastKind>([kind]);
  const text = scene.add
    .text(GAME.width / 2, GAME.height - scaleUiY(92), toastMessage(kinds), {
      fontFamily: UI_FONT_FAMILY,
      fontSize: `${scaleUiX(14)}px`,
      color: PALETTE_CSS.amber200,
      stroke: "#0b0806",
      strokeThickness: 4,
      align: "center",
      wordWrap: { width: GAME.width - scaleUiX(48) },
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(TOAST_DEPTH);
  const toast: ActiveToast = {
    text,
    kinds,
    timer: scheduleDismiss(scene, text),
  };
  activeToasts.set(scene, toast);
}

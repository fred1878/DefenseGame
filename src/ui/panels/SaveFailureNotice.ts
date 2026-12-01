import type Phaser from "phaser";
import {
  onSaveFailure,
  saveFailure,
  saveFailureMessage,
} from "../../core/save/saveHealth";
import { readSafeInsets } from "../layout/screenLayout";
import { uiTextStyle } from "../layout/uiTextStyle";

/** Above the HUD chrome, below modal panels (which start around 400). */
const DEPTH = 320;

export type SaveFailureNotice = {
  refresh: () => void;
  destroy: () => void;
};

/**
 * One HUD line that appears when the browser refuses a save write (full
 * storage, Safari private mode). The game keeps running; the line just says the
 * progress was not stored. Hidden entirely while saving works.
 */
export function createSaveFailureNotice(
  scene: Phaser.Scene,
): SaveFailureNotice {
  const safe = readSafeInsets();
  const width = scene.scale.width;
  const text = scene.add
    .text(
      width / 2,
      scene.scale.height - safe.bottom - 58,
      "",
      uiTextStyle(scene, {
        fontSize: "15px",
        color: "#ffd9a0",
        stroke: "#0b0806",
        strokeThickness: 4,
      }),
    )
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH)
    .setWordWrapWidth(width - 48, true)
    .setVisible(false);

  const refresh = (): void => {
    const message = saveFailureMessage(saveFailure());
    if (message === null) {
      text.setVisible(false);
      return;
    }
    text.setText(`! ${message}`).setVisible(true);
  };
  refresh();
  const unsubscribe = onSaveFailure(() => refresh());

  return {
    refresh,
    destroy: () => {
      unsubscribe();
      text.destroy();
    },
  };
}

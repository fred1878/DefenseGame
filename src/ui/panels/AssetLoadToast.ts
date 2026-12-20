import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { UI_FONT_FAMILY } from "../layout/uiTextStyle";
import { PALETTE_CSS } from "../theme/uiPalette";

const TOAST_MS = 2600;
/** Above the loading overlay (900), below the fatal panel (950). */
const TOAST_DEPTH = 940;

/**
 * One short, non-blocking line for a missing optional asset (a sound or effect
 * sheet). It never takes input and cleans itself up, so play can continue.
 */
export function showAssetLoadToast(scene: Phaser.Scene, message: string): void {
  const text = scene.add
    .text(GAME.width / 2, GAME.height - scaleUiY(92), message, {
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
  scene.time.delayedCall(TOAST_MS, () => text.destroy());
}

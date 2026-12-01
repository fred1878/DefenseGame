import type Phaser from "phaser";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX } from "../../config/uiScale";
import { frameTouchButton } from "../layout/uiFrame";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PALETTE } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";

/** Button size in logical (390-wide) px; the HUD pins it to the right corner. */
export const ALLY_REVIVE_BUTTON_SIZE = { widthPx: 88, heightPx: 36 } as const;

export type ReviveButtonState = {
  learned: boolean;
  canRaise: boolean;
  kills: number;
  required: number;
  zombies: number;
};

/**
 * Gravecall's charge as a bar button: hidden until the node is learned, dim
 * until the charge is full, and reading "0/35" as kills bank up. Sized and
 * framed like the gear-active buttons it shares the row with.
 */
export class AllyReviveButton {
  readonly btn: TouchButtonHandle;
  private readonly count: Phaser.GameObjects.Text;
  /** Learned (Gravecall) and chrome shown, from the last refresh. */
  private learned = false;
  private chromeVisible = true;
  /** Last drawn charge and dim state; an unchanged frame writes nothing. */
  private lastLabel = "";
  private lastAlpha = 1;

  constructor(scene: Phaser.Scene, x: number, y: number, onTap: () => void) {
    const w = scaleUiX(ALLY_REVIVE_BUTTON_SIZE.widthPx);
    const h = scaleUiX(ALLY_REVIVE_BUTTON_SIZE.heightPx);
    this.btn = createTouchButton(scene, x, y, "RAISE", onTap, {
      width: w,
      height: h,
      depth: DEFENSE_UI_DEPTH.hud,
      fontSize: "14px",
      fillColor: 0x16121c,
      strokeColor: PALETTE.amber400,
      tapPadding: scaleUiX(6),
    });
    frameTouchButton(scene, this.btn.container, "btnDark", w, h);
    this.btn.container.setData("testid", "defense-revive");
    this.count = scene.add
      .text(
        0,
        h / 2 - 9,
        "",
        uiTextStyle(scene, {
          fontSize: "12px",
          color: "#e8d9b8",
          stroke: "#0b0806",
          strokeThickness: 2,
        }),
      )
      .setOrigin(0.5);
    this.btn.container.add(this.count);
    this.btn.container.setVisible(false);
  }

  refresh(state: ReviveButtonState): void {
    if (state.learned !== this.learned) {
      this.learned = state.learned;
      this.applyVisibility();
    }
    if (!state.learned) return;
    const label = `${state.kills}/${state.required}`;
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.count.setText(label);
    }
    const alpha = state.canRaise ? 1 : 0.55;
    if (alpha !== this.lastAlpha) {
      this.lastAlpha = alpha;
      this.btn.container.setAlpha(alpha);
    }
  }

  /** Night-end beat and other chrome hiding: keep the button with the HUD. */
  setChromeVisible(visible: boolean): void {
    this.chromeVisible = visible;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    this.btn.container.setVisible(this.learned && this.chromeVisible);
  }
}

import type Phaser from "phaser";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX } from "../../config/uiScale";
import {
  ALLY_SQUAD_ORDER_LABEL,
  type AllySquadOrder,
} from "../../core/save/allySquadOrder";
import { frameTouchButton } from "../layout/uiFrame";
import { PALETTE } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";

/** Compact phone-size squad order button. */
export const ALLY_SQUAD_ORDER_BUTTON_SIZE = {
  widthPx: 76,
  heightPx: 36,
} as const;

export type SquadOrderButtonState = {
  visible: boolean;
  order: AllySquadOrder;
};

/**
 * One-tap cycle control for contract-ally orders. Hidden until a contract
 * ally is alive, then shows the current order (FOLLOW / HOLD / CHARGE / BACK).
 */
export class AllySquadOrderButton {
  readonly btn: TouchButtonHandle;
  private chromeVisible = true;
  private alliesVisible = false;
  private lastLabel = "";

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    testId: string,
    onTap: () => void,
  ) {
    const w = scaleUiX(ALLY_SQUAD_ORDER_BUTTON_SIZE.widthPx);
    const h = scaleUiX(ALLY_SQUAD_ORDER_BUTTON_SIZE.heightPx);
    this.btn = createTouchButton(scene, x, y, "FOLLOW", onTap, {
      width: w,
      height: h,
      depth: DEFENSE_UI_DEPTH.hud,
      fontSize: "13px",
      fillColor: 0x16121c,
      strokeColor: PALETTE.amber400,
      tapPadding: scaleUiX(6),
    });
    frameTouchButton(scene, this.btn.container, "btnDark", w, h);
    this.btn.container.setData("testid", testId);
    this.btn.container.setVisible(false);
  }

  refresh(state: SquadOrderButtonState): void {
    this.alliesVisible = state.visible;
    const label = ALLY_SQUAD_ORDER_LABEL[state.order];
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.btn.setLabel(label);
    }
    this.applyVisibility();
  }

  setChromeVisible(visible: boolean): void {
    this.chromeVisible = visible;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    this.btn.container.setVisible(this.alliesVisible && this.chromeVisible);
  }
}

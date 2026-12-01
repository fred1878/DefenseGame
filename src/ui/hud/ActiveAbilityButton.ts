import type Phaser from "phaser";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX } from "../../config/uiScale";
import { frameTouchButton } from "../layout/uiFrame";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PALETTE } from "../theme/uiPalette";
import { createTouchButton } from "../touch/touchButton";

/** Button size in logical (390-wide) px; the HUD action row lays out around it. */
export const ACTIVE_ABILITY_BUTTON_SIZE = {
  widthPx: 88,
  heightPx: 36,
} as const;

/**
 * HUD button for a gear-granted active ability (see `gearTypes`
 * `ActiveAbilityDef`). Tap to use; the cooldown dims the button and shows the
 * whole seconds left, the same read as the spell bar.
 */
export class ActiveAbilityButton {
  readonly container: Phaser.GameObjects.Container;
  /** Id of the gear ability this button uses (`ActiveAbilityDef.id`). */
  abilityId = "";
  private readonly overlay: Phaser.GameObjects.Rectangle;
  private readonly cooldownLabel: Phaser.GameObjects.Text;
  /** Last rendered cooldown state; an unchanged frame writes nothing. */
  private lastOnCooldown: boolean | null = null;
  private lastLabel = "";

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    name: string,
    onTap: () => void,
    testId = "defense-active-ability",
  ) {
    const w = scaleUiX(ACTIVE_ABILITY_BUTTON_SIZE.widthPx);
    const h = scaleUiX(ACTIVE_ABILITY_BUTTON_SIZE.heightPx);
    const label = name.length > 10 ? `${name.slice(0, 9)}…` : name;
    const btn = createTouchButton(scene, x, y, label, onTap, {
      width: w,
      height: h,
      depth: DEFENSE_UI_DEPTH.hud,
      fontSize: "14px",
      fillColor: 0x3f2d18,
      strokeColor: PALETTE.amber400,
      tapPadding: scaleUiX(6),
    });
    frameTouchButton(scene, btn.container, "btnDark", w, h);
    btn.container.setData("testid", testId);
    this.container = btn.container;

    this.overlay = scene.add
      .rectangle(0, 0, w, h, 0x101018, 0.72)
      .setVisible(false);
    this.cooldownLabel = scene.add
      .text(
        0,
        0,
        "",
        uiTextStyle(scene, {
          fontSize: "16px",
          color: "#fdf6e3",
          stroke: "#0b0806",
          strokeThickness: 4,
        }),
      )
      .setOrigin(0.5, 0.5)
      .setVisible(false);
    this.container.add([this.overlay, this.cooldownLabel]);
    this.container.setVisible(false);
  }

  /** Dim the button and show the seconds left while the ability recharges. */
  refresh(cooldownRemainingMs: number): void {
    const onCooldown = cooldownRemainingMs > 0;
    if (onCooldown !== this.lastOnCooldown) {
      this.lastOnCooldown = onCooldown;
      this.container.setAlpha(onCooldown ? 0.45 : 1);
      this.overlay.setVisible(onCooldown);
      this.cooldownLabel.setVisible(onCooldown);
    }
    if (!onCooldown) return;
    const label = String(Math.ceil(cooldownRemainingMs / 1000));
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.cooldownLabel.setText(label);
    }
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
    // Visibility toggles bypass `refresh`, so the cache starts over.
    this.lastOnCooldown = null;
    if (!visible) {
      this.overlay.setVisible(false);
      this.cooldownLabel.setVisible(false);
    }
  }

  destroy(): void {
    this.container.destroy();
  }
}

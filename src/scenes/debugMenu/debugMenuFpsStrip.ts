import type Phaser from "phaser";
import { FpsSmoother, formatFpsStrip } from "../../debug/FpsDebugOverlay";
import { showFpsCounter } from "../../debug/DebugState";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { DEPTH, FPS_STRIP_COLOR } from "./debugMenuTheme";

/** FPS / frame-time strip above the sheet, shown while the FPS overlay is on. */
export class DebugMenuFpsStrip {
  private strip: Phaser.GameObjects.Text | null = null;
  private readonly smoother = new FpsSmoother();

  /** Add the strip at `y`; it stays hidden until the overlay turns on. */
  create(scene: Phaser.Scene, y: number): void {
    this.strip = scene.add
      .text(
        10,
        y,
        "",
        uiTextStyle(scene, {
          fontSize: "14px",
          color: FPS_STRIP_COLOR,
          fontStyle: "bold",
          stroke: "#0b0806",
          strokeThickness: 2,
        }),
      )
      .setScrollFactor(0)
      .setDepth(DEPTH + 7)
      .setVisible(false);
  }

  /** Follow the FPS overlay toggle; a no-op until `create` has run. */
  tick(
    registry: Phaser.Data.DataManager,
    delta: number,
    actualFps: number,
  ): void {
    const strip = this.strip;
    if (!strip) return;
    if (!showFpsCounter(registry)) {
      strip.setVisible(false);
      return;
    }
    const { fps, ms } = this.smoother.sample(delta, actualFps);
    strip.setText(formatFpsStrip(fps, ms)).setVisible(true);
  }
}

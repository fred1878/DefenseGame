import type Phaser from "phaser";
import { scaleUiX } from "../config/uiScale";
import {
  fpsDebugOverlayPosition,
  readSafeInsets,
} from "../ui/layout/screenLayout";
import { uiTextStyle } from "../ui/layout/uiTextStyle";
import { showFpsCounter } from "./DebugState";

const SMOOTH = 0.12;

/** Exponentially smoothed FPS / frame time, shared by the HUD readout and the debug menu strip. */
export class FpsSmoother {
  fps = 0;
  ms = 0;

  sample(delta: number, loopFps: number): { fps: number; ms: number } {
    const instantFps = delta > 0 ? 1000 / delta : loopFps;
    const fps = Number.isFinite(instantFps) ? instantFps : loopFps;
    this.fps = this.fps === 0 ? fps : this.fps + (fps - this.fps) * SMOOTH;
    this.ms = this.ms === 0 ? delta : this.ms + (delta - this.ms) * SMOOTH;
    return { fps: this.fps, ms: this.ms };
  }
}

/** One-line strip for the top of the debug menu (mockup `debug-menu.html`). */
export function formatFpsStrip(fps: number, ms: number): string {
  return `FPS ${Math.round(fps)} \u00b7 ${ms.toFixed(1)} ms`;
}

/** Screen-space FPS and frame-time readout (toggle via debug menu). */
export class FpsDebugOverlay {
  private readonly text: Phaser.GameObjects.Text;
  private readonly smoother = new FpsSmoother();

  constructor(
    scene: Phaser.Scene,
    registerUiDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const safe = readSafeInsets();
    const pos = fpsDebugOverlayPosition(scene, safe);
    this.text = scene.add
      .text(
        pos.x,
        pos.y,
        "",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(14)}px`,
          color: "#a3e635",
          align: "right",
        }),
      )
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(205);
    registerUiDraw?.(this.text);
    this.text.setVisible(false);
  }

  tick(
    registry: Phaser.Data.DataManager,
    delta: number,
    game: Phaser.Game,
  ): void {
    if (!showFpsCounter(registry)) {
      this.text.setVisible(false);
      return;
    }
    const { fps, ms } = this.smoother.sample(delta, game.loop.actualFps);
    this.text.setVisible(true);
    this.text.setText(`${fps.toFixed(1)} FPS\n${ms.toFixed(1)} ms`);
  }

  destroy(): void {
    this.text.destroy();
  }
}

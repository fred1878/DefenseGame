import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config/renderDepth";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { PALETTE } from "../../ui/theme/uiPalette";
import type { DefenseTargeting } from "./DefenseTargeting";

const PULSE_PERIOD_MS = 1400;
const DARK = 0x0b0806;

/** Draw the two ground chevrons pointing inward at the target's feet. */
function sideChevrons(g: Phaser.GameObjects.Graphics): void {
  for (let side = -1; side <= 1; side += 2) {
    g.lineBetween(side * 53, -8, side * 43, 0);
    g.lineBetween(side * 43, 0, side * 53, 8);
  }
}

/**
 * Extra marker for the hero's current target, shared by adventure and defense.
 * One graphics object is drawn once and then only moved, scaled and faded.
 */
export class CurrentTargetRing {
  private readonly gfx: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly targeting: DefenseTargeting,
    private readonly isActive: () => boolean,
  ) {
    const g = scene.add
      .graphics()
      .setDepth(DEFENSE_RENDER_DEPTH.footSortFar - 0.1)
      .setVisible(false);
    g.setName("current-target-ring");
    g.fillStyle(PALETTE.cyan300, 0.1);
    g.fillEllipse(0, 0, 76, 32);
    g.lineStyle(7, DARK, 0.7);
    g.strokeEllipse(0, 0, 76, 32);
    sideChevrons(g);
    g.lineStyle(3, PALETTE.cyan300, 1);
    g.strokeEllipse(0, 0, 76, 32);
    sideChevrons(g);
    this.gfx = g;

    // Post-update runs after physics has moved the enemy sprites.
    scene.events.on("postupdate", this.update);
    scene.events.on("shutdown", this.destroy);
  }

  worldGraphics(): Phaser.GameObjects.Graphics {
    return this.gfx;
  }

  readonly update = (): void => {
    const g = this.gfx;
    const target = this.isActive() ? this.targeting.currentTargetEnemy() : null;
    if (!target) {
      g.setVisible(false);
      return;
    }
    const sprite = target.sprite;
    const registry = this.scene.registry;
    const unit = worldDisplayPx(1, registry);
    // Larger enemies get a somewhat wider ring, within readable limits.
    const fit = Math.min(
      1.6,
      Math.max(0.85, Math.abs(sprite.displayWidth) / unit / 100),
    );
    const pulse =
      0.5 +
      0.5 * Math.sin((this.scene.time.now * Math.PI * 2) / PULSE_PERIOD_MS);
    g.setPosition(sprite.x, sprite.y + worldUnit(25, registry));
    g.setScale(unit * fit * (0.96 + 0.06 * pulse));
    g.setAlpha(0.78 + 0.2 * pulse);
    g.setVisible(true);
  };

  readonly destroy = (): void => {
    this.scene.events.off("postupdate", this.update);
    this.scene.events.off("shutdown", this.destroy);
    this.gfx.destroy();
  };
}

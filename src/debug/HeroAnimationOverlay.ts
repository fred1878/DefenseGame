import type Phaser from "phaser";
import {
  playerAnimFrameCount,
  playerClipBodyHeightFraction,
  playerClipPlacementAtFrame,
  playerMeleeContactFrame,
} from "../content/playerSpriteSheets";
import type { Player } from "../entities/Player";

const FOOT_COLOR = 0x22d3ee;
const BOX_COLOR = 0xffd166;
const LINE_WIDTH = 1.5;
const LABEL_DEPTH = 62;
const GRAPHICS_DEPTH = 61;

const LABEL_STYLE = {
  fontFamily: "monospace",
  fontSize: "9px",
  color: "#e8fbff",
  stroke: "#071018",
  strokeThickness: 3,
  align: "center",
};

/**
 * E2E-only readout on the hero: clip, facing, 0-based frame index and frame
 * count, contact frame, shared foot line, and shared body-height box.
 */
export class HeroAnimationOverlay {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private shown = false;

  constructor(
    scene: Phaser.Scene,
    registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    this.graphics = scene.add.graphics().setDepth(GRAPHICS_DEPTH);
    this.graphics.setVisible(false);
    this.label = scene.add
      .text(0, 0, "", LABEL_STYLE)
      .setOrigin(0.5, 1)
      .setDepth(LABEL_DEPTH);
    this.label.setVisible(false);
    registerWorldDraw(this.graphics);
    registerWorldDraw(this.label);
  }

  draw(player: Player | null, visible: boolean): void {
    if (!visible || !player) {
      this.hide();
      return;
    }
    const clip = player.animClipNow;
    const dir = player.animDirectionNow;
    const sprite = player.sprite;
    const frameCount = playerAnimFrameCount(clip, dir);
    const current = sprite.anims?.currentFrame?.index;
    const frameIndex = current === undefined ? 0 : Math.max(0, current - 1);
    const placement = playerClipPlacementAtFrame(clip, dir, frameIndex);
    const footY =
      sprite.y +
      (placement.footFraction - sprite.originY) * sprite.displayHeight;
    const bodyHeight =
      sprite.displayHeight * playerClipBodyHeightFraction(clip, dir);
    const boxWidth = Math.max(18, sprite.displayWidth * 0.36);
    const boxX = sprite.x - boxWidth / 2;
    const boxTop = footY - bodyHeight;
    const footHalfWidth = Math.max(26, sprite.displayWidth * 0.5);
    const contact = playerMeleeContactFrame(clip, dir);

    const g = this.graphics;
    g.clear();
    g.setVisible(true);
    g.lineStyle(LINE_WIDTH, BOX_COLOR, 0.95);
    g.strokeRect(boxX, boxTop, boxWidth, bodyHeight);
    g.lineStyle(LINE_WIDTH, FOOT_COLOR, 0.95);
    g.lineBetween(
      sprite.x - footHalfWidth,
      footY,
      sprite.x + footHalfWidth,
      footY,
    );

    this.label.setPosition(sprite.x, boxTop - 4);
    this.label.setText(
      `${clip} ${dir}  f${frameIndex}/${frameCount}  contact ${contact ?? "-"}`,
    );
    this.label.setVisible(true);
    this.shown = true;
  }

  private hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.graphics.clear();
    this.graphics.setVisible(false);
    this.label.setText("");
    this.label.setVisible(false);
  }
}

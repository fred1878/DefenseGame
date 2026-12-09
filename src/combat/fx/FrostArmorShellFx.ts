import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { worldDisplayPx } from "../../config/worldScale";
import type Phaser from "phaser";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx - 1;
const LOOP_DISPLAY_PX = 56;
const LOOP_ALPHA = 0.75;

/**
 * Looping ice shell on the player while Frost Armor has charges. Fails loud if
 * the PVFX ice shatter stun loop is not loaded (same policy as shadowform cast).
 */
export class FrostArmorShellFx {
  private sprite: Phaser.GameObjects.Sprite | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly registerWorldDraw?: (
      go: Phaser.GameObjects.GameObject,
    ) => void,
  ) {}

  start(worldX: number, worldY: number): void {
    assertPvfxClipReady(
      this.scene,
      PVFX_TEXTURE.iceShatter,
      PVFX_ANIM.iceShatterStunLoop,
      "frost armor shell loop",
    );
    this.stop();
    const display = worldDisplayPx(LOOP_DISPLAY_PX, this.scene.registry);
    const sprite = this.scene.add.sprite(
      worldX,
      worldY,
      PVFX_TEXTURE.iceShatter,
    );
    sprite.setDisplaySize(display, display);
    sprite.setAlpha(LOOP_ALPHA);
    sprite.setDepth(DEPTH);
    sprite.anims.play(PVFX_ANIM.iceShatterStunLoop, true);
    this.registerWorldDraw?.(sprite);
    this.sprite = sprite;
  }

  follow(worldX: number, worldY: number): void {
    this.sprite?.setPosition(worldX, worldY);
  }

  stop(): void {
    this.sprite?.destroy();
    this.sprite = null;
  }
}

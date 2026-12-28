import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_FROST_ARMOR_ORIGIN_X,
  PVFX_FROST_ARMOR_ORIGIN_Y,
  PVFX_FROST_ARMOR_SHELL_ALPHA,
  PVFX_FROST_ARMOR_SHELL_ANCHOR_OFFSET_WU,
  PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE,
  PVFX_FROST_ARMOR_SHELL_DISPLAY_PX,
  PVFX_FROST_ARMOR_SOURCE_H,
  PVFX_FROST_ARMOR_SOURCE_W,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import Phaser from "phaser";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx - 1;

/**
 * Looping `ice/frost-armor` shell on the player while Frost Armor has charges.
 * Fails loud if the PVFX sheet or anim is missing.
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
    if (!this.scene.textures.exists(PVFX_TEXTURE.frostArmor)) return;
    assertPvfxClipReady(
      this.scene,
      PVFX_TEXTURE.frostArmor,
      PVFX_ANIM.frostArmorLoop,
      "frost armor shell loop",
    );
    this.stop();
    const cocoonPx =
      worldDisplayPx(PVFX_FROST_ARMOR_SHELL_DISPLAY_PX, this.scene.registry) *
      PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE;
    const widthScale = cocoonPx / PVFX_FROST_ARMOR_SOURCE_W;
    const displayW = PVFX_FROST_ARMOR_SOURCE_W * widthScale;
    const displayH = PVFX_FROST_ARMOR_SOURCE_H * widthScale;
    const anchorY = this.anchorY(worldY);
    const sprite = this.scene.add
      .sprite(worldX, anchorY, PVFX_TEXTURE.frostArmor)
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(PVFX_FROST_ARMOR_SHELL_ALPHA)
      .setOrigin(PVFX_FROST_ARMOR_ORIGIN_X, PVFX_FROST_ARMOR_ORIGIN_Y)
      .setDisplaySize(displayW, displayH)
      .play(PVFX_ANIM.frostArmorLoop);
    this.registerWorldDraw?.(sprite);
    this.sprite = sprite;
  }

  follow(worldX: number, worldY: number): void {
    this.sprite?.setPosition(worldX, this.anchorY(worldY));
  }

  private anchorY(worldY: number): number {
    return (
      worldY +
      worldUnit(PVFX_FROST_ARMOR_SHELL_ANCHOR_OFFSET_WU, this.scene.registry)
    );
  }

  stop(): void {
    this.sprite?.destroy();
    this.sprite = null;
  }
}

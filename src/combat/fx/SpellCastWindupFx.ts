import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import type { SpellCastWindupArt } from "../../content/spellCastWindupArt";
import { assertPvfxClipReady } from "../../content/combatPvfxAssets";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;
const BEHIND_DEPTH = DEFENSE_RENDER_DEPTH.casterWindupFx;

/**
 * Cast flare on the player during a windup. The clip is retimed to the cast, so
 * the art ends as the spell resolves. One controller covers every school: the
 * caller passes the art that {@link spellCastWindupArt} picked.
 */
export class SpellCastWindupFx {
  private sprite: Phaser.GameObjects.Sprite | null = null;
  /** Anchor offset below the caster centre, so `follow` keeps the art on the feet. */
  private offsetY = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  start(
    centerX: number,
    centerY: number,
    castMs: number,
    art: SpellCastWindupArt,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    this.stop();
    this.assertReady(art);
    this.offsetY = worldUnit(art.footOffsetWu, this.scene.registry);
    const sprite = this.scene.add
      .sprite(centerX, centerY + this.offsetY, art.texture)
      .setDepth(art.behindCaster ? BEHIND_DEPTH : DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(art.alpha)
      .setOrigin(0.5, art.originY)
      .setDisplaySize(
        worldDisplayPx(art.width, this.scene.registry),
        worldDisplayPx(art.height, this.scene.registry),
      )
      .play(art.anim);
    registerWorldDraw?.(sprite);
    const animMs = this.scene.anims.get(art.anim)?.duration ?? 0;
    if (animMs > 0 && castMs > 0) {
      sprite.anims.timeScale = animMs / castMs;
    }
    this.sprite = sprite;
  }

  follow(centerX: number, centerY: number): void {
    this.sprite?.setPosition(centerX, centerY + this.offsetY);
  }

  stop(): void {
    this.sprite?.destroy();
    this.sprite = null;
  }

  private assertReady(art: SpellCastWindupArt): void {
    if (art.pack === "ice") {
      if (!fxTextureGuard(this.scene, [art.texture], "SpellCastWindupFx")) {
        throw new Error(
          `Ice combat FX texture missing (cast windup): ${art.texture}`,
        );
      }
      return;
    }
    assertPvfxClipReady(this.scene, art.texture, art.anim, "cast windup");
  }
}

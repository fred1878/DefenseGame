import Phaser from "phaser";

/**
 * One play-through sprite: the caller has already established that the texture
 * and animation exist (each FX pack keeps its own readiness policy).
 */
type OneShotSpriteSpec = {
  texture: string;
  anim: string;
  x: number;
  y: number;
  depth: number;
  alpha: number;
  width: number;
  height: number;
  /** Texture-space pivot; omitted keeps Phaser's 0.5 centre. */
  originX?: number;
  originY?: number;
  rotationRad?: number;
  flipX?: boolean;
  /** Additive unless stated; pass `null` for the sprite's normal blend mode. */
  blendMode?: Phaser.BlendModes | null;
};

/**
 * Spawn a sprite, play its clip once and destroy it on completion. Replaces the
 * sprite-chain + `ANIMATION_COMPLETE` teardown copied across the combat FX
 * modules. Returns the sprite in case a caller needs to track it.
 */
export function spawnOneShotSpriteFx(
  scene: Phaser.Scene,
  spec: OneShotSpriteSpec,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): Phaser.GameObjects.Sprite {
  const sprite = scene.add
    .sprite(spec.x, spec.y, spec.texture)
    .setDepth(spec.depth)
    .setAlpha(spec.alpha);
  if (spec.blendMode !== null) {
    sprite.setBlendMode(spec.blendMode ?? Phaser.BlendModes.ADD);
  }
  if (spec.originX !== undefined || spec.originY !== undefined) {
    sprite.setOrigin(spec.originX ?? 0.5, spec.originY ?? 0.5);
  }
  if (spec.rotationRad !== undefined) sprite.setRotation(spec.rotationRad);
  if (spec.flipX) sprite.setFlipX(true);
  sprite.setDisplaySize(spec.width, spec.height).play(spec.anim);
  registerWorldDraw?.(sprite);
  sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
    sprite.destroy();
  });
  return sprite;
}

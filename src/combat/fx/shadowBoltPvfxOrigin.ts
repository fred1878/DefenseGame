import Phaser from "phaser";
import {
  PVFX_SHADOW_BOLT_ORIGIN_X,
  PVFX_SHADOW_BOLT_ORIGIN_Y,
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
} from "../../content/combatPvfxAssets";

export type ShadowBoltPvfxClip = "flight" | "impact";

/**
 * Where the bright head of the comet sits in each of the 8 flight frames, in
 * 112x56 cell pixels (centroid of the brightest blob, measured from
 * `projectiles-shadow-bolt-flight.png`). The clip is a launch, not an in-place
 * loop: the head streaks from x = 13 to x = 85 while the tail grows. Pinning
 * the sprite origin to the head each frame keeps the head on the projectile's
 * physics point for the whole flight; a single fixed origin makes the head
 * slide back and snap forward every loop (the "teleporting" bolt).
 */
const FLIGHT_HEAD_X: ReadonlyArray<number> = [
  12.9, 24.2, 35.3, 47.0, 59.1, 70.1, 80.1, 85.3,
];
/** The head rides the cell's mid-line in every flight frame (29.4-29.6). */
const FLIGHT_HEAD_Y = 29.5;

/**
 * Origin as a share of the cell. Flight pins the head per frame; impact uses
 * the static (86, 30) burst centre (every impact frame's real pivot is within a
 * few px of it once its trim offset is added back).
 */
export function shadowBoltOriginNorm(
  clip: ShadowBoltPvfxClip,
  frameIndex = 0,
): { x: number; y: number } {
  if (clip === "impact") {
    return { x: PVFX_SHADOW_BOLT_ORIGIN_X, y: PVFX_SHADOW_BOLT_ORIGIN_Y };
  }
  const headX =
    FLIGHT_HEAD_X[frameIndex] ?? FLIGHT_HEAD_X[FLIGHT_HEAD_X.length - 1] ?? 86;
  return {
    x: headX / PVFX_SHADOW_BOLT_SOURCE_W,
    y: FLIGHT_HEAD_Y / PVFX_SHADOW_BOLT_SOURCE_H,
  };
}

export function applyShadowBoltOrigin(
  sprite: Phaser.GameObjects.Sprite,
  clip: ShadowBoltPvfxClip,
  frameIndex = 0,
): void {
  const o = shadowBoltOriginNorm(clip, frameIndex);
  sprite.setOrigin(o.x, o.y);
}

type AnimFrameLike = { readonly textureFrame?: string | number };

/** Re-pins the head on every flight frame change (start, update and repeat). */
export function bindShadowBoltFlightOrigin(
  sprite: Phaser.GameObjects.Sprite,
): void {
  const sync = (_anim: unknown, frame: AnimFrameLike) => {
    applyShadowBoltOrigin(sprite, "flight", Number(frame.textureFrame));
  };
  sprite.on(Phaser.Animations.Events.ANIMATION_START, sync);
  sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, sync);
  sprite.on(Phaser.Animations.Events.ANIMATION_REPEAT, sync);
}

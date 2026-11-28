import type Phaser from "phaser";

/**
 * Register a frame-number animation (a sprite-sheet slice) once per scene.
 * No-op when the texture has not loaded or the key is already registered, so
 * every FX pack can call its register function on any number of frames.
 *
 * @param start first frame index (inclusive)
 * @param end last frame index (inclusive)
 * @param repeat Phaser `repeat`: 0 = one-shot, -1 = loop
 */
export function createFrameAnim(
  scene: Phaser.Scene,
  key: string,
  texture: string,
  start: number,
  end: number,
  frameRate: number,
  repeat = 0,
): void {
  if (!scene.textures.exists(texture) || scene.anims.exists(key)) return;
  scene.anims.create({
    key,
    frames: scene.anims.generateFrameNumbers(texture, { start, end }),
    frameRate,
    repeat,
  });
}

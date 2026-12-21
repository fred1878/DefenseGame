import type Phaser from "phaser";
import {
  WALL_SCORPION_FIRE_FPS,
  WALL_SCORPION_FIRE_FRAMES,
  WALL_SCORPION_IDLE_FPS,
  WALL_SCORPION_IDLE_FRAMES,
  wallScorpionDirectionForWall,
  wallScorpionTextureKey,
  type WallScorpionClip,
} from "../../content/wallScorpionAssets";
import { WingClipSprites } from "./WingClipSprites";

export type WallScorpionAnchor = { x: number; y: number };

export type WallScorpionSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly WallScorpionAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Wall Scorpion sprites. They idle-loop and play the fire
 * clip on both wings when the defense shoots. There is no drawn marker
 * fallback: these sprites are created whenever the defense is unlocked.
 */
export class WallScorpionSprites extends WingClipSprites<WallScorpionClip> {
  constructor(input: WallScorpionSpritesInput) {
    const { southWall, ...base } = input;
    const direction = wallScorpionDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "wallScorpion",
      idleTextureKey: wallScorpionTextureKey(direction, "idle"),
      textureKey: (clip) => wallScorpionTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "fire",
      frames: {
        idle: WALL_SCORPION_IDLE_FRAMES,
        fire: WALL_SCORPION_FIRE_FRAMES,
      },
      fps: {
        idle: WALL_SCORPION_IDLE_FPS,
        fire: WALL_SCORPION_FIRE_FPS,
      },
    });
  }

  /** Start the fire clip on both wings. */
  playFire(): void {
    this.playAction();
  }
}

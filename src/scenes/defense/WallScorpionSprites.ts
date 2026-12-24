import type Phaser from "phaser";
import {
  WALL_SCORPION_FIRE_FPS,
  WALL_SCORPION_FIRE_FRAMES,
  WALL_SCORPION_IDLE_FPS,
  WALL_SCORPION_IDLE_FRAMES,
  wallScorpionDirectionForWall,
  wallScorpionTextureKey,
  type WallScorpionClip,
  type WallScorpionTier,
} from "../../content/wallScorpionAssets";
import { WingClipSprites } from "./WingClipSprites";

export type WallScorpionAnchor = { x: number; y: number };

export type WallScorpionSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly WallScorpionAnchor[];
  /** Art tier from the active defense tier (tier2 Stake Bolt, tier3 Shatter Bolt). */
  tier: WallScorpionTier;
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Wall Scorpion sprites. They idle-loop out of phase and play
 * the fire clip on both wings when the defense shoots; while the wall is down
 * both hold the broken frame. There is no drawn marker fallback: these sprites
 * are created whenever the defense is unlocked.
 */
export class WallScorpionSprites extends WingClipSprites<WallScorpionClip> {
  constructor(input: WallScorpionSpritesInput) {
    const { southWall, tier, ...base } = input;
    const direction = wallScorpionDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "wallScorpion",
      idleTextureKey: wallScorpionTextureKey(tier, direction, "idle"),
      textureKey: (clip) => wallScorpionTextureKey(tier, direction, clip),
      idleClip: "idle",
      actionClip: "fire",
      brokenClip: "broken",
      frames: {
        idle: WALL_SCORPION_IDLE_FRAMES,
        fire: WALL_SCORPION_FIRE_FRAMES,
        broken: 1,
      },
      fps: {
        idle: WALL_SCORPION_IDLE_FPS,
        fire: WALL_SCORPION_FIRE_FPS,
        broken: 1,
      },
    });
  }

  /** Start the fire clip on both wings. */
  playFire(): void {
    this.playAction();
  }
}

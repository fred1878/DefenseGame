import type Phaser from "phaser";
import {
  PITCH_SPOUTS_IDLE_FPS,
  PITCH_SPOUTS_IDLE_FRAMES,
  PITCH_SPOUTS_SPRAY_FPS,
  PITCH_SPOUTS_SPRAY_FRAMES,
  pitchSpoutsDirectionForWall,
  pitchSpoutsTextureKey,
  type PitchSpoutsClip,
  type PitchSpoutsTier,
} from "../../content/pitchSpoutsAssets";
import { WingClipSprites } from "./WingClipSprites";

export type PitchSpoutAnchor = { x: number; y: number };

export type PitchSpoutSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly PitchSpoutAnchor[];
  /** Art tier from the active defense tier (tier2 Burning Spray, tier3 Boiling Pitch). */
  tier: PitchSpoutsTier;
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Pitch Spouts sprites. They idle-loop out of phase and play
 * the spray clip on both wings when the defense pulses; while the wall is down
 * both hold the broken frame. There is no drawn marker fallback: these sprites
 * are created whenever the defense is unlocked.
 */
export class PitchSpoutSprites extends WingClipSprites<PitchSpoutsClip> {
  constructor(input: PitchSpoutSpritesInput) {
    const { southWall, tier, ...base } = input;
    const direction = pitchSpoutsDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "pitchSpout",
      idleTextureKey: pitchSpoutsTextureKey(tier, direction, "idle"),
      textureKey: (clip) => pitchSpoutsTextureKey(tier, direction, clip),
      idleClip: "idle",
      actionClip: "spray",
      brokenClip: "broken",
      frames: {
        idle: PITCH_SPOUTS_IDLE_FRAMES,
        spray: PITCH_SPOUTS_SPRAY_FRAMES,
        broken: 1,
      },
      fps: {
        idle: PITCH_SPOUTS_IDLE_FPS,
        spray: PITCH_SPOUTS_SPRAY_FPS,
        broken: 1,
      },
    });
  }

  /** Start the spray clip on both wings. */
  playSpray(): void {
    this.playAction();
  }
}

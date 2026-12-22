import type Phaser from "phaser";
import {
  PITCH_SPOUTS_IDLE_FPS,
  PITCH_SPOUTS_IDLE_FRAMES,
  PITCH_SPOUTS_SPRAY_FPS,
  PITCH_SPOUTS_SPRAY_FRAMES,
  pitchSpoutsDirectionForWall,
  pitchSpoutsTextureKey,
  type PitchSpoutsClip,
} from "../../content/pitchSpoutsAssets";
import { WingClipSprites } from "./WingClipSprites";

export type PitchSpoutAnchor = { x: number; y: number };

export type PitchSpoutSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly PitchSpoutAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Pitch Spouts sprites. They idle-loop and play the spray
 * clip on both wings when the defense pulses. There is no drawn marker
 * fallback: these sprites are created whenever the defense is unlocked.
 */
export class PitchSpoutSprites extends WingClipSprites<PitchSpoutsClip> {
  constructor(input: PitchSpoutSpritesInput) {
    const { southWall, ...base } = input;
    const direction = pitchSpoutsDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "pitchSpout",
      idleTextureKey: pitchSpoutsTextureKey(direction, "idle"),
      textureKey: (clip) => pitchSpoutsTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "spray",
      frames: {
        idle: PITCH_SPOUTS_IDLE_FRAMES,
        spray: PITCH_SPOUTS_SPRAY_FRAMES,
      },
      fps: {
        idle: PITCH_SPOUTS_IDLE_FPS,
        spray: PITCH_SPOUTS_SPRAY_FPS,
      },
    });
  }

  /** Start the spray clip on both wings. */
  playSpray(): void {
    this.playAction();
  }
}

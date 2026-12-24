import type Phaser from "phaser";
import {
  WITCHFIRE_BRAZIERS_BURST_FPS,
  WITCHFIRE_BRAZIERS_BURST_FRAMES,
  WITCHFIRE_BRAZIERS_IDLE_FPS,
  WITCHFIRE_BRAZIERS_IDLE_FRAMES,
  witchfireBraziersDirectionForWall,
  witchfireBraziersTextureKey,
  type WitchfireBraziersClip,
} from "../../content/witchfireBraziersAssets";
import { WingClipSprites } from "./WingClipSprites";

export type WitchfireBrazierAnchor = { x: number; y: number };

export type WitchfireBrazierSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly WitchfireBrazierAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Witchfire Braziers sprites. They idle-loop and play the
 * burst clip on both wings when a wall defense pulse fires. There is no drawn
 * marker fallback: these sprites are created whenever the defense is unlocked.
 */
export class WitchfireBrazierSprites extends WingClipSprites<WitchfireBraziersClip> {
  constructor(input: WitchfireBrazierSpritesInput) {
    const { southWall, ...base } = input;
    const direction = witchfireBraziersDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "witchfireBrazier",
      idleTextureKey: witchfireBraziersTextureKey(direction, "idle"),
      textureKey: (clip) => witchfireBraziersTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "burst",
      brokenClip: "broken",
      frames: {
        idle: WITCHFIRE_BRAZIERS_IDLE_FRAMES,
        burst: WITCHFIRE_BRAZIERS_BURST_FRAMES,
        broken: 1,
      },
      fps: {
        idle: WITCHFIRE_BRAZIERS_IDLE_FPS,
        burst: WITCHFIRE_BRAZIERS_BURST_FPS,
        broken: 1,
      },
    });
  }

  /** Start the burst clip on both wings. */
  playBurst(): void {
    this.playAction();
  }
}

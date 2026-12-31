import type Phaser from "phaser";
import {
  WARD_STONES_IDLE_FPS,
  WARD_STONES_IDLE_FRAMES,
  WARD_STONES_PROC_FPS,
  WARD_STONES_PROC_FRAMES,
  wardStonesDirectionForWall,
  wardStonesTextureKey,
  type WardStonesClip,
} from "../../content/wardStonesAssets";
import { WingClipSprites } from "./WingClipSprites";

export type WardStoneAnchor = { x: number; y: number };

export type WardStoneSpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per wing (left then right). */
  anchors: readonly WardStoneAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The two wall-top Ward Stones sprites. They idle-loop and play the proc clip
 * on both wings when a wall hit procs the defense. There is no drawn marker
 * fallback: these sprites are created whenever the defense is unlocked.
 */
export class WardStoneSprites extends WingClipSprites<WardStonesClip> {
  constructor(input: WardStoneSpritesInput) {
    const { southWall, ...base } = input;
    const direction = wardStonesDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "wardStone",
      idleTextureKey: wardStonesTextureKey(direction, "idle"),
      textureKey: (clip) => wardStonesTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "proc",
      brokenClip: "broken",
      frames: {
        idle: WARD_STONES_IDLE_FRAMES,
        proc: WARD_STONES_PROC_FRAMES,
        broken: 1,
      },
      fps: {
        idle: WARD_STONES_IDLE_FPS,
        proc: WARD_STONES_PROC_FPS,
        broken: 1,
      },
    });
  }

  /** Start the proc clip on both wings. */
  playProc(): void {
    this.playAction();
  }
}

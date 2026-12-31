import type Phaser from "phaser";
import {
  RALLYING_CRY_IDLE_FPS,
  RALLYING_CRY_IDLE_FRAMES,
  RALLYING_CRY_RALLY_FPS,
  RALLYING_CRY_RALLY_FRAMES,
  RALLYING_CRY_SPENT_FPS,
  rallyingCryDirectionForWall,
  rallyingCryTextureKey,
  type RallyingCryClip,
} from "../../content/rallyingCryAssets";
import { WingClipSprites } from "./WingClipSprites";

export type RallyingCryAnchor = { x: number; y: number };

export type RallyingCrySpritesInput = {
  scene: Phaser.Scene;
  /** The gate center anchor (one banner per wall). */
  anchors: readonly RallyingCryAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The wall-top Rallying Cry banner sprite at the gate center. It idle-loops
 * and plays the rally clip when the defense triggers. There is no drawn
 * marker fallback: the sprite is created whenever the defense is unlocked.
 */
export class RallyingCrySprites extends WingClipSprites<RallyingCryClip> {
  constructor(input: RallyingCrySpritesInput) {
    const { southWall, ...base } = input;
    const direction = rallyingCryDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "rallyingCry",
      idleTextureKey: rallyingCryTextureKey(direction, "idle"),
      textureKey: (clip) => rallyingCryTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "rally",
      cooldownClip: "spent",
      brokenClip: "broken",
      frames: {
        idle: RALLYING_CRY_IDLE_FRAMES,
        rally: RALLYING_CRY_RALLY_FRAMES,
        spent: 1,
        broken: 1,
      },
      fps: {
        idle: RALLYING_CRY_IDLE_FPS,
        rally: RALLYING_CRY_RALLY_FPS,
        spent: RALLYING_CRY_SPENT_FPS,
        broken: 1,
      },
    });
  }

  /** Start the rally clip. */
  playRally(): void {
    this.playAction();
  }
}

import type Phaser from "phaser";
import {
  BEACON_FLARE_COOLDOWN_FPS,
  BEACON_FLARE_COOLDOWN_FRAMES,
  BEACON_FLARE_FLARE_FPS,
  BEACON_FLARE_FLARE_FRAMES,
  BEACON_FLARE_IDLE_FPS,
  BEACON_FLARE_IDLE_FRAMES,
  beaconFlareDirectionForWall,
  beaconFlareTextureKey,
  type BeaconFlareClip,
} from "../../content/beaconFlareAssets";
import { WingClipSprites } from "./WingClipSprites";

export type BeaconFlareAnchor = { x: number; y: number };

export type BeaconFlareSpritesInput = {
  scene: Phaser.Scene;
  /** The gate center anchor (one beacon per wall). */
  anchors: readonly BeaconFlareAnchor[];
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/**
 * The wall-top Beacon Flare lantern sprite at the gate center. It idle-loops,
 * plays the flare clip when the defense triggers, then a dimmed cooldown clip
 * before idle returns. There is no drawn marker fallback: the sprite is
 * created whenever the defense is unlocked.
 */
export class BeaconFlareSprites extends WingClipSprites<BeaconFlareClip> {
  constructor(input: BeaconFlareSpritesInput) {
    const { southWall, ...base } = input;
    const direction = beaconFlareDirectionForWall(southWall);
    super({
      ...base,
      namePrefix: "beaconFlare",
      idleTextureKey: beaconFlareTextureKey(direction, "idle"),
      textureKey: (clip) => beaconFlareTextureKey(direction, clip),
      idleClip: "idle",
      actionClip: "flare",
      cooldownClip: "cooldown",
      brokenClip: "broken",
      frames: {
        idle: BEACON_FLARE_IDLE_FRAMES,
        flare: BEACON_FLARE_FLARE_FRAMES,
        cooldown: BEACON_FLARE_COOLDOWN_FRAMES,
        broken: 1,
      },
      fps: {
        idle: BEACON_FLARE_IDLE_FPS,
        flare: BEACON_FLARE_FLARE_FPS,
        cooldown: BEACON_FLARE_COOLDOWN_FPS,
        broken: 1,
      },
    });
  }

  /** Start the flare clip. */
  playFlare(): void {
    this.playAction();
  }
}

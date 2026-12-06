import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import {
  coneOfFireFrameIndexAtMs,
  coneOfFireTailFrameIndexAtMs,
  coneOfFireIncinerateCancelPolicy,
  coneOfFireInterruptFrameIndex,
  coneOfFireIncinerateEndMs,
  coneOfFirePostTickExtensionEndMs,
  CONE_FIRE_FINAL_TICK_MS,
} from "./coneOfFireIncinerateTimeline";
import {
  coneOfFireFanAngles,
  INCINERATE_ORIGIN_X,
  INCINERATE_ORIGIN_Y,
  incinerateRotationRad,
} from "./ConeOfFireIncinerateFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

type SpriteRow = Phaser.GameObjects.Sprite;

/**
 * Three fanning incinerate sprites driven by the cone-of-fire channel + tail timelines
 * for the full channeled cone cast, with channel-interrupt rules.
 */
export class ConeOfFireIncinerateChannelFx {
  private sprites: SpriteRow[] = [];
  private elapsedMs = 0;
  private stopAtMs: number | null = null;
  private tailAfterChannel = false;
  private active = false;

  constructor(private readonly scene: Phaser.Scene) {}

  start(
    centerX: number,
    centerY: number,
    facingRad: number,
    displayPx: number,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    this.stop();
    assertPvfxClipReady(
      this.scene,
      PVFX_TEXTURE.incinerate,
      PVFX_ANIM.incinerate,
      "cone_of_fire",
    );
    const texture = this.scene.textures.get(PVFX_TEXTURE.incinerate);
    for (const aim of coneOfFireFanAngles(facingRad)) {
      const sprite = this.scene.add
        .sprite(centerX, centerY, PVFX_TEXTURE.incinerate, 0)
        .setDepth(DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.95)
        .setOrigin(INCINERATE_ORIGIN_X, INCINERATE_ORIGIN_Y)
        .setDisplaySize(displayPx, displayPx)
        .setRotation(incinerateRotationRad(aim));
      registerWorldDraw?.(sprite);
      this.sprites.push(sprite);
    }
    if (!texture) {
      this.stop();
      return;
    }
    this.elapsedMs = 0;
    this.stopAtMs = null;
    this.tailAfterChannel = false;
    this.active = true;
    this.applyFrame(0);
  }

  follow(centerX: number, centerY: number, facingRad: number): void {
    const aims = coneOfFireFanAngles(facingRad);
    this.sprites.forEach((sprite, i) => {
      sprite.setPosition(centerX, centerY);
      sprite.setRotation(incinerateRotationRad(aims[i]!));
    });
  }

  update(deltaMs: number): void {
    if (!this.active) return;
    this.elapsedMs += deltaMs;
    if (this.stopAtMs !== null && this.elapsedMs >= this.stopAtMs) {
      this.stop();
      return;
    }
    if (
      this.tailAfterChannel &&
      this.elapsedMs >= coneOfFireIncinerateEndMs()
    ) {
      this.stop();
      return;
    }
    const frame = this.tailAfterChannel
      ? coneOfFireTailFrameIndexAtMs(this.elapsedMs)
      : coneOfFireFrameIndexAtMs(
          Math.min(this.elapsedMs, CONE_FIRE_FINAL_TICK_MS),
        );
    this.applyFrame(frame);
  }

  /** Movement or stick cancel during the channel. */
  onChannelInterrupt(): void {
    if (!this.active || this.tailAfterChannel) return;
    const frame = coneOfFireInterruptFrameIndex(this.elapsedMs);
    const policy = coneOfFireIncinerateCancelPolicy(this.elapsedMs, frame);
    if (policy === "extendThroughFrame7") {
      const windowEnd = coneOfFirePostTickExtensionEndMs(this.elapsedMs);
      if (windowEnd !== null) {
        this.stopAtMs = windowEnd;
        return;
      }
    }
    this.stop();
  }

  /** Natural channel end at 750 ms — play frames 5→17 without looping. */
  onChannelComplete(): void {
    if (!this.active) return;
    this.beginTailPlayback();
  }

  isActive(): boolean {
    return this.active;
  }

  stop(): void {
    this.active = false;
    this.stopAtMs = null;
    this.tailAfterChannel = false;
    for (const sprite of this.sprites) sprite.destroy();
    this.sprites = [];
  }

  destroy(): void {
    this.stop();
  }

  private beginTailPlayback(): void {
    this.tailAfterChannel = true;
    if (this.elapsedMs < CONE_FIRE_FINAL_TICK_MS) {
      this.elapsedMs = CONE_FIRE_FINAL_TICK_MS;
    }
    this.stopAtMs = null;
  }

  private applyFrame(frame: number): void {
    for (const sprite of this.sprites) {
      sprite.setFrame(frame);
    }
  }
}

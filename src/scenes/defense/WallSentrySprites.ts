import type Phaser from "phaser";
import {
  WALL_SENTRY_DIRECTIONS,
  WALL_SENTRY_FIRE_FRAMES,
  WALL_SENTRY_IDLE_FRAMES,
  WALL_SENTRY_IDLE_LOOP_MS,
  wallSentryDirectionIndex,
  wallSentryTextureKey,
  type WallSentryClip,
  type WallSentryTier,
} from "../../content/wallSentryAssets";

/** Fire clip plays at 12 fps (10 frames, about 0.83 s), then returns to idle. */
const FIRE_FRAME_MS = 1000 / 12;

export type WallSentryAnchor = { x: number; y: number };

export type WallSentrySpritesInput = {
  scene: Phaser.Scene;
  /** One anchor per sentry (left then right wing). */
  anchors: readonly WallSentryAnchor[];
  tier: WallSentryTier;
  southWall: boolean;
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

type SentryState = {
  sprite: Phaser.GameObjects.Sprite;
  anchor: WallSentryAnchor;
  direction: number;
  clip: WallSentryClip;
  frame: number;
  elapsedMs: number;
  /** Latest shot that arrived while the fire clip was still playing. */
  pendingDirection: number | null;
};

/**
 * The two wall-top sentry sprites. They idle-loop toward their last aim and
 * play the one-shot fire clip toward the target when the defense fires.
 * When the art textures are missing the class leaves `active` false and the
 * caller keeps the drawn sentry marker as the fallback.
 */
export class WallSentrySprites {
  private readonly tier: WallSentryTier;
  private readonly southWall: boolean;
  private readonly states: SentryState[] = [];

  constructor(input: WallSentrySpritesInput) {
    this.tier = input.tier;
    this.southWall = input.southWall;
    const defaultKey = wallSentryTextureKey(
      input.tier,
      WALL_SENTRY_DIRECTIONS[0]!,
      "idle",
    );
    if (!input.scene.textures.exists(defaultKey)) return;
    for (const anchor of input.anchors) {
      const index = this.states.length;
      const sprite = input.scene.add.sprite(anchor.x, anchor.y, defaultKey, 0);
      sprite
        .setOrigin(0.5, 0.5)
        .setScale(input.scale)
        .setDepth(input.depth)
        .setFlipY(input.southWall)
        .setName(`wallSentry_${index}`);
      input.registerWorldDraw(sprite);
      this.states.push({
        sprite,
        anchor,
        direction: 0,
        clip: "idle",
        frame: 0,
        elapsedMs: 0,
        pendingDirection: null,
      });
    }
  }

  /** True when the sprites were created (the textures are loaded). */
  get active(): boolean {
    return this.states.length > 0;
  }

  /**
   * Fire on one sentry toward a world-space target. A shot that lands while
   * the clip is still playing waits for its last frame instead of cutting the
   * recoil; only the latest queued shot and facing are kept.
   */
  playFire(side: number, targetX: number, targetY: number): void {
    const state = this.states[side];
    if (!state) return;
    const direction = wallSentryDirectionIndex(
      targetX - state.anchor.x,
      targetY - state.anchor.y,
      this.southWall,
    );
    if (state.clip === "fire") {
      state.pendingDirection = direction;
      return;
    }
    state.direction = direction;
    state.pendingDirection = null;
    state.clip = "fire";
    state.frame = 0;
    state.elapsedMs = 0;
    this.applyFrame(state);
  }

  /** Advance both sentries by one tick: loop idle, play fire once. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    if (dt === 0) return;
    for (const state of this.states) {
      state.elapsedMs += dt;
      let changed = false;
      for (;;) {
        const total = this.frameCount(state);
        const hold =
          state.clip === "fire"
            ? FIRE_FRAME_MS
            : WALL_SENTRY_IDLE_LOOP_MS / total;
        if (state.elapsedMs < hold) break;
        state.elapsedMs -= hold;
        state.frame += 1;
        if (state.frame >= total) {
          if (state.clip === "fire") {
            if (state.pendingDirection !== null) {
              state.direction = state.pendingDirection;
              state.pendingDirection = null;
              state.frame = 0;
            } else {
              state.clip = "idle";
              state.frame = 0;
            }
          } else {
            state.frame = 0;
          }
        }
        changed = true;
      }
      if (changed) this.applyFrame(state);
    }
  }

  private frameCount(state: SentryState): number {
    if (state.clip === "fire") return WALL_SENTRY_FIRE_FRAMES;
    const direction = WALL_SENTRY_DIRECTIONS[state.direction]!;
    return WALL_SENTRY_IDLE_FRAMES[this.tier][direction];
  }

  private applyFrame(state: SentryState): void {
    const direction = WALL_SENTRY_DIRECTIONS[state.direction]!;
    state.sprite.setTexture(
      wallSentryTextureKey(this.tier, direction, state.clip),
      state.frame,
    );
  }
}

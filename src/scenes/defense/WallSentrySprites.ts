import type Phaser from "phaser";
import {
  WALL_SENTRY_BROKEN_FRAMES,
  WALL_SENTRY_DIRECTIONS,
  WALL_SENTRY_FIRE_FPS,
  WALL_SENTRY_FIRE_FRAMES,
  WALL_SENTRY_IDLE_FRAMES,
  WALL_SENTRY_IDLE_LOOP_MS,
  wallSentryDirectionIndex,
  wallSentryTextureKey,
  type WallSentryClip,
  type WallSentryTier,
} from "../../content/wallSentryAssets";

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
  /** Accumulated time used for the idle bob, in ms. */
  idleMs: number;
  /** Latest shot that arrived while the fire clip was still playing. */
  pendingDirection: number | null;
};

/**
 * The two wall-top sentry sprites. They idle-loop toward their last aim and
 * play the one-shot fire clip toward the target when the defense fires.
 * There is no drawn marker fallback: the sprites are created whenever the
 * defense is unlocked, even if textures are missing.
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
      // The second sentry starts half an idle loop later so the pair does
      // not bob and loop in lockstep.
      const phaseMs = index === 0 ? 0 : WALL_SENTRY_IDLE_LOOP_MS / 2;
      this.states.push({
        sprite,
        anchor,
        direction: 0,
        clip: "idle",
        frame: 0,
        elapsedMs: phaseMs,
        idleMs: phaseMs,
        pendingDirection: null,
      });
    }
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

  /** Switch every sentry to the broken clip when the wall falls, or back. */
  setBroken(broken: boolean): void {
    for (const state of this.states) {
      state.clip = broken ? "broken" : "idle";
      state.frame = 0;
      state.elapsedMs = 0;
      state.pendingDirection = null;
      this.applyFrame(state);
    }
  }

  /** Advance both sentries by one tick: loop idle, play fire once. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    if (dt === 0) return;
    for (const state of this.states) this.advance(state, dt);
  }

  /** Advance one sentry by `dt` ms and repaint it when a frame changed. */
  private advance(state: SentryState, dt: number): void {
    state.elapsedMs += dt;
    state.idleMs += dt;
    let changed = false;
    for (;;) {
      const total = this.frameCount(state);
      const hold =
        state.clip === "fire"
          ? 1000 / WALL_SENTRY_FIRE_FPS[this.tier]
          : WALL_SENTRY_IDLE_LOOP_MS / total;
      if (state.elapsedMs < hold) break;
      state.elapsedMs -= hold;
      state.frame += 1;
      if (state.frame >= total) this.wrapFrame(state);
      changed = true;
    }
    if (changed) this.applyFrame(state);
    // Gentle vertical bob while idle so static sentries feel alive.
    if (state.clip === "idle") {
      const bob = Math.round(Math.sin(state.idleMs / 300));
      state.sprite.setY(state.anchor.y + bob);
    } else {
      state.sprite.setY(state.anchor.y);
    }
  }

  /** Loop an idle or broken clip, or finish fire on the queued shot or back to idle. */
  private wrapFrame(state: SentryState): void {
    if (state.clip !== "fire") {
      state.frame = 0;
      return;
    }
    if (state.pendingDirection === null) {
      state.clip = "idle";
      state.frame = 0;
      return;
    }
    state.direction = state.pendingDirection;
    state.pendingDirection = null;
    state.frame = 0;
  }

  private frameCount(state: SentryState): number {
    if (state.clip === "fire") return WALL_SENTRY_FIRE_FRAMES;
    if (state.clip === "broken") return WALL_SENTRY_BROKEN_FRAMES;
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

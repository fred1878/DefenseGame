import type Phaser from "phaser";

export type WingClipSpritesInput<TClip extends string> = {
  scene: Phaser.Scene;
  /** One anchor per sprite (left then right for wing pairs, or the gate center). */
  anchors: readonly { x: number; y: number }[];
  depth: number;
  /** World px per sprite pixel: wall band tile size / 32. */
  scale: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  /** Sprite names are `<namePrefix>_0`, `<namePrefix>_1`. */
  namePrefix: string;
  /** Texture key of the idle clip. */
  idleTextureKey: string;
  /** Texture key for any clip. */
  textureKey: (clip: TClip) => string;
  /** Clip that loops while the defense is idle. */
  idleClip: TClip;
  /** Clip played once on both wings when the defense acts. */
  actionClip: TClip;
  /** Optional clip played after the action clip ends, before idle. */
  cooldownClip?: TClip;
  frames: Record<TClip, number>;
  fps: Record<TClip, number>;
};

type WingState<TClip extends string> = {
  sprite: Phaser.GameObjects.Sprite;
  clip: TClip;
  frame: number;
  elapsedMs: number;
  /** Another action arrived while the action clip was still playing. */
  pendingAction: boolean;
};

/**
 * Shared sprite player for wall defenses that idle-loop and play one action
 * clip on every sprite. There is no drawn marker fallback: the sprites are
 * created whenever the defense is unlocked, even if textures are missing.
 */
export class WingClipSprites<TClip extends string> {
  private readonly config: WingClipSpritesInput<TClip>;
  private readonly states: WingState<TClip>[] = [];

  constructor(config: WingClipSpritesInput<TClip>) {
    this.config = config;
    for (const anchor of config.anchors) {
      const index = this.states.length;
      const sprite = config.scene.add.sprite(
        anchor.x,
        anchor.y,
        config.idleTextureKey,
        0,
      );
      sprite
        .setOrigin(0.5, 0.5)
        .setScale(config.scale)
        .setDepth(config.depth)
        .setName(`${config.namePrefix}_${index}`);
      config.registerWorldDraw(sprite);
      this.states.push({
        sprite,
        clip: config.idleClip,
        frame: 0,
        elapsedMs: 0,
        pendingAction: false,
      });
    }
  }

  /** Start the action clip on every sprite. */
  protected playAction(): void {
    const { actionClip } = this.config;
    for (const state of this.states) {
      if (state.clip === actionClip) {
        state.pendingAction = true;
        continue;
      }
      state.clip = actionClip;
      state.frame = 0;
      state.elapsedMs = 0;
      state.pendingAction = false;
      this.applyFrame(state);
    }
  }

  /** Advance both sprites by one tick: loop idle, play the action once. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    if (dt === 0) return;
    for (const state of this.states) {
      state.elapsedMs += dt;
      let changed = false;
      while (state.elapsedMs >= this.frameMs(state)) {
        state.elapsedMs -= this.frameMs(state);
        this.advanceFrame(state);
        changed = true;
      }
      if (changed) this.applyFrame(state);
    }
  }

  private frameMs(state: WingState<TClip>): number {
    return 1000 / this.config.fps[state.clip];
  }

  private advanceFrame(state: WingState<TClip>): void {
    const { actionClip, idleClip, cooldownClip, frames } = this.config;
    if (state.frame + 1 < frames[state.clip]) {
      state.frame += 1;
      return;
    }
    if (state.clip === actionClip) {
      if (state.pendingAction) {
        state.pendingAction = false;
      } else {
        state.clip = cooldownClip ?? idleClip;
      }
    } else if (state.clip === cooldownClip) {
      state.clip = idleClip;
    }
    state.frame = 0;
  }

  private applyFrame(state: WingState<TClip>): void {
    state.sprite.setTexture(this.config.textureKey(state.clip), state.frame);
  }
}

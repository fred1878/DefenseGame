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
  /**
   * Optional clip played after the action clip ends. Its last frame is held
   * for the rest of the night (Beacon Flare dim frame, Rallying Cry spent
   * banner).
   */
  cooldownClip?: TClip;
  /** Clip shown while wall HP is 0: one static frame, no actions. */
  brokenClip: TClip;
  frames: Record<TClip, number>;
  fps: Record<TClip, number>;
};

type WingFrame<TClip extends string> = {
  clip: TClip;
  frame: number;
  elapsedMs: number;
  /** Another action arrived while the action clip was still playing. */
  pendingAction: boolean;
};

type WingState<TClip extends string> = WingFrame<TClip> & {
  sprite: Phaser.GameObjects.Sprite;
  /** First idle frame: the second wing starts half a loop later. */
  idleOffset: number;
  /** Frame state to restore when the wall stands again; set while broken. */
  parked: WingFrame<TClip> | null;
};

/**
 * Shared sprite player for wall defenses that idle-loop and play one action
 * clip on every sprite. Wing pairs start half an idle loop apart so the two
 * sides do not move in lockstep. An optional broken clip holds one frame while
 * the wall is down. There is no drawn marker fallback: the sprites are created
 * whenever the defense is unlocked, even if textures are missing.
 */
export class WingClipSprites<TClip extends string> {
  private readonly config: WingClipSpritesInput<TClip>;
  private readonly states: WingState<TClip>[] = [];
  private broken = false;

  constructor(config: WingClipSpritesInput<TClip>) {
    this.config = config;
    const idleFrames = config.frames[config.idleClip];
    for (const anchor of config.anchors) {
      const index = this.states.length;
      const idleOffset =
        index === 0 ? 0 : Math.floor(idleFrames / Math.max(1, index + 1));
      const sprite = config.scene.add.sprite(
        anchor.x,
        anchor.y,
        config.idleTextureKey,
        idleOffset,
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
        frame: idleOffset,
        elapsedMs: 0,
        pendingAction: false,
        idleOffset,
        parked: null,
      });
    }
  }

  /** Start the action clip on every sprite. Ignored while the wall is down. */
  protected playAction(): void {
    if (this.broken) return;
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

  /**
   * Switch every sprite to the broken clip when the wall falls, or back. A
   * standing wall resumes the exact clip and frame from before the break, so
   * a spent Rallying Cry or a dim Beacon Flare stays spent.
   */
  setBroken(broken: boolean): void {
    if (broken === this.broken) return;
    this.broken = broken;
    const { brokenClip } = this.config;
    for (const state of this.states) {
      if (broken) {
        state.parked = {
          clip: state.clip,
          frame: state.frame,
          elapsedMs: state.elapsedMs,
          pendingAction: state.pendingAction,
        };
        state.clip = brokenClip;
        state.frame = 0;
        state.elapsedMs = 0;
        state.pendingAction = false;
      } else {
        // `parked` is set while broken; the guard above pairs the two calls.
        Object.assign(state, state.parked!);
        state.parked = null;
      }
      this.applyFrame(state);
    }
  }

  /** Advance both sprites by one tick: loop idle, play the action once. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    if (dt === 0) return;
    for (const state of this.states) {
      if (this.holdsFrame(state)) continue;
      state.elapsedMs += dt;
      let changed = false;
      while (state.elapsedMs >= this.frameMs(state)) {
        state.elapsedMs -= this.frameMs(state);
        this.advanceFrame(state);
        changed = true;
        if (this.holdsFrame(state)) {
          state.elapsedMs = 0;
          break;
        }
      }
      if (changed) this.applyFrame(state);
    }
  }

  private frameMs(state: WingState<TClip>): number {
    return 1000 / this.config.fps[state.clip];
  }

  /** True when the clip rests on one frame: broken, or held last cooldown. */
  private holdsFrame(state: WingState<TClip>): boolean {
    const { brokenClip, cooldownClip, frames } = this.config;
    if (state.clip === brokenClip) return true;
    return Boolean(
      cooldownClip &&
        state.clip === cooldownClip &&
        state.frame >= frames[state.clip] - 1,
    );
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
        state.frame = 0;
        return;
      }
      // The cooldown clip holds its last frame, so it never advances past it.
      state.clip = cooldownClip ?? idleClip;
      state.frame = state.clip === idleClip ? state.idleOffset : 0;
      return;
    }
    // Idle loop wrap: the second wing stays half a loop out of phase.
    state.frame = state.idleOffset;
  }

  private applyFrame(state: WingState<TClip>): void {
    state.sprite.setTexture(this.config.textureKey(state.clip), state.frame);
  }
}

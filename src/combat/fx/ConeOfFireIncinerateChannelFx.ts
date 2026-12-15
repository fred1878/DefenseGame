import type Phaser from "phaser";
import { FIRE_CONE_FAN_LIFETIME_MS, spawnFireConeFan } from "./ConeOfFireFanFx";

/**
 * Fire cone channel FX: one fan of travelling `fire/ground-flames` per damage
 * tick, art only like the cold cone. The damage layer owns the clock: it calls
 * {@link onWaves} for the ticks it fires and {@link onChannelEnd} when the
 * channel stops, so the art cannot drift from the hits.
 */
export class ConeOfFireIncinerateChannelFx {
  private sprites: Phaser.GameObjects.Sprite[] = [];
  /** Life left in the fan on screen. */
  private waveLeftMs = 0;
  /** Set once the channel stops: the fan on screen plays out, then the FX goes. */
  private ending = false;
  private active = false;
  private centerX = 0;
  private centerY = 0;
  private facingRad = 0;
  private rangePx = 0;
  private coneArcDeg = 0;
  private registerWorldDraw:
    | ((go: Phaser.GameObjects.GameObject) => void)
    | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  start(
    centerX: number,
    centerY: number,
    facingRad: number,
    rangePx: number,
    coneArcDeg: number,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    this.stop();
    this.centerX = centerX;
    this.centerY = centerY;
    this.facingRad = facingRad;
    this.rangePx = rangePx;
    this.coneArcDeg = coneArcDeg;
    this.registerWorldDraw = registerWorldDraw;
    this.waveLeftMs = 0;
    this.ending = false;
    this.active = true;
  }

  follow(centerX: number, centerY: number, facingRad: number): void {
    this.centerX = centerX;
    this.centerY = centerY;
    this.facingRad = facingRad;
  }

  /**
   * `count` damage ticks landed this frame: throw the fan they share. The fan
   * before it plays out under the new one, so the fire reads as one breath
   * rather than a pop at every tick.
   */
  onWaves(count: number): void {
    if (!this.active || this.ending || count <= 0) return;
    this.volley();
    this.waveLeftMs = FIRE_CONE_FAN_LIFETIME_MS;
  }

  /** The channel stopped: the fan on screen finishes, or the FX ends at once. */
  onChannelEnd(): void {
    if (!this.active) return;
    if (this.waveLeftMs <= 0) {
      this.stop();
      return;
    }
    this.ending = true;
  }

  update(deltaMs: number): void {
    if (!this.active) return;
    this.waveLeftMs = Math.max(0, this.waveLeftMs - deltaMs);
    if (this.ending && this.waveLeftMs <= 0) this.stop();
  }

  isActive(): boolean {
    return this.active;
  }

  stop(): void {
    this.active = false;
    this.ending = false;
    this.waveLeftMs = 0;
    for (const sprite of this.sprites) {
      if (sprite.active) sprite.destroy();
    }
    this.sprites = [];
  }

  /** Throw one wave and keep its sprites for teardown on stop. */
  private volley(): void {
    this.sprites = this.sprites.filter((sprite) => sprite.active);
    this.sprites.push(
      ...spawnFireConeFan(
        this.scene,
        this.centerX,
        this.centerY,
        this.facingRad,
        this.rangePx,
        this.coneArcDeg,
        this.registerWorldDraw,
      ),
    );
  }
}

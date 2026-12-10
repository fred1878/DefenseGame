import type Phaser from "phaser";
import { FIRE_CONE_FAN_LIFETIME_MS, spawnFireConeFan } from "./ConeOfFireFanFx";

/** The spell numbers a fire cone channel throws its fans on. */
export type FireConeChannelTiming = {
  /** Cone arc in degrees. */
  arcDeg: number;
  /** One damage tick in ms. */
  tickMs: number;
  /** Damage ticks in the channel: one fan each. */
  waves: number;
};

/**
 * Fire cone channel FX: one fan of travelling `fire/ground-flames` per damage
 * wave, art only like the cold cone. Every time it uses comes from the spell
 * row, except the length of one fan, which is the art's own.
 */
export class ConeOfFireIncinerateChannelFx {
  private sprites: Phaser.GameObjects.Sprite[] = [];
  private elapsedMs = 0;
  private stopAtMs: number | null = null;
  private active = false;
  private wavesPlayed = 0;
  private centerX = 0;
  private centerY = 0;
  private facingRad = 0;
  private rangePx = 0;
  private coneArcDeg = 90;
  private tickMs = 0;
  private waves = 0;
  private registerWorldDraw:
    | ((go: Phaser.GameObjects.GameObject) => void)
    | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  start(
    centerX: number,
    centerY: number,
    facingRad: number,
    rangePx: number,
    timing: FireConeChannelTiming,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    this.stop();
    this.centerX = centerX;
    this.centerY = centerY;
    this.facingRad = facingRad;
    this.rangePx = rangePx;
    this.coneArcDeg = timing.arcDeg;
    this.tickMs = timing.tickMs;
    this.waves = timing.waves;
    this.registerWorldDraw = registerWorldDraw;
    this.elapsedMs = 0;
    this.stopAtMs = null;
    this.wavesPlayed = 0;
    this.active = true;
  }

  follow(centerX: number, centerY: number, facingRad: number): void {
    this.centerX = centerX;
    this.centerY = centerY;
    this.facingRad = facingRad;
  }

  update(deltaMs: number): void {
    if (!this.active) return;
    this.elapsedMs += deltaMs;
    // The channel plus the tail of the last fan; an interrupt can cut it short.
    const endMs =
      this.stopAtMs ?? this.tickMs * this.waves + FIRE_CONE_FAN_LIFETIME_MS;
    if (this.elapsedMs >= endMs) {
      this.stop();
      return;
    }
    while (
      this.wavesPlayed < this.waves &&
      this.elapsedMs >= this.waveAtMs(this.wavesPlayed)
    ) {
      this.wavesPlayed += 1;
      this.volley();
    }
  }

  /** Movement or stick cancel during the channel: the wave on screen plays out. */
  onChannelInterrupt(): void {
    if (!this.active) return;
    const waveEnd = this.waveEndMs(this.elapsedMs);
    if (waveEnd === null) {
      this.stop();
      return;
    }
    this.stopAtMs = waveEnd;
  }

  isActive(): boolean {
    return this.active;
  }

  stop(): void {
    this.active = false;
    this.stopAtMs = null;
    for (const sprite of this.sprites) {
      if (sprite.active) sprite.destroy();
    }
    this.sprites = [];
  }

  /** Wall-clock time of wave `index` (0-based): the first wave lands one tick in. */
  private waveAtMs(index: number): number {
    return this.tickMs * (index + 1);
  }

  /** End of the wave on screen at `elapsedMs`, or null when none is playing. */
  private waveEndMs(elapsedMs: number): number | null {
    const index = Math.floor(elapsedMs / this.tickMs) - 1;
    if (index < 0 || index >= this.waves) return null;
    const end = this.waveAtMs(index) + FIRE_CONE_FAN_LIFETIME_MS;
    return elapsedMs < end ? end : null;
  }

  /** Throw one wave and keep its sprites for teardown on stop. */
  private volley(): void {
    for (const sprite of this.sprites) {
      if (sprite.active) sprite.destroy();
    }
    this.sprites = spawnFireConeFan(
      this.scene,
      this.centerX,
      this.centerY,
      this.facingRad,
      this.rangePx,
      this.coneArcDeg,
      this.registerWorldDraw,
    );
  }
}

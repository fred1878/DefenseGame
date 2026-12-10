import type Phaser from "phaser";
import { FIRE_CONE_FAN_LIFETIME_MS, spawnFireConeFan } from "./ConeOfFireFanFx";

/** One damage wave per tick, and the last wave lands as the channel ends. */
export const CONE_FIRE_TICK_MS = 400;
export const CONE_FIRE_WAVES = 3;
export const CONE_FIRE_CHANNEL_MS = CONE_FIRE_TICK_MS * CONE_FIRE_WAVES;

/** Wall-clock time of wave `index` (0-based): the first wave lands one tick in. */
function waveAtMs(index: number): number {
  return CONE_FIRE_TICK_MS * (index + 1);
}

/** End of the wave on screen at `elapsedMs`, or null when none is playing. */
function waveEndMs(elapsedMs: number): number | null {
  const index = Math.floor(elapsedMs / CONE_FIRE_TICK_MS) - 1;
  if (index < 0 || index >= CONE_FIRE_WAVES) return null;
  const end = waveAtMs(index) + FIRE_CONE_FAN_LIFETIME_MS;
  return elapsedMs < end ? end : null;
}

/**
 * Fire cone channel FX: one fan of travelling `fire/ground-flames` per damage
 * wave, three waves per channel. Art only, like the cold cone.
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
      this.stopAtMs ?? CONE_FIRE_CHANNEL_MS + FIRE_CONE_FAN_LIFETIME_MS;
    if (this.elapsedMs >= endMs) {
      this.stop();
      return;
    }
    while (
      this.wavesPlayed < CONE_FIRE_WAVES &&
      this.elapsedMs >= waveAtMs(this.wavesPlayed)
    ) {
      this.wavesPlayed += 1;
      this.volley();
    }
  }

  /** Movement or stick cancel during the channel: the wave on screen plays out. */
  onChannelInterrupt(): void {
    if (!this.active) return;
    const waveEnd = waveEndMs(this.elapsedMs);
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

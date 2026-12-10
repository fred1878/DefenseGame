import Phaser from "phaser";
import {
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
} from "../../content/combatPvfxAssets";

export type ShadowBoltPvfxClip = "flight" | "impact";

type AnimFrameLike = {
  readonly index?: number;
  readonly textureFrame?: string | number;
};

/** Manifest `trimmed_pivot` for flight frames 0–7 (`shadow/shadow-bolt` lit grid). */
const FLIGHT_TRIM_PIVOT: ReadonlyArray<readonly [number, number]> = [
  [84, 5],
  [81, 10],
  [78, 10],
  [78, 10],
  [78, 10],
  [78, 10],
  [79, 10],
  [78, 10],
];

/** Manifest `trimmed_pivot` for impact frames 0–9 (sheet frames 8–17). */
const IMPACT_TRIM_PIVOT: ReadonlyArray<readonly [number, number]> = [
  [20, 19],
  [24, 20],
  [25, 21],
  [25, 22],
  [23, 22],
  [22, 15],
  [22, 14],
  [22, 12],
  [20, 9],
  [17, 4],
];

export function shadowBoltOriginNorm(
  frameIndex: number,
  clip: ShadowBoltPvfxClip,
): { x: number; y: number } {
  const table = clip === "flight" ? FLIGHT_TRIM_PIVOT : IMPACT_TRIM_PIVOT;
  const [px, py] = table[frameIndex] ?? [86, 30];
  return {
    x: px / PVFX_SHADOW_BOLT_SOURCE_W,
    y: py / PVFX_SHADOW_BOLT_SOURCE_H,
  };
}

export function applyShadowBoltOrigin(
  sprite: Phaser.GameObjects.Sprite,
  clip: ShadowBoltPvfxClip,
  frameIndex: number,
): void {
  const o = shadowBoltOriginNorm(frameIndex, clip);
  sprite.setOrigin(o.x, o.y);
}

/** Keeps the gameplay aim point stable while the bolt animates (per-frame trim). */
export function bindShadowBoltPerFrameOrigin(
  sprite: Phaser.GameObjects.Sprite,
  clip: ShadowBoltPvfxClip,
): void {
  const sync = (_anim: unknown, frame: AnimFrameLike) => {
    const idx =
      frame.index ??
      (typeof frame.textureFrame === "number"
        ? frame.textureFrame
        : Number(frame.textureFrame));
    applyShadowBoltOrigin(sprite, clip, idx);
  };
  sprite.on(Phaser.Animations.Events.ANIMATION_START, sync);
  sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, sync);
}

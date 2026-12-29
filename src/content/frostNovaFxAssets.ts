import type Phaser from "phaser";
import { PVFX_ANIM, PVFX_TEXTURE } from "./combatPvfxAssets";

/** PVFX `ice/frost-nova` lit grid (see `public/assets/combat/fx/pvfx/ice-frost-nova.png`). */

export const FROST_NOVA_FX_TEXTURE = {
  burst: PVFX_TEXTURE.frostNova,
} as const;

export const FROST_NOVA_FX_ANIM = {
  burst: PVFX_ANIM.frostNovaBurst,
} as const;

/** Sheet indices with visible pixels (skip Foundry empty padding frames 4 and 17). */
export const FROST_NOVA_BURST_FRAME_INDICES = [
  0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
] as const;

/** Fast pop so instant root reads with the cast (~16 frames). */
export const FROST_NOVA_BURST_FRAME_RATE = 58;

/** Extra playback speed on the sprite (multiplies frame rate). */
export const FROST_NOVA_BURST_TIME_SCALE = 1.35;

/** Manifest `source_size` 120×76; visible ice radius from streak frames (~frame 6 trim). */
export const FROST_NOVA_BURST_SOURCE_W = 120;
export const FROST_NOVA_BURST_SOURCE_H = 76;
export const FROST_NOVA_BURST_SOURCE_RADIUS_PX = 54;
/** Manifest `pivot` on `ice-frost-nova-manifest.json` (blast centre in source px). */
export const FROST_NOVA_BURST_PIVOT_X_PX = 60;
export const FROST_NOVA_BURST_PIVOT_Y_PX = 50;
/**
 * Lowest `trim_bounds` bottom among played burst frames (manifest frames 0–16).
 * Ring ground contact sits this many px below the pivot in source space.
 */
export const FROST_NOVA_BURST_RING_TRIM_BOTTOM_PX = 75;
export const FROST_NOVA_BURST_ORIGIN_X =
  FROST_NOVA_BURST_PIVOT_X_PX / FROST_NOVA_BURST_SOURCE_W;
export const FROST_NOVA_BURST_ORIGIN_Y =
  FROST_NOVA_BURST_PIVOT_Y_PX / FROST_NOVA_BURST_SOURCE_H;

export const FROST_NOVA_BURST_ALPHA = 0.92;

export function frostNovaFxPackLoaded(scene: Phaser.Scene): boolean {
  if (!scene?.textures?.exists) return false;
  return scene.textures.exists(FROST_NOVA_FX_TEXTURE.burst);
}

export function assertFrostNovaFxReady(
  scene: Phaser.Scene,
  context: string,
): void {
  const missingTextures = scene.textures.exists(FROST_NOVA_FX_TEXTURE.burst)
    ? []
    : [FROST_NOVA_FX_TEXTURE.burst];
  registerFrostNovaFxAnimations(scene);
  const missingAnims =
    (scene.anims?.exists(FROST_NOVA_FX_ANIM.burst) ?? false)
      ? []
      : [FROST_NOVA_FX_ANIM.burst];
  if (missingTextures.length === 0 && missingAnims.length === 0) return;
  throw new Error(
    `Frost nova FX not ready (${context}): missing textures [${missingTextures.join(", ")}]; missing anims [${missingAnims.join(", ")}]`,
  );
}

export function registerFrostNovaFxAnimations(scene: Phaser.Scene): void {
  const texture = FROST_NOVA_FX_TEXTURE.burst;
  const key = FROST_NOVA_FX_ANIM.burst;
  if (!scene.textures.exists(texture) || scene.anims.exists(key)) return;
  scene.anims.create({
    key,
    frames: FROST_NOVA_BURST_FRAME_INDICES.map((frame) => ({
      key: texture,
      frame,
    })),
    frameRate: FROST_NOVA_BURST_FRAME_RATE,
    repeat: 0,
  });
}

/** PVFX anchor Y: caster foot line (body centre + feet offset). */
export function frostNovaBurstAnchorY(
  casterCenterY: number,
  feetBelowCenterPx: number,
): number {
  return casterCenterY + feetBelowCenterPx;
}

export function frostNovaBurstDisplaySize(blastRadiusPx: number): {
  width: number;
  height: number;
} {
  const scale = blastRadiusPx / FROST_NOVA_BURST_SOURCE_RADIUS_PX;
  return {
    width: FROST_NOVA_BURST_SOURCE_W * scale,
    height: FROST_NOVA_BURST_SOURCE_H * scale,
  };
}

export function frostNovaBurstFrameCount(): number {
  return FROST_NOVA_BURST_FRAME_INDICES.length;
}

import type Phaser from "phaser";
import { PVFX_ANIM, PVFX_TEXTURE } from "./combatPvfxAssets";

/** PVFX `explosions/fire-nova` lit grid (see `explosions-fire-nova.png`). */

export const FIRE_BLAST_FX_TEXTURE = {
  burst: PVFX_TEXTURE.fireNovaExplosion,
} as const;

export const FIRE_BLAST_FX_ANIM = {
  burst: PVFX_ANIM.fireNovaExplosion,
} as const;

/** Sheet indices with visible pixels (skip Foundry empty padding frame 18). */
export const FIRE_BLAST_BURST_FRAME_INDICES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
] as const;

export const FIRE_BLAST_BURST_FRAME_RATE = 1000 / 60;

/** Manifest `source_size` 96×64. */
export const FIRE_BLAST_BURST_SOURCE_W = 96;
export const FIRE_BLAST_BURST_SOURCE_H = 64;
/** Manifest `pivot` on `explosions-fire-nova-manifest.json`. */
export const FIRE_BLAST_BURST_PIVOT_X_PX = 48;
export const FIRE_BLAST_BURST_PIVOT_Y_PX = 44;
/**
 * Peak horizontal extent from pivot across played frames (manifest frames 0–17).
 * Scales the sheet so gameplay `blastRadiusWu` matches the expanding fire disk.
 */
export const FIRE_BLAST_BURST_SOURCE_RADIUS_PX = 48;
export const FIRE_BLAST_BURST_ORIGIN_X =
  FIRE_BLAST_BURST_PIVOT_X_PX / FIRE_BLAST_BURST_SOURCE_W;
export const FIRE_BLAST_BURST_ORIGIN_Y =
  FIRE_BLAST_BURST_PIVOT_Y_PX / FIRE_BLAST_BURST_SOURCE_H;

export const FIRE_BLAST_BURST_ALPHA = 0.96;

export function fireBlastFxPackLoaded(scene: Phaser.Scene): boolean {
  return scene.textures.exists(FIRE_BLAST_FX_TEXTURE.burst);
}

export function assertFireBlastFxReady(
  scene: Phaser.Scene,
  context: string,
): void {
  const missingTextures = scene.textures.exists(FIRE_BLAST_FX_TEXTURE.burst)
    ? []
    : [FIRE_BLAST_FX_TEXTURE.burst];
  registerFireBlastFxAnimations(scene);
  const missingAnims =
    (scene.anims?.exists(FIRE_BLAST_FX_ANIM.burst) ?? false)
      ? []
      : [FIRE_BLAST_FX_ANIM.burst];
  if (missingTextures.length === 0 && missingAnims.length === 0) return;
  throw new Error(
    `Fire blast FX not ready (${context}): missing textures [${missingTextures.join(", ")}]; missing anims [${missingAnims.join(", ")}]`,
  );
}

export function registerFireBlastFxAnimations(scene: Phaser.Scene): void {
  const texture = FIRE_BLAST_FX_TEXTURE.burst;
  const key = FIRE_BLAST_FX_ANIM.burst;
  if (!scene.textures.exists(texture) || scene.anims.exists(key)) return;
  scene.anims.create({
    key,
    frames: FIRE_BLAST_BURST_FRAME_INDICES.map((frame) => ({
      key: texture,
      frame,
    })),
    frameRate: FIRE_BLAST_BURST_FRAME_RATE,
    repeat: 0,
  });
}

export function fireBlastBurstDisplaySize(blastRadiusPx: number): {
  width: number;
  height: number;
} {
  const scale = blastRadiusPx / FIRE_BLAST_BURST_SOURCE_RADIUS_PX;
  return {
    width: FIRE_BLAST_BURST_SOURCE_W * scale,
    height: FIRE_BLAST_BURST_SOURCE_H * scale,
  };
}

export function fireBlastBurstFrameCount(): number {
  return FIRE_BLAST_BURST_FRAME_INDICES.length;
}

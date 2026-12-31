import type Phaser from "phaser";
import { PVFX_ANIM, PVFX_TEXTURE } from "./combatPvfxAssets";
import { worldUnit } from "../config/worldScale";

/** PVFX `fire/incinerate` lit grid (`fire-incinerate.png` 512×192, 18×64×64). */

export const COMBUSTION_INCINERATE_TEXTURE = PVFX_TEXTURE.incinerate;
export const COMBUSTION_INCINERATE_ANIM = PVFX_ANIM.incinerate;

/** Manifest `source_size` and `pivot` (22, 60) on Foundry grid export. */
export const COMBUSTION_INCINERATE_SOURCE_SIZE = 64;
export const COMBUSTION_INCINERATE_ORIGIN_X =
  22 / COMBUSTION_INCINERATE_SOURCE_SIZE;
export const COMBUSTION_INCINERATE_ORIGIN_Y =
  60 / COMBUSTION_INCINERATE_SOURCE_SIZE;

/** Tight pop on the primary target (the splash draws its own ring). */
export const COMBUSTION_TARGET_DISPLAY_WU = 44;

export const COMBUSTION_TARGET_ALPHA = 0.98;

/** Retimed from natural ~1.26 s so resolve reads with the spell's cast windup. */
export const COMBUSTION_INCINERATE_PLAYBACK_MS = 450;

export function combustionTargetDisplaySize(scene: Phaser.Scene): {
  width: number;
  height: number;
} {
  const px = worldUnit(COMBUSTION_TARGET_DISPLAY_WU, scene.registry);
  // Scale the source-pixel floor too, or it pins the burst at full size.
  const size = Math.max(
    px,
    worldUnit(COMBUSTION_INCINERATE_SOURCE_SIZE * 0.7, scene.registry),
  );
  return { width: size, height: size };
}

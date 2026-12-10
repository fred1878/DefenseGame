import type Phaser from "phaser";
import {
  PVFX_SHADOW_BOLT_ORIGIN_X,
  PVFX_SHADOW_BOLT_ORIGIN_Y,
} from "../../content/combatPvfxAssets";

export type ShadowBoltPvfxClip = "flight" | "impact";

/**
 * Gameplay anchor of the shadow bolt, as a share of the 112x56 sheet cell.
 *
 * Both clips (flight and impact) put the bolt's head at the same cell pixel,
 * (86, 30), in every frame. The PVFX manifest also lists a per-frame
 * `trimmed_pivot`, but those values are measured from each frame's own trimmed
 * edge, not from the cell: adding each frame's trim offset back gives (86, 30)
 * to within a few px for all 8 flight and 10 impact frames. Feeding the raw
 * trimmed values to `setOrigin` (as #707 did) pushed the bolt about 37 px off
 * its path and threw the impact burst about 120 px sideways, so one static
 * origin is both correct and simpler.
 */
export function shadowBoltOriginNorm(): { x: number; y: number } {
  return { x: PVFX_SHADOW_BOLT_ORIGIN_X, y: PVFX_SHADOW_BOLT_ORIGIN_Y };
}

export function applyShadowBoltOrigin(sprite: Phaser.GameObjects.Sprite): void {
  const o = shadowBoltOriginNorm();
  sprite.setOrigin(o.x, o.y);
}

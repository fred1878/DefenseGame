import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

/** Above `DEFENSE_RENDER_DEPTH.enemy`, so the burst covers the enemy it hits. */
const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `explosions/small-explosion` lit grid cell (manifest `source_size`). */
export const SMALL_EXPLOSION_SOURCE_W = 64;
export const SMALL_EXPLOSION_SOURCE_H = 64;
/** Gameplay pivot from grid manifest. */
export const SMALL_EXPLOSION_ORIGIN_X = 32 / SMALL_EXPLOSION_SOURCE_W;
export const SMALL_EXPLOSION_ORIGIN_Y = 57 / SMALL_EXPLOSION_SOURCE_H;

/**
 * Peak expanding blast outer radius in source pixels (frame 6 trim bounds vs pivot).
 * `blastRadiusPx / this` scales the sheet so the burst matches spell blast radius.
 */
export const SMALL_EXPLOSION_PEAK_OUTER_RADIUS_PX = 49;

/**
 * Opaque, and blended normally rather than additively: the blast lands on the
 * enemy it detonates on, and additive blending let that enemy's bright sprite
 * show straight through the fire, so the burst read as sitting behind it.
 */
const SMALL_EXPLOSION_ALPHA = 1;

export function smallExplosionDisplaySize(blastRadiusPx: number): {
  width: number;
  height: number;
} {
  const scale = blastRadiusPx / SMALL_EXPLOSION_PEAK_OUTER_RADIUS_PX;
  return {
    width: SMALL_EXPLOSION_SOURCE_W * scale,
    height: SMALL_EXPLOSION_SOURCE_H * scale,
  };
}

/** PVFX `explosions/small-explosion` at arc bomb detonation; size matches blast radius. */
export function showArcBombDetonationFx(
  scene: Phaser.Scene,
  centerX: number,
  centerY: number,
  blastRadiusPx: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!scene.textures.exists(PVFX_TEXTURE.smallExplosion)) return;
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.smallExplosion,
    PVFX_ANIM.smallExplosion,
    "arc_bomb detonation",
  );
  const { width, height } = smallExplosionDisplaySize(blastRadiusPx);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.smallExplosion,
      anim: PVFX_ANIM.smallExplosion,
      x: centerX,
      y: centerY,
      depth: DEPTH,
      alpha: SMALL_EXPLOSION_ALPHA,
      blendMode: null,
      width,
      height,
      originX: SMALL_EXPLOSION_ORIGIN_X,
      originY: SMALL_EXPLOSION_ORIGIN_Y,
    },
    registerWorldDraw,
  );
}

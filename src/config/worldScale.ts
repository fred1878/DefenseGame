import type Phaser from "phaser";
import { GAME } from "./game";

/**
 * World pixel scale: pure lookups shared by config, gameplay and rendering.
 * Debug setters that restart scenes live in `core/render/worldPixelScale.ts`.
 */
export const WORLD_PIXEL_SCALE_REGISTRY_KEY = "worldPixelScale";
export const WORLD_PIXEL_SCALE_CHANGED = "world-pixel-scale-changed";

/**
 * Per-map adventure actor scale (see `adventure-maps.json` `actorScale`).
 * Set by the adventure combat stage while an adventure map is live and reset
 * to 1 on teardown, so night defense always runs at 1.
 */
export const ADVENTURE_ACTOR_SCALE_REGISTRY_KEY = "adventureActorScale";

/** Current adventure actor scale; 1 when unset or invalid. */
export function adventureActorScale(registry: Phaser.Data.DataManager): number {
  const stored = registry.get(ADVENTURE_ACTOR_SCALE_REGISTRY_KEY) as
    | number
    | undefined;
  if (typeof stored === "number" && Number.isFinite(stored) && stored > 0) {
    return stored;
  }
  return 1;
}

/** Set the adventure actor scale for world lengths and sprite sizes. */
export function setAdventureActorScale(
  registry: Phaser.Data.DataManager,
  scale: number,
): void {
  registry.set(ADVENTURE_ACTOR_SCALE_REGISTRY_KEY, scale);
}

/** Restore the default actor scale (night defense, town, adventure exit). */
export function clearAdventureActorScale(
  registry: Phaser.Data.DataManager,
): void {
  registry.set(ADVENTURE_ACTOR_SCALE_REGISTRY_KEY, 1);
}

/** On-screen world art at 2× source pixels (matches `SPRITE_DISPLAY` / `GROUND_TILE_SIZE` today). */
export const DEFAULT_WORLD_PIXEL_SCALE = 2;

export function clampWorldPixelScale(
  value: number,
  max = GAME.renderResolutionCap,
): number {
  return Math.min(Math.max(Math.round(value), 1), max);
}

export function getWorldPixelScale(registry: Phaser.Data.DataManager): number {
  const stored = registry.get(WORLD_PIXEL_SCALE_REGISTRY_KEY) as
    | number
    | undefined;
  if (stored !== undefined) return clampWorldPixelScale(stored);
  return DEFAULT_WORLD_PIXEL_SCALE;
}

/** Multiplier vs today's default world sizing (1 → half size, 3 → 1.5×). */
export function worldScaleFactor(registry: Phaser.Data.DataManager): number {
  return getWorldPixelScale(registry) / DEFAULT_WORLD_PIXEL_SCALE;
}

/** Scale a world-space length from the current 2× baseline layout. */
export function worldUnit(
  atDefault2x: number,
  registry: Phaser.Data.DataManager,
): number {
  return (
    atDefault2x * worldScaleFactor(registry) * adventureActorScale(registry)
  );
}

/** On-screen pixel size for sprites/tiles authored at 2× source baseline. */
export function worldDisplayPx(
  atDefault2x: number,
  registry: Phaser.Data.DataManager,
): number {
  return worldUnit(atDefault2x, registry);
}

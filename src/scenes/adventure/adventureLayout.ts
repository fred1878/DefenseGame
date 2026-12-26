import { GAME } from "../../config";
import type { DefenseObstacleRect } from "../../config/defense";

/** Stage rectangle inside the 540×1200 UI canvas. */
export const ADVENTURE_MAP_RECT = {
  x: 24,
  y: 164,
  w: GAME.width - 48,
  h: 672,
} as const;

/** World bounds of the Adventure nav grid (one grid for every map). */
export const ADVENTURE_NAV_BOUNDS = {
  minX: ADVENTURE_MAP_RECT.x,
  minY: ADVENTURE_MAP_RECT.y,
  maxX: ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w,
  maxY: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h,
} as const;

/** A* cell size for the Adventure grid (same scale as the Defense field). */
export const ADVENTURE_NAV_CELL_PX = 16;

/**
 * Solid stage props shared by every Adventure map. Kept clear of the player
 * start and enemy spawn rows; both bodies go around them on the nav grid.
 */
export const ADVENTURE_PROPS: readonly DefenseObstacleRect[] = [
  {
    x: ADVENTURE_MAP_RECT.x + 300,
    y: ADVENTURE_MAP_RECT.y + 340,
    w: 58,
    h: 44,
  },
  {
    x: ADVENTURE_MAP_RECT.x + 150,
    y: ADVENTURE_MAP_RECT.y + 430,
    w: 46,
    h: 46,
  },
  {
    x: ADVENTURE_MAP_RECT.x + 400,
    y: ADVENTURE_MAP_RECT.y + 520,
    w: 52,
    h: 40,
  },
];

/** Where the real Player entity starts, near the trail foot. */
export function adventurePlayerStart(): { x: number; y: number } {
  return {
    x: ADVENTURE_MAP_RECT.x + 90,
    y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h - 90,
  };
}

/** Spawn point for one real enemy body near the top of the stage. */
export function adventureEnemySpawnPosition(slot: number): {
  x: number;
  y: number;
} {
  const col = slot % 4;
  const row = Math.floor(slot / 4) % 3;
  return {
    x: ADVENTURE_MAP_RECT.x + 70 + col * 117,
    y: ADVENTURE_MAP_RECT.y + 90 + row * 70,
  };
}

/** Row position for one objective interaction button below the stage. */
export function adventureInteractionPosition(index: number): {
  x: number;
  y: number;
} {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: ADVENTURE_MAP_RECT.x + 86 + col * 160,
    y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h + 32 + row * 48,
  };
}

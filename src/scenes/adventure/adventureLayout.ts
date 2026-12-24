import { GAME } from "../../config";

/** Stage rectangle inside the 540×1200 UI canvas. */
export const ADVENTURE_MAP_RECT = {
  x: 24,
  y: 164,
  w: GAME.width - 48,
  h: 672,
} as const;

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

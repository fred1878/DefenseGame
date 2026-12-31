import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { GAME } from "../../config";

const MAP = {
  x: 24,
  y: 164,
  w: GAME.width - 48,
  h: 672,
} as const;

/** One Wang tile, in stage pixels. */
export const ADVENTURE_TILE_SIZE = 32;

/** Default grid when a map row omits `size` (matches the original stage). */
export const ADVENTURE_DEFAULT_COLS = Math.ceil(MAP.w / ADVENTURE_TILE_SIZE);
export const ADVENTURE_DEFAULT_ROWS = Math.ceil(MAP.h / ADVENTURE_TILE_SIZE);

export type AdventureWorldRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  cols: number;
  rows: number;
};

/**
 * World rectangle for one adventure map, in stage pixels.
 *
 * Normalised layout points are fractions of this rectangle. When `size` is
 * omitted the rectangle is the on-screen stage, so older rows keep their
 * positions. A sized map is centred on the stage: smaller maps sit inside the
 * viewport, larger maps extend past it and are revealed by the follow camera.
 */
export function adventureWorldRect(map?: AdventureMapDef): AdventureWorldRect {
  const size = map?.size;
  if (!size) {
    return {
      x: MAP.x,
      y: MAP.y,
      w: MAP.w,
      h: MAP.h,
      cols: ADVENTURE_DEFAULT_COLS,
      rows: ADVENTURE_DEFAULT_ROWS,
    };
  }
  const w = size.cols * ADVENTURE_TILE_SIZE;
  const h = size.rows * ADVENTURE_TILE_SIZE;
  return {
    x: MAP.x + (MAP.w - w) / 2,
    y: MAP.y + (MAP.h - h) / 2,
    w,
    h,
    cols: size.cols,
    rows: size.rows,
  };
}

/** Ground image origin. Unsized maps keep the original 16×21 bake, centred. */
export function adventureGroundOrigin(
  map: AdventureMapDef | undefined,
  world: AdventureWorldRect,
): { x: number; y: number } {
  if (map?.size) return { x: world.x, y: world.y };
  return {
    x: MAP.x + (MAP.w - world.cols * ADVENTURE_TILE_SIZE) / 2,
    y: MAP.y + (MAP.h - world.rows * ADVENTURE_TILE_SIZE) / 2,
  };
}

function clampAxis(desired: number, min: number, max: number): number {
  if (min > max) return 0;
  return Math.min(max, Math.max(min, desired));
}

/**
 * Camera scroll that centres `focus` in the map viewport, clamped so the
 * viewport never shows past the world. Maps that fit the viewport stay at
 * scroll 0 (they are already centred).
 */
export function adventureCameraScroll(
  world: AdventureWorldRect,
  focus: { x: number; y: number },
): { x: number; y: number } {
  const desiredX = focus.x - (MAP.x + MAP.w / 2);
  const desiredY = focus.y - (MAP.y + MAP.h / 2);
  const minX = world.x - MAP.x;
  const maxX = world.x + world.w - MAP.x - MAP.w;
  const minY = world.y - MAP.y;
  const maxY = world.y + world.h - MAP.y - MAP.h;
  return {
    x: clampAxis(desiredX, minX, maxX),
    y: clampAxis(desiredY, minY, maxY),
  };
}

/** True when the map extends past the on-screen viewport on either axis. */
export function isMultiScreenAdventureMap(world: AdventureWorldRect): boolean {
  return world.w > MAP.w || world.h > MAP.h;
}

/**
 * Extra non-playable verge tiles needed around a narrow or small map so the
 * viewport never shows empty dark void bands. Returns 0 on axes that already
 * fill or exceed the viewport.
 */
export function adventureVergeMarginTiles(world: AdventureWorldRect): {
  padCols: number;
  padRows: number;
} {
  const padCols =
    world.w < MAP.w
      ? Math.ceil((MAP.w - world.w) / 2 / ADVENTURE_TILE_SIZE) + 1
      : 0;
  const padRows =
    world.h < MAP.h
      ? Math.ceil((MAP.h - world.h) / 2 / ADVENTURE_TILE_SIZE) + 1
      : 0;
  return { padCols, padRows };
}

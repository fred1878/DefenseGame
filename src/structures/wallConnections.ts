import type { StructureTypeId } from "./structureTypes";

/**
 * A wall is drawn from one horizontal segment per tile, so a line of them leaves
 * a band of ground between neighbours and a turn or a fork reads as two separate
 * blocks. The palisade L2 (castle wall) and the `wall` type (stone fence) are
 * therefore autotiled: every wall tile carries a link mask of the sides a
 * neighbouring wall touches ({@link WALL_LINK}), and the tile is drawn from one
 * or two orientations of its own sprite — a wall that runs left-right, and the
 * same wall's top face turned a quarter turn for one that runs up-down.
 *
 * Nothing is stretched between tiles and no pass is moved to meet its neighbour:
 * each orientation paints the whole tile — the horizontal wall edge to edge, the
 * vertical one centred on it. Where a run turns, each wall is cut to the half it
 * runs into instead of crossing through the other, which makes the tile an L (or
 * the leg of a T) rather than a plus; the horizontal wall's cut reaches half the
 * vertical wall's width past the middle, so an L closes on the leg's far edge.
 *
 * The palisade L1 keeps its single sprite: it is a row of stakes, not a wall.
 */

/** One bit per side a palisade can link to (a 4-bit tile mask). */
export const WALL_LINK = {
  north: 1,
  east: 2,
  south: 4,
  west: 8,
} as const;

/** Every side linked (a four-way connector). */
export const WALL_LINK_ALL =
  WALL_LINK.north | WALL_LINK.east | WALL_LINK.south | WALL_LINK.west;

/** The sides a wall runs left-right. */
export const WALL_LINK_HORIZONTAL = WALL_LINK.east | WALL_LINK.west;
/** The sides a wall runs up-down. */
export const WALL_LINK_VERTICAL = WALL_LINK.north | WALL_LINK.south;

/**
 * Whether a type autotiles. The palisade and the `wall` are walls: each joins
 * the wall tiles beside it, whatever their tier or type.
 */
export function isWallTileType(typeId: StructureTypeId): boolean {
  return typeId === "palisade" || typeId === "wall";
}

/** What the link mask needs from a placed structure. */
export type WallTile = {
  typeId: StructureTypeId;
  tileX: number;
  tileY: number;
};

/** Key of a wall tile in the {@link wallLinkMasks} map. */
export function wallTileKey(tileX: number, tileY: number): string {
  return `${tileX},${tileY}`;
}

/**
 * Link mask of every wall among `tiles`, keyed by {@link wallTileKey}. Two walls
 * link whenever they share an edge — neither the tier nor the type matters, so a
 * stone `wall` still joins the castle palisade beside it. Anything else (traps,
 * turrets) never links.
 */
export function wallLinkMasks(tiles: readonly WallTile[]): Map<string, number> {
  const walls = new Set<string>();
  for (const tile of tiles) {
    if (isWallTileType(tile.typeId)) {
      walls.add(wallTileKey(tile.tileX, tile.tileY));
    }
  }
  const masks = new Map<string, number>();
  for (const tile of tiles) {
    if (!isWallTileType(tile.typeId)) continue;
    const { tileX, tileY } = tile;
    let mask = 0;
    if (walls.has(wallTileKey(tileX, tileY - 1))) mask |= WALL_LINK.north;
    if (walls.has(wallTileKey(tileX + 1, tileY))) mask |= WALL_LINK.east;
    if (walls.has(wallTileKey(tileX, tileY + 1))) mask |= WALL_LINK.south;
    if (walls.has(wallTileKey(tileX - 1, tileY))) mask |= WALL_LINK.west;
    masks.set(wallTileKey(tileX, tileY), mask);
  }
  return masks;
}

/** Opaque art box of one tile's sprite, in source pixels. */
export type WallCore = { x: number; y: number; w: number; h: number };

/** One orientation of a baked tile: which wall, and what is kept of the tile. */
export type WallVariantPass = {
  /** "horizontal" is the sprite as loaded, "vertical" its top face turned. */
  orientation: "horizontal" | "vertical";
  /**
   * The part of the tile this wall keeps, in tile pixels, or null for all of
   * it: at a turn each wall is cut to the half it runs into so the two meet as
   * an L instead of crossing, and the horizontal wall's cut reaches half the
   * vertical wall's width back over the middle so the corner closes.
   */
  clip: WallCore | null;
};

/**
 * The half of the tile on `side`, the area a turning wall keeps. `inset` reaches
 * that far back over the middle, so a cut can land on the far edge of the wall
 * running the other way instead of halfway through it.
 */
function halfTile(
  side: "north" | "east" | "south" | "west",
  tile: { w: number; h: number },
  inset = 0,
): WallCore {
  const midX = Math.floor(tile.w / 2);
  const midY = Math.floor(tile.h / 2);
  switch (side) {
    case "east": {
      const x = Math.max(0, midX - inset);
      return { x, y: 0, w: tile.w - x, h: tile.h };
    }
    case "west": {
      const w = Math.min(tile.w, midX + inset);
      return { x: 0, y: 0, w, h: tile.h };
    }
    case "south":
      return { x: 0, y: midY, w: tile.w, h: tile.h - midY };
    case "north":
      return { x: 0, y: 0, w: tile.w, h: midY };
  }
}

/** The side of a tile a wall can run out of. */
type Side = "north" | "east" | "south" | "west";

/**
 * One orientation's pass at a turn: the half of the tile a wall that only leaves
 * on one side keeps, so it stops there and the two walls make an L, not a plus.
 * A wall that runs both ways through the tile is not cut at all.
 */
function axisPass(
  orientation: "horizontal" | "vertical",
  sides: number,
  tile: { w: number; h: number },
  turn: boolean,
  reach: number,
): WallVariantPass {
  if (!turn) return { orientation, clip: null };
  const horizontal = orientation === "horizontal";
  const lowSide: Side = horizontal ? "west" : "north";
  const highSide: Side = horizontal ? "east" : "south";
  const lowBit = horizontal ? WALL_LINK.west : WALL_LINK.north;
  const highBit = horizontal ? WALL_LINK.east : WALL_LINK.south;
  if (sides === lowBit) {
    return { orientation, clip: halfTile(lowSide, tile, reach) };
  }
  if (sides === highBit) {
    return { orientation, clip: halfTile(highSide, tile, reach) };
  }
  return { orientation, clip: null };
}

/**
 * What a linked tile is drawn from, in draw order.
 *
 * Both orientations paint the whole tile — the horizontal wall edge to edge, the
 * vertical one centred — so a segment already meets its neighbour and only the
 * cuts at a turn are needed:
 *
 * - a straight run is its one orientation, uncut;
 * - at a turn each wall is cut to the half it runs into, so two walls make an
 *   **L** (not a cross) and three a T. The horizontal wall reaches
 *   `verticalWidth / 2` past the middle, so it closes on the leg's far edge.
 * - a four-way connector keeps both walls whole; that one is a crossroads.
 */
export function wallVariantPasses(
  mask: number,
  tile: { w: number; h: number },
  verticalWidth = 0,
): WallVariantPass[] {
  const horizontal = mask & WALL_LINK_HORIZONTAL;
  const vertical = mask & WALL_LINK_VERTICAL;
  const turn = horizontal !== 0 && vertical !== 0;
  const reach = Math.max(0, Math.round(verticalWidth / 2));
  const passes: WallVariantPass[] = [];
  if (horizontal !== 0) {
    passes.push(axisPass("horizontal", horizontal, tile, turn, reach));
  }
  if (vertical !== 0) {
    passes.push(axisPass("vertical", vertical, tile, turn, 0));
  }
  return passes;
}

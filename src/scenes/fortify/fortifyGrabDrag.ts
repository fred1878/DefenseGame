/**
 * Pointer math of the Fortify editor: which structure a press picks up, where a
 * dragged structure's anchor sits under the pointer, and whether a drop lands on
 * the field. Pure tile and pixel maths, so the scene only wires pointers to it.
 */

/** A tile on the night field. */
export type FieldTile = { tileX: number; tileY: number };

/** Field size in tiles. */
export type FieldSize = Readonly<{ cols: number; rows: number }>;

/** A press that picked up a structure: a drag past the threshold moves it. */
export type StructureGrab = {
  uid: string;
  /** Tile the press landed on (a tap there selects the structure). */
  tileX: number;
  tileY: number;
  /** Pressed tile minus the structure's anchor tile, so a drop lands under the body. */
  offX: number;
  offY: number;
  /** Screen point the press started at (for the drag threshold). */
  x: number;
  y: number;
};

/** A structure as the grab needs it: its id and anchor tile. */
export type GrabbableStructure = {
  uid: string;
  tileX: number;
  tileY: number;
  ruined?: boolean | undefined;
};

/** Pointer travel (screen px) that turns a press into a camera drag instead of a tap. */
export const DRAG_THRESHOLD_PX = 10;

/** One pointer move travelled past the drag threshold. */
export function pastDragThreshold(
  from: Readonly<{ x: number; y: number }>,
  to: Readonly<{ x: number; y: number }>,
): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_THRESHOLD_PX;
}

/**
 * The structure a press picks up for a drag (null: there is none to move). A
 * ruined structure is rubble, not something to drag.
 */
export function structureGrab(
  hit: GrabbableStructure | undefined,
  tile: FieldTile,
  at: Readonly<{ x: number; y: number }>,
): StructureGrab | null {
  if (!hit || hit.ruined === true) return null;
  return {
    uid: hit.uid,
    tileX: tile.tileX,
    tileY: tile.tileY,
    offX: tile.tileX - hit.tileX,
    offY: tile.tileY - hit.tileY,
    x: at.x,
    y: at.y,
  };
}

/** Where a grabbed structure's anchor tile sits under the pointer now. */
export function anchorUnder(grab: StructureGrab, tile: FieldTile): FieldTile {
  return { tileX: tile.tileX - grab.offX, tileY: tile.tileY - grab.offY };
}

/** Whether a tile lies on the field. */
export function onField(tile: FieldTile, field: FieldSize): boolean {
  return (
    tile.tileX >= 0 &&
    tile.tileY >= 0 &&
    tile.tileX < field.cols &&
    tile.tileY < field.rows
  );
}

/**
 * Whether the dragged structure may land on this anchor: not off the field, and
 * not on the tile it already sits on.
 */
export function dropAllowed(
  anchor: FieldTile,
  dragged: FieldTile | undefined,
  field: FieldSize,
): boolean {
  if (!onField(anchor, field)) return false;
  const sameTile =
    dragged !== undefined &&
    dragged.tileX === anchor.tileX &&
    dragged.tileY === anchor.tileY;
  return !sameTile;
}

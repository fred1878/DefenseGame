import { DEFENSE_RENDER_DEPTH } from "../config/renderDepth";

/**
 * Foot-y draw order for the field's standing things.
 *
 * A thing that stands on the field is drawn by the y of its foot: a body below
 * a rock is nearer the camera, so it draws in front of the rock; a body above
 * it draws behind. Obstacles, standing structures, turrets, the hero, the
 * enemies and the risen allies all take a depth from the same band
 * `footSortFar`–`footSortNear`, so they occlude each other in the right order.
 *
 * The rest of the field keeps its fixed layers. The whole band stays over the
 * floor layer and under the projectile layer, because a shot crosses the field
 * too fast to read as standing anywhere.
 *
 * A see-through prop must not hide what stands behind it, so it takes the floor
 * layer instead. Bodies keep the band whatever their alpha: the shadowformed
 * hero is drawn at 0.88 but still stands in front of what he stands in front of.
 */

/**
 * Alpha at or above which a prop is drawn solid, so it sorts by its foot.
 * Palette art is either opaque or drawn at one of the dim values (0.35 for a
 * placeholder ruin, 0.4 for a spent trap, 0.45 for a moved piece), so the cut
 * sits above all of them and below an opaque sprite.
 */
export const OPAQUE_PROP_ALPHA = 0.95;

/**
 * Depth step of the band, a third of a pixel of foot y. Two things tie only when
 * their feet stand on the same line, so the nearer body wins the tie and is not
 * hidden by a prop's older creation order. The depth is written only when this
 * value changes, so a still body costs nothing.
 */
const FOOT_SORT_STEP = 0.001;

/** The slice of a game object the foot of its art is read from. */
export type FootedObject = {
  y?: number | undefined;
  displayHeight?: number | undefined;
  height?: number | undefined;
  originY?: number | undefined;
};

/**
 * The slice a body's depth is written back to. Structural, so a bare stub
 * counts: the lean install has no Phaser typings and the tests use plain
 * objects.
 */
export type DepthObject = FootedObject & {
  depth?: number | undefined;
  setDepth?: ((value: number) => unknown) | undefined;
};

/**
 * World y of the bottom of an object's art, from its origin and display height.
 * Reads a loose `object` because the lean install has no Phaser typings, so a
 * sprite is a bare stub there.
 */
export function spriteFootY(go: object): number {
  const art = go as FootedObject;
  // A Rectangle (the placeholder art) has no display height, only a height.
  const height = art.displayHeight ?? art.height ?? 0;
  const origin = art.originY ?? 0.5;
  return (art.y ?? 0) + (1 - origin) * height;
}

/**
 * Depth of a solid thing standing with its foot at `footY` (world px). A y
 * outside the field clamps to its edge, so a body that walks into the spawn
 * gutter still sorts at the near edge.
 */
export function footDepth(footY: number, halfH: number): number {
  const span = halfH * 2;
  const share =
    span > 0 ? Math.min(1, Math.max(0, (footY + halfH) / span)) : 0.5;
  const { footSortFar: far, footSortNear: near } = DEFENSE_RENDER_DEPTH;
  const raw = far + (near - far) * share;
  const stepped = Math.round(raw / FOOT_SORT_STEP) * FOOT_SORT_STEP;
  return Math.min(near, Math.max(far, stepped));
}

/** Depth of a prop: solid art sorts by its foot, see-through art takes the floor. */
export function propDepth(art: object, halfH: number): number {
  const { alpha } = art as { alpha?: number | undefined };
  if ((alpha ?? 1) < OPAQUE_PROP_ALPHA) {
    return DEFENSE_RENDER_DEPTH.structureFloor;
  }
  return footDepth(spriteFootY(art), halfH);
}

/**
 * Put a body in the band from its own foot. The depth is only written when the
 * value changes, so a still body costs nothing. Returns the depth it holds.
 */
export function syncFootDepth(go: DepthObject, halfH: number): number {
  const depth = footDepth(spriteFootY(go), halfH);
  if (go.depth !== depth) go.setDepth?.(depth);
  return depth;
}

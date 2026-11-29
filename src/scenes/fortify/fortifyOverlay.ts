import type Phaser from "phaser";
import type { PlacementError } from "../../structures/placement";

/**
 * How Fortify paints one field tile:
 * - `outside`: outside the build band (dimmed).
 * - `blocked`: the map forbids building here (rock, hero clearing): hatched
 *   red with the region outlined, armed or not.
 * - `invalid`: open ground, but what is being placed cannot anchor here
 *   (overlap, footprint over a rock, a cap).
 * - `free`: a tap here would build.
 * - `occupied`: a structure stands here (its art shows it).
 */
export type OverlayTile =
  | "outside"
  | "blocked"
  | "invalid"
  | "free"
  | "occupied";

/**
 * Overlay kind per tile (row-major) from the same placement verdicts a tap
 * uses: `terrain` is the empty-layout map, `placing` the armed (or moving)
 * type's map, null when nothing is armed.
 */
export function overlayTiles(
  terrain: readonly (PlacementError | null)[],
  placing: readonly (PlacementError | null)[] | null,
  occupied: (index: number) => boolean,
): OverlayTile[] {
  return terrain.map((t, i) => {
    if (t === "outOfBand" || t === "outOfField") return "outside";
    if (t !== null) return "blocked";
    if (occupied(i)) return "occupied";
    if (placing && placing[i] !== null) return "invalid";
    return "free";
  });
}

/** Diagonal hatch (top-right to bottom-left strokes) clipped to one square tile. */
export function hatchTile(
  g: Phaser.GameObjects.Graphics,
  left: number,
  top: number,
  size: number,
  spacing: number,
): void {
  for (let o = spacing; o < 2 * size; o += spacing) {
    const a = Math.min(o, size);
    const b = o - a;
    g.lineBetween(left + a, top + b, left + b, top + a);
  }
}

/**
 * Edges between a `blocked` tile and any tile that is not, as world-space
 * segments, so each forbidden region (a rock's halo, the hero's spot) gets one
 * clear outline instead of a grid of boxes.
 */
export function blockedRegionEdges(
  tiles: readonly OverlayTile[],
  cols: number,
): Array<{ tileX: number; tileY: number; side: "n" | "s" | "w" | "e" }> {
  const rows = Math.ceil(tiles.length / cols);
  const blocked = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < cols &&
    y < rows &&
    tiles[y * cols + x] === "blocked";
  const out: Array<{
    tileX: number;
    tileY: number;
    side: "n" | "s" | "w" | "e";
  }> = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!blocked(x, y)) continue;
      if (!blocked(x, y - 1)) out.push({ tileX: x, tileY: y, side: "n" });
      if (!blocked(x, y + 1)) out.push({ tileX: x, tileY: y, side: "s" });
      if (!blocked(x - 1, y)) out.push({ tileX: x, tileY: y, side: "w" });
      if (!blocked(x + 1, y)) out.push({ tileX: x, tileY: y, side: "e" });
    }
  }
  return out;
}

/** Fill (and hatch) one tile for its overlay kind. Occupied tiles stay clear. */
export function paintOverlayTile(
  g: Phaser.GameObjects.Graphics,
  kind: OverlayTile,
  left: number,
  top: number,
  step: number,
  colors: { free: number; blocked: number; armed: boolean },
): void {
  switch (kind) {
    case "outside":
      g.fillStyle(0x000000, 0.5);
      g.fillRect(left, top, step, step);
      return;
    case "blocked":
      g.fillStyle(colors.blocked, 0.3);
      g.fillRect(left, top, step, step);
      g.lineStyle(2, colors.blocked, 0.55);
      hatchTile(g, left, top, step, step / 4);
      return;
    case "invalid":
      g.fillStyle(colors.blocked, 0.2);
      g.fillRect(left, top, step, step);
      return;
    case "free":
      g.fillStyle(colors.free, colors.armed ? 0.16 : 0.1);
      g.fillRect(left, top, step, step);
      return;
    case "occupied":
      return;
  }
}

/** Dark shadow plus a bright edge around every `blocked` region. */
export function strokeBlockedRegions(
  g: Phaser.GameObjects.Graphics,
  tiles: readonly OverlayTile[],
  cols: number,
  color: number,
  corner: (tileX: number, tileY: number) => { left: number; top: number },
  step: number,
): void {
  const edges = blockedRegionEdges(tiles, cols);
  for (const [width, c, alpha] of [
    [4, 0x000000, 0.45],
    [2, color, 0.95],
  ] as const) {
    g.lineStyle(width, c, alpha);
    for (const e of edges) {
      const { left, top } = corner(e.tileX, e.tileY);
      const right = left + step;
      const bottom = top + step;
      if (e.side === "n") g.lineBetween(left, top, right, top);
      else if (e.side === "s") g.lineBetween(left, bottom, right, bottom);
      else if (e.side === "w") g.lineBetween(left, top, left, bottom);
      else g.lineBetween(right, top, right, bottom);
    }
  }
}

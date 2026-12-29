import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import {
  ADVENTURE_MAP_RECT as MAP,
  type AdventureMapLayout,
} from "./adventureLayout";

export const ADVENTURE_TILE_SIZE = 32;
export const ADVENTURE_GRID_COLS = Math.ceil(MAP.w / ADVENTURE_TILE_SIZE); // 16 (512 px)
export const ADVENTURE_GRID_ROWS = Math.ceil(MAP.h / ADVENTURE_TILE_SIZE); // 21 (672 px)

type Pt = { x: number; y: number };
type Seg = [Pt, Pt];

const TRAIL_RADIUS = 1.25;
const NODE_RADIUS = 1.45;

function distToSegment(px: number, py: number, a: Pt, b: Pt): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  const t =
    lenSq > 1e-6
      ? Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / lenSq))
      : 0;
  return Math.hypot(px - (a.x + t * vx), py - (a.y + t * vy));
}

function toTilePoint(p: Pt, originX: number, originY: number): Pt {
  return {
    x: (p.x - originX) / ADVENTURE_TILE_SIZE,
    y: (p.y - originY) / ADVENTURE_TILE_SIZE,
  };
}

function isUpperVertex(
  col: number,
  row: number,
  segments: readonly Seg[],
  nodes: readonly Pt[],
): number {
  for (const [a, b] of segments) {
    if (distToSegment(col, row, a, b) <= TRAIL_RADIUS) return 1;
  }
  for (const node of nodes) {
    if (Math.hypot(col - node.x, row - node.y) <= NODE_RADIUS) return 1;
  }
  return 0;
}

/**
 * Compute a `rows × cols` matrix of 4-bit Wang tile indices (`0..15`) for one
 * adventure map. Corner bits are `(NW<<3) | (NE<<2) | (SW<<1) | SE`, where `0`
 * is lower (base ground) and `1` is upper (trail/path following the map layout).
 */
export function buildAdventureWangGrid(
  map: AdventureMapDef,
  layout: AdventureMapLayout,
  cols = ADVENTURE_GRID_COLS,
  rows = ADVENTURE_GRID_ROWS,
): number[][] {
  const originX = MAP.x + (MAP.w - cols * ADVENTURE_TILE_SIZE) / 2;
  const originY = MAP.y + (MAP.h - rows * ADVENTURE_TILE_SIZE) / 2;
  const start = toTilePoint(layout.playerStart, originX, originY);
  const center = toTilePoint(
    { x: MAP.x + MAP.w / 2, y: MAP.y + MAP.h / 2 },
    originX,
    originY,
  );
  const zonePts =
    map.spawnZones.length > 0
      ? map.spawnZones.map((z) =>
          toTilePoint(layout.zonePosition(z), originX, originY),
        )
      : [
          toTilePoint(
            { x: MAP.x + MAP.w - 80, y: MAP.y + 110 },
            originX,
            originY,
          ),
        ];
  const segments: Seg[] = [
    [start, center],
    ...zonePts.map((zp): Seg => [center, zp]),
  ];
  const nodes: Pt[] = [start, ...zonePts];

  const verts = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) =>
      isUpperVertex(c, r, segments, nodes),
    ),
  );

  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const top = verts[r]!;
      const bot = verts[r + 1]!;
      return (top[c]! << 3) | (top[c + 1]! << 2) | (bot[c]! << 1) | bot[c + 1]!;
    }),
  );
}

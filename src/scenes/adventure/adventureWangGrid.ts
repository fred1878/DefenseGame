import type {
  AdventureBuildingBlockDef,
  AdventureMapDef,
} from "../../core/data/normalizeAdventureMaps";
import type { AdventureMapLayout } from "./adventureLayout";
import { ADVENTURE_TILE_SIZE, adventureGroundOrigin } from "./adventureWorld";

export { ADVENTURE_TILE_SIZE };

type Pt = { x: number; y: number };
type Seg = [Pt, Pt];

const TRAIL_RADIUS = 1.15;
const NODE_RADIUS = 1.35;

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
  trailRadius: number,
  nodeRadius: number,
): number {
  for (const [a, b] of segments) {
    if (distToSegment(col, row, a, b) <= trailRadius) return 1;
  }
  for (const node of nodes) {
    if (Math.hypot(col - node.x, row - node.y) <= nodeRadius) return 1;
  }
  return 0;
}

function catmullRom(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Smooth a polyline with a Catmull-Rom spline sampled into short segments. */
export function smoothPolyline(points: readonly Pt[], samples = 8): Pt[] {
  if (points.length < 2) return [...points];
  if (points.length === 2) return [points[0]!, points[1]!];
  const out: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const steps = i === points.length - 2 ? samples : samples;
    for (let s = 0; s < steps; s++) {
      out.push(catmullRom(p0, p1, p2, p3, s / samples));
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

function segmentsOf(points: readonly Pt[]): Seg[] {
  const segs: Seg[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    segs.push([points[i]!, points[i + 1]!]);
  }
  return segs;
}

function worldPoint(
  layout: AdventureMapLayout,
  p: { x: number; y: number },
): Pt {
  return {
    x: layout.world.x + p.x * layout.world.w,
    y: layout.world.y + p.y * layout.world.h,
  };
}

function defaultTrail(
  map: AdventureMapDef,
  layout: AdventureMapLayout,
): Pt[][] {
  const start = layout.playerStart;
  const zones =
    map.spawnZones.length > 0
      ? map.spawnZones.map((z) => layout.zonePosition(z))
      : [{ x: layout.world.x + layout.world.w - 80, y: layout.world.y + 110 }];
  const lines: Pt[][] = [];
  for (const zone of zones) {
    const mx = (start.x + zone.x) / 2;
    const my = (start.y + zone.y) / 2;
    const dx = zone.x - start.x;
    const dy = zone.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const bend = Math.min(70, len * 0.16);
    const side = start.x < layout.world.x + layout.world.w / 2 ? 1 : -1;
    lines.push([
      start,
      { x: mx + (-dy / len) * bend * side, y: my + (dx / len) * bend * side },
      zone,
    ]);
  }
  return lines;
}

export type TrailGeometry = {
  /** Polyline segments in pixel coordinates relative to ground origin. */
  segments: readonly Seg[];
  /** Node circles (start, ends, spawn zones) in pixel coordinates. */
  nodes: readonly Pt[];
  /** Trail half-width in pixels. */
  trailRadiusPx: number;
  /** Node circle radius in pixels. */
  nodeRadiusPx: number;
};

/**
 * Smooth Catmull-Rom trail segments and node circles in pixel coordinates
 * relative to the baked ground texture's top-left origin.
 */
export function buildAdventureTrailGeometry(
  map: AdventureMapDef,
  layout: AdventureMapLayout,
): TrailGeometry {
  const origin = adventureGroundOrigin(map, layout.world);
  const toLocal = (p: Pt): Pt => ({ x: p.x - origin.x, y: p.y - origin.y });
  const rawLines =
    map.trails && map.trails.length > 0
      ? map.trails.map((line) => line.map((p) => worldPoint(layout, p)))
      : defaultTrail(map, layout);
  const segments: Seg[] = [];
  const nodes: Pt[] = [toLocal(layout.playerStart)];
  for (const line of rawLines) {
    const smooth = smoothPolyline(line, 12).map(toLocal);
    segments.push(...segmentsOf(smooth));
    nodes.push(smooth[0]!);
    nodes.push(smooth[smooth.length - 1]!);
  }
  for (const zone of map.spawnZones) {
    nodes.push(toLocal(layout.zonePosition(zone)));
  }
  const widthMul = map.trailWidth ?? 1;
  return {
    segments,
    nodes,
    trailRadiusPx: TRAIL_RADIUS * widthMul * ADVENTURE_TILE_SIZE * 0.92,
    nodeRadiusPx: NODE_RADIUS * widthMul * ADVENTURE_TILE_SIZE * 0.92,
  };
}

/**
 * `(rows + 1) × (cols + 1)` grid of Wang corner values (`0` base ground, `1`
 * trail) for one adventure map. Tiles take their index from the four corners
 * around them; the smooth ground bake interpolates between corners instead.
 */
export function buildAdventureWangVertices(
  map: AdventureMapDef,
  layout: AdventureMapLayout,
  cols = layout.world.cols,
  rows = layout.world.rows,
): number[][] {
  const origin = adventureGroundOrigin(map, layout.world);
  const rawLines =
    map.trails && map.trails.length > 0
      ? map.trails.map((line) => line.map((p) => worldPoint(layout, p)))
      : defaultTrail(map, layout);
  const segments: Seg[] = [];
  const nodes: Pt[] = [toTilePoint(layout.playerStart, origin.x, origin.y)];
  for (const line of rawLines) {
    const smooth = smoothPolyline(line).map((p) =>
      toTilePoint(p, origin.x, origin.y),
    );
    segments.push(...segmentsOf(smooth));
    nodes.push(smooth[0]!);
    nodes.push(smooth[smooth.length - 1]!);
  }
  for (const zone of map.spawnZones) {
    nodes.push(toTilePoint(layout.zonePosition(zone), origin.x, origin.y));
  }

  const widthMul = map.trailWidth ?? 1;
  const trailRadius = TRAIL_RADIUS * widthMul;
  const nodeRadius = NODE_RADIUS * widthMul;
  const verts = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) =>
      isUpperVertex(c, r, segments, nodes, trailRadius, nodeRadius),
    ),
  );

  return verts;
}

/**
 * Compute a `rows × cols` matrix of 4-bit Wang tile indices (`0..15`) for one
 * adventure map. Corner bits are `(NW<<3) | (NE<<2) | (SW<<1) | SE`, where `0`
 * is lower (base ground) and `1` is upper (trail/path following the map layout).
 */
/**
 * Compute a `rows × cols` Wang tile grid where `blocks` paint as upper terrain
 * (continuous building rooftops/walls) and open space paints as lower terrain
 * (cobbled streets). Vertices clamp at map borders so perimeter blocks extend
 * cleanly to the map edge.
 */
export function buildBuildingBlockGrid(
  blocks: readonly AdventureBuildingBlockDef[],
  cols: number,
  rows: number,
): number[][] {
  const solid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false),
  );
  for (const b of blocks) {
    const r0 = Math.max(0, b.row);
    const r1 = Math.min(rows, b.row + b.rows);
    const c0 = Math.max(0, b.col);
    const c1 = Math.min(cols, b.col + b.cols);
    for (let r = r0; r < r1; r++) {
      const rowArr = solid[r]!;
      for (let c = c0; c < c1; c++) rowArr[c] = true;
    }
  }
  const cellAt = (c: number, r: number): boolean => {
    const cc = Math.min(cols - 1, Math.max(0, c));
    const rr = Math.min(rows - 1, Math.max(0, r));
    return solid[rr]![cc]!;
  };
  const verts = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) =>
      cellAt(c - 1, r - 1) &&
      cellAt(c, r - 1) &&
      cellAt(c - 1, r) &&
      cellAt(c, r)
        ? 1
        : 0,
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

export function buildAdventureWangGrid(
  map: AdventureMapDef,
  layout: AdventureMapLayout,
  cols = layout.world.cols,
  rows = layout.world.rows,
): number[][] {
  const verts = buildAdventureWangVertices(map, layout, cols, rows);
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const top = verts[r]!;
      const bot = verts[r + 1]!;
      return (top[c]! << 3) | (top[c + 1]! << 2) | (bot[c]! << 1) | bot[c + 1]!;
    }),
  );
}

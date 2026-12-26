import type Phaser from "phaser";
import {
  defenseHalfHeight,
  defenseHalfWidth,
  type DefenseObstacleRect,
} from "../config";

export type NavPeerAgent = {
  x: number;
  y: number;
  /** World px — peer body radius + path margin; falls back to the replanning agent clearance. */
  clearancePx?: number | undefined;
};

/** Axis-aligned world rectangle a nav grid can cover. */
export type NavGridBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type NavGrid = {
  cellSize: number;
  cols: number;
  rows: number;
  minX: number;
  minY: number;
  /** Inflated obstacle + peer-agent cells for A* (includes path-clearance band). */
  blocked: Uint8Array;
  /** Obstacle collider footprint only — no nav clearance band (LOS, combat aggro). */
  solidBlocked: Uint8Array;
  /** Inflate static obstacles + peer-agent exclusion radius (world px). */
  clearancePx: number;
  /**
   * Only present when the grid was built with structures: inflated *rock*
   * cells without the structure cells. `blocked` still includes structures, so
   * callers that pass no breach profile see a structure as a wall.
   */
  staticBlocked?: Uint8Array;
  /**
   * Structure covering each inflated cell as index + 1 into the `structures`
   * list the grid was built from (0 = none). Nearest structure wins an overlap.
   */
  breakId?: Uint16Array;
  /** Breach cost source for the scene (set after the build; see `NavBreach`). */
  breach?: NavBreach;
};

/** A solid structure footprint (world px, centre + size) the nav grid can breach. */
export type NavStructureRect = { x: number; y: number; w: number; h: number };

/**
 * Per-profile extra step cost, indexed by `breakId` (index 0 unused). An
 * enemy path may cross structure cells at `1 + extraCost[breakId]` per step
 * instead of treating them as walls.
 */
export type BreachProfile = {
  extraCost: Float32Array;
};

/**
 * A profile plus the structure this enemy is already committed to: its extra
 * cost is multiplied by `committedFactor` (< 1) so the enemy only switches
 * target when an alternative is clearly cheaper (hysteresis / sunk cost).
 */
export type BreachPathOptions = BreachProfile & {
  committedId?: number | undefined;
  committedFactor?: number | undefined;
};

/** What the scene supplies so `replanEnemyPath` can build a per-enemy breach profile. */
export type NavBreach = {
  /** `uid` per `breakId - 1`; null once that structure fell. */
  uids: readonly (string | null)[];
  /** Profile for an enemy def id; undefined = no breaching (walls stay walls). */
  profileFor: (defId: string) => BreachProfile | undefined;
  /** Cost multiplier on the structure an enemy is already committed to (< 1 = sticky). */
  hysteresis: number;
  /** Same, while the enemy is mid-swing on it. */
  committedDiscount: number;
};

/**
 * How far `nearestWalkable` spirals before giving up and keeping the requested
 * cell (12 cells ≈ 192 px at the default world scale). A crowd-blocked goal
 * cell is normally a few cells from open ground; without a cap, a goal inside
 * the enemy pack explored thousands of cells per call (O(r²·peers)).
 */
const MAX_NEAREST_WALKABLE_RADIUS = 12;

/**
 * Reusable per-grid A* buffers: score arrays, open-heap state and the
 * peer-exclusion stamp. Allocated once per grid and reset per path (only the
 * touched cells are cleared), so a replan allocates nothing.
 */
export type NavScratch = {
  total: number;
  gScore: Float32Array;
  fScore: Float32Array;
  cameFrom: Int32Array;
  /** Heap slot per cell; -1 = not in the open heap (membership test). */
  heapPos: Int32Array;
  /** Insertion order — tie-break for equal f so the pop order is stable. */
  openOrder: Int32Array;
  heap: Int32Array;
  heapLength: number;
  pushSeq: number;
  /** Cells written this path call, so resetting stays O(touched). */
  touched: Int32Array;
  touchedCount: number;
  /** Per-cell call stamp for `touched` membership. */
  nodeStamp: Uint32Array;
  /** Per-cell peer-exclusion stamp; `stamp` marks this path call. */
  peerBlocked: Uint32Array;
  stamp: number;
};

const navScratchByGrid = new WeakMap<NavGrid, NavScratch>();

/** Scratch buffers for `grid` (allocated on first use, then reused). */
export function navScratch(grid: NavGrid): NavScratch {
  const total = grid.cols * grid.rows;
  const existing = navScratchByGrid.get(grid);
  if (existing && existing.total === total) return existing;
  const s: NavScratch = {
    total,
    gScore: new Float32Array(total).fill(Number.POSITIVE_INFINITY),
    fScore: new Float32Array(total).fill(Number.POSITIVE_INFINITY),
    cameFrom: new Int32Array(total).fill(-1),
    heapPos: new Int32Array(total).fill(-1),
    openOrder: new Int32Array(total),
    heap: new Int32Array(total),
    heapLength: 0,
    pushSeq: 0,
    touched: new Int32Array(total),
    touchedCount: 0,
    nodeStamp: new Uint32Array(total),
    peerBlocked: new Uint32Array(total),
    stamp: 0,
  };
  navScratchByGrid.set(grid, s);
  return s;
}

/** Clear the cells written by the previous path and start a new call stamp. */
export function resetNavScratch(s: NavScratch): void {
  for (let i = 0; i < s.touchedCount; i++) {
    const idx = s.touched[i]!;
    s.gScore[idx] = Number.POSITIVE_INFINITY;
    s.fScore[idx] = Number.POSITIVE_INFINITY;
    s.cameFrom[idx] = -1;
    s.heapPos[idx] = -1;
    s.openOrder[idx] = 0;
  }
  s.touchedCount = 0;
  s.heapLength = 0;
  s.pushSeq = 0;
  // `>>> 0` keeps the counter in the Uint32 domain the masks are stored in;
  // without it the plain number would drift past 2^32 and stop matching them.
  s.stamp = (s.stamp + 1) >>> 0;
  if (s.stamp === 0) {
    // Stamp wrapped: no in-flight call, so start clean.
    s.stamp = 1;
    s.peerBlocked.fill(0);
    s.nodeStamp.fill(0);
  }
}

/**
 * Mark every cell whose center lies inside a peer agent's exclusion radius for
 * this path call. Same test as `cellBlocked`'s peer loop, but each cell is
 * written once instead of scanning all peers per neighbour check.
 */
export function markPeerBlockedCells(
  grid: NavGrid,
  peerAgents: readonly NavPeerAgent[] | undefined,
  fallbackClearancePx: number,
  s: NavScratch,
): void {
  if (!peerAgents || peerAgents.length === 0 || fallbackClearancePx <= 0) {
    return;
  }
  const { minX, minY, cellSize, cols, rows } = grid;
  const stamp = s.stamp;
  for (const p of peerAgents) {
    const r = p.clearancePx ?? fallbackClearancePx;
    if (r <= 0) continue;
    const r2 = r * r;
    const c0 = Math.max(0, Math.floor((p.x - r - minX) / cellSize));
    const c1 = Math.min(cols - 1, Math.floor((p.x + r - minX) / cellSize));
    const r0 = Math.max(0, Math.floor((p.y - r - minY) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((p.y + r - minY) / cellSize));
    for (let row = r0; row <= r1; row++) {
      const dy = minY + (row + 0.5) * cellSize - p.y;
      const dy2 = dy * dy;
      if (dy2 >= r2) continue;
      for (let col = c0; col <= c1; col++) {
        const dx = minX + (col + 0.5) * cellSize - p.x;
        if (dx * dx + dy2 < r2) s.peerBlocked[row * cols + col] = stamp;
      }
    }
  }
}

/**
 * `cellBlocked` against a static mask (default `grid.blocked`; breach paths
 * pass `staticBlocked`) plus this call's peer mask.
 */
export function cellBlockedByMask(
  grid: NavGrid,
  col: number,
  row: number,
  s: NavScratch,
  mask: Uint8Array = grid.blocked,
): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return true;
  const idx = row * grid.cols + col;
  return mask[idx] === 1 || s.peerBlocked[idx] === s.stamp;
}

/** Nearest point of a centre+size rect to (x, y) (the point itself when inside). */
export function nearestPointOnRect(
  rect: NavStructureRect,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: Math.max(rect.x - rect.w / 2, Math.min(x, rect.x + rect.w / 2)),
    y: Math.max(rect.y - rect.h / 2, Math.min(y, rect.y + rect.h / 2)),
  };
}

/** Distance from a point to a centre+size rect (0 inside it). */
export function pointRectDistance(
  x: number,
  y: number,
  rect: NavStructureRect,
): number {
  const dx = Math.max(Math.abs(x - rect.x) - rect.w / 2, 0);
  const dy = Math.max(Math.abs(y - rect.y) - rect.h / 2, 0);
  return Math.hypot(dx, dy);
}

function cellIndex(grid: NavGrid, col: number, row: number): number {
  return row * grid.cols + col;
}

function inflateObstaclesInto(
  target: Uint8Array,
  obstacles: readonly NavStructureRect[],
  clearancePx: number,
  cols: number,
  rows: number,
  minX: number,
  minY: number,
  cellSize: number,
): void {
  for (const obs of obstacles) {
    const left = obs.x - obs.w / 2 - clearancePx;
    const right = obs.x + obs.w / 2 + clearancePx;
    const top = obs.y - obs.h / 2 - clearancePx;
    const bottom = obs.y + obs.h / 2 + clearancePx;
    const c0 = Math.max(0, Math.floor((left - minX) / cellSize));
    const c1 = Math.min(cols - 1, Math.floor((right - minX) / cellSize));
    const r0 = Math.max(0, Math.floor((top - minY) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((bottom - minY) / cellSize));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        target[r * cols + c] = 1;
      }
    }
  }
}

/** Mark `breakId` on cells the inflated structure covers; the nearest structure wins. */
function stampBreakIds(
  breakId: Uint16Array,
  breakDist: Float32Array,
  id: number,
  rect: NavStructureRect,
  clearancePx: number,
  cols: number,
  rows: number,
  minX: number,
  minY: number,
  cellSize: number,
): void {
  const left = rect.x - rect.w / 2;
  const right = rect.x + rect.w / 2;
  const top = rect.y - rect.h / 2;
  const bottom = rect.y + rect.h / 2;
  const c0 = Math.max(0, Math.floor((left - clearancePx - minX) / cellSize));
  const c1 = Math.min(
    cols - 1,
    Math.floor((right + clearancePx - minX) / cellSize),
  );
  const r0 = Math.max(0, Math.floor((top - clearancePx - minY) / cellSize));
  const r1 = Math.min(
    rows - 1,
    Math.floor((bottom + clearancePx - minY) / cellSize),
  );
  for (let r = r0; r <= r1; r++) {
    const cy = minY + (r + 0.5) * cellSize;
    for (let c = c0; c <= c1; c++) {
      const cx = minX + (c + 0.5) * cellSize;
      const d = pointRectDistance(cx, cy, rect);
      const idx = r * cols + c;
      if (breakId[idx] === 0 || d < breakDist[idx]!) {
        breakId[idx] = id;
        breakDist[idx] = d;
      }
    }
  }
}

/**
 * Build the nav grid. `structures` (optional) are solid, destructible
 * footprints: they block like rocks (`blocked`, `solidBlocked`) but are also
 * remembered per cell (`breakId`) so a breach-aware path can cross them. A
 * `null` entry keeps the index of a structure that already fell.
 */
export function buildNavGrid(
  obstacles: readonly DefenseObstacleRect[],
  cellSize = 40,
  clearancePx = 0,
  registry?: Phaser.Data.DataManager,
  structures?: readonly (NavStructureRect | null)[],
  bounds?: NavGridBounds,
): NavGrid {
  const halfW = bounds ? 0 : defenseHalfWidth(registry);
  const halfH = bounds ? 0 : defenseHalfHeight(registry);
  const minX = bounds ? bounds.minX : -halfW;
  const minY = bounds ? bounds.minY : -halfH;
  const width = bounds ? bounds.maxX - bounds.minX : halfW * 2;
  const height = bounds ? bounds.maxY - bounds.minY : halfH * 2;
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const solidBlocked = new Uint8Array(cols * rows);
  const blocked = new Uint8Array(cols * rows);

  inflateObstaclesInto(
    solidBlocked,
    obstacles,
    0,
    cols,
    rows,
    minX,
    minY,
    cellSize,
  );
  inflateObstaclesInto(
    blocked,
    obstacles,
    clearancePx,
    cols,
    rows,
    minX,
    minY,
    cellSize,
  );

  const grid: NavGrid = {
    cellSize,
    cols,
    rows,
    minX,
    minY,
    blocked,
    solidBlocked,
    clearancePx,
  };
  if (!structures) return grid;

  grid.staticBlocked = blocked.slice();
  const breakId = new Uint16Array(cols * rows);
  const breakDist = new Float32Array(cols * rows);
  structures.forEach((rect, i) => {
    if (!rect) return;
    inflateObstaclesInto(
      blocked,
      [rect],
      clearancePx,
      cols,
      rows,
      minX,
      minY,
      cellSize,
    );
    inflateObstaclesInto(
      solidBlocked,
      [rect],
      0,
      cols,
      rows,
      minX,
      minY,
      cellSize,
    );
    stampBreakIds(
      breakId,
      breakDist,
      i + 1,
      rect,
      clearancePx,
      cols,
      rows,
      minX,
      minY,
      cellSize,
    );
  });
  grid.breakId = breakId;
  return grid;
}

export function worldToCell(
  grid: NavGrid,
  x: number,
  y: number,
): { col: number; row: number } | null {
  const col = Math.floor((x - grid.minX) / grid.cellSize);
  const row = Math.floor((y - grid.minY) / grid.cellSize);
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return null;
  return { col, row };
}

export function cellToWorldCenter(
  grid: NavGrid,
  col: number,
  row: number,
): { x: number; y: number } {
  return {
    x: grid.minX + (col + 0.5) * grid.cellSize,
    y: grid.minY + (row + 0.5) * grid.cellSize,
  };
}

export function cellSolidBlocked(
  grid: NavGrid,
  col: number,
  row: number,
): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return true;
  const solid = grid.solidBlocked ?? grid.blocked;
  return solid[cellIndex(grid, col, row)] === 1;
}

export function cellBlocked(
  grid: NavGrid,
  col: number,
  row: number,
  peerAgents?: readonly NavPeerAgent[],
  agentClearancePx?: number,
): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return true;
  if (grid.blocked[cellIndex(grid, col, row)] === 1) return true;
  const fallbackR = agentClearancePx ?? grid.clearancePx;
  if (peerAgents && peerAgents.length > 0 && fallbackR > 0) {
    const { x, y } = cellToWorldCenter(grid, col, row);
    for (const p of peerAgents) {
      const peerR = p.clearancePx ?? fallbackR;
      if (peerR <= 0) continue;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 < peerR * peerR) return true;
    }
  }
  return false;
}

/** World bounds covered by a grid's cells (cell edges, not cell centres). */
export function navGridBounds(grid: NavGrid): NavGridBounds {
  return {
    minX: grid.minX,
    minY: grid.minY,
    maxX: grid.minX + grid.cols * grid.cellSize,
    maxY: grid.minY + grid.rows * grid.cellSize,
  };
}

/**
 * Nearest cell (same ring order as `nearestWalkable`) that `isBlocked` accepts,
 * capped at `MAX_NEAREST_WALKABLE_RADIUS` rings so a crowded goal cell cannot
 * spiral over the map.
 */
export function nearestWalkableWhere(
  grid: NavGrid,
  col: number,
  row: number,
  isBlocked: (col: number, row: number) => boolean,
): { col: number; row: number } {
  if (!isBlocked(col, row)) {
    return { col, row };
  }
  const limit = Math.min(
    MAX_NEAREST_WALKABLE_RADIUS,
    Math.max(grid.cols, grid.rows),
  );
  for (let radius = 1; radius <= limit; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.abs(dc) !== radius && Math.abs(dr) !== radius) continue;
        const c = col + dc;
        const r = row + dr;
        if (!isBlocked(c, r)) {
          return { col: c, row: r };
        }
      }
    }
  }
  return { col, row };
}

export function nearestWalkable(
  grid: NavGrid,
  col: number,
  row: number,
  peerAgents?: readonly NavPeerAgent[],
  agentClearancePx?: number,
): { col: number; row: number } {
  return nearestWalkableWhere(grid, col, row, (c, r) =>
    cellBlocked(grid, c, r, peerAgents, agentClearancePx),
  );
}

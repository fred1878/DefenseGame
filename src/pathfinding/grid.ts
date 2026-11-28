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

/** `cellBlocked` against the static grid plus this call's peer mask. */
export function cellBlockedByMask(
  grid: NavGrid,
  col: number,
  row: number,
  s: NavScratch,
): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return true;
  const idx = row * grid.cols + col;
  return grid.blocked[idx] === 1 || s.peerBlocked[idx] === s.stamp;
}

function cellIndex(grid: NavGrid, col: number, row: number): number {
  return row * grid.cols + col;
}

function inflateObstaclesInto(
  target: Uint8Array,
  obstacles: readonly DefenseObstacleRect[],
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

export function buildNavGrid(
  obstacles: readonly DefenseObstacleRect[],
  cellSize = 40,
  clearancePx = 0,
  registry?: Phaser.Data.DataManager,
): NavGrid {
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const minX = -halfW;
  const minY = -halfH;
  const cols = Math.ceil((halfW * 2) / cellSize);
  const rows = Math.ceil((halfH * 2) / cellSize);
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

  return {
    cellSize,
    cols,
    rows,
    minX,
    minY,
    blocked,
    solidBlocked,
    clearancePx,
  };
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

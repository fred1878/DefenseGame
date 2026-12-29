import { cellSolidBlocked, worldToCell, type NavGrid } from "./grid";

/**
 * First solid cell a grid ray enters: its sampled point, grid cell and the
 * near-side point where the ray crosses into that cell.
 */
export type SolidHit = {
  x: number;
  y: number;
  col: number;
  row: number;
  /** Near-side point where the ray enters the solid cell. */
  entryX: number;
  entryY: number;
};

/**
 * Near-side point where the segment (x0,y0)-(x1,y1) enters cell `col,row`.
 * The caller only passes a cell the segment is known to cross, so there is no
 * miss case; `Number.EPSILON` avoids a division by zero on axis-aligned rays.
 */
function cellEntryPoint(
  grid: NavGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: number,
  row: number,
): { x: number; y: number } {
  const left = grid.minX + col * grid.cellSize;
  const right = left + grid.cellSize;
  const top = grid.minY + row * grid.cellSize;
  const bottom = top + grid.cellSize;
  const vx = x1 - x0;
  const vy = y1 - y0;
  const dx = vx || Number.EPSILON;
  const dy = vy || Number.EPSILON;
  const tx = Math.min((left - x0) / dx, (right - x0) / dx);
  const ty = Math.min((top - y0) / dy, (bottom - y0) / dy);
  const t = Math.max(0, tx, ty);
  return { x: x0 + vx * t, y: y0 + vy * t };
}

/**
 * First solid cell crossed on the segment from (x0,y0) to (x1,y1), or null.
 * Out-of-bounds samples count as solid, with cell `col`/`row` = -1.
 */
export function firstSolidHit(
  grid: NavGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): SolidHit | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;
  const steps = Math.ceil(dist / (grid.cellSize * 0.5));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    const cell = worldToCell(grid, x, y);
    if (!cell) return { x, y, col: -1, row: -1, entryX: x, entryY: y };
    if (cellSolidBlocked(grid, cell.col, cell.row)) {
      const entry = cellEntryPoint(grid, x0, y0, x1, y1, cell.col, cell.row);
      return {
        x,
        y,
        col: cell.col,
        row: cell.row,
        entryX: entry.x,
        entryY: entry.y,
      };
    }
  }
  return null;
}

/** Grid ray — blocked if any crossed cell is an obstacle. */
export function hasLineOfSight(
  grid: NavGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  return firstSolidHit(grid, x0, y0, x1, y1) === null;
}

import { describe, expect, it } from "vitest";
import { useDefenseMap } from "../test/defenseMapFixture";
import { findPath } from "./astar";
import {
  buildNavGrid,
  cellSolidBlocked,
  cellToWorldCenter,
  markPeerBlockedCells,
  navScratch,
  resetNavScratch,
  type NavGrid,
} from "./grid";

useDefenseMap();

function plainGrid(cols: number, rows: number): NavGrid {
  const blocked = new Uint8Array(cols * rows);
  return {
    cellSize: 10,
    cols,
    rows,
    minX: 0,
    minY: 0,
    blocked,
    solidBlocked: blocked,
    clearancePx: 0,
  };
}

describe("grid branch closure", () => {
  it("falls back to the blocked mask when solidBlocked is absent", () => {
    const blocked = new Uint8Array([0, 1, 0, 0]);
    const grid = {
      cellSize: 10,
      cols: 2,
      rows: 2,
      minX: 0,
      minY: 0,
      blocked,
      clearancePx: 0,
    } as unknown as NavGrid;

    expect(cellSolidBlocked(grid, 0, 0)).toBe(false);
    expect(cellSolidBlocked(grid, 1, 0)).toBe(true);
  });

  it("uses the fallback clearance for a peer without its own radius", () => {
    const grid = plainGrid(5, 5);
    const s = navScratch(grid);
    resetNavScratch(s);

    markPeerBlockedCells(grid, [{ x: 25, y: 25 }], 20, s);

    expect(s.peerBlocked.some((value) => value === s.stamp)).toBe(true);
  });
});

describe("A* branch closure", () => {
  it("uses default breach costs and committed factor", () => {
    const rect = { x: 0, y: 0, w: 48, h: 48 };
    const grid = buildNavGrid([], 16, 0, undefined, [rect]);
    const row = Math.floor(grid.rows / 2);
    const col = Math.floor(grid.cols / 2);
    const start = cellToWorldCenter(grid, col - 4, row);
    const goal = cellToWorldCenter(grid, col + 4, row);

    const result = findPath(
      grid,
      start.x,
      start.y,
      goal.x,
      goal.y,
      undefined,
      undefined,
      {
        extraCost: new Float32Array(1),
        committedId: 1,
      },
    );

    expect(result.reachedGoal).toBe(true);
    expect(result.firstBreakId).toBe(1);
  });

  it("skips first-break marking when the grid has no break ids", () => {
    const rect = { x: 0, y: 0, w: 48, h: 48 };
    const grid = buildNavGrid([], 16, 0, undefined, [rect]);
    delete grid.breakId;
    const row = Math.floor(grid.rows / 2);
    const col = Math.floor(grid.cols / 2);
    const start = cellToWorldCenter(grid, col - 4, row);
    const goal = cellToWorldCenter(grid, col + 4, row);

    const result = findPath(
      grid,
      start.x,
      start.y,
      goal.x,
      goal.y,
      undefined,
      undefined,
      {
        extraCost: new Float32Array(2),
      },
    );

    expect(result.reachedGoal).toBe(true);
    expect(result.firstBreakId).toBeUndefined();
  });
});

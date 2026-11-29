import { describe, expect, it } from "vitest";
import { findPath } from "./astar";
import {
  type BreachProfile,
  buildNavGrid,
  type NavStructureRect,
} from "./grid";

const CELL = 16;
const CLEAR = 18;
const TILE = 64;

/** A row of palisade tiles at world y = `y`, skipping the columns in `gaps` (0..8). */
function wallRow(y: number, gaps: number[] = []): NavStructureRect[] {
  const rects: NavStructureRect[] = [];
  for (let c = 0; c < 9; c++) {
    if (gaps.includes(c)) continue;
    rects.push({ x: -288 + TILE / 2 + c * TILE, y, w: TILE, h: TILE });
  }
  return rects;
}

function profile(count: number, extra: number): BreachProfile {
  const extraCost = new Float32Array(count + 1);
  extraCost.fill(extra);
  extraCost[0] = 0;
  return { extraCost };
}

const START = { x: 0, y: 300 };
const GOAL = { x: 0, y: -300 };

describe("breach-aware findPath", () => {
  it("without a profile a sealed row is a wall (old behaviour)", () => {
    const rects = wallRow(0);
    const grid = buildNavGrid([], CELL, CLEAR, undefined, rects);
    const r = findPath(grid, START.x, START.y, GOAL.x, GOAL.y);
    expect(r.reachedGoal).toBe(false);
    expect(r.firstBreakId).toBeUndefined();
  });

  it("structure cells are blocked exactly like rocks of the same footprint", () => {
    const rects = wallRow(0, [3]);
    const withStructures = buildNavGrid([], CELL, CLEAR, undefined, rects);
    const asRocks = buildNavGrid(rects, CELL, CLEAR);
    expect(Array.from(withStructures.blocked)).toEqual(
      Array.from(asRocks.blocked),
    );
    expect(Array.from(withStructures.solidBlocked)).toEqual(
      Array.from(asRocks.solidBlocked),
    );
    expect(withStructures.staticBlocked?.some((v) => v === 1)).toBe(false);
  });

  it("a sealed field is crossable with a profile and names the first structure", () => {
    const rects = wallRow(0);
    const grid = buildNavGrid([], CELL, CLEAR, undefined, rects);
    const r = findPath(
      grid,
      START.x,
      START.y,
      GOAL.x,
      GOAL.y,
      undefined,
      undefined,
      profile(rects.length, 10),
    );
    expect(r.reachedGoal).toBe(true);
    expect(r.firstBreakId).toBeGreaterThan(0);
    expect(r.firstBreakId).toBeLessThanOrEqual(rects.length);
    const idx = r.firstBreakIndex!;
    expect(r.path[idx]!.y).toBeGreaterThan(-TILE);
    expect(r.path[idx]!.y).toBeLessThan(TILE + CLEAR + CELL);
    // the cell just before the crossing is free ground south of the wall
    expect(r.path[idx - 1]!.y).toBeGreaterThan(r.path[idx]!.y);
  });

  it("a cheap breach beats a long detour; an expensive one loses to it", () => {
    // Wall with a gap at the far left; the hero path is at x = 288 side.
    const rects = wallRow(0, [0]);
    const grid = buildNavGrid([], CELL, CLEAR, undefined, rects);
    const east = { x: 256, y: 300 };
    const goal = { x: 256, y: -300 };
    const cheap = findPath(
      grid,
      east.x,
      east.y,
      goal.x,
      goal.y,
      undefined,
      undefined,
      profile(rects.length, 1),
    );
    expect(cheap.firstBreakId).toBeGreaterThan(0);
    const dear = findPath(
      grid,
      east.x,
      east.y,
      goal.x,
      goal.y,
      undefined,
      undefined,
      profile(rects.length, 400),
    );
    expect(dear.reachedGoal).toBe(true);
    expect(dear.firstBreakId).toBeUndefined();
    expect(Math.min(...dear.path.map((p) => p.x))).toBeLessThan(-200);
  });

  it("a structure that already fell (null entry) is open ground", () => {
    const rects: (NavStructureRect | null)[] = wallRow(0);
    for (let i = 0; i < rects.length; i++) rects[i] = null;
    const grid = buildNavGrid([], CELL, CLEAR, undefined, rects);
    const r = findPath(grid, START.x, START.y, GOAL.x, GOAL.y);
    expect(r.reachedGoal).toBe(true);
    expect(r.firstBreakId).toBeUndefined();
  });

  it("a profile on a grid without structures behaves as before", () => {
    const grid = buildNavGrid([], CELL, CLEAR);
    const a = findPath(grid, START.x, START.y, GOAL.x, GOAL.y);
    const b = findPath(
      grid,
      START.x,
      START.y,
      GOAL.x,
      GOAL.y,
      undefined,
      undefined,
      profile(1, 5),
    );
    expect(b.path).toEqual(a.path);
  });

  it("rocks still block a breach path", () => {
    const rock = { x: 0, y: 0, w: 576 + 2 * CLEAR, h: 64 };
    const grid = buildNavGrid([rock], CELL, CLEAR, undefined, wallRow(-200));
    const r = findPath(
      grid,
      START.x,
      START.y,
      GOAL.x,
      GOAL.y,
      undefined,
      undefined,
      profile(9, 1),
    );
    expect(r.reachedGoal).toBe(false);
  });

  it("assigns each inflated cell to its nearest structure", () => {
    const rects = wallRow(0, [1, 2, 3, 4, 5, 6, 7, 8]);
    const grid = buildNavGrid([], CELL, CLEAR, undefined, [rects[0]!, null]);
    expect(grid.breakId?.some((id) => id === 1)).toBe(true);
    expect(grid.breakId?.some((id) => id === 2)).toBe(false);
  });
});

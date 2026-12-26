import { describe, expect, it } from "vitest";
import { buildNavGrid, navGridBounds, type NavGrid } from "./grid";
import {
  NavPeerRowBuffer,
  clampToNavBounds,
  createNavPathState,
  findNavPath,
  followNavPath,
  navPathTarget,
  nextNavWaypoint,
  noteNavPathProgress,
  replanNavPath,
} from "./navigation";

const BOUNDS = { minX: 0, minY: 0, maxX: 400, maxY: 400 };

function openGrid(cellSize = 16): NavGrid {
  return buildNavGrid([], cellSize, 0, undefined, undefined, BOUNDS);
}

describe("navigation bounds and planning", () => {
  it("builds a grid for arbitrary bounds and reports its world bounds", () => {
    const grid = buildNavGrid(
      [{ x: 110, y: 110, w: 20, h: 20 }],
      16,
      0,
      undefined,
      undefined,
      { minX: 100, minY: 200, maxX: 180, maxY: 264 },
    );
    expect(grid.minX).toBe(100);
    expect(grid.minY).toBe(200);
    expect(grid.cols).toBe(5);
    expect(grid.rows).toBe(4);
    expect(navGridBounds(grid)).toEqual({
      minX: 100,
      minY: 200,
      maxX: 180,
      maxY: 264,
    });
  });

  it("clamps points inside the bounds with a one pixel inset", () => {
    expect(clampToNavBounds(BOUNDS, -20, 500)).toEqual({ x: 1, y: 399 });
    expect(clampToNavBounds(BOUNDS, 200, 100)).toEqual({ x: 200, y: 100 });
  });

  it("plans from a clamped start using grid bounds and clearance defaults", () => {
    const grid = openGrid();
    const inside = findNavPath(grid, 10, 10, 200, 10);
    expect(inside.reachedGoal).toBe(true);
    const clamped = findNavPath(grid, -50, -50, 200, 10);
    expect(clamped.reachedGoal).toBe(true);
    const fallback = findNavPath(openGrid(), 20, 20, 100, 20, {
      bounds: { minX: 8, minY: 8, maxX: 120, maxY: 120 },
    });
    expect(fallback.reachedGoal).toBe(true);
  });

  it("stores a plan and skips a first waypoint already within reach", () => {
    const grid = openGrid();
    const state = createNavPathState();
    const found = replanNavPath(state, grid, 10, 10, 200, 10, {
      bounds: BOUNDS,
      waypointRadius: 30,
    });
    expect(found.reachedGoal).toBe(true);
    expect(state.path).toEqual(found.path);
    expect(state.pathIndex).toBe(1);
    expect(state.pathGoalReached).toBe(true);
    expect(state.pathStallMs).toBe(0);
    expect(state.pathStallBestDist).toBe(Number.POSITIVE_INFINITY);

    replanNavPath(state, grid, 10, 10, 200, 10, { bounds: BOUNDS });
    expect(state.pathIndex).toBe(0);
  });
});

describe("NavPeerRowBuffer", () => {
  it("reuses pooled rows after a reset", () => {
    const buffer = new NavPeerRowBuffer();
    buffer.add("a", 1, 2, 3);
    buffer.add("b", 4, 5, 6);
    expect(buffer.rows).toEqual([
      { id: "a", x: 1, y: 2, clearancePx: 3 },
      { id: "b", x: 4, y: 5, clearancePx: 6 },
    ]);
    const first = buffer.rows[0];
    buffer.reset();
    expect(buffer.rows).toEqual([]);
    buffer.add("c", 7, 8, 9);
    expect(buffer.rows[0]).toBe(first);
    expect(buffer.rows[0]).toMatchObject({ id: "c", x: 7, y: 8 });
  });
});

describe("nav progress and waypoints", () => {
  it("counts no progress until the stall threshold forces a replan", () => {
    const grid = openGrid();
    const state = createNavPathState();
    replanNavPath(state, grid, 10, 10, 200, 10, {
      bounds: BOUNDS,
      waypointRadius: 0,
    });
    state.path = [{ x: 200, y: 10 }];
    state.pathIndex = 0;
    noteNavPathProgress(state, 10, 10, 100, 14, 250, 3);
    expect(state.pathStallMs).toBe(0);
    expect(state.pathStallBestDist).toBe(190);
    noteNavPathProgress(state, 10, 10, 100, 14, 250, 3);
    expect(state.pathStallMs).toBe(100);
    noteNavPathProgress(state, 12, 10, 100, 14, 250, 3);
    expect(state.pathStallMs).toBe(200);
    noteNavPathProgress(state, 12, 10, 100, 14, 250, 3);
    expect(state.pathStallMs).toBe(0);
    expect(state.replanMs).toBe(0);
  });

  it("resets progress near a waypoint, at the end of a path, and on progress", () => {
    const state = createNavPathState();
    state.path = [{ x: 200, y: 10 }];
    state.pathStallMs = 50;
    noteNavPathProgress(state, 10, 10, 16, 14, 400, 3);
    expect(state.pathStallMs).toBe(0);

    state.pathStallMs = 50;
    noteNavPathProgress(state, 195, 10, 100, 14, 200, 3);
    expect(state.pathStallMs).toBe(0);
    expect(state.pathStallBestDist).toBe(Number.POSITIVE_INFINITY);

    state.pathStallMs = 50;
    noteNavPathProgress(state, 180, 10, 100, 14, 200, 3);
    expect(state.pathStallMs).toBe(0);
    expect(state.pathStallBestDist).toBe(20);
    noteNavPathProgress(state, 190, 10, 100, 5, 200, 3);
    expect(state.pathStallBestDist).toBe(10);
  });

  it("advances past reached waypoints and returns the next one", () => {
    const state = createNavPathState();
    state.path = [
      { x: 20, y: 20 },
      { x: 100, y: 20 },
      { x: 200, y: 20 },
    ];
    expect(nextNavWaypoint(state, 0, 0, 14)).toEqual({ x: 20, y: 20 });
    expect(state.pathIndex).toBe(0);
    state.pathIndex = 1;
    expect(nextNavWaypoint(state, 20, 20, 14)).toEqual({ x: 100, y: 20 });
    expect(state.pathIndex).toBe(1);
    state.pathIndex = 2;
    expect(nextNavWaypoint(state, 200, 20, 14)).toBeNull();
    expect(state.pathIndex).toBe(3);
  });

  it("reports a direct goal when the path is exhausted", () => {
    const grid = openGrid();
    const state = createNavPathState();
    state.path = [{ x: 300, y: 10 }];
    state.pathIndex = 1;
    state.replanMs = 10_000;
    const target = navPathTarget(state, grid, 10, 10, 200, 10, 16, {
      bounds: BOUNDS,
      waypointRadius: 14,
      replanMs: 450,
    });
    expect(target).toEqual({ x: 200, y: 10, isFinal: true });
    expect(state.replanMs).toBe(9_984);

    state.path = [{ x: 300, y: 10 }];
    state.pathIndex = 0;
    state.replanMs = 10_000;
    const mid = navPathTarget(state, grid, 10, 10, 300, 10, 16, {
      bounds: BOUNDS,
      waypointRadius: 1,
      replanMs: 450,
    });
    expect(mid).toEqual({ x: 300, y: 10, isFinal: true });
  });
});

describe("followNavPath", () => {
  it("moves toward the goal, stops inside stopPx, and clamps to bounds", () => {
    const grid = openGrid();
    const state = createNavPathState();
    const options = {
      bounds: BOUNDS,
      waypointRadius: 14,
      replanMs: 450,
      speedPxPerSec: 100,
      stopPx: 60,
    };
    const far = followNavPath(state, grid, 10, 10, 300, 10, 100, options);
    expect(far.moved).toBe(true);
    expect(far.dx).toBeGreaterThan(0);

    state.pathIndex = state.path.length;
    state.replanMs = 10_000;
    const stopped = followNavPath(state, grid, 250, 10, 300, 10, 100, options);
    expect(stopped).toEqual({ x: 250, y: 10, moved: false, dx: 0, dy: 0 });

    const onTarget = followNavPath(state, grid, 300, 10, 300, 10, 100, options);
    expect(onTarget.moved).toBe(false);

    const clamped = followNavPath(state, grid, 399, 10, 500, 10, 100, {
      ...options,
      stopPx: 0,
    });
    expect(clamped.moved).toBe(false);
    expect(clamped.x).toBe(399);

    const zero = followNavPath(state, grid, 10, 10, 300, 10, 0, options);
    expect(zero.moved).toBe(false);
  });

  it("uses the final waypoint stop distance only at the end of the path", () => {
    const grid = openGrid();
    const state = createNavPathState();
    replanNavPath(state, grid, 10, 10, 300, 10, {
      bounds: BOUNDS,
      waypointRadius: 0,
    });
    state.path = [
      { x: 40, y: 10 },
      { x: 300, y: 10 },
    ];
    state.pathIndex = 0;
    state.replanMs = 10_000;
    expect(state.pathIndex).toBe(0);
    const moved = followNavPath(state, grid, 20, 10, 300, 10, 100, {
      bounds: BOUNDS,
      waypointRadius: 14,
      replanMs: 450,
      speedPxPerSec: 100,
      stopPx: 100,
    });
    expect(moved.moved).toBe(true);
    expect(moved.x).toBeGreaterThan(20);
    state.pathIndex = state.path.length;
    state.replanMs = 10_000;
    const nearEnd = followNavPath(state, grid, 260, 10, 300, 10, 100, {
      bounds: BOUNDS,
      waypointRadius: 14,
      replanMs: 450,
      speedPxPerSec: 100,
      stopPx: 100,
    });
    expect(nearEnd.moved).toBe(false);
  });
});

import { defenseObstacles } from "../config/defense";
import { describe, expect, it } from "vitest";
import { DEFENSE_MAP, defenseHalfHeight } from "../config";
import {
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  maxNavObstacleClearancePx,
} from "../entities/entityPhysics";
import {
  buildNavGrid,
  cellBlocked,
  cellSolidBlocked,
  cellToWorldCenter,
  navScratch,
  nearestWalkable,
  resetNavScratch,
  worldToCell,
} from "./grid";
import { findPath } from "./astar";
import { hasLineOfSight } from "./los";
import { useDefenseMap } from "../test/defenseMapFixture";

useDefenseMap();

describe("nav scratch", () => {
  it("restarts the call stamp when the 32-bit counter wraps", () => {
    const grid = buildNavGrid([], DEFENSE_MAP.cellSize);
    const s = navScratch(grid);
    s.stamp = 0xffffffff;
    s.peerBlocked[0] = 7;
    s.nodeStamp[0] = 7;

    resetNavScratch(s);

    expect(s.stamp).toBe(1);
    expect(s.peerBlocked[0]).toBe(0);
    expect(s.nodeStamp[0]).toBe(0);
  });
});

describe("nav grid", () => {
  it("uses static obstacle nav clearance from data", () => {
    expect(enemyPathClearancePx("bruiser")).toBeGreaterThan(
      enemyCollisionBodyRadius("bruiser"),
    );
    expect(enemyPathClearancePx("sentry_archer")).toBeGreaterThan(
      enemyCollisionBodyRadius("sentry_archer"),
    );
  });

  it("marks obstacle cells blocked", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    expect(cellBlocked(grid, 0, 0)).toBe(false);
    const obs = defenseObstacles()[0]!;
    const col = Math.floor((obs.x - grid.minX) / grid.cellSize);
    const row = Math.floor((obs.y - grid.minY) / grid.cellSize);
    expect(cellBlocked(grid, col, row)).toBe(true);
  });

  it("inflates static obstacles by path clearance", () => {
    const tight = buildNavGrid(defenseObstacles(), DEFENSE_MAP.cellSize, 0);
    const wide = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    let extra = 0;
    for (let r = 0; r < wide.rows; r++) {
      for (let c = 0; c < wide.cols; c++) {
        if (!cellBlocked(tight, c, r) && cellBlocked(wide, c, r)) extra += 1;
      }
    }
    expect(extra).toBeGreaterThan(0);
  });
});

describe("A*", () => {
  it("does not cut corners on diagonal steps", () => {
    const blocked = new Uint8Array([0, 1, 0, 1, 0, 0, 0, 0, 0]);
    const grid = {
      cellSize: 10,
      cols: 3,
      rows: 3,
      minX: 0,
      minY: 0,
      clearancePx: 0,
      blocked,
      solidBlocked: blocked,
    };
    const { path } = findPath(grid, 5, 5, 25, 25);
    const cutsCorner = path.some(
      (p) => Math.abs(p.x - 15) < 0.01 && Math.abs(p.y - 15) < 0.01,
    );
    expect(cutsCorner).toBe(false);
  });

  it("routes around peer agents occupying the direct corridor", () => {
    const grid = buildNavGrid(
      [],
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const start = cellToWorldCenter(grid, 2, 10);
    const goal = cellToWorldCenter(grid, 18, 10);
    const mid = cellToWorldCenter(grid, 10, 10);
    const direct = findPath(grid, start.x, start.y, goal.x, goal.y);
    const gruntClearance = enemyPathClearancePx("grunt");
    const detour = findPath(
      grid,
      start.x,
      start.y,
      goal.x,
      goal.y,
      [{ x: mid.x, y: mid.y, clearancePx: gruntClearance }],
      gruntClearance,
    );
    const nearMid = (path: import("./astar").PathPoint[]) =>
      path.some((p) => Math.hypot(p.x - mid.x, p.y - mid.y) < 8);
    expect(nearMid(direct.path)).toBe(true);
    expect(nearMid(detour.path)).toBe(false);
  });

  it("respects each peer's own clearance radius when detouring", () => {
    const grid = buildNavGrid(
      [],
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const start = cellToWorldCenter(grid, 2, 10);
    const goal = cellToWorldCenter(grid, 18, 10);
    const mid = cellToWorldCenter(grid, 10, 10);
    const gruntClearance = enemyPathClearancePx("grunt");
    const sentryClearance = enemyPathClearancePx("sentry_archer");
    expect(gruntClearance).toBeGreaterThan(sentryClearance);
    const nearMid = (path: import("./astar").PathPoint[]) =>
      path.some((p) => Math.hypot(p.x - mid.x, p.y - mid.y) < 8);
    const widePeerDetour = findPath(
      grid,
      start.x,
      start.y,
      goal.x,
      goal.y,
      [{ x: mid.x, y: mid.y, clearancePx: gruntClearance }],
      gruntClearance,
    );
    const slimPeerDetour = findPath(
      grid,
      start.x,
      start.y,
      goal.x,
      goal.y,
      [{ x: mid.x, y: mid.y, clearancePx: sentryClearance }],
      gruntClearance,
    );
    expect(nearMid(widePeerDetour.path)).toBe(false);
    expect(slimPeerDetour.path.length).toBeGreaterThan(0);
    expect(widePeerDetour.path.length).toBeGreaterThanOrEqual(
      slimPeerDetour.path.length,
    );
  });

  it("marks reachedGoal false when the agent cannot enter the goal cell", () => {
    const blocked = new Uint8Array([0, 1, 0, 1, 0, 0, 0, 0, 0]);
    const grid = {
      cellSize: 10,
      cols: 3,
      rows: 3,
      minX: 0,
      minY: 0,
      clearancePx: 0,
      blocked,
      solidBlocked: blocked,
    };
    const result = findPath(grid, 5, 5, 25, 25);
    expect(result.reachedGoal).toBe(false);
    expect(result.path.length).toBe(1);
  });

  it("returns to the goal after relocating a cell blocked by the crowd", () => {
    const grid = buildNavGrid(
      [],
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const start = cellToWorldCenter(grid, 2, 10);
    const goal = cellToWorldCenter(grid, 18, 10);
    const mid = cellToWorldCenter(grid, 10, 10);
    // A wall of peers across the direct corridor: the path has to go around it.
    const peers = Array.from({ length: 9 }, (_, i) => ({
      x: mid.x,
      y: mid.y + (i - 4) * 24,
      clearancePx: 20,
    }));
    const result = findPath(grid, start.x, start.y, goal.x, goal.y, peers, 20);
    expect(result.reachedGoal).toBe(true);
    expect(result.path.length).toBeGreaterThan(1);
    expect(
      result.path.some((p) => Math.hypot(p.x - mid.x, p.y - mid.y) < 8),
    ).toBe(false);
  });

  it("ignores peers when the agent clearance is zero", () => {
    const grid = buildNavGrid(
      [],
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const mid = cellToWorldCenter(grid, 10, 10);
    const peers = [{ x: mid.x, y: mid.y, clearancePx: 40 }];
    const withoutPeers = findPath(grid, mid.x - 80, mid.y, mid.x + 80, mid.y);
    const zeroClearance = findPath(
      grid,
      mid.x - 80,
      mid.y,
      mid.x + 80,
      mid.y,
      peers,
      0,
    );
    expect(zeroClearance.path).toEqual(withoutPeers.path);
    const zeroRadiusPeer = findPath(
      grid,
      mid.x - 80,
      mid.y,
      mid.x + 80,
      mid.y,
      [{ x: mid.x, y: mid.y, clearancePx: 0 }],
      20,
    );
    expect(zeroRadiusPeer.path).toEqual(withoutPeers.path);
  });

  it("finds a route around spread obstacles to the north wall", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const northY = -defenseHalfHeight() + 40;
    const halfH = defenseHalfHeight();
    const { path } = findPath(grid, 0, halfH - 180, 0, northY);
    expect(path.length).toBeGreaterThan(1);
    const last = path[path.length - 1]!;
    expect(last.y).toBeLessThan(-200);
  });
});

describe("line of sight", () => {
  it("is blocked when a rock lies between points", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const rock = defenseObstacles()[0]!;
    expect(
      hasLineOfSight(grid, rock.x - 120, rock.y, rock.x + 120, rock.y),
    ).toBe(false);
  });

  it("is clear across open ground", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const halfH = defenseHalfHeight();
    expect(hasLineOfSight(grid, 0, halfH - 120, 0, halfH - 40)).toBe(true);
  });

  it("is clear when the ray crosses only the nav clearance band", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    let clearanceCell: { col: number; row: number } | null = null;
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (cellBlocked(grid, c, r) && !cellSolidBlocked(grid, c, r)) {
          clearanceCell = { col: c, row: r };
          break;
        }
      }
      if (clearanceCell) break;
    }
    expect(clearanceCell).not.toBeNull();
    const player = cellToWorldCenter(
      grid,
      clearanceCell!.col,
      clearanceCell!.row,
    );
    const enemy = { x: player.x + 80, y: player.y };
    expect(hasLineOfSight(grid, enemy.x, enemy.y, player.x, player.y)).toBe(
      true,
    );
  });
});

describe("grid cell helpers", () => {
  const grid = buildNavGrid(
    [],
    DEFENSE_MAP.cellSize,
    maxNavObstacleClearancePx(),
  );

  it("returns null for world points outside the grid", () => {
    expect(worldToCell(grid, -10_000, 0)).toBeNull();
    expect(worldToCell(grid, 0, 10_000)).toBeNull();
  });

  it("treats out-of-bounds cells as blocked", () => {
    expect(cellBlocked(grid, -1, 0)).toBe(true);
    expect(cellSolidBlocked(grid, 0, -1)).toBe(true);
    expect(cellBlocked(grid, grid.cols, 0)).toBe(true);
  });

  it("blocks a cell occupied by a peer and skips zero-radius peers", () => {
    const mid = {
      col: Math.floor(grid.cols / 2),
      row: Math.floor(grid.rows / 2),
    };
    const { x, y } = cellToWorldCenter(grid, mid.col, mid.row);
    expect(
      cellBlocked(grid, mid.col, mid.row, [{ x, y, clearancePx: 40 }]),
    ).toBe(true);
    expect(
      cellBlocked(grid, mid.col, mid.row, [{ x, y, clearancePx: 0 }]),
    ).toBe(false);
    expect(
      nearestWalkable(grid, mid.col, mid.row, [{ x, y, clearancePx: 40 }]),
    ).not.toEqual(mid);
    expect(nearestWalkable(grid, mid.col, mid.row)).toEqual(mid);
  });

  it("returns the original cell when the whole map is blocked", () => {
    const solid = buildNavGrid(
      defenseObstacles(),
      DEFENSE_MAP.cellSize,
      10_000,
    );
    const start = { col: 0, row: 0 };
    expect(nearestWalkable(solid, start.col, start.row)).toEqual(start);
  });
});

describe("cellBlocked leftover branches", () => {
  it("uses the agent fallback radius when a peer has no clearance", () => {
    const grid = buildNavGrid(
      [],
      DEFENSE_MAP.cellSize,
      maxNavObstacleClearancePx(),
    );
    const { x, y } = cellToWorldCenter(grid, 2, 2);
    expect(cellBlocked(grid, 2, 2, [{ x, y }], 20)).toBe(true);
  });
});

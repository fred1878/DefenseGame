import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import { buildNavGrid } from "../../pathfinding/grid";
import {
  clampPointToSight,
  playerHasSight,
  refreshDefenseEnemyTargets,
  solidBlocks,
  targetsInSight,
  type EnemyTarget,
} from "./DefenseEnemyTargets";

function enemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    defId: "grunt",
    sprite: { x, y },
    damageable: { id, hp: 10, maxHp: 10, alive: true, team: "enemy" },
  } as unknown as EnemyInstance;
}

const wu = (atDefault2x: number): number => atDefault2x;

describe("refreshDefenseEnemyTargets", () => {
  const targets: EnemyTarget[] = [];
  const pool: EnemyTarget[] = [];

  it("rebuilds in place and skips dead enemies", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    const dead = enemy("dead", 50, 60);
    dead.damageable.alive = false;

    refreshDefenseEnemyTargets([a, b, dead], wu, targets, pool);

    expect(targets.map((t) => t.id)).toEqual(["a", "b"]);
    expect(targets[0]!.x).toBe(10);
    expect(targets[0]!.y).toBe(20);
    expect(targets[0]!.damageable).toBe(a.damageable);
    expect(targets[0]!.enemy).toBe(a);
    expect(pool.length).toBe(0);
  });

  it("reuses target objects and pools the ones it drops", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    refreshDefenseEnemyTargets([a, b], wu, targets, pool);
    const aTarget = targets[0]!;

    a.sprite.x = 15;
    refreshDefenseEnemyTargets([a], wu, targets, pool);

    expect(targets.length).toBe(1);
    expect(targets[0]).toBe(aTarget);
    expect(targets[0]!.x).toBe(15);
    expect(pool.length).toBe(1);
  });

  it("hands pooled targets to newly arriving enemies", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    refreshDefenseEnemyTargets([a], wu, targets, pool);

    refreshDefenseEnemyTargets([a, b], wu, targets, pool);

    expect(targets.map((t) => t.id)).toEqual(["a", "b"]);
    expect(targets[1]!.y).toBe(40);
    expect(pool.length).toBe(0);
  });
});

describe("playerHasSight", () => {
  const grid = buildNavGrid(
    [{ x: 32, y: 16, w: 32, h: 30 }],
    16,
    0,
    undefined,
    undefined,
    { minX: 0, minY: 0, maxX: 96, maxY: 64 },
  );

  it("is blocked by a solid cell and open without one", () => {
    expect(playerHasSight(grid, 8, 8, 80, 8)).toBe(false);
    expect(playerHasSight(grid, 8, 8, 8, 56)).toBe(true);
  });

  it("treats a missing or unbuilt grid as open ground", () => {
    expect(playerHasSight(undefined, 0, 0, 100, 0)).toBe(true);
    expect(playerHasSight({} as never, 0, 0, 100, 0)).toBe(true);
    expect(
      playerHasSight({ cellSize: 16, cols: 1, rows: 1 } as never, 0, 0, 8, 0),
    ).toBe(true);
  });

  it("is blocked when a ray leaves the grid", () => {
    const small = buildNavGrid([], 16, 0, undefined, undefined, {
      minX: 0,
      minY: 0,
      maxX: 32,
      maxY: 32,
    });
    expect(playerHasSight(small, 8, 8, 80, 8)).toBe(false);
  });
});

describe("solidBlocks, clampPointToSight and targetsInSight", () => {
  // Solid block over x 32..64, y -16..16.
  const grid = buildNavGrid(
    [{ x: 48, y: 0, w: 30, h: 30 }],
    16,
    0,
    undefined,
    undefined,
    { minX: 0, minY: -64, maxX: 200, maxY: 64 },
  );

  it("reports whether a solid cell blocks the segment", () => {
    expect(solidBlocks(grid, 16, 0, 90, 0)).toBe(true);
    expect(solidBlocks(grid, 16, 0, 16, 50)).toBe(false);
    expect(solidBlocks(undefined, 16, 0, 90, 0)).toBe(false);
  });

  it("keeps a visible target point and clamps one behind a solid", () => {
    expect(clampPointToSight(grid, 8, 0, 20, 0)).toEqual({ x: 20, y: 0 });
    const aim = clampPointToSight(grid, 8, 0, 120, 0);
    expect(aim.x).toBeGreaterThan(8);
    expect(aim.x).toBeLessThan(33);
    expect(playerHasSight(grid, 8, 0, aim.x, aim.y)).toBe(true);
    expect(clampPointToSight(undefined, 0, 0, 30, 40)).toEqual({
      x: 30,
      y: 40,
    });
  });

  it("filters targets to the ones in sight from the origin", () => {
    const open = { id: "open", x: 80, y: 50 };
    const behind = { id: "behind", x: 80, y: 0 };
    const targets = [open, behind];
    expect(targetsInSight(grid, 8, 0, targets)).toEqual([open]);
    expect(targetsInSight(undefined, 8, 0, targets)).toBe(targets);
  });
});

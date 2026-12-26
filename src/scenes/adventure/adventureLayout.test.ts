import { describe, expect, it } from "vitest";
import { cellBlocked, buildNavGrid } from "../../pathfinding/grid";
import { findNavPath } from "../../pathfinding/navigation";
import {
  ADVENTURE_MAP_RECT,
  ADVENTURE_NAV_BOUNDS,
  ADVENTURE_PROPS,
  adventureEnemySpawnPosition,
  adventurePlayerStart,
} from "./adventureLayout";

function inside(
  x: number,
  y: number,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  return (
    Math.abs(x - rect.x) <= rect.w / 2 && Math.abs(y - rect.y) <= rect.h / 2
  );
}

describe("Adventure layout nav grid", () => {
  it("covers the whole stage with one grid and keeps spawn points clear of props", () => {
    expect(ADVENTURE_NAV_BOUNDS).toEqual({
      minX: ADVENTURE_MAP_RECT.x,
      minY: ADVENTURE_MAP_RECT.y,
      maxX: ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w,
      maxY: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h,
    });
    const start = adventurePlayerStart();
    expect(ADVENTURE_PROPS.some((prop) => inside(start.x, start.y, prop))).toBe(
      false,
    );
    for (let slot = 0; slot < 12; slot++) {
      const spawn = adventureEnemySpawnPosition(slot);
      expect(
        ADVENTURE_PROPS.some((prop) => inside(spawn.x, spawn.y, prop)),
      ).toBe(false);
    }
    const grid = buildNavGrid(
      ADVENTURE_PROPS,
      16,
      18,
      undefined,
      undefined,
      ADVENTURE_NAV_BOUNDS,
    );
    const prop = ADVENTURE_PROPS[0]!;
    const col = Math.floor((prop.x - grid.minX) / grid.cellSize);
    const row = Math.floor((prop.y - grid.minY) / grid.cellSize);
    expect(cellBlocked(grid, col, row)).toBe(true);
  });

  it("plans around a prop instead of crossing it", () => {
    const grid = buildNavGrid(
      ADVENTURE_PROPS,
      16,
      18,
      undefined,
      undefined,
      ADVENTURE_NAV_BOUNDS,
    );
    const prop = ADVENTURE_PROPS[0]!;
    const from = { x: prop.x - 100, y: prop.y };
    const to = { x: prop.x + 100, y: prop.y };
    const direct = findNavPath(grid, from.x, from.y, to.x, to.y);
    expect(direct.reachedGoal).toBe(true);
    expect(direct.path.length).toBeGreaterThan(2);
    expect(direct.path.some((point) => Math.abs(point.y - prop.y) > 20)).toBe(
      true,
    );
  });
});

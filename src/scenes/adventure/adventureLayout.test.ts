import { describe, expect, it } from "vitest";
import { cellBlocked, buildNavGrid } from "../../pathfinding/grid";
import { findNavPath } from "../../pathfinding/navigation";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { propInstanceVariation } from "./adventureDecor";
import {
  ADVENTURE_DEFAULT_ACCENT,
  ADVENTURE_DEFAULT_GROUND,
  ADVENTURE_MAP_RECT,
  ADVENTURE_NAV_BOUNDS,
  ADVENTURE_PROPS,
  adventureEnemySpawnPosition,
  adventureInteractionPosition,
  adventureMapLayout,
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

const CUSTOM_MAP: AdventureMapDef = {
  id: "adv-custom",
  locationLabel: "Custom",
  spawnZones: ["north", "east"],
  zonePositions: {
    north: { x: 0.5, y: 0.1 },
    east: { x: 0.9, y: 0.5 },
  },
  playerStart: { x: 0.2, y: 0.8 },
  props: [
    { x: 0.5, y: 0.5, w: 0.1, h: 0.1 },
    { x: 0.7, y: 0.7, w: 0.08, h: 0.06 },
  ],
  ground: "#102030",
  accent: "#405060",
};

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

  it("resolves custom map props, start, colours and zone points", () => {
    const layout = adventureMapLayout(CUSTOM_MAP);
    expect(layout.playerStart).toEqual({
      x: ADVENTURE_MAP_RECT.x + 0.2 * ADVENTURE_MAP_RECT.w,
      y: ADVENTURE_MAP_RECT.y + 0.8 * ADVENTURE_MAP_RECT.h,
    });
    expect(adventurePlayerStart(CUSTOM_MAP)).toEqual(layout.playerStart);
    const s0 = propInstanceVariation(CUSTOM_MAP.id, 0).scale;
    const s1 = propInstanceVariation(CUSTOM_MAP.id, 1).scale;
    expect(layout.props).toEqual([
      {
        x: ADVENTURE_MAP_RECT.x + 0.5 * ADVENTURE_MAP_RECT.w,
        y: ADVENTURE_MAP_RECT.y + 0.5 * ADVENTURE_MAP_RECT.h,
        w: 0.1 * ADVENTURE_MAP_RECT.w * s0,
        h: 0.1 * ADVENTURE_MAP_RECT.h * s0,
      },
      {
        x: ADVENTURE_MAP_RECT.x + 0.7 * ADVENTURE_MAP_RECT.w,
        y: ADVENTURE_MAP_RECT.y + 0.7 * ADVENTURE_MAP_RECT.h,
        w: 0.08 * ADVENTURE_MAP_RECT.w * s1,
        h: 0.06 * ADVENTURE_MAP_RECT.h * s1,
      },
    ]);
    expect(layout.ground).toBe(0x102030);
    expect(layout.accent).toBe(0x405060);
    expect(layout.zonePosition("north")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 0.5 * ADVENTURE_MAP_RECT.w,
      y: ADVENTURE_MAP_RECT.y + 0.1 * ADVENTURE_MAP_RECT.h,
    });
    // A zone without a point falls back to the legacy zone grid.
    expect(layout.zonePosition("east")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 0.9 * ADVENTURE_MAP_RECT.w,
      y: ADVENTURE_MAP_RECT.y + 0.5 * ADVENTURE_MAP_RECT.h,
    });
    expect(layout.zonePosition("missing")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 110,
      y: ADVENTURE_MAP_RECT.y + 130,
    });

    const zoneSpawn = layout.enemySpawn(0, "north");
    expect(
      zoneSpawn.x >= ADVENTURE_MAP_RECT.x &&
        zoneSpawn.x <= ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w,
    ).toBe(true);
    expect(
      zoneSpawn.y >= ADVENTURE_MAP_RECT.y &&
        zoneSpawn.y <= ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h,
    ).toBe(true);
    expect(layout.enemySpawn(36, "north").y).toBeGreaterThanOrEqual(
      ADVENTURE_MAP_RECT.y + 28,
    );
    const eastSpawn = layout.enemySpawn(0, "east");
    expect(Math.abs(eastSpawn.x - layout.zonePosition("east").x)).toBeLessThan(
      30,
    );
    expect(layout.enemySpawn(0)).toEqual(adventureEnemySpawnPosition(0));
    expect(adventureEnemySpawnPosition(0, "north", CUSTOM_MAP)).toEqual(
      zoneSpawn,
    );
  });

  it("keeps legacy defaults when a map has no layout fields", () => {
    const layout = adventureMapLayout({
      id: "adv-legacy",
      locationLabel: "Legacy",
      spawnZones: ["first", "second"],
    });
    expect(layout.ground).toBe(ADVENTURE_DEFAULT_GROUND);
    expect(layout.accent).toBe(ADVENTURE_DEFAULT_ACCENT);
    expect(layout.props).toEqual(ADVENTURE_PROPS);
    expect(layout.playerStart).toEqual(adventurePlayerStart());
    expect(layout.zonePosition("second")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 110 + 210,
      y: ADVENTURE_MAP_RECT.y + 130,
    });
    expect(layout.zonePosition("missing")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 110,
      y: ADVENTURE_MAP_RECT.y + 130,
    });
    expect(adventureMapLayout().zonePosition("second")).toEqual({
      x: ADVENTURE_MAP_RECT.x + 110,
      y: ADVENTURE_MAP_RECT.y + 130,
    });
  });

  it("places interaction buttons below the stage in rows of three", () => {
    expect(adventureInteractionPosition(0)).toEqual({
      x: ADVENTURE_MAP_RECT.x + 86,
      y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h + 32,
    });
    expect(adventureInteractionPosition(4)).toEqual({
      x: ADVENTURE_MAP_RECT.x + 86 + 160,
      y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h + 32 + 48,
    });
  });
});

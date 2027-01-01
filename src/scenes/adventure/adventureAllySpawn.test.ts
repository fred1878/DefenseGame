import { describe, expect, it } from "vitest";
import { adventureAllySpawnSpots } from "./adventureAllySpawn";

const area = { minX: 0, maxX: 1000, minY: 0, maxY: 1000 };
const wu = (n: number) => n;

describe("adventureAllySpawnSpots", () => {
  it("places allies beside the hero, not on top of it", () => {
    const [spot] = adventureAllySpawnSpots(
      { x: 500, y: 500 },
      1,
      wu,
      [],
      area,
      20,
    );
    expect(Math.hypot(spot!.x - 500, spot!.y - 500)).toBeGreaterThan(60);
  });

  it("skips spots inside props and keeps allies apart", () => {
    const props = [{ x: 428, y: 524, w: 40, h: 40 }];
    const spots = adventureAllySpawnSpots(
      { x: 500, y: 500 },
      2,
      wu,
      props,
      area,
      20,
    );
    expect(spots[0]).toEqual({ x: 572, y: 524 });
    expect(spots[1]).not.toEqual(spots[0]);
    expect(
      Math.hypot(spots[1]!.x - spots[0]!.x, spots[1]!.y - spots[0]!.y),
    ).toBeGreaterThanOrEqual(56);
  });

  it("stays inside the map and falls back to the hero when boxed in", () => {
    const edge = adventureAllySpawnSpots(
      { x: 10, y: 990 },
      1,
      wu,
      [],
      area,
      20,
    );
    // Every candidate is off the map, so the ally stays at the hero.
    expect(edge[0]).toEqual({ x: 10, y: 990 });
    const corner = adventureAllySpawnSpots(
      { x: 40, y: 960 },
      1,
      wu,
      [],
      area,
      20,
    );
    expect(corner[0]!.x).toBeGreaterThanOrEqual(20);
    expect(corner[0]!.y).toBeLessThanOrEqual(980);
    const wall = [{ x: 500, y: 500, w: 2000, h: 2000 }];
    expect(
      adventureAllySpawnSpots({ x: 500, y: 500 }, 1, wu, wall, area, 20),
    ).toEqual([{ x: 500, y: 500 }]);
  });

  it("scales offsets with the map scale", () => {
    const half = adventureAllySpawnSpots(
      { x: 500, y: 500 },
      1,
      (n) => n / 2,
      [],
      area,
      10,
    );
    expect(half[0]).toEqual({ x: 464, y: 512 });
  });
});

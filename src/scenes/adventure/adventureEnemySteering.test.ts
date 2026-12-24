import { describe, expect, it } from "vitest";
import {
  steerAdventureEnemy,
  type SteeringBounds,
} from "./adventureEnemySteering";

const bounds: SteeringBounds = { minX: 0, maxX: 500, minY: 0, maxY: 500 };

describe("steerAdventureEnemy", () => {
  it("stops when the target is on the source point", () => {
    expect(
      steerAdventureEnemy({
        from: { x: 10, y: 10 },
        to: { x: 10, y: 10 },
        radius: 10,
        speed: 100,
        bounds,
      }),
    ).toEqual({ vx: 0, vy: 0 });
  });

  it("chases straight at the target on an open field", () => {
    const v = steerAdventureEnemy({
      from: { x: 100, y: 100 },
      to: { x: 200, y: 100 },
      radius: 10,
      speed: 100,
      bounds,
    });
    expect(v.vx).toBeCloseTo(100);
    expect(v.vy).toBeCloseTo(0);
  });

  it("steers away from nearby props and ignores distant ones", () => {
    const base = {
      from: { x: 100, y: 100 },
      to: { x: 300, y: 100 },
      radius: 10,
      speed: 100,
      bounds,
    };
    const far = steerAdventureEnemy({
      ...base,
      obstacles: [{ x: 250, y: 250, w: 40, h: 40 }],
    });
    expect(far.vx).toBeCloseTo(100);
    const near = steerAdventureEnemy({
      ...base,
      obstacles: [{ x: 140, y: 100, w: 40, h: 40 }],
    });
    expect(near.vx).toBeLessThan(100);
    expect(Math.abs(near.vy)).toBeGreaterThan(0);
  });

  it("leaves a prop through each nearest face when its center is inside", () => {
    const inside = (x: number, y: number, tx: number, ty: number) =>
      steerAdventureEnemy({
        from: { x, y },
        to: { x: tx, y: ty },
        radius: 10,
        speed: 100,
        bounds,
        obstacles: [{ x: 100, y: 100, w: 100, h: 100 }],
      });
    const left = inside(55, 100, 1, 100);
    expect(left.vx).toBeLessThan(0);
    expect(left.vy).toBeCloseTo(0);
    const right = inside(145, 100, 199, 100);
    expect(right.vx).toBeGreaterThan(0);
    expect(right.vy).toBeCloseTo(0);
    const top = inside(100, 55, 100, 1);
    expect(top.vx).toBeCloseTo(0);
    expect(top.vy).toBeLessThan(0);
    const bottom = inside(100, 145, 100, 199);
    expect(bottom.vx).toBeCloseTo(0);
    expect(bottom.vy).toBeGreaterThan(0);
  });

  it("slides along a prop face when the target is behind it", () => {
    const up = steerAdventureEnemy({
      from: { x: 100, y: 80 },
      to: { x: 160, y: 20 },
      radius: 10,
      speed: 100,
      bounds,
      obstacles: [{ x: 100, y: 40, w: 80, h: 40 }],
    });
    expect(up.vy).toBeLessThan(0);
    expect(up.vx).toBeGreaterThan(0);
    const down = steerAdventureEnemy({
      from: { x: 100, y: 100 },
      to: { x: 100, y: 60 },
      radius: 10,
      speed: 100,
      bounds,
      obstacles: [{ x: 100, y: 70, w: 80, h: 20 }],
    });
    expect(down.vy).toBeLessThan(0);
    expect(Math.abs(down.vx)).toBeGreaterThan(0);
  });

  it("keeps away from nearby peers and handles coincident bodies", () => {
    const base = {
      from: { x: 100, y: 100 },
      to: { x: 200, y: 100 },
      radius: 10,
      speed: 100,
      bounds,
    };
    const far = steerAdventureEnemy({
      ...base,
      peers: [{ x: 400, y: 400, radius: 10 }],
    });
    expect(far.vx).toBeCloseTo(100);
    const near = steerAdventureEnemy({
      ...base,
      peers: [{ x: 112, y: 104, radius: 10 }],
    });
    expect(near.vx).toBeLessThan(100);
    expect(Math.abs(near.vy)).toBeGreaterThan(0);
    const coincident = steerAdventureEnemy({
      ...base,
      peers: [{ x: 100, y: 100, radius: 10 }],
    });
    expect(coincident.vx).toBeLessThan(100);
    expect(Math.abs(coincident.vy)).toBeGreaterThan(0);
  });

  it("steers away from every map edge", () => {
    const base = { to: { x: 250, y: 250 }, radius: 10, speed: 100 };
    const corner = steerAdventureEnemy({
      ...base,
      from: { x: 5, y: 5 },
      bounds: { minX: 0, maxX: 500, minY: 0, maxY: 500 },
    });
    expect(corner.vx).toBeGreaterThan(0);
    expect(corner.vy).toBeGreaterThan(0);
    const far = steerAdventureEnemy({
      ...base,
      from: { x: 495, y: 495 },
      bounds: { minX: 0, maxX: 500, minY: 0, maxY: 500 },
    });
    expect(far.vx).toBeLessThan(0);
    expect(far.vy).toBeLessThan(0);
  });
});

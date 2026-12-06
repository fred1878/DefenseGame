import { afterEach, describe, expect, it } from "vitest";
import { seedGameplay } from "../core/rng";
import { defensePlayerStart, pickWaveSpawnPoint } from "./defenseSpawns";
import { fakeScene } from "../test/fakeScene";

describe("defenseSpawns", () => {
  afterEach(() => {
    seedGameplay(null);
  });

  it("pins spawn Y in e2e mode", () => {
    const point = pickWaveSpawnPoint(true);
    expect(point.x).toBe(0);
    expect(point.y).toBeGreaterThan(0);
  });

  it("jitters spawn within the south band in production", () => {
    seedGameplay(3);
    const { registry } = fakeScene();
    const point = pickWaveSpawnPoint(false, registry as never);
    expect(Math.abs(point.x)).toBeLessThan(500);
    expect(point.y).toBeGreaterThan(0);
  });

  it("draws the jitter from the seeded gameplay stream", () => {
    const { registry } = fakeScene();
    seedGameplay(42);
    const first = pickWaveSpawnPoint(false, registry as never);
    seedGameplay(42);
    expect(pickWaveSpawnPoint(false, registry as never)).toEqual(first);
    seedGameplay(43);
    expect(pickWaveSpawnPoint(false, registry as never)).not.toEqual(first);
  });

  it("returns player origin for defense start", () => {
    expect(defensePlayerStart()).toEqual({ x: 0, y: 0 });
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  startDefenseSpawnPlan,
  startDefenseSpawnPlanWhenReady,
} from "./DefenseSpawnPlan";

const baseInput = () => ({
  scene: {} as never,
  store: {} as never,
  wave: undefined,
  endless: false,
  wavePlanner: false,
  progress: { spawned: 5, slain: 4, total: 9 },
  setSpawnPlanComplete: vi.fn(),
  spawnEnemyAt: vi.fn(),
  ensureEndlessSpawnCap: vi.fn(),
});

describe("startDefenseSpawnPlan", () => {
  it("zeroes the night counters because the scene instance is reused", () => {
    const input = baseInput();
    startDefenseSpawnPlan(input);
    expect(input.progress).toEqual({ spawned: 0, slain: 0, total: 0 });
    expect(input.setSpawnPlanComplete).toHaveBeenCalledWith(true);
  });

  it("does not complete a reverse siege that has no wave", () => {
    const input = { ...baseInput(), reverseSiege: true };
    startDefenseSpawnPlan(input);
    expect(input.setSpawnPlanComplete).toHaveBeenCalledWith(false);
  });

  it("tops up an endless run and marks the plan complete", () => {
    const input = { ...baseInput(), endless: true };
    startDefenseSpawnPlan(input);
    expect(input.ensureEndlessSpawnCap).toHaveBeenCalledOnce();
    expect(input.progress).toEqual({ spawned: 0, slain: 0, total: 0 });
  });
});

describe("startDefenseSpawnPlanWhenReady", () => {
  it("arms the plan in the same step when the field art and data are there", () => {
    const input = baseInput();
    const ensureReady = vi.fn(() => Promise.resolve());
    startDefenseSpawnPlanWhenReady(input, {
      isReady: () => true,
      ensureReady,
      onFailure: vi.fn(),
    });
    expect(ensureReady).not.toHaveBeenCalled();
    expect(input.progress).toEqual({ spawned: 0, slain: 0, total: 0 });
  });

  it("waits for the load an early night start skipped, then arms it", async () => {
    const input = { ...baseInput(), endless: true };
    let land: () => void = () => {};
    startDefenseSpawnPlanWhenReady(input, {
      isReady: () => false,
      ensureReady: () =>
        new Promise<void>((resolve) => {
          land = resolve;
        }),
      onFailure: vi.fn(),
    });
    // Nothing spawns into the half-loaded run.
    expect(input.ensureEndlessSpawnCap).not.toHaveBeenCalled();
    expect(input.progress).toEqual({ spawned: 5, slain: 4, total: 9 });

    land();
    await Promise.resolve();
    expect(input.ensureEndlessSpawnCap).toHaveBeenCalledOnce();
    expect(input.progress).toEqual({ spawned: 0, slain: 0, total: 0 });
  });

  it("reports a failed load instead of spawning without art", async () => {
    const input = baseInput();
    const onFailure = vi.fn();
    const error = new Error("Failed to load asset: enemy_grunt_idle");
    startDefenseSpawnPlanWhenReady(input, {
      isReady: () => false,
      ensureReady: () => Promise.reject(error),
      onFailure,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(onFailure).toHaveBeenCalledWith(error);
    expect(input.setSpawnPlanComplete).not.toHaveBeenCalled();
    expect(input.progress).toEqual({ spawned: 5, slain: 4, total: 9 });
  });
});

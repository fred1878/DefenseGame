import { describe, expect, it, vi } from "vitest";
import { startDefenseSpawnPlan } from "./DefenseSpawnPlan";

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

  it("tops up an endless run and marks the plan complete", () => {
    const input = { ...baseInput(), endless: true };
    startDefenseSpawnPlan(input);
    expect(input.ensureEndlessSpawnCap).toHaveBeenCalledOnce();
    expect(input.progress).toEqual({ spawned: 0, slain: 0, total: 0 });
  });
});

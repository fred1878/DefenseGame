import { describe, expect, it, vi } from "vitest";
import { setShowEnemyPaths } from "../../debug/DebugState";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DefenseDebugOverlays } from "./DefenseDebugOverlays";
import type { DefenseRunState } from "./DefenseRunState";

describe("DefenseDebugOverlays without allies", () => {
  it("draws the paths with no ally hold lines when the run has no allies", () => {
    const scene = fakeScene();
    setShowEnemyPaths(scene.registry as never, true);
    const run = {
      player: { sprite: { x: 0, y: 0 } },
      enemies: [],
      projectiles: [],
      enemyProjectiles: [],
      obstacleBlockers: [],
      enemyPathGoals: new Map(),
      allies: undefined,
      focusTapFlash: null,
      stick: { getDebugLayout: () => ({ excludeZones: [] }) },
      targeting: { isPointerOverUi: () => false },
    } as unknown as DefenseRunState;
    const overlays = new DefenseDebugOverlays({
      scene: asScene(scene),
      run,
      navGrid: () => ({}) as never,
      wu: (n: number) => n,
      registerWorldDraw: vi.fn(),
      registerUiDraw: vi.fn(),
    });

    // Reading `allies.holdLines()` on an absent list would throw; the fallback
    // must let the whole debug pass run with no ally lines.
    expect(() => overlays.draw(16)).not.toThrow();
    expect(run.focusTapFlash).toBeNull();
  });
});

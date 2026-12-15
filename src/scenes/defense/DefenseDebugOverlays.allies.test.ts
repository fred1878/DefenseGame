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

  it("reads the breach structure footprint while drawing enemy paths", () => {
    const scene = fakeScene();
    setShowEnemyPaths(scene.registry as never, true);
    const get = vi.fn((uid: string) =>
      uid === "wall" ? { rect: { x: 10, y: 20, w: 30, h: 40 } } : undefined,
    );
    const run = {
      player: { sprite: { x: 0, y: 0 } },
      enemies: [
        {
          id: "e1",
          damageable: { alive: true },
          sprite: { x: 1, y: 2 },
          nav: { breach: { uid: "wall" }, path: [], pathIndex: 0 },
        },
      ],
      projectiles: [],
      enemyProjectiles: [],
      obstacleBlockers: [],
      enemyPathGoals: new Map([["e1", { targetKind: "wall", x: 10, y: 20 }]]),
      allies: undefined,
      structures: { get },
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

    expect(() => overlays.draw(16)).not.toThrow();
    expect(get).toHaveBeenCalledWith("wall");
  });
});

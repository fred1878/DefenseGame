import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { playerTuning } from "../../config/player";
import type { EnemyInstance } from "../../entities/Enemy";
import type { Player } from "../../entities/Player";
import { buildNavGrid, type NavGrid } from "../../pathfinding/grid";
import {
  DefenseTargeting,
  type DefenseTargetingHost,
} from "./DefenseTargeting";

function enemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    sprite: { x, y, displayWidth: 10 },
    damageable: { alive: true },
  } as unknown as EnemyInstance;
}

function host(
  enemies: EnemyInstance[],
  hits: Phaser.GameObjects.GameObject[],
  blockers: Phaser.GameObjects.GameObject[],
  navGrid?: () => NavGrid,
): DefenseTargetingHost {
  const scale = { width: 540, height: 1200 };
  return {
    scene: { scale } as unknown as Phaser.Scene,
    registry: {} as Phaser.Data.DataManager,
    scale: scale as unknown as Phaser.Scale.ScaleManager,
    input: {
      hitTestPointer: () => hits,
    } as unknown as Phaser.Input.InputPlugin,
    player: { sprite: { x: 0, y: 0 } } as unknown as Player,
    navGrid,
    getEnemies: () => enemies,
    targetIndicator: {
      attachTo: vi.fn(),
      detach: vi.fn(),
      updateWorldPosition: vi.fn(),
    } as never,
    uiBlockers: blockers,
    safe: { top: 0, bottom: 0, left: 0, right: 0 },
    wu: (v) => v,
  };
}

describe("DefenseTargeting nearest pick", () => {
  it("keeps the first enemy when the next one is farther away", () => {
    const r = playerTuning().targetTapRadiusWu;
    const t = new DefenseTargeting(
      host([enemy("near", 1, 0), enemy("far", r * 0.9, 0)], [], []),
    );

    t.trySelectEnemyAt(0, 0);

    expect(t.focusEnemyId).toBe("near");
  });
});

describe("DefenseTargeting structure sight", () => {
  it("does not pick, focus or face an enemy behind a solid structure", () => {
    // Solid block over x 40..80, y -20..20; player at (0, 0).
    const grid = buildNavGrid(
      [{ x: 60, y: 0, w: 40, h: 40 }],
      20,
      0,
      undefined,
      undefined,
      { minX: -100, minY: -100, maxX: 200, maxY: 100 },
    );
    const hidden = enemy("hidden", 120, 0);
    const seen = enemy("seen", 0, 60);
    const t = new DefenseTargeting(host([hidden, seen], [], [], () => grid));

    t.trySelectEnemyAt(hidden.sprite.x, hidden.sprite.y);
    expect(t.focusEnemyId).toBeNull();
    t.setFocusEnemy("hidden");
    expect(t.facingTarget("ranged", true)).toEqual({ x: 0, y: 60 });
    expect(t.nearestEnemyForMode("ranged")).toEqual({ x: 0, y: 60 });
  });
});

describe("DefenseTargeting UI blockers", () => {
  it("does not treat a plain blocker as a container of the hit", () => {
    const hit = {} as Phaser.GameObjects.GameObject;
    const blocker = {} as Phaser.GameObjects.GameObject;
    const t = new DefenseTargeting(host([], [hit], [blocker]));

    expect(t.isPointerOverUi({ x: 10, y: 600 } as Phaser.Input.Pointer)).toBe(
      false,
    );
  });
});

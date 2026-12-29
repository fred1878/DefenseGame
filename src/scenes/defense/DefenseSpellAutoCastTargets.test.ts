import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import { buildNavGrid } from "../../pathfinding/grid";
import { defenseGroundAimEnemies } from "./DefenseSpellAutoCastTargets";

function enemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    sprite: { x, y, displayWidth: 10 },
    damageable: { alive: true },
  } as unknown as EnemyInstance;
}

describe("defenseGroundAimEnemies", () => {
  it("marks an enemy hidden by a solid structure as not alive", () => {
    // Solid block over x 20..40, y -20..20; player at (10, 0).
    const grid = buildNavGrid(
      [{ x: 30, y: 0, w: 20, h: 40 }],
      20,
      0,
      undefined,
      undefined,
      { minX: 0, minY: -50, maxX: 100, maxY: 50 },
    );
    const host = {
      enemies: [enemy("near", 10, 20), enemy("behind", 80, 0)],
      player: { sprite: { x: 10, y: 0 } },
      sightGrid: () => grid,
    };

    const rows = defenseGroundAimEnemies(host as never);

    expect(rows.map((r) => [r.id, r.alive])).toEqual([
      ["near", true],
      ["behind", false],
    ]);
  });
});

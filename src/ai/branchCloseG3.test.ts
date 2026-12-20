import { describe, expect, it } from "vitest";
import { DEFENSE_MAP, northWallApproachY } from "../config";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import { useDefenseMap } from "../test/defenseMapFixture";
import { buildNavGrid } from "../pathfinding/grid";
import {
  createEnemyNav,
  enemyGoalPathFind,
  sapperTurretGoalIfShorterPath,
  wallSpotSpacingPx,
  wallStandGoal,
  wallTargetPoint,
} from "./brainShared";

useDefenseMap();

describe("brainShared branch closure", () => {
  it("does not count a wall ally far behind the approach line", () => {
    const wallY = northWallApproachY();
    const spacing = wallSpotSpacingPx();
    const goal = wallStandGoal(createEnemyNav(), 0, 200, undefined, [
      { x: 0, y: wallY + spacing * 3 },
    ]);

    expect(goal).toEqual(wallTargetPoint(0, 200));
  });

  it("leaves structures as walls when the breach profile is absent", () => {
    const grid = buildNavGrid([], DEFENSE_MAP.cellSize);
    grid.breach = {
      uids: ["t"],
      profileFor: () => undefined,
      hysteresis: 0.75,
      committedDiscount: 0.5,
    };
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "grunt",
    });
    const nav = createEnemyNav();

    const result = enemyGoalPathFind(nav, grid, enemy, 0, 0, 0, -160);

    expect(result.reachedGoal).toBe(true);
    expect(nav.breach).toBeNull();
  });

  it("treats an unreachable path as infinite cost", () => {
    const grid = buildNavGrid([], 16, 0);
    grid.blocked.fill(1);
    grid.solidBlocked?.fill(1);
    grid.staticBlocked?.fill(1);
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });
    enemy.sprite.x = 0;
    enemy.sprite.y = 0;

    const pick = sapperTurretGoalIfShorterPath(
      createEnemyNav(),
      grid,
      enemy,
      0,
      0,
      0,
      -160,
      [{ uid: "t", breakId: 1, rect: { x: 200, y: 0, w: 16, h: 16 } }],
    );

    expect(pick).toBeNull();
  });
});

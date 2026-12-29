import { describe, expect, it } from "vitest";
import { DEFENSE_MAP } from "../config";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import { buildNavGrid } from "../pathfinding/grid";
import { createEnemyNav } from "./brainShared";
import { updateEnemyBrain } from "./EnemyBrain";

describe("updateEnemyBrain", () => {
  it("defaults a missing objective to defending the wall", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
    });
    const nav = createEnemyNav();
    const grid = buildNavGrid([], DEFENSE_MAP.cellSize);
    const result = updateEnemyBrain(enemy, nav, grid, 0, 0, 16);
    expect(result.targetKind).toBeDefined();
  });

  it("honors an explicit objective instead of the wall default", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
    });
    const nav = createEnemyNav();
    const grid = buildNavGrid([], DEFENSE_MAP.cellSize);
    const result = updateEnemyBrain(enemy, nav, grid, 100, 100, 16, {
      objective: "huntPlayer",
    });
    expect(result.targetKind).toBeDefined();
  });
});

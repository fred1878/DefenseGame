import { beforeEach, describe, expect, it } from "vitest";
import { enemyTally, recordEnemyAlive, resetEnemyTally } from "./enemyTally";

describe("enemyTally branch closure", () => {
  beforeEach(resetEnemyTally);

  it("ignores zero and negative alive time", () => {
    recordEnemyAlive("grunt", 0);
    recordEnemyAlive("grunt", -5);

    expect(enemyTally()).toEqual({});

    recordEnemyAlive("grunt", 1);
    expect(enemyTally().grunt?.aliveSec).toBe(0.001);
  });
});

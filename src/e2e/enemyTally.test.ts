import { beforeEach, describe, expect, it } from "vitest";
import {
  enemyTally,
  recordEnemyAlive,
  recordEnemyChildSpawned,
  recordEnemyPlayerHit,
  recordEnemySpawned,
  recordEnemyWallHit,
  resetEnemyTally,
} from "./enemyTally";

describe("enemyTally", () => {
  beforeEach(() => resetEnemyTally());

  it("counts bodies, hits and wall damage by enemy id", () => {
    recordEnemySpawned("grunt", "e1");
    recordEnemySpawned("grunt", "e2");
    recordEnemyPlayerHit("e1", 7);
    recordEnemyPlayerHit("e1", 3);
    recordEnemyPlayerHit("e2", 0);
    recordEnemyWallHit("grunt", 12);
    recordEnemyWallHit("grunt", 0);
    recordEnemyAlive("grunt", 500);
    expect(enemyTally()).toEqual({
      grunt: {
        spawned: 2,
        hits: 2,
        playerDamage: 10,
        wallDamage: 12,
        aliveSec: 0.5,
      },
    });
  });

  it("attributes a hit through the instance that spawned", () => {
    recordEnemySpawned("sentry_archer", "e7");
    recordEnemyPlayerHit("e7", 4);
    recordEnemyPlayerHit("gone", 99);
    const t = enemyTally();
    expect(t.sentry_archer!.playerDamage).toBe(4);
    expect(t.gone).toBeUndefined();
  });

  it("keeps a pooled shell's new id on the same enemy", () => {
    recordEnemySpawned("grunt", "e1");
    recordEnemySpawned("grunt", "e2");
    recordEnemyPlayerHit("e2", 5);
    expect(enemyTally().grunt).toEqual({
      spawned: 2,
      hits: 1,
      playerDamage: 5,
      wallDamage: 0,
      aliveSec: 0,
    });
  });

  it("attributes a split child's hits without counting it as a body", () => {
    recordEnemySpawned("splitter_t2", "e1");
    recordEnemyChildSpawned("splitter_t2", "e2");
    recordEnemyPlayerHit("e2", 4);
    expect(enemyTally().splitter_t2).toEqual({
      spawned: 1,
      hits: 1,
      playerDamage: 4,
      wallDamage: 0,
      aliveSec: 0,
    });
  });

  it("returns a copy and clears on reset", () => {
    recordEnemySpawned("grunt", "e1");
    const t = enemyTally();
    t.grunt!.spawned = 0;
    expect(enemyTally().grunt!.spawned).toBe(1);
    resetEnemyTally();
    expect(enemyTally()).toEqual({});
  });
});

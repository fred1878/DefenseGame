import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "./Enemy";
import {
  enemyInSnare,
  healerRangePx,
  pickClosestEnemy,
  pickTankIntercept,
  trapperSnareRadiusPx,
  woundedInHealRange,
} from "./contractAllyRoles";

function enemy(id: string, x: number, y: number, alive = true): EnemyInstance {
  return {
    id,
    sprite: { x, y },
    damageable: { alive, hp: 10, maxHp: 10 },
  } as unknown as EnemyInstance;
}

describe("contractAllyRoles", () => {
  it("picks the closest living enemy inside the range", () => {
    const from = { x: 0, y: 0 };
    expect(
      pickClosestEnemy(
        from,
        [enemy("dead", 1, 0, false), enemy("far", 40, 0), enemy("near", 10, 0)],
        50,
      )?.id,
    ).toBe("near");
    expect(pickClosestEnemy(from, [enemy("far", 80, 0)], 50)).toBeUndefined();
  });

  it("lets a tank intercept the enemy closest to the hero", () => {
    expect(
      pickTankIntercept(
        { x: 0, y: 0 },
        [enemy("hero-side", 12, 0), enemy("far", 90, 0)],
        40,
      )?.id,
    ).toBe("hero-side");
  });

  it("lists wounded living bodies inside heal range", () => {
    const wounded = woundedInHealRange(
      { x: 0, y: 0 },
      [
        {
          x: 10,
          y: 0,
          damageable: {
            id: "hero",
            hp: 4,
            maxHp: 10,
            alive: true,
            team: "player",
          },
        },
        {
          x: 10,
          y: 0,
          damageable: {
            id: "full",
            hp: 10,
            maxHp: 10,
            alive: true,
            team: "ally",
          },
        },
        {
          x: 10,
          y: 0,
          damageable: {
            id: "dead",
            hp: 0,
            maxHp: 10,
            alive: false,
            team: "ally",
          },
        },
        {
          x: 80,
          y: 0,
          damageable: {
            id: "far",
            hp: 1,
            maxHp: 10,
            alive: true,
            team: "ally",
          },
        },
      ],
      20,
    );
    expect(wounded.map((row) => row.damageable.id)).toEqual(["hero"]);
  });

  it("scales kit ranges and tests snare overlap", () => {
    expect(
      healerRangePx(
        { healAmount: 1, healIntervalMs: 1, healRangeWu: 12 },
        (n) => n * 2,
      ),
    ).toBe(24);
    expect(
      trapperSnareRadiusPx(
        {
          snareRadiusWu: 10,
          snareSlowPct: 0.2,
          snareSlowMs: 1,
          snareCooldownMs: 1,
          snareLifeMs: 1,
          maxSnares: 1,
        },
        (n) => n * 3,
      ),
    ).toBe(30);
    expect(enemyInSnare({ x: 3, y: 0 }, { x: 0, y: 0 }, 4)).toBe(true);
    expect(enemyInSnare({ x: 9, y: 0 }, { x: 0, y: 0 }, 4)).toBe(false);
  });
});

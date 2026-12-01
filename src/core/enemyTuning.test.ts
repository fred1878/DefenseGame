import { describe, expect, it } from "vitest";
import { requireMeleeChaseStandoffWu, resolveEnemyCombat } from "./enemyTuning";
import { ConfigLoadError } from "./data/configValidation";
import {
  assertEnemyResolvedCombat,
  normalizeEnemyRow,
} from "./data/normalizeEnemy";
import type { EnemyDef } from "./data/DataStore";
import { shippedEnemyCombat } from "../test/shippedEnemyCombat";
import {
  testJavelineerCombat,
  testMeleeCombat,
  testWallCombat,
} from "../test/fixtures/inlineCombat";

describe("resolveEnemyCombat", () => {
  it("requires a full combat block — no defaults merge", () => {
    const tuned = resolveEnemyCombat(
      "meleeChaser",
      shippedEnemyCombat("grunt"),
      "grunt",
    );
    expect(tuned.wall.damage).toBeGreaterThan(0);
    expect(tuned.melee!.triggerRangeWu).toBeGreaterThanOrEqual(
      tuned.melee!.rangeWu,
    );
    expect(tuned.arrowRain).toBeUndefined();
  });

  it("uses only authored wall fields", () => {
    const combat = {
      ...shippedEnemyCombat("grunt"),
      wall: { damage: 9, triggerRangeWu: 42, hitRangeWu: 34 },
    };
    const tuned = resolveEnemyCombat("meleeChaser", combat, "grunt");
    expect(tuned.wall.damage).toBe(9);
    expect(tuned.wall.triggerRangeWu).toBe(42);
  });

  it("passes authored melee triggerRangeWu and range unchanged", () => {
    const base = shippedEnemyCombat("grunt");
    const tuned = resolveEnemyCombat(
      "meleeChaser",
      {
        ...base,
        melee: {
          ...base.melee!,
          triggerRangeWu: 30,
          rangeWu: 20,
        },
      },
      "grunt",
    );
    expect(tuned.melee!.triggerRangeWu).toBe(30);
    expect(tuned.melee!.rangeWu).toBe(20);
  });

  it("attaches behavior-specific tables when behavior matches", () => {
    const arrow = resolveEnemyCombat(
      "arrowRainArcher",
      shippedEnemyCombat("arrow_rain_archer"),
      "arrow_rain_archer",
    );
    expect(arrow.arrowRain).toBeDefined();
    expect(arrow.arrowRain!.maxTicks).toBeGreaterThan(0);

    const jav = resolveEnemyCombat(
      "javelineer",
      {
        wall: testWallCombat,
        javelineer: { ...testJavelineerCombat, maxRangeWu: 210 },
      },
      "inline_javelineer",
    );
    expect(jav.javelineer?.maxRangeWu).toBe(210);
    expect(jav.javelineer?.minRangeWu).toBe(testJavelineerCombat.minRangeWu);
  });

  it("requires meleeChaseStandoffWu for melee chaser behaviors only", () => {
    const tuned = resolveEnemyCombat(
      "meleeChaser",
      { wall: testWallCombat, melee: testMeleeCombat },
      "inline_grunt",
    );
    expect(tuned.melee!.meleeChaseStandoffWu).toBe(
      testMeleeCombat.meleeChaseStandoffWu,
    );

    expect(() =>
      resolveEnemyCombat(
        "meleeChaser",
        {
          wall: testWallCombat,
          melee: {
            triggerRangeWu: 72,
            rangeWu: 68,
            arcDeg: 70,
            windupMs: 160,
            activeMs: 150,
            recoveryMs: 300,
            cooldownMs: 350,
            fxStartMs: 160,
            fxRecycleOnDeath: true,
            vfxDisplayW: 112,
            vfxDisplayH: 112,
            vfxOffsetWu: 26,
            attackMovement: {
              windupMul: 0,
              activeMul: 0,
              recoveryMul: 0,
            },
          },
        },
        "inline_grunt",
      ),
    ).toThrow(ConfigLoadError);
  });

  it("resolves authored ranged and charge damage", () => {
    const jav = resolveEnemyCombat(
      "javelineer",
      {
        ...shippedEnemyCombat("javelineer"),
        javelineer: {
          ...shippedEnemyCombat("javelineer").javelineer!,
          damage: 14,
        },
      },
      "javelineer",
    );
    expect(jav.javelineer?.damage).toBe(14);
    const archer = resolveEnemyCombat(
      "stationaryRanged",
      {
        ...shippedEnemyCombat("sentry_archer"),
        stationaryRanged: {
          ...shippedEnemyCombat("sentry_archer").stationaryRanged!,
          damage: 11,
        },
      },
      "sentry_archer",
    );
    expect(archer.stationaryRanged?.damage).toBe(11);
    const charger = resolveEnemyCombat(
      "charger",
      {
        ...shippedEnemyCombat("charger"),
        charger: {
          ...shippedEnemyCombat("charger").charger!,
          chargeDamage: 40,
        },
      },
      "charger",
    );
    expect(charger.charger?.chargeDamage).toBe(40);
  });
});

describe("normalizeEnemyRow", () => {
  it("requires hp, speed, damage type, weight, and combat", () => {
    expect(() =>
      normalizeEnemyRow("grunt", {
        behavior: "meleeChaser",
        textureKey: "enemy_grunt",
        hp: 10,
        speedWu: 50,
        damage: 5,
        damageType: "impact",
        bodyRadiusWu: 28,
        weight: 100,
        challengeRating: 1,
        combat: shippedEnemyCombat("grunt"),
      }),
    ).not.toThrow();
    expect(() =>
      normalizeEnemyRow("bad", {
        behavior: "meleeChaser",
        textureKey: "x",
      }),
    ).toThrow(ConfigLoadError);
  });

  it("derives displayName from id when omitted", () => {
    const row = normalizeEnemyRow("arrow_rain_archer", {
      hp: 1,
      speedWu: 1,
      damage: 1,
      damageType: "impact",
      bodyRadiusWu: 14,
      weight: 100,
      challengeRating: 4,
      behavior: "arrowRainArcher",
      textureKey: "enemy_arrow_rain_archer",
      combat: shippedEnemyCombat("arrow_rain_archer"),
    });
    expect(row.displayName).toBe("Arrow Rain Archer");
  });

  it("assertEnemyResolvedCombat requires resolved ranged and charge damage", () => {
    const melee: EnemyDef = normalizeEnemyRow("grunt", {
      behavior: "meleeChaser",
      textureKey: "enemy_grunt",
      hp: 10,
      speedWu: 50,
      damage: 5,
      damageType: "impact",
      bodyRadiusWu: 28,
      weight: 100,
      challengeRating: 1,
      combat: shippedEnemyCombat("grunt"),
    });
    expect(() => assertEnemyResolvedCombat("grunt", melee)).not.toThrow();
    const charger: EnemyDef = normalizeEnemyRow("charger", {
      behavior: "charger",
      textureKey: "enemy_charger",
      hp: 10,
      speedWu: 50,
      damage: 20,
      damageType: "impact",
      bodyRadiusWu: 21,
      weight: 100,
      challengeRating: 6,
      combat: shippedEnemyCombat("charger"),
    });
    expect(() => assertEnemyResolvedCombat("charger", charger)).not.toThrow();
  });

  it("assertEnemyResolvedCombat requires meleeChaseStandoffWu for melee chasers", () => {
    const broken = {
      ...shippedEnemyCombat("grunt"),
      melee: { ...shippedEnemyCombat("grunt").melee! },
    };
    delete (broken.melee as { meleeChaseStandoffWu?: number })
      .meleeChaseStandoffWu;
    const missing: EnemyDef = normalizeEnemyRow("grunt", {
      behavior: "meleeChaser",
      textureKey: "enemy_grunt",
      hp: 10,
      speedWu: 50,
      damage: 5,
      damageType: "impact",
      bodyRadiusWu: 28,
      weight: 100,
      challengeRating: 1,
      combat: broken,
    });
    expect(() => assertEnemyResolvedCombat("grunt", missing)).toThrow(
      ConfigLoadError,
    );
  });
});

describe("requireMeleeChaseStandoffWu leftover branches", () => {
  it("throws for a non-chase behavior and when the field is missing", () => {
    expect(() =>
      requireMeleeChaseStandoffWu({ meleeChaseStandoffWu: 4 }, "lobber", "x"),
    ).toThrow(ConfigLoadError);
    expect(() =>
      requireMeleeChaseStandoffWu({}, "meleeChaser", "grunt"),
    ).toThrow(/meleeChaseStandoffWu/);
  });
});

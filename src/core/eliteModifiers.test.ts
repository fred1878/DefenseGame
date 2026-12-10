import { describe, expect, it } from "vitest";
import {
  ELITE_MODIFIERS,
  applyEliteModifier,
  eliteDisplayName,
  eliteModifierDef,
  pickEliteModifier,
} from "./eliteModifiers";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import type { EnemyDef } from "./data/DataStore";

function def(over: Partial<EnemyDef> = {}): EnemyDef {
  return {
    hp: 100,
    speedWu: 50,
    damage: 5,
    damageType: "impact",
    weight: 100,
    challengeRating: 1,
    behavior: "meleeChaser",
    textureKey: "enemy_grunt",
    displayName: "Grunt",
    bodyRadiusWu: 10,
    combat: {},
    ...over,
  } as EnemyDef;
}

describe("elite modifiers", () => {
  it("gives a group the same modifier for the same key", () => {
    const a = pickEliteModifier("enemy_grunt|2|1");
    expect(pickEliteModifier("enemy_grunt|2|1")).toBe(a);
    expect(["armored", "swift", "volatile"]).toContain(a);
  });

  it("defines the three implemented levers", () => {
    expect(ELITE_MODIFIERS.armored.damageTakenMul).toBe(0.75);
    expect(ELITE_MODIFIERS.swift.speedMul).toBe(1.2);
    expect(ELITE_MODIFIERS.volatile.deathBlast?.damage).toBeGreaterThan(0);
    expect(eliteModifierDef(undefined)).toBeUndefined();
    expect(eliteModifierDef("swift")?.name).toBe("Swift");
  });

  it("applies speed and armour, and clears both on the next spawn", () => {
    const enemy = mockEnemyInstance({ behavior: "meleeChaser" });

    applyEliteModifier(enemy, def({ elite: true, eliteModifier: "swift" }));
    expect(enemy.speedWu).toBe(60);
    expect(enemy.damageable.damageTakenMult).toBeUndefined();

    applyEliteModifier(enemy, def({ elite: true, eliteModifier: "armored" }));
    expect(enemy.speedWu).toBe(50);
    expect(enemy.damageable.damageTakenMult).toBe(0.75);

    // A pooled shell that spawns as a plain enemy keeps no bonus.
    applyEliteModifier(enemy, def());
    expect(enemy.speedWu).toBe(50);
    expect(enemy.damageable.damageTakenMult).toBeUndefined();
  });

  it("names the elite with its modifier", () => {
    expect(eliteDisplayName("Grunt", "armored")).toBe("Elite Armored Grunt");
  });
});

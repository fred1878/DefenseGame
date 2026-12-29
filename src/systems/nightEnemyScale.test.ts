import { describe, expect, it } from "vitest";
import type { EnemyDef } from "../core/data/DataStore";
import { createNewSave } from "../core/save/GameState";
import { shippedEnemyCombat } from "../test/shippedEnemyCombat";
import { NEUTRAL_NIGHT_MODS } from "./applyNightBuffMods";
import {
  enemyFamilyId,
  nightEnemyDamageMul,
  NIGHT_ENEMY_WEAK_MUL,
  scaleNightEnemyDef,
} from "./nightEnemyScale";

const grunt: EnemyDef = {
  behavior: "meleeChaser",
  hp: 20,
  speedWu: 60,
  damage: 10,
  damageType: "impact",
  weight: 100,
  challengeRating: 1,
  textureKey: "enemy_grunt",
  displayName: "Grunt",
  bodyRadiusWu: 14,
  combat: shippedEnemyCombat("grunt"),
};

describe("nightEnemyScale", () => {
  it("strips a tier suffix from the family id", () => {
    expect(enemyFamilyId("splitter_t3")).toBe("splitter");
    expect(enemyFamilyId("grunt")).toBe("grunt");
  });

  it("weakens swarm families and resists plague casters", () => {
    const save = createNewSave();
    const swarm = {
      ...NEUTRAL_NIGHT_MODS,
      swarmDamageMul: NIGHT_ENEMY_WEAK_MUL,
    };
    expect(nightEnemyDamageMul("grunt", save, swarm)).toBe(1);
    expect(nightEnemyDamageMul("splitter_t2", save, swarm)).toBe(
      NIGHT_ENEMY_WEAK_MUL,
    );
    const plagued = { ...save, permanents: ["resist_plague"] };
    expect(nightEnemyDamageMul("caster", plagued, NEUTRAL_NIGHT_MODS)).toBe(
      NIGHT_ENEMY_WEAK_MUL,
    );
    expect(nightEnemyDamageMul("shaman", plagued, swarm)).toBeCloseTo(
      NIGHT_ENEMY_WEAK_MUL * NIGHT_ENEMY_WEAK_MUL,
    );
    expect(nightEnemyDamageMul("grunt", plagued, NEUTRAL_NIGHT_MODS)).toBe(1);
  });

  it("scales damage only when a multiplier applies", () => {
    const save = createNewSave();
    expect(scaleNightEnemyDef(grunt, "grunt", save, NEUTRAL_NIGHT_MODS)).toBe(
      grunt,
    );
    const swarm = {
      ...NEUTRAL_NIGHT_MODS,
      swarmDamageMul: NIGHT_ENEMY_WEAK_MUL,
    };
    const scaled = scaleNightEnemyDef(grunt, "fast_sapper", save, swarm);
    expect(scaled.damage).toBe(8);
    expect(scaled.hp).toBe(grunt.hp);
  });
});

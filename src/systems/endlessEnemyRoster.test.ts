import { describe, expect, it } from "vitest";
import { DataStore } from "../core/data/DataStore";
import { shippedEnemyCombat } from "../test/shippedEnemyCombat";
import {
  enemyTierBaseId,
  listPlayableDefenseEnemyIds,
} from "./endlessEnemyRoster";

describe("listPlayableDefenseEnemyIds", () => {
  it("returns sorted ids referenced by waves", () => {
    const store = new DataStore();
    store.enemies = {
      grunt: {
        hp: 1,
        speedWu: 1,
        damage: 1,
        damageType: "impact" as const,
        weight: 100,
        behavior: "meleeChaser",
        textureKey: "enemy_grunt",
        displayName: "Grunt",
        challengeRating: 1,
        bodyRadiusWu: 28,
        combat: shippedEnemyCombat("grunt"),
      },
      unused: {
        hp: 1,
        speedWu: 1,
        damage: 1,
        damageType: "impact" as const,
        weight: 100,
        behavior: "meleeChaser",
        textureKey: "enemy_unused",
        displayName: "Unused",
        challengeRating: 1,
        bodyRadiusWu: 14,
        combat: shippedEnemyCombat("grunt"),
      },
    };
    store.waves = {
      "1": {
        rewardGold: 1,
        groups: [
          { atMs: 0, enemyId: "grunt", count: 1, intervalMs: 0 },
          { atMs: 0, enemyId: "grunt", count: 1, intervalMs: 0 },
        ],
      },
    };
    expect(listPlayableDefenseEnemyIds(store)).toEqual(["grunt"]);
  });

  it("skips unknown wave ids and sorts by id when a name is missing", () => {
    const store = new DataStore();
    const base = {
      hp: 1,
      speedWu: 1,
      damage: 1,
      damageType: "impact" as const,
      weight: 100,
      behavior: "meleeChaser" as const,
      textureKey: "enemy_grunt",
      challengeRating: 1,
      bodyRadiusWu: 28,
      combat: shippedEnemyCombat("grunt"),
    };
    store.enemies = {
      zebra: { ...base, displayName: "Zebra" },
      ape: { ...base, textureKey: "enemy_ape", displayName: "Ape" },
      cat: { ...base, textureKey: "enemy_cat", displayName: "Cat" },
    };
    delete (store.enemies.ape as { displayName?: string }).displayName;
    store.waves = {
      "1": {
        rewardGold: 1,
        groups: [
          { atMs: 0, enemyId: "zebra", count: 1, intervalMs: 0 },
          { atMs: 0, enemyId: "ape", count: 1, intervalMs: 0 },
          { atMs: 0, enemyId: "cat", count: 1, intervalMs: 0 },
          { atMs: 0, enemyId: "missing", count: 1, intervalMs: 0 },
        ],
      },
    };
    expect(listPlayableDefenseEnemyIds(store)).toEqual(["ape", "cat", "zebra"]);
  });

  it("keeps a line's tier rows under the base body", () => {
    const store = new DataStore();
    const base = {
      hp: 1,
      speedWu: 1,
      damage: 1,
      weight: 100,
      behavior: "meleeChaser" as const,
      textureKey: "enemy_grunt",
      damageType: "impact" as const,
      challengeRating: 1,
      bodyRadiusWu: 28,
      combat: shippedEnemyCombat("grunt"),
    };
    store.enemies = {
      reaver: { ...base, displayName: "Reaver" },
      grunt_t3: { ...base, displayName: "Grunt Champion" },
      grunt: { ...base, displayName: "Grunt" },
      grunt_t2: { ...base, displayName: "Grunt Veteran" },
      reaver_t2: { ...base, displayName: "Reaver Elite" },
    };
    store.waves = {
      "1": {
        rewardGold: 1,
        groups: Object.keys(store.enemies).map((enemyId) => ({
          atMs: 0,
          enemyId,
          count: 1,
          intervalMs: 0,
        })),
      },
    };
    expect(listPlayableDefenseEnemyIds(store)).toEqual([
      "grunt",
      "grunt_t2",
      "grunt_t3",
      "reaver",
      "reaver_t2",
    ]);
  });

  it("reports the base line of a tier id", () => {
    expect(enemyTierBaseId("grunt_t2")).toBe("grunt");
    expect(enemyTierBaseId("grunt")).toBeUndefined();
  });
});

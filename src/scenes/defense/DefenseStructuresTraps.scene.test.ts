import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

const ROW = 15;

function trapSave(base: SaveGame): SaveGame {
  const cfg = getStructuresConfig();
  const mk = (
    uid: string,
    typeId: "spike_trap" | "tar_pit" | "powder_keg",
    x: number,
  ) => {
    const l = cfg.types[typeId].levels[0]!;
    return {
      uid,
      typeId,
      tileX: x,
      tileY: ROW,
      level: 1,
      hp: l.hp,
      ...(l.charges === undefined ? {} : { charges: l.charges }),
    };
  };
  return {
    ...base,
    defense: {
      structures: [
        mk("spike", "spike_trap", 0),
        mk("tar", "tar_pit", 4),
        mk("keg", "powder_keg", 8),
      ],
      layouts: [],
    },
  };
}

describe("traps in a night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  const state = (uid: string) =>
    e2e.structureStates().find((s) => s.uid === uid)!;
  const spawnOn = (uid: string, dx = 0) => {
    const s = state(uid);
    defense.spawnEnemyAt(s.x + dx, s.y, undefined, "grunt", 5000);
    return defense.run.enemies[defense.run.enemies.length - 1]!;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(6);
    boot = await bootToTown({ save: trapSave });
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    defense.run.spawnPlanComplete = true;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a spike trap damages an enemy that walks onto it and spends a charge", () => {
    const stats = getStructuresConfig().types.spike_trap.levels[0]!;
    const e = spawnOn("spike");
    const hp0 = e.damageable.hp;
    boot.h.step(3);
    expect(e.damageable.hp).toBe(hp0 - Math.round((stats.damage ?? 0) * 1.25));
    expect(state("spike").charges).toBe((stats.charges ?? 0) - 1);
    for (const x of defense.run.enemies) x.damageable.alive = false;
    boot.h.step(2);
  });

  it("a tar pit slows enemies standing in it", () => {
    const e = spawnOn("tar");
    boot.h.step(3);
    const mul = defense.run.enemySpellStatus.moveSpeedMultiplier(e.id);
    expect(mul).toBeLessThan(1);
    expect(mul).toBeCloseTo(0.55, 1);
    e.damageable.alive = false;
    boot.h.step(2);
  });

  it("an enemy beside a keg sets it off: area damage, keg consumed, nav reopened", () => {
    const kegStats = getStructuresConfig().types.powder_keg.levels[0]!;
    const blockersBefore = defense.run.obstacleBlockers.length;
    const e = spawnOn("keg", 30);
    const hp0 = e.damageable.hp;
    boot.h.step(3);
    expect(e.damageable.hp).toBeLessThanOrEqual(hp0 - (kegStats.damage ?? 0));
    const keg = state("keg");
    expect(keg.alive).toBe(false);
    expect(keg.charges).toBe(0);
    expect(defense.run.obstacleBlockers.length).toBe(blockersBefore - 1);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { worldUnit } from "../../config/worldScale";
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

function turretSave(base: SaveGame): SaveGame {
  const cfg = getStructuresConfig();
  const mk = (
    uid: string,
    typeId: "arrow_turret" | "ballista",
    tileX: number,
    tileY: number,
  ) => ({
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    hp: cfg.types[typeId].levels[0]!.hp,
  });
  return {
    ...base,
    defense: {
      structures: [
        mk("arrow", "arrow_turret", 1, 14),
        mk("ballista", "ballista", 6, 14),
      ],
      layouts: [],
    },
  };
}

describe("turrets in a night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  const state = (uid: string) =>
    e2e.structureStates().find((s) => s.uid === uid)!;
  const spawn = (x: number, y: number) => {
    defense.spawnEnemyAt(x, y, undefined, "grunt", 5000);
    const e = defense.run.enemies[defense.run.enemies.length - 1]!;
    // Hold still: the test is about the turret, not the walk.
    e.damageable.hp = e.damageable.maxHp = 5000;
    (e.sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    return e;
  };
  const clear = () => {
    for (const x of defense.run.enemies) x.damageable.alive = false;
    boot.h.step(2);
    for (const p of defense.run.projectiles) p.traveled = p.maxTravel;
    boot.h.step(2);
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(6);
    boot = await bootToTown({ save: turretSave });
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

  it("an arrow turret shoots an enemy in range with structure-sourced bolts", () => {
    const t = state("arrow");
    const e = spawn(t.x, t.y - 120);
    const hp0 = e.damageable.hp;
    let sawBolt = false;
    for (let i = 0; i < 90; i++) {
      boot.h.step(1);
      if (
        defense.run.projectiles.some((p) => p.sourceStructureId === "arrow")
      ) {
        sawBolt = true;
      }
    }
    expect(sawBolt).toBe(true);
    expect(e.damageable.hp).toBeLessThan(hp0);
    clear();
  });

  it("ignores enemies beyond its range", () => {
    const t = state("arrow");
    const e = spawn(t.x, t.y - 4000);
    const hp0 = e.damageable.hp;
    boot.h.step(90);
    expect(
      defense.run.projectiles.some((p) => p.sourceStructureId === "arrow"),
    ).toBe(false);
    expect(e.damageable.hp).toBe(hp0);
    clear();
  });

  it("a ballista bolt pierces a line of enemies and respects its minimum range", () => {
    const stats = getStructuresConfig().types.ballista.levels[0]!;
    const t = state("ballista");
    const scale = worldUnit(1, defense.registry);
    const minPx = (stats.minRangeWu ?? 0) * scale;
    // Too close: nothing happens.
    const near = spawn(t.x, t.y - minPx * 0.4);
    boot.h.step(60);
    expect(near.damageable.hp).toBe(near.damageable.maxHp);
    clear();
    // In a line straight up from the turret (far enough to be in the ring).
    const a = spawn(t.x, t.y - minPx * 1.6);
    const b = spawn(t.x, t.y - minPx * 2.1);
    for (let i = 0; i < 120; i++) {
      boot.h.step(1);
    }
    expect(a.damageable.hp).toBeLessThan(a.damageable.maxHp);
    expect(b.damageable.hp).toBeLessThan(b.damageable.maxHp);
    clear();
  });

  it("a destroyed turret stops firing and no longer collides", () => {
    const before = defense.run.obstacleBlockers.length;
    defense.run.structures?.damage("arrow", 99999);
    expect(state("arrow").alive).toBe(false);
    expect(defense.run.obstacleBlockers.length).toBe(before - 1);
    const t = state("arrow");
    spawn(t.x, t.y - 100);
    boot.h.step(90);
    expect(
      defense.run.projectiles.some((p) => p.sourceStructureId === "arrow"),
    ).toBe(false);
  });
});

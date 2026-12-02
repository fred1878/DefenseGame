import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

describe("a surrounded hero holds its ground (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(7);
    boot = await bootToTown();
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("is not pushed by the grunts pressed against it", () => {
    e2e.killAllEnemies();
    e2e.setPlayerPosition(0, -300);
    e2e.setStick(0, 0);
    // Ring them inside body contact so every one of them presses on the hero.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      defense.spawnEnemyAt(
        Math.cos(a) * 50,
        -300 + Math.sin(a) * 50,
        undefined,
        "grunt",
        5_000,
      );
    }
    defense.run.spawnPlanComplete = true;
    const start = e2e.playerPosition();
    boot.h.step(60 * 8);
    const end = e2e.playerPosition();
    expect(e2e.enemyCount()).toBeGreaterThan(0);
    expect(Math.abs(end.x - start.x)).toBeLessThan(1);
    expect(Math.abs(end.y - start.y)).toBeLessThan(1);
  });
});

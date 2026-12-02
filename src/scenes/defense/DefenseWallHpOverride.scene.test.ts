import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import { E2E_WALL_HP_OVERRIDE_KEY } from "../../e2e/wallHpOverride";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

describe("E2E wall HP override (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(3);
    boot = await bootToTown();
    // Pinned before the night starts: the night must not reset it to the save.
    boot.h.game.registry.set(E2E_WALL_HP_OVERRIDE_KEY, 1_000_000);
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("seeds the wall from the override at the night start", () => {
    expect(e2e.wallHp()).toBe(1_000_000);
  });

  it("floors the wall against damage until the pin is cleared", () => {
    // Damage between ticks: the frame tick must restore the pinned floor.
    defense.run.wallHp = 5;
    boot.h.step(2);
    expect(e2e.wallHp()).toBe(1_000_000);
    e2e.clearWallHpOverride();
    defense.run.wallHp = 5;
    boot.h.step(2);
    expect(e2e.wallHp()).toBeLessThan(1_000_000);
    e2e.setWallHp(1_000_000);
    // The scene owns the registry key, so the next night start keeps the pin.
    expect(defense.registry.get(E2E_WALL_HP_OVERRIDE_KEY)).toBe(1_000_000);
  });
});

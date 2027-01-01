import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "./DefenseScene";
import { createDefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";

describe("DefenseScene FX hitbox overlay (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  const originalSearch = window.location.search;

  beforeAll(async () => {
    window.history.replaceState(null, "", "?hitboxes=1");
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(3);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    window.history.replaceState(null, "", originalSearch || "/");
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("creates the overlay and draws it each frame when ?hitboxes=1", () => {
    const overlay = (defense as unknown as { fxHitboxes: unknown }).fxHitboxes;
    expect(overlay).not.toBeNull();
    boot.h.step(3);
  });
});

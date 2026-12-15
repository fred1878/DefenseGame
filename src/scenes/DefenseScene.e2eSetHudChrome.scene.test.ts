import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DefenseScene } from "./DefenseScene";
import { createDefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";

/** Covers `e2eSetHudChromeVisible` (FX capture HUD hide on DefenseScene). */
describe("DefenseScene e2eSetHudChromeVisible (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(7);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("hides chrome and night-loot capture overlays when asked", () => {
    const hide = vi.fn();
    defense.run.nightSummary = { e2eHideForCapture: hide } as never;
    defense.e2eSetHudChromeVisible(false);
    expect(hide).toHaveBeenCalled();
    defense.e2eSetHudChromeVisible(true);
    defense.run.nightSummary = null;
  });
});

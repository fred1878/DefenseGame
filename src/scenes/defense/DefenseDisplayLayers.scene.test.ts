import type Phaser from "phaser";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startNightFromTown, waitForDefense } from "../../test/scene/sceneFlow";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { DEFENSE_UI_CAMERA_NAME } from "../../world/defenseCamera";
import { DEFENSE_WORLD_LAYER_REGISTRY_KEY } from "../../world/defenseWorldAddHook";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

describe("Defense display objects belong to one camera (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(23);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    defense.registry.set("e2eGodMode", true);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  const worldCamera = () => defense.cameras.main;
  const uiCamera = () =>
    defense.cameras.cameras.find(
      (c: Phaser.Cameras.Scene2D.Camera) => c.name === DEFENSE_UI_CAMERA_NAME,
    )!;

  /** Top-level objects that are neither the world layer nor ignored by the world camera. */
  const unassigned = (): string[] => {
    const layer = defense.registry.get(
      DEFENSE_WORLD_LAYER_REGISTRY_KEY,
    ) as Phaser.GameObjects.Layer;
    expect(defense.children.list).toContain(layer);
    return defense.children.list
      .filter(
        (go) => go !== layer && (go.cameraFilter & worldCamera().id) === 0,
      )
      .map((go) => {
        const o = go as Phaser.GameObjects.GameObject & {
          x?: number;
          y?: number;
        };
        return `${o.type} ${o.name} at ${o.x},${o.y}`;
      });
  };

  const expectSpellBarUi = () => {
    const objects = defense.run.spellBar.getUiObjects();
    expect(objects.length).toBeGreaterThan(
      defense.run.spellBar.getUiContainers().length,
    );
    for (const go of objects) {
      expect(defense.children.list).toContain(go);
      expect(go.cameraFilter & worldCamera().id).toBe(worldCamera().id);
      expect(go.cameraFilter & uiCamera().id).toBe(0);
    }
  };

  it("assigns every object when the night starts and draws the spell bar only on the UI camera", () => {
    expect(unassigned()).toEqual([]);
    expectSpellBarUi();
    const layer = defense.registry.get(
      DEFENSE_WORLD_LAYER_REGISTRY_KEY,
    ) as Phaser.GameObjects.Layer;
    expect(layer.cameraFilter & uiCamera().id).toBe(uiCamera().id);
    expect(layer.cameraFilter & worldCamera().id).toBe(0);
  });

  it("keeps every object assigned during combat", () => {
    for (let slot = 0; slot < 8; slot++) {
      void (defense.e2e as DefenseSceneE2eHost).castSpellSlot(slot);
      boot.h.step(10);
      expect(unassigned()).toEqual([]);
    }
    const player = defense.run.player.sprite;
    defense.spawnEnemyAt(player.x + 60, player.y + 60, undefined, "grunt", 999);
    boot.h.step(120);
    expect(unassigned()).toEqual([]);
    expectSpellBarUi();
  });

  it("keeps every object assigned after the scene restarts", async () => {
    const previous = defense.registry.get(DEFENSE_WORLD_LAYER_REGISTRY_KEY);
    defense.scene.restart();
    boot.h.step(2);
    defense = await waitForDefense(boot.h);
    expect(defense.registry.get(DEFENSE_WORLD_LAYER_REGISTRY_KEY)).not.toBe(
      previous,
    );
    expect(unassigned()).toEqual([]);
    expectSpellBarUi();
  });

  it("keeps every object assigned on the night-end screen", () => {
    (defense.e2e as DefenseSceneE2eHost).forceWinNight();
    boot.h.step(30);
    if (defense.sys.isActive()) expect(unassigned()).toEqual([]);
    else expect(boot.h.game.scene.isActive("Town")).toBe(true);
  });
});

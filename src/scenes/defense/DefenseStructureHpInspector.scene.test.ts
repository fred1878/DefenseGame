import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import type { DefenseScene } from "../DefenseScene";
import { DefenseHitFeel } from "./DefenseHitFeel";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown, waitForDefense } from "../../test/scene/sceneFlow";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { structureWorldRect } from "../../structures/structureRuntime";
import {
  DEFENSE_UI_CAMERA_NAME,
  defenseWorldToScreen,
} from "../../world/defenseCamera";
import { DEFENSE_WORLD_LAYER_REGISTRY_KEY } from "../../world/defenseWorldAddHook";

describe("Defense structure HP inspection (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        defense: {
          structures: [
            {
              uid: "wall",
              typeId: "palisade",
              tileX: 3,
              tileY: 10,
              level: 1,
              hp: 120,
            },
            {
              uid: "turret",
              typeId: "arrow_turret",
              tileX: 5,
              tileY: 10,
              level: 1,
              hp: 90,
            },
            {
              uid: "trap",
              typeId: "tar_pit",
              tileX: 4,
              tileY: 8,
              level: 1,
              hp: 0,
              charges: 60,
            },
          ],
          layouts: [],
        },
      }),
    });
    defense = await startNightFromTown(boot.h, boot.town);
    defense.registry.set("e2eGodMode", true);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  const e2e = () => defense.e2e as DefenseSceneE2eHost;
  const layer = () =>
    defense.registry.get(
      DEFENSE_WORLD_LAYER_REGISTRY_KEY,
    ) as Phaser.GameObjects.Layer;
  const labels = () => {
    const all = [...defense.children.list, ...layer().list];
    return all.filter((o) => o.name.startsWith("structure-hp-"));
  };
  const label = () =>
    labels().find((o) => o.name === "structure-hp-text") as
      | Phaser.GameObjects.Text
      | undefined;
  const shown = () => (label()?.visible ? label()!.text : null);
  const at = (tileX: number, tileY: number) => {
    const r = structureWorldRect(
      getStructuresConfig(),
      "palisade",
      tileX,
      tileY,
    );
    return defenseWorldToScreen(defense.cameras.main, r.x, r.y);
  };

  it("shows live HP on the world camera only and fades", () => {
    e2e().killAllEnemies();
    boot.h.step(2);
    const p = at(3, 10);
    boot.h.tap(p.x, p.y);
    expect(shown()).toBe("120 / 120");

    const ui = defense.cameras.cameras.find(
      (c: Phaser.Cameras.Scene2D.Camera) => c.name === DEFENSE_UI_CAMERA_NAME,
    )!;
    expect(labels()).toHaveLength(2);
    for (const o of labels()) {
      expect(layer().list).toContain(o);
      expect(defense.children.list).not.toContain(o);
    }
    expect(layer().cameraFilter & ui.id).toBe(ui.id);

    e2e().damageStructure("wall", 36);
    boot.h.step(1);
    expect(shown()).toBe("84 / 120");
    boot.h.step(1, 1200);
    expect(shown()).toBe("84 / 120");
    boot.h.step(1, 700);
    expect(shown()).toBeNull();
  });

  it("keeps the label live during a hit-stop freeze", () => {
    const originalSearch = window.location.search;
    window.history.replaceState(null, "", "?hitStop=1");
    try {
      const p = at(3, 10);
      boot.h.tap(p.x, p.y);
      expect(shown()).toBe("84 / 120");
      boot.h.step(1, 1500);
      defense.run.hitFeel ??= new DefenseHitFeel(defense, defense.run);
      const feel = defense.run.hitFeel;
      const internal = feel as unknown as {
        stop: unknown;
        holdFreeze(): void;
      };
      internal.stop = {
        start: performance.now(),
        shown: false,
        enemies: new Map(),
        player: {},
      };
      internal.holdFreeze();
      expect(feel.frozen).toBe(true);
      const before = label()!.alpha;
      boot.h.step(1);
      expect(feel.frozen).toBe(true);
      expect(label()!.alpha).toBeLessThan(before);
      boot.h.step(20);
      expect(feel.frozen).toBe(false);
      boot.h.step(1, 500);
      expect(shown()).toBeNull();
    } finally {
      window.history.replaceState(null, "", originalSearch || "/");
    }
  });

  it("holds to keep HP visible and removes it when the structure falls", () => {
    const p = at(5, 10);
    boot.h.drag([p], {
      holdFrames: 150,
      beforeRelease: () => {
        expect(shown()).toBe("90 / 90");
      },
    });
    expect(shown()).toBe("90 / 90");
    e2e().damageStructure("turret", 1000);
    boot.h.step(1);
    expect(shown()).toBeNull();
  });

  it("shows nothing for traps or ground and still focuses a tapped enemy", () => {
    e2e().killAllEnemies();
    boot.h.step(2);
    for (const p of [at(4, 8), at(4, 12)]) {
      boot.h.tap(p.x, p.y);
      expect(shown()).toBeNull();
    }
    const r = structureWorldRect(getStructuresConfig(), "palisade", 5, 12);
    defense.spawnEnemyAt(r.x, r.y, undefined, "grunt", 100_000);
    boot.h.step(13);
    const enemy = defense.run.enemies.find((e) => e.damageable.alive)!;
    const p = defenseWorldToScreen(
      defense.cameras.main,
      enemy.sprite.x,
      enemy.sprite.y,
    );
    boot.h.tap(p.x, p.y);
    expect(defense.run.targeting.focusEnemyId).toBe(enemy.id);
    expect(shown()).toBeNull();
  });

  it("cleans up and installs a fresh inspector when the night restarts", async () => {
    e2e().killAllEnemies();
    boot.h.step(12);
    const p = at(3, 10);
    boot.h.tap(p.x, p.y);
    expect(shown()).not.toBeNull();
    const old = labels();
    defense.scene.restart();
    boot.h.step(2);
    defense = await waitForDefense(boot.h);
    expect(labels()).toHaveLength(0);
    for (const o of old) expect(o.active).toBe(false);
    // The restarted night reloads the save; tap wherever a structure stands.
    const saved = defense.run
      .structures!.inspectionViews()
      .find((v) => v.runtime.alive && v.runtime.hpMax > 0)!;
    boot.h.step(5);
    const q = defenseWorldToScreen(
      defense.cameras.main,
      saved.art.x,
      saved.art.y,
    );
    boot.h.tap(q.x, q.y);
    expect(shown()).toBe(
      `${Math.round(saved.runtime.hp)} / ${Math.round(saved.runtime.hpMax)}`,
    );
  });
});

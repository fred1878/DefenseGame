import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { fakeGameObject, type FakeGameObject } from "../test/fakeScene";
import {
  installDefenseWorldLayerHook,
  runDefenseUiFactory,
} from "./defenseWorldAddHook";

describe("runDefenseUiFactory", () => {
  it("clears suppress flag after HUD factory completes", () => {
    const registry = {
      data: new Map<string, unknown>(),
      get(key: string) {
        return this.data.get(key);
      },
      set(key: string, value: unknown) {
        this.data.set(key, value);
      },
      remove(key: string) {
        this.data.delete(key);
      },
    };
    const scene = { registry } as unknown as Phaser.Scene;
    let sawSuppress = false;
    runDefenseUiFactory(scene, () => {
      sawSuppress = registry.get("defenseSuppressWorldAdopt") === true;
      return 1;
    });
    expect(sawSuppress).toBe(true);
    expect(registry.get("defenseSuppressWorldAdopt")).toBeUndefined();
  });
});

type Layer = FakeGameObject & { list: unknown[] };

function makeLayer(): Layer {
  return fakeGameObject("layer") as Layer;
}

/**
 * A scene with stable factory methods, the way Phaser's own `add` /
 * `physics.add` behave: the hook replaces a method on the factory object, so a
 * testing proxy that mints a new function per read would hide the patch.
 */
function makeScene() {
  const registry = new Map<string, unknown>();
  const obj = (kind: string, args: unknown[]) => fakeGameObject(kind, args);
  const factory = (prefix: string) => ({
    image: (...args: unknown[]) => obj(`${prefix}image`, args),
    text: (...args: unknown[]) => obj(`${prefix}text`, args),
    sprite: (...args: unknown[]) => obj(`${prefix}sprite`, args),
    bitmapText: (...args: unknown[]) => obj(`${prefix}bitmapText`, args),
  });
  return {
    add: factory("add."),
    physics: { add: factory("physics.") },
    registry: {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => registry.set(key, value),
      remove: (key: string) => registry.delete(key),
    },
  };
}

type TestScene = ReturnType<typeof makeScene>;

function install(scene: TestScene, layer: Layer): void {
  installDefenseWorldLayerHook(
    scene as unknown as Phaser.Scene,
    layer as unknown as Phaser.GameObjects.Layer,
  );
}

describe("installDefenseWorldLayerHook", () => {
  it("adopts new world sprites into the run's layer", () => {
    const scene = makeScene();
    const layer = makeLayer();
    install(scene, layer);

    const sprite = scene.physics.add.sprite(0, 0, "enemy_grunt_n");
    const image = scene.add.image(10, 10, "fx_fire_bolt");

    expect(layer.list).toContain(sprite);
    expect(layer.list).toContain(image);
  });

  it("adopts new BitmapText labels (damage numbers) into the world layer", () => {
    const scene = makeScene();
    const layer = makeLayer();
    install(scene, layer);

    const label = (
      scene.add as unknown as { bitmapText: (...args: unknown[]) => unknown }
    ).bitmapText(0, 0, "dg-damage-physical-hit-out-25", "3");

    expect(layer.list).toContain(label);
  });

  it("re-patches the rebuilt factories on the next Defense run", () => {
    const scene = makeScene();
    const firstLayer = makeLayer();
    install(scene, firstLayer);
    const firstSprite = scene.physics.add.sprite(0, 0, "enemy_grunt_n");
    expect(firstLayer.list).toContain(firstSprite);

    // A Defense restart rebuilds `add` / `physics.add`, so the old wrappers are
    // gone and the next run has to patch the new factory objects.
    scene.add = {
      image: (...args: unknown[]) => fakeGameObject("add.image", args),
      text: (...args: unknown[]) => fakeGameObject("add.text", args),
      sprite: (...args: unknown[]) => fakeGameObject("add.sprite", args),
      bitmapText: (...args: unknown[]) =>
        fakeGameObject("add.bitmapText", args),
    };
    scene.physics = {
      add: {
        image: (...args: unknown[]) => fakeGameObject("physics.image", args),
        text: (...args: unknown[]) => fakeGameObject("physics.text", args),
        sprite: (...args: unknown[]) => fakeGameObject("physics.sprite", args),
        bitmapText: (...args: unknown[]) =>
          fakeGameObject("physics.bitmapText", args),
      },
    };
    const secondLayer = makeLayer();
    install(scene, secondLayer);

    const secondSprite = scene.physics.add.sprite(0, 0, "enemy_grunt_n");
    expect(secondLayer.list).toContain(secondSprite);
    expect(firstLayer.list).not.toContain(secondSprite);
  });

  it("does not wrap an already-wrapped factory twice", () => {
    const scene = makeScene();
    install(scene, makeLayer());
    const patched = scene.physics.add.sprite;
    install(scene, makeLayer());
    expect(scene.physics.add.sprite).toBe(patched);
  });

  it("leaves UI factories alone", () => {
    const scene = makeScene();
    const layer = makeLayer();
    install(scene, layer);
    const text = runDefenseUiFactory(scene as unknown as Phaser.Scene, () =>
      scene.add.text(0, 0, "HP"),
    );
    expect(layer.list).not.toContain(text);
  });
});

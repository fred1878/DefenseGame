import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { addIcon } from "./talentPanelDraw";

describe("addIcon", () => {
  const container = (scene: ReturnType<typeof fakeScene>) =>
    (
      scene.add as unknown as {
        container: (x: number, y: number) => Phaser.GameObjects.Container;
      }
    ).container(0, 0);

  it("draws a loaded strip cell, sized, tinted and faded", () => {
    const scene = fakeScene({ textures: ["ui_icons_24"] });
    const layer = container(scene);
    const img = addIcon(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      10,
      20,
      "flame",
      24,
      0xff0000,
    );
    expect(img).not.toBeNull();
    const go = img as unknown as FakeGameObject;
    expect((go.texture as { key: string }).key).toBe("ui_icons_24");
    expect(go.last("setDisplaySize")).toEqual([24, 24]);
    expect(go.last("setTint")).toEqual([0xff0000]);
    expect(go.last("setAlpha")).toEqual([1]);
    expect(layer.list).toContain(img);
  });

  it("uses the 48px strip above 24px and keeps an explicit alpha", () => {
    const scene = fakeScene({ textures: ["ui_icons_48"] });
    const layer = container(scene);
    const img = addIcon(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      0,
      0,
      "gem",
      32,
      0x00ff00,
      0.5,
    );
    const go = img as unknown as FakeGameObject;
    expect((go.texture as { key: string }).key).toBe("ui_icons_48");
    expect(go.last("setDisplaySize")).toEqual([32, 32]);
    expect(go.last("setAlpha")).toEqual([0.5]);
  });

  it("skips the icon until its strip has loaded", () => {
    const scene = fakeScene();
    const layer = container(scene);
    const img = addIcon(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      0,
      0,
      "gem",
      24,
      0xffffff,
    );
    expect(img).toBeNull();
    expect(layer.list).toHaveLength(0);
  });
});

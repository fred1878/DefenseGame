import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  adoptDefenseWorldObject,
  isInDefenseWorldLayer,
} from "./defenseWorldLayer";

function mockLayer(): Phaser.GameObjects.Layer {
  const children: Phaser.GameObjects.GameObject[] = [];
  const layer = {
    add(go: Phaser.GameObjects.GameObject) {
      children.push(go);
      // Mirrors Phaser: a Layer marks children via `displayList`, not `parentContainer`.
      (go as { displayList?: unknown }).displayList = layer;
    },
    children,
  };
  return layer as unknown as Phaser.GameObjects.Layer;
}

describe("defenseWorldLayer", () => {
  it("detects objects parented under the world layer", () => {
    const worldLayer = mockLayer();
    const child = {
      parentContainer: undefined,
    } as unknown as Phaser.GameObjects.GameObject;
    worldLayer.add(child);
    expect(isInDefenseWorldLayer(child, worldLayer)).toBe(true);
  });

  it("adoptDefenseWorldObject parents scene-root objects", () => {
    const worldLayer = mockLayer();
    const gfx = {
      parentContainer: undefined,
    } as unknown as Phaser.GameObjects.GameObject;
    adoptDefenseWorldObject(gfx, worldLayer);
    expect(isInDefenseWorldLayer(gfx, worldLayer)).toBe(true);
  });

  it("detects objects inside a container that sits in the world layer", () => {
    const worldLayer = mockLayer();
    const container = {
      parentContainer: null,
    } as unknown as Phaser.GameObjects.GameObject;
    worldLayer.add(container);
    const child = {
      parentContainer: container,
      displayList: null,
    } as unknown as Phaser.GameObjects.GameObject;
    expect(isInDefenseWorldLayer(child, worldLayer)).toBe(true);
    const loose = {
      parentContainer: null,
      displayList: {},
    } as unknown as Phaser.GameObjects.GameObject;
    expect(isInDefenseWorldLayer(loose, worldLayer)).toBe(false);
  });

  it("adopts each object once", () => {
    const worldLayer = mockLayer();
    const gfx = {
      parentContainer: null,
    } as unknown as Phaser.GameObjects.GameObject;
    adoptDefenseWorldObject(gfx, worldLayer);
    adoptDefenseWorldObject(gfx, worldLayer);
    expect(
      (worldLayer as unknown as { children: unknown[] }).children,
    ).toHaveLength(1);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TownScene } from "./TownScene";
import { getDataStore } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { tapTown, waitForScene } from "../test/scene/sceneFlow";

/**
 * Rendering-performance guards (docs/PERF_AUDIT.md): each test pins the
 * behaviour a perf fix relies on, against real Phaser.
 */
describe("render perf guards (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  const restartTown = async () => {
    town.scene.restart();
    h().step(2);
    town = await waitForScene<TownScene>(h(), "Town");
  };

  beforeAll(async () => {
    seedMathRandom(5);
    boot = await bootToTown();
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("talents panel paints once, not every frame; only panel art repaints it", async () => {
    tapTown(h(), town, "town-talents");
    h().step(5);
    const addText = vi.spyOn(town.add, "text");
    h().step(30);
    expect(addText).not.toHaveBeenCalled();
    // An unrelated keyed texture (every Text makes one) leaves the panel alone.
    town.textures.emit("addtexture", "1b2c3d4e-0000-4000-8000-000000000000");
    h().step(3);
    expect(addText).not.toHaveBeenCalled();
    // Art the panel draws arriving late triggers exactly one repaint.
    town.textures.emit("addtexture", "talent_icon_star");
    h().step(3);
    const afterOne = addText.mock.calls.length;
    expect(afterOne).toBeGreaterThan(0);
    h().step(10);
    expect(addText.mock.calls.length).toBe(afterOne);
    addText.mockRestore();
    await restartTown();
  });

  it("opaque gear and talents panels skip the town under them, and give it back on close", async () => {
    const main = town.cameras.main;
    const lower = () =>
      town.children.list.filter(
        (o) => (o as unknown as { depth: number }).depth < 500,
      );
    const before = lower().filter((o) => o.willRender(main)).length;
    expect(before).toBeGreaterThan(10);
    for (const [open, close] of [
      ["town-gear", "inv-close"],
      ["town-talents", "talents-close"],
    ] as const) {
      tapTown(h(), town, open);
      h().step(5);
      expect(lower().filter((o) => o.willRender(main))).toHaveLength(0);
      tapTown(h(), town, close);
      h().step(5);
      expect(lower().filter((o) => o.willRender(main)).length).toBe(before);
    }
    await restartTown();
  });
});

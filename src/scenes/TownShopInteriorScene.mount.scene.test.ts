import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TownShopInteriorScene } from "./TownShopInteriorScene";
import type { TownScene } from "./TownScene";
import { getDataStore } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { findText, tapText, tapTown } from "../test/scene/sceneFlow";

vi.mock("./loading/GameAssetLoader", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("./loading/GameAssetLoader")>();
  return {
    ...mod,
    isTownInteriorArtReady: () => false,
    ensureTownInteriorArt: () => Promise.reject(new Error("offline")),
  };
});

describe("TownShopInteriorScene mount failures (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(23);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 9000 }) });
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("shows fatal UI when interior art cannot load", async () => {
    tapTown(h(), town, "town-building-town_special_moon_brazier");
    const interior = () =>
      h().game.scene.getScene(
        "TownShopInterior",
      ) as TownShopInteriorScene | null;
    await h().stepUntil(() => interior()?.scene.isActive() === true, {
      maxFrames: 600,
    });
    await h().stepUntil(
      () =>
        interior() !== null &&
        findText(interior()!, "Could not load shop interior") !== null,
      { maxFrames: 3000 },
    );
    tapText(h(), interior()!, "Close");
    h().step(3);
    expect(interior()!.e2eIsOpen()).toBe(false);
  });
});

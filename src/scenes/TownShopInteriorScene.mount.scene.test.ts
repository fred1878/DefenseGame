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

const artLoad = vi.hoisted(() => ({ reject: true }));

vi.mock("./loading/GameAssetLoader", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("./loading/GameAssetLoader")>();
  return {
    ...mod,
    isTownInteriorArtReady: () => false,
    ensureTownInteriorArt: (
      ...args: Parameters<typeof mod.ensureTownInteriorArt>
    ) =>
      artLoad.reject
        ? Promise.reject(new Error("offline"))
        : mod.ensureTownInteriorArt(...args),
  };
});

describe("TownShopInteriorScene mount failures (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;
  const interior = () =>
    h().game.scene.getScene("TownShopInterior") as TownShopInteriorScene | null;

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

  const openBrazier = () => {
    tapTown(h(), town, "town-building-town_special_moon_brazier");
    h().step(5);
  };

  it("shows fatal UI and can dismiss the interior", async () => {
    artLoad.reject = true;
    openBrazier();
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
    h().step(5);
    expect(h().game.scene.isActive("TownShopInterior")).toBe(false);
  });

  it("retries after a load failure and runs the shop sheet", async () => {
    artLoad.reject = true;
    openBrazier();
    await h().stepUntil(
      () =>
        interior() !== null &&
        findText(interior()!, "Could not load shop interior") !== null,
      { maxFrames: 3000 },
    );
    artLoad.reject = false;
    tapText(h(), interior()!, "Retry");
    await h().stepUntil(
      () => interior()?.e2eGetUiTapTargets()["shop-close"] != null,
      { maxFrames: 3000 },
    );
    tapTown(h(), town, "shop-close");
    h().step(3);
    expect(interior()!.e2eIsOpen()).toBe(false);
  });
});

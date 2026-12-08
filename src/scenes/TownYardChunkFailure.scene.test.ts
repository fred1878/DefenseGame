import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TownScene } from "./TownScene";
import { getDataStore } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { findText, tapText, tapTown } from "../test/scene/sceneFlow";
import { blocksBaseLayerInput } from "../input/inputModality";

const YARD_TAP = "town-building-town_special_gravewright_yard";

/**
 * The Yard's chunk cannot be fetched at all (a cache miss after a deploy, an
 * offline tap). The tap must say so instead of doing nothing: the report was a
 * Yard plate that never answered, and a silent no-op is what hid the cause.
 */
vi.mock("./FortifyScene", () => {
  throw new Error("Failed to fetch dynamically imported module: FortifyScene");
});

describe("Gravewright's Yard when its chunk fails (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(11);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        gold: 500,
        buildings: { ...s.buildings, yard: 1 },
      }),
    });
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("reports the failed fetch instead of swallowing the tap", async () => {
    tapTown(h(), town, YARD_TAP);
    await h().stepUntil(
      () => findText(town, "Could not open the Yard") !== null,
      {
        maxFrames: 600,
      },
    );

    expect(h().game.scene.getScene("TownFortify")).toBeNull();

    // The panel is modal and covers every town touch area, so it must be
    // dismissable: a player whose connection stays down still gets Town back.
    tapText(h(), town, "Close");
    h().step(3);
    expect(blocksBaseLayerInput(town)).toBe(false);
  });
});

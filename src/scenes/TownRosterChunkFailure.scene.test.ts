import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TownScene } from "./TownScene";
import { getDataStore } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import { blocksBaseLayerInput } from "../input/inputModality";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { findText, tapText, tapTown } from "../test/scene/sceneFlow";

const WELL_TAP = "town-building-town_special_haunted_well";

/**
 * The Haunted Well's roster and the Plague Clinic's wave planner are lazily
 * imported scenes too, so their chunk also rides the town prefetch. Two things
 * must hold when it cannot be fetched:
 *
 * - the prefetch's error panel is modal; without a Close it would cover every
 *   town touch area for as long as the connection is down, and Retry is the
 *   only way out;
 * - the building's own tap must say what went wrong instead of silently doing
 *   nothing (and instead of an unhandled rejection).
 */
vi.mock("./EndlessModeSetupScene", () => {
  throw new Error(
    "Failed to fetch dynamically imported module: EndlessModeSetupScene",
  );
});

describe("Town when a roster chunk fails (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;
  const overlays = () =>
    (town as unknown as { overlays: { gearPanel: unknown } }).overlays;

  beforeAll(async () => {
    seedMathRandom(11);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 500 }) });
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("keeps the town reachable under the prefetch's error panel", async () => {
    await h().stepUntil(
      () => findText(town, "Could not load town assets") !== null,
      { maxFrames: 1200 },
    );

    // The modal covers the whole town: base input is off while it is up.
    expect(blocksBaseLayerInput(town)).toBe(true);

    // ...and Close gives it all back, even though the chunk stays missing.
    tapText(h(), town, "Close");
    h().step(3);
    expect(blocksBaseLayerInput(town)).toBe(false);
  });

  it("reports the well's failed chunk instead of dropping the tap", async () => {
    tapTown(h(), town, WELL_TAP);
    await h().stepUntil(
      () => findText(town, "Could not open the endless roster") !== null,
      { maxFrames: 600 },
    );
    expect(h().game.scene.getScene("TownEndlessSetup")).toBeNull();

    tapText(h(), town, "Close");
    h().step(3);
    expect(blocksBaseLayerInput(town)).toBe(false);

    // The rest of the town's touch areas are unaffected.
    tapTown(h(), town, "town-gear");
    h().step(2);
    expect(overlays().gearPanel).not.toBeNull();
  });
});

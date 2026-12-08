import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TownScene } from "./TownScene";
import { blocksBaseLayerInput } from "../input/inputModality";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { findText, tapText, tapTown } from "../test/scene/sceneFlow";

/**
 * The header's Debug button opens DebugMenu through a lazily imported scene
 * too, and its launch handler used to swallow the prefetch's failure: the tap
 * was the same silent no-op the Yard had. It must report like the others.
 */
vi.mock("./DebugMenuScene", () => {
  throw new Error(
    "Failed to fetch dynamically imported module: DebugMenuScene",
  );
});

describe("Town when the debug chunk fails (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(11);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 500 }) });
    town = boot.town;
    // The DebugMenu chunk rides the town prefetch, so its failure is reported
    // there first; close that panel to reach the header again.
    await h().stepUntil(
      () => findText(town, "Could not load town assets") !== null,
      { maxFrames: 1200 },
    );
    tapText(h(), town, "Close");
    h().step(3);
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("reports the failed chunk instead of swallowing the Debug tap", async () => {
    tapTown(h(), town, "town-debug");
    await h().stepUntil(
      () => findText(town, "Could not open the debug menu") !== null,
      { maxFrames: 600 },
    );

    expect(h().game.scene.getScene("DebugMenu")).toBeNull();

    // Dismissable like every other chunk-backed button's report.
    tapText(h(), town, "Close");
    h().step(3);
    expect(blocksBaseLayerInput(town)).toBe(false);
  });
});

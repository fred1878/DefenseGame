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
 * The night plate opens Defense through a lazily imported scene as well. With
 * the chunk unfetchable the loading overlay used to wait forever; the stall
 * deadline now hands it to the same fatal panel, which must be dismissable so
 * the night's tap cannot leave Town behind an unclosable modal.
 */
vi.mock("./DefenseScene", () => {
  throw new Error("Failed to fetch dynamically imported module: DefenseScene");
});

describe("Town when the night chunk fails (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(11);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 500 }) });
    town = boot.town;
    // Town is never "reachable" without the Defense chunk (the night gate needs
    // it), which is exactly what the prefetch reports. Close that panel to use
    // the street again.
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

  it("reports the failed night start and gives the town back", async () => {
    tapTown(h(), town, "start-night");
    await h().stepUntil(
      () => findText(town, "Could not load defense") !== null,
      {
        maxFrames: 600,
      },
    );

    expect(h().game.scene.getScene("Defense")).toBeNull();
    // The loading overlay is gone: only the error panel is up.
    expect(findText(town, /^Loading/)).toBeNull();

    tapText(h(), town, "Close");
    h().step(3);
    expect(blocksBaseLayerInput(town)).toBe(false);
  });
});

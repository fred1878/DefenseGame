import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { TownScene } from "./TownScene";
import type { FortifyScene } from "./FortifyScene";
import { getDataStore, peekSave } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { tapTown, waitForScene } from "../test/scene/sceneFlow";

const YARD_TAP = "town-building-town_special_gravewright_yard";
const WELL_TAP = "town-building-town_special_haunted_well";

const fortifyChunk = vi.hoisted(() => {
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { gate, open: () => open() };
});

/**
 * Hold the Yard's chunk exactly where a dropped request leaves it: the module
 * fetch neither resolves nor rejects until `open()`. Nothing else in the game
 * imports FortifyScene except the Yard's own lazy import, so this is the only
 * thing the gate holds up.
 */
vi.mock("./FortifyScene", async (importOriginal) => {
  await fortifyChunk.gate;
  return importOriginal();
});

type SetupScene = Phaser.Scene & {
  e2eGetUiTapTargets(): Record<string, { x: number; y: number }>;
};

/**
 * The reported bug, reproduced end to end: with a built Yard whose scene chunk
 * never arrives, the plate's tap opens nothing at all — no panel, no error,
 * no gold spent — while the rest of the town keeps working. The tap is wired
 * correctly; it is the chunk behind it that is dead.
 */
describe("Gravewright's Yard while its chunk is stalled (real Phaser)", {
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
    fortifyChunk.open();
    await boot?.teardown();
  });

  it("leaves the Yard dead while the rest of the town still works", async () => {
    const gold = peekSave(town.registry)!.gold;

    tapTown(h(), town, YARD_TAP);
    h().step(10);

    // The one failure of the report: the plate swallows the tap.
    expect(h().game.scene.getScene("TownFortify")).toBeNull();
    expect(peekSave(town.registry)!.gold).toBe(gold);

    // Another building's plate, whose chunk is not the Yard's, still works.
    tapTown(h(), town, WELL_TAP);
    const setup = await waitForScene<SetupScene>(h(), "TownEndlessSetup");
    await h().stepUntil(
      () => Boolean(setup.e2eGetUiTapTargets()["endless-close"]),
      { maxFrames: 600 },
    );
    const close = setup.e2eGetUiTapTargets()["endless-close"]!;
    h().tap(close.x, close.y);
    h().step(3);
    expect(h().game.scene.isActive("TownEndlessSetup")).toBe(false);
  });

  it("opens the Yard on the next tap once the chunk lands", async () => {
    fortifyChunk.open();
    await h().stepUntil(() => h().game.scene.getScene("TownFortify") !== null, {
      maxFrames: 600,
    });

    // The same plate that did nothing a moment ago.
    tapTown(h(), town, YARD_TAP);
    const fortify = await waitForScene<FortifyScene>(h(), "TownFortify");
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FortifyScene } from "./FortifyScene";
import type { TownScene } from "./TownScene";
import type { TownBuildingControl } from "./town/TownBuildings";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import { getDataStore, peekSave } from "../core/registryKeys";
import { getStructuresConfig } from "../structures/structuresConfig";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  startNightFromTown,
  tapDefense,
  tapTown,
  textsUnder,
  waitForScene,
} from "../test/scene/sceneFlow";

const YARD = "town_special_gravewright_yard";
const YARD_TAP = `town-building-${YARD}`;

/**
 * Regression: the night that unlocks the Yard must leave its plot usable in
 * Town once the night is won. A plate that kept the locked state after the
 * unlock night read (and drew) "Night N" for the rest of the run.
 */
describe("Gravewright's Yard after the unlock night (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  /** Town's private building controls, read through a structural view (tests only). */
  function controls(): ReadonlyMap<string, TownBuildingControl> {
    return (
      town as unknown as {
        buildingControls: ReadonlyMap<string, TownBuildingControl>;
      }
    ).buildingControls;
  }

  const plate = (buildingId: string) =>
    controls().get(buildingId)!.bakeArt().plate;

  /** Text on a building's plate (baked plates hide their parts, not remove them). */
  const plateTexts = (buildingId: string): string[] =>
    textsUnder(plate(buildingId).container);

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night: getStructuresConfig().yardUnlockNight - 1,
        gold: 500,
        buildings: { ...s.buildings, yard: 0 },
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
    registerDefenseSceneE2eHostFactory(null);
  });

  it("wins the night, then builds the Yard and opens Fortify", async () => {
    const unlock = getStructuresConfig().yardUnlockNight;
    // Locked before the night: the plate asks for the unlock night.
    expect(plateTexts(YARD)).toContain(`Night ${unlock}`);

    // A campaign night from Town, played to the win.
    const defense = await startNightFromTown(h(), boot.town);
    const e2e = defense.e2e as DefenseSceneE2eHost;
    e2e.setManualReturn(true);
    e2e.forceWinNight();
    h().step(5);
    expect(e2e.nightEnded()).toBe(true);
    tapDefense(h(), defense, "defense-return-to-town");
    town = await waitForScene<TownScene>(h(), "Town");
    expect(peekSave(town.registry)?.night).toBe(unlock);

    // The won night unlocks the plot: it now shows "Build", and the plate is
    // no longer drawn as a locked one (grey text, padlock, locked frame).
    // `bakeKey` serialises the plate info, which is what the plate draws.
    expect(plateTexts(YARD)).toContain("Build");
    expect(plate(YARD).bakeKey()).not.toContain('"locked":true');

    // And an ordinary tap builds it, at its level-1 cost.
    const cost = getDataStore(town.registry).buildings.yard!.costByLevel[0]!;
    const gold = peekSave(town.registry)!.gold;
    tapTown(h(), town, YARD_TAP);
    h().step(2);
    expect(peekSave(town.registry)?.buildings.yard).toBe(1);
    expect(peekSave(town.registry)?.gold).toBe(gold - cost);

    // The built Yard opens Fortify, exactly as it does before a night.
    tapTown(h(), town, YARD_TAP);
    const fortify = await waitForScene<FortifyScene>(h(), "TownFortify");
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
    expect(fortify.e2eState().yardLevel).toBe(1);
  });
});

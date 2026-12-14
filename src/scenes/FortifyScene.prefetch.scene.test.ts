import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDataStore, peekSave } from "../core/registryKeys";
import { ensureFortifyScene } from "./loading/lazyScenes";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import type { FortifyScene } from "./FortifyScene";
import type { TownScene } from "./TownScene";
import { TOWN_FORTIFY_SCENE_KEY } from "./town/townSetupSceneLifecycle";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { waitForScene } from "../test/scene/sceneFlow";

describe("FortifyScene (opened before the town prefetch settles)", () => {
  let boot: TownBoot;
  let town: TownScene;

  beforeAll(async () => {
    seedMathRandom(5);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 400 }) });
    town = boot.town;
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("waits for the prefetch, then builds the field", async () => {
    const h = boot.h;
    // The tap that opens Fortify usually waits for this flag first; opening it
    // earlier must defer the build to the prefetch promise instead.
    expect(isTownReachableReady(h.game, getDataStore(town.registry))).toBe(
      false,
    );
    await ensureFortifyScene(h.game);
    town.scene.launch(TOWN_FORTIFY_SCENE_KEY, {
      getSave: () => peekSave(town.registry)!,
      onSaveChanged: () => undefined,
      onClose: () => undefined,
    });
    const fortify = await waitForScene<FortifyScene>(h, TOWN_FORTIFY_SCENE_KEY);
    await h.stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 4000 });
    expect(fortify.e2eState().structures).toEqual([]);
    expect(fortify.e2eState().blockedTiles).toBeGreaterThanOrEqual(0);
  });
});

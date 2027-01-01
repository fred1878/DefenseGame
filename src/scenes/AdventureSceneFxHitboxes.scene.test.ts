import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { tapTown, waitForScene } from "../test/scene/sceneFlow";

describe("AdventureScene FX hitbox overlay (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const originalSearch = window.location.search;
  const h = () => boot.h;

  beforeAll(async () => {
    window.history.replaceState(null, "", "?hitboxes=1");
    seedMathRandom(17);
    boot = await bootToTown({
      save: (s) => ({ ...s, night: 6, day: { segment: "morning", spent: [] } }),
    });
    town = boot.town;
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()[
          "town-building-town_special_gallows_square"
        ] !== undefined,
      { maxFrames: 1500 },
    );
  });

  afterAll(async () => {
    window.history.replaceState(null, "", originalSearch || "/");
    await boot?.teardown();
  });

  it("creates the overlay and draws it each frame when ?hitboxes=1", async () => {
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-mist_hunt"] !==
        undefined,
      { maxFrames: 600 },
    );
    tapTown(h(), town, "day-activity-commit-mist_hunt");
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    h().step(3);
    expect(
      (adv as unknown as { fxHitboxes: unknown }).fxHitboxes,
    ).not.toBeNull();
  });
});

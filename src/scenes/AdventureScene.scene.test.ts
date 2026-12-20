import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import { getSave, peekSave, setSave } from "../core/registryKeys";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  findText,
  tapText,
  tapTown,
  waitForScene,
} from "../test/scene/sceneFlow";

describe("AdventureScene (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(17);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night: 6,
        day: { segment: "morning", spent: [] },
      }),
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
    await boot?.teardown();
  });

  it("commits mist_hunt, loads its map, shows full HP, and returns to Town", async () => {
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-mist_hunt"] !==
        undefined,
      { maxFrames: 600 },
    );
    tapTown(h(), town, "day-activity-commit-mist_hunt");
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
      maxFrames: 600,
    });

    expect(h().game.scene.isActive("Adventure")).toBe(true);
    expect(findText(adv, "Mist hunt")).not.toBeNull();
    expect(findText(adv, "north_thicket")).not.toBeNull();
    expect(findText(adv, /^HP \d+\/\d+$/)).not.toBeNull();

    const save = peekSave(town.registry)!;
    expect(save.day?.activeRun).toEqual({ activityId: "mist_hunt" });
    expect(save.day?.spent).toEqual(["morning"]);
    expect(save.gold).toBe(0);

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.gold).toBe(0);
  });

  it("resumes the committed outing card without committing again", async () => {
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      day: {
        segment: "morning",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: { activityId: "mist_hunt" },
        activityCooldownAnchor: { mist_hunt: 6 },
      },
    });
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-resume-mist_hunt"] !==
        undefined,
      { maxFrames: 600 },
    );
    tapTown(h(), town, "day-activity-commit-mist_hunt");
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.day?.activeRun).toEqual({
      activityId: "mist_hunt",
    });

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.day?.activeRun).toBeUndefined();
  });
});

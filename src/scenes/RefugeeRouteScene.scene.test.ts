import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import { peekSave } from "../core/registryKeys";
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

describe("Refugee route content (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(31);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night: 6,
        day: { segment: "morning", spent: [] },
        player: { ...s.player, hp: 1000, hpMax: 1000 },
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

  async function attackUntil(
    adv: AdventureScene,
    stop: () => boolean,
    maxFrames: number,
  ): Promise<void> {
    let frames = 0;
    while (
      h().game.scene.isActive("Adventure") &&
      !stop() &&
      frames < maxFrames
    ) {
      tapText(h(), adv, "Attack");
      h().step(4);
      frames += 9;
    }
  }

  it("runs the refugee column route and grants the ally, flag, area, and loot", async () => {
    const before = peekSave(town.registry)!;
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-refugee_column"] !==
        undefined,
      { maxFrames: 600 },
    );
    expect(
      town.e2eGetUiTapTargets()["day-activity-commit-debt_road_patrol"],
    ).toBeUndefined();
    tapTown(h(), town, "day-activity-commit-refugee_column");

    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    await h().stepUntil(() => findText(adv, "West Debt Road") !== null, {
      maxFrames: 600,
    });
    expect(findText(adv, "Refugee column")).not.toBeNull();
    expect(findText(adv, "Clear the West Debt Road ambush")).not.toBeNull();
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 300,
    });

    await attackUntil(
      adv,
      () => findText(adv, "Move the column to Shanty Culvert") !== null,
      6000,
    );
    expect(findText(adv, "Move the column to Shanty Culvert")).not.toBeNull();
    expect(findText(adv, "Next: Shanty Culvert")).not.toBeNull();
    expect(findText(adv, "Leg 2 of 2")).not.toBeNull();
    expect(h().game.scene.isActive("Adventure")).toBe(true);

    const mid = peekSave(town.registry)!;
    expect(mid.day?.activeRun).toMatchObject({
      activityId: "refugee_column",
      routeLeg: 1,
    });
    expect(mid.flags).not.toContain("activity_refugees_admitted");
    expect(mid.adventure?.unlockedAreaIds).toBeUndefined();
    expect(mid.allies).toBeUndefined();

    tapText(h(), adv, "Continue");
    await h().stepUntil(
      () =>
        findText(adv, "Shanty Culvert") !== null &&
        findText(adv, "Break the Shanty Culvert ambush") !== null,
      { maxFrames: 600 },
    );
    await h().stepUntil(() => findText(adv, "Grunt Veteran") !== null, {
      maxFrames: 300,
    });
    await attackUntil(adv, () => !h().game.scene.isActive("Adventure"), 6000);
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });

    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.day?.beforeCommit).toBeUndefined();
    expect(after.flags).toContain("activity_refugees_admitted");
    expect(after.adventure?.unlockedAreaIds).toEqual(["west_debt_road"]);
    expect(after.allies).toEqual([
      { allyId: "militia-captain", nightsLeft: 1 },
    ]);
    expect(after.gear.items.length).toBeGreaterThan(before.gear.items.length);

    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-debt_road_patrol"] !==
        undefined,
      { maxFrames: 600 },
    );
    expect(
      town.e2eGetUiTapTargets()["day-activity-commit-debt_road_patrol"],
    ).toBeDefined();
  });
});

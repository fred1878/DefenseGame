import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import type {
  DayActivitiesConfig,
  DayActivityDef,
} from "../core/data/normalizeDayActivities";
import type { AdventureRouteDef } from "../core/data/normalizeAdventureRoutes";
import type { EncounterDef } from "../core/data/normalizeAdventureEncounters";
import {
  getDayActivitiesConfig,
  setDayActivitiesConfig,
} from "../content/dayActivitiesConfig";
import { getDataStore, getSave, peekSave, setSave } from "../core/registryKeys";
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

const ROUTE_ID = "route_wp9_test";
const ACTIVITY_ID = "wp9_route";

const ROUTE: AdventureRouteDef = {
  id: ROUTE_ID,
  legs: [
    {
      adventureMapId: "adv-west-path",
      locationLabel: "West Debt Road",
      objective: "Clear the west road",
    },
    { travel: { kind: "cutscene", label: "Cross the culvert" } },
    {
      adventureMapId: "adv-shanty-culvert",
      locationLabel: "Shanty Culvert",
      objective: "Break the culvert ambush",
    },
  ],
};

const ACTIVITY: DayActivityDef = {
  id: ACTIVITY_ID,
  kind: "adventure",
  label: "Culvert run",
  segments: ["morning"],
  exclusive: true,
  durationSegments: 1,
  nightMin: 1,
  mapSize: "medium",
  routeId: ROUTE_ID,
  setsFlagOnComplete: "activity_wp9_done",
  rewards: [{ kind: "gold", amount: 40 }],
};

const ENCOUNTER_OVERRIDES: Record<string, EncounterDef> = {
  enc_west_debt_1: {
    id: "enc_west_debt_1",
    adventureMapId: "adv-west-path",
    objective: { kind: "clearGroups" },
    groups: [{ atSec: 0, enemyId: "grunt" }],
  },
  enc_shanty_culvert: {
    id: "enc_shanty_culvert",
    adventureMapId: "adv-shanty-culvert",
    objective: { kind: "clearGroups" },
    groups: [{ atSec: 0, enemyId: "grunt" }],
  },
};

describe("AdventureScene route handoff (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  let baseConfig: DayActivitiesConfig;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(23);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night: 6,
        day: { segment: "morning", spent: [] },
        player: { ...s.player, hp: 1000, hpMax: 1000 },
      }),
    });
    town = boot.town;
    baseConfig = getDayActivitiesConfig();
    const store = getDataStore(town.registry);
    store.adventureRoutes = {
      routes: [...store.adventureRoutes.routes, ROUTE],
    };
    store.adventureEncounters = {
      encounters: store.adventureEncounters.encounters.map(
        (entry) => ENCOUNTER_OVERRIDES[entry.id] ?? entry,
      ),
    };
    setDayActivitiesConfig({
      activities: [...baseConfig.activities, ACTIVITY],
    });
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()[
          "town-building-town_special_gallows_square"
        ] !== undefined,
      { maxFrames: 1500 },
    );
  });

  afterAll(async () => {
    setDayActivitiesConfig(baseConfig);
    await boot?.teardown();
  });

  /** Open the planner and page forward until the test activity's card shows. */
  async function openPlannerOnActivity(): Promise<void> {
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        Object.keys(town.e2eGetUiTapTargets()).some((id) =>
          id.startsWith("day-activity-"),
        ),
      { maxFrames: 600 },
    );
    for (let page = 0; page < 8; page++) {
      if (
        town.e2eGetUiTapTargets()[`day-activity-commit-${ACTIVITY_ID}`] !==
        undefined
      ) {
        return;
      }
      tapTown(h(), town, "day-pager-next");
      h().step(2);
    }
  }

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

  it("commits a route, shows the travel card after leg 1, and finishes on leg 2", async () => {
    const goldBefore = peekSave(town.registry)!.gold;
    await openPlannerOnActivity();
    tapTown(h(), town, `day-activity-commit-${ACTIVITY_ID}`);

    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    adv.e2eSetAutoAttackEnabled(false);
    await h().stepUntil(() => findText(adv, "West Debt Road") !== null, {
      maxFrames: 600,
    });
    expect(findText(adv, "Culvert run")).not.toBeNull();
    expect(findText(adv, "Clear the west road")).not.toBeNull();
    expect(peekSave(town.registry)?.day?.activeRun).toMatchObject({
      activityId: ACTIVITY_ID,
    });
    await h().stepUntil(() => findText(adv, "Grunt") !== null, {
      maxFrames: 300,
    });

    await attackUntil(
      adv,
      () => findText(adv, "Cross the culvert") !== null,
      3000,
    );
    expect(findText(adv, "Cross the culvert")).not.toBeNull();
    expect(findText(adv, "TRAVEL")).not.toBeNull();
    expect(findText(adv, "Next: Shanty Culvert")).not.toBeNull();
    expect(findText(adv, "Leg 2 of 2")).not.toBeNull();
    expect(h().game.scene.isActive("Adventure")).toBe(true);

    const mid = peekSave(town.registry)!;
    expect(mid.day?.activeRun).toMatchObject({
      activityId: ACTIVITY_ID,
      routeLeg: 1,
    });
    expect(mid.day?.spent).toEqual(["morning"]);
    expect(mid.day?.beforeCommit).toEqual({
      segment: "morning",
      spent: [],
    });
    expect(mid.gold).toBe(goldBefore);
    expect(mid.flags).not.toContain("activity_wp9_done");

    tapText(h(), adv, "Continue");
    await h().stepUntil(
      () =>
        findText(adv, "Shanty Culvert") !== null &&
        findText(adv, "Break the culvert ambush") !== null,
      { maxFrames: 600 },
    );
    adv.e2eSetAutoAttackEnabled(false);
    await h().stepUntil(() => findText(adv, "Grunt") !== null, {
      maxFrames: 300,
    });
    await attackUntil(adv, () => !h().game.scene.isActive("Adventure"), 3000);
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });

    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.day?.beforeCommit).toBeUndefined();
    expect(after.gold).toBe(goldBefore + 40);
    expect(after.flags).toContain("activity_wp9_done");
  });

  it("resumes a route at its saved leg and Flee clears the run without reward", async () => {
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      gold: 0,
      player: { ...current.player, hp: 1000, hpMax: 1000 },
      flags: current.flags.filter((flag) => flag !== "activity_wp9_done"),
      day: {
        segment: "afternoon",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: {
          activityId: ACTIVITY_ID,
          routeLeg: 1,
          randomEventRolled: true,
          randomEventId: "",
          randomEventLeg: 0,
        },
      },
    });

    await openPlannerOnActivity();
    tapTown(h(), town, `day-activity-commit-${ACTIVITY_ID}`);
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    adv.e2eSetAutoAttackEnabled(false);
    await h().stepUntil(
      () =>
        findText(adv, "Shanty Culvert") !== null &&
        findText(adv, "Break the culvert ambush") !== null,
      { maxFrames: 600 },
    );
    expect(findText(adv, "West Debt Road")).toBeNull();
    expect(peekSave(town.registry)?.day?.activeRun).toMatchObject({
      activityId: ACTIVITY_ID,
      routeLeg: 1,
    });
    await h().stepUntil(() => findText(adv, "Grunt") !== null, {
      maxFrames: 300,
    });

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.day?.beforeCommit).toBeUndefined();
    expect(after.gold).toBe(0);
    expect(after.flags).not.toContain("activity_wp9_done");
  });
});

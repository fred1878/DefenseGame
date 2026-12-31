import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  getDayActivitiesConfig,
  setDayActivitiesConfig,
} from "../../content/dayActivitiesConfig";
import type { DataStore } from "../../core/data/DataStore";
import { normalizeDayActivities } from "../../core/data/normalizeDayActivities";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { continueAdventureRoute } from "./adventureRouteContinuation";

const CFG = normalizeDayActivities({
  activities: [
    {
      id: "route",
      kind: "adventure",
      label: "Route",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      routeId: "route-a",
    },
  ],
});

const STORE = {
  adventureMaps: {
    maps: [
      { id: "adv-a", locationLabel: "Map A", spawnZones: [] },
      { id: "adv-b", locationLabel: "Map B", spawnZones: [] },
    ],
  },
  adventureRoutes: {
    routes: [
      {
        id: "route-a",
        legs: [
          { adventureMapId: "adv-a" },
          { travel: { kind: "cutscene" } },
          { adventureMapId: "adv-b" },
        ],
      },
    ],
  },
  adventureEncounters: { encounters: [] },
} as unknown as DataStore;

let savedConfig = getDayActivitiesConfig();

function fakeScene(save: SaveGame) {
  const restart = vi.fn();
  const start = vi.fn();
  const scene = {
    registry: { get: (key: string) => (key === "save" ? save : undefined) },
    scene: { restart, start },
  } as unknown as Phaser.Scene;
  return { scene, restart, start };
}

describe("continueAdventureRoute", () => {
  beforeAll(() => {
    savedConfig = getDayActivitiesConfig();
    setDayActivitiesConfig(CFG);
  });

  afterAll(() => {
    setDayActivitiesConfig(savedConfig);
  });

  it("restarts Adventure on the persisted route leg", () => {
    const save: SaveGame = {
      ...createNewSave(),
      day: {
        segment: "morning",
        spent: [],
        activeRun: { activityId: "route", routeLeg: 1 },
      },
    };
    const { scene, restart, start } = fakeScene(save);
    continueAdventureRoute(scene, STORE);
    expect(restart).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        activityId: "route",
        route: expect.objectContaining({
          def: expect.objectContaining({ id: "route-a" }),
          legIndex: 1,
        }),
        map: { id: "adv-b", locationLabel: "Map B", spawnZones: [] },
      }),
    );
    expect(start).not.toHaveBeenCalled();
  });

  it("returns to Town when the saved run cannot resolve", () => {
    const { scene, restart, start } = fakeScene(createNewSave());
    continueAdventureRoute(scene, STORE);
    expect(start).toHaveBeenCalledWith("Town");
    expect(restart).not.toHaveBeenCalled();
  });
});
